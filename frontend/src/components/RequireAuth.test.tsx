import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { getMe } from "../api";
import { RequireAuth } from "./RequireAuth";

vi.mock("../api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api")>();
  return { ...actual, getMe: vi.fn() };
});

const mockedGetMe = vi.mocked(getMe);

function renderPaths(initial: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initial]}>
        <Routes>
          <Route
            path="/"
            element={
              <RequireAuth>
                <div>旅行工作台</div>
              </RequireAuth>
            }
          />
          <Route path="/login" element={<div>登录页</div>} />
          <Route path="/s/:token" element={<div>公开分享页</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("RequireAuth", () => {
  beforeEach(() => {
    mockedGetMe.mockReset();
  });

  it("redirects signed-out visitors to the login page", async () => {
    mockedGetMe.mockResolvedValue({ user: null, auth_enabled: true, trip_count: 0 });
    renderPaths("/");
    expect(await screen.findByText("登录页")).toBeInTheDocument();
    expect(screen.queryByText("旅行工作台")).not.toBeInTheDocument();
  });

  it("renders the workspace for a signed-in account", async () => {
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
    renderPaths("/");
    expect(await screen.findByText("旅行工作台")).toBeInTheDocument();
  });

  it("leaves public share links outside the auth guard", () => {
    mockedGetMe.mockResolvedValue({ user: null, auth_enabled: true, trip_count: 0 });
    renderPaths("/s/abc123");
    expect(screen.getByText("公开分享页")).toBeInTheDocument();
    expect(mockedGetMe).not.toHaveBeenCalled();
  });
});
