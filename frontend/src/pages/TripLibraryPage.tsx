import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  BookmarkPlus,
  CalendarDays,
  Copy,
  LayoutTemplate,
  Loader2,
  MapPin,
  MessageSquareHeart,
  MoreHorizontal,
  PencilLine,
  Plus,
  Search,
  Share2,
  Trash2,
  Users,
} from "lucide-react";
import clsx from "clsx";
import type { CollaborationTripSummary, TripSummary, TripTemplate } from "../types";
import { dateRange, shortDate } from "../lib/format";

type Filter = "all" | "trips" | "drafts" | "templates" | "collaborations";

interface TripLibraryPageProps {
  trips: TripSummary[];
  templates: TripTemplate[];
  collaborations: CollaborationTripSummary[];
  currentTripId: string;
  loading: boolean;
  templatesLoading: boolean;
  collaborationsLoading: boolean;
  error: string | null;
  templatesError: string | null;
  collaborationsError: string | null;
  busyId: string | null;
  onOpenTrip: (tripId: string) => void;
  onCopy: (trip: TripSummary) => void;
  onRenameTrip: (trip: TripSummary) => void;
  onDeleteTrip: (trip: TripSummary) => void;
  onSaveTemplate: (trip: TripSummary) => void;
  onShare: (trip: TripSummary) => void;
  onFeedback: (trip: TripSummary) => void;
  onUseTemplate: (template: TripTemplate) => void;
  onDeleteTemplate: (template: TripTemplate) => void;
  onOpenCollaboration: (tripId: string) => void;
  onCreate: () => void;
}

/** 返回行程生成状态的中文标签。 */
function statusLabel(status: string, hasItinerary: boolean): string {
  if (status === "generating") return "生成中";
  if (status === "failed") return "需重试";
  return hasItinerary ? "已就绪" : "草稿";
}

/** 返回行程状态徽标对应的配色类名。 */
function statusClass(status: string, hasItinerary: boolean): string {
  if (status === "generating") return "bg-amber-50 text-amber-700";
  if (status === "failed") return "bg-rose-50 text-rose-700";
  return hasItinerary ? "bg-moss-50 text-moss-700" : "bg-clay-50 text-clay-700";
}

const rowActionClass =
  "inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-line px-3 text-[11.5px] font-medium text-ink-muted transition hover:border-line-strong hover:text-ink disabled:opacity-50";
const primaryRowActionClass =
  "inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-ink px-3 text-[11.5px] font-medium text-paper transition hover:bg-ink/90 disabled:opacity-50";

interface TripRowProps {
  trip: TripSummary;
  currentTripId: string;
  busyId: string | null;
  onOpenTrip: (tripId: string) => void;
  onCopy: (trip: TripSummary) => void;
  onRenameTrip: (trip: TripSummary) => void;
  onDeleteTrip: (trip: TripSummary) => void;
  onSaveTemplate: (trip: TripSummary) => void;
  onShare: (trip: TripSummary) => void;
  onFeedback: (trip: TripSummary) => void;
}

const menuItemClass =
  "flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[11.5px] font-medium text-ink-muted transition hover:bg-paper hover:text-ink disabled:cursor-not-allowed disabled:opacity-40";

/** 行程库分组标题。 */
function SectionHeading({ label, count }: { label: string; count: number }) {
  return (
    <h2 className="border-b border-line bg-paper/60 px-4 py-2 text-[10px] font-medium uppercase tracking-eyebrow text-ink-soft">
      {label} · {count}
    </h2>
  );
}

