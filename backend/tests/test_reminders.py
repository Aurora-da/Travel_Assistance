from __future__ import annotations

from dataclasses import replace
from datetime import datetime, timedelta, timezone

import pytest

from app.config import get_settings
from app.models import (
    SessionModel,
    Trip,
    TripReminder,
    TripReminderDelivery,
    User,
)
from app.services import mailer, reminders

START = "2026-12-01"


def _itinerary(start: str = START, days: int = 3) -> dict:
    from datetime import date, timedelta

    base = date.fromisoformat(start)
    return {
        "title": "成都慢游",
        "summary": "市区为主",
        "destination": "成都",
        "days": [
            {
                "day_index": index + 1,
                "date": (base + timedelta(days=index)).isoformat(),
                "theme": f"第{index + 1}天主题",
                "items": [
                    {
                        "id": f"item-{index + 1}",
                        "type": "attraction",
                        "title": f"景点{index + 1}",
                        "start_time": "09:00",
                        "end_time": "11:00",
                        "tips": ["提前预约"],
                    }
                ],
                "daily_cost_estimate": {"min": 100, "max": 200},
            }
            for index in range(days)
        ],
        "budget": {
            "currency": "CNY",
            "total": 2000,
            "lodging": 800,
            "food": 600,
            "transport": 300,
            "tickets": 200,
            "other": 100,
        },
        "warnings": ["大交通请用 12306 查询实时车次"],
    }


def _make_trip(
    db, *, start: str = START, days: int = 3, status: str = "ready", suffix: str = ""
) -> Trip:
    user = User(id=f"user-reminder{suffix}", email=f"traveller{suffix}@example.com")
    session = SessionModel(id=f"session-reminder{suffix}", user_id=user.id)
    db.merge(user)
    db.merge(session)
    trip = Trip(
        id=f"trip-reminder{suffix}",
        session_id=session.id,
        user_id=user.id,
        title="成都慢游",
        status=status,
        intake={
            "destination": "成都",
            "start_date": start,
            "days": days,
            "travelers": 2,
            "budget_level": "comfort",
            "pace": "balanced",
            "interests": [],
        },
        itinerary=_itinerary(start, days) if status == "ready" else None,
        version=1,
    )
    db.merge(trip)
    db.commit()
    return trip


def _reminder(
    db, trip: Trip, *, enabled: bool = True, daily_hour: int = 7, token: str = "token-abc"
) -> TripReminder:
    reminder = TripReminder(
        trip_id=trip.id,
        enabled=enabled,
        daily_hour=daily_hour,
        advance_days=3,
        unsubscribe_token=token,
    )
    db.add(reminder)
    db.commit()
    db.refresh(reminder)
    return reminder


def _smtp_settings(**overrides):
    base = get_settings()
    return replace(
        base,
        smtp_host="smtp.example.com",
        smtp_username="bot@example.com",
        smtp_password="secret",
        reminders_enabled=True,
        **overrides,
    )


def _at(year, month, day, hour=8, minute=0):
    """A wall-clock moment in Asia/Shanghai."""
    return datetime(
        year, month, day, hour, minute, tzinfo=timezone(timedelta(hours=8))
    )


def test_due_slots_pre_trip_window(db_session):
    trip = _make_trip(db_session)
    reminder = _reminder(db_session, trip)

    # three days before start -> due
    slots = reminders.due_slots(reminder, trip, _at(2026, 11, 28, 9))
    assert [slot.kind for slot in slots] == ["pre_trip"]
    assert slots[0].days_until_start == 3

    # too early -> nothing
    assert reminders.due_slots(reminder, trip, _at(2026, 11, 20, 9)) == []

    # departure day -> only the daily slot remains
    kinds = [slot.kind for slot in reminders.due_slots(reminder, trip, _at(2026, 12, 1, 9))]
    assert kinds == ["daily"]


def test_due_slots_daily_waits_for_configured_hour(db_session):
    trip = _make_trip(db_session)
    reminder = _reminder(db_session, trip, daily_hour=8)

    assert reminders.due_slots(reminder, trip, _at(2026, 12, 2, 7, 30)) == []
    slots = reminders.due_slots(reminder, trip, _at(2026, 12, 2, 8, 0))
    assert [slot.kind for slot in slots] == ["daily"]
    assert slots[0].day_index == 2


def test_due_slots_respects_timezone_boundary(db_session):
    trip = _make_trip(db_session)
    reminder = _reminder(db_session, trip)

    # 23:30 UTC on 11-28 is 07:30 on 11-29 in Shanghai.
    now = datetime(2026, 11, 28, 23, 30, tzinfo=timezone.utc)
    slots = reminders.due_slots(reminder, trip, now)
    assert [slot.kind for slot in slots] == ["pre_trip"]
    assert slots[0].days_until_start == 2


