import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  CalendarDays,
  CircleAlert,
  Lightbulb,
  Loader2,
  Send,
  TriangleAlert,
  Users,
} from "lucide-react";
import clsx from "clsx";
import type {
  ItineraryPlan,
  TripSuggestion,
  TripSuggestionCreate,
} from "../types";
import { ApiError, createTripSuggestion, getCollaborationTrip, joinCollaboration } from "../api/client";
import { ItineraryPanel } from "../components/itinerary/ItineraryPanel";
import { BrandMark } from "../components/ui/BrandMark";
import { shortDate } from "../lib/format";
import {
  SUGGESTION_STATUS_CLASS,
  SUGGESTION_STATUS_LABEL,
  describeSuggestion,
} from "../lib/collaboration";


interface SuggestionComposerProps {
  tripId: string;
  plan: ItineraryPlan;
  onSubmitted: (suggestion: TripSuggestion) => void;
}

/** 协作行程的修改建议编辑表单。 */
function SuggestionComposer({ tripId, plan, onSubmitted }: SuggestionComposerProps) {
  const [dayValue, setDayValue] = useState("");
  const [itemValue, setItemValue] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const days = plan.days;
  const items = useMemo(() => {
    const selected = dayValue ? days.find((day) => String(day.day_index) === dayValue) : null;
    const pool = selected ? [selected] : days;
    return pool.flatMap((day) =>
      day.items.map((item) => ({ id: item.id, title: item.title, dayIndex: day.day_index })),
    );
  }, [dayValue, days]);

  /** 切换建议针对的日期并清空项目选择。 */
  function changeDay(value: string) {
    setDayValue(value);
    setItemValue("");
    setSent(false);
  }

  /** 提交协作修改建议。 */
  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = body.trim();
    if (!trimmed) {
      setError("写点具体建议再提交吧");
      return;
    }
    setBusy(true);
    setError(null);
    setSent(false);
    try {
      const payload: TripSuggestionCreate = { body: trimmed };
      if (dayValue) payload.day_index = Number(dayValue);
      if (itemValue) payload.item_id = itemValue;
      const created = await createTripSuggestion(tripId, payload);
      setBody("");
      setItemValue("");
      setSent(true);
      onSubmitted(created);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? [err.message, ...err.issues].filter(Boolean).join("；")
          : err instanceof Error
            ? err.message
            : "提交建议失败，请稍后重试",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5"
    >
      <div className="flex items-center gap-2">
        <Lightbulb className="h-4 w-4 text-clay-600" />
        <h2 className="font-display text-[16px] tracking-tight text-ink">给主人的建议</h2>
      </div>
      <p className="mt-1 text-[11.5px] leading-5 text-ink-muted">
        写清楚想调整哪里，主人采纳后 AI 会更新行程。同行人只能提建议，不能直接修改行程。
      </p>

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-[10.5px] font-medium text-ink-soft">关联日期（可选）</span>
          <select
            aria-label="建议关联日期"
            value={dayValue}
            onChange={(event) => changeDay(event.target.value)}
            className="field min-h-[38px] text-[12px]"
          >
            <option value="">整份行程</option>
            {days.map((day) => (
              <option key={day.day_index} value={day.day_index}>
                第 {day.day_index} 天 · {day.theme || day.date}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-[10.5px] font-medium text-ink-soft">关联安排（可选）</span>
          <select
            aria-label="建议关联行程项"
            value={itemValue}
            onChange={(event) => {
              setItemValue(event.target.value);
              setSent(false);
            }}
            className="field min-h-[38px] text-[12px]"
          >
            <option value="">不指定具体安排</option>
            {items.map((item) => (
              <option key={`${item.dayIndex}-${item.id}`} value={item.id}>
                第 {item.dayIndex} 天 · {item.title}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="mt-3 block">
        <span className="mb-1 block text-[10.5px] font-medium text-ink-soft">建议内容</span>
        <textarea
          aria-label="建议内容"
          value={body}
          onChange={(event) => {
            setBody(event.target.value);
            setSent(false);
          }}
          maxLength={300}
          rows={3}
          placeholder="例如：第二天下午想留一点自由活动时间，晚上想尝尝本地小吃。"
          className="field min-h-[88px] resize-none py-2 text-[12px] leading-5"
        />
      </label>

      <div className="mt-2 flex items-center justify-between gap-3">
        <span className="text-[10.5px] tabular-nums text-ink-soft">{body.length}/300</span>
        <button
          type="submit"
          disabled={busy || !body.trim()}
          className="btn btn-primary min-h-[40px] px-4 text-[12px]"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
          提交建议
        </button>
      </div>
      {error && <p className="mt-2 text-[11.5px] text-rose-700">{error}</p>}
      {sent && <p className="mt-2 text-[11.5px] text-moss-700">建议已提交，等待主人处理。</p>}
    </form>
  );
}

/** 协作邀请无效或加载失败时展示的状态页。 */
function StatusScreen({ title, description }: { title: string; description: string }) {
  return (
    <div className="hero-grid flex min-h-[100dvh] items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-2xl border border-line bg-surface p-8 text-center shadow-card">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-clay-50">
          <TriangleAlert className="h-5 w-5 text-clay-600" />
        </span>
        <h1 className="mt-4 font-display text-[24px] tracking-tight text-ink">{title}</h1>
        <p className="mt-2 text-[13px] leading-6 text-ink-muted">{description}</p>
        <Link to="/" className="btn btn-primary mt-5 w-full">
          <BrandMark className="h-4 w-4" /> 回到我的行程
        </Link>
      </div>
    </div>
  );
}

/** 协作行程页面，负责加入邀请、展示行程并提交建议。 */
export function CollaborationPage() {
  const { token = "" } = useParams();
  const [searchParams] = useSearchParams();
  const joined = searchParams.get("joined") === "1";
  const navigate = useNavigate();
  const [tripId, setTripId] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(true);

  useEffect(() => {
    if (!token) {
      setJoining(false);
      setJoinError("邀请链接无效");
      return;
    }
    if (joined) {
      setTripId(token);
      setJoining(false);
      return;
    }
    let cancelled = false;
    setJoining(true);
    setJoinError(null);
    joinCollaboration(token)
      .then((result) => {
        if (cancelled) return;
        navigate(`/j/${result.trip_id}?joined=1`, { replace: true });
      })
      .catch((error) => {
        if (cancelled) return;
        setJoinError(
          error instanceof ApiError
            ? error.message
            : error instanceof Error
              ? error.message
              : "无法加入这次同行协作",
        );
        setJoining(false);
      });
    return () => {
      cancelled = true;
    };
  }, [joined, navigate, token]);

  const detailQuery = useQuery({
    queryKey: ["collaboration-trip", tripId ?? ""],
    queryFn: () => getCollaborationTrip(tripId!),
    enabled: Boolean(tripId),
    retry: 0,
  });

  const [notice, setNotice] = useState<string | null>(null);

  if (joining) {
    return (
      <div className="hero-grid flex min-h-[100dvh] items-center justify-center px-4">
        <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-5 py-4 shadow-card">
          <BrandMark className="h-7 w-7" />
          <span className="flex items-center gap-2 text-[13px] text-ink-muted">
            <Loader2 className="h-4 w-4 animate-spin text-brand-600" /> 正在加入同行协作...
          </span>
        </div>
      </div>
    );
  }

  if (joinError) {
    return (
      <StatusScreen
        title="邀请链接不可用"
        description={`${joinError}。可以请行程主人重新生成邀请链接。`}
      />
    );
  }

  if (detailQuery.isLoading || !detailQuery.data) {
    if (detailQuery.isError) {
      return (
        <StatusScreen
          title="无法打开同行行程"
          description={
            detailQuery.error instanceof Error
              ? detailQuery.error.message
              : "链接可能已失效，或你已被移出这次同行协作。"
          }
        />
      );
    }
    return (
      <div className="hero-grid flex min-h-[100dvh] items-center justify-center px-4">
        <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-5 py-4 shadow-card">
          <BrandMark className="h-7 w-7" />
          <span className="flex items-center gap-2 text-[13px] text-ink-muted">
            <Loader2 className="h-4 w-4 animate-spin text-brand-600" /> 正在读取同行行程...
          </span>
        </div>
      </div>
    );
  }

  const detail = detailQuery.data;
  const isOwner = detail.role === "owner";
  const pageTitle = detail.title;

  return (
    <div className="min-h-[100dvh] bg-paper">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-3 px-4 sm:px-5">
          <Link to="/" className="flex items-center gap-2.5 rounded-lg" aria-label="随行旅行助手首页">
            <BrandMark className="h-9 w-9" />
            <span className="min-w-0">
              <span className="block font-display text-[19px] leading-none tracking-tight text-ink">随行</span>
              <span className="mt-1 flex items-center gap-1 text-[10px] text-ink-soft">
                <Users className="h-2.5 w-2.5" /> 同行协作
              </span>
            </span>
          </Link>
          <Link to="/" className="btn btn-quiet min-h-[40px] px-2.5 text-[12px]">
            <ArrowLeft className="h-3.5 w-3.5" /> 回到我的行程
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1000px] px-4 py-5 sm:px-6 sm:py-7">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[9.5px] font-medium text-brand-700">
                {isOwner ? "你是主人" : "同行人只读"}
              </span>
              <span className="text-[10.5px] text-ink-soft">发起人 {detail.owner_email}</span>
            </div>
            <h1 className="mt-2 truncate font-display text-[28px] leading-tight tracking-tight text-ink sm:text-[34px]">
              {pageTitle}
            </h1>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-ink-soft">
              <span className="inline-flex items-center gap-1">
                <CalendarDays className="h-3 w-3" />
                {detail.intake.start_date
                  ? `${shortDate(detail.intake.start_date)} 出发`
                  : `${detail.intake.days} 天`}
              </span>
              <span>{detail.intake.days} 天</span>
              <span>{detail.intake.travelers} 人</span>
              {detail.itinerary && <span>更新于 {shortDate(detail.updated_at.slice(0, 10))}</span>}
            </p>
          </div>
        </div>

        {isOwner && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-brand-100 bg-brand-50/60 px-4 py-3 text-[12px] leading-5 text-brand-800">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
            这是你自己发起的同行行程。回到工作台后，可以在「同行」面板里管理成员、采纳或忽略建议。
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="mt-4 rounded-xl border border-moss-100 bg-moss-50 px-4 py-3 text-[12px] text-moss-700"
          >
            {notice}
          </div>
        )}

        <div className="mt-5 space-y-4">
          {!isOwner && detail.itinerary && (
            <SuggestionComposer
              tripId={detail.id}
              plan={detail.itinerary}
              onSubmitted={() => {
                setNotice("建议已提交，等待主人处理。");
                void detailQuery.refetch();
              }}
            />
          )}
          {!isOwner && !detail.itinerary && (
            <div className="rounded-2xl border border-dashed border-line-strong bg-surface/60 px-5 py-6 text-center text-[12px] leading-6 text-ink-muted">
              主人还没有生成行程，等行程准备好后就可以提交建议了。
            </div>
          )}

          <ItineraryPanel
            tripId={detail.id}
            plan={detail.itinerary}
            intake={detail.intake}
            editable={false}
          />

          {!isOwner && detail.suggestions.length > 0 && (
            <section aria-label="我的建议" className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5">
              <h2 className="font-display text-[16px] tracking-tight text-ink">我提交的建议</h2>
              <ul className="mt-3 space-y-2">
                {detail.suggestions.map((suggestion) => (
                  <li key={suggestion.id} className="rounded-xl border border-line bg-paper/50 px-3.5 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={clsx(
                          "rounded-full px-2 py-0.5 text-[9.5px] font-medium",
                          SUGGESTION_STATUS_CLASS[suggestion.status],
                        )}
                      >
                        {SUGGESTION_STATUS_LABEL[suggestion.status]}
                      </span>
                      <span className="text-[10.5px] text-ink-soft">{describeSuggestion(suggestion)}</span>
                      <span className="ml-auto text-[10px] text-ink-soft">
                        {shortDate(suggestion.created_at.slice(0, 10))}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[12px] leading-5 text-ink">{suggestion.body}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
