import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  BadgeCheck,
  Bus,
  CalendarDays,
  Car,
  Check,
  CircleAlert,
  Clipboard,
  Clock,
  CloudSun,
  Coffee,
  Compass,
  ExternalLink,
  Footprints,
  Hotel,
  Info,
  Lightbulb,
  Loader2,
  Map,
  MapPin,
  MapPinned,
  Navigation,
  Play,
  Receipt,
  RefreshCw,
  RotateCcw,
  MessageSquareHeart,
  Share2,
  SkipForward,
  Sparkles,
  Ticket,
  Trash2,
  Undo2,
  Utensils,
} from "lucide-react";
import type {
  CostEstimate,
  ItineraryOperation,
  ItineraryPlan,
  PoiCandidate,
  PlanItem,
  TransitMode,
  TripIntake,
  TripProgressItem,
  TripProgressStatus,
  TripProgressUpdateStatus,
  VisitCheck,
} from "../types";
import { getPoiCandidates } from "../api";
import {
  BUDGET_LABEL,
  PACE_LABEL,
  addDays,
  closedDaysLabel,
  dateRange,
  distanceLabel,
  durationLabel,
  formatMoney,
  formatRange,
  itemTypeLabel,
  priceSourceLabel,
  shortDate,
  summarizePriceSources,
  tripTitleForDisplay,
  transitLabel,
  weekdayLabel,
} from "../lib/format";
import { copyText } from "../lib/clipboard";
import {
  currentItem,
  findDayForDate,
  getTripPhase,
  navigationUrlFor,
  nextItem,
  progressByItem,
  summarizeDay,
  shanghaiToday,
} from "../lib/execution";
import { formatItineraryText } from "../lib/itineraryText";
import { AmapPanel } from "./AmapPanel";
import { CandidateDrawer } from "./CandidateDrawer";
import { BrandMark, ContourField } from "./BrandMark";
import { DayDetailDialog } from "./DayDetailDialog";

interface Props {
  tripId?: string;
  title?: string;
  plan?: ItineraryPlan | null;
  intake?: TripIntake | null;
  editable?: boolean;
  showHero?: boolean;
  busy?: boolean;
  activity?: "generating" | "updating" | null;
  progress?: { phase?: string | null; text?: string | null } | null;
  amapKey?: string | null;
  securityCode?: string | null;
  conflict?: string | null;
  onEdit?: (operations: ItineraryOperation[]) => void | Promise<void>;
  onUndo?: () => void;
  onShare?: () => void;
  onFeedback?: () => void;
  onRefresh?: () => void;
  mode?: "plan" | "execute";
  onModeChange?: (mode: "plan" | "execute") => void;
  progressItems?: TripProgressItem[];
  onProgressChange?: (itemId: string, status: TripProgressUpdateStatus) => void;
  onLogExpense?: (item: PlanItem, dayIndex: number) => void;
}

const TYPE_STYLES: Record<string, { icon: typeof MapPin; color: string; bg: string }> = {
  attraction: { icon: MapPin, color: "text-brand-700", bg: "bg-brand-50" },
  meal: { icon: Utensils, color: "text-clay-600", bg: "bg-clay-50" },
  hotel_area: { icon: Hotel, color: "text-lake-700", bg: "bg-lake-50" },
  rest: { icon: Coffee, color: "text-amber-700", bg: "bg-amber-50" },
  note: { icon: Info, color: "text-ink-muted", bg: "bg-paper" },
};

function TransitIcon({ mode, className }: { mode?: TransitMode | null; className?: string }) {
  if (mode === "walk") return <Footprints className={className} />;
  if (mode === "transit") return <Bus className={className} />;
  if (mode === "taxi" || mode === "drive") return <Car className={className} />;
  return <ArrowLeftRight className={className} />;
}

