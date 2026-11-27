import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ExpenseQuickAddDialog } from "./ExpenseQuickAddDialog";
import { addTripExpense } from "../api";
import { sampleItinerary } from "../test/fixtures";

vi.mock("../api", () => ({
  addTripExpense: vi.fn(),
}));

const mockedAdd = vi.mocked(addTripExpense);

function renderDialog(overrides: { onClose?: () => void; onSaved?: () => void } = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const onClose = overrides.onClose ?? vi.fn();
  const onSaved = overrides.onSaved ?? vi.fn();
  render(
    <QueryClientProvider client={client}>
      <ExpenseQuickAddDialog
        open
        tripId="trip-1"
        plan={sampleItinerary}
        target={{ title: "武侯祠", type: "attraction", dayIndex: 1 }}
        onClose={onClose}
        onSaved={onSaved}
      />
    </QueryClientProvider>,
  );
  return { onClose, onSaved };
}

describe("ExpenseQuickAddDialog", () => {
  beforeEach(() => {
    mockedAdd.mockReset();
  });

  it("prefills the item title, category and day", async () => {
    renderDialog();

    expect(await screen.findByRole("heading", { name: "武侯祠" })).toBeInTheDocument();
    expect(screen.getByLabelText("花费名称")).toHaveValue("武侯祠");
    expect(screen.getByLabelText("花费分类")).toHaveValue("tickets");
    expect(screen.getByLabelText("花费日期")).toHaveValue("1");
    await waitFor(() => expect(screen.getByLabelText("金额")).toHaveFocus());
  });

  it("saves the expense then closes", async () => {
    mockedAdd.mockResolvedValue({
      id: 5,
      trip_id: "trip-1",
      day_index: 1,
      category: "tickets",
      title: "武侯祠",
      amount: 60,
      note: null,
      created_at: "2026-12-01T04:00:00Z",
    });
    const { onClose, onSaved } = renderDialog();

    await userEvent.type(screen.getByLabelText("金额"), "60");
    await userEvent.click(screen.getByRole("button", { name: /记一笔/ }));

    await waitFor(() =>
      expect(mockedAdd).toHaveBeenCalledWith("trip-1", {
        title: "武侯祠",
        amount: 60,
        category: "tickets",
        day_index: 1,
      }),
    );
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("renders nothing when closed", () => {
    const client = new QueryClient();
    render(
      <QueryClientProvider client={client}>
        <ExpenseQuickAddDialog
          open={false}
          tripId="trip-1"
          plan={sampleItinerary}
          target={null}
          onClose={() => undefined}
        />
      </QueryClientProvider>,
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
