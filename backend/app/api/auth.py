from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session as OrmSession

from app.core.config import get_settings
from app.core.db import get_db
from app.core.deps import current_identity
from app.schemas import (
    AuthChangePasswordRequest,
    AuthCodeRequest,
    AuthCodeResponse,
    AuthPasswordLoginRequest,
    AuthRegisterRequest,
    AuthRegisterResponse,
    AuthVerifyRequest,
    AuthVerifyResponse,
    MeResponse,
    UserOut,
)
from app.services.auth import (
    AuthRequired,
    bind_session_to_user,
    change_password,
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
    """解析反向代理传入的客户端 IP，并截断到数据库字段允许的长度。"""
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
    """为邮箱生成登录验证码，交由服务层执行频率限制和邮件发送；开发模式可回传验证码。"""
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
    """校验邮箱验证码，把当前匿名会话绑定到账号，并认领该会话下已有的行程。"""
    settings = get_settings()
    identity = current_identity(request, db)
    user = verify_login_code(db, payload.email, payload.code, settings)
    claimed = bind_session_to_user(db, identity.session_id, user.id)
    return AuthVerifyResponse(user=UserOut.model_validate(user), claimed_trips=claimed)


@router.post("/auth/register", response_model=AuthRegisterResponse)
def register(
    payload: AuthRegisterRequest,
    db: OrmSession = Depends(get_db),
) -> AuthRegisterResponse:
    """邮箱注册：校验验证码后创建带密码的账号。

    注册本身不建立登录态，前端会回到登录页，由用户用刚设置的密码登录。
    """
    settings = get_settings()
    user = register_with_password(
        db, payload.email, payload.code, payload.password, settings
    )
    return AuthRegisterResponse(email=user.email)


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


@router.post("/auth/change-password")
def change_password_endpoint(
    payload: AuthChangePasswordRequest,
    request: Request,
    db: OrmSession = Depends(get_db),
) -> dict:
    """修改当前登录账号的密码；验证码账号可借此首次设置密码。"""
    if not get_settings().auth_enabled:
        raise AuthRequired("账户功能暂未开启")
    identity = current_identity(request, db)
    user = get_session_user(db, identity.session_id)
    if user is None:
        raise AuthRequired("请先登录")
    change_password(db, user, payload.current_password, payload.new_password)
    return {"ok": True}


@router.post("/auth/logout")
def logout(request: Request, db: OrmSession = Depends(get_db)) -> dict:
    """解除当前浏览器会话与账号的绑定，并返回统一的成功结果。"""
    identity = current_identity(request, db)
    unbind_session(db, identity.session_id)
    return {"ok": True}


@router.get("/me", response_model=MeResponse)
def me(request: Request, db: OrmSession = Depends(get_db)) -> MeResponse:
    """返回当前登录状态、账号资料、行程数量以及是否已经设置密码。"""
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
        has_password=bool(user.password_hash),
    )


@router.delete("/me")
def delete_me(request: Request, db: OrmSession = Depends(get_db)) -> dict:
    """删除当前账号及其名下行程和关联数据，并返回被删除的行程数量。"""
    settings = get_settings()
    if not settings.auth_enabled:
        raise AuthRequired("账户功能暂未开启")
    identity = current_identity(request, db)
    user = get_session_user(db, identity.session_id)
    if user is None:
        raise AuthRequired("请先登录")
    deleted_trips = delete_account(db, user)
    return {"ok": True, "deleted_trips": deleted_trips}
