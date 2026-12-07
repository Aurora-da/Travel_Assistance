from __future__ import annotations

from datetime import datetime, timedelta, timezone
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse, Response
from sqlalchemy.orm import Session as OrmSession

from app.core.config import get_settings
from app.core.db import get_db
from app.core.deps import current_identity, require_user
from app.models import Trip, User
from app.schemas import ItineraryPlan, PublicShareResponse, TripResponse
from app.services.planning.calendar import CalendarExportError, render_itinerary_ics
from app.services.pdf import PDFRenderer, PDFUnavailable
from app.services.rate_limit import RateLimitError, ensure_copy_allowed
from app.services.trips.serializers import trip_response
from app.services.trips.trip_clone import clone_trip

router = APIRouter(prefix="/share", tags=["share"])


def _shared_trip(token: str, db: OrmSession) -> Trip:
    """根据公开分享令牌读取已经生成的行程，令牌无效时统一返回 404。"""
    trip = db.query(Trip).filter(Trip.share_token == token).first()
    if trip is None or trip.itinerary is None:
        raise HTTPException(status_code=404, detail="分享链接不存在或已失效")
    settings = get_settings()
    if trip.share_created_at is not None:
        created = trip.share_created_at
        if created.tzinfo is None:
            created = created.replace(tzinfo=timezone.utc)
        if created < datetime.now(timezone.utc) - timedelta(days=settings.retention_days):
            raise HTTPException(status_code=410, detail="分享链接已过期")
    return trip


@router.get("/{token}", response_model=PublicShareResponse)
def get_share(token: str, db: OrmSession = Depends(get_db)) -> PublicShareResponse:
    """返回公开只读行程数据，并隐藏账号等私有字段。"""
    trip = _shared_trip(token, db)
    return PublicShareResponse(
        title=trip.title,
        status=trip.status,
        version=trip.version,
        itinerary=ItineraryPlan.model_validate(trip.itinerary),
        updated_at=trip.updated_at,
    )


@router.get("/{token}/ics")
def download_ics(token: str, db: OrmSession = Depends(get_db)) -> Response:
    """把行程转换为 ICS 日历文件，并设置适合下载的文件名。"""
    trip = _shared_trip(token, db)
    plan = ItineraryPlan.model_validate(trip.itinerary)
    try:
        content = render_itinerary_ics(trip.id, plan)
    except CalendarExportError as exc:
        raise HTTPException(
            status_code=500,
            detail={"code": "ics_export_failed", "message": str(exc)},
        ) from exc
    filename = quote(f"{trip.title or 'itinerary'}.ics", safe="")
    return Response(
        content=content,
        media_type="text/calendar; charset=utf-8",
        headers={
            "Content-Disposition": f"attachment; filename=\"itinerary.ics\"; filename*=UTF-8''{filename}",
        },
    )


@router.post("/{token}/copy", response_model=TripResponse)
def copy_shared_trip(
    token: str,
    request: Request,
    user: User = Depends(require_user),
    db: OrmSession = Depends(get_db),
) -> TripResponse:
    """将共享行程复制为访客自己的可编辑行程。

    为避免原旅客的个人信息泄露，复制时不会保留自由填写备注。
    """
    source = _shared_trip(token, db)
    identity = current_identity(request, db)
    try:
        ensure_copy_allowed(db, identity.session_id, get_settings(), identity.user_id)
    except RateLimitError as exc:
        raise HTTPException(
            status_code=429,
            detail={"code": "copy_rate_limited", "message": str(exc)},
        ) from exc
    trip, message = clone_trip(
        db,
        source,
        session_id=identity.session_id,
        user_id=identity.user_id,
        drop_notes=True,
        message="已把这份分享行程复制为你的版本。可以直接修改，也可以继续告诉我想调整的地方。",
    )
    return trip_response(trip, [message], get_settings())


@router.get("/{token}/pdf")
async def download_pdf(token: str, db: OrmSession = Depends(get_db)):
    """异步生成行程 PDF，并以附件形式返回给浏览器。"""
    trip = _shared_trip(token, db)
    renderer = PDFRenderer(get_settings())
    try:
        path = await renderer.render(token, trip.title)
    except PDFUnavailable as exc:
        raise HTTPException(status_code=503, detail={"code": "pdf_unavailable", "message": str(exc)}) from exc
    return FileResponse(path, media_type="application/pdf", filename=f"{trip.title}.pdf")
