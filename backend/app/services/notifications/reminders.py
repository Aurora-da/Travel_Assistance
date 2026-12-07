"""行前提醒和每日行程提醒邮件。

设计说明
--------
* 每个行程只有一条提醒记录，由用户明确开启。
* 每封邮件在发送前都会通过唯一的 ``(reminder_id, slot_key)`` 记录进行抢占，因此重试扫描不会重复投递同一时段。
* 单行的 :class:`JobLock` 可防止多个 API 工作进程同时扫描。
* 无论服务器时区如何，所有排期计算都使用 ``Asia/Shanghai``。
"""

from __future__ import annotations

import logging
import secrets
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from typing import List, Optional
from zoneinfo import ZoneInfo

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session as OrmSession

from app.core.config import Settings
from app.models import (
    JobLock,
    Trip,
    TripReminder,
    TripReminderDelivery,
    User,
    utcnow,
)
from app.schemas import (
    DayPlan,
    ItineraryPlan,
    TripIntake,
    TripReminderDeliveryOut,
    TripReminderOut,
)
from app.services.notifications import mailer

logger = logging.getLogger(__name__)

TRIP_TZ = ZoneInfo("Asia/Shanghai")
LOCK_NAME = "trip-reminders"
LOCK_TTL = timedelta(seconds=300)
MAX_ATTEMPT_RECORD = 3


class ReminderError(RuntimeError):
    status_code = 400
    code = "reminder_error"


class ReminderNotFound(ReminderError):
    status_code = 404
    code = "reminder_not_found"


@dataclass(frozen=True)
class DueSlot:
    kind: str
    slot_key: str
    day_index: Optional[int] = None
    days_until_start: int = 0


@dataclass
class ReminderRunSummary:
    scanned: int = 0
    due: int = 0
    sent: int = 0
    skipped: int = 0
    failed: int = 0
    disabled: bool = False
    locked: bool = False
    dry_run: bool = False
    errors: List[str] = field(default_factory=list)

    def as_dict(self) -> dict:
        """把本次提醒扫描的统计结果转换为可直接序列化的字典。"""
        return {
            "scanned": self.scanned,
            "due": self.due,
            "sent": self.sent,
            "skipped": self.skipped,
            "failed": self.failed,
            "disabled": self.disabled,
            "locked": self.locked,
            "dry_run": self.dry_run,
            "errors": list(self.errors),
        }


def local_now(now: Optional[datetime] = None) -> datetime:
    """把任意时间归一化为上海时区，缺省使用当前 UTC 时间。"""
    value = now or utcnow()
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(TRIP_TZ)


def new_unsubscribe_token() -> str:
    """生成一个不可猜测的邮件退订令牌。"""
    return secrets.token_urlsafe(24)


def get_or_create_reminder(db: OrmSession, trip: Trip, settings: Settings) -> TripReminder:
    """读取行程的提醒配置；不存在时按默认值创建并保存。"""
    reminder = db.scalar(select(TripReminder).where(TripReminder.trip_id == trip.id))
    if reminder is None:
        reminder = TripReminder(
            trip_id=trip.id,
            enabled=False,
            daily_hour=settings.reminder_daily_hour,
            advance_days=settings.reminder_advance_days,
            unsubscribe_token=new_unsubscribe_token(),
        )
        db.add(reminder)
        db.commit()
        db.refresh(reminder)
    return reminder


def find_reminder(db: OrmSession, trip_id: str) -> Optional[TripReminder]:
    """按行程 ID 查找提醒配置，不存在时返回 None。"""
    return db.scalar(select(TripReminder).where(TripReminder.trip_id == trip_id))


def find_by_unsubscribe_token(db: OrmSession, token: str) -> Optional[TripReminder]:
    """按退订令牌查找提醒配置。"""
    if not token:
        return None
    return db.scalar(select(TripReminder).where(TripReminder.unsubscribe_token == token))


