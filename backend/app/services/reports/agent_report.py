"""Aggregate agent run telemetry for internal reliability review."""

from __future__ import annotations

import math
from collections import Counter
from datetime import datetime, timedelta, timezone
from typing import Any, Iterable, Mapping

from sqlalchemy import select
from sqlalchemy.orm import Session as OrmSession

from app.models import AgentRun, Trip

DEFAULT_SLOW_LATENCY_MS = 60_000
ERROR_SAMPLE_LIMIT = 200

# Internal beta targets from docs/产品设计文档.md.
DEFAULT_TARGET_SUCCESS_RATE = 0.95
DEFAULT_TARGET_VALIDATION_PASS_RATE = 0.80
DEFAULT_TARGET_P95_LATENCY_MS = 90_000

_FAILURE_RULES: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("timeout", ("timeout", "timed out", "超时")),
    ("validation", ("校验", "validation", "invalid itinerary", "未通过")),
    ("rate_limit", ("rate limit", "too many requests", "429", "限流")),
    ("tool", ("工具", "tool", "amap", "tavily")),
    ("model", ("模型", "model", "deepseek", "openai", "schema")),
)


def classify_failure(error: str | None) -> str:
    """Map a free-text failure message to a stable category."""
    text = (error or "").strip().lower()
    if not text:
        return "unknown"
    for category, keywords in _FAILURE_RULES:
        if any(keyword in text for keyword in keywords):
            return category
    return "other"


def percentile(values: Iterable[float], pct: float) -> int | None:
    """Nearest-rank percentile; returns None for an empty sample."""
    ordered = sorted(int(value) for value in values)
    if not ordered:
        return None
    rank = max(1, math.ceil(pct / 100 * len(ordered)))
    return ordered[min(rank, len(ordered)) - 1]


DURATION_BUCKETS = ("2-3", "4-5", "6-7", "unknown")
SHORT_TRIP_P95_TARGET_MS = 60_000
LONG_TRIP_P95_TARGET_MS = 90_000


def duration_bucket(days: Any) -> str:
    """Group runs by trip length so p95 can be compared against stage targets."""
    try:
        value = int(days)
    except (TypeError, ValueError):
        return "unknown"
    if value <= 3:
        return "2-3"
    if value <= 5:
        return "4-5"
    if value <= 7:
        return "6-7"
    return "unknown"


def _tool_items(row: Mapping[str, Any]) -> list[Any] | None:
    payload = row.get("tool_calls")
    if not isinstance(payload, Mapping):
        return None
    items = payload.get("items")
    return items if isinstance(items, list) else None


def _validation_stats(rows: list[dict[str, Any]]) -> tuple[int, int]:
    """Count completed runs whose first submit_itinerary passed validation.

    Older runs have no tool_calls payload, so they are excluded from the
    denominator instead of being silently treated as first-pass successes.
    """
    samples = 0
    first_pass = 0
    for row in rows:
        if str(row.get("status")) != "completed":
            continue
        items = _tool_items(row)
        if items is None:
            continue
        samples += 1
        invalid = any(
            isinstance(item, Mapping)
            and item.get("name") == "submit_itinerary"
            and item.get("status") == "invalid"
            for item in items
        )
        if not invalid:
            first_pass += 1
    return first_pass, samples


