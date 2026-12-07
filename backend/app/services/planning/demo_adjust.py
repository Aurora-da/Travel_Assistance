"""演示模式和离线测试使用的确定性当日调整。"""

from __future__ import annotations

from typing import List, Optional, Set, Tuple

from app.schemas import ItineraryOperation, ItineraryPlan, PlanItem, TripIntake
from app.services.planning import demo_data
from app.services.planning.itinerary_ops import apply_operations
from app.services.planning.tools import ToolBox
from app.services.planning.validator import minutes_to_time, time_to_minutes


REASON_LABEL = {
    "late": "晚到了",
    "weather": "天气变化",
    "rest": "想休息",
    "swap": "临时换地点",
}


async def try_demo_day_adjustment(
    plan: ItineraryPlan,
    intake: TripIntake,
    day_index: int,
    reason: str,
    note: str,
    locked_item_ids: Set[str],
    toolbox: ToolBox,
) -> Optional[Tuple[ItineraryPlan, str]]:
    """在演示模式下按用户给出的原因对指定日期做确定性调整，并返回更新后的行程与说明。"""
    day = plan.days[day_index - 1]
    mutable = [
        item
        for item in day.items
        if item.id not in locked_item_ids and item.type in {"attraction", "meal", "rest"}
    ]
    operations: List[ItineraryOperation] = []
    message = ""

    if reason == "late" and mutable:
        target = mutable[0]
        shift = 45
        start = min(time_to_minutes(target.start_time) + shift, 21 * 60)
        end = min(time_to_minutes(target.end_time) + shift, 23 * 60 + 30)
        operations.append(
            ItineraryOperation(
                op="update_item",
                item_id=target.id,
                item=target.model_copy(update={"start_time": minutes_to_time(start), "end_time": minutes_to_time(end)}),
            )
        )
        message = f"考虑到晚到，今天从「{target.title}」开始整体顺延约 45 分钟，其余项目会重新衔接。"

    elif reason in {"weather", "swap"}:
        used = {
            item.poi.amap_id
            for current in plan.days
            for item in current.items
            if item.poi is not None
        }
        candidate = _pick_candidate(plan.destination, used, indoor=(reason == "weather"))
        target = next((item for item in mutable if item.type == "attraction"), None)
        if candidate and target:
            operations.append(ItineraryOperation(op="replace_item", item_id=target.id, poi=candidate))
            reason_text = "天气变化" if reason == "weather" else "临时调整"
            message = f"因{reason_text}，把「{target.title}」替换为「{candidate.name}」，并重新计算了今天的路线。"
        elif mutable:
            target = mutable[-1]
            operations.append(ItineraryOperation(op="remove_item", item_id=target.id))
            message = f"今天没有更合适的新地点，先移除「{target.title}」并重新预留交通与用餐时间。"

    elif reason == "rest" and len(mutable) > 1:
        target = next((item for item in reversed(mutable) if item.type == "attraction"), None)
        if target is not None:
            operations.append(ItineraryOperation(op="remove_item", item_id=target.id))
            message = f"考虑到需要休息，减少一个景点「{target.title}」，今天的节奏会更轻松。"

    if not operations:
        label = REASON_LABEL.get(reason, "临时调整")
        tips = ["这是行中调整提示，不影响已完成的安排"]
        if note.strip():
            tips.append(note.strip())
        operations.append(
            ItineraryOperation(
                op="add_item",
                day_index=day_index,
                item=PlanItem(
                    type="note",
                    title=f"{label}：今天按现场情况灵活安排",
                    start_time="15:00",
                    end_time="15:20",
                    tips=tips,
                ),
            )
        )
        message = f"已记录「{label}」，今天剩余行程保留弹性，可按现场情况随时再调整。"

    updated = await apply_operations(plan, operations, intake, toolbox)
    return updated, message


def _pick_candidate(city: str, used: Set[str], indoor: bool):
    """从内置城市地点中挑选一个未使用的地点；天气原因时优先选择室内地点。"""
    candidates = [
        poi
        for poi in demo_data.city_pois(city)
        if poi.amap_id not in used and poi.category != "hotel"
    ]
    if indoor:
        indoor_candidates = [
            poi
            for poi in candidates
            if "outdoor" not in poi.category
            and poi.category not in {"street", "park", "mountain", "landmark", "town", "village", "nightlife"}
        ]
        if indoor_candidates:
            return indoor_candidates[0]
    return candidates[0] if candidates else None