def due_slots(
    reminder: TripReminder,
    trip: Trip,
    now: Optional[datetime] = None,
) -> List[DueSlot]:
    """返回当前到期且尚未占用的提醒时段。"""
    if not reminder.enabled:
        return []
    if trip.status != "ready" or not trip.itinerary:
        return []
    if not trip.user_id:
        return []

    try:
        itinerary = ItineraryPlan.model_validate(trip.itinerary)
        intake = TripIntake.model_validate(trip.intake or {})
    except Exception:  # pragma: no cover - stored data is always validated on write
        return []
    if not intake.start_date:
        return []

    try:
        start = date.fromisoformat(intake.start_date)
    except ValueError:
        return []

    moment = local_now(now)
    today = moment.date()
    slots: List[DueSlot] = []

    # 行前提醒：在 [出发日 - advance_days, 出发日 - 1] 窗口内发送。
    # 即使行程是在窗口内创建的，也应收到一封邮件，而不是静默错过。
    window_start = start - timedelta(days=max(0, reminder.advance_days))
    if window_start <= today < start:
        slots.append(
            DueSlot(
                kind="pre_trip",
                slot_key=f"pre_trip:{start.isoformat()}",
                days_until_start=(start - today).days,
            )
        )

    # 每日提醒：行程中的每个自然日，在配置的时间点之后发送一封邮件。
    if moment.hour >= reminder.daily_hour:
        for day in itinerary.days:
            try:
                day_date = date.fromisoformat(day.date)
            except ValueError:  # pragma: no cover
                continue
            if day_date == today:
                slots.append(
                    DueSlot(kind="daily", slot_key=f"daily:{day.date}", day_index=day.day_index)
                )
                break

    return slots


def _claim_slot(
    db: OrmSession, reminder: TripReminder, slot: DueSlot
) -> Optional[TripReminderDelivery]:
    """预留一个时段，或在仍有重试次数时重新占用失败时段。

    若该时段已发送、正在处理，或已耗尽 :data:`MAX_ATTEMPT_RECORD` 次尝试，则返回 ``None``。
    """
    # 先通过唯一键占用时段再发送，多个工作进程并发扫描时也只会有一个成功。
    row = TripReminderDelivery(
        reminder_id=reminder.id,
        kind=slot.kind,
        slot_key=slot.slot_key[:80],
        status="pending",
    )
    db.add(row)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        return _reclaim_failed_slot(db, reminder, slot)
    db.refresh(row)
    return row


def _reclaim_failed_slot(
    db: OrmSession, reminder: TripReminder, slot: DueSlot
) -> Optional[TripReminderDelivery]:
    """在仍有重试次数时原子地重新占用失败的发送时段。"""
    existing = db.scalar(
        select(TripReminderDelivery).where(
            TripReminderDelivery.reminder_id == reminder.id,
            TripReminderDelivery.slot_key == slot.slot_key[:80],
        )
    )
    if existing is None or existing.status != "failed":
        return None
    if (existing.attempts or 0) >= MAX_ATTEMPT_RECORD:
        return None
    # 仅当状态和尝试次数仍与读取时一致才抢占，避免并发工作进程重复发送。
    result = db.execute(
        update(TripReminderDelivery)
        .where(
            TripReminderDelivery.id == existing.id,
            TripReminderDelivery.status == "failed",
            TripReminderDelivery.attempts == existing.attempts,
        )
        .values(status="pending")
    )
    db.commit()
    if not result.rowcount:  # 另一个工作进程已先占用该重试时段
        return None
    db.refresh(existing)
    return existing


def _finish_slot(
    db: OrmSession,
    row: TripReminderDelivery,
    status: str,
    error: Optional[str] = None,
) -> None:
    # 无论发送成功还是失败都记录尝试次数，方便后续重试和审计。
    """记录发送状态、尝试次数、错误信息和发送时间。"""
    row.status = status
    row.attempts = (row.attempts or 0) + 1
    row.error = (error or "")[:500] or None
    if status == "sent":
        row.sent_at = utcnow()
    db.commit()


def _acquire_lock(db: OrmSession) -> bool:
    """通过带过期时间的数据库更新原子抢占扫描任务锁。"""
    now = utcnow()
    owner = secrets.token_hex(8)
    # 通过带过期条件的更新原子抢占任务锁，避免多个进程同时扫描。
    result = db.execute(
        update(JobLock)
        .where(JobLock.name == LOCK_NAME, JobLock.locked_until < now)
        .values(owner=owner, locked_until=now + LOCK_TTL)
    )
    db.commit()
    if result.rowcount:
        return True
    row = JobLock(name=LOCK_NAME, owner=owner, locked_until=now + LOCK_TTL)
    db.add(row)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        return False
    return True


def _release_lock(db: OrmSession) -> None:
    """把任务锁的过期时间重置到过去，立即释放扫描锁。"""
    db.execute(
        update(JobLock)
        .where(JobLock.name == LOCK_NAME)
        .values(locked_until=datetime(1970, 1, 1, tzinfo=timezone.utc))
    )
    db.commit()


def _trip_deep_link(settings: Settings, trip_id: str) -> str:
    """生成可直接打开指定行程的前端深链。"""
    return f"{settings.public_base_url}/?trip={trip_id}"


def unsubscribe_url(settings: Settings, token: str) -> str:
    """生成邮件一键退订接口的完整地址。"""
    return f"{settings.public_base_url}/api/reminders/unsubscribe/{token}"


