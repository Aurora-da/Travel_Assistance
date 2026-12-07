import { useEffect, useState } from "react";
import clsx from "clsx";
import {
  Bell,
  ChevronRight,
  Database,
  History,
  LogOut,
  Monitor,
  Moon,
  Palette,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { PasswordSecurityPanel } from "./PasswordSecurityPanel";
import { ReminderToggle } from "./ReminderToggle";
import { useTheme, type ThemeMode } from "../../lib/theme";

const SETTINGS_SECTIONS = [
  { id: "account", label: "账号管理", icon: UserRound, keywords: "账号 邮箱 行程 退出 同步" },
  { id: "security", label: "账号安全", icon: ShieldCheck, keywords: "账号 安全 密码 修改 设置" },
  { id: "appearance", label: "外观设置", icon: Palette, keywords: "外观 主题 黑夜 白天 深色 浅色 夜间 跟随系统" },
  { id: "general", label: "通用", icon: SlidersHorizontal, keywords: "语言 显示 版本 通用" },
  { id: "notifications", label: "通知设置", icon: Bell, keywords: "通知 提醒 邮件 每日" },
  { id: "data", label: "数据管理", icon: Database, keywords: "数据 隐私 注销 删除 分享" },
] as const;

type SettingsSection = (typeof SETTINGS_SECTIONS)[number]["id"];

const APPEARANCE_OPTIONS: {
  id: ThemeMode;
  label: string;
  description: string;
  icon: typeof Sun;
}[] = [
  { id: "light", label: "白天模式", description: "始终使用明亮的暖白配色", icon: Sun },
  { id: "dark", label: "黑夜模式", description: "始终使用低亮度深色配色", icon: Moon },
  { id: "system", label: "跟随系统", description: "随操作系统的浅色或深色外观切换", icon: Monitor },
];

interface SettingsDialogProps {
  open: boolean;
  userEmail?: string | null;
  userInitial: string;
  tripId: string;
  tripReady: boolean;
  accountBusy: boolean;
  hasPassword: boolean;
  onPasswordChanged: () => void;
  onClose: () => void;
  onOpenHistory: () => void;
  onLogout: () => void;
  onDeleteAccount: () => void;
}

/** 设置弹窗，集中管理外观、提醒和账号安全等选项。 */
export function SettingsDialog({
  open,
  userEmail,
  userInitial,
  tripId,
  tripReady,
  accountBusy,
  hasPassword,
  onPasswordChanged,
  onClose,
  onOpenHistory,
  onLogout,
  onDeleteAccount,
}: SettingsDialogProps) {
  const [section, setSection] = useState<SettingsSection>("account");
  const [search, setSearch] = useState("");
  const { mode, setMode } = useTheme();

  useEffect(() => {
    if (!open) return;
    setSearch("");
    /** 按下 Escape 时关闭设置弹窗。 */
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open, onClose]);

  if (!open) return null;

  const normalizedSearch = search.trim().toLowerCase();
  const visibleSections = SETTINGS_SECTIONS.filter((item) =>
    `${item.label} ${item.keywords}`.toLowerCase().includes(normalizedSearch),
  );
  const activeSection =
    visibleSections.find((item) => item.id === section)?.id ?? visibleSections[0]?.id;
  const activeLabel = SETTINGS_SECTIONS.find((item) => item.id === activeSection)?.label;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="设置"
        onClick={(event) => event.stopPropagation()}
        className="animate-rise flex h-[min(82dvh,680px)] w-full max-w-[900px] overflow-hidden rounded-[22px] border border-white/10 bg-[#20211f] text-white shadow-[0_32px_90px_-28px_rgba(0,0,0,0.9)]"
      >
        <aside className="flex w-[232px] shrink-0 flex-col border-r border-white/[0.08] bg-[#252623]/70 p-4">
          <div className="flex items-center gap-3 px-1 py-1.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-500/20 text-[13px] font-semibold text-brand-100">
              {userInitial}
            </span>
            <div className="min-w-0">
              <p className="truncate text-[12px] font-medium text-white">
                {userEmail ? userEmail.split("@")[0] : "旅行者"}
              </p>
              <p className="mt-0.5 truncate text-[10.5px] text-white/40">
                {userEmail || "个人账户"}
              </p>
            </div>
          </div>

          <label className="relative mt-4 block">
            <span className="sr-only">搜索设置</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/35" />
            <input
              aria-label="搜索设置"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="搜索"
              className="h-9 w-full rounded-xl border border-white/[0.08] bg-white/[0.05] pl-9 pr-3 text-[12px] text-white outline-none transition placeholder:text-white/30 focus:border-white/20 focus:bg-white/[0.07]"
            />
          </label>

          <nav aria-label="设置分类" className="mt-3 min-h-0 flex-1 space-y-0.5 overflow-y-auto">
            {visibleSections.map((item) => {
              const Icon = item.icon;
              const active = item.id === activeSection;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => setSection(item.id)}
                  className={clsx(
                    "flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-2.5 text-left text-[12px] transition",
                    active
                      ? "bg-white/[0.09] text-white"
                      : "text-white/55 hover:bg-white/[0.05] hover:text-white/85",
                  )}
                >
                  <Icon className={clsx("h-4 w-4", active ? "text-brand-300" : "text-white/35")} />
                  {item.label}
                </button>
              );
            })}
            {visibleSections.length === 0 && (
              <p className="px-2.5 py-3 text-[11px] text-white/35">没有找到相关设置</p>
            )}
          </nav>

          <div className="mt-auto border-t border-white/[0.08] pt-3">
            <p className="px-2 text-[10px] tracking-wide text-white/25">随行 · Travel Agent</p>
          </div>
        </aside>

        <section className="flex min-w-0 flex-1 flex-col bg-[#20211f]">
          <header className="flex h-16 shrink-0 items-center justify-between border-b border-white/[0.08] px-6">
            <div>
              <p className="text-[9.5px] font-semibold uppercase tracking-[0.18em] text-white/30">
                Settings
              </p>
              <h2 className="mt-0.5 text-[16px] font-medium tracking-tight text-white">
                {activeLabel ?? "设置"}
              </h2>
            </div>
            <button
              type="button"
              aria-label="关闭设置"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-white/45 transition hover:bg-white/[0.08] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </header>

          <div className="flex-1 overflow-y-auto px-6 py-5">
            {!activeSection && (
              <div className="flex h-full items-center justify-center text-[12px] text-white/35">
                没有找到相关设置
              </div>
            )}

            {activeSection === "account" && (
              <div>
                <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-white/35">
                  账号与同步
                </h3>
                <div className="mt-2 rounded-2xl border border-white/[0.08] bg-white/[0.035] px-4 py-4">
                  <div className="flex items-center gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-500/20 text-[15px] font-semibold text-brand-100">
                      {userInitial}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium text-white">
                        {userEmail || "未登录"}
                      </p>
                      <p className="mt-1 text-[11px] text-white/40">行程会跨设备同步</p>
                    </div>
                  </div>
                </div>

                <div className="mt-3 overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.035]">
                  <button
                    type="button"
                    onClick={onOpenHistory}
                    className="flex min-h-[48px] w-full items-center gap-3 px-4 text-left text-[12px] text-white/75 transition hover:bg-white/[0.05] hover:text-white"
                  >
                    <History className="h-4 w-4 text-white/40" />
                    <span className="flex-1">我的行程</span>
                    <ChevronRight className="h-3.5 w-3.5 text-white/25" />
                  </button>
                  <div className="mx-4 h-px bg-white/[0.07]" />
                  <button
                    type="button"
                    disabled={accountBusy}
                    onClick={onLogout}
                    className="flex min-h-[48px] w-full items-center gap-3 px-4 text-left text-[12px] text-white/75 transition hover:bg-white/[0.05] hover:text-white disabled:opacity-50"
                  >
                    <LogOut className="h-4 w-4 text-white/40" />
                    <span className="flex-1">{accountBusy ? "正在退出…" : "退出登录"}</span>
                    <ChevronRight className="h-3.5 w-3.5 text-white/25" />
                  </button>
                </div>
              </div>
            )}

            {activeSection === "security" && (
              <PasswordSecurityPanel
                hasPassword={hasPassword}
                onPasswordChanged={onPasswordChanged}
              />
            )}

            {activeSection === "appearance" && (
              <div>
                <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-white/35">
                  界面主题
                </h3>
                <p className="mt-2 px-1 text-[11.5px] leading-5 text-white/45">
                  选择随行的显示配色，设置会保存在当前设备。
                </p>
                <div
                  role="radiogroup"
                  aria-label="外观模式"
                  className="mt-3 overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.035]"
                >
                  {APPEARANCE_OPTIONS.map((option, index) => {
                    const Icon = option.icon;
                    const active = mode === option.id;
                    return (
                      <div key={option.id}>
                        {index > 0 && <div className="mx-4 h-px bg-white/[0.07]" />}
                        <button
                          type="button"
                          role="radio"
                          aria-checked={active}
                          aria-label={option.label}
                          onClick={() => setMode(option.id)}
                          className={clsx(
                            "flex min-h-[58px] w-full items-center gap-3 px-4 text-left transition",
                            active ? "bg-white/[0.06]" : "hover:bg-white/[0.04]",
                          )}
                        >
                          <span
                            className={clsx(
                              "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border",
                              active
                                ? "border-brand-400/40 bg-brand-500/15 text-brand-200"
                                : "border-white/[0.08] bg-white/[0.03] text-white/45",
                            )}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span
                              className={clsx(
                                "block text-[12.5px]",
                                active ? "text-white" : "text-white/75",
                              )}
                            >
                              {option.label}
                            </span>
                            <span className="mt-0.5 block text-[10.5px] text-white/35">
                              {option.description}
                            </span>
                          </span>
                          <span
                            className={clsx(
                              "flex h-4 w-4 shrink-0 items-center justify-center rounded-full border",
                              active ? "border-brand-400 bg-brand-500" : "border-white/20",
                            )}
                          >
                            {active && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
                <p className="mt-3 px-1 text-[10.5px] leading-5 text-white/30">
                  跟随系统会随操作系统的浅色或深色外观自动切换。
                </p>
              </div>
            )}
            {activeSection === "general" && (
              <div>
                <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-white/35">
                  偏好设置
                </h3>
                <div className="mt-2 overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.035]">
                  {[
                    ["界面语言", "中文（简体）"],
                    ["默认工作区", "行程"],
                    ["发送方式", "Enter 发送"],
                    ["当前版本", "Beta"],
                  ].map(([label, value], index) => (
                    <div key={label}>
                      {index > 0 && <div className="mx-4 h-px bg-white/[0.07]" />}
                      <div className="flex min-h-[44px] items-center justify-between gap-4 px-4 text-[12px]">
                        <span className="text-white/75">{label}</span>
                        <span className="text-white/40">{value}</span>
                      </div>
                    </div>
                  ))}
                </div>
                <p className="mt-3 px-1 text-[10.5px] leading-5 text-white/30">
                  当前版本提供基础偏好信息，后续会继续补充更多可调整选项。
                </p>
              </div>
            )}

            {activeSection === "notifications" && (
              <div>
                <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-white/35">
                  通知
                </h3>
                <div className="mt-2 overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.035]">
                  <ReminderToggle tripId={tripId} ready={tripReady} />
                </div>
              </div>
            )}

            {activeSection === "data" && (
              <div>
                <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-white/35">
                  数据与隐私
                </h3>
                <div className="mt-2 rounded-2xl border border-white/[0.08] bg-white/[0.035] px-4 py-4">
                  <p className="text-[12px] leading-6 text-white/60">
                    行程、分享链接与对话记录仅与当前账号关联。注销账号会永久删除该账号下的全部数据。
                  </p>
                </div>
                <button
                  type="button"
                  disabled={accountBusy}
                  onClick={onDeleteAccount}
                  className="mt-3 flex min-h-[46px] w-full items-center gap-3 rounded-2xl border border-rose-400/20 bg-rose-500/[0.08] px-4 text-left text-[12px] text-rose-300 transition hover:bg-rose-500/[0.14] disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" />
                  注销账户并删除数据
                </button>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
