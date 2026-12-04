import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider, THEME_STORAGE_KEY, useTheme } from "./theme";

function Probe() {
  const { mode, resolvedTheme, setMode } = useTheme();
  return (
    <div>
      <p data-testid="mode">{mode}</p>
      <p data-testid="resolved">{resolvedTheme}</p>
      <button type="button" onClick={() => setMode("light")}>light</button>
      <button type="button" onClick={() => setMode("dark")}>dark</button>
      <button type="button" onClick={() => setMode("system")}>system</button>
    </div>
  );
}

function stubMatchMedia(initial: boolean) {
  let listener: (() => void) | null = null;
  const media = {
    matches: initial,
    media: "(prefers-color-scheme: dark)",
    onchange: null,
    addEventListener: (_event: string, callback: () => void) => {
      listener = callback;
    },
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  };
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn(() => media),
  });
  return {
    media,
    update(matches: boolean) {
      media.matches = matches;
      act(() => listener?.());
    },
  };
}

describe("ThemeProvider", () => {
  beforeEach(() => {
    stubMatchMedia(false);
  });

  it("defaults to the system appearance", () => {
    render(<ThemeProvider><Probe /></ThemeProvider>);
    expect(screen.getByTestId("mode")).toHaveTextContent("system");
    expect(screen.getByTestId("resolved")).toHaveTextContent("light");
    expect(document.documentElement).not.toHaveClass("dark");
  });

  it("applies and stores dark mode", async () => {
    const user = userEvent.setup();
    render(<ThemeProvider><Probe /></ThemeProvider>);
    await user.click(screen.getByRole("button", { name: "dark" }));

    expect(document.documentElement).toHaveClass("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(screen.getByTestId("resolved")).toHaveTextContent("dark");
  });

  it("removes the dark class when switching back to light", async () => {
    const user = userEvent.setup();
    render(<ThemeProvider><Probe /></ThemeProvider>);
    await user.click(screen.getByRole("button", { name: "dark" }));
    await user.click(screen.getByRole("button", { name: "light" }));

    expect(document.documentElement).not.toHaveClass("dark");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
  });

  it("follows system changes while in system mode", () => {
    const system = stubMatchMedia(false);
    render(<ThemeProvider><Probe /></ThemeProvider>);
    expect(document.documentElement).not.toHaveClass("dark");

    system.update(true);
    expect(document.documentElement).toHaveClass("dark");
    expect(screen.getByTestId("resolved")).toHaveTextContent("dark");

    system.update(false);
    expect(document.documentElement).not.toHaveClass("dark");
  });

  it("restores the saved mode on mount", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "dark");
    render(<ThemeProvider><Probe /></ThemeProvider>);
    expect(screen.getByTestId("mode")).toHaveTextContent("dark");
    expect(document.documentElement).toHaveClass("dark");
  });
});
