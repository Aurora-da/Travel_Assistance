"""行程支出账本。

Revision ID: 0007_trip_expenses
Revises: 0006_trip_reminders
Create Date: 2026-11-27
"""
from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0007_trip_expenses"
down_revision = "0006_trip_reminders"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """创建行程实际支出表。"""
    op.create_table(
        "trip_expenses",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "trip_id",
            sa.String(length=36),
            sa.ForeignKey("trips.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("day_index", sa.Integer(), nullable=True),
        sa.Column("category", sa.String(length=16), nullable=False, server_default="other"),
        sa.Column("title", sa.String(length=80), nullable=False),
        sa.Column("amount", sa.Integer(), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "category IN ('transport', 'food', 'tickets', 'lodging', 'other')",
            name="ck_trip_expenses_category",
        ),
        sa.CheckConstraint(
            "amount > 0 AND amount <= 1000000", name="ck_trip_expenses_amount"
        ),
        sa.CheckConstraint(
            "day_index IS NULL OR (day_index >= 1 AND day_index <= 7)",
            name="ck_trip_expenses_day_index",
        ),
    )
    op.create_index("ix_trip_expenses_trip_id", "trip_expenses", ["trip_id"])


def downgrade() -> None:
    """删除行程实际支出表及其索引。"""
    op.drop_index("ix_trip_expenses_trip_id", table_name="trip_expenses")
    op.drop_table("trip_expenses")
