from __future__ import annotations

from datetime import datetime, timedelta, timezone

from conftest import generate_trip


def test_full_demo_flow_generate_edit_conflict_undo_share(client, second_client):
    trip_id, events = generate_trip(client)
    assert any(event["event"] == "itinerary" for event in events)
    itinerary_event = next(event for event in events if event["event"] == "itinerary")
    assert itinerary_event["data"]["version"] == 1
    assert itinerary_event["data"]["itinerary"]["destination"] == "成都"
    done_event = next(event for event in events if event["event"] == "done")
    assert done_event["data"]["trip"]["version"] == itinerary_event["data"]["version"]
    assert done_event["data"]["trip"]["itinerary"] == itinerary_event["data"]["itinerary"]

    trip = client.get(f"/api/trips/{trip_id}").json()
    assert trip["status"] == "ready"
    assert trip["version"] == 1
    assert trip["itinerary"]["budget"]["total"] > 0
    assert len(trip["itinerary"]["days"]) == 3

    # Another anonymous session must never see this trip.
    assert second_client.get(f"/api/trips/{trip_id}").status_code == 404

    first_day = trip["itinerary"]["days"][0]
    attraction = next(item for item in first_day["items"] if item["type"] == "attraction")
    response = client.patch(
        f"/api/trips/{trip_id}/itinerary",
        json={"base_version": 1, "operations": [{"op": "remove_item", "item_id": attraction["id"]}]},
    )
    assert response.status_code == 200, response.text
    updated = response.json()
    assert updated["version"] == 2
    remaining_ids = {item["id"] for item in updated["itinerary"]["days"][0]["items"]}
    assert attraction["id"] not in remaining_ids

    conflict = client.patch(
        f"/api/trips/{trip_id}/itinerary",
        json={"base_version": 1, "operations": [{"op": "remove_item", "item_id": attraction["id"]}]},
    )
    assert conflict.status_code == 409
    assert conflict.json()["detail"]["code"] == "version_conflict"

    undone = client.post(f"/api/trips/{trip_id}/undo")
    assert undone.status_code == 200
    assert undone.json()["version"] == 3
    restored_ids = {item["id"] for item in undone.json()["itinerary"]["days"][0]["items"]}
    assert attraction["id"] in restored_ids

    share = client.post(f"/api/trips/{trip_id}/share")
    assert share.status_code == 200
    token = share.json()["token"]
    assert len(token) >= 32
    public = second_client.get(f"/api/share/{token}")
    assert public.status_code == 200
    assert public.json()["itinerary"]["title"] == trip["itinerary"]["title"]
    assert "session" not in public.text


def test_manual_edit_rejects_forged_poi(client):
    trip_id, _ = generate_trip(client)
    trip = client.get(f"/api/trips/{trip_id}").json()
    attraction = trip["itinerary"]["days"][0]["items"][0]
    response = client.patch(
        f"/api/trips/{trip_id}/itinerary",
        json={
            "base_version": trip["version"],
            "operations": [
                {
                    "op": "replace_item",
                    "item_id": attraction["id"],
                    "poi": {
                        "amap_id": "forged-poi",
                        "name": "虚构地点",
                        "address": "不存在",
                        "lng": 104.1,
                        "lat": 30.6,
                        "category": "museum",
                    },
                }
            ],
        },
    )
    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "validation_failed"


def test_poi_candidates_exclude_used_items(client):
    trip_id, _ = generate_trip(client)
    trip = client.get(f"/api/trips/{trip_id}").json()
    first_day = trip["itinerary"]["days"][0]
    attraction = next(item for item in first_day["items"] if item["type"] == "attraction")
    used = {item["poi"]["amap_id"] for day in trip["itinerary"]["days"] for item in day["items"] if item.get("poi")}
    response = client.get(
        f"/api/trips/{trip_id}/poi-candidates",
        params={"q": "公园", "item_id": attraction["id"]},
    )
    assert response.status_code == 200
    candidates = response.json()
    assert candidates
    assert all(candidate["amap_id"] not in used for candidate in candidates)


def test_chat_edit_demo_understands_too_busy(client):
    trip_id, _ = generate_trip(client, days=3)
    with client.stream(
        "POST",
        f"/api/trips/{trip_id}/chat",
        json={"message": "第二天太赶了，轻松一点"},
    ) as response:
        assert response.status_code == 200
        from conftest import collect_sse

        events = collect_sse(response)
    itinerary_event = next(event for event in events if event["event"] == "itinerary")
    assert itinerary_event["data"]["version"] == 2
    day_two = itinerary_event["data"]["itinerary"]["days"][1]
    assert len([item for item in day_two["items"] if item["type"] == "attraction"]) >= 1
    done_event = next(event for event in events if event["event"] == "done")
    assert done_event["data"]["trip"]["version"] == 2
    assert done_event["data"]["trip"]["itinerary"] == itinerary_event["data"]["itinerary"]


