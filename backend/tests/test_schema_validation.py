from __future__ import annotations

import pytest
from pydantic import ValidationError

from app.schemas import (
    CostEstimate,
    DayPlan,
    ItineraryPlan,
    POI,
    PlanItem,
    PriceSource,
    TransitInfo,
    TripIntake,
    VisitCheck,
)
from app.services import demo_data
from app.services.validator import dedupe_duplicate_attractions, finalize_plan, normalize_budget


def poi(poi_id: str, name: str = "测试地点", category: str = "museum") -> POI:
    return POI(amap_id=poi_id, name=name, address="测试地址", lng=104.0, lat=30.6, category=category)


def item(item_id: str, item_type: str, start: str, end: str, poi_value: POI | None = None, cost=(0, 0)) -> PlanItem:
    return PlanItem(
        id=item_id,
        type=item_type,
        title=poi_value.name if poi_value else item_id,
        start_time=start,
        end_time=end,
        poi=poi_value,
        cost_estimate=CostEstimate(min=cost[0], max=cost[1]),
        transit=TransitInfo(mode="walk", distance_m=500, duration_min=8) if item_type == "transit" else None,
    )


def build_plan(days: int = 2, travelers_attraction_ids: list[str] | None = None) -> ItineraryPlan:
    attraction_ids = travelers_attraction_ids or [f"a{i}" for i in range(1, days + 1)]
    day_plans = []
    for index in range(days):
        day_plans.append(
            DayPlan(
                day_index=index + 1,
                date=f"2026-12-0{index + 1}",
                theme="测试主题",
                items=[
                    item(f"t{index}-1", "attraction", "09:00", "11:00", poi(attraction_ids[index]), (100, 100)),
                    item(f"t{index}-2", "transit", "11:00", "11:20", None, (20, 20)),
                    item(f"t{index}-3", "meal", "12:00", "13:00", poi(f"m{index + 1}", "测试餐厅", "food"), (50, 50)),
                ],
            )
        )
    return ItineraryPlan(title="测试行程", summary="用于单元测试", destination="成都", days=day_plans)


def test_intake_defaults_and_bounds():
    intake = TripIntake(destination="成都", start_date="2026-12-01")
    assert intake.days == 3
    assert intake.travelers == 2
    assert intake.budget_level == "comfort"
    assert intake.pace == "balanced"
    assert intake.ready_for_generation()

    with pytest.raises(ValidationError):
        TripIntake(destination="成都", start_date="2026-12-01", days=8)
    with pytest.raises(ValidationError):
        TripIntake(destination="成都", start_date="2026-12-01", travelers=0)


def test_missing_fields_and_undecided_destination():
    intake = TripIntake(undecided_destination=True, start_date="2026-12-01")
    assert "destination" not in intake.missing_fields()
    assert not intake.ready_for_generation()
    assert set(TripIntake().missing_fields()) == {"destination", "start_date"}


def test_budget_normalization_multiplies_item_costs_by_travelers():
    intake = TripIntake(destination="成都", start_date="2026-12-01", days=2, travelers=3)
    plan = build_plan(days=2)
    normalize_budget(plan, intake)
    assert plan.budget.tickets == 600
    assert plan.budget.food == 300
    assert plan.budget.transport == 40
    assert plan.budget.lodging == 1300
    assert plan.budget.other == 47
    assert plan.budget.total == 2287
    assert plan.days[0].daily_cost_estimate.min > 0


def test_validation_rejects_time_overlap():
    intake = TripIntake(destination="成都", start_date="2026-12-01", days=2, travelers=2)
    plan = build_plan(days=2)
    plan.days[0].items[1].start_time = "10:30"
    plan.days[0].items[1].end_time = "11:00"
    _, errors, _ = finalize_plan(plan, intake, {"a1", "a2", "m1", "m2"})
    assert any("时间重叠" in error for error in errors)


def test_validation_rejects_duplicate_attractions_and_unknown_poi():
    intake = TripIntake(destination="成都", start_date="2026-12-01", days=2, travelers=2)
    plan = build_plan(days=2, travelers_attraction_ids=["a1", "a1"])
    _, errors, _ = finalize_plan(plan, intake, {"a1", "m1", "m2"})
    assert any("重复" in error for error in errors)

    plan = build_plan(days=2)
    _, errors, _ = finalize_plan(plan, intake, {"a1", "m1", "m2"})
    assert any("不在工具检索结果中" in error for error in errors)


