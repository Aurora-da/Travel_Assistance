import { useEffect } from "react";
import { CalendarDays, Copy, History, Loader2, MapPin, Plus, X } from "lucide-react";
import clsx from "clsx";
import type { TripSummary } from "../types";
import { dateRange, shortDate } from "../lib/format";

interface TripHistoryDialogProps {
  open: boolean;
  trips: TripSummary[];
  currentTripId?: string;
  loading: boolean;
  error?: string | null;
  busyId?: string | null;
  onClose: () => void;
  onSelect: (tripId: string) => void;
  onCopy: (tripId: string) => void;
  onCreate: () => void;
}

const STATUS_LABEL: Record<string, string> = {
  draft: "草稿",
  generating: "生成中",
  ready: "已生成",
  failed: "需重试",
};

function tripMeta(trip: TripSummary): string {
  const destination = trip.destination || "目的地待定";
  const dates = trip.start_date ? dateRange(trip.start_date, trip.days) : `${trip.days} 天`;
  return `${destination} · ${dates} · ${trip.travelers} 人`;
}

export function TripHistoryDialog({
  open,
  trips,
  currentTripId,
  loading,
  error,
  busyId,
  onClose,
  onSelect,
  onCopy,
  onCreate,
}: TripHistoryDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busyId) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, busyId, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 backdrop-blur-[2px] sm:items-center sm:p-4 print:hidden"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busyId) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="trip-history-title"
        className="animate-rise flex max-h-[88dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-line bg-surface shadow-pop sm:rounded-2xl"
      >
        <header className="flex items-start justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
          <div>
            <p className="eyebrow flex items-center gap-1.5 text-clay-600">
              <History className="h-3 w-3" /> 账号行程
            </p>
            <h2 id="trip-history-title" className="mt-1 font-display text-[22px] tracking-tight text-ink">
              我的行程
            </h2>
            <p className="mt-1 text-[12px] leading-5 text-ink-muted">
              这里显示当前账号的全部行程，在其他设备登录同一邮箱也能继续编辑。
            </p>
          </div>
          <button
            type="button"
            aria-label="关闭我的行程"
            onClick={onClose}
            disabled={Boolean(busyId)}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-ink-soft transition hover:bg-paper hover:text-ink disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 sm:px-4">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-[13px] text-ink-muted">
              <Loader2 className="h-4 w-4 animate-spin text-brand-600" /> 正在读取行程...
            </div>
          ) : error ? (
            <div className="rounded-xl border border-clay-100 bg-clay-50 px-4 py-3 text-[12px] leading-5 text-clay-700">
              {error}
            </div>
          ) : trips.length === 0 ? (
            <div className="py-10 text-center text-[13px] text-ink-muted">还没有保存的行程。</div>
          ) : (
            <ul className="space-y-2">
              {trips.map((item) => {
                const current = item.id === currentTripId;
                const busy = busyId === item.id;
                const copying = busyId === `copy:${item.id}`;
                return (
                  <li
                    key={item.id}
                    className={clsx(
                      "flex items-stretch overflow-hidden rounded-xl border transition",
                      current
                        ? "border-brand-200 bg-brand-50/70"
                        : "border-line bg-surface hover:border-brand-200",
                    )}
                  >
                    <button
                      type="button"
                      aria-label={`切换到行程：${item.title}`}
                      onClick={() => onSelect(item.id)}
                      disabled={Boolean(busyId)}
                      className="group flex min-w-0 flex-1 items-start gap-3 px-3.5 py-3 text-left transition hover:bg-brand-50/40 disabled:cursor-wait disabled:opacity-70"
                    >
                      <span
                        className={clsx(
                          "mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
                          current ? "bg-brand-700 text-white" : "bg-paper-deep text-brand-700",
                        )}
                      >
                        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <MapPin className="h-4 w-4" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-[13.5px] font-semibold text-ink">{item.title}</span>
                          {current && (
                            <span className="rounded-full bg-brand-700 px-1.5 py-0.5 text-[9px] font-medium text-white">
                              当前
                            </span>
                          )}
                          <span className="rounded-full border border-line bg-surface px-1.5 py-0.5 text-[9px] text-ink-muted">
                            {STATUS_LABEL[item.status] ?? item.status}
                          </span>
                        </span>
                        <span className="mt-1 block truncate text-[11.5px] text-ink-muted">{tripMeta(item)}</span>
                        <span className="mt-1 flex items-center gap-1 text-[10px] tabular-nums text-ink-soft">
                          <CalendarDays className="h-2.5 w-2.5" /> 更新于 {shortDate(item.updated_at.slice(0, 10))}
                        </span>
                      </span>
                    </button>
                    <div className="flex items-center border-l border-line/80 px-1.5">
                      <button
                        type="button"
                        aria-label={`复制行程：${item.title}`}
                        title="复制为新的可编辑行程"
                        onClick={() => onCopy(item.id)}
                        disabled={Boolean(busyId)}
                        className="flex h-9 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-ink-muted transition hover:bg-paper hover:text-brand-700 disabled:cursor-wait disabled:opacity-50"
                      >
                        {copying ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span className="hidden sm:inline">复制</span>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <footer className="border-t border-line bg-paper/55 px-4 py-3 sm:px-5">
          <button
            type="button"
            aria-label="新建旅行计划"
            onClick={onCreate}
            disabled={Boolean(busyId)}
            className="btn btn-primary min-h-[44px] w-full"
          >
            {busyId === "new" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            新建旅行计划
          </button>
        </footer>
      </section>
    </div>
  );
}
