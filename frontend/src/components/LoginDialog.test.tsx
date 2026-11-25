import { useState } from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError, requestLoginCode, verifyLoginCode } from "../api";
import { LoginDialog } from "./LoginDialog";

vi.mock("../api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api")>();
  return {
    ...actual,
    requestLoginCode: vi.fn(),
    verifyLoginCode: vi.fn(),
  };
});

const mockedRequest = vi.mocked(requestLoginCode);
const mockedVerify = vi.mocked(verifyLoginCode);

function Harness({ onLoggedIn }: { onLoggedIn: (result: Awaited<ReturnType<typeof verifyLoginCode>>) => void }) {
  const [open, setOpen] = useState(true);
  return (
    <LoginDialog
      open={open}
      onClose={() => setOpen(false)}
      onLoggedIn={(result) => {
        onLoggedIn(result);
        setOpen(false);
      }}
    />
  );
}

describe("LoginDialog", () => {
  beforeEach(() => {
    mockedRequest.mockReset();
    mockedVerify.mockReset();
  });

  it("requests a code then verifies the email login", async () => {
    const user = userEvent.setup();
    const onLoggedIn = vi.fn();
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

    render(<Harness onLoggedIn={onLoggedIn} />);
    await user.type(screen.getByLabelText("邮箱"), "traveler@example.com");
    await user.click(screen.getByRole("button", { name: "发送验证码" }));

    expect(await screen.findByTestId("dev-code")).toHaveTextContent("123456");
    expect(mockedRequest).toHaveBeenCalledWith("traveler@example.com");

    await user.type(screen.getByLabelText("6 位验证码"), "123456");
    await user.click(screen.getByRole("button", { name: "登录并同步" }));

    await waitFor(() => expect(mockedVerify).toHaveBeenCalledWith("traveler@example.com", "123456"));
    expect(onLoggedIn).toHaveBeenCalledWith(expect.objectContaining({ claimed_trips: 1 }));
  });

  it("shows a delivery error from the auth API", async () => {
    const user = userEvent.setup();
    mockedRequest.mockRejectedValue(new ApiError("邮件服务未配置", 503, "auth_unavailable"));

    render(<Harness onLoggedIn={vi.fn()} />);
    await user.type(screen.getByLabelText("邮箱"), "traveler@example.com");
    await user.click(screen.getByRole("button", { name: "发送验证码" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("邮件服务未配置");
  });
});
