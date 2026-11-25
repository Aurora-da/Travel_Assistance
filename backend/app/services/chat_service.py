from __future__ import annotations

import asyncio
import json
import logging
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session as OrmSession

from ..config import Settings
from ..db import SessionLocal
from ..models import AgentRun, Message, Trip
from ..schemas import ChatRequest, ItineraryPlan, TripIntake, TripResponse
from .agent import AgentError, AgentService
from .intent import (
    is_generation_intent,
    is_regenerate_intent,
    merge_intake,
    parse_intake_demo,
)
from .rate_limit import ActiveTrips, RateLimitError, ensure_chat_allowed, ensure_generation_allowed
from .serializers import trip_response

logger = logging.getLogger(__name__)


async def process_chat(
    trip_id: str,
    session_id: str,
    payload: ChatRequest,
    queue: "asyncio.Queue[Optional[Tuple[str, dict]]]",
    active: ActiveTrips,
    settings: Settings,
    user_id: Optional[str] = None,
) -> None:
    db = SessionLocal()
    statuses: List[dict] = []

    async def emit(event: str, data: dict) -> None:
        if event == "status":
            statuses.append(data)
        await queue.put((event, data))

    trip: Optional[Trip] = None
    action = "chat"
    try:
        trip = db.get(Trip, trip_id)
        if trip is None:
            raise AgentError("行程不存在")
        if user_id:
            if trip.user_id != user_id:
                raise AgentError("行程不存在")
        elif trip.session_id != session_id or trip.user_id is not None:
            raise AgentError("行程不存在")
        current_intake = TripIntake.model_validate(trip.intake or {})
        history = _history(db, trip.id)
        user_text = (payload.message or "").strip()
        await emit("status", {"phase": "understanding", "text": "正在理解你的需求..."})

        patch = await _extract_patch(user_text, current_intake, settings)
        if payload.intake_patch:
            patch.update({key: value for key, value in payload.intake_patch.items() if value is not None})
        intake = merge_intake(current_intake, patch)
        current_plan = ItineraryPlan.model_validate(trip.itinerary) if trip.itinerary else None
        destination_changed = not _same_destination(current_intake.destination, intake.destination)
        # 生成失败时 intake 可能已经切换，但 itinerary 仍是旧城市；这种脏状态也要重新生成。
        plan_destination_stale = current_plan is not None and not _same_destination(
            current_plan.destination, intake.destination
        )
        if (
            payload.force_generate
            or is_regenerate_intent(user_text)
            or (current_plan is not None and destination_changed)
            or plan_destination_stale
        ):
            action = "generate"
            if destination_changed or plan_destination_stale:
                # 换城市不是局部修改：旧城市的对话和行程会干扰新目的地规划。
                history = []
        elif current_plan is not None:
            action = "edit"
        elif intake.ready_for_generation() and is_generation_intent(user_text):
            action = "generate"
        else:
            action = "chat"

        if action == "generate" and not intake.ready_for_generation():
            action = "chat"

        if action == "generate":
            ensure_generation_allowed(db, session_id, settings, user_id)
        else:
            ensure_chat_allowed(db, session_id, settings, user_id)

        trip.intake = intake.model_dump(mode="json")
        db.add(Message(trip_id=trip.id, role="user", content=user_text or "（更新了旅行信息）"))
        db.commit()

        agent = AgentService(settings)
        try:
            if action == "generate":
                run = AgentRun(trip_id=trip.id, kind="generate", model="demo" if settings.demo_mode else settings.deepseek_model)
                db.add(run)
                trip.status = "generating"
                db.commit()
                await emit("status", {"phase": "starting", "text": "开始为你规划行程..."})
                result = await agent.generate(intake, history, user_text, emit)
                if result.plan is None:
                    raise AgentError("未能生成有效行程")
                _persist_plan(db, trip, result.plan, "agent")
                _finish_run(run, result.meta, "completed")
                await _finish_success(db, trip, result.message, result.plan, action, statuses, emit)
            elif action == "edit":
                if current_plan is None:
                    raise AgentError("当前没有可修改的行程")
                run = AgentRun(trip_id=trip.id, kind="edit", model="demo" if settings.demo_mode else settings.deepseek_model)
                db.add(run)
                db.commit()
                result = await agent.edit(intake, current_plan, history, user_text, emit)
                if result.plan is not None:
                    _persist_plan(db, trip, result.plan, "agent")
                _finish_run(run, result.meta, "completed")
                await _finish_success(db, trip, result.message, result.plan, action, statuses, emit)
            else:
                run = AgentRun(trip_id=trip.id, kind="chat", model="demo" if settings.demo_mode else settings.deepseek_model)
                db.add(run)
                db.commit()
                message = await agent.reply(intake, history, user_text, emit)
                _finish_run(run, {"model": "demo" if settings.demo_mode else settings.deepseek_model}, "completed")
                assistant = Message(trip_id=trip.id, role="assistant", content=message, events={"action": action, "statuses": statuses})
                db.add(assistant)
                db.commit()
                await emit("message_delta", {"delta": message})
                await emit("done", {"trip": _trip_payload(db, trip, settings), "action": action})
        finally:
            await agent.close()
    except RateLimitError as exc:
        _fail(db, trip, str(exc), statuses)
        await emit("error", {"code": "rate_limited", "message": str(exc)})
        if trip is not None:
            await emit("done", {"trip": _trip_payload(db, trip, settings), "action": action})
    except RateLimitError as exc:
        _fail(db, trip, str(exc), statuses)
        await emit("error", {"code": "rate_limited", "message": str(exc)})
        if trip is not None:
            await emit("done", {"trip": _trip_payload(db, trip, settings), "action": action})
    except AgentError as exc:
        _fail(db, trip, str(exc), statuses)
        await emit("error", {"code": "agent_error", "message": str(exc), "issues": exc.issues})
        if trip is not None:
            await emit("done", {"trip": _trip_payload(db, trip, settings), "action": action})
    except Exception as exc:  # pragma: no cover - last-resort guard
        logger.exception("chat processing failed")
        _fail(db, trip, f"服务暂时不可用：{exc}", statuses)
        await emit("error", {"code": "internal_error", "message": "服务暂时不可用，请稍后重试"})
        if trip is not None:
            await emit("done", {"trip": _trip_payload(db, trip, settings), "action": action})
    finally:
        await active.release(trip_id)
        db.close()
        await queue.put(None)


