import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus } from "lucide-react";
import type { ExpenseCategory, ItemType, ItineraryPlan } from "../../types";
import { addTripExpense } from "../../api/client";
import { shortDate } from "../../lib/format";

export const EXPENSE_CATEGORY_OPTIONS: Array<{ value: ExpenseCategory; label: string }> = [
  { value: "transport", label: "交通" },
  { value: "food", label: "餐饮" },
  { value: "tickets", label: "门票" },
  { value: "lodging", label: "住宿" },
  { value: "other", label: "其他" },
];

export const EXPENSE_CATEGORY_LABEL = Object.fromEntries(
  EXPENSE_CATEGORY_OPTIONS.map((option) => [option.value, option.label]),
) as Record<ExpenseCategory, string>;

/** 根据行程项类型推断记账分类。 */
export function categoryForItemType(type?: ItemType | null): ExpenseCategory {
  if (type === "meal") return "food";
  if (type === "transit") return "transport";
  if (type === "attraction") return "tickets";
  if (type === "hotel_area") return "lodging";
  return "other";
}

interface Props {
  tripId: string;
  plan: ItineraryPlan;
  initialTitle?: string;
  initialCategory?: ExpenseCategory;
  initialDayIndex?: number | null;
  autoFocusAmount?: boolean;
  submitLabel?: string;
  onSaved?: () => void | Promise<void>;
}

/** 新增行程支出的表单。 */
export function ExpenseForm({
  tripId,
  plan,
  initialTitle = "",
  initialCategory = "food",
  initialDayIndex = null,
  autoFocusAmount = false,
  submitLabel = "记一笔",
  onSaved,
}: Props) {
  const queryClient = useQueryClient();
  const amountRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState(initialTitle);
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState<ExpenseCategory>(initialCategory);
  const [dayIndex, setDayIndex] = useState<string>(
    initialDayIndex ? String(initialDayIndex) : "",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (autoFocusAmount) amountRef.current?.focus();
  }, [autoFocusAmount]);

  const amountValue = Number(amount);
  const canSubmit =
    !busy && title.trim().length > 0 && Number.isFinite(amountValue) && amountValue > 0;

  /** 校验并提交支出表单。 */
  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      await addTripExpense(tripId, {
        title: title.trim(),
        amount: Math.round(amountValue),
        category,
        day_index: dayIndex ? Number(dayIndex) : null,
      });
      setTitle("");
      setAmount("");
      await queryClient.invalidateQueries({ queryKey: ["trip-expenses", tripId] });
      await onSaved?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "记账失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="space-y-2">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1fr)_96px_104px_104px_auto]">
        <input
          aria-label="花费名称"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="例如：宽窄巷子小吃"
          maxLength={60}
          className="field col-span-2 min-h-[38px] text-[12px] sm:col-span-1"
        />
        <input
          ref={amountRef}
          aria-label="金额"
          type="number"
          inputMode="numeric"
          min={1}
          max={1000000}
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          placeholder="金额"
          className="field min-h-[38px] text-[12px]"
        />
        <select
          aria-label="花费分类"
          value={category}
          onChange={(event) => setCategory(event.target.value as ExpenseCategory)}
          className="field min-h-[38px] text-[12px]"
        >
          {EXPENSE_CATEGORY_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <select
          aria-label="花费日期"
          value={dayIndex}
          onChange={(event) => setDayIndex(event.target.value)}
          className="field min-h-[38px] text-[12px]"
        >
          <option value="">不指定日期</option>
          {plan.days.map((day) => (
            <option key={day.day_index} value={day.day_index}>
              D{day.day_index} {shortDate(day.date)}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={!canSubmit}
          className="btn btn-primary min-h-[38px] px-3 text-[12px]"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
          {submitLabel}
        </button>
      </div>
      {error && <p className="text-[11px] text-rose-600">{error}</p>}
    </form>
  );
}
