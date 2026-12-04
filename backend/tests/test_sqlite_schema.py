from __future__ import annotations

from sqlalchemy import create_engine, text

from app import models  # noqa: F401  (registers tables on Base.metadata)
from app.db import Base, ensure_sqlite_schema


def _columns(engine, table: str) -> set[str]:
    with engine.connect() as connection:
        return {row[1] for row in connection.execute(text(f"PRAGMA table_info({table})"))}


def _indexes(engine, table: str) -> set[str]:
    with engine.connect() as connection:
        return {row[1] for row in connection.execute(text(f"PRAGMA index_list({table})"))}


def _legacy_database(tmp_path):
    engine = create_engine(f"sqlite:///{(tmp_path / 'legacy.db').as_posix()}", future=True)
    with engine.begin() as connection:
        connection.execute(
            text(
                "CREATE TABLE sessions ("
                "id VARCHAR(64) PRIMARY KEY, created_at DATETIME, last_seen_at DATETIME)"
            )
        )
        connection.execute(
            text(
                "CREATE TABLE trips ("
                "id VARCHAR(36) PRIMARY KEY, session_id VARCHAR(64), title VARCHAR(200), "
                "status VARCHAR(20), intake JSON, itinerary JSON, version INTEGER, "
                "share_token VARCHAR(96), share_created_at DATETIME, "
                "created_at DATETIME, updated_at DATETIME)"
            )
        )
        connection.execute(text("INSERT INTO sessions (id) VALUES ('legacy-session')"))
        connection.execute(
            text("INSERT INTO trips (id, session_id, title) VALUES ('legacy-trip', 'legacy-session', '旧行程')")
        )
    return engine


def test_sqlite_upgrade_adds_account_columns_and_keeps_rows(tmp_path):
    engine = _legacy_database(tmp_path)

    ensure_sqlite_schema(engine)

    assert "user_id" in _columns(engine, "sessions")
    assert "user_id" in _columns(engine, "trips")
    assert "custom_title" in _columns(engine, "trips")
    assert "collab_token" in _columns(engine, "trips")
    assert "collab_created_at" in _columns(engine, "trips")
    assert "ix_sessions_user_id" in _indexes(engine, "sessions")
    assert "ix_trips_user_id" in _indexes(engine, "trips")
    assert "ix_trips_collab_token" in _indexes(engine, "trips")

    with engine.connect() as connection:
        assert connection.execute(text("SELECT COUNT(*) FROM sessions")).scalar_one() == 1
        title = connection.execute(text("SELECT title FROM trips")).scalar_one()
    assert title == "旧行程"


def test_sqlite_upgrade_is_idempotent(tmp_path):
    engine = _legacy_database(tmp_path)

    ensure_sqlite_schema(engine)
    ensure_sqlite_schema(engine)

    assert "user_id" in _columns(engine, "sessions")
    assert "user_id" in _columns(engine, "trips")
    assert "custom_title" in _columns(engine, "trips")
    assert "collab_token" in _columns(engine, "trips")
    assert "collab_created_at" in _columns(engine, "trips")
    assert "ix_trips_collab_token" in _indexes(engine, "trips")


def test_sqlite_upgrade_handles_empty_database(tmp_path):
    engine = create_engine(f"sqlite:///{(tmp_path / 'empty.db').as_posix()}", future=True)

    ensure_sqlite_schema(engine)

    with engine.connect() as connection:
        tables = {
            row[0]
            for row in connection.execute(
                text("SELECT name FROM sqlite_master WHERE type = 'table'")
            )
        }
    assert tables == set()


def test_sqlite_upgrade_runs_after_create_all_for_fresh_database(tmp_path):
    engine = create_engine(f"sqlite:///{(tmp_path / 'fresh.db').as_posix()}", future=True)
    Base.metadata.create_all(bind=engine)

    ensure_sqlite_schema(engine)

    assert "user_id" in _columns(engine, "sessions")
    assert "user_id" in _columns(engine, "trips")
    assert "custom_title" in _columns(engine, "trips")
    assert "collab_token" in _columns(engine, "trips")
    assert "collab_created_at" in _columns(engine, "trips")
    assert "ix_sessions_user_id" in _indexes(engine, "sessions")
    assert "ix_trips_user_id" in _indexes(engine, "trips")
    assert "ix_trips_collab_token" in _indexes(engine, "trips")


class _Dialect:
    name = "postgresql"


class _FakeBind:
    dialect = _Dialect()

    def begin(self):  # pragma: no cover - must never be called
        raise AssertionError("non-SQLite engines must not be touched")


def test_sqlite_upgrade_skips_non_sqlite_engines():
    ensure_sqlite_schema(_FakeBind())  # type: ignore[arg-type]


def test_init_db_upgrades_legacy_database(tmp_path, monkeypatch):
    from app import db as db_module

    engine = _legacy_database(tmp_path)
    monkeypatch.setattr(db_module, "engine", engine)

    db_module.init_db()

    assert "user_id" in _columns(engine, "sessions")
    assert "user_id" in _columns(engine, "trips")
