from __future__ import annotations

import asyncio
import json
import time
from dataclasses import replace

import pytest

from app.config import get_settings
from app.schemas import TripIntake
from app.services import agent as agent_module
from app.services.agent import (
    AgentError,
    AgentService,
    _bounded_tool_calls,
    _research_round_limit,
    tool_specs,
)
from app.services.llm import LLMError, LLMResult, ToolCall
from app.services.planner import build_demo_itinerary
from app.services.tools import ToolBox


class FakeLLM:
    def __init__(self, responses):
        self.responses = list(responses)
        self.calls = []

    async def chat(self, messages, **kwargs):
        self.calls.append({"messages": messages, **kwargs})
        if not self.responses:
            return LLMResult(content="没有更多响应")
        response = self.responses.pop(0)
        if isinstance(response, Exception):
            raise response
        return response

    async def close(self):
        return None


def _intake(days: int = 3) -> TripIntake:
    return TripIntake(destination="成都", start_date="2026-12-01", days=days, travelers=2)


async def _valid_plan(days: int = 3):
    settings = replace(get_settings(), demo_mode=True)
    toolbox = ToolBox(settings)
    try:
        return await build_demo_itinerary(_intake(days), toolbox)
    finally:
        await toolbox.close()


def _submit(plan, call_id: str = "submit") -> LLMResult:
    return LLMResult(
        tool_calls=[
            ToolCall(
                id=call_id,
                name="submit_itinerary",
                arguments={"itinerary": plan.model_dump(mode="json")},
            )
        ]
    )


def _service(settings=None) -> AgentService:
    base = replace(get_settings(), demo_mode=True)
    return AgentService(settings or base)


def _resolve_schema_pointer(document, pointer: str):
    assert pointer.startswith("#/")
    node = document
    for raw_part in pointer[2:].split("/"):
        part = raw_part.replace("~1", "/").replace("~0", "~")
        node = node[part]
    return node


def test_submit_itinerary_tool_schema_refs_resolve_from_parameters_root():
    submit = next(
        tool for tool in tool_specs() if tool["function"]["name"] == "submit_itinerary"
    )
    parameters = submit["function"]["parameters"]

    # Depend on the schema structure the model API receives, not on how
    # Pydantic happens to nest definitions in a standalone model schema.
    assert "$defs" in parameters
    assert "$defs" not in parameters["properties"]["itinerary"]
    assert "DayPlan" in parameters["$defs"]

    refs = []

    def collect(node):
        if isinstance(node, dict):
            if "$ref" in node:
                refs.append(node["$ref"])
            for value in node.values():
                collect(value)
        elif isinstance(node, list):
            for value in node:
                collect(value)

    collect(parameters)
    assert refs
    for ref in refs:
        _resolve_schema_pointer(parameters, ref)


def test_agent_successful_tool_loop():
    plan = asyncio.run(_valid_plan(3))

    async def scenario():
        service = _service()
        service.toolbox.preload_city("成都")
        service.llm = FakeLLM(
            [
                LLMResult(
                    content="先查地点。",
                    tool_calls=[ToolCall(id="c1", name="search_poi", arguments={"city": "成都", "keyword": "博物馆"})],
                ),
                _submit(plan),
            ]
        )
        events = []

        async def emit(event, data):
            events.append((event, data))

        try:
            result = await service._run_tool_loop([], _intake(3), emit, mode="generate")
        finally:
            await service.close()
        assert result.plan is not None
        assert result.plan.destination == "成都"
        assert result.meta["rounds"] == 2
        assert any(name["status"] == "completed" for name in result.meta["tool_calls"] if name["name"] == "search_poi")

    asyncio.run(scenario())


def test_agent_repairs_invalid_submission_once():
    valid = asyncio.run(_valid_plan(3))
    invalid = asyncio.run(_valid_plan(2))

    async def scenario():
        service = _service()
        service.toolbox.preload_city("成都")
        service.llm = FakeLLM([_submit(invalid, "bad"), _submit(valid, "good")])
        events = []

        async def emit(event, data):
            events.append((event, data))

        try:
            result = await service._run_tool_loop([], _intake(3), emit, mode="generate")
        finally:
            await service.close()
        assert result.plan is not None
        assert any(event == "status" and data.get("phase") == "repairing" for event, data in events)
        repair_messages = [message for message in service.llm.calls[1]["messages"] if message["role"] == "user"]
        assert any("未通过校验" in message["content"] for message in repair_messages)

    asyncio.run(scenario())


