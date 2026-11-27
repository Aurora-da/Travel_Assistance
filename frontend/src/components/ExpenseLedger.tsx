import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Receipt, Trash2 } from "lucide-react";
import clsx from "clsx";
import type {
  ExpenseCategory,
  ItineraryPlan,
  TripExpense,
  TripExpenseSummary,
} from "../types";
import { addTripExpense, deleteTripExpense, getTripExpenses } from "../api";
import { formatMoney, shortDate } from "../lib/format";

const CATEGORY_OPTIONS: Array<{ value: ExpenseCategory; label: string }> = [
  { value: "transport", label: "交通" },
  { value: "food", label: "餐饮" },
  { value: "tickets", label: "门票" },
  { value: "lodging", label: "住宿" },
  { value: "other", label: "其他" },
];

const CATEGORY_LABEL = Object.fromEntries(
  CATEGORY_OPTIONS.map((option) => [option.value, option.label]),
) as Record<ExpenseCategory, string>;

function summaryCopy(summary: TripExpenseSummary | undefined) {
  if (!summary) return "正在读取记账…";
  if (summary.estimated_total <= 0) {
    return `已记 ${formatMoney(summary.actual_total)}`;
  }
  if (summary.remaining < 0) {
    return `已超预算 ${formatMoney(Math.abs(summary.remaining))}`;
  }
  return `还剩 ${formatMoney(summary.remaining)}`;
}

export function ExpenseLedger({ tripId, plan }: { tripId: string; plan: ItineraryPlan }) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["trip-expenses", tripId],
    queryFn: () => getTripExpenses(tripId),
    retry: 0,
  });

  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState<ExpenseCategory>("food");
  const [dayIndex, setDayIndex] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const summary = query.data?.summary;
  const actual = summary?.actual_total ?? 0;
  const estimated = summary?.estimated_total ?? plan.budget.total;
  const ratio = estimated > 0 ? Math.min(100, Math.round((actual / estimated) * 100)) : 0;
  const overBudget = estimated > 0 && actual > estimated;
  const amountValue = Number(amount);
  const canSubmit = !busy && title.trim().length > 0 && Number.isFinite(amountValue) && amountValue > 0;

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
    } catch (err) {
      setError(err instanceof Error ? err.message : "记账失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(expense: TripExpense) {
    setError(null);
    try {
      await deleteTripExpense(tripId, expense.id);
      await queryClient.invalidateQueries({ queryKey: ["trip-expenses", tripId] });
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除失败，请重试");
    }
  }

  return (
    <section className="card mt-4 p-4" aria-label="花费记账">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink">
            <Receipt className="h-3.5 w-3.5 text-brand-600" /> 花费记账
          </h3>
          <p className="mt-1 text-[11px] leading-relaxed text-ink-soft">
            记下实际花费，和行程估算对照；不填写日期也可以记。
          </p>
        </div>
        <div className="text-right">
          <p className="text-[10px] uppercase tracking-eyebrow text-ink-soft">实际 / 估算</p>
          <p className="mt-0.5 font-display text-[19px] tabular-nums leading-none text-ink">
            {formatMoney(actual)}
            <span className="ml-1 text-[11px] font-normal text-ink-soft">
              / {formatMoney(estimated)}
            </span>
          </p>
          <p
            className={clsx(
              "mt-1 text-[10.5px]",
              overBudget ? "text-rose-600" : "text-ink-muted",
            )}
          >
            {summaryCopy(summary)}
          </p>
        </div>
      </div>

      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-paper">
        <div
          className={clsx(
            "h-full rounded-full transition-all",
            overBudget ? "bg-rose-500" : "bg-brand-600",
          )}
          style={{ width: `${ratio}%` }}
        />
      </div>

      {summary && summary.per_category.length > 0 && (
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-5">
          {summary.per_category.map((row) => (
            <div key={row.category} className="text-[10.5px]">
              <dt className="text-ink-soft">{CATEGORY_LABEL[row.category]}</dt>
              <dd
                className={clsx(
                  "font-medium tabular-nums",
                  row.actual > row.estimated && row.estimated > 0
                    ? "text-rose-600"
                    : "text-ink",
                )}
              >
                {formatMoney(row.actual)}
              </dd>
            </div>
          ))}
        </dl>
      )}

      <form onSubmit={(event) => void handleSubmit(event)} className="mt-3 space-y-2">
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
            {CATEGORY_OPTIONS.map((option) => (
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
            记一笔
          </button>
        </div>
        {error && <p className="text-[11px] text-rose-600">{error}</p>}
        {query.isError && !error && (
          <p className="text-[11px] text-rose-600">记账数据加载失败，请刷新后重试。</p>
        )}
      </form>

      {query.data && query.data.items.length > 0 && (
        <ul className="mt-3 max-h-64 space-y-1.5 overflow-y-auto pr-1">
          {[...query.data.items].reverse().map((expense) => (
            <li
              key={expense.id}
              className="flex items-center gap-2 rounded-lg border border-line bg-paper/60 px-2.5 py-1.5"
            >
              <span className="rounded bg-surface px-1.5 py-0.5 text-[9.5px] text-ink-muted">
                {CATEGORY_LABEL[expense.category]}
              </span>
              <span className="min-w-0 flex-1 truncate text-[11.5px] text-ink">
                {expense.title}
                {expense.day_index ? (
                  <span className="ml-1.5 text-[10px] text-ink-soft">D{expense.day_index}</span>
                ) : null}
              </span>
              <span className="shrink-0 text-[11.5px] font-medium tabular-nums text-ink">
                {formatMoney(expense.amount)}
              </span>
              <button
                type="button"
                aria-label={`删除 ${expense.title}`}
                onClick={() => void handleDelete(expense)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-ink-soft transition hover:bg-surface hover:text-rose-600"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
