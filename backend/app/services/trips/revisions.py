from __future__ import annotations

from typing import Optional

from sqlalchemy import delete, select
from sqlalchemy.orm import Session as OrmSession

from app.models import Trip, TripItemProgress, TripRevision
from app.schemas import ItineraryPlan

MAX_REVISIONS = 20


def save_itinerary(db: OrmSession, trip: Trip, plan: ItineraryPlan, source: str) -> Trip:
    """保存新的行程版本，清理已失效项目的打卡进度，并只保留最近若干次历史版本。"""
    trip.version = int(trip.version or 0) + 1
    trip.itinerary = plan.model_dump(mode="json")
    if not trip.custom_title:
        trip.title = plan.title
    trip.status = "ready"
    valid_item_ids = {
        item.id for day in plan.days for item in day.items
    }
    if valid_item_ids:
        db.execute(
            delete(TripItemProgress).where(
                TripItemProgress.trip_id == trip.id,
                TripItemProgress.item_id.notin_(valid_item_ids),
            )
        )
    else:
        db.execute(
            delete(TripItemProgress).where(TripItemProgress.trip_id == trip.id)
        )
    db.add(
        TripRevision(
            trip_id=trip.id,
            version=trip.version,
            itinerary=plan.model_dump(mode="json"),
            source=source,
        )
    )
    db.flush()
    revisions = db.scalars(
        select(TripRevision)
        .where(TripRevision.trip_id == trip.id)
        .order_by(TripRevision.version.desc())
    ).all()
    for revision in revisions[MAX_REVISIONS:]:
        db.delete(revision)
    db.flush()
    return trip


def undo_last(db: OrmSession, trip: Trip) -> Optional[ItineraryPlan]:
    """回滚到上一个历史版本，并把回滚结果另存为一个新版本。"""
    previous = db.scalars(
        select(TripRevision)
        .where(TripRevision.trip_id == trip.id, TripRevision.version < trip.version)
        .order_by(TripRevision.version.desc())
        .limit(1)
    ).first()
    if previous is None:
        return None
    plan = ItineraryPlan.model_validate(previous.itinerary)
    save_itinerary(db, trip, plan, source="undo")
    return plan