def test_dedupe_drops_repeated_attractions_and_keeps_plan_valid():
    intake = TripIntake(destination="成都", start_date="2026-12-01", days=2, travelers=2)
    plan = build_plan(days=2, travelers_attraction_ids=["a1", "a1"])
    notes = dedupe_duplicate_attractions(plan)

    assert notes and "重复" in notes[0]
    attractions = [
        item.poi.amap_id for day in plan.days for item in day.items if item.type == "attraction"
    ]
    assert attractions.count("a1") == 1
    _, errors, _ = finalize_plan(plan, intake, {"a1", "m1", "m2"})
    assert not any("重复" in error for error in errors)


def test_validation_rejects_wrong_day_count_and_dates():
    intake = TripIntake(destination="成都", start_date="2026-12-01", days=3, travelers=2)
    plan = build_plan(days=2)
    _, errors, _ = finalize_plan(plan, intake, {"a1", "a2", "m1", "m2"})
    assert any("行程天数" in error for error in errors)

    plan = build_plan(days=2)
    plan.days[1].date = "2026-12-09"
    _, errors, _ = finalize_plan(plan, intake, {"a1", "a2", "m1", "m2"})
    assert any("日期应为" in error for error in errors)


def test_meal_outside_normal_window_is_warning():
    intake = TripIntake(destination="成都", start_date="2026-12-01", days=2, travelers=2)
    plan = build_plan(days=2)
    plan.days[0].items[2].start_time = "15:30"
    plan.days[0].items[2].end_time = "16:30"
    _, errors, warnings = finalize_plan(plan, intake, {"a1", "a2", "m1", "m2"})
    assert not errors
    assert any("用餐时间" in warning for warning in warnings)


@pytest.mark.parametrize("month", [1, 4, 7, 10])
def test_recommendations_only_include_supported_cities(month: int):
    candidates = demo_data.recommend_destinations("上海", month)
    assert len(candidates) == 3
    assert all(candidate["city"] in demo_data.supported_cities() for candidate in candidates)
    assert all(candidate["city"] != "上海" for candidate in candidates)


def test_full_day_attraction_is_warning_not_error():
    intake = TripIntake(destination="九寨沟", start_date="2026-12-01", days=2, travelers=2)
    plan = build_plan(days=2)
    plan.days[0].items = [
        item("long", "attraction", "09:00", "17:00", poi("a1", "九寨沟风景名胜区"), (100, 200)),
        item("lunch-note", "note", "12:00", "13:00", None),
    ]
    _, errors, warnings = finalize_plan(plan, intake, {"a1", "a2", "m1", "m2"})
    assert not errors
    assert any("全天游览" in warning for warning in warnings)
    assert not any("只安排了 1 个" in warning for warning in warnings)


def test_attraction_longer_than_ten_hours_is_still_rejected():
    intake = TripIntake(destination="九寨沟", start_date="2026-12-01", days=2, travelers=2)
    plan = build_plan(days=2)
    plan.days[0].items[0].start_time = "07:00"
    plan.days[0].items[0].end_time = "19:00"
    _, errors, _ = finalize_plan(plan, intake, {"a1", "a2", "m1", "m2"})
    assert any("超过 10 小时" in error for error in errors)


def test_self_service_meal_without_poi_becomes_note():
    intake = TripIntake(destination="九寨沟", start_date="2026-12-01", days=2, travelers=2)
    plan = build_plan(days=2)
    plan.days[0].items[2] = PlanItem(
        id="breakfast",
        type="meal",
        title="早餐（住处/沟口简餐）",
        start_time="07:30",
        end_time="08:00",
    )
    _, errors, warnings = finalize_plan(plan, intake, {"a1", "a2", "m1", "m2"})
    assert not errors
    assert plan.days[0].items[2].type == "note"
    assert any("自理用餐" in warning for warning in warnings)


def test_restaurant_meal_without_poi_is_still_rejected():
    intake = TripIntake(destination="九寨沟", start_date="2026-12-01", days=2, travelers=2)
    plan = build_plan(days=2)
    plan.days[0].items[2] = PlanItem(
        id="dinner",
        type="meal",
        title="晚餐：某某餐厅",
        start_time="18:00",
        end_time="19:00",
    )
    _, errors, _ = finalize_plan(plan, intake, {"a1", "a2", "m1", "m2"})
    assert any("缺少 POI" in error for error in errors)


