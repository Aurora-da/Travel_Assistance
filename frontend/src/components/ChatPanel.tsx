import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  MapPin,
  RefreshCw,
  Sparkles,
  UserRound,
} from "lucide-react";
import type { Message, Trip, TripIntake } from "../types";
import type { ChatState } from "../lib/sse";
import { BUDGET_LABEL, PACE_LABEL, dateRange, shortDate } from "../lib/format";
import { IntakeCard } from "./IntakeCard";

interface Props {
  trip: Trip;
  intake: TripIntake;
  missingFields: string[];
  maxDays: number;
  messages: Message[];
  chatState: ChatState;
  busy: boolean;
  error: string | null;
  onSend: (text: string) => void;
  onIntakeChange: (patch: Partial<TripIntake>) => void;
  onSave: () => void;
  onGenerate: () => void;
}

function Suggestions({ intake, hasItinerary, busy, onSend }: {
  intake: TripIntake;
  hasItinerary: boolean;
  busy: boolean;
  onSend: (text: string) => void;
}) {
  const suggestions = useMemo(() => {
    if (!intake.destination) return ["还没想好去哪，帮我推荐三个目的地", "我打算下个月出发，预算舒适"];
    if (!intake.start_date) return ["下周六出发，玩 3 天", "帮我看看什么季节去最合适"];
    if (!hasItinerary) return ["按这些信息生成行程", "预算控制在人均 3000 元内"];
    return ["第二天太赶了，帮我轻松一点", "换一个室内景点", "推荐当地必吃美食"];
  }, [hasItinerary, intake.destination, intake.start_date]);

  return (
    <div className="flex gap-2 overflow-x-auto pb-1">
      {suggestions.map((suggestion) => (
        <button
          key={suggestion}
          type="button"
          disabled={busy}
          onClick={() => onSend(suggestion)}
          className="shrink-0 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600 transition hover:border-brand-300 hover:text-brand-700 disabled:opacity-50"
        >
          {suggestion}
        </button>
      ))}
    </div>
  );
}

function MessageBubble({ message }: { message: Message }) {
  const mine = message.role === "user";
  return (
    <div className={`flex gap-2.5 ${mine ? "flex-row-reverse" : ""}`}>
      <div
        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
          mine ? "bg-slate-200 text-slate-600" : "bg-brand-700 text-white"
        }`}
      >
        {mine ? <UserRound className="h-4 w-4" /> : <Sparkles className="h-3.5 w-3.5" />}
      </div>
      <div
        className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed ${
          mine
            ? "rounded-tr-sm bg-brand-700 text-white"
            : "rounded-tl-sm border border-slate-200 bg-white text-slate-700 shadow-sm"
        }`}
      >
        {message.content}
      </div>
    </div>
  );
}

