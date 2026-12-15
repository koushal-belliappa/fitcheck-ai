import intakeFixture from "../../../contracts/fixtures/intake.json";
import recsFixture from "../../../contracts/fixtures/recommendations.json";
import samplesFixture from "../../../contracts/fixtures/samples.json";
import tryonFixture from "../../../contracts/fixtures/tryon.json";
import {
  classifyAuthIdentifier,
  maskAuthDestination,
  normalizeEmailInput,
  normalizePhoneInput,
} from "./authValidation";
import { clientEnv, type ApiMode } from "./env";
import {
  normalizeUsernameInput,
  validateDateOfBirthInput,
  validateUsernameInput,
} from "./profileValidation";

export type UnitSystem = "cm" | "in";
export type FitPreference = "snug" | "regular" | "relaxed";
export type ChartKind = "body" | "garment";
export type MeasurementBasis = "circumference" | "laid_flat";
export type MeasurementDim =
  "chest" | "waist" | "hip" | "inseam" | "foot_length" | "shoulder" | "sleeve" | "length";
export type ProductCategory =
  "tshirt" | "top" | "shirt" | "dress" | "outerwear" | "shoes" | "trousers";
export type ChartStatus = "ready" | "needs_chart" | "needs_confirmation" | "unsupported";
export type TryOnState = "queued" | "processing" | "ready" | "failed" | "cancelled" | "expired";
export type FeedbackOutcome = "too_small" | "just_right" | "too_large";
export type FeedbackArea = "chest" | "shoulders" | "length";

export interface UserSummary {
  id: string;
  email: string | null;
  phone?: string | null;
  username?: string | null;
  date_of_birth?: string | null;
  display_name: string;
  auth_provider?: "password" | "google";
  has_password?: boolean;
  is_guest: boolean;
}

export type AuthRegisterInput =
  | string
  | {
      full_name?: string | null;
      username?: string | null;
      date_of_birth?: string | null;
      email?: string | null;
      phone?: string | null;
      password: string;
    };

export interface ForgotPasswordResponse {
  sent: boolean;
  delivery_channel: "email" | "phone";
  masked_destination: string;
  code_length: number;
  expires_in_seconds: number;
  dev_preview_code?: string | null;
}

export interface VerifyResetCodeResponse {
  verified: boolean;
  reset_token: string;
  expires_in_seconds: number;
}

export interface ResetPasswordResponse {
  reset: boolean;
  message: string;
}

export interface SessionResponse {
  authenticated: boolean;
  user: UserSummary;
  csrf_token: string;
  ephemeral_storage?: boolean;
  google_signin_mode?: "oauth" | "demo" | "unconfigured" | "disabled";
  google_client_configured?: boolean;
  profile_incomplete?: boolean;
}

export interface ChartRowSpec {
  size_label: string;
  chest_min?: number | null;
  chest_max?: number | null;
  waist_min?: number | null;
  waist_max?: number | null;
  hip_min?: number | null;
  hip_max?: number | null;
  inseam_min?: number | null;
  inseam_max?: number | null;
  foot_length_min?: number | null;
  foot_length_max?: number | null;
  shoulder_min?: number | null;
  shoulder_max?: number | null;
  sleeve_min?: number | null;
  sleeve_max?: number | null;
  length_min?: number | null;
  length_max?: number | null;
}

export interface ChartPreview {
  chart_kind: ChartKind;
  unit: UnitSystem;
  measurement_basis: MeasurementBasis;
  source: string;
  rows: ChartRowSpec[];
}

export interface ProductDetails {
  source_url?: string | null;
  retailer_name?: string | null;
  price_text?: string | null;
  description?: string | null;
  material?: string | null;
  rating_text?: string | null;
  gallery_urls?: string[];
  fetch_note?: string | null;
}

export interface ProductSummary {
  product_id: string;
  title: string;
  brand: string;
  variant: string;
  category?: string;
  image_url: string | null;
  chart_status: ChartStatus;
  required_measurements: MeasurementDim[];
  source_kind: "sample" | "retailer_import" | "manual" | "screenshot_ocr";
  tryon_supported: boolean;
  is_sample: boolean;
  stock_by_size?: Record<string, boolean> | null;
  chart_preview: ChartPreview | null;
  details?: ProductDetails | null;
}

export interface ChartDraftResponse {
  product_id: string;
  chart_kind: ChartKind;
  unit: UnitSystem;
  measurement_basis: MeasurementBasis;
  confidence: number;
  rows: ChartRowSpec[];
  warnings: string[];
}

export interface ConfirmChartRequest {
  chart_kind: ChartKind;
  unit: UnitSystem;
  measurement_basis: MeasurementBasis;
  source: "manual" | "screenshot_ocr" | "retailer_verified";
  category?: ProductCategory;
  rows: ChartRowSpec[];
}

export interface SizeOptionDetail {
  size_label: string;
  chart_range_text: string;
  reason: string;
}

export interface EvidenceItem {
  source_type: "product_chart" | "measurement" | "review_signal" | "brand_memory";
  summary: string;
  count: number | null;
  value: number | null;
  unit: string | null;
}

export interface RecommendationResponse {
  id: string;
  product_id: string;
  product_title: string;
  brand: string;
  is_sample: boolean;
  status: "recommended" | "needs_input" | "outside_chart";
  best_size: SizeOptionDetail | null;
  alternative: SizeOptionDetail | null;
  confidence: "high" | "medium" | "low";
  measurements_used: Record<string, number>;
  unit: UnitSystem;
  preference: FitPreference;
  chart_evidence: EvidenceItem[];
  review_evidence: EvidenceItem[];
  missing_fields: string[];
  next_action: string | null;
  tryon_eligible: boolean;
  feedback_outcome: FeedbackOutcome | null;
  feedback_area: string | null;
  created_at: string;
}

export interface TryOnCapabilitiesResponse {
  mode: "live" | "demo" | "unavailable";
  provider_name: string;
  consent_version: string;
  retention_summary: string;
  accepted_file_limits: {
    max_bytes: number;
    min_width: number;
    min_height: number;
    mime_types: string[];
  };
}

export interface ApiErrorDetail {
  code: string;
  message: string;
  field?: string | null;
}

export interface TryOnJobStatusResponse {
  job_id: string;
  state: TryOnState;
  stage: string;
  original_url: string | null;
  result_url: string | null;
  expires_at: string | null;
  mode: "live" | "demo";
  error: ApiErrorDetail | null;
}

export interface StyleFeedbackResponse {
  color_harmony: string;
  occasion_notes: string;
  styling_options: string[];
  source: string;
}

export interface BrandSizeEntry {
  brand: string;
  size_label: string;
}

export interface Profile {
  id: string;
  name: string;
  unit: UnitSystem;
  default_preference: FitPreference;
  measurements: Record<string, number>;
  brand_sizes: BrandSizeEntry[];
  created_at: string;
}

export interface ShareSummaryResponse {
  token: string;
  expires_at: string;
  brand: string;
  product_title: string;
  best_size: SizeOptionDetail;
  alternative: SizeOptionDetail | null;
  confidence: string;
  chart_evidence: EvidenceItem[];
}

export class V1ApiError extends Error {
  readonly code: string;
  readonly field: string | null;
  readonly status: number;

  constructor(detail: ApiErrorDetail, status = 400) {
    super(detail.message);
    this.name = "V1ApiError";
    this.code = detail.code;
    this.field = detail.field ?? null;
    this.status = status;
  }
}

export interface UpdateAccountInput {
  full_name?: string | null;
  username?: string | null;
  date_of_birth?: string | null;
  email?: string | null;
  phone?: string | null;
}

export interface GoogleDemoInput {
  email: string;
  full_name?: string | null;
  username?: string;
  date_of_birth?: string;
}

export interface ExtractedPageSnapshot {
  title?: string | null;
  brand?: string | null;
  variant?: string | null;
  category?: ProductCategory | null;
  price_text?: string | null;
  description?: string | null;
  material?: string | null;
  rating_text?: string | null;
  image_url?: string | null;
  gallery_urls?: string[];
  available_sizes?: string[];
  chart_html?: string | null;
  chart_rows?: ChartRowSpec[] | null;
  chart_unit?: UnitSystem | null;
  chart_kind?: ChartKind | null;
  measurement_basis?: MeasurementBasis | null;
}

export interface ImportPageInput {
  url: string;
  variant?: string | null;
  html?: string | null;
  extracted?: ExtractedPageSnapshot | null;
}

export interface V1ApiClient {
  readonly mode: ApiMode;
  onSessionChange(listener: (session: SessionResponse) => void): () => void;
  getSession(): Promise<SessionResponse>;
  register(input: AuthRegisterInput, legacyPassword?: string): Promise<SessionResponse>;
  login(identifier: string, password: string, rememberMe?: boolean): Promise<SessionResponse>;
  logout(): Promise<SessionResponse>;
  updateAccount(input: UpdateAccountInput): Promise<SessionResponse>;
  getGoogleStartUrl(returnTo?: string): string;
  googleDemoSignIn(input: GoogleDemoInput): Promise<SessionResponse>;
  requestPasswordReset(identifier: string): Promise<ForgotPasswordResponse>;
  verifyResetCode(identifier: string, code: string): Promise<VerifyResetCodeResponse>;
  resetPassword(input: {
    reset_token?: string;
    identifier?: string;
    code?: string;
    new_password: string;
  }): Promise<ResetPasswordResponse>;
  changePassword(currentPassword: string | null, newPassword: string): Promise<SessionResponse>;
  getSampleProducts(): Promise<ProductSummary[]>;
  getProduct(productId: string): Promise<ProductSummary>;
  resolveProduct(url: string, variant?: string): Promise<ProductSummary>;
  importProductPage(input: ImportPageInput): Promise<ProductSummary>;
  createManualProduct(input: {
    title: string;
    brand: string;
    category?: ProductCategory;
    variant?: string;
  }): Promise<ProductSummary>;
  uploadProductImage(productId: string, file: File): Promise<ProductSummary>;
  scanProductChart(productId: string, file: File): Promise<ChartDraftResponse>;
  confirmProductChart(productId: string, payload: ConfirmChartRequest): Promise<ProductSummary>;
  recommendSize(input: {
    product_id: string;
    measurements: Record<string, number>;
    unit: UnitSystem;
    preference: FitPreference;
    profile_id?: string | null;
  }): Promise<RecommendationResponse>;
  getRecommendation(recId: string): Promise<RecommendationResponse>;
  getTryOnCapabilities(): Promise<TryOnCapabilitiesResponse>;
  createTryOnJob(input: {
    recommendation_id: string;
    idempotency_key: string;
    consent_version?: string;
    fixture_id?: "happy" | "delayed" | "expired" | "failed";
    demo_override?: boolean;
    photo?: File | null;
    garment_photo?: File | null;
  }): Promise<{ job_id: string; state: TryOnState }>;
  getTryOnJob(jobId: string): Promise<TryOnJobStatusResponse>;
  deleteTryOnJob(jobId: string): Promise<{ state: string }>;
  getStyleFeedback(input: {
    job_id: string;
    occasion?: string;
    opt_in: true;
  }): Promise<StyleFeedbackResponse>;
  listProfiles(): Promise<Profile[]>;
  createProfile(input: Omit<Profile, "id" | "created_at">): Promise<Profile>;
  updateProfile(profileId: string, input: Omit<Profile, "id" | "created_at">): Promise<Profile>;
  deleteProfile(profileId: string): Promise<{ deleted: boolean }>;
  getHistory(): Promise<RecommendationResponse[]>;
  getWishlist(): Promise<ProductSummary[]>;
  addWishlist(productId: string): Promise<{ saved: boolean; product_id: string }>;
  removeWishlist(productId: string): Promise<{ saved: boolean; product_id: string }>;
  saveRecommendationFeedback(
    recId: string,
    input: { outcome: FeedbackOutcome; area?: FeedbackArea | null }
  ): Promise<RecommendationResponse>;
  createShare(recId: string): Promise<ShareSummaryResponse>;
  revokeShare(token: string): Promise<{ revoked: boolean }>;
  getPublicShare(token: string): Promise<ShareSummaryResponse>;
  exportPrivacyData(): Promise<Record<string, unknown>>;
  deleteAccount(): Promise<{ deleted: boolean }>;
}

