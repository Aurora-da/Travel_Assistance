from __future__ import annotations

import pytest
from pydantic import ValidationError

from app.schemas import CostEstimate, DayPlan, ItineraryPlan, POI, PlanItem, TransitInfo, TripIntake
from app.services import demo_data
from app.services.validator import finalize_plan, normalize_budget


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
