"""Deterministically complete missing transit legs.

The Agent is asked (and re-asked) to insert a ``transit`` item between every
pair of adjacent POIs, but it occasionally skips a leg, forgets the duration or
schedules two sights back to back.  Failing the whole plan is wasteful and
inventing numbers is worse, so we:

* reuse Amap routes the Agent already looked up,
* fetch a bounded number of extra routes while the time budget allows,
* and push later items back when a leg needs more room than the gap offers.

Every shift is capped per day and the day must still end before 22:30, so the
result stays executable instead of silently overlapping.
"""

from __future__ import annotations

import time
from typing import List, Optional, Sequence

from app.schemas import ItineraryPlan, PlanItem, TransitInfo, TripIntake
from app.services.planning.tools import ToolBox, ToolError
from app.services.planning.validator import minutes_to_time, time_to_minutes

POI_TYPES = {"attraction", "meal"}
_MIN_GAP_MINUTES = 5
_FETCH_RESERVE_SECONDS = 12.0
_MAX_TRANSIT_MINUTES = 180
_MAX_SHIFT_MINUTES = 90
_LATEST_END_MINUTES = 22 * 60 + 30


def _active(items: Sequence[PlanItem]) -> List[PlanItem]:
    return sorted(
        (item for item in items if item.type != "note"),
        key=lambda item: time_to_minutes(item.start_time),
    )


def _has_transit(items: Sequence[PlanItem], start: int, end: int) -> bool:
    return any(
        item.type == "transit"
        and item.transit is not None
        and start <= time_to_minutes(item.start_time)
        and time_to_minutes(item.end_time) <= end
        for item in items
    )


def _latest_end(items: Sequence[PlanItem]) -> int:
    return max((time_to_minutes(item.end_time) for item in items), default=0)


def _shift_from(items: Sequence[PlanItem], threshold: int, minutes: int) -> None:
    """Push every item starting at or after ``threshold`` later by ``minutes``."""
    for item in items:
        start = time_to_minutes(item.start_time)
        if start < threshold:
            continue
        item.start_time = minutes_to_time(start + minutes)
        item.end_time = minutes_to_time(time_to_minutes(item.end_time) + minutes)


async def fill_missing_transits(
    plan: ItineraryPlan,
    intake: TripIntake,
    toolbox: ToolBox,
    *,
    deadline: Optional[float] = None,
    max_fetches: int = 6,
) -> List[str]:
    """Insert transit items for uncovered POI legs; returns human readable notes."""
    city = plan.destination or intake.destination or ""
    added: List[str] = []
    fetches = 0
    for day in plan.days:
        shifted = 0
        pois = [item for item in _active(day.items) if item.type in POI_TYPES and item.poi is not None]
        for previous, following in zip(pois, pois[1:]):
            start = time_to_minutes(previous.end_time)
            end = time_to_minutes(following.start_time)
            if end < start or _has_transit(day.items, start, end):
                continue
            info = toolbox.cached_route(city, previous.poi.amap_id, following.poi.amap_id)
            if info is None and fetches < max_fetches and _can_fetch(deadline):
                try:
                    info = await toolbox.route(city, previous.poi, following.poi, "auto")
                except ToolError:
                    info = None
                fetches += 1
            if info is None or info.duration_min <= 0:
                continue
            duration = min(max(info.duration_min, _MIN_GAP_MINUTES), _MAX_TRANSIT_MINUTES)
            if start + duration > end:
                deficit = start + duration - end
                if shifted + deficit > _MAX_SHIFT_MINUTES:
                    continue
                if _latest_end(day.items) + deficit > _LATEST_END_MINUTES:
                    continue
                _shift_from(day.items, end, deficit)
                shifted += deficit
            day.items.append(_transit_item(previous, following, info, start, duration))
            added.append(f"第 {day.day_index} 天：{previous.title} → {following.title}")
    for day in plan.days:
        day.items.sort(key=lambda item: time_to_minutes(item.start_time))
    return added


def _can_fetch(deadline: Optional[float]) -> bool:
    return deadline is None or time.monotonic() < deadline - _FETCH_RESERVE_SECONDS


def _transit_item(
    previous: PlanItem, following: PlanItem, info: TransitInfo, start: int, duration: int
) -> PlanItem:
    distance_km = info.distance_m / 1000
    return PlanItem(
        type="transit",
        title=f"{previous.title} → {following.title}",
        start_time=minutes_to_time(start),
        end_time=minutes_to_time(start + duration),
        transit=info.model_copy(update={"duration_min": duration}),
        tips=[f"预计 {duration} 分钟，约 {distance_km:.1f} 公里"],
    )