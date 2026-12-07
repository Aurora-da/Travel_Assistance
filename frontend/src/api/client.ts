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

async function requestVoid(path: string, init?: RequestInit): Promise<void> {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: "include",
    ...init,
  });
  if (!response.ok) throw await parseError(response);
}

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

export function getConfig(): Promise<AppConfig> {
  return request<AppConfig>("/api/config");
}

export function getTrips(): Promise<TripSummary[]> {
  return request<TripSummary[]>("/api/trips");
}

export function requestLoginCode(email: string): Promise<AuthCodeResponse> {
  return request<AuthCodeResponse>("/api/auth/request-code", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export function verifyLoginCode(email: string, code: string): Promise<AuthVerifyResponse> {
  return request<AuthVerifyResponse>("/api/auth/verify", {
    method: "POST",
    body: JSON.stringify({ email, code }),
  });
}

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

export function loginWithPassword(
  email: string,
  password: string,
): Promise<AuthVerifyResponse> {
  return request<AuthVerifyResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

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

export function logout(): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>("/api/auth/logout", { method: "POST" });
}

export function getMe(): Promise<MeResponse> {
  return request<MeResponse>("/api/me");
}

export function deleteAccount(): Promise<{ ok: boolean; deleted_trips: number }> {
  return request<{ ok: boolean; deleted_trips: number }>("/api/me", { method: "DELETE" });
}

export function createTrip(intake?: Partial<TripIntake>, title?: string): Promise<Trip> {
  return request<Trip>("/api/trips", {
    method: "POST",
    body: intake || title ? JSON.stringify({ ...intake, title }) : undefined,
  });
}

export function renameTrip(tripId: string, title: string): Promise<Trip> {
  return request<Trip>(`/api/trips/${tripId}`, {
    method: "PATCH",
    body: JSON.stringify({ title }),
  });
}

export function getTrip(tripId: string): Promise<Trip> {
  return request<Trip>(`/api/trips/${tripId}`);
}

export function deleteTrip(tripId: string): Promise<void> {
  return requestVoid(`/api/trips/${tripId}`, { method: "DELETE" });
}

export function stopChat(tripId: string): Promise<Trip> {
  return request<Trip>(`/api/trips/${tripId}/chat/stop`, { method: "POST" });
}

export function copyTrip(tripId: string, startDate?: string): Promise<Trip> {
  return request<Trip>(`/api/trips/${tripId}/copy`, {
    method: "POST",
    body: startDate ? JSON.stringify({ start_date: startDate }) : undefined,
  });
}

export function getTemplates(): Promise<TripTemplate[]> {
  return request<TripTemplate[]>("/api/templates");
}

export function saveTripAsTemplate(tripId: string, name?: string): Promise<TripTemplate> {
  return request<TripTemplate>(`/api/trips/${tripId}/templates`, {
    method: "POST",
    body: name ? JSON.stringify({ name }) : undefined,
  });
}

export function useTripTemplate(templateId: string, startDate?: string): Promise<Trip> {
  return request<Trip>(`/api/templates/${templateId}/use`, {
    method: "POST",
    body: startDate ? JSON.stringify({ start_date: startDate }) : undefined,
  });
}

export async function deleteTripTemplate(templateId: string): Promise<void> {
  const response = await fetch(`${API_BASE}/api/templates/${templateId}`, {
    method: "DELETE",
    credentials: "include",
  });
  if (!response.ok) throw await parseError(response);
}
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

export function getPoiCandidates(
  tripId: string,
  itemId: string,
  query = "景点",
): Promise<PoiCandidate[]> {
  const params = new URLSearchParams({ q: query, item_id: itemId });
  return request<PoiCandidate[]>(`/api/trips/${tripId}/poi-candidates?${params.toString()}`);
}

export function undoTrip(tripId: string): Promise<Trip> {
  return request<Trip>(`/api/trips/${tripId}/undo`, { method: "POST" });
}

export function getTripProgress(tripId: string): Promise<TripProgressResponse> {
  return request<TripProgressResponse>(`/api/trips/${tripId}/progress`);
}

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

export function getTripFeedback(tripId: string): Promise<TripFeedback | null> {
  return request<TripFeedback | null>(`/api/trips/${tripId}/feedback`);
}

export function saveTripFeedback(
  tripId: string,
  feedback: TripFeedbackRequest,
): Promise<TripFeedback> {
  return request<TripFeedback>(`/api/trips/${tripId}/feedback`, {
    method: "POST",
    body: JSON.stringify(feedback),
  });
}

export function shareTrip(tripId: string): Promise<{ token: string; url: string }> {
  return request<{ token: string; url: string }>(`/api/trips/${tripId}/share`, { method: "POST" });
}

export function getSharedTrip(token: string): Promise<PublicShare> {
  return request<PublicShare>(`/api/share/${encodeURIComponent(token)}`);
}

export function pdfUrl(token: string): string {
  return `${API_BASE}/api/share/${encodeURIComponent(token)}/pdf`;
}

export function icsUrl(token: string): string {
  return `${API_BASE}/api/share/${encodeURIComponent(token)}/ics`;
}

export function copySharedTrip(token: string): Promise<Trip> {
  return request<Trip>(`/api/share/${encodeURIComponent(token)}/copy`, { method: "POST" });
}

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




export function getTripReminder(tripId: string): Promise<TripReminder> {
  return request<TripReminder>(`/api/trips/${tripId}/reminder`);
}

export function putTripReminder(
  tripId: string,
  payload: TripReminderUpdate,
): Promise<TripReminder> {
  return request<TripReminder>(`/api/trips/${tripId}/reminder`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function getTripExpenses(tripId: string): Promise<TripExpenseList> {
  return request<TripExpenseList>(`/api/trips/${tripId}/expenses`);
}

export function addTripExpense(
  tripId: string,
  payload: TripExpenseCreate,
): Promise<TripExpense> {
  return request<TripExpense>(`/api/trips/${tripId}/expenses`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteTripExpense(tripId: string, expenseId: number): Promise<void> {
  return requestVoid(`/api/trips/${tripId}/expenses/${expenseId}`, {
    method: "DELETE",
  });
}

export function createCollaborationInvite(
  tripId: string,
  reset = false,
): Promise<CollaborationInvite> {
  return request<CollaborationInvite>(`/api/trips/${tripId}/collaboration/invite`, {
    method: "POST",
    body: JSON.stringify({ reset }),
  });
}

export function cancelCollaboration(tripId: string): Promise<void> {
  return requestVoid(`/api/trips/${tripId}/collaboration`, { method: "DELETE" });
}

export function joinCollaboration(token: string): Promise<CollaborationJoin> {
  return request<CollaborationJoin>(`/api/collaboration/join/${encodeURIComponent(token)}`, {
    method: "POST",
  });
}

export function getCollaborationTrips(): Promise<CollaborationTripSummary[]> {
  return request<CollaborationTripSummary[]>("/api/collaboration/trips");
}

export function getCollaborationTrip(tripId: string): Promise<CollaborationTrip> {
  return request<CollaborationTrip>(`/api/collaboration/trips/${tripId}`);
}

export function createTripSuggestion(
  tripId: string,
  payload: TripSuggestionCreate,
): Promise<TripSuggestion> {
  return request<TripSuggestion>(`/api/trips/${tripId}/suggestions`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function dismissTripSuggestion(
  tripId: string,
  suggestionId: number,
): Promise<TripSuggestion> {
  return request<TripSuggestion>(
    `/api/trips/${tripId}/suggestions/${suggestionId}/dismiss`,
    { method: "POST" },
  );
}

export function removeCollaborationMember(tripId: string, userId: string): Promise<void> {
  return requestVoid(
    `/api/trips/${tripId}/collaboration/members/${encodeURIComponent(userId)}`,
    { method: "DELETE" },
  );
}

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
