import type { SSEEvent } from "../types";

export interface ChatState {
  status: string;
  phase: string;
  streamingText: string;
  error: string | null;
  itineraryVersion: number | null;
  finished: boolean;
}

export const initialChatState: ChatState = {
  status: "",
  phase: "",
  streamingText: "",
  error: null,
  itineraryVersion: null,
  finished: false,
};

/** 为 `text/event-stream` 线格式创建有状态解析器。 */
export function createSSEParser() {
  let buffer = "";

  return function feed(chunk: string): SSEEvent[] {
    // 网络分块不一定按完整 SSE 事件边界到达，先累积再按空行切分事件。
    buffer += chunk.replace(/\r\n/g, "\n");
    const events: SSEEvent[] = [];
    let boundary = buffer.indexOf("\n\n");
    while (boundary >= 0) {
      const block = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      const parsed = parseBlock(block);
      if (parsed) events.push(parsed);
      boundary = buffer.indexOf("\n\n");
    }
    return events;
  };
}

/** 解析单个 SSE 事件块，提取事件名与 JSON 数据。 */
function parseBlock(block: string): SSEEvent | null {
  let event = "message";
  const dataLines: string[] = [];
  for (const rawLine of block.split("\n")) {
    const line = rawLine.trimEnd();
    if (!line || line.startsWith(":")) continue;
    if (line.startsWith("event:")) {
      event = line.slice(6).trim();
    } else if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).trimStart());
    }
  }
  if (dataLines.length === 0) return null;
  // 同一事件的多行 data 按 SSE 规范使用换行拼接。
  const raw = dataLines.join("\n");
  try {
    return { event, data: JSON.parse(raw) as Record<string, unknown> };
  } catch {
    return { event, data: { raw } };
  }
}

/** 持续读取响应流，并把解析出的事件逐个交给回调。 */
export async function consumeSSE(
  response: Response,
  onEvent: (event: SSEEvent) => void,
): Promise<void> {
  if (!response.body) {
    throw new Error("浏览器不支持流式响应");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const feed = createSSEParser();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      // stream: true 会保留跨分块的多字节字符，避免中文被截断。
      for (const event of feed(decoder.decode(value, { stream: true }))) {
        onEvent(event);
      }
    }
  } finally {
    reader.releaseLock();
  }
}

/** 将 Agent SSE 事件转换为 UI 状态的纯 reducer。 */
export function applyChatEvent(state: ChatState, event: SSEEvent): ChatState {
  const data = event.data ?? {};
  switch (event.event) {
    case "status":
      return {
        ...state,
        status: String(data.text ?? ""),
        phase: String(data.phase ?? ""),
      };
    case "message_delta":
      return { ...state, streamingText: state.streamingText + String(data.delta ?? "") };
    case "itinerary":
      return {
        ...state,
        itineraryVersion: Number(data.version ?? state.itineraryVersion ?? 0),
        status: "行程已更新，正在完成校验...",
        phase: "complete",
      };
    case "error":
      return { ...state, error: String(data.message ?? "生成失败，请重试"), status: "" };
    case "done":
      return { ...state, finished: true, status: "" };
    default:
      return state;
  }
}
