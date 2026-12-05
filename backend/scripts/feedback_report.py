"""Print an internal feedback quality report.

Usage (from the repository root, after creating some feedback):
    python backend/scripts/feedback_report.py
    python backend/scripts/feedback_report.py --days 7 --format text
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from sqlalchemy import select

from app.core.db import SessionLocal
from app.models import Trip, TripFeedback
from app.services.reports.feedback_report import summarize_feedback

REASON_LABELS = {
    "too_busy": "太赶",
    "too_empty": "太空",
    "bad_poi": "地点不合适",
    "route": "路线不顺",
    "budget": "预算偏高",
    "food_hotel": "餐饮或住宿",
    "weather": "天气不适配",
    "other": "其他",
}


def load_records(days: int) -> list[dict]:
    cutoff = datetime.now(timezone.utc) - timedelta(days=max(1, days))
    db = SessionLocal()
    try:
        rows = db.execute(
            select(TripFeedback, Trip)
            .join(Trip, TripFeedback.trip_id == Trip.id)
            .where(TripFeedback.created_at >= cutoff)
            .order_by(TripFeedback.created_at.desc())
        ).all()
        return [
            {
                "destination": (trip.intake or {}).get("destination"),
                "rating": feedback.rating,
                "day_index": feedback.day_index,
                "reasons": list(feedback.reasons or []),
                "comment": feedback.comment,
                "itinerary_version": feedback.itinerary_version,
                "created_at": feedback.created_at.isoformat() if feedback.created_at else None,
            }
            for feedback, trip in rows
        ]
    finally:
        db.close()


def render_text(summary: dict, days: int) -> str:
    lines = [f"反馈质量报告（最近 {days} 天）", f"样本：{summary['total']} 条"]
    average = summary["average_rating"]
    lines.append(f"平均评分：{average if average is not None else '-'} / 5")
    lines.append(
        f"低分（≤3 星）：{summary['low_rating_count']} 条"
        f"（{summary['low_rating_ratio'] * 100:.0f}%）"
    )
    distribution = summary["rating_distribution"]
    lines.append("评分分布：" + " | ".join(f"{star}★ {distribution[star]}" for star in distribution))
    lines.append(f"指定问题日期：{summary['day_specific_count']} 条；附带备注：{summary['comment_count']} 条")

    if summary["reason_counts"]:
        reasons = "；".join(
            f"{REASON_LABELS.get(reason, reason)} {count}"
            for reason, count in summary["reason_counts"].items()
        )
        lines.append(f"主要问题：{reasons}")
    if summary["destination_counts"]:
        destinations = "；".join(
            f"{name} {count}" for name, count in summary["destination_counts"].items()
        )
        lines.append(f"目的地分布：{destinations}")

    if summary["low_rating_samples"]:
        lines.append("")
        lines.append("低分样本：")
        for sample in summary["low_rating_samples"]:
            day = f"D{sample['day_index']} " if sample["day_index"] else ""
            reasons = "、".join(
                REASON_LABELS.get(reason, reason) for reason in sample["reasons"]
            ) or "未选择原因"
            created = str(sample["created_at"] or "")[:10]
            lines.append(
                f"- {sample['destination']} {sample['rating']}★ {day}[{reasons}] {created}"
            )
            if sample["comment"]:
                comment = sample["comment"]
                lines.append(f"  {comment[:80]}{'…' if len(comment) > 80 else ''}")
    else:
        lines.append("")
        lines.append("暂无低分样本。")
    return "\n".join(lines)


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        # Windows PowerShell may default to GBK, which garbles Chinese output.
        sys.stdout.reconfigure(encoding="utf-8")

    parser = argparse.ArgumentParser(description="汇总内测行程反馈")
    parser.add_argument("--days", type=int, default=30, help="统计最近多少天，默认 30")
    parser.add_argument("--limit", type=int, default=10, help="低分样本最多展示条数")
    parser.add_argument("--format", choices=("text", "json"), default="text")
    args = parser.parse_args()

    records = load_records(args.days)
    summary = summarize_feedback(records, low_rating_limit=args.limit)
    summary["window_days"] = args.days
    summary["generated_at"] = datetime.now(timezone.utc).isoformat()

    if args.format == "json":
        print(json.dumps(summary, ensure_ascii=False, indent=2))
    else:
        print(render_text(summary, args.days))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
