import type {
  AppConfig,
  AuthCodeResponse,
  AuthVerifyResponse,
  ChatRequest,
  DayAdjustmentPreview,
  DayAdjustReason,
  ItineraryOperation,
  MeResponse,
  PoiCandidate,
  PublicShare,
  SSEEvent,
  Trip,
  TripExpense,
  TripExpenseCreate,
  TripExpenseList,
  TripFeedback,
  TripFeedbackRequest,
  TripIntake,
  TripProgressResponse,
  TripProgressUpdateStatus,
  TripReminder,
  TripReminderUpdate,
  TripSummary,
  TripTemplate,
  CollaborationInvite,
  CollaborationJoin,
  CollaborationTrip,
  CollaborationTripSummary,
  TripSuggestion,
  TripSuggestionCreate,
} from "../types";
import { consumeSSE } from "../lib/sse";

const API_BASE = (import.meta.env.VITE_API_BASE ?? "").replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  code: string;
  issues: string[];
  currentVersion?: number;

  constructor(
    message: string,
    status: number,
    code = "error",
    issues: string[] = [],
    currentVersion?: number,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.issues = issues;
    this.currentVersion = currentVersion;
  }
}

/** 从失败响应中解析后端统一的错误结构，并转换为 ApiError。 */
async function parseError(response: Response): Promise<ApiError> {
  let payload: any = null;
  try {
    payload = await response.json();
  } catch {
    // 忽略非 JSON 错误
  }
  const detail = payload?.detail;
  if (typeof detail === "string") {
    return new ApiError(detail, response.status);
  }
  if (detail && typeof detail === "object") {
    return new ApiError(
      String(detail.message ?? "请求失败"),
      response.status,
      String(detail.code ?? "error"),
      Array.isArray(detail.issues) ? detail.issues.map(String) : [],
      typeof detail.current_version === "number" ? detail.current_version : undefined,
    );
  }
  return new ApiError(payload?.message ?? `请求失败（${response.status}）`, response.status);
}

/** 发送不关心响应体的请求，失败时抛出解析后的 ApiError。 */
async function requestVoid(path: string, init?: RequestInit): Promise<void> {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: "include",
    ...init,
  });
  if (!response.ok) throw await parseError(response);
}

/** 发送 JSON 请求并解析响应体，自动携带登录 Cookie。 */
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: "include",
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (!response.ok) throw await parseError(response);
  return (await response.json()) as T;
}

/** 获取应用公开配置（如演示模式、功能开关）。 */
export function getConfig(): Promise<AppConfig> {
  return request<AppConfig>("/api/config");
}

/** 获取当前账号的行程摘要列表。 */
export function getTrips(): Promise<TripSummary[]> {
  return request<TripSummary[]>("/api/trips");
}

/** 请求向指定邮箱发送登录验证码。 */
export function requestLoginCode(email: string): Promise<AuthCodeResponse> {
  return request<AuthCodeResponse>("/api/auth/request-code", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

/** 使用邮箱验证码完成登录。 */
export function verifyLoginCode(email: string, code: string): Promise<AuthVerifyResponse> {
  return request<AuthVerifyResponse>("/api/auth/verify", {
    method: "POST",
    body: JSON.stringify({ email, code }),
  });
}

/** 使用邮箱、验证码和密码注册新账号。 */
export function registerAccount(
  email: string,
  code: string,
  password: string,
): Promise<{ email: string }> {
  return request<{ email: string }>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({ email, code, password }),
  });
}

/** 使用邮箱和密码登录。 */
export function loginWithPassword(
  email: string,
  password: string,
): Promise<AuthVerifyResponse> {
  return request<AuthVerifyResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

/** 修改当前账号密码，首次设置时无需传入旧密码。 */
export function changePassword(
  newPassword: string,
  currentPassword?: string,
): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>("/api/auth/change-password", {
    method: "POST",
    body: JSON.stringify({
      new_password: newPassword,
      current_password: currentPassword || undefined,
    }),
  });
}

/** 注销当前登录会话。 */
export function logout(): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>("/api/auth/logout", { method: "POST" });
}

/** 获取当前登录用户信息。 */
export function getMe(): Promise<MeResponse> {
  return request<MeResponse>("/api/me");
}

/** 删除当前账号及其全部行程数据。 */
export function deleteAccount(): Promise<{ ok: boolean; deleted_trips: number }> {
  return request<{ ok: boolean; deleted_trips: number }>("/api/me", { method: "DELETE" });
}

/** 新建行程，可附带初始出行需求和自定义名称。 */
export function createTrip(intake?: Partial<TripIntake>, title?: string): Promise<Trip> {
  return request<Trip>("/api/trips", {
    method: "POST",
    body: intake || title ? JSON.stringify({ ...intake, title }) : undefined,
  });
}

/** 修改指定行程的名称。 */
export function renameTrip(tripId: string, title: string): Promise<Trip> {
  return request<Trip>(`/api/trips/${tripId}`, {
    method: "PATCH",
    body: JSON.stringify({ title }),
  });
}

