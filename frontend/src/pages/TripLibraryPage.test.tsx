import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TripLibraryPage } from "./TripLibraryPage";
import type { CollaborationTripSummary, TripSummary, TripTemplate } from "../types";

const trips: TripSummary[] = [
  {
    id: "trip-1",
    title: "成都人文行",
    status: "ready",
    version: 2,
    destination: "成都",
    start_date: "2026-12-01",
    days: 4,
    travelers: 2,
    has_itinerary: true,
    updated_at: "2026-11-16T10:00:00Z",
  },
  {
    id: "trip-2",
    title: "杭州草稿",
    status: "draft",
    version: 0,
    destination: "杭州",
    start_date: null,
    days: 3,
    travelers: 1,
    has_itinerary: false,
    updated_at: "2026-11-18T10:00:00Z",
  },
];

const templates: TripTemplate[] = [
  {
    id: "template-1",
    name: "周末成都",
    title: "成都两日",
    destination: "成都",
    start_date: null,
    days: 2,
    travelers: 2,
    created_at: "2026-11-10T10:00:00Z",
    updated_at: "2026-11-20T10:00:00Z",
  },
];

const collaborations: CollaborationTripSummary[] = [
  {
    id: "trip-c1",
    title: "京都同行",
    status: "ready",
    destination: "京都",
    start_date: "2026-12-20",
    days: 5,
    travelers: 3,
    updated_at: "2026-11-22T10:00:00Z",
    owner_email: "owner@example.com",
    pending_suggestions: 2,
  },
];

function renderLibrary(overrides: Partial<Parameters<typeof TripLibraryPage>[0]> = {}) {
  const props = {
    trips,
    templates,
    collaborations: [],
    currentTripId: "trip-1",
    loading: false,
    templatesLoading: false,
    collaborationsLoading: false,
    error: null,
    templatesError: null,
    collaborationsError: null,
    busyId: null,
    onOpenTrip: vi.fn(),
    onCopy: vi.fn(),
    onRenameTrip: vi.fn(),
    onDeleteTrip: vi.fn(),
    onSaveTemplate: vi.fn(),
    onShare: vi.fn(),
    onFeedback: vi.fn(),
    onUseTemplate: vi.fn(),
    onDeleteTemplate: vi.fn(),
    onOpenCollaboration: vi.fn(),
    onCreate: vi.fn(),
    ...overrides,
  };
  return { props, ...render(<TripLibraryPage {...props} />) };
}

