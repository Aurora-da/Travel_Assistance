from __future__ import annotations

import asyncio
import json
import secrets
from contextlib import suppress
from typing import Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import delete, select
from sqlalchemy.orm import Session as OrmSession

from app.core.config import get_settings
from app.core.db import get_db
from app.core.deps import current_identity, owned_trip, require_user
from app.models import (
    AgentRun,
    ChatTurn,
    Message,
    Trip,
    TripCollaborator,
    TripExpense,
    TripFeedback,
    TripItemProgress,
    TripReminder,
    TripReminderDelivery,
    TripRevision,
    TripSuggestion,
    utcnow,
)
from app.schemas import (
    ChatRequest,
    CopyTripRequest,
    DayAdjustmentApplyRequest,
    DayAdjustmentPreview,
    DayAdjustmentRequest,
    EditRequest,
    ItineraryPlan,
    PoiCandidate,
    ShareResponse,
    TripExpenseCreate,
    TripExpenseList,
    TripExpenseOut,
    TripFeedbackRequest,
    TripFeedbackResponse,
    TripIntake,
    TripCreateRequest,
    TripRenameRequest,
    TripProgressItem,
    TripProgressResponse,
    TripProgressUpdate,
    TripReminderOut,
    TripReminderUpdate,
    TripResponse,
    TripSummary,
)
from app.services import expenses
from app.services.notifications import reminders
from app.services.agent import AgentError, AgentService
from app.services.chat_service import process_chat
from app.services.planning.day_adjust import (
    DayAdjustmentError,
    plan_poi_ids,
    target_day,
    validate_and_finalize,
)
from app.services.agent.intent import merge_intake
from app.services.planning.itinerary_ops import ValidationFailed, apply_operations
from app.services.planning.itinerary_shift import shift_itinerary
from app.services.trips.revisions import save_itinerary, undo_last
from app.services.rate_limit import RateLimitError, ensure_copy_allowed
from app.services.trips.serializers import trip_response, trip_summary
from app.services.trips.trip_clone import clone_trip
from app.services.planning.tools import ToolBox

router = APIRouter(
    prefix="/trips",
    tags=["trips"],
    dependencies=[Depends(require_user)],
)


def _messages(db: OrmSession, trip_id: str):
    """读取行程最近 50 条对话消息，并按时间正序返回。"""
    items = db.scalars(
        select(Message).where(Message.trip_id == trip_id).order_by(Message.id.desc()).limit(50)
    ).all()
    return list(reversed(items))


@router.post("", response_model=TripResponse)
def create_trip(
    request: Request,
    payload: Optional[TripCreateRequest] = None,
    db: OrmSession = Depends(get_db),
) -> TripResponse:
    """创建一个空白草稿行程，写入初始欢迎消息并返回完整详情。"""
    identity = current_identity(request, db)
    payload = payload or TripCreateRequest()
    intake = TripIntake.model_validate(payload.model_dump(exclude={"title"}))
    custom_title = payload.title
    trip = Trip(
        id=str(uuid4()),
        session_id=identity.session_id,
        user_id=identity.user_id,
        title=custom_title or "新的旅行计划",
        custom_title=custom_title,
        status="draft",
        intake=intake.model_dump(mode="json"),
        version=0,
    )
    db.add(trip)
    db.flush()
    db.add(
        Message(
            trip_id=trip.id,
            role="assistant",
            content="你好，我是你的旅行助手。告诉我目的地、出发日期、天数和偏好，我会先查真实地点与路线，再生成一份可以执行的行程。",
        )
    )
    db.commit()
    db.refresh(trip)
    return trip_response(trip, _messages(db, trip.id), get_settings())


@router.get("", response_model=list[TripSummary])
def list_trips(
    request: Request,
    db: OrmSession = Depends(get_db),
) -> list[TripSummary]:
    """按更新时间倒序列出当前账号或匿名会话最近 20 个行程。"""
    identity = current_identity(request, db)
    if identity.user_id:
        subject = Trip.user_id == identity.user_id
    else:
        subject = (Trip.session_id == identity.session_id) & Trip.user_id.is_(None)
    trips = db.scalars(
        select(Trip)
        .where(subject)
        .order_by(Trip.updated_at.desc(), Trip.created_at.desc())
        .limit(20)
    ).all()
    return [trip_summary(trip) for trip in trips]


