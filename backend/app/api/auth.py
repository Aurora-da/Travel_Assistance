from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session as OrmSession

from app.core.config import get_settings
from app.core.db import get_db
from app.core.deps import current_identity
from app.schemas import (
    AuthCodeRequest,
    AuthCodeResponse,
    AuthPasswordLoginRequest,
    AuthRegisterRequest,
    AuthVerifyRequest,
    AuthVerifyResponse,
    MeResponse,
    UserOut,
)
from app.services.auth import (
    AuthRequired,
    bind_session_to_user,
    count_session_trips,
    delete_account,
    get_session_user,
    login_with_password,
    register_with_password,
    request_login_code,
    unbind_session,
    verify_login_code,
)

router = APIRouter(tags=["auth"])


def _client_ip(request: Request) -> Optional[str]:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",", 1)[0].strip()[:64]
    return request.client.host[:64] if request.client else None


@router.post("/auth/request-code", response_model=AuthCodeResponse)
def request_code(
    payload: AuthCodeRequest,
    request: Request,
    db: OrmSession = Depends(get_db),
) -> AuthCodeResponse:
    settings = get_settings()
    code, _ = request_login_code(db, payload.email, settings, _client_ip(request))
    return AuthCodeResponse(
        expires_in=settings.auth_code_ttl_seconds,
        resend_after=settings.auth_resend_seconds,
        dev_code=code if settings.auth_dev_code else None,
    )


@router.post("/auth/verify", response_model=AuthVerifyResponse)
def verify(
    payload: AuthVerifyRequest,
    request: Request,
    db: OrmSession = Depends(get_db),
) -> AuthVerifyResponse:
    settings = get_settings()
    identity = current_identity(request, db)
    user = verify_login_code(db, payload.email, payload.code, settings)
    claimed = bind_session_to_user(db, identity.session_id, user.id)
    return AuthVerifyResponse(user=UserOut.model_validate(user), claimed_trips=claimed)


@router.post("/auth/register", response_model=AuthVerifyResponse)
def register(
    payload: AuthRegisterRequest,
    request: Request,
    db: OrmSession = Depends(get_db),
) -> AuthVerifyResponse:
    """邮箱注册：校验验证码后创建带密码的账号并直接登录。"""
    settings = get_settings()
    identity = current_identity(request, db)
    user = register_with_password(
        db, payload.email, payload.code, payload.password, settings
    )
    claimed = bind_session_to_user(db, identity.session_id, user.id)
    return AuthVerifyResponse(user=UserOut.model_validate(user), claimed_trips=claimed)


@router.post("/auth/login", response_model=AuthVerifyResponse)
def login(
    payload: AuthPasswordLoginRequest,
    request: Request,
    db: OrmSession = Depends(get_db),
) -> AuthVerifyResponse:
    """邮箱 + 密码登录，并认领当前设备创建的匿名行程。"""
    settings = get_settings()
    identity = current_identity(request, db)
    user = login_with_password(db, payload.email, payload.password, settings)
    claimed = bind_session_to_user(db, identity.session_id, user.id)
    return AuthVerifyResponse(user=UserOut.model_validate(user), claimed_trips=claimed)


@router.post("/auth/logout")
def logout(request: Request, db: OrmSession = Depends(get_db)) -> dict:
    identity = current_identity(request, db)
    unbind_session(db, identity.session_id)
    return {"ok": True}


@router.get("/me", response_model=MeResponse)
def me(request: Request, db: OrmSession = Depends(get_db)) -> MeResponse:
    settings = get_settings()
    if not settings.auth_enabled:
        return MeResponse(auth_enabled=False, trip_count=0)
    identity = current_identity(request, db)
    user = get_session_user(db, identity.session_id)
    if user is None:
        return MeResponse(
            auth_enabled=True,
            trip_count=count_session_trips(db, identity.session_id, None),
        )
    return MeResponse(
        user=UserOut.model_validate(user),
        auth_enabled=True,
        trip_count=count_session_trips(db, identity.session_id, user.id),
    )


@router.delete("/me")
def delete_me(request: Request, db: OrmSession = Depends(get_db)) -> dict:
    settings = get_settings()
    if not settings.auth_enabled:
        raise AuthRequired("账户功能暂未开启")
    identity = current_identity(request, db)
    user = get_session_user(db, identity.session_id)
    if user is None:
        raise AuthRequired("请先登录")
    deleted_trips = delete_account(db, user)
    return {"ok": True, "deleted_trips": deleted_trips}
