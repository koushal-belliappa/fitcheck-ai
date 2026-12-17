import base64
import hashlib
import hmac
import importlib.util
import json
import os
import re
import secrets
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any, Literal
from urllib.parse import urlencode

import httpx
from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    Header,
    Request,
    Response,
    UploadFile,
)
from fastapi.responses import RedirectResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.errors import AppError
from app.core.telemetry import increment_counter, log_safe_event
from app.domain.categories import SUPPORTED_CATEGORIES, TRYON_ELIGIBLE_CATEGORIES
from app.domain.fit_engine.engine import (
    ChartRowSpec,
    ReviewNote,
    default_fields_for_category,
    recommend_size,
    required_measurements_for_rows,
)
from app.models.v1_models import (
    PasswordResetTokenRow,
    ProductRow,
    ProfileRow,
    RecommendationRow,
    SessionRow,
    ShareLinkRow,
    TryOnJobRow,
    UserRow,
    WishlistItemRow,
)
from app.providers.extractors import draft_chart_from_screenshot_filename
from app.providers.pose import (
    ALLOWED_PHOTO_MIMES,
    MAX_PHOTO_BYTES,
    validate_and_strip_image,
    validate_pose_with_provider,
)
from app.providers.registry import build_provider_registry
from app.providers.retailer import (
    fetch_permitted_retailer_product,
    import_product_from_page_snapshot,
    sanitize_text,
)
from app.providers.tryon import generate_local_style_notes
from app.schemas.v1 import (
    AcceptedFileLimits,
    AuthLoginRequest,
    AuthRegisterRequest,
    ChangePasswordRequest,
    ChartDraftResponse,
    ChartPreviewSchema,
    ChartRowSchema,
    ConfirmChartRequest,
    ErrorDetailSchema,
    EvidenceItem,
    FeedbackRequest,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    GoogleDemoAuthRequest,
    ImportPageRequest,
    ManualProductRequest,
    ProductDetailsSchema,
    ProductSummary,
    ProfileCreateRequest,
    ProfileResponse,
    RecommendationRequest,
    RecommendationResponse,
    ResetPasswordRequest,
    ResetPasswordResponse,
    ResolveProductRequest,
    SessionResponse,
    ShareSummaryResponse,
    SizeOptionDetail,
    StyleFeedbackRequest,
    StyleFeedbackResponse,
    TryOnCapabilitiesResponse,
    TryOnJobCreateResponse,
    TryOnJobStatusResponse,
    UpdateAccountRequest,
    UserSummary,
    VerifyResetCodeRequest,
    VerifyResetCodeResponse,
)
from app.workers.tryon_worker import (
    _advance_demo_job,
    _advance_local_composite_job,
    cleanup_expired_records,
)

router = APIRouter(prefix="/api/v1", tags=["v1"])

SESSION_COOKIE = "fitcheck_session"
EPHEMERAL_CTX_COOKIE = "fitcheck_ephemeral_ctx"
EPHEMERAL_RESET_COOKIE = "fitcheck_ephemeral_reset"
EPHEMERAL_SESSION_VERSION = "2"
GOOGLE_OAUTH_COOKIE = "fitcheck_google_oauth"
CONSENT_VERSION = "2026-12-v1"
PHONE_CLEAN_RE = re.compile(r"^\+?\d{7,15}$")
USERNAME_RE = re.compile(r"^[a-z0-9._]{3,32}$")
DOB_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")

# Aligned canonical demo products shared by frontend & backend:
# Tee A (S 92-96, M 97-101, L 102-106) vs Tee B (XS 92-96, S 97-101, M 102-106)
SAMPLE_PRODUCTS_DATA = [
    {
        "id": "sample-tee-a",
        "canonical_key": "sample:tee-a",
        "url": "https://sample.fitcheck.example/items/sample-tee-a",
        "title": "Sample Tee A — Evergreen Cotton Crew",
        "brand": "Sample Heritage Studio",
        "variant": "Evergreen",
        "category": "tshirt",
        "image_url": "/brand/sample-tee-a.svg",
        "chart_status": "ready",
        "source_kind": "sample",
        "tryon_supported": True,
        "is_sample": True,
        "chart": {
            "chart_kind": "body",
            "unit": "cm",
            "measurement_basis": "circumference",
            "source": "sample",
            "rows": [
                {"size_label": "S", "chest_min": 92, "chest_max": 96},
                {"size_label": "M", "chest_min": 97, "chest_max": 101},
                {"size_label": "L", "chest_min": 102, "chest_max": 106},
            ],
            "review_notes": [
                {
                    "area": "shoulders",
                    "direction": "runs_small",
                    "count": 14,
                    "snippet": (
                        "Sample reviews: shoulders feel slightly fitted "
                        "(note only; chart range unchanged)."
                    ),
                }
            ],
        },
        "provenance": {"title": "sample_fixture", "chart": "sample_fixture"},
    },
    {
        "id": "sample-tee-b",
        "canonical_key": "sample:tee-b",
        "url": "https://sample.fitcheck.example/items/sample-tee-b",
        "title": "Sample Tee B — Boxy Heavyweight Tee",
        "brand": "Sample Workwear Co.",
        "variant": "Forest Slate",
        "category": "tshirt",
        "image_url": "/brand/sample-tee-b.svg",
        "chart_status": "ready",
        "source_kind": "sample",
        "tryon_supported": True,
        "is_sample": True,
        "chart": {
            "chart_kind": "body",
            "unit": "cm",
            "measurement_basis": "circumference",
            "source": "sample",
            "rows": [
                {"size_label": "XS", "chest_min": 92, "chest_max": 96},
                {"size_label": "S", "chest_min": 97, "chest_max": 101},
                {"size_label": "M", "chest_min": 102, "chest_max": 106},
            ],
            "review_notes": [
                {
                    "area": "chest",
                    "direction": "true_to_size",
                    "count": 19,
                    "snippet": "Sample reviews: relaxed boxy cut, true to chart.",
                }
            ],
        },
        "provenance": {"title": "sample_fixture", "chart": "sample_fixture"},
    },
]


def seed_sample_products(db: Session) -> None:
    now = datetime.now(UTC)
    for item in SAMPLE_PRODUCTS_DATA:
        existing = db.get(ProductRow, item["id"])
        chart_str = json.dumps(item["chart"])
        prov_str = json.dumps(item["provenance"])
        if existing is None:
            db.add(
                ProductRow(
                    id=item["id"],
                    owner_session_id=None,
                    owner_user_id=None,
                    canonical_key=item["canonical_key"],
                    url=item["url"],
                    title=item["title"],
                    brand=item["brand"],
                    variant=item["variant"],
                    category=item["category"],
                    image_url=item["image_url"],
                    chart_status=item["chart_status"],
                    source_kind=item["source_kind"],
                    tryon_supported=item["tryon_supported"],
                    is_sample=item["is_sample"],
                    chart_version=1,
                    chart_json=chart_str,
                    stock_json=None,
                    provenance_json=prov_str,
                    observed_at=now,
                    cached_until=None,
                )
            )
        else:
            existing.chart_json = chart_str
            existing.canonical_key = item["canonical_key"]
            existing.provenance_json = prov_str
            if existing.observed_at is None:
                existing.observed_at = now
    db.commit()


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _as_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=UTC)


def _hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1)
    return f"scrypt${salt.hex()}${digest.hex()}"


def _verify_password(password: str, stored: str) -> bool:
    if not stored or stored.startswith("!oauth:"):
        return False
    try:
        scheme, salt_hex, digest_hex = stored.split("$", 2)
        if scheme != "scrypt":
            return False
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(digest_hex)
        derived = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1)
        return hmac.compare_digest(derived, expected)
    except Exception:
        return False


def _get_db(request: Request) -> Session:
    factory = request.app.state.db_session_factory
    db: Session = factory()
    try:
        yield db
    finally:
        db.close()


def _get_settings(request: Request) -> Settings:
    return request.app.state.settings


