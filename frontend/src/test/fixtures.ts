import type { ItineraryPlan, Trip } from "../types";

export const sampleItinerary: ItineraryPlan = {
  title: "成都 4 日美食与人文之旅",
  summary: "围绕武侯祠、宽窄巷子和成都博物馆安排，餐饮与交通时间均已预留。",
  destination: "成都",
  days: [
    {
      day_index: 1,
      date: "2026-12-01",
      theme: "三国人文 · 老城烟火",
      items: [
        {
          id: "item-a",
          type: "attraction",
          title: "武侯祠",
          start_time: "09:30",
          end_time: "11:30",
          poi: {
            amap_id: "demo-cd-a",
            name: "武侯祠",
            address: "成都市武侯区武侯祠大街231号",
            lng: 104.048,
            lat: 30.646,
            category: "museum",
          },
          cost_estimate: { min: 50, max: 50 },
          tips: ["建议提前在官方渠道预约"],
          navigation_url: "https://uri.amap.com/marker?name=武侯祠",
        },
        {
          id: "item-t1",
          type: "transit",
          title: "前往陈麻婆豆腐",
          start_time: "11:30",
          end_time: "11:52",
          transit: { mode: "transit", distance_m: 2600, duration_min: 22 },
          cost_estimate: { min: 4, max: 6 },
          tips: [],
        },
        {
          id: "item-meal",
          type: "meal",
          title: "陈麻婆豆腐",
          start_time: "11:52",
          end_time: "12:52",
          poi: {
            amap_id: "demo-cd-food",
            name: "陈麻婆豆腐",
            address: "成都市青羊区西玉龙街197号",
            lng: 104.071,
            lat: 30.671,
            category: "food",
          },
          cost_estimate: { min: 60, max: 90 },
          tips: ["午市高峰可能需要等位"],
        },
      ],
      daily_cost_estimate: { min: 114, max: 146 },
      weather: { condition: "多云", temp_min: 8, temp_max: 15, source: "forecast" },
    },
    {
      day_index: 2,
      date: "2026-12-02",
      theme: "博物馆日 · 城市慢行",
      items: [
        {
          id: "item-b",
          type: "attraction",
          title: "成都博物馆",
          start_time: "10:00",
          end_time: "12:00",
          poi: {
            amap_id: "demo-cd-b",
            name: "成都博物馆",
            address: "成都市青羊区小河街1号",
            lng: 104.067,
            lat: 30.657,
            category: "museum",
          },
          cost_estimate: { min: 0, max: 0 },
          tips: ["周一闭馆，需提前确认"],
        },
      ],
      daily_cost_estimate: { min: 0, max: 0 },
      weather: { condition: "阴", temp_min: 9, temp_max: 14, source: "seasonal" },
    },
  ],
  budget: {
    currency: "CNY",
    total: 3180,
    lodging: 1600,
    food: 900,
    transport: 280,
    tickets: 150,
    other: 250,
  },
  warnings: ["门票价格以官方当日公示为准", "出发前 3 天请再次确认天气"],
};

export const sampleIntake = {
  departure_city: "上海",
  destination: "成都",
  start_date: "2026-12-01",
  days: 4,
  travelers: 2,
  budget_level: "comfort" as const,
  budget_total: null,
  pace: "balanced" as const,
  interests: ["美食", "人文"],
  notes: null,
};

export function makeTrip(overrides: Partial<Trip> = {}): Trip {
  return {
    id: "trip-1",
    title: sampleItinerary.title,
    status: "ready",
    version: 2,
    intake: sampleIntake,
    itinerary: sampleItinerary,
    missing_fields: [],
    messages: [
      {
        id: 1,
        role: "assistant",
        content: "你好，我是你的旅行助手。",
        created_at: "2026-11-16T10:00:00Z",
      },
    ],
    share_token: null,
    share_url: null,
    created_at: "2026-11-16T10:00:00Z",
    updated_at: "2026-11-16T10:00:00Z",
    ...overrides,
  };
}
