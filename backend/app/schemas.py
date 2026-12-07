from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

TripStatus = Literal["draft", "generating", "ready", "failed"]
ItemType = Literal["attraction", "meal", "transit", "hotel_area", "rest", "note"]
BudgetLevel = Literal["economy", "comfort", "premium"]
Pace = Literal["relaxed", "balanced", "packed"]
TransitMode = Literal["walk", "transit", "drive", "taxi"]
FeedbackReason = Literal[
    "too_busy",
    "too_empty",
    "bad_poi",
    "route",
    "budget",
    "food_hotel",
    "weather",
    "other",
]

TIME_PATTERN = r"^([01]\d|2[0-3]):[0-5]\d$"
DATE_PATTERN = r"^\d{4}-\d{2}-\d{2}$"


class TripIntake(BaseModel):
    model_config = ConfigDict(extra="ignore")

    departure_city: Optional[str] = None
    destination: Optional[str] = None
    start_date: Optional[str] = Field(default=None, pattern=DATE_PATTERN)
    days: int = Field(default=3, ge=2, le=7)
    travelers: int = Field(default=2, ge=1, le=6)
    budget_level: BudgetLevel = "comfort"
    budget_total: Optional[float] = Field(default=None, ge=0)
    pace: Pace = "balanced"
    interests: List[str] = Field(default_factory=list)
    notes: Optional[str] = None
    undecided_destination: bool = False

    def missing_fields(self) -> List[str]:
        """列出生成行程前仍然缺失的必填信息，供对话流程继续追问。"""
        missing: List[str] = []
        if not self.destination and not self.undecided_destination:
            missing.append("destination")
        if not self.start_date:
            missing.append("start_date")
        if not self.days:
            missing.append("days")
        return missing

    def ready_for_generation(self) -> bool:
        """判断目的地、日期和天数等关键信息是否已经齐全。"""
        return not self.missing_fields() and bool(self.destination)


class TripCreateRequest(TripIntake):
    """行程录入信息，以及可选的用户自定义显示名称。"""

    title: Optional[str] = Field(default=None, max_length=200)

    @field_validator("title")
    @classmethod
    def _strip_title(cls, value: Optional[str]) -> Optional[str]:
        """清洗可选的行程创建名称；传入空白字符串时拒绝该请求。"""
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("行程名称不能为空")
        return cleaned


class TripRenameRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    title: str = Field(min_length=1, max_length=200)

    @field_validator("title")
    @classmethod
    def _strip_title(cls, value: str) -> str:
        """清洗行程重命名请求中的名称，并拒绝纯空白值。"""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("行程名称不能为空")
        return cleaned


class POI(BaseModel):
    model_config = ConfigDict(extra="ignore")

    amap_id: str
    name: str
    address: str = ""
    lng: float
    lat: float
    category: str = "attraction"
    # 高德返回的可选商户详情；旧版保存的计划可能没有这些字段。
    rating: Optional[float] = None
    avg_cost: Optional[float] = None
    opening_hours: str = ""
    telephone: str = ""
    business_area: str = ""
    tags: str = ""

class TransitInfo(BaseModel):
    model_config = ConfigDict(extra="ignore")

    mode: TransitMode = "drive"
    distance_m: int = Field(default=0, ge=0)
    duration_min: int = Field(default=0, ge=0)


PriceSourceKind = Literal["official", "platform", "estimate", "live"]
PriceConfidence = Literal["high", "medium", "low"]


class PriceSource(BaseModel):
    model_config = ConfigDict(extra="ignore")

    kind: PriceSourceKind = "estimate"
    source_name: str = "行程估算"
    source_url: Optional[str] = None
    checked_at: Optional[str] = None
    confidence: PriceConfidence = "low"
    note: Optional[str] = None


class CostEstimate(BaseModel):
    model_config = ConfigDict(extra="ignore")

    min: float = Field(default=0, ge=0)
    max: float = Field(default=0, ge=0)
    source: PriceSource = Field(default_factory=PriceSource)


class VisitCheck(BaseModel):
    model_config = ConfigDict(extra="ignore")

    opening_hours: str = ""
    # 0 表示周一，6 表示周日，与 Python 的 weekday() 一致。
    closed_days: List[int] = Field(default_factory=list)
    reservation_required: bool = False
    source_name: str = ""
    source_url: Optional[str] = None
    checked_at: Optional[str] = None
    confidence: PriceConfidence = "low"
    note: Optional[str] = None

