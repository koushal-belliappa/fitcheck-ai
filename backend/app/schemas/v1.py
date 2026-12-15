from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class UserSummary(BaseModel):
    id: str
    email: str | None = None
    phone: str | None = None
    username: str | None = None
    date_of_birth: str | None = None
    display_name: str
    auth_provider: Literal["password", "google"] = "password"
    has_password: bool = True
    is_guest: bool


class SessionResponse(BaseModel):
    authenticated: bool
    user: UserSummary
    csrf_token: str
    ephemeral_storage: bool = False
    google_signin_mode: Literal["oauth", "demo", "unconfigured", "disabled"] = "disabled"
    google_client_configured: bool = False
    profile_incomplete: bool = False


class AuthRegisterRequest(BaseModel):
    full_name: str | None = Field(default=None, max_length=100)
    username: str | None = Field(default=None, min_length=3, max_length=32)
    date_of_birth: str | None = Field(default=None, min_length=10, max_length=10)
    email: str | None = Field(default=None, max_length=254)
    phone: str | None = Field(default=None, max_length=32)
    password: str = Field(min_length=8, max_length=128)


class AuthLoginRequest(BaseModel):
    identifier: str | None = Field(default=None, min_length=3, max_length=254)
    email: str | None = Field(default=None, max_length=254)
    phone: str | None = Field(default=None, max_length=32)
    password: str = Field(min_length=8, max_length=128)
    remember_me: bool = True


AuthCredentialsRequest = AuthLoginRequest


class ForgotPasswordRequest(BaseModel):
    identifier: str = Field(min_length=3, max_length=254)


class ForgotPasswordResponse(BaseModel):
    sent: bool = True
    delivery_channel: Literal["email", "phone"]
    masked_destination: str
    code_length: int = 6
    expires_in_seconds: int = 900
    dev_preview_code: str | None = None


class VerifyResetCodeRequest(BaseModel):
    identifier: str = Field(min_length=3, max_length=254)
    code: str = Field(min_length=6, max_length=12)


class VerifyResetCodeResponse(BaseModel):
    verified: bool = True
    reset_token: str
    expires_in_seconds: int = 900


class ResetPasswordRequest(BaseModel):
    reset_token: str | None = Field(default=None, min_length=8, max_length=256)
    identifier: str | None = Field(default=None, min_length=3, max_length=254)
    code: str | None = Field(default=None, min_length=6, max_length=12)
    new_password: str = Field(min_length=8, max_length=128)


class ResetPasswordResponse(BaseModel):
    reset: bool = True
    message: str


class ChangePasswordRequest(BaseModel):
    current_password: str | None = Field(default=None, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class UpdateAccountRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=100)
    username: str | None = Field(default=None, min_length=3, max_length=32)
    date_of_birth: str | None = Field(default=None, min_length=10, max_length=10)
    email: str | None = Field(default=None, max_length=254)
    phone: str | None = Field(default=None, max_length=32)


class GoogleDemoAuthRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    full_name: str | None = Field(default=None, max_length=100)
    username: str | None = Field(default=None, min_length=3, max_length=32)
    date_of_birth: str | None = Field(default=None, min_length=10, max_length=10)


class ChartRowSchema(BaseModel):
    size_label: str = Field(min_length=1, max_length=24)
    chest_min: float | None = Field(default=None, ge=15, le=220)
    chest_max: float | None = Field(default=None, ge=15, le=220)
    waist_min: float | None = Field(default=None, ge=15, le=200)
    waist_max: float | None = Field(default=None, ge=15, le=200)
    hip_min: float | None = Field(default=None, ge=20, le=220)
    hip_max: float | None = Field(default=None, ge=20, le=220)
    inseam_min: float | None = Field(default=None, ge=15, le=130)
    inseam_max: float | None = Field(default=None, ge=15, le=130)
    foot_length_min: float | None = Field(default=None, ge=5, le=45)
    foot_length_max: float | None = Field(default=None, ge=5, le=45)
    shoulder_min: float | None = Field(default=None, ge=10, le=90)
    shoulder_max: float | None = Field(default=None, ge=10, le=90)
    sleeve_min: float | None = Field(default=None, ge=8, le=120)
    sleeve_max: float | None = Field(default=None, ge=8, le=120)
    length_min: float | None = Field(default=None, ge=15, le=180)
    length_max: float | None = Field(default=None, ge=15, le=180)