function EmptyState() {
  const steps = [
    ["01", "说清方向", "目的地、日期、预算与节奏"],
    ["02", "检索地点", "只用高德可检索、带坐标的 POI"],
    ["03", "排成路线", "校验时间衔接、用餐与单日强度"],
  ];
  return (
    <section className="card relative overflow-hidden">
      <div className="grid gap-8 p-6 sm:p-9 lg:grid-cols-[minmax(0,1fr)_290px] lg:items-center">
        <div>
          <p className="eyebrow">出发之前</p>
          <h2 className="mt-2 max-w-md font-display text-[28px] leading-[1.3] tracking-tight text-ink sm:text-[34px]">
            先定下方向，
            <br />
            再排好每一天。
          </h2>
          <p className="mt-3 max-w-md text-[13.5px] leading-7 text-ink-muted">
            在左侧补充目的地和日期。我会先检索真实地点、天气与路线，再生成一份逐日可执行的行程；哪里不合适，随时改。
          </p>
          <div className="mt-6 grid gap-2.5 sm:grid-cols-3">
            {steps.map(([index, title, body]) => (
              <div key={index} className="rounded-xl border border-line bg-paper/60 p-3.5">
                <span className="text-[10px] font-medium tabular-nums tracking-eyebrow text-clay-600">{index}</span>
                <p className="mt-1.5 text-[12.5px] font-semibold text-ink">{title}</p>
                <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">{body}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="relative overflow-hidden rounded-xl border border-line bg-paper/80 p-5">
          <div className="flex items-center gap-2 text-[11px] text-ink-soft">
            <BrandMark className="h-6 w-6" />
            你的行程会出现在这里
          </div>
          <div className="relative mt-5 pl-5">
            <span className="absolute bottom-3 left-[5px] top-3 w-px bg-line-strong" />
            {[
              ["D1", "抵达 · 老城慢行", "真实地点 + 步行路线"],
              ["D2", "博物馆 · 当地餐桌", "用餐与休息时间留白"],
              ["D3", "周边半日 · 返程", "预算与天气一并核验"],
            ].map(([day, title, body]) => (
              <div key={day} className="relative pb-5 last:pb-0">
                <span className="absolute -left-5 top-1 h-2.5 w-2.5 rounded-full border-2 border-surface bg-brand-600" />
                <p className="text-[10px] font-medium tabular-nums text-clay-600">{day}</p>
                <p className="mt-0.5 text-[12.5px] font-semibold text-ink">{title}</p>
                <p className="mt-0.5 text-[11px] text-ink-muted">{body}</p>
              </div>
            ))}
          </div>
          <div className="mt-4 flex items-center gap-1.5 border-t border-line pt-3 text-[10px] text-ink-soft">
            <MapPinned className="h-3 w-3" /> 地点与路线来自高德地图
          </div>
        </div>
      </div>
    </section>
  );
}

const GENERATION_STEPS = [
  { label: "理解偏好", detail: "确认日期、人数与节奏" },
  { label: "检索地点", detail: "景点、餐饮与天气" },
  { label: "编排路线", detail: "逐日串联并预留交通" },
  { label: "校验提交", detail: "时间、预算与每日强度" },
];

function generationStep(phase?: string | null): number {
  switch (phase) {
    case "understanding":
    case "starting":
      return 0;
    case "researching":
    case "tool":
    case "tool_failed":
      return 1;
    case "agent_thinking":
    case "editing":
    case "planning":
      return 2;
    case "validating":
    case "repairing":
    case "complete":
      return 3;
    default:
      return 0;
  }
}

function ProgressSteps({ phase }: { phase?: string | null }) {
  const current = generationStep(phase);
  return (
    <ol className="mt-5 grid gap-2 sm:grid-cols-2 xl:grid-cols-4" aria-label="生成阶段">
      {GENERATION_STEPS.map((step, index) => {
        const done = index < current || phase === "complete";
        const active = index === current && phase !== "complete";
        return (
          <li
            key={step.label}
            className={clsx(
              "flex items-center gap-2.5 rounded-xl border px-3 py-2.5 transition",
              done && "border-brand-200 bg-brand-50/70",
              active && "border-clay-200 bg-clay-50/80 shadow-sm",
              !done && !active && "border-line bg-surface/70",
            )}
          >
            <span
              className={clsx(
                "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold tabular-nums",
                done && "bg-brand-600 text-white",
                active && "bg-clay-500 text-white",
                !done && !active && "bg-paper text-ink-soft",
              )}
            >
              {done ? <Check className="h-3 w-3" /> : active ? <Loader2 className="h-3 w-3 animate-spin" /> : index + 1}
            </span>
            <span className="min-w-0">
              <span className={clsx("block text-[12px] font-medium", active ? "text-ink" : "text-ink-muted")}>
                {step.label}
              </span>
              <span className="mt-0.5 block truncate text-[10px] text-ink-soft">{step.detail}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function GeneratingState({
  intake,
  progress,
}: {
  intake?: TripIntake | null;
  progress?: { phase?: string | null; text?: string | null } | null;
}) {
  const days = Math.min(Math.max(intake?.days ?? 3, 1), 7);
  const startDate = intake?.start_date;
  const dates = Array.from({ length: days }, (_, index) =>
    startDate ? addDays(startDate, index) : "",
  );

  return (
    <section
      className="animate-rise relative overflow-hidden rounded-2xl border border-line bg-surface shadow-card"
      aria-label="行程生成进度"
      aria-live="polite"
    >
      <div className="relative overflow-hidden bg-brand-900 px-5 py-6 text-brand-50 sm:px-6">
        <ContourField />
        <div className="relative">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-medium tracking-wide text-brand-100">
              <Sparkles className="h-3 w-3" /> Agent 正在规划
            </span>
            <span className="inline-flex items-center gap-1.5 text-[10px] text-brand-100/75">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-clay-300" />
              右侧会随进度逐步展开
            </span>
          </div>
          <h2 className="mt-3 font-display text-[24px] leading-[1.3] tracking-tight text-white sm:text-[29px]">
            正在为{intake?.destination || "目的地"}生成 {days} 天行程
          </h2>
          <p className="mt-2 flex items-center gap-2 text-[12px] leading-6 text-brand-100/85">
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-clay-200" />
            {progress?.text || "正在确认需求，准备检索真实地点..."}
          </p>
        </div>
      </div>

      <div className="px-4 py-5 sm:px-6">
        <ProgressSteps phase={progress?.phase} />

        <div className="mt-5 grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
          {dates.map((date, index) => (
            <article
              key={`${date}-${index}`}
              className="animate-enter rounded-xl border border-line bg-paper/55 p-3.5"
              style={{ animationDelay: `${Math.min(index, 5) * 70}ms` }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold tracking-eyebrow text-clay-600">
                  D{index + 1}
                </span>
                {date && (
                  <span className="text-[10px] tabular-nums text-ink-soft">
                    {shortDate(date)} · {weekdayLabel(date)}
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-[12px] font-medium text-ink">
                {generationStep(progress?.phase) >= 2 ? "正在编排这一天" : "等待编排"}
              </p>
              <div className="mt-3 space-y-2" aria-hidden="true">
                <div className="h-2.5 w-4/5 animate-pulse rounded-full bg-line/90" />
                <div className="h-2.5 w-full animate-pulse rounded-full bg-line/60 [animation-delay:120ms]" />
                <div className="h-2.5 w-3/5 animate-pulse rounded-full bg-line/50 [animation-delay:240ms]" />
              </div>
            </article>
          ))}
        </div>

        <p className="mt-4 flex items-start gap-1.5 text-[10.5px] leading-relaxed text-ink-soft">
          <Info className="mt-0.5 h-3 w-3 shrink-0" />
          真实地点会在时间、路线与预算校验通过后填入；未校验的 POI 不会提前展示。
        </p>
      </div>
    </section>
  );
}

function UpdatingBanner({
  progress,
}: {
  progress?: { phase?: string | null; text?: string | null } | null;
}) {
  return (
    <div
      className="flex items-center gap-3 rounded-xl border border-clay-200 bg-clay-50 px-3.5 py-3 text-clay-800"
      role="status"
      aria-live="polite"
    >
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface/80">
        <Loader2 className="h-4 w-4 animate-spin text-clay-600" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[12px] font-semibold">正在按你的要求调整行程</p>
        <p className="mt-0.5 truncate text-[10.5px] text-clay-700/80">
          {progress?.text || "Agent 正在重新编排，校验通过后会自动同步到右侧"}
        </p>
      </div>
      <span className="hidden shrink-0 items-center gap-1 text-[10px] text-clay-700/75 sm:inline-flex">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-clay-500" /> 同步中
      </span>
    </div>
  );
}

function BudgetBreakdown({ plan }: { plan: ItineraryPlan }) {
  const items = [
    { label: "住宿", value: plan.budget.lodging, color: "bg-brand-600" },
    { label: "餐饮", value: plan.budget.food, color: "bg-clay-500" },
    { label: "交通", value: plan.budget.transport, color: "bg-brand-300" },
    { label: "门票", value: plan.budget.tickets, color: "bg-amber-500" },
    { label: "其他", value: plan.budget.other, color: "bg-line-strong" },
  ];
  const total = Math.max(plan.budget.total, 1);
  const sourceSummary = summarizePriceSources(plan);

  return (
    <div className="text-[12px]">
      <div className="flex h-2.5 overflow-hidden rounded-full bg-paper">
        {items.map((item) => (
          <span
            key={item.label}
            className={item.color}
            style={{ width: `${Math.max(0, (item.value / total) * 100)}%` }}
            title={`${item.label} ${formatMoney(item.value)}`}
          />
        ))}
      </div>
      <dl className="mt-4 grid gap-x-5 gap-y-2.5 sm:grid-cols-2">
        {items.map((item) => (
          <div key={item.label} className="flex items-center justify-between gap-2 text-[11.5px]">
            <dt className="flex items-center gap-1.5 text-ink-muted">
              <span className={`h-1.5 w-1.5 rounded-full ${item.color}`} />
              {item.label}
            </dt>
            <dd className="font-medium tabular-nums text-ink">{formatMoney(item.value)}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex items-baseline justify-between border-t border-line pt-3">
        <span className="text-[11.5px] text-ink-muted">合计</span>
        <span className="font-display text-[18px] tabular-nums text-ink">{formatMoney(plan.budget.total)}</span>
      </div>
      {sourceSummary && (
        <p className="mt-3 rounded-lg bg-paper/70 px-3 py-2 text-[10.5px] leading-relaxed text-ink-soft">
          价格来源：{sourceSummary}。估算价格仅供参考，实际以官方或门店当日公示为准。
        </p>
      )}
    </div>
  );
}

const PRICE_SOURCE_TONE: Record<string, string> = {
  official: "border-moss-200 bg-moss-50 text-moss-700",
  platform: "border-lake-200 bg-lake-50 text-lake-700",
  live: "border-brand-200 bg-brand-50 text-brand-700",
  estimate: "border-line bg-paper text-ink-soft",
};

function PriceSourceTag({ estimate }: { estimate: CostEstimate }) {
  const source = estimate.source;
  const kind = source?.kind ?? "estimate";
  const title = [source?.source_name, source?.checked_at ? `查询于 ${source.checked_at}` : null, source?.note]
    .filter(Boolean)
    .join(" · ");
  return (
    <span
      title={title || "价格来源未标注，按估算展示"}
      className={`rounded-full border px-1.5 py-0.5 text-[9px] font-medium ${PRICE_SOURCE_TONE[kind] ?? PRICE_SOURCE_TONE.estimate}`}
    >
      {priceSourceLabel(kind)}
    </span>
  );
}

function visitCheckTitle(check: VisitCheck): string {
  return [check.source_name, check.checked_at ? `查询于 ${check.checked_at}` : null, check.note]
    .filter(Boolean)
    .join(" · ");
}

function DayAdvice({ warnings }: { warnings: string[] }) {
  if (warnings.length === 0) {
    return (
      <p className="rounded-xl border border-line bg-paper/60 px-4 py-6 text-center text-[12px] text-ink-muted">
        今天暂无额外建议，按行程安排出发即可。
      </p>
    );
  }

  return (
    <ul className="space-y-2">
      {warnings.map((warning) => (
        <li
          key={warning}
          className="flex gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[12px] leading-6 text-amber-900"
        >
          <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
          {warning}
        </li>
      ))}
    </ul>
  );
}

function ItemActions({
  item,
  day,
  plan,
  disabled,
  onReplace,
  onEdit,
}: {
  item: PlanItem;
  day: ItineraryPlan["days"][number];
  plan: ItineraryPlan;
  disabled?: boolean;
  onReplace: (item: PlanItem) => void;
  onEdit: (operations: ItineraryOperation[]) => void | Promise<void>;
}) {
  const movable = day.items.filter((current) => current.type !== "transit" && current.type !== "hotel_area");
  const movableIndex = movable.findIndex((current) => current.id === item.id);
  const iconButton =
    "inline-flex h-11 w-11 items-center justify-center rounded-md text-ink-soft transition hover:bg-paper hover:text-ink disabled:opacity-40 lg:h-7 lg:w-7";

  return (
    <div className="flex items-center gap-0.5">
      {movableIndex > 0 && (
        <button
          type="button"
          aria-label={`上移${item.title}`}
          title="上移"
          disabled={disabled}
          onClick={() => onEdit([{ op: "move_item", item_id: item.id, to_day_index: day.day_index, position: movableIndex - 1 }])}
          className={iconButton}
        >
          <ArrowUp className="h-3.5 w-3.5" />
        </button>
      )}
      {movableIndex >= 0 && movableIndex < movable.length - 1 && (
        <button
          type="button"
          aria-label={`下移${item.title}`}
          title="下移"
          disabled={disabled}
          onClick={() => onEdit([{ op: "move_item", item_id: item.id, to_day_index: day.day_index, position: movableIndex + 1 }])}
          className={iconButton}
        >
          <ArrowDown className="h-3.5 w-3.5" />
        </button>
      )}
      <select
        aria-label={`移动${item.title}到其他天`}
        title="移到其他天"
        disabled={disabled}
        value=""
        onChange={(event) => {
          const target = Number(event.target.value);
          if (!target) return;
          onEdit([{ op: "move_item", item_id: item.id, to_day_index: target, position: 999 }]);
        }}
        className="h-11 max-w-[76px] rounded-md border border-line bg-surface px-1.5 text-[11px] text-ink-muted outline-none disabled:opacity-40 lg:h-7 lg:max-w-[64px] lg:text-[10px]"
      >
        <option value="">移到</option>
        {plan.days
          .filter((target) => target.day_index !== day.day_index)
          .map((target) => (
            <option key={target.day_index} value={target.day_index}>
              D{target.day_index}
            </option>
          ))}
      </select>
      {item.type !== "hotel_area" && item.type !== "note" && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => onReplace(item)}
          className="h-11 rounded-md px-3 text-[11px] font-medium text-brand-700 transition hover:bg-brand-50 disabled:opacity-40 lg:h-7 lg:px-2 lg:text-[10px]"
        >
          换一个
        </button>
      )}
      <button
        type="button"
        aria-label={`删除${item.title}`}
        title="删除"
        disabled={disabled}
        onClick={() => onEdit([{ op: "remove_item", item_id: item.id }])}
        className={`${iconButton} hover:bg-rose-50 hover:text-rose-600`}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

function ExecutionItemActions({
  item,
  status,
  onProgressChange,
}: {
  item: PlanItem;
  status?: TripProgressStatus;
  onProgressChange: (itemId: string, status: TripProgressUpdateStatus) => void;
}) {
  if (status === "done") {
    return (
      <div className="flex items-center gap-2">
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-moss-700">
          <Check className="h-3.5 w-3.5" /> 已完成
        </span>
        <button
          type="button"
          onClick={() => onProgressChange(item.id, "pending")}
          className="inline-flex min-h-[40px] items-center gap-1 rounded-md px-2 text-[11px] text-ink-muted transition hover:bg-paper hover:text-ink lg:min-h-[30px]"
        >
          <RotateCcw className="h-3 w-3" /> 取消完成
        </button>
      </div>
    );
  }
  if (status === "skipped") {
    return (
      <div className="flex items-center gap-2">
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-soft">
          <SkipForward className="h-3.5 w-3.5" /> 已跳过
        </span>
        <button
          type="button"
          onClick={() => onProgressChange(item.id, "pending")}
          className="inline-flex min-h-[40px] items-center gap-1 rounded-md px-2 text-[11px] text-ink-muted transition hover:bg-paper hover:text-ink lg:min-h-[30px]"
        >
          <RotateCcw className="h-3 w-3" /> 恢复待办
        </button>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        aria-label={`完成${item.title}`}
        onClick={() => onProgressChange(item.id, "done")}
        className="inline-flex min-h-[40px] items-center gap-1 rounded-md bg-ink px-2.5 text-[11px] font-medium text-paper transition hover:bg-ink/90 lg:min-h-[30px]"
      >
        <Check className="h-3.5 w-3.5" /> 完成
      </button>
      <button
        type="button"
        aria-label={`跳过${item.title}`}
        onClick={() => onProgressChange(item.id, "skipped")}
        className="inline-flex min-h-[40px] items-center gap-1 rounded-md border border-line px-2.5 text-[11px] font-medium text-ink-muted transition hover:bg-paper lg:min-h-[30px]"
      >
        <SkipForward className="h-3.5 w-3.5" /> 跳过
      </button>
    </div>
  );
}

function ExecutionSummary({
  day,
  today,
  phase,
  items,
}: {
  day: ItineraryPlan["days"][number];
  today: string;
  phase: "before" | "during" | "after";
  items: TripProgressItem[];
}) {
  const isToday = day.date === today;
  const summary = summarizeDay(day, items);
  const active = currentItem(day, items);
  const upcoming = nextItem(day, items);

  let note = "";
  if (phase === "before") note = "行程还没开始，先熟悉一下每天的安排。";
  else if (phase === "after") note = "行程已结束，可以回看每天走过的路线。";
  else if (!isToday) note = `正在预览 D${day.day_index}，只有今天的安排可以打卡。`;

  return (
    <section className="card overflow-hidden" aria-label="当日执行进度">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3.5">
        <div className="min-w-0">
          <p className="eyebrow text-clay-600">{isToday ? "今天" : `D${day.day_index}`}</p>
          <h3 className="mt-1 text-[15px] font-semibold leading-snug text-ink">{day.theme}</h3>
        </div>
        {isToday && (
          <div className="shrink-0 text-right">
            <p className="font-display text-[24px] leading-none tabular-nums text-ink">
              {summary.done}
              <span className="text-[13px] text-ink-soft">/{summary.total}</span>
            </p>
            <p className="mt-1 text-[10px] text-ink-soft">已完成</p>
          </div>
        )}
      </div>

      {isToday && (
        <div className="px-4 py-3.5">
          <div
            className="h-2 overflow-hidden rounded-full bg-paper-deep"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={summary.percent}
            aria-label="今日完成进度"
          >
            <span
              className="block h-full rounded-full bg-brand-600 transition-all"
              style={{ width: `${summary.percent}%` }}
            />
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-ink-muted">
            <span className="inline-flex items-center gap-1 text-moss-700">
              <Check className="h-3 w-3" /> 完成 {summary.done}
            </span>
            <span className="inline-flex items-center gap-1">
              <SkipForward className="h-3 w-3" /> 跳过 {summary.skipped}
            </span>
            <span className="inline-flex items-center gap-1">
              <Play className="h-3 w-3" /> 待办 {summary.pending}
            </span>
          </div>
          {summary.total === 0 ? (
            <p className="mt-3 rounded-xl border border-line bg-paper/60 px-3 py-2 text-[11px] text-ink-muted">
              今天没有需要打卡的项目，按自己的节奏来就好。
            </p>
          ) : (
            (active || upcoming) && (
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {active && (
                  <div className="rounded-xl border border-brand-200 bg-brand-50/70 px-3 py-2">
                    <p className="text-[9px] font-semibold tracking-eyebrow text-brand-700">现在</p>
                    <p className="mt-1 truncate text-[12px] font-medium text-ink">
                      {active.start_time} · {active.title}
                    </p>
                  </div>
                )}
                {upcoming && (
                  <div className="rounded-xl border border-line bg-paper/60 px-3 py-2">
                    <p className="text-[9px] font-semibold tracking-eyebrow text-ink-soft">下一项</p>
                    <p className="mt-1 truncate text-[12px] font-medium text-ink-muted">
                      {upcoming.start_time} · {upcoming.title}
                    </p>
                  </div>
                )}
              </div>
            )
          )}
        </div>
      )}

      {note && (
        <p className="border-t border-line bg-paper/60 px-4 py-2.5 text-[11px] text-ink-muted">{note}</p>
      )}
    </section>
  );
}

function ItemCard({
  item,
  day,
  plan,
  editable,
  busy,
  selected,
  execution,
  onReplace,
  onEdit,
  onLogExpense,
}: {
  item: PlanItem;
  day: ItineraryPlan["days"][number];
  plan: ItineraryPlan;
  editable: boolean;
  busy?: boolean;
  selected: boolean;
  execution?: {
    isToday: boolean;
    status?: TripProgressStatus;
    current?: boolean;
    next?: boolean;
    onProgressChange: (itemId: string, status: TripProgressUpdateStatus) => void;
  } | null;
  onReplace: (item: PlanItem) => void;
  onEdit: (operations: ItineraryOperation[]) => void | Promise<void>;
  onLogExpense?: (item: PlanItem, dayIndex: number) => void;
}) {
  if (item.type === "transit") {
    return (
      <div id={`item-${item.id}`} className="flex items-center gap-2 py-1 pl-[52px] pr-1 text-[11px] text-ink-soft">
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-paper text-ink-muted">
          <TransitIcon mode={item.transit?.mode} className="h-3 w-3" />
        </span>
        <span className="truncate">
          {transitLabel(item.transit?.mode)}
          {item.transit ? ` · ${distanceLabel(item.transit.distance_m)} · ${durationLabel(item.transit.duration_min)}` : ""}
        </span>
        <span className="h-px flex-1 bg-line" />
      </div>
    );
  }

  const style = TYPE_STYLES[item.type] ?? TYPE_STYLES.note;
  const Icon = style.icon;
  const status = execution?.status;
  const isDone = status === "done";
  const isSkipped = status === "skipped";
  const navigationUrl = navigationUrlFor(item);
  const canTrack = item.type !== "note";

  return (
    <article
      id={`item-${item.id}`}
      className={clsx(
        "group lift scroll-mt-28 rounded-xl border bg-surface px-3 py-3 sm:px-3.5",
        selected
          ? "border-brand-500 ring-2 ring-brand-100"
          : "border-line hover:border-brand-200 hover:shadow-card",
        execution?.current && !isDone && !isSkipped && "border-brand-500 ring-2 ring-brand-100",
        isDone && "border-moss-200 bg-moss-50/40",
        isSkipped && "border-dashed opacity-60",
      )}
    >
      <div className="flex gap-3">
        <div className="w-10 shrink-0 pt-0.5 text-right">
          <p className="text-[12px] font-semibold tabular-nums text-ink">{item.start_time}</p>
          <p className="mt-0.5 text-[10px] tabular-nums text-ink-soft">{item.end_time}</p>
        </div>
        <div className="min-w-0 flex-1 border-l border-line pl-3">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className={`inline-flex h-5 w-5 items-center justify-center rounded-md ${style.bg} ${style.color}`}>
              <Icon className="h-3 w-3" />
            </span>
            <h4
              className={clsx(
                "min-w-0 flex-1 text-[14px] font-semibold leading-snug text-ink",
                isSkipped && "line-through",
              )}
            >
              {item.title}
            </h4>
            {execution?.current && !isDone && !isSkipped && (
              <span className="rounded-full bg-brand-600 px-1.5 py-0.5 text-[9px] font-medium text-white">进行中</span>
            )}
            {execution?.next && !isDone && !isSkipped && (
              <span className="rounded-full bg-paper px-1.5 py-0.5 text-[9px] font-medium text-ink-muted">下一项</span>
            )}
            {item.cost_estimate && (
              <span className="inline-flex items-center gap-1">
                <span className="text-[10px] tabular-nums text-ink-soft">
                  {formatRange(item.cost_estimate.min, item.cost_estimate.max)}
                </span>
                <PriceSourceTag estimate={item.cost_estimate} />
              </span>
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-ink-soft">
            <span className={`rounded-full px-1.5 py-0.5 ${style.bg} ${style.color}`}>{itemTypeLabel(item.type)}</span>
            {item.poi?.address && (
              <span className="flex min-w-0 items-start gap-1 leading-relaxed">
                <MapPin className="mt-0.5 h-2.5 w-2.5 shrink-0" />
                <span className="line-clamp-1">{item.poi.address}</span>
              </span>
            )}
            {item.visit_check?.opening_hours && (
              <span className="inline-flex items-center gap-1" title={visitCheckTitle(item.visit_check)}>
                <Clock className="h-2.5 w-2.5 shrink-0" />
                {item.visit_check.opening_hours}
              </span>
            )}
            {item.visit_check && item.visit_check.closed_days.length > 0 && (
              <span className="text-clay-700">{closedDaysLabel(item.visit_check.closed_days)}</span>
            )}
            {item.visit_check?.reservation_required && (
              <span className="rounded-full bg-clay-50 px-1.5 py-0.5 font-medium text-clay-700">需提前预约</span>
            )}
            {item.visit_check?.source_name && (
              <span className="text-[9.5px] text-ink-soft" title={visitCheckTitle(item.visit_check)}>
                来源：{item.visit_check.source_name}
                {item.visit_check.checked_at ? ` · ${item.visit_check.checked_at}` : ""}
              </span>
            )}
          </div>
          {item.tips.length > 0 && (
            <ul className="mt-2 space-y-1 rounded-lg bg-paper/70 px-2.5 py-2">
              {item.tips.map((tip) => (
                <li key={tip} className="flex gap-1.5 text-[11px] leading-relaxed text-ink-muted">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-line-strong" />
                  {tip}
                </li>
              ))}
            </ul>
          )}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              {execution?.isToday && canTrack && onLogExpense && (
                <button
                  type="button"
                  aria-label={`记录${item.title}的花费`}
                  onClick={() => onLogExpense(item, day.day_index)}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-md px-2 text-[10px] font-medium text-ink-muted transition hover:bg-clay-50 hover:text-clay-700 lg:min-h-[28px] lg:px-1.5"
                >
                  <Receipt className="h-3 w-3" /> 记一笔
                </button>
              )}
              {navigationUrl && (
                <a
                  href={navigationUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-md px-2 text-[10px] font-medium text-ink-muted transition hover:bg-brand-50 hover:text-brand-800 lg:min-h-[28px] lg:px-1.5"
                >
                  {execution ? <Navigation className="h-3 w-3" /> : <Compass className="h-3 w-3" />}
                  {execution ? "高德导航" : "导航"}
                </a>
              )}
              {item.booking_url && (
                <a
                  href={item.booking_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-md px-2 text-[10px] font-medium text-ink-muted transition hover:bg-brand-50 hover:text-brand-800 lg:min-h-[28px] lg:px-1.5"
                >
                  <Ticket className="h-3 w-3" /> 预约
                  <ExternalLink className="h-2.5 w-2.5" />
                </a>
              )}
            </div>
            {editable && !execution && (
              <ItemActions
                item={item}
                day={day}
                plan={plan}
                disabled={busy}
                onReplace={onReplace}
                onEdit={onEdit}
              />
            )}
            {execution?.isToday && canTrack && (
              <ExecutionItemActions
                item={item}
                status={status}
                onProgressChange={execution.onProgressChange}
              />
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

export function ItineraryPanel({
  tripId,
  title,
  plan,
  intake,
  editable = false,
  showHero = true,
  busy = false,
  activity = null,
  progress = null,
  amapKey,
  securityCode,
  conflict,
  onEdit,
  onUndo,
  onShare,
  onFeedback,
  onRefresh,
  mode = "plan",
  onModeChange,
  progressItems = [],
  onProgressChange,
  onLogExpense,
}: Props) {
  const [activeDay, setActiveDay] = useState(plan?.days[0]?.day_index ?? 1);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [replaceTarget, setReplaceTarget] = useState<PlanItem | null>(null);
  const [candidates, setCandidates] = useState<PoiCandidate[]>([]);
  const [candidateLoading, setCandidateLoading] = useState(false);
  const [candidateError, setCandidateError] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");
  const [dayDetail, setDayDetail] = useState<"route" | "budget" | "advice" | null>(null);

  useEffect(() => {
    if (!plan || plan.days.length === 0) return;
    if (!plan.days.some((day) => day.day_index === activeDay)) setActiveDay(plan.days[0].day_index);
  }, [activeDay, plan]);

  useEffect(() => {
    if (copyState === "idle") return;
    const timer = window.setTimeout(() => setCopyState("idle"), 2000);
    return () => window.clearTimeout(timer);
  }, [copyState]);

  const day = useMemo(
    () => plan?.days.find((current) => current.day_index === activeDay) ?? plan?.days[0] ?? null,
    [activeDay, plan],
  );

  const executing = mode === "execute" && editable;
  const today = shanghaiToday();
  const phase = getTripPhase(plan, today);
  const todayDay = findDayForDate(plan, today);
  const itemProgress = useMemo(() => progressByItem(progressItems), [progressItems]);
  const currentItemId = day ? currentItem(day, progressItems)?.id ?? null : null;
  const nextItemId = day ? nextItem(day, progressItems)?.id ?? null : null;
  const dayIsToday = Boolean(day && day.date === today);

  useEffect(() => {
    if (!executing || !todayDay) return;
    setActiveDay(todayDay.day_index);
    // Only jump when entering execute mode, not when the user previews another day.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [executing, todayDay?.day_index]);

  async function openCandidates(item: PlanItem) {
    if (!tripId) return;
    setReplaceTarget(item);
    setCandidates([]);
    setCandidateError(null);
    const query = item.type === "meal" ? "美食" : item.type === "rest" ? "咖啡" : "景点";
    await searchCandidates(item, query);
  }

  async function searchCandidates(item: PlanItem, query: string) {
    if (!tripId) return;
    setCandidateLoading(true);
    setCandidateError(null);
    try {
      const result = await getPoiCandidates(tripId, item.id, query);
      setCandidates(result);
    } catch (error) {
      setCandidateError(error instanceof Error ? error.message : "候选地点获取失败");
    } finally {
      setCandidateLoading(false);
    }
  }

  async function handleCopyText() {
    if (!plan) return;
    try {
      await copyText(formatItineraryText(plan));
      setCopyState("copied");
    } catch {
      setCopyState("error");
    }
  }

  if (!plan) {
    return activity === "generating" ? (
      <GeneratingState intake={intake} progress={progress} />
    ) : (
      <EmptyState />
    );
  }

  const secondaryActionClass = showHero
    ? "border border-white/25 bg-white/10 text-white hover:bg-white/20"
    : "border border-line bg-surface text-ink hover:bg-paper";
  const primaryActionClass = showHero
    ? "bg-[#fbfaf7] font-semibold text-[#26221e] hover:bg-white"
    : "bg-ink font-semibold text-paper hover:bg-ink/90";
  const actions = (
    <>
      <button
        type="button"
        onClick={() => void handleCopyText()}
        aria-label="复制行程文本"
        className={clsx("btn min-h-[44px] px-3.5 text-[12px] lg:min-h-[38px]", secondaryActionClass)}
      >
        {copyState === "copied" ? (
          <Check className="h-3.5 w-3.5" />
        ) : (
          <Clipboard className="h-3.5 w-3.5" />
        )}
        {copyState === "copied" ? "已复制" : copyState === "error" ? "复制失败" : "复制文本"}
      </button>
      {editable && onFeedback && (
        <button
          type="button"
          onClick={onFeedback}
          disabled={busy}
          className={clsx(
            "btn min-h-[44px] px-3.5 text-[12px] disabled:cursor-not-allowed disabled:opacity-50 lg:min-h-[38px]",
            secondaryActionClass,
          )}
        >
          <MessageSquareHeart className="h-3.5 w-3.5" /> 评价行程
        </button>
      )}
      {editable && onShare && (
        <button
          type="button"
          onClick={onShare}
          className={clsx("btn min-h-[44px] px-3.5 text-[12px] lg:min-h-[38px]", primaryActionClass)}
        >
          <Share2 className="h-3.5 w-3.5" /> 分享
        </button>
      )}
      {editable && onUndo && (
        <button
          type="button"
          onClick={onUndo}
          disabled={busy}
          className={clsx("btn min-h-[44px] px-3.5 text-[12px] lg:min-h-[38px]", secondaryActionClass)}
        >
          <Undo2 className="h-3.5 w-3.5" /> 撤销
        </button>
      )}
    </>
  );

  return (
    <div className="space-y-3">
      {showHero && (
        <section className="animate-enter relative overflow-hidden rounded-2xl bg-brand-900 text-brand-50 shadow-lift">
          <ContourField />
          <div className="relative p-5 sm:p-6">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
              <div className="min-w-0 max-w-2xl">
                <p className="text-[10px] font-medium uppercase tracking-eyebrow text-brand-300">
                  {plan.destination} · {plan.days.length} 天行程
                </p>
                <h2 className="mt-2 font-display text-[26px] leading-[1.25] tracking-tight text-white sm:text-[31px]">
                  {tripTitleForDisplay(title || plan.title)}
                </h2>
                <p className="mt-2.5 max-w-xl text-[12.5px] leading-6 text-brand-100/85">{plan.summary}</p>
                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-brand-100/80">
                  {plan.days[0] && (
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarDays className="h-3.5 w-3.5" />
                      {dateRange(plan.days[0].date, plan.days.length)}
                    </span>
                  )}
                  {intake && (
                    <>
                      <span>{intake.travelers} 人</span>
                      <span>{PACE_LABEL[intake.pace]}</span>
                      <span>{BUDGET_LABEL[intake.budget_level]}</span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 flex-col items-start gap-3 sm:flex-row sm:items-center lg:flex-col lg:items-end print:hidden">
                <div className="rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2 text-right">
                  <p className="text-[9px] font-medium uppercase tracking-eyebrow text-brand-200">预算估算</p>
                  <p className="mt-0.5 font-display text-[21px] tabular-nums leading-none text-white">
                    {formatMoney(plan.budget.total)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {actions}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}
      {!showHero && (
        <div className="flex flex-wrap items-center justify-end gap-2 print:hidden">{actions}</div>
      )}

      {editable && onModeChange && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-3.5 py-2.5 shadow-sm">
          <div className="flex min-w-0 items-center gap-2 text-[11px] text-ink-muted">
            {mode === "execute" ? (
              <Play className="h-3.5 w-3.5 shrink-0 text-brand-600" />
            ) : (
              <Compass className="h-3.5 w-3.5 shrink-0 text-brand-600" />
            )}
            <span className="truncate">
              {mode === "execute"
                ? todayDay
                  ? `今日执行 · D${todayDay.day_index} ${todayDay.theme}`
                  : "不在行程日期内，可预览每日安排"
                : "计划视图 · 可调整行程与查看地图"}
            </span>
          </div>
          <div
            role="tablist"
            aria-label="行程视图切换"
            className="flex shrink-0 items-center gap-0.5 rounded-lg bg-paper p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "plan"}
              onClick={() => onModeChange("plan")}
              className={clsx(
                "inline-flex min-h-[32px] items-center gap-1 rounded-md px-3 text-[11px] font-medium transition",
                mode === "plan" ? "bg-surface text-ink shadow-sm" : "text-ink-muted hover:text-ink",
              )}
            >
              <Compass className="h-3 w-3" /> 计划
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "execute"}
              onClick={() => onModeChange("execute")}
              className={clsx(
                "inline-flex min-h-[32px] items-center gap-1 rounded-md px-3 text-[11px] font-medium transition",
                mode === "execute" ? "bg-ink text-paper shadow-sm" : "text-ink-muted hover:text-ink",
              )}
            >
              <Play className="h-3 w-3" /> 执行
            </button>
          </div>
        </div>
      )}

      {activity === "updating" && <UpdatingBanner progress={progress} />}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[10px] text-ink-soft">
        <span className="inline-flex items-center gap-1.5 text-brand-700">
          <BadgeCheck className="h-3.5 w-3.5" />
          行程已通过时间、路线与预算校验
        </span>
        <span className="hidden h-3 w-px bg-line-strong sm:block" />
        <span>地点、路线与费用均可回溯</span>
        {busy && !activity && (
          <span className="inline-flex items-center gap-1 text-brand-700">
            <Loader2 className="h-3 w-3 animate-spin" /> 正在保存修改
          </span>
        )}
      </div>

      {conflict && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12px] text-amber-900">
          <span className="flex items-center gap-2">
            <CircleAlert className="h-4 w-4 shrink-0" /> {conflict}
          </span>
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex min-h-[40px] items-center gap-1 rounded-md bg-amber-100 px-3 text-[11px] font-medium transition hover:bg-amber-200"
            >
              <RefreshCw className="h-3 w-3" /> 刷新到最新版本
            </button>
          )}
        </div>
      )}

      <div className="sticky top-0 z-20 -mx-3 border-b border-line/70 bg-paper/95 px-3 py-2 backdrop-blur sm:-mx-5 sm:px-5">
        <div className="no-scrollbar flex gap-2 overflow-x-auto">
          {plan.days.map((current) => (
            <button
              key={current.day_index}
              type="button"
              onClick={() => {
                setActiveDay(current.day_index);
                setSelectedItemId(null);
              }}
              className={`flex min-h-[64px] min-w-[126px] shrink-0 flex-col justify-center rounded-xl border px-3 py-2 text-left transition ${
                current.day_index === activeDay
                  ? "border-brand-700 bg-brand-700 text-white shadow-card"
                  : "border-line bg-surface text-ink hover:-translate-y-0.5 hover:border-brand-300"
              }`}
            >
              <span className="flex items-center gap-1 text-[10px] opacity-70">
                <span className="font-semibold">D{current.day_index}</span>
                <span>·</span>
                <span>{weekdayLabel(current.date)}</span>
                {current.date === today && (
                  <span
                    className={clsx(
                      "rounded-full px-1 text-[9px] font-medium",
                      current.day_index === activeDay ? "bg-white/20" : "bg-brand-50 text-brand-700",
                    )}
                  >
                    今天
                  </span>
                )}
              </span>
              <span className="mt-0.5 font-display text-[15px] leading-tight">{shortDate(current.date)}</span>
            </button>
          ))}
        </div>
      </div>

      {day && executing && (
        <ExecutionSummary day={day} today={today} phase={phase} items={progressItems} />
      )}

      {day && (
        <section className="min-w-0">
          <div className="card overflow-hidden">
            <header className="border-b border-line px-4 py-4 sm:px-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="eyebrow text-clay-600">Day {String(day.day_index).padStart(2, "0")}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <h3 className="text-[17px] font-semibold tracking-tight text-ink">{day.theme}</h3>
                    {executing && dayIsToday && (
                      <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[9px] font-semibold text-brand-700">
                        今天
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  {day.weather && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-lake-50 px-2.5 py-1 text-lake-700">
                      <CloudSun className="h-3.5 w-3.5" />
                      {day.weather.condition} {day.weather.temp_min}–{day.weather.temp_max}℃
                      <span className="text-[9px] text-[#6b8792]">
                        {day.weather.source === "forecast" ? "预报" : "季节参考"}
                      </span>
                    </span>
                  )}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDayDetail("route")}
                      className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-[11px] font-medium text-ink-muted transition hover:border-line-strong hover:text-ink"
                    >
                      <Map className="h-3.5 w-3.5 text-brand-600" /> 当天路线
                    </button>
                    <button
                      type="button"
                      onClick={() => setDayDetail("budget")}
                      className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-[11px] font-medium text-ink-muted transition hover:border-line-strong hover:text-ink"
                    >
                      <Receipt className="h-3.5 w-3.5 text-brand-600" /> 预算构成
                    </button>
                    <button
                      type="button"
                      onClick={() => setDayDetail("advice")}
                      className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-[11px] font-medium text-ink-muted transition hover:border-line-strong hover:text-ink"
                    >
                      <Lightbulb className="h-3.5 w-3.5 text-amber-600" /> 当天建议
                    </button>
                  </div>
                </div>
              </div>
            </header>

            <div className="space-y-1.5 px-3 py-3 sm:px-4 sm:py-4">
              {day.items.map((item) => (
                <ItemCard
                  key={item.id}
                  item={item}
                  day={day}
                  plan={plan}
                  editable={editable}
                  busy={busy}
                  selected={selectedItemId === item.id}
                  execution={
                    executing && itemProgress
                      ? {
                          isToday: dayIsToday,
                          status: itemProgress[item.id],
                          current: currentItemId === item.id,
                          next: nextItemId === item.id,
                          onProgressChange: (itemId, status) =>
                            onProgressChange?.(itemId, status),
                        }
                      : null
                  }
                  onReplace={openCandidates}
                  onEdit={(operations) => onEdit?.(operations)}
                  onLogExpense={onLogExpense}
                />
              ))}
            </div>
          </div>

        </section>
      )}

      {day && (
        <DayDetailDialog
          open={dayDetail !== null}
          eyebrow={`Day ${String(day.day_index).padStart(2, "0")} · ${shortDate(day.date)}`}
          title={dayDetail === "route" ? "当天路线" : dayDetail === "budget" ? "预算构成" : "当天建议"}
          onClose={() => setDayDetail(null)}
          widthClassName={dayDetail === "route" ? "max-w-3xl" : "max-w-xl"}
        >
          {dayDetail === "route" && (
            <AmapPanel
              day={day}
              amapKey={amapKey}
              securityCode={securityCode}
              selectedItemId={selectedItemId}
              hideHeader
              heightClassName="h-[min(52dvh,380px)]"
            />
          )}
          {dayDetail === "budget" && <BudgetBreakdown plan={plan} />}
          {dayDetail === "advice" && <DayAdvice warnings={plan.warnings} />}
        </DayDetailDialog>
      )}

      {tripId && (
        <CandidateDrawer
          open={Boolean(replaceTarget)}
          title={replaceTarget ? `替换「${replaceTarget.title}」` : ""}
          loading={candidateLoading}
          candidates={candidates}
          error={candidateError}
          defaultQuery={replaceTarget?.type === "meal" ? "美食" : replaceTarget?.type === "rest" ? "咖啡" : "景点"}
          onClose={() => setReplaceTarget(null)}
          onSearch={(query) => {
            if (replaceTarget) void searchCandidates(replaceTarget, query);
          }}
          onSelect={(candidate) => {
            if (!replaceTarget) return;
            setReplaceTarget(null);
            void onEdit?.([{ op: "replace_item", item_id: replaceTarget.id, poi: candidate }]);
          }}
        />
      )}
    </div>
  );
}


