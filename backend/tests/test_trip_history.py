from __future__ import annotations

from conftest import generate_trip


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

def test_copy_own_trip_creates_independent_editable_version(client):
    trip_id, _ = generate_trip(client, notes="带爸妈，需要电梯和无障碍通道")
    original = client.get(f"/api/trips/{trip_id}").json()

    response = client.post(f"/api/trips/{trip_id}/copy")

    assert response.status_code == 200, response.text
    copy = response.json()
    assert copy["id"] != trip_id
    assert copy["status"] == "ready"
    assert copy["version"] == 1
    assert copy["title"] == f"{original['title']}（副本）"
    assert copy["itinerary"] == original["itinerary"]
    assert copy["share_token"] is None
    # 复制自己的行程时保留备注，方便在原有偏好上继续调整。
    assert copy["intake"]["notes"] == "带爸妈，需要电梯和无障碍通道"
    assert copy["messages"][-1]["role"] == "assistant"
    assert "已复制" in copy["messages"][-1]["content"]

    first_item = next(
        item for item in copy["itinerary"]["days"][0]["items"] if item["type"] == "attraction"
    )
    edited = client.patch(
        f"/api/trips/{copy['id']}/itinerary",
        json={"base_version": 1, "operations": [{"op": "remove_item", "item_id": first_item["id"]}]},
    )
    assert edited.status_code == 200, edited.text
    assert edited.json()["version"] == 2

    # 原行程不受副本编辑影响。
    untouched = client.get(f"/api/trips/{trip_id}").json()
    assert untouched["version"] == original["version"]
    assert any(
        item["id"] == first_item["id"] for item in untouched["itinerary"]["days"][0]["items"]
    )


def test_copy_own_trip_with_new_start_date_shifts_days(client):
    trip_id, _ = generate_trip(client)
    original = client.get(f"/api/trips/{trip_id}").json()

    response = client.post(f"/api/trips/{trip_id}/copy", json={"start_date": "2027-01-10"})

    assert response.status_code == 200, response.text
    copy = response.json()
    assert copy["intake"]["start_date"] == "2027-01-10"
    assert [day["date"] for day in copy["itinerary"]["days"]] == [
        "2027-01-10",
        "2027-01-11",
        "2027-01-12",
    ]
    # 旧天气窗口失效，必须清空等待临近出发时重新查询。
    assert all(day["weather"] is None for day in copy["itinerary"]["days"])
    assert any("天气" in warning for warning in copy["itinerary"]["warnings"])
    # 每日项目与时间不因平移而改变。
    assert copy["itinerary"]["days"][0]["items"][0]["start_time"] == (
        original["itinerary"]["days"][0]["items"][0]["start_time"]
    )
    # 原行程日期保持不变。
    assert original["itinerary"]["days"][0]["date"] == "2026-12-01"


def test_copy_own_trip_rejects_invalid_start_date(client):
    trip_id, _ = generate_trip(client)

    response = client.post(f"/api/trips/{trip_id}/copy", json={"start_date": "2027-02-30"})

    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "invalid_start_date"


def test_copy_own_trip_requires_itinerary(client):
    draft = _create_trip(client, "成都", 3)

    response = client.post(f"/api/trips/{draft['id']}/copy")

    assert response.status_code == 409


def test_copy_own_trip_hides_other_accounts_trips(client, second_client):
    trip_id, _ = generate_trip(client)

    response = second_client.post(f"/api/trips/{trip_id}/copy")

    assert response.status_code == 404


def test_copy_own_trip_is_rate_limited(client, monkeypatch):
    from dataclasses import replace

    from app.api import trips as trips_api
    from app.config import get_settings

    trip_id, _ = generate_trip(client)
    limited = replace(get_settings(), max_share_copies_per_day=1)
    monkeypatch.setattr(trips_api, "get_settings", lambda: limited)

    first = client.post(f"/api/trips/{trip_id}/copy")
    assert first.status_code == 200, first.text

    blocked = client.post(f"/api/trips/{trip_id}/copy")
    assert blocked.status_code == 429
    assert blocked.json()["detail"]["code"] == "copy_rate_limited"


def test_delete_own_trip_removes_related_records(client):
    trip_id, _ = generate_trip(client)
    detail = client.get(f"/api/trips/{trip_id}").json()
    item_id = detail["itinerary"]["days"][0]["items"][0]["id"]

    progress = client.put(
        f"/api/trips/{trip_id}/progress/{item_id}",
        json={"status": "done"},
    )
    assert progress.status_code == 200, progress.text
    feedback = client.post(f"/api/trips/{trip_id}/feedback", json={"rating": 5})
    assert feedback.status_code == 200, feedback.text
    expense = client.post(
        f"/api/trips/{trip_id}/expenses",
        json={"day_index": 1, "category": "food", "title": "晚餐", "amount": 88},
    )
    assert expense.status_code == 201, expense.text
    reminder = client.put(f"/api/trips/{trip_id}/reminder", json={"enabled": True})
    assert reminder.status_code == 200, reminder.text
    shared = client.post(f"/api/trips/{trip_id}/share")
    assert shared.status_code == 200, shared.text
    share_token = shared.json()["token"]

    response = client.delete(f"/api/trips/{trip_id}")

    assert response.status_code == 204
    assert client.get(f"/api/trips/{trip_id}").status_code == 404
    assert trip_id not in {item["id"] for item in client.get("/api/trips").json()}
    assert client.get(f"/api/share/{share_token}").status_code == 404


def test_delete_trip_hides_other_accounts_trips(client, second_client):
    trip_id, _ = generate_trip(client)

    response = second_client.delete(f"/api/trips/{trip_id}")

    assert response.status_code == 404
    assert client.get(f"/api/trips/{trip_id}").status_code == 200


def test_delete_missing_trip_returns_404(client):
    response = client.delete("/api/trips/does-not-exist")

    assert response.status_code == 404
