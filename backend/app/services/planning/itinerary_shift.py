from __future__ import annotations

from datetime import date, timedelta
from typing import Any, Dict

from app.schemas import ItineraryPlan

SHIFT_WARNING = "已按新出发日期平移每日安排，天气请临近出发时重新查询。"


def shift_itinerary(raw: Dict[str, Any], new_start_date: str) -> Dict[str, Any]:
    """Move every day of a plan by the offset between two start dates.

    Item times, POI ids and costs stay untouched; stale forecasts are cleared
    because the new dates are outside the original weather window.
    """
    plan = ItineraryPlan.model_validate(raw)
    if not plan.days:
        raise ValueError("行程没有可平移的日期")
    try:
        new_start = date.fromisoformat(new_start_date)
        old_start = date.fromisoformat(plan.days[0].date)
    except ValueError as exc:
        raise ValueError("出发日期无效，请使用 YYYY-MM-DD") from exc
    delta = new_start - old_start

    for day in plan.days:
        day.date = (date.fromisoformat(day.date) + delta).isoformat()
        day.weather = None
    if SHIFT_WARNING not in plan.warnings:
        plan.warnings.append(SHIFT_WARNING)
    return plan.model_dump(mode="json")
