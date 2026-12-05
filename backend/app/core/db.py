from __future__ import annotations

from sqlalchemy import Engine, create_engine, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.core.config import get_settings


class Base(DeclarativeBase):
    pass


settings = get_settings()
connect_args = {"check_same_thread": False} if settings.database_url.startswith("sqlite") else {}
engine = create_engine(settings.database_url, pool_pre_ping=True, connect_args=connect_args, future=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)

# Columns added after the first beta release. Production upgrades use Alembic;
# this list only keeps local SQLite files readable without deleting user data.
SQLITE_UPGRADE_COLUMNS = {
    "sessions": (("user_id", "VARCHAR(36)", False),),
    "trips": (
        ("user_id", "VARCHAR(36)", False),
        ("custom_title", "VARCHAR(200)", False),
        ("collab_token", "VARCHAR(96)", True),
        ("collab_created_at", "DATETIME", False),
    ),
}


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _sqlite_table_names(connection) -> set[str]:
    rows = connection.execute(text("SELECT name FROM sqlite_master WHERE type = 'table'"))
    return {row[0] for row in rows}


def ensure_sqlite_schema(bind: Engine) -> None:
    """Add post-v0.1 session/trip columns to an existing SQLite database.

    ``Base.metadata.create_all`` never alters existing tables, so a local
    ``travel.db`` created by an older build would miss ``user_id``. This
    upgrade is idempotent, keeps all rows, and is a no-op for non-SQLite
    engines, where Alembic owns schema changes.
    """
    if bind.dialect.name != "sqlite":
        return

    with bind.begin() as connection:
        tables = _sqlite_table_names(connection)
        for table, columns in SQLITE_UPGRADE_COLUMNS.items():
            if table not in tables:
                continue
            existing = {
                row[1] for row in connection.execute(text(f"PRAGMA table_info({table})"))
            }
            for column, ddl_type, unique in columns:
                if column not in existing:
                    connection.execute(text(f"ALTER TABLE {table} ADD COLUMN {column} {ddl_type}"))
                unique_sql = "UNIQUE " if unique else ""
                connection.execute(
                    text(
                        f"CREATE {unique_sql}INDEX IF NOT EXISTS ix_{table}_{column} "
                        f"ON {table} ({column})"
                    )
                )


def init_db() -> None:
    from app import models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    ensure_sqlite_schema(engine)
