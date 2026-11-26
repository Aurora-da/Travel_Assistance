from __future__ import annotations

import asyncio
from dataclasses import replace

from app.config import get_settings
from app.schemas import CostEstimate, DayPlan, ItineraryPlan, PlanItem, POI, TripIntake
from app.services.eval_report import (
    DIMENSIONS,
    aggregate_quality,
    evaluate_quality,
    score_budget_credibility,
    score_pace_fit,
    score_place_truthfulness,
    score_route_feasibility,
    score_weather_fit,
)
from app.services.planner import build_demo_itinerary
from app.services.tools import ToolBox
from app.services.validator import finalize_plan, normalize_budget


def _demo_case() -> tuple[ItineraryPlan, TripIntake, set[str]]:
    intake = TripIntake(
        departure_city="重庆",
        destination="成都",
        start_date="2026-12-01",
        days=3,
        travelers=2,
        budget_level="comfort",
        pace="balanced",
        interests=["美食", "人文"],
    )
    settings = replace(get_settings(), demo_mode=True)

    async def run() -> tuple[ItineraryPlan, set[str]]:
        toolbox = ToolBox(settings)
        try:
            plan = await build_demo_itinerary(intake, toolbox)
            allowed_ids = toolbox.allowed_ids()
            plan, errors, _ = finalize_plan(plan, intake, allowed_ids)
            assert errors == []
            return plan, allowed_ids
        finally:
            await toolbox.close()

    plan, allowed = asyncio.run(run())
    return plan, intake, allowed


def test_relaxed_pace_tolerates_two_meals_and_three_sights() -> None:
    intake = TripIntake(destination="成都", start_date="2026-12-01", days=2, pace="relaxed")
    sights = [
        PlanItem(
            id=f"a{index}",
            type="attraction",
            title=f"景点{index}",
            start_time=start,
            end_time=end,
            poi=POI(amap_id=f"a{index}", name=f"景点{index}", lng=104.0, lat=30.6),
            cost_estimate=CostEstimate(min=20, max=40),
        )
        for index, (start, end) in enumerate(
            [("09:00", "10:30"), ("11:00", "12:00"), ("14:00", "16:00")], start=1
        )
    ]
    meals = [
        PlanItem(
            id="lunch",
            type="meal",
            title="午餐",
            start_time="12:15",
            end_time="13:15",
            poi=POI(amap_id="m1", name="午餐", lng=104.0, lat=30.6),
            cost_estimate=CostEstimate(min=60, max=90),
        ),
        PlanItem(
            id="dinner",
            type="meal",
            title="晚餐",
            start_time="17:30",
            end_time="18:30",
            poi=POI(amap_id="m2", name="晚餐", lng=104.0, lat=30.6),
            cost_estimate=CostEstimate(min=80, max=120),
        ),
    ]
    plan = ItineraryPlan(
        title="慢节奏成都",
        summary="测试",
        destination="成都",
        days=[DayPlan(day_index=1, date="2026-12-01", theme="市区", items=sights[:2] + meals)],
    )
    score, notes = score_pace_fit(plan, intake)
    assert score >= 4, notes

    plan.days.append(DayPlan(day_index=2, date="2026-12-02", theme="补全", items=[sights[2], meals[0].model_copy(deep=True), meals[1].model_copy(deep=True)]))
    score, notes = score_pace_fit(plan, intake)
    assert score >= 4, notes


def test_demo_plan_scores_full_marks_on_every_dimension() -> None:
    plan, intake, allowed = _demo_case()
    quality = evaluate_quality(plan, intake, allowed)

    assert [item["key"] for item in quality["dimensions"]] == [key for key, _ in DIMENSIONS]
    assert [item["score"] for item in quality["dimensions"]] == [5, 5, 5, 5, 5]
    assert quality["average_score"] == 5.0
    assert quality["passed"] is True


