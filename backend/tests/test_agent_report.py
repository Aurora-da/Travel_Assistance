from __future__ import annotations

from datetime import datetime, timedelta, timezone

from app.services.agent_report import (
    baseline_snapshot,
    classify_failure,
    compare_summaries,
    duration_bucket,
    evaluate_reliability,
    percentile,
    summarize_agent_runs,
)
from app.services.chat_service import _elapsed_ms


def test_summarize_agent_runs_empty() -> None:
    summary = summarize_agent_runs([])

    assert summary["total"] == 0
    assert summary["success_rate"] == 0.0
    assert summary["average_latency_ms"] is None
    assert summary["p95_latency_ms"] is None
    assert summary["total_tokens"] == 0
    assert summary["failure_category_counts"] == {}
    assert summary["failure_samples"] == []


def test_summarize_agent_runs_aggregates_status_latency_and_failures() -> None:
    records = [
        {
            "destination": "成都",
            "days": 4,
            "kind": "generate",
            "model": "deepseek-v4-flash",
            "status": "completed",
            "tool_calls": {"items": [{"name": "amap_poi_search"}] * 3, "rounds": 2},
            "prompt_tokens": 100,
            "completion_tokens": 200,
            "latency_ms": 30_000,
            "error": None,
            "created_at": "2026-11-23T10:00:00+08:00",
        },
        {
            "destination": "九寨沟",
            "days": 7,
            "kind": "generate",
            "model": "deepseek-v4-flash",
            "status": "failed",
            "tool_calls": {"items": [], "rounds": 6},
            "prompt_tokens": 50,
            "completion_tokens": 10,
            "latency_ms": 95_000,
            "error": "行程规划超时，请稍后重试。",
            "created_at": "2026-11-24T10:00:00+08:00",
        },
        {
            "destination": "杭州",
            "days": 3,
            "kind": "edit",
            "model": "deepseek-v4-flash",
            "status": "failed",
            "tool_calls": {"items": [], "rounds": 1},
            "prompt_tokens": 0,
            "completion_tokens": 0,
            "latency_ms": 60_000,
            "error": "行程未通过校验，请重试",
            "created_at": "2026-11-22T10:00:00+08:00",
        },
        {
            "destination": "西安",
            "days": 5,
            "kind": "chat",
            "model": "deepseek-v4-flash",
            "status": "running",
            "tool_calls": None,
            "prompt_tokens": 0,
            "completion_tokens": 0,
            "latency_ms": 0,
            "error": None,
            "created_at": "2026-11-24T11:00:00+08:00",
        },
    ]

    summary = summarize_agent_runs(records)

    assert summary["total"] == 4
    assert summary["completed_count"] == 1
    assert summary["failed_count"] == 2
    assert summary["running_count"] == 1
    assert summary["success_rate"] == 0.25
    assert summary["average_latency_ms"] == 61_667
    assert summary["p95_latency_ms"] == 95_000
    assert summary["latency_by_duration"]["2-3"] == {
        "samples": 1,
        "average_latency_ms": 60_000,
        "p95_latency_ms": 60_000,
    }
    assert summary["latency_by_duration"]["4-5"] == {
        "samples": 1,
        "average_latency_ms": 30_000,
        "p95_latency_ms": 30_000,
    }
    assert summary["latency_by_duration"]["6-7"] == {
        "samples": 1,
        "average_latency_ms": 95_000,
        "p95_latency_ms": 95_000,
    }
    assert summary["latency_by_duration"]["unknown"]["samples"] == 0
    assert summary["slow_run_count"] == 2
    assert summary["total_tokens"] == 360
    assert summary["average_tokens"] == 90
    assert summary["average_tool_calls"] == 0.75
    assert summary["kind_counts"] == {"generate": 2, "edit": 1, "chat": 1}
    assert summary["failure_category_counts"] == {"timeout": 1, "validation": 1}
    assert [sample["destination"] for sample in summary["failure_samples"]] == ["九寨沟", "杭州"]
    assert summary["failure_samples"][0]["error"].startswith("行程规划超时")


def test_summarize_agent_runs_limits_failure_samples_to_newest() -> None:
    records = [
        {
            "destination": f"目的地{index}",
            "kind": "generate",
            "model": "m",
            "status": "failed",
            "tool_calls": None,
            "prompt_tokens": 0,
            "completion_tokens": 0,
            "latency_ms": 1000,
            "error": "其他错误",
            "created_at": f"2026-11-{20 + index:02d}T10:00:00+08:00",
        }
        for index in range(3)
    ]

    summary = summarize_agent_runs(records, failure_limit=1)

    assert summary["failure_samples"][0]["destination"] == "目的地2"
    assert len(summary["failure_samples"]) == 1


def test_classify_failure_and_percentile() -> None:
    assert classify_failure(None) == "unknown"
    assert classify_failure("  ") == "unknown"
    assert classify_failure("行程规划超时，请稍后重试。") == "timeout"
    assert classify_failure("模型调用失败（400）: invalid schema") == "model"
    assert classify_failure("高德工具调用失败") == "tool"
    assert classify_failure("请求过于频繁 429") == "rate_limit"
    assert classify_failure("奇怪的问题") == "other"

    assert percentile([], 95) is None
    assert percentile([1000, 5000, 9000], 95) == 9000
    assert percentile([1000, 5000, 9000, 20000], 50) == 5000


