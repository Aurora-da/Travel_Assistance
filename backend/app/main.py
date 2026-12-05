from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import APIRouter, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.sessions import SessionMiddleware

from . import __version__
from .api import auth as auth_api
from .api import collaboration as collaboration_api
from .api import config as config_api
from .api import health as health_api
from .api import reminders as reminders_api
from .api import share as share_api
from .api import templates as templates_api
from .api import trips as trips_api
from app.core.config import get_settings
from app.core.db import init_db
from app.services.auth import AuthError
from app.services.rate_limit import ActiveTrips

settings = get_settings()
logging.basicConfig(
    level=getattr(logging, settings.log_level, logging.INFO),
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
# Outbound provider URLs carry API keys in query strings (for example the
# Amap Web Service key). Keep httpx/httpcore request lines out of INFO logs.
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)


log = logging.getLogger(__name__)


def _scan_reminders_once() -> None:
    """One reminder scan in its own session; safe to run from a worker thread."""
    from app.core.db import SessionLocal
    from app.services.notifications.reminders import run_due_reminders

    with SessionLocal() as session:
        summary = run_due_reminders(session, get_settings())
    if summary.due:
        log.info("reminder scan: %s", summary.as_dict())


async def _reminder_loop() -> None:
    interval = max(10, settings.reminder_scan_seconds)
    while True:
        await asyncio.sleep(interval)
        try:
            await asyncio.to_thread(_scan_reminders_once)
        except asyncio.CancelledError:  # pragma: no cover - shutdown path
            raise
        except Exception:  # pragma: no cover - a scan must never kill the loop
            log.exception("reminder scan failed")


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    app.state.active_trips = ActiveTrips()
    app.state.chat_tasks = set()
    app.state.chat_jobs = {}
    app.state.reminder_task = None
    # Tests drive reminders synchronously, so the scheduler never runs there.
    if settings.reminders_enabled and settings.env != "test":
        app.state.reminder_task = asyncio.create_task(_reminder_loop())
    yield
    if app.state.reminder_task is not None:
        app.state.reminder_task.cancel()
        try:
            await app.state.reminder_task
        except asyncio.CancelledError:
            pass
    for task in list(app.state.chat_tasks):
        task.cancel()


app = FastAPI(
    title="Travel Assistant Agent API",
    version=__version__,
    lifespan=lifespan,
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(
    SessionMiddleware,
    secret_key=settings.session_secret,
    session_cookie="ta_session",
    max_age=settings.retention_days * 24 * 3600,
    same_site="lax",
    https_only=settings.env == "production",
)

api = APIRouter(prefix="/api")
api.include_router(health_api.router)
api.include_router(auth_api.router)
api.include_router(config_api.router)
api.include_router(trips_api.router)
api.include_router(collaboration_api.router)
api.include_router(templates_api.router)
api.include_router(share_api.router)
api.include_router(reminders_api.router)
app.include_router(api)


@app.exception_handler(AuthError)
async def auth_error_handler(request: Request, exc: AuthError) -> JSONResponse:
    headers = {}
    if exc.retry_after:
        headers["Retry-After"] = str(exc.retry_after)
    return JSONResponse(
        status_code=exc.status_code,
        content={"code": exc.code, "message": str(exc)},
        headers=headers,
    )


NO_STORE_HEADERS = {"Cache-Control": "no-store, must-revalidate"}


class _ImmutableStaticFiles(StaticFiles):
    """Vite fingerprints asset filenames, so a long-lived cache is safe."""

    async def get_response(self, path, scope):  # type: ignore[override]
        response = await super().get_response(path, scope)
        if response.status_code == 200:
            response.headers.setdefault("Cache-Control", "public, max-age=31536000, immutable")
        return response


def mount_frontend(target: FastAPI, dist_dir: Path) -> bool:
    """Serve the built SPA from FastAPI when frontend/dist exists.

    Returns False when there is no build, so a bare API can still expose a JSON
    root document. Keeping this as a function makes the single-port local flow
    testable without importing the whole application.
    """
    index_html = dist_dir / "index.html"
    if not index_html.is_file():
        return False

    assets_dir = dist_dir / "assets"
    if assets_dir.is_dir():
        target.mount("/assets", _ImmutableStaticFiles(directory=str(assets_dir)), name="assets")

    root_dir = dist_dir.resolve()

    @target.get("/{full_path:path}", include_in_schema=False)
    def spa_fallback(full_path: str):
        from fastapi import HTTPException
        from fastapi.responses import FileResponse

        if full_path.startswith("api/") or full_path == "api":
            raise HTTPException(status_code=404, detail="Not Found")
        resolved = (dist_dir / full_path).resolve()
        try:
            resolved.relative_to(root_dir)
        except ValueError as exc:
            raise HTTPException(status_code=404, detail="Not Found") from exc
        if full_path and resolved.is_file():
            return FileResponse(resolved)
        # index.html references hashed asset names; never let a browser reuse a
        # stale document after a redeploy (that is how an old UI keeps coming back).
        return FileResponse(index_html, headers=NO_STORE_HEADERS)

    return True


dist_dir = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if not mount_frontend(app, dist_dir):

    @app.get("/")
    def root() -> dict:
        return {"service": "travel-assistant", "version": __version__, "docs": "/api/docs"}