const CM_PER_INCH = 2.54;
const toCm = (val: number, unit: UnitSystem) => (unit === "in" ? val * CM_PER_INCH : val);
const fromCm = (cm: number, unit: UnitSystem) => (unit === "in" ? cm / CM_PER_INCH : cm);
const fmtNum = (val: number) =>
  Math.abs(val - Math.round(val)) < 0.05 ? String(Math.round(val)) : val.toFixed(1);

function computeMockRecommendation(
  product: ProductSummary,
  input: {
    measurements: Record<string, number>;
    unit: UnitSystem;
    preference: FitPreference;
    profile_id?: string | null;
  },
  knownBrandSize: string | null
): RecommendationResponse {
  const now = new Date().toISOString();
  const recId = `rec-${Math.random().toString(36).slice(2, 10)}`;
  const chart = product.chart_preview;
  if (!chart || product.chart_status !== "ready") {
    throw new V1ApiError(
      {
        code: "CHART_NOT_READY",
        message: "Confirm or enter a size chart before computing a recommendation.",
        field: "product_id",
      },
      409
    );
  }

  const firstRow = chart.rows[0];
  const primaryDim: MeasurementDim =
    product.category === "shoes" ||
    firstRow?.foot_length_min != null ||
    firstRow?.foot_length_max != null
      ? "foot_length"
      : product.category === "trousers" ||
          (firstRow?.waist_min != null && firstRow?.chest_min == null)
        ? "waist"
        : "chest";

  const chestVal = input.measurements[primaryDim];
  if (typeof chestVal !== "number" || !Number.isFinite(chestVal) || chestVal <= 0) {
    return {
      id: recId,
      product_id: product.product_id,
      product_title: product.title,
      brand: product.brand,
      is_sample: product.is_sample,
      status: "needs_input",
      best_size: null,
      alternative: null,
      confidence: "low",
      measurements_used: {},
      unit: input.unit,
      preference: input.preference,
      chart_evidence: [],
      review_evidence: [],
      missing_fields: [primaryDim],
      next_action: `Enter your ${primaryDim.replace("_", " ")} measurement to compare against the ${product.brand} chart.`,
      tryon_eligible: false,
      feedback_outcome: null,
      feedback_area: null,
      created_at: now,
    };
  }

  const isShoe = primaryDim === "foot_length" || product.category === "shoes";
  const basisFactor = chart.measurement_basis === "laid_flat" && !isShoe ? 2 : 1;
  const rowsInCm = chart.rows
    .map((r) => {
      const minRaw = r[`${primaryDim}_min`] ?? r[`${primaryDim}_max`] ?? 0;
      const maxRaw = r[`${primaryDim}_max`] ?? r[`${primaryDim}_min`] ?? 0;
      return {
        row: r,
        low: toCm(minRaw * basisFactor, chart.unit),
        high: toCm(maxRaw * basisFactor, chart.unit),
      };
    })
    .sort((a, b) => (a.low + a.high) / 2 - (b.low + b.high) / 2);

  const easeCm =
    chart.chart_kind === "garment" && !isShoe
      ? { snug: 2.5, regular: 6.5, relaxed: 11.5 }[input.preference]
      : 0;
  const targetCm = toCm(chestVal, input.unit) + easeCm;
  const prefNudge = isShoe
    ? { snug: -0.15, regular: 0, relaxed: 0.25 }[input.preference]
    : chart.chart_kind === "body"
      ? { snug: -1.6, regular: 0, relaxed: 2.1 }[input.preference]
      : 0;

  const minChart = rowsInCm[0]?.low ?? 0;
  const maxChart = rowsInCm[rowsInCm.length - 1]?.high ?? 0;
  const outsideTol = isShoe ? 1.8 : 4;
  if (targetCm < minChart - outsideTol || targetCm > maxChart + outsideTol) {
    const out = recsFixture.outside_chart as RecommendationResponse;
    return {
      ...out,
      id: recId,
      product_id: product.product_id,
      product_title: product.title,
      brand: product.brand,
      is_sample: product.is_sample,
      measurements_used: { [primaryDim]: chestVal },
      unit: input.unit,
      preference: input.preference,
      next_action:
        targetCm > maxChart + outsideTol
          ? `${fmtNum(chestVal)} ${input.unit} exceeds the largest listed size (${fmtNum(fromCm(maxChart, input.unit))} ${input.unit}). Verify your unit or check extended sizes.`
          : `${fmtNum(chestVal)} ${input.unit} is below the smallest listed size (${fmtNum(fromCm(minChart, input.unit))} ${input.unit}). Verify your unit or check smaller sizes.`,
      created_at: now,
    };
  }

  const dist = (x: number, lo: number, hi: number) => (x < lo ? lo - x : x > hi ? x - hi : 0);
  const plausibleCount = rowsInCm.filter((r) => dist(targetCm, r.low, r.high) <= 2.0).length;
  const ranked = [...rowsInCm].sort((a, b) => {
    const rawA = dist(targetCm, a.low, a.high);
    const rawB = dist(targetCm, b.low, b.high);
    const useA = plausibleCount > 1 && prefNudge !== 0 && rawA <= 2.05;
    const useB = plausibleCount > 1 && prefNudge !== 0 && rawB <= 2.05;
    const da = useA ? dist(targetCm + prefNudge, a.low, a.high) : rawA;
    const db = useB ? dist(targetCm + prefNudge, b.low, b.high) : rawB;
    if (da !== db) return da - db;
    const ca = Math.abs((useA ? targetCm + prefNudge : targetCm) - (a.low + a.high) / 2);
    const cb = Math.abs((useB ? targetCm + prefNudge : targetCm) - (b.low + b.high) / 2);
    return ca - cb;
  });

  const best = ranked[0];
  const alt = ranked[1] ?? null;
  const bestDist = dist(targetCm, best.low, best.high);
  const edgeGap = Math.min(Math.abs(targetCm - best.low), Math.abs(targetCm - best.high));
  const betweenSizes = bestDist > 0 || (alt !== null && edgeGap <= 1.0);
  const cmRangeStr = (entry: { low: number; high: number }) =>
    entry.low === entry.high
      ? `${fmtNum(entry.low)} cm chest`
      : `${fmtNum(entry.low)}–${fmtNum(entry.high)} cm chest`;
  const rangeStr = (entry: { low: number; high: number }) =>
    `${fmtNum(fromCm(entry.low, input.unit))}–${fmtNum(fromCm(entry.high, input.unit))} ${input.unit} chest`;

  const prefCap = input.preference[0].toUpperCase() + input.preference.slice(1);
  const chartEvidence: EvidenceItem[] = [
    {
      source_type: "product_chart",
      summary: `${chart.chart_kind === "garment" ? "Garment" : "Body"} chart (${chart.unit}, ${chart.measurement_basis.replace("_", " ")}, normalized ${cmRangeStr(best)}): ${best.row.size_label} covers ${rangeStr(best)}.`,
      count: null,
      value: Number(fromCm(best.low, input.unit).toFixed(1)),
      unit: input.unit,
    },
    {
      source_type: "measurement",
      summary: `Chest entered as ${fmtNum(chestVal)} ${input.unit} (${prefCap} fit).`,
      count: null,
      value: Number(chestVal.toFixed(1)),
      unit: input.unit,
    },
  ];
  if (knownBrandSize) {
    chartEvidence.push({
      source_type: "brand_memory",
      summary:
        knownBrandSize.toUpperCase() === best.row.size_label.toUpperCase()
          ? `Matches your saved size (${knownBrandSize}) in ${product.brand}.`
          : `Your saved size in ${product.brand} is ${knownBrandSize}, while this item's chart points to ${best.row.size_label}.`,
      count: null,
      value: null,
      unit: null,
    });
  }

  const reviewEvidence: EvidenceItem[] =
    product.product_id === "sample-tee-a"
      ? (recsFixture.happy_path.review_evidence as EvidenceItem[])
      : product.product_id === "sample-tee-b"
        ? [
            {
              source_type: "review_signal",
              summary: "Sample reviews: relaxed boxy cut, true to chart.",
              count: 19,
              value: null,
              unit: null,
            },
          ]
        : [];

  let confidence: "high" | "medium" | "low" = betweenSizes ? "medium" : "high";
  if (knownBrandSize && knownBrandSize.toUpperCase() !== best.row.size_label.toUpperCase()) {
    confidence = "medium";
  }

  return {
    id: recId,
    product_id: product.product_id,
    product_title: product.title,
    brand: product.brand,
    is_sample: product.is_sample,
    status: "recommended",
    best_size: {
      size_label: best.row.size_label,
      chart_range_text: rangeStr(best),
      reason: `${fmtNum(chestVal)} ${input.unit} matches ${product.brand}'s ${best.row.size_label} (${rangeStr(best)}) for a ${prefCap} fit.`,
    },
    alternative: alt
      ? {
          size_label: alt.row.size_label,
          chart_range_text: rangeStr(alt),
          reason:
            (alt.low + alt.high) / 2 > (best.low + best.high) / 2
              ? `Size up to ${alt.row.size_label} for more chest and shoulder room.`
              : `Size down to ${alt.row.size_label} for a closer cut.`,
        }
      : null,
    confidence,
    measurements_used: { chest: chestVal },
    unit: input.unit,
    preference: input.preference,
    chart_evidence: chartEvidence,
    review_evidence: reviewEvidence,
    missing_fields: [],
    next_action:
      betweenSizes && alt
        ? `Close to the boundary between ${best.row.size_label} and ${alt.row.size_label}; compare both.`
        : null,
    tryon_eligible: product.tryon_supported,
    feedback_outcome: null,
    feedback_area: null,
    created_at: now,
  };
}

