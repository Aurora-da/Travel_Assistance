import type { ItineraryPlan } from "../types";
import { formatMoney, formatRange, itemTypeLabel, shortDate, transitLabel, weekdayLabel } from "../lib/format";

export function PrintableItinerary({ plan }: { plan: ItineraryPlan }) {
  const categories = [
    ["住宿", plan.budget.lodging],
    ["餐饮", plan.budget.food],
    ["交通", plan.budget.transport],
    ["门票", plan.budget.tickets],
    ["其他", plan.budget.other],
  ] as const;

  return (
    <article className="mx-auto max-w-[820px] bg-white text-slate-900">
      <header className="border-b-2 border-brand-700 pb-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-700">TRAVEL ITINERARY</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight">{plan.title}</h1>
            <p className="mt-1 text-sm text-slate-500">
              {plan.destination} · {plan.days.length} 天 · {plan.days[0] ? `${shortDate(plan.days[0].date)} 出发` : ""}
            </p>
          </div>
          <div className="text-right text-[10px] leading-relaxed text-slate-400">
            <p>随行 · 旅行助手</p>
            <p>行程经时间 / 路线 / 预算校验</p>
          </div>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-slate-600">{plan.summary}</p>
      </header>

      <section className="print-avoid-break mt-4 rounded-xl border border-slate-200 p-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">预算估算</h2>
          <p className="text-lg font-bold text-brand-700">{formatMoney(plan.budget.total)}</p>
        </div>
        <div className="mt-2 grid grid-cols-5 gap-2 text-center">
          {categories.map(([label, value]) => (
            <div key={label} className="rounded-lg bg-slate-50 px-2 py-1.5">
              <p className="text-[9px] text-slate-400">{label}</p>
              <p className="text-[11px] font-medium text-slate-700">{formatMoney(value)}</p>
            </div>
          ))}
        </div>
      </section>

      {plan.warnings.length > 0 && (
        <section className="print-avoid-break mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2">
          <h2 className="text-xs font-semibold text-amber-800">出行提示</h2>
          <ul className="mt-1 space-y-0.5">
            {plan.warnings.map((warning) => (
              <li key={warning} className="text-[10px] leading-relaxed text-amber-800">
                · {warning}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-5 space-y-5">
        {plan.days.map((day) => (
          <section key={day.day_index} className="print-day print-avoid-break">
            <div className="flex items-end justify-between border-b border-slate-300 pb-1.5">
              <div>
                <h2 className="text-base font-bold">
                  D{day.day_index} · {shortDate(day.date)} {weekdayLabel(day.date)}
                </h2>
                <p className="text-xs text-slate-500">{day.theme}</p>
              </div>
              <div className="text-right text-[10px] text-slate-500">
                {day.weather && (
                  <p>
                    {day.weather.condition} {day.weather.temp_min}–{day.weather.temp_max}℃
                    {day.weather.source === "seasonal" ? "（季节参考）" : "（预报）"}
                  </p>
                )}
                <p>当天约 {formatRange(day.daily_cost_estimate.min, day.daily_cost_estimate.max)}</p>
              </div>
            </div>

            <div className="mt-2 space-y-1.5">
              {day.items.map((item) => (
                <div key={item.id} className="flex gap-3 rounded-lg border border-slate-100 px-2.5 py-2">
                  <div className="w-[86px] shrink-0 text-[10px] font-medium tabular-nums text-slate-500">
                    {item.start_time}–{item.end_time}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-xs font-semibold">{item.title}</span>
                      <span className="text-[9px] text-slate-400">{itemTypeLabel(item.type)}</span>
                      {item.cost_estimate && (
                        <span className="text-[9px] text-slate-400">
                          {formatRange(item.cost_estimate.min, item.cost_estimate.max)}
                        </span>
                      )}
                    </div>
                    {item.poi?.address && <p className="text-[9px] text-slate-400">{item.poi.address}</p>}
                    {item.type === "transit" && item.transit && (
                      <p className="text-[9px] text-slate-400">
                        {transitLabel(item.transit.mode)} · {item.transit.distance_m} 米 · 约 {item.transit.duration_min} 分钟
                      </p>
                    )}
                    {item.tips.length > 0 && (
                      <p className="text-[9px] leading-relaxed text-slate-500">{item.tips.join("；")}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>

      <footer className="mt-6 border-t border-slate-200 pt-2 text-[9px] leading-relaxed text-slate-400">
        <p>本行程由随行旅行助手生成。景点开放时间、票价与天气请在出发前通过官方渠道再次确认。</p>
        <p>大交通仅提供建议时段，不包含实时票价或预订承诺。</p>
      </footer>
    </article>
  );
}
