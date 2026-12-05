"""Deterministic five-dimension scoring for the offline evaluation suite.

The rubric lives in ``backend/eval_cases.json``.  This module turns it into
repeatable rules so every change to the planner or validator produces a
comparable report instead of a subjective review.
"""

from __future__ import annotations

from typing import Any, Dict, Iterable, List, Mapping, Sequence

from app.schemas import DayPlan, ItineraryPlan, PlanItem, TripIntake
from app.services.planning.validator import midpoint, time_to_minutes

DIMENSIONS: tuple[tuple[str, str], ...] = (
    ("place_truthfulness", "地点真实性"),
    ("route_feasibility", "路线可行性"),
    ("pace_fit", "节奏合理性"),
    ("budget_credibility", "预算可信度"),
    ("weather_fit", "天气适配"),
)

PASS_AVERAGE = 3.5
DEFAULT_TARGET_PASS_RATE = 0.8
MEAL_TYPES = {"attraction", "meal"}

# 单日景点总时长与主要活动数量上限，按节奏档位收紧。
# 上限按“attraction + meal 合计”计。每天固定两餐后，慢节奏仍留 3 个景点，
# 因此 relaxed 取 5 项 / 330 分钟，避免把正常的两餐三景判成过满。
PACE_LIMITS: Dict[str, tuple[int, int]] = {
    "relaxed": (330, 5),
    "balanced": (420, 6),
    "packed": (540, 8),
}

# 人均每日预算的合理量级，用来发现明显偏离档位的汇总错误。
BUDGET_BANDS: Dict[str, tuple[float, float]] = {
    "economy": (200.0, 900.0),
    "comfort": (300.0, 2000.0),
    "premium": (450.0, 3500.0),
}


def _clamp(value: int, low: int = 1, high: int = 5) -> int:
    return max(low, min(high, value))


def _active_items(day: DayPlan) -> List[PlanItem]:
    items = [item for item in day.items if item.type != "note"]
    return sorted(items, key=lambda item: time_to_minutes(item.start_time))


def score_place_truthfulness(
    plan: ItineraryPlan,
    allowed_ids: Iterable[str],
    errors: Sequence[str] = (),
) -> tuple[int, List[str]]:
    """POI 必须来自工具结果、坐标有效且景点不重复。"""
    allowed = {str(value) for value in allowed_ids}
    notes: List[str] = []
    seen: set[str] = set()
    for day in plan.days:
        for item in day.items:
            if item.type not in MEAL_TYPES:
                continue
            if item.poi is None:
                return 1, [f"第 {day.day_index} 天「{item.title}」缺少 POI"]
            poi = item.poi
            if str(poi.amap_id) not in allowed:
                return 1, [f"第 {day.day_index} 天「{item.title}」的 POI 不在工具结果中"]
            if not (-180 <= poi.lng <= 180 and -90 <= poi.lat <= 90):
                return 1, [f"第 {day.day_index} 天「{item.title}」坐标不可解析"]
            if item.type == "attraction":
                if poi.amap_id in seen:
                    return 1, [f"景点「{item.title}」在行程中重复出现"]
                seen.add(poi.amap_id)
    if any("POI" in error or "重复" in error for error in errors):
        return 1, ["结构校验报告了 POI 或重复景点问题"]
    if not seen:
        return 3, ["行程中没有可核验的景点"]
    return 5, notes


