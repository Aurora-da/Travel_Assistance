from __future__ import annotations

from conftest import generate_trip


def _save_template(client, trip_id: str, name: str | None = None) -> dict:
    payload = {"name": name} if name else None
    response = client.post(f"/api/trips/{trip_id}/templates", json=payload)
    assert response.status_code == 200, response.text
    return response.json()


def _create_draft(client) -> dict:
    response = client.post(
        "/api/trips",
        json={"destination": "成都", "start_date": "2026-12-01", "days": 3},
    )
    assert response.status_code == 200, response.text
    return response.json()


def test_save_template_snapshots_plan_and_stays_private(client):
    trip_id, _ = generate_trip(client, notes="喜欢博物馆")
    source = client.get(f"/api/trips/{trip_id}").json()

    template = _save_template(client, trip_id, "成都三日经典")

    assert template["name"] == "成都三日经典"
    assert template["destination"] == "成都"
    assert template["start_date"] == "2026-12-01"
    assert template["days"] == 3
    assert template["travelers"] == 2

    # 修改原行程不应影响已保存的模板快照。
    first_item = next(
        item
        for item in source["itinerary"]["days"][0]["items"]
        if item["type"] == "attraction"
    )
    edited = client.patch(
        f"/api/trips/{trip_id}/itinerary",
        json={"base_version": source["version"], "operations": [{"op": "remove_item", "item_id": first_item["id"]}]},
    )
    assert edited.status_code == 200, edited.text

    listed = client.get("/api/templates").json()
    assert [item["id"] for item in listed] == [template["id"]]

    used = client.post(f"/api/templates/{template['id']}/use")
    assert used.status_code == 200, used.text
    created = used.json()
    assert created["version"] == 1
    assert created["share_token"] is None
    assert created["intake"]["notes"] == "喜欢博物馆"
    assert len(created["itinerary"]["days"]) == 3
    # 模板保存的是编辑前的快照，因此被删除的景点仍应存在。
    assert any(
        item["id"] == first_item["id"] for item in created["itinerary"]["days"][0]["items"]
    )


def test_templates_are_scoped_to_the_owning_account(client, second_client):
    trip_id, _ = generate_trip(client)
    template = _save_template(client, trip_id)

    assert client.get("/api/templates").status_code == 200
    assert len(client.get("/api/templates").json()) == 1
    assert second_client.get("/api/templates").json() == []
    assert second_client.post(f"/api/templates/{template['id']}/use").status_code == 404
    assert second_client.delete(f"/api/templates/{template['id']}").status_code == 404


def test_save_template_hides_other_accounts_trip(client, second_client):
    trip_id, _ = generate_trip(client)

    response = second_client.post(f"/api/trips/{trip_id}/templates")

    assert response.status_code == 404


def test_use_template_with_new_start_date_shifts_dates_and_clears_weather(client):
    trip_id, _ = generate_trip(client)
    template = _save_template(client, trip_id)

    response = client.post(
        f"/api/templates/{template['id']}/use",
        json={"start_date": "2027-02-01"},
    )

    assert response.status_code == 200, response.text
    trip = response.json()
    assert trip["intake"]["start_date"] == "2027-02-01"
    assert [day["date"] for day in trip["itinerary"]["days"]] == [
        "2027-02-01",
        "2027-02-02",
        "2027-02-03",
    ]
    assert all(day["weather"] is None for day in trip["itinerary"]["days"])
    assert any("天气" in warning for warning in trip["itinerary"]["warnings"])
    assert "模板" in trip["messages"][-1]["content"]


def test_use_template_without_new_date_keeps_original_dates(client):
    trip_id, _ = generate_trip(client)
    template = _save_template(client, trip_id)

    response = client.post(f"/api/templates/{template['id']}/use")

    assert response.status_code == 200, response.text
    trip = response.json()
    assert [day["date"] for day in trip["itinerary"]["days"]] == [
        "2026-12-01",
        "2026-12-02",
        "2026-12-03",
    ]


def test_use_template_rejects_invalid_start_date(client):
    trip_id, _ = generate_trip(client)
    template = _save_template(client, trip_id)

    response = client.post(
        f"/api/templates/{template['id']}/use",
        json={"start_date": "2027-02-30"},
    )

    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "invalid_start_date"


def test_delete_template_removes_it_from_list(client):
    trip_id, _ = generate_trip(client)
    first = _save_template(client, trip_id, "模板一")
    second = _save_template(client, trip_id, "模板二")

    removed = client.delete(f"/api/templates/{first['id']}")

    assert removed.status_code == 204
    remaining = client.get("/api/templates").json()
    assert [item["id"] for item in remaining] == [second["id"]]


def test_save_template_requires_generated_itinerary(client):
    draft = _create_draft(client)

    response = client.post(f"/api/trips/{draft['id']}/templates")

    assert response.status_code == 409


def test_template_limit_is_enforced(client, monkeypatch):
    from dataclasses import replace

    from app.api import templates as templates_api
    from app.config import get_settings

    trip_id, _ = generate_trip(client)
    limited = replace(get_settings(), max_templates_per_user=1)
    monkeypatch.setattr(templates_api, "get_settings", lambda: limited)

    assert client.post(f"/api/trips/{trip_id}/templates").status_code == 200
    blocked = client.post(f"/api/trips/{trip_id}/templates")

    assert blocked.status_code == 429
    assert blocked.json()["detail"]["code"] == "template_limit_reached"


def test_using_template_counts_toward_daily_copy_limit(client, monkeypatch):
    from dataclasses import replace

    from app.api import templates as templates_api
    from app.config import get_settings

    trip_id, _ = generate_trip(client)
    template = _save_template(client, trip_id)
    limited = replace(get_settings(), max_share_copies_per_day=1)
    monkeypatch.setattr(templates_api, "get_settings", lambda: limited)

    first = client.post(f"/api/templates/{template['id']}/use")
    assert first.status_code == 200, first.text

    blocked = client.post(f"/api/templates/{template['id']}/use")
    assert blocked.status_code == 429
    assert blocked.json()["detail"]["code"] == "copy_rate_limited"
