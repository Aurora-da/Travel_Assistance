from __future__ import annotations

from fastapi import APIRouter

from ..config import get_settings
from ..schemas import ConfigResponse

router = APIRouter()


@router.get("/config")
def public_config() -> ConfigResponse:
    settings = get_settings()
    return ConfigResponse(
        demo_mode=settings.demo_mode,
        auth_enabled=settings.auth_enabled,
        amap_js_key=settings.amap_js_key,
        amap_security_code=settings.amap_security_code,
        max_days=settings.max_trip_days,
        pdf_enabled=settings.pdf_enabled,
    )
