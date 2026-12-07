import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import clsx from "clsx";
import {
  ChevronRight,
  HelpCircle,
  History,
  Library,
  LogOut,
  Map,
  MoreHorizontal,
  PencilLine,
  Plus,
  Settings,
  Trash2,
} from "lucide-react";
import { tripTitleForDisplay } from "../../lib/format";
import type { TripSummary } from "../../types";
import { BrandLockup, BrandMark } from "../ui/BrandMark";

export type AppPage = "trip" | "library";

const RAIL_WIDTH_STORAGE_KEY = "ta_rail_width";
const RAIL_DEFAULT_WIDTH = 228;
const RAIL_MIN_WIDTH = 200;
const RAIL_MAX_WIDTH = 360;

// 将侧栏宽度限制在可用区间，无效值回退到默认宽度。
/** 把侧栏宽度限制在允许的最小值和最大值之间。 */
function clampRailWidth(value: number): number {
  if (!Number.isFinite(value)) return RAIL_DEFAULT_WIDTH;
  return Math.min(RAIL_MAX_WIDTH, Math.max(RAIL_MIN_WIDTH, Math.round(value)));
}

/** 从本地存储读取用户上次设置的侧栏宽度。 */
function readStoredRailWidth(): number {
  if (typeof window === "undefined") return RAIL_DEFAULT_WIDTH;
  try {
    const stored = Number(window.localStorage.getItem(RAIL_WIDTH_STORAGE_KEY));
    return stored ? clampRailWidth(stored) : RAIL_DEFAULT_WIDTH;
  } catch {
    return RAIL_DEFAULT_WIDTH;
  }
}

/** 把侧栏宽度保存到本地存储。 */
function persistRailWidth(width: number) {
  try {
    window.localStorage.setItem(RAIL_WIDTH_STORAGE_KEY, String(width));
  } catch {
    // 存储上下文被阻止时不应影响侧栏缩放。
  }
}

const NAV_ITEMS: Array<{ id: AppPage; label: string; icon: typeof Map }> = [
  { id: "trip", label: "行程", icon: Map },
  { id: "library", label: "行程库", icon: Library },
];

type RecentMenuState = {
  id: string;
  trip: TripSummary;
  top: number;
  left: number;
};

type AccountMenuPosition = {
  top?: number;
  bottom?: number;
  left: number;
};

interface AppShellProps {
  activePage: AppPage;
  onNavigate: (page: AppPage) => void;
  onCreate: () => void;
  onOpenSettings: () => void;
  onOpenHistory: () => void;
  onOpenFeedback: () => void;
  onLogout: () => void;
  accountBusy?: boolean;
  recentTrips?: TripSummary[];
  recentTripsLoading?: boolean;
  currentTripId?: string | null;
  onSelectRecentTrip?: (tripId: string) => void;
  onRenameRecentTrip?: (trip: TripSummary) => void;
  onDeleteRecentTrip?: (trip: TripSummary) => void;
  userEmail?: string | null;
  userInitial: string;
  children: ReactNode;
}

/**
 * 桌面端使用紧凑的深色侧栏；小屏幕使用顶部品牌栏和
 * 两个底部导航项。页面内容拥有自己的滚动容器。
 */
