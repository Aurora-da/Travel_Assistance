import { useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Bus,
  CalendarDays,
  Car,
  ChevronRight,
  CircleAlert,
  CloudSun,
  Coffee,
  Compass,
  ExternalLink,
  Footprints,
  Hotel,
  Info,
  Loader2,
  MapPin,
  MapPinned,
  RefreshCw,
  Replace,
  Share2,
  Sparkles,
  Ticket,
  Trash2,
  Undo2,
  Utensils,
  Wallet,
} from "lucide-react";
import type {
  ItineraryOperation,
  ItineraryPlan,
  PoiCandidate,
  PlanItem,
  TransitMode,
  TripIntake,
} from "../types";
import { getPoiCandidates } from "../api";
import {
  BUDGET_LABEL,
  PACE_LABEL,
  dateRange,
  distanceLabel,
  durationLabel,
  formatMoney,
  formatRange,
  itemTypeLabel,
  shortDate,
  transitLabel,
  weekdayLabel,
} from "../lib/format";
import { AmapPanel } from "./AmapPanel";
import { CandidateDrawer } from "./CandidateDrawer";

interface Props {
  tripId?: string;
  plan?: ItineraryPlan | null;
  intake?: TripIntake | null;
  editable?: boolean;
  busy?: boolean;
  amapKey?: string | null;
  securityCode?: string | null;
  conflict?: string | null;
  onEdit?: (operations: ItineraryOperation[]) => void | Promise<void>;
  onUndo?: () => void;
  onShare?: () => void;
  onRefresh?: () => void;
}

const TYPE_STYLES: Record<string, { icon: typeof MapPin; color: string; bg: string }> = {
  attraction: { icon: MapPin, color: "text-brand-700", bg: "bg-brand-50" },
  meal: { icon: Utensils, color: "text-orange-600", bg: "bg-orange-50" },
  hotel_area: { icon: Hotel, color: "text-indigo-600", bg: "bg-indigo-50" },
  rest: { icon: Coffee, color: "text-amber-600", bg: "bg-amber-50" },
  note: { icon: Info, color: "text-slate-600", bg: "bg-slate-100" },
};

function TransitIcon({ mode, className }: { mode?: TransitMode | null; className?: string }) {
  if (mode === "walk") return <Footprints className={className} />;
  if (mode === "transit") return <Bus className={className} />;
  if (mode === "taxi" || mode === "drive") return <Car className={className} />;
  return <ArrowLeftRight className={className} />;
}