export function ChatPanel({
  trip,
  intake,
  missingFields,
  maxDays,
  messages,
  chatState,
  busy,
  error,
  onSend,
  onIntakeChange,
  onSave,
  onGenerate,
}: Props) {
  const [text, setText] = useState("");
  const [showIntake, setShowIntake] = useState(!trip.itinerary);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = listRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages, chatState.streamingText, busy, error]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const value = text.trim();
    if (!value || busy) return;
    onSend(value);
    setText("");
  }

  const summary = [
    intake.destination || "目的地未定",
    intake.start_date ? dateRange(intake.start_date, intake.days) : "日期未定",
    `${intake.days} 天 · ${intake.travelers} 人`,
  ].join(" · ");

  return (
    <section className="flex h-full min-h-[540px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card" aria-label="对话助手">
      <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-700 text-white shadow-sm">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-sm font-semibold text-slate-900">随行旅行助手</h1>
            <p className="flex items-center gap-1.5 text-xs text-slate-400">
              <span className={`h-1.5 w-1.5 rounded-full ${busy ? "animate-pulse bg-amber-500" : "bg-emerald-500"}`} />
              {busy ? chatState.status || "正在思考..." : "在线 · 只推荐可核验的地点"}
            </p>
          </div>
        </div>
        <span className="hidden rounded-full bg-slate-50 px-2 py-1 text-[11px] text-slate-400 sm:inline">
          {PACE_LABEL[intake.pace]} · {BUDGET_LABEL[intake.budget_level]}
        </span>
      </header>

      <div className="border-b border-slate-100 bg-slate-50/70 px-3 py-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowIntake((value) => !value)}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-xl px-2 py-1.5 text-left transition hover:bg-white"
            aria-expanded={showIntake}
          >
            <MapPin className="h-4 w-4 shrink-0 text-brand-700" />
            <span className="truncate text-xs font-medium text-slate-600">{summary}</span>
            {missingFields.length > 0 && (
              <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-700">
                待补充
              </span>
            )}
            {showIntake ? (
              <ChevronUp className="ml-auto h-4 w-4 shrink-0 text-slate-400" />
            ) : (
              <ChevronDown className="ml-auto h-4 w-4 shrink-0 text-slate-400" />
            )}
          </button>
        </div>
        {showIntake && (
          <div className="mt-2 animate-rise">
            <IntakeCard
              intake={intake}
              missingFields={missingFields}
              maxDays={maxDays}
              busy={busy}
              onChange={onIntakeChange}
              onSave={onSave}
              onGenerate={onGenerate}
            />
          </div>
        )}
      </div>

      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto bg-slate-50/50 px-3.5 py-4">
        {messages.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-4 text-sm leading-relaxed text-slate-500">
            告诉我你想去哪、什么时候出发，或者直接说“还没想好去哪”，我会先给你 3 个目的地方向。
          </div>
        )}
        {messages.map((message) => (
          <MessageBubble key={message.id} message={message} />
        ))}

        {busy && (
          <div className="flex gap-2.5">
            <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-700 text-white">
              <Sparkles className="h-3.5 w-3.5" />
            </div>
            <div className="max-w-[85%] rounded-2xl rounded-tl-sm border border-slate-200 bg-white px-3.5 py-3 text-[13px] leading-relaxed text-slate-700 shadow-sm">
              {chatState.streamingText ? (
                <span className="whitespace-pre-wrap">{chatState.streamingText}</span>
              ) : (
                <span className="flex items-center gap-2 text-slate-500">
                  <span className="flex gap-1">
                    <span className="typing-dot h-1.5 w-1.5 rounded-full bg-brand-600" />
                    <span className="typing-dot h-1.5 w-1.5 rounded-full bg-brand-600" />
                    <span className="typing-dot h-1.5 w-1.5 rounded-full bg-brand-600" />
                  </span>
                  {chatState.status || "正在检索与规划..."}
                </span>
              )}
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs leading-relaxed text-rose-700">
            {error}
          </div>
        )}
      </div>

      <div className="border-t border-slate-100 bg-white p-3">
        <Suggestions intake={intake} hasItinerary={Boolean(trip.itinerary)} busy={busy} onSend={onSend} />
        <form onSubmit={submit} className="mt-2 flex items-end gap-2">
          <div className="relative flex-1">
            <textarea
              aria-label="对话输入"
              rows={2}
              value={text}
              disabled={busy}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  submit(event);
                }
              }}
              placeholder="比如：第二天太赶了，帮我轻松一点"
              className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 pr-3 text-[13px] leading-relaxed text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-brand-500 focus:bg-white focus:ring-2 focus:ring-brand-100 disabled:opacity-60"
            />
          </div>
          <button
            type="submit"
            disabled={busy || !text.trim()}
            aria-label="发送"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-700 text-white transition hover:bg-brand-800 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {busy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
          </button>
        </form>
        <p className="mt-1.5 flex items-center gap-1 text-[10px] text-slate-400">
          <CalendarDays className="h-3 w-3" />
          日期以 Asia/Shanghai 时区为准，外部实时信息仅供出行参考。
        </p>
      </div>
    </section>
  );
}
