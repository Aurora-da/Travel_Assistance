import type { ItineraryPlan, PriceSourceKind, TripIntake } from "../types";

/** 将金额四舍五入并格式化为带人民币符号的字符串。 */
export function formatMoney(value: number): string {
  return `¥${Math.round(value).toLocaleString("zh-CN")}`;
}

/** 去掉旧标题末尾括号中的“人数/预算档”说明，保留用户自定义名称。 */
export function tripTitleForDisplay(title: string): string {
  const cleaned = title
    .replace(/[（(][^（）()]*\d+\s*人[^（）()]*档[^（）()]*[）)]\s*$/, "")
    .trim();
  return cleaned || title.trim();
}

/** 格式化价格区间，起止相同时只显示一个金额。 */
export function formatRange(min: number, max: number): string {
  if (!min && !max) return "免费";
  if (Math.round(min) === Math.round(max)) return formatMoney(min);
  return `${formatMoney(min)}–${formatMoney(max)}`;
}

const WEEKDAY_LABEL = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

/** 把 ISO 日期转换为中文星期标签。 */
export function weekdayLabel(isoDate: string): string {
  const value = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(value.getTime())) return "";
  return ["周日", ...WEEKDAY_LABEL][value.getDay()];
}

/** 0 表示周一，6 表示周日。 */
export function closedDaysLabel(days: number[]): string {
  const labels = days.map((day) => WEEKDAY_LABEL[day]).filter(Boolean);
  return labels.length ? `${labels.join("、")}闭馆` : "";
}

/** 将 YYYY-MM-DD 格式化为“X月X日”。 */
export function shortDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  return `${Number(match[2])}月${Number(match[3])}日`;
}

/** 将 YYYY-MM-DD 格式化为“YYYY年X月X日”。 */
export function fullDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  return `${match[1]}年${Number(match[2])}月${Number(match[3])}日`;
}

/** 根据开始日期和天数生成日期区间文本。 */
export function dateRange(startDate: string, days: number): string {
  const start = new Date(`${startDate}T12:00:00`);
  if (Number.isNaN(start.getTime())) return "";
  const end = new Date(start);
  end.setDate(end.getDate() + Math.max(0, days - 1));
  return `${shortDate(startDate)} – ${shortDate(toISODate(end))}`;
}

/** 把 Date 对象转换为本地时区的 YYYY-MM-DD 字符串。 */
export function toISODate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** 在 ISO 日期上增加指定天数并返回新的 ISO 日期。 */
export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(date.getTime())) return isoDate;
  date.setDate(date.getDate() + days);
  return toISODate(date);
}

/** 返回默认出行日期（今天之后若干天）。 */
export function defaultStartDate(daysAhead = 14): string {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + daysAhead);
  return toISODate(date);
}

/** 把分钟数转换为“X 小时 Y 分钟”的可读文本。 */
export function durationLabel(minutes: number): string {
  if (!minutes) return "约 0 分钟";
  if (minutes < 60) return `约 ${minutes} 分钟`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `约 ${hours} 小时 ${rest} 分钟` : `约 ${hours} 小时`;
}

/** 把距离（米）转换为米或公里的可读文本。 */
export function distanceLabel(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)} 公里`;
  return `${Math.round(meters)} 米`;
}

export const TRANSIT_LABEL: Record<string, string> = {
  walk: "步行",
  transit: "公交/地铁",
  drive: "驾车",
  taxi: "打车",
};

export const ITEM_TYPE_LABEL: Record<string, string> = {
  attraction: "景点",
  meal: "餐饮",
  transit: "交通",
  hotel_area: "住宿",
  rest: "休息",
  note: "提示",
};

export const PRICE_SOURCE_LABEL: Record<PriceSourceKind, string> = {
  official: "官方价",
  platform: "平台参考",
  live: "实时价",
  estimate: "估算",
};

/** 返回价格来源的中文标签，未知来源回退为“估算”。 */
export function priceSourceLabel(kind?: string | null): string {
  return kind && kind in PRICE_SOURCE_LABEL ? PRICE_SOURCE_LABEL[kind as PriceSourceKind] : PRICE_SOURCE_LABEL.estimate;
}

/** 统计各来源的项目价格数量，例如“官方价 2 项 · 估算 5 项”。 */
export function summarizePriceSources(plan: ItineraryPlan): string {
  const counts: Record<PriceSourceKind, number> = { official: 0, platform: 0, live: 0, estimate: 0 };
  for (const day of plan.days) {
    for (const item of day.items) {
      if (!item.cost_estimate) continue;
      const kind = item.cost_estimate.source?.kind;
      counts[kind && kind in counts ? kind : "estimate"] += 1;
    }
  }
  const order: PriceSourceKind[] = ["official", "live", "platform", "estimate"];
  return order
    .filter((kind) => counts[kind] > 0)
    .map((kind) => `${PRICE_SOURCE_LABEL[kind]} ${counts[kind]} 项`)
    .join(" · ");
}

export const PACE_LABEL = { relaxed: "轻松", balanced: "适中", packed: "紧凑" } as const;
export const BUDGET_LABEL = { economy: "经济", comfort: "舒适", premium: "品质" } as const;

/** 返回行程项类型的中文标签。 */
export function itemTypeLabel(type: string): string {
  return ITEM_TYPE_LABEL[type] ?? type;
}

/** 返回交通方式的中文标签。 */
export function transitLabel(mode?: string | null): string {
  return TRANSIT_LABEL[mode ?? ""] ?? "交通";
}

/** 列出新建行程时仍缺少的必填字段。 */
export function missingIntakeFields(intake: TripIntake): string[] {
  const missing: string[] = [];
  if (!intake.destination) missing.push("destination");
  if (!intake.start_date) missing.push("start_date");
  if (!intake.days) missing.push("days");
  return missing;
}
