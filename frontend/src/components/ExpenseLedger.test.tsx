import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ExpenseLedger } from "./ExpenseLedger";
import { addTripExpense, deleteTripExpense, getTripExpenses } from "../api";
import { sampleItinerary } from "../test/fixtures";
import type { TripExpenseList } from "../types";

vi.mock("../api", () => ({
  getTripExpenses: vi.fn(),
  addTripExpense: vi.fn(),
  deleteTripExpense: vi.fn(),
}));

const mockedGet = vi.mocked(getTripExpenses);
const mockedAdd = vi.mocked(addTripExpense);
const mockedDelete = vi.mocked(deleteTripExpense);

function ledger(overrides: Partial<TripExpenseList> = {}): TripExpenseList {
  return {
    items: [],
    summary: {
      estimated_total: 2000,
      actual_total: 0,
      remaining: 2000,
      per_category: [
        { category: "transport", estimated: 300, actual: 0 },
        { category: "food", estimated: 600, actual: 0 },
        { category: "tickets", estimated: 200, actual: 0 },
        { category: "lodging", estimated: 800, actual: 0 },
        { category: "other", estimated: 100, actual: 0 },
      ],
      per_day: [
        { day_index: 1, date: "2026-12-01", estimated: 130, actual: 0 },
        { day_index: 2, date: "2026-12-02", estimated: 130, actual: 0 },
      ],
    },
    ...overrides,
  };
}

function renderLedger() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <ExpenseLedger tripId="trip-1" plan={sampleItinerary} />
    </QueryClientProvider>,
  );
}

describe("ExpenseLedger", () => {
  beforeEach(() => {
    mockedGet.mockResolvedValue(ledger());
    mockedAdd.mockReset();
    mockedDelete.mockReset();
  });

  it("compares logged spend with the plan estimate", async () => {
    mockedGet.mockResolvedValue(
      ledger({
        items: [
          {
            id: 1,
            trip_id: "trip-1",
            day_index: 1,
            category: "food",
            title: "陈麻婆豆腐",
            amount: 128,
            note: null,
            created_at: "2026-12-01T04:00:00Z",
          },
        ],
        summary: {
          ...ledger().summary,
          actual_total: 128,
          remaining: 1872,
        },
      }),
    );
    renderLedger();

    expect(await screen.findByText("陈麻婆豆腐")).toBeInTheDocument();
    expect(screen.getAllByText("¥128").length).toBeGreaterThan(0);
    expect(screen.getByText(/还剩 ¥1,872/)).toBeInTheDocument();
    expect(screen.getAllByText(/D1/).length).toBeGreaterThan(0);
  });

  it("adds an expense and resets the form", async () => {
    mockedAdd.mockResolvedValue({
      id: 2,
      trip_id: "trip-1",
      day_index: 2,
      category: "transport",
      title: "地铁",
      amount: 12,
      note: null,
      created_at: "2026-12-02T04:00:00Z",
    });
    renderLedger();

    await screen.findByText(/还剩 ¥2,000/);
    await userEvent.type(screen.getByLabelText("花费名称"), "地铁");
    await userEvent.type(screen.getByLabelText("金额"), "12");
    await userEvent.selectOptions(screen.getByLabelText("花费分类"), "交通");
    await userEvent.selectOptions(screen.getByLabelText("花费日期"), "2");
    await userEvent.click(screen.getByRole("button", { name: /记一笔/ }));

    await waitFor(() => expect(mockedAdd).toHaveBeenCalledTimes(1));
    expect(mockedAdd).toHaveBeenCalledWith("trip-1", {
      title: "地铁",
      amount: 12,
      category: "transport",
      day_index: 2,
    });
    await waitFor(() => expect(screen.getByLabelText("花费名称")).toHaveValue(""));
  });

  it("deletes an expense", async () => {
    mockedGet.mockResolvedValue(
      ledger({
        items: [
          {
            id: 9,
            trip_id: "trip-1",
            day_index: null,
            category: "other",
            title: "寄存行李",
            amount: 20,
            note: null,
            created_at: "2026-12-02T04:00:00Z",
          },
        ],
      }),
    );
    mockedDelete.mockResolvedValue(undefined);
    renderLedger();

    await userEvent.click(await screen.findByRole("button", { name: "删除 寄存行李" }));
    await waitFor(() => expect(mockedDelete).toHaveBeenCalledWith("trip-1", 9));
  });

  it("warns when the trip is over budget", async () => {
    mockedGet.mockResolvedValue(
      ledger({
        summary: {
          ...ledger().summary,
          actual_total: 2300,
          remaining: -300,
        },
      }),
    );
    renderLedger();
    expect(await screen.findByText(/已超预算 ¥300/)).toBeInTheDocument();
  });
});
