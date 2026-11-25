from __future__ import annotations

import asyncio
import json
from dataclasses import replace
from datetime import datetime
from pathlib import Path

from app.config import get_settings
from app.schemas import TripIntake
from app.services.demo_data import supported_cities
from app.services.eval_report import evaluate_quality
from app.services.planner import build_demo_itinerary
from app.services.tools import ToolBox
from app.services.validator import finalize_plan

CASES_PATH = Path(__file__).resolve().parents[1] / "eval_cases.json"


def _payload() -> dict:
    return json.loads(CASES_PATH.read_text(encoding="utf-8"))


def test_eval_suite_has_enough_realistic_cases() -> None:
    cases = _payload()["cases"]
    assert len(cases) >= 10
    assert len({case["id"] for case in cases}) == len(cases)
    assert {case["destination"] for case in cases} >= {"北京", "上海", "成都", "西安", "杭州"}


def test_every_case_is_within_beta_limits() -> None:
    supported = set(supported_cities())
    for case in _payload()["cases"]:
        assert case["destination"] in supported, case["id"]
        assert 2 <= case["days"] <= 7, case["id"]
        assert 1 <= case["travelers"] <= 6, case["id"]
        assert case["budget_level"] in {"economy", "comfort", "premium"}, case["id"]
        assert case["pace"] in {"relaxed", "balanced", "packed"}, case["id"]
        assert case["interests"], case["id"]
        datetime.strptime(case["start_date"], "%Y-%m-%d")


def test_rubric_documents_five_dimensions_and_threshold() -> None:
    rubric = _payload()["rubric"]
    assert [item["key"] for item in rubric["dimensions"]] == [
        "place_truthfulness",
        "route_feasibility",
        "pace_fit",
        "budget_credibility",
        "weather_fit",
    ]
    assert 0.8 <= rubric["pass_threshold"] <= 1.0


def _validate_case(case: dict) -> tuple[list[str], list[str], dict]:
    settings = replace(get_settings(), demo_mode=True)

    async def run() -> tuple[list[str], list[str], dict]:
        toolbox = ToolBox(settings)
        try:
            intake = TripIntake(
                departure_city=case.get("departure_city"),
                destination=case["destination"],
                start_date=case["start_date"],
                days=case["days"],
                travelers=case["travelers"],
                budget_level=case["budget_level"],
                pace=case["pace"],
                interests=case["interests"],
                notes=case.get("notes"),
            )
            plan = await build_demo_itinerary(intake, toolbox)
            allowed_ids = toolbox.allowed_ids()
            plan, errors, warnings = finalize_plan(plan, intake, allowed_ids)
            quality = evaluate_quality(plan, intake, allowed_ids, errors)
            return errors, warnings, quality
        finally:
            await toolbox.close()

    return asyncio.run(run())


def test_every_eval_case_passes_structural_and_quality_gate() -> None:
    cases = _payload()["cases"]
    failures: list[str] = []
    for case in cases:
        try:
            errors, _, quality = _validate_case(case)
        except Exception as exc:  # noqa: BLE001 - report every failing case at once
            failures.append(f"{case['id']}: {exc}")
            continue
        if errors:
            failures.append(f"{case['id']}: {'；'.join(errors)}")
        if not quality["passed"]:
            failures.append(f"{case['id']}: 五维评分未通过，均分 {quality['average_score']}")
    assert failures == [], "\n".join(failures)