def test_agent_rejects_forged_pois_after_retries():
    valid = asyncio.run(_valid_plan(3))
    forged = valid.model_copy(deep=True)
    first_attraction = next(item for item in forged.days[0].items if item.type == "attraction")
    first_attraction.poi.amap_id = "forged-id"

    async def scenario():
        service = _service()
        service.toolbox.preload_city("成都")
        # Two in-loop attempts plus two dedicated final-submit attempts.
        service.llm = FakeLLM([_submit(forged, f"bad-{index}") for index in range(4)])

        async def emit(event, data):
            return None

        try:
            with pytest.raises(AgentError) as excinfo:
                await service._run_tool_loop([], _intake(3), emit, mode="generate")
        finally:
            await service.close()
        assert excinfo.value.issues
        assert any("不在工具检索结果中" in issue for issue in excinfo.value.issues)
        submits = [
            call
            for call in service.llm.calls
            if any(tool["function"]["name"] == "submit_itinerary" for tool in (call.get("tools") or []))
        ]
        assert len(submits) >= 2

    asyncio.run(scenario())


def test_agent_retries_truncated_submit_arguments():
    plan = asyncio.run(_valid_plan(3))

    async def scenario():
        service = _service()
        service.toolbox.preload_city("成都")
        truncated = LLMResult(
            tool_calls=[
                ToolCall(
                    id="cut",
                    name="submit_itinerary",
                    arguments={"itinerary": {"days": []}, "_raw": '{"itinerary": {"days": [', "_finish_reason": "length"},
                )
            ]
        )
        service.llm = FakeLLM([truncated, _submit(plan, "good")])
        events = []

        async def emit(event, data):
            events.append((event, data))

        try:
            result = await service._run_tool_loop([], _intake(3), emit, mode="generate")
        finally:
            await service.close()
        assert result.plan is not None
        assert len(service.llm.calls) == 2
        statuses = [item["status"] for item in result.meta["tool_calls"] if item["name"] == "submit_itinerary"]
        assert "invalid" in statuses
        assert any(event == "status" and data.get("phase") == "repairing" for event, data in events)

    asyncio.run(scenario())


def test_agent_records_partial_meta_when_run_fails():
    forged = None

    async def scenario():
        nonlocal forged
        valid = await _valid_plan(3)
        forged = valid.model_copy(deep=True)
        next(item for item in forged.days[0].items if item.type == "attraction").poi.amap_id = "forged"

        service = _service()
        service.toolbox.preload_city("成都")
        service.llm = FakeLLM([_submit(forged, f"bad-{index}") for index in range(4)])

        async def emit(event, data):
            return None

        try:
            with pytest.raises(AgentError) as excinfo:
                await service._run_tool_loop([], _intake(3), emit, mode="generate")
        finally:
            await service.close()
        assert excinfo.value.issues
        meta = service.last_run_meta
        assert meta["rounds"] >= 1
        assert any(item["name"] == "submit_itinerary" for item in meta["tool_calls"])

    asyncio.run(scenario())


def test_agent_skips_empty_assistant_turns():
    plan = asyncio.run(_valid_plan(3))

    async def scenario():
        service = _service()
        service.toolbox.preload_city("成都")
        service.llm = FakeLLM([LLMResult(content="   "), _submit(plan, "good")])

        async def emit(event, data):
            return None

        try:
            result = await service._run_tool_loop([], _intake(3), emit, mode="generate")
        finally:
            await service.close()
        assert result.plan is not None
        # The empty turn must not be written back as an assistant message.
        second_messages = service.llm.calls[1]["messages"]
        assert all(
            message.get("content") or message.get("tool_calls")
            for message in second_messages
            if message.get("role") == "assistant"
        )
        assert result.meta["empty_responses"] == 1

    asyncio.run(scenario())


