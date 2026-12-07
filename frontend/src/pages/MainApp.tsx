import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Clipboard,
  ExternalLink,
  History,
  Loader2,
  MessageCircle,
  Route,
  Share2,
  Users,
  X,
} from "lucide-react";
import clsx from "clsx";
import type {
  DayAdjustmentPreview,
  DayAdjustReason,
  ItineraryOperation,
  ItineraryPlan,
  MeResponse,
  Message,
  PlanItem,
  Trip,
  TripIntake,
  TripProgressResponse,
  TripProgressUpdateStatus,
  TripSummary,
  TripTemplate,
} from "../types";
import {
  ApiError,
  applyDayAdjustment,
  copyTrip,
  createTrip,
  deleteAccount,
  deleteTrip,
  deleteTripTemplate,
  getCollaborationTrips,
  getConfig,
  getMe,
  getTemplates,
  getTrip,
  getTripProgress,
  getTrips,
  logout,
  patchItinerary,
  previewDayAdjustment,
  renameTrip,
  saveTripAsTemplate,
  shareTrip,
  stopChat,
  streamChat,
  updateTripProgress,
  useTripTemplate,
} from "../api/client";
import { applyChatEvent, initialChatState, type ChatState } from "../lib/sse";
import { defaultStartDate, missingIntakeFields, shortDate, tripTitleForDisplay } from "../lib/format";
import { findDayForDate, shanghaiToday } from "../lib/execution";
import { buildFeedbackPrompt } from "../lib/feedback";
import { TRIP_STORAGE_KEY as STORAGE_KEY } from "../lib/storage";
import { AppShell, type AppPage } from "../components/layout/AppShell";
import { ChatPanel } from "../components/chat/ChatPanel";
import { ItineraryPanel } from "../components/itinerary/ItineraryPanel";
import { ExpenseLedger } from "../components/expenses/ExpenseLedger";
import {
  ExpenseQuickAddDialog,
  type QuickExpenseTarget,
} from "../components/expenses/ExpenseQuickAddDialog";
import { BrandMark } from "../components/ui/BrandMark";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { SettingsDialog } from "../components/settings/SettingsDialog";
import { TripHistoryDialog } from "../components/library/TripHistoryDialog";
import { TripNameDialog } from "../components/trips/TripNameDialog";
import { CopyTripDialog } from "../components/library/CopyTripDialog";
import { CollaborationDrawer } from "../components/collaboration/CollaborationDrawer";
import { FeedbackDialog, type FeedbackDayOption } from "../components/trips/FeedbackDialog";
import { TripLibraryPage } from "./TripLibraryPage";

/** 返回新建行程时使用的默认需求表单。 */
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
type PlanActivity = "generating" | "updating";
type PlanSnapshot = { itinerary: ItineraryPlan; version: number };
type ConfirmAction =
  | { kind: "delete-trip"; trip: TripSummary }
  | { kind: "delete-template"; template: TripTemplate };
type FeedbackTarget = {
  tripId: string;
  days: FeedbackDayOption[];
  allowOptimize: boolean;
};

/** 把对话返回的最新行程快照合并进当前行程对象。 */
function mergePlanSnapshot(base: Trip, snapshot: PlanSnapshot): Trip {
  const baseVersion = Number(base.version || 0);
  if (base.itinerary && baseVersion >= snapshot.version) return base;
  return {
    ...base,
    itinerary: snapshot.itinerary,
    version: Math.max(baseVersion, snapshot.version),
    status: "ready",
  };
}

/** 根据行程生成评价弹窗可选的天数列表。 */
function feedbackDays(plan?: ItineraryPlan | null): FeedbackDayOption[] {
  return (plan?.days ?? []).map((day) => ({
    day_index: day.day_index,
    label: `${shortDate(day.date)} · ${day.theme}`,
  }));
}

/** 应用启动时的加载或失败提示界面。 */
function BootScreen({ error, onRetry }: { error?: string | null; onRetry: () => void }) {
  return (
    <div className="hero-grid relative flex min-h-[100dvh] items-center justify-center overflow-hidden px-4">
      <div className="relative w-full max-w-sm rounded-2xl border border-line bg-surface p-8 text-center shadow-card">
        <BrandMark className="mx-auto h-12 w-12" />
        <h1 className="mt-4 font-display text-[24px] tracking-tight text-ink">随行旅行助手</h1>
        {error ? (
          <>
            <p className="mt-2 text-[13px] leading-relaxed text-rose-700">{error}</p>
            <button type="button" onClick={onRetry} className="btn btn-primary mt-5 w-full">
              重新连接
            </button>
          </>
        ) : (
          <p className="mt-2 flex items-center justify-center gap-2 text-[13px] text-ink-muted">
            <Loader2 className="h-4 w-4 animate-spin text-brand-600" />
            正在准备你的旅行工作台...
          </p>
        )}
      </div>
    </div>
  );
}

