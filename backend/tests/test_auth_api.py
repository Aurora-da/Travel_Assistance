from __future__ import annotations

from dataclasses import replace

from app.config import get_settings


def _login(client, email: str) -> dict:
    requested = client.post("/api/auth/request-code", json={"email": email})
    assert requested.status_code == 200, requested.text
    code = requested.json()["dev_code"]
    assert code and len(code) == 6
    verified = client.post("/api/auth/verify", json={"email": email, "code": code})
    assert verified.status_code == 200, verified.text
    return verified.json()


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


def test_guest_trip_is_claimed_by_login_and_visible_on_second_device(client, second_client):
    trip_id = _create_trip(client)
    anonymous = client.get("/api/me")
    assert anonymous.status_code == 200
    assert anonymous.json()["user"] is None
    assert anonymous.json()["auth_enabled"] is True
    assert anonymous.json()["trip_count"] == 1

    verified = _login(client, "Traveler@Example.com")
    assert verified["user"]["email"] == "traveler@example.com"
    assert verified["claimed_trips"] == 1

    me = client.get("/api/me").json()
    assert me["user"]["email"] == "traveler@example.com"
    assert me["trip_count"] == 1
    assert client.get(f"/api/trips/{trip_id}").status_code == 200

    _login(second_client, "traveler@example.com")
    trips = second_client.get("/api/trips")
    assert trips.status_code == 200
    assert [item["id"] for item in trips.json()] == [trip_id]
    assert second_client.get(f"/api/trips/{trip_id}").status_code == 200


def test_account_trips_are_isolated_between_users(client, second_client):
    trip_id = _create_trip(client)
    _login(client, "owner@example.com")

    _login(second_client, "other@example.com")
    assert second_client.get(f"/api/trips/{trip_id}").status_code == 404
    assert second_client.get("/api/trips").json() == []


def test_logout_hides_account_trips_but_relogin_restores_them(client, second_client):
    trip_id = _create_trip(client)
    _login(client, "logout@example.com")

    response = client.post("/api/auth/logout")
    assert response.status_code == 200
    assert client.get("/api/me").json()["user"] is None
    assert client.get(f"/api/trips/{trip_id}").status_code == 404
    assert client.get("/api/trips").json() == []

    _login(client, "logout@example.com")
    assert client.get(f"/api/trips/{trip_id}").status_code == 200


def test_delete_account_removes_trips_and_revokes_share_link(client, second_client):
    from conftest import generate_trip

    trip_id, _ = generate_trip(client)
    _login(client, "delete-api@example.com")
    share = client.post(f"/api/trips/{trip_id}/share")
    assert share.status_code == 200
    token = share.json()["token"]
    assert second_client.get(f"/api/share/{token}").status_code == 200

    deleted = client.delete("/api/me")
    assert deleted.status_code == 200
    assert deleted.json()["deleted_trips"] == 1
    assert client.get(f"/api/trips/{trip_id}").status_code == 404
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
