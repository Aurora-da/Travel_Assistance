"""Evaluate itineraries against the fixture suite.

Two modes share the same fixtures and five-dimension rubric:

* default (demo): deterministic planner, fast and suitable for every commit;
* ``--live``: the real Agent with DeepSeek, Amap and Tavily.  Use this before
  a beta release to check Flash's actual success rate, latency and quality.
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

from app.core.config import get_settings
from app.schemas import TripIntake
from app.services.reports.eval_report import aggregate_quality, evaluate_quality
from app.services.reports.live_eval import run_live_case, summarize_live_results
from app.services.planning.planner import build_demo_itinerary
from app.services.planning.tools import ToolError, ToolBox
from app.services.planning.validator import finalize_plan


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


def _select_cases(cases: list[dict], ids: str | None, limit: int | None) -> list[dict]:
    selected = cases
    if ids:
        wanted = [item.strip() for item in ids.split(",") if item.strip()]
        known = {case["id"] for case in cases}
        unknown = [item for item in wanted if item not in known]
        if unknown:
            raise ValueError("未知评测用例: " + ", ".join(unknown))
        selected = [case for case in cases if case["id"] in wanted]
    if limit is not None:
        selected = selected[: max(0, limit)]
    return selected


async def run_case(case: dict, settings) -> dict:
    """Plan, validate and score a single demo case; never raises."""
    toolbox = ToolBox(settings)
    try:
        intake = _intake(case)
        plan = await build_demo_itinerary(intake, toolbox)
        allowed_ids = toolbox.allowed_ids()
        plan, errors, warnings = finalize_plan(plan, intake, allowed_ids)
        quality = evaluate_quality(plan, intake, allowed_ids, errors)
        return {
            "id": case["id"],
            "title": plan.title,
            "days": len(plan.days),
            "attractions": sum(1 for day in plan.days for item in day.items if item.type == "attraction"),
            "errors": errors,
            "warnings": warnings,
            "budget_total": plan.budget.total,
            "quality": quality,
            "structural_passed": not errors,
            "passed": not errors and quality["passed"],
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
            "quality": {"dimensions": [], "average_score": 0.0, "min_score": 0, "passed": False},
            "structural_passed": False,
            "passed": False,
        }
    finally:
        await toolbox.close()


async def run_demo(cases: list[dict], payload: dict, out: Path) -> int:
    settings = replace(get_settings(), demo_mode=True)
    results = []
    for case in cases:
        result = await run_case(case, settings)
        results.append(result)
        status = "PASS" if result["passed"] else "FAIL"
        average = result["quality"]["average_score"]
        print(
            f"[{status}] {result['id']}: {result['attractions']} 个景点，"
            f"预算 {result['budget_total']} 元，五维均分 {average}"
        )
        for error in result["errors"]:
            print(f"       - {error}")
        for dimension in result["quality"]["dimensions"]:
            if dimension["score"] <= 3:
                print(f"       - {dimension['label']} {dimension['score']}/5：{'；'.join(dimension['notes'])}")

    structural_passed = [item for item in results if item["structural_passed"]]
    structural_rate = round(len(structural_passed) / len(results), 3) if results else 0.0
    target_rate = payload["rubric"]["pass_threshold"]
    summary = aggregate_quality(results, target_pass_rate=target_rate, structural_pass_rate=structural_rate)
    report = {
        "mode": "demo",
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        **summary,
        "results": results,
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(
        json.dumps(
            {
                "mode": "demo",
                "cases": summary["cases"],
                "structural_pass_rate": summary["structural_pass_rate"],
                "quality_pass_rate": summary["quality_pass_rate"],
                "gate_passed": summary["gate_passed"],
                "out": str(out),
            },
            ensure_ascii=False,
        )
    )
    return 0 if summary["gate_passed"] else 1


async def run_live(cases: list[dict], payload: dict, out: Path, gate: bool) -> int:
    settings = get_settings()
    if not settings.has_live_llm or not settings.has_live_map:
        print("实时评测需要配置 DEEPSEEK_API_KEY 与 AMAP_WEB_KEY；Tavily 可选。")
        return 2
    settings = replace(settings, demo_mode=False)
    print(f"实时评测：{len(cases)} 条用例，模型 {settings.deepseek_model}")

    results = []
    for case in cases:
        print(f"→ [{case['id']}] {case.get('label', case['destination'])} 开始…", flush=True)
        result = await run_live_case(case, settings)
        results.append(result)
        status = "PASS" if result["quality_passed"] else "FAIL"
        score = (result.get("quality") or {}).get("average_score", 0.0)
        print(
            f"[{status}] {result['id']}: {result['status']}，"
            f"五维均分 {score}，耗时 {result['latency_ms'] / 1000:.1f}s，"
            f"轮次 {result['rounds']}，工具 {result['tool_calls']} 次",
            flush=True,
        )
        if result.get("error"):
            print(f"       - {result['error']}")
        for error in (result.get("errors") or [])[:3]:
            print(f"       - {error}")
        for dimension in (result.get("quality") or {}).get("dimensions", []):
            if dimension["score"] <= 3:
                print(f"       - {dimension['label']} {dimension['score']}/5：{'；'.join(dimension['notes'])}")

    summary = summarize_live_results(
        results,
        target_quality_pass_rate=payload["rubric"]["pass_threshold"],
    )
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    stats = summary["summary"]
    print(
        json.dumps(
            {
                "mode": "live",
                "cases": stats["total"],
                "structural_pass_rate": stats["structural_pass_rate"],
                "quality_pass_rate": stats["quality_pass_rate"],
                "validation_pass_rate": stats["validation_pass_rate"],
                "p95_latency_ms": stats["p95_latency_ms"],
                "p95_by_duration": {
                    key: value["p95_latency_ms"] for key, value in stats["latency_by_duration"].items()
                },
                "failure_category_counts": stats["failure_category_counts"],
                "gate_status": summary["gate_status"],
                "gate_passed": summary["gate_passed"],
                "out": str(out),
            },
            ensure_ascii=False,
        ),
        flush=True,
    )
    if gate and not summary["gate_passed"]:
        return 1
    return 0


async def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--live", action="store_true", help="调用真实 Agent / 模型 / 地图 / 搜索")
    parser.add_argument("--ids", help="只运行指定用例，逗号分隔")
    parser.add_argument("--limit", type=int, help="只运行前 N 条用例")
    parser.add_argument("--gate", action="store_true", help="实时模式下未达标返回非零")
    parser.add_argument("--out", help="报告输出路径")
    args = parser.parse_args()

    payload = json.loads((ROOT / "eval_cases.json").read_text(encoding="utf-8"))
    try:
        cases = _select_cases(payload["cases"], args.ids, args.limit)
    except ValueError as exc:
        print(str(exc))
        return 2
    if not cases:
        print("没有可运行的评测用例。")
        return 2

    if args.live:
        out = Path(args.out) if args.out else ROOT / "eval_output" / "live-report.json"
        return await run_live(cases, payload, out, args.gate)
    out = Path(args.out) if args.out else ROOT / "eval_output" / "report.json"
    return await run_demo(cases, payload, out)


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
