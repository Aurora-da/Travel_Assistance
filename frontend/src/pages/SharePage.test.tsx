import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { SharePage } from "./SharePage";
import { getConfig, getSharedTrip } from "../api";
import { sampleItinerary } from "../test/fixtures";

vi.mock("../api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api")>();
  return {
    ...actual,
    getSharedTrip: vi.fn(),
    getConfig: vi.fn(),
  };
});

const mockedShare = vi.mocked(getSharedTrip);
const mockedConfig = vi.mocked(getConfig);

function renderShare() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/s/share-token"]}>
        <Routes>
          <Route path="/s/:token" element={<SharePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("SharePage", () => {
  beforeEach(() => {
    mockedConfig.mockResolvedValue({
      demo_mode: true,
      amap_js_key: null,
      amap_security_code: null,
      max_days: 7,
      pdf_enabled: true,
    });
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

  it("shows a friendly error for an expired link", async () => {
    mockedShare.mockRejectedValue(new Error("分享链接已过期"));
    renderShare();
    expect(await screen.findByText("分享链接不可用")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /创建我的行程/ })).toHaveAttribute("href", "/");
  });
});


