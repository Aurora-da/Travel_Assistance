import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DayAdjustmentDialog } from "./DayAdjustmentDialog";
import { sampleItinerary } from "../test/fixtures";

const preview = {
  base_version: 1,
  day_index: 1,
  proposal: sampleItinerary,
  message: "考虑晚到，今天的安排整体顺延。",
  changes: ["将「武侯祠」调整到 10:00–12:00"],
  warnings: ["请确认景点当天开放时间"],
};

describe("DayAdjustmentDialog", () => {
  it("previews before applying and only saves after confirmation", async () => {
    const user = userEvent.setup();
    const onPreview = vi.fn().mockResolvedValue(preview);
    const onApply = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <DayAdjustmentDialog
        open
        dayIndex={1}
        dayLabel="12月4日 · 三国人文"
        onClose={onClose}
        onPreview={onPreview}
        onApply={onApply}
      />,
    );

    expect(screen.getByRole("button", { name: /晚到了/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /天气变化/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /想休息/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /临时换地点/ })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /天气变化/ }));
    await user.type(screen.getByLabelText("补充说明"), "下午有雨");
    await user.click(screen.getByRole("button", { name: "生成调整方案" }));

    expect(await screen.findByText("将发生这些变化")).toBeInTheDocument();
    expect(screen.getByText("将「武侯祠」调整到 10:00–12:00")).toBeInTheDocument();
    expect(screen.getByText("请确认景点当天开放时间")).toBeInTheDocument();
    expect(onPreview).toHaveBeenCalledWith(1, "weather", "下午有雨");
    expect(onApply).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "确认应用" }));
    await waitFor(() => expect(onApply).toHaveBeenCalledWith(preview));
    expect(onClose).toHaveBeenCalled();
  });

  it("cancels without generating or saving a change", async () => {
    const user = userEvent.setup();
    const onPreview = vi.fn();
    const onApply = vi.fn();
    const onClose = vi.fn();

    render(
      <DayAdjustmentDialog
        open
        dayIndex={1}
        dayLabel="12月4日 · 三国人文"
        onClose={onClose}
        onPreview={onPreview}
        onApply={onApply}
      />,
    );

    await user.click(screen.getByRole("button", { name: "取消" }));
    expect(onClose).toHaveBeenCalled();
    expect(onPreview).not.toHaveBeenCalled();
    expect(onApply).not.toHaveBeenCalled();
  });
});
