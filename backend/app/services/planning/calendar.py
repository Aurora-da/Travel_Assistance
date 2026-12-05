from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone

from app.schemas import ItineraryPlan, PlanItem

SHANGHAI = timezone(timedelta(hours=8), name="Asia/Shanghai")
LINE_OCTET_LIMIT = 75


class CalendarExportError(RuntimeError):
    """Raised when an itinerary cannot be rendered as an iCalendar file."""


def _escape_text(value: str) -> str:
    """Escape text per RFC 5545 section 3.3.11."""
    return (
        value.replace("\\", "\\\\")
        .replace(";", "\\;")
        .replace(",", "\\,")
        .replace("\r\n", "\\n")
        .replace("\n", "\\n")
        .replace("\r", "\\n")
    )


def _fold(line: str) -> list[str]:
    """Fold a content line to at most 75 UTF-8 octets (RFC 5545 section 3.1)."""
    chunks: list[str] = []
    current = ""
    current_bytes = 0
    limit = LINE_OCTET_LIMIT
    for char in line:
        size = len(char.encode("utf-8"))
        if current_bytes + size > limit:
            chunks.append(current)
            current = ""
            current_bytes = 0
            limit = LINE_OCTET_LIMIT - 1  # continuation lines start with a space
        current += char
        current_bytes += size
    chunks.append(current)
    return [chunks[0], *(f" {chunk}" for chunk in chunks[1:])]


def _utc_bounds(day_date: str, start_time: str, end_time: str) -> tuple[datetime, datetime]:
    try:
        base = date.fromisoformat(day_date)
        start_at = datetime.combine(base, time.fromisoformat(start_time), tzinfo=SHANGHAI)
        end_at = datetime.combine(base, time.fromisoformat(end_time), tzinfo=SHANGHAI)
    except ValueError as exc:
        raise CalendarExportError(f"行程时间无法解析：{day_date} {start_time}-{end_time}") from exc
    if end_at <= start_at:
        end_at += timedelta(days=1)
    return start_at.astimezone(timezone.utc), end_at.astimezone(timezone.utc)


def _location(item: PlanItem) -> str:
    if item.poi is None:
        return ""
    return " ".join(part for part in (item.poi.name, item.poi.address) if part)


def _description(theme: str, item: PlanItem) -> str:
    parts = [f"当日主题：{theme}"] if theme else []
    parts.extend(item.tips)
    if item.navigation_url:
        parts.append(f"导航：{item.navigation_url}")
    return "\n".join(parts)


def render_itinerary_ics(trip_id: str, plan: ItineraryPlan, *, now: datetime | None = None) -> str:
    """Render a shared itinerary as an RFC 5545 calendar with one event per plan item."""
    stamp = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Suixing Travel Assistant//CN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        f"X-WR-CALNAME:{_escape_text(plan.title)}",
        "X-WR-TIMEZONE:Asia/Shanghai",
    ]
    for day in plan.days:
        for item in day.items:
            start_at, end_at = _utc_bounds(day.date, item.start_time, item.end_time)
            lines.extend(
                [
                    "BEGIN:VEVENT",
                    f"UID:{trip_id}-{item.id}@suixing-travel",
                    f"DTSTAMP:{stamp:%Y%m%dT%H%M%SZ}",
                    f"DTSTART:{start_at:%Y%m%dT%H%M%SZ}",
                    f"DTEND:{end_at:%Y%m%dT%H%M%SZ}",
                    f"SUMMARY:{_escape_text(item.title)}",
                ]
            )
            location = _location(item)
            if location:
                lines.append(f"LOCATION:{_escape_text(location)}")
            description = _description(day.theme, item)
            if description:
                lines.append(f"DESCRIPTION:{_escape_text(description)}")
            if item.navigation_url:
                lines.append(f"URL:{item.navigation_url}")
            lines.append("END:VEVENT")
    lines.append("END:VCALENDAR")

    folded = [segment for line in lines for segment in _fold(line)]
    return "\r\n".join(folded) + "\r\n"
