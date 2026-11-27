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


def test_default_chat_model_is_flash(monkeypatch):
    """The product defaults to Flash for every LLM call, never Pro."""
    monkeypatch.delenv("DEEPSEEK_MODEL", raising=False)
    monkeypatch.delenv("DEEPSEEK_FALLBACK_MODEL", raising=False)
    get_settings.cache_clear()
    try:
        settings = get_settings()
        assert settings.deepseek_model == "deepseek-v4-flash"
        assert settings.deepseek_fallback_model == "deepseek-v4-flash"
    finally:
        get_settings.cache_clear()


def test_any_other_model_configuration_is_forced_to_flash(monkeypatch):
    """Stale env vars must never route a call to a non-Flash model."""
    for stale in ("deepseek-v4-pro", "deepseek-chat", "some-other-model"):
        monkeypatch.setenv("DEEPSEEK_MODEL", stale)
        monkeypatch.setenv("DEEPSEEK_FALLBACK_MODEL", stale)
        get_settings.cache_clear()
        try:
            settings = get_settings()
            assert settings.deepseek_model == "deepseek-v4-flash"
            assert settings.deepseek_fallback_model == "deepseek-v4-flash"
        finally:
            get_settings.cache_clear()


def test_resolve_chat_model_always_returns_flash():
    from app.config import resolve_chat_model

    assert resolve_chat_model() == "deepseek-v4-flash"
    assert resolve_chat_model("deepseek-v4-pro") == "deepseek-v4-flash"
    assert resolve_chat_model("anything-else") == "deepseek-v4-flash"
