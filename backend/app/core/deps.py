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
    """确保浏览器拥有持久会话记录，并在每次访问时更新最后活跃时间。"""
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
    """确保当前请求具备会话记录，并返回会话 ID。"""
    return ensure_session_record(request, db).id


def current_identity(request: Request, db: OrmSession) -> Identity:
    """返回当前请求的会话与登录账号身份，供接口统一判断资源归属。"""
    record = ensure_session_record(request, db)
    return Identity(session_id=record.id, user_id=record.user_id)


def require_user(request: Request, db: OrmSession = Depends(get_db)) -> User:
    """返回已登录账号；未登录时拒绝请求。

    行程和 Agent 接口仅限账号使用；共享只读接口保持公开，因此有意不经过此依赖。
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
    """仅当行程属于当前身份时返回该行程。"""
    trip = db.get(Trip, trip_id)
    if trip is None:
        raise HTTPException(status_code=404, detail="行程不存在")
    if user_id and trip.user_id == user_id:
        return trip
    if trip.user_id is None and trip.session_id == session_id:
        return trip
    raise HTTPException(status_code=404, detail="行程不存在")
