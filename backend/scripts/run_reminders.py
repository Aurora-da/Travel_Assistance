r"""执行一次提醒扫描。

用法（在仓库根目录执行）：

    .\.venv\Scripts\python.exe -m scripts.run_reminders --dry-run
    .\.venv\Scripts\python.exe -m scripts.run_reminders --now 2026-12-01T07:30:00+08:00

当进程内调度器被禁用时，此脚本也可作为手动兜底入口，并用于诊断“为什么没有人收到邮件？”。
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
    """解析命令行参数并执行一次提醒扫描，输出发送结果摘要。"""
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
