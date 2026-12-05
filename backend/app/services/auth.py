from __future__ import annotations

import hashlib
import hmac
import logging
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional, Tuple
from uuid import uuid4

from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session as OrmSession

from app.core.config import Settings
from app.models import (
    AgentRun,
    LoginToken,
    Message,
    SessionModel,
    Trip,
    TripCollaborator,
    TripExpense,
    TripFeedback,
    TripItemProgress,
    TripRevision,
    TripSuggestion,
    User,
    utcnow,
)
from app.services.notifications import mailer

logger = logging.getLogger(__name__)

EMAIL_PATTERN = re.compile(r"^[^@\s]{1,64}@[^@\s]{1,190}\.[A-Za-z]{2,24}$")
CODE_PATTERN = re.compile(r"^\d{6}$")


class AuthError(RuntimeError):
    status_code = 400
    code = "auth_error"

    def __init__(self, message: str, *, retry_after: Optional[int] = None) -> None:
        super().__init__(message)
        self.retry_after = retry_after


class AuthValidationError(AuthError):
    status_code = 422
    code = "invalid_email"


class AuthRateLimited(AuthError):
    status_code = 429
    code = "auth_rate_limited"


class AuthUnavailable(AuthError):
    status_code = 503
    code = "auth_unavailable"


class AuthRequired(AuthError):
    status_code = 401
    code = "auth_required"


def _as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def normalize_email(value: str) -> str:
    email = (value or "").strip().lower()
    if not EMAIL_PATTERN.match(email):
        raise AuthValidationError("请输入有效的邮箱地址")
    return email


def hash_code(email: str, code: str, secret: str) -> str:
    payload = f"{email}:{code}".encode("utf-8")
    return hmac.new(secret.encode("utf-8"), payload, hashlib.sha256).hexdigest()


def request_login_code(
    db: OrmSession,
    email_value: str,
    settings: Settings,
    request_ip: Optional[str] = None,
) -> Tuple[str, LoginToken]:
    """Create a single-use login code and deliver it.

    The raw code is never persisted. The return value is only used to expose a
    development hint or to hand the code to the mailer.
    """
    if not settings.auth_enabled:
        raise AuthUnavailable("账户功能暂未开启，请先以匿名方式使用")
    email = normalize_email(email_value)
    now = utcnow()
    hour_ago = now - timedelta(hours=1)

    recent = db.scalar(
        select(func.count(LoginToken.id)).where(
            LoginToken.email == email,
            LoginToken.created_at >= hour_ago,
        )
    )
    if int(recent or 0) >= settings.auth_max_codes_per_hour:
        raise AuthRateLimited("验证码发送过于频繁，请稍后再试", retry_after=3600)

    latest = db.scalar(
        select(LoginToken)
        .where(LoginToken.email == email)
        .order_by(LoginToken.id.desc())
        .limit(1)
    )
    if latest is not None and settings.auth_resend_seconds > 0:
        elapsed = (now - _as_utc(latest.created_at)).total_seconds()
        remaining = int(settings.auth_resend_seconds - elapsed)
        if remaining > 0:
            raise AuthRateLimited(f"请在 {remaining} 秒后重试", retry_after=remaining)

    code = f"{secrets.randbelow(1_000_000):06d}"
    token = LoginToken(
        email=email,
        code_hash=hash_code(email, code, settings.session_secret),
        attempts=0,
        expires_at=now + timedelta(seconds=settings.auth_code_ttl_seconds),
        request_ip=request_ip,
    )
    db.add(token)
    db.commit()
    db.refresh(token)
    try:
        send_login_code(email, code, settings)
    except AuthError:
        db.delete(token)
        db.commit()
        raise
    return code, token


def send_login_code(email: str, code: str, settings: Settings) -> str:
    """Deliver the code by SMTP, or log it in explicit development mode."""
    if settings.smtp_host:
        # A configured SMTP host means "send a real email". Public providers
        # (QQ/163/Gmail) reject anonymous delivery, so fail fast with a clear
        # message instead of surfacing a cryptic 503 from the mail server.
        if not (settings.smtp_username and settings.smtp_password):
            logger.error(
                "SMTP is configured for %s but SMTP_USERNAME/SMTP_PASSWORD are incomplete",
                settings.smtp_host,
            )
            raise AuthUnavailable(
                "SMTP 配置不完整：请同时设置 SMTP_USERNAME 和 SMTP_PASSWORD，"
                "或清空 SMTP_HOST 使用本地开发验证码"
            )
        try:
            _send_smtp_email(email, code, settings)
        except Exception as exc:  # smtplib raises several unrelated types
            logger.warning("login code delivery failed for %s: %s", email, exc)
            raise AuthUnavailable("邮件发送失败，请稍后重试") from exc
        return "email"

    if settings.auth_dev_code:
        logger.warning("DEV login code for %s: %s", email, code)
        return "dev"

    raise AuthUnavailable(
        "邮件服务未配置，验证码无法发送。请配置 SMTP_*，或在本地开发环境设置 "
        "AUTH_DEV_CODE=true 后重启服务"
    )


