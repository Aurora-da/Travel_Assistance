from __future__ import annotations

import math
from datetime import date, datetime, timedelta
from typing import Dict, Iterable, List, Optional, Tuple

from ..schemas import DayPlan, ItineraryPlan, PlanItem, TripIntake

NIGHTLY_RATE = {"economy": 320.0, "comfort": 650.0, "premium": 1280.0}
# 大型景区（如九寨沟）通常需要一整天，单日超过 10 小时才视为异常。
FULL_DAY_MINUTES = 5 * 60
MAX_ATTRACTION_MINUTES = 10 * 60
MAX_MEAL_MINUTES = 5 * 60
# 这些场景本来就不需要预订餐厅，缺少 POI 时可以降级为备注。
SELF_SERVICE_MEAL_HINTS = ("早餐", "干粮", "简餐", "自理", "自带", "酒店", "住处", "民宿", "客栈")


def time_to_minutes(value: str) -> int:
    hour, minute = value.split(":")
    return int(hour) * 60 + int(minute)


def minutes_to_time(value: int) -> str:
    value = max(0, min(value, 23 * 60 + 59))
    return f"{value // 60:02d}:{value % 60:02d}"


def parse_date(value: Optional[str], fallback: Optional[date] = None) -> date:
    if not value:
        if fallback is None:
            raise ValueError("缺少日期")
        return fallback
    return datetime.strptime(value, "%Y-%m-%d").date()


def midpoint(cost) -> float:
    if cost is None:
        return 0.0
    return (float(cost.min) + float(cost.max)) / 2.0


def normalize_budget(plan: ItineraryPlan, intake: TripIntake) -> ItineraryPlan:
    travelers = max(1, intake.travelers)
    tickets = 0.0
    food = 0.0
    transport = 0.0
    for day in plan.days:
        daily = 0.0
        for item in day.items:
            cost = midpoint(item.cost_estimate)
            if item.type == "attraction":
                tickets += cost * travelers
                daily += cost * travelers
            elif item.type == "meal":
                food += cost * travelers
                daily += cost * travelers
            elif item.type == "transit":
                transport += cost
                daily += cost
        day.daily_cost_estimate.min = round(daily * 0.9, 0)
        day.daily_cost_estimate.max = round(daily * 1.15, 0)
    nights = max(0, len(plan.days) - 1)
    rooms = max(1, math.ceil(travelers / 2))
    lodging = nights * NIGHTLY_RATE.get(intake.budget_level, 650.0) * rooms
    other = round((tickets + food + transport) * 0.05, 0)
    # 分项先四舍五入，再由分项求和得到总额，避免展示时出现 1 元级对不上。
    rounded = {
        "lodging": round(lodging, 0),
        "food": round(food, 0),
        "transport": round(transport, 0),
        "tickets": round(tickets, 0),
        "other": round(other, 0),
    }
    total = sum(rounded.values())
    plan.budget = plan.budget.model_copy(update={"currency": "CNY", "total": total, **rounded})
    return plan


def demote_self_service_meals(plan: ItineraryPlan) -> List[str]:
    """把没有 POI 的自理用餐降级为备注，避免把酒店早餐等写成虚构餐厅。

    只处理“酒店早餐 / 自带干粮 / 沟内简餐”这类无需预订的场景；
    其余缺少 POI 的 meal 仍然会被校验拦截。
    """
    notes: List[str] = []
    for day in plan.days:
        for item in day.items:
            if item.type != "meal" or item.poi is not None:
                continue
            if not any(hint in item.title for hint in SELF_SERVICE_MEAL_HINTS):
                continue
            item.type = "note"
            notes.append(f"第 {day.day_index} 天「{item.title}」为自理用餐，已按备注展示")
    return notes


def dedupe_duplicate_attractions(plan: ItineraryPlan) -> List[str]:
    """去掉重复景点，保留第一次出现的那一项。

    模型偶尔会把同一个 POI 放进两天。与其整单拒绝（用户要等一轮重试），
    不如确定性地删掉后面的副本，并在 warnings 里说明。
    """
    seen: set[str] = set()
    notes: List[str] = []
    for day in plan.days:
        kept: List[PlanItem] = []
        for item in day.items:
            if item.type == "attraction" and item.poi is not None:
                if item.poi.amap_id in seen:
                    notes.append(f"第 {day.day_index} 天「{item.title}」与前面的景点重复，已自动去掉")
                    continue
                seen.add(item.poi.amap_id)
            kept.append(item)
        day.items = kept
    return notes


