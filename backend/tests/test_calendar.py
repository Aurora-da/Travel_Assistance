from datetime import datetime, timezone

from app.schemas import ItineraryPlan
from app.services.calendar import render_itinerary_ics


def _plan(title: str) -> ItineraryPlan:
    return ItineraryPlan.model_validate(
        {
            "title": title,
            "destination": "成都",
            "days": [
                {
                    "day_index": 1,
                    "date": "2026-12-01",
                    "theme": "老城慢游",
                    "items": [
                        {
                            "id": "item1",
                            "type": "attraction",
                            "title": title,
                            "start_time": "09:00",
                            "end_time": "10:30",
                            "tips": ["记得带伞, 穿舒适的鞋"],
                        }
                    ],
                }
            ],
        }
    )


def test_ics_escapes_reserved_characters_and_folds_long_lines():
    title = "宽窄巷子; 慢游, 半日" + "成都" * 30
    content = render_itinerary_ics(
        "trip-1", _plan(title), now=datetime(2026, 11, 20, 8, 0, tzinfo=timezone.utc)
    )

    physical_lines = content.split("\r\n")
    assert physical_lines[0] == "BEGIN:VCALENDAR"
    assert physical_lines[-1] == ""
    for line in physical_lines[:-1]:
        assert len(line.encode("utf-8")) <= 75
    assert "\n" not in content.replace("\r\n", "")

    unfolded = content.replace("\r\n ", "")
    escaped_title = title.replace(";", "\\;").replace(",", "\\,")
    assert f"SUMMARY:{escaped_title}" in unfolded
    assert "记得带伞\\, 穿舒适的鞋" in unfolded
    assert "DTSTAMP:20261120T080000Z" in content
    # 09:00 / 10:30 Asia/Shanghai -> 01:00Z / 02:30Z
    assert "DTSTART:20261201T010000Z" in content
    assert "DTEND:20261201T023000Z" in content
