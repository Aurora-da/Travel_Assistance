import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowUp,
  CalendarDays,
  Check,
  Copy,
  Pencil,
  Quote,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Square,
  UserRound,
  X,
} from "lucide-react";
import type { Message, Trip, TripIntake } from "../../types";
import type { ChatState } from "../../lib/sse";
import { copyText } from "../../lib/clipboard";
import { IntakeCard } from "../itinerary/IntakeCard";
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
  onStop?: () => void;
  onEditMessage?: (
    messageId: number,
    text: string,
    options?: { forceGenerate?: boolean },
  ) => void;
  stopping?: boolean;
  onIntakeChange: (patch: Partial<TripIntake>) => void;
  onSave: () => void;
  onGenerate: () => void;
}

/** 对话建议列表，对话开始前展示在输入框上方。 */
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
    <section aria-label="为你推荐" className="max-w-[calc(100%-2.25rem)] sm:max-w-[320px]">
      <p className="text-[11px] text-ink-soft">为你推荐</p>
      <div className="mt-2 flex flex-col items-start gap-2">
        {suggestions.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            disabled={busy}
            onClick={() => onSend(suggestion)}
            className="max-w-full self-start rounded-full border border-line bg-paper/40 px-3.5 py-2 text-left text-[12px] leading-5 text-ink-muted transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800 disabled:opacity-50"
          >
            {suggestion}
          </button>
        ))}
      </div>
    </section>
  );
}

/** 从历史消息中找到指定消息之前最近的一条用户消息。 */
function findPreviousUserMessage(messages: Message[], index: number): Message | undefined {
  for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
    if (messages[cursor].role === "user" && messages[cursor].id > 0) return messages[cursor];
  }
  return undefined;
}

