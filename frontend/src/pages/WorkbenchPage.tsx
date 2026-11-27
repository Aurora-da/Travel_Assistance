import {
  ArrowRight,
  CalendarDays,
  Check,
  CloudSun,
  Compass,
  Copy,
  MapPin,
  Play,
  Share2,
  Sparkles,
  Users,
  Wallet,
} from "lucide-react";
import type { AppPage } from "../components/AppShell";
import type { ItineraryPlan, Trip, TripSummary, TripTemplate } from "../types";
import {
  BUDGET_LABEL,
  PACE_LABEL,
  dateRange,
  formatMoney,
  shortDate,
} from "../lib/format";
import { findDayForDate, shanghaiToday } from "../lib/execution";

interface WorkbenchPageProps {
  trip: Trip;
  trips: TripSummary[];
  templates: TripTemplate[];
  historyLoading: boolean;
  busyId: string | null;
  onNavigate: (page: AppPage) => void;
  onOpenTrip: (tripId: string) => void;
  onUseTemplate: (template: TripTemplate) => void;
  onCreate: () => void;
  onStartToday: () => void;
}

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 6) return "夜深了";
  if (hour < 11) return "早上好";
  if (hour < 14) return "中午好";
  if (hour < 18) return "下午好";
  return "晚上好";
}

function todayLine(): string {
  const now = new Date();
  return `${now.getFullYear()} 年 ${now.getMonth() + 1} 月 ${now.getDate()} 日 · ${
    ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][now.getDay()]
  }`;
}

function readiness(plan: ItineraryPlan, shareReady: boolean) {
  const hasWeather = plan.days.some((day) => Boolean(day.weather));
  const hasBudget = plan.budget.total > 0;
  const steps = [
    { label: "行程编排", done: plan.days.length > 0 },
    { label: "预算估算", done: hasBudget },
    { label: "天气参考", done: hasWeather },
    { label: "分享链接", done: shareReady },
  ];
  return { percent: Math.round((steps.filter((step) => step.done).length / steps.length) * 100), steps };
}

