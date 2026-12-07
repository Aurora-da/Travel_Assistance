import { useEffect, useId } from "react";
import { AlertTriangle, Loader2, X } from "lucide-react";
import clsx from "clsx";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  busy?: boolean;
  tone?: "default" | "danger";
  onConfirm: () => void;
  onClose: () => void;
}

/** 通用二次确认弹窗，用于删除等不可逆操作。 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "确认",
  cancelLabel = "取消",
  busy = false,
  tone = "default",
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    if (!open) return;
    /** 按下 Escape 时取消确认。 */
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, busy, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-scrim/40 backdrop-blur-[2px] sm:items-center sm:p-4 print:hidden"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="animate-rise w-full max-w-md rounded-t-2xl border border-line bg-surface p-5 shadow-pop sm:rounded-2xl sm:p-6"
      >
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p
              className={clsx(
                "eyebrow flex items-center gap-1.5",
                tone === "danger" ? "text-rose-700" : "text-clay-600",
              )}
            >
              {tone === "danger" && <AlertTriangle className="h-3 w-3" />}
              {tone === "danger" ? "请确认" : "下一步"}
            </p>
            <h2 id={titleId} className="mt-1 font-display text-[22px] tracking-tight text-ink">
              {title}
            </h2>
          </div>
          <button
            type="button"
            aria-label="关闭确认弹窗"
            onClick={onClose}
            disabled={busy}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-soft transition hover:bg-paper hover:text-ink disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <p id={descriptionId} className="mt-3 text-[13px] leading-6 text-ink-muted">
          {description}
        </p>

        <footer className="mt-6 flex gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="btn btn-quiet min-h-[44px] flex-1"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={clsx(
              "btn min-h-[44px] flex-1",
              tone === "danger" ? "bg-rose-700 text-white hover:bg-rose-800" : "btn-primary",
            )}
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {confirmLabel}
          </button>
        </footer>
      </div>
    </div>
  );
}
