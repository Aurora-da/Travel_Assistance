from __future__ import annotations

import hashlib
import hmac
import logging
import re
import secrets
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Optional, Tuple
from uuid import uuid4

from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError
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
        """保存错误信息与可选的等待秒数，供接口返回限流提示。"""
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


class AuthPasswordError(AuthError):
    """密码强度不符合要求（注册时使用）。"""

    status_code = 422
    code = "invalid_password"


class AuthCredentialsError(AuthError):
    """邮箱或密码不匹配（登录时使用）。"""

    status_code = 401
    code = "invalid_credentials"


class AuthEmailTaken(AuthError):
    """注册邮箱已被占用。"""

    status_code = 409
    code = "email_taken"


class AuthCurrentPasswordError(AuthError):
    """修改密码时提供的当前密码不正确。"""

    status_code = 401
    code = "current_password_incorrect"


def _as_utc(value: datetime) -> datetime:
    """把可能缺少时区的时间视为 UTC，并统一转换为 UTC 时间。"""
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def normalize_email(value: str) -> str:
    """去除空格、转为小写并校验邮箱格式，返回规范化后的邮箱。"""
    email = (value or "").strip().lower()
    if not EMAIL_PATTERN.match(email):
        raise AuthValidationError("请输入有效的邮箱地址")
    return email


def hash_code(email: str, code: str, secret: str) -> str:
    """使用服务端密钥对邮箱和验证码做 HMAC 哈希，避免明文存储验证码。"""
    payload = f"{email}:{code}".encode("utf-8")
    return hmac.new(secret.encode("utf-8"), payload, hashlib.sha256).hexdigest()


# 密码使用 PBKDF2-HMAC-SHA256 派生，算法、迭代次数与盐值一起写入哈希串，
# 便于日后在不破坏旧密码的前提下提高迭代成本。
PASSWORD_ALGORITHM = "pbkdf2_sha256"
PASSWORD_ITERATIONS = 210_000
PASSWORD_MIN_LENGTH = 8
PASSWORD_MAX_LENGTH = 64

# 同一进程内统计密码登录失败次数，用于抵御在线爆破。
# 单进程部署下足够；多进程部署时可替换为共享存储。
PASSWORD_FAILURE_WINDOW_SECONDS = 600
PASSWORD_FAILURE_LIMIT = 8
_PASSWORD_FAILURE_LOCK = threading.Lock()
_PASSWORD_FAILURES: dict[str, list[float]] = {}


def normalize_password(value: str) -> str:
    """校验注册密码强度并返回原密码。"""
    password = value or ""
    if len(password) < PASSWORD_MIN_LENGTH:
        raise AuthPasswordError(f"密码至少需要 {PASSWORD_MIN_LENGTH} 位")
    if len(password) > PASSWORD_MAX_LENGTH:
        raise AuthPasswordError(f"密码不能超过 {PASSWORD_MAX_LENGTH} 位")
    if not any(char.isalpha() for char in password) or not any(
        char.isdigit() for char in password
    ):
        raise AuthPasswordError("密码需同时包含字母和数字")
    return password


def hash_password(password: str) -> str:
    """生成带盐密码哈希，格式为 算法$迭代次数$盐$摘要。"""
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt, PASSWORD_ITERATIONS
    )
    return f"{PASSWORD_ALGORITHM}${PASSWORD_ITERATIONS}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: Optional[str]) -> bool:
    """以恒定时间比较明文密码与已保存的哈希。"""
    if not stored:
        return False
    try:
        algorithm, iterations, salt_hex, digest_hex = stored.split("$")
        if algorithm != PASSWORD_ALGORITHM:
            return False
        digest = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), bytes.fromhex(salt_hex), int(iterations)
        )
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(digest.hex(), digest_hex)


def _guard_password_attempts(email: str) -> None:
    """失败次数超限时拒绝继续尝试，并顺带清理过期记录。"""
    now = time.monotonic()
    with _PASSWORD_FAILURE_LOCK:
        recent = [
            stamp
            for stamp in _PASSWORD_FAILURES.get(email, [])
            if now - stamp < PASSWORD_FAILURE_WINDOW_SECONDS
        ]
        if len(recent) >= PASSWORD_FAILURE_LIMIT:
            retry_after = int(PASSWORD_FAILURE_WINDOW_SECONDS - (now - recent[0])) + 1
            raise AuthRateLimited(
                f"密码尝试次数过多，请在 {retry_after} 秒后重试",
                retry_after=retry_after,
            )
        if recent:
            _PASSWORD_FAILURES[email] = recent
        else:
            _PASSWORD_FAILURES.pop(email, None)


def _record_password_failure(email: str) -> None:
    """记录一次密码登录失败时间，用于进程内限流。"""
    now = time.monotonic()
    with _PASSWORD_FAILURE_LOCK:
        _PASSWORD_FAILURES.setdefault(email, []).append(now)


def _clear_password_failures(email: str) -> None:
    """登录成功后清除该邮箱的密码失败记录。"""
    with _PASSWORD_FAILURE_LOCK:
        _PASSWORD_FAILURES.pop(email, None)


