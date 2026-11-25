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
import { BUDGET_LABEL, PACE_LABEL, dateRange } from "../lib/format";
import { IntakeCard } from "./IntakeCard";
import { MarkdownMessage } from "./MarkdownMessage";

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
    <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
      {suggestions.map((suggestion) => (
        <button
          key={suggestion}
          type="button"
          disabled={busy}
          onClick={() => onSend(suggestion)}
          className="min-h-[44px] shrink-0 rounded-full border border-line bg-surface px-3.5 text-[12px] text-ink-muted transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800 disabled:opacity-50 lg:min-h-[34px]"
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
        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
          mine ? "bg-paper text-ink-soft" : "bg-brand-50 text-brand-700"
        }`}
      >
        {mine ? <UserRound className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
      </div>
      <div
        className={`max-w-[86%] rounded-xl px-3.5 py-2.5 text-[13.5px] leading-6 ${
          mine
            ? "whitespace-pre-wrap rounded-tr-sm bg-brand-700 text-white"
            : "rounded-tl-sm bg-paper/80 text-ink/90"
        }`}
      >
        {mine ? message.content : <MarkdownMessage content={message.content} />}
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
  const hadItinerary = useRef(Boolean(trip.itinerary));

  // The form lives above the scroll area, so following new output is always safe.
  useEffect(() => {
    const node = listRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages, chatState.streamingText, busy, error]);

  // Once the first itinerary arrives, give the conversation the extra space.
  useEffect(() => {
    if (trip.itinerary && !hadItinerary.current) setShowIntake(false);
    hadItinerary.current = Boolean(trip.itinerary);
  }, [trip.itinerary]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const value = text.trim();
    if (!value || busy) return;
    onSend(value);
    setText("");
  }

  const briefLine = [
    intake.start_date ? dateRange(intake.start_date, intake.days) : "日期未定",
    `${intake.days} 天`,
    `${intake.travelers} 人`,
  ].join(" · ");

  return (
    <section className="flex h-full min-h-0 w-full flex-col bg-surface" aria-label="对话助手">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
            <Sparkles className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-[14px] font-semibold tracking-tight text-ink">随行行程助手</h1>
            <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-ink-soft">
              <span className={`h-1.5 w-1.5 rounded-full ${busy ? "animate-pulse bg-amber-500" : "bg-brand-500"}`} />
              <span className="truncate">
                {busy ? chatState.status || "正在思考..." : "在线 · 只推荐可核验的地点"}
              </span>
            </p>
          </div>
        </div>
        <span className="hidden shrink-0 rounded-full border border-line bg-paper/70 px-2.5 py-1 text-[11px] text-ink-muted sm:inline">
          {PACE_LABEL[intake.pace]} · {BUDGET_LABEL[intake.budget_level]}
        </span>
      </header>

      <div className="shrink-0 border-b border-line bg-paper/50 px-3 py-3 sm:px-4">
        <div className="max-h-[calc(100dvh-332px)] overflow-y-auto rounded-xl border border-line bg-surface lg:max-h-[54vh]">
            <button
              type="button"
              onClick={() => {
                setShowIntake((value) => !value);
              }}
              aria-expanded={showIntake}
              aria-label="展开或收起行程简报"
              className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left transition hover:bg-paper/50"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                <MapPin className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[10px] font-medium uppercase tracking-eyebrow text-ink-soft">行程简报</span>
                <span className="mt-0.5 block truncate text-[13px] font-medium text-ink">
                  {intake.departure_city || "出发地未定"} → {intake.destination || "目的地未定"}
                </span>
                <span className="mt-0.5 block truncate text-[11px] text-ink-muted">{briefLine}</span>
              </span>
              {missingFields.length > 0 && (
                <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700">
                  待补充
                </span>
              )}
              {showIntake ? (
                <ChevronUp className="h-4 w-4 shrink-0 text-ink-soft" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 text-ink-soft" />
              )}
            </button>
            {showIntake && (
              <div className="animate-rise border-t border-line">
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
      </div>

      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex min-h-full flex-col">
          <div className="flex-1" aria-hidden="true" />
          <div className="space-y-4 px-4 py-5">
          {messages.length === 0 && (
            <div className="rounded-xl border border-line bg-paper/60 px-4 py-4">
              <p className="font-display text-[18px] tracking-tight text-ink">你好，我是随行。</p>
              <p className="mt-1.5 text-[13px] leading-6 text-ink-muted">
                告诉我你想去哪、什么时候出发，或者直接说“还没想好去哪”，我会先给你 3 个目的地方向。
              </p>
            </div>
          )}
          {messages.map((message) => (
            <MessageBubble key={message.id} message={message} />
          ))}

          {busy && (
            <div className="flex gap-2.5">
              <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                <Sparkles className="h-3.5 w-3.5" />
              </div>
              <div className="max-w-[86%] rounded-xl rounded-tl-sm bg-paper/80 px-3.5 py-3 text-[13px] leading-6 text-ink/90">
                {chatState.streamingText ? (
                  <MarkdownMessage content={chatState.streamingText} />
                ) : (
                  <span className="flex items-center gap-2 text-ink-muted">
                    <span className="flex gap-1">
                      <span className="typing-dot h-1.5 w-1.5 rounded-full bg-brand-500" />
                      <span className="typing-dot h-1.5 w-1.5 rounded-full bg-brand-500" />
                      <span className="typing-dot h-1.5 w-1.5 rounded-full bg-brand-500" />
                    </span>
                    {chatState.status || "正在检索与规划..."}
                  </span>
                )}
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-[12px] leading-relaxed text-rose-700">
              {error}
            </div>
          )}
          </div>
        </div>
      </div>

      <div className="shrink-0 border-t border-line bg-surface px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 sm:px-4">
        <Suggestions intake={intake} hasItinerary={Boolean(trip.itinerary)} busy={busy} onSend={onSend} />
        <form onSubmit={submit} className="mt-2 flex items-end gap-2">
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
            className="field min-h-[52px] resize-none bg-paper/40 py-2.5 leading-6 focus:bg-white disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={busy || !text.trim()}
            aria-label="发送"
            className="btn btn-primary h-11 w-11 shrink-0 px-0"
          >
            {busy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
          </button>
        </form>
        <p className="mt-1.5 flex items-center gap-1 text-[10px] text-ink-soft">
          <CalendarDays className="h-3 w-3" />
          日期以 Asia/Shanghai 时区为准，外部实时信息仅供出行参考。
        </p>
      </div>
    </section>
  );
}