def test_note_may_overlap_with_main_activity():
    intake = TripIntake(destination="九寨沟", start_date="2026-12-01", days=2, travelers=2)
    plan = build_plan(days=2)
    plan.days[0].items.append(
        PlanItem(
            id="self-catering",
            type="note",
            title="沟内简餐/自带干粮",
            start_time="12:00",
            end_time="13:00",
        )
    )
    _, errors, _ = finalize_plan(plan, intake, {"a1", "a2", "m1", "m2"})
    assert not any("时间重叠" in error for error in errors)

def test_full_day_attraction_up_to_ten_hours_is_allowed():
    intake = TripIntake(destination="成都", start_date="2026-12-01", days=2, travelers=2)
    plan = build_plan(days=2)
    plan.days[0].items = [
        item("full-day", "attraction", "09:00", "17:00", poi("a-full"), (100, 100)),
    ]
    _, errors, warnings = finalize_plan(plan, intake, {"a-full", "a2", "m2"})
    assert errors == []
    assert any("全天游览" in warning for warning in warnings)


def test_attraction_longer_than_ten_hours_is_rejected():
    intake = TripIntake(destination="成都", start_date="2026-12-01", days=2, travelers=2)
    plan = build_plan(days=2)
    plan.days[0].items = [
        item("too-long", "attraction", "08:00", "18:30", poi("a-long"), (100, 100)),
    ]
    _, errors, _ = finalize_plan(plan, intake, {"a-long", "a2", "m2"})
    assert any("超过 10 小时" in error for error in errors)


def test_self_service_meal_without_poi_is_demoted_to_note():
    intake = TripIntake(destination="成都", start_date="2026-12-01", days=2, travelers=2)
    plan = build_plan(days=2)
    plan.days[0].items = [
        item("morning", "attraction", "09:00", "11:00", poi("a1"), (100, 100)),
        item("breakfast", "meal", "11:30", "12:10", None, (30, 30)),
    ]
    plan.days[0].items[1].title = "酒店早餐"
    final_plan, errors, warnings = finalize_plan(plan, intake, {"a1", "a2", "m2"})
    assert errors == []
    assert final_plan.days[0].items[1].type == "note"
    assert any("自理用餐" in warning for warning in warnings)


def test_budget_total_equals_sum_of_rounded_parts():
    intake = TripIntake(destination="成都", start_date="2026-12-01", days=2, travelers=3)
    plan = build_plan(days=2)
    for day in plan.days:
        for entry in day.items:
            entry.cost_estimate.min = 33.33
            entry.cost_estimate.max = 33.33
    normalize_budget(plan, intake)
    budget = plan.budget
    parts = round(budget.lodging) + round(budget.food) + round(budget.transport) + round(budget.tickets) + round(budget.other)
    assert budget.total == parts

def test_old_plan_items_load_without_new_fields():
    legacy = {
        "id": "old-1",
        "type": "attraction",
        "title": "旧行程项",
        "start_time": "09:00",
        "end_time": "11:00",
        "cost_estimate": {"min": 50, "max": 80},
    }
    parsed = PlanItem.model_validate(legacy)
    assert parsed.visit_check is None
    assert parsed.cost_estimate is not None
    assert parsed.cost_estimate.source.kind == "estimate"
    assert parsed.cost_estimate.source.confidence == "low"
    assert parsed.poi is None


def test_official_price_without_provenance_falls_back_to_estimate():
    intake = TripIntake(destination="成都", start_date="2026-12-01", days=2, travelers=2)
    plan = build_plan(days=2)
    plan.days[0].items[0].cost_estimate.source = PriceSource(kind="official")
    final_plan, _, _ = finalize_plan(plan, intake, {"a1", "a2", "m1", "m2"})
    source = final_plan.days[0].items[0].cost_estimate.source
    assert source.kind == "estimate"
    assert source.confidence == "low"
    assert source.source_name == "行程估算"


def test_platform_price_without_provenance_falls_back_to_estimate():
    intake = TripIntake(destination="成都", start_date="2026-12-01", days=2, travelers=2)
    plan = build_plan(days=2)
    plan.days[0].items[0].cost_estimate.source = PriceSource(kind="platform", confidence="medium")
    final_plan, _, _ = finalize_plan(plan, intake, {"a1", "a2", "m1", "m2"})
    source = final_plan.days[0].items[0].cost_estimate.source
    assert source.kind == "estimate"
    assert source.confidence == "low"