def request_login_code(
    db: OrmSession,
    email_value: str,
    settings: Settings,
    request_ip: Optional[str] = None,
) -> Tuple[str, LoginToken]:
    """创建一个一次性登录验证码并发送。

    原始验证码不会持久化；返回值仅用于开发提示或交给邮件发送器。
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
    """通过 SMTP 发送验证码；在明确的开发模式下则写入日志。"""
    if settings.smtp_host:
        # 配置了 SMTP 主机就意味着“发送真实邮件”。公共邮箱服务商
        # （QQ/163/Gmail）会拒绝匿名投递，因此应快速失败并给出明确
        # 提示，而不是向用户暴露邮件服务器晦涩的 503 错误。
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
        except Exception as exc:  # smtplib 可能抛出多种无关的异常类型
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
    """通过共享的 SMTP 传输发送登录验证码。"""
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



def _consume_login_token(db: OrmSession, email: str, code: str, settings: Settings) -> datetime:
    """校验并消费一次登录验证码，返回消费时间。

    验证码只允许使用一次；连续输错会累加尝试次数，达到上限后必须重新获取。
    """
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
    db.commit()
    return now


def verify_login_code(
    db: OrmSession,
    email_value: str,
    code: str,
    settings: Settings,
) -> User:
    """用验证码登录：校验通过后自动创建账号（若不存在）。"""
    if not settings.auth_enabled:
        raise AuthUnavailable("账户功能暂未开启，请先以匿名方式使用")
    email = normalize_email(email_value)
    now = _consume_login_token(db, email, code, settings)

    user = db.scalar(select(User).where(User.email == email))
    if user is None:
        user = User(id=str(uuid4()), email=email)
        db.add(user)
    user.last_login_at = now
    user.updated_at = now
    db.commit()
    db.refresh(user)
    return user


def register_with_password(
    db: OrmSession,
    email_value: str,
    code: str,
    password_value: str,
    settings: Settings,
) -> User:
    """邮箱注册：先用验证码证明邮箱归属，再创建带密码的账号。"""
    if not settings.auth_enabled:
        raise AuthUnavailable("账户功能暂未开启，请先以匿名方式使用")
    email = normalize_email(email_value)
    password = normalize_password(password_value)
    if db.scalar(select(User.id).where(User.email == email)) is not None:
        raise AuthEmailTaken("该邮箱已注册，请直接登录")

    now = _consume_login_token(db, email, code, settings)
    user = User(
        id=str(uuid4()),
        email=email,
        password_hash=hash_password(password),
        last_login_at=now,
        updated_at=now,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:
        # 两个请求同时注册同一邮箱时，唯一约束会拦截后到的那个。
        db.rollback()
        raise AuthEmailTaken("该邮箱已注册，请直接登录") from exc
    db.refresh(user)
    return user


def login_with_password(
    db: OrmSession,
    email_value: str,
    password_value: str,
    settings: Settings,
) -> User:
    """邮箱 + 密码登录；失败信息保持统一，避免泄露账号是否存在。"""
    if not settings.auth_enabled:
        raise AuthUnavailable("账户功能暂未开启，请先以匿名方式使用")
    email = normalize_email(email_value)
    password = password_value or ""
    if not password:
        raise AuthCredentialsError("邮箱或密码不正确，或该账号尚未设置密码")

    _guard_password_attempts(email)
    user = db.scalar(select(User).where(User.email == email))
    if user is None or not user.password_hash or not verify_password(password, user.password_hash):
        _record_password_failure(email)
        raise AuthCredentialsError("邮箱或密码不正确，或该账号尚未设置密码")

    _clear_password_failures(email)
    now = utcnow()
    user.last_login_at = now
    user.updated_at = now
    db.commit()
    db.refresh(user)
    return user


def change_password(
    db: OrmSession,
    user: User,
    current_password: Optional[str],
    new_password_value: str,
) -> None:
    """修改或首次设置密码。

    验证码账号可能尚未设置密码，此时允许登录用户直接设置；
    已有密码的账号必须先校验当前密码，避免会话被他人接管后直接改密。
    """
    new_password = normalize_password(new_password_value)

    if user.password_hash:
        current = current_password or ""
        if not current:
            raise AuthCurrentPasswordError("请输入当前密码")
        _guard_password_attempts(user.email)
        if not verify_password(current, user.password_hash):
            _record_password_failure(user.email)
            raise AuthCurrentPasswordError("当前密码不正确")
        _clear_password_failures(user.email)

    user.password_hash = hash_password(new_password)
    user.updated_at = utcnow()
    db.commit()
    db.refresh(user)


def bind_session_to_user(db: OrmSession, session_id: str, user_id: str) -> int:
    """绑定当前浏览器会话，并认领该会话创建的匿名行程。"""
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
    """解除浏览器会话与账号的绑定，不影响已归属该账号的行程。"""
    record = db.get(SessionModel, session_id)
    if record is not None and record.user_id is not None:
        record.user_id = None
        db.commit()


def get_session_user(db: OrmSession, session_id: str) -> Optional[User]:
    """读取会话绑定的用户；未登录或会话不存在时返回 None。"""
    record = db.get(SessionModel, session_id)
    if record is None or not record.user_id:
        return None
    return db.get(User, record.user_id)


def count_session_trips(db: OrmSession, session_id: str, user_id: Optional[str]) -> int:
    """统计当前登录用户或匿名会话名下的行程数量。"""
    if user_id:
        subject = Trip.user_id == user_id
    else:
        subject = (Trip.session_id == session_id) & Trip.user_id.is_(None)
    return int(db.scalar(select(func.count(Trip.id)).where(subject)) or 0)


def delete_account(db: OrmSession, user: User) -> int:
    """删除账号及其拥有的全部行程。

    共享令牌保存在行程记录上，因此删除这些记录也会同时撤销共享链接。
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

    # 将该账号从仅参与协作的行程中移除。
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
