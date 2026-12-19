import base64
import hashlib
import hmac
import json
import os
import re
import secrets
from datetime import UTC, date, datetime, timedelta
from typing import Any, Literal

from fastapi import (
    Depends,
    Header,
    Request,
    Response,
)
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.errors import AppError
from app.domain.fit_engine.engine import (
    ChartRowSpec,
    default_fields_for_category,
    required_measurements_for_rows,
)
from app.models.v1_models import (
    ProductRow,
    RecommendationRow,
    SessionRow,
    TryOnJobRow,
    UserRow,
)
from app.schemas.v1 import (
    ChartPreviewSchema,
    ChartRowSchema,
    ProductDetailsSchema,
    ProductSummary,
    SessionResponse,
    UserSummary,
)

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
) -> tuple[Literal["oauth", "unconfigured", "disabled"], bool]:
    if settings is None or not settings.feature_google_signin:
        return "disabled", False
    configured = bool(settings.google_client_id and settings.google_client_secret)
    if configured:
        return "oauth", True
    return "unconfigured", False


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
                    picture_url=user.picture_url,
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
                attributes=raw_details.get("attributes", {}),
                colour_images=raw_details.get("colour_images", {}),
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