def test_due_slots_skip_disabled_and_unready_trips(db_session):
    trip = _make_trip(db_session)
    disabled = _reminder(db_session, trip, enabled=False)
    assert reminders.due_slots(disabled, trip, _at(2026, 11, 28, 9)) == []

    draft = _make_trip(db_session, status="draft", suffix="-draft")
    reminder = _reminder(db_session, draft, token="token-draft")
    assert reminders.due_slots(reminder, draft, _at(2026, 11, 28, 9)) == []


def test_run_sends_each_slot_exactly_once(db_session, monkeypatch):
    trip = _make_trip(db_session)
    _reminder(db_session, trip)

    sent: list[dict] = []
    monkeypatch.setattr(mailer, "send_mail", lambda *a, **k: sent.append(k))

    first = reminders.run_due_reminders(db_session, _smtp_settings(), now=_at(2026, 11, 28, 9))
    second = reminders.run_due_reminders(db_session, _smtp_settings(), now=_at(2026, 11, 28, 10))
    third = reminders.run_due_reminders(db_session, _smtp_settings(), now=_at(2026, 12, 1, 10))

    assert (first.due, first.sent) == (1, 1)
    assert (second.due, second.sent) == (1, 0)  # claimed on the first pass
    assert (third.due, third.sent) == (1, 1)  # new day = new slot

    assert len(sent) == 2
    assert sent[0]["to"] == "traveller@example.com"
    assert "行前准备" in sent[0]["subject"]
    assert "今日行程" in sent[1]["subject"]

    rows = db_session.query(TripReminderDelivery).all()
    assert sorted(row.slot_key for row in rows) == ["daily:2026-12-01", "pre_trip:2026-12-01"]


def test_run_retries_failed_slot_up_to_max_attempts(db_session, monkeypatch):
    trip = _make_trip(db_session)
    _reminder(db_session, trip)

    calls = {"count": 0}

    def boom(*args, **kwargs):
        calls["count"] += 1
        raise mailer.MailDeliveryError("smtp down")

    monkeypatch.setattr(mailer, "send_mail", boom)

    summaries = [
        reminders.run_due_reminders(db_session, _smtp_settings(), now=_at(2026, 11, 28, 9))
        for _ in range(4)
    ]

    assert [item.failed for item in summaries] == [1, 1, 1, 0]
    assert calls["count"] == reminders.MAX_ATTEMPT_RECORD

    row = db_session.query(TripReminderDelivery).one()
    assert row.status == "failed"
    assert row.attempts == reminders.MAX_ATTEMPT_RECORD
    assert "smtp down" in (row.error or "")


def test_run_retry_stops_after_a_successful_resend(db_session, monkeypatch):
    trip = _make_trip(db_session)
    _reminder(db_session, trip)

    outcomes = ["fail", "ok"]

    def flaky(*args, **kwargs):
        if outcomes.pop(0) == "fail":
            raise mailer.MailDeliveryError("temporary outage")

    monkeypatch.setattr(mailer, "send_mail", flaky)

    first = reminders.run_due_reminders(db_session, _smtp_settings(), now=_at(2026, 11, 28, 9))
    second = reminders.run_due_reminders(db_session, _smtp_settings(), now=_at(2026, 11, 28, 10))
    third = reminders.run_due_reminders(db_session, _smtp_settings(), now=_at(2026, 11, 28, 11))

    assert (first.failed, second.sent, third.due) == (1, 1, 1)
    row = db_session.query(TripReminderDelivery).one()
    assert row.status == "sent"
    assert row.attempts == 2
    assert row.sent_at is not None


def test_run_marks_skipped_when_smtp_is_missing(db_session):
    trip = _make_trip(db_session)
    _reminder(db_session, trip)
    settings = replace(get_settings(), smtp_host=None, reminders_enabled=True)

    summary = reminders.run_due_reminders(db_session, settings, now=_at(2026, 11, 28, 9))

    assert summary.skipped == 1
    assert summary.failed == 0
    row = db_session.query(TripReminderDelivery).one()
    assert row.status == "skipped"


def test_run_is_disabled_by_flag(db_session):
    trip = _make_trip(db_session)
    _reminder(db_session, trip)
    summary = reminders.run_due_reminders(
        db_session, replace(_smtp_settings(), reminders_enabled=False), now=_at(2026, 11, 28, 9)
    )
    assert summary.disabled is True
    assert db_session.query(TripReminderDelivery).count() == 0


