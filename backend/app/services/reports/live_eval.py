"""Live evaluation against the real Agent, tools and model.

The demo evaluation in ``run_eval.py`` keeps the offline gate stable, but it
does not exercise the LLM.  This module is the counterpart used before a beta
release: it runs each case through ``AgentService`` and records the same
reliability dimensions that production runs use.
"""

from __future__ import annotations

import time
from datetime import datetime
from typing import Awaitable, Callable, List, Optional, Sequence

from app.core.config import Settings
from app.schemas import TripIntake
from app.services.agent import AgentError, AgentResult, AgentService
from app.services.reports.agent_report import classify_failure, evaluate_reliability, summarize_agent_runs
from app.services.reports.eval_report import evaluate_quality
from app.services.planning.validator import finalize_plan

Emit = Callable[[str, dict], Awaitable[None]]
AgentFactory = Callable[[Settings], AgentService]


def build_case_prompt(case: dict) -> str:
    """Turn one eval fixture into the natural-language request sent to the Agent."""
    parts = [
        f"请帮我规划{case.get('label') or case['destination']}",
        f"目的地{case['destination']}，{case['days']}天，{case['travelers']}人",
    ]
    if case.get("notes"):
        parts.append(f"补充要求：{case['notes']}")
    return "；".join(parts) + "。"


def _intake(case: dict) -> TripIntake:
    return TripIntake(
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


def _tool_items(meta: Optional[dict]) -> List[dict]:
    payload = (meta or {}).get("tool_calls")
    if isinstance(payload, list):
        return [item for item in payload if isinstance(item, dict)]
    return []


def _first_submit_passed(items: Sequence[dict]) -> bool:
    for item in items:
        if item.get("name") != "submit_itinerary":
            continue
        return item.get("status") == "completed"
    return False


def _result_record(
    *,
    case: dict,
    status: str,
    latency_ms: int,
    meta: Optional[dict],
    error: Optional[str],
    structural_passed: bool,
    quality: Optional[dict],
    errors: Sequence[str],
    warnings: Sequence[str],
    quality_passed: bool = False,
) -> dict:
    meta = meta or {}
    items = _tool_items(meta)
    tokens = int(meta.get("prompt_tokens") or 0) + int(meta.get("completion_tokens") or 0)
    failure_category = None
    if status == "failed":
        failure_category = classify_failure(error)
    elif not quality_passed:
        failure_category = "quality"
    return {
        "id": case["id"],
        "label": case.get("label") or case["id"],
        "destination": case["destination"],
        "days": case["days"],
        "status": status,
        "structural_passed": structural_passed,
        "quality_passed": quality_passed,
        "quality": quality,
        "errors": list(errors),
        "warnings": list(warnings),
        "latency_ms": max(0, latency_ms),
        "model": meta.get("model"),
        "rounds": int(meta.get("rounds") or 0),
        "prompt_tokens": int(meta.get("prompt_tokens") or 0),
        "completion_tokens": int(meta.get("completion_tokens") or 0),
        "tokens": tokens,
        "tool_calls": len(items),
        "tool_call_items": items,
        "validation_first_pass": _first_submit_passed(items),
        "failure_category": failure_category,
        "error": error,
    }


async def run_live_case(case: dict, settings: Settings, agent_factory: AgentFactory = AgentService) -> dict:
    """Run one case through the real Agent and return a serialisable result."""
    intake = _intake(case)
    agent = agent_factory(settings)
    started = time.monotonic()
    async def emit(event: str, data: dict) -> None:
        return None

    try:
        result: AgentResult = await agent.generate(intake, [], build_case_prompt(case), emit)
        if result.plan is None:
            raise AgentError("Agent 未返回行程")
        allowed_ids = agent.toolbox.allowed_ids()
        finalized, errors, warnings = finalize_plan(result.plan, intake, allowed_ids)
        quality = evaluate_quality(finalized, intake, allowed_ids, errors)
        latency_ms = int(result.meta.get("latency_ms") or (time.monotonic() - started) * 1000)
        return _result_record(
            case=case,
            status="completed",
            latency_ms=latency_ms,
            meta=result.meta,
            error=None,
            structural_passed=not errors,
            quality=quality,
            errors=errors,
            warnings=warnings,
            quality_passed=bool(quality.get("passed")),
        )
    except AgentError as exc:
        latency_ms = int((time.monotonic() - started) * 1000)
        return _result_record(
            case=case,
            status="failed",
            latency_ms=latency_ms,
            meta=getattr(agent, "last_run_meta", None),
            error=str(exc),
            structural_passed=False,
            quality=None,
            errors=exc.issues,
            warnings=[],
        )
    except Exception as exc:  # last-resort guard; keep the batch running
        latency_ms = int((time.monotonic() - started) * 1000)
        return _result_record(
            case=case,
            status="failed",
            latency_ms=latency_ms,
            meta=getattr(agent, "last_run_meta", None),
            error=f"{type(exc).__name__}: {exc}",
            structural_passed=False,
            quality=None,
            errors=[],
            warnings=[],
        )
    finally:
        await agent.close()


def _record_for_summary(result: dict) -> dict:
    return {
        "destination": result.get("destination"),
        "days": result.get("days"),
        "kind": "generate",
        "model": result.get("model"),
        "status": result.get("status"),
        "tool_calls": {"items": result.get("tool_call_items") or [], "rounds": result.get("rounds") or 0},
        "prompt_tokens": result.get("prompt_tokens") or 0,
        "completion_tokens": result.get("completion_tokens") or 0,
        "latency_ms": result.get("latency_ms") or 0,
        "error": result.get("error"),
        "created_at": None,
    }


def summarize_live_results(results: Sequence[dict], *, target_quality_pass_rate: float = 0.8) -> dict:
    """Aggregate live results with the same reliability rules as production."""
    records = [_record_for_summary(result) for result in results]
    summary = summarize_agent_runs(records, failure_limit=10)

    total = len(results)
    completed = sum(1 for result in results if result.get("status") == "completed")
    quality_passed = sum(1 for result in results if result.get("quality_passed"))
    first_pass = sum(1 for result in results if result.get("validation_first_pass"))
    summary["validation_first_pass_count"] = first_pass
    summary["validation_sample_count"] = total
    summary["validation_pass_rate"] = round(first_pass / total, 3) if total else None
    summary["quality_pass_count"] = quality_passed
    summary["quality_pass_rate"] = round(quality_passed / total, 3) if total else 0.0
    summary["structural_pass_rate"] = round(completed / total, 3) if total else 0.0
    summary["target_quality_pass_rate"] = target_quality_pass_rate

    reliability = evaluate_reliability(summary)
    quality_gate = {
        "key": "quality_pass_rate",
        "label": "五维质量通过率",
        "actual": summary["quality_pass_rate"],
        "target": target_quality_pass_rate,
        "passed": summary["quality_pass_rate"] >= target_quality_pass_rate,
    }
    reliability["checks"].append(quality_gate)
    if reliability["status"] != "insufficient_data":
        reliability["status"] = "pass" if all(check["passed"] for check in reliability["checks"]) else "fail"

    return {
        "mode": "live",
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "summary": summary,
        "reliability": reliability,
        "gate_status": reliability["status"],
        "gate_passed": reliability["status"] == "pass" and total >= 10,
        "results": list(results),
    }
