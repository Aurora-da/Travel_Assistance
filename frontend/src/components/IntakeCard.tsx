import { useEffect, useState } from "react";
import { CalendarDays, Compass, Sparkles, Users, Wallet } from "lucide-react";
import type { BudgetLevel, Pace, TripIntake } from "../types";
import { BUDGET_LABEL, PACE_LABEL } from "../lib/format";

interface Props {
  intake: TripIntake;
  missingFields: string[];
  maxDays: number;
  busy: boolean;
  onChange: (patch: Partial<TripIntake>) => void;
  onSave: () => void;
  onGenerate: () => void;
}

const FIELD_LABEL: Record<string, string> = {
  destination: "目的地",
  start_date: "出发日期",
  days: "行程天数",
};

export function IntakeCard({ intake, missingFields, maxDays, busy, onChange, onSave, onGenerate }: Props) {
  const [interestText, setInterestText] = useState(intake.interests.join("、"));

  useEffect(() => {
    setInterestText(intake.interests.join("、"));
  }, [intake.interests]);

  const ready = Boolean(intake.destination && intake.start_date);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card sm:p-5" aria-label="旅行信息">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <Compass className="h-4 w-4 text-brand-700" />
          旅行信息
        </h2>
        {missingFields.length > 0 ? (
          <span className="rounded-full bg-amber-50 px-2 py-1 text-xs text-amber-700">
            还缺：{missingFields.map((field) => FIELD_LABEL[field] ?? field).join("、")}
          </span>
        ) : (
          <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs text-emerald-700">信息完整</span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="col-span-2 text-xs text-slate-500 sm:col-span-1">
          目的地
          <input
            aria-label="目的地"
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
            placeholder="还没想好？在对话里问我"
            value={intake.destination ?? ""}
            onChange={(event) => onChange({ destination: event.target.value || null })}
          />
        </label>
        <label className="col-span-2 text-xs text-slate-500 sm:col-span-1">
          出发地
          <input
            aria-label="出发地"
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
            placeholder="例如：上海"
            value={intake.departure_city ?? ""}
            onChange={(event) => onChange({ departure_city: event.target.value || null })}
          />
        </label>
        <label className="col-span-2 text-xs text-slate-500 sm:col-span-1">
          <span className="flex items-center gap-1">
            <CalendarDays className="h-3.5 w-3.5" /> 出发日期
          </span>
          <input
            aria-label="出发日期"
            type="date"
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
            value={intake.start_date ?? ""}
            onChange={(event) => onChange({ start_date: event.target.value || null })}
          />
        </label>
        <label className="col-span-1 text-xs text-slate-500">
          天数
          <select
            aria-label="天数"
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-500"
            value={intake.days}
            onChange={(event) => onChange({ days: Number(event.target.value) })}
          >
            {Array.from({ length: Math.max(1, maxDays - 1) }, (_, index) => index + 2).map((day) => (
              <option key={day} value={day}>
                {day} 天
              </option>
            ))}
          </select>
        </label>
        <label className="col-span-1 text-xs text-slate-500">
          <span className="flex items-center gap-1">
            <Users className="h-3.5 w-3.5" /> 人数
          </span>
          <select
            aria-label="人数"
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-500"
            value={intake.travelers}
            onChange={(event) => onChange({ travelers: Number(event.target.value) })}
          >
            {[1, 2, 3, 4, 5, 6].map((count) => (
              <option key={count} value={count}>
                {count} 人
              </option>
            ))}
          </select>
        </label>
        <label className="col-span-1 text-xs text-slate-500">
          <span className="flex items-center gap-1">
            <Wallet className="h-3.5 w-3.5" /> 预算档位
          </span>
          <select
            aria-label="预算档位"
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-500"
            value={intake.budget_level}
            onChange={(event) => onChange({ budget_level: event.target.value as BudgetLevel })}
          >
            {(Object.keys(BUDGET_LABEL) as BudgetLevel[]).map((level) => (
              <option key={level} value={level}>
                {BUDGET_LABEL[level]}
              </option>
            ))}
          </select>
        </label>
        <label className="col-span-1 text-xs text-slate-500">
          节奏
          <select
            aria-label="节奏"
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-500"
            value={intake.pace}
            onChange={(event) => onChange({ pace: event.target.value as Pace })}
          >
            {(Object.keys(PACE_LABEL) as Pace[]).map((pace) => (
              <option key={pace} value={pace}>
                {PACE_LABEL[pace]}
              </option>
            ))}
          </select>
        </label>
        <label className="col-span-2 text-xs text-slate-500">
          兴趣（用顿号或逗号分隔）
          <input
            aria-label="兴趣"
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-500"
            placeholder="美食、博物馆、亲子、自然"
            value={interestText}
            onChange={(event) => {
              const value = event.target.value;
              setInterestText(value);
              onChange({
                interests: value
                  .split(/[，,、\s]+/)
                  .map((item) => item.trim())
                  .filter(Boolean),
              });
            }}
          />
        </label>
      </div>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={onGenerate}
          disabled={busy || !ready}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-800 disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          <Sparkles className="h-4 w-4" />
          {busy ? "正在规划..." : "生成行程"}
        </button>
        <button
          type="button"
          onClick={onSave}
          disabled={busy}
          className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-600 transition hover:border-brand-300 hover:text-brand-700 disabled:opacity-50"
        >
          仅更新信息
        </button>
      </div>
      <p className="mt-2 text-xs text-slate-400">默认：舒适预算 · 适中节奏 · 2 人 · 人民币</p>
    </section>
  );
}
