import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Check,
  Clipboard,
  Compass,
  ExternalLink,
  Loader2,
  MessageCircle,
  Plane,
  Route,
  Share2,
  X,
} from "lucide-react";
import clsx from "clsx";
import type { ItineraryOperation, Message, Trip, TripIntake } from "../types";
import {
  ApiError,
  createTrip,
  getConfig,
  getTrip,
  patchItinerary,
  shareTrip,
  streamChat,
  undoTrip,
} from "../api";
import { applyChatEvent, initialChatState, type ChatState } from "../lib/sse";
import { defaultStartDate, missingIntakeFields } from "../lib/format";
import { ChatPanel } from "../components/ChatPanel";
import { ItineraryPanel } from "../components/ItineraryPanel";

const STORAGE_KEY = "ta_trip_id";

function initialIntake(): TripIntake {
  return {
    departure_city: "上海",
    destination: null,
    start_date: defaultStartDate(14),
    days: 3,
    travelers: 2,
    budget_level: "comfort",
    budget_total: null,
    pace: "balanced",
    interests: ["美食", "人文"],
    notes: null,
  };
}

type Toast = { type: "success" | "error" | "info"; message: string };
type MobileTab = "chat" | "itinerary";

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-700 text-white shadow-sm">
        <Compass className="h-5 w-5" />
      </div>
      <div>
        <p className="flex items-baseline gap-1.5 text-base font-semibold tracking-tight text-slate-900">
          随行
          <span className="rounded-full bg-brand-50 px-1.5 py-0.5 text-[9px] font-medium text-brand-700">Agent</span>
        </p>
        <p className="text-[10px] text-slate-400">把想去的地方，变成走得通的行程</p>
      </div>
    </div>
  );
}

function BootScreen({ error, onRetry }: { error?: string | null; onRetry: () => void }) {
  return (
    <div className="hero-grid flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-card">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-700 text-white">
          <Plane className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-lg font-semibold text-slate-900">随行旅行助手</h1>
        {error ? (
          <>
            <p className="mt-2 text-sm leading-relaxed text-rose-600">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-5 w-full rounded-xl bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-800"
            >
              重新连接
            </button>
          </>
        ) : (
          <p className="mt-2 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-brand-600" />
            正在准备你的旅行工作台...
          </p>
        )}
      </div>
    </div>
  );
}

