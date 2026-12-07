from __future__ import annotations

import asyncio
import json
import secrets
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import StreamingResponse
from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session as OrmSession

from app.core.config import get_settings
from app.core.db import get_db
from app.core.deps import require_user
from app.models import Trip, TripCollaborator, TripSuggestion, User, utcnow
from app.schemas import (
    CollaborationInviteRequest,
    CollaborationInviteResponse,
    CollaborationJoinResponse,
    CollaborationTripResponse,
    CollaborationTripSummary,
    ItineraryPlan,
    TripSuggestionCreate,
    TripSuggestionOut,
)
from app.services.collaboration import accept_suggestion_job
from app.services.trips.serializers import (
    collaboration_trip_response,
    collaboration_trip_summary,
    suggestion_out,
)

MAX_COLLABORATORS = 10
MAX_PENDING_SUGGESTIONS = 50

router = APIRouter(tags=["collaboration"], dependencies=[Depends(require_user)])


def _trip_or_404(db: OrmSession, trip_id: str) -> Trip:
    """按 ID 读取行程，不存在时统一抛出 404，避免泄露资源是否存在。"""
    trip = db.get(Trip, trip_id)
    if trip is None:
        raise HTTPException(status_code=404, detail="行程不存在")
    return trip


def _role_for(db: OrmSession, trip: Trip, user_id: str) -> Optional[str]:
    """判断用户在指定行程中的角色，返回 owner、collaborator 或 None。"""
    if trip.user_id == user_id:
        return "owner"
    member = db.scalar(
        select(TripCollaborator.id).where(
            TripCollaborator.trip_id == trip.id,
            TripCollaborator.user_id == user_id,
        )
    )
    return "collaborator" if member else None


def _collaboration_access(db: OrmSession, trip_id: str, user: User) -> tuple[Trip, str]:
    """返回行程和当前账号的角色；非参与者不可见。"""
    trip = _trip_or_404(db, trip_id)
    role = _role_for(db, trip, user.id)
    if role is None:
        raise HTTPException(status_code=404, detail="行程不存在")
    return trip, role


def _owner_trip(db: OrmSession, trip_id: str, user: User) -> Trip:
    """读取行程并校验当前用户必须是所有者，否则按行程不存在处理。"""
    trip = _trip_or_404(db, trip_id)
    if trip.user_id != user.id:
        raise HTTPException(status_code=404, detail="行程不存在")
    return trip


def _dismiss_pending(
    db: OrmSession,
    trip_id: str,
    resolver_id: str,
    author_user_id: Optional[str] = None,
) -> None:
    """批量关闭行程中待处理的建议，可按建议作者进一步缩小范围。"""
    stmt = update(TripSuggestion).where(
        TripSuggestion.trip_id == trip_id,
        TripSuggestion.status == "pending",
    )
    if author_user_id is not None:
        stmt = stmt.where(TripSuggestion.author_user_id == author_user_id)
    db.execute(
        stmt.values(
            status="dismissed",
            resolved_by_user_id=resolver_id,
            resolved_at=utcnow(),
        )
    )


def _suggestion_or_404(
    db: OrmSession, trip_id: str, suggestion_id: int
) -> TripSuggestion:
    """读取属于指定行程的修改建议，防止跨行程访问其他建议。"""
    suggestion = db.get(TripSuggestion, suggestion_id)
    if suggestion is None or suggestion.trip_id != trip_id:
        raise HTTPException(status_code=404, detail="建议不存在")
    return suggestion


@router.post(
    "/trips/{trip_id}/collaboration/invite",
    response_model=CollaborationInviteResponse,
)
def create_invite(
    trip_id: str,
    payload: Optional[CollaborationInviteRequest] = None,
    user: User = Depends(require_user),
    db: OrmSession = Depends(get_db),
) -> CollaborationInviteResponse:
    """为行程创建或重置协作邀请令牌，并返回可直接分享的邀请链接。"""
    trip = _owner_trip(db, trip_id, user)
    reset = bool(payload and payload.reset)
    if reset or not trip.collab_token:
        trip.collab_token = secrets.token_urlsafe(32)
        trip.collab_created_at = utcnow()
        db.commit()
        db.refresh(trip)
    settings = get_settings()
    token = trip.collab_token or ""
    return CollaborationInviteResponse(
        token=token,
        url=f"{settings.public_base_url}/j/{token}",
    )


