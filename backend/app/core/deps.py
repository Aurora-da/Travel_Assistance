from __future__ import annotations

from dataclasses import dataclass
from typing import Optional
from uuid import uuid4

from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session as OrmSession

from app.core.db import get_db
from app.models import SessionModel, Trip, User
from app.services.auth import AuthRequired, get_session_user


@dataclass(frozen=True)
class Identity:
    session_id: str
    user_id: Optional[str] = None


def ensure_session_record(request: Request, db: OrmSession) -> SessionModel:
    session_id = request.session.get("sid")
    if not session_id:
        session_id = str(uuid4())
        request.session["sid"] = session_id
    record = db.get(SessionModel, session_id)
    if record is None:
        record = SessionModel(id=session_id)
        db.add(record)
    else:
        from app.models import utcnow

        record.last_seen_at = utcnow()
    db.commit()
    return record


def ensure_session(request: Request, db: OrmSession) -> str:
    return ensure_session_record(request, db).id


def current_identity(request: Request, db: OrmSession) -> Identity:
    record = ensure_session_record(request, db)
    return Identity(session_id=record.id, user_id=record.user_id)


def require_user(request: Request, db: OrmSession = Depends(get_db)) -> User:
    """Return the signed-in account or reject the request.

    Trip and Agent endpoints are account-only. Share read endpoints stay public
    and are intentionally not routed through this dependency.
    """
    record = ensure_session_record(request, db)
    user = get_session_user(db, record.id)
    if user is None:
        raise AuthRequired("请先登录后使用随行旅行助手")
    return user


def owned_trip(
    trip_id: str,
    session_id: str,
    db: OrmSession,
    user_id: Optional[str] = None,
) -> Trip:
    """Return a trip only when it belongs to the current identity."""
    trip = db.get(Trip, trip_id)
    if trip is None:
        raise HTTPException(status_code=404, detail="行程不存在")
    if user_id and trip.user_id == user_id:
        return trip
    if trip.user_id is None and trip.session_id == session_id:
        return trip
    raise HTTPException(status_code=404, detail="行程不存在")
