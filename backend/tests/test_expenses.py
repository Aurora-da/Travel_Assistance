from __future__ import annotations

from tests.conftest import generate_trip

START = "2026-12-01"


def _ready_trip(client) -> tuple[str, dict]:
    trip_id, _events = generate_trip(client, start_date=START, days=3)
    trip = client.get(f"/api/trips/{trip_id}").json()
    assert trip["itinerary"], trip
    return trip_id, trip


def test_expenses_start_empty_and_match_plan_estimate(client):
    trip_id, trip = _ready_trip(client)

    response = client.get(f"/api/trips/{trip_id}/expenses")
    assert response.status_code == 200, response.text
    body = response.json()

    assert body["items"] == []
    summary = body["summary"]
    assert summary["actual_total"] == 0
    assert summary["estimated_total"] == trip["itinerary"]["budget"]["total"]
    assert summary["remaining"] == summary["estimated_total"]
    assert [row["category"] for row in summary["per_category"]] == [
        "transport",
        "food",
        "tickets",
        "lodging",
        "other",
    ]
    assert len(summary["per_day"]) == 3


def test_expense_can_be_added_listed_and_deleted(client):
    trip_id, _trip = _ready_trip(client)

    created = client.post(
        f"/api/trips/{trip_id}/expenses",
        json={
            "title": "宽窄巷子小吃",
            "amount": 68,
            "category": "food",
            "day_index": 2,
            "note": "两个人",
        },
    )
    assert created.status_code == 201, created.text
    expense = created.json()
    assert expense["title"] == "宽窄巷子小吃"
    assert expense["amount"] == 68
    assert expense["category"] == "food"
    assert expense["day_index"] == 2
    assert expense["note"] == "两个人"

    listed = client.get(f"/api/trips/{trip_id}/expenses").json()
    assert len(listed["items"]) == 1
    assert listed["summary"]["actual_total"] == 68
    assert listed["summary"]["remaining"] == listed["summary"]["estimated_total"] - 68
    food = next(row for row in listed["summary"]["per_category"] if row["category"] == "food")
    assert food["actual"] == 68
    day2 = next(row for row in listed["summary"]["per_day"] if row["day_index"] == 2)
    assert day2["actual"] == 68

    deleted = client.delete(f"/api/trips/{trip_id}/expenses/{expense['id']}")
    assert deleted.status_code == 204
    after = client.get(f"/api/trips/{trip_id}/expenses").json()
    assert after["items"] == []
    assert after["summary"]["actual_total"] == 0


def test_expense_rejects_unknown_day_and_invalid_amount(client):
    trip_id, _trip = _ready_trip(client)

    bad_day = client.post(
        f"/api/trips/{trip_id}/expenses",
        json={"title": "夜宵", "amount": 30, "category": "food", "day_index": 6},
    )
    assert bad_day.status_code == 400
    assert "日期" in bad_day.json()["detail"]

    zero = client.post(
        f"/api/trips/{trip_id}/expenses",
        json={"title": "夜宵", "amount": 0, "category": "food"},
    )
    assert zero.status_code == 422

    blank = client.post(
        f"/api/trips/{trip_id}/expenses",
        json={"title": "   ", "amount": 20, "category": "food"},
    )
    assert blank.status_code == 422


def test_expenses_are_scoped_to_the_owner(client, second_client):
    trip_id, _trip = _ready_trip(client)
    created = client.post(
        f"/api/trips/{trip_id}/expenses",
        json={"title": "地铁", "amount": 12, "category": "transport"},
    ).json()

    assert second_client.get(f"/api/trips/{trip_id}/expenses").status_code == 404
    assert (
        second_client.delete(f"/api/trips/{trip_id}/expenses/{created['id']}").status_code
        == 404
    )

    missing = client.delete(f"/api/trips/{trip_id}/expenses/99999")
    assert missing.status_code == 404


def test_expense_without_day_still_counts_in_total(client):
    trip_id, _trip = _ready_trip(client)
    client.post(
        f"/api/trips/{trip_id}/expenses",
        json={"title": "提前订的民宿", "amount": 800, "category": "lodging"},
    )

    body = client.get(f"/api/trips/{trip_id}/expenses").json()
    assert body["summary"]["actual_total"] == 800
    assert all(row["actual"] == 0 for row in body["summary"]["per_day"])
    lodging = next(
        row for row in body["summary"]["per_category"] if row["category"] == "lodging"
    )
    assert lodging["actual"] == 800