def test_elapsed_ms_handles_naive_aware_and_future_timestamps() -> None:
    now = datetime.now(timezone.utc)
    assert 1_800 <= _elapsed_ms(now - timedelta(seconds=2)) <= 5_000
    assert 1_800 <= _elapsed_ms((now - timedelta(seconds=2)).replace(tzinfo=None)) <= 5_000
    assert _elapsed_ms(now + timedelta(seconds=30)) == 0


def test_summarize_counts_first_pass_validation_from_tool_history() -> None:
    records = [
        {
            "status": "completed",
            "tool_calls": {
                "items": [
                    {"name": "search_poi", "status": "completed"},
                    {"name": "submit_itinerary", "status": "completed"},
                ]
            },
        },
        {
            "status": "completed",
            "tool_calls": {
                "items": [
                    {"name": "submit_itinerary", "status": "invalid"},
                    {"name": "submit_itinerary", "status": "completed"},
                ]
            },
        },
        {
            "status": "completed",
            "tool_calls": None,
        },
        {"status": "failed", "tool_calls": {"items": []}},
    ]

    summary = summarize_agent_runs(records)

    assert summary["validation_first_pass_count"] == 1
    assert summary["validation_sample_count"] == 2
    assert summary["validation_pass_rate"] == 0.5


def test_evaluate_reliability_passes_only_when_all_targets_are_met() -> None:
    gate = evaluate_reliability(
        {
            "total": 20,
            "success_rate": 0.95,
            "p95_latency_ms": 60_000,
            "validation_pass_rate": 0.8,
        }
    )

    assert gate["status"] == "pass"
    assert all(check["passed"] for check in gate["checks"])


def test_evaluate_reliability_reports_failed_and_insufficient_samples() -> None:
    failed = evaluate_reliability(
        {
            "total": 4,
            "success_rate": 0.5,
            "p95_latency_ms": 120_000,
            "validation_pass_rate": 0.25,
        }
    )
    assert failed["status"] == "fail"
    assert [check["key"] for check in failed["checks"] if not check["passed"]] == [
        "success_rate",
        "p95_latency_ms",
        "validation_pass_rate",
    ]

    insufficient = evaluate_reliability(
        {"total": 0, "success_rate": 0.0, "p95_latency_ms": None, "validation_pass_rate": None}
    )
    assert insufficient["status"] == "insufficient_data"


def test_baseline_snapshot_and_comparison_are_stable() -> None:
    baseline = {
        "generated_at": "2026-11-24T00:00:00+00:00",
        "summary": {
            "total": 10,
            "success_rate": 0.6,
            "p95_latency_ms": 120_000,
            "validation_pass_rate": 0.5,
            "failure_category_counts": {"timeout": 3, "model": 1},
            "failure_samples": [{"error": "should not be saved"}],
        },
    }
    current = {
        "total": 20,
        "success_rate": 0.9,
        "p95_latency_ms": 80_000,
        "validation_pass_rate": 0.85,
        "failure_category_counts": {"timeout": 1, "validation": 2},
    }

    snapshot = baseline_snapshot(baseline["summary"])
    assert "failure_samples" not in snapshot
    assert snapshot["success_rate"] == 0.6

    comparison = compare_summaries(current, baseline)
    assert comparison["baseline_generated_at"] == "2026-11-24T00:00:00+00:00"
    assert comparison["delta"]["success_rate"] == 0.3
    assert comparison["delta"]["p95_latency_ms"] == -40_000
    assert comparison["failure_category_delta"] == {
        "model": -1,
        "timeout": -2,
        "validation": 2,
    }

def test_duration_bucket_groups_trip_lengths():
    assert duration_bucket(2) == "2-3"
    assert duration_bucket("3") == "2-3"
    assert duration_bucket(4) == "4-5"
    assert duration_bucket(5) == "4-5"
    assert duration_bucket(6) == "6-7"
    assert duration_bucket(7) == "6-7"
    assert duration_bucket(None) == "unknown"
    assert duration_bucket("bad") == "unknown"


def test_reliability_gate_enforces_trip_length_p95_when_samples_exist():
    base = {
        "total": 10,
        "success_rate": 0.96,
        "p95_latency_ms": 60_000,
        "validation_pass_rate": 0.85,
    }
    slow_short = evaluate_reliability(
        {
            **base,
            "latency_by_duration": {"4-5": {"samples": 3, "p95_latency_ms": 75_000}},
        }
    )
    assert slow_short["status"] == "fail"
    assert [check["key"] for check in slow_short["checks"] if not check["passed"]] == ["p95_latency_ms_4-5"]

    fast_short = evaluate_reliability(
        {
            **base,
            "latency_by_duration": {"4-5": {"samples": 3, "p95_latency_ms": 55_000}},
        }
    )
    assert fast_short["status"] == "pass"

    not_enough_samples = evaluate_reliability(
        {
            **base,
            "latency_by_duration": {"4-5": {"samples": 2, "p95_latency_ms": 75_000}},
        }
    )
    assert not_enough_samples["status"] == "pass"
    assert all(not check["key"].startswith("p95_latency_ms_") for check in not_enough_samples["checks"])
