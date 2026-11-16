from __future__ import annotations

import asyncio
from dataclasses import replace

import pytest

from app.config import get_settings
from app.models import AgentRun, Message, SessionModel, Trip, TripRevision
from app.schemas import ItineraryOperation, TripIntake
from app.services import demo_data
from app.services.itinerary_ops import ValidationFailed, apply_operations
from app.services.planner import build_demo_itinerary
from app.services.rate_limit import ActiveTrips, RateLimitError, ensure_chat_allowed, ensure_generation_allowed
from app.services.revisions import MAX_REVISIONS, save_itinerary, undo_last
from app.services.tools import ToolBox


async def _demo_plan(days: int = 3):
    settings = replace(get_settings(), demo_mode=True)
    toolbox = ToolBox(settings)
    intake = TripIntake(destination="成都", start_date="2026-12-01", days=days, travelers=2)
    plan = await build_demo_itinerary(intake, toolbox)
    return plan, intake, toolbox


def _run(coro):
    return asyncio.run(coro)


def test_remove_item_and_reschedule():
    async def scenario():
        plan, intake, toolbox = await _demo_plan()
        try:
            target = next(item for item in plan.days[0].items if item.type == "attraction")
            updated = await apply_operations(
                plan,
                [ItineraryOperation(op="remove_item", item_id=target.id)],
                intake,
                toolbox,
            )
            assert target.id not in {item.id for item in updated.days[0].items}
            starts = [item.start_time for item in updated.days[0].items]
            assert starts == sorted(starts)
        finally:
            await toolbox.close()

    _run(scenario())


def test_replace_item_uses_tool_candidate():
    async def scenario():
        plan, intake, toolbox = await _demo_plan()
        try:
            target = next(item for item in plan.days[0].items if item.type == "attraction")
            used = {item.poi.amap_id for day in plan.days for item in day.items if item.poi}
            candidate = next(poi for poi in demo_data.city_pois("成都") if poi.amap_id not in used)
            updated = await apply_operations(
                plan,
                [ItineraryOperation(op="replace_item", item_id=target.id, poi=candidate)],
                intake,
                toolbox,
            )
            replaced = next(item for item in updated.days[0].items if item.id == target.id)
            assert replaced.poi.amap_id == candidate.amap_id
            assert replaced.title == candidate.name
        finally:
            await toolbox.close()

    _run(scenario())


def test_move_item_to_another_day():
    async def scenario():
        plan, intake, toolbox = await _demo_plan()
        try:
            target = next(item for item in plan.days[0].items if item.type == "attraction")
            updated = await apply_operations(
                plan,
                [ItineraryOperation(op="move_item", item_id=target.id, to_day_index=3, position=0)],
                intake,
                toolbox,
            )
            assert target.id not in {item.id for item in updated.days[0].items}
            assert target.id in {item.id for item in updated.days[2].items}
        finally:
            await toolbox.close()

    _run(scenario())


def test_invalid_edit_raises_validation_failed():
    async def scenario():
        plan, intake, toolbox = await _demo_plan()
        try:
            with pytest.raises(ValidationFailed):
                await apply_operations(
                    plan,
                    [ItineraryOperation(op="remove_item", item_id="missing-item")],
                    intake,
                    toolbox,
                )
        finally:
            await toolbox.close()

    _run(scenario())


def _new_trip(db, trip_id: str = "trip-1") -> Trip:
    db.add(SessionModel(id="session-1"))
    trip = Trip(
        id=trip_id,
        session_id="session-1",
        title="初始计划",
        status="ready",
        intake={"destination": "成都", "start_date": "2026-12-01", "days": 3, "travelers": 2},
        version=0,
    )
    db.add(trip)
    db.commit()
    return trip


def test_revisions_keep_history_and_undo(db_session):
    plan, _, _ = None, None, None
    plan, _, toolbox = _run(_demo_plan())
    trip = _new_trip(db_session)
    save_itinerary(db_session, trip, plan, source="agent")
    db_session.commit()
    assert trip.version == 1

    changed = plan.model_copy(deep=True)
    changed.title = "修改后的计划"
    save_itinerary(db_session, trip, changed, source="manual")
    db_session.commit()
    assert trip.version == 2

    restored = undo_last(db_session, trip)
    db_session.commit()
    assert restored is not None
    assert trip.version == 3
    assert trip.title == plan.title

    count = db_session.query(TripRevision).filter(TripRevision.trip_id == trip.id).count()
    assert count == 3


def test_revision_history_is_capped(db_session):
    plan, _, _ = _run(_demo_plan())
    trip = _new_trip(db_session)
    for index in range(MAX_REVISIONS + 5):
        clone = plan.model_copy(deep=True)
        clone.title = f"版本 {index}"
        save_itinerary(db_session, trip, clone, source="manual")
        db_session.commit()
    count = db_session.query(TripRevision).filter(TripRevision.trip_id == trip.id).count()
    assert count == MAX_REVISIONS
    assert trip.version == MAX_REVISIONS + 5


def test_generation_rate_limit(db_session):
    settings = replace(get_settings(), demo_mode=True, max_generations_per_day=3)
    trip = _new_trip(db_session)
    for _ in range(3):
        db_session.add(AgentRun(trip_id=trip.id, kind="generate", model="demo"))
    db_session.commit()
    with pytest.raises(RateLimitError):
        ensure_generation_allowed(db_session, "session-1", settings)


def test_chat_rate_limit(db_session):
    settings = replace(get_settings(), demo_mode=True, max_chat_edits_per_day=5)
    trip = _new_trip(db_session)
    for index in range(5):
        db_session.add(Message(trip_id=trip.id, role="user", content=f"消息 {index}"))
    db_session.commit()
    with pytest.raises(RateLimitError):
        ensure_chat_allowed(db_session, "session-1", settings)


def test_active_trips_lock():
    async def scenario():
        active = ActiveTrips()
        assert await active.acquire("trip-1") is True
        assert await active.acquire("trip-1") is False
        await active.release("trip-1")
        assert await active.acquire("trip-1") is True

    _run(scenario())
