"""私有行程模板。

Revision ID: 0004_trip_templates
Revises: 0003_accounts
Create Date: 2026-11-26
"""
from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0004_trip_templates"
down_revision = "0003_accounts"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """创建私有行程模板表。"""
    op.create_table(
        "trip_templates",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("intake", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("itinerary", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_trip_templates_user_id", "trip_templates", ["user_id"])


def downgrade() -> None:
    """删除私有行程模板表及其索引。"""
    op.drop_index("ix_trip_templates_user_id", table_name="trip_templates")
    op.drop_table("trip_templates")
