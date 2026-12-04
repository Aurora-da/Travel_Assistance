import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ItineraryPanel } from "./ItineraryPanel";
import { getPoiCandidates } from "../api";
import { sampleIntake, sampleItinerary } from "../test/fixtures";
import { addDays, shortDate } from "../lib/format";
import { shanghaiToday } from "../lib/execution";

function livePlan() {
  const today = shanghaiToday();
  return {
    ...sampleItinerary,
    days: sampleItinerary.days.map((day, index) => ({ ...day, date: addDays(today, index) })),
  };
}

vi.mock("../api", () => ({
  getPoiCandidates: vi.fn(),
}));

const mockedCandidates = vi.mocked(getPoiCandidates);

describe("ItineraryPanel", () => {
  beforeEach(() => {
    mockedCandidates.mockResolvedValue([
      {
        amap_id: "demo-candidate",
        name: "成都博物馆",
        address: "成都市青羊区小河街1号",
        lng: 104.067,
        lat: 30.657,
        category: "museum",
        distance_m: 1200,
      },
    ]);
  });

  it("renders itinerary, budget and switches days", async () => {
    const user = userEvent.setup();
    render(<ItineraryPanel tripId="trip-1" plan={sampleItinerary} intake={sampleIntake} editable />);

    expect(screen.getByText(sampleItinerary.title)).toBeInTheDocument();
    expect(screen.getByText("¥3,180")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "武侯祠" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "陈麻婆豆腐" })).toBeInTheDocument();
    expect(screen.getByText("多云 8–15℃")).toBeInTheDocument();
    expect(screen.getByText("官方价")).toBeInTheDocument();
    expect(screen.getByText("09:00-18:00")).toBeInTheDocument();
    expect(screen.getByText("需提前预约")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /12月2日/ }));
    expect(screen.getByRole("heading", { name: "成都博物馆" })).toBeInTheDocument();
    expect(screen.queryByText("武侯祠")).not.toBeInTheDocument();
  });

  it("renders a day-by-day generation preview before a validated plan arrives", () => {
    render(
      <ItineraryPanel
        intake={sampleIntake}
        activity="generating"
        progress={{ phase: "researching", text: "正在查找武侯祠与周边餐厅..." }}
      />,
    );

    const progress = screen.getByRole("region", { name: "行程生成进度" });
    expect(within(progress).getByRole("heading", { name: /正在为成都生成 4 天行程/ })).toBeInTheDocument();
    expect(within(progress).getByText("正在查找武侯祠与周边餐厅...")).toBeInTheDocument();
    expect(within(progress).getByText("D1")).toBeInTheDocument();
    expect(within(progress).getByText("D4")).toBeInTheDocument();
    expect(within(progress).getByText("检索地点")).toBeInTheDocument();
  });

  it("keeps the current plan visible while an edit is being applied", () => {
    render(
      <ItineraryPanel
        plan={sampleItinerary}
        intake={sampleIntake}
        activity="updating"
        progress={{ phase: "editing", text: "正在减少第二天的景点..." }}
      />,
    );

    expect(screen.getByRole("heading", { name: sampleItinerary.title })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("正在按你的要求调整行程");
    expect(screen.getByText("正在减少第二天的景点...")).toBeInTheDocument();
  });

  it("emits remove, move and replace operations", async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    render(
      <ItineraryPanel
        tripId="trip-1"
        plan={sampleItinerary}
        intake={sampleIntake}
        editable
        onEdit={onEdit}
      />,
    );

    await user.click(screen.getByRole("button", { name: "删除武侯祠" }));
    expect(onEdit).toHaveBeenCalledWith([{ op: "remove_item", item_id: "item-a" }]);

    await user.selectOptions(screen.getByLabelText("移动武侯祠到其他天"), "2");
    expect(onEdit).toHaveBeenCalledWith([
      { op: "move_item", item_id: "item-a", to_day_index: 2, position: 999 },
    ]);

    await user.click(screen.getAllByRole("button", { name: "换一个" })[0]);
    expect(await screen.findByText("换一个地点")).toBeInTheDocument();
    expect(await screen.findByText("成都博物馆")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /成都博物馆/ }));
    await waitFor(() => {
      expect(onEdit).toHaveBeenCalledWith([
        expect.objectContaining({ op: "replace_item", item_id: "item-a" }),
      ]);
    });
  });

  it("does not render trip-level copy, feedback, share or undo actions", () => {
    render(<ItineraryPanel plan={sampleItinerary} intake={sampleIntake} editable />);

    expect(screen.queryByRole("button", { name: "复制行程文本" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /评价行程/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /分享/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /撤销/ })).not.toBeInTheDocument();
  });

  it("switches between plan and execution views", async () => {
    const user = userEvent.setup();

    function ControlledPanel() {
      const [mode, setMode] = useState<"plan" | "execute">("plan");
      return (
        <ItineraryPanel
          tripId="trip-1"
          plan={livePlan()}
          intake={sampleIntake}
          editable
          mode={mode}
          onModeChange={setMode}
          progressItems={[]}
          onProgressChange={() => undefined}
        />
      );
    }

    render(<ControlledPanel />);
    expect(screen.queryByRole("region", { name: "当日执行进度" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "执行" }));
    expect(await screen.findByRole("region", { name: "当日执行进度" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "完成武侯祠" })).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "计划" }));
    await waitFor(() =>
      expect(screen.queryByRole("region", { name: "当日执行进度" })).not.toBeInTheDocument(),
    );
  });

  it("emits done and skipped progress for today's items", async () => {
    const user = userEvent.setup();
    const onProgressChange = vi.fn();
    render(
      <ItineraryPanel
        tripId="trip-1"
        plan={livePlan()}
        intake={sampleIntake}
        editable
        mode="execute"
        onModeChange={() => undefined}
        progressItems={[]}
        onProgressChange={onProgressChange}
      />,
    );

    await user.click(screen.getByRole("button", { name: "完成武侯祠" }));
    expect(onProgressChange).toHaveBeenCalledWith("item-a", "done");

    await user.click(screen.getByRole("button", { name: "跳过陈麻婆豆腐" }));
    expect(onProgressChange).toHaveBeenCalledWith("item-meal", "skipped");
  });

  it("offers in-day adjustment only while viewing today in execute mode", async () => {
    const user = userEvent.setup();
    const onPreviewDayAdjustment = vi.fn().mockResolvedValue({
      base_version: 1,
      day_index: 1,
      proposal: livePlan(),
      message: "今天的安排已顺延。",
      changes: ["将「武侯祠」调整到 10:00–12:00"],
      warnings: [],
    });
    const onApplyDayAdjustment = vi.fn().mockResolvedValue(undefined);
    const plan = livePlan();

    render(
      <ItineraryPanel
        tripId="trip-1"
        plan={plan}
        intake={sampleIntake}
        editable
        mode="execute"
        onModeChange={() => undefined}
        progressItems={[]}
        onProgressChange={() => undefined}
        onPreviewDayAdjustment={onPreviewDayAdjustment}
        onApplyDayAdjustment={onApplyDayAdjustment}
      />,
    );

    await user.click(screen.getByRole("button", { name: "调整今天" }));
    expect(screen.getByRole("dialog", { name: "调整今天" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "关闭" }));

    await user.click(
      screen.getByRole("button", { name: new RegExp(shortDate(addDays(shanghaiToday(), 1))) }),
    );
    expect(screen.queryByRole("button", { name: "调整今天" })).not.toBeInTheDocument();
  });

  it("offers quick expense logging for today's items in execute mode", async () => {
    const user = userEvent.setup();
    const onLogExpense = vi.fn();
    render(
      <ItineraryPanel
        tripId="trip-1"
        plan={livePlan()}
        intake={sampleIntake}
        editable
        mode="execute"
        onModeChange={() => undefined}
        progressItems={[]}
        onProgressChange={() => undefined}
        onLogExpense={onLogExpense}
      />,
    );

    await user.click(screen.getByRole("button", { name: "记录武侯祠的花费" }));
    expect(onLogExpense).toHaveBeenCalledWith(expect.objectContaining({ id: "item-a" }), 1);
  });

  it("shows completed items with an undo action", () => {
    render(
      <ItineraryPanel
        plan={livePlan()}
        intake={sampleIntake}
        editable
        mode="execute"
        onModeChange={() => undefined}
        progressItems={[
          { item_id: "item-a", status: "done", updated_at: "2026-12-01T02:00:00Z" },
        ]}
        onProgressChange={() => undefined}
      />,
    );

    expect(within(screen.getByRole("region", { name: "当日执行进度" })).getByText("完成 1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "取消完成" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "完成武侯祠" })).not.toBeInTheDocument();
  });

  it("never exposes check-in controls on a read-only share view", () => {
    render(
      <ItineraryPanel
        plan={livePlan()}
        intake={sampleIntake}
        editable={false}
        mode="execute"
        progressItems={[]}
        onProgressChange={() => undefined}
      />,
    );

    expect(screen.queryByRole("tab", { name: "执行" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "当日执行进度" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /完成武侯祠|跳过陈麻婆豆腐/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /记录武侯祠的花费/ })).not.toBeInTheDocument();
  });

  it("hides editing controls in read-only mode", () => {
    render(<ItineraryPanel plan={sampleItinerary} editable={false} />);
    expect(screen.queryByRole("button", { name: "换一个" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /撤销/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /评价行程/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /删除武侯祠/ })).not.toBeInTheDocument();
  });

  it("opens day route, budget and advice from toolbar dialogs", async () => {
    const user = userEvent.setup();
    render(<ItineraryPanel plan={sampleItinerary} intake={sampleIntake} editable />);

    expect(screen.queryByText(/当天约/)).not.toBeInTheDocument();
    expect(screen.queryByText("预算明细")).not.toBeInTheDocument();
    expect(screen.queryByText(/条出行提示/)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "当天路线" }));
    let dialog = screen.getByRole("dialog", { name: "当天路线" });
    expect(within(dialog).getByText("未配置高德 JS Key，展示地点清单")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "关闭" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "预算构成" }));
    dialog = screen.getByRole("dialog", { name: "预算构成" });
    expect(within(dialog).getByText("住宿")).toBeInTheDocument();
    expect(within(dialog).getByText("合计")).toBeInTheDocument();
    expect(within(dialog).getByText("¥3,180")).toBeInTheDocument();
    expect(
      within(dialog).getByText(/价格来源：官方价 1 项 · 平台参考 1 项 · 估算 2 项/),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "关闭" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "当天建议" }));
    dialog = screen.getByRole("dialog", { name: "当天建议" });
    expect(within(dialog).getByText("门票价格以官方当日公示为准")).toBeInTheDocument();
    expect(within(dialog).getByText("出发前 3 天请再次确认天气")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "关闭" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps the day strip focused on dates instead of day themes", () => {
    render(<ItineraryPanel plan={sampleItinerary} intake={sampleIntake} editable />);

    const dayButton = screen.getByRole("button", { name: /12月1日/ });
    expect(within(dayButton).queryByText("三国人文 · 老城烟火")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "三国人文 · 老城烟火" })).toBeInTheDocument();
  });

  it("keeps travelers and budget metadata out of the hero title", () => {
    const plan = { ...sampleItinerary, title: "成都 4 日美食与人文之旅（2人·舒适档）" };
    render(<ItineraryPanel plan={plan} intake={sampleIntake} editable />);

    expect(screen.getByRole("heading", { name: "成都 4 日美食与人文之旅" })).toBeInTheDocument();
    expect(screen.queryByText(/（2人·舒适档）/)).not.toBeInTheDocument();
  });

  it("renders without a duplicated header or trip-level actions when showHero is false", () => {
    render(
      <ItineraryPanel plan={sampleItinerary} intake={sampleIntake} editable showHero={false} />,
    );

    expect(screen.queryByRole("heading", { name: sampleItinerary.title })).not.toBeInTheDocument();
    expect(screen.queryByText("预算估算")).not.toBeInTheDocument();
    expect(screen.queryByText(/全程估算/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "复制行程文本" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /评价行程/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /分享/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /撤销/ })).not.toBeInTheDocument();
  });
});


