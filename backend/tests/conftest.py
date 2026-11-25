from __future__ import annotations

import json
import os
import tempfile
from pathlib import Path

TEST_DB_DIR = tempfile.mkdtemp(prefix="travel-assistant-tests-")
os.environ["DATABASE_URL"] = f"sqlite:///{Path(TEST_DB_DIR, 'test.db').as_posix()}"
os.environ["DEMO_MODE"] = "1"
os.environ["APP_ENV"] = "test"
os.environ["SESSION_SECRET"] = "test-session-secret"
os.environ["PUBLIC_BASE_URL"] = "http://testserver"
os.environ.setdefault("PDF_ENABLED", "0")
os.environ["AUTH_ENABLED"] = "1"
os.environ["AUTH_DEV_CODE"] = "1"
os.environ["AUTH_RESEND_SECONDS"] = "0"

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def app():
    from app.main import app as fastapi_app

    return fastapi_app


def login_as(client: TestClient, email: str) -> dict:
    """Create or reuse an account and bind this TestClient session to it."""
    requested = client.post("/api/auth/request-code", json={"email": email})
    assert requested.status_code == 200, requested.text
    code = requested.json()["dev_code"]
    assert code and len(code) == 6
    verified = client.post("/api/auth/verify", json={"email": email, "code": code})
    assert verified.status_code == 200, verified.text
    return verified.json()


@pytest.fixture()
def client(app):
    from app.db import Base, engine

    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    with TestClient(app) as test_client:
        login_as(test_client, "fixture-owner@example.com")
        yield test_client


@pytest.fixture()
def second_client(app):
    from app.db import Base, engine

    Base.metadata.create_all(bind=engine)
    with TestClient(app) as test_client:
        login_as(test_client, "fixture-other@example.com")
        yield test_client


@pytest.fixture()
def db_session():
    from app.db import Base, SessionLocal, engine

    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


def collect_sse(response) -> list[dict]:
    events: list[dict] = []
    current: dict = {}
    for line in response.iter_lines():
        if not line:
            if current:
                events.append(current)
                current = {}
            continue
        if line.startswith("event:"):
            current["event"] = line.split(":", 1)[1].strip()
        elif line.startswith("data:"):
            current["data"] = json.loads(line.split(":", 1)[1].strip())
    if current:
        events.append(current)
    return events


def generate_trip(client: TestClient, **intake) -> tuple[str, list[dict]]:
    payload = {
        "destination": "成都",
        "start_date": "2026-12-01",
        "days": 3,
        "travelers": 2,
        **intake,
    }
    created = client.post("/api/trips", json=payload)
    assert created.status_code == 200, created.text
    trip_id = created.json()["id"]
    with client.stream(
        "POST",
        f"/api/trips/{trip_id}/chat",
        json={"message": "按这些信息开始生成行程", "force_generate": True},
    ) as response:
        assert response.status_code == 200, response.text
        events = collect_sse(response)
    return trip_id, events