class ChartPreviewSchema(BaseModel):
    chart_kind: Literal["body", "garment"]
    unit: Literal["cm", "in"]
    measurement_basis: Literal["circumference", "laid_flat"]
    source: str
    rows: list[ChartRowSchema]


class ProductDetailsSchema(BaseModel):
    source_url: str | None = None
    retailer_name: str | None = None
    price_text: str | None = None
    description: str | None = None
    material: str | None = None
    rating_text: str | None = None
    gallery_urls: list[str] = Field(default_factory=list)
    fetch_note: str | None = None


class ProductSummary(BaseModel):
    product_id: str
    title: str
    brand: str
    variant: str
    category: str = "tshirt"
    image_url: str | None
    chart_status: Literal["ready", "needs_chart", "needs_confirmation", "unsupported"]
    required_measurements: list[
        Literal[
            "chest",
            "waist",
            "hip",
            "inseam",
            "foot_length",
            "shoulder",
            "sleeve",
            "length",
        ]
    ]
    source_kind: Literal["sample", "retailer_import", "manual", "screenshot_ocr"]
    tryon_supported: bool
    is_sample: bool = False
    chart_version: int = 1
    observed_at: datetime | None = None
    provenance: dict[str, str] | None = None
    stock_by_size: dict[str, bool] | None = None
    chart_preview: ChartPreviewSchema | None = None
    details: ProductDetailsSchema | None = None


class ResolveProductRequest(BaseModel):
    url: str = Field(min_length=4, max_length=2048)
    variant: str | None = Field(default=None, max_length=120)


class ExtractedPageSnapshotSchema(BaseModel):
    title: str | None = Field(default=None, max_length=240)
    brand: str | None = Field(default=None, max_length=120)
    variant: str | None = Field(default=None, max_length=120)
    category: (
        Literal["tshirt", "top", "shirt", "dress", "outerwear", "shoes", "trousers"] | None
    ) = None
    price_text: str | None = Field(default=None, max_length=48)
    description: str | None = Field(default=None, max_length=600)
    material: str | None = Field(default=None, max_length=120)
    rating_text: str | None = Field(default=None, max_length=64)
    image_url: str | None = Field(default=None, max_length=1000)
    gallery_urls: list[str] = Field(default_factory=list, max_length=6)
    available_sizes: list[str] = Field(default_factory=list, max_length=32)
    chart_html: str | None = Field(default=None, max_length=250_000)
    chart_rows: list[ChartRowSchema] | None = Field(default=None, max_length=24)
    chart_unit: Literal["cm", "in"] | None = None
    chart_kind: Literal["body", "garment"] | None = None
    measurement_basis: Literal["circumference", "laid_flat"] | None = None


class ImportPageRequest(BaseModel):
    url: str = Field(min_length=4, max_length=2048)
    variant: str | None = Field(default=None, max_length=120)
    html: str | None = Field(default=None, max_length=3_200_000)
    extracted: ExtractedPageSnapshotSchema | None = None


