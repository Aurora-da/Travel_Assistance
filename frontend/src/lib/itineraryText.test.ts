import { describe, expect, it } from "vitest";
import { formatItineraryText } from "./itineraryText";
import { sampleItinerary } from "../test/fixtures";

describe("formatItineraryText", () => {
  it("renders days, items, transit, budget and warnings", () => {
    const text = formatItineraryText(sampleItinerary);

    expect(text).toContain("成都 4 日美食与人文之旅");
    expect(text).toContain("D1 · 12月1日 · 三国人文 · 老城烟火 · 多云 8–15℃");
    expect(text).toContain("09:30–11:30  武侯祠（景点 · 成都市武侯区武侯祠大街231号）");
    expect(text).toContain("交通：公交/地铁 · 2.6 公里 · 约 22 分钟");
    expect(text).toContain("费用：¥50（官方价 · 武侯祠官网 · 查询于 2026-11-20）");
    expect(text).toContain(
      "到访：开放 09:00-18:00 · 需提前预约 · 武侯祠官网 · 查询于 2026-11-20",
    );
    expect(text).toContain(
      "预算：¥3,180（住宿 ¥1,600 / 餐饮 ¥900 / 交通 ¥280 / 门票 ¥150 / 其他 ¥250）",
    );
    expect(text).toContain("注意：门票价格以官方当日公示为准");
  });

  it("marks seasonal weather and skips empty tip or warning lines", () => {
    const text = formatItineraryText({
      ...sampleItinerary,
      days: [
        {
          day_index: 1,
          date: "2026-12-01",
          theme: "到达与休整",
          items: [
            {
              id: "note-1",
              type: "note",
              title: "酒店休整",
              start_time: "15:00",
              end_time: "16:00",
              cost_estimate: { min: 30, max: 30 },
              tips: [],
            },
          ],
          daily_cost_estimate: { min: 0, max: 0 },
          weather: { condition: "晴", temp_min: 5, temp_max: 12, source: "seasonal" },
        },
      ],
      warnings: [],
    });

    expect(text).toContain("晴 5–12℃（季节参考）");
    expect(text).toContain("费用：¥30（估算）");
    expect(text).not.toContain("提示：");
    expect(text).not.toContain("注意：");
  });
});