class WeatherInfo(BaseModel):
    model_config = ConfigDict(extra="ignore")

    condition: str
    temp_min: int
    temp_max: int
    source: Literal["forecast", "seasonal"] = "seasonal"


class PlanItem(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str = Field(default_factory=lambda: uuid.uuid4().hex[:12])
    type: ItemType = "attraction"
    title: str = Field(min_length=1, max_length=120)
    start_time: str = Field(pattern=TIME_PATTERN)
    end_time: str = Field(pattern=TIME_PATTERN)
    poi: Optional[POI] = None
    transit: Optional[TransitInfo] = None
    cost_estimate: Optional[CostEstimate] = None
    visit_check: Optional[VisitCheck] = None
    tips: List[str] = Field(default_factory=list)
    navigation_url: Optional[str] = None
    booking_url: Optional[str] = None


class DayPlan(BaseModel):
    model_config = ConfigDict(extra="ignore")

    day_index: int = Field(ge=1)
    date: str = Field(pattern=DATE_PATTERN)
    theme: str = ""
    items: List[PlanItem] = Field(default_factory=list)
    daily_cost_estimate: CostEstimate = Field(default_factory=CostEstimate)
    weather: Optional[WeatherInfo] = None


class Budget(BaseModel):
    model_config = ConfigDict(extra="ignore")

    currency: Literal["CNY"] = "CNY"
    total: float = Field(default=0, ge=0)
    lodging: float = Field(default=0, ge=0)
    food: float = Field(default=0, ge=0)
    transport: float = Field(default=0, ge=0)
    tickets: float = Field(default=0, ge=0)
    other: float = Field(default=0, ge=0)


class ItineraryPlan(BaseModel):
    model_config = ConfigDict(extra="ignore")

    title: str = Field(min_length=1, max_length=160)
    summary: str = ""
    destination: str
    days: List[DayPlan] = Field(min_length=1)
    budget: Budget = Field(default_factory=Budget)
    warnings: List[str] = Field(default_factory=list)


class MessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    role: str
    content: str
    events: Optional[Dict[str, Any]] = None
    created_at: datetime


class TripResponse(BaseModel):
    id: str
    title: str
    status: TripStatus
    version: int
    intake: TripIntake
    itinerary: Optional[ItineraryPlan] = None
    missing_fields: List[str] = Field(default_factory=list)
    messages: List[MessageOut] = Field(default_factory=list)
    share_token: Optional[str] = None
    share_url: Optional[str] = None
    created_at: datetime
    updated_at: datetime


class TripSummary(BaseModel):
    id: str
    title: str
    status: TripStatus
    version: int
    destination: Optional[str] = None
    start_date: Optional[str] = None
    days: int
    travelers: int
    has_itinerary: bool
    updated_at: datetime


CollaborationRole = Literal["owner", "collaborator"]
SuggestionStatus = Literal["pending", "accepted", "dismissed"]


class CollaborationInviteRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    reset: bool = False


class CollaborationInviteResponse(BaseModel):
    token: str
    url: str


class CollaborationJoinResponse(BaseModel):
    trip_id: str
    role: CollaborationRole


class CollaborationMemberOut(BaseModel):
    user_id: str
    email: str
    joined_at: datetime


class TripSuggestionCreate(BaseModel):
    model_config = ConfigDict(extra="ignore")

    body: str = Field(min_length=1, max_length=300)
    day_index: Optional[int] = Field(default=None, ge=1, le=7)
    item_id: Optional[str] = Field(default=None, max_length=32)

    @field_validator("body")
    @classmethod
    def _strip_body(cls, value: str) -> str:
        """清洗协作建议正文，避免保存只有空格的无效建议。"""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("建议内容不能为空")
        return cleaned


class TripSuggestionOut(BaseModel):
    id: int
    trip_id: str
    day_index: Optional[int] = None
    item_id: Optional[str] = None
    item_title: Optional[str] = None
    body: str
    status: SuggestionStatus
    author_user_id: str
    author_email: str
    resolved_at: Optional[datetime] = None
    applied_version: Optional[int] = None
    created_at: datetime


class CollaborationTripResponse(BaseModel):
    id: str
    title: str
    status: TripStatus
    version: int
    intake: TripIntake
    itinerary: Optional[ItineraryPlan] = None
    role: CollaborationRole
    owner_email: str
    invite_url: Optional[str] = None
    members: List[CollaborationMemberOut] = Field(default_factory=list)
    suggestions: List[TripSuggestionOut] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class CollaborationTripSummary(BaseModel):
    id: str
    title: str
    status: TripStatus
    destination: Optional[str] = None
    start_date: Optional[str] = None
    days: int
    travelers: int
    updated_at: datetime
    owner_email: str
    pending_suggestions: int = 0


ProgressStatus = Literal["done", "skipped", "pending"]


class TripProgressUpdate(BaseModel):
    model_config = ConfigDict(extra="ignore")

    status: ProgressStatus


class TripProgressItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    item_id: str
    status: Literal["done", "skipped"]
    updated_at: datetime


class TripProgressResponse(BaseModel):
    version: int
    items: List[TripProgressItem] = Field(default_factory=list)


class PublicShareResponse(BaseModel):
    title: str
    status: str
    version: int
    itinerary: Optional[ItineraryPlan] = None
    updated_at: datetime


class CopyTripRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    start_date: Optional[str] = Field(default=None, pattern=DATE_PATTERN)


class TripTemplateCreate(BaseModel):
    model_config = ConfigDict(extra="ignore")

    name: Optional[str] = Field(default=None, max_length=200)


class TripTemplateUseRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    start_date: Optional[str] = Field(default=None, pattern=DATE_PATTERN)


class TripTemplateOut(BaseModel):
    id: str
    name: str
    title: str
    destination: Optional[str] = None
    start_date: Optional[str] = None
    days: int
    travelers: int
    created_at: datetime
    updated_at: datetime

class ChatRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    message: str = Field(default="", max_length=4000)
    intake_patch: Optional[Dict[str, Any]] = None
    force_generate: bool = False
    replace_message_id: Optional[int] = Field(default=None, ge=1)


class TripFeedbackRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    rating: int = Field(ge=1, le=5)
    day_index: Optional[int] = Field(default=None, ge=1, le=7)
    reasons: List[FeedbackReason] = Field(default_factory=list, max_length=8)
    comment: Optional[str] = Field(default=None, max_length=500)

    @field_validator("reasons")
    @classmethod
    def dedupe_reasons(cls, value: List[FeedbackReason]) -> List[FeedbackReason]:
        """按原顺序去除重复的反馈原因，避免统计结果被重复项放大。"""
        return list(dict.fromkeys(value))

    @field_validator("comment")
    @classmethod
    def clean_comment(cls, value: Optional[str]) -> Optional[str]:
        """去除评价备注首尾空白，并把空内容统一转换为 None。"""
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class TripFeedbackResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    trip_id: str
    itinerary_version: int
    rating: int
    day_index: Optional[int] = None
    reasons: List[FeedbackReason] = Field(default_factory=list)
    comment: Optional[str] = None
    created_at: datetime
    updated_at: datetime


class ItineraryOperation(BaseModel):
    model_config = ConfigDict(extra="ignore")

    op: Literal["remove_item", "move_item", "replace_item", "update_item", "add_item"]
    item_id: Optional[str] = None
    day_index: Optional[int] = Field(default=None, ge=1)
    to_day_index: Optional[int] = Field(default=None, ge=1)
    position: Optional[int] = Field(default=None, ge=0)
    item: Optional[PlanItem] = None
    poi: Optional[POI] = None



DayAdjustReason = Literal["late", "weather", "rest", "swap"]


class DayAdjustmentRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    base_version: int = Field(ge=0)
    day_index: int = Field(ge=1)
    reason: DayAdjustReason
    note: str = Field(default="", max_length=200)

    @field_validator("note")
    @classmethod
    def _strip_note(cls, value: str) -> str:
        """去除单日调整备注首尾空白，保留内部换行和语义。"""
        return value.strip()


class DayAdjustmentApplyRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    base_version: int = Field(ge=0)
    day_index: int = Field(ge=1)
    itinerary: ItineraryPlan


class DayAdjustmentPreview(BaseModel):
    base_version: int
    day_index: int
    proposal: ItineraryPlan
    message: str = ""
    changes: List[str] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)

class EditRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    base_version: int = Field(ge=0)
    operations: List[ItineraryOperation] = Field(min_length=1)


class ShareResponse(BaseModel):
    token: str
    url: str


class PoiCandidate(BaseModel):
    amap_id: str
    name: str
    address: str = ""
    lng: float
    lat: float
    category: str = "attraction"
    rating: Optional[float] = None
    avg_cost: Optional[float] = None
    opening_hours: str = ""
    telephone: str = ""
    business_area: str = ""
    tags: str = ""
    distance_m: Optional[int] = None

class ConfigResponse(BaseModel):
    demo_mode: bool
    auth_enabled: bool = True
    amap_js_key: Optional[str] = None
    amap_security_code: Optional[str] = None
    max_days: int
    pdf_enabled: bool


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    email: str
    created_at: datetime
    last_login_at: Optional[datetime] = None


class AuthCodeRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    email: str = Field(min_length=3, max_length=254)


class AuthCodeResponse(BaseModel):
    ok: bool = True
    expires_in: int
    resend_after: int
    dev_code: Optional[str] = None


class AuthVerifyRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    email: str = Field(min_length=3, max_length=254)
    code: str = Field(min_length=6, max_length=6)


class AuthRegisterRequest(BaseModel):
    """邮箱注册：验证码用于证明邮箱归属，密码随后用于常规登录。"""

    model_config = ConfigDict(extra="ignore")

    email: str = Field(min_length=3, max_length=254)
    code: str = Field(min_length=6, max_length=6)
    password: str = Field(min_length=1, max_length=128)