def summarize_agent_runs(
    records: Iterable[Mapping[str, Any]],
    *,
    slow_latency_ms: int = DEFAULT_SLOW_LATENCY_MS,
    failure_limit: int = 10,
) -> dict[str, Any]:
    """Return deterministic aggregate stats for agent run rows.

    Records are plain mappings so the CLI, tests, and the internal report API
    can share the same aggregation logic without depending on ORM objects.
    """
    rows = [dict(record) for record in records]
    status_counts = Counter(str(row.get("status") or "unknown") for row in rows)
    completed = status_counts.get("completed", 0)
    failed = status_counts.get("failed", 0)
    running = status_counts.get("running", 0)

    latencies = [int(row["latency_ms"]) for row in rows if int(row.get("latency_ms") or 0) > 0]
    token_counts = [
        int(row.get("prompt_tokens") or 0) + int(row.get("completion_tokens") or 0) for row in rows
    ]
    tool_call_counts = []
    for row in rows:
        items = _tool_items(row)
        tool_call_counts.append(len(items) if items is not None else 0)

    latency_by_duration: dict[str, dict[str, Any]] = {}
    for bucket in DURATION_BUCKETS:
        values = [
            int(row["latency_ms"])
            for row in rows
            if duration_bucket(row.get("days")) == bucket and int(row.get("latency_ms") or 0) > 0
        ]
        latency_by_duration[bucket] = {
            "samples": len(values),
            "average_latency_ms": round(sum(values) / len(values)) if values else None,
            "p95_latency_ms": percentile(values, 95),
        }

    failure_rows = [row for row in rows if str(row.get("status")) == "failed"]
    failure_rows.sort(key=lambda row: str(row.get("created_at") or ""), reverse=True)
    failure_categories = Counter(classify_failure(row.get("error")) for row in failure_rows)
    first_pass, validation_samples = _validation_stats(rows)

    return {
        "total": len(rows),
        "completed_count": completed,
        "failed_count": failed,
        "running_count": running,
        "success_rate": round(completed / len(rows), 3) if rows else 0.0,
        "average_latency_ms": round(sum(latencies) / len(latencies)) if latencies else None,
        "p95_latency_ms": percentile(latencies, 95),
        "latency_by_duration": latency_by_duration,
        "slow_run_count": sum(1 for value in latencies if value >= slow_latency_ms),
        "total_tokens": sum(token_counts),
        "average_tokens": round(sum(token_counts) / len(token_counts)) if rows else 0,
        "average_tool_calls": round(sum(tool_call_counts) / len(tool_call_counts), 2) if rows else 0.0,
        "validation_first_pass_count": first_pass,
        "validation_sample_count": validation_samples,
        "validation_pass_rate": round(first_pass / validation_samples, 3) if validation_samples else None,
        "kind_counts": dict(Counter(str(row.get("kind") or "unknown") for row in rows).most_common()),
        "model_counts": dict(Counter(str(row.get("model") or "unknown") for row in rows).most_common()),
        "failure_category_counts": dict(
            sorted(failure_categories.items(), key=lambda item: (-item[1], item[0]))
        ),
        "failure_samples": [
            {
                "destination": str(row.get("destination") or "未知"),
                "kind": str(row.get("kind") or "unknown"),
                "model": str(row.get("model") or "unknown"),
                "latency_ms": int(row.get("latency_ms") or 0),
                "error": str(row.get("error") or "").strip()[:ERROR_SAMPLE_LIMIT] or None,
                "created_at": row.get("created_at"),
            }
            for row in failure_rows[: max(0, failure_limit)]
        ],
    }


