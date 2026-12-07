import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import clsx from "clsx";
import { Check, Loader2, MessageSquareHeart, Star, X } from "lucide-react";
import type { FeedbackReason, TripFeedback } from "../../types";
import { getTripFeedback, saveTripFeedback } from "../../api/client";
import { FEEDBACK_REASON_OPTIONS } from "../../lib/feedback";

export interface FeedbackDayOption {
  day_index: number;
  label: string;
}

interface Props {
  open: boolean;
  tripId: string;
  days: FeedbackDayOption[];
  allowOptimize?: boolean;
  onClose: () => void;
  onSaved?: (feedback: TripFeedback, action: "save" | "optimize") => void;
}

const RATING_LABEL = ["", "很不满意", "不太满意", "还行", "满意", "非常满意"];

/** 行程评价弹窗，收集评分、主要原因和补充说明。 */
export function FeedbackDialog({
  open,
  tripId,
  days,
  allowOptimize = true,
  onClose,
  onSaved,
}: Props) {
  const [rating, setRating] = useState(0);
  const [dayIndex, setDayIndex] = useState("");
  const [reasons, setReasons] = useState<FeedbackReason[]>([]);
  const [comment, setComment] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const submitIntent = useRef<"save" | "optimize">("save");

  const dayOptions = useMemo(
    () => days.slice().sort((a, b) => a.day_index - b.day_index),
    [days],
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setSaveError(null);
    setRating(0);
    setDayIndex("");
    setReasons([]);
    setComment("");

    getTripFeedback(tripId)
      .then((existing) => {
        if (cancelled || !existing) return;
        setRating(existing.rating);
        setDayIndex(existing.day_index ? String(existing.day_index) : "");
        setReasons(
          existing.reasons.filter((reason) =>
            FEEDBACK_REASON_OPTIONS.some((option) => option.value === reason),
          ),
        );
        setComment(existing.comment ?? "");
      })
      .catch(() => {
        if (!cancelled) setLoadError("没有读取到历史反馈，可以直接重新填写。");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, tripId]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    /** 按下 Escape 时关闭评价弹窗。 */
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    window.setTimeout(() => panelRef.current?.focus(), 0);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, saving, onClose]);

  if (!open) return null;

  /** 切换选中的反馈原因。 */
  function toggleReason(reason: FeedbackReason) {
    setReasons((current) =>
      current.includes(reason)
        ? current.filter((item) => item !== reason)
        : [...current, reason],
    );
  }

  /** 校验并提交评价内容。 */
  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (rating < 1) {
      setSaveError("请先选择 1–5 星评分");
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const saved = await saveTripFeedback(tripId, {
        rating,
        day_index: dayIndex ? Number(dayIndex) : null,
        reasons,
        comment: comment.trim() || null,
      });
      onSaved?.(saved, submitIntent.current);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "反馈提交失败，请稍后重试");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-scrim/40 backdrop-blur-[2px] sm:items-center sm:p-4 print:hidden"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="feedback-title"
        aria-describedby="feedback-desc"
        tabIndex={-1}
        className="animate-rise max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-line bg-surface shadow-pop outline-none sm:rounded-2xl"
      >
        <header className="flex items-start justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <p className="eyebrow flex items-center gap-1.5 text-clay-600">
              <MessageSquareHeart className="h-3 w-3" /> 内测反馈
            </p>
            <h2 id="feedback-title" className="mt-1 font-display text-[22px] tracking-tight text-ink">
              这份行程怎么样？
            </h2>
            <p id="feedback-desc" className="mt-1.5 text-[12px] leading-5 text-ink-muted">
              反馈只用于改进行程质量，不会展示给其他人。
            </p>
          </div>
          <button
            type="button"
            aria-label="关闭反馈"
            onClick={onClose}
            disabled={saving}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-ink-soft transition hover:bg-paper hover:text-ink disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <form onSubmit={(event) => void handleSubmit(event)}>
          <div className="space-y-5 px-5 py-5 sm:px-6">
            {loadError && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11.5px] leading-5 text-amber-900">
                {loadError}
              </p>
            )}

            {loading ? (
              <div className="flex items-center justify-center gap-2 rounded-xl border border-line bg-paper/60 py-10 text-[12px] text-ink-muted">
                <Loader2 className="h-4 w-4 animate-spin text-brand-600" /> 正在读取已有反馈...
              </div>
            ) : (
              <>
                <fieldset>
                  <legend className="text-[12px] font-semibold text-ink">
                    整体评分 <span className="text-clay-600">*</span>
                  </legend>
                  <div className="mt-2 flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((value) => {
                      const active = value <= rating;
                      return (
                        <label
                          key={value}
                          className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg transition hover:bg-amber-50 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-200"
                        >
                          <input
                            type="radio"
                            name="trip-rating"
                            value={value}
                            checked={rating === value}
                            onChange={() => {
                              setRating(value);
                              setSaveError(null);
                            }}
                            aria-label={`${value} 星`}
                            className="sr-only"
                          />
                          <Star
                            aria-hidden="true"
                            className={clsx(
                              "h-7 w-7 transition",
                              active ? "fill-amber-400 text-amber-500" : "text-line-strong",
                            )}
                          />
                        </label>
                      );
                    })}
                    <span className="ml-2 text-[12px] font-medium text-ink-muted">
                      {rating > 0 ? RATING_LABEL[rating] : "点选 1–5 星"}
                    </span>
                  </div>
                </fieldset>

                <div>
                  <label htmlFor="feedback-day" className="text-[12px] font-semibold text-ink">
                    问题日期 <span className="font-normal text-ink-soft">（可选）</span>
                  </label>
                  <select
                    id="feedback-day"
                    value={dayIndex}
                    onChange={(event) => setDayIndex(event.target.value)}
                    className="field mt-2 h-11"
                  >
                    <option value="">整体，不针对某一天</option>
                    {dayOptions.map((day) => (
                      <option key={day.day_index} value={day.day_index}>
                        {`D${day.day_index} · ${day.label}`}
                      </option>
                    ))}
                  </select>
                </div>

                <fieldset>
                  <legend className="text-[12px] font-semibold text-ink">
                    哪里需要改进？ <span className="font-normal text-ink-soft">（可多选）</span>
                  </legend>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {FEEDBACK_REASON_OPTIONS.map((reason) => {
                      const selected = reasons.includes(reason.value);
                      return (
                        <label
                          key={reason.value}
                          className={clsx(
                            "flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-[12px] transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-200",
                            selected
                              ? "border-brand-300 bg-brand-50 text-brand-800"
                              : "border-line bg-surface text-ink-muted hover:border-line-strong",
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={() => toggleReason(reason.value)}
                            className="sr-only"
                          />
                          <span
                            aria-hidden="true"
                            className={clsx(
                              "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                              selected ? "border-brand-700 bg-brand-700 text-white" : "border-line-strong",
                            )}
                          >
                            {selected && <Check className="h-3 w-3" />}
                          </span>
                          {reason.label}
                        </label>
                      );
                    })}
                  </div>
                </fieldset>

                <div>
                  <div className="flex items-baseline justify-between gap-3">
                    <label htmlFor="feedback-comment" className="text-[12px] font-semibold text-ink">
                      补充说明 <span className="font-normal text-ink-soft">（可选）</span>
                    </label>
                    <span className="text-[10px] tabular-nums text-ink-soft">{comment.length}/500</span>
                  </div>
                  <textarea
                    id="feedback-comment"
                    value={comment}
                    onChange={(event) => setComment(event.target.value)}
                    maxLength={500}
                    rows={3}
                    placeholder="例如：第二天步行太多，希望换一个室内景点。"
                    className="field mt-2 resize-none py-2.5 leading-6"
                  />
                </div>
              </>
            )}

            {saveError && (
              <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11.5px] leading-5 text-rose-700">
                {saveError}
              </p>
            )}
          </div>

          <footer className="flex gap-2 border-t border-line bg-paper/55 px-5 py-3 sm:px-6">
            <button
              type="submit"
              onClick={() => {
                submitIntent.current = "save";
              }}
              disabled={saving || loading || rating < 1}
              className={clsx("btn btn-secondary min-h-[44px]", allowOptimize ? "flex-1" : "w-full")}
            >
              仅保存
            </button>
            {allowOptimize && (
              <button
                type="submit"
                onClick={() => {
                  submitIntent.current = "optimize";
                }}
                disabled={saving || loading || rating < 1}
                className="btn btn-primary min-h-[44px] flex-[1.5]"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {saving ? "正在提交" : "保存并优化"}
              </button>
            )}
          </footer>
        </form>
      </div>
    </div>
  );
}