export function MainApp() {
  const booted = useRef(false);
  const [trip, setTrip] = useState<Trip | null>(null);
  const [intake, setIntake] = useState<TripIntake>(initialIntake);
  const [messages, setMessages] = useState<Message[]>([]);
  const [chatState, setChatState] = useState<ChatState>(initialChatState);
  const [loading, setLoading] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editBusy, setEditBusy] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<MobileTab>("chat");
  const [toast, setToast] = useState<Toast | null>(null);
  const [share, setShare] = useState<{ token: string; url: string } | null>(null);
  const [shareBusy, setShareBusy] = useState(false);

  const configQuery = useQuery({ queryKey: ["config"], queryFn: getConfig, retry: 0 });

  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    void boot();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!trip) return;
    setIntake(trip.intake);
    setMessages(trip.messages);
  }, [trip]);

  async function boot() {
    setLoading(true);
    setBootError(null);
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        try {
          const existing = await getTrip(stored);
          setTrip(existing);
          setIntake(existing.intake);
          setMessages(existing.messages);
          setLoading(false);
          return;
        } catch {
          localStorage.removeItem(STORAGE_KEY);
        }
      }
      const created = await createTrip(initialIntake());
      localStorage.setItem(STORAGE_KEY, created.id);
      setTrip(created);
      setIntake(created.intake);
      setMessages(created.messages);
      setLoading(false);
    } catch (error) {
      setBootError(error instanceof Error ? error.message : "初始化失败，请稍后重试");
      setLoading(false);
    }
  }

  function showToast(message: string, type: Toast["type"] = "success") {
    setToast({ type, message });
  }

  async function sendChat(
    text: string,
    options: { forceGenerate?: boolean; intakePatch?: Partial<TripIntake>; successMessage?: string } = {},
  ) {
    if (!trip || busy) return;
    setBusy(true);
    setChatError(null);
    setChatState(initialChatState);
    setMessages((current) => [
      ...current,
      {
        id: -Date.now(),
        role: "user",
        content: text || "（更新了旅行信息）",
        created_at: new Date().toISOString(),
      },
    ]);

    let finalTrip: Trip | null = null;
    let streamError: string | null = null;

    try {
      await streamChat(
        trip.id,
        {
          message: text,
          intake_patch: options.intakePatch ?? null,
          force_generate: options.forceGenerate ?? false,
        },
        (event) => {
          setChatState((current) => applyChatEvent(current, event));
          if (event.event === "itinerary" && event.data.itinerary) {
            const snapshot = event.data.itinerary;
            const version = Number(event.data.version ?? 0);
            setTrip((current) =>
              current
                ? { ...current, itinerary: snapshot as Trip["itinerary"], version, status: "ready" }
                : current,
            );
          }
          if (event.event === "done" && event.data.trip) {
            finalTrip = event.data.trip as Trip;
          }
          if (event.event === "error") {
            streamError = String(event.data.message ?? "生成失败，请重试");
          }
        },
      );
    } catch (error) {
      streamError =
        error instanceof ApiError
          ? [error.message, ...error.issues].join("；")
          : error instanceof Error
            ? error.message
            : "请求失败，请稍后重试";
    } finally {
      setBusy(false);
      setChatState((current) => ({ ...current, finished: true, status: "" }));
      if (finalTrip) {
        const latest = finalTrip as Trip;
        setTrip(latest);
        setIntake(latest.intake);
        setMessages(latest.messages);
        localStorage.setItem(STORAGE_KEY, latest.id);
        if (latest.itinerary) setMobileTab("itinerary");
      } else {
        try {
          const latest = await getTrip(trip.id);
          setTrip(latest);
        } catch {
          // keep the locally visible conversation; the error banner explains the failure.
        }
      }
      if (streamError) {
        setChatError(streamError);
      } else if (options.successMessage) {
        showToast(options.successMessage);
      }
      setConflict(null);
    }
  }

  function handleGenerate() {
    if (!intake.destination || !intake.start_date) {
      showToast("请先补充目的地和出发日期", "error");
      return;
    }
    void sendChat("按这些信息开始生成行程", {
      forceGenerate: true,
      intakePatch: intake,
      successMessage: "行程已生成，可以手动微调或继续对话修改",
    });
  }

  function handleSave() {
    void sendChat("更新旅行信息", {
      intakePatch: intake,
      successMessage: "旅行信息已更新",
    });
  }

  function handleIntakeChange(patch: Partial<TripIntake>) {
    setIntake((current) => ({ ...current, ...patch }));
  }

  async function handleEdit(operations: ItineraryOperation[]) {
    if (!trip || editBusy) return;
    setEditBusy(true);
    setConflict(null);
    try {
      const updated = await patchItinerary(trip.id, trip.version, operations);
      setTrip(updated);
      showToast("行程已更新，可随时撤销");
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setConflict(error.message || "行程已更新，请刷新后再试");
      } else if (error instanceof ApiError) {
        showToast([error.message, ...error.issues].filter(Boolean).join("；"), "error");
      } else {
        showToast(error instanceof Error ? error.message : "修改失败，请重试", "error");
      }
    } finally {
      setEditBusy(false);
    }
  }

  async function handleUndo() {
    if (!trip || editBusy) return;
    setEditBusy(true);
    setConflict(null);
    try {
      const updated = await undoTrip(trip.id);
      setTrip(updated);
      showToast("已撤销到上一个版本");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "没有可撤销的历史版本", "error");
    } finally {
      setEditBusy(false);
    }
  }

  async function handleShare() {
    if (!trip || shareBusy) return;
    setShareBusy(true);
    try {
      const result = await shareTrip(trip.id);
      setShare(result);
      setTrip((current) =>
        current ? { ...current, share_token: result.token, share_url: result.url } : current,
      );
    } catch (error) {
      showToast(error instanceof Error ? error.message : "分享链接创建失败", "error");
    } finally {
      setShareBusy(false);
    }
  }

  async function refreshTrip() {
    if (!trip) return;
    try {
      const latest = await getTrip(trip.id);
      setTrip(latest);
      setConflict(null);
      showToast("已同步到最新版本");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "刷新失败", "error");
    }
  }

  async function copyShareUrl() {
    if (!share) return;
    try {
      await navigator.clipboard.writeText(share.url);
      showToast("分享链接已复制");
    } catch {
      showToast("复制失败，请手动选择链接", "error");
    }
  }

  if (loading) return <BootScreen onRetry={() => window.location.reload()} />;
  if (bootError || !trip) {
    return <BootScreen error={bootError || "无法加载行程"} onRetry={() => window.location.reload()} />;
  }

  const sharedView = Boolean(trip.itinerary && trip.share_url);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-[68px] max-w-[1480px] items-center justify-between gap-3 px-3 sm:px-5 lg:px-6">
          <Brand />
          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full bg-slate-50 px-2.5 py-1 text-[10px] text-slate-400 md:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> 小范围内测 · 匿名会话
            </span>
            <div className="flex rounded-xl bg-slate-100 p-0.5 lg:hidden">
              <button
                type="button"
                onClick={() => setMobileTab("chat")}
                className={clsx(
                  "flex items-center gap-1 rounded-[10px] px-2.5 py-1.5 text-[11px] font-medium transition",
                  mobileTab === "chat" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500",
                )}
              >
                <MessageCircle className="h-3.5 w-3.5" /> 对话
              </button>
              <button
                type="button"
                onClick={() => setMobileTab("itinerary")}
                className={clsx(
                  "flex items-center gap-1 rounded-[10px] px-2.5 py-1.5 text-[11px] font-medium transition",
                  mobileTab === "itinerary" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500",
                )}
              >
                <Route className="h-3.5 w-3.5" /> 行程
                {trip.itinerary && <span className="h-1.5 w-1.5 rounded-full bg-brand-600" />}
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-[1480px] gap-3 px-3 py-3 sm:px-5 lg:grid-cols-[400px_minmax(0,1fr)] lg:items-start lg:gap-4 lg:px-6 lg:py-4">
        <div
          className={clsx(
            "min-h-0 h-[calc(100dvh-84px)] lg:sticky lg:top-[84px] lg:h-[calc(100vh-100px)]",
            mobileTab === "chat" ? "block" : "hidden lg:block",
          )}
        >
          <ChatPanel
            trip={trip}
            intake={intake}
            missingFields={missingIntakeFields(intake)}
            maxDays={configQuery.data?.max_days ?? 7}
            messages={messages}
            chatState={chatState}
            busy={busy}
            error={chatError}
            onSend={(text) => void sendChat(text)}
            onIntakeChange={handleIntakeChange}
            onSave={handleSave}
            onGenerate={handleGenerate}
          />
        </div>

        <div className={clsx("min-w-0", mobileTab === "itinerary" ? "block" : "hidden lg:block")}>
          <ItineraryPanel
            tripId={trip.id}
            plan={trip.itinerary}
            intake={intake}
            editable
            busy={editBusy || busy}
            amapKey={configQuery.data?.amap_js_key}
            securityCode={configQuery.data?.amap_security_code}
            conflict={conflict}
            onEdit={(operations) => void handleEdit(operations)}
            onUndo={() => void handleUndo()}
            onShare={() => void handleShare()}
            onRefresh={() => void refreshTrip()}
          />
        </div>
      </main>

      {toast && (
        <div className="fixed bottom-5 left-1/2 z-[60] -translate-x-1/2 print:hidden">
          <div
            className={clsx(
              "flex max-w-[92vw] items-center gap-2 rounded-full px-4 py-2.5 text-xs font-medium shadow-lg",
              toast.type === "success" && "bg-slate-900 text-white",
              toast.type === "error" && "bg-rose-600 text-white",
              toast.type === "info" && "bg-brand-700 text-white",
            )}
          >
            {toast.type === "success" && <Check className="h-3.5 w-3.5" />}
            {toast.message}
          </div>
        </div>
      )}

      {share && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-[1px] print:hidden" role="dialog" aria-modal="true" aria-label="分享行程">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wide text-brand-700">只读分享</p>
                <h2 className="mt-0.5 text-lg font-semibold text-slate-900">分享这份行程</h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  任何拿到链接的人都可以查看并下载 PDF，但不能修改。链接在行程保留期内有效。
                </p>
              </div>
              <button type="button" aria-label="关闭分享" onClick={() => setShare(null)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-1.5">
              <input
                readOnly
                aria-label="分享链接"
                value={share.url}
                onFocus={(event) => event.target.select()}
                className="min-w-0 flex-1 bg-transparent px-2 text-xs text-slate-600 outline-none"
              />
              <button
                type="button"
                onClick={() => void copyShareUrl()}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-brand-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-brand-800"
              >
                <Clipboard className="h-3 w-3" /> 复制
              </button>
            </div>
            <div className="mt-4 flex gap-2">
              <a
                href={share.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-medium text-slate-600 hover:border-brand-300 hover:text-brand-700"
              >
                <ExternalLink className="h-3.5 w-3.5" /> 预览只读页
              </a>
              <button
                type="button"
                onClick={() => {
                  setShare(null);
                  showToast(sharedView ? "分享链接已就绪" : "分享链接已创建");
                }}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand-700 px-3 py-2.5 text-xs font-semibold text-white hover:bg-brand-800"
              >
                <Share2 className="h-3.5 w-3.5" /> 完成
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

