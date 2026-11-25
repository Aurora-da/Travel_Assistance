from __future__ import annotations

from copy import deepcopy
from datetime import datetime, timedelta, timezone
from urllib.parse import quote
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse, Response
from sqlalchemy.orm import Session as OrmSession

from ..config import get_settings
from ..db import get_db
from ..deps import current_identity, require_user
from ..models import Message, Trip, TripRevision, User
from ..schemas import ItineraryPlan, PublicShareResponse, TripIntake, TripResponse
from ..services.calendar import CalendarExportError, render_itinerary_ics
from ..services.pdf import PDFRenderer, PDFUnavailable
from ..services.rate_limit import RateLimitError, ensure_copy_allowed
from ..services.serializers import trip_response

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


@router.post("/{token}/copy", response_model=TripResponse)
def copy_shared_trip(
    token: str,
    request: Request,
    user: User = Depends(require_user),
    db: OrmSession = Depends(get_db),
) -> TripResponse:
    """Copy a shared itinerary into the visitor's own editable trip.

    Free-text notes are dropped so the original traveler's personal context
    does not leak into the copy.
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
    intake = TripIntake.model_validate(source.intake or {}).model_copy(update={"notes": None})
    itinerary = deepcopy(source.itinerary)

    trip = Trip(
        id=str(uuid4()),
        session_id=identity.session_id,
        user_id=identity.user_id,
        title=source.title,
        status="ready",
        intake=intake.model_dump(mode="json"),
        itinerary=itinerary,
        version=1,
    )
    db.add(trip)
    db.flush()
    db.add(
        TripRevision(
            trip_id=trip.id,
            version=1,
            itinerary=deepcopy(itinerary),
            source="copy",
        )
    )
    message = Message(
        trip_id=trip.id,
        role="assistant",
        content="已把这份分享行程复制为你的版本。可以直接修改，也可以继续告诉我想调整的地方。",
    )
    db.add(message)
    db.commit()
    db.refresh(trip)
    return trip_response(trip, [message], get_settings())


@router.get("/{token}/pdf")
async def download_pdf(token: str, db: OrmSession = Depends(get_db)):
    trip = _shared_trip(token, db)
    renderer = PDFRenderer(get_settings())
    try:
        path = await renderer.render(token, trip.title)
    except PDFUnavailable as exc:
        raise HTTPException(status_code=503, detail={"code": "pdf_unavailable", "message": str(exc)}) from exc
    return FileResponse(path, media_type="application/pdf", filename=f"{trip.title}.pdf")
