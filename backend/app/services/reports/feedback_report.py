"""Aggregate structured trip feedback for internal quality review."""

from __future__ import annotations

from collections import Counter
from typing import Any, Iterable, Mapping

LOW_RATING_THRESHOLD = 3


def summarize_feedback(
    records: Iterable[Mapping[str, Any]],
    *,
    low_rating_limit: int = 10,
) -> dict[str, Any]:
    """Return deterministic aggregate stats for feedback rows.

    Records are plain mappings so the same function can be reused by the CLI,
    tests, or a future internal dashboard without depending on ORM objects.
    """
    rows = [dict(record) for record in records]
    ratings = [int(row["rating"]) for row in rows if row.get("rating") is not None]

    distribution = {str(value): 0 for value in range(1, 6)}
    for rating in ratings:
        key = str(rating)
        if key in distribution:
            distribution[key] += 1

    reason_counts: Counter[str] = Counter()
    destination_counts: Counter[str] = Counter()
    for row in rows:
        for reason in row.get("reasons") or []:
            reason_counts[str(reason)] += 1
        destination_counts[str(row.get("destination") or "未知")] += 1

    low_rows = [
        row
        for row in rows
        if row.get("rating") is not None and int(row["rating"]) <= LOW_RATING_THRESHOLD
    ]
    low_rows.sort(key=lambda row: str(row.get("created_at") or ""), reverse=True)

    return {
        "total": len(rows),
        "average_rating": round(sum(ratings) / len(ratings), 2) if ratings else None,
        "rating_distribution": distribution,
        "low_rating_count": len(low_rows),
        "low_rating_ratio": round(len(low_rows) / len(rows), 3) if rows else 0.0,
        "day_specific_count": sum(1 for row in rows if row.get("day_index") is not None),
        "comment_count": sum(1 for row in rows if str(row.get("comment") or "").strip()),
        "reason_counts": dict(
            sorted(reason_counts.items(), key=lambda item: (-item[1], item[0]))
        ),
        "destination_counts": dict(destination_counts.most_common()),
        "low_rating_samples": [
            {
                "destination": str(row.get("destination") or "未知"),
                "rating": int(row["rating"]),
                "day_index": row.get("day_index"),
                "reasons": list(row.get("reasons") or []),
                "comment": str(row.get("comment") or "").strip() or None,
                "itinerary_version": row.get("itinerary_version"),
                "created_at": row.get("created_at"),
            }
            for row in low_rows[: max(0, low_rating_limit)]
        ],
    }
