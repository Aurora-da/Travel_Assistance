import type { FeedbackReason, TripFeedback } from "../types";

export const FEEDBACK_REASON_LABELS: Record<FeedbackReason, string> = {
  too_busy: "太赶",
  too_empty: "太空",
  bad_poi: "地点不合适",
  route: "路线不顺",
  budget: "预算偏高",
  food_hotel: "餐饮或住宿",
  weather: "天气不适配",
  other: "其他",
};

export const FEEDBACK_REASON_OPTIONS = (
  Object.keys(FEEDBACK_REASON_LABELS) as FeedbackReason[]
).map((value) => ({ value, label: FEEDBACK_REASON_LABELS[value] }));

/**
 * Turn a structured rating into a bounded natural-language request for the
 * existing chat editor. Keeping this client-side avoids adding a second
 * mutation path on the server: the Agent still validates every edit.
 */
export function buildFeedbackPrompt(feedback: TripFeedback): string {
  const parts = [`请根据我的行程反馈优化这份行程。整体评分：${feedback.rating}/5。`];
  if (feedback.day_index) parts.push(`重点调整第 ${feedback.day_index} 天。`);
  if (feedback.reasons.length > 0) {
    const labels = feedback.reasons.map((reason) => FEEDBACK_REASON_LABELS[reason] ?? reason);
    parts.push(`主要问题：${labels.join("、")}。`);
  }
  if (feedback.comment) parts.push(`补充说明：${feedback.comment}`);
  parts.push("请保留真实可核验的地点，重新检查时间衔接、用餐与路线耗时，并直接更新右侧行程。");
  return parts.join("");
}
