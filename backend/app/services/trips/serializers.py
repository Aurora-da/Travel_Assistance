from __future__ import annotations

from typing import List, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session as OrmSession

from app.core.config import Settings
from app.models import Message, Trip, TripCollaborator, TripSuggestion, User
from app.schemas import (
    CollaborationMemberOut,
    CollaborationTripResponse,
    CollaborationTripSummary,
    ItineraryPlan,
    MessageOut,
    TripIntake,
    TripResponse,
    TripSuggestionOut,
    TripSummary,
)


def trip_display_title(trip: Trip) -> str:
    """返回用户自定义的行程名称，未命名时回退到模型生成的标题。"""
    return trip.custom_title or trip.title


def trip_response(trip: Trip, messages: List[Message], settings: Settings) -> TripResponse:
    """把行程实体、对话消息和分享信息组装成前端使用的完整响应。"""
    intake = TripIntake.model_validate(trip.intake or {})
    itinerary = ItineraryPlan.model_validate(trip.itinerary) if trip.itinerary else None
    share_url = f"{settings.public_base_url}/s/{trip.share_token}" if trip.share_token else None
    return TripResponse(
        id=trip.id,
        title=trip_display_title(trip),
        status=trip.status,  # type: ignore[arg-type]
        version=trip.version,
        intake=intake,
        itinerary=itinerary,
        missing_fields=intake.missing_fields(),
        messages=[MessageOut.model_validate(message) for message in messages],
        share_token=trip.share_token,
        share_url=share_url,
        created_at=trip.created_at,
        updated_at=trip.updated_at,
    )


def trip_summary(trip: Trip) -> TripSummary:
    """把行程转换为列表页使用的精简摘要。"""
    intake = TripIntake.model_validate(trip.intake or {})
    return TripSummary(
        id=trip.id,
        title=trip_display_title(trip),
        status=trip.status,  # type: ignore[arg-type]
        version=trip.version,
        destination=intake.destination,
        start_date=intake.start_date,
        days=intake.days,
        travelers=intake.travelers,
        has_itinerary=trip.itinerary is not None,
        updated_at=trip.updated_at,
    )


def suggestion_out(db: OrmSession, suggestion: TripSuggestion) -> TripSuggestionOut:
    """把协作建议实体转换为带作者邮箱的输出结构。"""
    author_email = db.scalar(select(User.email).where(User.id == suggestion.author_user_id))
    return TripSuggestionOut(
        id=suggestion.id,
        trip_id=suggestion.trip_id,
        day_index=suggestion.day_index,
        item_id=suggestion.item_id,
        item_title=suggestion.item_title,
        body=suggestion.body,
        status=suggestion.status,  # type: ignore[arg-type]
        author_user_id=suggestion.author_user_id,
        author_email=author_email or "已注销用户",
        resolved_at=suggestion.resolved_at,
        applied_version=suggestion.applied_version,
        created_at=suggestion.created_at,
    )


def collaboration_trip_response(
    db: OrmSession,
    trip: Trip,
    role: str,
    settings: Settings,
    viewer_user_id: Optional[str] = None,
) -> CollaborationTripResponse:
    """组装协作视图中的行程详情、成员列表和当前用户可见的建议。"""
    intake = TripIntake.model_validate(trip.intake or {})
    itinerary = ItineraryPlan.model_validate(trip.itinerary) if trip.itinerary else None
    owner = db.get(User, trip.user_id) if trip.user_id else None
    member_rows = []
    if role == "owner":
        members = db.scalars(
            select(TripCollaborator)
            .where(TripCollaborator.trip_id == trip.id)
            .order_by(TripCollaborator.created_at.asc(), TripCollaborator.id.asc())
        ).all()
        for member in members:
            email = db.scalar(select(User.email).where(User.id == member.user_id))
            member_rows.append(
                CollaborationMemberOut(
                    user_id=member.user_id,
                    email=email or "已注销用户",
                    joined_at=member.created_at,
                )
            )
    suggestion_query = select(TripSuggestion).where(TripSuggestion.trip_id == trip.id)
    if role != "owner":
        suggestion_query = suggestion_query.where(
            TripSuggestion.author_user_id == (viewer_user_id or "")
        )
    suggestions = db.scalars(
        suggestion_query.order_by(
            TripSuggestion.created_at.desc(), TripSuggestion.id.desc()
        ).limit(100)
    ).all()
    invite_url = None
    if role == "owner" and trip.collab_token:
        invite_url = f"{settings.public_base_url}/j/{trip.collab_token}"
    return CollaborationTripResponse(
        id=trip.id,
        title=trip_display_title(trip),
        status=trip.status,  # type: ignore[arg-type]
        version=trip.version,
        intake=intake,
        itinerary=itinerary,
        role=role,  # type: ignore[arg-type]
        owner_email=owner.email if owner else "未知用户",
        invite_url=invite_url,
        members=member_rows,
        suggestions=[suggestion_out(db, suggestion) for suggestion in suggestions],
        created_at=trip.created_at,
        updated_at=trip.updated_at,
    )


def collaboration_trip_summary(
    db: OrmSession,
    trip: Trip,
    owner_email: str,
    pending_suggestions: int,
) -> CollaborationTripSummary:
    """组装协作列表中的行程摘要与待处理建议数量。"""
    intake = TripIntake.model_validate(trip.intake or {})
    return CollaborationTripSummary(
        id=trip.id,
        title=trip_display_title(trip),
        status=trip.status,  # type: ignore[arg-type]
        destination=intake.destination,
        start_date=intake.start_date,
        days=intake.days,
        travelers=intake.travelers,
        updated_at=trip.updated_at,
        owner_email=owner_email,
        pending_suggestions=pending_suggestions,
    )
