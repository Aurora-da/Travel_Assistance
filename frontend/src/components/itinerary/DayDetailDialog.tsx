import { useEffect, useId, type ReactNode } from "react";
import { X } from "lucide-react";
import clsx from "clsx";

interface DayDetailDialogProps {
  open: boolean;
  eyebrow: string;
  title: string;
  onClose: () => void;
  widthClassName?: string;
  children: ReactNode;
}

/** A light-weight informational dialog used by the day toolbar buttons. */
export function DayDetailDialog({
  open,
  eyebrow,
  title,
  onClose,
  widthClassName = "max-w-lg",
  children,
}: DayDetailDialogProps) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-scrim/40 backdrop-blur-[2px] sm:items-center sm:p-4 print:hidden"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={clsx(
          "animate-rise flex max-h-[min(86dvh,780px)] w-full flex-col rounded-t-2xl border border-line bg-surface shadow-pop sm:rounded-2xl",
          widthClassName,
        )}
      >
        <header className="flex items-start justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <p className="eyebrow text-clay-600">{eyebrow}</p>
            <h2 id={titleId} className="mt-0.5 font-display text-[19px] tracking-tight text-ink">
              {title}
            </h2>
          </div>
          <button
            type="button"
            aria-label="关闭"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-soft transition hover:bg-paper hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">{children}</div>
      </div>
    </div>
  );
}
