import { describe, expect, it } from "vitest";
import { applyChatEvent, createSSEParser, initialChatState } from "./sse";

describe("createSSEParser", () => {
  it("parses events split across chunks", () => {
    const feed = createSSEParser();
    expect(feed('event: status\ndata: {"text":"正在')).toEqual([]);
    expect(feed('理解"}\n\n')).toEqual([
      { event: "status", data: { text: "正在理解" } },
    ]);
  });

  it("supports multiple data lines and ignores comments", () => {
    const feed = createSSEParser();
    const events = feed(': keep-alive\nevent: message_delta\ndata: {"delta":"你好"}\n\ndata: {"delta":"，世界"}\n\n');
    expect(events).toEqual([
      { event: "message_delta", data: { delta: "你好" } },
      { event: "message", data: { delta: "，世界" } },
    ]);
  });

  it("falls back to raw text when JSON is malformed", () => {
    const feed = createSSEParser();
    expect(feed("event: error\ndata: 服务异常\n\n")).toEqual([
      { event: "error", data: { raw: "服务异常" } },
    ]);
  });
});

describe("applyChatEvent", () => {
  it("accumulates status and assistant deltas", () => {
    let state = applyChatEvent(initialChatState, {
      event: "status",
      data: { phase: "researching", text: "正在检索" },
    });
    state = applyChatEvent(state, { event: "message_delta", data: { delta: "你好" } });
    state = applyChatEvent(state, { event: "message_delta", data: { delta: "，行程已生成" } });
    expect(state.status).toBe("正在检索");
    expect(state.phase).toBe("researching");
    expect(state.streamingText).toBe("你好，行程已生成");
  });

  it("records itinerary version, errors and completion", () => {
    let state = applyChatEvent(initialChatState, { event: "itinerary", data: { version: 3 } });
    expect(state.itineraryVersion).toBe(3);
    expect(state.phase).toBe("complete");
    state = applyChatEvent(state, { event: "error", data: { message: "工具超时" } });
    expect(state.error).toBe("工具超时");
    expect(state.status).toBe("");
    state = applyChatEvent(state, { event: "done", data: {} });
    expect(state.finished).toBe(true);
  });
});