def score_route_feasibility(plan: ItineraryPlan, errors: Sequence[str] = ()) -> tuple[int, List[str]]:
    """相邻主要活动之间应有交通项，且时间不能重叠。"""
    if any("重叠" in error or "结束时间" in error for error in errors):
        return 1, ["行程存在时间重叠或起止时间异常"]
    notes: List[str] = []
    legs = 0
    covered = 0
    for day in plan.days:
        ordered = _active_items(day)
        poi_items = [item for item in ordered if item.type in MEAL_TYPES]
        for previous, following in zip(poi_items, poi_items[1:]):
            legs += 1
            start = time_to_minutes(previous.end_time)
            end = time_to_minutes(following.start_time)
            between = [
                item
                for item in ordered
                if item.type == "transit"
                and start <= time_to_minutes(item.start_time)
                and time_to_minutes(item.end_time) <= end
                and item.transit is not None
            ]
            if between:
                covered += 1
        for item in ordered:
            if item.type == "transit" and item.transit is None:
                notes.append(f"第 {day.day_index} 天「{item.title}」缺少交通方式与耗时")
                return 2, notes
    if legs == 0:
        return 4, ["没有可核验的跨点路线"]
    ratio = covered / legs
    if ratio >= 1:
        return 5, notes
    if ratio >= 0.9:
        return 4, notes + [f"{legs - covered}/{legs} 段路线缺少交通耗时"]
    if ratio >= 0.7:
        return 3, notes + [f"{legs - covered}/{legs} 段路线缺少交通耗时"]
    if ratio >= 0.5:
        return 2, notes + [f"{legs - covered}/{legs} 段路线缺少交通耗时"]
    return 1, notes + [f"仅 {covered}/{legs} 段路线有交通耗时"]


def score_pace_fit(plan: ItineraryPlan, intake: TripIntake) -> tuple[int, List[str]]:
    """单日强度与节奏档位匹配，并预留午餐和晚餐时段。"""
    max_minutes, max_items = PACE_LIMITS.get(intake.pace, PACE_LIMITS["balanced"])
    score = 5
    notes: List[str] = []
    for day in plan.days:
        ordered = _active_items(day)
        attraction_minutes = sum(
            time_to_minutes(item.end_time) - time_to_minutes(item.start_time)
            for item in ordered
            if item.type == "attraction"
        )
        active_count = sum(1 for item in ordered if item.type in MEAL_TYPES)
        if attraction_minutes > max_minutes:
            score -= 1
            notes.append(
                f"第 {day.day_index} 天景点时长 {attraction_minutes} 分钟，超出 {intake.pace} 档上限 {max_minutes} 分钟"
            )
        if active_count > max_items:
            score -= 1
            notes.append(f"第 {day.day_index} 天安排 {active_count} 个主要活动，超出 {intake.pace} 档上限 {max_items} 个")
        meal_starts = [
            time_to_minutes(item.start_time) for item in ordered if item.type == "meal"
        ]
        if not any(11 * 60 <= value <= 14 * 60 for value in meal_starts):
            score -= 1
            notes.append(f"第 {day.day_index} 天未预留午餐时段")
        if not any(17 * 60 <= value <= 21 * 60 for value in meal_starts):
            score -= 1
            notes.append(f"第 {day.day_index} 天未预留晚餐时段")
        if ordered:
            span = time_to_minutes(ordered[-1].end_time) - time_to_minutes(ordered[0].start_time)
            if span > 13 * 60:
                score -= 1
                notes.append(f"第 {day.day_index} 天活动跨度 {span} 分钟，偏长")
    return _clamp(score), notes


def score_budget_credibility(plan: ItineraryPlan, intake: TripIntake) -> tuple[int, List[str]]:
    """分项与总额一致，且人均每日花费处于预算档位的合理量级。"""
    budget = plan.budget
    notes: List[str] = []
    if budget.total <= 0:
        return 1, ["预算汇总必须大于 0"]
    score = 5
    parts = round(budget.lodging) + round(budget.food) + round(budget.transport) + round(budget.tickets) + round(budget.other)
    tolerance = max(1.0, budget.total * 0.005)
    if abs(parts - budget.total) > tolerance:
        score -= 2
        notes.append(f"分项合计 {parts} 元与总预算 {budget.total} 元不一致")
    travelers = max(1, intake.travelers)
    days = max(1, len(plan.days))
    per_person_day = budget.total / travelers / days
    low, high = BUDGET_BANDS.get(intake.budget_level, BUDGET_BANDS["comfort"])
    if not low <= per_person_day <= high:
        score -= 1
        notes.append(
            f"人均每日 {per_person_day:.0f} 元超出 {intake.budget_level} 档参考区间 {low:.0f}-{high:.0f} 元"
        )
    mismatched = 0
    for day in plan.days:
        item_total = sum(
            midpoint(item.cost_estimate) * (travelers if item.type in MEAL_TYPES else 1)
            for item in day.items
        )
        if item_total <= 0:
            continue
        daily = day.daily_cost_estimate
        daily_mid = (float(daily.min) + float(daily.max)) / 2
        if not 0.7 * item_total <= daily_mid <= 1.4 * item_total:
            mismatched += 1
    if mismatched:
        score -= 1 if mismatched == 1 else 2
        notes.append(f"{mismatched} 天的每日预算与项目费用估算不一致")
    return _clamp(score), notes


