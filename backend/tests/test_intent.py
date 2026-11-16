from __future__ import annotations

from datetime import date, timedelta

from app.schemas import TripIntake
from app.services.intent import merge_intake, parse_day_index, parse_intake_demo


def test_parse_chinese_intake():
    patch = parse_intake_demo("从上海出发去成都玩4天，两个人，预算经济一点，喜欢美食和博物馆")
    assert patch["destination"] == "成都"
    assert patch["departure_city"] == "上海"
    assert patch["days"] == 4
    assert patch["travelers"] == 2
    assert patch["budget_level"] == "economy"
    assert "美食" in patch["interests"]
    assert "人文" in patch["interests"]


def test_parse_relative_dates():
    tomorrow = (date.today() + timedelta(days=1)).isoformat()
    assert parse_intake_demo("明天去杭州")["start_date"] == tomorrow


def test_undecided_destination_clears_city():
    current = TripIntake(destination="成都", start_date="2026-12-01")
    updated = merge_intake(current, {"undecided_destination": True})
    assert updated.destination is None
    assert updated.undecided_destination is True


def test_parse_day_index_supports_chinese_numbers():
    assert parse_day_index("第二天太赶了") == 2
    assert parse_day_index("第 3 天想轻松点") == 3
    assert parse_day_index("行程太赶") is None
