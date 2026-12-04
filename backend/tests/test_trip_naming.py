from __future__ import annotations

from conftest import generate_trip


def test_create_trip_with_custom_title_keeps_it_in_detail_and_list(client):
    response = client.post(
        "/api/trips",
        json={"title": "  成都亲子周末  ", "destination": "成都", "days": 3},
    )

    assert response.status_code == 200, response.text
    trip = response.json()
    assert trip["title"] == "成都亲子周末"
    assert trip["status"] == "draft"

    listed = client.get("/api/trips").json()
    assert next(item for item in listed if item["id"] == trip["id"])["title"] == "成都亲子周末"


def test_create_trip_without_title_keeps_default_name(client):
    response = client.post("/api/trips", json={"destination": "成都", "days": 3})

    assert response.status_code == 200, response.text
    assert response.json()["title"] == "新的旅行计划"


def test_blank_custom_title_is_rejected(client):
    created = client.post(
        "/api/trips",
        json={"title": "   ", "destination": "成都", "days": 3},
    )
    assert created.status_code == 422


def test_generated_trip_keeps_user_title_instead_of_ai_title(client):
    trip_id, _ = generate_trip(client, title="我的成都慢旅行")

    trip = client.get(f"/api/trips/{trip_id}").json()

    assert trip["title"] == "我的成都慢旅行"
    assert trip["itinerary"]["title"] != "我的成都慢旅行"


def test_rename_ready_trip_and_keep_name_after_editing(client):
    trip_id, _ = generate_trip(client, title="临时名称")
    listed_before = client.get(f"/api/trips/{trip_id}").json()
    item_id = listed_before["itinerary"]["days"][0]["items"][0]["id"]

    renamed = client.patch(f"/api/trips/{trip_id}", json={"title": "正式行程名称"})

    assert renamed.status_code == 200, renamed.text
    assert renamed.json()["title"] == "正式行程名称"
    assert next(
        item for item in client.get("/api/trips").json() if item["id"] == trip_id
    )["title"] == "正式行程名称"

    edited = client.patch(
        f"/api/trips/{trip_id}/itinerary",
        json={
            "base_version": listed_before["version"],
            "operations": [{"op": "remove_item", "item_id": item_id}],
        },
    )

    assert edited.status_code == 200, edited.text
    assert edited.json()["title"] == "正式行程名称"


def test_rename_draft_trip(client):
    created = client.post("/api/trips", json={"destination": "杭州", "days": 2}).json()

    renamed = client.patch(f"/api/trips/{created['id']}", json={"title": "杭州周末草稿"})

    assert renamed.status_code == 200, renamed.text
    assert renamed.json()["title"] == "杭州周末草稿"
    assert renamed.json()["status"] == "draft"


def test_rename_rejects_blank_title(client):
    created = client.post("/api/trips", json={"destination": "杭州", "days": 2}).json()

    response = client.patch(f"/api/trips/{created['id']}", json={"title": "   "})

    assert response.status_code == 422


def test_rename_hides_other_accounts_trips(client, second_client):
    created = client.post("/api/trips", json={"destination": "杭州", "days": 2}).json()

    response = second_client.patch(f"/api/trips/{created['id']}", json={"title": "抢来的名字"})

    assert response.status_code == 404
    assert client.get(f"/api/trips/{created['id']}").json()["title"] == "新的旅行计划"