const sessionListeners = new Set<(session: SessionResponse) => void>();

function emitSessionChange(session: SessionResponse): void {
  for (const listener of sessionListeners) {
    try {
      listener(session);
    } catch {
      // Ignore subscriber errors during auth transitions.
    }
  }
}

export function subscribeSessionChange(listener: (session: SessionResponse) => void): () => void {
  sessionListeners.add(listener);
  return () => {
    sessionListeners.delete(listener);
  };
}

class MockV1ApiClient implements V1ApiClient {
  readonly mode: ApiMode = "mock";
  private authenticated = false;
  private user: UserSummary = {
    id: "sess-mock-guest",
    email: null,
    phone: null,
    username: null,
    date_of_birth: null,
    display_name: "Guest",
    auth_provider: "password",
    has_password: false,
    is_guest: true,
  };
  private csrf = "mock-csrf-token";
  private mockAccounts: Array<{
    id: string;
    email: string | null;
    phone: string | null;
    username: string | null;
    date_of_birth: string | null;
    auth_provider: "password" | "google";
    password: string;
    display_name: string;
  }> = [];
  private resetChallenges = new Map<
    string,
    {
      userId: string;
      code: string;
      resetToken: string | null;
      expiresAt: number;
      used: boolean;
    }
  >();
  private products = new Map<string, ProductSummary>(
    (samplesFixture as ProductSummary[]).map((p) => [p.product_id, p])
  );
  private recs = new Map<string, RecommendationResponse>();
  private jobs = new Map<
    string,
    { status: TryOnJobStatusResponse; polls: number; fixtureId: string }
  >();
  private idempotency = new Map<string, string>();
  private profiles: Profile[] = [];
  private wishlist = new Set<string>();
  private shares = new Map<string, { summary: ShareSummaryResponse; revoked: boolean }>();

  onSessionChange(listener: (session: SessionResponse) => void): () => void {
    return subscribeSessionChange(listener);
  }

  private requireSignedIn(): void {
    if (!this.authenticated) {
      throw new V1ApiError(
        {
          code: "AUTH_REQUIRED",
          message: "Sign in to access saved profiles, history, wishlist, or account controls.",
        },
        401
      );
    }
  }

  async getSession(): Promise<SessionResponse> {
    return {
      authenticated: this.authenticated,
      user: this.user,
      csrf_token: this.csrf,
      google_signin_mode: "demo",
      google_client_configured: false,
      profile_incomplete: this.authenticated && !(this.user.username && this.user.date_of_birth),
    };
  }

  private findMockAccount(channel: "email" | "phone", normalized: string) {
    return this.mockAccounts.find((a) =>
      channel === "email" ? a.email === normalized : a.phone === normalized
    );
  }

  async register(input: AuthRegisterInput, legacyPassword?: string): Promise<SessionResponse> {
    const rawFullName = typeof input === "string" ? "" : (input.full_name ?? "");
    const rawUsername = typeof input === "string" ? "" : (input.username ?? "");
    const rawDob = typeof input === "string" ? "" : (input.date_of_birth ?? "");
    const rawEmail = typeof input === "string" ? input : (input.email ?? "");
    const rawPhone = typeof input === "string" ? "" : (input.phone ?? "");
    const password = typeof input === "string" ? (legacyPassword ?? "") : input.password;

    const trimmedEmail = rawEmail.trim();
    const trimmedPhone = rawPhone.trim();
    if (!trimmedEmail && !trimmedPhone) {
      throw new V1ApiError(
        {
          code: "VALIDATION_ERROR",
          message: "Enter an email address or phone number.",
          field: "email",
        },
        422
      );
    }
    const email = trimmedEmail ? normalizeEmailInput(trimmedEmail) : null;
    if (trimmedEmail && !email) {
      throw new V1ApiError(
        { code: "INVALID_EMAIL", message: "Enter a valid email address.", field: "email" },
        422
      );
    }
    const phone = trimmedPhone ? normalizePhoneInput(trimmedPhone) : null;
    if (trimmedPhone && !phone) {
      throw new V1ApiError(
        {
          code: "INVALID_PHONE",
          message: "Enter a valid phone number (7–15 digits, optional + country code).",
          field: "phone",
        },
        422
      );
    }
    if (password.length < 8) {
      throw new V1ApiError(
        {
          code: "VALIDATION_ERROR",
          message: "Password must be at least 8 characters.",
          field: "password",
        },
        422
      );
    }
    if (email && this.findMockAccount("email", email)) {
      throw new V1ApiError(
        {
          code: "ACCOUNT_EXISTS",
          message: "An account with this email already exists. Try signing in instead.",
          field: "email",
        },
        409
      );
    }
    if (phone && this.findMockAccount("phone", phone)) {
      throw new V1ApiError(
        {
          code: "ACCOUNT_EXISTS",
          message: "An account with this phone number already exists. Try signing in instead.",
          field: "phone",
        },
        409
      );
    }

    let username: string | null = null;
    if (rawUsername.trim()) {
      const unameErr = validateUsernameInput(rawUsername);
      if (unameErr) {
        throw new V1ApiError(
          { code: "INVALID_USERNAME", message: unameErr, field: "username" },
          422
        );
      }
      username = normalizeUsernameInput(rawUsername);
      if (this.mockAccounts.some((a) => a.username === username)) {
        throw new V1ApiError(
          {
            code: "USERNAME_TAKEN",
            message: "That username is already taken.",
            field: "username",
          },
          409
        );
      }
    }
    let dateOfBirth: string | null = null;
    if (rawDob.trim()) {
      const dobErr = validateDateOfBirthInput(rawDob);
      if (dobErr) {
        throw new V1ApiError({ code: "INVALID_DOB", message: dobErr, field: "date_of_birth" }, 422);
      }
      dateOfBirth = rawDob.trim();
    }

    const displayName =
      rawFullName.trim() ||
      username ||
      (email ? email.split("@")[0] : `Shopper ••${phone!.slice(-4)}`);
    const account = {
      id: `usr-mock-${this.mockAccounts.length + 1}`,
      email,
      phone,
      username,
      date_of_birth: dateOfBirth,
      auth_provider: "password" as const,
      password,
      display_name: displayName,
    };
    this.mockAccounts.push(account);
    this.authenticated = true;
    this.user = {
      id: account.id,
      email: account.email,
      phone: account.phone,
      username: account.username,
      date_of_birth: account.date_of_birth,
      display_name: account.display_name,
      auth_provider: account.auth_provider,
      has_password: true,
      is_guest: false,
    };
    const sess = await this.getSession();
    emitSessionChange(sess);
    return sess;
  }

  async login(identifier: string, password: string, rememberMe = true): Promise<SessionResponse> {
    void rememberMe;
    const parsed = classifyAuthIdentifier(identifier);
    if (!parsed || password.length < 8) {
      throw new V1ApiError(
        { code: "INVALID_CREDENTIALS", message: "Email, phone number, or password did not match." },
        401
      );
    }
    const existing = this.findMockAccount(parsed.channel, parsed.normalized);
    if (existing) {
      if (!existing.password || existing.password !== password) {
        throw new V1ApiError(
          {
            code: "INVALID_CREDENTIALS",
            message: "Email, phone number, or password did not match.",
          },
          401
        );
      }
      this.authenticated = true;
      this.user = {
        id: existing.id,
        email: existing.email,
        phone: existing.phone,
        username: existing.username,
        date_of_birth: existing.date_of_birth,
        display_name: existing.display_name,
        auth_provider: existing.auth_provider,
        has_password: Boolean(existing.password),
        is_guest: false,
      };
    } else {
      const displayName =
        parsed.channel === "email"
          ? parsed.normalized.split("@")[0]
          : `Shopper ••${parsed.normalized.slice(-4)}`;
      const created = {
        id: "usr-mock-1",
        email: parsed.channel === "email" ? parsed.normalized : null,
        phone: parsed.channel === "phone" ? parsed.normalized : null,
        username: null,
        date_of_birth: null,
        auth_provider: "password" as const,
        password,
        display_name: displayName,
      };
      this.mockAccounts.push(created);
      this.authenticated = true;
      this.user = {
        id: created.id,
        email: created.email,
        phone: created.phone,
        username: null,
        date_of_birth: null,
        display_name: created.display_name,
        auth_provider: "password",
        has_password: true,
        is_guest: false,
      };
    }
    const sess = await this.getSession();
    emitSessionChange(sess);
    return sess;
  }