def test_chat_destination_change_regenerates_instead_of_editing(client):
    trip_id, _ = generate_trip(client, days=3)
    with client.stream(
        "POST",
        f"/api/trips/{trip_id}/chat",
        json={"message": "我想去杭州玩一下，请给我修改一下行程"},
    ) as response:
        assert response.status_code == 200, response.text
        from conftest import collect_sse

        events = collect_sse(response)

    done_event = next(event for event in events if event["event"] == "done")
    assert done_event["data"]["action"] == "generate"
    trip = done_event["data"]["trip"]
    assert trip["intake"]["destination"] == "杭州"
    assert trip["itinerary"]["destination"] == "杭州"
    assert trip["version"] == 2


def test_chat_regenerates_when_saved_itinerary_belongs_to_old_destination(client):
    trip_id, _ = generate_trip(client, days=3)

    # 模拟一次“目的地已切换但行程生成失败”的脏状态。
    from app.db import SessionLocal
    from app.models import Trip

    db = SessionLocal()
    try:
        trip = db.get(Trip, trip_id)
        intake = dict(trip.intake)
        intake["destination"] = "杭州"
        trip.intake = intake
        db.commit()
    finally:
        db.close()

    with client.stream(
        "POST",
        f"/api/trips/{trip_id}/chat",
        json={"message": "按这些信息重新安排一下"},
    ) as response:
        assert response.status_code == 200, response.text
        from conftest import collect_sse

        events = collect_sse(response)

    done_event = next(event for event in events if event["event"] == "done")
    assert done_event["data"]["action"] == "generate"
    trip = done_event["data"]["trip"]
    assert trip["intake"]["destination"] == "杭州"
    assert trip["itinerary"]["destination"] == "杭州"
    assert trip["version"] == 2


