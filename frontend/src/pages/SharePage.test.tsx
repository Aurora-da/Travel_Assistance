import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { SharePage } from "./SharePage";
import { copySharedTrip, getConfig, getMe, getSharedTrip } from "../api";
import { sampleItinerary } from "../test/fixtures";

vi.mock("../api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api")>();
  return {
    ...actual,
    getSharedTrip: vi.fn(),
    getConfig: vi.fn(),
    getMe: vi.fn(),
    copySharedTrip: vi.fn(),
  };
});

const mockedShare = vi.mocked(getSharedTrip);
const mockedConfig = vi.mocked(getConfig);
const mockedCopy = vi.mocked(copySharedTrip);
const mockedGetMe = vi.mocked(getMe);

function renderShare() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/s/share-token"]}>
        <Routes>
          <Route path="/s/:token" element={<SharePage />} />
          <Route path="/" element={<div>我的工作台</div>} />
          <Route path="/login" element={<div>登录页</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("SharePage", () => {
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
    mockedCopy.mockReset();
    mockedShare.mockResolvedValue({
      title: sampleItinerary.title,
      status: "ready",
      version: 2,
      itinerary: sampleItinerary,
      updated_at: "2026-11-16T10:00:00Z",
    });
  });

  it("renders a read-only itinerary with PDF and calendar links", async () => {
    renderShare();
    expect((await screen.findAllByText(sampleItinerary.title)).length).toBeGreaterThan(0);
    expect(screen.getByText("只读，无法编辑")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "换一个" })).not.toBeInTheDocument();
    const pdf = screen.getByRole("link", { name: /下载 PDF/ });
    expect(pdf).toHaveAttribute("href", "/api/share/share-token/pdf");
    const calendar = screen.getByRole("link", { name: "导出日历" });
    expect(calendar).toHaveAttribute("href", "/api/share/share-token/ics");
  });

  it("copies the shared trip into the workspace as a new editable trip", async () => {
    mockedCopy.mockResolvedValue({ id: "copied-trip" } as Awaited<ReturnType<typeof copySharedTrip>>);
    renderShare();
    fireEvent.click(await screen.findByRole("button", { name: "以此为起点" }));
    expect(await screen.findByText("我的工作台")).toBeInTheDocument();
    expect(mockedCopy).toHaveBeenCalledWith("share-token");
    expect(localStorage.getItem("ta_trip_id")).toBe("copied-trip");
  });

  it("sends signed-out visitors to the login page before copying", async () => {
    mockedGetMe.mockResolvedValue({ user: null, auth_enabled: true, trip_count: 0 });
    renderShare();
    fireEvent.click(await screen.findByRole("button", { name: "以此为起点" }));
    expect(await screen.findByText("登录页")).toBeInTheDocument();
    expect(mockedCopy).not.toHaveBeenCalled();
  });

  it("keeps the visitor on the page when copying fails", async () => {
    mockedCopy.mockRejectedValue(new Error("复制失败，请稍后再试"));
    renderShare();
    fireEvent.click(await screen.findByRole("button", { name: "以此为起点" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("复制失败，请稍后再试");
    expect(screen.queryByText("我的工作台")).not.toBeInTheDocument();
    expect(localStorage.getItem("ta_trip_id")).toBeNull();
  });

  it("shows a friendly error for an expired link", async () => {
    mockedShare.mockRejectedValue(new Error("分享链接已过期"));
    renderShare();
    expect(await screen.findByText("分享链接不可用")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /创建我的行程/ })).toHaveAttribute("href", "/");
  });
});


