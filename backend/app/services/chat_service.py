from __future__ import annotations

import asyncio
import json
import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session as OrmSession

from app.core.config import Settings
from app.core.db import SessionLocal
from app.models import (
    AgentRun,
    ChatTurn,
    Message,
    Trip,
    TripItemProgress,
    TripRevision,
    utcnow,
)
from app.schemas import ChatRequest, ItineraryPlan, TripIntake
from app.services.agent import AgentError, AgentService
from app.services.agent.intent import (
    is_generation_intent,
    is_information_intent,
    is_regenerate_intent,
    merge_intake,
    parse_intake_demo,
)
from app.services.rate_limit import ActiveTrips, RateLimitError, ensure_chat_allowed, ensure_generation_allowed
from app.services.trips.serializers import trip_response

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
    """在后台处理一轮对话：校验行程、识别意图、调用 Agent 并推送流式结果。"""
    db = SessionLocal()
    statuses: List[dict] = []

    async def emit(event: str, data: dict) -> None:
        """把对话事件写入 SSE 队列，同时记录状态消息以便随回复持久化。"""
        if event == "status":
            statuses.append(data)
        await queue.put((event, data))

    trip: Optional[Trip] = None
    turn: Optional[ChatTurn] = None
    baseline: Optional[dict] = None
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

        # 重新执行旧消息时，先回到该消息对应的检查点，再走同一套对话流程。
        if payload.replace_message_id is not None:
            previous_turn = db.scalar(
                select(ChatTurn).where(
                    ChatTurn.trip_id == trip.id,
                    ChatTurn.user_message_id == payload.replace_message_id,
                )
            )
            if previous_turn is None:
                raise AgentError("这条消息暂不支持重新执行")
            _restore_turn(db, trip.id, previous_turn.baseline)
            db.expire_all()
            trip = db.get(Trip, trip_id)
            if trip is None:
                raise AgentError("行程不存在")

        # 在产生任何副作用之前保存快照，停止或失败时可完整回滚本轮修改。
        baseline = _snapshot_turn(db, trip)
        turn = ChatTurn(trip_id=trip.id, status="running", baseline=baseline)
        db.add(turn)
        db.commit()

        current_intake = TripIntake.model_validate(trip.intake or {})
        history = _history(db, trip.id)
        user_text = (payload.message or "").strip()
        await emit("status", {"phase": "understanding", "text": "正在理解你的需求..."})

        # 诸如“学生票多少钱”的事实性问题不能被误判为
        # 修改计划的请求。此类轮次跳过录入信息提取，
        # 避免景点名称也被误读为新目的地。
        planning_requested = payload.force_generate or is_regenerate_intent(user_text)
        informational_query = is_information_intent(user_text) and not planning_requested
        if informational_query:
            patch = {}
        else:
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
        # 先确定本轮动作：生成、编辑或纯问答。事实查询必须走问答，避免误改已有行程。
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
        elif informational_query:
            action = "chat"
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
        user_message = Message(
            trip_id=trip.id, role="user", content=user_text or "（更新了旅行信息）"
        )
        db.add(user_message)
        db.flush()
        turn.user_message_id = user_message.id
        db.commit()

        # 每个动作都独立记录运行信息，便于限流、诊断和后续可靠性统计。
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
                turn.status = "completed"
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
                turn.status = "completed"
                await _finish_success(db, trip, result.message, result.plan, action, statuses, emit)
            else:
                run = AgentRun(trip_id=trip.id, kind="chat", model="demo" if settings.demo_mode else settings.deepseek_model)
                db.add(run)
                db.commit()
                result = await agent.reply(intake, current_plan, history, user_text, emit)
                _finish_run(run, result.meta, "completed")
                assistant = Message(trip_id=trip.id, role="assistant", content=result.message, events={"action": action, "statuses": statuses})
                db.add(assistant)
                turn.status = "completed"
                db.commit()
                await emit("message_delta", {"delta": result.message})
                await emit("done", {"trip": _trip_payload(db, trip, settings), "action": action})
        finally:
            await agent.close()
    except asyncio.CancelledError:
        # 保证“停止”和“替换后重跑”的原子性：丢弃尚未提交的 ORM
        # 操作，然后恢复本轮所有已提交的产物。
        db.rollback()
        if baseline is not None and trip is not None:
            try:
                _restore_turn(db, trip.id, baseline)
            except Exception:  # pragma: no cover - defensive rollback guard
                logger.exception("failed to restore chat turn")
                db.rollback()
        return
    except RateLimitError as exc:
        _fail(db, trip, str(exc), statuses)
        _set_turn_status(db, turn, "failed")
        await emit("error", {"code": "rate_limited", "message": str(exc)})
        if trip is not None:
            await emit("done", {"trip": _trip_payload(db, trip, settings), "action": action})
    except AgentError as exc:
        _fail(db, trip, str(exc), statuses)
        _set_turn_status(db, turn, "failed")
        await emit("error", {"code": "agent_error", "message": str(exc), "issues": exc.issues})
        if trip is not None:
            await emit("done", {"trip": _trip_payload(db, trip, settings), "action": action})
    except Exception as exc:  # pragma: no cover - 最后兜底保护
        logger.exception("chat processing failed")
        _fail(db, trip, f"服务暂时不可用：{exc}", statuses)
        _set_turn_status(db, turn, "failed")
        await emit("error", {"code": "internal_error", "message": "服务暂时不可用，请稍后重试"})
        if trip is not None:
            await emit("done", {"trip": _trip_payload(db, trip, settings), "action": action})
    finally:
        await active.release(trip_id)
        db.close()
        await queue.put(None)


