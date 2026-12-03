from __future__ import annotations

from uuid import uuid4

from sqlalchemy import func, select

from conftest import collect_sse, generate_trip


def _ready_trip(client) -> tuple[str, dict]:
    trip_id, _events = generate_trip(client)
    trip = client.get(f"/api/trips/{trip_id}").json()
    assert trip["itinerary"], trip
    return trip_id, trip


def _invite(client, trip_id: str, reset: bool = False) -> dict:
    response = client.post(
        f"/api/trips/{trip_id}/collaboration/invite", json={"reset": reset}
    )
    assert response.status_code == 200, response.text
    return response.json()


def _join(second_client, token: str) -> dict:
    response = second_client.post(f"/api/collaboration/join/{token}")
    assert response.status_code == 200, response.text
    return response.json()


def _user_id(client) -> str:
    me = client.get("/api/me").json()
    assert me["user"]
    return me["user"]["id"]


def _suggest(second_client, trip_id: str, body: str, **extra) -> dict:
    response = second_client.post(
        f"/api/trips/{trip_id}/suggestions", json={"body": body, **extra}
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_owner_invites_and_collaborator_joins(client, second_client):
    trip_id, _trip = _ready_trip(client)
    invite = _invite(client, trip_id)
    assert invite["token"]
    assert invite["url"].endswith(f"/j/{invite['token']}")

    joined = _join(second_client, invite["token"])
    assert joined == {"trip_id": trip_id, "role": "collaborator"}
    # Joining twice is idempotent instead of creating duplicate membership.
    assert _join(second_client, invite["token"])["role"] == "collaborator"
    # The owner opening their own link is recognised as the owner.
    assert client.post(f"/api/collaboration/join/{invite['token']}").json()["role"] == "owner"

    listing = second_client.get("/api/collaboration/trips")
    assert listing.status_code == 200, listing.text
    rows = listing.json()
    assert len(rows) == 1
    assert rows[0]["id"] == trip_id
    assert rows[0]["owner_email"] == "fixture-owner@example.com"
    assert rows[0]["pending_suggestions"] == 0

    shared = second_client.get(f"/api/collaboration/trips/{trip_id}").json()
    assert shared["role"] == "collaborator"
    assert shared["invite_url"] is None
    assert shared["members"] == []
    assert shared["itinerary"]["days"]
    assert shared["suggestions"] == []

    owner_view = client.get(f"/api/collaboration/trips/{trip_id}").json()
    assert owner_view["role"] == "owner"
    assert owner_view["invite_url"] == invite["url"]
    assert [member["email"] for member in owner_view["members"]] == [
        "fixture-other@example.com"
    ]


def test_non_members_cannot_see_collaboration_resources(client, second_client):
    trip_id, _trip = _ready_trip(client)

    assert second_client.get(f"/api/collaboration/trips/{trip_id}").status_code == 404
    assert second_client.get(f"/api/trips/{trip_id}").status_code == 404
    assert second_client.post(f"/api/trips/{trip_id}/suggestions", json={"body": "你好"}).status_code == 404
    assert second_client.post(f"/api/trips/{trip_id}/collaboration/invite").status_code == 404
    assert second_client.delete(f"/api/trips/{trip_id}/collaboration").status_code == 404
    assert second_client.get("/api/collaboration/trips").json() == []
    assert second_client.post("/api/collaboration/join/not-a-token").status_code == 404


def test_reset_token_invalidates_the_old_link(client, second_client):
    trip_id, _trip = _ready_trip(client)
    first = _invite(client, trip_id)
    _join(second_client, first["token"])

    second = _invite(client, trip_id, reset=True)
    assert second["token"] != first["token"]
    assert second["url"] != first["url"]

    assert second_client.post(f"/api/collaboration/join/{first['token']}").status_code == 404
    assert client.post(f"/api/collaboration/join/{first['token']}").status_code == 404
    # Existing members survive a link reset; only the invite is rotated.
    assert second_client.get(f"/api/collaboration/trips/{trip_id}").status_code == 200


def test_collaborator_is_read_only_for_private_endpoints(client, second_client):
    trip_id, trip = _ready_trip(client)
    invite = _invite(client, trip_id)
    _join(second_client, invite["token"])

    assert second_client.get(f"/api/trips/{trip_id}").status_code == 404
    assert second_client.get(f"/api/trips/{trip_id}/expenses").status_code == 404
    assert second_client.get(f"/api/trips/{trip_id}/reminder").status_code == 404
    assert second_client.get(f"/api/trips/{trip_id}/progress").status_code == 404
    assert second_client.get(f"/api/trips/{trip_id}/feedback").status_code == 404
    assert second_client.post(f"/api/trips/{trip_id}/copy").status_code == 404
    assert second_client.post(f"/api/trips/{trip_id}/templates").status_code == 404
    item_id = trip["itinerary"]["days"][0]["items"][0]["id"]
    assert second_client.patch(
        f"/api/trips/{trip_id}/itinerary",
        json={
            "base_version": trip["version"],
            "operations": [{"op": "remove_item", "item_id": item_id}],
        },
    ).status_code == 404
    assert second_client.delete(f"/api/trips/{trip_id}").status_code == 404
    assert second_client.post(
        f"/api/trips/{trip_id}/suggestions/1/accept"
    ).status_code == 404


def test_suggestion_validation_and_item_linkage(client, second_client):
    trip_id, trip = _ready_trip(client)
    invite = _invite(client, trip_id)
    _join(second_client, invite["token"])

    # The owner reviews suggestions rather than submitting them.
    assert client.post(f"/api/trips/{trip_id}/suggestions", json={"body": "我的建议"}).status_code == 403

    assert second_client.post(
        f"/api/trips/{trip_id}/suggestions", json={"body": "   "}
    ).status_code == 422
    assert second_client.post(
        f"/api/trips/{trip_id}/suggestions", json={"body": "很" * 301}
    ).status_code == 422
    assert second_client.post(
        f"/api/trips/{trip_id}/suggestions", json={"body": "调整", "day_index": 8}
    ).status_code == 422
    assert second_client.post(
        f"/api/trips/{trip_id}/suggestions", json={"body": "调整", "day_index": 6}
    ).status_code == 400
    assert second_client.post(
        f"/api/trips/{trip_id}/suggestions", json={"body": "调整", "item_id": "missing"}
    ).status_code == 400

    day_two = next(day for day in trip["itinerary"]["days"] if day["day_index"] == 2)
    item = day_two["items"][0]
    created = _suggest(
        second_client, trip_id, "这个安排可以晚一点吗", item_id=item["id"]
    )
    assert created["day_index"] == 2
    assert created["item_id"] == item["id"]
    assert created["item_title"] == item["title"]
    assert created["status"] == "pending"
    assert created["author_email"] == "fixture-other@example.com"

    listing = second_client.get("/api/collaboration/trips").json()
    assert listing[0]["pending_suggestions"] == 1


def test_pending_suggestion_limit(client, second_client):
    from app.db import SessionLocal
    from app.models import TripSuggestion

    trip_id, _trip = _ready_trip(client)
    invite = _invite(client, trip_id)
    _join(second_client, invite["token"])
    collaborator_id = _user_id(second_client)

    with SessionLocal() as db:
        for index in range(50):
            db.add(
                TripSuggestion(
                    trip_id=trip_id,
                    body=f"批量建议 {index}",
                    status="pending",
                    author_user_id=collaborator_id,
                )
            )
        db.commit()

    response = second_client.post(
        f"/api/trips/{trip_id}/suggestions", json={"body": "再来一条"}
    )
    assert response.status_code == 429
    assert "待处理" in response.json()["detail"]


def test_collaborator_limit(client, second_client):
    from app.db import SessionLocal
    from app.models import TripCollaborator, User

    trip_id, _trip = _ready_trip(client)
    invite = _invite(client, trip_id)

    with SessionLocal() as db:
        for index in range(10):
            user_id = str(uuid4())
            db.add(User(id=user_id, email=f"filler-{index}@example.com"))
            db.add(TripCollaborator(trip_id=trip_id, user_id=user_id, invited_by_user_id=None))
        db.commit()

    response = second_client.post(f"/api/collaboration/join/{invite['token']}")
    assert response.status_code == 429
    assert "上限" in response.json()["detail"]


def test_accept_suggestion_applies_demo_edit(client, second_client):
    trip_id, trip = _ready_trip(client)
    invite = _invite(client, trip_id)
    _join(second_client, invite["token"])
    suggestion = _suggest(second_client, trip_id, "第 2 天太赶，请轻松一点", day_index=2)

    with client.stream(
        "POST", f"/api/trips/{trip_id}/suggestions/{suggestion['id']}/accept"
    ) as response:
        assert response.status_code == 200, response.text
        events = collect_sse(response)

    assert any(event["event"] == "itinerary" for event in events)
    done = next(event["data"] for event in events if event["event"] == "done")
    assert done["ok"] is True
    assert done["version"] > trip["version"]

    owner_view = client.get(f"/api/collaboration/trips/{trip_id}").json()
    stored = next(row for row in owner_view["suggestions"] if row["id"] == suggestion["id"])
    assert stored["status"] == "accepted"
    assert stored["applied_version"] == done["version"]

    refreshed = client.get(f"/api/trips/{trip_id}").json()
    assert refreshed["version"] == done["version"]


def test_failed_accept_keeps_suggestion_pending(client, second_client):
    trip_id, trip = _ready_trip(client)
    invite = _invite(client, trip_id)
    _join(second_client, invite["token"])
    # Demo edits fall back to a chat reply for unrecognised requests, so no plan
    # is produced and the suggestion must stay actionable.
    suggestion = _suggest(second_client, trip_id, "今天天气怎么样")

    with client.stream(
        "POST", f"/api/trips/{trip_id}/suggestions/{suggestion['id']}/accept"
    ) as response:
        assert response.status_code == 200, response.text
        events = collect_sse(response)

    done = next(event["data"] for event in events if event["event"] == "done")
    assert done["ok"] is False
    assert any(event["event"] == "error" for event in events)

    owner_view = client.get(f"/api/collaboration/trips/{trip_id}").json()
    stored = next(row for row in owner_view["suggestions"] if row["id"] == suggestion["id"])
    assert stored["status"] == "pending"
    assert client.get(f"/api/trips/{trip_id}").json()["version"] == trip["version"]


def test_dismiss_and_remove_member(client, second_client):
    trip_id, _trip = _ready_trip(client)
    invite = _invite(client, trip_id)
    _join(second_client, invite["token"])
    dismissed = _suggest(second_client, trip_id, "第 1 天少安排一点", day_index=1)

    response = client.post(f"/api/trips/{trip_id}/suggestions/{dismissed['id']}/dismiss")
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "dismissed"
    # Already resolved suggestions cannot be dismissed twice.
    assert client.post(
        f"/api/trips/{trip_id}/suggestions/{dismissed['id']}/dismiss"
    ).status_code == 409

    pending = _suggest(second_client, trip_id, "第 2 天想加个公园", day_index=2)
    member_id = _user_id(second_client)
    removed = client.delete(f"/api/trips/{trip_id}/collaboration/members/{member_id}")
    assert removed.status_code == 204

    assert second_client.get(f"/api/collaboration/trips").json() == []
    assert second_client.get(f"/api/collaboration/trips/{trip_id}").status_code == 404

    owner_view = client.get(f"/api/collaboration/trips/{trip_id}").json()
    assert owner_view["members"] == []
    remaining = next(row for row in owner_view["suggestions"] if row["id"] == pending["id"])
    assert remaining["status"] == "dismissed"
    # The old invite link still exists; only membership was revoked.
    assert second_client.post(f"/api/collaboration/join/{invite['token']}").status_code == 200


def test_cancel_collaboration_revokes_link_and_members(client, second_client):
    trip_id, _trip = _ready_trip(client)
    invite = _invite(client, trip_id)
    _join(second_client, invite["token"])
    suggestion = _suggest(second_client, trip_id, "第 1 天太赶")

    cancelled = client.delete(f"/api/trips/{trip_id}/collaboration")
    assert cancelled.status_code == 204

    owner_view = client.get(f"/api/collaboration/trips/{trip_id}").json()
    assert owner_view["invite_url"] is None
    assert owner_view["members"] == []
    stored = next(row for row in owner_view["suggestions"] if row["id"] == suggestion["id"])
    assert stored["status"] == "dismissed"

    assert second_client.get(f"/api/collaboration/trips/{trip_id}").status_code == 404
    assert second_client.get("/api/collaboration/trips").json() == []
    assert second_client.post(f"/api/collaboration/join/{invite['token']}").status_code == 404


def test_delete_trip_cleans_collaboration_rows(client, second_client):
    from app.db import SessionLocal
    from app.models import TripCollaborator, TripSuggestion

    trip_id, _trip = _ready_trip(client)
    invite = _invite(client, trip_id)
    _join(second_client, invite["token"])
    _suggest(second_client, trip_id, "第 1 天太赶")

    assert client.delete(f"/api/trips/{trip_id}").status_code == 204

    with SessionLocal() as db:
        assert db.scalar(select(func.count(TripCollaborator.id)).where(TripCollaborator.trip_id == trip_id)) == 0
        assert db.scalar(select(func.count(TripSuggestion.id)).where(TripSuggestion.trip_id == trip_id)) == 0


def test_delete_account_cleans_memberships_and_suggestions(client, second_client):
    from app.db import SessionLocal
    from app.models import TripCollaborator, TripSuggestion

    trip_id, _trip = _ready_trip(client)
    invite = _invite(client, trip_id)
    _join(second_client, invite["token"])
    _suggest(second_client, trip_id, "第 1 天太赶")
    collaborator_id = _user_id(second_client)

    deleted = second_client.delete("/api/me")
    assert deleted.status_code == 200, deleted.text

    with SessionLocal() as db:
        assert db.scalar(
            select(func.count(TripCollaborator.id)).where(
                TripCollaborator.trip_id == trip_id,
                TripCollaborator.user_id == collaborator_id,
            )
        ) == 0
        assert db.scalar(
            select(func.count(TripSuggestion.id)).where(
                TripSuggestion.author_user_id == collaborator_id
            )
        ) == 0

    owner_view = client.get(f"/api/collaboration/trips/{trip_id}").json()
    assert owner_view["members"] == []


def test_delete_owner_account_removes_trip_collaboration(client, second_client):
    from app.db import SessionLocal
    from app.models import TripCollaborator, TripSuggestion

    trip_id, _trip = _ready_trip(client)
    invite = _invite(client, trip_id)
    _join(second_client, invite["token"])
    _suggest(second_client, trip_id, "第 1 天太赶")

    assert client.delete("/api/me").status_code == 200

    with SessionLocal() as db:
        assert db.scalar(select(func.count(TripCollaborator.id)).where(TripCollaborator.trip_id == trip_id)) == 0
        assert db.scalar(select(func.count(TripSuggestion.id)).where(TripSuggestion.trip_id == trip_id)) == 0
