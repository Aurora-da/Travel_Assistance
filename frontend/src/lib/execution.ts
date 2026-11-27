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

export function shanghaiToday(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: SHANGHAI_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${value("year")}-${value("month")}-${value("day")}`;
}

export function isTrackableItem(item: PlanItem): boolean {
  return TRACKABLE_TYPES.has(item.type);
}

export function findDayForDate(
  plan: ItineraryPlan | null | undefined,
  date: string,
): DayPlan | null {
  if (!plan) return null;
  return plan.days.find((day) => day.date === date) ?? null;
}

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

export function progressByItem(items: TripProgressItem[] = []): Record<string, TripProgressStatus> {
  return Object.fromEntries(items.map((item) => [item.item_id, item.status]));
}

export function trackableItems(day: DayPlan): PlanItem[] {
  return day.items.filter(isTrackableItem);
}

export function pendingItems(day: DayPlan, items: TripProgressItem[] = []): PlanItem[] {
  const progress = progressByItem(items);
  return trackableItems(day).filter((item) => !progress[item.id]);
}

export function currentItem(
  day: DayPlan,
  items: TripProgressItem[] = [],
): PlanItem | null {
  return pendingItems(day, items)[0] ?? null;
}

export function nextItem(day: DayPlan, items: TripProgressItem[] = []): PlanItem | null {
  return pendingItems(day, items)[1] ?? null;
}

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