@router.delete("/trips/{trip_id}/collaboration", status_code=204, response_model=None)
def cancel_collaboration(
    trip_id: str,
    user: User = Depends(require_user),
    db: OrmSession = Depends(get_db),
) -> Response:
    """停止共享：撤销链接、移除成员并关闭待处理建议。"""
    trip = _owner_trip(db, trip_id, user)
    _dismiss_pending(db, trip.id, user.id)
    db.execute(delete(TripCollaborator).where(TripCollaborator.trip_id == trip.id))
    trip.collab_token = None
    trip.collab_created_at = None
    db.commit()
    return Response(status_code=204)


@router.post(
    "/collaboration/join/{token}",
    response_model=CollaborationJoinResponse,
)
def join_collaboration(
    token: str,
    user: User = Depends(require_user),
    db: OrmSession = Depends(get_db),
) -> CollaborationJoinResponse:
    """校验邀请令牌后把当前用户加入协作行程，并返回行程概要。"""
    trip = db.scalar(select(Trip).where(Trip.collab_token == token))
    if trip is None:
        raise HTTPException(status_code=404, detail="邀请链接无效或已失效")
    if trip.user_id == user.id:
        return CollaborationJoinResponse(trip_id=trip.id, role="owner")
    existing = db.scalar(
        select(TripCollaborator.id).where(
            TripCollaborator.trip_id == trip.id,
            TripCollaborator.user_id == user.id,
        )
    )
    if existing is None:
        count = int(
            db.scalar(
                select(func.count(TripCollaborator.id)).where(
                    TripCollaborator.trip_id == trip.id
                )
            )
            or 0
        )
        if count >= MAX_COLLABORATORS:
            raise HTTPException(status_code=429, detail="同行人数已达上限（10 人）")
        db.add(
            TripCollaborator(
                trip_id=trip.id,
                user_id=user.id,
                invited_by_user_id=trip.user_id,
            )
        )
        db.commit()
    return CollaborationJoinResponse(trip_id=trip.id, role="collaborator")


@router.get(
    "/collaboration/trips",
    response_model=list[CollaborationTripSummary],
)
def list_collaboration_trips(
    user: User = Depends(require_user),
    db: OrmSession = Depends(get_db),
) -> list[CollaborationTripSummary]:
    """列出当前用户以协作者身份参与的行程，不包含自己拥有的行程。"""
    rows = db.execute(
        select(Trip, User.email, func.count(TripSuggestion.id))
        .join(TripCollaborator, TripCollaborator.trip_id == Trip.id)
        .outerjoin(User, User.id == Trip.user_id)
        .outerjoin(
            TripSuggestion,
            (TripSuggestion.trip_id == Trip.id)
            & (TripSuggestion.author_user_id == user.id)
            & (TripSuggestion.status == "pending"),
        )
        .where(TripCollaborator.user_id == user.id)
        .group_by(Trip.id, User.email)
        .order_by(Trip.updated_at.desc(), Trip.created_at.desc())
        .limit(20)
    ).all()
    return [
        collaboration_trip_summary(db, trip, email or "未知用户", int(pending or 0))
        for trip, email, pending in rows
    ]


@router.get(
    "/collaboration/trips/{trip_id}",
    response_model=CollaborationTripResponse,
)
def get_collaboration_trip(
    trip_id: str,
    user: User = Depends(require_user),
    db: OrmSession = Depends(get_db),
) -> CollaborationTripResponse:
    """返回协作者可见的行程详情、当前角色和待处理建议。"""
    trip, role = _collaboration_access(db, trip_id, user)
    return collaboration_trip_response(db, trip, role, get_settings(), user.id)