def test_health_reports_service_version(client):
    from app import __version__

    response = client.get("/api/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["version"] == __version__
    assert __version__.split(".")[0].isdigit()


def test_trip_feedback_can_be_saved_and_updated(client):
    trip_id, _ = generate_trip(client)
    trip = client.get(f"/api/trips/{trip_id}").json()

    assert client.get(f"/api/trips/{trip_id}/feedback").json() is None

    first = client.post(
        f"/api/trips/{trip_id}/feedback",
        json={
            "rating": 4,
            "day_index": 2,
            "reasons": ["too_busy", "route"],
            "comment": "  第二天连续步行有点累  ",
        },
    )
    assert first.status_code == 200, first.text
    feedback = first.json()
    assert feedback["rating"] == 4
    assert feedback["day_index"] == 2
    assert feedback["reasons"] == ["too_busy", "route"]
    assert feedback["comment"] == "第二天连续步行有点累"
    assert feedback["itinerary_version"] == trip["version"]

    updated = client.post(
        f"/api/trips/{trip_id}/feedback",
        json={"rating": 5, "reasons": ["too_busy", "too_busy"], "comment": ""},
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["rating"] == 5
    assert updated.json()["day_index"] is None
    assert updated.json()["reasons"] == ["too_busy"]
    assert updated.json()["comment"] is None

    from app.db import SessionLocal
    from app.models import TripFeedback
    from sqlalchemy import func, select

    db = SessionLocal()
    try:
        count = db.scalar(select(func.count()).select_from(TripFeedback))
    finally:
        db.close()
    assert count == 1


def test_trip_feedback_checks_ready_trip_day_and_owner(client, second_client):
    draft = client.post(
        "/api/trips",
        json={"destination": "成都", "start_date": "2026-12-01", "days": 2},
    ).json()
    assert client.post(f"/api/trips/{draft['id']}/feedback", json={"rating": 3}).status_code == 409

    trip_id, _ = generate_trip(client, days=2)
    invalid_day = client.post(
        f"/api/trips/{trip_id}/feedback",
        json={"rating": 3, "day_index": 3},
    )
    assert invalid_day.status_code == 422
    assert invalid_day.json()["detail"] == "所选日期不在当前行程中"

    invalid_reason = client.post(
        f"/api/trips/{trip_id}/feedback",
        json={"rating": 3, "reasons": ["made_up"]},
    )
    assert invalid_reason.status_code == 422

    assert second_client.get(f"/api/trips/{trip_id}/feedback").status_code == 404
    assert second_client.post(f"/api/trips/{trip_id}/feedback", json={"rating": 3}).status_code == 404

def test_share_link_expires(client, second_client):
    trip_id, _ = generate_trip(client)
    token = client.post(f"/api/trips/{trip_id}/share").json()["token"]
    from app.db import SessionLocal
    from app.models import Trip

    db = SessionLocal()
    try:
        trip = db.get(Trip, trip_id)
        trip.share_created_at = datetime.now(timezone.utc) - timedelta(days=91)
        db.commit()
    finally:
        db.close()
    assert second_client.get(f"/api/share/{token}").status_code == 410


def test_pdf_reports_unavailable_when_disabled(client):
    trip_id, _ = generate_trip(client)
    token = client.post(f"/api/trips/{trip_id}/share").json()["token"]
    response = client.get(f"/api/share/{token}/pdf")
    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "pdf_unavailable"


def test_share_ics_export_contains_every_plan_item(client, second_client):
    trip_id, _ = generate_trip(client)
    trip = client.get(f"/api/trips/{trip_id}").json()
    token = client.post(f"/api/trips/{trip_id}/share").json()["token"]

    response = second_client.get(f"/api/share/{token}/ics")

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/calendar")
    assert "attachment" in response.headers["content-disposition"]
    body = response.text
    assert body.startswith("BEGIN:VCALENDAR\r\n")
    assert body.rstrip().endswith("END:VCALENDAR")

    items = [item for day in trip["itinerary"]["days"] for item in day["items"]]
    assert body.count("BEGIN:VEVENT") == len(items)

    first_day = trip["itinerary"]["days"][0]
    first_item = first_day["items"][0]
    local_start = datetime.fromisoformat(f"{first_day['date']}T{first_item['start_time']}:00+08:00")
    expected_start = local_start.astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    assert f"DTSTART:{expected_start}" in body
    assert f"UID:{trip_id}-{first_item['id']}@suixing-travel" in body


def test_share_ics_rejects_expired_and_unknown_token(client, second_client):
    trip_id, _ = generate_trip(client)
    token = client.post(f"/api/trips/{trip_id}/share").json()["token"]

    from app.db import SessionLocal
    from app.models import Trip

    db = SessionLocal()
    try:
        trip = db.get(Trip, trip_id)
        trip.share_created_at = datetime.now(timezone.utc) - timedelta(days=91)
        db.commit()
    finally:
        db.close()

    assert second_client.get(f"/api/share/{token}/ics").status_code == 410
    assert second_client.get("/api/share/not-a-real-token/ics").status_code == 404
    assert second_client.post(f"/api/share/{token}/copy").status_code == 410
    assert second_client.post("/api/share/not-a-real-token/copy").status_code == 404


def test_visitor_can_copy_shared_trip_as_own_editable_version(client, second_client):
    trip_id, _ = generate_trip(client, notes="带爸妈，需要电梯和无障碍通道")
    original = client.get(f"/api/trips/{trip_id}").json()
    token = client.post(f"/api/trips/{trip_id}/share").json()["token"]

    response = second_client.post(f"/api/share/{token}/copy")

    assert response.status_code == 200, response.text
    copy = response.json()
    assert copy["id"] != trip_id
    assert copy["status"] == "ready"
    assert copy["version"] == 1
    assert copy["itinerary"]["title"] == original["itinerary"]["title"]
    assert copy["share_token"] is None

    # 自由文本备注不随模板复制（脱敏），结构化偏好保留
    assert original["intake"]["notes"] == "带爸妈，需要电梯和无障碍通道"
    assert copy["intake"]["notes"] is None
    assert copy["intake"]["destination"] == original["intake"]["destination"]
    assert copy["intake"]["days"] == original["intake"]["days"]

    # 副本归访问者会话所有，可继续编辑；分享者看不到副本
    assert client.get(f"/api/trips/{copy['id']}").status_code == 404
    first_item = next(
        item for item in copy["itinerary"]["days"][0]["items"] if item["type"] == "attraction"
    )
    edited = second_client.patch(
        f"/api/trips/{copy['id']}/itinerary",
        json={"base_version": 1, "operations": [{"op": "remove_item", "item_id": first_item["id"]}]},
    )
    assert edited.status_code == 200, edited.text
    assert edited.json()["version"] == 2

    # 原行程不受影响
    original_after = client.get(f"/api/trips/{trip_id}").json()
    assert original_after["version"] == original["version"]
    assert any(
        item["id"] == first_item["id"] for item in original_after["itinerary"]["days"][0]["items"]
    )


def test_share_copy_is_rate_limited_per_visitor_session(client, second_client, monkeypatch):
    from dataclasses import replace

    from app.api import share as share_api
    from app.config import get_settings

    trip_id, _ = generate_trip(client)
    token = client.post(f"/api/trips/{trip_id}/share").json()["token"]
    limited = replace(get_settings(), max_share_copies_per_day=1)
    monkeypatch.setattr(share_api, "get_settings", lambda: limited)

    first = second_client.post(f"/api/share/{token}/copy")
    assert first.status_code == 200, first.text

    blocked = second_client.post(f"/api/share/{token}/copy")
    assert blocked.status_code == 429
    assert blocked.json()["detail"]["code"] == "copy_rate_limited"

    # The share owner has a separate anonymous session and can still copy.
    assert client.post(f"/api/share/{token}/copy").status_code == 200
