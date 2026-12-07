import type { ItineraryPlan } from "../../types";
import {
  closedDaysLabel,
  formatMoney,
  formatRange,
  itemTypeLabel,
  priceSourceLabel,
  shortDate,
  summarizePriceSources,
  transitLabel,
  weekdayLabel,
} from "../../lib/format";

/** 打印用的行程排版组件，隐藏交互元素并保留完整内容。 */
export function PrintableItinerary({ plan, title }: { plan: ItineraryPlan; title?: string }) {
  const priceSources = summarizePriceSources(plan);
  const categories = [
    ["住宿", plan.budget.lodging],
    ["餐饮", plan.budget.food],
    ["交通", plan.budget.transport],
    ["门票", plan.budget.tickets],
    ["其他", plan.budget.other],
  ] as const;

  return (
    <article className="print-document mx-auto max-w-[820px] bg-white text-ink">
      <header className="border-b-2 border-brand-700 pb-4">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="eyebrow text-brand-700">TRAVEL ITINERARY</p>
            <h1 className="mt-1.5 font-display text-[26px] font-semibold leading-tight tracking-tight">{title || plan.title}</h1>
            <p className="mt-1.5 text-[12px] text-ink-muted">
              {plan.destination} · {plan.days.length} 天 · {plan.days[0] ? `${shortDate(plan.days[0].date)} 出发` : ""}
            </p>
          </div>
          <div className="shrink-0 text-right text-[10px] leading-relaxed text-ink-soft">
            <p className="font-display text-[13px] text-ink">随行 · 旅行助手</p>
            <p>行程经时间 / 路线 / 预算校验</p>
          </div>
        </div>
        <p className="mt-3 text-[11.5px] leading-relaxed text-ink-muted">{plan.summary}</p>
      </header>

      <section className="print-avoid-break mt-4 rounded-xl border border-line p-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[13px] font-semibold">预算估算</h2>
          <p className="font-display text-[19px] tabular-nums text-brand-700">{formatMoney(plan.budget.total)}</p>
        </div>
        <div className="mt-2 grid grid-cols-5 gap-2 text-center">
          {categories.map(([label, value]) => (
            <div key={label} className="rounded-lg bg-paper/70 px-2 py-1.5">
              <p className="text-[9px] text-ink-soft">{label}</p>
              <p className="mt-0.5 text-[10.5px] font-medium tabular-nums text-ink">{formatMoney(value)}</p>
            </div>
          ))}
        </div>
        {priceSources && (
          <p className="mt-2 text-[9px] leading-relaxed text-ink-soft">
            价格来源：{priceSources}。估算价格仅供参考，实际以官方或门店当日公示为准。
          </p>
        )}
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
            <div className="flex items-end justify-between border-b border-line-strong pb-1.5">
              <div>
                <h2 className="font-display text-[16px] font-semibold">
                  D{day.day_index} · {shortDate(day.date)} {weekdayLabel(day.date)}
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">{day.theme}</p>
              </div>
              <div className="text-right text-[10px] text-ink-muted">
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
                <div key={item.id} className="flex gap-3 rounded-lg border border-line/70 px-2.5 py-2">
                  <div className="w-[86px] shrink-0 text-[10px] font-medium tabular-nums text-ink-muted">
                    {item.start_time}–{item.end_time}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-xs font-semibold">{item.title}</span>
                      <span className="text-[9px] text-ink-soft">{itemTypeLabel(item.type)}</span>
                      {item.cost_estimate && (
                        <span className="text-[9px] tabular-nums text-ink-soft">
                          {formatRange(item.cost_estimate.min, item.cost_estimate.max)}
                          <span className="ml-1">（{priceSourceLabel(item.cost_estimate.source?.kind)}）</span>
                        </span>
                      )}
                    </div>
                    {item.poi?.address && <p className="text-[9px] text-ink-soft">{item.poi.address}</p>}
                    {item.type === "transit" && item.transit && (
                      <p className="text-[9px] text-ink-soft">
                        {transitLabel(item.transit.mode)} · {item.transit.distance_m} 米 · 约 {item.transit.duration_min} 分钟
                      </p>
                    )}
                    {item.visit_check &&
                      (item.visit_check.opening_hours ||
                        item.visit_check.closed_days.length > 0 ||
                        item.visit_check.reservation_required) && (
                        <p className="text-[9px] text-ink-soft">
                          {[
                            item.visit_check.opening_hours && `开放 ${item.visit_check.opening_hours}`,
                            closedDaysLabel(item.visit_check.closed_days),
                            item.visit_check.reservation_required && "需提前预约",
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      )}
                    {item.tips.length > 0 && (
                      <p className="text-[9px] leading-relaxed text-ink-muted">{item.tips.join("；")}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>

      <footer className="mt-6 border-t border-line pt-2 text-[9px] leading-relaxed text-ink-soft">
        <p>本行程由随行旅行助手生成。景点开放时间、票价与天气请在出发前通过官方渠道再次确认。</p>
        <p>大交通仅提供建议时段，不包含实时票价或预订承诺。</p>
      </footer>
    </article>
  );
}
