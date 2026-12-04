import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { MainApp } from "./MainApp";
import {
  ApiError,
  copyTrip,
  createTrip,
  deleteAccount,
  deleteTrip,
  getConfig,
  getMe,
  getTrip,
  getTripFeedback,
  getTripProgress,
  getTripReminder,
  getTemplates,
  getTrips,
  logout,
  patchItinerary,
  putTripReminder,
  renameTrip,
  saveTripFeedback,
  saveTripAsTemplate,
  shareTrip,
  stopChat,
  streamChat,
  undoTrip,
  updateTripProgress,
  useTripTemplate,
  deleteTripTemplate,
  cancelCollaboration,
  createCollaborationInvite,
  createTripSuggestion,
  dismissTripSuggestion,
  getCollaborationTrip,
  getCollaborationTrips,
  joinCollaboration,
  removeCollaborationMember,
  streamAcceptSuggestion,
} from "../api";
import { makeTrip, sampleIntake, sampleItinerary } from "../test/fixtures";
import { addDays } from "../lib/format";
import { shanghaiToday } from "../lib/execution";

vi.mock("../api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api")>();
  return {
    ...actual,
    createTrip: vi.fn(),
    deleteTrip: vi.fn(),
    copyTrip: vi.fn(),
    getTrip: vi.fn(),
    getTrips: vi.fn(),
    getTemplates: vi.fn(),
    saveTripAsTemplate: vi.fn(),
    useTripTemplate: vi.fn(),
    deleteTripTemplate: vi.fn(),
    getConfig: vi.fn(),
    getMe: vi.fn(),
    logout: vi.fn(),
    deleteAccount: vi.fn(),
    streamChat: vi.fn(),
    patchItinerary: vi.fn(),
    renameTrip: vi.fn(),
    undoTrip: vi.fn(),
    shareTrip: vi.fn(),
    stopChat: vi.fn(),
    getTripFeedback: vi.fn(),
    getTripReminder: vi.fn(),
    putTripReminder: vi.fn(),
    saveTripFeedback: vi.fn(),
    getTripProgress: vi.fn(),
    updateTripProgress: vi.fn(),
    getCollaborationTrips: vi.fn(),
    getCollaborationTrip: vi.fn(),
    createCollaborationInvite: vi.fn(),
    cancelCollaboration: vi.fn(),
    joinCollaboration: vi.fn(),
    createTripSuggestion: vi.fn(),
    dismissTripSuggestion: vi.fn(),
    removeCollaborationMember: vi.fn(),
    streamAcceptSuggestion: vi.fn(),
  };
});

const mockedCreateTrip = vi.mocked(createTrip);
const mockedDeleteTrip = vi.mocked(deleteTrip);
const mockedCopyTrip = vi.mocked(copyTrip);
const mockedGetTrip = vi.mocked(getTrip);
const mockedGetTrips = vi.mocked(getTrips);
const mockedGetTemplates = vi.mocked(getTemplates);
const mockedSaveTemplate = vi.mocked(saveTripAsTemplate);
const mockedUseTemplate = vi.mocked(useTripTemplate);
const mockedDeleteTemplate = vi.mocked(deleteTripTemplate);
const mockedConfig = vi.mocked(getConfig);
const mockedGetMe = vi.mocked(getMe);
const mockedLogout = vi.mocked(logout);
const mockedDeleteAccount = vi.mocked(deleteAccount);
const mockedStreamChat = vi.mocked(streamChat);
const mockedPatch = vi.mocked(patchItinerary);
const mockedRenameTrip = vi.mocked(renameTrip);
const mockedUndo = vi.mocked(undoTrip);
const mockedShare = vi.mocked(shareTrip);
const mockedStopChat = vi.mocked(stopChat);
const mockedGetFeedback = vi.mocked(getTripFeedback);
const mockedGetReminder = vi.mocked(getTripReminder);
const mockedPutReminder = vi.mocked(putTripReminder);
const mockedSaveFeedback = vi.mocked(saveTripFeedback);
const mockedGetProgress = vi.mocked(getTripProgress);
const mockedUpdateProgress = vi.mocked(updateTripProgress);
const mockedGetCollaborationTrips = vi.mocked(getCollaborationTrips);
const mockedGetCollaborationTrip = vi.mocked(getCollaborationTrip);
const mockedCreateInvite = vi.mocked(createCollaborationInvite);
const mockedCancelCollaboration = vi.mocked(cancelCollaboration);
const mockedJoinCollaboration = vi.mocked(joinCollaboration);
const mockedCreateSuggestion = vi.mocked(createTripSuggestion);
const mockedDismissSuggestion = vi.mocked(dismissTripSuggestion);
const mockedRemoveMember = vi.mocked(removeCollaborationMember);
const mockedStreamAccept = vi.mocked(streamAcceptSuggestion);