@router.get("/{trip_id}", response_model=TripResponse)
def get_trip(
    trip_id: str,
    request: Request,
    db: OrmSession = Depends(get_db),
) -> TripResponse:
    """读取并返回指定行程的详情与最近对话。"""
    identity = current_identity(request, db)
    trip = owned_trip(trip_id, identity.session_id, db, identity.user_id)
    return trip_response(trip, _messages(db, trip.id), get_settings())


@router.patch("/{trip_id}", response_model=TripResponse)
def rename_trip(
    trip_id: str,
    payload: TripRenameRequest,
    request: Request,
    db: OrmSession = Depends(get_db),
) -> TripResponse:
    """更新用户自定义的行程名称，同时刷新修改时间。"""
    identity = current_identity(request, db)
    trip = owned_trip(trip_id, identity.session_id, db, identity.user_id)
    trip.title = payload.title
    trip.custom_title = payload.title
    trip.updated_at = utcnow()
    db.commit()
    db.refresh(trip)
    return trip_response(trip, _messages(db, trip.id), get_settings())


@router.delete("/{trip_id}", status_code=204, response_model=None)
def delete_trip(
    trip_id: str,
    request: Request,
    db: OrmSession = Depends(get_db),
) -> None:
    """删除行程及其关联的全部记录。"""
    identity = current_identity(request, db)
    trip = owned_trip(trip_id, identity.session_id, db, identity.user_id)

    reminder_ids = select(TripReminder.id).where(TripReminder.trip_id == trip.id)
    db.execute(delete(TripReminderDelivery).where(TripReminderDelivery.reminder_id.in_(reminder_ids)))
    db.execute(delete(TripReminder).where(TripReminder.trip_id == trip.id))
    db.execute(delete(ChatTurn).where(ChatTurn.trip_id == trip.id))
    db.execute(delete(AgentRun).where(AgentRun.trip_id == trip.id))
    db.execute(delete(Message).where(Message.trip_id == trip.id))
    db.execute(delete(TripFeedback).where(TripFeedback.trip_id == trip.id))
    db.execute(delete(TripItemProgress).where(TripItemProgress.trip_id == trip.id))
    db.execute(delete(TripRevision).where(TripRevision.trip_id == trip.id))
    db.execute(delete(TripExpense).where(TripExpense.trip_id == trip.id))
    db.execute(delete(TripSuggestion).where(TripSuggestion.trip_id == trip.id))
    db.execute(delete(TripCollaborator).where(TripCollaborator.trip_id == trip.id))
    db.execute(delete(Trip).where(Trip.id == trip.id))
    db.commit()


@router.post("/{trip_id}/chat")
async def chat(
    trip_id: str,
    payload: ChatRequest,
    request: Request,
    db: OrmSession = Depends(get_db),
) -> StreamingResponse:
    """校验行程归属和重新执行目标后启动异步对话任务，并以 SSE 流返回事件。"""
    identity = current_identity(request, db)
    trip = owned_trip(trip_id, identity.session_id, db, identity.user_id)
    if payload.replace_message_id is not None:
        replaced = db.get(Message, payload.replace_message_id)
        if replaced is None or replaced.trip_id != trip.id or replaced.role != "user":
            raise HTTPException(status_code=422, detail="只能重新执行当前行程中的用户消息")
        turn = db.scalar(
            select(ChatTurn).where(
                ChatTurn.trip_id == trip.id,
                ChatTurn.user_message_id == replaced.id,
            )
        )
        if turn is None:
            raise HTTPException(status_code=409, detail="这条消息暂时无法重新执行，请发送一条新消息")

    active = request.app.state.active_trips
    if not await active.acquire(trip_id):
        raise HTTPException(status_code=429, detail="这个行程正在生成中，请稍候")
    queue: asyncio.Queue = asyncio.Queue()
    task = asyncio.create_task(
        process_chat(
            trip_id, identity.session_id, payload, queue, active, get_settings(), identity.user_id
        )
    )
    request.app.state.chat_tasks.add(task)
    task.add_done_callback(request.app.state.chat_tasks.discard)
    # 将队列与任务放在一起，确保停止任务时能够保证
    # 即使任务从未启动，SSE 流也能收到结束标记。
    request.app.state.chat_jobs[trip_id] = (task, queue)

    def clear_job(completed: asyncio.Task) -> None:
        """对话任务结束后清理对应注册信息，避免任务对象长期占用内存。"""
        job = request.app.state.chat_jobs.get(trip_id)
        if job is not None and job[0] is completed:
            request.app.state.chat_jobs.pop(trip_id, None)

    task.add_done_callback(clear_job)

    async def event_stream():
        """从异步队列读取对话事件，并转换成标准 SSE 文本流。"""
        while True:
            item = await queue.get()
            if item is None:
                break
            event, data = item
            yield f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/{trip_id}/chat/stop", response_model=TripResponse)