def test_fabricated_poi_is_a_blocking_failure() -> None:
    plan, intake, allowed = _demo_case()
    plan.days[0].items[0].poi.amap_id = "amap-fabricated"

    score, notes = score_place_truthfulness(plan, allowed)
    assert score == 1
    assert any("不在工具结果中" in note for note in notes)

    quality = evaluate_quality(plan, intake, allowed)
    assert quality["passed"] is False
    assert quality["min_score"] == 1


def test_time_overlap_is_a_blocking_route_failure() -> None:
    plan, _, _ = _demo_case()
    score, _ = score_route_feasibility(plan, ["第 1 天「测试景点」与上一项时间重叠"])
    assert score == 1


def test_route_coverage_drops_when_transit_items_disappear() -> None:
    plan, _, _ = _demo_case()
    for day in plan.days:
        day.items = [item for item in day.items if item.type != "transit"]

    score, notes = score_route_feasibility(plan)
    assert score < 5
    assert any("交通耗时" in note for note in notes)


def test_pace_score_penalises_overlong_relaxed_day() -> None:
    plan, intake, _ = _demo_case()
    relaxed = intake.model_copy(update={"pace": "relaxed"})
    first_attraction = next(item for item in plan.days[0].items if item.type == "attraction")
    first_attraction.end_time = "16:00"

    score, notes = score_pace_fit(plan, relaxed)
    assert score <= 4
    assert any("超出 relaxed 档上限" in note for note in notes)


def test_budget_requires_parts_to_match_total() -> None:
    plan, intake, _ = _demo_case()
    plan.budget.total += 100

    score, notes = score_budget_credibility(plan, intake)
    assert score <= 3
    assert any("不一致" in note for note in notes)


def test_normalized_budget_totals_sum_rounded_parts() -> None:
    plan = ItineraryPlan(
        title="舍入测试",
        summary="测试",
        destination="成都",
        days=[
            DayPlan(
                day_index=1,
                date="2026-12-01",
                items=[
                    PlanItem(
                        type="attraction",
                        title="门票",
                        start_time="09:00",
                        end_time="10:00",
                        poi=POI(amap_id="a1", name="门票", lng=104.0, lat=30.6),
                        cost_estimate=CostEstimate(min=33.33, max=33.33),
                    )
                ],
            )
        ],
    )
    normalize_budget(plan, TripIntake(destination="成都", start_date="2026-12-01", days=2, travelers=3))
    budget = plan.budget
    parts = round(budget.lodging) + round(budget.food) + round(budget.transport) + round(budget.tickets) + round(budget.other)
    assert budget.total == parts


def test_invalid_weather_temperature_is_penalised() -> None:
    plan, _, _ = _demo_case()
    weather = plan.days[0].weather
    assert weather is not None
    weather.temp_min = 30
    weather.temp_max = 10

    score, notes = score_weather_fit(plan)
    assert score <= 2
    assert any("最低温高于最高温" in note for note in notes)


def _result(case_id: str, passed: bool) -> dict:
    score = 5 if passed else 1
    return {
        "id": case_id,
        "passed": passed,
        "quality": {
            "dimensions": [{"key": key, "label": label, "score": score, "notes": []} for key, label in DIMENSIONS]
        },
    }


def test_quality_gate_uses_eighty_percent_threshold() -> None:
    at_threshold = aggregate_quality([_result(f"c{index}", index < 8) for index in range(10)])
    assert at_threshold["quality_pass_rate"] == 0.8
    assert at_threshold["gate_passed"] is True

    below_threshold = aggregate_quality([_result(f"c{index}", index < 7) for index in range(10)])
    assert below_threshold["gate_passed"] is False
    assert len(below_threshold["failed_case_ids"]) == 3


def test_quality_gate_requires_full_structural_pass_rate() -> None:
    results = [_result(f"c{index}", index < 9) for index in range(10)]
    summary = aggregate_quality(results, structural_pass_rate=0.9)
    assert summary["quality_pass_rate"] == 0.9
    assert summary["gate_passed"] is False
