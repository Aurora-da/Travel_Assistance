import { useEffect, useState } from "react";
import {
  BookmarkPlus,
  CalendarDays,
  Copy,
  History,
  LayoutTemplate,
  Loader2,
  MapPin,
  PencilLine,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import clsx from "clsx";
import type { TripSummary, TripTemplate } from "../../types";
import { dateRange, shortDate } from "../../lib/format";

interface TripHistoryDialogProps {
  open: boolean;
  trips: TripSummary[];
  templates: TripTemplate[];
  currentTripId?: string;
  loading: boolean;
  templatesLoading: boolean;
  error?: string | null;
  templatesError?: string | null;
  busyId?: string | null;
  onClose: () => void;
  onSelect: (tripId: string) => void;
  onCopy: (trip: TripSummary) => void;
  onRenameTrip: (trip: TripSummary) => void;
  onDeleteTrip: (trip: TripSummary) => void;
  onSaveTemplate: (trip: TripSummary) => void;
  onUseTemplate: (template: TripTemplate) => void;
  onDeleteTemplate: (template: TripTemplate) => void;
  onCreate: () => void;
}

type Tab = "trips" | "templates";

const STATUS_LABEL: Record<string, string> = {
  draft: "草稿",
  generating: "生成中",
  ready: "已生成",
  failed: "需重试",
};

/** 生成行程记录的时间与类型说明。 */
function tripMeta(trip: TripSummary): string {
  const destination = trip.destination || "目的地待定";
  const dates = trip.start_date ? dateRange(trip.start_date, trip.days) : `${trip.days} 天`;
  return `${destination} · ${dates} · ${trip.travelers} 人`;
}

/** 生成模板记录的时间与类型说明。 */
function templateMeta(template: TripTemplate): string {
  const destination = template.destination || "目的地待定";
  return `${destination} · ${template.days} 天 · ${template.travelers} 人`;
}

/** 行程与模板历史弹窗，支持打开、复制或删除历史记录。 */
export function TripHistoryDialog({
  open,
  trips,
  templates,
  currentTripId,
  loading,
  templatesLoading,
  error,
  templatesError,
  busyId,
  onClose,
  onSelect,
  onCopy,
  onRenameTrip,
  onDeleteTrip,
  onSaveTemplate,
  onUseTemplate,
  onDeleteTemplate,
  onCreate,
}: TripHistoryDialogProps) {
  const [tab, setTab] = useState<Tab>("trips");

  useEffect(() => {
    if (open) setTab("trips");
  }, [open]);

  useEffect(() => {
    if (!open) return;
    /** 处理弹窗的键盘关闭操作。 */
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busyId) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, busyId, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-scrim/40 backdrop-blur-[2px] sm:items-center sm:p-4 print:hidden"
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
          <div className="min-w-0">
            <p className="eyebrow flex items-center gap-1.5 text-clay-600">
              <History className="h-3 w-3" /> 账号行程
            </p>
            <h2 id="trip-history-title" className="mt-1 font-display text-[22px] tracking-tight text-ink">
              我的行程
            </h2>
            <p className="mt-1 text-[12px] leading-5 text-ink-muted">
              在这里切换历史行程，或把常用路线保存为私有模板，下次一键复用。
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

        <div className="border-b border-line px-4 pb-3 pt-3 sm:px-5">
          <div role="tablist" aria-label="行程与模板" className="flex rounded-lg border border-line bg-paper/60 p-1">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "trips"}
              onClick={() => setTab("trips")}
              disabled={Boolean(busyId)}
              className={clsx(
                "flex min-h-[34px] flex-1 items-center justify-center gap-1.5 rounded-md text-[12px] font-medium transition",
                tab === "trips" ? "bg-surface text-ink shadow-sm" : "text-ink-muted hover:text-ink",
              )}
            >
              <History className="h-3.5 w-3.5" /> 我的行程
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "templates"}
              onClick={() => setTab("templates")}
              disabled={Boolean(busyId)}
              className={clsx(
                "flex min-h-[34px] flex-1 items-center justify-center gap-1.5 rounded-md text-[12px] font-medium transition",
                tab === "templates" ? "bg-surface text-ink shadow-sm" : "text-ink-muted hover:text-ink",
              )}
            >
              <LayoutTemplate className="h-3.5 w-3.5" /> 我的模板
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 sm:px-4">
          {tab === "trips" ? (
            loading ? (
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
                  const renaming = busyId === `rename:${item.id}`;
                  const deleting = busyId === `delete-trip:${item.id}`;
                  const savingTemplate = busyId === `save-template:${item.id}`;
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
                      <div className="flex flex-col items-stretch justify-center gap-1 border-l border-line/80 px-1.5 py-1.5">
                        {item.has_itinerary && (
                          <button
                            type="button"
                            aria-label={`存为模板：${item.title}`}
                            title="保存为私有模板"
                            onClick={() => onSaveTemplate(item)}
                            disabled={Boolean(busyId)}
                            className="flex h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-ink-muted transition hover:bg-paper hover:text-brand-700 disabled:cursor-wait disabled:opacity-50"
                          >
                            {savingTemplate ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <BookmarkPlus className="h-3.5 w-3.5" />
                            )}
                            <span className="hidden sm:inline">模板</span>
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={`复制行程：${item.title}`}
                          title="复制为新的可编辑行程"
                          onClick={() => onCopy(item)}
                          disabled={Boolean(busyId)}
                          className="flex h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-ink-muted transition hover:bg-paper hover:text-brand-700 disabled:cursor-wait disabled:opacity-50"
                        >
                          {copying ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span className="hidden sm:inline">复制</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`重命名行程：${item.title}`}
                          title="修改行程名称"
                          onClick={() => onRenameTrip(item)}
                          disabled={Boolean(busyId)}
                          className="flex h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-ink-muted transition hover:bg-paper hover:text-brand-700 disabled:cursor-wait disabled:opacity-50"
                        >
                          {renaming ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <PencilLine className="h-3.5 w-3.5" />
                          )}
                          <span className="hidden sm:inline">重命名</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`删除行程：${item.title}`}
                          title="删除行程"
                          onClick={() => onDeleteTrip(item)}
                          disabled={Boolean(busyId)}
                          className="flex h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-ink-muted transition hover:bg-rose-50 hover:text-rose-700 disabled:cursor-wait disabled:opacity-50"
                        >
                          {deleting ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                          <span className="hidden sm:inline">删除</span>
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )
          ) : templatesLoading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-[13px] text-ink-muted">
              <Loader2 className="h-4 w-4 animate-spin text-brand-600" /> 正在读取模板...
            </div>
          ) : templatesError ? (
            <div className="rounded-xl border border-clay-100 bg-clay-50 px-4 py-3 text-[12px] leading-5 text-clay-700">
              {templatesError}
            </div>
          ) : templates.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <LayoutTemplate className="mx-auto h-8 w-8 text-ink-soft" />
              <p className="mt-3 text-[13px] text-ink">还没有模板</p>
              <p className="mt-1 text-[11.5px] leading-5 text-ink-muted">
                在「我的行程」里点“模板”，就能把常用路线保存下来，下次换日期直接复用。
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {templates.map((template) => {
                const using = busyId === `use-template:${template.id}`;
                const deleting = busyId === `delete-template:${template.id}`;
                return (
                  <li
                    key={template.id}
                    className="flex items-stretch overflow-hidden rounded-xl border border-line bg-surface transition hover:border-brand-200"
                  >
                    <button
                      type="button"
                      aria-label={`使用模板：${template.name}`}
                      onClick={() => onUseTemplate(template)}
                      disabled={Boolean(busyId)}
                      className="group flex min-w-0 flex-1 items-start gap-3 px-3.5 py-3 text-left transition hover:bg-brand-50/40 disabled:cursor-wait disabled:opacity-70"
                    >
                      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-paper-deep text-brand-700">
                        {using ? <Loader2 className="h-4 w-4 animate-spin" /> : <LayoutTemplate className="h-4 w-4" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-[13.5px] font-semibold text-ink">{template.name}</span>
                          <span className="rounded-full border border-line bg-surface px-1.5 py-0.5 text-[9px] text-ink-muted">
                            {template.days} 天模板
                          </span>
                        </span>
                        <span className="mt-1 block truncate text-[11.5px] text-ink-muted">{templateMeta(template)}</span>
                        <span className="mt-1 flex items-center gap-1 text-[10px] tabular-nums text-ink-soft">
                          <CalendarDays className="h-2.5 w-2.5" /> 保存于 {shortDate(template.updated_at.slice(0, 10))}
                        </span>
                      </span>
                    </button>
                    <div className="flex items-center border-l border-line/80 px-1.5">
                      <button
                        type="button"
                        aria-label={`删除模板：${template.name}`}
                        title="删除模板"
                        onClick={() => onDeleteTemplate(template)}
                        disabled={Boolean(busyId)}
                        className="flex h-9 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-ink-muted transition hover:bg-rose-50 hover:text-rose-700 disabled:cursor-wait disabled:opacity-50"
                      >
                        {deleting ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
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
