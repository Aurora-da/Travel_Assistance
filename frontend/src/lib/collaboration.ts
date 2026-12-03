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

/** Short human label describing which part of the itinerary a suggestion targets. */
export function describeSuggestion(suggestion: TripSuggestion): string {
  if (suggestion.day_index && suggestion.item_title) {
    return `第 ${suggestion.day_index} 天 · ${suggestion.item_title}`;
  }
  if (suggestion.day_index) return `第 ${suggestion.day_index} 天`;
  if (suggestion.item_title) return suggestion.item_title;
  return "整份行程";
}
