"""行程协作。

Revision ID: 0008_trip_collaboration
Revises: 0007_trip_expenses
Create Date: 2026-12-03
"""
from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0008_trip_collaboration"
down_revision = "0007_trip_expenses"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """增加协作邀请字段、协作者表和修改建议表。"""
    op.add_column("trips", sa.Column("collab_token", sa.String(length=96), nullable=True))
    op.add_column(
        "trips", sa.Column("collab_created_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.create_index("ix_trips_collab_token", "trips", ["collab_token"], unique=True)

    op.create_table(
        "trip_collaborators",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "trip_id",
            sa.String(length=36),
            sa.ForeignKey("trips.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "invited_by_user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("trip_id", "user_id", name="uq_trip_collaborators_trip_user"),
    )
    op.create_index("ix_trip_collaborators_trip_id", "trip_collaborators", ["trip_id"])
    op.create_index("ix_trip_collaborators_user_id", "trip_collaborators", ["user_id"])

    op.create_table(
        "trip_suggestions",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "trip_id",
            sa.String(length=36),
            sa.ForeignKey("trips.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("day_index", sa.Integer(), nullable=True),
        sa.Column("item_id", sa.String(length=32), nullable=True),
        sa.Column("item_title", sa.String(length=120), nullable=True),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=12), nullable=False, server_default="pending"),
        sa.Column(
            "author_user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "resolved_by_user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("applied_version", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "status IN ('pending', 'accepted', 'dismissed')",
            name="ck_trip_suggestions_status",
        ),
        sa.CheckConstraint(
            "day_index IS NULL OR (day_index >= 1 AND day_index <= 7)",
            name="ck_trip_suggestions_day_index",
        ),
        sa.CheckConstraint("length(body) <= 300", name="ck_trip_suggestions_body"),
    )
    op.create_index("ix_trip_suggestions_trip_id", "trip_suggestions", ["trip_id"])
    op.create_index(
        "ix_trip_suggestions_author_user_id", "trip_suggestions", ["author_user_id"]
    )


def downgrade() -> None:
    """移除协作相关的表、字段与索引。"""
    op.drop_index("ix_trip_suggestions_author_user_id", table_name="trip_suggestions")
    op.drop_index("ix_trip_suggestions_trip_id", table_name="trip_suggestions")
    op.drop_table("trip_suggestions")
    op.drop_index("ix_trip_collaborators_user_id", table_name="trip_collaborators")
    op.drop_index("ix_trip_collaborators_trip_id", table_name="trip_collaborators")
    op.drop_table("trip_collaborators")
    op.drop_index("ix_trips_collab_token", table_name="trips")
    op.drop_column("trips", "collab_created_at")
    op.drop_column("trips", "collab_token")
