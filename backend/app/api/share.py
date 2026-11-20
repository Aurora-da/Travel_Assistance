from __future__ import annotations

from datetime import datetime, timedelta, timezone
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse, Response
from sqlalchemy.orm import Session as OrmSession

from ..config import get_settings
from ..db import get_db
from ..models import Trip
from ..schemas import ItineraryPlan, PublicShareResponse
from ..services.calendar import CalendarExportError, render_itinerary_ics
from ..services.pdf import PDFRenderer, PDFUnavailable

router = APIRouter(prefix="/share", tags=["share"])


def _shared_trip(token: str, db: OrmSession) -> Trip:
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


@router.get("/{token}/pdf")
async def download_pdf(token: str, db: OrmSession = Depends(get_db)):
    trip = _shared_trip(token, db)
    renderer = PDFRenderer(get_settings())
    try:
        path = await renderer.render(token, trip.title)
    except PDFUnavailable as exc:
        raise HTTPException(status_code=503, detail={"code": "pdf_unavailable", "message": str(exc)}) from exc
    return FileResponse(path, media_type="application/pdf", filename=f"{trip.title}.pdf")
