from __future__ import annotations

from app.services.feedback_report import summarize_feedback


def test_summarize_feedback_empty() -> None:
    summary = summarize_feedback([])

    assert summary["total"] == 0
    assert summary["average_rating"] is None
    assert summary["rating_distribution"] == {"1": 0, "2": 0, "3": 0, "4": 0, "5": 0}
    assert summary["low_rating_count"] == 0
    assert summary["low_rating_ratio"] == 0.0
    assert summary["reason_counts"] == {}
    assert summary["low_rating_samples"] == []


def test_summarize_feedback_aggregates_ratings_reasons_and_samples() -> None:
    records = [
        {
            "destination": "成都",
            "rating": 2,
            "day_index": 2,
            "reasons": ["too_busy", "route"],
            "comment": "第二天太累",
            "itinerary_version": 3,
            "created_at": "2026-11-23T10:00:00+08:00",
        },
        {
            "destination": "成都",
            "rating": 5,
            "day_index": None,
            "reasons": [],
            "comment": None,
            "itinerary_version": 2,
            "created_at": "2026-11-22T10:00:00+08:00",
        },
        {
            "destination": "杭州",
            "rating": 3,
            "day_index": 1,
            "reasons": ["too_busy"],
            "comment": "上午有点赶",
            "itinerary_version": 4,
            "created_at": "2026-11-21T10:00:00+08:00",
        },
        {
            "destination": "杭州",
            "rating": 4,
            "day_index": None,
            "reasons": ["budget"],
            "comment": "",
            "itinerary_version": 4,
            "created_at": "2026-11-20T10:00:00+08:00",
        },
    ]

    summary = summarize_feedback(records)

    assert summary["total"] == 4
    assert summary["average_rating"] == 3.5
    assert summary["rating_distribution"] == {"1": 0, "2": 1, "3": 1, "4": 1, "5": 1}
    assert summary["low_rating_count"] == 2
    assert summary["low_rating_ratio"] == 0.5
    assert summary["day_specific_count"] == 2
    assert summary["comment_count"] == 2
    assert summary["reason_counts"] == {"too_busy": 2, "budget": 1, "route": 1}
    assert summary["destination_counts"] == {"成都": 2, "杭州": 2}
    assert [sample["destination"] for sample in summary["low_rating_samples"]] == ["成都", "杭州"]
    assert summary["low_rating_samples"][0]["comment"] == "第二天太累"


def test_summarize_feedback_limits_low_rating_samples() -> None:
    records = [
        {
            "destination": f"目的地{index}",
            "rating": 1,
            "day_index": index,
            "reasons": ["other"],
            "comment": None,
            "itinerary_version": 1,
            "created_at": f"2026-11-{20 + index:02d}T10:00:00+08:00",
        }
        for index in range(3)
    ]

    summary = summarize_feedback(records, low_rating_limit=1)

    assert summary["low_rating_count"] == 3
    assert len(summary["low_rating_samples"]) == 1
    assert summary["low_rating_samples"][0]["destination"] == "目的地2"
