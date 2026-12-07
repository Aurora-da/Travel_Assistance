from __future__ import annotations

from typing import Dict, List, Set, Tuple

from app.schemas import CostEstimate, DayPlan, ItineraryOperation, ItineraryPlan, PlanItem, TransitInfo, TripIntake
from app.services.planning import demo_data
from app.services.planning.tools import ToolBox
from app.services.planning.validator import finalize_plan, minutes_to_time, time_to_minutes


class ValidationFailed(ValueError):
    def __init__(self, issues: List[str]) -> None:
        """记录校验失败的具体问题列表，便于接口层展示给用户。"""
        super().__init__("行程校验未通过")
        self.issues = issues


async def apply_operations(
    plan: ItineraryPlan,
    operations: List[ItineraryOperation],
    intake: TripIntake,
    toolbox: ToolBox,
) -> ItineraryPlan:
    """依次应用增删改移等行程操作，重排受影响日期并执行最终校验。"""
    updated = plan.model_copy(deep=True)
    affected: Set[int] = set()
    allowed_poi_ids = set(toolbox.allowed_ids())

    for operation in operations:
        if operation.op == "remove_item":
            day_index, item = _find_item(updated, operation.item_id)
            if item is None:
                raise ValidationFailed(["未找到要删除的行程项"])
            updated.days[day_index].items = [
                item for item in updated.days[day_index].items if item.id != operation.item_id
            ]
            affected.add(day_index)
        elif operation.op == "move_item":
            source_index, item = _find_item(updated, operation.item_id)
            if item is None or item.type in {"transit"}:
                raise ValidationFailed(["只能移动景点、餐饮或住宿项"])
            target_index = (operation.to_day_index or source_index + 1) - 1
            if target_index < 0 or target_index >= len(updated.days):
                raise ValidationFailed(["目标日期超出范围"])
            updated.days[source_index].items = [
                current for current in updated.days[source_index].items if current.id != item.id
            ]
            target_items = [current for current in updated.days[target_index].items if current.type != "transit"]
            hotel = [current for current in target_items if current.type == "hotel_area"]
            target_items = [current for current in target_items if current.type != "hotel_area"]
            position = operation.position if operation.position is not None else len(target_items)
            target_items.insert(min(position, len(target_items)), item)
            updated.days[target_index].items = target_items + hotel
            affected.add(source_index)
            affected.add(target_index)
        elif operation.op == "replace_item":
            day_index, item = _find_item(updated, operation.item_id)
            if item is None or operation.poi is None:
                raise ValidationFailed(["替换操作缺少行程项或地点"])
            replacement = _item_from_poi(item, operation.poi)
            updated.days[day_index].items = [
                replacement if current.id == item.id else current for current in updated.days[day_index].items
            ]
            affected.add(day_index)
        elif operation.op == "update_item":
            day_index, item = _find_item(updated, operation.item_id)
            if item is None or operation.item is None:
                raise ValidationFailed(["更新操作缺少行程项"])
            replacement = operation.item.model_copy(deep=True)
            replacement.id = item.id
            updated.days[day_index].items = [
                replacement if current.id == item.id else current for current in updated.days[day_index].items
            ]
            affected.add(day_index)
        elif operation.op == "add_item":
            day_index = (operation.day_index or 1) - 1
            if day_index < 0 or day_index >= len(updated.days) or operation.item is None:
                raise ValidationFailed(["新增操作参数不完整"])
            new_item = operation.item.model_copy(deep=True)
            new_item.id = new_item.id or __import__("uuid").uuid4().hex[:12]
            day_items = [current for current in updated.days[day_index].items if current.type != "transit"]
            hotel = [current for current in day_items if current.type == "hotel_area"]
            day_items = [current for current in day_items if current.type != "hotel_area"]
            position = operation.position if operation.position is not None else len(day_items)
            day_items.insert(min(position, len(day_items)), new_item)
            updated.days[day_index].items = day_items + hotel
            affected.add(day_index)
        else:
            raise ValidationFailed([f"不支持的操作: {operation.op}"])

    for day_index in sorted(affected):
        updated.days[day_index] = await _reschedule_day(
            toolbox, updated.destination, updated.days[day_index], intake.travelers
        )

    updated, errors, _ = finalize_plan(updated, intake, allowed_poi_ids)
    if errors:
        raise ValidationFailed(errors)
    return updated


