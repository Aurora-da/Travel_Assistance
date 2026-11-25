import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ApiError, getConfig, getMe, requestLoginCode, verifyLoginCode } from "../api";
import { LoginPage } from "./LoginPage";

vi.mock("../api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api")>();
  return {
    ...actual,
    getConfig: vi.fn(),
    getMe: vi.fn(),
    requestLoginCode: vi.fn(),
    verifyLoginCode: vi.fn(),
  };
});

const mockedConfig = vi.mocked(getConfig);
const mockedGetMe = vi.mocked(getMe);
const mockedRequest = vi.mocked(requestLoginCode);
const mockedVerify = vi.mocked(verifyLoginCode);

function renderLogin() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/login"]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<div>旅行工作台</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("LoginPage", () => {
  beforeEach(() => {
    mockedConfig.mockResolvedValue({
      demo_mode: true,
      auth_enabled: true,
      max_days: 7,
      pdf_enabled: true,
    });
    mockedGetMe.mockResolvedValue({ user: null, auth_enabled: true, trip_count: 0 });
    mockedRequest.mockReset();
    mockedVerify.mockReset();
  });

  it("puts the brand slogan beside the sign-in form without guest shortcuts", async () => {
    renderLogin();

    expect(
      await screen.findByRole("heading", { level: 1, name: /把想去的地方.*变成走得通的行程/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "登录随行" })).toBeInTheDocument();
    expect(screen.getByLabelText("邮箱")).toBeInTheDocument();
    // The sign-in page no longer offers a way around authentication: the
    // brand is not a link and there is no guest shortcut back to the workspace.
    expect(screen.queryByRole("link", { name: /随行/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "返回工作台" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "先不登录，直接使用" })).not.toBeInTheDocument();
    expect(screen.queryByText(/内测/)).not.toBeInTheDocument();
    expect(screen.queryByText(/示例行程/)).not.toBeInTheDocument();
  });

  it("opens the workspace directly when the visitor is already signed in", async () => {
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

    renderLogin();

    expect(await screen.findByText("旅行工作台")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "登录随行" })).not.toBeInTheDocument();
  });

  it("requests a code, verifies it and returns to the workspace", async () => {
    const user = userEvent.setup();
    mockedRequest.mockResolvedValue({ ok: true, expires_in: 600, resend_after: 60, dev_code: "123456" });
    mockedVerify.mockResolvedValue({
      user: {
        id: "user-1",
        email: "traveler@example.com",
        created_at: "2026-11-25T00:00:00Z",
        last_login_at: "2026-11-25T00:00:00Z",
      },
      claimed_trips: 1,
    });

    renderLogin();
    await user.type(await screen.findByLabelText("邮箱"), "traveler@example.com");
    await user.click(screen.getByRole("button", { name: "发送验证码" }));

    expect(await screen.findByTestId("dev-code")).toHaveTextContent("123456");
    expect(mockedRequest).toHaveBeenCalledWith("traveler@example.com");

    await user.type(screen.getByLabelText("6 位验证码"), "123456");
    await user.click(screen.getByRole("button", { name: "登录并同步" }));

    expect(await screen.findByText(/已合并当前设备的 1 份旧行程/)).toBeInTheDocument();
    expect(await screen.findByText("旅行工作台", {}, { timeout: 3000 })).toBeInTheDocument();
    expect(mockedVerify).toHaveBeenCalledWith("traveler@example.com", "123456");
  });

  it("shows a delivery error from the auth API", async () => {
    const user = userEvent.setup();
    mockedRequest.mockRejectedValue(new ApiError("邮件服务未配置", 503, "auth_unavailable"));

    renderLogin();
    await user.type(await screen.findByLabelText("邮箱"), "traveler@example.com");
    await user.click(screen.getByRole("button", { name: "发送验证码" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("邮件服务未配置");
  });

  it("explains when accounts are disabled", async () => {
    mockedConfig.mockResolvedValue({
      demo_mode: true,
      auth_enabled: false,
      max_days: 7,
      pdf_enabled: true,
    });

    renderLogin();

    expect(await screen.findByText(/登录服务暂未开启/)).toBeInTheDocument();
    expect(screen.queryByLabelText("邮箱")).not.toBeInTheDocument();
  });
});
