from __future__ import annotations

from typing import List

from ..config import Settings
from ..models import Message, Trip
from ..schemas import ItineraryPlan, MessageOut, TripIntake, TripResponse, TripSummary


def trip_response(trip: Trip, messages: List[Message], settings: Settings) -> TripResponse:
    intake = TripIntake.model_validate(trip.intake or {})
    itinerary = ItineraryPlan.model_validate(trip.itinerary) if trip.itinerary else None
    share_url = f"{settings.public_base_url}/s/{trip.share_token}" if trip.share_token else None
    return TripResponse(
        id=trip.id,
        title=trip.title,
        status=trip.status,  # type: ignore[arg-type]
        version=trip.version,
        intake=intake,
        itinerary=itinerary,
        missing_fields=intake.missing_fields(),
        messages=[MessageOut.model_validate(message) for message in messages],
        share_token=trip.share_token,
        share_url=share_url,
        created_at=trip.created_at,
        updated_at=trip.updated_at,
    )


def trip_summary(trip: Trip) -> TripSummary:
    intake = TripIntake.model_validate(trip.intake or {})
    return TripSummary(
        id=trip.id,
        title=trip.title,
        status=trip.status,  # type: ignore[arg-type]
        version=trip.version,
        destination=intake.destination,
        start_date=intake.start_date,
        days=intake.days,
        travelers=intake.travelers,
        has_itinerary=trip.itinerary is not None,
        updated_at=trip.updated_at,
    )