@router.post(
    "/trips/{trip_id}/suggestions",
    response_model=TripSuggestionOut,
    status_code=201,
)
def create_suggestion(
    trip_id: str,
    payload: TripSuggestionCreate,
    user: User = Depends(require_user),
    db: OrmSession = Depends(get_db),
) -> TripSuggestionOut:
    """保存协作者提交的修改建议，并限制单个行程的待处理建议数量。"""
    trip, role = _collaboration_access(db, trip_id, user)
    if role != "collaborator":
        raise HTTPException(status_code=403, detail="只有同行人可以提交建议")
    if not trip.itinerary:
        raise HTTPException(status_code=409, detail="主人还没有生成行程，暂时不能提建议")

    pending = int(
        db.scalar(
            select(func.count(TripSuggestion.id)).where(
                TripSuggestion.trip_id == trip.id,
                TripSuggestion.status == "pending",
            )
        )
        or 0
    )
    if pending >= MAX_PENDING_SUGGESTIONS:
        raise HTTPException(
            status_code=429, detail="待处理建议太多了，请等主人先处理一部分"
        )

    plan = ItineraryPlan.model_validate(trip.itinerary)
    day_index = payload.day_index
    item_title = None
    if payload.item_id:
        matched = None
        for day in plan.days:
            for item in day.items:
                if item.id == payload.item_id:
                    matched = (day.day_index, item.title)
                    break
            if matched:
                break
        if matched is None:
            raise HTTPException(status_code=400, detail="所选行程项不存在")
        if day_index is not None and day_index != matched[0]:
            raise HTTPException(status_code=400, detail="行程项不在所选日期内")
        day_index = matched[0]
        item_title = matched[1]
    if day_index is not None and not any(day.day_index == day_index for day in plan.days):
        raise HTTPException(status_code=400, detail="所选日期不在当前行程内")

    row = TripSuggestion(
        trip_id=trip.id,
        day_index=day_index,
        item_id=payload.item_id,
        item_title=item_title,
        body=payload.body,
        status="pending",
        author_user_id=user.id,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return suggestion_out(db, row)


@router.post("/trips/{trip_id}/suggestions/{suggestion_id}/accept")
async def accept_suggestion(
    trip_id: str,
    suggestion_id: int,
    request: Request,
    user: User = Depends(require_user),
    db: OrmSession = Depends(get_db),
) -> StreamingResponse:
    """接受修改建议并启动后台处理任务，通过 SSE 实时返回处理进度。"""
    trip = _owner_trip(db, trip_id, user)
    suggestion = _suggestion_or_404(db, trip.id, suggestion_id)
    if suggestion.status != "pending":
        raise HTTPException(status_code=409, detail="这条建议已经处理过了")
    if not trip.itinerary:
        raise HTTPException(status_code=409, detail="当前还没有可调整的行程")

    active = request.app.state.active_trips
    if not await active.acquire(trip.id):
        raise HTTPException(status_code=429, detail="这个行程正在生成中，请稍候")

    queue: asyncio.Queue = asyncio.Queue()
    task = asyncio.create_task(
        accept_suggestion_job(trip.id, suggestion_id, user.id, queue, active, get_settings())
    )
    request.app.state.chat_tasks.add(task)
    task.add_done_callback(request.app.state.chat_tasks.discard)

    async def event_stream():
        """持续轮询后台建议任务的状态，把阶段、结果和错误封装成 SSE 事件。"""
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


@router.post(
    "/trips/{trip_id}/suggestions/{suggestion_id}/dismiss",
    response_model=TripSuggestionOut,
)
def dismiss_suggestion(
    trip_id: str,
    suggestion_id: int,
    user: User = Depends(require_user),
    db: OrmSession = Depends(get_db),
) -> TripSuggestionOut:
    """由行程所有者关闭一条待处理建议，并记录处理人和处理时间。"""
    trip = _owner_trip(db, trip_id, user)
    suggestion = _suggestion_or_404(db, trip.id, suggestion_id)
    if suggestion.status != "pending":
        raise HTTPException(status_code=409, detail="这条建议已经处理过了")
    suggestion.status = "dismissed"
    suggestion.resolved_by_user_id = user.id
    suggestion.resolved_at = utcnow()
    db.commit()
    db.refresh(suggestion)
    return suggestion_out(db, suggestion)


@router.delete(
    "/trips/{trip_id}/collaboration/members/{member_user_id}",
    status_code=204,
    response_model=None,
)
def remove_member(
    trip_id: str,
    member_user_id: str,
    user: User = Depends(require_user),
    db: OrmSession = Depends(get_db),
) -> Response:
    """由所有者把指定协作者移出行程，并关闭该成员留下的待处理建议。"""
    trip = _owner_trip(db, trip_id, user)
    member = db.scalar(
        select(TripCollaborator).where(
            TripCollaborator.trip_id == trip.id,
            TripCollaborator.user_id == member_user_id,
        )
    )
    if member is None:
        raise HTTPException(status_code=404, detail="成员不存在")
    _dismiss_pending(db, trip.id, user.id, author_user_id=member_user_id)
    db.delete(member)
    db.commit()
    return Response(status_code=204)