def load_agent_run_records(db: OrmSession, days: int) -> list[dict[str, Any]]:
    """Load recent agent runs with trip destination for internal reports."""
    cutoff = datetime.now(timezone.utc) - timedelta(days=max(1, days))
    rows = db.execute(
        select(AgentRun, Trip)
        .outerjoin(Trip, AgentRun.trip_id == Trip.id)
        .where(AgentRun.created_at >= cutoff)
        .order_by(AgentRun.created_at.desc())
    ).all()
    return [
        {
            "destination": (trip.intake or {}).get("destination") if trip is not None else None,
            "days": (trip.intake or {}).get("days") if trip is not None else None,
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


def evaluate_reliability(
    summary: Mapping[str, Any],
    *,
    target_success_rate: float = DEFAULT_TARGET_SUCCESS_RATE,
    target_validation_pass_rate: float = DEFAULT_TARGET_VALIDATION_PASS_RATE,
    target_p95_latency_ms: int = DEFAULT_TARGET_P95_LATENCY_MS,
    target_short_p95_latency_ms: int = SHORT_TRIP_P95_TARGET_MS,
    target_long_p95_latency_ms: int = LONG_TRIP_P95_TARGET_MS,
    min_bucket_samples: int = 3,
    min_runs: int = 1,
) -> dict[str, Any]:
    """Evaluate a run summary against the internal beta targets."""
    total = int(summary.get("total") or 0)
    success_rate = summary.get("success_rate")
    p95 = summary.get("p95_latency_ms")
    validation_rate = summary.get("validation_pass_rate")

    checks = [
        {
            "key": "success_rate",
            "label": "生成成功率",
            "actual": success_rate,
            "target": target_success_rate,
            "passed": success_rate is not None and float(success_rate) >= target_success_rate,
        },
        {
            "key": "p95_latency_ms",
            "label": "p95 耗时",
            "actual": p95,
            "target": target_p95_latency_ms,
            "passed": p95 is not None and int(p95) <= target_p95_latency_ms,
        },
        {
            "key": "validation_pass_rate",
            "label": "校验一次通过率",
            "actual": validation_rate,
            "target": target_validation_pass_rate,
            "passed": validation_rate is not None and float(validation_rate) >= target_validation_pass_rate,
        },
    ]

    bucket_targets = (
        ("2-3", "2-3 天 p95 耗时", target_short_p95_latency_ms),
        ("4-5", "4-5 天 p95 耗时", target_short_p95_latency_ms),
        ("6-7", "6-7 天 p95 耗时", target_long_p95_latency_ms),
    )
    latency_by_duration = summary.get("latency_by_duration") or {}
    for bucket, label, target in bucket_targets:
        stats = latency_by_duration.get(bucket) if isinstance(latency_by_duration, Mapping) else None
        samples = int(stats.get("samples") or 0) if isinstance(stats, Mapping) else 0
        if samples < max(1, min_bucket_samples):
            continue
        actual = stats.get("p95_latency_ms") if isinstance(stats, Mapping) else None
        checks.append(
            {
                "key": f"p95_latency_ms_{bucket}",
                "label": label,
                "actual": actual,
                "target": target,
                "samples": samples,
                "passed": actual is not None and int(actual) <= target,
            }
        )

    insufficient = total < max(1, min_runs) or p95 is None or validation_rate is None
    if insufficient:
        status = "insufficient_data"
    else:
        status = "pass" if all(check["passed"] for check in checks) else "fail"
    return {
        "status": status,
        "checks": checks,
        "targets": {
            "success_rate": target_success_rate,
            "p95_latency_ms": target_p95_latency_ms,
            "validation_pass_rate": target_validation_pass_rate,
            "min_runs": min_runs,
        },
    }


BASELINE_KEYS = (
    "total",
    "completed_count",
    "failed_count",
    "success_rate",
    "average_latency_ms",
    "p95_latency_ms",
    "latency_by_duration",
    "slow_run_count",
    "total_tokens",
    "average_tokens",
    "average_tool_calls",
    "validation_first_pass_count",
    "validation_sample_count",
    "validation_pass_rate",
    "kind_counts",
    "model_counts",
    "failure_category_counts",
)


def baseline_snapshot(summary: Mapping[str, Any]) -> dict[str, Any]:
    """Return the stable subset of a summary suitable for version control."""
    return {key: summary.get(key) for key in BASELINE_KEYS}


def compare_summaries(current: Mapping[str, Any], baseline: Mapping[str, Any]) -> dict[str, Any]:
    """Compare a current summary with a saved baseline snapshot."""
    base = baseline.get("summary") if isinstance(baseline.get("summary"), Mapping) else baseline
    assert isinstance(base, Mapping)

    delta: dict[str, float] = {}
    for key in (
        "success_rate",
        "p95_latency_ms",
        "average_latency_ms",
        "validation_pass_rate",
        "average_tokens",
        "average_tool_calls",
    ):
        left = current.get(key)
        right = base.get(key)
        if isinstance(left, (int, float)) and isinstance(right, (int, float)):
            delta[key] = round(float(left) - float(right), 3)

    current_categories = current.get("failure_category_counts") or {}
    baseline_categories = base.get("failure_category_counts") or {}
    category_delta = {
        key: int(current_categories.get(key, 0)) - int(baseline_categories.get(key, 0))
        for key in sorted(set(current_categories) | set(baseline_categories))
    }
    return {
        "baseline_generated_at": baseline.get("generated_at") or base.get("generated_at"),
        "delta": delta,
        "failure_category_delta": category_delta,
    }