/** 行程库中的单条行程及其操作按钮。 */
function TripRow({
  trip,
  currentTripId,
  busyId,
  onOpenTrip,
  onCopy,
  onRenameTrip,
  onDeleteTrip,
  onSaveTemplate,
  onShare,
  onFeedback,
}: TripRowProps) {
  const [menu, setMenu] = useState<{ top: number; left: number } | null>(null);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    /** 关闭行程行的“更多”菜单。 */
    const closeMenu = () => setMenu(null);
    /** 点击菜单外部时关闭“更多”菜单。 */
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || moreButtonRef.current?.contains(target)) return;
      closeMenu();
    };
    /** 按下 Escape 时关闭“更多”菜单。 */
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeMenu();
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", closeMenu);
    window.addEventListener("scroll", closeMenu, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", closeMenu);
      window.removeEventListener("scroll", closeMenu, true);
    };
  }, [menu]);

  /** 切换行程行“更多”菜单的展开状态。 */
  function toggleMenu() {
    if (menu) {
      setMenu(null);
      return;
    }
    const rect = moreButtonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const menuWidth = 136;
    const menuHeight = 188;
    setMenu({
      top: Math.max(8, Math.min(rect.top, window.innerHeight - menuHeight)),
      left: Math.min(rect.right + 8, Math.max(8, window.innerWidth - menuWidth - 8)),
    });
  }

  /** 执行“更多”菜单中的操作并关闭菜单。 */
  function choose(action: () => void) {
    setMenu(null);
    action();
  }

  return (
    <li className="flex flex-col gap-3 px-4 py-3.5 transition hover:bg-paper/50 sm:flex-row sm:items-center sm:gap-4">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="min-w-0 truncate text-[14px] font-semibold text-ink">{trip.title}</h3>
          <span className={clsx("rounded-full px-2 py-0.5 text-[9.5px] font-medium", statusClass(trip.status, trip.has_itinerary))}>
            {statusLabel(trip.status, trip.has_itinerary)}
          </span>
          {trip.id === currentTripId && (
            <span className="rounded-full bg-ink px-2 py-0.5 text-[9px] font-medium text-paper">当前</span>
          )}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-ink-soft">
          <span className="inline-flex min-w-0 items-center gap-1 truncate">
            <MapPin className="h-3 w-3 shrink-0" />
            {trip.destination || "目的地待定"}
          </span>
          <span className="inline-flex items-center gap-1">
            <CalendarDays className="h-3 w-3 shrink-0" />
            {trip.start_date ? dateRange(trip.start_date, trip.days) : `${trip.days} 天`}
          </span>
          <span>{trip.days} 天</span>
          <span>{trip.travelers} 人</span>
          <span>更新于 {shortDate(trip.updated_at.slice(0, 10))}</span>
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
        {trip.has_itinerary && (
          <>
            <button
              type="button"
              aria-label={`评价行程：${trip.title}`}
              onClick={() => onFeedback(trip)}
              disabled={Boolean(busyId)}
              className={rowActionClass}
            >
              {busyId === `feedback:${trip.id}` ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <MessageSquareHeart className="h-3 w-3" />
              )}
              评价行程
            </button>
            <button
              type="button"
              aria-label={`存为模板：${trip.title}`}
              onClick={() => onSaveTemplate(trip)}
              disabled={Boolean(busyId)}
              className={rowActionClass}
            >
              {busyId === `save-template:${trip.id}` ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <BookmarkPlus className="h-3 w-3" />
              )}
              存为模板
            </button>
          </>
        )}
        <button
          type="button"
          aria-label={`打开行程：${trip.title}`}
          onClick={() => onOpenTrip(trip.id)}
          disabled={Boolean(busyId)}
          className={primaryRowActionClass}
        >
          {busyId === trip.id ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
          打开 <ArrowRight className="h-3 w-3" />
        </button>
        <button
          ref={moreButtonRef}
          type="button"
          aria-label={`行程更多操作：${trip.title}`}
          aria-haspopup="menu"
          aria-expanded={Boolean(menu)}
          onClick={toggleMenu}
          disabled={Boolean(busyId)}
          className={clsx(rowActionClass, "px-2.5")}
        >
          <MoreHorizontal className="h-3.5 w-3.5" />
          <span className="sr-only">更多</span>
        </button>

        {menu &&
          createPortal(
            <div
              ref={menuRef}
              role="menu"
              aria-label={`${trip.title} 的行程操作`}
              style={{ top: menu.top, left: menu.left }}
              className="fixed z-[70] w-[136px] rounded-xl border border-line bg-surface p-1 text-ink shadow-pop"
            >
              <button
                type="button"
                role="menuitem"
                aria-label={`复制行程：${trip.title}`}
                onClick={() => choose(() => onCopy(trip))}
                disabled={Boolean(busyId)}
                className={menuItemClass}
              >
                <Copy className="h-3 w-3" /> 复制
              </button>
              <button
                type="button"
                role="menuitem"
                aria-label={`重命名行程：${trip.title}`}
                onClick={() => choose(() => onRenameTrip(trip))}
                disabled={Boolean(busyId)}
                className={menuItemClass}
              >
                <PencilLine className="h-3 w-3" /> 重命名
              </button>
              <button
                type="button"
                role="menuitem"
                aria-label={`删除行程：${trip.title}`}
                onClick={() => choose(() => onDeleteTrip(trip))}
                disabled={Boolean(busyId)}
                className={clsx(menuItemClass, "hover:bg-rose-50 hover:text-rose-700")}
              >
                <Trash2 className="h-3 w-3" /> 删除
              </button>
              <button
                type="button"
                role="menuitem"
                aria-label={`分享行程：${trip.title}`}
                onClick={() => choose(() => onShare(trip))}
                disabled={Boolean(busyId) || !trip.has_itinerary}
                className={menuItemClass}
              >
                <Share2 className="h-3 w-3" /> 分享
              </button>
            </div>,
            document.body,
          )}
      </div>
    </li>
  );
}