  async updateAccount(input: UpdateAccountInput): Promise<SessionResponse> {
    this.requireSignedIn();
    const acc = this.mockAccounts.find((a) => a.id === this.user.id);
    if (input.username !== undefined && input.username !== null) {
      const unameErr = validateUsernameInput(input.username);
      if (unameErr) {
        throw new V1ApiError(
          { code: "INVALID_USERNAME", message: unameErr, field: "username" },
          422
        );
      }
      const cleanUname = normalizeUsernameInput(input.username);
      if (this.mockAccounts.some((a) => a.username === cleanUname && a.id !== this.user.id)) {
        throw new V1ApiError(
          { code: "USERNAME_TAKEN", message: "That username is already taken.", field: "username" },
          409
        );
      }
      this.user = { ...this.user, username: cleanUname };
      if (acc) acc.username = cleanUname;
    }
    if (input.date_of_birth !== undefined && input.date_of_birth !== null) {
      const dobErr = validateDateOfBirthInput(input.date_of_birth);
      if (dobErr) {
        throw new V1ApiError({ code: "INVALID_DOB", message: dobErr, field: "date_of_birth" }, 422);
      }
      const cleanDob = input.date_of_birth.trim();
      this.user = { ...this.user, date_of_birth: cleanDob };
      if (acc) acc.date_of_birth = cleanDob;
    }
    if (input.full_name !== undefined && input.full_name !== null) {
      const cleanName = input.full_name.trim();
      if (!cleanName) {
        throw new V1ApiError(
          {
            code: "VALIDATION_ERROR",
            message: "Display name cannot be empty.",
            field: "full_name",
          },
          422
        );
      }
      this.user = { ...this.user, display_name: cleanName };
      if (acc) acc.display_name = cleanName;
    }
    if (input.email !== undefined && input.email !== null && input.email.trim()) {
      const normEmail = normalizeEmailInput(input.email);
      if (!normEmail) {
        throw new V1ApiError(
          { code: "INVALID_EMAIL", message: "Enter a valid email address.", field: "email" },
          422
        );
      }
      if (this.mockAccounts.some((a) => a.email === normEmail && a.id !== this.user.id)) {
        throw new V1ApiError(
          {
            code: "ACCOUNT_EXISTS",
            message: "Another account already uses this email address.",
            field: "email",
          },
          409
        );
      }
      this.user = { ...this.user, email: normEmail };
      if (acc) acc.email = normEmail;
    }
    if (input.phone !== undefined && input.phone !== null && input.phone.trim()) {
      const normPhone = normalizePhoneInput(input.phone);
      if (!normPhone) {
        throw new V1ApiError(
          {
            code: "INVALID_PHONE",
            message: "Enter a valid phone number (7–15 digits, optional + country code).",
            field: "phone",
          },
          422
        );
      }
      if (this.mockAccounts.some((a) => a.phone === normPhone && a.id !== this.user.id)) {
        throw new V1ApiError(
          {
            code: "ACCOUNT_EXISTS",
            message: "Another account already uses this phone number.",
            field: "phone",
          },
          409
        );
      }
      this.user = { ...this.user, phone: normPhone };
      if (acc) acc.phone = normPhone;
    }
    const sess = await this.getSession();
    emitSessionChange(sess);
    return sess;
  }

  getGoogleStartUrl(returnTo = "/signin"): string {
    return `/api/v1/auth/google/start?return_to=${encodeURIComponent(returnTo)}`;
  }

  async googleDemoSignIn(input: GoogleDemoInput): Promise<SessionResponse> {
    const normEmail = normalizeEmailInput(input.email);
    if (!normEmail) {
      throw new V1ApiError(
        { code: "INVALID_EMAIL", message: "Enter a valid Google email address.", field: "email" },
        422
      );
    }
    let existing = this.findMockAccount("email", normEmail);
    if (!existing) {
      let cleanUsername: string | null = null;
      if (input.username?.trim()) {
        const err = validateUsernameInput(input.username);
        if (err) {
          throw new V1ApiError({ code: "INVALID_USERNAME", message: err, field: "username" }, 422);
        }
        cleanUsername = normalizeUsernameInput(input.username);
      }
      let cleanDob: string | null = null;
      if (input.date_of_birth?.trim()) {
        const err = validateDateOfBirthInput(input.date_of_birth);
        if (err) {
          throw new V1ApiError({ code: "INVALID_DOB", message: err, field: "date_of_birth" }, 422);
        }
        cleanDob = input.date_of_birth.trim();
      }
      existing = {
        id: `usr-mock-g-${this.mockAccounts.length + 1}`,
        email: normEmail,
        phone: null,
        username: cleanUsername,
        date_of_birth: cleanDob,
        auth_provider: "google",
        password: "",
        display_name: input.full_name?.trim() || normEmail.split("@")[0]!,
      };
      this.mockAccounts.push(existing);
    }
    this.authenticated = true;
    this.user = {
      id: existing.id,
      email: existing.email,
      phone: existing.phone,
      username: existing.username,
      date_of_birth: existing.date_of_birth,
      display_name: existing.display_name,
      auth_provider: existing.auth_provider,
      has_password: Boolean(existing.password),
      is_guest: false,
    };
    const sess = await this.getSession();
    emitSessionChange(sess);
    return sess;
  }

  async logout(): Promise<SessionResponse> {
    this.authenticated = false;
    this.user = {
      id: "sess-mock-guest",
      email: null,
      phone: null,
      display_name: "Guest",
      is_guest: true,
    };
    const sess = await this.getSession();
    emitSessionChange(sess);
    return sess;
  }

  async requestPasswordReset(identifier: string): Promise<ForgotPasswordResponse> {
    const parsed = classifyAuthIdentifier(identifier);
    if (!parsed) {
      throw new V1ApiError(
        {
          code: "INVALID_IDENTIFIER",
          message: "Enter a valid email address or phone number.",
          field: "identifier",
        },
        422
      );
    }
    const code = String(Math.floor(100000 + Math.random() * 900000));
    const masked = maskAuthDestination(parsed.channel, parsed.normalized);
    const existing = this.findMockAccount(parsed.channel, parsed.normalized);
    if (existing) {
      this.resetChallenges.set(`${parsed.channel}:${parsed.normalized}`, {
        userId: existing.id,
        code,
        resetToken: null,
        expiresAt: Date.now() + 900_000,
        used: false,
      });
    }
    return {
      sent: true,
      delivery_channel: parsed.channel,
      masked_destination: masked,
      code_length: 6,
      expires_in_seconds: 900,
      dev_preview_code: code,
    };
  }

  async verifyResetCode(identifier: string, code: string): Promise<VerifyResetCodeResponse> {
    const parsed = classifyAuthIdentifier(identifier);
    const digits = code.replace(/\D/g, "");
    if (!parsed) {
      throw new V1ApiError(
        {
          code: "INVALID_IDENTIFIER",
          message: "Enter a valid email address or phone number.",
          field: "identifier",
        },
        422
      );
    }
    const key = `${parsed.channel}:${parsed.normalized}`;
    const entry = this.resetChallenges.get(key);
    if (!entry || entry.used || Date.now() > entry.expiresAt) {
      throw new V1ApiError(
        {
          code: "OTP_EXPIRED",
          message: "That verification code did not match or expired. Request a fresh code.",
          field: "code",
        },
        410
      );
    }
    if (entry.code !== digits) {
      throw new V1ApiError(
        {
          code: "OTP_INVALID",
          message: "That verification code did not match. Try again or request a fresh code.",
          field: "code",
        },
        400
      );
    }
    const token = `rst-mock-${Math.random().toString(36).slice(2, 12)}`;
    entry.resetToken = token;
    return {
      verified: true,
      reset_token: token,
      expires_in_seconds: Math.max(60, Math.floor((entry.expiresAt - Date.now()) / 1000)),
    };
  }

  async resetPassword(input: {
    reset_token?: string;
    identifier?: string;
    code?: string;
    new_password: string;
  }): Promise<ResetPasswordResponse> {
    if (input.new_password.length < 8) {
      throw new V1ApiError(
        {
          code: "VALIDATION_ERROR",
          message: "Password must be at least 8 characters.",
          field: "new_password",
        },
        422
      );
    }
    let matchedEntry:
      | {
          userId: string;
          code: string;
          resetToken: string | null;
          expiresAt: number;
          used: boolean;
        }
      | undefined;

    if (input.reset_token) {
      for (const entry of this.resetChallenges.values()) {
        if (!entry.used && entry.resetToken === input.reset_token) {
          matchedEntry = entry;
          break;
        }
      }
    } else if (input.identifier && input.code) {
      const parsed = classifyAuthIdentifier(input.identifier);
      const digits = input.code.replace(/\D/g, "");
      if (parsed) {
        const entry = this.resetChallenges.get(`${parsed.channel}:${parsed.normalized}`);
        if (entry && !entry.used && entry.code === digits) {
          matchedEntry = entry;
        }
      }
    }

    if (!matchedEntry || Date.now() > matchedEntry.expiresAt) {
      throw new V1ApiError(
        {
          code: "RESET_TOKEN_INVALID",
          message: "This password reset session expired or is invalid. Request a new code.",
        },
        400
      );
    }
    const acc = this.mockAccounts.find((a) => a.id === matchedEntry!.userId);
    if (!acc) {
      throw new V1ApiError({ code: "AUTH_REQUIRED", message: "Account not found." }, 404);
    }
    acc.password = input.new_password;
    matchedEntry.used = true;
    return {
      reset: true,
      message: "Password updated. You can now sign in with your new password.",
    };
  }

  async changePassword(
    currentPassword: string | null,
    newPassword: string
  ): Promise<SessionResponse> {
    this.requireSignedIn();
    if (newPassword.length < 8) {
      throw new V1ApiError(
        {
          code: "VALIDATION_ERROR",
          message: "Password must be at least 8 characters.",
          field: "new_password",
        },
        422
      );
    }
    const acc = this.mockAccounts.find((a) => a.id === this.user.id);
    const hasPw = Boolean(acc?.password);
    if (hasPw) {
      if (!currentPassword) {
        throw new V1ApiError(
          {
            code: "VALIDATION_ERROR",
            message: "Enter your current password.",
            field: "current_password",
          },
          422
        );
      }
      if (newPassword === currentPassword) {
        throw new V1ApiError(
          {
            code: "SAME_PASSWORD",
            message: "Choose a new password that differs from your current password.",
            field: "new_password",
          },
          422
        );
      }
      if (acc && acc.password !== currentPassword) {
        throw new V1ApiError(
          {
            code: "INVALID_CREDENTIALS",
            message: "Current password did not match.",
            field: "current_password",
          },
          401
        );
      }
    }
    if (acc) {
      acc.password = newPassword;
      this.user = { ...this.user, has_password: true };
    }
    const sess = await this.getSession();
    emitSessionChange(sess);
    return sess;
  }

  async getSampleProducts(): Promise<ProductSummary[]> {
    return [this.products.get("sample-tee-a")!, this.products.get("sample-tee-b")!];
  }

  async getProduct(productId: string): Promise<ProductSummary> {
    const product = this.products.get(productId);
    if (!product) {
      throw new V1ApiError({ code: "PRODUCT_NOT_FOUND", message: "Product not found." }, 404);
    }
    return product;
  }

