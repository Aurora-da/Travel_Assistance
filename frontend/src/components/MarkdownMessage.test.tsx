import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarkdownMessage } from "./MarkdownMessage";

describe("MarkdownMessage", () => {
  it("renders headings, emphasis and lists from assistant markdown", () => {
    render(
      <MarkdownMessage
        content={"**假设：2 天、2 人、无车**\n\n## D1 黄河线\n- 8:30 从住处出发\n- 9:00 泺口浮桥"}
      />,
    );

    expect(screen.getByText("假设：2 天、2 人、无车").tagName).toBe("STRONG");
    expect(screen.getByRole("heading", { level: 3, name: "D1 黄河线" })).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.queryByText(/\*\*/)).not.toBeInTheDocument();
  });

  it("keeps links safe and does not render raw HTML", () => {
    const { container } = render(
      <MarkdownMessage
        content={"[景区官方页面](https://example.com)\n\n<script>alert('x')</script>\n\n**安全内容**"}
      />,
    );

    const link = screen.getByRole("link", { name: "景区官方页面" });
    expect(link).toHaveAttribute("href", "https://example.com");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noreferrer noopener");
    expect(container.querySelector("script")).not.toBeInTheDocument();
    expect(screen.getByText("安全内容")).toBeInTheDocument();
  });
});
