import type { TripSuggestion } from "../types";

export const SUGGESTION_STATUS_LABEL: Record<string, string> = {
  pending: "待处理",
  accepted: "已采纳",
  dismissed: "已忽略",
};

export const SUGGESTION_STATUS_CLASS: Record<string, string> = {
  pending: "bg-amber-50 text-amber-700",
  accepted: "bg-moss-50 text-moss-700",
  dismissed: "bg-paper-deep text-ink-soft",
};

/** 用于描述建议所针对的行程部分的简短人类可读标签。 */
export function describeSuggestion(suggestion: TripSuggestion): string {
  if (suggestion.day_index && suggestion.item_title) {
    return `第 ${suggestion.day_index} 天 · ${suggestion.item_title}`;
  }
  if (suggestion.day_index) return `第 ${suggestion.day_index} 天`;
  if (suggestion.item_title) return suggestion.item_title;
  return "整份行程";
}
