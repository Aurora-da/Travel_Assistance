"""trip custom title

Revision ID: 0010_trip_custom_title
Revises: 0009_chat_turns
Create Date: 2026-12-04
"""
from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0010_trip_custom_title"
down_revision = "0009_chat_turns"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("trips", sa.Column("custom_title", sa.String(length=200), nullable=True))


def downgrade() -> None:
    op.drop_column("trips", "custom_title")