async def stop_chat(
    trip_id: str,
    request: Request,
    db: OrmSession = Depends(get_db),
) -> TripResponse:
    """取消当前对话，并将行程恢复到本轮对话开始前的检查点。"""
    identity = current_identity(request, db)
    owned_trip(trip_id, identity.session_id, db, identity.user_id)
    job = request.app.state.chat_jobs.get(trip_id)
    if job is not None:
        task, queue = job
        if not task.done():
            task.cancel()
            with suppress(asyncio.CancelledError):
                await task
        # 在第一步之前被取消的任务不会进入 process_chat 的
        # finally 块，因此需要显式关闭流并释放锁。
        await queue.put(None)
        await request.app.state.active_trips.release(trip_id)
    db.rollback()
    db.expire_all()
    trip = owned_trip(trip_id, identity.session_id, db, identity.user_id)
    return trip_response(trip, _messages(db, trip.id), get_settings())


@router.patch("/{trip_id}/itinerary", response_model=TripResponse)
async def edit_itinerary(
    trip_id: str,
    payload: EditRequest,
    request: Request,
    db: OrmSession = Depends(get_db),
) -> TripResponse:
    """对已生成的行程应用手动编辑操作，并保存新的行程版本。"""
    identity = current_identity(request, db)
    trip = owned_trip(trip_id, identity.session_id, db, identity.user_id)
    if trip.itinerary is None:
        raise HTTPException(status_code=409, detail="当前还没有可编辑的行程")
    if payload.base_version != trip.version:
        raise HTTPException(
            status_code=409,
            detail={"code": "version_conflict", "message": "行程已更新，请刷新后再试", "current_version": trip.version},
        )
    plan = ItineraryPlan.model_validate(trip.itinerary)
    intake = TripIntake.model_validate(trip.intake or {})
    settings = get_settings()
    toolbox = ToolBox(settings)
    try:
        if settings.demo_mode:
            toolbox.preload_city(plan.destination)
        toolbox.remember_plan(plan)
        updated = await apply_operations(plan, payload.operations, intake, toolbox)
    except ValidationFailed as exc:
        raise HTTPException(status_code=422, detail={"code": "validation_failed", "message": str(exc), "issues": exc.issues}) from exc
    finally:
        await toolbox.close()
    save_itinerary(db, trip, updated, source="manual")
    db.commit()
    db.refresh(trip)
    return trip_response(trip, _messages(db, trip.id), settings)


def _adjustment_locks(db: OrmSession, trip_id: str) -> set[str]:
    """收集用户锁定的行程项目 ID，供单日调整时保持这些项目不动。"""
    rows = db.scalars(
        select(TripItemProgress).where(
            TripItemProgress.trip_id == trip_id,
            TripItemProgress.status.in_(["done", "skipped"]),
        )
    ).all()
    return {row.item_id for row in rows}


def _adjustment_conflict(current_version: int) -> HTTPException:
    """构造行程版本冲突的统一 HTTP 异常。"""
    return HTTPException(
        status_code=409,
        detail={
            "code": "version_conflict",
            "message": "行程已更新，请刷新后再试",
            "current_version": current_version,
        },
    )


def _adjustment_error(exc: DayAdjustmentError) -> HTTPException:
    """把单日调整业务异常转换成带错误码的 HTTP 异常。"""
    return HTTPException(
        status_code=422,
        detail={
            "code": "validation_failed",
            "message": str(exc),
            "issues": exc.issues,
        },
    )


