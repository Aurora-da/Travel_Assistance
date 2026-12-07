export type TripStatus = "draft" | "generating" | "ready" | "failed";
export type BudgetLevel = "economy" | "comfort" | "premium";
export type Pace = "relaxed" | "balanced" | "packed";
export type ItemType = "attraction" | "meal" | "transit" | "hotel_area" | "rest" | "note";
export type TransitMode = "walk" | "transit" | "drive" | "taxi";
export type FeedbackReason =
  | "too_busy"
  | "too_empty"
  | "bad_poi"
  | "route"
  | "budget"
  | "food_hotel"
  | "weather"
  | "other";

export interface TripIntake {
  departure_city?: string | null;
  destination?: string | null;
  start_date?: string | null;
  days: number;
  travelers: number;
  budget_level: BudgetLevel;
  budget_total?: number | null;
  pace: Pace;
  interests: string[];
  notes?: string | null;
  undecided_destination?: boolean;
}

export interface POI {
  amap_id: string;
  name: string;
  address: string;
  lng: number;
  lat: number;
  category: string;
  rating?: number | null;
  avg_cost?: number | null;
  opening_hours?: string;
  telephone?: string;
  business_area?: string;
  tags?: string;
}

export interface TransitInfo {
  mode: TransitMode;
  distance_m: number;
  duration_min: number;
}

export type PriceSourceKind = "official" | "platform" | "estimate" | "live";
export type PriceConfidence = "high" | "medium" | "low";

export interface PriceSource {
  kind: PriceSourceKind;
  source_name: string;
  source_url?: string | null;
  checked_at?: string | null;
  confidence: PriceConfidence;
  note?: string | null;
}

export interface CostEstimate {
  min: number;
  max: number;
  /** 旧版保存的计划可能没有价格来源字段；此时按估算价处理。 */
  source?: PriceSource | null;
}

export interface VisitCheck {
  opening_hours: string;
  closed_days: number[];
  reservation_required: boolean;
  source_name: string;
  source_url?: string | null;
  checked_at?: string | null;
  confidence: PriceConfidence;
  note?: string | null;
}

export interface WeatherInfo {
  condition: string;
  temp_min: number;
  temp_max: number;
  source: "forecast" | "seasonal";
}

export interface PlanItem {
  id: string;
  type: ItemType;
  title: string;
  start_time: string;
  end_time: string;
  poi?: POI | null;
  transit?: TransitInfo | null;
  cost_estimate?: CostEstimate | null;
  visit_check?: VisitCheck | null;
  tips: string[];
  navigation_url?: string | null;
  booking_url?: string | null;
}

export interface DayPlan {
  day_index: number;
  date: string;
  theme: string;
  items: PlanItem[];
  daily_cost_estimate: CostEstimate;
  weather?: WeatherInfo | null;
}

export interface Budget {
  currency: "CNY";
  total: number;
  lodging: number;
  food: number;
  transport: number;
  tickets: number;
  other: number;
}

export interface ItineraryPlan {
  title: string;
  summary: string;
  destination: string;
  days: DayPlan[];
  budget: Budget;
  warnings: string[];
}

export interface Message {
  id: number;
  role: "user" | "assistant" | "system";
  content: string;
  events?: Record<string, unknown> | null;
  created_at: string;
}

export interface Trip {
  id: string;
  title: string;
  status: TripStatus;
  version: number;
  intake: TripIntake;
  itinerary?: ItineraryPlan | null;
  missing_fields: string[];
  messages: Message[];
  share_token?: string | null;
  share_url?: string | null;
  created_at: string;
  updated_at: string;
}

export interface TripSummary {
  id: string;
  title: string;
  status: TripStatus;
  version: number;
  destination?: string | null;
  start_date?: string | null;
  days: number;
  travelers: number;
  has_itinerary: boolean;
  updated_at: string;
}

export type TripProgressStatus = "done" | "skipped";
export type TripProgressUpdateStatus = TripProgressStatus | "pending";

export interface TripProgressItem {
  item_id: string;
  status: TripProgressStatus;
  updated_at: string;
}

export interface TripProgressResponse {
  version: number;
  items: TripProgressItem[];
}

export type DayAdjustReason = "late" | "weather" | "rest" | "swap";

export interface DayAdjustmentPreview {
  base_version: number;
  day_index: number;
  proposal: ItineraryPlan;
  message: string;
  changes: string[];
  warnings: string[];
}

export interface TripTemplate {
  id: string;
  name: string;
  title: string;
  destination?: string | null;
  start_date?: string | null;
  days: number;
  travelers: number;
  created_at: string;
  updated_at: string;
}
export interface PublicShare {
  title: string;
  status: string;
  version: number;
  itinerary?: ItineraryPlan | null;
  updated_at: string;
}

export interface PoiCandidate extends POI {
  distance_m?: number | null;
}

