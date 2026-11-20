from __future__ import annotations

from app.config import get_settings


def test_generation_limit_defaults_to_1000_for_debug(monkeypatch):
    monkeypatch.delenv("MAX_GENERATIONS_PER_DAY", raising=False)
    get_settings.cache_clear()
    try:
        assert get_settings().max_generations_per_day == 1000
    finally:
        get_settings.cache_clear()