  async resolveProduct(url: string, variant?: string): Promise<ProductSummary> {
    const trimmed = url.trim();
    if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
      throw new V1ApiError(
        {
          code: "INVALID_URL",
          message: "Product links must start with http:// or https://.",
          field: "url",
        },
        422
      );
    }
    if (trimmed.includes("127.0.0.1") || trimmed.includes("localhost")) {
      throw new V1ApiError(
        {
          code: "UNSAFE_URL",
          message: "Local or private network links are blocked for security.",
          field: "url",
        },
        422
      );
    }
    const lower = trimmed.toLowerCase();
    if (lower.includes("sample-tee-a") || lower.includes("crewneck-cotton-tee")) {
      return this.products.get("sample-tee-a")!;
    }
    if (lower.includes("sample-tee-b") || lower.includes("boxy")) {
      return this.products.get("sample-tee-b")!;
    }
    let host = "Retailer";
    let slug = "Imported Tee";
    try {
      const parsed = new URL(trimmed);
      host = parsed.hostname.replace(/^www\./, "").split(".")[0] || "Retailer";
      host = host[0].toUpperCase() + host.slice(1);
      const part = parsed.pathname.split("/").filter(Boolean).pop() || "tee";
      slug = part.replace(/-/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
    } catch {
      throw new V1ApiError(
        { code: "INVALID_URL", message: "Enter a valid shopping product link.", field: "url" },
        422
      );
    }
    const isDress = lower.includes("dress") || lower.includes("gown");
    const isShoes = lower.includes("shoe") || lower.includes("sneaker") || lower.includes("boot");
    const isTrousers =
      lower.includes("pant") || lower.includes("jean") || lower.includes("trouser");
    const detectedCategory: ProductCategory = isShoes
      ? "shoes"
      : isDress
        ? "dress"
        : isTrousers
          ? "trousers"
          : "tshirt";
    const id = `prod-${Math.random().toString(36).slice(2, 9)}`;
    const item: ProductSummary = {
      product_id: id,
      title: `${host} ${slug}`,
      brand: host,
      variant: variant?.trim() || "Standard",
      category: detectedCategory,
      image_url: isDress ? "/brand/sample-dress.svg" : null,
      chart_status: "needs_chart",
      required_measurements: isShoes
        ? ["foot_length"]
        : isDress
          ? ["chest", "waist", "hip", "length"]
          : isTrousers
            ? ["waist", "hip", "inseam"]
            : ["chest"],
      source_kind: "retailer_import",
      tryon_supported: detectedCategory !== "shoes",
      is_sample: false,
      chart_preview: null,
      details: {
        source_url: trimmed,
        retailer_name: host,
        description: `Imported link details for ${host} ${slug}.`,
        gallery_urls: isDress ? ["/brand/sample-dress.svg"] : [],
      },
    };
    this.products.set(id, item);
    return item;
  }

  async importProductPage(input: ImportPageInput): Promise<ProductSummary> {
    const cleanUrl = input.url.trim();
    if (!cleanUrl.startsWith("http://") && !cleanUrl.startsWith("https://")) {
      throw new V1ApiError(
        { code: "INVALID_URL", message: "Enter a valid shopping product URL.", field: "url" },
        422
      );
    }
    const htmlStr = input.html || "";
    const ext = input.extracted;
    if (!htmlStr.trim() && !ext) {
      throw new V1ApiError(
        {
          code: "INVALID_IMPORT_PAYLOAD",
          message: "Paste copied page HTML or send extracted product details from your browser.",
          field: "html",
        },
        422
      );
    }
    const id = `prod-${Math.random().toString(36).slice(2, 9)}`;
    const htmlTitleMatch = htmlStr.match(/<title[^>]*>([^<]+)<\/title>/i);
    const title = ext?.title?.trim() || htmlTitleMatch?.[1]?.trim() || "Imported browser item";
    const brand = ext?.brand?.trim() || new URL(cleanUrl).hostname.replace(/^www\./, "");
    const hasChartRows = Boolean(ext?.chart_rows && ext.chart_rows.length > 0);
    const hasTable = /<table[\s\S]*?(?:chest|waist|hip|foot|size)/i.test(
      `${htmlStr}\n${ext?.chart_html || ""}`
    );
    const rows: ChartRowSpec[] = hasChartRows
      ? ext!.chart_rows!
      : hasTable
        ? [
            { size_label: "S", chest_min: 92, chest_max: 96 },
            { size_label: "M", chest_min: 97, chest_max: 101 },
            { size_label: "L", chest_min: 102, chest_max: 106 },
          ]
        : [];
    const chartUnit: UnitSystem = ext?.chart_unit || "cm";
    const chartKind: ChartKind = ext?.chart_kind || "body";
    const basis: MeasurementBasis = ext?.measurement_basis || "circumference";
    const gallery = [
      ...(ext?.image_url ? [ext.image_url] : []),
      ...(ext?.gallery_urls ?? []).filter((g) => g !== ext?.image_url),
    ].slice(0, 4);
    const item: ProductSummary = {
      product_id: id,
      title,
      brand,
      variant: ext?.variant?.trim() || input.variant?.trim() || "Standard",
      category: ext?.category || "tshirt",
      image_url: gallery[0] ?? null,
      chart_status: rows.length > 0 ? "ready" : "needs_chart",
      required_measurements: ["chest"],
      source_kind: "retailer_import",
      tryon_supported: ext?.category !== "shoes" && ext?.category !== "trousers",
      is_sample: false,
      stock_by_size: ext?.available_sizes?.length
        ? Object.fromEntries(ext.available_sizes.map((s) => [s, true]))
        : undefined,
      chart_preview:
        rows.length > 0
          ? {
              chart_kind: chartKind,
              unit: chartUnit,
              measurement_basis: basis,
              source: "retailer_html_table",
              rows,
            }
          : null,
      details: {
        source_url: cleanUrl,
        retailer_name: brand,
        price_text: ext?.price_text ?? null,
        description: ext?.description ?? null,
        material: ext?.material ?? null,
        rating_text: ext?.rating_text ?? null,
        gallery_urls: gallery,
      },
    };
    this.products.set(id, item);
    return item;
  }

  async createManualProduct(input: {
    title: string;
    brand: string;
    category?: ProductCategory;
    variant?: string;
  }): Promise<ProductSummary> {
    if (!input.title.trim() || !input.brand.trim()) {
      throw new V1ApiError(
        {
          code: "VALIDATION_ERROR",
          message: "Enter both product title and brand.",
          field: "title",
        },
        422
      );
    }
    const id = `prod-${Math.random().toString(36).slice(2, 9)}`;
    const cat = input.category ?? "tshirt";
    const defaultReq: MeasurementDim[] =
      cat === "shoes"
        ? ["foot_length"]
        : cat === "trousers"
          ? ["waist", "hip", "inseam"]
          : cat === "dress"
            ? ["chest", "waist", "hip", "length"]
            : ["chest"];
    const item: ProductSummary = {
      product_id: id,
      title: input.title.trim(),
      brand: input.brand.trim(),
      variant: input.variant?.trim() || "Standard",
      category: cat,
      image_url: null,
      chart_status: "needs_chart",
      required_measurements: defaultReq,
      source_kind: "manual",
      tryon_supported: ["tshirt", "top", "shirt", "dress", "outerwear"].includes(cat),
      is_sample: false,
      chart_preview: null,
    };
    this.products.set(id, item);
    return item;
  }

  async uploadProductImage(productId: string, file: File): Promise<ProductSummary> {
    const product = this.products.get(productId);
    if (!product) {
      throw new V1ApiError({ code: "PRODUCT_NOT_FOUND", message: "Product not found." }, 404);
    }
    const url =
      typeof URL.createObjectURL === "function" ? URL.createObjectURL(file) : product.image_url;
    const updated: ProductSummary = { ...product, image_url: url ?? "/brand/sample-dress.svg" };
    this.products.set(productId, updated);
    return updated;
  }

