from __future__ import annotations

from copy import deepcopy
from typing import Any, Dict, Optional, Tuple
from uuid import uuid4

from sqlalchemy.orm import Session as OrmSession

from app.models import Message, Trip, TripRevision
from app.schemas import TripIntake


def create_trip_from_snapshot(
    db: OrmSession,
    *,
    session_id: str,
    user_id: Optional[str],
    intake: Dict[str, Any],
    itinerary: Dict[str, Any],
    title: Optional[str],
    message: str,
    revision_source: str,
) -> Tuple[Trip, Message]:
    """根据已校验的快照持久化一个可直接编辑的行程。

    “复制行程”和“从模板创建”都走这条路径，因此新计划始终从版本 1 及独立修订历史开始，并且不会继承源行程的共享令牌或反馈。
    """
    validated = TripIntake.model_validate(intake or {})
    plan = deepcopy(itinerary)
    trip = Trip(
        id=str(uuid4()),
        session_id=session_id,
        user_id=user_id,
        title=(title or "新的旅行计划")[:200],
        custom_title=title[:200] if title else None,
        status="ready",
        intake=validated.model_dump(mode="json"),
        itinerary=plan,
        version=1,
    )
    db.add(trip)
    db.flush()
    db.add(
        TripRevision(
            trip_id=trip.id,
            version=1,
            itinerary=deepcopy(plan),
            source=revision_source,
        )
    )
    message_row = Message(trip_id=trip.id, role="assistant", content=message)
    db.add(message_row)
    db.commit()
    db.refresh(trip)
    db.refresh(message_row)
    return trip, message_row
