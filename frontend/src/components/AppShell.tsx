import type { ReactNode } from "react";
import clsx from "clsx";
import { Home, Library, Map, Plus, Route, UserRound } from "lucide-react";
import { BrandLockup, BrandMark } from "./BrandMark";

export type AppPage = "home" | "plan" | "trip" | "library";

const NAV_ITEMS: Array<{ id: AppPage; label: string; icon: typeof Home }> = [
  { id: "home", label: "工作台", icon: Home },
  { id: "plan", label: "规划", icon: Route },
  { id: "trip", label: "行程", icon: Map },
  { id: "library", label: "行程库", icon: Library },
];

interface AppShellProps {
  activePage: AppPage;
  onNavigate: (page: AppPage) => void;
  onCreate: () => void;
  onOpenAccount: () => void;
  userEmail?: string | null;
  userInitial: string;
  tripCount?: number;
  children: ReactNode;
}

/**
 * Desktop keeps a compact dark rail; small screens get a top brand bar plus a
 * four-item bottom navigation. Page content owns its own scroll container.
 */
export function AppShell({
  activePage,
  onNavigate,
  onCreate,
  onOpenAccount,
  userEmail,
  userInitial,
  tripCount,
  children,
}: AppShellProps) {
  return (
    <div className="flex h-[100dvh] overflow-hidden bg-paper">
      <a href="#workspace" className="skip-link">
        跳到主要内容
      </a>

      <aside className="rail-surface relative hidden w-[228px] shrink-0 flex-col px-3.5 py-5 lg:flex">
        <button
          type="button"
          onClick={() => onNavigate("home")}
          aria-label="随行工作台"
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

        <nav aria-label="主导航" className="mt-8 space-y-1">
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
                    ? "bg-[#fbfaf7] text-ink shadow-[0_10px_24px_-18px_rgba(0,0,0,0.8)]"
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

        <div className="mt-auto space-y-3 pt-6">
          <button
            type="button"
            onClick={onCreate}
            className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.07] px-3 text-[12.5px] font-medium text-white transition hover:border-white/20 hover:bg-white/[0.12]"
          >
            <Plus className="h-4 w-4 text-brand-300" /> 新建行程
          </button>

          <button
            type="button"
            aria-label="账户菜单"
            aria-haspopup="dialog"
            onClick={onOpenAccount}
            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition hover:bg-white/[0.07]"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-500/20 text-[13px] font-semibold text-brand-100">
              {userInitial}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12px] font-medium text-white/90">
                {userEmail ? userEmail.split("@")[0] : "旅行者"}
              </span>
              <span className="mt-0.5 block text-[10px] text-white/40">
                {typeof tripCount === "number" ? `已同步 ${tripCount} 份行程` : "账号同步已开启"}
              </span>
            </span>
            <UserRound className="h-3.5 w-3.5 shrink-0 text-white/35" />
          </button>
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-line bg-paper/90 px-4 backdrop-blur lg:hidden">
          <button type="button" onClick={() => onNavigate("home")} aria-label="返回工作台">
            <BrandLockup markClassName="h-8 w-8" />
          </button>
          <button
            type="button"
            aria-label="打开账户"
            onClick={onOpenAccount}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-ink text-[12px] font-semibold text-white"
          >
            {userInitial}
          </button>
        </header>

        <main id="workspace" className="flex min-h-0 flex-1 flex-col">
          {children}
        </main>

        <nav
          aria-label="移动端导航"
          className="shrink-0 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
        >
          <div className="grid h-[64px] grid-cols-4">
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
