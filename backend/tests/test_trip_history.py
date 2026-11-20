from __future__ import annotations


def _create_trip(client, destination: str, days: int = 3) -> dict:
    response = client.post(
        "/api/trips",
        json={"destination": destination, "start_date": "2026-12-01", "days": days},
    )
    assert response.status_code == 200, response.text
    return response.json()


def test_trip_history_lists_only_current_sessions_trips(client, second_client):
    first = _create_trip(client, "成都", 3)
    second = _create_trip(client, "杭州", 5)
    other = _create_trip(second_client, "北京", 4)

    response = client.get("/api/trips")

    assert response.status_code == 200
    items = response.json()
    assert {item["id"] for item in items} == {first["id"], second["id"]}
    assert other["id"] not in {item["id"] for item in items}
    by_id = {item["id"]: item for item in items}
    assert by_id[first["id"]]["destination"] == "成都"
    assert by_id[second["id"]]["destination"] == "杭州"
    assert by_id[second["id"]]["days"] == 5
    assert by_id[first["id"]]["has_itinerary"] is False
    assert "messages" not in by_id[first["id"]]
