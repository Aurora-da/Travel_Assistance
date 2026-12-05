r"""Run one reminder scan.

Usage (from the repository root):

    .\.venv\Scripts\python.exe -m scripts.run_reminders --dry-run
    .\.venv\Scripts\python.exe -m scripts.run_reminders --now 2026-12-01T07:30:00+08:00

This doubles as the manual fallback when the in-process scheduler is disabled,
and as the diagnostic entry point for "why did nobody get an email?".
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import get_settings  # noqa: E402
from app.core.db import SessionLocal, init_db  # noqa: E402
from app.services.notifications.reminders import run_due_reminders  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description="发送到期的行程提醒邮件")
    parser.add_argument("--dry-run", action="store_true", help="只统计到期数量，不发邮件")
    parser.add_argument(
        "--now",
        default=None,
        help="模拟当前时间，ISO 8601（例如 2026-12-01T07:30:00+08:00）",
    )
    args = parser.parse_args()

    now = datetime.fromisoformat(args.now) if args.now else None
    init_db()
    with SessionLocal() as session:
        summary = run_due_reminders(session, get_settings(), now=now, dry_run=args.dry_run)
    print(json.dumps(summary.as_dict(), ensure_ascii=False, indent=2))
    return 0 if summary.failed == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
