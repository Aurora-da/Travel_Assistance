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

  it("lists replacement suggestions in a fixed left column", () => {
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

    const sidebar = screen.getByRole("complementary", { name: "对换建议" });
    expect(within(sidebar).getByText("对换建议")).toBeInTheDocument();

    const firstSuggestion = within(sidebar).getByRole("button", { name: /第二天太赶了/ });
    expect(firstSuggestion.parentElement?.className).toContain("flex-col");

    // The suggestions sit before the message list, so the conversation flows
    // top-down to their right instead of stacking from the bottom.
    const messageList = screen.getByTestId("chat-message-list");
    expect(sidebar.nextElementSibling).toBe(messageList);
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
