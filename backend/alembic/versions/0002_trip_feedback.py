"""行程反馈。

Revision ID: 0002_trip_feedback
Revises: 0001_initial
Create Date: 2026-11-24
"""
from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0002_trip_feedback"
down_revision = "0001_initial"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """创建行程反馈表。"""
    op.create_table(
        "trip_feedback",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("trip_id", sa.String(length=36), sa.ForeignKey("trips.id"), nullable=False),
        sa.Column("itinerary_version", sa.Integer(), nullable=False),
        sa.Column("rating", sa.Integer(), nullable=False),
        sa.Column("day_index", sa.Integer(), nullable=True),
        sa.Column("reasons", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("comment", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("rating >= 1 AND rating <= 5", name="ck_trip_feedback_rating"),
        sa.UniqueConstraint("trip_id", name="uq_trip_feedback_trip_id"),
    )


def downgrade() -> None:
    """删除行程反馈表。"""
    op.drop_table("trip_feedback")