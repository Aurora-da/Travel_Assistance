"""确定性地补全缺失的交通段。

Agent 会被要求（并再次提醒）在每对相邻 POI 之间插入 ``transit`` 项目，但它偶尔会漏掉一段、忘记时长，或把两个景点排得过于紧凑。整单失败会造成浪费，而编造数字更糟，因此我们：

* 复用 Agent 已经查询过的高德路线；
* 在时间预算允许时补充查询有限数量的路线；
* 当某段交通需要更多时间时，将后续项目顺延。

每天的顺延都有上限，且当天仍必须在 22:30 前结束，以避免结果出现静默重叠。
"""

from __future__ import annotations

import time
from typing import List, Optional, Sequence

from app.schemas import ItineraryPlan, PlanItem, TransitInfo, TripIntake
from app.services.planning.tools import ToolBox, ToolError
from app.services.planning.validator import minutes_to_time, time_to_minutes

POI_TYPES = {"attraction", "meal"}
_MIN_GAP_MINUTES = 5
_FETCH_RESERVE_SECONDS = 12.0
_MAX_TRANSIT_MINUTES = 180
_MAX_SHIFT_MINUTES = 90
_LATEST_END_MINUTES = 22 * 60 + 30


def _active(items: Sequence[PlanItem]) -> List[PlanItem]:
    """过滤掉备注类项目并按开始时间排序，得到实际参与排程的项目。"""
    return sorted(
        (item for item in items if item.type != "note"),
        key=lambda item: time_to_minutes(item.start_time),
    )


def _has_transit(items: Sequence[PlanItem], start: int, end: int) -> bool:
    """判断给定时间区间内是否已经存在可用的交通段。"""
    return any(
        item.type == "transit"
        and item.transit is not None
        and start <= time_to_minutes(item.start_time)
        and time_to_minutes(item.end_time) <= end
        for item in items
    )


def _latest_end(items: Sequence[PlanItem]) -> int:
    """返回一天中所有项目的最晚结束时间（分钟）。"""
    return max((time_to_minutes(item.end_time) for item in items), default=0)


def _shift_from(items: Sequence[PlanItem], threshold: int, minutes: int) -> None:
    """将从 ``threshold`` 开始及之后的每个项目向后顺延 ``minutes`` 分钟。"""
    for item in items:
        start = time_to_minutes(item.start_time)
        if start < threshold:
            continue
        item.start_time = minutes_to_time(start + minutes)
        item.end_time = minutes_to_time(time_to_minutes(item.end_time) + minutes)


async def fill_missing_transits(
    plan: ItineraryPlan,
    intake: TripIntake,
    toolbox: ToolBox,
    *,
    deadline: Optional[float] = None,
    max_fetches: int = 6,
) -> List[str]:
    """为未覆盖的 POI 路段插入交通项目，并返回便于阅读的说明。"""
    city = plan.destination or intake.destination or ""
    added: List[str] = []
    fetches = 0
    for day in plan.days:
        shifted = 0
        # 只检查有真实 POI 的项目；备注和已有交通段不参与相邻路段配对。
        pois = [item for item in _active(day.items) if item.type in POI_TYPES and item.poi is not None]
        for previous, following in zip(pois, pois[1:]):
            start = time_to_minutes(previous.end_time)
            end = time_to_minutes(following.start_time)
            # 时间已倒置或两点之间已有交通段时，无需再次补全。
            if end < start or _has_transit(day.items, start, end):
                continue
            info = toolbox.cached_route(city, previous.poi.amap_id, following.poi.amap_id)
            if info is None and fetches < max_fetches and _can_fetch(deadline):
                try:
                    info = await toolbox.route(city, previous.poi, following.poi, "auto")
                except ToolError:
                    info = None
                fetches += 1
            if info is None or info.duration_min <= 0:
                continue
            duration = min(max(info.duration_min, _MIN_GAP_MINUTES), _MAX_TRANSIT_MINUTES)
            # 现有间隔不足时才顺延后续项目，并同时受单日顺延上限和结束时间约束。
            if start + duration > end:
                deficit = start + duration - end
                if shifted + deficit > _MAX_SHIFT_MINUTES:
                    continue
                if _latest_end(day.items) + deficit > _LATEST_END_MINUTES:
                    continue
                _shift_from(day.items, end, deficit)
                shifted += deficit
            day.items.append(_transit_item(previous, following, info, start, duration))
            added.append(f"第 {day.day_index} 天：{previous.title} → {following.title}")
    # 插入交通段后重新排序，保证前端按时间顺序展示和执行。
    for day in plan.days:
        day.items.sort(key=lambda item: time_to_minutes(item.start_time))
    return added


def _can_fetch(deadline: Optional[float]) -> bool:
    """判断距离总截止时间是否还允许再发起一次路线查询。"""
    return deadline is None or time.monotonic() < deadline - _FETCH_RESERVE_SECONDS


def _transit_item(
    previous: PlanItem, following: PlanItem, info: TransitInfo, start: int, duration: int
) -> PlanItem:
    """根据路线信息构造一段带时长和距离提示的交通项目。"""
    distance_km = info.distance_m / 1000
    return PlanItem(
        type="transit",
        title=f"{previous.title} → {following.title}",
        start_time=minutes_to_time(start),
        end_time=minutes_to_time(start + duration),
        transit=info.model_copy(update={"duration_min": duration}),
        tips=[f"预计 {duration} 分钟，约 {distance_km:.1f} 公里"],
    )