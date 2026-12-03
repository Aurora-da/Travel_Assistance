import { render, screen, within } from "@testing-library/react";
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
});