def test_agent_continues_after_tool_failure():
    plan = asyncio.run(_valid_plan(3))

    async def scenario():
        service = _service()
        service.toolbox.preload_city("成都")
        service.llm = FakeLLM(
            [
                LLMResult(
                    tool_calls=[
                        ToolCall(
                            id="route",
                            name="plan_route",
                            arguments={"city": "成都", "origin_poi_id": "missing", "dest_poi_id": "missing-2"},
                        )
                    ]
                ),
                _submit(plan),
            ]
        )

        async def emit(event, data):
            return None

        try:
            result = await service._run_tool_loop([], _intake(3), emit, mode="generate")
        finally:
            await service.close()
        assert result.plan is not None
        failed = [call for call in result.meta["tool_calls"] if call["name"] == "plan_route"]
        assert failed and failed[0]["status"] == "failed"

    asyncio.run(scenario())


def test_agent_stops_after_max_rounds():
    async def scenario():
        settings = replace(get_settings(), demo_mode=True, agent_max_rounds=3)
        service = _service(settings)
        service.toolbox.preload_city("成都")
        service.llm = FakeLLM(
            [
                LLMResult(
                    tool_calls=[ToolCall(id=f"w{i}", name="web_search", arguments={"query": "成都攻略"})]
                )
                for i in range(3)
            ]
            + [LLMResult(content="")]
        )

        async def emit(event, data):
            return None

        try:
            with pytest.raises(AgentError):
                await service._run_tool_loop([], _intake(3), emit, mode="generate")
        finally:
            await service.close()
        assert len(service.llm.calls) == 4

    asyncio.run(scenario())


def test_agent_forces_submission_after_short_trip_research():
    plan = asyncio.run(_valid_plan(3))

    async def scenario():
        settings = replace(
            get_settings(),
            demo_mode=True,
            agent_max_rounds=8,
            agent_timeout_seconds=180,
        )
        service = _service(settings)
        service.toolbox.preload_city("成都")
        service.llm = FakeLLM(
            [
                LLMResult(
                    tool_calls=[
                        ToolCall(
                            id=f"search-{index}",
                            name="web_search",
                            arguments={"query": "成都旅行攻略"},
                        )
                    ]
                )
                for index in range(3)
            ]
            + [_submit(plan)]
        )

        async def emit(event, data):
            return None

        try:
            result = await service._run_tool_loop([], _intake(3), emit, mode="generate")
        finally:
            await service.close()

        assert result.plan is not None
        assert result.meta["rounds"] == 4
        assert result.meta["forced_submit"] is True
        assert len(service.llm.calls) == 4
        final_call = service.llm.calls[-1]
        assert final_call["tool_choice"] == "auto"
        assert [tool["function"]["name"] for tool in final_call["tools"]] == ["submit_itinerary"]
        assert final_call["extra_body"] == {"thinking": {"type": "disabled"}}
        assert any(
            message.get("role") == "user"
            and "submit_itinerary" in message.get("content", "")
            for message in final_call["messages"]
        )

    asyncio.run(scenario())


def test_agent_gives_long_trips_one_more_research_round():
    plan = asyncio.run(_valid_plan(7))

    async def scenario():
        settings = replace(
            get_settings(),
            demo_mode=True,
            agent_max_rounds=8,
            agent_timeout_seconds=180,
        )
        service = _service(settings)
        service.toolbox.preload_city("成都")
        service.llm = FakeLLM(
            [
                LLMResult(
                    tool_calls=[
                        ToolCall(
                            id=f"search-{index}",
                            name="web_search",
                            arguments={"query": "成都旅行攻略"},
                        )
                    ]
                )
                for index in range(5)
            ]
            + [_submit(plan)]
        )

        async def emit(event, data):
            return None

        try:
            result = await service._run_tool_loop([], _intake(7), emit, mode="generate")
        finally:
            await service.close()

        assert result.plan is not None
        assert result.meta["rounds"] == 6
        assert len(service.llm.calls) == 6

    asyncio.run(scenario())


def test_research_round_limit_varies_with_trip_length():
    assert _research_round_limit(2) == 4
    assert _research_round_limit(3) == 4
    assert _research_round_limit(4) == 5
    assert _research_round_limit(5) == 5
    assert _research_round_limit(6) == 6
    assert _research_round_limit(7) == 6


def test_bounded_tool_calls_keeps_submission_and_limits_research():
    calls = [
        ToolCall(id=f"c{index}", name="web_search", arguments={"query": "成都"})
        for index in range(6)
    ]
    kept, dropped = _bounded_tool_calls(calls)
    assert [call.id for call in kept] == ["c0", "c1", "c2", "c3"]
    assert [call.id for call in dropped] == ["c4", "c5"]

    submit = ToolCall(id="submit", name="submit_itinerary", arguments={})
    kept, dropped = _bounded_tool_calls(calls + [submit])
    assert [call.id for call in kept] == ["submit"]
    assert len(dropped) == 6


