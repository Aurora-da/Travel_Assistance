"""Print an internal agent reliability report.

Usage (from the repository root):
    python backend/scripts/agent_report.py
    python backend/scripts/agent_report.py --days 7 --limit 5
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

from app.db import SessionLocal
from app.models import AgentRun, Trip
from app.services.agent_report import summarize_agent_runs

CATEGORY_LABELS = {
    "timeout": "超时",
    "validation": "校验失败",
    "rate_limit": "限流",
    "tool": "工具失败",
    "model": "模型失败",
    "other": "其他",
    "unknown": "无错误信息",
}


def load_records(days: int) -> list[dict]:
    cutoff = datetime.now(timezone.utc) - timedelta(days=max(1, days))
    db = SessionLocal()
    try:
        rows = db.execute(
            select(AgentRun, Trip)
            .join(Trip, AgentRun.trip_id == Trip.id)
            .where(AgentRun.created_at >= cutoff)
            .order_by(AgentRun.created_at.desc())
        ).all()
        return [
            {
                "destination": (trip.intake or {}).get("destination"),
                "kind": run.kind,
                "model": run.model,
                "status": run.status,
                "tool_calls": run.tool_calls,
                "prompt_tokens": run.prompt_tokens,
                "completion_tokens": run.completion_tokens,
                "latency_ms": run.latency_ms,
                "error": run.error,
                "created_at": run.created_at.isoformat() if run.created_at else None,
            }
            for run, trip in rows
        ]
    finally:
        db.close()


def _seconds(value: int | None) -> str:
    return "-" if value is None else f"{value / 1000:.1f}s"


def render_text(summary: dict, days: int, slow_ms: int) -> str:
    lines = [f"Agent 运行报告（最近 {days} 天）", f"运行次数：{summary['total']}"]
    lines.append(
        f"完成 / 失败 / 进行中：{summary['completed_count']} / "
        f"{summary['failed_count']} / {summary['running_count']}"
        f"（完成率 {summary['success_rate'] * 100:.1f}%）"
    )
    lines.append(
        f"平均耗时：{_seconds(summary['average_latency_ms'])}；"
        f"p95：{_seconds(summary['p95_latency_ms'])}；"
        f"慢运行（≥{slow_ms / 1000:.0f}s）：{summary['slow_run_count']} 次"
    )
    lines.append(
        f"Token：合计 {summary['total_tokens']}，平均 {summary['average_tokens']}/次；"
        f"平均工具调用 {summary['average_tool_calls']} 次"
    )
    if summary["kind_counts"]:
        lines.append("任务类型：" + "；".join(f"{key} {value}" for key, value in summary["kind_counts"].items()))
    if summary["model_counts"]:
        lines.append("模型分布：" + "；".join(f"{key} {value}" for key, value in summary["model_counts"].items()))
    if summary["failure_category_counts"]:
        failures = "；".join(
            f"{CATEGORY_LABELS.get(key, key)} {value}"
            for key, value in summary["failure_category_counts"].items()
        )
        lines.append(f"失败分类：{failures}")

    if summary["failure_samples"]:
        lines.append("")
        lines.append("失败样本：")
        for sample in summary["failure_samples"]:
            created = str(sample["created_at"] or "")[:16].replace("T", " ")
            error = sample["error"] or "无错误信息"
            lines.append(
                f"- {sample['destination']} [{sample['kind']}/{sample['model']}] "
                f"{_seconds(sample['latency_ms'])} {created}"
            )
            lines.append(f"  {error[:120]}{'…' if len(error) > 120 else ''}")
    else:
        lines.append("")
        lines.append("暂无失败样本。")
    return "\n".join(lines)


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        # Windows PowerShell may default to GBK, which garbles Chinese output.
        sys.stdout.reconfigure(encoding="utf-8")

    parser = argparse.ArgumentParser(description="汇总内测 Agent 运行质量")
    parser.add_argument("--days", type=int, default=30, help="统计最近多少天，默认 30")
    parser.add_argument("--limit", type=int, default=10, help="失败样本最多展示条数")
    parser.add_argument("--slow-ms", type=int, default=60_000, help="慢运行阈值（毫秒），默认 60000")
    parser.add_argument("--format", choices=("text", "json"), default="text")
    args = parser.parse_args()

    records = load_records(args.days)
    summary = summarize_agent_runs(records, slow_latency_ms=args.slow_ms, failure_limit=args.limit)
    summary["window_days"] = args.days
    summary["slow_latency_ms"] = args.slow_ms
    summary["generated_at"] = datetime.now(timezone.utc).isoformat()

    if args.format == "json":
        print(json.dumps(summary, ensure_ascii=False, indent=2))
    else:
        print(render_text(summary, args.days, args.slow_ms))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