def validate_itinerary(
    plan: ItineraryPlan,
    intake: TripIntake,
    allowed_poi_ids: Iterable[str],
) -> Tuple[List[str], List[str]]:
    errors: List[str] = []
    warnings: List[str] = []
    allowed = set(allowed_poi_ids)

    if intake.days and len(plan.days) != intake.days:
        errors.append(f"行程天数应为 {intake.days} 天，实际为 {len(plan.days)} 天")

    try:
        start = parse_date(intake.start_date)
    except ValueError:
        start = None
    if start:
        for offset, day in enumerate(plan.days):
            expected = (start + timedelta(days=offset)).isoformat()
            if day.date != expected:
                errors.append(f"第 {day.day_index} 天日期应为 {expected}，实际为 {day.date}")
            if day.day_index != offset + 1:
                errors.append(f"第 {offset + 1} 个日程的 day_index 应为 {offset + 1}")

    attraction_ids: Dict[str, int] = {}
    meal_ids: Dict[str, int] = {}
    for day in plan.days:
        label = f"第 {day.day_index} 天"
        items = sorted(day.items, key=lambda item: time_to_minutes(item.start_time))
        previous_end: Optional[int] = None
        active_count = 0
        outdoor_items = 0
        full_day_attraction = False
        for item in items:
            start_min = time_to_minutes(item.start_time)
            end_min = time_to_minutes(item.end_time)
            if end_min <= start_min:
                errors.append(f"{label}「{item.title}」结束时间必须晚于开始时间")
            if item.type == "note":
                # 备注是提示性内容，允许与主活动时间重叠（例如“景区内简餐”）。
                continue
            if previous_end is not None and start_min < previous_end:
                errors.append(f"{label}「{item.title}」与上一项时间重叠")
            previous_end = max(previous_end or end_min, end_min)
            duration = end_min - start_min
            if item.type == "attraction":
                if duration > MAX_ATTRACTION_MINUTES:
                    errors.append(f"{label}「{item.title}」单项时长超过 10 小时")
                elif duration >= FULL_DAY_MINUTES:
                    full_day_attraction = True
                    warnings.append(f"{label}「{item.title}」按全天游览安排，建议保留用餐与休息时间")
            elif item.type != "transit" and duration > MAX_MEAL_MINUTES:
                errors.append(f"{label}「{item.title}」单项时长超过 5 小时")
            if item.type in {"attraction", "meal"}:
                active_count += 1
                if not item.poi:
                    errors.append(f"{label}「{item.title}」缺少 POI 信息")
                elif item.poi.amap_id not in allowed:
                    errors.append(f"{label}「{item.title}」的 POI 不在工具检索结果中")
                else:
                    if item.type == "attraction":
                        attraction_ids[item.poi.amap_id] = attraction_ids.get(item.poi.amap_id, 0) + 1
                        if "outdoor" in item.poi.category or _looks_outdoor(item.poi.category):
                            outdoor_items += 1
                    else:
                        meal_ids[item.poi.amap_id] = meal_ids.get(item.poi.amap_id, 0) + 1
                if item.type == "meal":
                    if not (11 * 60 <= start_min <= 14 * 60 or 17 * 60 <= start_min <= 21 * 60):
                        warnings.append(f"{label}「{item.title}」用餐时间不在常规午/晚餐时段")
            if item.type == "transit" and not item.transit:
                errors.append(f"{label}「{item.title}」缺少交通耗时信息")
        if active_count == 0:
            errors.append(f"{label} 至少需要 1 个景点或用餐安排")
        elif active_count == 1 and not full_day_attraction:
            warnings.append(f"{label} 只安排了 1 个主要活动，行程可能偏空")
        if active_count > 7:
            warnings.append(f"{label} 安排了 {active_count} 个主要活动，节奏可能偏紧")
        if previous_end is not None and items:
            span = previous_end - time_to_minutes(items[0].start_time)
            if span > 12 * 60:
                warnings.append(f"{label} 活动跨度超过 12 小时")
        weather = day.weather
        if weather and ("雨" in weather.condition) and outdoor_items > 0:
            warnings.append(f"{label} 有降雨，包含 {outdoor_items} 个户外地点，建议携带雨具或准备室内备选")

    duplicates = [poi_id for poi_id, count in attraction_ids.items() if count > 1]
    if duplicates:
        errors.append(f"行程中重复出现 {len(duplicates)} 个景点")
    repeated_meals = [poi_id for poi_id, count in meal_ids.items() if count > 2]
    if repeated_meals:
        warnings.append("部分餐厅在行程中重复出现超过 2 次")
    if plan.budget.total <= 0:
        errors.append("预算汇总必须大于 0")
    if not plan.summary.strip():
        warnings.append("行程摘要为空")
    return errors, warnings


def _looks_outdoor(category: str) -> bool:
    keywords = ("park", "street", "mountain", "landmark", "town", "village", "garden", "nightlife")
    lowered = (category or "").lower()
    return any(keyword in lowered for keyword in keywords)


def finalize_plan(plan: ItineraryPlan, intake: TripIntake, allowed_ids: Iterable[str]) -> Tuple[ItineraryPlan, List[str], List[str]]:
    demoted = demote_self_service_meals(plan)
    normalize_budget(plan, intake)
    errors, warnings = validate_itinerary(plan, intake, allowed_ids)
    combined = list(dict.fromkeys(demoted + warnings))
    plan.warnings = list(dict.fromkeys(plan.warnings + combined))
    return plan, errors, combined
