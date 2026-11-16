from __future__ import annotations

import asyncio
from dataclasses import replace

import pytest

from app.config import get_settings
from app.schemas import ItineraryPlan, TripIntake
from app.services import demo_data
from app.services.planner import build_demo_itinerary
from app.services.tools import ToolBox
from app.services.validator import validate_itinerary

LONGEST_TRIP_DAYS = 7
PACKED_SPOTS_PER_DAY = 3


def _plan(intake: TripIntake) -> ItineraryPlan:
    settings = replace(get_settings(), demo_mode=True)

    async def run() -> ItineraryPlan:
        toolbox = ToolBox(settings)
        try:
            return await build_demo_itinerary(intake, toolbox)
        finally:
            await toolbox.close()

    return asyncio.run(run())


def _attraction_ids(plan: ItineraryPlan) -> list[str]:
    return [
        item.poi.amap_id
        for day in plan.days
        for item in day.items
        if item.type == "attraction" and item.poi is not None
    ]


@pytest.mark.parametrize("city", demo_data.supported_cities())
def test_demo_city_supports_the_longest_packed_trip(city: str) -> None:
    assert len(demo_data.city_pois(city)) >= LONGEST_TRIP_DAYS * PACKED_SPOTS_PER_DAY


@pytest.mark.parametrize("city", demo_data.supported_cities())
def test_seven_day_packed_trip_never_repeats_a_spot(city: str) -> None:
    intake = TripIntake(
        destination=city,
        start_date="2027-03-06",
        days=LONGEST_TRIP_DAYS,
        travelers=2,
        pace="packed",
        interests=["历史", "美食"],
    )
    plan = _plan(intake)

    ids = _attraction_ids(plan)
    assert len(plan.days) == LONGEST_TRIP_DAYS
    assert len(ids) == LONGEST_TRIP_DAYS * PACKED_SPOTS_PER_DAY
    assert len(set(ids)) == len(ids)
    for day in plan.days:
        assert len([item for item in day.items if item.type == "attraction"]) == PACKED_SPOTS_PER_DAY
        meal_warnings = [warning for warning in plan.warnings if "用餐时间" in warning]
        assert not meal_warnings


def test_planner_degrades_gracefully_when_demo_spots_run_out(monkeypatch: pytest.MonkeyPatch) -> None:
    base = demo_data.CITY_SEEDS["成都"]
    small_seed = demo_data.CitySeed(
        code="tst",
        center=base.center,
        spots=base.spots[:8],
        foods=base.foods,
        hotel_area=base.hotel_area,
        tags=base.tags,
    )
    monkeypatch.setitem(demo_data.CITY_SEEDS, "测试城", small_seed)

    intake = TripIntake(
        destination="测试城",
        start_date="2027-03-06",
        days=3,
        travelers=2,
        pace="packed",
        interests=["美食"],
    )
    plan = _plan(intake)

    ids = _attraction_ids(plan)
    assert len(ids) == 8
    assert len(set(ids)) == len(ids)
    assert any("第 3 天只安排了 2 个景点" in warning for warning in plan.warnings)


def test_planner_rejects_plan_when_not_enough_spots_for_two_per_day() -> None:
    base = demo_data.CITY_SEEDS["成都"]
    tiny_seed = demo_data.CitySeed(
        code="tiny",
        center=base.center,
        spots=base.spots[:3],
        foods=base.foods,
        hotel_area=base.hotel_area,
        tags=base.tags,
    )
    demo_data.CITY_SEEDS["微小城"] = tiny_seed
    try:
        intake = TripIntake(destination="微小城", start_date="2027-03-06", days=2, travelers=2)
        with pytest.raises(Exception) as excinfo:
            _plan(intake)
        assert "可选景点不足" in str(excinfo.value)
    finally:
        demo_data.CITY_SEEDS.pop("微小城", None)
