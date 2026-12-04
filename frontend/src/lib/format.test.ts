import { describe, expect, it } from "vitest";
import {
  closedDaysLabel,
  missingIntakeFields,
  priceSourceLabel,
  summarizePriceSources,
  tripTitleForDisplay,
} from "./format";
import { sampleIntake, sampleItinerary } from "../test/fixtures";

describe("missingIntakeFields", () => {
  it("returns no missing fields for a complete intake", () => {
    expect(missingIntakeFields(sampleIntake)).toEqual([]);
  });

  it("reports destination, start date and days in order", () => {
    expect(
      missingIntakeFields({ ...sampleIntake, destination: null, start_date: "", days: 0 }),
    ).toEqual(["destination", "start_date", "days"]);
  });

  it("tracks local edits without waiting for the server", () => {
    expect(missingIntakeFields({ ...sampleIntake, destination: null })).toEqual(["destination"]);
    expect(missingIntakeFields({ ...sampleIntake, destination: "成都" })).toEqual([]);
  });
});

describe("tripTitleForDisplay", () => {
  it("removes the trailing travelers and budget metadata", () => {
    expect(tripTitleForDisplay("上海3日人文美食慢行（2人·舒适档）")).toBe("上海3日人文美食慢行");
    expect(tripTitleForDisplay("成都 4 日美食之旅 (3 人 · 品质档)")).toBe("成都 4 日美食之旅");
  });

  it("keeps ordinary titles and other parenthetical notes", () => {
    expect(tripTitleForDisplay("成都 4 日美食与人文之旅")).toBe("成都 4 日美食与人文之旅");
    expect(tripTitleForDisplay("杭州五日行程（副本）")).toBe("杭州五日行程（副本）");
  });
});

describe("price provenance labels", () => {
  it("maps source kinds to short labels and treats unknown sources as estimates", () => {
    expect(priceSourceLabel("official")).toBe("官方价");
    expect(priceSourceLabel("platform")).toBe("平台参考");
    expect(priceSourceLabel("live")).toBe("实时价");
    expect(priceSourceLabel(undefined)).toBe("估算");
  });

  it("summarizes item price sources", () => {
    expect(summarizePriceSources(sampleItinerary)).toBe("官方价 1 项 · 平台参考 1 项 · 估算 2 项");
  });

  it("labels closed weekdays", () => {
    expect(closedDaysLabel([0, 2])).toBe("周一、周三闭馆");
    expect(closedDaysLabel([])).toBe("");
  });
});
