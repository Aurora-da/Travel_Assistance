"""对话轮次检查点。

Revision ID: 0009_chat_turns
Revises: 0008_trip_collaboration
Create Date: 2026-12-03
"""
from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0009_chat_turns"
down_revision = "0008_trip_collaboration"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """创建对话轮次检查点表，用于撤销和重新执行对话。"""
    op.create_table(
        "chat_turns",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "trip_id",
            sa.String(length=36),
            sa.ForeignKey("trips.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("user_message_id", sa.Integer(), nullable=True),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("baseline", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_chat_turns_trip_id", "chat_turns", ["trip_id"])


def downgrade() -> None:
    """删除对话轮次检查点表及其索引。"""
    op.drop_index("ix_chat_turns_trip_id", table_name="chat_turns")
    op.drop_table("chat_turns")