def _format_weather(day: DayPlan) -> Optional[str]:
    """把当天天气格式化为邮件中可读的一行文字。"""
    weather = day.weather
    if weather is None:
        return None
    span = f"{weather.temp_min}~{weather.temp_max}℃"
    if weather.source == "forecast":
        return f"{weather.condition}，{span}"
    return f"{weather.condition}（季节参考，出发前请再查一次实况），{span}"


def build_pre_trip_email(
    trip: Trip,
    itinerary: ItineraryPlan,
    intake: TripIntake,
    reminder: TripReminder,
    settings: Settings,
    days_until_start: int,
) -> tuple[str, str, str]:
    """返回行前提醒的 ``(主题, 文本, HTML)``。"""
    destination = intake.destination or itinerary.destination
    subject = f"行前准备｜{destination} {len(itinerary.days)} 天行程还有 {days_until_start} 天出发"

    lines: List[str] = [
        f"你的{destination}{len(itinerary.days)}天行程将在 {days_until_start} 天后出发（{intake.start_date}）。",
        f"人数 {intake.travelers} 人，节奏 {'松缓' if intake.pace == 'relaxed' else '紧凑' if intake.pace == 'packed' else '适中'}。",
    ]

    weather_lines = [
        f"  D{day.day_index} {day.date}：{text}"
        for day in itinerary.days
        if (text := _format_weather(day))
    ]
    lines.append("")
    lines.append("【天气与穿着】")
    lines.extend(weather_lines or ["  行程日期超出预报窗口，出发前 1–2 天请再确认一次天气。"])

    lines.append("")
    lines.append("【行前确认】")
    checks = list(itinerary.warnings[:5]) or ["大交通与住宿请提前确认，门票和预约以官方渠道为准。"]
    lines.extend(f"  - {item}" for item in checks)

    lines.append("")
    lines.append("【行程概览】")
    for day in itinerary.days:
        lines.append(f"  D{day.day_index} {day.date}｜{day.theme or '自由安排'}")

    lines.append("")
    lines.append("【行前清单】")
    lines.extend(
        [
            "  - 身份证件、手机、充电宝与常用药品",
            "  - 景区/博物馆预约截图与门票二维码",
            "  - 大交通（12306/航司）与住宿确认单",
        ]
    )

    lines.append("")
    lines.append(f"查看完整行程：{_trip_deep_link(settings, trip.id)}")
    lines.append(f"不想再收提醒：{unsubscribe_url(settings, reminder.unsubscribe_token)}")

    text = "\n".join(lines)
    html = mailer.html_paragraphs([line for line in lines if line.strip()])
    return subject, text, html


def build_daily_email(
    trip: Trip,
    itinerary: ItineraryPlan,
    intake: TripIntake,
    reminder: TripReminder,
    settings: Settings,
    day_index: int,
) -> tuple[str, str, str]:
    """返回某天早晨提醒的 ``(主题, 文本, HTML)``。"""
    day = next((item for item in itinerary.days if item.day_index == day_index), None)
    if day is None:  # pragma: no cover - caller passes a valid index
        raise ReminderError("找不到当天的行程")

    destination = intake.destination or itinerary.destination
    theme = day.theme or f"{destination}自由安排"
    subject = f"今日行程｜{day.date} {theme}"

    lines: List[str] = [f"今天是 {destination} 行程的第 {day_index} 天：{theme}"]

    weather = _format_weather(day)
    lines.append(f"天气：{weather}" if weather else "天气：暂无预报，出门前看一眼实时天气。")

    lines.append("")
    lines.append("【今日安排】")
    if day.items:
        for item in day.items:
            lines.append(f"  {item.start_time}-{item.end_time}  {item.title}")
    else:  # pragma: no cover - validator requires at least one item
        lines.append("  今天没有固定安排，可以自由探索。")

    if day.items:
        first = day.items[0]
        lines.append("")
        lines.append(f"建议 {first.start_time} 前到达第一站：{first.title}")

    route = [item.title for item in day.items if item.type != "note"][:6]
    if len(route) > 1:
        lines.append("路线：" + " → ".join(route))

    tips = [tip for item in day.items for tip in item.tips][:3]
    if tips:
        lines.append("")
        lines.append("【今日提示】")
        lines.extend(f"  - {tip}" for tip in tips)

    lines.append("")
    lines.append(f"进入今日执行：{_trip_deep_link(settings, trip.id)}")
    lines.append(f"不想再收提醒：{unsubscribe_url(settings, reminder.unsubscribe_token)}")

    text = "\n".join(lines)
    html = mailer.html_paragraphs([line for line in text.split("\n") if line.strip()])
    return subject, text, html


