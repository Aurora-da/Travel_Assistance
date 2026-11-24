"""Aggregate agent run telemetry for internal reliability review."""

from __future__ import annotations

import math
from collections import Counter
from typing import Any, Iterable, Mapping

DEFAULT_SLOW_LATENCY_MS = 60_000
ERROR_SAMPLE_LIMIT = 200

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


def summarize_agent_runs(
    records: Iterable[Mapping[str, Any]],
    *,
    slow_latency_ms: int = DEFAULT_SLOW_LATENCY_MS,
    failure_limit: int = 10,
) -> dict[str, Any]:
    """Return deterministic aggregate stats for agent run rows.

    Records are plain mappings so the CLI, tests, and a future dashboard can
    share the same aggregation logic without depending on ORM objects.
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
        payload = row.get("tool_calls") or {}
        items = payload.get("items") if isinstance(payload, Mapping) else None
        tool_call_counts.append(len(items) if isinstance(items, list) else 0)

    failure_rows = [row for row in rows if str(row.get("status")) == "failed"]
    failure_rows.sort(key=lambda row: str(row.get("created_at") or ""), reverse=True)
    failure_categories = Counter(classify_failure(row.get("error")) for row in failure_rows)

    return {
        "total": len(rows),
        "completed_count": completed,
        "failed_count": failed,
        "running_count": running,
        "success_rate": round(completed / len(rows), 3) if rows else 0.0,
        "average_latency_ms": round(sum(latencies) / len(latencies)) if latencies else None,
        "p95_latency_ms": percentile(latencies, 95),
        "slow_run_count": sum(1 for value in latencies if value >= slow_latency_ms),
        "total_tokens": sum(token_counts),
        "average_tokens": round(sum(token_counts) / len(token_counts)) if rows else 0,
        "average_tool_calls": round(sum(tool_call_counts) / len(tool_call_counts), 2) if rows else 0.0,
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