def _snapshot_turn(db: OrmSession, trip: Trip) -> dict:
    """记录一次对话允许修改的全部状态。"""
    revisions = db.scalars(
        select(TripRevision)
        .where(TripRevision.trip_id == trip.id)
        .order_by(TripRevision.version)
    ).all()
    progress = db.scalars(
        select(TripItemProgress)
        .where(TripItemProgress.trip_id == trip.id)
        .order_by(TripItemProgress.id)
    ).all()
    return {
        "message_max_id": _max_id(db, Message, trip.id),
        "agent_run_max_id": _max_id(db, AgentRun, trip.id),
        "chat_turn_max_id": _max_id(db, ChatTurn, trip.id),
        "trip": {
            "title": trip.title,
            "custom_title": trip.custom_title,
            "status": trip.status,
            "intake": trip.intake or {},
            "itinerary": trip.itinerary,
            "version": trip.version,
            "updated_at": _isoformat(trip.updated_at),
        },
        "revisions": [
            {
                "version": revision.version,
                "itinerary": revision.itinerary,
                "source": revision.source,
                "created_at": _isoformat(revision.created_at),
            }
            for revision in revisions
        ],
        "progress": [
            {
                "item_id": item.item_id,
                "status": item.status,
                "created_at": _isoformat(item.created_at),
                "updated_at": _isoformat(item.updated_at),
            }
            for item in progress
        ],
    }


def _restore_turn(db: OrmSession, trip_id: str, baseline: dict) -> None:
    """将行程恢复到本轮对话开始前的检查点。"""
    db.execute(
        delete(Message).where(
            Message.trip_id == trip_id,
            Message.id > int(baseline.get("message_max_id") or 0),
        )
    )
    db.execute(
        delete(AgentRun).where(
            AgentRun.trip_id == trip_id,
            AgentRun.id > int(baseline.get("agent_run_max_id") or 0),
        )
    )
    db.execute(delete(TripRevision).where(TripRevision.trip_id == trip_id))
    for revision in baseline.get("revisions") or []:
        db.add(
            TripRevision(
                trip_id=trip_id,
                version=int(revision["version"]),
                itinerary=revision["itinerary"],
                source=str(revision.get("source") or "agent"),
                created_at=_as_datetime(revision.get("created_at")),
            )
        )

    db.execute(delete(TripItemProgress).where(TripItemProgress.trip_id == trip_id))
    for item in baseline.get("progress") or []:
        db.add(
            TripItemProgress(
                trip_id=trip_id,
                item_id=str(item["item_id"]),
                status=str(item["status"]),
                created_at=_as_datetime(item.get("created_at")),
                updated_at=_as_datetime(item.get("updated_at")),
            )
        )

    db.execute(
        delete(ChatTurn).where(
            ChatTurn.trip_id == trip_id,
            ChatTurn.id > int(baseline.get("chat_turn_max_id") or 0),
        )
    )
    trip = db.get(Trip, trip_id)
    if trip is not None:
        saved = baseline.get("trip") or {}
        trip.title = str(saved.get("title") or "新的旅行计划")
        custom_title = saved.get("custom_title")
        trip.custom_title = str(custom_title).strip() if custom_title else None
        trip.status = str(saved.get("status") or "draft")
        trip.intake = saved.get("intake") or {}
        trip.itinerary = saved.get("itinerary")
        trip.version = int(saved.get("version") or 0)
        trip.updated_at = _as_datetime(saved.get("updated_at"))
    db.commit()


