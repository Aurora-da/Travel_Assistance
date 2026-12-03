import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { CollaborationPage } from "./CollaborationPage";
import { ApiError, createTripSuggestion, getCollaborationTrip, joinCollaboration } from "../api";
import type { CollaborationTrip } from "../types";
import { sampleIntake, sampleItinerary } from "../test/fixtures";

vi.mock("../api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api")>();
  return {
    ...actual,
    getCollaborationTrip: vi.fn(),
    joinCollaboration: vi.fn(),
    createTripSuggestion: vi.fn(),
  };
});

const mockedJoin = vi.mocked(joinCollaboration);
const mockedGetDetail = vi.mocked(getCollaborationTrip);
const mockedCreateSuggestion = vi.mocked(createTripSuggestion);

function makeDetail(overrides: Partial<CollaborationTrip> = {}): CollaborationTrip {
  return {
    id: "trip-1",
    title: sampleItinerary.title,
    status: "ready",
    version: 2,
    intake: sampleIntake,
    itinerary: sampleItinerary,
    role: "collaborator",
    owner_email: "owner@example.com",
    invite_url: null,
    members: [],
    suggestions: [],
    created_at: "2026-11-25T00:00:00Z",
    updated_at: "2026-11-26T00:00:00Z",
    ...overrides,
  };
}

function renderPage(path = "/j/invite-token") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/j/:token" element={<CollaborationPage />} />
          <Route path="/" element={<div>我的工作台</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("CollaborationPage", () => {
  beforeEach(() => {
    mockedJoin.mockReset();
    mockedGetDetail.mockReset();
    mockedCreateSuggestion.mockReset();
    mockedJoin.mockResolvedValue({ trip_id: "trip-1", role: "collaborator" });
    mockedGetDetail.mockResolvedValue(makeDetail());
    mockedCreateSuggestion.mockResolvedValue({
      id: 1,
      trip_id: "trip-1",
      body: "第二天想轻松一点",
      status: "pending",
      author_user_id: "user-2",
      author_email: "friend@example.com",
      created_at: "2026-11-26T10:00:00Z",
    });
  });

  it("joins with the invite token and shows a read-only itinerary", async () => {
    renderPage();

    expect(await screen.findByText("同行人只读")).toBeInTheDocument();
    expect(mockedJoin).toHaveBeenCalledWith("invite-token");
    expect(mockedGetDetail).toHaveBeenCalledWith("trip-1");
    expect(screen.getByRole("heading", { name: "给主人的建议" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /编辑|分享|删除/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /采纳|忽略/ })).not.toBeInTheDocument();
  });

  it("shows an error screen for an unusable invite", async () => {
    mockedJoin.mockRejectedValue(new ApiError("邀请链接已失效", 404));

    renderPage();

    expect(await screen.findByRole("heading", { name: "邀请链接不可用" })).toBeInTheDocument();
    expect(screen.getByText(/邀请链接已失效/)).toBeInTheDocument();
  });

  it("submits a suggestion with the selected day", async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByRole("heading", { name: "给主人的建议" });
    await user.selectOptions(screen.getByLabelText("建议关联日期"), "2");
    await user.type(screen.getByLabelText("建议内容"), "第二天想轻松一点");
    await user.click(screen.getByRole("button", { name: "提交建议" }));

    await waitFor(() =>
      expect(mockedCreateSuggestion).toHaveBeenCalledWith("trip-1", {
        body: "第二天想轻松一点",
        day_index: 2,
      }),
    );
    expect((await screen.findAllByText("建议已提交，等待主人处理。")).length).toBeGreaterThan(0);
  });

  it("tells owners where to manage collaboration instead of showing the composer", async () => {
    mockedGetDetail.mockResolvedValue(makeDetail({ role: "owner" }));

    renderPage("/j/trip-1?joined=1");

    expect(await screen.findByText(/这是你自己发起的同行行程/)).toBeInTheDocument();
    expect(mockedJoin).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: "给主人的建议" })).not.toBeInTheDocument();
  });
});