function RouteArt({ plan }: { plan: ItineraryPlan }) {
  const days = plan.days.slice(0, 4);
  return (
    <div className="relative min-h-[250px] overflow-hidden bg-[#eef1ee] lg:min-h-full">
      <svg
        viewBox="0 0 640 520"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="absolute inset-0 h-full w-full"
      >
        <defs>
          <linearGradient id="wb-sea" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f2f4f1" />
            <stop offset="1" stopColor="#e2e8e3" />
          </linearGradient>
        </defs>
        <rect width="640" height="520" fill="url(#wb-sea)" />
        <g fill="none" stroke="#cfd8d0" strokeWidth="1" opacity="0.85">
          <path d="M-40 430C90 360 190 452 310 386S500 270 680 318" />
          <path d="M-40 386C96 318 192 408 312 342S502 226 680 274" />
          <path d="M-40 342C102 274 194 364 314 298S504 182 680 230" />
          <path d="M-40 298C108 230 196 320 316 254S506 138 680 186" />
        </g>
        <g fill="none" stroke="#d8a088" strokeWidth="1.2" opacity="0.55">
          <path d="M92 372C196 320 206 244 322 228S472 168 552 104" strokeDasharray="3 8" strokeLinecap="round" />
        </g>
        {days.map((day, index) => {
          const positions = [
            { x: 24, y: 74 },
            { x: 42, y: 42 },
            { x: 60, y: 60 },
            { x: 76, y: 26 },
          ];
          const point = positions[index] ?? positions[3];
          return (
            <g key={day.day_index}>
              <circle cx={(point.x / 100) * 640} cy={(point.y / 100) * 520} r="8" fill="#c2603f" />
              <circle cx={(point.x / 100) * 640} cy={(point.y / 100) * 520} r="15" fill="none" stroke="#c2603f" opacity="0.28" />
            </g>
          );
        })}
      </svg>

      <div className="relative flex h-full flex-col justify-between p-5 sm:p-6">
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-white/60 bg-white/70 px-2.5 py-1 text-[10px] font-medium text-ink-muted backdrop-blur">
          <Compass className="h-3 w-3 text-brand-600" /> 已通过路线与预算校验
        </span>
        <div className="space-y-2">
          {days.map((day, index) => (
            <div
              key={day.day_index}
              className="flex items-center gap-3 rounded-xl border border-white/60 bg-white/72 px-3 py-2 backdrop-blur-sm"
              style={{ marginLeft: `${index * 10}px` }}
            >
              <span className="text-[10px] font-semibold tabular-nums text-brand-600">D{day.day_index}</span>
              <span className="min-w-0 flex-1 truncate text-[11.5px] font-medium text-ink">{day.theme}</span>
              <span className="text-[10px] text-ink-soft">{shortDate(day.date)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function WorkbenchPage({
  trip,
  trips,
  templates,
  historyLoading,
  busyId,
  onNavigate,
  onOpenTrip,
  onUseTemplate,
  onCreate,
  onStartToday,
}: WorkbenchPageProps) {
  const plan = trip.itinerary ?? null;
  const todayDay = findDayForDate(plan, shanghaiToday());
  const todayFirstItem = todayDay?.items.find(
    (item) => item.type !== "transit" && item.type !== "note",
  );
  const intake = trip.intake;
  const recent = trips.filter((item) => item.id !== trip.id).slice(0, 3);
  const status = plan ? readiness(plan, Boolean(trip.share_url)) : null;
  const budgetLimit = intake.budget_total ?? null;
  const budgetPercent =
    plan && budgetLimit ? Math.min(100, Math.round((plan.budget.total / Math.max(budgetLimit, 1)) * 100)) : 0;
  const optionalNote =
    plan && plan.warnings.length > 0
      ? plan.warnings[0]
      : "地点、路线与费用都来自可回溯的数据源。出发前 3 天刷新一次天气即可。";

  return (
    <div className="page-in min-h-0 flex-1 overflow-y-auto pb-24 lg:pb-10">
      <div className="mx-auto w-full max-w-[1240px] px-4 py-6 sm:px-7 sm:py-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-eyebrow text-ink-soft">{todayLine()}</p>
            <h1 className="mt-2 font-display text-[30px] leading-tight tracking-tight text-ink sm:text-[36px]">
              {greeting()}，{trip.intake.travelers > 1 ? "准备出发" : "去走走吧"}
            </h1>
            <p className="mt-2 max-w-xl text-[13px] leading-6 text-ink-muted">
              {plan
                ? `${plan.destination}的行程已经就绪。出发前把酒店和天气确认一遍，剩下的交给路线。`
                : "还没有成型的行程。说清方向，随行会先检索真实地点，再排成能走通的每一天。"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => onNavigate("library")} className="btn btn-secondary min-h-[42px] px-3.5 text-[12px]">
              行程库
            </button>
            <button type="button" onClick={onCreate} className="btn btn-primary min-h-[42px] px-4 text-[12px]">
              <Sparkles className="h-3.5 w-3.5 text-brand-200" /> 新建行程
            </button>
          </div>
        </header>

        <div className="mt-6 grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
          <article className="overflow-hidden rounded-3xl border border-line bg-surface shadow-card">
            <div className="grid min-h-[380px] lg:grid-cols-[minmax(0,1fr)_44%]">
              <div className="flex flex-col p-6 sm:p-8">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-moss-50 px-2.5 py-1 text-[10px] font-medium text-moss-700">
                    <span className="h-1.5 w-1.5 rounded-full bg-moss-500" />
                    {plan ? "行程已就绪" : "等待规划"}
                  </span>
                  <span className="rounded-full border border-line px-2.5 py-1 text-[10px] text-ink-muted">
                    {intake.days} 天 · {intake.travelers} 人
                  </span>
                </div>

                <p className="mt-6 text-[11px] font-medium tracking-[0.18em] text-brand-600">
                  {(intake.departure_city || "出发地待定") + " → " + (intake.destination || "目的地待定")}
                </p>
                <h2 className="mt-2 max-w-xl font-display text-[32px] leading-[1.18] tracking-tight text-ink sm:text-[42px]">
                  {plan ? plan.title : "把想去的地方，变成走得通的行程。"}
                </h2>
                <p className="mt-3 max-w-xl text-[13px] leading-7 text-ink-muted">
                  {plan
                    ? plan.summary
                    : "先告诉我目的地、日期和同行人数。也可以只说“还没想好去哪”，我会按预算和季节给出三个方向。"}
                </p>

                <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11.5px] text-ink-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarDays className="h-3.5 w-3.5" />
                    {intake.start_date ? dateRange(intake.start_date, intake.days) : "日期未定"}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5" /> {intake.travelers} 人同行
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Wallet className="h-3.5 w-3.5" />
                    {plan ? formatMoney(plan.budget.total) : BUDGET_LABEL[intake.budget_level]}
                  </span>
                </div>

                {status && (
                  <div className="mt-6 max-w-md">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-ink-muted">出发准备度</span>
                      <strong className="font-semibold tabular-nums text-ink">{status.percent}%</strong>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-paper-deep">
                      <span className="block h-full rounded-full bg-brand-500" style={{ width: `${status.percent}%` }} />
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-[10px]">
                      {status.steps.map((step) => (
                        <span key={step.label} className={step.done ? "text-moss-700" : "text-ink-soft"}>
                          {step.done ? "✓ " : "· "}
                          {step.label}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="mt-auto flex flex-wrap gap-2 pt-7">
                  {plan ? (
                    <>
                      <button type="button" onClick={() => onNavigate("trip")} className="btn btn-primary px-4 text-[12px]">
                        查看行程 <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" onClick={() => onNavigate("plan")} className="btn btn-secondary px-4 text-[12px]">
                        继续调整
                      </button>
                    </>
                  ) : (
                    <button type="button" onClick={() => onNavigate("plan")} className="btn btn-primary px-4 text-[12px]">
                      开始规划 <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {plan ? (
                <RouteArt plan={plan} />
              ) : (
                <div className="relative hidden items-center justify-center overflow-hidden bg-[#eef1ee] lg:flex">
                  <div className="absolute inset-0 opacity-70">
                    <div className="absolute left-[18%] top-[24%] h-2.5 w-2.5 rounded-full bg-brand-500" />
                    <div className="absolute left-[46%] top-[44%] h-2 w-2 rounded-full border-2 border-brand-500 bg-white" />
                    <div className="absolute left-[70%] top-[30%] h-2.5 w-2.5 rounded-full bg-moss-500" />
                    <svg viewBox="0 0 400 400" className="h-full w-full" aria-hidden="true">
                      <path
                        d="M90 300C150 250 150 190 210 176S300 130 320 96"
                        fill="none"
                        stroke="#c2603f"
                        strokeWidth="1.5"
                        strokeDasharray="3 9"
                        strokeLinecap="round"
                        opacity="0.5"
                      />
                    </svg>
                  </div>
                  <div className="relative max-w-[220px] rounded-2xl border border-white/70 bg-white/70 p-5 text-center backdrop-blur">
                    <MapPin className="mx-auto h-5 w-5 text-brand-600" />
                    <p className="mt-3 font-display text-[20px] leading-snug text-ink">下一站，由你决定</p>
                    <p className="mt-2 text-[11.5px] leading-6 text-ink-muted">一个目的地、几天时间，就足够开始。</p>
                  </div>
                </div>
              )}
            </div>
          </article>

          <aside className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
            {todayDay && (
              <section className="overflow-hidden rounded-2xl border border-brand-800 bg-brand-900 p-5 text-brand-50 shadow-card">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2 py-1 text-[9px] font-medium text-brand-100">
                    <Play className="h-3 w-3" /> 今天出发
                  </span>
                  <span className="text-[10px] tabular-nums text-brand-200">
                    D{todayDay.day_index} · {shortDate(todayDay.date)}
                  </span>
                </div>
                <h3 className="mt-3 font-display text-[20px] leading-snug text-white">{todayDay.theme}</h3>
                <p className="mt-2 text-[11px] leading-5 text-brand-100/80">
                  {todayFirstItem
                    ? `第一站 ${todayFirstItem.start_time} · ${todayFirstItem.title}，随时打卡并查看进度。`
                    : "今天的安排比较轻松，按自己的节奏走就好。"}
                </p>
                <button
                  type="button"
                  onClick={onStartToday}
                  className="mt-4 inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg bg-white px-3 text-[12px] font-semibold text-brand-900 transition hover:bg-brand-50"
                >
                  进入今日执行 <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </section>
            )}

            <section className="card p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-[12.5px] font-semibold text-ink">预算</h3>
                <span className="text-[10px] text-ink-soft">{budgetLimit ? "上限 " + formatMoney(budgetLimit) : "未设上限"}</span>
              </div>
              <div className="mt-3 flex items-baseline gap-1.5">
                <strong className="font-display text-[30px] leading-none tabular-nums tracking-tight text-ink">
                  {plan ? formatMoney(plan.budget.total) : "—"}
                </strong>
                <span className="text-[11px] text-ink-soft">{plan ? "全程估算" : "生成后估算"}</span>
              </div>
              {plan && (
                <>
                  <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-paper-deep">
                    <span className="block h-full rounded-full bg-ink" style={{ width: `${budgetPercent}%` }} />
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[10.5px]">
                    {[
                      ["住宿", plan.budget.lodging],
                      ["餐饮", plan.budget.food],
                      ["交通", plan.budget.transport],
                      ["门票", plan.budget.tickets],
                    ].map(([label, value]) => (
                      <div key={String(label)} className="flex items-center justify-between gap-2">
                        <span className="text-ink-soft">{label}</span>
                        <span className="tabular-nums text-ink-muted">{formatMoney(Number(value))}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>

            <section className="card p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-[12.5px] font-semibold text-ink">行前检查</h3>
                <span className="text-[10px] text-ink-soft">{PACE_LABEL[intake.pace]}节奏</span>
              </div>
              <ul className="mt-3 space-y-2.5">
                {[
                  { icon: Check, label: "行程编排", detail: plan ? `${plan.days.length} 天已排好` : "还未生成", done: Boolean(plan) },
                  { icon: Wallet, label: "预算估算", detail: plan ? "费用已分项" : "生成后可见", done: Boolean(plan) },
                  { icon: CloudSun, label: "天气参考", detail: plan?.days.some((day) => day.weather) ? "预报窗口内" : "临近出发再刷新", done: Boolean(plan?.days.some((day) => day.weather)) },
                  { icon: Share2, label: "分享给同行人", detail: trip.share_url ? "只读链接已生成" : "需要时再创建", done: Boolean(trip.share_url) },
                ].map((row) => {
                  const Icon = row.icon;
                  return (
                    <li key={row.label} className="flex items-center gap-2.5">
                      <span
                        className={
                          "flex h-7 w-7 shrink-0 items-center justify-center rounded-full " +
                          (row.done ? "bg-moss-50 text-moss-700" : "bg-paper-deep text-ink-soft")
                        }
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[11.5px] font-medium text-ink">{row.label}</span>
                        <span className="block truncate text-[10px] text-ink-soft">{row.detail}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>

            <section className="relative overflow-hidden rounded-2xl border border-line bg-[#f2f1ec] p-5 sm:col-span-2 xl:col-span-1">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/80 text-brand-600 shadow-sm">
                <Sparkles className="h-3.5 w-3.5" />
              </span>
              <p className="mt-3 text-[10px] font-medium uppercase tracking-eyebrow text-ink-soft">随行提示</p>
              <p className="mt-1.5 text-[12px] leading-6 text-ink-muted">{optionalNote}</p>
            </section>
          </aside>
        </div>

        <section className="mt-8">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="eyebrow">继续</p>
              <h2 className="mt-1 font-display text-[24px] tracking-tight text-ink">最近行程</h2>
            </div>
            <button type="button" onClick={() => onNavigate("library")} className="inline-flex min-h-[40px] items-center gap-1 text-[12px] font-medium text-ink-muted transition hover:text-ink">
              全部行程 <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-3 grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="card divide-y divide-line/80 overflow-hidden">
              {historyLoading ? (
                <div className="px-5 py-8 text-center text-[12px] text-ink-soft">正在读取行程...</div>
              ) : recent.length === 0 ? (
                <div className="px-5 py-8 text-center text-[12px] text-ink-soft">还没有其他行程，新的旅程会出现在这里。</div>
              ) : (
                recent.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-label={`打开行程：${item.title}`}
                    onClick={() => onOpenTrip(item.id)}
                    disabled={Boolean(busyId)}
                    className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition hover:bg-paper/60 disabled:opacity-60"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-paper-deep font-display text-[16px] text-ink">
                      {(item.destination || item.title).slice(0, 1)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium text-ink">{item.title}</span>
                      <span className="mt-0.5 block truncate text-[10.5px] text-ink-soft">
                        {item.destination || "目的地待定"} · {item.start_date ? dateRange(item.start_date, item.days) : item.days + " 天"} · {item.travelers} 人
                      </span>
                    </span>
                    <span className={item.has_itinerary ? "badge-ready rounded-full bg-moss-50 px-2 py-0.5 text-[9.5px] text-moss-700" : "rounded-full bg-clay-50 px-2 py-0.5 text-[9.5px] text-clay-700"}>
                      {item.has_itinerary ? "已就绪" : "草稿"}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ink-soft" />
                  </button>
                ))
              )}
            </div>

            <div className="space-y-2.5">
              {templates.length === 0 ? (
                <button
                  type="button"
                  onClick={() => onNavigate("library")}
                  className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-line-strong bg-surface/60 px-4 py-4 text-left transition hover:border-brand-300 hover:bg-brand-50/40"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-paper text-ink-soft">
                    <Copy className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12px] font-medium text-ink">把常用路线存成模板</span>
                    <span className="mt-0.5 block text-[10.5px] text-ink-soft">下次换日期，一键复用</span>
                  </span>
                </button>
              ) : (
                templates.slice(0, 2).map((template) => (
                  <button
                    key={template.id}
                    type="button"
                    aria-label={`使用模板：${template.name}`}
                    onClick={() => onUseTemplate(template)}
                    disabled={Boolean(busyId)}
                    className="flex w-full items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3.5 text-left transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-card disabled:opacity-60"
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                      <Copy className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12px] font-medium text-ink">{template.name}</span>
                      <span className="mt-0.5 block text-[10.5px] text-ink-soft">{template.days} 天 · {template.travelers} 人</span>
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-ink-soft" />
                  </button>
                ))
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
