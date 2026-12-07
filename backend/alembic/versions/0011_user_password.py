"""用户密码登录。

Revision ID: 0011_user_password
Revises: 0010_trip_custom_title
Create Date: 2026-12-07
"""
from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0011_user_password"
down_revision = "0010_trip_custom_title"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """为用户表增加密码哈希字段，支持邮箱密码登录。"""
    op.add_column("users", sa.Column("password_hash", sa.String(length=255), nullable=True))


def downgrade() -> None:
    """删除用户密码哈希字段。"""
    op.drop_column("users", "password_hash")
