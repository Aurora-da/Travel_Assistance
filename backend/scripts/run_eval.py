"""Generate demo itineraries for backend/eval_cases.json and validate them.

Usage (from repo root or backend/, demo data on by default):
    python backend/scripts/run_eval.py [--out backend/eval_output/report.json]
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from dataclasses import replace
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.config import get_settings
from app.schemas import TripIntake
from app.services.planner import build_demo_itinerary
from app.services.tools import ToolError, ToolBox
from app.services.validator import finalize_plan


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


async def run_case(case: dict, settings) -> dict:
    """Plan and validate a single eval case; never raises."""
    toolbox = ToolBox(settings)
    try:
        intake = _intake(case)
        plan = await build_demo_itinerary(intake, toolbox)
        plan, errors, warnings = finalize_plan(plan, intake, toolbox.allowed_ids())
        return {
            "id": case["id"],
            "title": plan.title,
            "days": len(plan.days),
            "attractions": sum(1 for day in plan.days for item in day.items if item.type == "attraction"),
            "errors": errors,
            "warnings": warnings,
            "budget_total": plan.budget.total,
            "passed": not errors,
        }
    except ToolError as exc:
        return {
            "id": case["id"],
            "title": case.get("label", case["id"]),
            "days": case["days"],
            "attractions": 0,
            "errors": [str(exc)],
            "warnings": [],
            "budget_total": 0,
            "passed": False,
        }
    finally:
        await toolbox.close()


async def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default=str(ROOT / "eval_output" / "report.json"))
    args = parser.parse_args()

    payload = json.loads((ROOT / "eval_cases.json").read_text(encoding="utf-8"))
    settings = replace(get_settings(), demo_mode=True)

    results = []
    for case in payload["cases"]:
        result = await run_case(case, settings)
        results.append(result)
        status = "PASS" if result["passed"] else "FAIL"
        print(f"[{status}] {result['id']}: {result['attractions']} 个景点，预算 {result['budget_total']} 元")
        for error in result["errors"]:
            print(f"       - {error}")

    passed = [item for item in results if item["passed"]]
    report = {
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "cases": len(results),
        "structural_pass_rate": round(len(passed) / len(results), 3),
        "target_pass_rate": payload["rubric"]["pass_threshold"],
        "results": results,
    }
    target = Path(args.out)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(
        json.dumps(
            {"cases": report["cases"], "structural_pass_rate": report["structural_pass_rate"], "out": str(target)},
            ensure_ascii=False,
        )
    )
    return 0 if len(passed) == len(results) else 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