def test_agent_limits_tool_calls_per_round():
    plan = asyncio.run(_valid_plan(3))

    async def scenario():
        settings = replace(get_settings(), demo_mode=True, agent_max_rounds=8)
        service = _service(settings)
        service.toolbox.preload_city("成都")
        executed = []

        async def fake_tool(call, intake, current):
            executed.append(call.id)
            return {"ok": True}

        service._execute_tool = fake_tool
        service.llm = FakeLLM(
            [
                LLMResult(
                    tool_calls=[
                        ToolCall(id=f"c{index}", name="web_search", arguments={"query": "成都"})
                        for index in range(6)
                    ]
                ),
                _submit(plan),
            ]
        )

        async def emit(event, data):
            return None

        try:
            result = await service._run_tool_loop([], _intake(3), emit, mode="generate")
        finally:
            await service.close()

        assert result.plan is not None
        assert executed == ["c0", "c1", "c2", "c3"]
        skipped = [item for item in result.meta["tool_calls"] if item["status"] == "skipped"]
        assert len(skipped) == 2

    asyncio.run(scenario())


def test_agent_falls_back_to_fast_model_when_primary_llm_fails():
    plan = asyncio.run(_valid_plan(3))

    async def scenario():
        settings = replace(get_settings(), demo_mode=True, agent_max_rounds=8)
        service = _service(settings)
        service.toolbox.preload_city("成都")
        service.llm = FakeLLM([LLMError("模型调用失败: 502"), _submit(plan)])
        events = []

        async def emit(event, data):
            events.append((event, data))

        try:
            result = await service._run_tool_loop([], _intake(3), emit, mode="generate")
        finally:
            await service.close()

        assert result.plan is not None
        assert result.meta["model_fallback_used"] is True
        assert service.llm.calls[1]["model"] == settings.deepseek_fallback_model
        assert any(
            event == "status" and data.get("phase") == "model_fallback"
            for event, data in events
        )

    asyncio.run(scenario())


def test_agent_skips_research_when_only_submission_budget_remains(monkeypatch):
    plan = asyncio.run(_valid_plan(3))

    async def scenario():
        monkeypatch.setattr(agent_module, "_SUBMIT_RESERVE_SECONDS", 0.8)
        monkeypatch.setattr(agent_module, "_MIN_RESEARCH_SECONDS", 0.3)
        settings = replace(
            get_settings(),
            demo_mode=True,
            agent_timeout_seconds=1,
            agent_max_rounds=8,
        )
        service = _service(settings)
        service.toolbox.preload_city("成都")
        service.llm = FakeLLM([_submit(plan)])

        async def emit(event, data):
            return None

        try:
            result = await service._run_tool_loop([], _intake(3), emit, mode="generate")
        finally:
            await service.close()

        assert result.plan is not None
        assert result.meta["rounds"] == 0
        assert len(service.llm.calls) == 1
        final_call = service.llm.calls[0]
        assert final_call["tool_choice"] == "auto"
        assert final_call["model"] == settings.deepseek_fallback_model
        assert final_call["max_tokens"] == agent_module._SUBMIT_MAX_TOKENS
        assert final_call["extra_body"] == {"thinking": {"type": "disabled"}}

    asyncio.run(scenario())


def test_agent_submission_uses_fast_fallback_model(monkeypatch):
    plan = asyncio.run(_valid_plan(3))

    async def scenario():
        monkeypatch.setattr(agent_module, "_RESEARCH_ROUND_LIMIT", 1)
        settings = replace(
            get_settings(),
            demo_mode=True,
            agent_timeout_seconds=10,
            agent_max_rounds=8,
        )
        service = _service(settings)
        service.toolbox.preload_city("成都")
        service.llm = FakeLLM([_submit(plan)])

        async def emit(event, data):
            return None

        try:
            result = await service._run_tool_loop([], _intake(3), emit, mode="generate")
        finally:
            await service.close()

        assert result.plan is not None
        assert result.meta["rounds"] == 1
        final_call = service.llm.calls[0]
        assert final_call["model"] == settings.deepseek_fallback_model
        assert final_call["max_tokens"] == agent_module._SUBMIT_MAX_TOKENS
        assert final_call["extra_body"] == {"thinking": {"type": "disabled"}}

    asyncio.run(scenario())


