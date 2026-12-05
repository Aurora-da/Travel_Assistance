from __future__ import annotations

import asyncio
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
from typing import Optional, Set

from sqlalchemy import func, select
from sqlalchemy.orm import Session as OrmSession

from app.core.config import Settings
from app.models import AgentRun, Message, Trip, TripRevision


class RateLimitError(RuntimeError):
    pass


CHINA_TZ = ZoneInfo("Asia/Shanghai")


def _today_start_utc() -> datetime:
    local = datetime.now(CHINA_TZ)
    midnight = local.replace(hour=0, minute=0, second=0, microsecond=0)
    return midnight.astimezone(timezone.utc)


def _trip_owner_filter(session_id: str, user_id: Optional[str]):
    if user_id:
        return Trip.user_id == user_id
    return (Trip.session_id == session_id) & Trip.user_id.is_(None)


def ensure_generation_allowed(
    db: OrmSession,
    session_id: str,
    settings: Settings,
    user_id: Optional[str] = None,
) -> None:
    start = _today_start_utc()
    count = db.scalar(
        select(func.count(AgentRun.id))
        .join(Trip, Trip.id == AgentRun.trip_id)
        .where(
            _trip_owner_filter(session_id, user_id),
            AgentRun.kind == "generate",
            AgentRun.created_at >= start,
        )
    )
    if int(count or 0) >= settings.max_generations_per_day:
        raise RateLimitError(f"今天已生成 {settings.max_generations_per_day} 次行程，请明天再试或继续修改现有行程。")


def ensure_chat_allowed(
    db: OrmSession,
    session_id: str,
    settings: Settings,
    user_id: Optional[str] = None,
) -> None:
    start = _today_start_utc()
    count = db.scalar(
        select(func.count(Message.id))
        .join(Trip, Trip.id == Message.trip_id)
        .where(
            _trip_owner_filter(session_id, user_id),
            Message.role == "user",
            Message.created_at >= start,
        )
    )
    if int(count or 0) >= settings.max_chat_edits_per_day:
        raise RateLimitError("今天的对话次数已用完，请明天再试。")


def ensure_copy_allowed(
    db: OrmSession,
    session_id: str,
    settings: Settings,
    user_id: Optional[str] = None,
) -> None:
    start = _today_start_utc()
    count = db.scalar(
        select(func.count(TripRevision.id))
        .join(Trip, Trip.id == TripRevision.trip_id)
        .where(
            _trip_owner_filter(session_id, user_id),
            TripRevision.source.in_(("copy", "template")),
            TripRevision.created_at >= start,
        )
    )
    if int(count or 0) >= settings.max_share_copies_per_day:
        raise RateLimitError(
            f"今天最多可复制或从模板创建 {settings.max_share_copies_per_day} 份行程，请明天再试。"
        )


class ActiveTrips:
    def __init__(self) -> None:
        self._active: Set[str] = set()
        self._lock = asyncio.Lock()

    async def acquire(self, trip_id: str) -> bool:
        async with self._lock:
            if trip_id in self._active:
                return False
            self._active.add(trip_id)
            return True

    async def release(self, trip_id: str) -> None:
        async with self._lock:
            self._active.discard(trip_id)

    def is_active(self, trip_id: str) -> bool:
        return trip_id in self._active

