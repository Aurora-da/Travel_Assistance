"""输出内部 Agent 可靠性报告。

用法（在仓库根目录执行）：
    python backend/scripts/agent_report.py
    python backend/scripts/agent_report.py --days 7 --limit 5
    python backend/scripts/agent_report.py --save-baseline docs/agent-baseline.json
    python backend/scripts/agent_report.py --baseline docs/agent-baseline.json --gate
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.core.db import SessionLocal
from app.services.reports.agent_report import (
    baseline_snapshot,
    compare_summaries,
    evaluate_reliability,
    load_agent_run_records,
    summarize_agent_runs,
)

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
    """读取最近若干天的 Agent 运行记录，并转换为报告所需的字典列表。"""
    db = SessionLocal()
    try:
        return load_agent_run_records(db, days)
    finally:
        db.close()


def _seconds(value: int | None) -> str:
    """把毫秒数格式化为秒数文本；空值显示为短横线。"""
    return "-" if value is None else f"{value / 1000:.1f}s"


def _percent(value: float | None) -> str:
    """把比例格式化为百分比文本；空值显示为短横线。"""
    return "-" if value is None else f"{value * 100:.1f}%"


def _gate_text(gate: dict) -> str:
    """把可靠性门禁状态转换为报告中的简短文字。"""
    if gate["status"] == "insufficient_data":
        return "样本不足，暂无法判定"
    if gate["status"] == "pass":
        return "通过"
    failed = "；".join(
        f"{check['label']} {check['actual']} / 目标 {check['target']}"
        for check in gate["checks"]
        if not check["passed"]
    )
    return f"未达标（{failed}）"


def render_text(summary: dict, days: int, slow_ms: int) -> str:
    """生成可读的纯文本 Agent 可靠性报告。"""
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
    buckets = summary.get("latency_by_duration") or {}
    bucket_parts = [
        f"{key} 天 {_seconds(stats.get('p95_latency_ms'))}（{stats.get('samples', 0)} 次）"
        for key, stats in buckets.items()
        if stats.get("samples")
    ]
    if bucket_parts:
        lines.append("分档 p95：" + "；".join(bucket_parts))
    lines.append(
        f"Token：合计 {summary['total_tokens']}，平均 {summary['average_tokens']}/次；"
        f"平均工具调用 {summary['average_tool_calls']} 次"
    )
    lines.append(
        "校验一次通过率："
        f"{_percent(summary.get('validation_pass_rate'))}"
        f"（样本 {summary.get('validation_sample_count', 0)} 次）"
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

    gate = summary.get("gate")
    if gate:
        lines.append("发布门禁：" + _gate_text(gate))

    comparison = summary.get("baseline_comparison")
    if comparison:
        delta = comparison.get("delta") or {}
        parts = []
        if "success_rate" in delta:
            parts.append(f"成功率 {delta['success_rate'] * 100:+.1f}pp")
        if "p95_latency_ms" in delta:
            parts.append(f"p95 {delta['p95_latency_ms'] / 1000:+.1f}s")
        if "validation_pass_rate" in delta:
            parts.append(f"校验通过率 {delta['validation_pass_rate'] * 100:+.1f}pp")
        if parts:
            lines.append("基线对比：" + "；".join(parts))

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
    """解析命令行参数，加载数据、生成报告，并按需保存基线或执行门禁检查。"""
    if hasattr(sys.stdout, "reconfigure"):
        # Windows PowerShell 可能默认使用 GBK，导致中文输出乱码。
        sys.stdout.reconfigure(encoding="utf-8")

    parser = argparse.ArgumentParser(description="汇总内测 Agent 运行质量")
    parser.add_argument("--days", type=int, default=30, help="统计最近多少天，默认 30")
    parser.add_argument("--limit", type=int, default=10, help="失败样本最多展示条数")
    parser.add_argument("--slow-ms", type=int, default=60_000, help="慢运行阈值（毫秒），默认 60000")
    parser.add_argument("--format", choices=("text", "json"), default="text")
    parser.add_argument("--baseline", help="与之前保存的基线 JSON 对比")
    parser.add_argument("--save-baseline", help="把本次汇总保存为基线 JSON")
    parser.add_argument("--gate", action="store_true", help="未达到内测目标时返回非零退出码")
    parser.add_argument("--target-success-rate", type=float, default=0.95)
    parser.add_argument("--target-validation-rate", type=float, default=0.80)
    parser.add_argument("--target-p95-ms", type=int, default=90_000)
    parser.add_argument("--min-runs", type=int, default=1)
    parser.add_argument("--min-bucket-samples", type=int, default=3, help="分档 p95 至少多少样本才纳入门禁")
    args = parser.parse_args()

    records = load_records(args.days)
    summary = summarize_agent_runs(records, slow_latency_ms=args.slow_ms, failure_limit=args.limit)
    summary["window_days"] = args.days
    summary["slow_latency_ms"] = args.slow_ms
    summary["generated_at"] = datetime.now(timezone.utc).isoformat()
    summary["gate"] = evaluate_reliability(
        summary,
        target_success_rate=args.target_success_rate,
        target_validation_pass_rate=args.target_validation_rate,
        target_p95_latency_ms=args.target_p95_ms,
        min_bucket_samples=args.min_bucket_samples,
        min_runs=args.min_runs,
    )

    if args.baseline:
        baseline_path = Path(args.baseline)
        baseline = json.loads(baseline_path.read_text(encoding="utf-8"))
        summary["baseline_comparison"] = compare_summaries(summary, baseline)

    if args.save_baseline:
        target = Path(args.save_baseline)
        target.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "version": 1,
            "generated_at": summary["generated_at"],
            "window_days": args.days,
            "summary": baseline_snapshot(summary),
        }
        target.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        summary["baseline_saved_to"] = str(target)

    if args.format == "json":
        print(json.dumps(summary, ensure_ascii=False, indent=2))
    else:
        print(render_text(summary, args.days, args.slow_ms))

    if args.gate and summary["gate"]["status"] != "pass":
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())