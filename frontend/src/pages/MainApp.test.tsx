import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MainApp } from "./MainApp";
import {
  ApiError,
  createTrip,
  getConfig,
  getTrip,
  patchItinerary,
  shareTrip,
  streamChat,
  undoTrip,
} from "../api";
import { makeTrip, sampleIntake, sampleItinerary } from "../test/fixtures";

vi.mock("../api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api")>();
  return {
    ...actual,
    createTrip: vi.fn(),
    getTrip: vi.fn(),
    getConfig: vi.fn(),
    streamChat: vi.fn(),
    patchItinerary: vi.fn(),
    undoTrip: vi.fn(),
    shareTrip: vi.fn(),
  };
});

const mockedCreateTrip = vi.mocked(createTrip);
const mockedGetTrip = vi.mocked(getTrip);
const mockedConfig = vi.mocked(getConfig);
const mockedStreamChat = vi.mocked(streamChat);
const mockedPatch = vi.mocked(patchItinerary);
const mockedUndo = vi.mocked(undoTrip);
const mockedShare = vi.mocked(shareTrip);

function renderApp() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MainApp />
    </QueryClientProvider>,
  );
}

const draftTrip = makeTrip({
  status: "draft",
  version: 0,
  title: "新的旅行计划",
  itinerary: null,
  intake: { ...sampleIntake, destination: null },
  missing_fields: ["destination"],
  messages: [{ id: 1, role: "assistant", content: "你好，我是你的旅行助手。", created_at: "2026-11-16T10:00:00Z" }],
});

describe("MainApp", () => {
  beforeEach(() => {
    mockedConfig.mockResolvedValue({
      demo_mode: true,
      amap_js_key: null,
      amap_security_code: null,
      max_days: 7,
      pdf_enabled: true,
    });
    mockedCreateTrip.mockResolvedValue(draftTrip);
    mockedUndo.mockResolvedValue(makeTrip({ version: 1 }));
    mockedShare.mockResolvedValue({ token: "share-token", url: "http://localhost:5173/s/share-token" });
  });

  it("fills intake and streams a generated itinerary", async () => {
    const user = userEvent.setup();
    mockedStreamChat.mockImplementation(async (_tripId, _body, onEvent) => {
      onEvent({ event: "status", data: { text: "正在规划行程..." } });
      onEvent({ event: "itinerary", data: { version: 1, itinerary: sampleItinerary } });
      onEvent({ event: "message_delta", data: { delta: "已为你生成成都行程。" } });
      onEvent({
        event: "done",
        data: {
          action: "generate",
          trip: makeTrip({
            version: 1,
            messages: [
              { id: 1, role: "assistant", content: "你好，我是你的旅行助手。", created_at: "2026-11-16T10:00:00Z" },
              { id: 2, role: "user", content: "按这些信息开始生成行程", created_at: "2026-11-16T10:01:00Z" },
              { id: 3, role: "assistant", content: "已为你生成成都行程。", created_at: "2026-11-16T10:02:00Z" },
            ],
          }),
        },
      });
    });

    renderApp();
    expect(await screen.findByText("你好，我是你的旅行助手。")).toBeInTheDocument();

    await user.type(screen.getByLabelText("目的地"), "成都");
    expect(screen.getByText("信息完整")).toBeInTheDocument();
    await user.click(within(screen.getByRole("region", { name: "旅行信息" })).getByRole("button", { name: /生成行程/ }));

    await waitFor(() => expect(mockedStreamChat).toHaveBeenCalledTimes(1));
    const [, body] = mockedStreamChat.mock.calls[0];
    expect(body.force_generate).toBe(true);
    expect(body.intake_patch?.destination).toBe("成都");

    expect(await screen.findByText(sampleItinerary.title)).toBeInTheDocument();
    expect(await screen.findByText("已为你生成成都行程。")).toBeInTheDocument();
    expect(screen.getByText(/行程已生成，可以手动微调/)).toBeInTheDocument();
    // 首份行程生成后，信息表单自动收起，把空间让给对话与行程。
    await waitFor(() => expect(screen.getByRole("button", { expanded: false })).toBeInTheDocument());
    expect(screen.queryByLabelText("目的地")).not.toBeInTheDocument();
  });

  it("surfaces a 409 version conflict and refreshes", async () => {
    const user = userEvent.setup();
    localStorage.setItem("ta_trip_id", "trip-1");
    mockedGetTrip.mockResolvedValue(makeTrip());
    mockedPatch.mockRejectedValue(new ApiError("行程已更新，请刷新后再试", 409, "version_conflict", [], 3));

    renderApp();
    expect(await screen.findByText(sampleItinerary.title)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "删除武侯祠" }));
    await waitFor(() => expect(mockedPatch).toHaveBeenCalledWith("trip-1", 2, [{ op: "remove_item", item_id: "item-a" }]));
    expect(await screen.findByText("行程已更新，请刷新后再试")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /刷新到最新版本/ }));
    await waitFor(() => expect(mockedGetTrip).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("已同步到最新版本")).toBeInTheDocument();
  });

  it("sends conversation edits through the streaming endpoint", async () => {
    const user = userEvent.setup();
    localStorage.setItem("ta_trip_id", "trip-1");
    mockedGetTrip.mockResolvedValue(makeTrip());
    mockedStreamChat.mockImplementation(async (_tripId, _body, onEvent) => {
      onEvent({ event: "message_delta", data: { delta: "已帮你减少一个景点。" } });
      onEvent({
        event: "done",
        data: {
          action: "edit",
          trip: makeTrip({
            version: 3,
            messages: [
              { id: 1, role: "assistant", content: "你好，我是你的旅行助手。", created_at: "2026-11-16T10:00:00Z" },
              { id: 2, role: "user", content: "第二天太赶了", created_at: "2026-11-16T10:01:00Z" },
              { id: 3, role: "assistant", content: "已帮你减少一个景点。", created_at: "2026-11-16T10:02:00Z" },
            ],
          }),
        },
      });
    });

    renderApp();
    expect(await screen.findByText(sampleItinerary.title)).toBeInTheDocument();

    await user.type(screen.getByLabelText("对话输入"), "第二天太赶了");
    await user.click(screen.getByRole("button", { name: "发送" }));

    await waitFor(() => expect(mockedStreamChat).toHaveBeenCalledWith(
      "trip-1",
      expect.objectContaining({ message: "第二天太赶了" }),
      expect.any(Function),
    ));
    expect(await screen.findByText("已帮你减少一个景点。")).toBeInTheDocument();
  });
});


