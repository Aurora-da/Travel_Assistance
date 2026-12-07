from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

import httpx

from app.core.config import Settings


class LLMError(RuntimeError):
    pass


@dataclass
class ToolCall:
    id: str
    name: str
    arguments: Dict[str, Any]


@dataclass
class LLMResult:
    content: str = ""
    tool_calls: List[ToolCall] = field(default_factory=list)
    prompt_tokens: int = 0
    completion_tokens: int = 0
    model: str = ""
    finish_reason: str = ""


# 对结构损坏的工具参数进行最后兜底修复。DeepSeek
# 偶尔会在超长 JSON 中产生多余引号、全角标点或缺失逗号，
# 此处修复后的结果仍必须通过
# Pydantic 和 POI 白名单校验，才能到达用户。
try:  # pragma: no cover - import guard for minimal environments
    from json_repair import repair_json as _repair_json
except ImportError:  # pragma: no cover
    _repair_json = None


def _attempt_json_loads(raw_args: str):
    """先按严格 JSON 解析，失败后允许控制字符等宽松格式再尝试一次。"""
    try:
        return json.loads(raw_args)
    except json.JSONDecodeError:
        return json.loads(raw_args, strict=False)


def _parse_arguments(raw_args, finish_reason: str):
    """解析工具参数，并兼容常见的大模型 JSON 格式问题。"""
    if not isinstance(raw_args, str):
        return raw_args
    try:
        return _attempt_json_loads(raw_args)
    except json.JSONDecodeError as strict_error:
        repair_detail = None
        if _repair_json is not None:
            try:
                repaired = _repair_json(raw_args)
                value = json.loads(repaired, strict=False)
                if isinstance(value, (dict, list)):
                    return value
            except Exception as repair_error:  # json_repair 仅作尽力修复
                repair_detail = f"{type(repair_error).__name__}: {repair_error}"
        snippet = raw_args[
            max(0, strict_error.pos - 60) : strict_error.pos + 60
        ]
        payload = {
            "_raw": raw_args,
            "_finish_reason": finish_reason,
            "_raw_error": f"{strict_error.msg} at {strict_error.pos}",
            "_raw_snippet": snippet,
        }
        if repair_detail:
            payload["_raw_error_after_repair"] = repair_detail
        return payload

class LLMClient:
    def __init__(self, settings: Settings) -> None:
        """初始化 DeepSeek 客户端和带超时的异步 HTTP 连接。"""
        self.settings = settings
        self._client = httpx.AsyncClient(timeout=settings.agent_timeout_seconds)

    async def close(self) -> None:
        """关闭底层异步 HTTP 客户端，释放连接池资源。"""
        await self._client.aclose()

    async def chat(
        self,
        messages: List[dict],
        tools: Optional[List[dict]] = None,
        tool_choice: Any = "auto",
        model: Optional[str] = None,
        temperature: float = 0.3,
        max_tokens: int = 6000,
        extra_body: Optional[Dict[str, Any]] = None,
    ) -> LLMResult:
        """调用 DeepSeek 聊天补全接口，并把文本、工具调用和 token 用量转换成统一结果。"""
        if not self.settings.deepseek_api_key:
            raise LLMError("未配置 DeepSeek API Key")
        resolved_model = model or self.settings.deepseek_model
        payload: Dict[str, Any] = {
            "model": resolved_model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "stream": False,
        }
        if tools:
            payload["tools"] = tools
            payload["tool_choice"] = tool_choice
        payload.update(self.settings.deepseek_extra_body)
        if extra_body:
            payload.update(extra_body)
        try:
            response = await self._client.post(
                f"{self.settings.deepseek_base_url}/chat/completions",
                headers={
                    "Authorization": f"Bearer {self.settings.deepseek_api_key}",
                    "Content-Type": "application/json",
                },
                json=payload,
            )
            response.raise_for_status()
            data = response.json()
        except httpx.HTTPStatusError as exc:
            detail = exc.response.text[:300]
            raise LLMError(f"模型调用失败（{exc.response.status_code}）: {detail}") from exc
        except (httpx.HTTPError, ValueError) as exc:
            raise LLMError(f"模型调用失败: {exc}") from exc

        choices = data.get("choices") or []
        if not choices:
            raise LLMError("模型返回为空")
        choice = choices[0] or {}
        message = choice.get("message") or {}
        finish_reason = str(choice.get("finish_reason") or "")
        calls: List[ToolCall] = []
        for index, call in enumerate(message.get("tool_calls") or []):
            function = call.get("function") or {}
            raw_args = function.get("arguments") or "{}"
            arguments = _parse_arguments(raw_args, finish_reason)
            calls.append(
                ToolCall(
                    id=str(call.get("id") or f"call-{index}"),
                    name=str(function.get("name") or ""),
                    arguments=arguments if isinstance(arguments, dict) else {"value": arguments},
                )
            )
        usage = data.get("usage") or {}
        return LLMResult(
            content=str(message.get("content") or ""),
            tool_calls=calls,
            prompt_tokens=int(usage.get("prompt_tokens") or 0),
            completion_tokens=int(usage.get("completion_tokens") or 0),
            model=str(data.get("model") or payload["model"]),
            finish_reason=finish_reason,
        )

    async def chat_json(self, messages: List[dict], model: Optional[str] = None) -> dict:
        """要求模型只输出 JSON 对象，并去掉可能的 Markdown 代码块后解析。"""
        payload_messages = list(messages)
        payload_messages.append({"role": "system", "content": "只输出一个合法 JSON 对象，不要输出 Markdown 代码块。"})
        result = await self.chat(
            payload_messages,
            model=model or self.settings.deepseek_fallback_model,
            temperature=0.0,
            max_tokens=800,
        )
        content = result.content.strip()
        if content.startswith("```"):
            content = content.strip("`")
            if content.startswith("json"):
                content = content[4:].strip()
        try:
            value = json.loads(content)
        except json.JSONDecodeError as exc:
            raise LLMError("模型未返回合法 JSON") from exc
        if not isinstance(value, dict):
            raise LLMError("模型返回的 JSON 不是对象")
        return value