  async scanProductChart(productId: string, file: File): Promise<ChartDraftResponse> {
    const product = this.products.get(productId);
    if (!product) {
      throw new V1ApiError({ code: "PRODUCT_NOT_FOUND", message: "Product not found." }, 404);
    }
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.name.toLowerCase().includes("corrupt")
    ) {
      throw new V1ApiError(
        {
          code: "UNREADABLE_IMAGE",
          message:
            "Could not read this chart screenshot. Upload a PNG/JPEG screenshot or enter rows below.",
          field: "image",
        },
        422
      );
    }
    this.products.set(productId, { ...product, chart_status: "needs_confirmation" });
    return {
      ...(intakeFixture.chart_scan_draft as ChartDraftResponse),
      product_id: productId,
    };
  }

  async confirmProductChart(
    productId: string,
    payload: ConfirmChartRequest
  ): Promise<ProductSummary> {
    const product = this.products.get(productId);
    if (!product) {
      throw new V1ApiError({ code: "PRODUCT_NOT_FOUND", message: "Product not found." }, 404);
    }
    const updated: ProductSummary = {
      ...product,
      category: payload.category ?? product.category,
      chart_status: "ready",
      source_kind: payload.source === "screenshot_ocr" ? "screenshot_ocr" : "manual",
      chart_preview: {
        chart_kind: payload.chart_kind,
        unit: payload.unit,
        measurement_basis: payload.measurement_basis,
        source: payload.source,
        rows: payload.rows,
      },
    };
    this.products.set(productId, updated);
    return updated;
  }

  async recommendSize(input: {
    product_id: string;
    measurements: Record<string, number>;
    unit: UnitSystem;
    preference: FitPreference;
    profile_id?: string | null;
  }): Promise<RecommendationResponse> {
    const product = this.products.get(input.product_id);
    if (!product) {
      throw new V1ApiError({ code: "PRODUCT_NOT_FOUND", message: "Product not found." }, 404);
    }
    let knownBrandSize: string | null = null;
    if (input.profile_id) {
      const prof = this.profiles.find((p) => p.id === input.profile_id);
      const match = prof?.brand_sizes.find(
        (b) => b.brand.trim().toLowerCase() === product.brand.trim().toLowerCase()
      );
      knownBrandSize = match?.size_label ?? null;
    }
    const rec = computeMockRecommendation(product, input, knownBrandSize);
    this.recs.set(rec.id, rec);
    return rec;
  }

  async getRecommendation(recId: string): Promise<RecommendationResponse> {
    const found = this.recs.get(recId);
    if (!found) {
      throw new V1ApiError(
        { code: "RECOMMENDATION_NOT_FOUND", message: "Recommendation not found." },
        404
      );
    }
    return found;
  }

  async getTryOnCapabilities(): Promise<TryOnCapabilitiesResponse> {
    return tryonFixture.capabilities as TryOnCapabilitiesResponse;
  }

  async createTryOnJob(input: {
    recommendation_id: string;
    idempotency_key: string;
    consent_version?: string;
    fixture_id?: "happy" | "delayed" | "expired" | "failed";
    demo_override?: boolean;
    photo?: File | null;
    garment_photo?: File | null;
  }): Promise<{ job_id: string; state: TryOnState }> {
    const existing = this.idempotency.get(input.idempotency_key);
    if (existing) {
      const job = this.jobs.get(existing);
      return { job_id: existing, state: job?.status.state ?? "queued" };
    }
    if (!this.recs.has(input.recommendation_id)) {
      throw new V1ApiError(
        { code: "RECOMMENDATION_NOT_FOUND", message: "Recommendation not found." },
        404
      );
    }
    const jobId = `job-mock-${Math.random().toString(36).slice(2, 9)}`;
    const status: TryOnJobStatusResponse = {
      job_id: jobId,
      state: "queued",
      stage: "Queued for garment preview",
      original_url: "/brand/sample-before.svg",
      result_url: null,
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
      mode: "demo",
      error: null,
    };
    this.idempotency.set(input.idempotency_key, jobId);
    this.jobs.set(jobId, { status, polls: 0, fixtureId: input.fixture_id ?? "happy" });
    return { job_id: jobId, state: "queued" };
  }

  async getTryOnJob(jobId: string): Promise<TryOnJobStatusResponse> {
    const entry = this.jobs.get(jobId);
    if (!entry) {
      throw new V1ApiError({ code: "JOB_NOT_FOUND", message: "Try-on job not found." }, 404);
    }
    if (["ready", "failed", "cancelled", "expired"].includes(entry.status.state)) {
      return entry.status;
    }
    entry.polls += 1;
    if (entry.polls === 1) {
      entry.status = {
        ...entry.status,
        state: "processing",
        stage: "Aligning garment silhouette",
      };
      return entry.status;
    }
    if (entry.fixtureId === "delayed" && entry.polls === 2) {
      entry.status = {
        ...entry.status,
        state: "processing",
        stage: "Blending fabric lighting",
      };
      return entry.status;
    }
    if (entry.fixtureId === "failed") {
      entry.status = {
        ...(tryonFixture.job_failed as TryOnJobStatusResponse),
        job_id: jobId,
        mode: "demo",
      };
      return entry.status;
    }
    if (entry.fixtureId === "expired") {
      entry.status = {
        ...(tryonFixture.job_expired as TryOnJobStatusResponse),
        job_id: jobId,
      };
      return entry.status;
    }
    entry.status = {
      ...(tryonFixture.job_ready as TryOnJobStatusResponse),
      job_id: jobId,
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
    };
    return entry.status;
  }

  async deleteTryOnJob(jobId: string): Promise<{ state: string }> {
    const entry = this.jobs.get(jobId);
    if (!entry) {
      throw new V1ApiError({ code: "JOB_NOT_FOUND", message: "Try-on job not found." }, 404);
    }
    entry.status = {
      ...entry.status,
      state: "cancelled",
      stage: "Deleted by user",
      original_url: null,
      result_url: null,
    };
    return { state: "cancelled" };
  }

  async getStyleFeedback(input: {
    job_id: string;
    occasion?: string;
    opt_in: true;
  }): Promise<StyleFeedbackResponse> {
    const entry = this.jobs.get(input.job_id);
    if (!entry || entry.status.state !== "ready") {
      throw new V1ApiError(
        {
          code: "JOB_NOT_READY",
          message: "Generate a ready preview before requesting style notes.",
        },
        409
      );
    }
    const base = tryonFixture.style_feedback as StyleFeedbackResponse;
    return input.occasion?.trim()
      ? {
          ...base,
          occasion_notes: `Well suited for ${input.occasion.trim()} with clean ribbed crew framing.`,
        }
      : base;
  }

  async listProfiles(): Promise<Profile[]> {
    this.requireSignedIn();
    return [...this.profiles];
  }

  async createProfile(input: Omit<Profile, "id" | "created_at">): Promise<Profile> {
    this.requireSignedIn();
    const prof: Profile = {
      ...input,
      id: `prof-${Math.random().toString(36).slice(2, 9)}`,
      created_at: new Date().toISOString(),
    };
    this.profiles.push(prof);
    return prof;
  }

  async updateProfile(
    profileId: string,
    input: Omit<Profile, "id" | "created_at">
  ): Promise<Profile> {
    this.requireSignedIn();
    const idx = this.profiles.findIndex((p) => p.id === profileId);
    if (idx === -1)
      throw new V1ApiError({ code: "PROFILE_NOT_FOUND", message: "Profile not found." }, 404);
    const updated: Profile = { ...this.profiles[idx], ...input };
    this.profiles[idx] = updated;
    return updated;
  }

  async deleteProfile(profileId: string): Promise<{ deleted: boolean }> {
    this.requireSignedIn();
    this.profiles = this.profiles.filter((p) => p.id !== profileId);
    return { deleted: true };
  }

  async getHistory(): Promise<RecommendationResponse[]> {
    this.requireSignedIn();
    return [...this.recs.values()].reverse();
  }

  async getWishlist(): Promise<ProductSummary[]> {
    this.requireSignedIn();
    return [...this.wishlist]
      .map((id) => this.products.get(id))
      .filter(Boolean) as ProductSummary[];
  }

  async addWishlist(productId: string): Promise<{ saved: boolean; product_id: string }> {
    this.requireSignedIn();
    if (!this.products.has(productId)) {
      throw new V1ApiError({ code: "PRODUCT_NOT_FOUND", message: "Product not found." }, 404);
    }
    this.wishlist.add(productId);
    return { saved: true, product_id: productId };
  }

  async removeWishlist(productId: string): Promise<{ saved: boolean; product_id: string }> {
    this.requireSignedIn();
    this.wishlist.delete(productId);
    return { saved: false, product_id: productId };
  }

  async saveRecommendationFeedback(
    recId: string,
    input: { outcome: FeedbackOutcome; area?: FeedbackArea | null }
  ): Promise<RecommendationResponse> {
    this.requireSignedIn();
    const existing = this.recs.get(recId);
    if (!existing)
      throw new V1ApiError(
        { code: "RECOMMENDATION_NOT_FOUND", message: "Recommendation not found." },
        404
      );
    const updated: RecommendationResponse = {
      ...existing,
      feedback_outcome: input.outcome,
      feedback_area: input.area ?? null,
    };
    this.recs.set(recId, updated);
    return updated;
  }

  async createShare(recId: string): Promise<ShareSummaryResponse> {
    this.requireSignedIn();
    const rec = this.recs.get(recId);
    if (!rec || !rec.best_size) {
      throw new V1ApiError(
        {
          code: "SHARE_UNAVAILABLE",
          message: "Only completed size recommendations can be shared.",
        },
        409
      );
    }
    const token = `shr-mock-${Math.random().toString(36).slice(2, 10)}`;
    const summary: ShareSummaryResponse = {
      token,
      expires_at: new Date(Date.now() + 7 * 86400_000).toISOString(),
      brand: rec.brand,
      product_title: rec.product_title,
      best_size: rec.best_size,
      alternative: rec.alternative,
      confidence: rec.confidence,
      chart_evidence: rec.chart_evidence.filter((e) => e.source_type === "product_chart"),
    };
    this.shares.set(token, { summary, revoked: false });
    return summary;
  }

  async revokeShare(token: string): Promise<{ revoked: boolean }> {
    this.requireSignedIn();
    const entry = this.shares.get(token);
    if (!entry)
      throw new V1ApiError({ code: "SHARE_NOT_FOUND", message: "Share link not found." }, 404);
    entry.revoked = true;
    return { revoked: true };
  }

  async getPublicShare(token: string): Promise<ShareSummaryResponse> {
    const entry = this.shares.get(token);
    if (!entry || entry.revoked) {
      throw new V1ApiError(
        { code: "SHARE_NOT_FOUND", message: "This share link has expired or been revoked." },
        404
      );
    }
    return entry.summary;
  }

  async exportPrivacyData(): Promise<Record<string, unknown>> {
    this.requireSignedIn();
    return {
      exported_at: new Date().toISOString(),
      user: this.user,
      profiles: this.profiles,
      recommendations: [...this.recs.values()],
      wishlist_product_ids: [...this.wishlist],
      share_tokens: [...this.shares.entries()].filter(([, v]) => !v.revoked).map(([k]) => k),
    };
  }

  async deleteAccount(): Promise<{ deleted: boolean }> {
    this.requireSignedIn();
    this.profiles = [];
    this.wishlist.clear();
    this.shares.clear();
    await this.logout();
    return { deleted: true };
  }
}

interface EphemeralVault {
  profiles: Profile[];
  recs: RecommendationResponse[];
  wishlist: ProductSummary[];
}

function readEphemeralVault(userId: string): EphemeralVault {
  try {
    const raw = window.localStorage.getItem(`fitcheck.ephemeral_vault.v1.${userId}`);
    if (!raw) return { profiles: [], recs: [], wishlist: [] };
    const parsed = JSON.parse(raw) as Partial<EphemeralVault>;
    return {
      profiles: Array.isArray(parsed.profiles) ? parsed.profiles : [],
      recs: Array.isArray(parsed.recs) ? parsed.recs : [],
      wishlist: Array.isArray(parsed.wishlist) ? parsed.wishlist : [],
    };
  } catch {
    return { profiles: [], recs: [], wishlist: [] };
  }
}

function writeEphemeralVault(userId: string, vault: EphemeralVault): void {
  try {
    window.localStorage.setItem(`fitcheck.ephemeral_vault.v1.${userId}`, JSON.stringify(vault));
  } catch {
    // Ignore storage write errors in restricted browsing contexts.
  }
}

function clearEphemeralVault(userId: string): void {
  try {
    window.localStorage.removeItem(`fitcheck.ephemeral_vault.v1.${userId}`);
  } catch {
    // Ignore storage delete errors.
  }
}