def _send_smtp_email(email: str, code: str, settings: Settings) -> None:
    """Send the login code through the shared SMTP transport."""
    minutes = max(1, settings.auth_code_ttl_seconds // 60)
    mailer.send_mail(
        settings,
        to=email,
        subject="随行旅行助手登录验证码",
        text=(
            f"你的随行旅行助手登录验证码是：{code}\n\n"
            f"验证码 {minutes} 分钟内有效，仅可使用一次。如非本人操作请忽略本邮件。"
        ),
    )



def verify_login_code(
    db: OrmSession,
    email_value: str,
    code: str,
    settings: Settings,
) -> User:
    if not settings.auth_enabled:
        raise AuthUnavailable("账户功能暂未开启，请先以匿名方式使用")
    email = normalize_email(email_value)
    if not CODE_PATTERN.match((code or "").strip()):
        raise AuthError("验证码应为 6 位数字")
    cleaned = code.strip()

    token = db.scalar(
        select(LoginToken)
        .where(LoginToken.email == email, LoginToken.consumed_at.is_(None))
        .order_by(LoginToken.id.desc())
        .limit(1)
    )
    if token is None:
        raise AuthError("验证码已失效，请重新获取")
    if _as_utc(token.expires_at) <= utcnow():
        raise AuthError("验证码已过期，请重新获取")
    if token.attempts >= settings.auth_max_attempts:
        raise AuthRateLimited("验证码尝试次数过多，请重新获取")

    expected = hash_code(email, cleaned, settings.session_secret)
    if not hmac.compare_digest(expected, token.code_hash):
        token.attempts += 1
        db.commit()
        if token.attempts >= settings.auth_max_attempts:
            raise AuthRateLimited("验证码尝试次数过多，请重新获取")
        raise AuthError("验证码不正确")

    now = utcnow()
    token.consumed_at = now
    user = db.scalar(select(User).where(User.email == email))
    if user is None:
        user = User(id=str(uuid4()), email=email)
        db.add(user)
        db.flush()
    user.last_login_at = now
    user.updated_at = now
    db.commit()
    db.refresh(user)
    return user


def bind_session_to_user(db: OrmSession, session_id: str, user_id: str) -> int:
    """Bind the current browser session and claim its anonymous trips."""
    record = db.get(SessionModel, session_id)
    if record is None:
        record = SessionModel(id=session_id)
        db.add(record)
    record.user_id = user_id
    claimed = db.execute(
        update(Trip)
        .where(Trip.session_id == session_id, Trip.user_id.is_(None))
        .values(user_id=user_id)
        .execution_options(synchronize_session="fetch")
    ).rowcount
    db.commit()
    db.expire_all()
    return int(claimed or 0)


def unbind_session(db: OrmSession, session_id: str) -> None:
    record = db.get(SessionModel, session_id)
    if record is not None and record.user_id is not None:
        record.user_id = None
        db.commit()


def get_session_user(db: OrmSession, session_id: str) -> Optional[User]:
    record = db.get(SessionModel, session_id)
    if record is None or not record.user_id:
        return None
    return db.get(User, record.user_id)


def count_session_trips(db: OrmSession, session_id: str, user_id: Optional[str]) -> int:
    if user_id:
        subject = Trip.user_id == user_id
    else:
        subject = (Trip.session_id == session_id) & Trip.user_id.is_(None)
    return int(db.scalar(select(func.count(Trip.id)).where(subject)) or 0)


def delete_account(db: OrmSession, user: User) -> int:
    """Delete the account and every trip it owns.

    Share tokens live on trips, so deleting the rows also revokes share links.
    """
    session_ids = list(
        db.scalars(select(SessionModel.id).where(SessionModel.user_id == user.id)).all()
    )
    trip_ids = set(db.scalars(select(Trip.id).where(Trip.user_id == user.id)).all())
    if session_ids:
        trip_ids.update(
            db.scalars(
                select(Trip.id).where(
                    Trip.session_id.in_(session_ids), Trip.user_id.is_(None)
                )
            ).all()
        )

    if trip_ids:
        ids = list(trip_ids)
        db.execute(delete(AgentRun).where(AgentRun.trip_id.in_(ids)))
        db.execute(delete(Message).where(Message.trip_id.in_(ids)))
        db.execute(delete(TripFeedback).where(TripFeedback.trip_id.in_(ids)))
        db.execute(delete(TripItemProgress).where(TripItemProgress.trip_id.in_(ids)))
        db.execute(delete(TripRevision).where(TripRevision.trip_id.in_(ids)))
        db.execute(delete(TripExpense).where(TripExpense.trip_id.in_(ids)))
        db.execute(delete(TripSuggestion).where(TripSuggestion.trip_id.in_(ids)))
        db.execute(delete(TripCollaborator).where(TripCollaborator.trip_id.in_(ids)))
        db.execute(delete(Trip).where(Trip.id.in_(ids)))

    # Detach this account from trips it only collaborated on.
    db.execute(delete(TripCollaborator).where(TripCollaborator.user_id == user.id))
    db.execute(delete(TripSuggestion).where(TripSuggestion.author_user_id == user.id))
    db.execute(
        update(TripSuggestion)
        .where(TripSuggestion.resolved_by_user_id == user.id)
        .values(resolved_by_user_id=None)
    )

    if session_ids:
        db.execute(
            update(SessionModel)
            .where(SessionModel.id.in_(session_ids))
            .values(user_id=None)
        )
    db.execute(delete(LoginToken).where(LoginToken.email == user.email))
    db.delete(user)
    db.commit()
    db.expire_all()
    return len(trip_ids)
