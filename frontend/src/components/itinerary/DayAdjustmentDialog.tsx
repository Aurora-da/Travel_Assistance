import { useEffect, useState } from "react";
import clsx from "clsx";
import { ArrowLeft, Check, Clock, CloudSun, Coffee, Loader2, MapPin } from "lucide-react";
import type { DayAdjustmentPreview, DayAdjustReason } from "../../types";
import { DayDetailDialog } from "./DayDetailDialog";

const REASONS: Array<{
  value: DayAdjustReason;
  label: string;
  description: string;
  icon: typeof Clock;
}> = [
  { value: "late", label: "晚到了", description: "顺延或压缩今天的安排", icon: Clock },
  { value: "weather", label: "天气变化", description: "换成更合适的室内地点", icon: CloudSun },
  { value: "rest", label: "想休息", description: "减少今天的行程强度", icon: Coffee },
  { value: "swap", label: "临时换地点", description: "替换景点或调整顺序", icon: MapPin },
];

interface Props {
  open: boolean;
  dayIndex: number;
  dayLabel: string;
  onClose: () => void;
  onPreview: (
    dayIndex: number,
    reason: DayAdjustReason,
    note: string,
  ) => Promise<DayAdjustmentPreview>;
  onApply: (preview: DayAdjustmentPreview) => Promise<void>;
}

/** 单日调整弹窗，按原因预览并应用调整结果。 */
export function DayAdjustmentDialog({
  open,
  dayIndex,
  dayLabel,
  onClose,
  onPreview,
  onApply,
}: Props) {
  const [reason, setReason] = useState<DayAdjustReason>("late");
  const [note, setNote] = useState("");
  const [preview, setPreview] = useState<DayAdjustmentPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setReason("late");
    setNote("");
    setPreview(null);
    setLoading(false);
    setError(null);
  }, [open]);

  /** 关闭弹窗并清理临时状态。 */
  function close() {
    if (loading) return;
    onClose();
  }

  /** 请求后端预览单日调整效果。 */
  async function requestPreview() {
    setLoading(true);
    setError(null);
    try {
      setPreview(await onPreview(dayIndex, reason, note.trim()));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "调整方案生成失败，请重试");
    } finally {
      setLoading(false);
    }
  }

  /** 确认并应用当前预览的调整结果。 */
  async function confirmApply() {
    if (!preview) return;
    setLoading(true);
    setError(null);
    try {
      await onApply(preview);
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "调整保存失败，请重试");
    } finally {
      setLoading(false);
    }
  }

  return (
    <DayDetailDialog
      open={open}
      eyebrow={`今天 · D${dayIndex} · ${dayLabel}`}
      title="调整今天"
      onClose={close}
      widthClassName="max-w-2xl"
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-line bg-paper/60 px-3.5 py-3 text-[12px] leading-6 text-ink-muted">
          只调整今天尚未完成的部分。已完成、已跳过的项目和其他日期都会保持原样，确认前不会保存。
        </div>

        {!preview ? (
          <>
            <div>
              <p className="text-[12px] font-medium text-ink">现在遇到什么变化？</p>
              <div role="group" aria-label="调整原因" className="mt-2 grid gap-2 sm:grid-cols-2">
                {REASONS.map((option) => {
                  const Icon = option.icon;
                  const selected = reason === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setReason(option.value)}
                      className={clsx(
                        "flex min-h-[64px] items-start gap-3 rounded-xl border px-3 py-2.5 text-left transition",
                        selected
                          ? "border-brand-300 bg-brand-50 text-ink shadow-sm"
                          : "border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink",
                      )}
                    >
                      <span
                        className={clsx(
                          "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                          selected ? "bg-brand-100 text-brand-700" : "bg-paper text-ink-soft",
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[12.5px] font-medium">{option.label}</span>
                        <span className="mt-0.5 block text-[10.5px] leading-4 opacity-75">
                          {option.description}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="block text-[12px] font-medium text-ink">
              补充说明
              <textarea
                value={note}
                maxLength={200}
                onChange={(event) => setNote(event.target.value)}
                placeholder="例如：比预计晚到 40 分钟，想先吃午饭"
                className="mt-1.5 min-h-[84px] w-full resize-y rounded-xl border border-line bg-surface px-3 py-2 text-[12.5px] font-normal leading-6 text-ink outline-none transition placeholder:text-ink-soft focus:border-brand-300 focus:ring-2 focus:ring-brand-100"
              />
            </label>

            {error && (
              <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11.5px] text-rose-700">
                {error}
              </p>
            )}

            <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-3.5">
              <button
                type="button"
                onClick={close}
                disabled={loading}
                className="inline-flex min-h-[38px] items-center rounded-lg border border-line px-3 text-[11.5px] font-medium text-ink-muted transition hover:bg-paper disabled:opacity-50"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => void requestPreview()}
                disabled={loading}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-ink px-3.5 text-[11.5px] font-medium text-paper transition hover:bg-ink/90 disabled:opacity-50"
              >
                {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {loading ? "正在生成..." : "生成调整方案"}
              </button>
            </div>
          </>
        ) : (
          <>
            <section aria-label="调整方案预览" className="space-y-3">
              <div className="rounded-xl border border-brand-200 bg-brand-50/70 px-3.5 py-3">
                <p className="text-[10px] font-semibold tracking-eyebrow text-brand-700">调整预览</p>
                <p className="mt-1 text-[12.5px] leading-6 text-ink">{preview.message}</p>
              </div>

              <div>
                <p className="text-[12px] font-medium text-ink">将发生这些变化</p>
                <ul className="mt-2 space-y-1.5">
                  {preview.changes.map((change) => (
                    <li key={change} className="flex items-start gap-2 text-[12px] leading-5 text-ink-muted">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-moss-700" />
                      <span>{change}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {preview.warnings.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11.5px] leading-5 text-amber-900">
                  <p className="font-medium">需要留意</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4">
                    {preview.warnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            {error && (
              <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11.5px] text-rose-700">
                {error}
              </p>
            )}

            <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-3.5">
              <button
                type="button"
                onClick={() => {
                  setPreview(null);
                  setError(null);
                }}
                disabled={loading}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-line px-3 text-[11.5px] font-medium text-ink-muted transition hover:bg-paper disabled:opacity-50"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> 返回重选
              </button>
              <button
                type="button"
                onClick={close}
                disabled={loading}
                className="inline-flex min-h-[38px] items-center rounded-lg px-3 text-[11.5px] font-medium text-ink-muted transition hover:bg-paper disabled:opacity-50"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => void confirmApply()}
                disabled={loading}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-ink px-3.5 text-[11.5px] font-medium text-paper transition hover:bg-ink/90 disabled:opacity-50"
              >
                {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {loading ? "正在保存..." : "确认应用"}
              </button>
            </div>
          </>
        )}
      </div>
    </DayDetailDialog>
  );
}
