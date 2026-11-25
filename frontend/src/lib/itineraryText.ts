import type { ItineraryPlan } from "../types";
import {
  distanceLabel,
  durationLabel,
  formatMoney,
  itemTypeLabel,
  shortDate,
  transitLabel,
} from "./format";

function moneyRange(min: number, max: number): string {
  const left = formatMoney(min);
  const right = formatMoney(max);
  return left === right ? left : `${left}–${right}`;
}

/** Render a plan as plain text for pasting into chat apps or notes. */
export function formatItineraryText(plan: ItineraryPlan): string {
  const lines: string[] = [plan.title.trim()];
  if (plan.summary.trim()) lines.push(plan.summary.trim());
  lines.push("");

  for (const day of plan.days) {
    const weather = day.weather
      ? ` · ${day.weather.condition} ${day.weather.temp_min}–${day.weather.temp_max}℃${
          day.weather.source === "seasonal" ? "（季节参考）" : ""
        }`
      : "";
    lines.push(`D${day.day_index} · ${shortDate(day.date)} · ${day.theme}${weather}`);

    for (const item of day.items) {
      const labels = [itemTypeLabel(item.type)];
      if (item.poi?.address) labels.push(item.poi.address);
      lines.push(`  ${item.start_time}–${item.end_time}  ${item.title}（${labels.join(" · ")}）`);

      if (item.transit) {
        lines.push(
          `    交通：${transitLabel(item.transit.mode)} · ${distanceLabel(
            item.transit.distance_m,
          )} · ${durationLabel(item.transit.duration_min)}`,
        );
      }
      if (item.cost_estimate) {
        lines.push(
          `    费用：${moneyRange(item.cost_estimate.min, item.cost_estimate.max)}`,
        );
      }
      for (const tip of item.tips) {
        lines.push(`    提示：${tip}`);
      }
    }

    lines.push(
      `  当日估算：${moneyRange(day.daily_cost_estimate.min, day.daily_cost_estimate.max)}`,
    );
    lines.push("");
  }

  const budget = plan.budget;
  lines.push(
    `预算：${formatMoney(budget.total)}（住宿 ${formatMoney(budget.lodging)} / ` +
      `餐饮 ${formatMoney(budget.food)} / 交通 ${formatMoney(budget.transport)} / ` +
      `门票 ${formatMoney(budget.tickets)} / 其他 ${formatMoney(budget.other)}）`,
  );
  for (const warning of plan.warnings) {
    lines.push(`注意：${warning}`);
  }
  return lines.join("\n").trim();
}
