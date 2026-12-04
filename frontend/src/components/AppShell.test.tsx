import { beforeAll, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { AppShell } from "./AppShell";

// jsdom does not ship PointerEvent; MouseEvent already carries the clientX
// coordinate the resize math needs.
beforeAll(() => {
  class TestPointerEvent extends MouseEvent {
    pointerId: number;

    constructor(type: string, params: PointerEventInit = {}) {
      super(type, params);
      this.pointerId = params.pointerId ?? 0;
    }
  }
  Object.defineProperty(window, "PointerEvent", {
    value: TestPointerEvent,
    writable: true,
  });
});

function renderShell() {
  return render(
    <AppShell
      activePage="trip"
      onNavigate={vi.fn()}
      onCreate={vi.fn()}
      onOpenSettings={vi.fn()}
      onOpenHistory={vi.fn()}
      onOpenFeedback={vi.fn()}
      onLogout={vi.fn()}
      userInitial="T"
      userEmail="traveler@example.com"
    >
      <div>workspace</div>
    </AppShell>,
  );
}

function getRail() {
  const separator = screen.getByRole("separator", { name: "调整侧边栏宽度" });
  const rail = separator.closest("aside");
  if (!rail) throw new Error("rail not found");
  return { separator, rail };
}

describe("AppShell rail resizing", () => {
  it("resizes the rail by dragging and persists the width", () => {
    renderShell();
    const { separator, rail } = getRail();
    expect(rail).toHaveStyle({ width: "228px" });

    fireEvent.pointerDown(separator, { pointerId: 1, button: 0, clientX: 228 });
    fireEvent.pointerMove(separator, { pointerId: 1, clientX: 300 });
    fireEvent.pointerUp(separator, { pointerId: 1, clientX: 300 });

    expect(rail).toHaveStyle({ width: "300px" });
    expect(localStorage.getItem("ta_rail_width")).toBe("300");
  });

  it("clamps the width to the allowed range", () => {
    renderShell();
    const { separator, rail } = getRail();

    fireEvent.pointerDown(separator, { pointerId: 1, button: 0, clientX: 228 });
    fireEvent.pointerMove(separator, { pointerId: 1, clientX: 900 });
    fireEvent.pointerUp(separator, { pointerId: 1, clientX: 900 });
    expect(rail).toHaveStyle({ width: "360px" });

    fireEvent.pointerDown(separator, { pointerId: 2, button: 0, clientX: 360 });
    fireEvent.pointerMove(separator, { pointerId: 2, clientX: 0 });
    fireEvent.pointerUp(separator, { pointerId: 2, clientX: 0 });
    expect(rail).toHaveStyle({ width: "200px" });
  });

  it("supports keyboard resizing and a double-click reset", () => {
    renderShell();
    const { separator, rail } = getRail();

    fireEvent.keyDown(separator, { key: "ArrowRight" });
    expect(rail).toHaveStyle({ width: "244px" });

    fireEvent.keyDown(separator, { key: "ArrowLeft" });
    expect(rail).toHaveStyle({ width: "228px" });

    fireEvent.keyDown(separator, { key: "ArrowRight" });
    fireEvent.doubleClick(separator);
    expect(rail).toHaveStyle({ width: "228px" });
    expect(localStorage.getItem("ta_rail_width")).toBe("228");
  });

  it("restores and clamps a saved width", () => {
    localStorage.setItem("ta_rail_width", "999");
    renderShell();
    expect(getRail().rail).toHaveStyle({ width: "360px" });
  });
});
