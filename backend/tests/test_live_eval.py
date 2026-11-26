from __future__ import annotations

import asyncio
from dataclasses import replace

from app.config import get_settings
from app.schemas import TripIntake
from app.services.agent import AgentResult
from app.services.live_eval import run_live_case, summarize_live_results
from app.services.planner import build_demo_itinerary
from app.services.tools import ToolBox


def _live_case_fixture() -> tuple[dict, object, set[str]]:
    case = {
        "id": "chengdu-live",
        "label": "成都实时评测",
        "departure_city": "重庆",
        "destination": "成都",
        "start_date": "2026-12-01",
        "days": 3,
        "travelers": 2,
        "budget_level": "comfort",
        "pace": "balanced",
        "interests": ["美食", "人文"],
        "notes": "留出茶馆休息时间",
    }
    intake = TripIntake(
        departure_city=case["departure_city"],
        destination=case["destination"],
        start_date=case["start_date"],
        days=case["days"],
        travelers=case["travelers"],
        budget_level=case["budget_level"],
        pace=case["pace"],
        interests=case["interests"],
        notes=case["notes"],
    )
    settings = replace(get_settings(), demo_mode=True)

    async def build() -> tuple[object, set[str]]:
        toolbox = ToolBox(settings)
        try:
            plan = await build_demo_itinerary(intake, toolbox)
            return plan, toolbox.allowed_ids()
        finally:
            await toolbox.close()

    plan, allowed = asyncio.run(build())
    return case, plan, allowed


class _FakeToolbox:
    def __init__(self, allowed: set[str]) -> None:
        self._allowed = allowed

    def allowed_ids(self) -> set[str]:
        return self._allowed


class _FakeAgent:
    def __init__(self, plan, allowed: set[str], tool_items: list[dict] | None = None) -> None:
        self._plan = plan
        self.toolbox = _FakeToolbox(allowed)
        self._tool_items = tool_items or [{"name": "submit_itinerary", "status": "completed"}]

    async def generate(self, intake, history, user_text, emit):
        return AgentResult(
            plan=self._plan,
            message="ok",
            meta={
                "model": "deepseek-v4-flash",
                "rounds": 2,
                "tool_calls": self._tool_items,
                "prompt_tokens": 100,
                "completion_tokens": 200,
                "latency_ms": 1234,
            },
        )

    async def close(self) -> None:
        return None


def test_run_live_case_scores_a_real_agent_result(monkeypatch) -> None:
    case, plan, allowed = _live_case_fixture()

    def factory(settings):
        return _FakeAgent(plan, allowed)

    result = asyncio.run(run_live_case(case, get_settings(), agent_factory=factory))

    assert result["status"] == "completed"
    assert result["structural_passed"] is True
    assert result["quality_passed"] is True
    assert result["validation_first_pass"] is True
    assert result["tokens"] == 300
    assert result["model"] == "deepseek-v4-flash"


def test_validation_first_pass_turns_false_after_an_invalid_submit(monkeypatch) -> None:
    case, plan, allowed = _live_case_fixture()

    def factory(settings):
        return _FakeAgent(
            plan,
            allowed,
            [
                {"name": "submit_itinerary", "status": "invalid"},
                {"name": "submit_itinerary", "status": "completed"},
            ],
        )

    result = asyncio.run(run_live_case(case, get_settings(), agent_factory=factory))

    assert result["validation_first_pass"] is False


def _aggregate_result(index: int, *, passed: bool = True, days: int = 4) -> dict:
    return {
        "id": f"case-{index}",
        "label": f"用例 {index}",
        "destination": "成都",
        "days": days,
        "status": "completed",
        "structural_passed": True,
        "quality_passed": passed,
        "quality": {"average_score": 4.5 if passed else 3.0, "passed": passed},
        "errors": [],
        "warnings": [],
        "latency_ms": 20_000,
        "model": "deepseek-v4-flash",
        "rounds": 3,
        "prompt_tokens": 100,
        "completion_tokens": 200,
        "tokens": 300,
        "tool_calls": 4,
        "tool_call_items": [{"name": "submit_itinerary", "status": "completed"}],
        "validation_first_pass": True,
        "failure_category": None,
        "error": None,
    }


def test_live_summary_passes_when_all_targets_are_met() -> None:
    results = [_aggregate_result(index, days=(3 if index < 3 else 4)) for index in range(10)]

    summary = summarize_live_results(results)

    assert summary["gate_status"] == "pass"
    assert summary["gate_passed"] is True
    assert summary["summary"]["success_rate"] == 1.0
    assert summary["summary"]["quality_pass_rate"] == 1.0
    assert summary["summary"]["validation_pass_rate"] == 1.0


def test_live_summary_fails_the_quality_gate_at_seven_of_ten() -> None:
    results = [_aggregate_result(index, passed=index < 7) for index in range(10)]

    summary = summarize_live_results(results)

    assert summary["gate_status"] == "fail"
    assert summary["summary"]["quality_pass_rate"] == 0.7
