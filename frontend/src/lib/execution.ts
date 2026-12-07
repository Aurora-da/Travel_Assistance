import type {
  DayPlan,
  ItineraryPlan,
  PlanItem,
  TransitMode,
  TripProgressItem,
  TripProgressStatus,
} from "../types";

const SHANGHAI_TIME_ZONE = "Asia/Shanghai";
const TRACKABLE_TYPES = new Set(["attraction", "meal", "hotel_area", "rest"]);

export type TripPhase = "before" | "during" | "after";

export interface DayProgressSummary {
  total: number;
  done: number;
  skipped: number;
  pending: number;
  percent: number;
}

const NAVIGATION_MODE: Record<TransitMode, "walk" | "bus" | "car"> = {
  walk: "walk",
  transit: "bus",
  drive: "car",
  taxi: "car",
};

/** 返回按上海时区计算的今天日期（YYYY-MM-DD）。 */
export function shanghaiToday(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: SHANGHAI_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  /** 从格式化结果中取出指定类型的日期片段。 */
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${value("year")}-${value("month")}-${value("day")}`;
}

/** 判断该行程项是否需要用户打卡或记录进度。 */
export function isTrackableItem(item: PlanItem): boolean {
  return TRACKABLE_TYPES.has(item.type);
}

/** 在行程中查找指定日期对应的那一天。 */
export function findDayForDate(
  plan: ItineraryPlan | null | undefined,
  date: string,
): DayPlan | null {
  if (!plan) return null;
  return plan.days.find((day) => day.date === date) ?? null;
}

/** 根据今天与行程起止日期判断行程处于行前、行中还是行后。 */
export function getTripPhase(
  plan: ItineraryPlan | null | undefined,
  today = shanghaiToday(),
): TripPhase {
  if (!plan || plan.days.length === 0) return "before";
  const first = plan.days[0].date;
  const last = plan.days[plan.days.length - 1].date;
  if (today < first) return "before";
  if (today > last) return "after";
  return "during";
}

/** 把进度列表转换为“行程项 ID → 状态”的映射。 */
export function progressByItem(items: TripProgressItem[] = []): Record<string, TripProgressStatus> {
  return Object.fromEntries(items.map((item) => [item.item_id, item.status]));
}

/** 过滤出当天可记录进度的行程项。 */
export function trackableItems(day: DayPlan): PlanItem[] {
  return day.items.filter(isTrackableItem);
}

/** 返回当天尚未打卡或跳过的行程项。 */
export function pendingItems(day: DayPlan, items: TripProgressItem[] = []): PlanItem[] {
  const progress = progressByItem(items);
  return trackableItems(day).filter((item) => !progress[item.id]);
}

/** 返回当天第一个待办行程项，即当前应进行的项目。 */
export function currentItem(
  day: DayPlan,
  items: TripProgressItem[] = [],
): PlanItem | null {
  return pendingItems(day, items)[0] ?? null;
}

/** 返回当天第二个待办行程项，即下一项安排。 */
export function nextItem(day: DayPlan, items: TripProgressItem[] = []): PlanItem | null {
  return pendingItems(day, items)[1] ?? null;
}

/** 汇总当天已完成、跳过、待办数量及完成百分比。 */
export function summarizeDay(day: DayPlan, items: TripProgressItem[] = []): DayProgressSummary {
  const progress = progressByItem(items);
  const trackable = trackableItems(day);
  const done = trackable.filter((item) => progress[item.id] === "done").length;
  const skipped = trackable.filter((item) => progress[item.id] === "skipped").length;
  const total = trackable.length;
  const pending = total - done - skipped;
  return {
    total,
    done,
    skipped,
    pending,
    percent: total === 0 ? 0 : Math.round((done / total) * 100),
  };
}

/** 生成高德地图导航链接，优先使用 POI 坐标。 */
export function navigationUrlFor(item: PlanItem): string | null {
  const poi = item.poi;
  if (poi && Number.isFinite(poi.lng) && Number.isFinite(poi.lat)) {
    const mode = NAVIGATION_MODE[item.transit?.mode ?? "walk"];
    return `https://uri.amap.com/navigation?to=${poi.lng},${poi.lat},${encodeURIComponent(
      poi.name,
    )}&mode=${mode}&callnative=1`;
  }
  return item.navigation_url ?? null;
}