async def _extract_patch(user_text: str, intake: TripIntake, settings: Settings) -> Dict[str, Any]:
    demo_patch = parse_intake_demo(user_text)
    if settings.demo_mode or not settings.has_live_llm or not user_text:
        return demo_patch
    try:
        from .llm import LLMClient

        llm = LLMClient(settings)
        try:
            data = await llm.chat_json(
                [
                    {
                        "role": "system",
                        "content": (
                            "从用户这句话中提取旅行信息，只输出这些键（没有的不要输出）："
                            "destination, departure_city, start_date(YYYY-MM-DD), days(2-7), travelers(1-6), "
                            "budget_level(economy/comfort/premium), pace(relaxed/balanced/packed), interests(字符串数组), "
                            "undecided_destination(布尔值)。不要臆造日期。"
                        ),
                    },
                    {"role": "system", "content": "当前信息：" + json.dumps(intake.model_dump(mode="json"), ensure_ascii=False)},
                    {"role": "user", "content": user_text},
                ]
            )
        finally:
            await llm.close()
        merged = dict(demo_patch)
        merged.update({key: value for key, value in data.items() if value is not None})
        return merged
    except Exception:
        return demo_patch


async def _finish_success(
    db: OrmSession,
    trip: Trip,
    message: str,
    plan: Optional[ItineraryPlan],
    action: str,
    statuses: List[dict],
    emit,
) -> None:
    assistant = Message(trip_id=trip.id, role="assistant", content=message, events={"action": action, "statuses": statuses})
    db.add(assistant)
    trip.status = "ready"
    db.commit()
    await emit("message_delta", {"delta": message})
    if plan is not None:
        await emit("itinerary", {"version": trip.version, "itinerary": plan.model_dump(mode="json")})
    await emit("done", {"trip": _trip_payload(db, trip, None), "action": action})


def _persist_plan(db: OrmSession, trip: Trip, plan: ItineraryPlan, source: str) -> None:
    from .revisions import save_itinerary

    save_itinerary(db, trip, plan, source)
    db.commit()


def _elapsed_ms(started: datetime) -> int:
    """Elapsed milliseconds, tolerating naive timestamps from SQLite."""
    now = datetime.now(timezone.utc)
    if started.tzinfo is None:
        started = started.replace(tzinfo=timezone.utc)
    return max(0, int((now - started).total_seconds() * 1000))


def _finish_run(run: AgentRun, meta: dict, status: str) -> None:
    run.status = status
    run.model = str(meta.get("model") or run.model)
    run.tool_calls = {"items": meta.get("tool_calls") or [], "rounds": meta.get("rounds") or 0}
    run.prompt_tokens = int(meta.get("prompt_tokens") or 0)
    run.completion_tokens = int(meta.get("completion_tokens") or 0)
    run.latency_ms = int(meta.get("latency_ms") or _elapsed_ms(run.created_at))


def _fail(db: OrmSession, trip: Optional[Trip], message: str, statuses: List[dict]) -> None:
    if trip is None:
        return
    trip.status = "ready" if trip.itinerary else "failed"
    db.add(Message(trip_id=trip.id, role="assistant", content=message, events={"error": message, "statuses": statuses}))
    runs = db.scalars(
        select(AgentRun).where(AgentRun.trip_id == trip.id, AgentRun.status == "running").order_by(AgentRun.id.desc())
    ).all()
    for run in runs:
        run.status = "failed"
        run.error = message
        if not run.latency_ms:
            run.latency_ms = _elapsed_ms(run.created_at)
    db.commit()


def _trip_payload(db: OrmSession, trip: Trip, settings: Optional[Settings]) -> dict:
    if settings is None:
        from ..config import get_settings

        settings = get_settings()
    messages = db.scalars(
        select(Message).where(Message.trip_id == trip.id).order_by(Message.id.desc()).limit(50)
    ).all()
    return trip_response(trip, list(reversed(messages)), settings).model_dump(mode="json")


def _same_destination(left: Optional[str], right: Optional[str]) -> bool:
    """比较目的地，允许“成都”与“四川·成都/都江堰”这类包含关系。"""
    a = (left or "").strip().lower()
    b = (right or "").strip().lower()
    if not a or not b:
        return a == b
    return a == b or a in b or b in a


def _history(db: OrmSession, trip_id: str) -> List[dict]:
    messages = db.scalars(
        select(Message).where(Message.trip_id == trip_id).order_by(Message.id.desc()).limit(10)
    ).all()
    return [{"role": message.role, "content": message.content} for message in reversed(messages) if message.role in {"user", "assistant"}]
