from __future__ import annotations

import asyncio
import time
from dataclasses import replace

from app.config import get_settings
from app.schemas import CostEstimate, DayPlan, ItineraryPlan, PlanItem, POI, TransitInfo, TripIntake
from app.services.tools import ToolBox
from app.services.transit_fill import fill_missing_transits
from app.services.validator import finalize_plan, time_to_minutes

INTAKE = TripIntake(destination="成都", start_date="2026-12-01", days=2, travelers=2)


def _poi(amap_id: str, name: str) -> POI:
    return POI(amap_id=amap_id, name=name, address="成都市", lng=104.0, lat=30.6, category="attraction")


def _attraction(item_id: str, poi: POI, start: str, end: str) -> PlanItem:
    return PlanItem(
        id=item_id,
        type="attraction",
        title=poi.name,
        start_time=start,
        end_time=end,
        poi=poi,
        cost_estimate=CostEstimate(min=30, max=50),
    )


def _plan(items: list[PlanItem], extra_days: list[DayPlan] | None = None) -> ItineraryPlan:
    days = [DayPlan(day_index=1, date="2026-12-01", theme="市区", items=items)]
    days.extend(extra_days or [])
    for offset, day in enumerate(days):
        day.day_index = offset + 1
    return ItineraryPlan(
        title="成都两日",
        summary="测试行程",
        destination="成都",
        days=days,
    )


def _toolbox() -> ToolBox:
    return ToolBox(replace(get_settings(), demo_mode=True))


def _fake_route(toolbox: ToolBox, info: TransitInfo):
    calls = []

    async def route(city, origin, destination, mode="auto"):
        calls.append((city, origin.amap_id, destination.amap_id, mode))
        toolbox._route_cache[(city, origin.amap_id, destination.amap_id, mode)] = info
        return info

    toolbox.route = route  # type: ignore[assignment]
    return calls


def test_fill_missing_transits_inserts_leg_between_pois():
    async def scenario():
        toolbox = _toolbox()
        first, second = _poi("a-1", "宽窄巷子"), _poi("a-2", "人民公园")
        plan = _plan([_attraction("i-1", first, "09:00", "10:00"), _attraction("i-2", second, "14:00", "15:00")])
        _fake_route(toolbox, TransitInfo(mode="transit", distance_m=2400, duration_min=18))
        try:
            added = await fill_missing_transits(plan, INTAKE, toolbox)
        finally:
            await toolbox.close()
        transit = [item for item in plan.days[0].items if item.type == "transit"]
        assert added == ["第 1 天：宽窄巷子 → 人民公园"]
        assert len(transit) == 1
        assert transit[0].start_time == "10:00"
        assert time_to_minutes(transit[0].end_time) - time_to_minutes(transit[0].start_time) == 18
        assert transit[0].transit is not None and transit[0].transit.duration_min == 18

    asyncio.run(scenario())


def test_fill_missing_transits_shifts_later_items_when_gap_is_too_short():
    async def scenario():
        toolbox = _toolbox()
        first, second = _poi("b-1", "武侯祠"), _poi("b-2", "锦里")
        plan = _plan([_attraction("i-1", first, "09:00", "10:00"), _attraction("i-2", second, "10:10", "11:10")])
        _fake_route(toolbox, TransitInfo(mode="walk", distance_m=900, duration_min=25))
        try:
            added = await fill_missing_transits(plan, INTAKE, toolbox)
        finally:
            await toolbox.close()
        assert len(added) == 1
        transit = next(item for item in plan.days[0].items if item.type == "transit")
        assert (transit.start_time, transit.end_time) == ("10:00", "10:25")
        second_item = next(item for item in plan.days[0].items if item.id == "i-2")
        assert (second_item.start_time, second_item.end_time) == ("10:25", "11:25")

    asyncio.run(scenario())


def test_fill_missing_transits_skips_when_shift_would_be_excessive():
    async def scenario():
        toolbox = _toolbox()
        first, second = _poi("f-1", "熊猫基地"), _poi("f-2", "都江堰")
        plan = _plan([_attraction("i-1", first, "09:00", "10:00"), _attraction("i-2", second, "10:05", "11:05")])
        _fake_route(toolbox, TransitInfo(mode="drive", distance_m=60000, duration_min=96))
        try:
            added = await fill_missing_transits(plan, INTAKE, toolbox)
        finally:
            await toolbox.close()
        assert added == []
        assert all(item.type != "transit" for item in plan.days[0].items)

    asyncio.run(scenario())


def test_fill_missing_transits_keeps_existing_transit():
    async def scenario():
        toolbox = _toolbox()
        first, second = _poi("c-1", "文殊院"), _poi("c-2", "春熙路")
        existing = PlanItem(
            id="t-1",
            type="transit",
            title="步行前往",
            start_time="10:00",
            end_time="10:12",
            transit=TransitInfo(mode="walk", distance_m=800, duration_min=12),
        )
        plan = _plan([_attraction("i-1", first, "09:00", "10:00"), existing, _attraction("i-2", second, "14:00", "15:00")])
        calls = _fake_route(toolbox, TransitInfo(mode="transit", distance_m=5000, duration_min=30))
        try:
            added = await fill_missing_transits(plan, INTAKE, toolbox)
        finally:
            await toolbox.close()
        assert added == []
        assert calls == []
        assert len([item for item in plan.days[0].items if item.type == "transit"]) == 1

    asyncio.run(scenario())


def test_fill_missing_transits_respects_deadline():
    async def scenario():
        toolbox = _toolbox()
        first, second = _poi("d-1", "杜甫草堂"), _poi("d-2", "青羊宫")
        plan = _plan([_attraction("i-1", first, "09:00", "10:00"), _attraction("i-2", second, "14:00", "15:00")])
        calls = _fake_route(toolbox, TransitInfo(mode="transit", distance_m=3000, duration_min=20))
        try:
            added = await fill_missing_transits(plan, INTAKE, toolbox, deadline=time.monotonic() + 1)
        finally:
            await toolbox.close()
        assert added == []
        assert calls == []

    asyncio.run(scenario())


def test_filled_plan_still_passes_validation():
    async def scenario():
        toolbox = _toolbox()
        first, second = _poi("e-1", "金沙遗址博物馆"), _poi("e-2", "浣花溪公园")
        third = _poi("e-3", "天府广场")
        allowed = {first.amap_id, second.amap_id, third.amap_id}
        day_two = DayPlan(
            day_index=2,
            date="2026-12-02",
            theme="市区",
            items=[_attraction("i-3", third, "09:00", "10:00")],
        )
        plan = _plan(
            [_attraction("i-1", first, "09:00", "10:30"), _attraction("i-2", second, "14:00", "15:30")],
            extra_days=[day_two],
        )
        _fake_route(toolbox, TransitInfo(mode="transit", distance_m=4200, duration_min=26))
        try:
            filled, errors, _warnings = finalize_plan(plan, INTAKE, allowed)
            assert errors == []
            await fill_missing_transits(filled, INTAKE, toolbox)
            rechecked, re_errors, _ = finalize_plan(filled, INTAKE, allowed)
        finally:
            await toolbox.close()
        assert re_errors == []
        assert rechecked.budget.total > 0

    asyncio.run(scenario())