def _find_item(plan: ItineraryPlan, item_id) -> Tuple[int, PlanItem | None]:
    """在整份行程中按 ID 查找项目，返回其所属日期下标和项目本身。"""
    if not item_id:
        return -1, None
    for day_index, day in enumerate(plan.days):
        for item in day.items:
            if item.id == item_id:
                return day_index, item
    return -1, None


def _item_from_poi(item: PlanItem, poi) -> PlanItem:
    """用搜索到的地点信息替换行程项，并推断项目类型与预算区间。"""
    category = poi.category or "attraction"
    item_type = "meal" if category == "food" else "attraction"
    meta = None
    for city in demo_data.supported_cities():
        meta = demo_data.demo_spot_meta(city, poi.amap_id) or demo_data.demo_food_meta(city, poi.amap_id)
        if meta:
            break
    if item_type == "meal":
        cost = CostEstimate(min=getattr(meta, "cost_min", 60), max=getattr(meta, "cost_max", 100))
    else:
        cost = CostEstimate(
            min=getattr(meta, "cost_min", 0),
            max=getattr(meta, "cost_max", 0),
        )
    return item.model_copy(
        update={
            "type": item_type,
            "title": poi.name,
            "poi": poi,
            "cost_estimate": cost,
            "tips": ["已手动替换，请确认开放时间与预约要求"],
        }
    )


async def _reschedule_day(toolbox: ToolBox, city: str, day: DayPlan, travelers: int) -> DayPlan:
    """按开始时间重排一天中的项目，并自动补齐相邻地点之间的交通。"""
    items = sorted([item for item in day.items if item.type != "transit"], key=lambda item: time_to_minutes(item.start_time))
    if not items:
        return day
    hotel_items = [item for item in items if item.type == "hotel_area"]
    items = [item for item in items if item.type != "hotel_area"]
    cursor = time_to_minutes(items[0].start_time)
    rebuilt: List[PlanItem] = []
    previous = None
    for index, item in enumerate(items):
        if previous is not None and previous.poi and item.poi:
            info = await toolbox.route(city, previous.poi, item.poi)
            transit_end = cursor + info.duration_min
            rebuilt.append(
                PlanItem(
                    type="transit",
                    title=f"前往{item.title}",
                    start_time=minutes_to_time(cursor),
                    end_time=minutes_to_time(transit_end),
                    transit=info,
                    cost_estimate=_transit_cost(info, travelers),
                )
            )
            cursor = transit_end
        desired = time_to_minutes(item.start_time)
        if item.type in {"meal", "rest"} and desired > cursor:
            cursor = desired
        duration = max(15, time_to_minutes(item.end_time) - time_to_minutes(item.start_time))
        start = cursor
        end = min(start + duration, 23 * 60 + 59)
        rebuilt.append(item.model_copy(update={"start_time": minutes_to_time(start), "end_time": minutes_to_time(end)}))
        cursor = end
        previous = item
    for hotel in hotel_items:
        start = max(cursor + 10, 20 * 60)
        rebuilt.append(hotel.model_copy(update={"start_time": minutes_to_time(start), "end_time": minutes_to_time(start + 30)}))
    day.items = rebuilt
    return day


def _transit_cost(transit: TransitInfo, travelers: int) -> CostEstimate:
    """根据交通方式、距离和出行人数估算一段交通的费用区间。"""
    if transit.mode == "walk":
        return CostEstimate(min=0, max=0)
    if transit.mode == "transit":
        each = max(2, min(15, int(transit.distance_m / 1200) + 2))
        return CostEstimate(min=each * travelers, max=each * travelers + 10)
    return CostEstimate(min=25, max=60)
