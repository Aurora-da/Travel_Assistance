import { useEffect, useState, type FormEvent } from "react";
import { CalendarDays, Copy, Loader2, X } from "lucide-react";

interface CopyTripDialogProps {
  open: boolean;
  tripTitle: string;
  defaultDate: string;
  busy: boolean;
  error?: string | null;
  eyebrow?: string;
  heading?: string;
  confirmLabel?: string;
  onClose: () => void;
  onConfirm: (startDate: string) => void;
}

/** 复制行程弹窗，允许选择新的出发日期。 */
export function CopyTripDialog({
  open,
  tripTitle,
  defaultDate,
  busy,
  error,
  eyebrow = "复用行程",
  heading = "复制行程",
  confirmLabel = "确认复制",
  onClose,
  onConfirm,
}: CopyTripDialogProps) {
  const [startDate, setStartDate] = useState(defaultDate);

  useEffect(() => {
    if (open) setStartDate(defaultDate);
  }, [open, defaultDate]);

  useEffect(() => {
    if (!open) return;
    /** 处理弹窗的键盘关闭操作。 */
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, busy, onClose]);

  if (!open) return null;

  /** 提交复制行程请求。 */
  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!busy && startDate) onConfirm(startDate);
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-scrim/40 backdrop-blur-[2px] sm:items-center sm:p-4 print:hidden"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="copy-trip-title"
        onSubmit={handleSubmit}
        className="animate-rise w-full max-w-md rounded-t-2xl border border-line bg-surface p-5 shadow-pop sm:rounded-2xl sm:p-6"
      >
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="eyebrow flex items-center gap-1.5 text-clay-600">
              <Copy className="h-3 w-3" /> {eyebrow}
            </p>
            <h2 id="copy-trip-title" className="mt-1 font-display text-[22px] tracking-tight text-ink">
              {heading}
            </h2>
            <p className="mt-1 truncate text-[12px] text-ink-muted">{tripTitle}</p>
          </div>
          <button
            type="button"
            aria-label="关闭复制行程"
            onClick={onClose}
            disabled={busy}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-soft transition hover:bg-paper hover:text-ink disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <label className="mt-5 block">
          <span className="flex items-center gap-1.5 text-[12px] font-medium text-ink">
            <CalendarDays className="h-3.5 w-3.5 text-brand-600" /> 新出发日期
          </span>
          <input
            type="date"
            value={startDate}
            onChange={(event) => setStartDate(event.target.value)}
            disabled={busy}
            required
            className="mt-2 min-h-[44px] w-full rounded-xl border border-line bg-paper/60 px-3 text-[14px] text-ink outline-none transition focus:border-brand-300 focus:bg-surface focus:ring-4 focus:ring-brand-100 disabled:opacity-60"
          />
        </label>

        <p className="mt-3 rounded-xl border border-line bg-paper/60 px-3 py-2.5 text-[11.5px] leading-5 text-ink-muted">
          每日安排会按新日期整体平移，项目和时间保持不变；原行程的天气信息会清空，临近出发时再查询。
        </p>

        {error && (
          <p role="alert" className="mt-3 rounded-lg bg-clay-50 px-3 py-2 text-[12px] text-clay-700">
            {error}
          </p>
        )}

        <footer className="mt-5 flex gap-2">
          <button type="button" onClick={onClose} disabled={busy} className="btn btn-quiet min-h-[44px] flex-1">
            取消
          </button>
          <button type="submit" disabled={busy || !startDate} className="btn btn-primary min-h-[44px] flex-1">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Copy className="h-4 w-4" />}
            {confirmLabel}
          </button>
        </footer>
      </form>
    </div>
  );
}

