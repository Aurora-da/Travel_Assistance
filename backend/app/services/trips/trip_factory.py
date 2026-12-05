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
    """Persist a ready-to-edit trip from an already validated snapshot.

    Both "copy trip" and "create from template" use this path so a new plan
    always starts at version 1 with its own revision history, and never
    inherits a share token or feedback from the source.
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
