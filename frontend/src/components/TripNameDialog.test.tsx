import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TripNameDialog } from "./TripNameDialog";

describe("TripNameDialog", () => {
  it("creates a trip with a trimmed user title", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(
      <TripNameDialog open mode="create" onClose={vi.fn()} onConfirm={onConfirm} />,
    );

    const input = screen.getByLabelText("行程名称");
    await user.clear(input);
    await user.type(input, "  成都亲子周末  ");
    await user.click(screen.getByRole("button", { name: "创建行程" }));

    expect(onConfirm).toHaveBeenCalledWith("成都亲子周末");
  });

  it("cancels without creating a trip", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(
      <TripNameDialog open mode="create" onClose={onClose} onConfirm={onConfirm} />,
    );

    await user.click(screen.getByRole("button", { name: "取消" }));

    expect(onClose).toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("prefills the current name when renaming and disables blank names", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(
      <TripNameDialog
        open
        mode="rename"
        initialTitle="旧的行程名"
        onClose={vi.fn()}
        onConfirm={onConfirm}
      />,
    );

    const input = screen.getByLabelText("行程名称");
    expect(input).toHaveValue("旧的行程名");

    await user.clear(input);
    expect(screen.getByRole("button", { name: "保存名称" })).toBeDisabled();

    await user.type(input, "新的行程名");
    await user.click(screen.getByRole("button", { name: "保存名称" }));

    expect(onConfirm).toHaveBeenCalledWith("新的行程名");
  });
});
