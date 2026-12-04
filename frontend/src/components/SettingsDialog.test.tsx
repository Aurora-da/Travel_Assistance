import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SettingsDialog } from "./SettingsDialog";
import { THEME_STORAGE_KEY, ThemeProvider } from "../lib/theme";

function renderDialog() {
  render(
    <ThemeProvider>
      <SettingsDialog
        open
        userEmail="traveler@example.com"
        userInitial="T"
        tripId="trip-1"
        tripReady={false}
        accountBusy={false}
        onClose={vi.fn()}
        onOpenHistory={vi.fn()}
        onLogout={vi.fn()}
        onDeleteAccount={vi.fn()}
      />
    </ThemeProvider>,
  );
}

describe("SettingsDialog appearance", () => {
  it("switches between light, dark and system modes", async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.click(screen.getByRole("button", { name: "外观设置" }));
    const group = screen.getByRole("radiogroup", { name: "外观模式" });
    expect(group).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "跟随系统" })).toHaveAttribute("aria-checked", "true");

    await user.click(screen.getByRole("radio", { name: "黑夜模式" }));
    expect(document.documentElement).toHaveClass("dark");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(screen.getByRole("radio", { name: "黑夜模式" })).toHaveAttribute("aria-checked", "true");

    await user.click(screen.getByRole("radio", { name: "白天模式" }));
    expect(document.documentElement).not.toHaveClass("dark");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");

    await user.click(screen.getByRole("radio", { name: "跟随系统" }));
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("system");
  });

  it("finds the appearance section through search", async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.type(screen.getByRole("textbox", { name: "搜索设置" }), "主题");
    expect(screen.getByRole("button", { name: "外观设置" })).toBeInTheDocument();
  });
});