export function AppShell({
  activePage,
  onNavigate,
  onCreate,
  onOpenSettings,
  onOpenHistory,
  onOpenFeedback,
  onLogout,
  accountBusy = false,
  recentTrips = [],
  recentTripsLoading = false,
  currentTripId,
  onSelectRecentTrip,
  onRenameRecentTrip,
  onDeleteRecentTrip,
  userEmail,
  userInitial,
  children,
}: AppShellProps) {
  const [recentMenu, setRecentMenu] = useState<RecentMenuState | null>(null);
  const [accountMenu, setAccountMenu] = useState<AccountMenuPosition | null>(null);
  const [railWidth, setRailWidth] = useState(readStoredRailWidth);
  const railWidthRef = useRef(railWidth);
  const railDragRef = useRef<{ pointerId: number; startX: number; startWidth: number } | null>(null);

  useEffect(() => {
    railWidthRef.current = railWidth;
  }, [railWidth]);

  useEffect(
    () => () => {
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
    },
    [],
  );

  /** 提交拖拽后的侧栏宽度并持久化。 */
  function commitRailWidth(next: number) {
    const width = clampRailWidth(next);
    setRailWidth(width);
    persistRailWidth(width);
  }

  /** 开始拖拽调整侧栏宽度。 */
  function startRailResize(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    railDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth: railWidth,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";
  }

  /** 拖拽过程中实时更新侧栏宽度。 */
  function moveRailResize(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = railDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    setRailWidth(clampRailWidth(drag.startWidth + event.clientX - drag.startX));
  }

  /** 结束拖拽并保存最终宽度。 */
  function endRailResize(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = railDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    railDragRef.current = null;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    document.body.style.userSelect = "";
    document.body.style.cursor = "";
    persistRailWidth(railWidthRef.current);
  }

  /** 支持用键盘左右键调整侧栏宽度。 */
  function handleRailKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      commitRailWidth(railWidth + (event.key === "ArrowRight" ? 16 : -16));
    } else if (event.key === "Home") {
      event.preventDefault();
      commitRailWidth(RAIL_DEFAULT_WIDTH);
    }
  }

  useEffect(() => {
    if (!recentMenu) return;
    /** 关闭侧栏中的账户菜单。 */
    const closeMenu = () => setRecentMenu(null);
    /** 点击菜单外部时关闭菜单。 */
    const closeOnOutside = (event: PointerEvent) => {
      const target = event.target as Element | null;
      const owner = target?.closest<HTMLElement>("[data-recent-menu]");
      if (owner?.dataset.recentMenu === recentMenu.id) return;
      closeMenu();
    };
    /** 按下 Escape 时关闭菜单。 */
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeMenu();
    };
    document.addEventListener("pointerdown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    window.addEventListener("resize", closeMenu);
    window.addEventListener("scroll", closeMenu, true);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("resize", closeMenu);
      window.removeEventListener("scroll", closeMenu, true);
    };
  }, [recentMenu]);
  useEffect(() => {
    if (!accountMenu) return;
    /** 关闭侧栏中的账户菜单。 */
    const closeMenu = () => setAccountMenu(null);
    /** 点击菜单外部时关闭菜单。 */
    const closeOnOutside = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (target?.closest("[data-account-menu]")) return;
      closeMenu();
    };
    /** 按下 Escape 时关闭菜单。 */
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeMenu();
    };
    document.addEventListener("pointerdown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    window.addEventListener("resize", closeMenu);
    window.addEventListener("scroll", closeMenu, true);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("resize", closeMenu);
      window.removeEventListener("scroll", closeMenu, true);
    };
  }, [accountMenu]);

  /** 切换侧栏账户菜单的展开状态。 */
  function toggleAccountMenu(event: ReactMouseEvent<HTMLButtonElement>) {
    if (accountMenu) {
      setAccountMenu(null);
      return;
    }
    setRecentMenu(null);
    const rect = event.currentTarget.getBoundingClientRect();
    const width = Math.min(232, window.innerWidth - 16);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    if (rect.top > window.innerHeight / 2) {
      setAccountMenu({ left, bottom: window.innerHeight - rect.top + 8 });
    } else {
      setAccountMenu({ left, top: rect.bottom + 8 });
    }
  }

  return (
    <div className="flex h-[100dvh] overflow-hidden bg-paper">
      <a href="#workspace" className="skip-link">
        跳到主要内容
      </a>

      <aside
        className="rail-surface relative hidden shrink-0 flex-col px-3.5 py-5 lg:flex"
        style={{ width: `${railWidth}px` }}
      >
        <button
          type="button"
          onClick={() => onNavigate("trip")}
          aria-label="返回行程"
          className="flex items-center gap-3 rounded-xl px-2 py-1.5 text-left transition hover:bg-white/[0.06]"
        >
          <BrandMark variant="inverse" className="h-10 w-10" />
          <span className="min-w-0">
            <span className="block font-display text-[22px] leading-none tracking-tight text-white">随行</span>
            <span className="mt-1 block text-[9px] font-medium uppercase tracking-[0.2em] text-white/40">
              Travel Agent
            </span>
          </span>
        </button>

        <button
          type="button"
          onClick={onCreate}
          className="mt-6 flex min-h-[44px] w-full items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.07] px-3 text-[12.5px] font-medium text-white transition hover:border-white/20 hover:bg-white/[0.12]"
        >
          <Plus className="h-4 w-4 text-brand-300" /> 新建行程
        </button>

        <nav aria-label="主导航" className="mt-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => onNavigate(item.id)}
                className={clsx(
                  "flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-[13px] font-medium transition",
                  active
                    ? "rail-nav-active shadow-[0_10px_24px_-18px_rgba(0,0,0,0.8)]"
                    : "text-white/60 hover:bg-white/[0.07] hover:text-white",
                )}
              >
                <Icon className={clsx("h-4 w-4", active ? "text-brand-600" : "text-white/45")} />
                {item.label}
                {active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-brand-500" />}
              </button>
            );
          })}
        </nav>

        <section
          aria-label="最近行程"
          className="mt-5 flex min-h-0 flex-1 flex-col"
        >
          <p className="px-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/30">
            最近
          </p>
          {recentTrips.length > 0 ? (
            <div className="mt-1.5 min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-0.5 [scrollbar-width:thin]">
              {recentTrips.map((item) => {
                const current = item.id === currentTripId;
                const menuOpen = recentMenu?.id === item.id;
                return (
                  <div key={item.id} data-recent-menu={item.id}>
                    <div
                      className={clsx(
                        "group flex items-stretch rounded-lg transition",
                        current ? "bg-white/[0.1]" : "hover:bg-white/[0.06]",
                      )}
                    >
                      <button
                        type="button"
                        title={item.title}
                        onClick={() => onSelectRecentTrip?.(item.id)}
                        className={clsx(
                          "flex min-h-[34px] min-w-0 flex-1 items-center gap-2 rounded-l-lg px-2.5 text-left text-[12px] transition",
                          current ? "text-white" : "text-white/55 group-hover:text-white",
                        )}
                      >
                        <span
                          className={clsx(
                            "h-1.5 w-1.5 shrink-0 rounded-full",
                            current ? "bg-brand-400" : "bg-white/25",
                          )}
                        />
                        <span className="min-w-0 flex-1 truncate">
                          {tripTitleForDisplay(item.title)}
                        </span>
                        {item.status === "draft" && (
                          <span className="shrink-0 rounded bg-white/[0.08] px-1.5 py-0.5 text-[9px] text-white/45">
                            草稿
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        aria-label={`更多操作：${item.title}`}
                        aria-haspopup="menu"
                        aria-expanded={menuOpen}
                        onClick={(event) => {
                          if (menuOpen) {
                            setRecentMenu(null);
                            return;
                          }
                          setAccountMenu(null);
                          const rect = event.currentTarget.getBoundingClientRect();
                          setRecentMenu({
                            id: item.id,
                            trip: item,
                            top: Math.max(8, Math.min(rect.top - 4, window.innerHeight - 88)),
                            left: Math.min(rect.right + 8, window.innerWidth - 128),
                          });
                        }}
                        className={clsx(
                          "flex w-7 shrink-0 items-center justify-center rounded-r-lg text-white/35 transition hover:bg-white/[0.08] hover:text-white focus-visible:opacity-100 group-hover:opacity-100",
                          menuOpen ? "opacity-100" : "opacity-0",
                        )}
                      >
                        <MoreHorizontal className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="mt-2 px-2.5 text-[11px] leading-5 text-white/30">
              {recentTripsLoading ? "正在加载..." : "还没有其他行程"}
            </p>
          )}
        </section>

        {recentMenu &&
          createPortal(
            <div
              data-recent-menu={recentMenu.id}
              role="menu"
              aria-label={`${recentMenu.trip.title} 的更多操作`}
              style={{ top: recentMenu.top, left: recentMenu.left }}
              className="fixed z-[60] w-[116px] rounded-lg border border-white/10 bg-[#2a2b28] p-1 shadow-xl"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const trip = recentMenu.trip;
                  setRecentMenu(null);
                  onRenameRecentTrip?.(trip);
                }}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[11.5px] text-white/75 transition hover:bg-white/[0.08] hover:text-white"
              >
                <PencilLine className="h-3 w-3" /> 重命名
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const trip = recentMenu.trip;
                  setRecentMenu(null);
                  onDeleteRecentTrip?.(trip);
                }}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[11.5px] text-rose-300 transition hover:bg-rose-500/10 hover:text-rose-200"
              >
                <Trash2 className="h-3 w-3" /> 删除
              </button>
            </div>,
            document.body,
          )}

        {accountMenu &&
          createPortal(
            <div
              data-account-menu
              role="menu"
              aria-label="账户菜单"
              style={{ top: accountMenu.top, bottom: accountMenu.bottom, left: accountMenu.left }}
              className="fixed z-[75] w-[232px] max-w-[calc(100vw-16px)] rounded-2xl border border-white/10 bg-[#252623] p-1.5 text-white shadow-[0_24px_60px_-20px_rgba(0,0,0,0.85)]"
            >
              <div className="px-2.5 pb-2 pt-1.5">
                <p className="truncate text-[12.5px] font-medium text-white">
                  {userEmail || "旅行者"}
                </p>
                <p className="mt-0.5 text-[10.5px] text-white/40">个人账户</p>
              </div>
              <div className="my-1 h-px bg-white/[0.08]" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAccountMenu(null);
                  onOpenSettings();
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[12px] text-white/75 transition hover:bg-white/[0.08] hover:text-white"
              >
                <Settings className="h-4 w-4 text-white/45" />
                <span className="flex-1">设置</span>
                <ChevronRight className="h-3.5 w-3.5 text-white/25" />
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAccountMenu(null);
                  onOpenHistory();
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[12px] text-white/75 transition hover:bg-white/[0.08] hover:text-white"
              >
                <History className="h-4 w-4 text-white/45" />
                <span className="flex-1">我的行程</span>
                <ChevronRight className="h-3.5 w-3.5 text-white/25" />
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAccountMenu(null);
                  onOpenFeedback();
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[12px] text-white/75 transition hover:bg-white/[0.08] hover:text-white"
              >
                <HelpCircle className="h-4 w-4 text-white/45" />
                <span className="flex-1">帮助与反馈</span>
                <ChevronRight className="h-3.5 w-3.5 text-white/25" />
              </button>
              <div className="my-1 h-px bg-white/[0.08]" />
              <button
                type="button"
                role="menuitem"
                disabled={accountBusy}
                onClick={() => {
                  setAccountMenu(null);
                  onLogout();
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[12px] text-rose-300 transition hover:bg-rose-500/10 hover:text-rose-200 disabled:opacity-50"
              >
                <LogOut className="h-4 w-4" />
                {accountBusy ? "正在退出…" : "退出登录"}
              </button>
            </div>,
            document.body,
          )}

        <div className="mt-auto border-t border-white/[0.07] pt-3">
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="打开账户菜单"
              aria-haspopup="menu"
              aria-expanded={Boolean(accountMenu)}
              onClick={toggleAccountMenu}
              className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition hover:bg-white/[0.07]"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-500/20 text-[13px] font-semibold text-brand-100">
                {userInitial}
              </span>
              <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-white/90">
                {userEmail ? userEmail.split("@")[0] : "旅行者"}
              </span>
            </button>
            <button
              type="button"
              aria-label="打开设置"
              aria-haspopup="dialog"
              onClick={() => {
                setAccountMenu(null);
                onOpenSettings();
              }}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white/35 transition hover:bg-white/[0.08] hover:text-white"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div
          role="separator"
          aria-label="调整侧边栏宽度"
          aria-orientation="vertical"
          aria-valuenow={railWidth}
          aria-valuemin={RAIL_MIN_WIDTH}
          aria-valuemax={RAIL_MAX_WIDTH}
          tabIndex={0}
          title="拖动调整宽度，双击恢复默认"
          onPointerDown={startRailResize}
          onPointerMove={moveRailResize}
          onPointerUp={endRailResize}
          onPointerCancel={endRailResize}
          onDoubleClick={() => commitRailWidth(RAIL_DEFAULT_WIDTH)}
          onKeyDown={handleRailKeyDown}
          className="group absolute right-0 top-0 z-20 hidden h-full w-1.5 cursor-col-resize touch-none focus-visible:outline-none lg:block"
        >
          <span className="absolute inset-y-0 right-0 w-px bg-white/10 transition group-hover:bg-brand-400/70 group-focus-visible:bg-brand-400/70" />
          <span className="absolute bottom-4 right-0 top-4 w-0.5 rounded-full bg-white/10 transition group-hover:bg-brand-400/60 group-focus-visible:bg-brand-400/60" />
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-line bg-paper/90 px-4 backdrop-blur lg:hidden">
          <button type="button" onClick={() => onNavigate("trip")} aria-label="返回行程">
            <BrandLockup markClassName="h-8 w-8" />
          </button>
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="打开设置"
              onClick={() => {
                setAccountMenu(null);
                onOpenSettings();
              }}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-ink-soft transition hover:bg-paper hover:text-ink"
            >
              <Settings className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="打开账户菜单"
              aria-haspopup="menu"
              aria-expanded={Boolean(accountMenu)}
              onClick={toggleAccountMenu}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-ink text-[12px] font-semibold text-paper"
            >
              {userInitial}
            </button>
          </div>
        </header>

        <main id="workspace" className="flex min-h-0 flex-1 flex-col">
          {children}
        </main>

        <nav
          aria-label="移动端导航"
          className="shrink-0 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
        >
          <div className="grid h-[64px] grid-cols-2">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => onNavigate(item.id)}
                  className={clsx(
                    "flex flex-col items-center justify-center gap-1 text-[10.5px] font-medium transition",
                    active ? "text-ink" : "text-ink-soft hover:text-ink",
                  )}
                >
                  <Icon className={clsx("h-[19px] w-[19px]", active && "text-brand-600")} />
                  {item.label}
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
}