describe("TripLibraryPage", () => {
  it("renders trips and templates as compact rows", () => {
    renderLibrary();

    expect(screen.getByRole("heading", { name: "行程库" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "成都人文行" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "杭州草稿" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "周末成都" })).toBeInTheDocument();
    expect(screen.getByText("当前")).toBeInTheDocument();
    expect(screen.getByText("已就绪")).toBeInTheDocument();

    const row = screen.getByRole("heading", { name: "成都人文行" }).closest("li");
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByText("成都")).toBeInTheDocument();
    expect(within(row as HTMLElement).getByText("4 天")).toBeInTheDocument();
    expect(within(row as HTMLElement).getByText("2 人")).toBeInTheDocument();
    expect(within(row as HTMLElement).getByText(/更新于/)).toBeInTheDocument();

    expect(screen.getByRole("button", { name: "打开行程：成都人文行" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "评价行程：成都人文行" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "存为模板：成都人文行" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "复制行程：成都人文行" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "删除行程：成都人文行" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "使用模板：周末成都" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "删除模板：周末成都" })).toBeInTheDocument();
  });

  it("filters by keyword and content type", async () => {
    const user = userEvent.setup();
    renderLibrary();

    await user.type(screen.getByLabelText("搜索行程"), "杭州");
    expect(screen.getByRole("heading", { name: "杭州草稿" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "成都人文行" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "周末成都" })).not.toBeInTheDocument();

    await user.clear(screen.getByLabelText("搜索行程"));
    await user.click(screen.getByRole("tab", { name: /^草稿/ }));

    expect(screen.getByRole("heading", { name: "杭州草稿" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "成都人文行" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "周末成都" })).not.toBeInTheDocument();
  });

  it("groups ready trips, drafts and templates into separate sections", () => {
    renderLibrary();

    const tripsSection = screen.getByRole("region", { name: "行程" });
    const draftsSection = screen.getByRole("region", { name: "草稿" });
    const templatesSection = screen.getByRole("region", { name: "私有模板" });

    expect(within(tripsSection).getByText("行程 · 1")).toBeInTheDocument();
    expect(within(tripsSection).getByRole("heading", { name: "成都人文行" })).toBeInTheDocument();
    expect(within(tripsSection).queryByRole("heading", { name: "杭州草稿" })).not.toBeInTheDocument();
    expect(within(tripsSection).queryByRole("heading", { name: "周末成都" })).not.toBeInTheDocument();

    expect(within(draftsSection).getByText("草稿 · 1")).toBeInTheDocument();
    expect(within(draftsSection).getByRole("heading", { name: "杭州草稿" })).toBeInTheDocument();
    expect(within(draftsSection).queryByRole("heading", { name: "成都人文行" })).not.toBeInTheDocument();

    expect(within(templatesSection).getByText("私有模板 · 1")).toBeInTheDocument();
    expect(within(templatesSection).getByRole("heading", { name: "周末成都" })).toBeInTheDocument();
    expect(within(templatesSection).queryByRole("heading", { name: "成都人文行" })).not.toBeInTheDocument();
  });

  it("keeps primary actions outside and the remaining actions inside More", async () => {
    const user = userEvent.setup();
    renderLibrary();

    const row = screen.getByRole("heading", { name: "成都人文行" }).closest("li");
    expect(row).not.toBeNull();
    const labels = within(row as HTMLElement)
      .getAllByRole("button")
      .map((button) => button.textContent?.trim());
    expect(labels).toEqual(["评价行程", "存为模板", "打开", "更多"]);

    await user.click(within(row as HTMLElement).getByRole("button", { name: "行程更多操作：成都人文行" }));
    const menu = await screen.findByRole("menu", { name: "成都人文行 的行程操作" });
    expect(menu).toHaveClass("fixed");
    expect(menu.parentElement).toBe(document.body);
    expect(within(menu).getAllByRole("menuitem").map((item) => item.textContent?.trim())).toEqual([
      "复制",
      "重命名",
      "删除",
      "分享",
    ]);

    const draftRow = screen.getByRole("heading", { name: "杭州草稿" }).closest("li");
    expect(draftRow).not.toBeNull();
    const draftLabels = within(draftRow as HTMLElement)
      .getAllByRole("button")
      .map((button) => button.textContent?.trim());
    expect(draftLabels).toEqual(["打开", "更多"]);

    await user.click(within(draftRow as HTMLElement).getByRole("button", { name: "行程更多操作：杭州草稿" }));
    const draftMenu = await screen.findByRole("menu", { name: "杭州草稿 的行程操作" });
    expect(within(draftMenu).getByRole("menuitem", { name: "分享行程：杭州草稿" })).toBeDisabled();
  });

  it("closes the More menu with Escape or an outside click", async () => {
    const user = userEvent.setup();
    renderLibrary();

    const row = screen.getByRole("heading", { name: "成都人文行" }).closest("li");
    expect(row).not.toBeNull();
    const moreButton = within(row as HTMLElement).getByRole("button", { name: "行程更多操作：成都人文行" });

    await user.click(moreButton);
    expect(await screen.findByRole("menu", { name: "成都人文行 的行程操作" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu", { name: "成都人文行 的行程操作" })).not.toBeInTheDocument();

    await user.click(moreButton);
    expect(await screen.findByRole("menu", { name: "成都人文行 的行程操作" })).toBeInTheDocument();
    await user.click(screen.getByRole("heading", { name: "行程库" }));
    expect(screen.queryByRole("menu", { name: "成都人文行 的行程操作" })).not.toBeInTheDocument();
  });

  it("shows an empty result state for unmatched searches", async () => {
    const user = userEvent.setup();
    renderLibrary();

    await user.type(screen.getByLabelText("搜索行程"), "不存在的目的地");

    expect(screen.getByText("没有找到匹配的内容")).toBeInTheDocument();
    expect(screen.getByText("换一个关键词试试，或者清空搜索。")).toBeInTheDocument();
  });

  it("wires row actions to the provided handlers", async () => {
    const user = userEvent.setup();
    const { props } = renderLibrary();

    await user.click(screen.getByRole("button", { name: "打开行程：成都人文行" }));
    await user.click(screen.getByRole("button", { name: "评价行程：成都人文行" }));
    await user.click(screen.getByRole("button", { name: "存为模板：成都人文行" }));

    const openMenu = async () => {
      await user.click(screen.getByRole("button", { name: "行程更多操作：成都人文行" }));
      return screen.findByRole("menu", { name: "成都人文行 的行程操作" });
    };

    await user.click(within(await openMenu()).getByRole("menuitem", { name: "复制行程：成都人文行" }));
    await user.click(within(await openMenu()).getByRole("menuitem", { name: "重命名行程：成都人文行" }));
    await user.click(within(await openMenu()).getByRole("menuitem", { name: "删除行程：成都人文行" }));
    await user.click(within(await openMenu()).getByRole("menuitem", { name: "分享行程：成都人文行" }));

    await user.click(screen.getByRole("button", { name: "使用模板：周末成都" }));
    await user.click(screen.getByRole("button", { name: "删除模板：周末成都" }));

    expect(props.onOpenTrip).toHaveBeenCalledWith("trip-1");
    expect(props.onFeedback).toHaveBeenCalledWith(trips[0]);
    expect(props.onSaveTemplate).toHaveBeenCalledWith(trips[0]);
    expect(props.onCopy).toHaveBeenCalledWith(trips[0]);
    expect(props.onRenameTrip).toHaveBeenCalledWith(trips[0]);
    expect(props.onDeleteTrip).toHaveBeenCalledWith(trips[0]);
    expect(props.onShare).toHaveBeenCalledWith(trips[0]);
    expect(props.onUseTemplate).toHaveBeenCalledWith(templates[0]);
    expect(props.onDeleteTemplate).toHaveBeenCalledWith(templates[0]);
  });

  it("lists collaboration trips separately and only offers an open action", async () => {
    const user = userEvent.setup();
    const { props } = renderLibrary({ collaborations });

    const section = screen.getByRole("region", { name: "同行行程" });
    expect(within(section).getByText("同行行程 · 1")).toBeInTheDocument();
    const row = within(section).getByRole("heading", { name: "京都同行" }).closest("li");
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByText("来自 owner@example.com")).toBeInTheDocument();
    expect(within(row as HTMLElement).getByText("2 条建议待处理")).toBeInTheDocument();
    expect(within(row as HTMLElement).getAllByRole("button").map((button) => button.textContent?.trim())).toEqual([
      "打开",
    ]);
    expect(within(row as HTMLElement).queryByRole("button", { name: /复制|删除|存为模板/ })).not.toBeInTheDocument();

    await user.click(within(row as HTMLElement).getByRole("button", { name: "打开同行行程：京都同行" }));
    expect(props.onOpenCollaboration).toHaveBeenCalledWith("trip-c1");
  });

  it("filters to collaboration trips with the dedicated tab", async () => {
    const user = userEvent.setup();
    renderLibrary({ collaborations });

    await user.click(screen.getByRole("tab", { name: /^同行/ }));

    expect(screen.getByRole("heading", { name: "京都同行" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "成都人文行" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "周末成都" })).not.toBeInTheDocument();
  });

  it("keeps loading and empty states", () => {
    const { unmount } = renderLibrary({ loading: true });
    expect(screen.getByText("正在读取行程...")).toBeInTheDocument();
    unmount();

    renderLibrary({ trips: [], templates: [] });
    expect(screen.getByText("这里还是空的")).toBeInTheDocument();
  });
});
