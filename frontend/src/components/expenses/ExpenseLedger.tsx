import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Receipt, Trash2 } from "lucide-react";
import clsx from "clsx";
import type { ItineraryPlan, TripExpense, TripExpenseSummary } from "../../types";
import { deleteTripExpense, getTripExpenses } from "../../api/client";
import { formatMoney } from "../../lib/format";
import { EXPENSE_CATEGORY_LABEL, ExpenseForm } from "./ExpenseForm";

/** 生成支出汇总的说明文本。 */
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

/** 行程记账面板，展示汇总、明细并支持删除。 */
export function ExpenseLedger({ tripId, plan }: { tripId: string; plan: ItineraryPlan }) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["trip-expenses", tripId],
    queryFn: () => getTripExpenses(tripId),
    retry: 0,
  });

  const [error, setError] = useState<string | null>(null);

  const summary = query.data?.summary;
  const actual = summary?.actual_total ?? 0;
  const estimated = summary?.estimated_total ?? plan.budget.total;
  const ratio = estimated > 0 ? Math.min(100, Math.round((actual / estimated) * 100)) : 0;
  const overBudget = estimated > 0 && actual > estimated;

  /** 删除一笔支出记录。 */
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
            记下实际花费，和行程估算对照；执行页每个行程项也能一键记一笔。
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
              <dt className="text-ink-soft">{EXPENSE_CATEGORY_LABEL[row.category]}</dt>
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

      <div className="mt-3">
        <ExpenseForm tripId={tripId} plan={plan} />
      </div>
      {error && <p className="mt-1 text-[11px] text-rose-600">{error}</p>}
      {query.isError && !error && (
        <p className="mt-1 text-[11px] text-rose-600">记账数据加载失败，请刷新后重试。</p>
      )}

      {query.data && query.data.items.length > 0 && (
        <ul className="mt-3 max-h-64 space-y-1.5 overflow-y-auto pr-1">
          {[...query.data.items].reverse().map((expense) => (
            <li
              key={expense.id}
              className="flex items-center gap-2 rounded-lg border border-line bg-paper/60 px-2.5 py-1.5"
            >
              <span className="rounded bg-surface px-1.5 py-0.5 text-[9.5px] text-ink-muted">
                {EXPENSE_CATEGORY_LABEL[expense.category]}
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