def _send_slot(
    db: OrmSession,
    settings: Settings,
    reminder: TripReminder,
    trip: Trip,
    slot: DueSlot,
) -> tuple[str, Optional[str]]:
    """构建并发送一个时段，返回 ``(状态, 错误)``。"""
    user = db.get(User, trip.user_id) if trip.user_id else None
    if user is None:
        return "skipped", "行程未绑定登录账号，跳过邮件提醒"
    if not mailer.smtp_ready(settings):
        logger.info("SMTP not ready, skipping reminder %s", slot.slot_key)
        return "skipped", "SMTP 未配置，跳过发送（开发模式）"

    itinerary = ItineraryPlan.model_validate(trip.itinerary)
    intake = TripIntake.model_validate(trip.intake or {})
    if slot.kind == "pre_trip":
        subject, text, html = build_pre_trip_email(
            trip, itinerary, intake, reminder, settings, slot.days_until_start
        )
    else:
        if slot.day_index is None:  # pragma: no cover - defensive
            return "skipped", "缺少日期信息"
        subject, text, html = build_daily_email(
            trip, itinerary, intake, reminder, settings, slot.day_index
        )

    try:
        mailer.send_mail(
            settings,
            to=user.email,
            subject=subject,
            text=text,
            html=html,
            headers=mailer.unsubscribe_headers(
                unsubscribe_url(settings, reminder.unsubscribe_token)
            ),
        )
    except mailer.MailNotConfigured as exc:
        return "skipped", str(exc)
    except mailer.MailDeliveryError as exc:
        return "failed", str(exc)
    return "sent", None


def run_due_reminders(
    db: OrmSession,
    settings: Settings,
    now: Optional[datetime] = None,
    dry_run: bool = False,
) -> ReminderRunSummary:
    """发送所有到期提醒；可安全地重复调用。"""
    summary = ReminderRunSummary(dry_run=dry_run)
    if not settings.reminders_enabled:
        summary.disabled = True
        return summary

    moments = local_now(now)
    if not dry_run and not _acquire_lock(db):
        summary.locked = True
        return summary

    try:
        reminders = db.scalars(
            select(TripReminder).where(TripReminder.enabled.is_(True))
        ).all()
        for reminder in reminders:
            trip = db.get(Trip, reminder.trip_id)
            if trip is None:  # pragma: no cover - cascade deletes reminders
                continue
            summary.scanned += 1
            for slot in due_slots(reminder, trip, moments):
                summary.due += 1
                if dry_run:
                    continue
                row = _claim_slot(db, reminder, slot)
                if row is None:
                    continue
                try:
                    status, error = _send_slot(db, settings, reminder, trip, slot)
                except Exception as exc:  # 避免时段一直停留在 'pending'
                    logger.warning("reminder %s failed: %s", slot.slot_key, exc)
                    row_id = row.id
                    db.rollback()
                    row = db.get(TripReminderDelivery, row_id)
                    status, error = "failed", str(exc)
                if row is not None:
                    _finish_slot(db, row, status, error)
                if status == "sent":
                    summary.sent += 1
                elif status == "skipped":
                    summary.skipped += 1
                else:
                    summary.failed += 1
                    summary.errors.append(f"{slot.slot_key}: {error}")
    finally:
        if not dry_run:
            _release_lock(db)

    return summary


def disable_by_token(db: OrmSession, token: str) -> Optional[TripReminder]:
    """根据退订令牌关闭提醒；令牌无效时返回 None。"""
    reminder = find_by_unsubscribe_token(db, token)
    if reminder is None:
        return None
    if reminder.enabled:
        reminder.enabled = False
        db.commit()
        db.refresh(reminder)
    return reminder


def reminder_payload(
    db: OrmSession,
    trip: Trip,
    reminder: TripReminder,
    settings: Settings,
) -> TripReminderOut:
    """组装提醒设置接口所需的配置、邮箱和最近投递记录。"""
    user = db.get(User, trip.user_id) if trip.user_id else None
    rows = db.scalars(
        select(TripReminderDelivery)
        .where(TripReminderDelivery.reminder_id == reminder.id)
        .order_by(TripReminderDelivery.id.desc())
        .limit(10)
    ).all()
    return TripReminderOut(
        enabled=reminder.enabled,
        daily_hour=reminder.daily_hour,
        advance_days=reminder.advance_days,
        email=user.email if user else None,
        smtp_ready=mailer.smtp_ready(settings),
        unsubscribe_token=reminder.unsubscribe_token,
        recent_deliveries=[TripReminderDeliveryOut.model_validate(row) for row in rows],
    )
