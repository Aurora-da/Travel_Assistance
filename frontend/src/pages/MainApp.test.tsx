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
  getTrips,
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
    getTrips: vi.fn(),
    getConfig: vi.fn(),
    streamChat: vi.fn(),
    patchItinerary: vi.fn(),
    undoTrip: vi.fn(),
    shareTrip: vi.fn(),
  };
});

const mockedCreateTrip = vi.mocked(createTrip);
const mockedGetTrip = vi.mocked(getTrip);
const mockedGetTrips = vi.mocked(getTrips);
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
    mockedGetTrips.mockResolvedValue([]);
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

  it("opens trip history and switches to another trip", async () => {
    const user = userEvent.setup();
    localStorage.setItem("ta_trip_id", "trip-current");
    const current = makeTrip({ id: "trip-current", title: "当前成都行程" });
    const olderItinerary = { ...sampleItinerary, title: "杭州五日行程", destination: "杭州" };
    const older = makeTrip({
      id: "trip-older",
      title: "杭州五日行程",
      intake: { ...sampleIntake, destination: "杭州", days: 5 },
      itinerary: olderItinerary,
    });
    mockedGetTrip.mockImplementation(async (id) => (id === "trip-older" ? older : current));
    mockedGetTrips.mockResolvedValue([
      {
        id: "trip-current",
        title: "当前成都行程",
        status: "ready",
        version: 2,
        destination: "成都",
        start_date: "2026-12-01",
        days: 4,
        travelers: 2,
        has_itinerary: true,
        updated_at: "2026-11-16T10:00:00Z",
      },
      {
        id: "trip-older",
        title: "杭州五日行程",
        status: "ready",
        version: 1,
        destination: "杭州",
        start_date: "2026-11-20",
        days: 5,
        travelers: 2,
        has_itinerary: true,
        updated_at: "2026-11-20T10:00:00Z",
      },
    ]);

    renderApp();
    expect(await screen.findByText(sampleItinerary.title)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "我的行程" }));
    const dialog = await screen.findByRole("dialog", { name: "我的行程" });
    expect(within(dialog).getByText("杭州五日行程")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "切换到行程：杭州五日行程" }));

    await waitFor(() => expect(mockedGetTrip).toHaveBeenCalledWith("trip-older"));
    expect(await screen.findByRole("heading", { name: "杭州五日行程" })).toBeInTheDocument();
    expect(localStorage.getItem("ta_trip_id")).toBe("trip-older");
  });

  it("creates a fresh trip from history", async () => {
    const user = userEvent.setup();
    localStorage.setItem("ta_trip_id", "trip-current");
    mockedGetTrip.mockResolvedValue(makeTrip({ id: "trip-current" }));

    renderApp();
    expect(await screen.findByText(sampleItinerary.title)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "我的行程" }));
    const dialog = await screen.findByRole("dialog", { name: "我的行程" });
    await user.click(within(dialog).getByRole("button", { name: "新建旅行计划" }));

    await waitFor(() => expect(mockedCreateTrip).toHaveBeenCalledTimes(1));
    expect(localStorage.getItem("ta_trip_id")).toBe("trip-1");
    expect(await screen.findByLabelText("目的地")).toBeInTheDocument();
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


