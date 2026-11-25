from __future__ import annotations

from dataclasses import replace

from conftest import generate_trip, login_as
from app.config import get_settings


def _login(client, email: str) -> dict:
    return login_as(client, email)


def _create_trip(client, destination: str = "成都") -> str:
    response = client.post(
        "/api/trips",
        json={
            "destination": destination,
            "start_date": "2026-12-01",
            "days": 2,
            "travelers": 2,
        },
    )
    assert response.status_code == 200, response.text
    return response.json()["id"]


def test_login_unlocks_agent_and_account_sync_across_devices(client, second_client):
    trip_id = _create_trip(client)
    assert client.get("/api/me").json()["user"]["email"] == "fixture-owner@example.com"

    # A signed-in user can use all trip and Agent endpoints.
    assert client.get("/api/trips").status_code == 200
    assert client.get(f"/api/trips/{trip_id}").status_code == 200

    # The same account can continue the trip on another device.
    _login(second_client, "fixture-owner@example.com")
    trips = second_client.get("/api/trips")
    assert trips.status_code == 200
    assert [item["id"] for item in trips.json()] == [trip_id]
    assert second_client.get(f"/api/trips/{trip_id}").status_code == 200


def test_logged_out_session_cannot_use_agent_but_public_share_still_reads(client, second_client):
    trip_id, _ = generate_trip(client)
    token = client.post(f"/api/trips/{trip_id}/share").json()["token"]

    assert client.post("/api/auth/logout").status_code == 200
    assert client.get("/api/me").json()["user"] is None

    blocked = [
        client.get("/api/trips"),
        client.post("/api/trips", json={"destination": "杭州", "start_date": "2026-12-01", "days": 2}),
        client.get(f"/api/trips/{trip_id}"),
        client.post(f"/api/trips/{trip_id}/chat", json={"message": "你好"}),
        client.patch(
            f"/api/trips/{trip_id}/itinerary",
            json={"base_version": 1, "operations": []},
        ),
        client.post(f"/api/trips/{trip_id}/undo"),
        client.post(f"/api/trips/{trip_id}/share"),
        client.post(f"/api/share/{token}/copy"),
    ]
    assert all(response.status_code == 401 for response in blocked)
    assert all(response.json()["code"] == "auth_required" for response in blocked)

    # Share viewing and download links stay public and read-only.
    public = second_client.get(f"/api/share/{token}")
    assert public.status_code == 200
    assert public.json()["itinerary"]["title"]

    _login(client, "fixture-owner@example.com")
    assert client.get(f"/api/trips/{trip_id}").status_code == 200


def test_account_trips_are_isolated_between_users(client, second_client):
    trip_id = _create_trip(client)

    assert second_client.get(f"/api/trips/{trip_id}").status_code == 404
    assert second_client.get("/api/trips").json() == []


def test_logout_hides_account_trips_but_relogin_restores_them(client):
    trip_id = _create_trip(client)
    assert client.post("/api/auth/logout").status_code == 200
    assert client.get("/api/me").json()["user"] is None
    assert client.get(f"/api/trips/{trip_id}").status_code == 401
    assert client.get("/api/trips").status_code == 401

    _login(client, "fixture-owner@example.com")
    assert client.get(f"/api/trips/{trip_id}").status_code == 200


def test_delete_account_removes_trips_and_revokes_share_link(client, second_client):
    trip_id, _ = generate_trip(client)
    share = client.post(f"/api/trips/{trip_id}/share")
    assert share.status_code == 200
    token = share.json()["token"]
    assert second_client.get(f"/api/share/{token}").status_code == 200

    deleted = client.delete("/api/me")
    assert deleted.status_code == 200
    assert deleted.json()["deleted_trips"] == 1
    assert client.get(f"/api/trips/{trip_id}").status_code == 401
    assert second_client.get(f"/api/share/{token}").status_code == 404


def test_auth_api_validation_and_failure_paths(client, monkeypatch):
    import app.api.auth as auth_api

    invalid = client.post("/api/auth/request-code", json={"email": "bad-email"})
    assert invalid.status_code == 422
    assert invalid.json()["code"] == "invalid_email"

    requested = client.post("/api/auth/request-code", json={"email": "wrong-code@example.com"})
    assert requested.status_code == 200
    wrong = "000000" if requested.json()["dev_code"] != "000000" else "111111"
    failed = client.post(
        "/api/auth/verify", json={"email": "wrong-code@example.com", "code": wrong}
    )
    assert failed.status_code == 400
    assert failed.json()["code"] == "auth_error"

    monkeypatch.setattr(
        auth_api,
        "get_settings",
        lambda: replace(get_settings(), auth_max_codes_per_hour=1),
    )
    assert client.post("/api/auth/request-code", json={"email": "limited@example.com"}).status_code == 200
    limited = client.post("/api/auth/request-code", json={"email": "limited@example.com"})
    assert limited.status_code == 429
    assert limited.json()["code"] == "auth_rate_limited"
    assert limited.headers["Retry-After"] == "3600"

    monkeypatch.setattr(
        auth_api,
        "get_settings",
        lambda: replace(get_settings(), auth_dev_code=False, smtp_host=None),
    )
    unavailable = client.post(
        "/api/auth/request-code", json={"email": "no-smtp@example.com"}
    )
    assert unavailable.status_code == 503
    assert unavailable.json()["code"] == "auth_unavailable"
    assert "SMTP_" in unavailable.json()["message"]
    assert "AUTH_DEV_CODE=true" in unavailable.json()["message"]

    monkeypatch.setattr(
        auth_api,
        "get_settings",
        lambda: replace(get_settings(), auth_enabled=False),
    )
    disabled = client.get("/api/me")
    assert disabled.status_code == 200
    assert disabled.json() == {"user": None, "auth_enabled": False, "trip_count": 0}
    required = client.delete("/api/me")
    assert required.status_code == 401
    assert required.json()["code"] == "auth_required"
