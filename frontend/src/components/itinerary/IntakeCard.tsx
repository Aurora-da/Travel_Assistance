import { useEffect, useState } from "react";
import { CalendarDays, ChevronDown, Compass, Sparkles, Users, Wallet } from "lucide-react";
import type { BudgetLevel, Pace, TripIntake } from "../../types";
import { BUDGET_LABEL, PACE_LABEL } from "../../lib/format";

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

const labelClass = "block text-[11px] font-medium text-ink-muted";

/** 下拉选择框右侧的箭头图标。 */
function SelectChevron() {
  return (
    <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-soft" />
  );
}

/** 行程需求录入卡片，收集目的地、日期、人数和偏好。 */
export function IntakeCard({ intake, missingFields, maxDays, busy, onChange, onSave, onGenerate }: Props) {
  const [interestText, setInterestText] = useState(intake.interests.join("、"));

  useEffect(() => {
    setInterestText(intake.interests.join("、"));
  }, [intake.interests]);

  const ready = Boolean(intake.destination && intake.start_date);

  return (
    <section className="px-4 py-3 sm:px-5 sm:py-4" aria-label="旅行信息">
      <div className="mb-2 hidden flex-wrap items-center justify-between gap-2 sm:mb-3 sm:flex">
        <h2 className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
          <Compass className="h-3.5 w-3.5 text-brand-700" />
          旅行信息
        </h2>
        {missingFields.length > 0 ? (
          <span className="rounded-full bg-amber-50 px-2 py-1 text-[10px] font-medium text-amber-700">
            还缺：{missingFields.map((field) => FIELD_LABEL[field] ?? field).join("、")}
          </span>
        ) : (
          <span className="rounded-full bg-brand-50 px-2 py-1 text-[10px] font-medium text-brand-700">信息完整</span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-2 sm:gap-y-3">
        <label className={`${labelClass} min-w-0`}>
          目的地
          <input
            aria-label="目的地"
            className="field mt-1 h-11 min-w-0 bg-surface sm:h-10"
            placeholder="还没想好？在对话里问我"
            value={intake.destination ?? ""}
            onChange={(event) => onChange({ destination: event.target.value || null })}
          />
        </label>
        <label className={`${labelClass} min-w-0`}>
          出发地
          <input
            aria-label="出发地"
            className="field mt-1 h-11 min-w-0 bg-surface sm:h-10"
            placeholder="例如：上海"
            value={intake.departure_city ?? ""}
            onChange={(event) => onChange({ departure_city: event.target.value || null })}
          />
        </label>

        <label className={`${labelClass} col-span-2 min-w-0`}>
          <span className="flex items-center gap-1">
            <CalendarDays className="h-3 w-3" /> 出发日期
          </span>
          <input
            aria-label="出发日期"
            type="date"
            className="field mt-1 h-11 min-w-0 bg-surface sm:h-10"
            value={intake.start_date ?? ""}
            onChange={(event) => onChange({ start_date: event.target.value || null })}
          />
        </label>

        <label className={`${labelClass} min-w-0`}>
          天数
          <span className="relative mt-1 block">
            <select
              aria-label="天数"
              className="field h-11 appearance-none bg-surface pr-8 sm:h-10"
              value={intake.days}
              onChange={(event) => onChange({ days: Number(event.target.value) })}
            >
              {Array.from({ length: Math.max(1, maxDays - 1) }, (_, index) => index + 2).map((day) => (
                <option key={day} value={day}>
                  {day} 天
                </option>
              ))}
            </select>
            <SelectChevron />
          </span>
        </label>
        <label className={`${labelClass} min-w-0`}>
          <span className="flex items-center gap-1">
            <Users className="h-3 w-3" /> 人数
          </span>
          <span className="relative mt-1 block">
            <select
              aria-label="人数"
              className="field h-11 appearance-none bg-surface pr-8 sm:h-10"
              value={intake.travelers}
              onChange={(event) => onChange({ travelers: Number(event.target.value) })}
            >
              {[1, 2, 3, 4, 5, 6].map((count) => (
                <option key={count} value={count}>
                  {count} 人
                </option>
              ))}
            </select>
            <SelectChevron />
          </span>
        </label>

        <label className={`${labelClass} min-w-0`}>
          <span className="flex items-center gap-1">
            <Wallet className="h-3 w-3" /> 预算档位
          </span>
          <span className="relative mt-1 block">
            <select
              aria-label="预算档位"
              className="field h-11 appearance-none bg-surface pr-8 sm:h-10"
              value={intake.budget_level}
              onChange={(event) => onChange({ budget_level: event.target.value as BudgetLevel })}
            >
              {(Object.keys(BUDGET_LABEL) as BudgetLevel[]).map((level) => (
                <option key={level} value={level}>
                  {BUDGET_LABEL[level]}
                </option>
              ))}
            </select>
            <SelectChevron />
          </span>
        </label>
        <label className={`${labelClass} min-w-0`}>
          节奏
          <span className="relative mt-1 block">
            <select
              aria-label="节奏"
              className="field h-11 appearance-none bg-surface pr-8 sm:h-10"
              value={intake.pace}
              onChange={(event) => onChange({ pace: event.target.value as Pace })}
            >
              {(Object.keys(PACE_LABEL) as Pace[]).map((pace) => (
                <option key={pace} value={pace}>
                  {PACE_LABEL[pace]}
                </option>
              ))}
            </select>
            <SelectChevron />
          </span>
        </label>

        <label className={`${labelClass} col-span-2`}>
          兴趣（用顿号或逗号分隔）
          <input
            aria-label="兴趣"
            className="field mt-1 h-11 bg-surface sm:h-10"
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

      <div className="mt-3 flex gap-2 sm:mt-4">
        <button
          type="button"
          onClick={onGenerate}
          disabled={busy || !ready}
          className="btn btn-primary h-11 flex-1 px-3"
        >
          <Sparkles className="h-4 w-4" />
          {busy ? "正在规划..." : "生成行程"}
        </button>
        <button
          type="button"
          onClick={onSave}
          disabled={busy}
          className="btn btn-secondary h-11 shrink-0 px-3"
        >
          仅更新信息
        </button>
      </div>
      <p className="mt-2 hidden text-[10px] leading-relaxed text-ink-soft sm:block">默认：舒适预算 · 适中节奏 · 2 人 · 人民币</p>
    </section>
  );
}

