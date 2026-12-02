import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ConfirmDialog } from "./ConfirmDialog";

function renderDialog(overrides: Partial<Parameters<typeof ConfirmDialog>[0]> = {}) {
  const props = {
    open: true,
    title: "删除行程「成都四日」？",
    description: "删除后无法恢复。",
    confirmLabel: "删除",
    busy: false,
    tone: "danger" as const,
    onConfirm: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
  render(<ConfirmDialog {...props} />);
  return props;
}

describe("ConfirmDialog", () => {
  it("renders the confirmation copy and confirms on click", async () => {
    const user = userEvent.setup();
    const props = renderDialog();

    const dialog = screen.getByRole("dialog", { name: "删除行程「成都四日」？" });
    expect(dialog).toHaveTextContent("删除后无法恢复。");

    await user.click(screen.getByRole("button", { name: "删除" }));

    expect(props.onConfirm).toHaveBeenCalledTimes(1);
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it("closes through the cancel button and the Escape key", async () => {
    const user = userEvent.setup();
    const props = renderDialog();

    await user.click(screen.getByRole("button", { name: "取消" }));
    expect(props.onClose).toHaveBeenCalledTimes(1);

    await user.keyboard("{Escape}");
    expect(props.onClose).toHaveBeenCalledTimes(2);
  });

  it("locks the dialog while a request is in flight", async () => {
    const user = userEvent.setup();
    const props = renderDialog({ busy: true });

    const confirm = screen.getByRole("button", { name: "删除" });
    const cancel = screen.getByRole("button", { name: "取消" });
    expect(confirm).toBeDisabled();
    expect(cancel).toBeDisabled();

    await user.keyboard("{Escape}");
    expect(props.onClose).not.toHaveBeenCalled();
    expect(props.onConfirm).not.toHaveBeenCalled();
  });
});