@router.post("/{trip_id}/day-adjustments/preview", response_model=DayAdjustmentPreview)
async def preview_day_adjustment(
    trip_id: str,
    payload: DayAdjustmentRequest,
    request: Request,
    db: OrmSession = Depends(get_db),
) -> DayAdjustmentPreview:
    """预览单日调整结果但不写入数据库，供用户确认后再应用。"""
    identity = current_identity(request, db)
    trip = owned_trip(trip_id, identity.session_id, db, identity.user_id)
    if trip.itinerary is None:
        raise HTTPException(status_code=409, detail="当前还没有可调整的行程")
    if payload.base_version != trip.version:
        raise _adjustment_conflict(trip.version)

    plan = ItineraryPlan.model_validate(trip.itinerary)
    intake = TripIntake.model_validate(trip.intake or {})
    try:
        target_day(plan, payload.day_index)
    except DayAdjustmentError as exc:
        raise _adjustment_error(exc) from exc

    history = [
        {"role": message.role, "content": message.content}
        for message in _messages(db, trip.id)
        if message.role in {"user", "assistant"} and message.content.strip()
    ]
    agent = AgentService(get_settings())

    async def ignore_event(_event: str, _data: dict) -> None:
        """吞掉不需要转发的内部事件，保持对前端暴露的 SSE 事件类型稳定。"""
        return None

    try:
        result = await agent.adjust_day(
            intake,
            plan,
            payload.day_index,
            payload.reason,
            payload.note,
            _adjustment_locks(db, trip.id),
            history,
            ignore_event,
        )
    except DayAdjustmentError as exc:
        raise _adjustment_error(exc) from exc
    except AgentError as exc:
        raise HTTPException(
            status_code=502,
            detail={"code": "adjustment_failed", "message": str(exc), "issues": exc.issues},
        ) from exc
    finally:
        await agent.close()

    if result.plan is None:
        raise HTTPException(
            status_code=502,
            detail={"code": "adjustment_failed", "message": "没有生成可调整的行程方案，请重试"},
        )
    return DayAdjustmentPreview(
        base_version=trip.version,
        day_index=payload.day_index,
        proposal=result.plan,
        message=result.message,
        changes=list(result.meta.get("changes") or []),
        warnings=list(result.meta.get("warnings") or []),
    )


@router.post("/{trip_id}/day-adjustments/apply", response_model=TripResponse)
def apply_day_adjustment(
    trip_id: str,
    payload: DayAdjustmentApplyRequest,
    request: Request,
    db: OrmSession = Depends(get_db),
) -> TripResponse:
    """校验版本和锁定项后应用单日调整，并保存为新的行程版本。"""
    identity = current_identity(request, db)
    trip = owned_trip(trip_id, identity.session_id, db, identity.user_id)
    if trip.itinerary is None:
        raise HTTPException(status_code=409, detail="当前还没有可调整的行程")
    if payload.base_version != trip.version:
        raise _adjustment_conflict(trip.version)

    plan = ItineraryPlan.model_validate(trip.itinerary)
    intake = TripIntake.model_validate(trip.intake or {})
    try:
        target_day(plan, payload.day_index)
        finalized, _changes, _warnings = validate_and_finalize(
            plan,
            payload.itinerary,
            intake,
            payload.day_index,
            _adjustment_locks(db, trip.id),
            plan_poi_ids(plan) | plan_poi_ids(payload.itinerary),
        )
    except DayAdjustmentError as exc:
        raise _adjustment_error(exc) from exc

    save_itinerary(db, trip, finalized, source="in_day_adjust")
    db.commit()
    db.refresh(trip)
    return trip_response(trip, _messages(db, trip.id), get_settings())


