from __future__ import annotations

from typing import List, Optional, Tuple

from app.schemas import ItineraryOperation, ItineraryPlan, PlanItem, TripIntake
from app.services.planning import demo_data
from app.services.agent.intent import parse_day_index
from app.services.planning.itinerary_ops import apply_operations
from app.services.planning.tools import ToolBox


async def try_demo_edit(
    plan: ItineraryPlan,
    intake: TripIntake,
    text: str,
    toolbox: ToolBox,
) -> Optional[Tuple[ItineraryPlan, str]]:
    """在演示模式下用关键词规则理解简单的增删改需求，并应用到当前行程。"""
    city = plan.destination
    day_index = parse_day_index(text) or 1
    if day_index > len(plan.days):
        day_index = len(plan.days)
    day = plan.days[day_index - 1]
    used_pois = {
        item.poi.amap_id
        for current_day in plan.days
        for item in current_day.items
        if item.poi is not None
    }

    ops: List[ItineraryOperation] = []
    reply = ""
    lowered = text or ""

    if any(word in lowered for word in ("太赶", "太满", "太累", "轻松一点", "慢一点", "减少", "少安排")):
        target_day = day
        if "第" not in lowered:
            target_day = max(plan.days, key=lambda current: sum(1 for item in current.items if item.type == "attraction"))
        attractions = [item for item in target_day.items if item.type == "attraction"]
        if len(attractions) <= 1:
            return plan, f"第 {target_day.day_index} 天目前只有 {len(attractions)} 个景点，已经没有可删减的景点。可以告诉我想保留哪一个，我再帮你重排时间。"
        ops.append(ItineraryOperation(op="remove_item", item_id=attractions[-1].id))
        reply = f"已把第 {target_day.day_index} 天的「{attractions[-1].title}」移出，并重新预留交通与用餐时间，整体会轻松一些。"
    elif any(word in lowered for word in ("删除", "去掉", "不要")):
        target = _match_item(day, lowered)
        if target:
            ops.append(ItineraryOperation(op="remove_item", item_id=target.id))
            reply = f"已删除第 {day_index} 天的「{target.title}」。"
        else:
            return plan, "没有找到要删除的项目。可以说“删除第二天下午的某某景点”。"
    elif any(word in lowered for word in ("换", "替换", "改成")):
        keyword = _extract_keyword(lowered)
        candidates = await toolbox.search_poi(keyword or "景点", city, 12)
        candidate = next((poi for poi in candidates if poi.amap_id not in used_pois and poi.category != "hotel"), None)
        target = _last_attraction(day)
        if not candidate or not target:
            return plan, "附近没有找到合适的替换地点，可以换个关键词试试，例如“博物馆”“公园”或“美食”。"
        ops.append(ItineraryOperation(op="replace_item", item_id=target.id, poi=candidate))
        reply = f"已把「{target.title}」替换为「{candidate.name}」，并重新计算了当天路线。"
    elif any(word in lowered for word in ("增加", "加一个", "加个", "想去", "多安排")):
        keyword = _extract_keyword(lowered)
        candidates = await toolbox.search_poi(keyword or "景点", city, 12)
        candidate = next((poi for poi in candidates if poi.amap_id not in used_pois and poi.category != "hotel"), None)
        if not candidate:
            return plan, "没有找到合适的新增地点，可以换个关键词试试。"
        item_type = "meal" if candidate.category == "food" else "attraction"
        ops.append(
            ItineraryOperation(
                op="add_item",
                day_index=day_index,
                item=PlanItem(
                    type=item_type,
                    title=candidate.name,
                    start_time="15:00",
                    end_time="16:30",
                    poi=candidate,
                    cost_estimate={"min": 0, "max": 0},
                    tips=["手动新增，请确认开放时间与预约要求"],
                ),
            )
        )
        reply = f"已把「{candidate.name}」加入第 {day_index} 天，并重新计算了当天路线与时间。"
    else:
        return None

    updated = await apply_operations(plan, ops, intake, toolbox)
    return updated, reply


def _last_attraction(day):
    """返回一天中最后一个景点项目，找不到时返回 None。"""
    attractions = [item for item in day.items if item.type == "attraction"]
    return attractions[-1] if attractions else None


def _match_item(day, text: str):
    """按完整标题或标题片段，在当天行程中匹配用户提到的项目。"""
    for item in day.items:
        if item.type in {"transit", "note"}:
            continue
        if item.title and item.title in text:
            return item
    for item in day.items:
        if item.type in {"transit", "note"}:
            continue
        if any(part and part in text for part in item.title.split("·")):
            return item
    return None


def _extract_keyword(text: str) -> str:
    """从自然语言中提取可用于搜索地点或餐厅的关键词。"""
    mapping = [
        ("博物馆", "博物馆"),
        ("室内", "博物馆"),
        ("公园", "公园"),
        ("美", "美食"),
        ("餐", "美食"),
        ("夜景", "夜景"),
        ("古镇", "古镇"),
        ("艺术", "艺术"),
        ("山", "山"),
        ("海", "海"),
        ("寺", "寺"),
    ]
    for keyword, query in mapping:
        if keyword in text:
            return query
    return ""
