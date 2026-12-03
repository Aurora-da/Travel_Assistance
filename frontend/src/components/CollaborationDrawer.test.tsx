import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CollaborationDrawer } from "./CollaborationDrawer";
import {
  cancelCollaboration,
  createCollaborationInvite,
  dismissTripSuggestion,
  getCollaborationTrip,
  removeCollaborationMember,
  streamAcceptSuggestion,
} from "../api";
import { copyText } from "../lib/clipboard";
import type { CollaborationTrip } from "../types";
import { sampleIntake } from "../test/fixtures";

vi.mock("../api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api")>();
  return {
    ...actual,
    getCollaborationTrip: vi.fn(),
    createCollaborationInvite: vi.fn(),
    cancelCollaboration: vi.fn(),
    dismissTripSuggestion: vi.fn(),
    removeCollaborationMember: vi.fn(),
    streamAcceptSuggestion: vi.fn(),
  };
});

vi.mock("../lib/clipboard", () => ({ copyText: vi.fn() }));

const mockedGetDetail = vi.mocked(getCollaborationTrip);
const mockedCreateInvite = vi.mocked(createCollaborationInvite);
const mockedCancel = vi.mocked(cancelCollaboration);
const mockedDismiss = vi.mocked(dismissTripSuggestion);
const mockedRemoveMember = vi.mocked(removeCollaborationMember);
const mockedStreamAccept = vi.mocked(streamAcceptSuggestion);
const mockedCopyText = vi.mocked(copyText);

function makeDetail(overrides: Partial<CollaborationTrip> = {}): CollaborationTrip {
  return {
    id: "trip-1",
    title: "京都同行",
    status: "ready",
    version: 2,
    intake: sampleIntake,
    itinerary: null,
    role: "owner",
    owner_email: "owner@example.com",
    invite_url: "http://localhost:5173/j/token-1",
    members: [
      { user_id: "user-2", email: "friend@example.com", joined_at: "2026-11-26T10:00:00Z" },
    ],
    suggestions: [
      {
        id: 7,
        trip_id: "trip-1",
        day_index: 2,
        body: "第二天想轻松一点",
        status: "pending",
        author_user_id: "user-2",
        author_email: "friend@example.com",
        created_at: "2026-11-26T10:00:00Z",
      },
    ],
    created_at: "2026-11-25T00:00:00Z",
    updated_at: "2026-11-26T00:00:00Z",
    ...overrides,
  };
}

function renderDrawer(overrides: Partial<Parameters<typeof CollaborationDrawer>[0]> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const props = {
    open: true,
    tripId: "trip-1",
    tripTitle: "京都同行",
    onClose: vi.fn(),
    onNotify: vi.fn(),
    onTripUpdated: vi.fn(),
    ...overrides,
  };
  render(
    <QueryClientProvider client={client}>
      <CollaborationDrawer {...props} />
    </QueryClientProvider>,
  );
  return props;
}

describe("CollaborationDrawer", () => {
  beforeEach(() => {
    mockedGetDetail.mockReset();
    mockedCreateInvite.mockReset();
    mockedCancel.mockReset();
    mockedDismiss.mockReset();
    mockedRemoveMember.mockReset();
    mockedStreamAccept.mockReset();
    mockedCopyText.mockReset();
    mockedGetDetail.mockResolvedValue(makeDetail());
    mockedCreateInvite.mockResolvedValue({ token: "token-2", url: "http://localhost:5173/j/token-2" });
    mockedCancel.mockResolvedValue();
    mockedRemoveMember.mockResolvedValue();
    mockedCopyText.mockResolvedValue();
    mockedStreamAccept.mockResolvedValue();
    mockedDismiss.mockResolvedValue({
      id: 7,
      trip_id: "trip-1",
      body: "第二天想轻松一点",
      status: "dismissed",
      author_user_id: "user-2",
      author_email: "friend@example.com",
      created_at: "2026-11-26T10:00:00Z",
    });
  });

  it("shows the invite link and copies it", async () => {
    const user = userEvent.setup();
    const props = renderDrawer();

    const input = await screen.findByLabelText("同行邀请链接");
    expect(input).toHaveValue("http://localhost:5173/j/token-1");

    await user.click(screen.getByRole("button", { name: "复制" }));

    expect(mockedCopyText).toHaveBeenCalledWith("http://localhost:5173/j/token-1");
    expect(props.onNotify).toHaveBeenCalledWith("邀请链接已复制");
  });

  it("generates an invite link when the trip has none", async () => {
    const user = userEvent.setup();
    mockedGetDetail.mockResolvedValue(makeDetail({ invite_url: null }));
    const props = renderDrawer();

    await user.click(await screen.findByRole("button", { name: "生成邀请链接" }));

    await waitFor(() => expect(mockedCreateInvite).toHaveBeenCalledWith("trip-1", false));
    expect(props.onNotify).toHaveBeenCalledWith("邀请链接已生成");
  });

  it("resets the invite link only after confirmation", async () => {
    const user = userEvent.setup();
    renderDrawer();

    await user.click(await screen.findByRole("button", { name: /重置链接/ }));
    const dialog = await screen.findByRole("dialog", { name: "重置邀请链接？" });
    expect(mockedCreateInvite).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "重置链接" }));

    await waitFor(() => expect(mockedCreateInvite).toHaveBeenCalledWith("trip-1", true));
  });

  it("accepts and dismisses suggestions", async () => {
    const user = userEvent.setup();
    mockedStreamAccept.mockImplementation(async (_tripId, _suggestionId, onEvent) => {
      onEvent({ event: "status", data: { text: "正在更新行程" } });
    });
    const props = renderDrawer();

    await user.click(await screen.findByRole("button", { name: "采纳建议：第二天想轻松一点" }));
    await waitFor(() => expect(mockedStreamAccept).toHaveBeenCalledWith("trip-1", 7, expect.any(Function)));
    await waitFor(() => expect(props.onTripUpdated).toHaveBeenCalled());
    expect(props.onNotify).toHaveBeenCalledWith("已采纳建议，行程已更新");

    await user.click(screen.getByRole("button", { name: "忽略建议：第二天想轻松一点" }));
    await waitFor(() => expect(mockedDismiss).toHaveBeenCalledWith("trip-1", 7));
    expect(props.onNotify).toHaveBeenCalledWith("已忽略这条建议");
  });

  it("removes a member and stops collaboration after confirmation", async () => {
    const user = userEvent.setup();
    renderDrawer();

    await user.click(await screen.findByRole("button", { name: "移除同行人：friend@example.com" }));
    let dialog = await screen.findByRole("dialog", { name: "移除同行人「friend@example.com」？" });
    await user.click(within(dialog).getByRole("button", { name: "移除" }));
    await waitFor(() => expect(mockedRemoveMember).toHaveBeenCalledWith("trip-1", "user-2"));

    await user.click(screen.getByRole("button", { name: "停止同行协作" }));
    dialog = await screen.findByRole("dialog", { name: "停止同行协作？" });
    await user.click(within(dialog).getByRole("button", { name: "停止协作" }));
    await waitFor(() => expect(mockedCancel).toHaveBeenCalledWith("trip-1"));
  });
});
