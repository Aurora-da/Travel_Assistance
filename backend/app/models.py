from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy import JSON
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base

JsonType = JSON().with_variant(JSONB, "postgresql")


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)
    last_login_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class LoginToken(Base):
    __tablename__ = "login_tokens"
    __table_args__ = (Index("ix_login_tokens_email_created_at", "email", "created_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    email: Mapped[str] = mapped_column(String(254), index=True)
    code_hash: Mapped[str] = mapped_column(String(128))
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    consumed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    request_ip: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class SessionModel(Base):
    __tablename__ = "sessions"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Trip(Base):
    __tablename__ = "trips"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    session_id: Mapped[str] = mapped_column(String(64), ForeignKey("sessions.id"), index=True)
    user_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True
    )
    title: Mapped[str] = mapped_column(String(200), default="新的旅行计划")
    custom_title: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="draft")
    intake: Mapped[dict] = mapped_column(JsonType, default=dict)
    itinerary: Mapped[Optional[dict]] = mapped_column(JsonType, nullable=True)
    version: Mapped[int] = mapped_column(Integer, default=0)
    share_token: Mapped[Optional[str]] = mapped_column(String(96), unique=True, nullable=True, index=True)
    share_created_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    collab_token: Mapped[Optional[str]] = mapped_column(
        String(96), unique=True, nullable=True, index=True
    )
    collab_created_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    revisions: Mapped[list] = relationship("TripRevision", back_populates="trip", cascade="all, delete-orphan")
    feedback: Mapped[Optional["TripFeedback"]] = relationship(
        "TripFeedback", back_populates="trip", cascade="all, delete-orphan", uselist=False
    )
    progress: Mapped[list] = relationship(
        "TripItemProgress", back_populates="trip", cascade="all, delete-orphan"
    )
    reminder: Mapped[Optional["TripReminder"]] = relationship(
        "TripReminder", back_populates="trip", cascade="all, delete-orphan", uselist=False
    )
    collaborators: Mapped[list] = relationship(
        "TripCollaborator", back_populates="trip", cascade="all, delete-orphan"
    )
    suggestions: Mapped[list] = relationship(
        "TripSuggestion", back_populates="trip", cascade="all, delete-orphan"
    )


class TripTemplate(Base):
    """A private, reusable snapshot of one trip owned by a single account."""

    __tablename__ = "trip_templates"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(200))
    intake: Mapped[dict] = mapped_column(JsonType, default=dict)
    itinerary: Mapped[dict] = mapped_column(JsonType)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )

class TripRevision(Base):
    __tablename__ = "trip_revisions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    trip_id: Mapped[str] = mapped_column(String(36), ForeignKey("trips.id"), index=True)
    version: Mapped[int] = mapped_column(Integer)
    itinerary: Mapped[dict] = mapped_column(JsonType)
    source: Mapped[str] = mapped_column(String(20), default="agent")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    trip: Mapped[Trip] = relationship("Trip", back_populates="revisions")


