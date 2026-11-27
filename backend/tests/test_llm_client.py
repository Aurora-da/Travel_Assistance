from __future__ import annotations

import asyncio
import json
from dataclasses import replace

import httpx
import respx

from app.config import get_settings
from app.services.llm import LLMClient


def test_chat_lets_call_specific_extra_body_override_defaults():
    settings = replace(
        get_settings(),
        deepseek_api_key="test-key",
        deepseek_base_url="https://api.deepseek.com",
        deepseek_model="deepseek-v4-flash",
        deepseek_extra_body={"thinking": {"type": "enabled"}},
    )

    async def scenario():
        client = LLMClient(settings)
        try:
            with respx.mock(base_url="https://api.deepseek.com") as mock:
                route = mock.post("/chat/completions").mock(
                    return_value=httpx.Response(
                        200,
                        json={
                            "choices": [{"message": {"content": "ok"}}],
                            "usage": {"prompt_tokens": 1, "completion_tokens": 1},
                        },
                    )
                )
                await client.chat(
                    [{"role": "user", "content": "hi"}],
                    extra_body={"thinking": {"type": "disabled"}},
                )
                payload = json.loads(route.calls[0].request.content)
                assert payload["thinking"] == {"type": "disabled"}
                assert payload["model"] == "deepseek-v4-flash"
        finally:
            await client.close()

    asyncio.run(scenario())

def test_chat_forces_flash_even_when_caller_overrides_model():
    settings = replace(
        get_settings(),
        deepseek_api_key="test-key",
        deepseek_base_url="https://api.deepseek.com",
        deepseek_model="deepseek-v4-pro",
        deepseek_fallback_model="deepseek-v4-pro",
        deepseek_extra_body={},
    )

    async def scenario():
        client = LLMClient(settings)
        try:
            with respx.mock(base_url="https://api.deepseek.com") as mock:
                route = mock.post("/chat/completions").mock(
                    return_value=httpx.Response(
                        200,
                        json={
                            "choices": [{"message": {"content": "ok"}}],
                            "usage": {"prompt_tokens": 1, "completion_tokens": 1},
                        },
                    )
                )
                await client.chat(
                    [{"role": "user", "content": "hi"}],
                    model="deepseek-v4-pro",
                )
                payload = json.loads(route.calls[0].request.content)
                assert payload["model"] == "deepseek-v4-flash"
        finally:
            await client.close()

    asyncio.run(scenario())


def test_parse_arguments_repairs_stray_quote_after_number():
    from app.services.llm import _parse_arguments

    raw = '{"poi": {"lng": 121.492127, "lat": 31.233516", "name": "外滩"}}'
    parsed = _parse_arguments(raw, "tool_calls")

    assert parsed["poi"]["lat"] == 31.233516
    assert parsed["poi"]["name"] == "外滩"


def test_parse_arguments_repairs_missing_comma():
    from app.services.llm import _parse_arguments

    parsed = _parse_arguments('{"title": "成都" "days": []}', "tool_calls")

    assert parsed == {"title": "成都", "days": []}


def test_parse_arguments_keeps_diagnostic_for_real_malformed_json():
    from app.services.llm import _parse_arguments

    parsed = _parse_arguments("完全不是 JSON", "tool_calls")

    assert "_raw" in parsed
    assert parsed["_finish_reason"] == "tool_calls"