def score_weather_fit(plan: ItineraryPlan) -> tuple[int, List[str]]:
    """预报窗口内使用预报，其余使用季节提示，且温度区间自洽。"""
    notes: List[str] = []
    with_weather = 0
    suspicious = 0
    for day in plan.days:
        weather = day.weather
        if weather is None:
            continue
        with_weather += 1
        if not weather.condition.strip():
            suspicious += 1
            notes.append(f"第 {day.day_index} 天天气描述为空")
        if weather.temp_min > weather.temp_max:
            suspicious += 1
            notes.append(f"第 {day.day_index} 天最低温高于最高温")
        if not -50 <= weather.temp_min <= 50 or not -50 <= weather.temp_max <= 50:
            suspicious += 1
            notes.append(f"第 {day.day_index} 天温度超出合理范围")
        if weather.source == "seasonal" and weather.temp_max - weather.temp_min > 25:
            notes.append(f"第 {day.day_index} 天季节温差提示跨度较大")
    if suspicious >= 2:
        return 1, notes
    if suspicious == 1:
        return 2, notes
    if with_weather == 0:
        return 3, ["行程未包含天气信息"]
    if with_weather < len(plan.days):
        return 4, notes + [f"仅 {with_weather}/{len(plan.days)} 天包含天气信息"]
    return 5, notes


def evaluate_quality(
    plan: ItineraryPlan,
    intake: TripIntake,
    allowed_ids: Iterable[str],
    errors: Sequence[str] = (),
) -> Dict[str, Any]:
    """Score one itinerary and decide whether it clears the rubric."""
    allowed = list(allowed_ids)
    scorers = {
        "place_truthfulness": lambda: score_place_truthfulness(plan, allowed, errors),
        "route_feasibility": lambda: score_route_feasibility(plan, errors),
        "pace_fit": lambda: score_pace_fit(plan, intake),
        "budget_credibility": lambda: score_budget_credibility(plan, intake),
        "weather_fit": lambda: score_weather_fit(plan),
    }
    dimensions = []
    for key, label in DIMENSIONS:
        score, notes = scorers[key]()
        dimensions.append({"key": key, "label": label, "score": score, "notes": notes})
    average = round(sum(item["score"] for item in dimensions) / len(dimensions), 2)
    minimum = min(item["score"] for item in dimensions)
    return {
        "dimensions": dimensions,
        "average_score": average,
        "min_score": minimum,
        "passed": minimum > 1 and average >= PASS_AVERAGE,
    }


def aggregate_quality(
    results: Sequence[Mapping[str, Any]],
    *,
    target_pass_rate: float = DEFAULT_TARGET_PASS_RATE,
    structural_pass_rate: float = 1.0,
) -> Dict[str, Any]:
    """Aggregate scored cases into the release gate summary."""
    total = len(results)
    passed = [result for result in results if bool(result.get("passed"))]
    average_scores: Dict[str, float] = {}
    for key, _ in DIMENSIONS:
        values = [
            float(entry.get("score") or 0)
            for result in results
            for entry in result.get("quality", {}).get("dimensions", [])
            if entry.get("key") == key
        ]
        average_scores[key] = round(sum(values) / len(values), 2) if values else 0.0
    quality_pass_rate = round(len(passed) / total, 3) if total else 0.0
    overall_pass_rate = round(quality_pass_rate * structural_pass_rate, 3) if total else 0.0
    return {
        "cases": total,
        "quality_pass_count": len(passed),
        "quality_pass_rate": quality_pass_rate,
        "structural_pass_rate": structural_pass_rate,
        "overall_pass_rate": overall_pass_rate,
        "target_pass_rate": target_pass_rate,
        "average_scores": average_scores,
        "failed_case_ids": [str(result.get("id")) for result in results if not result.get("passed")],
        "gate_passed": bool(total) and structural_pass_rate >= 1.0 and quality_pass_rate >= target_pass_rate,
    }
