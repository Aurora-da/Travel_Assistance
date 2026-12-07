"""当日行程调整的校验辅助函数。

当日调整只能修改*今天*剩余的项目。服务端有意强制执行这一约束，而不依赖模型输出：其他日期从已保存计划中原样复制，已完成或已跳过的项目也原样恢复。
"""

from __future__ import annotations

from datetime import datetime
from typing import Iterable, List, Set

from app.schemas import DayPlan, ItineraryPlan, PlanItem, TripIntake
from app.services.rate_limit import CHINA_TZ
from app.services.planning.validator import finalize_plan


class DayAdjustmentError(ValueError):
    """提议的调整违反当日约束时抛出。"""

    def __init__(self, message: str, issues: List[str] | None = None) -> None:
        """保存错误信息与可选的详细问题列表，供接口层展示。"""
        super().__init__(message)
        self.issues = issues or []


def today_iso() -> str:
    """返回上海时区今天的日期字符串。"""
    return datetime.now(CHINA_TZ).date().isoformat()


def target_day(plan: ItineraryPlan, day_index: int) -> DayPlan:
    """读取并校验待调整的日期，只允许调整今天的行程。"""
    if day_index < 1 or day_index > len(plan.days):
        raise DayAdjustmentError("所选日期不在当前行程内")
    day = plan.days[day_index - 1]
    if day.day_index != day_index:
        raise DayAdjustmentError("所选日期不在当前行程内")
    if day.date != today_iso():
        raise DayAdjustmentError("只能调整今天剩余的行程")
    return day


def plan_poi_ids(plan: ItineraryPlan) -> Set[str]:
    """收集整份行程中已使用地点的 ID 集合。"""
    return {
        item.poi.amap_id
        for day in plan.days
        for item in day.items
        if item.poi is not None
    }


def validate_and_finalize(
    base: ItineraryPlan,
    candidate: ItineraryPlan,
    intake: TripIntake,
    day_index: int,
    locked_item_ids: Iterable[str],
    allowed_poi_ids: Iterable[str],
) -> tuple[ItineraryPlan, List[str], List[str]]:
    """返回可安全预览或保存的最终建议。

    对其他日期或已锁定项目的修改会被丢弃，而不是直接报错，避免模型“好心”重写无关日期时破坏进行中的行程。结构性问题仍由常规校验器报告为错误。
    """

    base_day = target_day(base, day_index)
    locked = set(locked_item_ids)
    working = _preserve_invariants(base, candidate, base_day, locked)
    working, errors, warnings = finalize_plan(
        working, intake, set(allowed_poi_ids) | plan_poi_ids(base)
    )
    if errors:
        raise DayAdjustmentError(
            "调整方案未通过校验：" + "；".join(errors[:3]),
            issues=errors,
        )

    final_day = working.days[day_index - 1]
    _restore_locked_items(base_day, final_day, locked)
    working.days = [
        final_day if day.day_index == day_index else day.model_copy(deep=True)
        for day in base.days
    ]
    working.title = base.title
    working.summary = base.summary
    working.destination = base.destination

    changes = describe_changes(base_day, final_day)
    return working, changes, list(dict.fromkeys(warnings))


def _preserve_invariants(
    base: ItineraryPlan,
    candidate: ItineraryPlan,
    base_day: DayPlan,
    locked: Set[str],
) -> ItineraryPlan:
    """以原始行程为基准合并候选方案，保留其他日期和不可变字段。"""
    proposed = next(
        (day for day in candidate.days if day.day_index == base_day.day_index),
        None,
    )
    if proposed is None:
        raise DayAdjustmentError("调整方案缺少今天的行程")

    merged_day = proposed.model_copy(deep=True)
    merged_day.day_index = base_day.day_index
    merged_day.date = base_day.date
    merged_day.theme = merged_day.theme.strip() or base_day.theme
    merged_day.weather = base_day.weather
    merged_day.items = _merge_locked_items(base_day, merged_day.items, locked)

    days = [
        merged_day if day.day_index == base_day.day_index else day.model_copy(deep=True)
        for day in base.days
    ]
    _ensure_unique_item_ids(days, base_day.day_index)

    return ItineraryPlan(
        title=base.title,
        summary=base.summary,
        destination=base.destination,
        days=days,
        budget=base.budget.model_copy(deep=True),
        warnings=list(base.warnings),
    )


def _merge_locked_items(
    base_day: DayPlan,
    proposed_items: List[PlanItem],
    locked: Set[str],
) -> List[PlanItem]:
    """用原始项目替换候选中的锁定项目，防止已完成内容被改写。"""
    base_items = {item.id: item for item in base_day.items}
    merged: List[PlanItem] = []
    seen: Set[str] = set()
    for item in proposed_items:
        if item.id in locked:
            if item.id in seen:
                continue
            original = base_items.get(item.id)
            if original is None:
                continue
            merged.append(original.model_copy(deep=True))
            seen.add(item.id)
        else:
            merged.append(item.model_copy(deep=True))

    for index, original in enumerate(base_day.items):
        if original.id not in locked or original.id in seen:
            continue
        merged.insert(min(index, len(merged)), original.model_copy(deep=True))
    return merged


def _restore_locked_items(base_day: DayPlan, final_day: DayPlan, locked: Set[str]) -> None:
    """最终校验后再次恢复锁定项目，确保其内容和顺序不变。"""
    originals = {item.id: item for item in base_day.items if item.id in locked}
    restored: List[PlanItem] = []
    seen: Set[str] = set()
    for item in final_day.items:
        if item.id in originals:
            restored.append(originals[item.id].model_copy(deep=True))
            seen.add(item.id)
        else:
            restored.append(item)
    for index, original in enumerate(base_day.items):
        if original.id not in originals or original.id in seen:
            continue
        restored.insert(min(index, len(restored)), original.model_copy(deep=True))
    final_day.items = restored


def _ensure_unique_item_ids(days: List[DayPlan], target_index: int) -> None:
    """检查调整后项目 ID 是否重复，并确保今天仍有行程内容。"""
    seen: Set[str] = set()
    duplicates: Set[str] = set()
    for day in days:
        for item in day.items:
            if item.id in seen:
                duplicates.add(item.id)
            seen.add(item.id)
    if duplicates:
        raise DayAdjustmentError(
            "调整方案包含重复的项目编号，请重新生成",
            issues=[f"重复项目：{', '.join(sorted(duplicates))}"],
        )
    if not days[target_index - 1].items:
        raise DayAdjustmentError("今天的行程不能为空")


def describe_changes(before: DayPlan, after: DayPlan) -> List[str]:
    """对比调整前后的项目，生成面向用户的变更摘要。"""
    before_items = {item.id: item for item in before.items}
    after_items = {item.id: item for item in after.items}
    changes: List[str] = []

    for item in before.items:
        if item.id not in after_items:
            changes.append(f"移除「{item.title}」")
    for item in after.items:
        if item.id not in before_items:
            changes.append(f"新增「{item.title}」")

    for item in before.items:
        old = before_items[item.id]
        new = after_items.get(item.id)
        if new is None or old.model_dump() == new.model_dump():
            continue
        if (old.start_time, old.end_time) != (new.start_time, new.end_time):
            changes.append(f"将「{new.title}」调整到 {new.start_time}–{new.end_time}")
        else:
            changes.append(f"更新「{new.title}」的安排")

    if before.theme != after.theme:
        changes.append(f"当天主题改为「{after.theme}」")
    return changes or ["已重新整理今天剩余行程"]