def _set_turn_status(db: OrmSession, turn: Optional[ChatTurn], status: str) -> None:
    """更新对话轮次的状态，例如 running、completed 或 cancelled。"""
    if turn is None:
        return
    turn.status = status
    db.commit()


def _max_id(db: OrmSession, model: type, trip_id: str) -> int:
    """读取某行程下指定表当前最大的记录 ID，作为回滚检查点。"""
    value = db.scalar(
        select(func.max(model.id)).where(model.trip_id == trip_id)
    )
    return int(value or 0)


def _isoformat(value: Optional[datetime]) -> Optional[str]:
    """把时间序列化为 ISO 字符串；空值返回 None。"""
    return value.isoformat() if value is not None else None


def _as_datetime(value: Optional[str]) -> datetime:
    """把 ISO 字符串解析为时间；空值或格式错误时返回当前时间。"""
    if value:
        try:
            parsed = datetime.fromisoformat(value)
            return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
        except ValueError:
            pass
    return utcnow()


async def _extract_patch(user_text: str, intake: TripIntake, settings: Settings) -> Dict[str, Any]:
    """从用户话语中提取结构化旅行信息；无实时模型时使用规则解析。"""
    demo_patch = parse_intake_demo(user_text)
    if settings.demo_mode or not settings.has_live_llm or not user_text:
        return demo_patch
    try:
        from .agent.llm import LLMClient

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
    """保存助手回复和状态，并向前端推送消息与最新行程。"""
    assistant = Message(trip_id=trip.id, role="assistant", content=message, events={"action": action, "statuses": statuses})
    db.add(assistant)
    trip.status = "ready"
    db.commit()
    await emit("message_delta", {"delta": message})
    if plan is not None:
        await emit("itinerary", {"version": trip.version, "itinerary": plan.model_dump(mode="json")})
    await emit("done", {"trip": _trip_payload(db, trip, None), "action": action})


def _persist_plan(db: OrmSession, trip: Trip, plan: ItineraryPlan, source: str) -> None:
    """把 Agent 产出的行程保存为新版本并提交事务。"""
    from .trips.revisions import save_itinerary

    save_itinerary(db, trip, plan, source)
    db.commit()


def _elapsed_ms(started: datetime) -> int:
    """返回经过的毫秒数，并兼容 SQLite 返回的无时区时间戳。"""
    now = datetime.now(timezone.utc)
    if started.tzinfo is None:
        started = started.replace(tzinfo=timezone.utc)
    return max(0, int((now - started).total_seconds() * 1000))


def _finish_run(run: AgentRun, meta: dict, status: str) -> None:
    """把模型、token 用量和耗时写回一次 Agent 运行记录。"""
    run.status = status
    run.model = str(meta.get("model") or run.model)
    run.tool_calls = {"items": meta.get("tool_calls") or [], "rounds": meta.get("rounds") or 0}
    run.prompt_tokens = int(meta.get("prompt_tokens") or 0)
    run.completion_tokens = int(meta.get("completion_tokens") or 0)
    run.latency_ms = int(meta.get("latency_ms") or _elapsed_ms(run.created_at))


def _fail(db: OrmSession, trip: Optional[Trip], message: str, statuses: List[dict]) -> None:
    """记录失败回复，并把该行程遗留的运行中任务标记为失败。"""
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
    """读取最近消息并把行程序列化为前端可用的完整数据。"""
    if settings is None:
        from app.core.config import get_settings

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
    """读取最近若干条对话，转换为模型可用的历史消息列表。"""
    messages = db.scalars(
        select(Message).where(Message.trip_id == trip_id).order_by(Message.id.desc()).limit(10)
    ).all()
    return [{"role": message.role, "content": message.content} for message in reversed(messages) if message.role in {"user", "assistant"}]