@router.get("/{trip_id}/poi-candidates", response_model=list[PoiCandidate])
async def poi_candidates(
    trip_id: str,
    request: Request,
    q: str = Query(default="景点", max_length=40),
    item_id: Optional[str] = Query(default=None),
    db: OrmSession = Depends(get_db),
) -> list[PoiCandidate]:
    """按关键词查询可替换的地点候选，并优先返回行程所在城市的结果。"""
    identity = current_identity(request, db)
    trip = owned_trip(trip_id, identity.session_id, db, identity.user_id)
    if trip.itinerary is None:
        raise HTTPException(status_code=409, detail="当前还没有可替换的行程项")
    plan = ItineraryPlan.model_validate(trip.itinerary)
    target = None
    used = set()
    for day in plan.days:
        for item in day.items:
            if item.poi:
                used.add(item.poi.amap_id)
            if item.id == item_id:
                target = item
    settings = get_settings()
    toolbox = ToolBox(settings)
    try:
        if target and target.poi:
            pois = await toolbox.around_search(plan.destination, target.poi.lng, target.poi.lat, q)
        else:
            pois = await toolbox.search_poi(q or "景点", plan.destination, 12)
    finally:
        await toolbox.close()
    result = []
    for poi in pois:
        if poi.amap_id in used:
            continue
        distance = None
        if target and target.poi:
            from app.services.planning.geo import haversine_m

            distance = haversine_m(target.poi.lng, target.poi.lat, poi.lng, poi.lat)
        result.append(
            PoiCandidate(
                amap_id=poi.amap_id,
                name=poi.name,
                address=poi.address,
                lng=poi.lng,
                lat=poi.lat,
                category=poi.category,
                distance_m=distance,
            )
        )
    return result[:8]


@router.post("/{trip_id}/undo", response_model=TripResponse)
def undo(
    trip_id: str,
    request: Request,
    db: OrmSession = Depends(get_db),
) -> TripResponse:
    """撤销最近一次行程版本变更，并返回撤销后的行程详情。"""
    identity = current_identity(request, db)
    trip = owned_trip(trip_id, identity.session_id, db, identity.user_id)
    plan = undo_last(db, trip)
    if plan is None:
        raise HTTPException(status_code=409, detail="没有可撤销的历史版本")
    db.commit()
    db.refresh(trip)
    return trip_response(trip, _messages(db, trip.id), get_settings())


def _progress_response(db: OrmSession, trip: Trip) -> TripProgressResponse:
    """组装行程执行进度、当前项目以及已完成数量等统计信息。"""
    rows = db.scalars(
        select(TripItemProgress)
        .where(TripItemProgress.trip_id == trip.id)
        .order_by(TripItemProgress.updated_at.desc(), TripItemProgress.id.desc())
    ).all()
    return TripProgressResponse(
        version=trip.version,
        items=[TripProgressItem.model_validate(row) for row in rows],
    )


@router.get("/{trip_id}/progress", response_model=TripProgressResponse)
def get_trip_progress(
    trip_id: str,
    request: Request,
    db: OrmSession = Depends(get_db),
) -> TripProgressResponse:
    """读取指定行程的执行进度。"""
    identity = current_identity(request, db)
    trip = owned_trip(trip_id, identity.session_id, db, identity.user_id)
    return _progress_response(db, trip)


@router.put("/{trip_id}/progress/{item_id}", response_model=TripProgressResponse)
def update_trip_progress(
    trip_id: str,
    item_id: str,
    payload: TripProgressUpdate,
    request: Request,
    db: OrmSession = Depends(get_db),
) -> TripProgressResponse:
    """更新单个行程项目的完成或跳过状态，并返回最新进度。"""
    identity = current_identity(request, db)
    trip = owned_trip(trip_id, identity.session_id, db, identity.user_id)
    if trip.itinerary is None:
        raise HTTPException(status_code=409, detail="生成行程后才能标记完成状态")

    plan = ItineraryPlan.model_validate(trip.itinerary)
    known_items = {item.id for day in plan.days for item in day.items}
    if item_id not in known_items:
        raise HTTPException(status_code=404, detail="行程项目不存在")

    row = db.scalar(
        select(TripItemProgress).where(
            TripItemProgress.trip_id == trip.id,
            TripItemProgress.item_id == item_id,
        )
    )
    if payload.status == "pending":
        if row is not None:
            db.delete(row)
            db.commit()
        return _progress_response(db, trip)

    if row is None:
        row = TripItemProgress(
            trip_id=trip.id,
            item_id=item_id,
            status=payload.status,
        )
        db.add(row)
    else:
        row.status = payload.status
        row.updated_at = utcnow()
    db.commit()
    return _progress_response(db, trip)