class ManualProductRequest(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    brand: str = Field(min_length=1, max_length=100)
    category: Literal["tshirt", "top", "shirt", "dress", "outerwear", "shoes", "trousers"] = (
        "tshirt"
    )
    variant: str | None = Field(default=None, max_length=120)


class ChartDraftResponse(BaseModel):
    product_id: str
    chart_kind: Literal["body", "garment"]
    unit: Literal["cm", "in"]
    measurement_basis: Literal["circumference", "laid_flat"]
    confidence: float = Field(ge=0.0, le=1.0)
    rows: list[ChartRowSchema]
    warnings: list[str]


class ConfirmChartRequest(BaseModel):
    chart_kind: Literal["body", "garment"]
    unit: Literal["cm", "in"]
    measurement_basis: Literal["circumference", "laid_flat"]
    source: Literal["manual", "screenshot_ocr", "retailer_verified"]
    category: (
        Literal["tshirt", "top", "shirt", "dress", "outerwear", "shoes", "trousers"] | None
    ) = None
    rows: list[ChartRowSchema] = Field(min_length=1, max_length=24)


class RecommendationRequest(BaseModel):
    product_id: str = Field(min_length=1, max_length=64)
    measurements: dict[str, float] = Field(default_factory=dict)
    unit: Literal["cm", "in"] = "cm"
    preference: Literal["snug", "regular", "relaxed"] = "regular"
    profile_id: str | None = Field(default=None, max_length=64)


class SizeOptionDetail(BaseModel):
    size_label: str
    chart_range_text: str
    reason: str
    normalized_cm_range: str | None = None
    in_stock: bool | None = None


class EvidenceItem(BaseModel):
    source_type: Literal[
        "product_chart", "measurement", "review_signal", "brand_memory", "availability"
    ]
    summary: str
    count: int | None = None
    value: float | None = None
    unit: str | None = None


class RecommendationResponse(BaseModel):
    id: str
    product_id: str
    product_title: str
    brand: str
    is_sample: bool = False
    chart_version: int = 1
    status: Literal["recommended", "needs_input", "outside_chart"]
    best_size: SizeOptionDetail | None
    alternative: SizeOptionDetail | None
    confidence: Literal["high", "medium", "low"]
    measurements_used: dict[str, float]
    unit: Literal["cm", "in"]
    preference: Literal["snug", "regular", "relaxed"]
    chart_evidence: list[EvidenceItem]
    review_evidence: list[EvidenceItem]
    missing_fields: list[str]
    next_action: str | None = None
    tryon_eligible: bool
    feedback_outcome: Literal["too_small", "just_right", "too_large"] | None = None
    feedback_area: str | None = None
    created_at: datetime


class AcceptedFileLimits(BaseModel):
    max_bytes: int
    min_width: int
    min_height: int
    mime_types: list[str]


class TryOnCapabilitiesResponse(BaseModel):
    mode: Literal["live", "demo", "unavailable"]
    provider_name: str
    consent_version: str
    retention_summary: str
    provider_retention: str | None = None
    accepted_file_limits: AcceptedFileLimits


class TryOnJobCreateResponse(BaseModel):
    job_id: str
    state: Literal["queued", "processing", "ready", "failed", "cancelled", "expired"]


class ErrorDetailSchema(BaseModel):
    code: str
    message: str
    field: str | None = None


class TryOnJobStatusResponse(BaseModel):
    job_id: str
    state: Literal["queued", "processing", "ready", "failed", "cancelled", "expired"]
    stage: str
    original_url: str | None = None
    result_url: str | None = None
    expires_at: datetime | None = None
    mode: Literal["live", "demo"]
    error: ErrorDetailSchema | None = None


class StyleFeedbackRequest(BaseModel):
    job_id: str = Field(min_length=1, max_length=64)
    occasion: str | None = Field(default=None, max_length=80)
    opt_in: Literal[True]


class StyleFeedbackResponse(BaseModel):
    color_harmony: str
    occasion_notes: str
    styling_options: list[str]
    source: str


class BrandSizeEntry(BaseModel):
    brand: str = Field(min_length=1, max_length=100)
    size_label: str = Field(min_length=1, max_length=16)


class ProfileCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    unit: Literal["cm", "in"] = "cm"
    default_preference: Literal["snug", "regular", "relaxed"] = "regular"
    measurements: dict[str, float] = Field(default_factory=dict)
    brand_sizes: list[BrandSizeEntry] = Field(default_factory=list)


class ProfileResponse(ProfileCreateRequest):
    id: str
    created_at: datetime


class FeedbackRequest(BaseModel):
    outcome: Literal["too_small", "just_right", "too_large"]
    area: Literal["chest", "shoulders", "length"] | None = None


class ShareSummaryResponse(BaseModel):
    token: str
    expires_at: datetime
    brand: str
    product_title: str
    best_size: SizeOptionDetail
    alternative: SizeOptionDetail | None = None
    confidence: str
    chart_evidence: list[EvidenceItem]