export interface TripFeedback {
  id: number;
  trip_id: string;
  itinerary_version: number;
  rating: number;
  day_index: number | null;
  reasons: FeedbackReason[];
  comment: string | null;
  created_at: string;
  updated_at: string;
}

export interface TripFeedbackRequest {
  rating: number;
  day_index?: number | null;
  reasons: FeedbackReason[];
  comment?: string | null;
}

export interface UserAccount {
  id: string;
  email: string;
  created_at: string;
  last_login_at?: string | null;
}

export interface MeResponse {
  user: UserAccount | null;
  auth_enabled: boolean;
  trip_count: number;
  /** 当前账号是否已设置密码，用于区分「修改密码」与「设置密码」。 */
  has_password: boolean;
}

export interface AuthCodeResponse {
  ok: boolean;
  expires_in: number;
  resend_after: number;
  dev_code?: string | null;
}

export interface AuthVerifyResponse {
  user: UserAccount;
  claimed_trips: number;
}

export interface AppConfig {
  demo_mode: boolean;
  auth_enabled: boolean;
  amap_js_key?: string | null;
  amap_security_code?: string | null;
  max_days: number;
  pdf_enabled: boolean;
}

export interface ItineraryOperation {
  op: "remove_item" | "move_item" | "replace_item" | "update_item" | "add_item";
  item_id?: string;
  day_index?: number;
  to_day_index?: number;
  position?: number;
  item?: PlanItem;
  poi?: POI;
}

export interface ChatRequest {
  message?: string;
  intake_patch?: Partial<TripIntake> | null;
  force_generate?: boolean;
  replace_message_id?: number;
}

export interface SSEEvent {
  event: string;
  data: Record<string, unknown>;
}


export interface TripReminderDelivery {
  kind: "pre_trip" | "daily";
  slot_key: string;
  status: "pending" | "sent" | "failed" | "skipped";
  attempts: number;
  error?: string | null;
  sent_at?: string | null;
}

export interface TripReminder {
  enabled: boolean;
  daily_hour: number;
  advance_days: number;
  email?: string | null;
  smtp_ready: boolean;
  unsubscribe_token: string;
  recent_deliveries: TripReminderDelivery[];
}

export interface TripReminderUpdate {
  enabled: boolean;
  daily_hour: number;
  advance_days: number;
}


export type ExpenseCategory = "transport" | "food" | "tickets" | "lodging" | "other";

export interface TripExpense {
  id: number;
  trip_id: string;
  day_index?: number | null;
  category: ExpenseCategory;
  title: string;
  amount: number;
  note?: string | null;
  created_at: string;
}

export interface TripExpenseCreate {
  title: string;
  amount: number;
  category: ExpenseCategory;
  day_index?: number | null;
  note?: string | null;
}

export interface TripExpenseCategoryTotal {
  category: ExpenseCategory;
  estimated: number;
  actual: number;
}

export interface TripExpenseDayTotal {
  day_index: number;
  date?: string | null;
  estimated: number;
  actual: number;
}

export interface TripExpenseSummary {
  estimated_total: number;
  actual_total: number;
  remaining: number;
  per_category: TripExpenseCategoryTotal[];
  per_day: TripExpenseDayTotal[];
}

export interface TripExpenseList {
  items: TripExpense[];
  summary: TripExpenseSummary;
}

export type CollaborationRole = "owner" | "collaborator";
export type SuggestionStatus = "pending" | "accepted" | "dismissed";

export interface CollaborationInvite {
  token: string;
  url: string;
}

export interface CollaborationJoin {
  trip_id: string;
  role: CollaborationRole;
}

export interface CollaborationMember {
  user_id: string;
  email: string;
  joined_at: string;
}

export interface TripSuggestion {
  id: number;
  trip_id: string;
  day_index?: number | null;
  item_id?: string | null;
  item_title?: string | null;
  body: string;
  status: SuggestionStatus;
  author_user_id: string;
  author_email: string;
  resolved_at?: string | null;
  applied_version?: number | null;
  created_at: string;
}

export interface CollaborationTrip {
  id: string;
  title: string;
  status: TripStatus;
  version: number;
  intake: TripIntake;
  itinerary?: ItineraryPlan | null;
  role: CollaborationRole;
  owner_email: string;
  invite_url?: string | null;
  members: CollaborationMember[];
  suggestions: TripSuggestion[];
  created_at: string;
  updated_at: string;
}

export interface CollaborationTripSummary {
  id: string;
  title: string;
  status: TripStatus;
  destination?: string | null;
  start_date?: string | null;
  days: number;
  travelers: number;
  updated_at: string;
  owner_email: string;
  pending_suggestions: number;
}

export interface TripSuggestionCreate {
  body: string;
  day_index?: number | null;
  item_id?: string | null;
}
