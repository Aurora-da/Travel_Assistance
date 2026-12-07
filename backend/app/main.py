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
# 外部服务商 URL 会在查询字符串中携带 API 密钥（例如
# 高德 Web 服务密钥）。因此不要把 httpx/httpcore 的请求行写入 INFO 日志。
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)


log = logging.getLogger(__name__)


def _scan_reminders_once() -> None:
    """在独立会话中执行一次提醒扫描；可从工作线程安全调用。"""
    from app.core.db import SessionLocal
    from app.services.notifications.reminders import run_due_reminders

    with SessionLocal() as session:
        summary = run_due_reminders(session, get_settings())
    if summary.due:
        log.info("reminder scan: %s", summary.as_dict())


async def _reminder_loop() -> None:
    """按配置间隔循环扫描到期提醒，异常只记录日志而不会终止后台调度。"""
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
    """管理应用启动和关闭：初始化数据库、注册运行状态并取消遗留后台任务。"""
    init_db()
    app.state.active_trips = ActiveTrips()
    app.state.chat_tasks = set()
    app.state.chat_jobs = {}
    app.state.reminder_task = None
    # 测试会同步驱动提醒逻辑，因此测试环境不会启动调度器。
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
    """把鉴权业务异常转换成带错误码和重试时间的 JSON 响应。"""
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
    """Vite 会为资源文件名生成指纹，因此可以安全地使用长期缓存。"""

    async def get_response(self, path, scope):  # type: ignore[override]
        """为带内容指纹的静态资源补充长期缓存响应头。"""
        response = await super().get_response(path, scope)
        if response.status_code == 200:
            response.headers.setdefault("Cache-Control", "public, max-age=31536000, immutable")
        return response


def mount_frontend(target: FastAPI, dist_dir: Path) -> bool:
    """当 frontend/dist 存在时，由 FastAPI 提供构建后的 SPA。

    没有构建产物时返回 False，使纯 API 模式仍能暴露 JSON 根文档。将其保留为函数，便于在不导入整个应用的情况下测试单端口本地流程。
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
        """为单页应用提供静态文件回退，同时阻止未知的 API 路径被当成前端路由。"""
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
        # index.html 引用带哈希的资源名；不要让浏览器在重新部署后复用
        # 过期文档，否则旧版界面可能继续出现。
        return FileResponse(index_html, headers=NO_STORE_HEADERS)

    return True


dist_dir = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if not mount_frontend(app, dist_dir):

    @app.get("/")
    def root() -> dict:
        """纯 API 模式下返回服务名称、版本和文档入口。"""
        return {"service": "travel-assistant", "version": __version__, "docs": "/api/docs"}