/** 获取指定行程的完整数据。 */
export function getTrip(tripId: string): Promise<Trip> {
  return request<Trip>(`/api/trips/${tripId}`);
}

/** 删除指定行程。 */
export function deleteTrip(tripId: string): Promise<void> {
  return requestVoid(`/api/trips/${tripId}`, { method: "DELETE" });
}

/** 请求终止指定行程正在执行的对话。 */
export function stopChat(tripId: string): Promise<Trip> {
  return request<Trip>(`/api/trips/${tripId}/chat/stop`, { method: "POST" });
}

/** 复制行程，可指定新的出发日期。 */
export function copyTrip(tripId: string, startDate?: string): Promise<Trip> {
  return request<Trip>(`/api/trips/${tripId}/copy`, {
    method: "POST",
    body: startDate ? JSON.stringify({ start_date: startDate }) : undefined,
  });
}

/** 获取当前账号保存的行程模板列表。 */
export function getTemplates(): Promise<TripTemplate[]> {
  return request<TripTemplate[]>("/api/templates");
}

/** 把指定行程保存为可复用的模板。 */
export function saveTripAsTemplate(tripId: string, name?: string): Promise<TripTemplate> {
  return request<TripTemplate>(`/api/trips/${tripId}/templates`, {
    method: "POST",
    body: name ? JSON.stringify({ name }) : undefined,
  });
}

/** 基于模板创建新行程，可指定出发日期。 */
export function useTripTemplate(templateId: string, startDate?: string): Promise<Trip> {
  return request<Trip>(`/api/templates/${templateId}/use`, {
    method: "POST",
    body: startDate ? JSON.stringify({ start_date: startDate }) : undefined,
  });
}

/** 删除指定行程模板。 */
export async function deleteTripTemplate(templateId: string): Promise<void> {
  const response = await fetch(`${API_BASE}/api/templates/${templateId}`, {
    method: "DELETE",
    credentials: "include",
  });
  if (!response.ok) throw await parseError(response);
}
/** 按版本号提交行程编辑操作，避免覆盖并发的修改。 */
export function patchItinerary(
  tripId: string,
  baseVersion: number,
  operations: ItineraryOperation[],
): Promise<Trip> {
  return request<Trip>(`/api/trips/${tripId}/itinerary`, {
    method: "PATCH",
    body: JSON.stringify({ base_version: baseVersion, operations }),
  });
}

/** 搜索可用于替换某个行程项的地点候选。 */
export function getPoiCandidates(
  tripId: string,
  itemId: string,
  query = "景点",
): Promise<PoiCandidate[]> {
  const params = new URLSearchParams({ q: query, item_id: itemId });
  return request<PoiCandidate[]>(`/api/trips/${tripId}/poi-candidates?${params.toString()}`);
}

/** 撤销指定行程的最近一次修改。 */
export function undoTrip(tripId: string): Promise<Trip> {
  return request<Trip>(`/api/trips/${tripId}/undo`, { method: "POST" });
}

/** 获取行程的执行进度。 */
export function getTripProgress(tripId: string): Promise<TripProgressResponse> {
  return request<TripProgressResponse>(`/api/trips/${tripId}/progress`);
}

/** 预览按原因调整某一天后的效果，不直接保存。 */
export function previewDayAdjustment(
  tripId: string,
  baseVersion: number,
  dayIndex: number,
  reason: DayAdjustReason,
  note: string,
): Promise<DayAdjustmentPreview> {
  return request<DayAdjustmentPreview>(`/api/trips/${tripId}/day-adjustments/preview`, {
    method: "POST",
    body: JSON.stringify({
      base_version: baseVersion,
      day_index: dayIndex,
      reason,
      note,
    }),
  });
}

/** 应用已经预览过的单日调整结果。 */
export function applyDayAdjustment(
  tripId: string,
  preview: DayAdjustmentPreview,
): Promise<Trip> {
  return request<Trip>(`/api/trips/${tripId}/day-adjustments/apply`, {
    method: "POST",
    body: JSON.stringify({
      base_version: preview.base_version,
      day_index: preview.day_index,
      itinerary: preview.proposal,
    }),
  });
}

/** 更新单个行程项的打卡状态。 */
export function updateTripProgress(
  tripId: string,
  itemId: string,
  status: TripProgressUpdateStatus,
): Promise<TripProgressResponse> {
  return request<TripProgressResponse>(
    `/api/trips/${tripId}/progress/${encodeURIComponent(itemId)}`,
    {
      method: "PUT",
      body: JSON.stringify({ status }),
    },
  );
}

/** 获取指定行程的用户评价。 */
export function getTripFeedback(tripId: string): Promise<TripFeedback | null> {
  return request<TripFeedback | null>(`/api/trips/${tripId}/feedback`);
}

/** 保存用户对行程的评分与文字反馈。 */
export function saveTripFeedback(
  tripId: string,
  feedback: TripFeedbackRequest,
): Promise<TripFeedback> {
  return request<TripFeedback>(`/api/trips/${tripId}/feedback`, {
    method: "POST",
    body: JSON.stringify(feedback),
  });
}