class LiveV1ApiClient implements V1ApiClient {
  readonly mode: ApiMode = "live";
  private csrfToken: string | null = null;
  private lastSession: SessionResponse | null = null;
  private inFlightSession: Promise<SessionResponse> | null = null;

  onSessionChange(listener: (session: SessionResponse) => void): () => void {
    return subscribeSessionChange(listener);
  }

  private get ephemeralUserId(): string | null {
    if (
      this.lastSession?.ephemeral_storage &&
      this.lastSession.authenticated &&
      this.lastSession.user.id
    ) {
      return this.lastSession.user.id;
    }
    return null;
  }

  private url(path: string): string {
    return `${clientEnv.apiBaseUrl}/api/v1${path}`;
  }

  private async ensureCsrf(): Promise<string> {
    if (this.csrfToken) return this.csrfToken;
    const sess = await this.getSession();
    return sess.csrf_token;
  }

  private async parseError(res: Response): Promise<V1ApiError> {
    try {
      const payload = (await res.json()) as {
        error?: ApiErrorDetail;
        detail?: string;
        message?: string;
      };
      if (payload?.error?.code && payload?.error?.message) {
        return new V1ApiError(payload.error, res.status);
      }
      return new V1ApiError(
        {
          code: "HTTP_ERROR",
          message: payload?.message ?? payload?.detail ?? `Request failed (${res.status})`,
        },
        res.status
      );
    } catch {
      if (res.status === 500 || res.status === 502 || res.status === 503 || res.status === 504) {
        return new V1ApiError(
          {
            code: "BACKEND_UNAVAILABLE",
            message: `Could not reach the FitCheck server (status ${res.status}). Check that the FastAPI backend is running and click Retry.`,
          },
          res.status
        );
      }
      return new V1ApiError(
        { code: "HTTP_ERROR", message: `Server returned status ${res.status}.` },
        res.status
      );
    }
  }

  private async request<T>(
    path: string,
    init: RequestInit & { needsCsrf?: boolean } = {}
  ): Promise<T> {
    const headers = new Headers(init.headers);
    if (init.needsCsrf) {
      const csrf = await this.ensureCsrf();
      headers.set("X-CSRF-Token", csrf);
    }
    if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    let res: Response;
    try {
      res = await fetch(this.url(path), {
        ...init,
        headers,
        credentials: "include",
      });
    } catch {
      throw new V1ApiError(
        {
          code: "NETWORK_ERROR",
          message:
            "Could not reach the FitCheck server. Check that the backend is running or switch VITE_API_MODE=mock.",
        },
        0
      );
    }

    if (res.status === 403 && init.needsCsrf) {
      this.csrfToken = null;
      const err = await this.parseError(res);
      if (err.code === "CSRF_INVALID") {
        const fresh = await this.getSession();
        headers.set("X-CSRF-Token", fresh.csrf_token);
        const retry = await fetch(this.url(path), { ...init, headers, credentials: "include" });
        if (!retry.ok) throw await this.parseError(retry);
        return (await retry.json()) as T;
      }
      throw err;
    }

    if (!res.ok) {
      throw await this.parseError(res);
    }
    return (await res.json()) as T;
  }

  async getSession(): Promise<SessionResponse> {
    if (this.inFlightSession) {
      return this.inFlightSession;
    }
    this.inFlightSession = (async () => {
      const data = await this.request<SessionResponse>("/session", { method: "GET" });
      this.csrfToken = data.csrf_token;
      this.lastSession = data;
      return data;
    })().finally(() => {
      this.inFlightSession = null;
    });
    return this.inFlightSession;
  }

  async register(input: AuthRegisterInput, legacyPassword?: string): Promise<SessionResponse> {
    const payload =
      typeof input === "string"
        ? { email: input, phone: null, password: legacyPassword ?? "" }
        : {
            full_name: input.full_name?.trim() || null,
            username: input.username?.trim() || null,
            date_of_birth: input.date_of_birth?.trim() || null,
            email: input.email?.trim() || null,
            phone: input.phone?.trim() || null,
            password: input.password,
          };
    const data = await this.request<SessionResponse>("/auth/register", {
      method: "POST",
      needsCsrf: true,
      body: JSON.stringify(payload),
    });
    this.csrfToken = data.csrf_token;
    this.lastSession = data;
    this.inFlightSession = null;
    emitSessionChange(data);
    return data;
  }

  async login(identifier: string, password: string, rememberMe = true): Promise<SessionResponse> {
    const data = await this.request<SessionResponse>("/auth/login", {
      method: "POST",
      needsCsrf: true,
      body: JSON.stringify({ identifier, password, remember_me: rememberMe }),
    });
    this.csrfToken = data.csrf_token;
    this.lastSession = data;
    this.inFlightSession = null;
    emitSessionChange(data);
    return data;
  }

  async logout(): Promise<SessionResponse> {
    const data = await this.request<SessionResponse>("/auth/logout", {
      method: "POST",
      needsCsrf: true,
    });
    this.csrfToken = data.csrf_token;
    this.lastSession = data;
    this.inFlightSession = null;
    emitSessionChange(data);
    return data;
  }

  requestPasswordReset(identifier: string): Promise<ForgotPasswordResponse> {
    return this.request<ForgotPasswordResponse>("/auth/password/forgot", {
      method: "POST",
      needsCsrf: true,
      body: JSON.stringify({ identifier }),
    });
  }

  verifyResetCode(identifier: string, code: string): Promise<VerifyResetCodeResponse> {
    return this.request<VerifyResetCodeResponse>("/auth/password/verify-code", {
      method: "POST",
      needsCsrf: true,
      body: JSON.stringify({ identifier, code }),
    });
  }

  resetPassword(input: {
    reset_token?: string;
    identifier?: string;
    code?: string;
    new_password: string;
  }): Promise<ResetPasswordResponse> {
    return this.request<ResetPasswordResponse>("/auth/password/reset", {
      method: "POST",
      needsCsrf: true,
      body: JSON.stringify(input),
    });
  }

  async changePassword(
    currentPassword: string | null,
    newPassword: string
  ): Promise<SessionResponse> {
    const data = await this.request<SessionResponse>("/auth/password/change", {
      method: "POST",
      needsCsrf: true,
      body: JSON.stringify({
        current_password: currentPassword || null,
        new_password: newPassword,
      }),
    });
    this.csrfToken = data.csrf_token;
    this.lastSession = data;
    this.inFlightSession = null;
    emitSessionChange(data);
    return data;
  }

  async updateAccount(input: UpdateAccountInput): Promise<SessionResponse> {
    const data = await this.request<SessionResponse>("/account", {
      method: "PATCH",
      needsCsrf: true,
      body: JSON.stringify(input),
    });
    this.csrfToken = data.csrf_token;
    this.lastSession = data;
    this.inFlightSession = null;
    emitSessionChange(data);
    return data;
  }

  getGoogleStartUrl(returnTo = "/signin"): string {
    return `${clientEnv.apiBaseUrl}/api/v1/auth/google/start?return_to=${encodeURIComponent(returnTo)}`;
  }

  async googleDemoSignIn(input: GoogleDemoInput): Promise<SessionResponse> {
    const data = await this.request<SessionResponse>("/auth/google/demo", {
      method: "POST",
      needsCsrf: true,
      body: JSON.stringify(input),
    });
    this.csrfToken = data.csrf_token;
    this.lastSession = data;
    this.inFlightSession = null;
    emitSessionChange(data);
    return data;
  }

  getSampleProducts(): Promise<ProductSummary[]> {
    return this.request<ProductSummary[]>("/products/samples");
  }

  getProduct(productId: string): Promise<ProductSummary> {
    return this.request<ProductSummary>(`/products/${encodeURIComponent(productId)}`);
  }

  resolveProduct(url: string, variant?: string): Promise<ProductSummary> {
    return this.request<ProductSummary>("/products/resolve", {
      method: "POST",
      needsCsrf: true,
      body: JSON.stringify({ url, variant: variant || null }),
    });
  }

  importProductPage(input: ImportPageInput): Promise<ProductSummary> {
    return this.request<ProductSummary>("/products/import-page", {
      method: "POST",
      needsCsrf: true,
      body: JSON.stringify({
        url: input.url,
        variant: input.variant || null,
        html: input.html || null,
        extracted: input.extracted || null,
      }),
    });
  }

  createManualProduct(input: {
    title: string;
    brand: string;
    category?: ProductCategory;
    variant?: string;
  }): Promise<ProductSummary> {
    return this.request<ProductSummary>("/products/manual", {
      method: "POST",
      needsCsrf: true,
      body: JSON.stringify(input),
    });
  }

  uploadProductImage(productId: string, file: File): Promise<ProductSummary> {
    const form = new FormData();
    form.append("image", file);
    return this.request<ProductSummary>(`/products/${encodeURIComponent(productId)}/image`, {
      method: "POST",
      needsCsrf: true,
      body: form,
    });
  }

  scanProductChart(productId: string, file: File): Promise<ChartDraftResponse> {
    const form = new FormData();
    form.append("image", file);
    return this.request<ChartDraftResponse>(
      `/products/${encodeURIComponent(productId)}/chart/scan`,
      {
        method: "POST",
        needsCsrf: true,
        body: form,
      }
    );
  }

  confirmProductChart(productId: string, payload: ConfirmChartRequest): Promise<ProductSummary> {
    return this.request<ProductSummary>(`/products/${encodeURIComponent(productId)}/chart`, {
      method: "PUT",
      needsCsrf: true,
      body: JSON.stringify(payload),
    });
  }

  async recommendSize(input: {
    product_id: string;
    measurements: Record<string, number>;
    unit: UnitSystem;
    preference: FitPreference;
    profile_id?: string | null;
  }): Promise<RecommendationResponse> {
    const rec = await this.request<RecommendationResponse>("/recommendations", {
      method: "POST",
      needsCsrf: true,
      body: JSON.stringify(input),
    });
    const uid = this.ephemeralUserId;
    if (uid) {
      const vault = readEphemeralVault(uid);
      writeEphemeralVault(uid, {
        ...vault,
        recs: [rec, ...vault.recs.filter((r) => r.id !== rec.id)].slice(0, 50),
      });
    }
    return rec;
  }

