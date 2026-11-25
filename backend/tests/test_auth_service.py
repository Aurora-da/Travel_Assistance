from __future__ import annotations

from dataclasses import replace
from datetime import timedelta
from uuid import uuid4

import pytest
from sqlalchemy import func, select

from app.config import get_settings
from app.models import (
    AgentRun,
    LoginToken,
    Message,
    SessionModel,
    Trip,
    TripRevision,
    User,
    utcnow,
)
from app.services.auth import (
    AuthError,
    AuthRateLimited,
    AuthUnavailable,
    AuthValidationError,
    bind_session_to_user,
    delete_account,
    request_login_code,
    verify_login_code,
)


@pytest.fixture()
def settings():
    return replace(get_settings(), auth_resend_seconds=0)


def _session(db, session_id: str = "session-a") -> SessionModel:
    record = db.get(SessionModel, session_id)
    if record is None:
        record = SessionModel(id=session_id)
        db.add(record)
        db.commit()
    return record


def _trip(db, session_id: str = "session-a", **overrides) -> Trip:
    trip = Trip(
        id=str(uuid4()),
        session_id=session_id,
        title=overrides.pop("title", "测试行程"),
        status="draft",
        intake={},
        version=0,
        **overrides,
    )
    db.add(trip)
    db.commit()
    return trip


def test_request_code_keeps_only_hash_and_supports_dev_delivery(db_session, settings):
    code, token = request_login_code(db_session, "User@Example.com", settings)

    assert len(code) == 6 and code.isdigit()
    assert token.email == "user@example.com"
    assert token.code_hash != code
    assert len(token.code_hash) == 64
    assert token.consumed_at is None

    user = verify_login_code(db_session, "user@example.com", code, settings)
    assert user.email == "user@example.com"
    assert user.last_login_at is not None

    with pytest.raises(AuthError):
        verify_login_code(db_session, "user@example.com", code, settings)


def test_wrong_code_counts_attempts_and_locks(db_session, settings):
    settings = replace(settings, auth_max_attempts=2)
    code, _ = request_login_code(db_session, "lock@example.com", settings)

    with pytest.raises(AuthError) as first:
        verify_login_code(db_session, "lock@example.com", "000000" if code != "000000" else "111111", settings)
    assert "不正确" in str(first.value)

    with pytest.raises(AuthRateLimited):
        verify_login_code(db_session, "lock@example.com", "000000" if code != "000000" else "111111", settings)

    with pytest.raises(AuthRateLimited):
        verify_login_code(db_session, "lock@example.com", code, settings)


def test_expired_code_is_rejected(db_session, settings):
    _, token = request_login_code(db_session, "expired@example.com", settings)
    token.expires_at = utcnow() - timedelta(seconds=1)
    db_session.commit()

    with pytest.raises(AuthError) as exc:
        verify_login_code(db_session, "expired@example.com", "123456", settings)
    assert "过期" in str(exc.value)


def test_resend_cooldown(db_session, settings):
    settings = replace(settings, auth_resend_seconds=60)
    request_login_code(db_session, "cooldown@example.com", settings)

    with pytest.raises(AuthRateLimited) as exc:
        request_login_code(db_session, "cooldown@example.com", settings)
    assert exc.value.retry_after and exc.value.retry_after > 0


def test_hourly_code_limit(db_session, settings):
    settings = replace(settings, auth_resend_seconds=0, auth_max_codes_per_hour=1)
    request_login_code(db_session, "hourly@example.com", settings)

    with pytest.raises(AuthRateLimited) as exc:
        request_login_code(db_session, "hourly@example.com", settings)
    assert exc.value.retry_after == 3600


def test_bind_session_claims_anonymous_trips(db_session):
    _session(db_session)
    first = _trip(db_session)
    second = _trip(db_session)
    user = User(id=str(uuid4()), email="claim@example.com")
    db_session.add(user)
    db_session.commit()

    claimed = bind_session_to_user(db_session, "session-a", user.id)

    assert claimed == 2
    assert db_session.get(Trip, first.id).user_id == user.id
    assert db_session.get(Trip, second.id).user_id == user.id
    assert db_session.get(SessionModel, "session-a").user_id == user.id


def test_delete_account_removes_trips_and_tokens(db_session, settings):
    _session(db_session)
    trip = _trip(db_session)
    code, _ = request_login_code(db_session, "delete@example.com", settings)
    user = verify_login_code(db_session, "delete@example.com", code, settings)
    bind_session_to_user(db_session, "session-a", user.id)
    trip = db_session.get(Trip, trip.id)
    trip.share_token = "share-token"
    db_session.add(Message(trip_id=trip.id, role="user", content="hello"))
    db_session.add(
        TripRevision(trip_id=trip.id, version=0, itinerary={}, source="manual")
    )
    db_session.add(AgentRun(trip_id=trip.id, kind="generate"))
    db_session.commit()

    deleted = delete_account(db_session, user)

    assert deleted == 1
    assert db_session.get(Trip, trip.id) is None
    assert db_session.get(User, user.id) is None
    assert db_session.scalar(select(func.count(Message.id))) == 0
    assert db_session.scalar(select(func.count(TripRevision.id))) == 0
    assert db_session.scalar(select(func.count(AgentRun.id))) == 0
    assert db_session.scalar(select(func.count(LoginToken.id))) == 0


def test_invalid_email_and_disabled_auth(db_session, settings):
    with pytest.raises(AuthValidationError):
        request_login_code(db_session, "not-an-email", settings)
    with pytest.raises(AuthUnavailable):
        request_login_code(
            db_session, "user@example.com", replace(settings, auth_enabled=False)
        )


@pytest.mark.parametrize(
    ("username", "password"),
    [(None, None), ("bot@qq.com", None), (None, "secret")],
)
def test_smtp_requires_complete_credentials(db_session, settings, username, password):
    incomplete = replace(
        settings,
        smtp_host="smtp.qq.com",
        smtp_username=username,
        smtp_password=password,
        auth_dev_code=False,
    )

    with pytest.raises(AuthUnavailable) as exc:
        request_login_code(db_session, "smtp@example.com", incomplete)

    assert "SMTP_USERNAME" in str(exc.value)
    assert "SMTP_PASSWORD" in str(exc.value)
    # A failed delivery must not leave a usable code behind.
    assert (
        db_session.scalar(
            select(func.count(LoginToken.id)).where(LoginToken.email == "smtp@example.com")
        )
        == 0
    )


def test_smtp_delivery_runs_with_complete_credentials(db_session, settings, monkeypatch):
    sent: list[tuple[str, str]] = []

    def fake_send(email: str, code: str, _settings) -> None:
        sent.append((email, code))

    monkeypatch.setattr("app.services.auth._send_smtp_email", fake_send)
    complete = replace(
        settings,
        smtp_host="smtp.qq.com",
        smtp_username="bot@qq.com",
        smtp_password="secret",
        auth_dev_code=False,
    )

    code, _ = request_login_code(db_session, "smtp-ok@example.com", complete)

    assert sent == [("smtp-ok@example.com", code)]