interface CollaborationRowProps {
  trip: CollaborationTripSummary;
  busyId: string | null;
  onOpen: (tripId: string) => void;
}

/** 协作行程列表中的单条记录。 */
function CollaborationRow({ trip, busyId, onOpen }: CollaborationRowProps) {
  return (
    <li className="flex flex-col gap-3 px-4 py-3.5 transition hover:bg-paper/50 sm:flex-row sm:items-center sm:gap-4">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="min-w-0 truncate text-[14px] font-semibold text-ink">{trip.title}</h3>
          <span
            className={clsx(
              "rounded-full px-2 py-0.5 text-[9.5px] font-medium",
              statusClass(trip.status, trip.status === "ready"),
            )}
          >
            {statusLabel(trip.status, trip.status === "ready")}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-[9.5px] font-medium text-brand-700">
            <Users className="h-2.5 w-2.5" /> 同行
          </span>
          {trip.pending_suggestions > 0 && (
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[9.5px] font-medium text-amber-700">
              {trip.pending_suggestions} 条建议待处理
            </span>
          )}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-ink-soft">
          <span className="inline-flex min-w-0 items-center gap-1 truncate">
            <MapPin className="h-3 w-3 shrink-0" />
            {trip.destination || "目的地待定"}
          </span>
          <span className="inline-flex items-center gap-1">
            <CalendarDays className="h-3 w-3 shrink-0" />
            {trip.start_date ? dateRange(trip.start_date, trip.days) : `${trip.days} 天`}
          </span>
          <span className="truncate">来自 {trip.owner_email}</span>
          <span>更新于 {shortDate(trip.updated_at.slice(0, 10))}</span>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          aria-label={`打开同行行程：${trip.title}`}
          onClick={() => onOpen(trip.id)}
          disabled={Boolean(busyId)}
          className={primaryRowActionClass}
        >
          打开 <ArrowRight className="h-3 w-3" />
        </button>
      </div>
    </li>
  );
}
/** 行程库页面，分组展示行程、模板和协作行程。 */
export function TripLibraryPage({
  trips,
  templates,
  collaborations,
  currentTripId,
  loading,
  templatesLoading,
  collaborationsLoading,
  error,
  templatesError,
  collaborationsError,
  busyId,
  onOpenTrip,
  onCopy,
  onRenameTrip,
  onDeleteTrip,
  onSaveTemplate,
  onShare,
  onFeedback,
  onUseTemplate,
  onDeleteTemplate,
  onOpenCollaboration,
  onCreate,
}: TripLibraryPageProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const normalized = query.trim().toLowerCase();
  const filteredReadyTrips = useMemo(() => {
    if (filter === "drafts" || filter === "templates" || filter === "collaborations") return [];
    return trips.filter((trip) => trip.has_itinerary).filter((trip) => {
      if (!normalized) return true;
      return `${trip.title} ${trip.destination ?? ""}`.toLowerCase().includes(normalized);
    });
  }, [filter, normalized, trips]);

  const filteredDrafts = useMemo(() => {
    if (filter === "trips" || filter === "templates" || filter === "collaborations") return [];
    return trips.filter((trip) => !trip.has_itinerary).filter((trip) => {
      if (!normalized) return true;
      return `${trip.title} ${trip.destination ?? ""}`.toLowerCase().includes(normalized);
    });
  }, [filter, normalized, trips]);

  const filteredTemplates = useMemo(() => {
    if (filter === "trips" || filter === "drafts" || filter === "collaborations") return [];
    return templates.filter((template) => {
      if (!normalized) return true;
      return `${template.name} ${template.destination ?? ""}`.toLowerCase().includes(normalized);
    });
  }, [filter, normalized, templates]);

  const filteredCollaborations = useMemo(() => {
    if (filter !== "all" && filter !== "collaborations") return [];
    return collaborations.filter((trip) => {
      if (!normalized) return true;
      return `${trip.title} ${trip.destination ?? ""} ${trip.owner_email}`
        .toLowerCase()
        .includes(normalized);
    });
  }, [collaborations, filter, normalized]);
  const tabs: Array<{ id: Filter; label: string; count?: number }> = [
    { id: "all", label: "全部", count: trips.length + templates.length + collaborations.length },
    { id: "trips", label: "行程", count: trips.filter((trip) => trip.has_itinerary).length },
    { id: "drafts", label: "草稿", count: trips.filter((trip) => !trip.has_itinerary).length },
    { id: "templates", label: "模板", count: templates.length },
    { id: "collaborations", label: "同行", count: collaborations.length },
  ];

  const empty =
    filteredReadyTrips.length === 0 &&
    filteredDrafts.length === 0 &&
    filteredTemplates.length === 0 &&
    filteredCollaborations.length === 0;

  return (
    <div className="page-in min-h-0 flex-1 overflow-y-auto pb-24 lg:pb-10">
      <div className="mx-auto w-full max-w-[1000px] px-4 py-6 sm:px-7 sm:py-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-eyebrow text-ink-soft">所有内容</p>
            <h1 className="mt-2 font-display text-[30px] leading-tight tracking-tight text-ink sm:text-[36px]">
              行程库
            </h1>
            <p className="mt-2 max-w-xl text-[13px] leading-6 text-ink-muted">
              已生成的行程、还没写完的草稿、私有模板，以及别人分享给你的同行行程，都在这里。复制行程时可以换一个新的出发日期。
            </p>
          </div>
          <button type="button" onClick={onCreate} className="btn btn-primary min-h-[42px] px-4 text-[12px]">
            <Plus className="h-3.5 w-3.5" /> 新建行程
          </button>
        </header>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div role="tablist" aria-label="行程库筛选" className="no-scrollbar flex items-center gap-1 overflow-x-auto rounded-xl bg-paper p-1">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={filter === tab.id}
                onClick={() => setFilter(tab.id)}
                className={clsx(
                  "inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg px-3 text-[12px] font-medium transition",
                  filter === tab.id ? "bg-ink text-paper" : "text-ink-muted hover:bg-paper hover:text-ink",
                )}
              >
                {tab.label}
                <span className={clsx("text-[10px] tabular-nums", filter === tab.id ? "text-paper/55" : "text-ink-soft")}>
                  {tab.count}
                </span>
              </button>
            ))}
          </div>
          <label className="flex min-h-[42px] items-center gap-2 rounded-xl border border-line bg-surface px-3 text-ink-soft focus-within:border-brand-300 sm:w-64">
            <Search className="h-3.5 w-3.5 shrink-0" />
            <input
              aria-label="搜索行程"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索目的地或标题"
              className="min-w-0 flex-1 bg-transparent text-[12px] text-ink outline-none placeholder:text-ink-soft"
            />
          </label>
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[12px] text-rose-700">{error}</div>
        )}
        {templatesError && filter !== "trips" && filter !== "drafts" && filter !== "collaborations" && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[12px] text-rose-700">
            {templatesError}
          </div>
        )}
        {collaborationsError && (filter === "all" || filter === "collaborations") && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[12px] text-rose-700">
            {collaborationsError}
          </div>
        )}

        {loading && (filter === "all" || filter === "trips" || filter === "drafts") ? (
          <div className="flex items-center justify-center gap-2 py-16 text-[12px] text-ink-soft">
            <Loader2 className="h-4 w-4 animate-spin text-brand-600" /> 正在读取行程...
          </div>
        ) : templatesLoading && (filter === "templates" || filter === "all") ? (
          <div className="flex items-center justify-center gap-2 py-16 text-[12px] text-ink-soft">
            <Loader2 className="h-4 w-4 animate-spin text-brand-600" /> 正在读取模板...
          </div>
        ) : collaborationsLoading && (filter === "collaborations" || filter === "all") ? (
          <div className="flex items-center justify-center gap-2 py-16 text-[12px] text-ink-soft">
            <Loader2 className="h-4 w-4 animate-spin text-brand-600" /> 正在读取同行行程...
          </div>
        ) : empty ? (
          <div className="mt-6 rounded-2xl border border-dashed border-line-strong bg-surface/60 px-6 py-14 text-center">
            <LayoutTemplate className="mx-auto h-8 w-8 text-ink-soft" />
            <p className="mt-3 text-[14px] font-medium text-ink">{normalized ? "没有找到匹配的内容" : "这里还是空的"}</p>
            <p className="mx-auto mt-1.5 max-w-sm text-[12px] leading-6 text-ink-muted">
              {normalized ? "换一个关键词试试，或者清空搜索。" : "先创建一份行程，之后可以复制、存成模板或分享给同行人。"}
            </p>
            {!normalized && (
              <button type="button" onClick={onCreate} className="btn btn-primary mt-4 px-4 text-[12px]">
                <Plus className="h-3.5 w-3.5" /> 新建行程
              </button>
            )}
          </div>
        ) : (
          <div className="mt-5 overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
            {filteredReadyTrips.length > 0 && (
              <section aria-label="行程">
                <SectionHeading label="行程" count={filteredReadyTrips.length} />
                <ul className="divide-y divide-line">
                  {filteredReadyTrips.map((trip) => (
                    <TripRow
                      key={trip.id}
                      trip={trip}
                      currentTripId={currentTripId}
                      busyId={busyId}
                      onOpenTrip={onOpenTrip}
                      onCopy={onCopy}
                      onRenameTrip={onRenameTrip}
                      onDeleteTrip={onDeleteTrip}
                      onSaveTemplate={onSaveTemplate}
                      onShare={onShare}
                      onFeedback={onFeedback}
                    />
                  ))}
                </ul>
              </section>
            )}

            {filteredDrafts.length > 0 && (
              <section aria-label="草稿" className="border-t border-line first:border-t-0">
                <SectionHeading label="草稿" count={filteredDrafts.length} />
                <ul className="divide-y divide-line">
                  {filteredDrafts.map((trip) => (
                    <TripRow
                      key={trip.id}
                      trip={trip}
                      currentTripId={currentTripId}
                      busyId={busyId}
                      onOpenTrip={onOpenTrip}
                      onCopy={onCopy}
                      onRenameTrip={onRenameTrip}
                      onDeleteTrip={onDeleteTrip}
                      onSaveTemplate={onSaveTemplate}
                      onShare={onShare}
                      onFeedback={onFeedback}
                    />
                  ))}
                </ul>
              </section>
            )}

            {filteredCollaborations.length > 0 && (
              <section aria-label="同行行程" className="border-t border-line first:border-t-0">
                <SectionHeading label="同行行程" count={filteredCollaborations.length} />
                <ul className="divide-y divide-line">
                  {filteredCollaborations.map((trip) => (
                    <CollaborationRow
                      key={trip.id}
                      trip={trip}
                      busyId={busyId}
                      onOpen={onOpenCollaboration}
                    />
                  ))}
                </ul>
              </section>
            )}
            {filteredTemplates.length > 0 && (
              <section aria-label="私有模板" className="border-t border-line first:border-t-0">
                <SectionHeading label="私有模板" count={filteredTemplates.length} />
                <ul className="divide-y divide-line">
                  {filteredTemplates.map((template) => (
                    <li
                      key={template.id}
                      className="flex flex-col gap-3 px-4 py-3.5 transition hover:bg-paper/50 sm:flex-row sm:items-center sm:gap-4"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="min-w-0 truncate text-[14px] font-semibold text-ink">{template.name}</h3>
                          <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[9.5px] font-medium text-brand-700">模板</span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-ink-soft">
                          <span className="inline-flex min-w-0 items-center gap-1 truncate">
                            <MapPin className="h-3 w-3 shrink-0" />
                            {template.destination || "目的地待定"}
                          </span>
                          <span>{template.days} 天</span>
                          <span>{template.travelers} 人</span>
                          <span>保存于 {shortDate(template.updated_at.slice(0, 10))}</span>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          aria-label={`使用模板：${template.name}`}
                          onClick={() => onUseTemplate(template)}
                          disabled={Boolean(busyId)}
                          className={primaryRowActionClass}
                        >
                          {busyId === `use-template:${template.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                          使用 <ArrowRight className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          aria-label={`删除模板：${template.name}`}
                          onClick={() => onDeleteTemplate(template)}
                          disabled={Boolean(busyId)}
                          className={clsx(rowActionClass, "hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700")}
                        >
                          {busyId === `delete-template:${template.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                          删除
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
