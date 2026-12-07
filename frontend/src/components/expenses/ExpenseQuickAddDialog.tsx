import { useEffect, useRef } from "react";
import { Receipt, X } from "lucide-react";
import type { ItemType, ItineraryPlan } from "../../types";
import { shortDate } from "../../lib/format";
import { ExpenseForm, categoryForItemType } from "./ExpenseForm";

export interface QuickExpenseTarget {
  title: string;
  type: ItemType;
  dayIndex: number;
}

interface Props {
  open: boolean;
  tripId: string;
  plan: ItineraryPlan;
  target: QuickExpenseTarget | null;
  onClose: () => void;
  onSaved?: () => void;
}

/** 快速记账弹窗，用于在行程执行页记录临时支出。 */
export function ExpenseQuickAddDialog({ open, tripId, plan, target, onClose, onSaved }: Props) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    /** 处理弹窗内的回车确认操作。 */
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  if (!open || !target) return null;

  const day = plan.days.find((current) => current.day_index === target.dayIndex);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-scrim/40 backdrop-blur-[2px] sm:items-center sm:p-4 print:hidden"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-expense-title"
        tabIndex={-1}
        className="animate-rise w-full max-w-lg overflow-y-auto rounded-t-2xl border border-line bg-surface shadow-pop outline-none sm:rounded-2xl"
      >
        <header className="flex items-start justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <p className="eyebrow flex items-center gap-1.5 text-clay-600">
              <Receipt className="h-3 w-3" /> 记一笔
            </p>
            <h2 id="quick-expense-title" className="mt-1.5 text-[16px] font-semibold leading-snug text-ink">
              {target.title}
            </h2>
            <p className="mt-1 text-[11px] text-ink-muted">
              {day ? `D${day.day_index} ${shortDate(day.date)} · ${day.theme}` : "补充实际花费"}
              ，金额先填，分类和日期都可以改。
            </p>
          </div>
          <button
            type="button"
            aria-label="关闭记账"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-ink-soft transition hover:bg-paper hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="px-5 py-4 sm:px-6">
          <ExpenseForm
            key={`${target.dayIndex}-${target.title}`}
            tripId={tripId}
            plan={plan}
            initialTitle={target.title.slice(0, 60)}
            initialCategory={categoryForItemType(target.type)}
            initialDayIndex={target.dayIndex}
            autoFocusAmount
            onSaved={() => {
              onSaved?.();
              onClose();
            }}
          />
        </div>
      </div>
    </div>
  );
}
