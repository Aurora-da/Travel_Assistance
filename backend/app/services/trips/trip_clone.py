from __future__ import annotations

from typing import Any, Dict, Optional, Tuple

from sqlalchemy.orm import Session as OrmSession

from app.models import Message, Trip
from app.schemas import TripIntake
from app.services.trips.trip_factory import create_trip_from_snapshot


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

    return create_trip_from_snapshot(
        db,
        session_id=session_id,
        user_id=user_id,
        intake=intake.model_dump(mode="json"),
        itinerary=itinerary_override if itinerary_override is not None else source.itinerary,
        title=title or source.title,
        message=message,
        revision_source=revision_source,
    )