def test_dry_run_reports_without_sending(db_session, monkeypatch):
    trip = _make_trip(db_session)
    _reminder(db_session, trip)

    monkeypatch.setattr(mailer, "send_mail", lambda *a, **k: pytest.fail("must not send"))
    summary = reminders.run_due_reminders(
        db_session, _smtp_settings(), now=_at(2026, 11, 28, 9), dry_run=True
    )

    assert (summary.due, summary.sent, summary.dry_run) == (1, 0, True)
    assert db_session.query(TripReminderDelivery).count() == 0


def test_daily_email_uses_seasonal_wording_when_weather_is_not_a_forecast(db_session):
    trip = _make_trip(db_session)
    reminder = _reminder(db_session, trip)
    itinerary = trip.itinerary
    itinerary["days"][0]["weather"] = {
        "condition": "多云",
        "temp_min": 8,
        "temp_max": 16,
        "source": "seasonal",
    }

    from app.schemas import ItineraryPlan, TripIntake

    subject, text, _html = reminders.build_daily_email(
        trip,
        ItineraryPlan.model_validate(itinerary),
        TripIntake.model_validate(trip.intake),
        reminder,
        _smtp_settings(),
        day_index=1,
    )

    assert "今日行程" in subject
    assert "季节参考" in text
    assert "景点1" in text
    assert "unsubscribe" in text


def test_reminder_endpoints_require_ready_itinerary(client):
    created = client.post("/api/trips", json={"destination": "成都", "start_date": START})
    assert created.status_code == 200, created.text
    trip_id = created.json()["id"]

    fetched = client.get(f"/api/trips/{trip_id}/reminder")
    assert fetched.status_code == 200, fetched.text
    body = fetched.json()
    assert body["enabled"] is False
    assert body["smtp_ready"] is False
    assert body["email"] == "fixture-owner@example.com"
    assert body["unsubscribe_token"]

    rejected = client.put(
        f"/api/trips/{trip_id}/reminder",
        json={"enabled": True, "daily_hour": 7, "advance_days": 3},
    )
    assert rejected.status_code == 400


def test_reminder_can_be_enabled_and_unsubscribed(client, second_client):
    from tests.conftest import generate_trip

    trip_id, _events = generate_trip(client, start_date=START, days=3)

    enabled = client.put(
        f"/api/trips/{trip_id}/reminder",
        json={"enabled": True, "daily_hour": 8, "advance_days": 2},
    )
    assert enabled.status_code == 200, enabled.text
    body = enabled.json()
    assert body["enabled"] is True
    assert body["daily_hour"] == 8
    assert body["advance_days"] == 2

    token = body["unsubscribe_token"]
    page = client.get(f"/api/reminders/unsubscribe/{token}")
    assert page.status_code == 200
    assert "关闭行程提醒" in page.text

    confirmed = client.post(f"/api/reminders/unsubscribe/{token}")
    assert confirmed.status_code == 200
    assert "已退订" in confirmed.text

    after = client.get(f"/api/trips/{trip_id}/reminder").json()
    assert after["enabled"] is False

    # Sharing the token must not leak another account's trip.
    assert second_client.get(f"/api/trips/{trip_id}/reminder").status_code == 404


def test_unsubscribe_unknown_token_is_safe(client):
    response = client.get("/api/reminders/unsubscribe/not-a-real-token")
    assert response.status_code == 200
    assert "链接无效" in response.text


def test_mailer_actually_opens_smtp_and_sends_the_itinerary(db_session, monkeypatch):
    """End-to-end transport check: build -> mailer -> smtplib (mocked socket)."""
    import smtplib

    trip = _make_trip(db_session)
    _reminder(db_session, trip)

    sent_messages: list = []

    class FakeSMTP:
        def __init__(self, host, port, timeout=None):
            self.host = host

        def starttls(self):
            pass

        def login(self, username, password):
            assert username == "bot@example.com"

        def send_message(self, message):
            sent_messages.append(message)

        def quit(self):
            pass

        def close(self):
            pass

    monkeypatch.setattr(smtplib, "SMTP", FakeSMTP)

    summary = reminders.run_due_reminders(db_session, _smtp_settings(), now=_at(2026, 11, 28, 9))

    assert summary.sent == 1
    message = sent_messages[0]
    assert message["To"] == "traveller@example.com"
    assert "行前准备" in message["Subject"]
    body = message.get_body(preferencelist=("plain",)).get_content()
    assert "2026-12-01" in body
    assert "List-Unsubscribe" in message
