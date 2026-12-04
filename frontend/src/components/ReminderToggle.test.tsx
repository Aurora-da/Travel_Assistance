import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReminderToggle } from "./ReminderToggle";
import { getTripReminder, putTripReminder } from "../api";
import type { TripReminder } from "../types";

vi.mock("../api", () => ({
  getTripReminder: vi.fn(),
  putTripReminder: vi.fn(),
}));

const mockedGet = vi.mocked(getTripReminder);
const mockedPut = vi.mocked(putTripReminder);

const off: TripReminder = {
  enabled: false,
  daily_hour: 7,
  advance_days: 3,
  email: "traveller@example.com",
  smtp_ready: true,
  unsubscribe_token: "token",
  recent_deliveries: [],
};

function renderToggle(ready = true) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <ReminderToggle tripId="trip-1" ready={ready} />
    </QueryClientProvider>,
  );
}

describe("ReminderToggle", () => {
  beforeEach(() => {
    mockedGet.mockResolvedValue(off);
    mockedPut.mockResolvedValue({ ...off, enabled: true });
  });

  it("shows the delivery target and current state", async () => {
    renderToggle();
    expect(await screen.findByText("邮件通知当天行程")).toBeInTheDocument();
    expect(await screen.findByTitle(/traveller@example.com/)).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "邮件通知当天行程" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  it("enables reminders and refreshes the switch", async () => {
    renderToggle();
    const toggle = await screen.findByRole("switch");
    await userEvent.click(toggle);

    await waitFor(() => expect(mockedPut).toHaveBeenCalledTimes(1));
    expect(mockedPut).toHaveBeenCalledWith("trip-1", {
      enabled: true,
      daily_hour: 7,
      advance_days: 3,
    });
    await waitFor(() =>
      expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true"),
    );
  });

  it("stays disabled before an itinerary exists", async () => {
    renderToggle(false);
    expect(screen.getByTitle(/生成行程后可以开启邮件提醒/)).toBeInTheDocument();
    expect(await screen.findByRole("switch", { name: "邮件通知当天行程" })).toBeDisabled();
  });

  it("warns when SMTP is not configured", async () => {
    mockedGet.mockResolvedValue({ ...off, enabled: true, smtp_ready: false });
    renderToggle();
    expect(await screen.findByText(/邮件服务尚未配置/)).toBeInTheDocument();
  });
});
