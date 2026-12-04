import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { initialChatState } from "../lib/sse";
import { makeTrip, sampleIntake } from "../test/fixtures";
import { ChatPanel } from "./ChatPanel";

describe("ChatPanel", () => {
  it("renders assistant replies as formatted markdown instead of raw text", () => {
    render(
      <ChatPanel
        trip={makeTrip()}
        intake={sampleIntake}
        missingFields={[]}
        maxDays={7}
        messages={[
          {
            id: 1,
            role: "assistant",
            content: "**D1 黄河线**\n\n- 泺口浮桥\n- 黄河百里风景区",
            created_at: "2026-11-20T10:00:00Z",
          },
        ]}
        chatState={initialChatState}
        busy={false}
        error={null}
        onSend={vi.fn()}
        onIntakeChange={vi.fn()}
        onSave={vi.fn()}
        onGenerate={vi.fn()}
      />,
    );

    expect(screen.getByText("D1 黄河线").tagName).toBe("STRONG");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.queryByText(/\*\*/)).not.toBeInTheDocument();
  });

  it("offers copy, quote and regenerate actions under assistant replies", async () => {
    const user = userEvent.setup();
    const onEditMessage = vi.fn();
    const reply = "**D1 黄河线**\n\n- 泺口浮桥";
    render(
      <ChatPanel
        trip={makeTrip()}
        intake={sampleIntake}
        missingFields={[]}
        maxDays={7}
        messages={[
          {
            id: 5,
            role: "user",
            content: "第二天太赶了",
            created_at: "2026-11-20T10:00:00Z",
          },
          {
            id: 6,
            role: "assistant",
            content: reply,
            events: { action: "generate" },
            created_at: "2026-11-20T10:01:00Z",
          },
        ]}
        chatState={initialChatState}
        busy={false}
        error={null}
        onSend={vi.fn()}
        onEditMessage={onEditMessage}
        onIntakeChange={vi.fn()}
        onSave={vi.fn()}
        onGenerate={vi.fn()}
      />,
    );

    const actions = screen.getByRole("group", { name: "回答操作" });
    await user.click(within(actions).getByRole("button", { name: "复制" }));
    expect(await navigator.clipboard.readText()).toBe(reply);
    expect(await within(actions).findByRole("button", { name: "已复制" })).toBeInTheDocument();

    await user.click(within(actions).getByRole("button", { name: "引用" }));
    expect(screen.getByLabelText("对话输入")).toHaveValue("> **D1 黄河线**\n> \n> - 泺口浮桥\n\n");

    await user.click(within(actions).getByRole("button", { name: "重新生成" }));
    expect(onEditMessage).toHaveBeenCalledWith(5, "第二天太赶了", { forceGenerate: true });
  });

  it("keeps the assistant header free of status and preference labels", () => {
    render(
      <ChatPanel
        trip={makeTrip()}
        intake={sampleIntake}
        missingFields={[]}
        maxDays={7}
        messages={[]}
        chatState={initialChatState}
        busy={false}
        error={null}
        onSend={vi.fn()}
        onIntakeChange={vi.fn()}
        onSave={vi.fn()}
        onGenerate={vi.fn()}
      />,
    );

    expect(screen.getByRole("heading", { name: "随行行程助手" })).toBeInTheDocument();
    expect(screen.queryByText(/在线/)).not.toBeInTheDocument();
    expect(screen.queryByText(/只推荐可核验的地点/)).not.toBeInTheDocument();
    expect(screen.queryByText("适中 · 舒适")).not.toBeInTheDocument();
    expect(screen.queryByText(/上海 → 成都/)).not.toBeInTheDocument();

    const header = screen.getByRole("heading", { name: "随行行程助手" }).closest("header");
    expect(header).not.toBeNull();
    expect(within(header!).getByRole("button", { name: /调整偏好/ })).toBeInTheDocument();
  });

  it("renders suggestions above the input before a conversation starts", () => {
    render(
      <ChatPanel
        trip={makeTrip()}
        intake={sampleIntake}
        missingFields={[]}
        maxDays={7}
        messages={[]}
        chatState={initialChatState}
        busy={false}
        error={null}
        onSend={vi.fn()}
        onIntakeChange={vi.fn()}
        onSave={vi.fn()}
        onGenerate={vi.fn()}
      />,
    );

    const messageList = screen.getByTestId("chat-message-list");
    const suggestions = screen.getByRole("region", { name: "为你推荐" });
    expect(within(suggestions).getByText("为你推荐")).toBeInTheDocument();

    const firstSuggestion = within(suggestions).getByRole("button", { name: /第二天太赶了/ });
    expect(firstSuggestion.parentElement?.className).toContain("flex-col");
    expect(firstSuggestion.className).toContain("rounded-full");

    // Suggestions sit directly above the composer, outside the message list.
    expect(messageList).not.toContainElement(suggestions);
    expect(suggestions.parentElement?.nextElementSibling?.tagName).toBe("FORM");
    expect(suggestions.className).not.toContain("ml-9");
  });

  it("hides suggestions once the conversation has started", () => {
    render(
      <ChatPanel
        trip={makeTrip()}
        intake={sampleIntake}
        missingFields={[]}
        maxDays={7}
        messages={[
          {
            id: 1,
            role: "user",
            content: "第二天太赶了，帮我轻松一点",
            created_at: "2026-11-20T10:00:00Z",
          },
        ]}
        chatState={initialChatState}
        busy={false}
        error={null}
        onSend={vi.fn()}
        onIntakeChange={vi.fn()}
        onSave={vi.fn()}
        onGenerate={vi.fn()}
      />,
    );

    expect(screen.queryByRole("region", { name: "为你推荐" })).not.toBeInTheDocument();
  });

  it("offers a stop button while the assistant is replying", async () => {
    const user = userEvent.setup();
    const onStop = vi.fn();
    render(
      <ChatPanel
        trip={makeTrip()}
        intake={sampleIntake}
        missingFields={[]}
        maxDays={7}
        messages={[]}
        chatState={{ ...initialChatState, status: "正在检索地点..." }}
        busy
        error={null}
        onSend={vi.fn()}
        onStop={onStop}
        onIntakeChange={vi.fn()}
        onSave={vi.fn()}
        onGenerate={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "终止对话" }));
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it("edits a user message and asks to run it again", async () => {
    const user = userEvent.setup();
    const onEditMessage = vi.fn();
    render(
      <ChatPanel
        trip={makeTrip()}
        intake={sampleIntake}
        missingFields={[]}
        maxDays={7}
        messages={[
          {
            id: 5,
            role: "user",
            content: "第二天太赶了",
            created_at: "2026-11-20T10:00:00Z",
          },
        ]}
        chatState={initialChatState}
        busy={false}
        error={null}
        onSend={vi.fn()}
        onEditMessage={onEditMessage}
        onIntakeChange={vi.fn()}
        onSave={vi.fn()}
        onGenerate={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "修改这条消息" }));
    const editor = screen.getByLabelText("修改对话内容");
    expect(editor).toHaveValue("第二天太赶了");

    await user.clear(editor);
    await user.type(editor, "第三天太赶了");
    await user.click(screen.getByRole("button", { name: "重新执行" }));

    expect(onEditMessage).toHaveBeenCalledWith(5, "第三天太赶了");
  });
});