  async getRecommendation(recId: string): Promise<RecommendationResponse> {
    try {
      return await this.request<RecommendationResponse>(
        `/recommendations/${encodeURIComponent(recId)}`
      );
    } catch (err) {
      const uid = this.ephemeralUserId;
      if (uid && err instanceof V1ApiError && err.status === 404) {
        const fallback = readEphemeralVault(uid).recs.find((r) => r.id === recId);
        if (fallback) return fallback;
      }
      throw err;
    }
  }

  getTryOnCapabilities(): Promise<TryOnCapabilitiesResponse> {
    return this.request<TryOnCapabilitiesResponse>("/tryon/capabilities");
  }

  createTryOnJob(input: {
    recommendation_id: string;
    idempotency_key: string;
    consent_version?: string;
    fixture_id?: "happy" | "delayed" | "expired" | "failed";
    demo_override?: boolean;
    photo?: File | null;
    garment_photo?: File | null;
  }): Promise<{ job_id: string; state: TryOnState }> {
    const form = new FormData();
    form.append("recommendation_id", input.recommendation_id);
    if (input.consent_version) form.append("consent_version", input.consent_version);
    if (input.fixture_id) form.append("fixture_id", input.fixture_id);
    if (input.demo_override) form.append("demo_override", "true");
    if (input.photo) form.append("photo", input.photo);
    if (input.garment_photo) form.append("garment_photo", input.garment_photo);
    return this.request<{ job_id: string; state: TryOnState }>("/tryon/jobs", {
      method: "POST",
      needsCsrf: true,
      headers: { "Idempotency-Key": input.idempotency_key },
      body: form,
    });
  }

  getTryOnJob(jobId: string): Promise<TryOnJobStatusResponse> {
    return this.request<TryOnJobStatusResponse>(`/tryon/jobs/${encodeURIComponent(jobId)}`);
  }

  deleteTryOnJob(jobId: string): Promise<{ state: string }> {
    return this.request<{ state: string }>(`/tryon/jobs/${encodeURIComponent(jobId)}`, {
      method: "DELETE",
      needsCsrf: true,
    });
  }

  getStyleFeedback(input: {
    job_id: string;
    occasion?: string;
    opt_in: true;
  }): Promise<StyleFeedbackResponse> {
    return this.request<StyleFeedbackResponse>("/style-feedback", {
      method: "POST",
      needsCsrf: true,
      body: JSON.stringify(input),
    });
  }

  async listProfiles(): Promise<Profile[]> {
    const remote = await this.request<Profile[]>("/profiles");
    const uid = this.ephemeralUserId;
    if (!uid) return remote;
    const vault = readEphemeralVault(uid);
    if (remote.length > 0) {
      writeEphemeralVault(uid, { ...vault, profiles: remote });
      return remote;
    }
    if (vault.profiles.length > 0) {
      // Re-seed cold ephemeral serverless container so brand memory & IDs remain functional
      const reseeded: Profile[] = [];
      for (const p of vault.profiles) {
        try {
          const created = await this.request<Profile>("/profiles", {
            method: "POST",
            needsCsrf: true,
            body: JSON.stringify({
              name: p.name,
              unit: p.unit,
              default_preference: p.default_preference,
              measurements: p.measurements,
              brand_sizes: p.brand_sizes,
            }),
          });
          reseeded.push(created);
        } catch {
          reseeded.push(p);
        }
      }
      writeEphemeralVault(uid, { ...vault, profiles: reseeded });
      return reseeded;
    }
    return remote;
  }

  async createProfile(input: Omit<Profile, "id" | "created_at">): Promise<Profile> {
    const created = await this.request<Profile>("/profiles", {
      method: "POST",
      needsCsrf: true,
      body: JSON.stringify(input),
    });
    const uid = this.ephemeralUserId;
    if (uid) {
      const vault = readEphemeralVault(uid);
      writeEphemeralVault(uid, {
        ...vault,
        profiles: [...vault.profiles.filter((p) => p.id !== created.id), created],
      });
    }
    return created;
  }

  async updateProfile(
    profileId: string,
    input: Omit<Profile, "id" | "created_at">
  ): Promise<Profile> {
    let updated: Profile;
    try {
      updated = await this.request<Profile>(`/profiles/${encodeURIComponent(profileId)}`, {
        method: "PATCH",
        needsCsrf: true,
        body: JSON.stringify(input),
      });
    } catch (err) {
      const uid = this.ephemeralUserId;
      if (uid && err instanceof V1ApiError && err.status === 404) {
        updated = await this.request<Profile>("/profiles", {
          method: "POST",
          needsCsrf: true,
          body: JSON.stringify(input),
        });
      } else {
        throw err;
      }
    }
    const uid = this.ephemeralUserId;
    if (uid) {
      const vault = readEphemeralVault(uid);
      writeEphemeralVault(uid, {
        ...vault,
        profiles: [
          ...vault.profiles.filter((p) => p.id !== profileId && p.id !== updated.id),
          updated,
        ],
      });
    }
    return updated;
  }

  async deleteProfile(profileId: string): Promise<{ deleted: boolean }> {
    let out: { deleted: boolean };
    try {
      out = await this.request<{ deleted: boolean }>(`/profiles/${encodeURIComponent(profileId)}`, {
        method: "DELETE",
        needsCsrf: true,
      });
    } catch (err) {
      const uid = this.ephemeralUserId;
      if (uid && err instanceof V1ApiError && err.status === 404) {
        out = { deleted: true };
      } else {
        throw err;
      }
    }
    const uid = this.ephemeralUserId;
    if (uid) {
      const vault = readEphemeralVault(uid);
      writeEphemeralVault(uid, {
        ...vault,
        profiles: vault.profiles.filter((p) => p.id !== profileId),
      });
    }
    return out;
  }

  async getHistory(): Promise<RecommendationResponse[]> {
    const remote = await this.request<RecommendationResponse[]>("/history");
    const uid = this.ephemeralUserId;
    if (!uid) return remote;
    const vault = readEphemeralVault(uid);
    const merged = new Map<string, RecommendationResponse>();
    for (const r of vault.recs) merged.set(r.id, r);
    for (const r of remote) merged.set(r.id, r);
    const combined = [...merged.values()].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    writeEphemeralVault(uid, { ...vault, recs: combined.slice(0, 50) });
    return combined;
  }

  async getWishlist(): Promise<ProductSummary[]> {
    const remote = await this.request<ProductSummary[]>("/wishlist");
    const uid = this.ephemeralUserId;
    if (!uid) return remote;
    const vault = readEphemeralVault(uid);
    if (remote.length > 0) {
      writeEphemeralVault(uid, { ...vault, wishlist: remote });
      return remote;
    }
    return vault.wishlist;
  }

  async addWishlist(productId: string): Promise<{ saved: boolean; product_id: string }> {
    const res = await this.request<{ saved: boolean; product_id: string }>(
      `/wishlist/${encodeURIComponent(productId)}`,
      { method: "PUT", needsCsrf: true }
    );
    const uid = this.ephemeralUserId;
    if (uid) {
      try {
        const prod = await this.getProduct(productId);
        const vault = readEphemeralVault(uid);
        writeEphemeralVault(uid, {
          ...vault,
          wishlist: [...vault.wishlist.filter((w) => w.product_id !== productId), prod],
        });
      } catch {
        // Ignore mirror error on non-fatal product summary lookup.
      }
    }
    return res;
  }

  async removeWishlist(productId: string): Promise<{ saved: boolean; product_id: string }> {
    const res = await this.request<{ saved: boolean; product_id: string }>(
      `/wishlist/${encodeURIComponent(productId)}`,
      { method: "DELETE", needsCsrf: true }
    );
    const uid = this.ephemeralUserId;
    if (uid) {
      const vault = readEphemeralVault(uid);
      writeEphemeralVault(uid, {
        ...vault,
        wishlist: vault.wishlist.filter((w) => w.product_id !== productId),
      });
    }
    return res;
  }

  async saveRecommendationFeedback(
    recId: string,
    input: { outcome: FeedbackOutcome; area?: FeedbackArea | null }
  ): Promise<RecommendationResponse> {
    let updated: RecommendationResponse;
    try {
      updated = await this.request<RecommendationResponse>(
        `/recommendations/${encodeURIComponent(recId)}/feedback`,
        {
          method: "PUT",
          needsCsrf: true,
          body: JSON.stringify(input),
        }
      );
    } catch (err) {
      const uid = this.ephemeralUserId;
      if (uid && err instanceof V1ApiError && err.status === 404) {
        const existing = readEphemeralVault(uid).recs.find((r) => r.id === recId);
        if (existing) {
          updated = {
            ...existing,
            feedback_outcome: input.outcome,
            feedback_area: input.area ?? null,
          };
        } else {
          throw err;
        }
      } else {
        throw err;
      }
    }
    const uid = this.ephemeralUserId;
    if (uid) {
      const vault = readEphemeralVault(uid);
      writeEphemeralVault(uid, {
        ...vault,
        recs: vault.recs.map((r) => (r.id === recId ? updated : r)),
      });
    }
    return updated;
  }

  createShare(recId: string): Promise<ShareSummaryResponse> {
    return this.request<ShareSummaryResponse>(
      `/recommendations/${encodeURIComponent(recId)}/shares`,
      {
        method: "POST",
        needsCsrf: true,
      }
    );
  }

  revokeShare(token: string): Promise<{ revoked: boolean }> {
    return this.request<{ revoked: boolean }>(`/shares/${encodeURIComponent(token)}`, {
      method: "DELETE",
      needsCsrf: true,
    });
  }

  getPublicShare(token: string): Promise<ShareSummaryResponse> {
    return this.request<ShareSummaryResponse>(`/public/shares/${encodeURIComponent(token)}`);
  }

  exportPrivacyData(): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>("/privacy/export");
  }

  async deleteAccount(): Promise<{ deleted: boolean }> {
    const prevUid = this.ephemeralUserId;
    const out = await this.request<{ deleted: boolean }>("/account", {
      method: "DELETE",
      needsCsrf: true,
    });
    if (prevUid) clearEphemeralVault(prevUid);
    this.csrfToken = null;
    this.inFlightSession = null;
    const fresh = await this.getSession();
    emitSessionChange(fresh);
    return out;
  }
}

export function createV1Client(mode: ApiMode = clientEnv.apiMode): V1ApiClient {
  return mode === "mock" ? new MockV1ApiClient() : new LiveV1ApiClient();
}

export const v1Api: V1ApiClient = createV1Client();
