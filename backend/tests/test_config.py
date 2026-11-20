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
