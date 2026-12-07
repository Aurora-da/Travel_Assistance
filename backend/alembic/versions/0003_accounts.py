"""账号与跨设备行程。

Revision ID: 0003_accounts
Revises: 0002_trip_feedback
Create Date: 2026-11-25
"""
from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0003_accounts"
down_revision = "0002_trip_feedback"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """创建账号、登录令牌与服务器会话表，并关联行程。"""
    op.create_table(
        "users",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("email", sa.String(length=254), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_login_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_users_email", "users", ["email"], unique=True)

    op.create_table(
        "login_tokens",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("email", sa.String(length=254), nullable=False),
        sa.Column("code_hash", sa.String(length=128), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("request_ip", sa.String(length=64), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_login_tokens_email", "login_tokens", ["email"])
    op.create_index(
        "ix_login_tokens_email_created_at", "login_tokens", ["email", "created_at"]
    )

    op.add_column("sessions", sa.Column("user_id", sa.String(length=36), nullable=True))
    op.create_index("ix_sessions_user_id", "sessions", ["user_id"])
    op.create_foreign_key(
        "fk_sessions_user_id_users",
        "sessions",
        "users",
        ["user_id"],
        ["id"],
        ondelete="SET NULL",
    )

    op.add_column("trips", sa.Column("user_id", sa.String(length=36), nullable=True))
    op.create_index("ix_trips_user_id", "trips", ["user_id"])
    op.create_foreign_key(
        "fk_trips_user_id_users",
        "trips",
        "users",
        ["user_id"],
        ["id"],
        ondelete="CASCADE",
    )


def downgrade() -> None:
    """移除账号相关表及行程上的用户外键。"""
    op.drop_constraint("fk_trips_user_id_users", "trips", type_="foreignkey")
    op.drop_index("ix_trips_user_id", table_name="trips")
    op.drop_column("trips", "user_id")

    op.drop_constraint("fk_sessions_user_id_users", "sessions", type_="foreignkey")
    op.drop_index("ix_sessions_user_id", table_name="sessions")
    op.drop_column("sessions", "user_id")

    op.drop_index("ix_login_tokens_email_created_at", table_name="login_tokens")
    op.drop_index("ix_login_tokens_email", table_name="login_tokens")
    op.drop_table("login_tokens")

    op.drop_index("ix_users_email", table_name="users")
    op.drop_table("users")