def test_agent_research_timeout_still_submits_with_reserved_budget(monkeypatch):
    plan = asyncio.run(_valid_plan(3))

    class SlowResearchLLM:
        def __init__(self):
            self.calls = []

        async def chat(self, messages, **kwargs):
            self.calls.append({"messages": messages, **kwargs})
            if len(self.calls) == 1:
                await asyncio.sleep(0.5)
                return LLMResult()
            return _submit(plan)

        async def close(self):
            return None

    async def scenario():
        monkeypatch.setattr(agent_module, "_SUBMIT_RESERVE_SECONDS", 0.6)
        monkeypatch.setattr(agent_module, "_MIN_RESEARCH_SECONDS", 0.0)
        settings = replace(
            get_settings(),
            demo_mode=True,
            agent_timeout_seconds=1,
            agent_max_rounds=8,
        )
        service = _service(settings)
        service.toolbox.preload_city("成都")
        service.llm = SlowResearchLLM()

        async def emit(event, data):
            return None

        try:
            result = await service._run_tool_loop([], _intake(3), emit, mode="generate")
        finally:
            await service.close()

        assert result.plan is not None
        assert result.meta["rounds"] == 1
        assert len(service.llm.calls) == 2
        assert service.llm.calls[1]["tool_choice"] == "auto"
        assert service.llm.calls[1]["model"] == settings.deepseek_fallback_model

    asyncio.run(scenario())


def test_agent_timeout_is_enforced():
    async def scenario():
        settings = replace(get_settings(), demo_mode=True, agent_timeout_seconds=-1)
        service = _service(settings)
        service.llm = FakeLLM([])

        async def emit(event, data):
            return None

        try:
            with pytest.raises(AgentError, match="超时"):
                await service._run_tool_loop([], _intake(3), emit, mode="generate")
        finally:
            await service.close()

    asyncio.run(scenario())


def test_agent_llm_call_respects_total_deadline():
    class SlowLLM(FakeLLM):
        async def chat(self, messages, **kwargs):
            self.calls.append({"messages": messages, **kwargs})
            await asyncio.sleep(10)
            return LLMResult(content="不应返回")

    async def scenario():
        settings = replace(
            get_settings(),
            demo_mode=True,
            agent_timeout_seconds=1,
            agent_max_rounds=8,
        )
        service = _service(settings)
        service.llm = SlowLLM([])

        async def emit(event, data):
            return None

        started = time.monotonic()
        try:
            with pytest.raises(AgentError) as excinfo:
                await service._run_tool_loop([], _intake(3), emit, mode="generate")
        finally:
            await service.close()
        elapsed = time.monotonic() - started

        assert elapsed < 2.5
        assert "超时" in str(excinfo.value)
        assert "缩短行程天数" not in str(excinfo.value)

    asyncio.run(scenario())


def test_agent_tool_call_respects_total_deadline(monkeypatch):
    async def scenario():
        monkeypatch.setattr(agent_module, "_SUBMIT_RESERVE_SECONDS", 0.0)
        monkeypatch.setattr(agent_module, "_MIN_RESEARCH_SECONDS", 0.0)
        settings = replace(
            get_settings(),
            demo_mode=True,
            agent_timeout_seconds=1,
            tool_timeout_seconds=30,
            agent_max_rounds=8,
        )
        service = _service(settings)

        async def slow_tool(call, intake, current):
            await asyncio.sleep(10)
            return {"pois": []}

        service._execute_tool = slow_tool
        service.llm = FakeLLM(
            [
                LLMResult(
                    tool_calls=[
                        ToolCall(
                            id="slow-search",
                            name="web_search",
                            arguments={"query": "成都旅行攻略"},
                        )
                    ]
                )
            ]
        )

        async def emit(event, data):
            return None

        started = time.monotonic()
        try:
            with pytest.raises(AgentError, match="超时"):
                await service._run_tool_loop([], _intake(3), emit, mode="generate")
        finally:
            await service.close()
        elapsed = time.monotonic() - started

        assert elapsed < 2.5

    asyncio.run(scenario())