/** 主应用组件，负责行程加载、对话、行程库和各弹窗的状态编排。 */
export function MainApp() {
  const booted = useRef(false);
  const autoExecutedTrips = useRef<Set<string>>(new Set());
  const chatGeneration = useRef(0);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [trip, setTrip] = useState<Trip | null>(null);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [activePage, setActivePage] = useState<AppPage>("trip");
  const [accountOpen, setAccountOpen] = useState(false);
  const [accountBusy, setAccountBusy] = useState(false);
  const [intake, setIntake] = useState<TripIntake>(initialIntake);
  const [messages, setMessages] = useState<Message[]>([]);
  const [chatState, setChatState] = useState<ChatState>(initialChatState);
  const [loading, setLoading] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [editBusy, setEditBusy] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const [planActivity, setPlanActivity] = useState<PlanActivity | null>(null);
  const [mobileTab, setMobileTab] = useState<MobileTab>("chat");
  const [toast, setToast] = useState<Toast | null>(null);
  const [share, setShare] = useState<{ token: string; url: string } | null>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyBusy, setHistoryBusy] = useState<string | null>(null);
  const [copySource, setCopySource] = useState<TripSummary | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [copyReturn, setCopyReturn] = useState<"history" | "library">("history");
  const [templateSource, setTemplateSource] = useState<TripTemplate | null>(null);
  const [templateError, setTemplateError] = useState<string | null>(null);
  const [templateReturn, setTemplateReturn] = useState<"history" | "library">("history");
  const [feedbackTarget, setFeedbackTarget] = useState<FeedbackTarget | null>(null);
  const [tripMode, setTripMode] = useState<"plan" | "execute">("plan");
  const [expenseTarget, setExpenseTarget] = useState<QuickExpenseTarget | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [nameDialog, setNameDialog] = useState<
    { mode: "create" } | { mode: "rename"; trip: TripSummary } | null
  >(null);
  const [nameDialogBusy, setNameDialogBusy] = useState(false);
  const [nameDialogError, setNameDialogError] = useState<string | null>(null);
  const [collaborationOpen, setCollaborationOpen] = useState(false);

  const configQuery = useQuery({ queryKey: ["config"], queryFn: getConfig, retry: 0 });
  const libraryVisible = historyOpen || activePage === "library";
  const templateQuery = useQuery({
    queryKey: ["templates"],
    queryFn: getTemplates,
    enabled: libraryVisible,
    retry: 0,
  });
  const historyQuery = useQuery({
    queryKey: ["trips"],
    queryFn: getTrips,
    retry: 0,
  });
  const collaborationQuery = useQuery({
    queryKey: ["collaboration-trips"],
    queryFn: getCollaborationTrips,
    enabled: libraryVisible,
    retry: 0,
  });
  const progressQuery = useQuery({
    queryKey: ["trip-progress", trip?.id ?? "", trip?.version ?? 0],
    queryFn: () => getTripProgress(trip!.id),
    enabled: Boolean(trip?.id && trip.itinerary),
    retry: 0,
  });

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
    if (!trip?.itinerary) return;
    if (autoExecutedTrips.current.has(trip.id)) return;
    if (!findDayForDate(trip.itinerary, shanghaiToday())) return;
    autoExecutedTrips.current.add(trip.id);
    setTripMode("execute");
  }, [trip?.id, trip?.itinerary]);

  /** 从账号行程中挑选应优先打开的行程（优先当前行程，其次最近更新）。 */
  async function preferredAccountTrip(current: Trip): Promise<Trip> {
    const currentIsBlank =
      !current.itinerary && current.messages.length <= 1 && current.version === 0;
    if (!currentIsBlank) return current;
    try {
      const trips = await getTrips();
      const alternative =
        trips.find((item) => item.id !== current.id && item.has_itinerary) ??
        trips.find((item) => item.id !== current.id);
      if (!alternative) return current;
      return await getTrip(alternative.id);
    } catch {
      return current;
    }
  }

  /** 初始化登录态、恢复上次行程并加载必要数据。 */
  async function boot() {
    setLoading(true);
    setBootError(null);

    const params = new URLSearchParams(window.location.search);
    const justLoggedIn = params.get("login") === "success";
    const claimedTrips = Number.parseInt(params.get("claimed") ?? "", 10) || 0;
    if (justLoggedIn) {
      window.history.replaceState({}, "", window.location.pathname);
    }

    try {
      try {
        setMe(await getMe());
      } catch {
        setMe(null);
      }

      let nextTrip: Trip | null = null;
      const requestedTripId = params.get("trip");
      if (requestedTripId) {
        try {
          nextTrip = await getTrip(requestedTripId);
          window.history.replaceState({}, "", window.location.pathname);
        } catch {
          nextTrip = null;
        }
      }
      const stored = localStorage.getItem(STORAGE_KEY);
      if (!nextTrip && stored) {
        try {
          nextTrip = await getTrip(stored);
        } catch {
          localStorage.removeItem(STORAGE_KEY);
        }
      }
      if (!nextTrip) {
        nextTrip = await createTrip(initialIntake());
        localStorage.setItem(STORAGE_KEY, nextTrip.id);
      }
      if (justLoggedIn) {
        nextTrip = await preferredAccountTrip(nextTrip);
        localStorage.setItem(STORAGE_KEY, nextTrip.id);
      }

      setTrip(nextTrip);
      setIntake(nextTrip.intake);
      setMessages(nextTrip.messages);
      setMobileTab(nextTrip.itinerary ? "itinerary" : "chat");
      setLoading(false);
      if (justLoggedIn) {
        const suffix = claimedTrips > 0 ? `，已合并当前设备的 ${claimedTrips} 份旧行程` : "";
        showToast(`登录成功${suffix}`);
      }
    } catch (error) {
      setBootError(error instanceof Error ? error.message : "初始化失败，请稍后重试");
      setLoading(false);
    }
  }

  /** 显示一条短时提示消息。 */
  function showToast(message: string, type: Toast["type"] = "success") {
    setToast({ type, message });
  }

  /** 清理本地保存的登录与行程缓存。 */
  function clearLocalSession() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // 隐私模式可能阻止存储；认证 Cookie 已在服务端清除。
    }
    queryClient.clear();
  }

  /** 退出登录并回到登录页。 */
  async function handleLogout() {
    if (accountBusy) return;
    setAccountBusy(true);
    try {
      await logout();
      setMe({
        user: null,
        auth_enabled: true,
        trip_count: 0,
        has_password: false,
      });
      setAccountOpen(false);
      clearLocalSession();
      navigate("/login", { replace: true });
    } catch (error) {
      showToast(error instanceof Error ? error.message : "退出登录失败，请重试", "error");
    } finally {
      setAccountBusy(false);
    }
  }

  /** 二次确认后删除账号并清理本地状态。 */
  async function handleDeleteAccount() {
    if (accountBusy || !me?.user) return;
    if (!window.confirm("注销后，该账号下的全部行程与分享链接都会删除且无法恢复。确定继续吗？")) return;
    setAccountBusy(true);
    try {
      await deleteAccount();
      setMe({
        user: null,
        auth_enabled: true,
        trip_count: 0,
        has_password: false,
      });
      setAccountOpen(false);
      clearLocalSession();
      navigate("/login", { replace: true });
    } catch (error) {
      showToast(error instanceof Error ? error.message : "注销失败，请重试", "error");
    } finally {
      setAccountBusy(false);
    }
  }

  /** 发送对话消息、消费流式事件并同步行程更新。 */
  async function sendChat(
    text: string,
    options: {
      forceGenerate?: boolean;
      intakePatch?: Partial<TripIntake>;
      successMessage?: string;
      replaceMessageId?: number;
    } = {},
  ) {
    if (!trip || busy) return;
    // 用递增令牌标记本次请求；停止或重新执行后，旧请求的回调会自动失效。
    const generation = ++chatGeneration.current;
    const activity: PlanActivity | null = options.forceGenerate
      ? "generating"
      : trip.itinerary
        ? "updating"
        : null;
    setBusy(true);
    setPlanActivity(activity);
    setChatError(null);
    setChatState(initialChatState);
    if (activity === "generating") setMobileTab("itinerary");
    setMessages((current) => {
      // 重新运行旧消息时，会用它替换该消息及其后的全部内容。
      const base = options.replaceMessageId
        ? current.filter((message) => message.id < options.replaceMessageId!)
        : current;
      return [
        ...base,
        {
          id: -Date.now(),
          role: "user",
          content: text || "（更新了旅行信息）",
          created_at: new Date().toISOString(),
        },
      ];
    });

    let finalTrip: Trip | null = null;
    let streamedPlan: PlanSnapshot | null = null;
    let streamError: string | null = null;

    try {
      await streamChat(
        trip.id,
        {
          message: text,
          intake_patch: options.intakePatch ?? null,
          force_generate: options.forceGenerate ?? false,
          replace_message_id: options.replaceMessageId,
        },
        (event) => {
          setChatState((current) => applyChatEvent(current, event));
          if (event.event === "itinerary" && event.data.itinerary) {
            const snapshot = event.data.itinerary as ItineraryPlan;
            const version = Number(event.data.version ?? 0);
            streamedPlan = { itinerary: snapshot, version };
            setTrip((current) =>
              current ? mergePlanSnapshot(current, { itinerary: snapshot, version }) : current,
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
      // 停止请求已恢复本轮之前的状态，不要覆盖它。
      if (generation !== chatGeneration.current) return;
      setBusy(false);
      setPlanActivity(null);
      setChatState((current) => ({ ...current, finished: true, status: "" }));
      let latest: Trip | null = finalTrip;
      if (!latest) {
        try {
          latest = await getTrip(trip.id);
        } catch {
          // 保留本地可见的对话；错误横幅会说明失败原因。
        }
      }
      if (latest) {
        // 最终响应可能落后于流式快照，合并时保留版本更新的行程。
        const merged = streamedPlan ? mergePlanSnapshot(latest, streamedPlan) : latest;
        setTrip(merged);
        setIntake(merged.intake);
        setMessages(merged.messages);
        localStorage.setItem(STORAGE_KEY, merged.id);
        if (merged.itinerary) setMobileTab("itinerary");
      }
      if (streamError) {
        setChatError(streamError);
      } else if (options.successMessage) {
        showToast(options.successMessage);
      }
      setConflict(null);
    }
  }

  /** 终止正在执行的对话并恢复到执行前状态。 */
  async function stopChatFromUi() {
    if (!trip || stopping || !busy) return;
    setStopping(true);
    try {
      const restored = await stopChat(trip.id);
      // 使正在运行的 sendChat 失效，避免其 finally 块再次修改此状态。
      chatGeneration.current += 1;
      setTrip(restored);
      setIntake(restored.intake);
      setMessages(restored.messages);
      setChatState(initialChatState);
      setChatError(null);
      setPlanActivity(null);
      setConflict(null);
      setBusy(false);
    } catch (error) {
      showToast(
        error instanceof ApiError
          ? [error.message, ...error.issues].filter(Boolean).join("；")
          : error instanceof Error
            ? error.message
            : "终止失败，请重试",
        "error",
      );
    } finally {
      setStopping(false);
    }
  }

  /** 校验需求后创建行程并进入生成流程。 */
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

  /** 保存当前录入的行程需求。 */
  function handleSave() {
    void sendChat("更新旅行信息", {
      intakePatch: intake,
      successMessage: "旅行信息已更新",
    });
  }

  /** 合并用户对出行需求的局部修改。 */
  function handleIntakeChange(patch: Partial<TripIntake>) {
    setIntake((current) => ({ ...current, ...patch }));
  }

  /** 提交行程编辑操作并把最新行程写回界面。 */
  async function handleEdit(operations: ItineraryOperation[]) {
    if (!trip || editBusy) return;
    setEditBusy(true);
    setConflict(null);
    try {
      const updated = await patchItinerary(trip.id, trip.version, operations);
      setTrip(updated);
      setIntake(updated.intake);
      setMessages(updated.messages);
      showToast("行程已更新");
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

  /** 更新某个行程项的打卡状态。 */
  async function handleProgressChange(itemId: string, status: TripProgressUpdateStatus) {
    if (!trip) return;
    const queryKey = ["trip-progress", trip.id, trip.version] as const;
    const previous =
      queryClient.getQueryData<TripProgressResponse>(queryKey) ?? {
        version: trip.version,
        items: [],
      };
    const nextItems =
      status === "pending"
        ? previous.items.filter((item) => item.item_id !== itemId)
        : [
            ...previous.items.filter((item) => item.item_id !== itemId),
            {
              item_id: itemId,
              status,
              updated_at: new Date().toISOString(),
            },
          ];
    queryClient.setQueryData<TripProgressResponse>(queryKey, {
      version: trip.version,
      items: nextItems,
    });
    try {
      const saved = await updateTripProgress(trip.id, itemId, status);
      queryClient.setQueryData(queryKey, saved);
    } catch (error) {
      queryClient.setQueryData(queryKey, previous);
      showToast(error instanceof Error ? error.message : "打卡状态保存失败，请重试", "error");
    }
  }

  /** 请求并返回单日调整预览。 */
  async function handlePreviewDayAdjustment(
    dayIndex: number,
    reason: DayAdjustReason,
    note: string,
  ) {
    if (!trip) throw new Error("当前没有可调整的行程");
    return previewDayAdjustment(trip.id, trip.version, dayIndex, reason, note);
  }

  /** 应用单日调整并刷新行程。 */
  async function handleApplyDayAdjustment(preview: DayAdjustmentPreview) {
    if (!trip) throw new Error("当前没有可调整的行程");
    try {
      const updated = await applyDayAdjustment(trip.id, preview);
      setTrip(updated);
      setIntake(updated.intake);
      setMessages(updated.messages);
      setConflict(null);
      void queryClient.invalidateQueries({ queryKey: ["trips"] });
      showToast("今天的行程已调整");
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setConflict(error.message || "行程已更新，请刷新后再试");
      }
      throw error;
    }
  }

  /** 为指定行程生成分享链接并复制。 */
  async function handleShareTrip(target: TripSummary) {
    if (shareBusy) return;
    setShareBusy(true);
    try {
      const result = await shareTrip(target.id);
      setShare(result);
      if (target.id === trip?.id) {
        setTrip((current) =>
          current ? { ...current, share_token: result.token, share_url: result.url } : current,
        );
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : "分享链接创建失败", "error");
    } finally {
      setShareBusy(false);
    }
  }

  /** 打开当前行程的评价弹窗。 */
  function openFeedbackForCurrentTrip() {
    if (!trip) return;
    setFeedbackTarget({
      tripId: trip.id,
      days: feedbackDays(trip.itinerary),
      allowOptimize: true,
    });
  }

  /** 打开指定行程的评价弹窗并加载已有评价。 */
  async function openFeedbackForTrip(summary: TripSummary) {
    if (summary.id === trip?.id) {
      openFeedbackForCurrentTrip();
      return;
    }
    if (historyBusy) return;
    setHistoryBusy(`feedback:${summary.id}`);
    try {
      const loaded = await getTrip(summary.id);
      setFeedbackTarget({
        tripId: loaded.id,
        days: feedbackDays(loaded.itinerary),
        allowOptimize: false,
      });
    } catch (error) {
      showToast(error instanceof Error ? error.message : "反馈信息加载失败，请重试", "error");
    } finally {
      setHistoryBusy(null);
    }
  }

  /** 重新拉取当前行程数据。 */
  async function refreshTrip() {
    if (!trip) return;
    try {
      const latest = await getTrip(trip.id);
      setTrip(latest);
      setIntake(latest.intake);
      setMessages(latest.messages);
      setConflict(null);
      showToast("已同步到最新版本");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "刷新失败", "error");
    }
  }

  /** 对话或操作结束后同步最新的行程数据。 */
  async function syncLatestTrip() {
    if (!trip) return;
    try {
      const latest = await getTrip(trip.id);
      setTrip(latest);
      setIntake(latest.intake);
      setMessages(latest.messages);
      setMobileTab(latest.itinerary ? "itinerary" : "chat");
      setConflict(null);
      void queryClient.invalidateQueries({ queryKey: ["trips"] });
    } catch {
      // 协作抽屉会自行显示错误。
    }
  }

  /** 把指定行程设为当前行程并切换页面。 */
  function activateTrip(next: Trip, page: AppPage = "trip") {
    setTrip(next);
    setIntake(next.intake);
    setMessages(next.messages);
    localStorage.setItem(STORAGE_KEY, next.id);
    setActivePage(page);
    setMobileTab(next.itinerary ? "itinerary" : "chat");
    setChatState(initialChatState);
    setChatError(null);
    setConflict(null);
    setPlanActivity(null);
    setShare(null);
    setTripMode("plan");
    autoExecutedTrips.current.delete(next.id);
    setHistoryOpen(false);
    setFeedbackTarget(null);
    setCollaborationOpen(false);
    setAccountOpen(false);
  }

  /** 切换当前行程并加载其对话历史。 */
  async function switchTrip(tripId: string, target: AppPage = "trip") {
    if (!trip || historyBusy) return;
    if (tripId === trip.id) {
      setHistoryOpen(false);
      setActivePage(target);
      setMobileTab(trip.itinerary ? "itinerary" : "chat");
      return;
    }
    setHistoryBusy(tripId);
    try {
      const selected = await getTrip(tripId);
      activateTrip(selected, target);
      showToast("已切换行程");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "行程加载失败，请重试", "error");
    } finally {
      setHistoryBusy(null);
    }
  }

  /** 打开复制行程弹窗。 */
  function openCopyDialog(source: TripSummary) {
    if (historyBusy) return;
    setCopyError(null);
    setCopyReturn(historyOpen ? "history" : "library");
    setHistoryOpen(false);
    setCopySource(source);
  }

  /** 按新日期复制行程并切换到副本。 */
  async function copyTripPlan(tripId: string, startDate: string) {
    if (!trip || historyBusy) return;
    setHistoryBusy(`copy:${tripId}`);
    setCopyError(null);
    try {
      const copied = await copyTrip(tripId, startDate);
      setCopySource(null);
      activateTrip(copied, "trip");
      showToast(`已复制到 ${startDate}，可以自由修改`);
      void queryClient.invalidateQueries({ queryKey: ["trips"] });
    } catch (error) {
      const message =
        error instanceof ApiError
          ? [error.message, ...error.issues].filter(Boolean).join("；")
          : error instanceof Error
            ? error.message
            : "复制行程失败，请重试";
      setCopyError(message);
    } finally {
      setHistoryBusy(null);
    }
  }

  /** 关闭复制行程弹窗。 */
  function closeCopyDialog() {
    if (historyBusy) return;
    setCopySource(null);
    setCopyError(null);
    if (copyReturn === "history") setHistoryOpen(true);
  }

  /** 把指定行程另存为模板。 */
  async function saveAsTemplate(source: TripSummary) {
    if (historyBusy) return;
    setHistoryBusy(`save-template:${source.id}`);
    try {
      const created = await saveTripAsTemplate(source.id);
      void queryClient.invalidateQueries({ queryKey: ["templates"] });
      showToast(`已保存模板「${created.name}」`);
    } catch (error) {
      const message =
        error instanceof ApiError
          ? [error.message, ...error.issues].filter(Boolean).join("；")
          : error instanceof Error
            ? error.message
            : "保存模板失败，请重试";
      showToast(message, "error");
    } finally {
      setHistoryBusy(null);
    }
  }

  /** 打开使用模板弹窗。 */
  function openUseTemplateDialog(template: TripTemplate) {
    if (historyBusy) return;
    setTemplateError(null);
    setTemplateReturn(historyOpen ? "history" : "library");
    setHistoryOpen(false);
    setTemplateSource(template);
  }

  /** 按选定日期从模板创建新行程。 */
  async function useTemplatePlan(templateId: string, startDate: string) {
    if (historyBusy) return;
    setHistoryBusy(`use-template:${templateId}`);
    setTemplateError(null);
    try {
      const created = await useTripTemplate(templateId, startDate);
      setTemplateSource(null);
      activateTrip(created, "trip");
      showToast(`已从模板创建 ${startDate} 的新行程`);
      void queryClient.invalidateQueries({ queryKey: ["trips"] });
    } catch (error) {
      const message =
        error instanceof ApiError
          ? [error.message, ...error.issues].filter(Boolean).join("；")
          : error instanceof Error
            ? error.message
            : "从模板创建行程失败，请重试";
      setTemplateError(message);
    } finally {
      setHistoryBusy(null);
    }
  }

  /** 关闭使用模板弹窗。 */
  function closeTemplateDialog() {
    if (historyBusy) return;
    setTemplateSource(null);
    setTemplateError(null);
    if (templateReturn === "history") setHistoryOpen(true);
  }

  /** 请求删除模板并打开二次确认。 */
  function requestDeleteTemplate(template: TripTemplate) {
    if (historyBusy) return;
    setConfirmAction({ kind: "delete-template", template });
  }

  /** 确认后删除模板并刷新模板列表。 */
  async function removeTemplate(template: TripTemplate) {
    if (historyBusy) return;
    setHistoryBusy(`delete-template:${template.id}`);
    try {
      await deleteTripTemplate(template.id);
      setConfirmAction(null);
      void queryClient.invalidateQueries({ queryKey: ["templates"] });
      showToast("模板已删除");
    } catch (error) {
      const message =
        error instanceof ApiError
          ? [error.message, ...error.issues].filter(Boolean).join("；")
          : error instanceof Error
            ? error.message
            : "删除模板失败，请重试";
      showToast(message, "error");
    } finally {
      setHistoryBusy(null);
    }
  }

  /** 请求删除行程并打开二次确认。 */
  function requestDeleteTrip(target: TripSummary) {
    if (historyBusy) return;
    setConfirmAction({ kind: "delete-trip", trip: target });
  }

  /** 确认后删除行程并刷新行程列表。 */
  async function removeTrip(target: TripSummary) {
    if (historyBusy) return;
    setHistoryBusy(`delete-trip:${target.id}`);
    try {
      await deleteTrip(target.id);
      setConfirmAction(null);
      queryClient.setQueryData<TripSummary[]>(["trips"], (current) =>
        current ? current.filter((item) => item.id !== target.id) : current,
      );
      if (trip && target.id === trip.id) {
        const remaining = await getTrips().catch(() => [] as TripSummary[]);
        const next = remaining.find((item) => item.id !== target.id);
        if (next) {
          const loaded = await getTrip(next.id);
          activateTrip(loaded, activePage);
          showToast(`已删除「${target.title}」`);
        } else {
          const created = await createTrip(initialIntake());
          activateTrip(created, activePage === "library" ? "library" : "trip");
          showToast(`已删除「${target.title}」，已为你准备新的空白行程`);
        }
      } else {
        showToast("行程已删除");
      }
      void queryClient.invalidateQueries({ queryKey: ["trips"] });
    } catch (error) {
      showToast(error instanceof Error ? error.message : "删除行程失败，请重试", "error");
    } finally {
      setHistoryBusy(null);
    }
  }

  /** 打开新建行程命名弹窗。 */
  function requestCreateTrip() {
    if (historyBusy || nameDialogBusy) return;
    setNameDialogError(null);
    setNameDialog({ mode: "create" });
  }

  /** 打开行程重命名弹窗。 */
  function requestRenameTrip(target: TripSummary) {
    if (historyBusy || nameDialogBusy) return;
    setNameDialogError(null);
    setNameDialog({ mode: "rename", trip: target });
  }

  /** 关闭命名弹窗。 */
  function closeNameDialog() {
    if (nameDialogBusy) return;
    setNameDialog(null);
    setNameDialogError(null);
  }

  /** 提交新建或重命名行程的名称。 */
  async function confirmNameDialog(title: string) {
    if (!nameDialog || nameDialogBusy) return;
    setNameDialogBusy(true);
    setNameDialogError(null);
    try {
      if (nameDialog.mode === "create") {
        const created = await createTrip(initialIntake(), title);
        activateTrip(created, "trip");
        setNameDialog(null);
        showToast(`已创建「${created.title}」`);
      } else {
        const updated = await renameTrip(nameDialog.trip.id, title);
        queryClient.setQueryData<TripSummary[]>(["trips"], (current) =>
          current
            ? current.map((item) =>
                item.id === updated.id ? { ...item, title: updated.title } : item,
              )
            : current,
        );
        if (trip?.id === updated.id) {
          setTrip((current) => (current ? { ...current, title: updated.title } : current));
        }
        setNameDialog(null);
        showToast(`已重命名为「${updated.title}」`);
      }
      void queryClient.invalidateQueries({ queryKey: ["trips"] });
    } catch (error) {
      const message =
        error instanceof ApiError
          ? [error.message, ...error.issues].filter(Boolean).join("；")
          : error instanceof Error
            ? error.message
            : nameDialog.mode === "create"
              ? "新建行程失败，请重试"
              : "重命名行程失败，请重试";
      setNameDialogError(message);
    } finally {
      setNameDialogBusy(false);
    }
  }

  /** 关闭二次确认弹窗。 */
  function closeConfirmDialog() {
    if (historyBusy) return;
    setConfirmAction(null);
  }

  /** 复制当前行程的分享链接。 */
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
  const userInitial = (me?.user?.email || "旅").slice(0, 1).toUpperCase();
  const confirmBusy = Boolean(
    confirmAction &&
      historyBusy &&
      (confirmAction.kind === "delete-trip"
        ? historyBusy === `delete-trip:${confirmAction.trip.id}`
        : historyBusy === `delete-template:${confirmAction.template.id}`),
  );
  const confirmContent =
    confirmAction?.kind === "delete-trip"
      ? {
          title: `删除行程「${confirmAction.trip.title}」？`,
          description: "删除后无法恢复，行程中的对话、修订、花费和提醒记录也会一并删除。",
          confirmLabel: "删除",
          tone: "danger" as const,
        }
      : confirmAction?.kind === "delete-template"
        ? {
            title: `删除模板「${confirmAction.template.name}」？`,
            description: "删除后无法恢复，用它创建的行程不会受到影响。",
            confirmLabel: "删除",
            tone: "danger" as const,
          }
        : null;

  /** 切换主界面的功能页。 */
  function navigateToPage(page: AppPage) {
    setActivePage(page);
  }

  const itineraryProps = {
    tripId: trip.id,
    plan: trip.itinerary,
    intake,
    editable: true,
    showHero: false,
    mode: tripMode,
    onModeChange: (mode: "plan" | "execute") => setTripMode(mode),
    progressItems: progressQuery.data?.items ?? [],
    onProgressChange: (itemId: string, status: TripProgressUpdateStatus) =>
      void handleProgressChange(itemId, status),
    busy: editBusy || busy,
    activity: planActivity,
    progress: planActivity ? { phase: chatState.phase, text: chatState.status } : null,
    amapKey: configQuery.data?.amap_js_key,
    securityCode: configQuery.data?.amap_security_code,
    conflict,
    onEdit: (operations: ItineraryOperation[]) => {
      void handleEdit(operations);
    },
    onRefresh: () => void refreshTrip(),
    onLogExpense:
      tripMode === "execute"
        ? (item: PlanItem, dayIndex: number) =>
            setExpenseTarget({ title: item.title, type: item.type, dayIndex })
        : undefined,
    onPreviewDayAdjustment: handlePreviewDayAdjustment,
    onApplyDayAdjustment: handleApplyDayAdjustment,
  };

  return (
    <AppShell
      activePage={activePage}
      onNavigate={navigateToPage}
      onCreate={requestCreateTrip}
      onOpenSettings={() => setAccountOpen(true)}
      onOpenHistory={() => setHistoryOpen(true)}
      onOpenFeedback={openFeedbackForCurrentTrip}
      onLogout={() => void handleLogout()}
      accountBusy={accountBusy}
      recentTrips={historyQuery.data ?? []}
      recentTripsLoading={historyQuery.isLoading}
      currentTripId={trip.id}
      onSelectRecentTrip={(tripId) => void switchTrip(tripId, "trip")}
      onRenameRecentTrip={requestRenameTrip}
      onDeleteRecentTrip={requestDeleteTrip}
      userEmail={me?.user?.email}
      userInitial={userInitial}
    >
      {activePage === "trip" && (
        <div className="page-in flex min-h-0 flex-1 flex-col">
          <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-line bg-paper/95 px-4 py-3 sm:px-6">
            <div className="min-w-0">
              <h1 className="truncate font-display text-[19px] leading-tight tracking-tight text-ink sm:text-[23px]">
                {tripTitleForDisplay(trip.title)}
              </h1>
            </div>

            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                aria-label="我的行程"
                onClick={() => setHistoryOpen(true)}
                disabled={busy || editBusy}
                className="btn btn-quiet hidden min-h-[38px] px-2.5 text-[11.5px] sm:inline-flex"
              >
                <History className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">我的行程</span>
              </button>

              <button
                type="button"
                aria-label="同行协作"
                onClick={() => setCollaborationOpen(true)}
                disabled={busy || editBusy}
                className="btn btn-quiet inline-flex min-h-[38px] px-2.5 text-[11.5px]"
              >
                <Users className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">同行</span>
              </button>

              <div
                role="tablist"
                aria-label="移动端视图切换"
                className="flex rounded-lg border border-line bg-surface p-0.5 lg:hidden"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mobileTab === "chat"}
                  onClick={() => setMobileTab("chat")}
                  className={clsx(
                    "inline-flex h-9 items-center gap-1 rounded-md px-2.5 text-[11.5px] font-medium transition",
                    mobileTab === "chat" ? "bg-ink text-paper shadow-sm" : "text-ink-muted hover:text-ink",
                  )}
                >
                  <MessageCircle className="h-3.5 w-3.5" /> 对话
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mobileTab === "itinerary"}
                  onClick={() => setMobileTab("itinerary")}
                  className={clsx(
                    "inline-flex h-9 items-center gap-1 rounded-md px-2.5 text-[11.5px] font-medium transition",
                    mobileTab === "itinerary" ? "bg-ink text-paper shadow-sm" : "text-ink-muted hover:text-ink",
                  )}
                >
                  <Route className="h-3.5 w-3.5" /> 行程
                  {trip.itinerary && (
                    <span
                      className={clsx(
                        "h-1.5 w-1.5 rounded-full",
                        mobileTab === "itinerary" ? "bg-brand-200" : "bg-brand-500",
                      )}
                    />
                  )}
                </button>
              </div>
            </div>
          </header>

          <div className="flex min-h-0 flex-1">
            <div
              id="chat-pane"
              data-testid="chat-pane"
              className={clsx(
                "min-h-0 min-w-0 flex-1 border-line lg:max-w-[420px] lg:border-r",
                mobileTab === "chat" ? "flex" : "hidden",
                "lg:flex",
              )}
            >
              <ChatPanel
                key={trip.id}
                trip={trip}
                intake={intake}
                missingFields={missingIntakeFields(intake)}
                maxDays={configQuery.data?.max_days ?? 7}
                messages={messages}
                chatState={chatState}
                busy={busy}
                error={chatError}
                onSend={(text) => void sendChat(text)}
                onStop={() => void stopChatFromUi()}
                onEditMessage={(messageId, text, options) =>
                  void sendChat(text, {
                    replaceMessageId: messageId,
                    forceGenerate: options?.forceGenerate,
                  })
                }
                stopping={stopping}
                onIntakeChange={handleIntakeChange}
                onSave={handleSave}
                onGenerate={handleGenerate}
              />
            </div>

            <div
              id="itinerary-pane"
              data-testid="itinerary-pane"
              className={clsx(
                "min-h-0 min-w-0 flex-1 overflow-y-auto",
                mobileTab === "itinerary" ? "block" : "hidden",
                "lg:block",
              )}
            >
              <div className="mx-auto w-full max-w-[1120px] space-y-3 px-3 py-4 sm:px-5 sm:py-5">
                <ItineraryPanel {...itineraryProps} />
                {trip.itinerary && tripMode === "execute" && (
                  <ExpenseLedger tripId={trip.id} plan={trip.itinerary} />
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {activePage === "library" && (
        <TripLibraryPage
          trips={historyQuery.data ?? []}
          templates={templateQuery.data ?? []}
          currentTripId={trip.id}
          loading={historyQuery.isLoading}
          templatesLoading={templateQuery.isLoading}
          error={historyQuery.isError ? "行程列表加载失败，请稍后重试。" : null}
          templatesError={templateQuery.isError ? "模板列表加载失败，请稍后重试。" : null}
          collaborations={collaborationQuery.data ?? []}
          collaborationsLoading={collaborationQuery.isLoading}
          collaborationsError={
            collaborationQuery.isError ? "同行行程加载失败，请稍后重试。" : null
          }
          onOpenCollaboration={(tripId) => navigate(`/j/${tripId}?joined=1`)}
          busyId={historyBusy}
          onOpenTrip={(tripId) => void switchTrip(tripId, "trip")}
          onCopy={openCopyDialog}
          onRenameTrip={requestRenameTrip}
          onDeleteTrip={requestDeleteTrip}
          onSaveTemplate={(source) => void saveAsTemplate(source)}
          onShare={(target) => void handleShareTrip(target)}
          onFeedback={(target) => void openFeedbackForTrip(target)}
          onUseTemplate={openUseTemplateDialog}
          onDeleteTemplate={requestDeleteTemplate}
          onCreate={requestCreateTrip}
        />
      )}

      {toast && (
        <div className="pointer-events-none fixed bottom-24 left-1/2 z-[60] -translate-x-1/2 px-3 print:hidden lg:bottom-5">
          <div
            role="status"
            className={clsx(
              "flex max-w-[92vw] items-center gap-2 rounded-full px-4 py-2.5 text-[12px] font-medium shadow-pop",
              toast.type === "success" && "bg-ink text-paper",
              toast.type === "error" && "bg-rose-700 text-white",
              toast.type === "info" && "bg-brand-800 text-white",
            )}
          >
            {toast.type === "success" && <Check className="h-3.5 w-3.5 text-brand-500" />}
            {toast.message}
          </div>
        </div>
      )}

      <SettingsDialog
        open={accountOpen}
        userEmail={me?.user?.email}
        userInitial={userInitial}
        tripId={trip.id}
        tripReady={trip.status === "ready"}
        accountBusy={accountBusy}
        hasPassword={Boolean(me?.has_password)}
        onPasswordChanged={() => {
          setMe((current) =>
            current ? { ...current, has_password: true } : current,
          );
        }}
        onClose={() => setAccountOpen(false)}
        onOpenHistory={() => {
          setAccountOpen(false);
          setHistoryOpen(true);
        }}
        onLogout={() => void handleLogout()}
        onDeleteAccount={() => void handleDeleteAccount()}
      />

      <FeedbackDialog
        open={Boolean(feedbackTarget)}
        tripId={feedbackTarget?.tripId ?? ""}
        days={feedbackTarget?.days ?? []}
        allowOptimize={feedbackTarget?.allowOptimize ?? true}
        onClose={() => setFeedbackTarget(null)}
        onSaved={(feedback, action) => {
          const target = feedbackTarget;
          setFeedbackTarget(null);
          if (
            action === "optimize" &&
            target?.allowOptimize &&
            target.tripId === trip?.id
          ) {
            setActivePage("trip");
            void sendChat(buildFeedbackPrompt(feedback), {
              successMessage: "已按反馈优化行程",
            });
            return;
          }
          showToast("感谢反馈，我们会继续改进行程质量");
        }}
      />

      {trip.itinerary && (
        <ExpenseQuickAddDialog
          open={Boolean(expenseTarget)}
          tripId={trip.id}
          plan={trip.itinerary}
          target={expenseTarget}
          onClose={() => setExpenseTarget(null)}
          onSaved={() => showToast("已记一笔，可在花费记账里查看")}
        />
      )}

      <CollaborationDrawer
        open={collaborationOpen}
        tripId={trip.id}
        tripTitle={tripTitleForDisplay(trip.title)}
        onClose={() => setCollaborationOpen(false)}
        onNotify={showToast}
        onTripUpdated={() => void syncLatestTrip()}
      />

      <TripHistoryDialog
        open={historyOpen}
        trips={historyQuery.data ?? []}
        templates={templateQuery.data ?? []}
        currentTripId={trip.id}
        loading={historyQuery.isLoading}
        templatesLoading={templateQuery.isLoading}
        error={historyQuery.isError ? "行程列表加载失败，请关闭后重试。" : null}
        templatesError={templateQuery.isError ? "模板列表加载失败，请关闭后重试。" : null}
        busyId={historyBusy}
        onClose={() => setHistoryOpen(false)}
        onSelect={(tripId) => void switchTrip(tripId)}
        onCopy={openCopyDialog}
        onRenameTrip={requestRenameTrip}
        onDeleteTrip={requestDeleteTrip}
        onSaveTemplate={(source) => void saveAsTemplate(source)}
        onUseTemplate={openUseTemplateDialog}
        onDeleteTemplate={requestDeleteTemplate}
        onCreate={requestCreateTrip}
      />

      {confirmAction && confirmContent && (
        <ConfirmDialog
          open
          title={confirmContent.title}
          description={confirmContent.description}
          confirmLabel={confirmContent.confirmLabel}
          tone={confirmContent.tone}
          busy={confirmBusy}
          onClose={closeConfirmDialog}
          onConfirm={() => {
            if (confirmAction.kind === "delete-trip") {
              void removeTrip(confirmAction.trip);
            } else {
              void removeTemplate(confirmAction.template);
            }
          }}
        />
      )}

      <TripNameDialog
        open={Boolean(nameDialog)}
        mode={nameDialog?.mode ?? "create"}
        initialTitle={nameDialog?.mode === "rename" ? nameDialog.trip.title : ""}
        busy={nameDialogBusy}
        error={nameDialogError}
        onClose={closeNameDialog}
        onConfirm={(title) => void confirmNameDialog(title)}
      />

      <CopyTripDialog
        open={Boolean(copySource)}
        tripTitle={copySource?.title ?? ""}
        defaultDate={defaultStartDate(14)}
        busy={Boolean(copySource && historyBusy === `copy:${copySource.id}`)}
        error={copyError}
        onClose={closeCopyDialog}
        onConfirm={(startDate) => {
          if (copySource) void copyTripPlan(copySource.id, startDate);
        }}
      />

      <CopyTripDialog
        open={Boolean(templateSource)}
        tripTitle={templateSource?.name ?? ""}
        defaultDate={defaultStartDate(14)}
        busy={Boolean(templateSource && historyBusy === `use-template:${templateSource.id}`)}
        error={templateError}
        eyebrow="私有模板"
        heading="使用模板"
        confirmLabel="从模板创建"
        onClose={closeTemplateDialog}
        onConfirm={(startDate) => {
          if (templateSource) void useTemplatePlan(templateSource.id, startDate);
        }}
      />

      {share && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-scrim/40 p-4 backdrop-blur-[2px] print:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="分享行程"
        >
          <div className="animate-rise w-full max-w-md rounded-2xl border border-line bg-surface p-5 shadow-pop sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="eyebrow text-clay-600">只读分享</p>
                <h2 className="mt-1 font-display text-[22px] tracking-tight text-ink">分享这份行程</h2>
                <p className="mt-1.5 text-[12px] leading-relaxed text-ink-muted">
                  拿到链接的人可以查看并下载 PDF，但不能修改。链接在行程保留期内有效。
                </p>
              </div>
              <button
                type="button"
                aria-label="关闭分享"
                onClick={() => setShare(null)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-ink-soft transition hover:bg-paper hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-line bg-paper/70 p-1.5">
              <input
                readOnly
                aria-label="分享链接"
                value={share.url}
                onFocus={(event) => event.target.select()}
                className="min-w-0 flex-1 bg-transparent px-2 text-[12px] text-ink-muted outline-none"
              />
              <button
                type="button"
                onClick={() => void copyShareUrl()}
                className="btn btn-primary h-11 shrink-0 px-3 text-[12px]"
              >
                <Clipboard className="h-3 w-3" /> 复制
              </button>
            </div>
            <div className="mt-4 flex gap-2">
              <a
                href={share.url}
                target="_blank"
                rel="noreferrer"
                className="btn btn-secondary min-h-[44px] flex-1"
              >
                <ExternalLink className="h-3.5 w-3.5" /> 预览只读页
              </a>
              <button
                type="button"
                onClick={() => {
                  setShare(null);
                  showToast(sharedView ? "分享链接已就绪" : "分享链接已创建");
                }}
                className="btn btn-primary min-h-[44px] flex-1"
              >
                <Share2 className="h-3.5 w-3.5" /> 完成
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