def _sign_session_id(session_id: str, settings: Settings) -> str:
    sig = hmac.new(
        settings.session_secret.encode("utf-8"),
        session_id.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return f"{session_id}.{sig}"


def _unsign_session_id(token: str | None, settings: Settings) -> str | None:
    if not token or "." not in token:
        return None
    session_id, sig = token.rsplit(".", 1)
    expected = hmac.new(
        settings.session_secret.encode("utf-8"),
        session_id.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return session_id if hmac.compare_digest(sig, expected) else None


def _create_session_row(
    db: Session,
    settings: Settings,
    *,
    user_id: str | None = None,
    is_guest: bool = True,
    persistent: bool = True,
) -> SessionRow:
    now = _utcnow()
    ttl = (
        timedelta(hours=settings.guest_session_ttl_hours)
        if is_guest
        else (
            timedelta(days=settings.account_session_ttl_days) if persistent else timedelta(hours=24)
        )
    )
    row = SessionRow(
        id=f"sess-{secrets.token_hex(12)}",
        user_id=user_id,
        csrf_token=secrets.token_urlsafe(24),
        is_guest=is_guest,
        last_auth_at=now if not is_guest else None,
        expires_at=now + ttl,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def _is_ephemeral_runtime(settings: Settings) -> bool:
    is_vercel = os.environ.get("VERCEL") == "1" or bool(os.environ.get("VERCEL_ENV"))
    return is_vercel and settings.database_url.startswith("sqlite")


def _sign_ephemeral_claims(claims: dict[str, Any], settings: Settings) -> str:
    raw = json.dumps(claims, separators=(",", ":"), sort_keys=True).encode("utf-8")
    b64 = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    sig = hmac.new(
        settings.session_secret.encode("utf-8"),
        b64.encode("ascii"),
        hashlib.sha256,
    ).hexdigest()
    return f"{b64}.{sig}"


def _unsign_ephemeral_claims(token: str | None, settings: Settings) -> dict[str, Any] | None:
    if not token or "." not in token:
        return None
    b64, sig = token.rsplit(".", 1)
    expected = hmac.new(
        settings.session_secret.encode("utf-8"),
        b64.encode("ascii"),
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(sig, expected):
        return None
    try:
        padded = b64 + ("=" * ((4 - len(b64) % 4) % 4))
        parsed = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8"))
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        return None


def _hydrate_ephemeral_session(
    request: Request, db: Session, settings: Settings, session_id: str
) -> SessionRow | None:
    """Re-hydrate an active HMAC-signed session into an ephemeral /tmp SQLite instance."""
    if not _is_ephemeral_runtime(settings):
        return None
    claims = _unsign_ephemeral_claims(request.cookies.get(EPHEMERAL_CTX_COOKIE), settings)
    if not claims or claims.get("sid") != session_id:
        return None
    if claims.get("ver") != EPHEMERAL_SESSION_VERSION:
        return None
    exp_ts = claims.get("exp_ts")
    now = _utcnow()
    if not isinstance(exp_ts, (int, float)) or exp_ts <= now.timestamp():
        return None

    is_guest = bool(claims.get("is_guest", True))
    csrf_tok = claims.get("csrf")
    if not isinstance(csrf_tok, str) or len(csrf_tok) < 8:
        return None

    user_id: str | None = None
    if not is_guest:
        uid = claims.get("uid")
        email = claims.get("email") if isinstance(claims.get("email"), str) else None
        phone = claims.get("phone") if isinstance(claims.get("phone"), str) else None
        username = claims.get("username") if isinstance(claims.get("username"), str) else None
        dob = claims.get("date_of_birth") if isinstance(claims.get("date_of_birth"), str) else None
        auth_provider = (
            claims.get("auth_provider")
            if claims.get("auth_provider") in {"password", "google"}
            else "password"
        )
        has_pw = bool(claims.get("has_password", True))
        raw_display = claims.get("display_name")
        if isinstance(raw_display, str) and raw_display.strip():
            display_name = raw_display.strip()
        elif email and "@" in email:
            display_name = email.split("@", 1)[0]
        elif phone:
            display_name = f"Shopper ••{phone[-4:]}"
        else:
            display_name = "Shopper"
        if not isinstance(uid, str) or (email is None and phone is None):
            return None
        user = db.get(UserRow, uid)
        if user is None and email is not None:
            user = db.scalar(select(UserRow).where(UserRow.email == email))
        if user is None and phone is not None:
            user = db.scalar(select(UserRow).where(UserRow.phone == phone))
        if user is None:
            user = UserRow(
                id=uid,
                email=email,
                phone=phone,
                username=username,
                date_of_birth=dob,
                auth_provider=auth_provider,
                password_hash="!oauth:google" if not has_pw else "__ephemeral_session_only__",
                display_name=display_name,
            )
            db.add(user)
            db.commit()
        user_id = user.id

    last_auth_ts = claims.get("last_auth_ts")
    last_auth_at = (
        datetime.fromtimestamp(float(last_auth_ts), tz=UTC)
        if isinstance(last_auth_ts, (int, float))
        else None
    )
    hydrated = SessionRow(
        id=session_id,
        user_id=user_id,
        csrf_token=csrf_tok,
        is_guest=is_guest,
        last_auth_at=last_auth_at,
        expires_at=datetime.fromtimestamp(float(exp_ts), tz=UTC),
    )
    db.add(hydrated)
    db.commit()
    db.refresh(hydrated)
    return hydrated


def _set_cookie(
    response: Response,
    session_id: str,
    settings: Settings,
    *,
    is_guest: bool = True,
    persistent: bool = True,
    session_row: SessionRow | None = None,
    user: UserRow | None = None,
) -> None:
    max_age = (
        settings.guest_session_ttl_hours * 3600
        if is_guest
        else (settings.account_session_ttl_days * 86400 if persistent else 86400)
    )
    cookie_kwargs: dict[str, Any] = {
        "key": SESSION_COOKIE,
        "value": _sign_session_id(session_id, settings),
        "httponly": True,
        "secure": settings.cookie_secure,
        "samesite": "lax",
        "path": "/",
    }
    if persistent:
        cookie_kwargs["max_age"] = max_age
    response.set_cookie(**cookie_kwargs)
    if _is_ephemeral_runtime(settings) and session_row is not None:
        exp_dt = _as_utc(session_row.expires_at) or (_utcnow() + timedelta(seconds=max_age))
        last_auth_dt = _as_utc(session_row.last_auth_at)
        claims = {
            "ver": EPHEMERAL_SESSION_VERSION,
            "sid": session_row.id,
            "uid": user.id if user else None,
            "email": user.email if user else None,
            "phone": user.phone if user else None,
            "username": user.username if user else None,
            "date_of_birth": user.date_of_birth if user else None,
            "auth_provider": user.auth_provider if user else "password",
            "has_password": _user_has_password(user) if user else True,
            "display_name": user.display_name if user else None,
            "is_guest": bool(session_row.is_guest),
            "csrf": session_row.csrf_token,
            "last_auth_ts": last_auth_dt.timestamp() if last_auth_dt else None,
            "exp_ts": exp_dt.timestamp(),
        }
        eph_kwargs: dict[str, Any] = {
            "key": EPHEMERAL_CTX_COOKIE,
            "value": _sign_ephemeral_claims(claims, settings),
            "httponly": True,
            "secure": settings.cookie_secure,
            "samesite": "lax",
            "path": "/",
        }
        if persistent:
            eph_kwargs["max_age"] = max_age
        response.set_cookie(**eph_kwargs)


def _resolve_or_init_session(request: Request, response: Response, db: Session) -> SessionRow:
    settings = _get_settings(request)
    cookie_val = request.cookies.get(SESSION_COOKIE)
    session_id = _unsign_session_id(cookie_val, settings)
    now = _utcnow()
    if session_id:
        existing = db.get(SessionRow, session_id)
        exp = _as_utc(existing.expires_at) if existing else None
        if existing and exp and exp > now:
            return existing
        hydrated = _hydrate_ephemeral_session(request, db, settings, session_id)
        if hydrated is not None:
            return hydrated
    fresh = _create_session_row(db, settings, user_id=None, is_guest=True)
    _set_cookie(response, fresh.id, settings, is_guest=True, session_row=fresh)
    return fresh


def _require_csrf(
    request: Request,
    db: Session = Depends(_get_db),
    x_csrf_token: str | None = Header(default=None),
) -> SessionRow:
    settings = _get_settings(request)
    cookie_val = request.cookies.get(SESSION_COOKIE)
    session_id = _unsign_session_id(cookie_val, settings)
    if not session_id:
        raise AppError(
            code="SESSION_REQUIRED",
            message="Active session cookie missing. Refresh the page and try again.",
            status_code=401,
        )
    sess = db.get(SessionRow, session_id)
    if sess is None:
        sess = _hydrate_ephemeral_session(request, db, settings, session_id)
    exp = _as_utc(sess.expires_at) if sess else None
    if sess is None or exp is None or exp <= _utcnow():
        raise AppError(
            code="SESSION_EXPIRED",
            message="Your session has expired. Refresh to start a new session.",
            status_code=401,
        )
    if not x_csrf_token or not hmac.compare_digest(x_csrf_token, sess.csrf_token):
        raise AppError(
            code="CSRF_INVALID",
            message="Invalid or missing CSRF token.",
            status_code=403,
        )
    return sess


def _require_auth(sess: SessionRow, db: Session) -> UserRow:
    if sess.is_guest or not sess.user_id:
        raise AppError(
            code="AUTH_REQUIRED",
            message="Sign in to access saved profiles, history, wishlist, or account controls.",
            status_code=401,
        )
    user = db.get(UserRow, sess.user_id)
    if user is None:
        raise AppError(code="AUTH_REQUIRED", message="Account not found.", status_code=401)
    return user


def _user_has_password(user: UserRow) -> bool:
    return bool(user.password_hash) and not user.password_hash.startswith("!oauth:")


def _google_signin_mode(
    settings: Settings | None,
) -> tuple[Literal["oauth", "demo", "unconfigured", "disabled"], bool]:
    if settings is None or not settings.feature_google_signin:
        return "disabled", False
    configured = bool(settings.google_client_id and settings.google_client_secret)
    if configured:
        return "oauth", True
    if settings.app_env.lower() == "production":
        return "unconfigured", False
    return "demo", False


def _resolve_google_redirect_uri(request: Request, settings: Settings) -> str:
    if settings.google_redirect_uri:
        return settings.google_redirect_uri
    proto = (
        (request.headers.get("x-forwarded-proto") or request.url.scheme or "https")
        .split(",")[0]
        .strip()
        .lower()
    )
    host = (
        (
            request.headers.get("x-forwarded-host")
            or request.headers.get("host")
            or request.url.netloc
        )
        .split(",")[0]
        .strip()
    )
    if host:
        lower_host = host.lower()
        if lower_host.endswith(".vercel.app") or (
            settings.app_env.lower() == "production"
            and not lower_host.startswith(("localhost", "127.0.0.1"))
        ):
            proto = "https"
        return f"{proto}://{host}/api/v1/auth/google/callback"
    return str(request.url_for("google_oauth_callback"))


def _normalize_username(raw: str) -> str:
    cleaned = raw.strip().lstrip("@").lower()
    if not USERNAME_RE.fullmatch(cleaned) or not any(ch.isalnum() for ch in cleaned):
        raise AppError(
            code="INVALID_USERNAME",
            message=(
                "Username must be 3–32 characters using letters, numbers, dots, or underscores."
            ),
            field="username",
            status_code=422,
        )
    return cleaned


def _validate_dob(raw: str) -> str:
    cleaned = raw.strip()
    if not DOB_RE.fullmatch(cleaned):
        raise AppError(
            code="INVALID_DOB",
            message="Enter your date of birth in YYYY-MM-DD format.",
            field="date_of_birth",
            status_code=422,
        )
    try:
        parsed = date.fromisoformat(cleaned)
    except ValueError as exc:
        raise AppError(
            code="INVALID_DOB",
            message="Enter a valid calendar date for your date of birth.",
            field="date_of_birth",
            status_code=422,
        ) from exc
    today = _utcnow().date()
    if parsed < date(1900, 1, 1) or parsed > today:
        raise AppError(
            code="INVALID_DOB",
            message="Enter a valid date of birth.",
            field="date_of_birth",
            status_code=422,
        )
    age = today.year - parsed.year - ((today.month, today.day) < (parsed.month, parsed.day))
    if age < 13:
        raise AppError(
            code="INVALID_DOB",
            message="You must be at least 13 years old to use a FitCheck AI account.",
            field="date_of_birth",
            status_code=422,
        )
    return cleaned


def _session_payload(
    sess: SessionRow, db: Session, settings: Settings | None = None
) -> SessionResponse:
    ephemeral = _is_ephemeral_runtime(settings) if settings is not None else False
    google_mode, google_configured = _google_signin_mode(settings)
    if not sess.is_guest and sess.user_id:
        user = db.get(UserRow, sess.user_id)
        if user:
            provider: Literal["password", "google"] = (
                "google" if user.auth_provider == "google" else "password"
            )
            return SessionResponse(
                authenticated=True,
                user=UserSummary(
                    id=user.id,
                    email=user.email,
                    phone=user.phone,
                    username=user.username,
                    date_of_birth=user.date_of_birth,
                    display_name=user.display_name,
                    auth_provider=provider,
                    has_password=_user_has_password(user),
                    is_guest=False,
                ),
                csrf_token=sess.csrf_token,
                ephemeral_storage=ephemeral,
                google_signin_mode=google_mode,
                google_client_configured=google_configured,
                profile_incomplete=not bool(user.username and user.date_of_birth),
            )
    return SessionResponse(
        authenticated=False,
        user=UserSummary(
            id=sess.id,
            email=None,
            phone=None,
            username=None,
            date_of_birth=None,
            display_name="Guest",
            auth_provider="password",
            has_password=False,
            is_guest=True,
        ),
        csrf_token=sess.csrf_token,
        ephemeral_storage=ephemeral,
        google_signin_mode=google_mode,
        google_client_configured=google_configured,
        profile_incomplete=False,
    )


def _migrate_guest_workspace(db: Session, guest_session_id: str, user_id: str) -> None:
    for model in (ProductRow, RecommendationRow, TryOnJobRow):
        rows = db.scalars(
            select(model).where(
                model.owner_session_id == guest_session_id,
                model.owner_user_id.is_(None),
            )
        ).all()
        for row in rows:
            row.owner_user_id = user_id
    db.commit()


def _can_access_owned(
    sess: SessionRow, owner_user_id: str | None, owner_session_id: str | None
) -> bool:
    if owner_user_id is None and owner_session_id is None:
        return True  # Public sample or public cached retailer item
    if not sess.is_guest and sess.user_id:
        if owner_user_id == sess.user_id:
            return True
    if owner_session_id and owner_session_id == sess.id and owner_user_id is None:
        return True
    return False


def _product_to_summary(row: ProductRow) -> ProductSummary:
    chart_data = json.loads(row.chart_json) if row.chart_json else None
    chart_preview: ChartPreviewSchema | None = None
    req_fields: list[Any] = default_fields_for_category(row.category)
    if chart_data and chart_data.get("rows"):
        rows_typed = [ChartRowSchema.model_validate(r) for r in chart_data["rows"]]
        specs = [ChartRowSpec(**r.model_dump()) for r in rows_typed]
        req_fields = required_measurements_for_rows(specs, category=row.category)
        chart_preview = ChartPreviewSchema(
            chart_kind=chart_data["chart_kind"],
            unit=chart_data["unit"],
            measurement_basis=chart_data["measurement_basis"],
            source=chart_data.get("source", row.source_kind),
            rows=rows_typed,
        )
    raw_prov = json.loads(row.provenance_json) if row.provenance_json else None
    provenance: dict[str, str] | None = None
    details: ProductDetailsSchema | None = None
    if isinstance(raw_prov, dict):
        provenance = {k: str(v) for k, v in raw_prov.items() if k != "details" and v is not None}
        raw_details = raw_prov.get("details")
        if isinstance(raw_details, dict):
            details = ProductDetailsSchema(
                source_url=raw_details.get("source_url") or row.url,
                retailer_name=raw_details.get("retailer_name"),
                price_text=raw_details.get("price_text"),
                description=raw_details.get("description"),
                material=raw_details.get("material"),
                rating_text=raw_details.get("rating_text"),
                gallery_urls=list(raw_details.get("gallery_urls") or []),
                fetch_note=raw_details.get("fetch_note"),
            )
    if details is None and (row.url or row.is_sample):
        details = ProductDetailsSchema(
            source_url=row.url,
            retailer_name=row.brand,
        )
    stock_by_size = json.loads(row.stock_json) if row.stock_json else None
    return ProductSummary(
        product_id=row.id,
        title=row.title,
        brand=row.brand,
        variant=row.variant,
        category=row.category,
        image_url=row.image_url,
        chart_status=row.chart_status,  # type: ignore[arg-type]
        required_measurements=req_fields,
        source_kind=row.source_kind,  # type: ignore[arg-type]
        tryon_supported=row.tryon_supported,
        is_sample=row.is_sample,
        chart_version=row.chart_version,
        observed_at=_as_utc(row.observed_at),
        provenance=provenance,
        stock_by_size=stock_by_size,
        chart_preview=chart_preview,
        details=details,
    )


# ---------------- Session & Auth Helpers ----------------


def _normalize_email(raw: str | None) -> str | None:
    if not raw:
        return None
    cleaned = raw.strip().lower()
    if "@" not in cleaned or any(ch.isspace() for ch in cleaned):
        return None
    local, domain = cleaned.split("@", 1)
    if not local or "." not in domain:
        return None
    domain_parts = domain.split(".")
    if any(not part for part in domain_parts):
        return None
    return cleaned


def _normalize_phone(raw: str | None) -> str | None:
    if not raw:
        return None
    stripped = re.sub(r"[\s\-().]+", "", raw.strip())
    if stripped.startswith("00") and len(stripped) > 4:
        stripped = f"+{stripped[2:]}"
    if not PHONE_CLEAN_RE.fullmatch(stripped):
        return None
    return stripped


def _classify_identifier(raw: str | None) -> tuple[Literal["email", "phone"] | None, str | None]:
    if not raw or not raw.strip():
        return None, None
    trimmed = raw.strip()
    if "@" in trimmed:
        norm_email = _normalize_email(trimmed)
        return ("email", norm_email) if norm_email else (None, None)
    norm_phone = _normalize_phone(trimmed)
    return ("phone", norm_phone) if norm_phone else (None, None)


def _mask_destination(channel: Literal["email", "phone"], normalized: str) -> str:
    if channel == "email":
        local, domain = normalized.split("@", 1)
        prefix = local[:2] if len(local) >= 2 else local[:1]
        return f"{prefix}***@{domain}"
    tail = normalized[-4:]
    return f"+•••{tail}" if normalized.startswith("+") else f"•••{tail}"


def _hash_reset_secret(raw_value: str, settings: Settings) -> str:
    return hmac.new(
        settings.session_secret.encode("utf-8"),
        raw_value.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def _find_user_by_channel(
    db: Session, channel: Literal["email", "phone"], normalized: str
) -> UserRow | None:
    if channel == "email":
        return db.scalar(select(UserRow).where(UserRow.email == normalized))
    return db.scalar(select(UserRow).where(UserRow.phone == normalized))


def _set_ephemeral_reset_cookie(
    response: Response,
    token_row: PasswordResetTokenRow,
    settings: Settings,
    user: UserRow,
    *,
    channel: str,
    normalized: str,
) -> None:
    if not _is_ephemeral_runtime(settings):
        return
    exp_dt = _as_utc(token_row.expires_at) or (_utcnow() + timedelta(minutes=15))
    claims = {
        "ver": EPHEMERAL_SESSION_VERSION,
        "tid": token_row.id,
        "uid": user.id,
        "email": user.email,
        "phone": user.phone,
        "display_name": user.display_name,
        "channel": channel,
        "norm": normalized,
        "masked": token_row.destination_masked,
        "code_hash": token_row.code_hash,
        "reset_token_hash": token_row.reset_token_hash,
        "attempts": token_row.attempts,
        "used": token_row.used,
        "exp_ts": exp_dt.timestamp(),
    }
    response.set_cookie(
        key=EPHEMERAL_RESET_COOKIE,
        value=_sign_ephemeral_claims(claims, settings),
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/api/v1/auth/password",
        max_age=900,
    )


def _hydrate_ephemeral_reset_row(
    request: Request,
    db: Session,
    settings: Settings,
    *,
    channel: str | None = None,
    normalized: str | None = None,
    reset_token_hash: str | None = None,
) -> PasswordResetTokenRow | None:
    if not _is_ephemeral_runtime(settings):
        return None
    claims = _unsign_ephemeral_claims(request.cookies.get(EPHEMERAL_RESET_COOKIE), settings)
    if not claims or claims.get("used"):
        return None
    if claims.get("ver") != EPHEMERAL_SESSION_VERSION:
        return None
    exp_ts = claims.get("exp_ts")
    if not isinstance(exp_ts, (int, float)) or exp_ts <= _utcnow().timestamp():
        return None
    if channel and normalized:
        if claims.get("channel") != channel or claims.get("norm") != normalized:
            return None
    elif reset_token_hash:
        tok_hash = claims.get("reset_token_hash")
        if not isinstance(tok_hash, str) or not hmac.compare_digest(tok_hash, reset_token_hash):
            return None
    else:
        return None

    uid = claims.get("uid")
    tid = claims.get("tid")
    code_hash = claims.get("code_hash")
    if not isinstance(uid, str) or not isinstance(tid, str) or not isinstance(code_hash, str):
        return None

    user = db.get(UserRow, uid)
    if user is None:
        email = claims.get("email") if isinstance(claims.get("email"), str) else None
        phone = claims.get("phone") if isinstance(claims.get("phone"), str) else None
        if email is None and phone is None:
            return None
        display = claims.get("display_name")
        user = UserRow(
            id=uid,
            email=email,
            phone=phone,
            password_hash="__ephemeral_session_only__",
            display_name=str(display or "Shopper"),
        )
        db.add(user)
        db.commit()

    existing_tok = db.get(PasswordResetTokenRow, tid)
    if existing_tok is not None:
        return existing_tok

    tok = PasswordResetTokenRow(
        id=tid,
        user_id=user.id,
        delivery_channel=str(claims.get("channel") or "email"),
        destination_masked=str(claims.get("masked") or ""),
        code_hash=code_hash,
        reset_token_hash=(
            claims.get("reset_token_hash")
            if isinstance(claims.get("reset_token_hash"), str)
            else None
        ),
        attempts=int(claims.get("attempts") or 0),
        used=bool(claims.get("used", False)),
        expires_at=datetime.fromtimestamp(float(exp_ts), tz=UTC),
    )
    db.add(tok)
    db.commit()
    db.refresh(tok)
    return tok


def _clear_rate_limits_for_user(request: Request, user: UserRow) -> None:
    rate_map: dict[str, list[float]] = getattr(request.app.state, "login_failures", {})
    for key in (user.email, user.phone):
        if key:
            rate_map.pop(key, None)


# ---------------- Session & Auth ----------------


@router.get("/session", response_model=SessionResponse)
def get_session(
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
) -> SessionResponse:
    sess = _resolve_or_init_session(request, response, db)
    return _session_payload(sess, db, _get_settings(request))


@router.post("/auth/register", response_model=SessionResponse, status_code=201)
def register_account(
    body: AuthRegisterRequest,
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> SessionResponse:
    raw_email = body.email.strip() if body.email else ""
    raw_phone = body.phone.strip() if body.phone else ""
    if not raw_email and not raw_phone:
        raise AppError(
            code="VALIDATION_ERROR",
            message="Enter an email address or phone number.",
            field="email",
            status_code=422,
        )

    email: str | None = None
    if raw_email:
        email = _normalize_email(raw_email)
        if email is None:
            raise AppError(
                code="INVALID_EMAIL",
                message="Enter a valid email address.",
                field="email",
                status_code=422,
            )
        if db.scalar(select(UserRow).where(UserRow.email == email)) is not None:
            raise AppError(
                code="ACCOUNT_EXISTS",
                message="An account with this email already exists. Try signing in instead.",
                field="email",
                status_code=409,
            )

    phone: str | None = None
    if raw_phone:
        phone = _normalize_phone(raw_phone)
        if phone is None:
            raise AppError(
                code="INVALID_PHONE",
                message="Enter a valid phone number (7–15 digits, optional + country code).",
                field="phone",
                status_code=422,
            )
        if db.scalar(select(UserRow).where(UserRow.phone == phone)) is not None:
            raise AppError(
                code="ACCOUNT_EXISTS",
                message="An account with this phone number already exists. Try signing in instead.",
                field="phone",
                status_code=409,
            )

    username: str | None = None
    if body.username and body.username.strip():
        username = _normalize_username(body.username)
        if db.scalar(select(UserRow).where(UserRow.username == username)) is not None:
            raise AppError(
                code="USERNAME_TAKEN",
                message="That username is already taken.",
                field="username",
                status_code=409,
            )

    date_of_birth: str | None = None
    if body.date_of_birth and body.date_of_birth.strip():
        date_of_birth = _validate_dob(body.date_of_birth)

    clean_full_name = sanitize_text(body.full_name or "", max_len=100)
    display_name = clean_full_name or (
        username
        or (email.split("@", 1)[0] if email else f"Shopper ••{phone[-4:]}" if phone else "Shopper")
    )
    user = UserRow(
        id=f"usr-{secrets.token_hex(10)}",
        email=email,
        phone=phone,
        username=username,
        date_of_birth=date_of_birth,
        auth_provider="password",
        password_hash=_hash_password(body.password),
        display_name=display_name,
    )
    db.add(user)
    db.commit()

    if sess.is_guest:
        _migrate_guest_workspace(db, sess.id, user.id)

    settings = _get_settings(request)
    new_sess = _create_session_row(db, settings, user_id=user.id, is_guest=False, persistent=True)
    db.delete(sess)
    db.commit()
    _set_cookie(
        response,
        new_sess.id,
        settings,
        is_guest=False,
        persistent=True,
        session_row=new_sess,
        user=user,
    )
    log_safe_event("auth_register", route="/api/v1/auth/register", outcome="created")
    return _session_payload(new_sess, db, settings)


@router.post("/auth/login", response_model=SessionResponse)
def login_account(
    body: AuthLoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> SessionResponse:
    raw_identifier = (body.identifier or body.email or body.phone or "").strip()
    if len(raw_identifier) < 3:
        raise AppError(
            code="VALIDATION_ERROR",
            message="Enter your email address or phone number.",
            field="identifier",
            status_code=422,
        )

    channel, normalized = _classify_identifier(raw_identifier)
    rate_key = normalized or raw_identifier.lower()
    rate_map: dict[str, list[float]] = request.app.state.login_failures
    now_ts = _utcnow().timestamp()
    recent_failures = [t for t in rate_map.get(rate_key, []) if now_ts - t < 300]
    if len(recent_failures) >= 5:
        raise AppError(
            code="RATE_LIMITED",
            message="Too many sign-in attempts. Wait 5 minutes before trying again.",
            field=None,
            status_code=429,
        )

    user = (
        _find_user_by_channel(db, channel, normalized)
        if channel is not None and normalized is not None
        else None
    )
    if (
        user is None
        or user.password_hash == "__ephemeral_session_only__"
        or not _verify_password(body.password, user.password_hash)
    ):
        recent_failures.append(now_ts)
        rate_map[rate_key] = recent_failures
        raise AppError(
            code="INVALID_CREDENTIALS",
            message="Email, phone number, or password did not match.",
            field=None,
            status_code=401,
        )

    rate_map.pop(rate_key, None)
    if sess.is_guest:
        _migrate_guest_workspace(db, sess.id, user.id)

    settings = _get_settings(request)
    new_sess = _create_session_row(
        db, settings, user_id=user.id, is_guest=False, persistent=body.remember_me
    )
    db.delete(sess)
    db.commit()
    _set_cookie(
        response,
        new_sess.id,
        settings,
        is_guest=False,
        persistent=body.remember_me,
        session_row=new_sess,
        user=user,
    )
    log_safe_event("auth_login", route="/api/v1/auth/login", outcome="authenticated")
    return _session_payload(new_sess, db, settings)


@router.post("/auth/logout", response_model=SessionResponse)
def logout_account(
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> SessionResponse:
    settings = _get_settings(request)
    db.delete(sess)
    db.commit()
    fresh_guest = _create_session_row(db, settings, user_id=None, is_guest=True)
    _set_cookie(response, fresh_guest.id, settings, is_guest=True, session_row=fresh_guest)
    return _session_payload(fresh_guest, db, settings)


@router.post("/auth/password/forgot", response_model=ForgotPasswordResponse)
def forgot_password(
    body: ForgotPasswordRequest,
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),  # noqa: ARG001 - enforces active session & CSRF
) -> ForgotPasswordResponse:
    channel, normalized = _classify_identifier(body.identifier)
    if channel is None or normalized is None:
        raise AppError(
            code="INVALID_IDENTIFIER",
            message="Enter a valid email address or phone number.",
            field="identifier",
            status_code=422,
        )

    settings = _get_settings(request)
    reset_rate_map: dict[str, list[float]] = getattr(request.app.state, "reset_requests", {})
    now = _utcnow()
    now_ts = now.timestamp()
    recent_req = [t for t in reset_rate_map.get(normalized, []) if now_ts - t < 300]
    if len(recent_req) >= 5:
        raise AppError(
            code="RATE_LIMITED",
            message="Too many verification code requests. Wait 5 minutes before trying again.",
            field=None,
            status_code=429,
        )
    recent_req.append(now_ts)
    reset_rate_map[normalized] = recent_req

    masked = _mask_destination(channel, normalized)
    raw_code = f"{secrets.randbelow(1_000_000):06d}"
    user = _find_user_by_channel(db, channel, normalized)
    if user is not None:
        prior_rows = db.scalars(
            select(PasswordResetTokenRow).where(
                PasswordResetTokenRow.user_id == user.id,
                PasswordResetTokenRow.used.is_(False),
            )
        ).all()
        for row in prior_rows:
            row.used = True

        token_row = PasswordResetTokenRow(
            id=f"rstotp-{secrets.token_hex(8)}",
            user_id=user.id,
            delivery_channel=channel,
            destination_masked=masked,
            code_hash=_hash_reset_secret(raw_code, settings),
            reset_token_hash=None,
            attempts=0,
            used=False,
            expires_at=now + timedelta(minutes=15),
        )
        db.add(token_row)
        db.commit()
        db.refresh(token_row)

        providers = build_provider_registry(settings)
        providers.mailer.send(
            normalized,
            "FitCheck AI password reset code",
            f"Your FitCheck AI 6-digit password reset code is {raw_code}. Expires in 15 minutes.",
        )
        _set_ephemeral_reset_cookie(
            response, token_row, settings, user, channel=channel, normalized=normalized
        )

    log_safe_event("password_reset_requested", route="/api/v1/auth/password/forgot", outcome="sent")
    return ForgotPasswordResponse(
        sent=True,
        delivery_channel=channel,
        masked_destination=masked,
        code_length=6,
        expires_in_seconds=900,
        dev_preview_code=raw_code if settings.mailer_provider == "mock" else None,
    )


@router.post("/auth/password/verify-code", response_model=VerifyResetCodeResponse)
def verify_reset_code(
    body: VerifyResetCodeRequest,
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),  # noqa: ARG001 - enforces active session & CSRF
) -> VerifyResetCodeResponse:
    channel, normalized = _classify_identifier(body.identifier)
    digits = re.sub(r"\D", "", body.code)
    if channel is None or normalized is None:
        raise AppError(
            code="INVALID_IDENTIFIER",
            message="Enter a valid email address or phone number.",
            field="identifier",
            status_code=422,
        )
    if len(digits) != 6:
        raise AppError(
            code="OTP_INVALID",
            message="Enter the 6-digit verification code.",
            field="code",
            status_code=400,
        )

    settings = _get_settings(request)
    user = _find_user_by_channel(db, channel, normalized)
    token_row: PasswordResetTokenRow | None = None
    if user is not None:
        token_row = db.scalar(
            select(PasswordResetTokenRow)
            .where(
                PasswordResetTokenRow.user_id == user.id,
                PasswordResetTokenRow.used.is_(False),
            )
            .order_by(PasswordResetTokenRow.created_at.desc())
        )
    if token_row is None:
        token_row = _hydrate_ephemeral_reset_row(
            request, db, settings, channel=channel, normalized=normalized
        )
        if token_row is not None and user is None:
            user = db.get(UserRow, token_row.user_id)

    if token_row is None or user is None:
        raise AppError(
            code="OTP_INVALID",
            message="That verification code did not match or expired. Request a fresh code.",
            field="code",
            status_code=400,
        )

    exp = _as_utc(token_row.expires_at)
    if exp is None or exp <= _utcnow():
        token_row.used = True
        db.commit()
        raise AppError(
            code="OTP_EXPIRED",
            message="This verification code has expired. Request a new code.",
            field="code",
            status_code=410,
        )

    if token_row.attempts >= 5:
        token_row.used = True
        db.commit()
        raise AppError(
            code="OTP_EXPIRED",
            message="Too many incorrect code attempts. Request a fresh verification code.",
            field="code",
            status_code=429,
        )

    expected_hash = _hash_reset_secret(digits, settings)
    if not hmac.compare_digest(expected_hash, token_row.code_hash):
        token_row.attempts += 1
        if token_row.attempts >= 5:
            token_row.used = True
        db.commit()
        if user is not None:
            _set_ephemeral_reset_cookie(
                response, token_row, settings, user, channel=channel, normalized=normalized
            )
        raise AppError(
            code="OTP_INVALID",
            message="That verification code did not match. Try again or request a fresh code.",
            field="code",
            status_code=400,
        )

    raw_reset_token = f"rst-{secrets.token_urlsafe(24)}"
    token_row.reset_token_hash = _hash_reset_secret(raw_reset_token, settings)
    db.commit()
    _set_ephemeral_reset_cookie(
        response, token_row, settings, user, channel=channel, normalized=normalized
    )
    remaining_secs = max(60, int((exp - _utcnow()).total_seconds()))
    return VerifyResetCodeResponse(
        verified=True, reset_token=raw_reset_token, expires_in_seconds=remaining_secs
    )


@router.post("/auth/password/reset", response_model=ResetPasswordResponse)
def reset_password(
    body: ResetPasswordRequest,
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),  # noqa: ARG001 - enforces active session & CSRF
) -> ResetPasswordResponse:
    settings = _get_settings(request)
    now = _utcnow()
    token_row: PasswordResetTokenRow | None = None
    user: UserRow | None = None

    if body.reset_token:
        tok_hash = _hash_reset_secret(body.reset_token.strip(), settings)
        token_row = db.scalar(
            select(PasswordResetTokenRow).where(
                PasswordResetTokenRow.reset_token_hash == tok_hash,
                PasswordResetTokenRow.used.is_(False),
            )
        )
        if token_row is None:
            token_row = _hydrate_ephemeral_reset_row(
                request, db, settings, reset_token_hash=tok_hash
            )
        if token_row is not None:
            user = db.get(UserRow, token_row.user_id)
    elif body.identifier and body.code:
        channel, normalized = _classify_identifier(body.identifier)
        digits = re.sub(r"\D", "", body.code)
        if channel and normalized and len(digits) == 6:
            user = _find_user_by_channel(db, channel, normalized)
            if user is not None:
                token_row = db.scalar(
                    select(PasswordResetTokenRow)
                    .where(
                        PasswordResetTokenRow.user_id == user.id,
                        PasswordResetTokenRow.used.is_(False),
                    )
                    .order_by(PasswordResetTokenRow.created_at.desc())
                )
            if token_row is None:
                token_row = _hydrate_ephemeral_reset_row(
                    request, db, settings, channel=channel, normalized=normalized
                )
                if token_row is not None and user is None:
                    user = db.get(UserRow, token_row.user_id)
            if token_row is not None:
                exp_check = _as_utc(token_row.expires_at)
                if exp_check is None or exp_check <= now:
                    token_row.used = True
                    db.commit()
                    raise AppError(
                        code="OTP_EXPIRED",
                        message="This verification code has expired. Request a new code.",
                        field="code",
                        status_code=410,
                    )
                if not hmac.compare_digest(
                    _hash_reset_secret(digits, settings), token_row.code_hash
                ):
                    token_row.attempts += 1
                    if token_row.attempts >= 5:
                        token_row.used = True
                    db.commit()
                    raise AppError(
                        code="OTP_INVALID",
                        message="That verification code did not match.",
                        field="code",
                        status_code=400,
                    )
    else:
        raise AppError(
            code="VALIDATION_ERROR",
            message="Provide a verified reset token or your identifier with the 6-digit code.",
            status_code=422,
        )

    if token_row is None or user is None:
        raise AppError(
            code="RESET_TOKEN_INVALID",
            message="This password reset link or code is invalid or expired. Request a new code.",
            status_code=400,
        )

    exp = _as_utc(token_row.expires_at)
    if exp is None or exp <= now:
        token_row.used = True
        db.commit()
        raise AppError(
            code="OTP_EXPIRED",
            message="Your password reset session expired. Request a fresh code.",
            status_code=410,
        )

    user.password_hash = _hash_password(body.new_password)
    token_row.used = True

    active_sessions = db.scalars(select(SessionRow).where(SessionRow.user_id == user.id)).all()
    for active in active_sessions:
        db.delete(active)
    db.commit()

    _clear_rate_limits_for_user(request, user)
    if _is_ephemeral_runtime(settings):
        response.delete_cookie(key=EPHEMERAL_RESET_COOKIE, path="/api/v1/auth/password")
    log_safe_event("password_reset", route="/api/v1/auth/password/reset", outcome="updated")
    return ResetPasswordResponse(
        reset=True,
        message="Password updated. You can now sign in with your new password.",
    )


@router.post("/auth/password/change", response_model=SessionResponse)
def change_password(
    body: ChangePasswordRequest,
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> SessionResponse:
    user = _require_auth(sess, db)
    settings = _get_settings(request)
    has_pw = _user_has_password(user)

    if has_pw:
        if not body.current_password:
            raise AppError(
                code="VALIDATION_ERROR",
                message="Enter your current password.",
                field="current_password",
                status_code=422,
            )
        if body.new_password == body.current_password:
            raise AppError(
                code="SAME_PASSWORD",
                message="Choose a new password that differs from your current password.",
                field="new_password",
                status_code=422,
            )

        if user.password_hash == "__ephemeral_session_only__":
            raise AppError(
                code="EPHEMERAL_REAUTH_REQUIRED",
                message=(
                    "Could not verify your current password on this temporary serverless instance. "
                    "Use 'Forgot password?' on the sign-in page to set a new password."
                ),
                field="current_password",
                status_code=409,
            )

        if not _verify_password(body.current_password, user.password_hash):
            raise AppError(
                code="INVALID_CREDENTIALS",
                message="Current password did not match.",
                field="current_password",
                status_code=401,
            )

    user.password_hash = _hash_password(body.new_password)
    other_sessions = db.scalars(
        select(SessionRow).where(SessionRow.user_id == user.id, SessionRow.id != sess.id)
    ).all()
    for other in other_sessions:
        db.delete(other)

    new_sess = _create_session_row(db, settings, user_id=user.id, is_guest=False)
    db.delete(sess)
    db.commit()

    _clear_rate_limits_for_user(request, user)
    _set_cookie(response, new_sess.id, settings, is_guest=False, session_row=new_sess, user=user)
    log_safe_event("password_changed", route="/api/v1/auth/password/change", outcome="updated")
    return _session_payload(new_sess, db, settings)


@router.patch("/account", response_model=SessionResponse)
def update_account(
    body: UpdateAccountRequest,
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> SessionResponse:
    user = _require_auth(sess, db)
    settings = _get_settings(request)

    if body.username is not None:
        username = _normalize_username(body.username)
        existing_uname = db.scalar(
            select(UserRow).where(UserRow.username == username, UserRow.id != user.id)
        )
        if existing_uname is not None:
            raise AppError(
                code="USERNAME_TAKEN",
                message="That username is already taken.",
                field="username",
                status_code=409,
            )
        user.username = username

    if body.date_of_birth is not None:
        user.date_of_birth = _validate_dob(body.date_of_birth)

    if body.full_name is not None:
        clean_name = sanitize_text(body.full_name, max_len=100)
        if not clean_name:
            raise AppError(
                code="VALIDATION_ERROR",
                message="Display name cannot be empty.",
                field="full_name",
                status_code=422,
            )
        user.display_name = clean_name

    if body.email is not None:
        raw_email = body.email.strip()
        if raw_email:
            norm_email = _normalize_email(raw_email)
            if norm_email is None:
                raise AppError(
                    code="INVALID_EMAIL",
                    message="Enter a valid email address.",
                    field="email",
                    status_code=422,
                )
            existing_email = db.scalar(
                select(UserRow).where(UserRow.email == norm_email, UserRow.id != user.id)
            )
            if existing_email is not None:
                raise AppError(
                    code="ACCOUNT_EXISTS",
                    message="Another account already uses this email address.",
                    field="email",
                    status_code=409,
                )
            user.email = norm_email

    if body.phone is not None:
        raw_phone = body.phone.strip()
        if raw_phone:
            norm_phone = _normalize_phone(raw_phone)
            if norm_phone is None:
                raise AppError(
                    code="INVALID_PHONE",
                    message="Enter a valid phone number (7–15 digits, optional + country code).",
                    field="phone",
                    status_code=422,
                )
            existing_phone = db.scalar(
                select(UserRow).where(UserRow.phone == norm_phone, UserRow.id != user.id)
            )
            if existing_phone is not None:
                raise AppError(
                    code="ACCOUNT_EXISTS",
                    message="Another account already uses this phone number.",
                    field="phone",
                    status_code=409,
                )
            user.phone = norm_phone

    db.commit()
    db.refresh(user)
    _set_cookie(
        response,
        sess.id,
        settings,
        is_guest=False,
        persistent=True,
        session_row=sess,
        user=user,
    )
    log_safe_event("account_updated", route="/api/v1/account", outcome="updated")
    return _session_payload(sess, db, settings)


def _complete_google_login(
    db: Session,
    sess: SessionRow,
    settings: Settings,
    response: Response,
    *,
    email: str,
    full_name: str | None = None,
    username: str | None = None,
    date_of_birth: str | None = None,
) -> SessionResponse:
    norm_email = _normalize_email(email)
    if norm_email is None:
        raise AppError(
            code="INVALID_EMAIL",
            message="Enter a valid Google email address.",
            field="email",
            status_code=422,
        )

    user = db.scalar(select(UserRow).where(UserRow.email == norm_email))
    if user is None:
        clean_username: str | None = None
        if username and username.strip():
            clean_username = _normalize_username(username)
            if db.scalar(select(UserRow).where(UserRow.username == clean_username)) is not None:
                raise AppError(
                    code="USERNAME_TAKEN",
                    message="That username is already taken.",
                    field="username",
                    status_code=409,
                )
        clean_dob: str | None = None
        if date_of_birth and date_of_birth.strip():
            clean_dob = _validate_dob(date_of_birth)
        clean_name = sanitize_text(full_name or "", max_len=100)
        user = UserRow(
            id=f"usr-{secrets.token_hex(10)}",
            email=norm_email,
            phone=None,
            username=clean_username,
            date_of_birth=clean_dob,
            auth_provider="google",
            password_hash="!oauth:google",
            display_name=clean_name or norm_email.split("@", 1)[0],
        )
        db.add(user)
        db.commit()
    else:
        changed = False
        if full_name and not user.display_name:
            user.display_name = sanitize_text(full_name, max_len=100) or user.display_name
            changed = True
        if changed:
            db.commit()

    if sess.is_guest:
        _migrate_guest_workspace(db, sess.id, user.id)

    new_sess = _create_session_row(db, settings, user_id=user.id, is_guest=False, persistent=True)
    db.delete(sess)
    db.commit()
    _set_cookie(
        response,
        new_sess.id,
        settings,
        is_guest=False,
        persistent=True,
        session_row=new_sess,
        user=user,
    )
    log_safe_event("google_login", route="/api/v1/auth/google", outcome="authenticated")
    return _session_payload(new_sess, db, settings)


def _safe_return_path(raw: str | None, fallback: str = "/signin") -> str:
    if not raw or not raw.startswith("/") or raw.startswith("//"):
        return fallback
    return raw


@router.get("/auth/google/start")
def google_oauth_start(
    request: Request,
    return_to: str = "/signin",
    db: Session = Depends(_get_db),
) -> Response:
    settings = _get_settings(request)
    mode, configured = _google_signin_mode(settings)
    if mode == "disabled":
        raise AppError(
            code="FEATURE_DISABLED",
            message="Google Sign-In is disabled on this server.",
            status_code=403,
        )
    if not configured or not settings.google_client_id:
        raise AppError(
            code="GOOGLE_OAUTH_NOT_CONFIGURED",
            message=(
                "Google OAuth credentials are not configured. "
                "Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET or use demo mode."
            ),
            status_code=501,
        )

    state = secrets.token_urlsafe(24)
    safe_return = _safe_return_path(return_to)
    redirect_uri = _resolve_google_redirect_uri(request, settings)
    params = urlencode(
        {
            "client_id": settings.google_client_id,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": "openid email profile",
            "state": state,
            "prompt": "select_account",
            "access_type": "online",
            "include_granted_scopes": "true",
        }
    )
    resp = RedirectResponse(
        url=f"https://accounts.google.com/o/oauth2/v2/auth?{params}",
        status_code=302,
    )
    _resolve_or_init_session(request, resp, db)
    oauth_ctx = _sign_ephemeral_claims(
        {
            "state": state,
            "return_to": safe_return,
            "redirect_uri": redirect_uri,
            "exp_ts": (_utcnow() + timedelta(minutes=10)).timestamp(),
        },
        settings,
    )
    resp.set_cookie(
        key=GOOGLE_OAUTH_COOKIE,
        value=oauth_ctx,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
        max_age=600,
    )
    return resp


def _google_error_redirect(safe_return: str, reason: str) -> RedirectResponse:
    sep = "&" if "?" in safe_return else "?"
    resp = RedirectResponse(url=f"{safe_return}{sep}google_error={reason}", status_code=302)
    resp.delete_cookie(GOOGLE_OAUTH_COOKIE, path="/")
    return resp


@router.get("/auth/google/callback", name="google_oauth_callback")
def google_oauth_callback(
    request: Request,
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
    db: Session = Depends(_get_db),
) -> Response:
    settings = _get_settings(request)
    raw_ctx = request.cookies.get(GOOGLE_OAUTH_COOKIE)
    claims = _unsign_ephemeral_claims(raw_ctx, settings) if raw_ctx else None
    safe_return = _safe_return_path(
        claims.get("return_to") if isinstance(claims, dict) else None,
        "/signin",
    )

    if error or not code or not state or not claims:
        return _google_error_redirect(safe_return, "cancelled")

    expected_state = claims.get("state")
    exp_ts = claims.get("exp_ts")
    if (
        not isinstance(expected_state, str)
        or not hmac.compare_digest(expected_state, state)
        or not isinstance(exp_ts, (int, float))
        or _utcnow().timestamp() > float(exp_ts)
    ):
        return _google_error_redirect(safe_return, "invalid_state")

    if not settings.google_client_id or not settings.google_client_secret:
        return _google_error_redirect(safe_return, "unconfigured")

    redirect_uri = str(
        claims.get("redirect_uri") or _resolve_google_redirect_uri(request, settings)
    )
    try:
        with httpx.Client(timeout=8.0) as client:
            tok_res = client.post(
                "https://oauth2.googleapis.com/token",
                data={
                    "code": code,
                    "client_id": settings.google_client_id,
                    "client_secret": settings.google_client_secret,
                    "redirect_uri": redirect_uri,
                    "grant_type": "authorization_code",
                },
            )
            tok_res.raise_for_status()
            access_token = tok_res.json().get("access_token")
            if not isinstance(access_token, str) or not access_token:
                raise ValueError("Missing access token")
            user_res = client.get(
                "https://www.googleapis.com/oauth2/v3/userinfo",
                headers={"Authorization": f"Bearer {access_token}"},
            )
            user_res.raise_for_status()
            profile = user_res.json()
    except Exception:
        return _google_error_redirect(safe_return, "exchange_failed")

    email = profile.get("email") if isinstance(profile.get("email"), str) else None
    if not email or profile.get("email_verified") is False:
        return _google_error_redirect(safe_return, "unverified_email")

    full_name = profile.get("name") if isinstance(profile.get("name"), str) else None
    sep = "&" if "?" in safe_return else "?"
    ok_resp = RedirectResponse(url=f"{safe_return}{sep}google=ok", status_code=302)
    sess = _resolve_or_init_session(request, Response(), db)
    _complete_google_login(db, sess, settings, ok_resp, email=email, full_name=full_name)
    ok_resp.delete_cookie(GOOGLE_OAUTH_COOKIE, path="/")
    return ok_resp


@router.post("/auth/google/demo", response_model=SessionResponse)
def google_demo_signin(
    body: GoogleDemoAuthRequest,
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> SessionResponse:
    settings = _get_settings(request)
    mode, _ = _google_signin_mode(settings)
    if mode != "demo":
        raise AppError(
            code="FEATURE_DISABLED",
            message=(
                "Demo Google Sign-In is disabled because live Google OAuth is active "
                "or Google Sign-In is turned off."
            ),
            status_code=403,
        )
    return _complete_google_login(
        db,
        sess,
        settings,
        response,
        email=body.email,
        full_name=body.full_name,
        username=body.username,
        date_of_birth=body.date_of_birth,
    )


# ---------------- Products & Charts ----------------


@router.get("/products/samples", response_model=list[ProductSummary])
def list_sample_products(db: Session = Depends(_get_db)) -> list[ProductSummary]:
    seed_sample_products(db)
    rows = [db.get(ProductRow, "sample-tee-a"), db.get(ProductRow, "sample-tee-b")]
    return [_product_to_summary(r) for r in rows if r is not None]


@router.post("/products/resolve", response_model=ProductSummary)
def resolve_product(
    body: ResolveProductRequest,
    request: Request,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> ProductSummary:
    seed_sample_products(db)
    settings = _get_settings(request)
    lower = body.url.strip().lower()
    if "sample-tee-a" in lower or "crewneck-cotton-tee" in lower:
        row = db.get(ProductRow, "sample-tee-a")
        if row:
            return _product_to_summary(row)
    if "sample-tee-b" in lower or "boxy" in lower:
        row = db.get(ProductRow, "sample-tee-b")
        if row:
            return _product_to_summary(row)

    imported = fetch_permitted_retailer_product(body.url, settings=settings, variant=body.variant)
    now = _utcnow()
    prov_bundle: dict[str, object] = dict(imported.provenance)
    if imported.details:
        prov_bundle["details"] = imported.details

    # Reuse public 7-day cache for ready/unsupported/confirmation public imports
    if imported.chart_status in {"ready", "needs_confirmation", "unsupported"}:
        cached = db.scalar(
            select(ProductRow).where(
                ProductRow.canonical_key == imported.canonical_key,
                ProductRow.owner_user_id.is_(None),
                ProductRow.owner_session_id.is_(None),
            )
        )
        cached_exp = _as_utc(cached.cached_until) if cached else None
        if cached and cached_exp and cached_exp > now and cached.image_url is not None:
            increment_counter(db, "import_cache_hit")
            return _product_to_summary(cached)

        row_id = cached.id if cached else f"prod-{secrets.token_hex(8)}"
        resolved_img_url = (
            f"/api/v1/products/{row_id}/image" if imported.image_bytes_b64 else imported.image_url
        )
        if cached:
            cached.title = imported.title
            cached.brand = imported.brand
            cached.variant = imported.variant
            cached.category = imported.category
            cached.image_url = resolved_img_url
            if imported.image_bytes_b64:
                cached.garment_data_b64 = imported.image_bytes_b64
            cached.chart_status = imported.chart_status
            cached.tryon_supported = imported.tryon_supported
            cached.chart_version += 1
            cached.chart_json = json.dumps(imported.chart) if imported.chart else None
            cached.stock_json = (
                json.dumps(imported.stock_by_size) if imported.stock_by_size else None
            )
            cached.provenance_json = json.dumps(prov_bundle)
            cached.observed_at = imported.observed_at
            cached.cached_until = now + timedelta(days=7)
            db.commit()
            db.refresh(cached)
            return _product_to_summary(cached)

        public_row = ProductRow(
            id=row_id,
            owner_session_id=None,
            owner_user_id=None,
            canonical_key=imported.canonical_key,
            url=imported.url,
            title=imported.title,
            brand=imported.brand,
            variant=imported.variant,
            category=imported.category,
            image_url=resolved_img_url,
            garment_data_b64=imported.image_bytes_b64,
            chart_status=imported.chart_status,
            source_kind="retailer_import",
            tryon_supported=imported.tryon_supported,
            is_sample=imported.is_sample,
            chart_version=1,
            chart_json=json.dumps(imported.chart) if imported.chart else None,
            stock_json=json.dumps(imported.stock_by_size) if imported.stock_by_size else None,
            provenance_json=json.dumps(prov_bundle),
            observed_at=imported.observed_at,
            cached_until=now + timedelta(days=7),
        )
        db.add(public_row)
        increment_counter(db, "import_retailer_hit")
        db.commit()
        db.refresh(public_row)
        return _product_to_summary(public_row)

    # Needs manual chart or screenshot fallback -> isolate strictly in private session/user store
    private_id = f"prod-{secrets.token_hex(8)}"
    private_img_url = (
        f"/api/v1/products/{private_id}/image" if imported.image_bytes_b64 else imported.image_url
    )
    private_row = ProductRow(
        id=private_id,
        owner_session_id=sess.id,
        owner_user_id=sess.user_id if not sess.is_guest else None,
        canonical_key=None,
        url=imported.url,
        title=imported.title,
        brand=imported.brand,
        variant=imported.variant,
        category=imported.category,
        image_url=private_img_url,
        garment_data_b64=imported.image_bytes_b64,
        chart_status=imported.chart_status,
        source_kind="retailer_import",
        tryon_supported=imported.category in TRYON_ELIGIBLE_CATEGORIES,
        is_sample=False,
        chart_version=1,
        chart_json=None,
        stock_json=json.dumps(imported.stock_by_size) if imported.stock_by_size else None,
        provenance_json=json.dumps(prov_bundle),
        observed_at=imported.observed_at,
        cached_until=None,
    )
    db.add(private_row)
    increment_counter(db, "import_fallback")
    db.commit()
    db.refresh(private_row)
    return _product_to_summary(private_row)


@router.post("/products/import-page", response_model=ProductSummary)
def import_product_page(
    body: ImportPageRequest,
    request: Request,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> ProductSummary:
    if (not body.html or not body.html.strip()) and body.extracted is None:
        raise AppError(
            code="INVALID_IMPORT_PAYLOAD",
            message="Paste copied page HTML or send extracted product details from your browser.",
            field="html",
            status_code=422,
        )
    settings = _get_settings(request)
    extracted_dict = body.extracted.model_dump() if body.extracted is not None else None
    imported = import_product_from_page_snapshot(
        body.url,
        settings=settings,
        variant=body.variant,
        html=body.html,
        extracted=extracted_dict,
    )
    prov_bundle: dict[str, object] = dict(imported.provenance)
    if imported.details:
        prov_bundle["details"] = imported.details

    private_id = f"prod-{secrets.token_hex(8)}"
    private_img_url = (
        f"/api/v1/products/{private_id}/image" if imported.image_bytes_b64 else imported.image_url
    )
    private_row = ProductRow(
        id=private_id,
        owner_session_id=sess.id,
        owner_user_id=sess.user_id if not sess.is_guest else None,
        canonical_key=None,
        url=imported.url,
        title=imported.title,
        brand=imported.brand,
        variant=imported.variant,
        category=imported.category,
        image_url=private_img_url,
        garment_data_b64=imported.image_bytes_b64,
        chart_status=imported.chart_status,
        source_kind="retailer_import",
        tryon_supported=imported.tryon_supported,
        is_sample=False,
        chart_version=1,
        chart_json=json.dumps(imported.chart) if imported.chart else None,
        stock_json=json.dumps(imported.stock_by_size) if imported.stock_by_size else None,
        provenance_json=json.dumps(prov_bundle),
        observed_at=imported.observed_at,
        cached_until=None,
    )
    db.add(private_row)
    increment_counter(db, "import_browser_snapshot")
    db.commit()
    db.refresh(private_row)
    return _product_to_summary(private_row)


@router.post("/products/manual", response_model=ProductSummary, status_code=201)
def create_manual_product(
    body: ManualProductRequest,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> ProductSummary:
    unsupported_cat = body.category not in SUPPORTED_CATEGORIES
    product = ProductRow(
        id=f"prod-{secrets.token_hex(8)}",
        owner_session_id=sess.id,
        owner_user_id=sess.user_id if not sess.is_guest else None,
        canonical_key=None,
        url=None,
        title=sanitize_text(body.title, max_len=200),
        brand=sanitize_text(body.brand, max_len=100),
        variant=sanitize_text(body.variant or "Standard", max_len=120),
        category=body.category,
        image_url=None,
        chart_status="unsupported" if unsupported_cat else "needs_chart",
        source_kind="manual",
        tryon_supported=body.category in TRYON_ELIGIBLE_CATEGORIES,
        is_sample=False,
        chart_version=1,
        chart_json=None,
        stock_json=None,
        provenance_json=json.dumps(
            {
                "entry": "user_manual",
                "category_status": (
                    f"{body.category}_extension_reserved"
                    if unsupported_cat
                    else f"{body.category}_supported"
                ),
            }
        ),
        observed_at=_utcnow(),
        cached_until=None,
    )
    db.add(product)
    db.commit()
    db.refresh(product)
    return _product_to_summary(product)


@router.get("/products/{product_id}", response_model=ProductSummary)
def get_product(
    product_id: str,
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
) -> ProductSummary:
    sess = _resolve_or_init_session(request, response, db)
    seed_sample_products(db)
    product = db.get(ProductRow, product_id)
    if product is None:
        raise AppError(code="PRODUCT_NOT_FOUND", message="Product not found.", status_code=404)
    if not _can_access_owned(sess, product.owner_user_id, product.owner_session_id):
        raise AppError(
            code="FORBIDDEN", message="You cannot access another user's product.", status_code=403
        )
    return _product_to_summary(product)


@router.post("/products/{product_id}/chart/scan", response_model=ChartDraftResponse)
async def scan_product_chart(
    product_id: str,
    image: UploadFile = File(...),
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> ChartDraftResponse:
    product = db.get(ProductRow, product_id)
    if product is None:
        raise AppError(code="PRODUCT_NOT_FOUND", message="Product not found.", status_code=404)
    if not _can_access_owned(sess, product.owner_user_id, product.owner_session_id):
        raise AppError(
            code="FORBIDDEN", message="You cannot modify another user's product.", status_code=403
        )
    if product.is_sample:
        raise AppError(
            code="SAMPLE_READ_ONLY",
            message="Sample products have fixed reference charts.",
            status_code=400,
        )

    raw = await image.read()
    validate_and_strip_image(raw, image.content_type, min_width=120, min_height=120)

    draft_data = draft_chart_from_screenshot_filename(image.filename, category=product.category)
    product.chart_status = "needs_confirmation"
    db.commit()
    return ChartDraftResponse(
        product_id=product.id,
        chart_kind=draft_data["chart_kind"],  # type: ignore[arg-type]
        unit=draft_data["unit"],  # type: ignore[arg-type]
        measurement_basis=draft_data["measurement_basis"],  # type: ignore[arg-type]
        confidence=float(draft_data["confidence"]),  # type: ignore[arg-type]
        rows=[ChartRowSchema.model_validate(r) for r in draft_data["rows"]],  # type: ignore[attr-defined]
        warnings=list(draft_data["warnings"]),  # type: ignore[arg-type]
    )


@router.post("/products/{product_id}/image", response_model=ProductSummary)
async def upload_product_image(
    product_id: str,
    image: UploadFile = File(...),
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> ProductSummary:
    product = db.get(ProductRow, product_id)
    if product is None:
        raise AppError(code="PRODUCT_NOT_FOUND", message="Product not found.", status_code=404)
    if not _can_access_owned(sess, product.owner_user_id, product.owner_session_id):
        raise AppError(
            code="FORBIDDEN", message="You cannot modify another user's product.", status_code=403
        )
    if product.is_sample:
        raise AppError(
            code="SAMPLE_READ_ONLY",
            message="Sample products have fixed garment imagery.",
            status_code=400,
        )

    if product.owner_user_id is None and product.owner_session_id is None:
        product.owner_session_id = sess.id
        product.owner_user_id = sess.user_id if not sess.is_guest else None
        product.canonical_key = None
        product.cached_until = None

    raw = await image.read()
    clean_bytes, _, _, _ = validate_and_strip_image(
        raw, image.content_type, min_width=120, min_height=120, target_size=(640, 800)
    )
    product.garment_data_b64 = base64.b64encode(clean_bytes).decode("ascii")
    product.image_url = f"/api/v1/products/{product.id}/image"
    product.tryon_supported = product.category in TRYON_ELIGIBLE_CATEGORIES
    if product.chart_status == "ready" and product.provenance_json:
        try:
            prov_obj = json.loads(product.provenance_json)
            if isinstance(prov_obj, dict) and isinstance(prov_obj.get("details"), dict):
                prov_obj["details"]["fetch_note"] = None
                product.provenance_json = json.dumps(prov_obj)
        except Exception:
            pass
    db.commit()
    db.refresh(product)
    return _product_to_summary(product)


@router.get("/products/{product_id}/image")
def get_product_image(
    product_id: str,
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
) -> Response:
    sess = _resolve_or_init_session(request, response, db)
    product = db.get(ProductRow, product_id)
    if product is None:
        raise AppError(code="PRODUCT_NOT_FOUND", message="Product not found.", status_code=404)
    if not _can_access_owned(sess, product.owner_user_id, product.owner_session_id):
        raise AppError(
            code="FORBIDDEN",
            message="You cannot view another user's product image.",
            status_code=403,
        )
    if not product.garment_data_b64:
        raise AppError(
            code="IMAGE_NOT_FOUND", message="No custom garment image uploaded.", status_code=404
        )
    return Response(
        content=base64.b64decode(product.garment_data_b64),
        media_type="image/jpeg",
        headers={"Cache-Control": "private, max-age=3600"},
    )


@router.put("/products/{product_id}/chart", response_model=ProductSummary)
def confirm_product_chart(
    product_id: str,
    body: ConfirmChartRequest,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> ProductSummary:
    product = db.get(ProductRow, product_id)
    if product is None:
        raise AppError(code="PRODUCT_NOT_FOUND", message="Product not found.", status_code=404)
    if not _can_access_owned(sess, product.owner_user_id, product.owner_session_id):
        raise AppError(
            code="FORBIDDEN", message="You cannot modify another user's product.", status_code=403
        )
    if product.is_sample:
        raise AppError(
            code="SAMPLE_READ_ONLY",
            message="Sample products have fixed reference charts.",
            status_code=400,
        )

    # Fork a shared/imported confirmation into user's private storage so custom charts stay private
    if product.owner_user_id is None and product.owner_session_id is None:
        product.owner_session_id = sess.id
        product.owner_user_id = sess.user_id if not sess.is_guest else None
        product.canonical_key = None
        product.cached_until = None

    existing_notes = []
    if product.chart_json:
        try:
            existing_notes = json.loads(product.chart_json).get("review_notes", [])
        except Exception:
            existing_notes = []

    chart_payload = body.model_dump(exclude={"category"})
    chart_payload["review_notes"] = existing_notes
    if body.category and body.category in SUPPORTED_CATEGORIES:
        product.category = body.category
        product.tryon_supported = product.category in TRYON_ELIGIBLE_CATEGORIES
    product.chart_status = "ready"
    product.source_kind = "screenshot_ocr" if body.source == "screenshot_ocr" else "manual"
    product.chart_version += 1
    product.chart_json = json.dumps(chart_payload)
    if product.provenance_json:
        try:
            prov_obj = json.loads(product.provenance_json)
            if isinstance(prov_obj, dict) and isinstance(prov_obj.get("details"), dict):
                prov_obj["details"]["fetch_note"] = None
                product.provenance_json = json.dumps(prov_obj)
        except Exception:
            pass
    product.observed_at = _utcnow()
    db.commit()
    db.refresh(product)
    return _product_to_summary(product)


# ---------------- Recommendations ----------------


@router.post("/recommendations", response_model=RecommendationResponse)
def create_recommendation(
    body: RecommendationRequest,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> RecommendationResponse:
    seed_sample_products(db)
    product = db.get(ProductRow, body.product_id)
    if product is None:
        raise AppError(code="PRODUCT_NOT_FOUND", message="Product not found.", status_code=404)
    if not _can_access_owned(sess, product.owner_user_id, product.owner_session_id):
        raise AppError(
            code="FORBIDDEN", message="You cannot access another user's product.", status_code=403
        )
    if product.category not in SUPPORTED_CATEGORIES or product.chart_status == "unsupported":
        raise AppError(
            code="UNSUPPORTED_CATEGORY",
            message=f"Category '{product.category}' is not supported yet.",
            field="product_id",
            status_code=422,
        )
    if not product.chart_json or product.chart_status != "ready":
        raise AppError(
            code="CHART_NOT_READY",
            message="Confirm or enter a size chart before computing a recommendation.",
            field="product_id",
            status_code=409,
        )

    known_size: str | None = None
    if body.profile_id:
        user = _require_auth(sess, db)
        profile = db.get(ProfileRow, body.profile_id)
        if profile is None or profile.owner_user_id != user.id:
            raise AppError(
                code="PROFILE_NOT_FOUND",
                message="Saved profile not found.",
                field="profile_id",
                status_code=404,
            )
        for entry in json.loads(profile.brand_sizes_json):
            if entry.get("brand", "").strip().lower() == product.brand.strip().lower():
                known_size = entry.get("size_label")
                break

    chart_data = json.loads(product.chart_json)
    rows = [ChartRowSpec(**r) for r in chart_data["rows"]]
    review_notes = [ReviewNote(**n) for n in chart_data.get("review_notes", [])]
    stock_by_size = json.loads(product.stock_json) if product.stock_json else None

    rec = recommend_size(
        brand=product.brand,
        rows=rows,
        chart_kind=chart_data["chart_kind"],
        chart_unit=chart_data["unit"],
        measurement_basis=chart_data["measurement_basis"],
        measurements=body.measurements,
        measurement_unit=body.unit,
        preference=body.preference,
        category=product.category,
        review_notes=review_notes,
        known_brand_size=known_size,
        stock_by_size=stock_by_size,
    )

    now = _utcnow()
    rec_id = f"rec-{secrets.token_hex(8)}"
    response_obj = RecommendationResponse(
        id=rec_id,
        product_id=product.id,
        product_title=product.title,
        brand=product.brand,
        is_sample=product.is_sample,
        chart_version=product.chart_version,
        status=rec.status,
        best_size=SizeOptionDetail(
            size_label=rec.best_size.size_label,
            chart_range_text=rec.best_size.chart_range_text,
            reason=rec.best_size.reason,
            normalized_cm_range=rec.best_size.normalized_cm_range,
            in_stock=rec.best_size.in_stock,
        )
        if rec.best_size
        else None,
        alternative=SizeOptionDetail(
            size_label=rec.alternative.size_label,
            chart_range_text=rec.alternative.chart_range_text,
            reason=rec.alternative.reason,
            normalized_cm_range=rec.alternative.normalized_cm_range,
            in_stock=rec.alternative.in_stock,
        )
        if rec.alternative
        else None,
        confidence=rec.confidence,
        measurements_used=rec.measurements_used,
        unit=body.unit,
        preference=body.preference,
        chart_evidence=[
            EvidenceItem(
                source_type=e.source_type,
                summary=e.summary,
                count=e.count,
                value=e.value,
                unit=e.unit,
            )
            for e in rec.chart_evidence
        ],
        review_evidence=[
            EvidenceItem(
                source_type=e.source_type,
                summary=e.summary,
                count=e.count,
                value=e.value,
                unit=e.unit,
            )
            for e in rec.review_evidence
        ],
        missing_fields=rec.missing_fields,
        next_action=rec.next_action,
        tryon_eligible=bool(
            rec.status == "recommended"
            and product.category in TRYON_ELIGIBLE_CATEGORIES
            and (
                product.tryon_supported
                or product.source_kind in {"manual", "screenshot_ocr", "retailer_import"}
            )
        ),
        feedback_outcome=None,
        feedback_area=None,
        created_at=now,
    )

    db.add(
        RecommendationRow(
            id=rec_id,
            owner_session_id=sess.id,
            owner_user_id=sess.user_id if not sess.is_guest else None,
            product_id=product.id,
            profile_id=body.profile_id,
            chart_version=product.chart_version,
            chart_snapshot_json=product.chart_json,
            payload_json=response_obj.model_dump_json(),
        )
    )
    increment_counter(db, f"rec_{rec.status}")
    db.commit()
    log_safe_event("recommend_size", route="/api/v1/recommendations", outcome=rec.status)
    return response_obj


@router.get("/recommendations/{rec_id}", response_model=RecommendationResponse)
def get_recommendation(
    rec_id: str,
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
) -> RecommendationResponse:
    sess = _resolve_or_init_session(request, response, db)
    row = db.get(RecommendationRow, rec_id)
    if row is None:
        raise AppError(
            code="RECOMMENDATION_NOT_FOUND", message="Recommendation not found.", status_code=404
        )
    if not _can_access_owned(sess, row.owner_user_id, row.owner_session_id):
        raise AppError(
            code="FORBIDDEN",
            message="You cannot access another user's recommendation.",
            status_code=403,
        )
    payload = RecommendationResponse.model_validate_json(row.payload_json)
    payload.feedback_outcome = row.feedback_outcome  # type: ignore[assignment]
    payload.feedback_area = row.feedback_area
    return payload


# ---------------- Try-on & Style Notes ----------------


def _pose_validator_available(settings: Settings) -> bool:
    if settings.pose_validator_provider == "unavailable":
        return False
    if settings.pose_validator_provider == "mediapipe":
        return importlib.util.find_spec("mediapipe") is not None
    return True


def _tryon_mode_for_settings(settings: Settings) -> tuple[str, str, str | None]:
    if not settings.feature_tryon_enabled or settings.tryon_provider == "unavailable":
        return "unavailable", "Disabled", None
    if settings.tryon_provider == "mock":
        return "demo", "FitCheck Sample Try-On Fixture", None
    if not _pose_validator_available(settings):
        return (
            "unavailable",
            "Pose validation unavailable (personal photo upload paused)",
            "Sizing remains fully available without personal photo uploads.",
        )
    if settings.tryon_provider == "local_composite":
        return (
            "live",
            "FitCheck Studio Preview (Garment & Dress Overlay)",
            (
                "Uploaded photo and garment preview stay temporarily in private storage "
                "for up to 1 hour, are never used for training, and delete immediately on request."
            ),
        )
    if settings.tryon_provider == "fashn":
        return (
            "live",
            "FASHN AI Try-On v1.6",
            (
                "FASHN AI deletes base64 inputs after processing, clears base64 outputs within "
                "60 minutes, and never trains models on inputs or outputs."
            ),
        )
    return (
        "live",
        f"Configured Try-On Provider ({settings.tryon_provider})",
        "External provider configured without model training.",
    )


@router.get("/tryon/capabilities", response_model=TryOnCapabilitiesResponse)
def get_tryon_capabilities(request: Request) -> TryOnCapabilitiesResponse:
    settings = _get_settings(request)
    mode, provider_name, provider_ret = _tryon_mode_for_settings(settings)
    retention = (
        "Demo mode uses sample preview fixtures and does not upload personal photos."
        if mode == "demo"
        else (
            "Live personal photo upload is temporarily disabled because pose validation is "
            "unavailable. The deterministic size engine works normally."
            if mode == "unavailable"
            else (
                "App strips EXIF metadata, deletes uploaded photos on submission, "
                "and deletes stored previews at 1 hour or immediately when deleted."
            )
        )
    )
    return TryOnCapabilitiesResponse(
        mode=mode,  # type: ignore[arg-type]
        provider_name=provider_name,
        consent_version=CONSENT_VERSION,
        retention_summary=retention,
        provider_retention=provider_ret,
        accepted_file_limits=AcceptedFileLimits(
            max_bytes=MAX_PHOTO_BYTES,
            min_width=512,
            min_height=768,
            mime_types=sorted(ALLOWED_PHOTO_MIMES),
        ),
    )


@router.post("/tryon/jobs", response_model=TryOnJobCreateResponse, status_code=202)
async def create_tryon_job(
    request: Request,
    recommendation_id: str = Form(...),
    consent_version: str | None = Form(default=None),
    fixture_id: str | None = Form(default=None),
    demo_override: bool = Form(default=False),
    photo: UploadFile | None = File(default=None),
    garment_photo: UploadFile | None = File(default=None),
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> TryOnJobCreateResponse:
    if not idempotency_key or len(idempotency_key.strip()) < 8:
        raise AppError(
            code="MISSING_IDEMPOTENCY_KEY",
            message="Provide an Idempotency-Key header (at least 8 characters).",
            field="Idempotency-Key",
            status_code=400,
        )
    idem = idempotency_key.strip()

    existing = db.scalar(
        select(TryOnJobRow).where(
            TryOnJobRow.idempotency_key == idem,
            TryOnJobRow.owner_session_id == sess.id,
        )
    )
    if existing is not None:
        return TryOnJobCreateResponse(job_id=existing.id, state=existing.state)  # type: ignore[arg-type]

    rec_row = db.get(RecommendationRow, recommendation_id)
    if rec_row is None or not _can_access_owned(
        sess, rec_row.owner_user_id, rec_row.owner_session_id
    ):
        raise AppError(
            code="RECOMMENDATION_NOT_FOUND",
            message="Recommendation not found for try-on.",
            field="recommendation_id",
            status_code=404,
        )
    rec_payload = RecommendationResponse.model_validate_json(rec_row.payload_json)
    if not rec_payload.tryon_eligible:
        raise AppError(
            code="TRYON_NOT_ELIGIBLE",
            message="This product/recommendation is not eligible for top virtual try-on.",
            field="recommendation_id",
            status_code=422,
        )

    settings = _get_settings(request)
    mode, provider_name, _ = _tryon_mode_for_settings(settings)
    if mode == "unavailable":
        raise AppError(
            code="TRYON_UNAVAILABLE",
            message="Virtual try-on is currently disabled.",
            status_code=503,
        )
    if demo_override and mode == "live":
        # Only honor demo fixtures when explicitly selected by the user; never switch silently.
        mode = "demo"
        provider_name = "FitCheck Sample Try-On Fixture"

    # Enforce per-session hourly try-on quota
    hour_ago = _utcnow() - timedelta(hours=1)
    recent_count = (
        db.scalar(
            select(func.count())
            .select_from(TryOnJobRow)
            .where(
                TryOnJobRow.owner_session_id == sess.id,
                TryOnJobRow.created_at >= hour_ago,
            )
        )
        or 0
    )
    if recent_count >= settings.tryon_hourly_quota:
        raise AppError(
            code="TRYON_QUOTA_EXCEEDED",
            message="Hourly virtual try-on quota reached for this session. Try again later.",
            status_code=429,
        )

    now = _utcnow()
    job_id = f"job-{secrets.token_hex(8)}"
    photo_path: str | None = None
    original_data_b64: str | None = None
    garment_data_uri: str | None = None

    if garment_photo is not None:
        raw_g = await garment_photo.read()
        clean_g, _, _, _ = validate_and_strip_image(
            raw_g, garment_photo.content_type, min_width=100, min_height=100, target_size=(640, 800)
        )
        garment_data_uri = f"data:image/jpeg;base64,{base64.b64encode(clean_g).decode('ascii')}"

    if mode == "live":
        if consent_version != CONSENT_VERSION:
            raise AppError(
                code="CONSENT_REQUIRED",
                message="Confirm photo consent before uploading a personal image.",
                field="consent_version",
                status_code=422,
            )
        if photo is None:
            raise AppError(
                code="PHOTO_REQUIRED",
                message="Upload a front-facing photo (512x768 minimum).",
                field="photo",
                status_code=422,
            )
        raw = await photo.read()
        clean_bytes, _, _, _ = validate_and_strip_image(
            raw, photo.content_type, min_width=512, min_height=768
        )
        pose_result = validate_pose_with_provider(
            provider_name=settings.pose_validator_provider,
            jpeg_bytes=clean_bytes,
            filename=photo.filename,
        )
        if not pose_result.valid:
            raise AppError(
                code=pose_result.reason_code or "POSE_INVALID",
                message=pose_result.message or "Please retake a clear front-facing photo.",
                field="photo",
                status_code=422,
            )

        original_data_b64 = base64.b64encode(clean_bytes).decode("ascii")
        temp_dir = Path(settings.temp_storage_dir)
        try:
            temp_dir.mkdir(parents=True, exist_ok=True)
            temp_file = temp_dir / f"{job_id}.jpg"
            temp_file.write_bytes(clean_bytes)
            photo_path = str(temp_file)
        except Exception:
            photo_path = None

    job = TryOnJobRow(
        id=job_id,
        owner_session_id=sess.id,
        owner_user_id=sess.user_id if not sess.is_guest else None,
        idempotency_key=idem,
        recommendation_id=recommendation_id,
        mode=mode,
        provider_name=provider_name,
        provider_job_id=None,
        state="queued",
        stage="Queued for garment preview",
        attempt_count=0,
        fixture_id=fixture_id,
        garment_image_url=garment_data_uri,
        photo_path=photo_path,
        result_path=None,
        original_data_b64=original_data_b64,
        result_data_b64=None,
        original_url=(
            "/brand/sample-before.svg" if mode == "demo" else f"/api/v1/tryon/originals/{job_id}"
        ),
        result_url=None,
        error_json=None,
        poll_count=0,
        expires_at=now + timedelta(seconds=settings.tryon_retention_seconds),
    )
    db.add(job)
    db.commit()
    log_safe_event("tryon_job_created", route="/api/v1/tryon/jobs", outcome=mode)
    return TryOnJobCreateResponse(job_id=job_id, state="queued")


@router.get("/tryon/jobs/{job_id}", response_model=TryOnJobStatusResponse)
def get_tryon_job(
    job_id: str,
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
) -> TryOnJobStatusResponse:
    sess = _resolve_or_init_session(request, response, db)
    cleanup_expired_records(db)
    job = db.get(TryOnJobRow, job_id)
    if job is None:
        raise AppError(code="JOB_NOT_FOUND", message="Try-on job not found.", status_code=404)
    if not _can_access_owned(sess, job.owner_user_id, job.owner_session_id):
        raise AppError(
            code="FORBIDDEN", message="You cannot access another user's preview.", status_code=403
        )

    if job.state in {"cancelled", "expired"}:
        err_obj = ErrorDetailSchema.model_validate_json(job.error_json) if job.error_json else None
        return TryOnJobStatusResponse(
            job_id=job.id,
            state=job.state,  # type: ignore[arg-type]
            stage=job.stage,
            original_url=None,
            result_url=None,
            expires_at=job.expires_at,
            mode=job.mode,  # type: ignore[arg-type]
            error=err_obj,
        )

    if job.mode == "demo" and job.state in {"queued", "processing"}:
        _advance_demo_job(job, db)
    elif job.mode == "live" and job.state in {"queued", "processing"}:
        settings = _get_settings(request)
        if settings.tryon_provider == "local_composite":
            _advance_local_composite_job(job, db, settings)
        elif not settings.fashn_api_key and job.provider_job_id is None:
            # Never silently fall back from live to demo when provider credentials are missing
            if job.photo_path:
                Path(job.photo_path).unlink(missing_ok=True)
                job.photo_path = None
            job.original_data_b64 = None
            job.original_url = None
            job.state = "failed"
            job.stage = "Live try-on provider credentials missing"
            job.error_json = json.dumps(
                {
                    "code": "TRYON_PROVIDER_UNAVAILABLE",
                    "message": (
                        "Live try-on provider is unavailable. "
                        "Your size recommendation is unaffected."
                    ),
                    "field": None,
                }
            )
            increment_counter(db, "tryon_failed")
            db.commit()

    err_obj = ErrorDetailSchema.model_validate_json(job.error_json) if job.error_json else None
    return TryOnJobStatusResponse(
        job_id=job.id,
        state=job.state,  # type: ignore[arg-type]
        stage=job.stage,
        original_url=job.original_url,
        result_url=job.result_url,
        expires_at=job.expires_at,
        mode=job.mode,  # type: ignore[arg-type]
        error=err_obj,
    )


@router.get("/tryon/originals/{job_id}")
def get_private_tryon_original(
    job_id: str,
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
) -> Response:
    sess = _resolve_or_init_session(request, response, db)
    cleanup_expired_records(db)
    job = db.get(TryOnJobRow, job_id)
    if job is None:
        raise AppError(code="JOB_NOT_FOUND", message="Original image not found.", status_code=404)
    if not _can_access_owned(sess, job.owner_user_id, job.owner_session_id):
        raise AppError(
            code="FORBIDDEN", message="You cannot view another user's photo.", status_code=403
        )
    exp = _as_utc(job.expires_at)
    if job.state in {"cancelled", "expired"} or (exp and exp <= _utcnow()):
        raise AppError(
            code="PREVIEW_EXPIRED",
            message="This uploaded photo has been deleted or expired.",
            status_code=410,
        )
    if job.original_data_b64:
        img_bytes = base64.b64decode(job.original_data_b64)
    elif job.photo_path and Path(job.photo_path).is_file():
        img_bytes = Path(job.photo_path).read_bytes()
    else:
        raise AppError(
            code="PHOTO_NOT_FOUND", message="Original image unavailable.", status_code=404
        )
    return Response(
        content=img_bytes,
        media_type="image/jpeg",
        headers={"Cache-Control": "no-store, private"},
    )


@router.get("/tryon/results/{job_id}")
def get_private_tryon_result(
    job_id: str,
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
) -> Response:
    sess = _resolve_or_init_session(request, response, db)
    cleanup_expired_records(db)
    job = db.get(TryOnJobRow, job_id)
    if job is None:
        raise AppError(code="JOB_NOT_FOUND", message="Preview not found.", status_code=404)
    if not _can_access_owned(sess, job.owner_user_id, job.owner_session_id):
        raise AppError(
            code="FORBIDDEN", message="You cannot view another user's preview.", status_code=403
        )
    exp = _as_utc(job.expires_at)
    if job.state in {"cancelled", "expired"} or (exp and exp <= _utcnow()):
        raise AppError(
            code="PREVIEW_EXPIRED",
            message="This private preview has been deleted or expired.",
            status_code=410,
        )
    if job.result_data_b64:
        img_bytes = base64.b64decode(job.result_data_b64)
    elif job.result_path and Path(job.result_path).is_file():
        img_bytes = Path(job.result_path).read_bytes()
    else:
        raise AppError(
            code="PREVIEW_NOT_READY", message="Preview image not ready.", status_code=404
        )
    return Response(
        content=img_bytes,
        media_type="image/jpeg",
        headers={"Cache-Control": "no-store, private"},
    )


@router.delete("/tryon/jobs/{job_id}")
def delete_tryon_job(
    job_id: str,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> dict[str, str]:
    job = db.get(TryOnJobRow, job_id)
    if job is None:
        raise AppError(code="JOB_NOT_FOUND", message="Try-on job not found.", status_code=404)
    if not _can_access_owned(sess, job.owner_user_id, job.owner_session_id):
        raise AppError(
            code="FORBIDDEN", message="You cannot delete another user's preview.", status_code=403
        )
    if job.photo_path:
        Path(job.photo_path).unlink(missing_ok=True)
        job.photo_path = None
    if job.result_path:
        Path(job.result_path).unlink(missing_ok=True)
        job.result_path = None
    job.original_data_b64 = None
    job.result_data_b64 = None
    job.garment_image_url = None
    job.state = "cancelled"
    job.stage = "Deleted by user"
    job.original_url = None
    job.result_url = None
    increment_counter(db, "tryon_cancelled")
    db.commit()
    return {"state": "cancelled"}


@router.post("/style-feedback", response_model=StyleFeedbackResponse)
def request_style_feedback(
    body: StyleFeedbackRequest,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> StyleFeedbackResponse:
    job = db.get(TryOnJobRow, body.job_id)
    if job is None or not _can_access_owned(sess, job.owner_user_id, job.owner_session_id):
        raise AppError(code="JOB_NOT_FOUND", message="Try-on preview not found.", status_code=404)
    if job.state != "ready":
        raise AppError(
            code="JOB_NOT_READY",
            message="Style feedback is only available after the preview finishes generating.",
            status_code=409,
        )

    rec_row = db.get(RecommendationRow, job.recommendation_id)
    prod = db.get(ProductRow, rec_row.product_id) if rec_row else None
    result = generate_local_style_notes(
        product_title=prod.title if prod else "Evergreen Tee",
        brand=prod.brand if prod else "FitCheck Sample",
        variant=prod.variant if prod else "Evergreen",
        category=prod.category if prod else "tshirt",
        occasion=body.occasion,
    )
    return StyleFeedbackResponse(**result)  # type: ignore[arg-type]


# ---------------- Authenticated Account Tools ----------------


@router.get("/profiles", response_model=list[ProfileResponse])
def list_profiles(
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
) -> list[ProfileResponse]:
    sess = _resolve_or_init_session(request, response, db)
    user = _require_auth(sess, db)
    rows = db.scalars(select(ProfileRow).where(ProfileRow.owner_user_id == user.id)).all()
    return [
        ProfileResponse(
            id=r.id,
            name=r.name,
            unit=r.unit,  # type: ignore[arg-type]
            default_preference=r.default_preference,  # type: ignore[arg-type]
            measurements=json.loads(r.measurements_json),
            brand_sizes=json.loads(r.brand_sizes_json),
            created_at=r.created_at,
        )
        for r in rows
    ]


@router.post("/profiles", response_model=ProfileResponse, status_code=201)
def create_profile(
    body: ProfileCreateRequest,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> ProfileResponse:
    user = _require_auth(sess, db)
    row = ProfileRow(
        id=f"prof-{secrets.token_hex(8)}",
        owner_user_id=user.id,
        name=body.name.strip(),
        unit=body.unit,
        default_preference=body.default_preference,
        measurements_json=json.dumps(body.measurements),
        brand_sizes_json=json.dumps([b.model_dump() for b in body.brand_sizes]),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return ProfileResponse(
        id=row.id,
        name=row.name,
        unit=row.unit,  # type: ignore[arg-type]
        default_preference=row.default_preference,  # type: ignore[arg-type]
        measurements=json.loads(row.measurements_json),
        brand_sizes=json.loads(row.brand_sizes_json),
        created_at=row.created_at,
    )


@router.patch("/profiles/{profile_id}", response_model=ProfileResponse)
def update_profile(
    profile_id: str,
    body: ProfileCreateRequest,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> ProfileResponse:
    user = _require_auth(sess, db)
    row = db.get(ProfileRow, profile_id)
    if row is None or row.owner_user_id != user.id:
        raise AppError(code="PROFILE_NOT_FOUND", message="Profile not found.", status_code=404)
    row.name = body.name.strip()
    row.unit = body.unit
    row.default_preference = body.default_preference
    row.measurements_json = json.dumps(body.measurements)
    row.brand_sizes_json = json.dumps([b.model_dump() for b in body.brand_sizes])
    db.commit()
    db.refresh(row)
    return ProfileResponse(
        id=row.id,
        name=row.name,
        unit=row.unit,  # type: ignore[arg-type]
        default_preference=row.default_preference,  # type: ignore[arg-type]
        measurements=json.loads(row.measurements_json),
        brand_sizes=json.loads(row.brand_sizes_json),
        created_at=row.created_at,
    )


@router.delete("/profiles/{profile_id}")
def delete_profile(
    profile_id: str,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> dict[str, bool]:
    user = _require_auth(sess, db)
    row = db.get(ProfileRow, profile_id)
    if row is None or row.owner_user_id != user.id:
        raise AppError(code="PROFILE_NOT_FOUND", message="Profile not found.", status_code=404)
    db.delete(row)
    db.commit()
    return {"deleted": True}


@router.get("/history", response_model=list[RecommendationResponse])
def get_history(
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
) -> list[RecommendationResponse]:
    sess = _resolve_or_init_session(request, response, db)
    user = _require_auth(sess, db)
    rows = db.scalars(
        select(RecommendationRow)
        .where(RecommendationRow.owner_user_id == user.id)
        .order_by(RecommendationRow.created_at.desc())
    ).all()
    items: list[RecommendationResponse] = []
    for row in rows:
        item = RecommendationResponse.model_validate_json(row.payload_json)
        item.feedback_outcome = row.feedback_outcome  # type: ignore[assignment]
        item.feedback_area = row.feedback_area
        items.append(item)
    return items


@router.get("/wishlist", response_model=list[ProductSummary])
def get_wishlist(
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
) -> list[ProductSummary]:
    sess = _resolve_or_init_session(request, response, db)
    user = _require_auth(sess, db)
    items = db.scalars(
        select(WishlistItemRow).where(WishlistItemRow.owner_user_id == user.id)
    ).all()
    products: list[ProductSummary] = []
    for item in items:
        prod = db.get(ProductRow, item.product_id)
        if prod:
            products.append(_product_to_summary(prod))
    return products


@router.put("/wishlist/{product_id}")
def add_wishlist_item(
    product_id: str,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> dict[str, str | bool]:
    user = _require_auth(sess, db)
    prod = db.get(ProductRow, product_id)
    if prod is None or not _can_access_owned(sess, prod.owner_user_id, prod.owner_session_id):
        raise AppError(code="PRODUCT_NOT_FOUND", message="Product not found.", status_code=404)
    existing = db.scalar(
        select(WishlistItemRow).where(
            WishlistItemRow.owner_user_id == user.id,
            WishlistItemRow.product_id == product_id,
        )
    )
    if existing is None:
        db.add(
            WishlistItemRow(
                id=f"wish-{secrets.token_hex(8)}",
                owner_user_id=user.id,
                product_id=product_id,
            )
        )
        db.commit()
    return {"saved": True, "product_id": product_id}


@router.delete("/wishlist/{product_id}")
def remove_wishlist_item(
    product_id: str,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> dict[str, str | bool]:
    user = _require_auth(sess, db)
    existing = db.scalar(
        select(WishlistItemRow).where(
            WishlistItemRow.owner_user_id == user.id,
            WishlistItemRow.product_id == product_id,
        )
    )
    if existing:
        db.delete(existing)
        db.commit()
    return {"saved": False, "product_id": product_id}


@router.put("/recommendations/{rec_id}/feedback", response_model=RecommendationResponse)
def save_recommendation_feedback(
    rec_id: str,
    body: FeedbackRequest,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> RecommendationResponse:
    user = _require_auth(sess, db)
    row = db.get(RecommendationRow, rec_id)
    if row is None or row.owner_user_id != user.id:
        raise AppError(
            code="RECOMMENDATION_NOT_FOUND", message="Recommendation not found.", status_code=404
        )
    row.feedback_outcome = body.outcome
    row.feedback_area = body.area
    db.commit()
    payload = RecommendationResponse.model_validate_json(row.payload_json)
    payload.feedback_outcome = row.feedback_outcome  # type: ignore[assignment]
    payload.feedback_area = row.feedback_area
    return payload


@router.post(
    "/recommendations/{rec_id}/shares", response_model=ShareSummaryResponse, status_code=201
)
def create_share_link(
    rec_id: str,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> ShareSummaryResponse:
    user = _require_auth(sess, db)
    row = db.get(RecommendationRow, rec_id)
    if row is None or row.owner_user_id != user.id:
        raise AppError(
            code="RECOMMENDATION_NOT_FOUND", message="Recommendation not found.", status_code=404
        )
    rec = RecommendationResponse.model_validate_json(row.payload_json)
    if not rec.best_size:
        raise AppError(
            code="SHARE_UNAVAILABLE",
            message="Only completed size recommendations can be shared.",
            status_code=409,
        )

    token = f"shr-{secrets.token_urlsafe(12)}"
    expires = _utcnow() + timedelta(days=7)
    summary = ShareSummaryResponse(
        token=token,
        expires_at=expires,
        brand=rec.brand,
        product_title=rec.product_title,
        best_size=rec.best_size,
        alternative=rec.alternative,
        confidence=rec.confidence,
        # Allowlist public chart evidence only; exclude measurements, brand memory, photos, identity
        chart_evidence=[
            e
            for e in rec.chart_evidence
            if e.source_type == "product_chart" and "custom" not in e.summary.lower()
        ],
    )
    db.add(
        ShareLinkRow(
            token=token,
            owner_user_id=user.id,
            recommendation_id=rec.id,
            summary_json=summary.model_dump_json(),
            revoked=False,
            expires_at=expires,
        )
    )
    db.commit()
    return summary


@router.delete("/shares/{token}")
def revoke_share_link(
    token: str,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> dict[str, bool]:
    user = _require_auth(sess, db)
    row = db.get(ShareLinkRow, token)
    if row is None or row.owner_user_id != user.id:
        raise AppError(code="SHARE_NOT_FOUND", message="Share link not found.", status_code=404)
    row.revoked = True
    db.commit()
    return {"revoked": True}


@router.get("/public/shares/{token}", response_model=ShareSummaryResponse)
def get_public_share(token: str, db: Session = Depends(_get_db)) -> ShareSummaryResponse:
    row = db.get(ShareLinkRow, token)
    exp = _as_utc(row.expires_at) if row else None
    if row is None or row.revoked or (exp and exp <= _utcnow()):
        raise AppError(
            code="SHARE_NOT_FOUND",
            message="This share link has expired or been revoked.",
            status_code=404,
        )
    return ShareSummaryResponse.model_validate_json(row.summary_json)


@router.get("/privacy/export")
def export_account_data(
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
) -> dict[str, Any]:
    sess = _resolve_or_init_session(request, response, db)
    user = _require_auth(sess, db)
    profiles = db.scalars(select(ProfileRow).where(ProfileRow.owner_user_id == user.id)).all()
    recs = db.scalars(
        select(RecommendationRow).where(RecommendationRow.owner_user_id == user.id)
    ).all()
    wish = db.scalars(select(WishlistItemRow).where(WishlistItemRow.owner_user_id == user.id)).all()
    shares = db.scalars(select(ShareLinkRow).where(ShareLinkRow.owner_user_id == user.id)).all()
    return {
        "exported_at": _utcnow().isoformat(),
        "user": {
            "id": user.id,
            "email": user.email,
            "phone": user.phone,
            "username": user.username,
            "date_of_birth": user.date_of_birth,
            "auth_provider": user.auth_provider,
            "display_name": user.display_name,
        },
        "profiles": [
            {
                "id": p.id,
                "name": p.name,
                "unit": p.unit,
                "default_preference": p.default_preference,
                "measurements": json.loads(p.measurements_json),
                "brand_sizes": json.loads(p.brand_sizes_json),
            }
            for p in profiles
        ],
        "recommendations": [json.loads(r.payload_json) for r in recs],
        "wishlist_product_ids": [w.product_id for w in wish],
        "share_tokens": [s.token for s in shares if not s.revoked],
    }


@router.delete("/account")
def delete_account(
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> dict[str, bool]:
    user = _require_auth(sess, db)
    last_auth = _as_utc(sess.last_auth_at)
    if last_auth is None or (_utcnow() - last_auth) > timedelta(minutes=15):
        raise AppError(
            code="RECENT_AUTH_REQUIRED",
            message="Sign in again before permanently deleting your account.",
            status_code=403,
        )

    jobs = db.scalars(select(TryOnJobRow).where(TryOnJobRow.owner_user_id == user.id)).all()
    for job in jobs:
        if job.photo_path:
            Path(job.photo_path).unlink(missing_ok=True)
        if job.result_path:
            Path(job.result_path).unlink(missing_ok=True)
        db.delete(job)

    reset_rows = db.scalars(
        select(PasswordResetTokenRow).where(PasswordResetTokenRow.user_id == user.id)
    ).all()
    for reset_row in reset_rows:
        db.delete(reset_row)

    db.delete(user)
    db.commit()

    settings = _get_settings(request)
    fresh_guest = _create_session_row(db, settings, user_id=None, is_guest=True)
    _set_cookie(response, fresh_guest.id, settings, is_guest=True, session_row=fresh_guest)
    log_safe_event("account_deleted", route="/api/v1/account", outcome="deleted")
    return {"deleted": True}