/** 渲染单条对话消息，支持编辑、复制和引用。 */
function MessageBubble({
  message,
  canEdit,
  canQuote,
  canRegenerate,
  onEdit,
  onQuote,
  onRegenerate,
}: {
  message: Message;
  canEdit: boolean;
  canQuote: boolean;
  canRegenerate: boolean;
  onEdit?: (
    messageId: number,
    text: string,
    options?: { forceGenerate?: boolean },
  ) => void;
  onQuote: (message: Message) => void;
  onRegenerate: (message: Message) => void;
}) {
  const mine = message.role === "user";
  const isAssistant = message.role === "assistant";
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");

  useEffect(() => {
    if (!editing) setDraft(message.content);
  }, [editing, message.content]);

  useEffect(() => {
    if (copyState === "idle") return;
    const timer = window.setTimeout(() => setCopyState("idle"), 1800);
    return () => window.clearTimeout(timer);
  }, [copyState]);

  /** 保存用户对消息的编辑并重新执行对话。 */
  function saveEdit() {
    const value = draft.trim();
    if (!value || message.id <= 0) return;
    setEditing(false);
    onEdit?.(message.id, value);
  }

  /** 复制消息正文到剪贴板。 */
  async function copyMessage() {
    try {
      await copyText(message.content);
      setCopyState("copied");
    } catch {
      setCopyState("error");
    }
  }

  return (
    <div className={`flex gap-2.5 ${mine ? "flex-row-reverse" : ""}`}>
      <div
        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
          mine ? "bg-paper text-ink-soft" : "bg-brand-50 text-brand-700"
        }`}
      >
        {mine ? <UserRound className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
      </div>
      <div className={`flex max-w-[86%] flex-col gap-1 ${mine ? "items-end" : "items-start"}`}>
        {editing ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              saveEdit();
            }}
            className="w-full min-w-[210px] rounded-xl border border-brand-200 bg-surface p-2 shadow-sm"
          >
            <textarea
              autoFocus
              aria-label="修改对话内容"
              rows={3}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") setEditing(false);
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  saveEdit();
                }
              }}
              className="field min-h-[72px] resize-none bg-paper/40 py-2 text-[13px] leading-5"
            />
            <div className="mt-2 flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="btn btn-quiet h-8 px-2.5 text-[11px]"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={!draft.trim()}
                className="btn btn-primary h-8 px-2.5 text-[11px]"
              >
                重新执行
              </button>
            </div>
          </form>
        ) : (
          <>
            <div
              className={`rounded-xl px-3.5 py-2.5 text-[13.5px] leading-6 ${
                mine
                  ? "whitespace-pre-wrap rounded-tr-sm bg-brand-700 text-white"
                  : "rounded-tl-sm bg-paper/80 text-ink/90"
              }`}
            >
              {mine ? message.content : <MarkdownMessage content={message.content} />}
            </div>
            {mine && canEdit && (
              <button
                type="button"
                aria-label="修改这条消息"
                onClick={() => setEditing(true)}
                className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-[10px] text-ink-soft transition hover:text-brand-700"
              >
                <Pencil className="h-2.5 w-2.5" /> 修改
              </button>
            )}
            {isAssistant && (
              <div role="group" className="mt-0.5 flex flex-wrap items-center gap-0.5" aria-label="回答操作">
                <button
                  type="button"
                  onClick={() => void copyMessage()}
                  className="inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[10px] text-ink-soft transition hover:bg-paper hover:text-brand-700"
                >
                  {copyState === "copied" ? (
                    <Check className="h-3 w-3" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  {copyState === "copied" ? "已复制" : copyState === "error" ? "复制失败" : "复制"}
                </button>
                <button
                  type="button"
                  disabled={!canQuote}
                  onClick={() => onQuote(message)}
                  className="inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[10px] text-ink-soft transition hover:bg-paper hover:text-brand-700 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Quote className="h-3 w-3" /> 引用
                </button>
                <button
                  type="button"
                  disabled={!canRegenerate}
                  onClick={() => onRegenerate(message)}
                  className="inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[10px] text-ink-soft transition hover:bg-paper hover:text-brand-700 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <RefreshCw className="h-3 w-3" /> 重新生成
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** 随行助手对话面板，管理消息、建议、流式输出和编辑操作。 */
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
  onStop,
  onEditMessage,
  stopping = false,
  onIntakeChange,
  onSave,
  onGenerate,
}: Props) {
  const [text, setText] = useState("");
  const [showIntake, setShowIntake] = useState(!trip.itinerary && missingFields.length > 0);
  const listRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const hadItinerary = useRef(Boolean(trip.itinerary));

  // 表单位于滚动区域上方，因此跟随新输出始终安全。
  useEffect(() => {
    const node = listRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages, chatState.streamingText, busy, error]);

  // 首个行程生成后，偏好设置面板已完成其使命。
  useEffect(() => {
    if (trip.itinerary && !hadItinerary.current) setShowIntake(false);
    hadItinerary.current = Boolean(trip.itinerary);
  }, [trip.itinerary]);

  useEffect(() => {
    if (!showIntake) return;
    /** 处理输入框的键盘快捷操作（回车发送）。 */
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowIntake(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showIntake]);

  /** 提交输入框中的消息。 */
  function submit(event: FormEvent) {
    event.preventDefault();
    const value = text.trim();
    if (!value || busy) return;
    onSend(value);
    setText("");
  }

  /** 把某条助手回复引用到输入框中。 */
  function quoteMessage(message: Message) {
    const quoted = message.content.trim().replace(/^/gm, "> ");
    setText((current) => `${quoted}\n\n${current}`);
    composerRef.current?.focus();
  }

  /** 基于之前的用户消息重新生成回复。 */
  function regenerateMessage(message: Message) {
    if (busy || !onEditMessage) return;
    const index = messages.findIndex((item) => item.id === message.id);
    const previousUser = index >= 0 ? findPreviousUserMessage(messages, index) : undefined;
    if (previousUser) {
      onEditMessage(
        previousUser.id,
        previousUser.content,
        message.events?.action === "generate" ? { forceGenerate: true } : undefined,
      );
    }
  }

  return (
    <section className="flex h-full min-h-0 w-full flex-col bg-surface" aria-label="对话助手">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
            <Sparkles className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-[14px] font-semibold tracking-tight text-ink">随行行程助手</h1>
            {busy && (
              <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-ink-soft">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-500" />
                <span className="truncate">{chatState.status || "正在思考..."}</span>
              </p>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {busy && onStop && (
            <button
              type="button"
              onClick={onStop}
              disabled={stopping}
              aria-label="终止对话"
              className="btn btn-quiet h-8 shrink-0 gap-1 px-2 text-[11px] text-rose-700 hover:bg-rose-50 disabled:opacity-60"
            >
              <Square className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
              {stopping ? "终止中" : "终止"}
            </button>
          )}
          {missingFields.length > 0 && (
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700">
              待补充
            </span>
          )}
          <button
            type="button"
            onClick={() => setShowIntake(true)}
            aria-haspopup="dialog"
            aria-expanded={showIntake}
            className="btn btn-quiet h-8 shrink-0 gap-1 px-2 text-[11px]"
          >
            <SlidersHorizontal className="h-3 w-3" aria-hidden="true" /> 调整偏好
          </button>
        </div>
      </header>

      <div
        ref={listRef}
        data-testid="chat-message-list"
        className="min-h-0 flex-1 overflow-y-auto"
      >
        <div className="space-y-4 px-3 py-4 sm:px-4 sm:py-5">
          {messages.length === 0 && (
            <div className="rounded-xl border border-line bg-paper/60 px-4 py-4">
              <p className="font-display text-[18px] tracking-tight text-ink">你好，我是随行。</p>
              <p className="mt-1.5 text-[13px] leading-6 text-ink-muted">
                告诉我你想去哪、什么时候出发，或者直接说“还没想好去哪”，我会先给你 3 个目的地方向。
              </p>
            </div>
          )}
          {messages.map((message, index) => (
            <MessageBubble
              key={message.id}
              message={message}
              canEdit={!busy && message.id > 0}
              canQuote={!busy}
              canRegenerate={!busy && Boolean(onEditMessage && findPreviousUserMessage(messages, index))}
              onEdit={onEditMessage}
              onQuote={quoteMessage}
              onRegenerate={regenerateMessage}
            />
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

      {showIntake &&
        createPortal(
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-scrim/35 backdrop-blur-[2px] sm:items-center sm:p-6 print:hidden"
          role="presentation"
          onClick={() => setShowIntake(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="intake-sheet-title"
            className="max-h-[90dvh] w-full max-w-[560px] overflow-y-auto overscroll-contain rounded-t-2xl border border-line bg-surface shadow-pop sm:max-h-[86dvh] sm:rounded-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="flex items-start justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
              <div>
                <p className="eyebrow">旅行偏好</p>
                <h2
                  id="intake-sheet-title"
                  className="mt-0.5 font-display text-[18px] leading-tight tracking-tight text-ink"
                >
                  把条件说清楚
                </h2>
              </div>
              <button
                type="button"
                aria-label="关闭旅行偏好"
                onClick={() => setShowIntake(false)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-soft transition hover:bg-paper hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </header>
            <IntakeCard
              intake={intake}
              missingFields={missingFields}
              maxDays={maxDays}
              busy={busy}
              onChange={onIntakeChange}
              onSave={onSave}
              onGenerate={() => {
                setShowIntake(false);
                onGenerate();
              }}
            />
          </div>
        </div>,
        document.body,
      )}

      <div className="shrink-0 border-t border-line bg-surface px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 sm:px-4">
        {messages.length === 0 && !busy && (
          <div className="mb-3">
            <Suggestions
              intake={intake}
              hasItinerary={Boolean(trip.itinerary)}
              busy={busy}
              onSend={onSend}
            />
          </div>
        )}
        <form onSubmit={submit} className="flex items-end gap-2">
          <textarea
            ref={composerRef}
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
            className="field min-h-[52px] resize-none bg-paper/40 py-2.5 leading-6 focus:bg-surface disabled:opacity-60"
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