def test_parse_submitted_plan_rejects_truncated_tool_arguments():
    with pytest.raises(AgentError, match="不是合法 JSON") as excinfo:
        agent_module._parse_submitted_plan({"_raw": '{"title": "成都'})
    assert "长度 13" in str(excinfo.value)


def test_parse_submitted_plan_accepts_json_encoded_itinerary():
    plan = asyncio.run(_valid_plan(2))
    payload = {"itinerary": json.dumps(plan.model_dump(mode="json"), ensure_ascii=False)}
    parsed = agent_module._parse_submitted_plan(payload)
    assert parsed.title == plan.title
    assert len(parsed.days) == 2


def test_edit_whitelist_keeps_pois_from_existing_plan():
    plan = asyncio.run(_valid_plan(2))

    async def scenario():
        service = _service(replace(get_settings(), demo_mode=True))
        try:
            allowed = service._allowed_poi_ids(plan)
        finally:
            await service.close()

        plan_ids = {
            item.poi.amap_id
            for day in plan.days
            for item in day.items
            if item.poi is not None
        }
        assert plan_ids
        assert plan_ids <= allowed

    asyncio.run(scenario())


def test_final_submit_repairs_validation_failure_once(monkeypatch):
    valid = asyncio.run(_valid_plan(3))
    invalid = asyncio.run(_valid_plan(2))

    async def scenario():
        monkeypatch.setattr(agent_module, "_MIN_SUBMIT_RETRY_SECONDS", 0.0)
        monkeypatch.setattr(agent_module, "_SUBMIT_RESERVE_SECONDS", 0.8)
        monkeypatch.setattr(agent_module, "_MIN_RESEARCH_SECONDS", 0.3)
        settings = replace(
            get_settings(),
            demo_mode=True,
            agent_timeout_seconds=1,
            agent_max_rounds=8,
        )
        service = _service(settings)
        service.toolbox.preload_city("成都")
        service.llm = FakeLLM([_submit(invalid, "bad"), _submit(valid, "good")])
        events = []

        async def emit(event, data):
            events.append((event, data))

        try:
            result = await service._run_tool_loop([], _intake(3), emit, mode="generate")
        finally:
            await service.close()

        assert result.plan is not None
        assert len(service.llm.calls) == 2
        assert any(event == "status" and data.get("phase") == "repairing" for event, data in events)
        retry_prompt = service.llm.calls[1]["messages"][-1]["content"]
        assert "未通过校验" in retry_prompt
        assert "submit_itinerary" in retry_prompt

    asyncio.run(scenario())


def test_parse_submitted_plan_fills_missing_destination_and_title():
    plan = asyncio.run(_valid_plan(2))
    payload = plan.model_dump(mode="json")
    payload.pop("destination")
    payload.pop("title")
    intake = _intake(2)

    parsed = agent_module._parse_submitted_plan({"itinerary": payload}, intake)

    assert parsed.destination == intake.destination
    assert parsed.title == f"{intake.destination}{intake.days}日行程"

def test_submit_schema_only_requires_poi_id():
    submit = next(
        tool for tool in tool_specs() if tool["function"]["name"] == "submit_itinerary"
    )
    poi_schema = submit["function"]["parameters"]["$defs"]["POI"]

    assert poi_schema["required"] == ["amap_id"]
    assert set(poi_schema["properties"]) == {"amap_id"}


def test_parse_submitted_plan_hydrates_slim_poi_from_toolbox():
    async def scenario():
        plan = await _valid_plan(2)
        settings = replace(get_settings(), demo_mode=True)
        toolbox = ToolBox(settings)
        try:
            toolbox.preload_city("成都")
            payload = plan.model_dump(mode="json")
            expected = {}
            for day in payload["days"]:
                for item in day["items"]:
                    poi = item.get("poi")
                    if poi:
                        expected[poi["amap_id"]] = poi
                        item["poi"] = {"amap_id": poi["amap_id"]}

            parsed = agent_module._parse_submitted_plan(
                {"itinerary": payload}, _intake(2), toolbox
            )
            hydrated = [
                item.poi
                for day in parsed.days
                for item in day.items
                if item.poi is not None
            ]
            assert hydrated
            for poi in hydrated:
                assert poi.lng == expected[poi.amap_id]["lng"]
                assert poi.lat == expected[poi.amap_id]["lat"]
                assert poi.address == expected[poi.amap_id]["address"]
        finally:
            await toolbox.close()

    asyncio.run(scenario())
