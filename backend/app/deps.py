from __future__ import annotations

from uuid import uuid4

from fastapi import HTTPException, Request
from sqlalchemy.orm import Session as OrmSession

from .models import SessionModel, Trip


def ensure_session(request: Request, db: OrmSession) -> str:
    session_id = request.session.get("sid")
    if not session_id:
        session_id = str(uuid4())
        request.session["sid"] = session_id
    record = db.get(SessionModel, session_id)
    if record is None:
        record = SessionModel(id=session_id)
        db.add(record)
    else:
        from .models import utcnow

        record.last_seen_at = utcnow()
    db.commit()
    return session_id


def owned_trip(trip_id: str, session_id: str, db: OrmSession) -> Trip:
    trip = db.get(Trip, trip_id)
    if trip is None or trip.session_id != session_id:
        raise HTTPException(status_code=404, detail="行程不存在")
    return trip
