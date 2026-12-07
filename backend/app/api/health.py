from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session as OrmSession

from .. import __version__
from app.core.db import get_db

router = APIRouter()


@router.get("/health")
def health(db: OrmSession = Depends(get_db)) -> dict:
    """检查数据库连接是否可用，并返回服务健康状态。"""
    db.execute(text("SELECT 1"))
    return {"status": "ok", "service": "travel-assistant-api", "version": __version__}
