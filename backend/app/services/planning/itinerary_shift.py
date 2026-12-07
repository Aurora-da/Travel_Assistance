from __future__ import annotations

from datetime import date, timedelta
from typing import Any, Dict

from app.schemas import ItineraryPlan

SHIFT_WARNING = "已按新出发日期平移每日安排，天气请临近出发时重新查询。"


def shift_itinerary(raw: Dict[str, Any], new_start_date: str) -> Dict[str, Any]:
    """按照两个出发日期之间的偏移平移计划中的每一天。

    项目时间、POI ID 和费用保持不变；由于新日期已超出原天气预报范围，相关预报会被清除。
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
