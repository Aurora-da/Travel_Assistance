import { describe, expect, it } from "vitest";
import type { PlanItem, TripProgressItem } from "../types";
import { sampleItinerary } from "../test/fixtures";
import {
  currentItem,
  findDayForDate,
  getTripPhase,
  isTrackableItem,
  navigationUrlFor,
  nextItem,
  pendingItems,
  progressByItem,
  shanghaiToday,
  summarizeDay,
  trackableItems,
} from "./execution";

const progress: TripProgressItem[] = [
  { item_id: "item-a", status: "done", updated_at: "2026-12-01T02:00:00Z" },
  { item_id: "item-meal", status: "skipped", updated_at: "2026-12-01T02:00:00Z" },
];

const sampleDay = sampleItinerary.days[0];

describe("execution helpers", () => {
  it("formats today in Asia/Shanghai regardless of host timezone", () => {
    expect(shanghaiToday(new Date("2026-11-27T17:30:00Z"))).toBe("2026-11-28");
    expect(shanghaiToday(new Date("2026-11-27T03:00:00Z"))).toBe("2026-11-27");
  });

  it("treats only visitable items as trackable", () => {
    const transit = sampleDay.items.find((item) => item.type === "transit")!;
    const note: PlanItem = {
      id: "note-1",
      type: "note",
      title: "提示",
      start_time: "08:00",
      end_time: "08:10",
      tips: [],
    };
    expect(isTrackableItem(sampleDay.items[0])).toBe(true);
    expect(isTrackableItem(transit)).toBe(false);
    expect(isTrackableItem(note)).toBe(false);
    expect(trackableItems(sampleDay).map((item) => item.id)).toEqual(["item-a", "item-meal"]);
  });

  it("finds the day that matches today and reports the trip phase", () => {
    expect(findDayForDate(sampleItinerary, "2026-12-02")?.day_index).toBe(2);
    expect(findDayForDate(sampleItinerary, "2026-12-09")).toBeNull();
    expect(getTripPhase(sampleItinerary, "2026-11-30")).toBe("before");
    expect(getTripPhase(sampleItinerary, "2026-12-02")).toBe("during");
    expect(getTripPhase(sampleItinerary, "2026-12-05")).toBe("after");
  });

  it("summarizes progress and resolves current and next items", () => {
    expect(progressByItem(progress)).toEqual({ "item-a": "done", "item-meal": "skipped" });
    expect(summarizeDay(sampleDay, progress)).toEqual({
      total: 2,
      done: 1,
      skipped: 1,
      pending: 0,
      percent: 50,
    });
    expect(pendingItems(sampleDay, progress)).toEqual([]);
    expect(currentItem(sampleDay, progress)).toBeNull();
    expect(nextItem(sampleDay, progress)).toBeNull();

    expect(currentItem(sampleDay)).toMatchObject({ id: "item-a" });
    expect(nextItem(sampleDay)).toMatchObject({ id: "item-meal" });
  });

  it("builds an Amap navigation link from POI coordinates", () => {
    const url = navigationUrlFor(sampleDay.items[0]);
    expect(url).toBe(
      "https://uri.amap.com/navigation?to=104.048,30.646,%E6%AD%A6%E4%BE%AF%E7%A5%A0&mode=walk&callnative=1",
    );
    expect(navigationUrlFor(sampleDay.items[1])).toBeNull();
  });

  it("falls back to the stored navigation url when coordinates are missing", () => {
    const item: PlanItem = {
      id: "no-coords",
      type: "attraction",
      title: "某景点",
      start_time: "09:00",
      end_time: "10:00",
      tips: [],
      navigation_url: "https://uri.amap.com/marker?name=x",
    };
    expect(navigationUrlFor(item)).toBe("https://uri.amap.com/marker?name=x");
  });
});