class AuthRegisterResponse(BaseModel):
    """注册成功后的回执：不回传登录态，用户需回到登录页完成登录。"""

    email: str


class AuthChangePasswordRequest(BaseModel):
    """修改密码：已设置过密码的账号需要提供当前密码。"""

    model_config = ConfigDict(extra="ignore")

    current_password: Optional[str] = Field(default=None, max_length=128)
    new_password: str = Field(min_length=1, max_length=128)


class AuthPasswordLoginRequest(BaseModel):
    """邮箱 + 密码登录。"""

    model_config = ConfigDict(extra="ignore")

    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=128)


class AuthVerifyResponse(BaseModel):
    user: UserOut
    claimed_trips: int = 0


class MeResponse(BaseModel):
    user: Optional[UserOut] = None
    auth_enabled: bool
    trip_count: int = 0
    # 是否已设置密码，用于设置页区分「修改密码」与「设置密码」。
    has_password: bool = False


class ValidationResult(BaseModel):
    errors: List[str] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)


class ApiError(BaseModel):
    detail: str
    code: str = "error"
    issues: Optional[List[str]] = None


class ToolEvent(BaseModel):
    name: str
    status: Literal["started", "completed", "failed"]
    summary: str = ""



class TripReminderUpdate(BaseModel):
    enabled: bool
    daily_hour: int = Field(default=7, ge=0, le=23)
    advance_days: int = Field(default=3, ge=0, le=14)


class TripReminderDeliveryOut(BaseModel):
    kind: str
    slot_key: str
    status: Literal["pending", "sent", "failed", "skipped"]
    attempts: int = 0
    error: Optional[str] = None
    sent_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class TripReminderOut(BaseModel):
    enabled: bool
    daily_hour: int
    advance_days: int
    email: Optional[str] = None
    smtp_ready: bool = False
    unsubscribe_token: str
    recent_deliveries: List[TripReminderDeliveryOut] = Field(default_factory=list)

ExpenseCategory = Literal["transport", "food", "tickets", "lodging", "other"]


class TripExpenseCreate(BaseModel):
    model_config = ConfigDict(extra="ignore")

    title: str = Field(min_length=1, max_length=60)
    amount: int = Field(gt=0, le=1_000_000)
    category: ExpenseCategory = "other"
    day_index: Optional[int] = Field(default=None, ge=1, le=7)
    note: Optional[str] = Field(default=None, max_length=200)

    @field_validator("title")
    @classmethod
    def _strip_title(cls, value: str) -> str:
        """清洗花费记录名称，并拒绝纯空白值。"""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("花费名称不能为空")
        return cleaned

    @field_validator("note")
    @classmethod
    def _strip_note(cls, value: Optional[str]) -> Optional[str]:
        """清洗花费备注，把空白内容统一转换为 None。"""
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class TripExpenseOut(BaseModel):
    id: int
    trip_id: str
    day_index: Optional[int] = None
    category: ExpenseCategory
    title: str
    amount: int
    note: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class TripExpenseCategoryTotal(BaseModel):
    category: ExpenseCategory
    estimated: int = 0
    actual: int = 0


class TripExpenseDayTotal(BaseModel):
    day_index: int
    date: Optional[str] = None
    estimated: int = 0
    actual: int = 0


class TripExpenseSummary(BaseModel):
    estimated_total: int = 0
    actual_total: int = 0
    remaining: int = 0
    per_category: List[TripExpenseCategoryTotal] = Field(default_factory=list)
    per_day: List[TripExpenseDayTotal] = Field(default_factory=list)


class TripExpenseList(BaseModel):
    items: List[TripExpenseOut] = Field(default_factory=list)
    summary: TripExpenseSummary