function renderApp() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<MainApp />} />
          <Route path="/login" element={<div>登录页</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const signedInUser = {
  id: "user-1",
  email: "traveler@example.com",
  created_at: "2026-11-25T00:00:00Z",
  last_login_at: "2026-11-25T00:00:00Z",
};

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
    localStorage.clear();
    mockedConfig.mockResolvedValue({
      demo_mode: true,
      auth_enabled: true,
      amap_js_key: null,
      amap_security_code: null,
      max_days: 7,
      pdf_enabled: true,
    });
    mockedCreateTrip.mockResolvedValue(draftTrip);
    mockedDeleteTrip.mockResolvedValue();
    mockedGetMe.mockResolvedValue({ user: signedInUser, auth_enabled: true, trip_count: 1 });
    mockedGetTrip.mockResolvedValue(draftTrip);
    mockedGetTrips.mockResolvedValue([]);
    mockedGetTemplates.mockResolvedValue([]);
    mockedUndo.mockResolvedValue(makeTrip({ version: 1 }));
    mockedShare.mockResolvedValue({ token: "share-token", url: "http://localhost:5173/s/share-token" });
    mockedStopChat.mockResolvedValue(draftTrip);
    mockedGetFeedback.mockResolvedValue(null);
    mockedGetReminder.mockResolvedValue({
      enabled: false,
      daily_hour: 7,
      advance_days: 3,
      email: signedInUser.email,
      smtp_ready: true,
      unsubscribe_token: "token",
      recent_deliveries: [],
    });
    mockedPutReminder.mockResolvedValue({
      enabled: true,
      daily_hour: 7,
      advance_days: 3,
      email: signedInUser.email,
      smtp_ready: true,
      unsubscribe_token: "token",
      recent_deliveries: [],
    });
    mockedGetProgress.mockResolvedValue({ version: 2, items: [] });
    mockedGetCollaborationTrips.mockResolvedValue([]);
    mockedGetCollaborationTrip.mockResolvedValue({
      id: draftTrip.id,
      title: draftTrip.title,
      status: draftTrip.status,
      version: draftTrip.version,
      intake: draftTrip.intake,
      itinerary: null,
      role: "owner",
      owner_email: signedInUser.email,
      invite_url: null,
      members: [],
      suggestions: [],
      created_at: "2026-11-25T00:00:00Z",
      updated_at: "2026-11-25T00:00:00Z",
    });
    mockedCreateInvite.mockResolvedValue({
      token: "invite-token",
      url: "http://localhost:5173/j/invite-token",
    });
    mockedCancelCollaboration.mockResolvedValue();
    mockedJoinCollaboration.mockResolvedValue({ trip_id: draftTrip.id, role: "collaborator" });
    mockedCreateSuggestion.mockResolvedValue({
      id: 1,
      trip_id: draftTrip.id,
      body: "想让第二天轻松一点",
      status: "pending",
      author_user_id: "user-2",
      author_email: "friend@example.com",
      created_at: "2026-11-26T10:00:00Z",
    });
    mockedDismissSuggestion.mockResolvedValue({
      id: 1,
      trip_id: draftTrip.id,
      body: "想让第二天轻松一点",
      status: "dismissed",
      author_user_id: "user-2",
      author_email: "friend@example.com",
      created_at: "2026-11-26T10:00:00Z",
    });
    mockedRemoveMember.mockResolvedValue();
    mockedStreamAccept.mockResolvedValue();
    mockedUpdateProgress.mockImplementation(async (_tripId, itemId, status) => ({
      version: 2,
      items:
        status === "pending"
          ? []
          : [{ item_id: itemId, status, updated_at: "2026-11-27T10:00:00Z" }],
    }));
    mockedSaveFeedback.mockResolvedValue({
      id: 1,
      trip_id: "trip-1",
      itinerary_version: 2,
      rating: 5,
      day_index: null,
      reasons: [],
      comment: null,
      created_at: "2026-11-24T10:00:00Z",
      updated_at: "2026-11-24T10:00:00Z",
    });
  });

  it("opens the collaboration drawer from the trip header", async () => {
    const user = userEvent.setup();
    renderApp();

    await waitFor(() => expect(screen.getByRole("button", { name: "同行协作" })).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "同行协作" }));

    const dialog = await screen.findByRole("dialog", { name: "同行协作" });
    expect(within(dialog).getByRole("heading", { name: "一起看看这趟旅行" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "生成邀请链接" })).toBeInTheDocument();
    expect(mockedGetCollaborationTrip).toHaveBeenCalledWith(draftTrip.id);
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
    // 首份行程生成后，偏好面板自动关闭，把空间让给对话与行程。
    const adjustButton = screen.getByRole("button", { name: /调整偏好/ });
    await waitFor(() => expect(adjustButton).toHaveAttribute("aria-expanded", "false"));
    expect(screen.queryByLabelText("目的地")).not.toBeInTheDocument();
  });

  it("keeps the chat readable and opens preferences in a sheet", async () => {
    const user = userEvent.setup();
    localStorage.setItem("ta_trip_id", "trip-1");
    mockedGetTrip.mockResolvedValue(makeTrip());
    renderApp();

    expect(await screen.findByText("你好，我是你的旅行助手。")).toBeInTheDocument();
    expect(screen.queryByLabelText("目的地")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "随行行程助手" })).toBeInTheDocument();
    expect(screen.queryByText(/上海 → 成都/)).not.toBeInTheDocument();
    expect(screen.queryByText("当前行程")).not.toBeInTheDocument();
    expect(screen.queryByText("已就绪")).not.toBeInTheDocument();
    expect(screen.queryByText("全程估算")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /调整偏好/ }));
    const sheet = await screen.findByRole("dialog", { name: "把条件说清楚" });
    expect(within(sheet).getByLabelText("目的地")).toHaveValue("成都");

    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "把条件说清楚" })).not.toBeInTheDocument(),
    );
  });

  it("shows a visible right-side preview while the itinerary is being generated", async () => {
    const user = userEvent.setup();
    let releaseStream!: () => void;
    const waiting = new Promise<void>((resolve) => {
      releaseStream = resolve;
    });
    mockedStreamChat.mockImplementation(async (_tripId, _body, onEvent) => {
      onEvent({
        event: "status",
        data: { phase: "researching", text: "正在检索目的地景点与路线..." },
      });
      await waiting;
    });

    renderApp();
    expect(await screen.findByText("你好，我是你的旅行助手。")).toBeInTheDocument();

    await user.type(screen.getByLabelText("目的地"), "成都");
    await user.click(within(screen.getByRole("region", { name: "旅行信息" })).getByRole("button", { name: /生成行程/ }));

    const progress = await screen.findByRole("region", { name: "行程生成进度" });
    expect(within(progress).getByRole("heading", { name: /正在为成都生成 4 天行程/ })).toBeInTheDocument();
    expect(within(progress).getByText("正在检索目的地景点与路线...")).toBeInTheDocument();
    expect(within(progress).getByText("D1")).toBeInTheDocument();
    expect(within(progress).getByText("D2")).toBeInTheDocument();
    expect(within(progress).getByText("检索地点")).toBeInTheDocument();

    await act(async () => {
      releaseStream();
      await waiting;
    });
  });

  it("surfaces a 409 version conflict and refreshes", async () => {
    const user = userEvent.setup();
    localStorage.setItem("ta_trip_id", "trip-1");
    mockedGetTrip.mockResolvedValue(makeTrip());
    mockedPatch.mockRejectedValue(new ApiError("行程已更新，请刷新后再试", 409, "version_conflict", [], 3));

    renderApp();
    expect(await screen.findByText(sampleItinerary.title)).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "计划" }));
    await user.click(screen.getByRole("button", { name: /12月1日/ }));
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
    expect(await screen.findByRole("heading", { name: "当前成都行程" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "我的行程" }));
    const dialog = await screen.findByRole("dialog", { name: "我的行程" });
    expect(within(dialog).getByText("杭州五日行程")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "切换到行程：杭州五日行程" }));

    await waitFor(() => expect(mockedGetTrip).toHaveBeenCalledWith("trip-older"));
    expect(await screen.findByRole("heading", { name: "杭州五日行程" })).toBeInTheDocument();
    expect(localStorage.getItem("ta_trip_id")).toBe("trip-older");
  });

  it("lists recent trips in the sidebar for quick switching", async () => {
    const user = userEvent.setup();
    localStorage.setItem("ta_trip_id", "trip-current");
    const current = makeTrip({ id: "trip-current", title: "当前成都行程" });
    const recentItinerary = { ...sampleItinerary, title: "杭州周末", destination: "杭州" };
    const recent = makeTrip({
      id: "trip-recent",
      title: "杭州周末",
      intake: { ...sampleIntake, destination: "杭州" },
      itinerary: recentItinerary,
    });
    mockedGetTrip.mockImplementation(async (id) => (id === "trip-recent" ? recent : current));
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
        id: "trip-recent",
        title: "杭州周末",
        status: "draft",
        version: 0,
        destination: "杭州",
        start_date: "2026-12-12",
        days: 2,
        travelers: 2,
        has_itinerary: false,
        updated_at: "2026-11-18T10:00:00Z",
      },
    ]);

    renderApp();
    const section = await screen.findByRole("region", { name: "最近行程" });
    const recentButton = await within(section).findByTitle("杭州周末");
    expect(within(section).getByTitle("当前成都行程")).toBeInTheDocument();

    await user.click(recentButton);

    await waitFor(() => expect(mockedGetTrip).toHaveBeenCalledWith("trip-recent"));
    expect(await screen.findByRole("heading", { name: "杭州周末" })).toBeInTheDocument();
    expect(localStorage.getItem("ta_trip_id")).toBe("trip-recent");
  });

  it("opens the recent trip menu to rename or delete with confirmation", async () => {
    const user = userEvent.setup();
    localStorage.setItem("ta_trip_id", "trip-current");
    const current = makeTrip({ id: "trip-current", title: "当前成都行程" });
    const recent = makeTrip({ id: "trip-recent", title: "杭州周末" });
    mockedGetTrip.mockImplementation(async (id) => (id === "trip-recent" ? recent : current));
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
        id: "trip-recent",
        title: "杭州周末",
        status: "draft",
        version: 0,
        destination: "杭州",
        start_date: "2026-12-12",
        days: 2,
        travelers: 2,
        has_itinerary: false,
        updated_at: "2026-11-18T10:00:00Z",
      },
    ]);
    mockedRenameTrip.mockResolvedValue(makeTrip({ id: "trip-recent", title: "杭州慢周末" }));

    renderApp();
    const section = await screen.findByRole("region", { name: "最近行程" });
    await within(section).findByTitle("杭州周末");

    await user.click(within(section).getByRole("button", { name: "更多操作：杭州周末" }));
    const menu = await screen.findByRole("menu", { name: "杭州周末 的更多操作" });
    expect(menu).toHaveClass("fixed");
    expect(menu.parentElement).toBe(document.body);
    expect(within(menu).getByRole("menuitem", { name: "重命名" })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: "删除" })).toBeInTheDocument();

    await user.click(within(menu).getByRole("menuitem", { name: "重命名" }));
    const renameDialog = await screen.findByRole("dialog", { name: "重命名行程" });
    expect(within(renameDialog).getByLabelText("行程名称")).toHaveValue("杭州周末");
    await user.click(within(renameDialog).getByRole("button", { name: "取消" }));

    await user.click(within(section).getByRole("button", { name: "更多操作：杭州周末" }));
    const deleteMenu = await screen.findByRole("menu", { name: "杭州周末 的更多操作" });
    await user.click(within(deleteMenu).getByRole("menuitem", { name: "删除" }));
    const confirm = await screen.findByRole("dialog", { name: "删除行程「杭州周末」？" });
    expect(mockedDeleteTrip).not.toHaveBeenCalled();
    await user.click(within(confirm).getByRole("button", { name: "取消" }));

    await user.click(within(section).getByRole("button", { name: "更多操作：杭州周末" }));
    const confirmMenu = await screen.findByRole("menu", { name: "杭州周末 的更多操作" });
    await user.click(within(confirmMenu).getByRole("menuitem", { name: "删除" }));
    const confirmAgain = await screen.findByRole("dialog", { name: "删除行程「杭州周末」？" });
    await user.click(within(confirmAgain).getByRole("button", { name: "删除" }));

    await waitFor(() => expect(mockedDeleteTrip).toHaveBeenCalledWith("trip-recent"));
  });

  it("renames a trip from history", async () => {
    const user = userEvent.setup();
    localStorage.setItem("ta_trip_id", "trip-1");
    mockedGetTrip.mockResolvedValue(makeTrip());
    mockedGetTrips.mockResolvedValue([
      {
        id: "trip-1",
        title: sampleItinerary.title,
        status: "ready",
        version: 2,
        destination: "成都",
        start_date: "2026-12-01",
        days: 4,
        travelers: 2,
        has_itinerary: true,
        updated_at: "2026-11-16T10:00:00Z",
      },
    ]);
    mockedRenameTrip.mockResolvedValue(makeTrip({ title: "成都慢旅行" }));

    renderApp();
    expect(await screen.findByRole("heading", { name: sampleItinerary.title })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "我的行程" }));
    const dialog = await screen.findByRole("dialog", { name: "我的行程" });
    await user.click(
      within(dialog).getByRole("button", { name: `重命名行程：${sampleItinerary.title}` }),
    );

    const renameDialog = await screen.findByRole("dialog", { name: "重命名行程" });
    const input = within(renameDialog).getByLabelText("行程名称");
    await user.clear(input);
    await user.type(input, "成都慢旅行");
    await user.click(within(renameDialog).getByRole("button", { name: "保存名称" }));

    await waitFor(() => expect(mockedRenameTrip).toHaveBeenCalledWith("trip-1", "成都慢旅行"));
    expect(await screen.findByRole("heading", { name: "成都慢旅行" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "重命名行程" })).not.toBeInTheDocument();
  });

  it("opens the feedback dialog from the library and confirms a saved rating", async () => {
    const user = userEvent.setup();
    localStorage.setItem("ta_trip_id", "trip-1");
    mockedGetTrip.mockResolvedValue(makeTrip());
    mockedGetTrips.mockResolvedValue([
      {
        id: "trip-1",
        title: sampleItinerary.title,
        status: "ready",
        version: 2,
        destination: "成都",
        start_date: "2026-12-01",
        days: 4,
        travelers: 2,
        has_itinerary: true,
        updated_at: "2026-11-16T10:00:00Z",
      },
    ]);

    renderApp();
    expect(await screen.findByRole("heading", { name: sampleItinerary.title })).toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: "主导航" });
    await user.click(within(nav).getByRole("button", { name: "行程库" }));
    const section = await screen.findByRole("region", { name: "行程" });
    const row = within(section).getByRole("heading", { name: sampleItinerary.title }).closest("li");
    expect(row).not.toBeNull();
    await user.click(
      within(row as HTMLElement).getByRole("button", { name: `评价行程：${sampleItinerary.title}` }),
    );
    const dialog = await screen.findByRole("dialog", { name: "这份行程怎么样？" });
    expect(mockedGetFeedback).toHaveBeenCalledWith("trip-1");

    await user.click(within(dialog).getByRole("radio", { name: "5 星" }));
    await user.click(within(dialog).getByRole("button", { name: "仅保存" }));

    await waitFor(() =>
      expect(mockedSaveFeedback).toHaveBeenCalledWith(
        "trip-1",
        expect.objectContaining({ rating: 5, reasons: [] }),
      ),
    );
    expect(await screen.findByText("感谢反馈，我们会继续改进行程质量")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "这份行程怎么样？" })).not.toBeInTheDocument();
  });

  it("hands a submitted feedback to the Agent for itinerary optimization", async () => {
    const user = userEvent.setup();
    localStorage.setItem("ta_trip_id", "trip-1");
    mockedGetTrip.mockResolvedValue(makeTrip());
    mockedGetTrips.mockResolvedValue([
      {
        id: "trip-1",
        title: sampleItinerary.title,
        status: "ready",
        version: 2,
        destination: "成都",
        start_date: "2026-12-01",
        days: 4,
        travelers: 2,
        has_itinerary: true,
        updated_at: "2026-11-16T10:00:00Z",
      },
    ]);
    mockedSaveFeedback.mockResolvedValue({
      id: 1,
      trip_id: "trip-1",
      itinerary_version: 2,
      rating: 3,
      day_index: 2,
      reasons: ["too_busy"],
      comment: "下午想休息",
      created_at: "2026-11-24T10:00:00Z",
      updated_at: "2026-11-24T10:00:00Z",
    });
    const optimized = {
      ...sampleItinerary,
      title: "成都轻松版行程",
      summary: "第二天减少步行，下午留出休息时间。",
    };
    mockedStreamChat.mockImplementation(async (_tripId, _body, onEvent) => {
      onEvent({ event: "itinerary", data: { version: 3, itinerary: optimized } });
      onEvent({ event: "message_delta", data: { delta: "已按反馈调整。" } });
      onEvent({
        event: "done",
        data: {
          action: "edit",
          trip: makeTrip({ version: 3, title: "成都轻松版行程", itinerary: optimized }),
        },
      });
    });

    renderApp();
    expect(await screen.findByRole("heading", { name: sampleItinerary.title })).toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: "主导航" });
    await user.click(within(nav).getByRole("button", { name: "行程库" }));
    const section = await screen.findByRole("region", { name: "行程" });
    const row = within(section).getByRole("heading", { name: sampleItinerary.title }).closest("li");
    expect(row).not.toBeNull();
    await user.click(
      within(row as HTMLElement).getByRole("button", { name: `评价行程：${sampleItinerary.title}` }),
    );
    const dialog = await screen.findByRole("dialog", { name: "这份行程怎么样？" });
    await user.click(within(dialog).getByRole("radio", { name: "3 星" }));
    await user.selectOptions(within(dialog).getByLabelText(/问题日期/), "2");
    await user.click(within(dialog).getByRole("checkbox", { name: "太赶" }));
    await user.type(within(dialog).getByLabelText(/补充说明/), "下午想休息");
    await user.click(within(dialog).getByRole("button", { name: "保存并优化" }));

    await waitFor(() => expect(mockedStreamChat).toHaveBeenCalled());
    const [, body] = mockedStreamChat.mock.calls[0];
    expect(body.message).toContain("整体评分：3/5");
    expect(body.message).toContain("重点调整第 2 天");
    expect(body.message).toContain("太赶");
    expect(body.message).toContain("下午想休息");
    expect(await screen.findByRole("heading", { name: "成都轻松版行程" })).toBeInTheDocument();
    expect(await screen.findByText("已按反馈优化行程")).toBeInTheDocument();
  });

  it("opens feedback for a non-current library trip without offering optimization", async () => {
    const user = userEvent.setup();
    localStorage.setItem("ta_trip_id", "trip-current");
    const current = makeTrip({ id: "trip-current", title: "当前成都行程" });
    const otherItinerary = { ...sampleItinerary, title: "杭州周末", destination: "杭州" };
    const other = makeTrip({
      id: "trip-other",
      title: "杭州周末",
      intake: { ...sampleIntake, destination: "杭州" },
      itinerary: otherItinerary,
    });
    mockedGetTrip.mockImplementation(async (id) => (id === "trip-other" ? other : current));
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
        id: "trip-other",
        title: "杭州周末",
        status: "ready",
        version: 2,
        destination: "杭州",
        start_date: "2026-12-12",
        days: 4,
        travelers: 2,
        has_itinerary: true,
        updated_at: "2026-11-18T10:00:00Z",
      },
    ]);

    renderApp();
    expect(await screen.findByRole("heading", { name: "当前成都行程" })).toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: "主导航" });
    await user.click(within(nav).getByRole("button", { name: "行程库" }));
    const section = await screen.findByRole("region", { name: "行程" });
    const row = within(section).getByRole("heading", { name: "杭州周末" }).closest("li");
    expect(row).not.toBeNull();
    await user.click(within(row as HTMLElement).getByRole("button", { name: "评价行程：杭州周末" }));

    await waitFor(() => expect(mockedGetFeedback).toHaveBeenCalledWith("trip-other"));
    const dialog = await screen.findByRole("dialog", { name: "这份行程怎么样？" });
    expect(within(dialog).queryByRole("button", { name: "保存并优化" })).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "仅保存" })).toBeInTheDocument();
  });

  it("shares a library trip from the More menu", async () => {
    const user = userEvent.setup();
    localStorage.setItem("ta_trip_id", "trip-1");
    mockedGetTrip.mockResolvedValue(makeTrip());
    mockedGetTrips.mockResolvedValue([
      {
        id: "trip-1",
        title: sampleItinerary.title,
        status: "ready",
        version: 2,
        destination: "成都",
        start_date: "2026-12-01",
        days: 4,
        travelers: 2,
        has_itinerary: true,
        updated_at: "2026-11-16T10:00:00Z",
      },
    ]);

    renderApp();
    expect(await screen.findByRole("heading", { name: sampleItinerary.title })).toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: "主导航" });
    await user.click(within(nav).getByRole("button", { name: "行程库" }));
    const section = await screen.findByRole("region", { name: "行程" });
    const row = within(section).getByRole("heading", { name: sampleItinerary.title }).closest("li");
    expect(row).not.toBeNull();
    await user.click(
      within(row as HTMLElement).getByRole("button", { name: `行程更多操作：${sampleItinerary.title}` }),
    );
    const menu = await screen.findByRole("menu", { name: `${sampleItinerary.title} 的行程操作` });
    await user.click(within(menu).getByRole("menuitem", { name: `分享行程：${sampleItinerary.title}` }));

    await waitFor(() => expect(mockedShare).toHaveBeenCalledWith("trip-1"));
    const dialog = await screen.findByRole("dialog", { name: "分享行程" });
    expect(within(dialog).getByLabelText("分享链接")).toHaveValue(
      "http://localhost:5173/s/share-token",
    );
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

    const nameDialog = await screen.findByRole("dialog", { name: "新建行程" });
    await user.click(within(nameDialog).getByRole("button", { name: "取消" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "新建行程" })).not.toBeInTheDocument(),
    );
    expect(mockedCreateTrip).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "新建旅行计划" }));
    const nameDialogAgain = await screen.findByRole("dialog", { name: "新建行程" });
    await user.type(within(nameDialogAgain).getByLabelText("行程名称"), "周末去成都");
    await user.click(within(nameDialogAgain).getByRole("button", { name: "创建行程" }));

    await waitFor(() =>
      expect(mockedCreateTrip).toHaveBeenCalledWith(expect.any(Object), "周末去成都"),
    );
    expect(localStorage.getItem("ta_trip_id")).toBe("trip-1");
    expect(await screen.findByLabelText("目的地")).toBeInTheDocument();
  });

  it("copies a history trip into a new editable plan", async () => {
    const user = userEvent.setup();
    localStorage.setItem("ta_trip_id", "trip-current");
    mockedGetTrip.mockResolvedValue(makeTrip({ id: "trip-current" }));
    const copiedItinerary = { ...sampleItinerary, title: "杭州五日行程（副本）" };
    const copied = makeTrip({
      id: "trip-copy",
      title: "杭州五日行程（副本）",
      itinerary: copiedItinerary,
    });
    mockedCopyTrip.mockResolvedValue(copied);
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
    await user.click(within(dialog).getByRole("button", { name: "复制行程：杭州五日行程" }));

    const copyDialog = await screen.findByRole("dialog", { name: "复制行程" });
    fireEvent.change(within(copyDialog).getByLabelText("新出发日期"), {
      target: { value: "2027-01-10" },
    });
    await user.click(within(copyDialog).getByRole("button", { name: "确认复制" }));

    await waitFor(() => expect(mockedCopyTrip).toHaveBeenCalledWith("trip-older", "2027-01-10"));
    expect(await screen.findByRole("heading", { name: "杭州五日行程（副本）" })).toBeInTheDocument();
    expect(localStorage.getItem("ta_trip_id")).toBe("trip-copy");
    expect(await screen.findByText("已复制到 2027-01-10，可以自由修改")).toBeInTheDocument();
  });

  it("saves a history trip as a template and creates a new trip from it", async () => {
    const user = userEvent.setup();
    localStorage.setItem("ta_trip_id", "trip-current");
    mockedGetTrip.mockResolvedValue(makeTrip({ id: "trip-current" }));
    mockedGetTrips.mockResolvedValue([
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
    const template = {
      id: "template-1",
      name: "杭州五日模板",
      title: "杭州五日行程",
      destination: "杭州",
      start_date: "2026-11-20",
      days: 5,
      travelers: 2,
      created_at: "2026-11-26T10:00:00Z",
      updated_at: "2026-11-26T10:00:00Z",
    };
    const created = makeTrip({
      id: "trip-from-template",
      title: "杭州五日模板",
      itinerary: { ...sampleItinerary, title: "杭州五日模板", destination: "杭州" },
    });
    mockedGetTemplates.mockResolvedValueOnce([]).mockResolvedValue([template]);
    mockedSaveTemplate.mockResolvedValue(template);
    mockedUseTemplate.mockResolvedValue(created);

    renderApp();
    expect(await screen.findByText(sampleItinerary.title)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "我的行程" }));
    const dialog = await screen.findByRole("dialog", { name: "我的行程" });
    await user.click(within(dialog).getByRole("button", { name: "存为模板：杭州五日行程" }));

    await waitFor(() => expect(mockedSaveTemplate).toHaveBeenCalledWith("trip-older"));
    expect(await screen.findByText("已保存模板「杭州五日模板」")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("tab", { name: "我的模板" }));
    expect(await within(dialog).findByText("杭州五日模板")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "使用模板：杭州五日模板" }));
    const useDialog = await screen.findByRole("dialog", { name: "使用模板" });
    fireEvent.change(within(useDialog).getByLabelText("新出发日期"), {
      target: { value: "2027-03-01" },
    });
    await user.click(within(useDialog).getByRole("button", { name: "从模板创建" }));

    await waitFor(() => expect(mockedUseTemplate).toHaveBeenCalledWith("template-1", "2027-03-01"));
    expect(await screen.findByRole("heading", { name: "杭州五日模板" })).toBeInTheDocument();
    expect(localStorage.getItem("ta_trip_id")).toBe("trip-from-template");
    expect(await screen.findByText("已从模板创建 2027-03-01 的新行程")).toBeInTheDocument();
  });

  it("deletes a private template after confirmation", async () => {
    const user = userEvent.setup();
    localStorage.setItem("ta_trip_id", "trip-current");
    mockedGetTrip.mockResolvedValue(makeTrip({ id: "trip-current" }));
    mockedGetTemplates.mockResolvedValue([
      {
        id: "template-1",
        name: "杭州五日模板",
        title: "杭州五日行程",
        destination: "杭州",
        start_date: "2026-11-20",
        days: 5,
        travelers: 2,
        created_at: "2026-11-26T10:00:00Z",
        updated_at: "2026-11-26T10:00:00Z",
      },
    ]);
    mockedDeleteTemplate.mockResolvedValue();

    renderApp();
    expect(await screen.findByText(sampleItinerary.title)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "我的行程" }));
    const dialog = await screen.findByRole("dialog", { name: "我的行程" });
    await user.click(within(dialog).getByRole("tab", { name: "我的模板" }));
    await user.click(await within(dialog).findByRole("button", { name: "删除模板：杭州五日模板" }));

    const confirm = await screen.findByRole("dialog", { name: "删除模板「杭州五日模板」？" });
    await user.click(within(confirm).getByRole("button", { name: "取消" }));
    expect(mockedDeleteTemplate).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "删除模板：杭州五日模板" }));
    const confirmAgain = await screen.findByRole("dialog", { name: "删除模板「杭州五日模板」？" });
    await user.click(within(confirmAgain).getByRole("button", { name: "删除" }));

    await waitFor(() => expect(mockedDeleteTemplate).toHaveBeenCalledWith("template-1"));
    expect(await screen.findByText("模板已删除")).toBeInTheDocument();
  });

  it("deletes a trip after confirmation and switches to a remaining trip", async () => {
    const user = userEvent.setup();
    localStorage.setItem("ta_trip_id", "trip-current");
    const current = makeTrip({ id: "trip-current" });
    const older = makeTrip({
      id: "trip-older",
      title: "杭州五日行程",
      intake: { ...sampleIntake, destination: "杭州", days: 5 },
      itinerary: { ...sampleItinerary, title: "杭州五日行程", destination: "杭州" },
    });
    mockedGetTrip.mockImplementation(async (id) => (id === "trip-older" ? older : current));
    mockedGetTrips.mockResolvedValue([
      {
        id: "trip-current",
        title: "成都 4 日美食与人文之旅",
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
    expect(await screen.findByRole("heading", { name: sampleItinerary.title })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "我的行程" }));
    const dialog = await screen.findByRole("dialog", { name: "我的行程" });
    await user.click(
      within(dialog).getByRole("button", { name: "删除行程：成都 4 日美食与人文之旅" }),
    );

    const confirm = await screen.findByRole("dialog", {
      name: "删除行程「成都 4 日美食与人文之旅」？",
    });
    await user.click(within(confirm).getByRole("button", { name: "取消" }));
    expect(mockedDeleteTrip).not.toHaveBeenCalled();

    await user.click(
      within(dialog).getByRole("button", { name: "删除行程：成都 4 日美食与人文之旅" }),
    );
    const confirmAgain = await screen.findByRole("dialog", {
      name: "删除行程「成都 4 日美食与人文之旅」？",
    });
    await user.click(within(confirmAgain).getByRole("button", { name: "删除" }));

    await waitFor(() => expect(mockedDeleteTrip).toHaveBeenCalledWith("trip-current"));
    expect(await screen.findByRole("heading", { name: "杭州五日行程" })).toBeInTheDocument();
    expect(localStorage.getItem("ta_trip_id")).toBe("trip-older");
  });

  it("sends conversation edits through the streaming endpoint", async () => {
    const user = userEvent.setup();
    localStorage.setItem("ta_trip_id", "trip-1");
    mockedGetTrip.mockResolvedValue(makeTrip());
    const editedItinerary = {
      ...sampleItinerary,
      title: "成都轻松版行程",
      summary: "减少每日景点，留出更多休息时间。",
    };
    mockedStreamChat.mockImplementation(async (_tripId, _body, onEvent) => {
      onEvent({ event: "status", data: { phase: "editing", text: "正在按你的要求调整行程..." } });
      onEvent({ event: "message_delta", data: { delta: "已帮你减少一个景点。" } });
      onEvent({ event: "itinerary", data: { version: 3, itinerary: editedItinerary } });
      onEvent({
        event: "done",
        data: {
          action: "edit",
          trip: makeTrip({
            // The terminal payload is intentionally stale: the streamed plan is newer.
            version: 2,
            title: "成都轻松版行程",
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
    expect(await screen.findByRole("heading", { name: "成都轻松版行程" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: sampleItinerary.title })).not.toBeInTheDocument();
  });

  it("regenerates an assistant reply from its originating checkpoint", async () => {
    const user = userEvent.setup();
    localStorage.setItem("ta_trip_id", "trip-1");
    mockedGetTrip.mockResolvedValue(
      makeTrip({
        messages: [
          {
            id: 1,
            role: "assistant",
            content: "你好，我是你的旅行助手。",
            created_at: "2026-11-16T10:00:00Z",
          },
          {
            id: 5,
            role: "user",
            content: "第二天太赶了",
            created_at: "2026-11-16T10:01:00Z",
          },
          {
            id: 6,
            role: "assistant",
            content: "已经帮你调整好了。",
            events: { action: "generate" },
            created_at: "2026-11-16T10:02:00Z",
          },
        ],
      }),
    );
    mockedStreamChat.mockResolvedValue(undefined);

    renderApp();
    expect(await screen.findByText("已经帮你调整好了。")).toBeInTheDocument();

    const actionGroups = screen.getAllByRole("group", { name: "回答操作" });
    await user.click(
      within(actionGroups[actionGroups.length - 1]).getByRole("button", { name: "重新生成" }),
    );

    await waitFor(() =>
      expect(mockedStreamChat).toHaveBeenCalledWith(
        "trip-1",
        expect.objectContaining({
          message: "第二天太赶了",
          replace_message_id: 5,
          force_generate: true,
        }),
        expect.any(Function),
      ),
    );
  });

  it("stops a running reply and restores the pre-turn conversation", async () => {
    const user = userEvent.setup();
    localStorage.setItem("ta_trip_id", "trip-1");
    const beforeTurn = makeTrip();
    mockedGetTrip.mockResolvedValue(beforeTurn);
    let releaseStream!: () => void;
    const streamGate = new Promise<void>((resolve) => {
      releaseStream = resolve;
    });
    mockedStreamChat.mockImplementation(async () => {
      await streamGate;
    });
    mockedStopChat.mockResolvedValue(beforeTurn);

    renderApp();
    expect(await screen.findByText("你好，我是你的旅行助手。")).toBeInTheDocument();

    await user.type(screen.getByLabelText("对话输入"), "帮我加上夜游");
    await user.click(screen.getByRole("button", { name: "发送" }));

    expect(await screen.findByRole("button", { name: "终止对话" })).toBeInTheDocument();
    expect(screen.getByText("帮我加上夜游")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "终止对话" }));

    await waitFor(() => expect(mockedStopChat).toHaveBeenCalledWith("trip-1"));
    await waitFor(() =>
      expect(screen.queryByText("帮我加上夜游")).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole("button", { name: "终止对话" })).not.toBeInTheDocument();

    await act(async () => {
      releaseStream();
      await streamGate;
    });

    // The stale request must not overwrite the restored checkpoint.
    expect(screen.queryByText("帮我加上夜游")).not.toBeInTheDocument();
    expect(screen.getByText("你好，我是你的旅行助手。")).toBeInTheDocument();
  });

  it("reruns an edited user message from its chat checkpoint", async () => {
    const user = userEvent.setup();
    localStorage.setItem("ta_trip_id", "trip-1");
    mockedGetTrip.mockResolvedValue(
      makeTrip({
        messages: [
          {
            id: 1,
            role: "assistant",
            content: "你好，我是你的旅行助手。",
            created_at: "2026-11-16T10:00:00Z",
          },
          {
            id: 5,
            role: "user",
            content: "第二天太赶了",
            created_at: "2026-11-16T10:01:00Z",
          },
          {
            id: 6,
            role: "assistant",
            content: "已经帮你调整好了。",
            created_at: "2026-11-16T10:02:00Z",
          },
        ],
      }),
    );
    let releaseStream!: () => void;
    const streamGate = new Promise<void>((resolve) => {
      releaseStream = resolve;
    });
    mockedStreamChat.mockImplementation(async () => {
      await streamGate;
    });

    renderApp();
    expect(await screen.findByText("已经帮你调整好了。")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "修改这条消息" }));
    const editor = screen.getByLabelText("修改对话内容");
    await user.clear(editor);
    await user.type(editor, "第三天太赶了");
    await user.click(screen.getByRole("button", { name: "重新执行" }));

    await waitFor(() =>
      expect(mockedStreamChat).toHaveBeenCalledWith(
        "trip-1",
        expect.objectContaining({
          message: "第三天太赶了",
          replace_message_id: 5,
        }),
        expect.any(Function),
      ),
    );
    // The edited message and its saved reply disappear while the rerun streams.
    expect(screen.queryByText("已经帮你调整好了。")).not.toBeInTheDocument();
    expect(screen.queryByText("第二天太赶了")).not.toBeInTheDocument();
    expect(screen.getByText("第三天太赶了")).toBeInTheDocument();

    await act(async () => {
      releaseStream();
      await streamGate;
    });
  });

  it("switches to a claimed account trip after returning from login", async () => {
    localStorage.setItem("ta_trip_id", "trip-1");
    window.history.replaceState({}, "", "/?login=success&claimed=1");
    mockedGetTrip.mockImplementation(async (tripId: string) => {
      if (tripId === "trip-2") {
        return makeTrip({
          id: "trip-2",
          status: "ready",
          version: 1,
          title: "杭州已同步行程",
          itinerary: sampleItinerary,
          messages: [{ id: 2, role: "assistant", content: "这是账号里的行程。", created_at: "2026-11-16T10:00:00Z" }],
        });
      }
      return draftTrip;
    });
    mockedGetTrips.mockResolvedValue([
      {
        id: "trip-2",
        title: "杭州已同步行程",
        status: "ready",
        version: 1,
        destination: "杭州",
        start_date: null,
        days: 3,
        travelers: 2,
        has_itinerary: true,
        updated_at: "2026-11-16T10:00:00Z",
      },
    ]);
    mockedGetMe.mockResolvedValue({
      user: {
        id: "user-1",
        email: "traveler@example.com",
        created_at: "2026-11-25T00:00:00Z",
        last_login_at: "2026-11-25T00:00:00Z",
      },
      auth_enabled: true,
      trip_count: 1,
    });

    renderApp();

    expect(await screen.findByText(/登录成功/)).toBeInTheDocument();
    expect(await screen.findByText("这是账号里的行程。")).toBeInTheDocument();
    expect(localStorage.getItem("ta_trip_id")).toBe("trip-2");
    window.history.replaceState({}, "", "/");
  });

  it("opens the account menu from the profile button", async () => {
    const user = userEvent.setup();
    localStorage.setItem("ta_trip_id", "trip-1");
    mockedGetTrip.mockResolvedValue(draftTrip);
    mockedGetMe.mockResolvedValue({
      user: {
        id: "user-1",
        email: "traveler@example.com",
        created_at: "2026-11-25T00:00:00Z",
        last_login_at: "2026-11-25T00:00:00Z",
      },
      auth_enabled: true,
      trip_count: 1,
    });

    renderApp();
    expect(await screen.findByText("你好，我是你的旅行助手。")).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "打开账户菜单" })[0]);
    const menu = screen.getByRole("menu", { name: "账户菜单" });
    expect(within(menu).getByRole("menuitem", { name: "设置" })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: "我的行程" })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: "帮助与反馈" })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: "退出登录" })).toBeInTheDocument();

    await user.click(within(menu).getByRole("menuitem", { name: "我的行程" }));
    expect(await screen.findByRole("dialog", { name: "我的行程" })).toBeInTheDocument();
    expect(screen.queryByRole("menu", { name: "账户菜单" })).not.toBeInTheDocument();
  });

  it("opens the settings dialog and logs out", async () => {
    const user = userEvent.setup();
    localStorage.setItem("ta_trip_id", "trip-1");
    mockedGetTrip.mockResolvedValue(draftTrip);
    mockedGetMe.mockResolvedValue({
      user: {
        id: "user-1",
        email: "traveler@example.com",
        created_at: "2026-11-25T00:00:00Z",
        last_login_at: "2026-11-25T00:00:00Z",
      },
      auth_enabled: true,
      trip_count: 1,
    });
    mockedLogout.mockResolvedValue({ ok: true });

    renderApp();
    expect(await screen.findByText("你好，我是你的旅行助手。")).toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "邮件通知当天行程" })).not.toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "打开设置" })[0]);
    const dialog = screen.getByRole("dialog", { name: "设置" });
    expect(within(dialog).getAllByText("traveler@example.com").length).toBeGreaterThan(0);
    expect(within(dialog).getByRole("button", { name: "我的行程" })).toBeInTheDocument();
    expect(within(dialog).queryByRole("switch", { name: "邮件通知当天行程" })).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/已同步 \d+ 份行程/)).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "通知设置" }));
    expect(within(dialog).getByRole("switch", { name: "邮件通知当天行程" })).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "账号管理" }));
    await user.click(within(dialog).getByRole("button", { name: "退出登录" }));
    expect(await screen.findByText("登录页")).toBeInTheDocument();
    expect(mockedLogout).toHaveBeenCalled();
    expect(localStorage.getItem("ta_trip_id")).toBeNull();
  });

  it("deletes the account after confirmation and returns to sign-in", async () => {
    const user = userEvent.setup();
    localStorage.setItem("ta_trip_id", "trip-1");
    mockedGetTrip.mockResolvedValue(draftTrip);
    mockedGetMe.mockResolvedValue({
      user: {
        id: "user-1",
        email: "traveler@example.com",
        created_at: "2026-11-25T00:00:00Z",
        last_login_at: "2026-11-25T00:00:00Z",
      },
      auth_enabled: true,
      trip_count: 1,
    });
    mockedDeleteAccount.mockResolvedValue({ ok: true, deleted_trips: 1 });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);

    renderApp();
    expect(await screen.findByText("你好，我是你的旅行助手。")).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "打开设置" })[0]);
    await user.click(screen.getByRole("button", { name: "数据管理" }));
    await user.click(screen.getByRole("button", { name: /注销账户/ }));

    expect(confirm).toHaveBeenCalled();
    expect(await screen.findByText("登录页")).toBeInTheDocument();
    expect(mockedDeleteAccount).toHaveBeenCalled();
    expect(localStorage.getItem("ta_trip_id")).toBeNull();
    confirm.mockRestore();
  });

  it("keeps the streamed itinerary when the done payload omits it", async () => {
    const user = userEvent.setup();
    mockedStreamChat.mockImplementation(async (_tripId, _body, onEvent) => {
      onEvent({ event: "status", data: { phase: "validating", text: "正在校验时间与预算..." } });
      onEvent({ event: "itinerary", data: { version: 1, itinerary: sampleItinerary } });
      onEvent({
        event: "done",
        data: {
          action: "generate",
          trip: makeTrip({
            version: 1,
            itinerary: null,
            messages: [
              { id: 1, role: "assistant", content: "行程已经生成。", created_at: "2026-11-16T10:02:00Z" },
            ],
          }),
        },
      });
    });

    renderApp();
    expect(await screen.findByText("你好，我是你的旅行助手。")).toBeInTheDocument();
    await user.type(screen.getByLabelText("目的地"), "成都");
    await user.click(within(screen.getByRole("region", { name: "旅行信息" })).getByRole("button", { name: /生成行程/ }));

    expect(await screen.findByRole("heading", { name: sampleItinerary.title })).toBeInTheDocument();
    expect(screen.getByText("行程已经生成。")).toBeInTheDocument();
  });

  it("keeps trip and library as the only primary destinations", async () => {
    const user = userEvent.setup();
    const readyTrip = makeTrip({
      status: "ready",
      version: 1,
      itinerary: sampleItinerary,
      messages: [{ id: 1, role: "assistant", content: "你好，我是你的旅行助手。", created_at: "2026-11-16T10:00:00Z" }],
    });
    localStorage.setItem("ta_trip_id", readyTrip.id);
    mockedGetTrip.mockResolvedValue(readyTrip);

    renderApp();
    expect(await screen.findByRole("heading", { name: sampleItinerary.title })).toBeInTheDocument();

    const desktopNav = screen.getByRole("navigation", { name: "主导航" });
    const desktopRail = desktopNav.parentElement as HTMLElement;
    const createButton = within(desktopRail).getByRole("button", { name: "新建行程" });
    expect(createButton.compareDocumentPosition(desktopNav) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(desktopNav).queryByRole("button", { name: "工作台" })).not.toBeInTheDocument();
    expect(within(desktopNav).getByRole("button", { name: "行程" })).toBeInTheDocument();

    await user.click(within(desktopNav).getByRole("button", { name: "行程库" }));
    expect(await screen.findByRole("heading", { name: "行程库" })).toBeInTheDocument();

    await user.click(within(desktopNav).getByRole("button", { name: "行程" }));
    expect(await screen.findByRole("heading", { name: sampleItinerary.title })).toBeInTheDocument();
  });

  it("shows chat and the empty itinerary for a draft on the same page", async () => {
    localStorage.setItem("ta_trip_id", "trip-1");
    mockedGetTrip.mockResolvedValue(draftTrip);

    renderApp();
    expect(await screen.findByText("你好，我是你的旅行助手。")).toBeInTheDocument();

    expect(screen.getByRole("heading", { name: /先定下方向/ })).toBeInTheDocument();
    expect(screen.queryByText("先生成一份行程，再打开执行视图")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "规划工作区" })).not.toBeInTheDocument();
  });

  it("enters today's execution mode automatically and records item progress", async () => {
    const user = userEvent.setup();
    const today = shanghaiToday();
    const livePlan = {
      ...sampleItinerary,
      days: sampleItinerary.days.map((day, index) => ({ ...day, date: addDays(today, index) })),
    };
    const liveTrip = makeTrip({ version: 2, itinerary: livePlan });
    localStorage.setItem("ta_trip_id", liveTrip.id);
    mockedGetTrip.mockResolvedValue(liveTrip);

    renderApp();
    expect(await screen.findByRole("heading", { name: sampleItinerary.title })).toBeInTheDocument();

    expect(await screen.findByRole("tab", { name: "执行" })).toHaveAttribute("aria-selected", "true");
    const progress = await screen.findByRole("region", { name: "当日执行进度" });
    expect(within(progress).getByText("完成 0")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "完成武侯祠" }));
    await waitFor(() =>
      expect(mockedUpdateProgress).toHaveBeenCalledWith("trip-1", "item-a", "done"),
    );
    expect(await within(progress).findByText("完成 1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "取消完成" })).toBeInTheDocument();
  });

  it("rolls back the optimistic check-in when saving fails", async () => {
    const user = userEvent.setup();
    const today = shanghaiToday();
    const livePlan = {
      ...sampleItinerary,
      days: sampleItinerary.days.map((day, index) => ({ ...day, date: addDays(today, index) })),
    };
    const liveTrip = makeTrip({ version: 2, itinerary: livePlan });
    localStorage.setItem("ta_trip_id", liveTrip.id);
    mockedGetTrip.mockResolvedValue(liveTrip);
    mockedUpdateProgress.mockRejectedValueOnce(new Error("打卡服务暂不可用"));

    renderApp();
    expect(await screen.findByRole("heading", { name: sampleItinerary.title })).toBeInTheDocument();

    const desktopNav = screen.getByRole("navigation", { name: "主导航" });
    await user.click(within(desktopNav).getByRole("button", { name: "行程" }));

    const progress = await screen.findByRole("region", { name: "当日执行进度" });
    await user.click(screen.getByRole("button", { name: "完成武侯祠" }));
    expect(await screen.findByText("打卡服务暂不可用")).toBeInTheDocument();
    expect(await within(progress).findByText("完成 0")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "完成武侯祠" })).toBeInTheDocument();
  });});
