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
