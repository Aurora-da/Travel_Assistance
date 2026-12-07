from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timezone
from typing import List, Optional, Tuple

from sqlalchemy import select
from sqlalchemy.orm import Session as OrmSession

from app.core.config import Settings
from app.core.db import SessionLocal
from app.models import AgentRun, Trip, TripSuggestion, utcnow
from app.schemas import ItineraryPlan, TripIntake
from app.services.agent import AgentService
from app.services.rate_limit import ActiveTrips
from app.services.trips.revisions import save_itinerary
from app.services.trips.serializers import suggestion_out

logger = logging.getLogger(__name__)


class CollaborationError(RuntimeError):
    pass


def suggestion_instruction(suggestion: TripSuggestion) -> str:
    """把同行人的建议整理成 Agent 可执行的修改指令，并标明目标日期与行程项。"""
    parts = [f"同行人的建议：{suggestion.body}"]
    if suggestion.day_index:
        parts.append(f"请重点调整第 {suggestion.day_index} 天。")
    if suggestion.item_id and suggestion.item_title:
        parts.append(
            f"这条建议针对行程项「{suggestion.item_title}」（item_id={suggestion.item_id}），"
            "请优先处理该安排。"
        )
    return "\n".join(parts)


def _elapsed_ms(started: datetime) -> int:
    """计算从任务开始到现在的毫秒数，作为耗时统计的兜底值。"""
    now = datetime.now(timezone.utc)
    if started.tzinfo is None:
        started = started.replace(tzinfo=timezone.utc)
    return max(0, int((now - started).total_seconds() * 1000))


def _finish_run(run: AgentRun, meta: dict, status: str, error: Optional[str] = None) -> None:
    """把模型、工具调用、token 用量和耗时写回一次 Agent 运行记录。"""
    run.status = status
    run.model = str(meta.get("model") or run.model)
    run.tool_calls = {"items": meta.get("tool_calls") or [], "rounds": meta.get("rounds") or 0}
    run.prompt_tokens = int(meta.get("prompt_tokens") or 0)
    run.completion_tokens = int(meta.get("completion_tokens") or 0)
    run.latency_ms = int(meta.get("latency_ms") or _elapsed_ms(run.created_at))
    run.error = error


def _fail_running_runs(db: OrmSession, trip_id: str, message: str) -> None:
    """批量把该行程中遗留的运行中记录标记为失败，避免任务状态悬挂。"""
    runs = db.scalars(
        select(AgentRun)
        .where(AgentRun.trip_id == trip_id, AgentRun.status == "running")
        .order_by(AgentRun.id.desc())
    ).all()
    for run in runs:
        run.status = "failed"
        run.error = message
        if not run.latency_ms:
            run.latency_ms = _elapsed_ms(run.created_at)


async def accept_suggestion_job(
    trip_id: str,
    suggestion_id: int,
    owner_user_id: str,
    queue: "asyncio.Queue[Optional[Tuple[str, dict]]]",
    active: ActiveTrips,
    settings: Settings,
) -> None:
    """通过与 Agent 编辑相同的流程应用一条待处理建议。"""

    db = SessionLocal()
    run: Optional[AgentRun] = None

    async def emit(event: str, data: dict) -> None:
        """把协作处理事件放入 SSE 队列，供接口实时转发给浏览器。"""
        await queue.put((event, data))

    try:
        trip = db.get(Trip, trip_id)
        suggestion = db.get(TripSuggestion, suggestion_id)
        if trip is None or trip.user_id != owner_user_id:
            raise CollaborationError("行程不存在")
        if suggestion is None or suggestion.trip_id != trip.id:
            raise CollaborationError("建议不存在")
        if suggestion.status != "pending":
            raise CollaborationError("这条建议已经处理过了")
        if not trip.itinerary:
            raise CollaborationError("当前还没有可调整的行程")

        plan = ItineraryPlan.model_validate(trip.itinerary)
        intake = TripIntake.model_validate(trip.intake or {})
        run = AgentRun(
            trip_id=trip.id,
            kind="collaboration",
            model="demo" if settings.demo_mode else settings.deepseek_model,
        )
        db.add(run)
        db.commit()
        db.refresh(run)

        await emit("status", {"phase": "starting", "text": "正在读取同行人的建议..."})
        agent = AgentService(settings)
        try:
            result = await agent.edit(
                intake,
                plan,
                [],
                suggestion_instruction(suggestion),
                emit,
            )
        finally:
            await agent.close()

        if result.plan is None:
            raise CollaborationError("这次调整没有生成有效行程，建议仍保留为待处理")
        save_itinerary(db, trip, result.plan, "collaboration")
        suggestion.status = "accepted"
        suggestion.resolved_by_user_id = owner_user_id
        suggestion.resolved_at = utcnow()
        suggestion.applied_version = trip.version
        _finish_run(run, result.meta, "completed")
        db.commit()
        db.refresh(trip)
        db.refresh(suggestion)

        await emit("status", {"phase": "done", "text": "已采纳建议并更新行程"})
        await emit(
            "itinerary",
            {
                "version": trip.version,
                "itinerary": result.plan.model_dump(mode="json"),
            },
        )
        await emit(
            "done",
            {
                "ok": True,
                "trip_id": trip.id,
                "version": trip.version,
                "suggestion": suggestion_out(db, suggestion).model_dump(mode="json"),
            },
        )
    except asyncio.CancelledError:
        raise
    except Exception as exc:
        logger.exception("collaboration suggestion failed")
        db.rollback()
        message = str(exc) or "采纳建议失败，请稍后重试"
        try:
            _fail_running_runs(db, trip_id, message)
            db.commit()
        except Exception:  # pragma: no cover - best-effort diagnostics
            db.rollback()
        await emit("error", {"code": "suggestion_failed", "message": message})
        await emit("done", {"ok": False, "trip_id": trip_id, "suggestion_id": suggestion_id})
    finally:
        await active.release(trip_id)
        db.close()
        await queue.put(None)
