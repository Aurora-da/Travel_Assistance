import { describe, expect, it } from "vitest";
import { FEEDBACK_REASON_OPTIONS, buildFeedbackPrompt } from "./feedback";
import type { TripFeedback } from "../types";

function feedback(overrides: Partial<TripFeedback> = {}): TripFeedback {
  return {
    id: 1,
    trip_id: "trip-1",
    itinerary_version: 2,
    rating: 3,
    day_index: null,
    reasons: [],
    comment: null,
    created_at: "2026-11-24T10:00:00Z",
    updated_at: "2026-11-24T10:00:00Z",
    ...overrides,
  };
}

describe("buildFeedbackPrompt", () => {
  it("includes the day, reasons and comment in the optimization request", () => {
    const prompt = buildFeedbackPrompt(
      feedback({
        rating: 2,
        day_index: 2,
        reasons: ["too_busy", "route"],
        comment: "希望下午留出休息时间",
      }),
    );

    expect(prompt).toContain("整体评分：2/5");
    expect(prompt).toContain("重点调整第 2 天");
    expect(prompt).toContain("太赶、路线不顺");
    expect(prompt).toContain("希望下午留出休息时间");
    expect(prompt).toContain("真实可核验的地点");
  });

  it("omits optional sections when they are empty", () => {
    const prompt = buildFeedbackPrompt(feedback({ rating: 5 }));

    expect(prompt).not.toContain("重点调整");
    expect(prompt).not.toContain("主要问题");
    expect(prompt).not.toContain("补充说明");
  });

  it("exposes every backend feedback reason exactly once", () => {
    expect(FEEDBACK_REASON_OPTIONS.map((option) => option.value)).toEqual([
      "too_busy",
      "too_empty",
      "bad_poi",
      "route",
      "budget",
      "food_hotel",
      "weather",
      "other",
    ]);
  });
});