function EmptyState() {
  const rows = [
    ["真实地点", "只使用高德可检索、带坐标的 POI"],
    ["可执行路线", "校验时间衔接、用餐和单日强度"],
    ["随时可改", "对话调整或手动替换并撤销"],
  ];
  return (
    <section className="flex min-h-[620px] flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-8 shadow-card">
      <div className="relative mb-6 flex h-24 w-24 items-center justify-center rounded-[2rem] bg-gradient-to-br from-brand-100 via-teal-50 to-sky-100">
        <MapPinned className="h-11 w-11 text-brand-700" />
        <span className="absolute -right-2 -top-2 flex h-8 w-8 items-center justify-center rounded-full bg-white shadow-md">
          <Sparkles className="h-4 w-4 text-amber-500" />
        </span>
      </div>
      <h2 className="text-lg font-semibold text-slate-900">你的行程会出现在这里</h2>
      <p className="mt-2 max-w-md text-center text-sm leading-relaxed text-slate-500">
        在左侧告诉我目的地和日期，Agent 会先检索真实地点、天气与路线，再生成一份逐日可执行的计划。
      </p>
      <div className="mt-7 grid w-full max-w-xl gap-2 sm:grid-cols-3">
        {rows.map(([title, body]) => (
          <div key={title} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 text-left">
            <p className="text-xs font-semibold text-slate-700">{title}</p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{body}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function BudgetBar({ plan }: { plan: ItineraryPlan }) {
  const items = [
    { label: "住宿", value: plan.budget.lodging },
    { label: "餐饮", value: plan.budget.food },
    { label: "交通", value: plan.budget.transport },
    { label: "门票", value: plan.budget.tickets },
    { label: "其他", value: plan.budget.other },
  ];
  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5 shadow-sm">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div>
          <p className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-slate-400">
            <Wallet className="h-3 w-3" /> 预算估算
          </p>
          <p className="mt-0.5 text-xl font-semibold tracking-tight text-slate-900">{formatMoney(plan.budget.total)}</p>
        </div>
        <div className="grid flex-1 grid-cols-3 gap-x-4 gap-y-2 sm:grid-cols-5">
          {items.map((item) => (
            <div key={item.label}>
              <p className="text-[10px] text-slate-400">{item.label}</p>
              <p className="text-xs font-medium text-slate-600">{formatMoney(item.value)}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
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

  return (
    <div className="flex items-center gap-1">
      {movableIndex > 0 && (
        <button
          type="button"
          aria-label={`上移${item.title}`}
          title="上移"
          disabled={disabled}
          onClick={() => onEdit([{ op: "move_item", item_id: item.id, to_day_index: day.day_index, position: movableIndex - 1 }])}
          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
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
          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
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
        className="max-w-[72px] rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-[10px] text-slate-500 outline-none disabled:opacity-40"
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
          className="rounded-lg px-2 py-1 text-[10px] font-medium text-brand-700 transition hover:bg-brand-50 disabled:opacity-40"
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
        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

function ItemCard({
  item,
  day,
  plan,
  editable,
  busy,
  selected,
  onReplace,
  onEdit,
}: {
  item: PlanItem;
  day: ItineraryPlan["days"][number];
  plan: ItineraryPlan;
  editable: boolean;
  busy?: boolean;
  selected: boolean;
  onReplace: (item: PlanItem) => void;
  onEdit: (operations: ItineraryOperation[]) => void | Promise<void>;
}) {
  if (item.type === "transit") {
    return (
      <div id={`item-${item.id}`} className="flex items-center gap-2 py-1 pl-1 text-[11px] text-slate-400">
        <TransitIcon mode={item.transit?.mode} className="h-3.5 w-3.5 text-slate-400" />
        <span>
          {transitLabel(item.transit?.mode)}
          {item.transit ? ` · ${distanceLabel(item.transit.distance_m)} · ${durationLabel(item.transit.duration_min)}` : ""}
        </span>
      </div>
    );
  }

  const style = TYPE_STYLES[item.type] ?? TYPE_STYLES.note;
  const Icon = style.icon;

  return (
    <article
      id={`item-${item.id}`}
      className={`scroll-mt-24 rounded-xl border bg-white p-3.5 transition ${
        selected ? "border-brand-400 ring-2 ring-brand-100" : "border-slate-200 hover:border-slate-300"
      }`}
    >
      <div className="flex items-start gap-3">
        <div className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${style.bg} ${style.color}`}>
          <Icon className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-[10px] font-medium tabular-nums text-slate-400">
              {item.start_time}–{item.end_time}
            </span>
            <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${style.bg} ${style.color}`}>{itemTypeLabel(item.type)}</span>
            {item.cost_estimate && (
              <span className="text-[10px] text-slate-400">
                {formatRange(item.cost_estimate.min, item.cost_estimate.max)}
              </span>
            )}
          </div>
          <h4 className="mt-1 text-sm font-semibold leading-snug text-slate-900">{item.title}</h4>
          {item.poi?.address && (
            <p className="mt-1 flex items-start gap-1 text-[11px] leading-relaxed text-slate-400">
              <MapPin className="mt-0.5 h-3 w-3 shrink-0" />
              <span>{item.poi.address}</span>
            </p>
          )}
          {item.tips.length > 0 && (
            <ul className="mt-2 space-y-1 rounded-lg bg-slate-50 px-2.5 py-2">
              {item.tips.map((tip) => (
                <li key={tip} className="flex gap-1.5 text-[11px] leading-relaxed text-slate-500">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-slate-300" />
                  {tip}
                </li>
              ))}
            </ul>
          )}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {item.navigation_url && (
                <a
                  href={item.navigation_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-50 px-2 py-1 text-[10px] font-medium text-slate-600 hover:bg-brand-50 hover:text-brand-700"
                >
                  <Compass className="h-3 w-3" /> 导航
                </a>
              )}
              {item.booking_url && (
                <a
                  href={item.booking_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-50 px-2 py-1 text-[10px] font-medium text-slate-600 hover:bg-brand-50 hover:text-brand-700"
                >
                  <Ticket className="h-3 w-3" /> 预约
                  <ExternalLink className="h-2.5 w-2.5" />
                </a>
              )}
            </div>
            {editable && (
              <ItemActions
                item={item}
                day={day}
                plan={plan}
                disabled={busy}
                onReplace={onReplace}
                onEdit={onEdit}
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
  plan,
  intake,
  editable = false,
  busy = false,
  amapKey,
  securityCode,
  conflict,
  onEdit,
  onUndo,
  onShare,
  onRefresh,
}: Props) {
  const [activeDay, setActiveDay] = useState(plan?.days[0]?.day_index ?? 1);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [replaceTarget, setReplaceTarget] = useState<PlanItem | null>(null);
  const [candidates, setCandidates] = useState<PoiCandidate[]>([]);
  const [candidateLoading, setCandidateLoading] = useState(false);
  const [candidateError, setCandidateError] = useState<string | null>(null);

  useEffect(() => {
    if (!plan || plan.days.length === 0) return;
    if (!plan.days.some((day) => day.day_index === activeDay)) setActiveDay(plan.days[0].day_index);
  }, [activeDay, plan]);

  const day = useMemo(
    () => plan?.days.find((current) => current.day_index === activeDay) ?? plan?.days[0] ?? null,
    [activeDay, plan],
  );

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

  if (!plan) return <EmptyState />;

  return (
    <div className="space-y-3">
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card">
        <div className="relative overflow-hidden bg-gradient-to-br from-brand-800 via-brand-700 to-teal-600 px-5 py-5 text-white sm:px-6">
          <div className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-24 left-1/3 h-52 w-52 rounded-full bg-sky-300/10 blur-2xl" />
          <div className="relative flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-teal-100">
                <span className="rounded-full bg-white/15 px-2 py-0.5">{plan.destination}</span>
                <span>{plan.days.length} 天行程</span>
                {intake && <span>{intake.travelers} 人</span>}
                {intake && <span>{PACE_LABEL[intake.pace]}</span>}
                {intake && <span>{BUDGET_LABEL[intake.budget_level]}</span>}
              </div>
              <h2 className="mt-2 max-w-2xl text-balance text-xl font-semibold tracking-tight sm:text-2xl">{plan.title}</h2>
              <p className="mt-2 max-w-3xl text-xs leading-relaxed text-teal-50/90 sm:text-[13px]">{plan.summary}</p>
              {plan.days[0] && (
                <p className="mt-3 flex items-center gap-1.5 text-[11px] text-teal-100">
                  <CalendarDays className="h-3.5 w-3.5" />
                  {dateRange(plan.days[0].date, plan.days.length)}
                </p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2 print:hidden">
              {editable && onShare && (
                <button
                  type="button"
                  onClick={onShare}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-brand-800 shadow-sm transition hover:bg-teal-50"
                >
                  <Share2 className="h-3.5 w-3.5" /> 分享
                </button>
              )}
              {editable && onUndo && (
                <button
                  type="button"
                  onClick={onUndo}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3 py-2 text-xs font-medium text-white transition hover:bg-white/20 disabled:opacity-50"
                >
                  <Undo2 className="h-3.5 w-3.5" /> 撤销
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-2 text-[11px] text-slate-400">
          <span className="rounded-full bg-slate-100 px-2 py-0.5">v{plan.days.length ? "最新" : "草稿"}</span>
          <span>行程已通过时间、路线与预算校验</span>
          {busy && (
            <span className="ml-auto inline-flex items-center gap-1 text-brand-700">
              <Loader2 className="h-3 w-3 animate-spin" /> 正在保存修改
            </span>
          )}
        </div>
      </section>

      {conflict && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          <span className="flex items-center gap-2">
            <CircleAlert className="h-4 w-4" /> {conflict}
          </span>
          {onRefresh && (
            <button type="button" onClick={onRefresh} className="inline-flex items-center gap-1 rounded-lg bg-amber-100 px-2.5 py-1.5 font-medium hover:bg-amber-200">
              <RefreshCw className="h-3 w-3" /> 刷新到最新版本
            </button>
          )}
        </div>
      )}

      <BudgetBar plan={plan} />

      {plan.warnings.length > 0 && (
        <details className="group rounded-xl border border-amber-200/70 bg-amber-50/60 px-4 py-2.5 text-xs text-amber-800">
          <summary className="flex cursor-pointer list-none items-center gap-2 font-medium">
            <Info className="h-3.5 w-3.5" />
            {plan.warnings.length} 条出行提示
            <ChevronRight className="ml-auto h-3.5 w-3.5 transition group-open:rotate-90" />
          </summary>
          <ul className="mt-2 space-y-1.5 border-t border-amber-200/60 pt-2">
            {plan.warnings.map((warning) => (
              <li key={warning} className="flex gap-2 leading-relaxed">
                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-amber-500" />
                {warning}
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="flex gap-2 overflow-x-auto pb-1">
        {plan.days.map((current) => (
          <button
            key={current.day_index}
            type="button"
            onClick={() => {
              setActiveDay(current.day_index);
              setSelectedItemId(null);
            }}
            className={`min-w-[126px] shrink-0 rounded-xl border px-3 py-2.5 text-left transition ${
              current.day_index === activeDay
                ? "border-brand-600 bg-brand-700 text-white shadow-sm"
                : "border-slate-200 bg-white text-slate-600 hover:border-brand-300"
            }`}
          >
            <span className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-medium opacity-70">D{current.day_index}</span>
              <span className="text-[10px] opacity-70">{weekdayLabel(current.date)}</span>
            </span>
            <span className="mt-0.5 block text-xs font-semibold">{shortDate(current.date)}</span>
            <span className="mt-0.5 block truncate text-[10px] opacity-75">{current.theme}</span>
          </button>
        ))}
      </div>

      {day && (
        <section className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <p className="text-[10px] font-medium uppercase tracking-wide text-brand-700">Day {day.day_index}</p>
                <h3 className="text-base font-semibold text-slate-900">{day.theme}</h3>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                {day.weather && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-1 text-sky-700">
                    <CloudSun className="h-3.5 w-3.5" />
                    {day.weather.condition} {day.weather.temp_min}–{day.weather.temp_max}℃
                    <span className="text-[9px] text-sky-500">{day.weather.source === "forecast" ? "预报" : "季节参考"}</span>
                  </span>
                )}
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-500">
                  当天约 {formatRange(day.daily_cost_estimate.min, day.daily_cost_estimate.max)}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              {day.items.map((item) => (
                <ItemCard
                  key={item.id}
                  item={item}
                  day={day}
                  plan={plan}
                  editable={editable}
                  busy={busy}
                  selected={selectedItemId === item.id}
                  onReplace={openCandidates}
                  onEdit={(operations) => onEdit?.(operations)}
                />
              ))}
            </div>
          </div>

          <div className="xl:sticky xl:top-4 xl:self-start">
            <AmapPanel
              day={day}
              amapKey={amapKey}
              securityCode={securityCode}
              selectedItemId={selectedItemId}
              onSelect={(itemId) => {
                setSelectedItemId(itemId);
                document.getElementById(`item-${itemId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
              }}
            />
          </div>
        </section>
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