class TripItemProgress(Base):
    """One account-synced completion state for an itinerary item."""

    __tablename__ = "trip_item_progress"
    __table_args__ = (
        UniqueConstraint("trip_id", "item_id", name="uq_trip_item_progress_trip_item"),
        Index("ix_trip_item_progress_trip_id", "trip_id"),
        CheckConstraint("status IN ('done', 'skipped')", name="ck_trip_item_progress_status"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    trip_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("trips.id", ondelete="CASCADE"), nullable=False
    )
    item_id: Mapped[str] = mapped_column(String(32), nullable=False)
    status: Mapped[str] = mapped_column(String(12), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )

    trip: Mapped[Trip] = relationship("Trip", back_populates="progress")


class TripFeedback(Base):
    __tablename__ = "trip_feedback"
    __table_args__ = (
        CheckConstraint("rating >= 1 AND rating <= 5", name="ck_trip_feedback_rating"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    trip_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("trips.id"), unique=True, nullable=False
    )
    itinerary_version: Mapped[int] = mapped_column(Integer, default=0)
    rating: Mapped[int] = mapped_column(Integer)
    day_index: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    reasons: Mapped[list] = mapped_column(JsonType, default=list)
    comment: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )

    trip: Mapped[Trip] = relationship("Trip", back_populates="feedback")


class Message(Base):
    __tablename__ = "messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    trip_id: Mapped[str] = mapped_column(String(36), ForeignKey("trips.id"), index=True)
    role: Mapped[str] = mapped_column(String(20))
    content: Mapped[str] = mapped_column(Text)
    events: Mapped[Optional[dict]] = mapped_column(JsonType, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class AgentRun(Base):
    __tablename__ = "agent_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    trip_id: Mapped[str] = mapped_column(String(36), ForeignKey("trips.id"), index=True)
    kind: Mapped[str] = mapped_column(String(20), default="generate")
    model: Mapped[str] = mapped_column(String(80), default="demo")
    status: Mapped[str] = mapped_column(String(20), default="running")
    tool_calls: Mapped[Optional[dict]] = mapped_column(JsonType, nullable=True)
    prompt_tokens: Mapped[int] = mapped_column(Integer, default=0)
    completion_tokens: Mapped[int] = mapped_column(Integer, default=0)
    latency_ms: Mapped[int] = mapped_column(Integer, default=0)
    error: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)



class ChatTurn(Base):
    """A resumable checkpoint for one chat request."""

    __tablename__ = "chat_turns"
    __table_args__ = (Index("ix_chat_turns_trip_id", "trip_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    trip_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("trips.id", ondelete="CASCADE"), nullable=False
    )
    user_message_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    status: Mapped[str] = mapped_column(String(16), default="running", nullable=False)
    baseline: Mapped[dict] = mapped_column(JsonType, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )


class JobLock(Base):
    """A single-row advisory lock so only one worker runs a scheduled job."""

    __tablename__ = "job_locks"

    name: Mapped[str] = mapped_column(String(64), primary_key=True)
    owner: Mapped[str] = mapped_column(String(64), nullable=False)
    locked_until: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )


class TripReminder(Base):
    """Per-trip opt-in for pre-trip and daily itinerary emails."""

    __tablename__ = "trip_reminders"
    __table_args__ = (
        UniqueConstraint("trip_id", name="uq_trip_reminders_trip"),
        CheckConstraint(
            "daily_hour >= 0 AND daily_hour <= 23", name="ck_trip_reminders_daily_hour"
        ),
        CheckConstraint(
            "advance_days >= 0 AND advance_days <= 14", name="ck_trip_reminders_advance_days"
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    trip_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("trips.id", ondelete="CASCADE"), nullable=False, index=True
    )
    enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    daily_hour: Mapped[int] = mapped_column(Integer, default=7, nullable=False)
    advance_days: Mapped[int] = mapped_column(Integer, default=3, nullable=False)
    unsubscribe_token: Mapped[str] = mapped_column(
        String(64), unique=True, nullable=False, index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )

    trip: Mapped[Trip] = relationship("Trip", back_populates="reminder")
    deliveries: Mapped[list] = relationship(
        "TripReminderDelivery", back_populates="reminder", cascade="all, delete-orphan"
    )


class TripReminderDelivery(Base):
    """One claimed reminder slot; the unique key makes sending idempotent."""

    __tablename__ = "trip_reminder_deliveries"
    __table_args__ = (
        UniqueConstraint("reminder_id", "slot_key", name="uq_reminder_delivery_slot"),
        Index("ix_trip_reminder_deliveries_reminder_id", "reminder_id"),
        CheckConstraint(
            "status IN ('pending', 'sent', 'failed', 'skipped')",
            name="ck_trip_reminder_deliveries_status",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    reminder_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("trip_reminders.id", ondelete="CASCADE"), nullable=False
    )
    kind: Mapped[str] = mapped_column(String(20), nullable=False)
    slot_key: Mapped[str] = mapped_column(String(80), nullable=False)
    status: Mapped[str] = mapped_column(String(12), default="pending", nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    error: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    sent_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )

    reminder: Mapped[TripReminder] = relationship("TripReminder", back_populates="deliveries")

class TripExpense(Base):
    """One receipt logged by the traveller while executing the itinerary."""

    __tablename__ = "trip_expenses"
    __table_args__ = (
        Index("ix_trip_expenses_trip_id", "trip_id"),
        CheckConstraint(
            "category IN ('transport', 'food', 'tickets', 'lodging', 'other')",
            name="ck_trip_expenses_category",
        ),
        CheckConstraint("amount > 0 AND amount <= 1000000", name="ck_trip_expenses_amount"),
        CheckConstraint(
            "day_index IS NULL OR (day_index >= 1 AND day_index <= 7)",
            name="ck_trip_expenses_day_index",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    trip_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("trips.id", ondelete="CASCADE"), nullable=False
    )
    day_index: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    category: Mapped[str] = mapped_column(String(16), nullable=False, default="other")
    title: Mapped[str] = mapped_column(String(80), nullable=False)
    amount: Mapped[int] = mapped_column(Integer, nullable=False)
    note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class TripCollaborator(Base):
    """A signed-in user invited to view a trip and submit suggestions."""

    __tablename__ = "trip_collaborators"
    __table_args__ = (
        UniqueConstraint("trip_id", "user_id", name="uq_trip_collaborators_trip_user"),
        Index("ix_trip_collaborators_trip_id", "trip_id"),
        Index("ix_trip_collaborators_user_id", "user_id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    trip_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("trips.id", ondelete="CASCADE"), nullable=False
    )
    user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    invited_by_user_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    trip: Mapped[Trip] = relationship("Trip", back_populates="collaborators")


class TripSuggestion(Base):
    """A collaborator's proposed change, reviewed by the trip owner."""

    __tablename__ = "trip_suggestions"
    __table_args__ = (
        Index("ix_trip_suggestions_trip_id", "trip_id"),
        Index("ix_trip_suggestions_author_user_id", "author_user_id"),
        CheckConstraint(
            "status IN ('pending', 'accepted', 'dismissed')",
            name="ck_trip_suggestions_status",
        ),
        CheckConstraint(
            "day_index IS NULL OR (day_index >= 1 AND day_index <= 7)",
            name="ck_trip_suggestions_day_index",
        ),
        CheckConstraint("length(body) <= 300", name="ck_trip_suggestions_body"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    trip_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("trips.id", ondelete="CASCADE"), nullable=False
    )
    day_index: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    item_id: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    item_title: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(12), default="pending", nullable=False)
    author_user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    resolved_by_user_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    resolved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    applied_version: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    trip: Mapped[Trip] = relationship("Trip", back_populates="suggestions")
