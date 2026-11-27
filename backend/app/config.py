from __future__ import annotations

import json
import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import List, Optional

from dotenv import load_dotenv

FLASH_MODEL = "deepseek-v4-flash"

# Always load the repository-root .env regardless of the process working
# directory (uvicorn --app-dir, IDE runners and Docker differ here).
# Real environment variables still take precedence over file values.
PROJECT_ROOT = Path(__file__).resolve().parents[2]
ENV_FILE = PROJECT_ROOT / ".env"
load_dotenv(ENV_FILE, override=False)


def _env_bool(name: str, default: bool = False) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def resolve_chat_model(name: Optional[str] = None) -> str:
    """Return the only model the product is allowed to call: DeepSeek Flash.

    The argument is accepted so call sites can keep an explicit override for
    readability, but it is deliberately ignored: every LLM call (planning,
    fallback, intent parsing, JSON repair and chat replies) must run on Flash.
    """
    return FLASH_MODEL


# Backwards-compatible alias for older imports.
_chat_model = resolve_chat_model


@dataclass(frozen=True)
class Settings:
    app_name: str
    env: str
    database_url: str
    session_secret: str
    public_base_url: str
    allowed_origins: List[str]
    deepseek_api_key: Optional[str]
    deepseek_base_url: str
    deepseek_model: str
    deepseek_fallback_model: str
    deepseek_extra_body: dict
    amap_web_key: Optional[str]
    amap_js_key: Optional[str]
    amap_security_code: Optional[str]
    tavily_api_key: Optional[str]
    demo_mode: bool
    max_trip_days: int
    max_generations_per_day: int
    max_chat_edits_per_day: int
    max_share_copies_per_day: int
    max_templates_per_user: int
    retention_days: int
    agent_max_rounds: int
    agent_timeout_seconds: int
    tool_timeout_seconds: int
    pdf_enabled: bool
    auth_enabled: bool
    auth_dev_code: bool
    auth_code_ttl_seconds: int
    auth_resend_seconds: int
    auth_max_attempts: int
    auth_max_codes_per_hour: int
    smtp_host: Optional[str]
    smtp_port: int
    smtp_username: Optional[str]
    smtp_password: Optional[str]
    smtp_from: str
    smtp_starttls: bool
    smtp_use_ssl: bool
    reminders_enabled: bool
    reminder_scan_seconds: int
    reminder_daily_hour: int
    reminder_advance_days: int
    log_level: str

    @property
    def has_live_llm(self) -> bool:
        return bool(self.deepseek_api_key)

    @property
    def has_live_map(self) -> bool:
        return bool(self.amap_web_key)


def _extra_body() -> dict:
    raw = os.getenv("DEEPSEEK_EXTRA_BODY", "").strip()
    if not raw:
        return {}
    try:
        value = json.loads(raw)
        return value if isinstance(value, dict) else {}
    except json.JSONDecodeError:
        return {}


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    env = os.getenv("APP_ENV", "development")
    api_key = os.getenv("DEEPSEEK_API_KEY") or None
    amap_key = os.getenv("AMAP_WEB_KEY") or None
    tavily_key = os.getenv("TAVILY_API_KEY") or None
    demo_env = os.getenv("DEMO_MODE", "auto").strip().lower()
    if demo_env == "auto":
        demo_mode = not (api_key and amap_key)
    else:
        demo_mode = demo_env in {"1", "true", "yes", "on"}

    origins = os.getenv(
        "ALLOWED_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8080",
    )
    return Settings(
        app_name="Travel Assistant Agent",
        env=env,
        database_url=os.getenv("DATABASE_URL", "sqlite:///./travel.db"),
        session_secret=os.getenv("SESSION_SECRET", "dev-only-change-me"),
        public_base_url=os.getenv("PUBLIC_BASE_URL", "http://localhost:5173").rstrip("/"),
        allowed_origins=[item.strip() for item in origins.split(",") if item.strip()],
        deepseek_api_key=api_key,
        deepseek_base_url=os.getenv("DEEPSEEK_BASE_URL", "https://api.deepseek.com").rstrip("/"),
        deepseek_model=_chat_model(os.getenv("DEEPSEEK_MODEL")),
        deepseek_fallback_model=_chat_model(os.getenv("DEEPSEEK_FALLBACK_MODEL")),
        deepseek_extra_body=_extra_body(),
        amap_web_key=amap_key,
        amap_js_key=os.getenv("AMAP_JS_KEY") or None,
        amap_security_code=os.getenv("AMAP_SECURITY_CODE") or None,
        tavily_api_key=tavily_key,
        demo_mode=demo_mode,
        max_trip_days=int(os.getenv("MAX_TRIP_DAYS", "7")),
        max_generations_per_day=int(os.getenv("MAX_GENERATIONS_PER_DAY", "1000")),
        max_chat_edits_per_day=int(os.getenv("MAX_CHAT_EDITS_PER_DAY", "20")),
        max_share_copies_per_day=int(os.getenv("MAX_SHARE_COPIES_PER_DAY", "10")),
        max_templates_per_user=int(os.getenv("MAX_TEMPLATES_PER_USER", "20")),
        retention_days=int(os.getenv("RETENTION_DAYS", "90")),
        agent_max_rounds=int(os.getenv("AGENT_MAX_ROUNDS", "8")),
        agent_timeout_seconds=int(os.getenv("AGENT_TIMEOUT_SECONDS", "180")),
        tool_timeout_seconds=int(os.getenv("TOOL_TIMEOUT_SECONDS", "8")),
        pdf_enabled=_env_bool("PDF_ENABLED", True),
        auth_enabled=_env_bool("AUTH_ENABLED", True),
        auth_dev_code=_env_bool("AUTH_DEV_CODE", env != "production"),
        auth_code_ttl_seconds=int(os.getenv("AUTH_CODE_TTL_SECONDS", "600")),
        auth_resend_seconds=int(os.getenv("AUTH_RESEND_SECONDS", "60")),
        auth_max_attempts=int(os.getenv("AUTH_MAX_ATTEMPTS", "5")),
        auth_max_codes_per_hour=int(os.getenv("AUTH_MAX_CODES_PER_HOUR", "5")),
        smtp_host=os.getenv("SMTP_HOST") or None,
        smtp_port=int(os.getenv("SMTP_PORT", "587")),
        smtp_username=os.getenv("SMTP_USERNAME") or None,
        smtp_password=os.getenv("SMTP_PASSWORD") or None,
        smtp_from=os.getenv("SMTP_FROM")
        or os.getenv("SMTP_USERNAME")
        or "no-reply@localhost",
        smtp_starttls=_env_bool("SMTP_STARTTLS", True),
        smtp_use_ssl=_env_bool("SMTP_USE_SSL", False),
        reminders_enabled=_env_bool("REMINDERS_ENABLED", True),
        reminder_scan_seconds=int(os.getenv("REMINDER_SCAN_SECONDS", "60")),
        reminder_daily_hour=int(os.getenv("REMINDER_DAILY_HOUR", "7")),
        reminder_advance_days=int(os.getenv("REMINDER_ADVANCE_DAYS", "3")),
        log_level=os.getenv("LOG_LEVEL", "INFO").upper(),
    )

