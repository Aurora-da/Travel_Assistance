from __future__ import annotations

from copy import deepcopy
from typing import Any, Dict, Optional, Tuple
from uuid import uuid4

from sqlalchemy.orm import Session as OrmSession

from ..models import Message, Trip, TripRevision
from ..schemas import TripIntake


def clone_trip(
    db: OrmSession,
    source: Trip,
    *,
    session_id: str,
    user_id: Optional[str],
    message: str,
    title: Optional[str] = None,
    drop_notes: bool = True,
    revision_source: str = "copy",
    intake_update: Optional[Dict[str, Any]] = None,
    itinerary_override: Optional[Dict[str, Any]] = None,
) -> Tuple[Trip, Message]:
    """Create an independent editable copy of an existing trip.

    The clone always starts at version 1 with a fresh revision so undo never
    reaches back into the source trip's history. Share tokens and feedback are
    intentionally not copied.
    """
    intake = TripIntake.model_validate(source.intake or {})
    if drop_notes:
        intake = intake.model_copy(update={"notes": None})
    if intake_update:
        intake = intake.model_copy(update=intake_update)
    itinerary = deepcopy(itinerary_override if itinerary_override is not None else source.itinerary)

    trip = Trip(
        id=str(uuid4()),
        session_id=session_id,
        user_id=user_id,
        title=(title or source.title or "新的旅行计划")[:200],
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
            source=revision_source,
        )
    )
    message_row = Message(trip_id=trip.id, role="assistant", content=message)
    db.add(message_row)
    db.commit()
    db.refresh(trip)
    db.refresh(message_row)
    return trip, message_row
