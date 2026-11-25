from __future__ import annotations

from app.config import get_settings


def test_debug_defaults_allow_long_generation_runs(monkeypatch):
    monkeypatch.delenv("MAX_GENERATIONS_PER_DAY", raising=False)
    monkeypatch.delenv("AGENT_TIMEOUT_SECONDS", raising=False)
    get_settings.cache_clear()
    try:
        settings = get_settings()
        assert settings.max_generations_per_day == 1000
        assert settings.agent_timeout_seconds == 180
    finally:
        get_settings.cache_clear()


def test_auth_dev_code_defaults_follow_app_env(monkeypatch):
    """Local development works without SMTP; production never leaks codes."""
    monkeypatch.delenv("AUTH_DEV_CODE", raising=False)
    get_settings.cache_clear()
    try:
        monkeypatch.setenv("APP_ENV", "development")
        get_settings.cache_clear()
        assert get_settings().auth_dev_code is True

        monkeypatch.setenv("APP_ENV", "production")
        get_settings.cache_clear()
        assert get_settings().auth_dev_code is False

        # An explicit value always wins over the environment-derived default.
        monkeypatch.setenv("AUTH_DEV_CODE", "true")
        get_settings.cache_clear()
        assert get_settings().auth_dev_code is True
    finally:
        get_settings.cache_clear()