@router.get("/{trip_id}/feedback", response_model=Optional[TripFeedbackResponse])
def get_feedback(
    trip_id: str,
    request: Request,
    db: OrmSession = Depends(get_db),
) -> Optional[TripFeedbackResponse]:
    """读取当前行程已经提交的评价，没有评价时返回空值。"""
    identity = current_identity(request, db)
    owned_trip(trip_id, identity.session_id, db, identity.user_id)
    feedback = db.scalar(
        select(TripFeedback).where(TripFeedback.trip_id == trip_id)
    )
    return TripFeedbackResponse.model_validate(feedback) if feedback else None


@router.post("/{trip_id}/feedback", response_model=TripFeedbackResponse)
def save_feedback(
    trip_id: str,
    payload: TripFeedbackRequest,
    request: Request,
    db: OrmSession = Depends(get_db),
) -> TripFeedbackResponse:
    """保存或更新行程评价，并保留供 Agent 优化使用的反馈内容。"""
    identity = current_identity(request, db)
    trip = owned_trip(trip_id, identity.session_id, db, identity.user_id)
    if trip.itinerary is None:
        raise HTTPException(status_code=409, detail="生成行程后才能提交反馈")

    plan = ItineraryPlan.model_validate(trip.itinerary)
    if payload.day_index is not None and not any(
        day.day_index == payload.day_index for day in plan.days
    ):
        raise HTTPException(status_code=422, detail="所选日期不在当前行程中")

    feedback = db.scalar(
        select(TripFeedback).where(TripFeedback.trip_id == trip_id)
    )
    if feedback is None:
        feedback = TripFeedback(trip_id=trip_id, rating=payload.rating)
        db.add(feedback)
    feedback.itinerary_version = trip.version
    feedback.rating = payload.rating
    feedback.day_index = payload.day_index
    feedback.reasons = list(payload.reasons)
    feedback.comment = payload.comment
    feedback.updated_at = utcnow()
    db.commit()
    db.refresh(feedback)
    return TripFeedbackResponse.model_validate(feedback)


@router.post("/{trip_id}/copy", response_model=TripResponse)
def copy_trip(
    trip_id: str,
    request: Request,
    payload: Optional[CopyTripRequest] = None,
    db: OrmSession = Depends(get_db),
) -> TripResponse:
    """将账号自己的某个行程复制为新的可编辑计划。

    指定新出发日期时，整个计划会平移到该日期，并清除过期的天气预报。
    """
    identity = current_identity(request, db)
    source = owned_trip(trip_id, identity.session_id, db, identity.user_id)
    if source.itinerary is None:
        raise HTTPException(status_code=409, detail="生成行程后才能复制")
    settings = get_settings()
    try:
        ensure_copy_allowed(db, identity.session_id, settings, identity.user_id)
    except RateLimitError as exc:
        raise HTTPException(
            status_code=429,
            detail={"code": "copy_rate_limited", "message": str(exc)},
        ) from exc

    intake_update = None
    itinerary_override = None
    message = "已复制这份行程，可以自由修改，原行程不会受影响。"
    if payload and payload.start_date:
        try:
            itinerary_override = shift_itinerary(source.itinerary, payload.start_date)
        except ValueError as exc:
            raise HTTPException(
                status_code=422,
                detail={"code": "invalid_start_date", "message": str(exc)},
            ) from exc
        intake_update = {"start_date": payload.start_date}
        message = (
            f"已复制这份行程，并按 {payload.start_date} 平移每日安排。"
            "天气请临近出发时重新查询，原行程不会受影响。"
        )

    title = f"{source.title}（副本）" if source.title else "行程副本"
    trip, message_row = clone_trip(
        db,
        source,
        session_id=identity.session_id,
        user_id=identity.user_id,
        title=title,
        drop_notes=False,
        intake_update=intake_update,
        itinerary_override=itinerary_override,
        message=message,
    )
    return trip_response(trip, [message_row], settings)


