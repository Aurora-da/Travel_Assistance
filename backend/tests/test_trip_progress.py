from __future__ import annotations

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.db import SessionLocal
from app.models import Trip, TripItemProgress
from app.schemas import ItineraryPlan
from app.services.revisions import save_itinerary

from conftest import generate_trip


def _plan_item_ids(client: TestClient, trip_id: str) -> list[str]:
    trip = client.get(f"/api/trips/{trip_id}").json()
    return [
        item["id"]
        for day in trip["itinerary"]["days"]
        for item in day["items"]
        if item["type"] != "transit"
    ]


def test_progress_is_account_scoped_idempotent_and_reversible(client, second_client):
    trip_id, _ = generate_trip(client, days=2)
    item_ids = _plan_item_ids(client, trip_id)
    assert len(item_ids) >= 2
    first, second = item_ids[0], item_ids[1]

    empty = client.get(f"/api/trips/{trip_id}/progress")
    assert empty.status_code == 200
    assert empty.json()["version"] == 1
    assert empty.json()["items"] == []

    completed = client.put(
        f"/api/trips/{trip_id}/progress/{first}",
        json={"status": "done"},
    )
    assert completed.status_code == 200, completed.text
    assert len(completed.json()["items"]) == 1
    assert completed.json()["items"][0]["item_id"] == first
    assert completed.json()["items"][0]["status"] == "done"

    repeated = client.put(
        f"/api/trips/{trip_id}/progress/{first}",
        json={"status": "done"},
    )
    assert repeated.status_code == 200
    assert len(repeated.json()["items"]) == 1

    skipped = client.put(
        f"/api/trips/{trip_id}/progress/{second}",
        json={"status": "skipped"},
    )
    assert skipped.status_code == 200
    assert {item["item_id"] for item in skipped.json()["items"]} == {first, second}

    pending = client.put(
        f"/api/trips/{trip_id}/progress/{first}",
        json={"status": "pending"},
    )
    assert pending.status_code == 200
    assert [item["item_id"] for item in pending.json()["items"]] == [second]

    unknown = client.put(
        f"/api/trips/{trip_id}/progress/not-a-real-item",
        json={"status": "done"},
    )
    assert unknown.status_code == 404

    denied = second_client.get(f"/api/trips/{trip_id}/progress")
    assert denied.status_code == 404
    denied_update = second_client.put(
        f"/api/trips/{trip_id}/progress/{second}",
        json={"status": "done"},
    )
    assert denied_update.status_code == 404


def test_progress_requires_login_and_an_itinerary(client):
    draft = client.post("/api/trips", json={"destination": "成都", "days": 2}).json()
    blocked = client.get(f"/api/trips/{draft['id']}/progress")
    assert blocked.status_code == 200
    assert blocked.json()["items"] == []

    completed = client.put(
        f"/api/trips/{draft['id']}/progress/anything",
        json={"status": "done"},
    )
    assert completed.status_code == 409

    client.cookies.clear()
    unauthorized = client.get(f"/api/trips/{draft['id']}/progress")
    assert unauthorized.status_code == 401


def test_itinerary_changes_remove_only_orphaned_progress(client):
    trip_id, _ = generate_trip(client, days=3)
    item_ids = _plan_item_ids(client, trip_id)
    for item_id in item_ids[:2]:
        assert (
            client.put(
                f"/api/trips/{trip_id}/progress/{item_id}",
                json={"status": "done"},
            ).status_code
            == 200
        )

    db = SessionLocal()
    try:
        trip = db.get(Trip, trip_id)
        assert trip is not None
        plan = ItineraryPlan.model_validate(trip.itinerary)
        removed = item_ids[0]
        plan.days[0].items = [item for item in plan.days[0].items if item.id != removed]
        save_itinerary(db, trip, plan, source="manual")
        db.commit()
    finally:
        db.close()

    progress = client.get(f"/api/trips/{trip_id}/progress").json()
    remaining = {item["item_id"] for item in progress["items"]}
    assert removed not in remaining
    assert item_ids[1] in remaining


def test_account_deletion_clears_progress_rows(client):
    trip_id, _ = generate_trip(client, days=2)
    item_id = _plan_item_ids(client, trip_id)[0]
    assert (
        client.put(
            f"/api/trips/{trip_id}/progress/{item_id}",
            json={"status": "done"},
        ).status_code
        == 200
    )

    deleted = client.delete("/api/me")
    assert deleted.status_code == 200

    db = SessionLocal()
    try:
        rows = db.scalars(select(TripItemProgress)).all()
        assert rows == []
    finally:
        db.close()