/** 生成行程分享链接。 */
export function shareTrip(tripId: string): Promise<{ token: string; url: string }> {
  return request<{ token: string; url: string }>(`/api/trips/${tripId}/share`, { method: "POST" });
}

/** 读取公开分享的行程内容。 */
export function getSharedTrip(token: string): Promise<PublicShare> {
  return request<PublicShare>(`/api/share/${encodeURIComponent(token)}`);
}

/** 拼接行程分享页的 PDF 下载地址。 */
export function pdfUrl(token: string): string {
  return `${API_BASE}/api/share/${encodeURIComponent(token)}/pdf`;
}

/** 拼接行程分享页的日历（ICS）下载地址。 */
export function icsUrl(token: string): string {
  return `${API_BASE}/api/share/${encodeURIComponent(token)}/ics`;
}

/** 把公开分享的行程复制到当前账号。 */
export function copySharedTrip(token: string): Promise<Trip> {
  return request<Trip>(`/api/share/${encodeURIComponent(token)}/copy`, { method: "POST" });
}

/** 以 SSE 流式方式发送对话消息，并逐个回调事件。 */
export async function streamChat(
  tripId: string,
  body: ChatRequest,
  onEvent: (event: SSEEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch(`${API_BASE}/api/trips/${tripId}/chat`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) throw await parseError(response);
  await consumeSSE(response, onEvent);
}




/** 获取行程的行前提醒设置。 */
export function getTripReminder(tripId: string): Promise<TripReminder> {
  return request<TripReminder>(`/api/trips/${tripId}/reminder`);
}

/** 更新行程的行前提醒设置。 */
export function putTripReminder(
  tripId: string,
  payload: TripReminderUpdate,
): Promise<TripReminder> {
  return request<TripReminder>(`/api/trips/${tripId}/reminder`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

/** 获取行程的记账明细与汇总。 */
export function getTripExpenses(tripId: string): Promise<TripExpenseList> {
  return request<TripExpenseList>(`/api/trips/${tripId}/expenses`);
}

/** 为行程新增一笔支出。 */
export function addTripExpense(
  tripId: string,
  payload: TripExpenseCreate,
): Promise<TripExpense> {
  return request<TripExpense>(`/api/trips/${tripId}/expenses`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** 删除行程中的指定支出记录。 */
export function deleteTripExpense(tripId: string, expenseId: number): Promise<void> {
  return requestVoid(`/api/trips/${tripId}/expenses/${expenseId}`, {
    method: "DELETE",
  });
}

/** 创建或重置行程协作邀请链接。 */
export function createCollaborationInvite(
  tripId: string,
  reset = false,
): Promise<CollaborationInvite> {
  return request<CollaborationInvite>(`/api/trips/${tripId}/collaboration/invite`, {
    method: "POST",
    body: JSON.stringify({ reset }),
  });
}

/** 关闭行程协作。 */
export function cancelCollaboration(tripId: string): Promise<void> {
  return requestVoid(`/api/trips/${tripId}/collaboration`, { method: "DELETE" });
}

/** 通过邀请令牌加入协作行程。 */
export function joinCollaboration(token: string): Promise<CollaborationJoin> {
  return request<CollaborationJoin>(`/api/collaboration/join/${encodeURIComponent(token)}`, {
    method: "POST",
  });
}

/** 获取当前用户参与协作的行程列表。 */
export function getCollaborationTrips(): Promise<CollaborationTripSummary[]> {
  return request<CollaborationTripSummary[]>("/api/collaboration/trips");
}

/** 获取协作行程详情。 */
export function getCollaborationTrip(tripId: string): Promise<CollaborationTrip> {
  return request<CollaborationTrip>(`/api/collaboration/trips/${tripId}`);
}

/** 在协作行程中提交一条修改建议。 */
export function createTripSuggestion(
  tripId: string,
  payload: TripSuggestionCreate,
): Promise<TripSuggestion> {
  return request<TripSuggestion>(`/api/trips/${tripId}/suggestions`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** 忽略一条协作修改建议。 */
export function dismissTripSuggestion(
  tripId: string,
  suggestionId: number,
): Promise<TripSuggestion> {
  return request<TripSuggestion>(
    `/api/trips/${tripId}/suggestions/${suggestionId}/dismiss`,
    { method: "POST" },
  );
}

/** 移除协作行程中的成员。 */
export function removeCollaborationMember(tripId: string, userId: string): Promise<void> {
  return requestVoid(
    `/api/trips/${tripId}/collaboration/members/${encodeURIComponent(userId)}`,
    { method: "DELETE" },
  );
}

/** 以 SSE 流式方式采纳协作建议并接收处理进度。 */
export async function streamAcceptSuggestion(
  tripId: string,
  suggestionId: number,
  onEvent: (event: SSEEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch(
    `${API_BASE}/api/trips/${tripId}/suggestions/${suggestionId}/accept`,
    {
      method: "POST",
      credentials: "include",
      headers: { Accept: "text/event-stream" },
      signal,
    },
  );
  if (!response.ok) throw await parseError(response);
  await consumeSSE(response, onEvent);
}
