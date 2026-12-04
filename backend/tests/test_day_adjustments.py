from __future__ import annotations

from copy import deepcopy
from datetime import date, timedelta

import pytest
from sqlalchemy import select

from app.db import SessionLocal
from app.models import TripRevision
from app.services.day_adjust import today_iso

from conftest import generate_trip


def _today_trip(client, days: int = 3) -> tuple[str, dict]:
    trip_id, _ = generate_trip(client, start_date=today_iso(), days=days)
    trip = client.get(f"/api/trips/{trip_id}").json()
    assert trip["version"] == 1
    return trip_id, trip


def _preview(client, trip: dict, reason: str = "late", note: str = "") -> dict:
    response = client.post(
        f"/api/trips/{trip['id']}/day-adjustments/preview",
        json={
            "base_version": trip["version"],
            "day_index": 1,
            "reason": reason,
            "note": note,
        },
    )
    assert response.status_code == 200, response.text
    return response.json()


def test_preview_does_not_save_and_apply_changes_only_today(client):
    trip_id, trip = _today_trip(client)
    untouched = deepcopy(trip["itinerary"]["days"][1:])

    preview = _preview(client, trip, reason="late", note="地铁晚点了 30 分钟")

    assert preview["base_version"] == 1
    assert preview["day_index"] == 1
    assert preview["changes"]
    assert preview["proposal"]["days"][1:] == untouched
    assert client.get(f"/api/trips/{trip_id}").json()["version"] == 1

    applied = client.post(
        f"/api/trips/{trip_id}/day-adjustments/apply",
        json={
            "base_version": preview["base_version"],
            "day_index": 1,
            "itinerary": preview["proposal"],
        },
    )
    assert applied.status_code == 200, applied.text
    saved = applied.json()
    assert saved["version"] == 2
    assert saved["itinerary"]["days"][1:] == untouched

    db = SessionLocal()
    try:
        revision = db.scalars(
            select(TripRevision).where(TripRevision.trip_id == trip_id).order_by(TripRevision.version.desc())
        ).first()
        assert revision is not None
        assert revision.source == "in_day_adjust"
    finally:
        db.close()


def test_apply_restores_completed_items_and_tampered_other_days(client):
    trip_id, trip = _today_trip(client)
    day_one = trip["itinerary"]["days"][0]
    locked = next(item for item in day_one["items"] if item["type"] != "transit")
    assert (
        client.put(
            f"/api/trips/{trip_id}/progress/{locked['id']}",
            json={"status": "done"},
        ).status_code
        == 200
    )

    preview = _preview(client, trip, reason="weather", note="下午有雨")
    candidate = deepcopy(preview["proposal"])
    candidate["days"][1]["theme"] = "被篡改的第二天"
    tampered_locked = next(item for item in candidate["days"][0]["items"] if item["id"] == locked["id"])
    tampered_locked["title"] = "被篡改的已完成项目"
    tampered_locked["start_time"] = "23:00"
    tampered_locked["end_time"] = "23:30"

    applied = client.post(
        f"/api/trips/{trip_id}/day-adjustments/apply",
        json={
            "base_version": preview["base_version"],
            "day_index": 1,
            "itinerary": candidate,
        },
    )
    assert applied.status_code == 200, applied.text
    saved = applied.json()
    assert saved["itinerary"]["days"][1] == trip["itinerary"]["days"][1]
    saved_locked = next(
        item for item in saved["itinerary"]["days"][0]["items"] if item["id"] == locked["id"]
    )
    assert saved_locked == locked


def test_only_today_and_current_version_can_be_adjusted(client):
    yesterday = (date.fromisoformat(today_iso()) - timedelta(days=1)).isoformat()
    trip_id, _ = generate_trip(client, start_date=yesterday, days=3)
    trip = client.get(f"/api/trips/{trip_id}").json()

    past_day = client.post(
        f"/api/trips/{trip_id}/day-adjustments/preview",
        json={"base_version": trip["version"], "day_index": 1, "reason": "rest", "note": ""},
    )
    assert past_day.status_code == 422
    assert "只能调整今天" in past_day.json()["detail"]["message"]

    today_trip_id, today_trip = _today_trip(client)
    future_day = client.post(
        f"/api/trips/{today_trip_id}/day-adjustments/preview",
        json={"base_version": today_trip["version"], "day_index": 2, "reason": "rest", "note": ""},
    )
    assert future_day.status_code == 422

    stale = client.post(
        f"/api/trips/{today_trip_id}/day-adjustments/preview",
        json={"base_version": 0, "day_index": 1, "reason": "rest", "note": ""},
    )
    assert stale.status_code == 409
    assert stale.json()["detail"]["code"] == "version_conflict"


@pytest.mark.parametrize("reason", ["late", "weather", "rest", "swap"])
def test_every_demo_reason_produces_a_valid_preview(client, reason):
    _, trip = _today_trip(client, days=2)
    preview = _preview(client, trip, reason=reason)

    assert preview["proposal"]["days"][0]["date"] == today_iso()
    assert preview["changes"]
