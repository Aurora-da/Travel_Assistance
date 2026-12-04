import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FeedbackDialog } from "./FeedbackDialog";
import { getTripFeedback, saveTripFeedback } from "../api";
import type { TripFeedback } from "../types";

vi.mock("../api", () => ({
  getTripFeedback: vi.fn(),
  saveTripFeedback: vi.fn(),
}));

const mockedGet = vi.mocked(getTripFeedback);
const mockedSave = vi.mocked(saveTripFeedback);

const sampleFeedback: TripFeedback = {
  id: 1,
  trip_id: "trip-1",
  itinerary_version: 3,
  rating: 4,
  day_index: 2,
  reasons: ["route"],
  comment: "路线有点绕",
  created_at: "2026-11-24T10:00:00Z",
  updated_at: "2026-11-24T10:00:00Z",
};

const days = [
  { day_index: 1, label: "12月1日 · 老城慢行" },
  { day_index: 2, label: "12月2日 · 博物馆日" },
];

function renderDialog(onSaved = vi.fn()) {
  render(
    <FeedbackDialog
      open
      tripId="trip-1"
      days={days}
      onClose={vi.fn()}
      onSaved={onSaved}
    />,
  );
  return onSaved;
}

describe("FeedbackDialog", () => {
  beforeEach(() => {
    mockedGet.mockResolvedValue(null);
    mockedSave.mockResolvedValue(sampleFeedback);
  });

  it("loads and shows the existing feedback", async () => {
    mockedGet.mockResolvedValue(sampleFeedback);
    renderDialog();

    expect(await screen.findByRole("radio", { name: "4 星" })).toBeChecked();
    expect(screen.getByLabelText(/问题日期/)).toHaveValue("2");
    expect(screen.getByRole("checkbox", { name: "路线不顺" })).toBeChecked();
    expect(screen.getByLabelText(/补充说明/)).toHaveValue("路线有点绕");
  });

  it("does not allow submitting without a rating", async () => {
    const user = userEvent.setup();
    renderDialog();

    const saveOnly = await screen.findByRole("button", { name: "仅保存" });
    const saveAndOptimize = screen.getByRole("button", { name: "保存并优化" });
    expect(saveOnly).toBeDisabled();
    expect(saveAndOptimize).toBeDisabled();

    await user.click(screen.getByRole("radio", { name: "3 星" }));
    expect(saveOnly).toBeEnabled();
    expect(saveAndOptimize).toBeEnabled();
  });

  it("submits the selected rating, day, reasons and comment", async () => {
    const user = userEvent.setup();
    mockedSave.mockResolvedValue({ ...sampleFeedback, rating: 5, day_index: 2 });
    const onSaved = renderDialog();

    await user.click(await screen.findByRole("radio", { name: "5 星" }));
    await user.selectOptions(screen.getByLabelText(/问题日期/), "2");
    await user.click(screen.getByRole("checkbox", { name: "太赶" }));
    await user.click(screen.getByRole("checkbox", { name: "路线不顺" }));
    await user.type(screen.getByLabelText(/补充说明/), "  需要更多休息时间  ");
    await user.click(screen.getByRole("button", { name: "仅保存" }));

    await waitFor(() => {
      expect(mockedSave).toHaveBeenCalledWith("trip-1", {
        rating: 5,
        day_index: 2,
        reasons: ["too_busy", "route"],
        comment: "需要更多休息时间",
      });
    });
    expect(onSaved).toHaveBeenCalledWith(
      expect.objectContaining({ id: 1, rating: 5 }),
      "save",
    );
  });

  it("can hand the saved feedback to the Agent for optimization", async () => {
    const user = userEvent.setup();
    const onSaved = renderDialog();

    await user.click(await screen.findByRole("radio", { name: "3 星" }));
    await user.click(screen.getByRole("button", { name: "保存并优化" }));

    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }), "optimize");
    });
  });

  it("hides the optimize action when optimizing the trip is not available", async () => {
    render(
      <FeedbackDialog
        open
        tripId="trip-other"
        days={days}
        allowOptimize={false}
        onClose={vi.fn()}
      />,
    );

    expect(await screen.findByRole("button", { name: "仅保存" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "保存并优化" })).not.toBeInTheDocument();
  });

  it("shows a save error and stays open", async () => {
    const user = userEvent.setup();
    mockedSave.mockRejectedValue(new Error("网络错误，请稍后重试"));
    const onSaved = renderDialog();

    await user.click(await screen.findByRole("radio", { name: "2 星" }));
    await user.click(screen.getByRole("button", { name: "仅保存" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("网络错误，请稍后重试");
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("keeps the form usable when existing feedback cannot be loaded", async () => {
    mockedGet.mockRejectedValue(new Error("not found"));
    renderDialog();

    expect(await screen.findByText("没有读取到历史反馈，可以直接重新填写。")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "5 星" })).toBeEnabled();
  });
});
