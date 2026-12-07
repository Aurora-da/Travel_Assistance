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

# 首个测试版之后新增的字段。生产环境升级使用 Alembic；
# 此列表仅用于让本地 SQLite 文件保持可读，同时不删除用户数据。
SQLITE_UPGRADE_COLUMNS = {
    "users": (("password_hash", "VARCHAR(255)", False),),
    "sessions": (("user_id", "VARCHAR(36)", False),),
    "trips": (
        ("user_id", "VARCHAR(36)", False),
        ("custom_title", "VARCHAR(200)", False),
        ("collab_token", "VARCHAR(96)", True),
        ("collab_created_at", "DATETIME", False),
    ),
}


def get_db():
    """FastAPI 数据库依赖：每个请求创建独立会话，并在请求结束后可靠关闭。"""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _sqlite_table_names(connection) -> set[str]:
    """读取 SQLite 当前已有的表名，用于兼容旧版本数据库结构。"""
    rows = connection.execute(text("SELECT name FROM sqlite_master WHERE type = 'table'"))
    return {row[0] for row in rows}


def ensure_sqlite_schema(bind: Engine) -> None:
    """为已有 SQLite 数据库补充 v0.1 之后新增的会话和行程字段。

    ``Base.metadata.create_all`` 不会修改已有表，因此旧版本创建的本地 ``travel.db`` 会缺少 ``user_id``。此升级可重复执行，会保留全部数据，并且对非 SQLite 引擎不做任何操作；这些引擎的结构变更由 Alembic 管理。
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
    """创建缺失的数据表，并为已有 SQLite 文件补齐后续版本新增的列。"""
    from app import models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    ensure_sqlite_schema(engine)