def test_non_http_price_source_url_is_dropped():
    intake = TripIntake(destination="成都", start_date="2026-12-01", days=2, travelers=2)
    plan = build_plan(days=2)
    plan.days[0].items[0].cost_estimate.source = PriceSource(
        kind="official", source_name="景区官网", source_url="ftp://example.com/price"
    )
    final_plan, _, _ = finalize_plan(plan, intake, {"a1", "a2", "m1", "m2"})
    source = final_plan.days[0].items[0].cost_estimate.source
    assert source.source_url is None
    assert source.kind == "official"
    assert source.source_name == "景区官网"
    assert source.confidence == "high"


def test_meal_with_amap_avg_cost_uses_platform_reference():
    intake = TripIntake(destination="成都", start_date="2026-12-01", days=2, travelers=2)
    plan = build_plan(days=2)
    plan.days[0].items[2].poi.avg_cost = 60
    final_plan, _, warnings = finalize_plan(plan, intake, {"a1", "a2", "m1", "m2"})
    meal = final_plan.days[0].items[2]
    assert meal.cost_estimate.source.kind == "platform"
    assert meal.cost_estimate.source.source_name == "高德参考人均"
    assert meal.cost_estimate.min <= 60 <= meal.cost_estimate.max
    assert any("高德参考人均" in warning for warning in warnings)
    assert any("高德参考人均" in tip for tip in meal.tips)


def _plan_with_visit_check(**check_fields) -> ItineraryPlan:
    plan = build_plan(days=2)
    plan.days[0].items[0].visit_check = VisitCheck(**check_fields)
    return plan


def test_visit_check_uses_amap_opening_hours():
    intake = TripIntake(destination="成都", start_date="2026-12-01", days=2, travelers=2)
    plan = build_plan(days=2)
    plan.days[0].items[0].poi.opening_hours = "09:00-17:00"
    final_plan, errors, _ = finalize_plan(plan, intake, {"a1", "a2", "m1", "m2"})
    check = final_plan.days[0].items[0].visit_check
    assert check is not None
    assert check.opening_hours == "09:00-17:00"
    assert check.source_name == "高德地点信息"
    assert check.confidence == "low"
    assert errors == []


def test_high_confidence_closed_day_is_error():
    intake = TripIntake(destination="成都", start_date="2026-12-01", days=2, travelers=2)
    plan = _plan_with_visit_check(
        closed_days=[1], confidence="high", source_name="景区官网"
    )
    _, errors, _ = finalize_plan(plan, intake, {"a1", "a2", "m1", "m2"})
    assert any("闭馆" in error for error in errors)


def test_low_confidence_closed_day_is_warning():
    intake = TripIntake(destination="成都", start_date="2026-12-01", days=2, travelers=2)
    plan = _plan_with_visit_check(closed_days=[1], confidence="low")
    _, errors, warnings = finalize_plan(plan, intake, {"a1", "a2", "m1", "m2"})
    assert not errors
    assert any("闭馆" in warning for warning in warnings)


def test_visit_outside_opening_hours_flags_by_confidence():
    intake = TripIntake(destination="成都", start_date="2026-12-01", days=2, travelers=2)
    plan = _plan_with_visit_check(
        opening_hours="13:00-17:00", confidence="high", source_name="景区官网"
    )
    _, errors, _ = finalize_plan(plan, intake, {"a1", "a2", "m1", "m2"})
    assert any("开放时间" in error for error in errors)

    plan = _plan_with_visit_check(opening_hours="13:00-17:00", confidence="low")
    _, errors, warnings = finalize_plan(plan, intake, {"a1", "a2", "m1", "m2"})
    assert not errors
    assert any("开放时间" in warning for warning in warnings)


def test_visit_inside_opening_hours_has_no_visit_issue():
    intake = TripIntake(destination="成都", start_date="2026-12-01", days=2, travelers=2)
    plan = _plan_with_visit_check(
        opening_hours="08:00-18:00", confidence="high", source_name="景区官网"
    )
    _, errors, warnings = finalize_plan(plan, intake, {"a1", "a2", "m1", "m2"})
    assert not any("开放时间" in message for message in errors + warnings)


def test_reservation_requirement_adds_tip_and_warning():
    intake = TripIntake(destination="成都", start_date="2026-12-01", days=2, travelers=2)
    plan = _plan_with_visit_check(reservation_required=True, confidence="high", source_name="景区官网")
    final_plan, errors, warnings = finalize_plan(plan, intake, {"a1", "a2", "m1", "m2"})
    entry = final_plan.days[0].items[0]
    assert not errors
    assert any("预约" in tip for tip in entry.tips)
    assert any("预约" in warning for warning in warnings)