@router.post("/{trip_id}/share", response_model=ShareResponse)
def share(
    trip_id: str,
    request: Request,
    db: OrmSession = Depends(get_db),
) -> ShareResponse:
    """为行程生成或复用公开分享令牌，并返回分享地址。"""
    identity = current_identity(request, db)
    trip = owned_trip(trip_id, identity.session_id, db, identity.user_id)
    if trip.itinerary is None:
        raise HTTPException(status_code=409, detail="生成行程后才能分享")
    if not trip.share_token:
        trip.share_token = secrets.token_urlsafe(32)
        trip.share_created_at = utcnow()
        db.commit()
        db.refresh(trip)
    settings = get_settings()
    return ShareResponse(token=trip.share_token, url=f"{settings.public_base_url}/s/{trip.share_token}")


@router.get("/{trip_id}/reminder", response_model=TripReminderOut)
def get_trip_reminder(
    trip_id: str,
    request: Request,
    db: OrmSession = Depends(get_db),
) -> TripReminderOut:
    """读取或创建行程提醒配置，并返回邮件订阅状态。"""
    identity = current_identity(request, db)
    trip = owned_trip(trip_id, identity.session_id, db, identity.user_id)
    settings = get_settings()
    reminder = reminders.get_or_create_reminder(db, trip, settings)
    return reminders.reminder_payload(db, trip, reminder, settings)


@router.put("/{trip_id}/reminder", response_model=TripReminderOut)
def update_trip_reminder(
    trip_id: str,
    payload: TripReminderUpdate,
    request: Request,
    db: OrmSession = Depends(get_db),
) -> TripReminderOut:
    """更新行前与每日提醒开关、发送时间和提前天数。"""
    identity = current_identity(request, db)
    trip = owned_trip(trip_id, identity.session_id, db, identity.user_id)
    settings = get_settings()
    reminder = reminders.get_or_create_reminder(db, trip, settings)
    if payload.enabled and (trip.status != "ready" or not trip.itinerary):
        raise HTTPException(status_code=400, detail="请先生成行程，再开启行前与每日提醒")
    reminder.enabled = payload.enabled
    reminder.daily_hour = payload.daily_hour
    reminder.advance_days = payload.advance_days
    db.commit()
    db.refresh(reminder)
    return reminders.reminder_payload(db, trip, reminder, settings)

@router.get("/{trip_id}/expenses", response_model=TripExpenseList)
def list_trip_expenses(
    trip_id: str,
    request: Request,
    db: OrmSession = Depends(get_db),
) -> TripExpenseList:
    """汇总行程花费记录与预算对比结果。"""
    identity = current_identity(request, db)
    trip = owned_trip(trip_id, identity.session_id, db, identity.user_id)
    return expenses.build_expense_list(db, trip)


@router.post("/{trip_id}/expenses", response_model=TripExpenseOut, status_code=201)
def create_trip_expense(
    trip_id: str,
    payload: TripExpenseCreate,
    request: Request,
    db: OrmSession = Depends(get_db),
) -> TripExpenseOut:
    """校验日期后新增一笔实际花费记录。"""
    identity = current_identity(request, db)
    trip = owned_trip(trip_id, identity.session_id, db, identity.user_id)
    if not expenses.valid_day_index(trip, payload.day_index):
        raise HTTPException(status_code=400, detail="所选日期不在当前行程内")
    row = TripExpense(
        trip_id=trip.id,
        day_index=payload.day_index,
        category=payload.category,
        title=payload.title,
        amount=payload.amount,
        note=payload.note,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return TripExpenseOut.model_validate(row)


@router.delete("/{trip_id}/expenses/{expense_id}", status_code=204, response_model=None)
def delete_trip_expense(
    trip_id: str,
    expense_id: int,
    request: Request,
    db: OrmSession = Depends(get_db),
) -> None:
    """删除指定行程中的一条花费记录。"""
    identity = current_identity(request, db)
    trip = owned_trip(trip_id, identity.session_id, db, identity.user_id)
    row = db.scalar(
        select(TripExpense).where(
            TripExpense.id == expense_id,
            TripExpense.trip_id == trip.id,
        )
    )
    if row is None:
        raise HTTPException(status_code=404, detail="花费记录不存在")
    db.delete(row)
    db.commit()
