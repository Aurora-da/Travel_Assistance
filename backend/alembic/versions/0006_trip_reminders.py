"""行程提醒与任务锁。

Revision ID: 0006_trip_reminders
Revises: 0005_trip_progress
Create Date: 2026-11-27
"""
from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0006_trip_reminders"
down_revision = "0005_trip_progress"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """创建提醒配置、投递记录和任务锁表。"""
    op.create_table(
        "job_locks",
        sa.Column("name", sa.String(length=64), primary_key=True),
        sa.Column("owner", sa.String(length=64), nullable=False),
        sa.Column("locked_until", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "trip_reminders",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "trip_id",
            sa.String(length=36),
            sa.ForeignKey("trips.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("daily_hour", sa.Integer(), nullable=False, server_default="7"),
        sa.Column("advance_days", sa.Integer(), nullable=False, server_default="3"),
        sa.Column("unsubscribe_token", sa.String(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "daily_hour >= 0 AND daily_hour <= 23", name="ck_trip_reminders_daily_hour"
        ),
        sa.CheckConstraint(
            "advance_days >= 0 AND advance_days <= 14",
            name="ck_trip_reminders_advance_days",
        ),
        sa.UniqueConstraint("trip_id", name="uq_trip_reminders_trip"),
    )
    op.create_index("ix_trip_reminders_trip_id", "trip_reminders", ["trip_id"])
    op.create_index(
        "ix_trip_reminders_unsubscribe_token",
        "trip_reminders",
        ["unsubscribe_token"],
        unique=True,
    )

    op.create_table(
        "trip_reminder_deliveries",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "reminder_id",
            sa.Integer(),
            sa.ForeignKey("trip_reminders.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("kind", sa.String(length=20), nullable=False),
        sa.Column("slot_key", sa.String(length=80), nullable=False),
        sa.Column("status", sa.String(length=12), nullable=False, server_default="pending"),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "status IN ('pending', 'sent', 'failed', 'skipped')",
            name="ck_trip_reminder_deliveries_status",
        ),
        sa.UniqueConstraint("reminder_id", "slot_key", name="uq_reminder_delivery_slot"),
    )
    op.create_index(
        "ix_trip_reminder_deliveries_reminder_id",
        "trip_reminder_deliveries",
        ["reminder_id"],
    )


def downgrade() -> None:
    """删除提醒相关表及其索引。"""
    op.drop_index(
        "ix_trip_reminder_deliveries_reminder_id", table_name="trip_reminder_deliveries"
    )
    op.drop_table("trip_reminder_deliveries")
    op.drop_index("ix_trip_reminders_unsubscribe_token", table_name="trip_reminders")
    op.drop_index("ix_trip_reminders_trip_id", table_name="trip_reminders")
    op.drop_table("trip_reminders")
    op.drop_table("job_locks")
