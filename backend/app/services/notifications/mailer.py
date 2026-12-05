from __future__ import annotations

import logging
import smtplib
from email.message import EmailMessage
from typing import List, Optional

from app.core.config import Settings

logger = logging.getLogger(__name__)


class MailNotConfigured(RuntimeError):
    """SMTP is not usable, so no message was sent."""


class MailDeliveryError(RuntimeError):
    """SMTP accepted the configuration but delivery failed."""


def smtp_ready(settings: Settings) -> bool:
    return bool(settings.smtp_host and settings.smtp_username and settings.smtp_password)


def send_mail(
    settings: Settings,
    *,
    to: str,
    subject: str,
    text: str,
    html: Optional[str] = None,
    headers: Optional[dict] = None,
) -> None:
    """Send one plain-text (optionally HTML) message over the configured SMTP."""
    if not settings.smtp_host:
        raise MailNotConfigured("邮件服务未配置")
    if not (settings.smtp_username and settings.smtp_password):
        logger.error(
            "SMTP is configured for %s but SMTP_USERNAME/SMTP_PASSWORD are incomplete",
            settings.smtp_host,
        )
        raise MailNotConfigured(
            "SMTP 配置不完整：请同时设置 SMTP_USERNAME 和 SMTP_PASSWORD"
        )

    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = settings.smtp_from
    message["To"] = to
    for name, value in (headers or {}).items():
        message[name] = value
    message.set_content(text)
    if html:
        message.add_alternative(html, subtype="html")

    try:
        _deliver(message, settings)
    except Exception as exc:  # smtplib raises several unrelated types
        raise MailDeliveryError(str(exc)) from exc


def _deliver(message: EmailMessage, settings: Settings) -> None:
    if settings.smtp_use_ssl:
        client: smtplib.SMTP = smtplib.SMTP_SSL(
            settings.smtp_host, settings.smtp_port, timeout=10
        )
    else:
        client = smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10)
    try:
        if not settings.smtp_use_ssl and settings.smtp_starttls:
            client.starttls()
        if settings.smtp_username and settings.smtp_password:
            client.login(settings.smtp_username, settings.smtp_password)
        client.send_message(message)
    finally:
        try:
            client.quit()
        except Exception:  # pragma: no cover - best effort close
            client.close()


def unsubscribe_headers(url: str) -> dict:
    """One-click unsubscribe hints honoured by most mail clients."""
    return {
        "List-Unsubscribe": f"<{url}>",
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    }


def html_paragraphs(paragraphs: List[str]) -> str:
    body = "".join(f"<p>{_escape(item)}</p>" for item in paragraphs)
    return f'<div style="font-family:-apple-system,Segoe UI,sans-serif;line-height:1.7">{body}</div>'


def _escape(value: str) -> str:
    return (
        value.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
    )
