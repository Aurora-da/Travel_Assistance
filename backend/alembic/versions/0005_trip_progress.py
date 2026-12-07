"""每日执行进度。

Revision ID: 0005_trip_progress
Revises: 0004_trip_templates
Create Date: 2026-11-27
"""
from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0005_trip_progress"
down_revision = "0004_trip_templates"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """创建行程项目执行进度表。"""
    op.create_table(
        "trip_item_progress",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "trip_id",
            sa.String(length=36),
            sa.ForeignKey("trips.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("item_id", sa.String(length=32), nullable=False),
        sa.Column("status", sa.String(length=12), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "status IN ('done', 'skipped')",
            name="ck_trip_item_progress_status",
        ),
        sa.UniqueConstraint(
            "trip_id",
            "item_id",
            name="uq_trip_item_progress_trip_item",
        ),
    )
    op.create_index(
        "ix_trip_item_progress_trip_id",
        "trip_item_progress",
        ["trip_id"],
    )


def downgrade() -> None:
    """删除行程项目执行进度表及其索引。"""
    op.drop_index("ix_trip_item_progress_trip_id", table_name="trip_item_progress")
    op.drop_table("trip_item_progress")
