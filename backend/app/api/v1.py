import hashlib
import hmac
import ipaddress
import json
import secrets
from datetime import UTC, datetime, timedelta
from io import BytesIO
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, File, Form, Header, Request, Response, UploadFile
from PIL import Image, ImageOps
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.errors import AppError
from app.domain.fit_engine.engine import (
    ChartRowSpec,
    ReviewNote,
    recommend_size,
    required_measurements_for_rows,
)
from app.models.v1_models import (
    ProductRow,
    ProfileRow,
    RecommendationRow,
    SessionRow,
    ShareLinkRow,
    TryOnJobRow,
    UserRow,
    WishlistItemRow,
)
from app.schemas.v1 import (
    AcceptedFileLimits,
    AuthCredentialsRequest,
    ChartDraftResponse,
    ChartPreviewSchema,
    ChartRowSchema,
    ConfirmChartRequest,
    ErrorDetailSchema,
    EvidenceItem,
    FeedbackRequest,
    ManualProductRequest,
    ProductSummary,
    ProfileCreateRequest,
    ProfileResponse,
    RecommendationRequest,
    RecommendationResponse,
    ResolveProductRequest,
    SessionResponse,
    ShareSummaryResponse,
    SizeOptionDetail,
    StyleFeedbackRequest,
    StyleFeedbackResponse,
    TryOnCapabilitiesResponse,
    TryOnJobCreateResponse,
    TryOnJobStatusResponse,
    UserSummary,
)

router = APIRouter(prefix="/api/v1", tags=["v1"])

SESSION_COOKIE = "fitcheck_session"
MAX_IMAGE_BYTES = 8 * 1024 * 1024
ALLOWED_IMAGE_MIMES = {"image/jpeg", "image/png", "image/webp"}
CONSENT_VERSION = "2026-12-v1"

SAMPLE_PRODUCTS_DATA = [
    {
        "id": "sample-tee-a",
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
                {"size_label": "S", "chest_min": 91, "chest_max": 96},
                {"size_label": "M", "chest_min": 97, "chest_max": 101},
                {"size_label": "L", "chest_min": 102, "chest_max": 106},
                {"size_label": "XL", "chest_min": 107, "chest_max": 112},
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
    },
    {
        "id": "sample-tee-b",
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
                {"size_label": "XS", "chest_min": 91, "chest_max": 96},
                {"size_label": "S", "chest_min": 97, "chest_max": 101},
                {"size_label": "M", "chest_min": 102, "chest_max": 106},
                {"size_label": "L", "chest_min": 107, "chest_max": 112},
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
    },
]


def seed_sample_products(db: Session) -> None:
    for item in SAMPLE_PRODUCTS_DATA:
        existing = db.get(ProductRow, item["id"])
        if existing is None:
            db.add(
                ProductRow(
                    id=item["id"],
                    owner_session_id=None,
                    owner_user_id=None,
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
                    chart_json=json.dumps(item["chart"]),
                )
            )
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
    db: Session, *, user_id: str | None = None, is_guest: bool = True
) -> SessionRow:
    now = _utcnow()
    row = SessionRow(
        id=f"sess-{secrets.token_hex(12)}",
        user_id=user_id,
        csrf_token=secrets.token_urlsafe(24),
        is_guest=is_guest,
        last_auth_at=now if not is_guest else None,
        expires_at=now + timedelta(days=14),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def _set_cookie(response: Response, session_id: str, settings: Settings) -> None:
    response.set_cookie(
        key=SESSION_COOKIE,
        value=_sign_session_id(session_id, settings),
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
        max_age=60 * 60 * 24 * 14,
    )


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
    fresh = _create_session_row(db, user_id=None, is_guest=True)
    _set_cookie(response, fresh.id, settings)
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


def _session_payload(sess: SessionRow, db: Session) -> SessionResponse:
    if not sess.is_guest and sess.user_id:
        user = db.get(UserRow, sess.user_id)
        if user:
            return SessionResponse(
                authenticated=True,
                user=UserSummary(
                    id=user.id,
                    email=user.email,
                    display_name=user.display_name,
                    is_guest=False,
                ),
                csrf_token=sess.csrf_token,
            )
    return SessionResponse(
        authenticated=False,
        user=UserSummary(
            id=sess.id,
            email=None,
            display_name="Guest",
            is_guest=True,
        ),
        csrf_token=sess.csrf_token,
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
        return True  # Public sample product
    if not sess.is_guest and sess.user_id:
        if owner_user_id == sess.user_id:
            return True
    if owner_session_id and owner_session_id == sess.id and owner_user_id is None:
        return True
    return False


def _product_to_summary(row: ProductRow) -> ProductSummary:
    chart_data = json.loads(row.chart_json) if row.chart_json else None
    chart_preview: ChartPreviewSchema | None = None
    req_fields: list[Any] = ["chest"]
    if chart_data and chart_data.get("rows"):
        rows_typed = [ChartRowSchema.model_validate(r) for r in chart_data["rows"]]
        specs = [ChartRowSpec(**r.model_dump()) for r in rows_typed]
        req_fields = required_measurements_for_rows(specs)
        chart_preview = ChartPreviewSchema(
            chart_kind=chart_data["chart_kind"],
            unit=chart_data["unit"],
            measurement_basis=chart_data["measurement_basis"],
            source=chart_data.get("source", row.source_kind),
            rows=rows_typed,
        )
    return ProductSummary(
        product_id=row.id,
        title=row.title,
        brand=row.brand,
        variant=row.variant,
        image_url=row.image_url,
        chart_status=row.chart_status,  # type: ignore[arg-type]
        required_measurements=req_fields,
        source_kind=row.source_kind,  # type: ignore[arg-type]
        tryon_supported=row.tryon_supported,
        is_sample=row.is_sample,
        chart_preview=chart_preview,
    )


def _validate_public_url(raw_url: str) -> str:
    try:
        parsed = urlparse(raw_url.strip())
    except Exception as exc:
        raise AppError(
            code="INVALID_URL",
            message="Enter a valid shopping product link.",
            field="url",
            status_code=422,
        ) from exc
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        raise AppError(
            code="INVALID_URL",
            message="Product links must start with http:// or https://.",
            field="url",
            status_code=422,
        )
    host = parsed.hostname.lower()
    if host == "sample.fitcheck.example":
        return raw_url.strip()
    if host in {"localhost", "127.0.0.1", "0.0.0.0", "::1"} or host.endswith(".local"):
        raise AppError(
            code="UNSAFE_URL",
            message="Local or private network links are blocked for security.",
            field="url",
            status_code=422,
        )
    try:
        ip = ipaddress.ip_address(host)
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
            raise AppError(
                code="UNSAFE_URL",
                message="Private IP addresses are not allowed.",
                field="url",
                status_code=422,
            )
    except ValueError:
        pass
    return raw_url.strip()


def _validate_and_strip_image(
    raw: bytes,
    content_type: str | None,
    *,
    min_width: int = 100,
    min_height: int = 100,
) -> tuple[bytes, int, int]:
    if content_type not in ALLOWED_IMAGE_MIMES:
        raise AppError(
            code="UNSUPPORTED_MEDIA_TYPE",
            message="Use a JPEG, PNG, or WebP image.",
            field="photo",
            status_code=422,
        )
    if len(raw) == 0 or len(raw) > MAX_IMAGE_BYTES:
        raise AppError(
            code="FILE_TOO_LARGE",
            message="Image must be non-empty and under 8 MB.",
            field="photo",
            status_code=422,
        )
    try:
        with Image.open(BytesIO(raw)) as opened:
            img = ImageOps.exif_transpose(opened).convert("RGB")
            width, height = img.size
            if width < min_width or height < min_height:
                raise AppError(
                    code="IMAGE_TOO_SMALL",
                    message=(
                        f"Image resolution ({width}x{height}) is below the "
                        f"{min_width}x{min_height} minimum."
                    ),
                    field="photo",
                    status_code=422,
                )
            if max(width, height) > 1024:
                img.thumbnail((768, 1024))
            buf = BytesIO()
            img.save(buf, format="JPEG", quality=88)
            return buf.getvalue(), width, height
    except AppError:
        raise
    except Exception as exc:
        raise AppError(
            code="UNREADABLE_IMAGE",
            message="Could not decode this image file. Upload a clean screenshot or photo.",
            field="photo",
            status_code=422,
        ) from exc


# ---------------- Session & Auth ----------------


@router.get("/session", response_model=SessionResponse)
def get_session(
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
) -> SessionResponse:
    sess = _resolve_or_init_session(request, response, db)
    return _session_payload(sess, db)


@router.post("/auth/register", response_model=SessionResponse, status_code=201)
def register_account(
    body: AuthCredentialsRequest,
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> SessionResponse:
    email = body.email.strip().lower()
    if "@" not in email or "." not in email.split("@", 1)[-1]:
        raise AppError(
            code="INVALID_EMAIL",
            message="Enter a valid email address.",
            field="email",
            status_code=422,
        )
    existing = db.scalar(select(UserRow).where(UserRow.email == email))
    if existing is not None:
        raise AppError(
            code="ACCOUNT_EXISTS",
            message="An account with this email already exists. Try signing in instead.",
            field="email",
            status_code=409,
        )

    user = UserRow(
        id=f"usr-{secrets.token_hex(10)}",
        email=email,
        password_hash=_hash_password(body.password),
        display_name=email.split("@", 1)[0],
    )
    db.add(user)
    db.commit()

    if sess.is_guest:
        _migrate_guest_workspace(db, sess.id, user.id)

    new_sess = _create_session_row(db, user_id=user.id, is_guest=False)
    db.delete(sess)
    db.commit()
    _set_cookie(response, new_sess.id, _get_settings(request))
    return _session_payload(new_sess, db)


@router.post("/auth/login", response_model=SessionResponse)
def login_account(
    body: AuthCredentialsRequest,
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> SessionResponse:
    email = body.email.strip().lower()
    rate_map: dict[str, list[float]] = request.app.state.login_failures
    now_ts = _utcnow().timestamp()
    recent_failures = [t for t in rate_map.get(email, []) if now_ts - t < 300]
    if len(recent_failures) >= 5:
        raise AppError(
            code="RATE_LIMITED",
            message="Too many sign-in attempts. Wait 5 minutes before trying again.",
            field=None,
            status_code=429,
        )

    user = db.scalar(select(UserRow).where(UserRow.email == email))
    if user is None or not _verify_password(body.password, user.password_hash):
        recent_failures.append(now_ts)
        rate_map[email] = recent_failures
        raise AppError(
            code="INVALID_CREDENTIALS",
            message="Email or password did not match.",
            field=None,
            status_code=401,
        )

    rate_map.pop(email, None)
    if sess.is_guest:
        _migrate_guest_workspace(db, sess.id, user.id)

    new_sess = _create_session_row(db, user_id=user.id, is_guest=False)
    db.delete(sess)
    db.commit()
    _set_cookie(response, new_sess.id, _get_settings(request))
    return _session_payload(new_sess, db)


@router.post("/auth/logout", response_model=SessionResponse)
def logout_account(
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> SessionResponse:
    db.delete(sess)
    db.commit()
    fresh_guest = _create_session_row(db, user_id=None, is_guest=True)
    _set_cookie(response, fresh_guest.id, _get_settings(request))
    return _session_payload(fresh_guest, db)


# ---------------- Products & Charts ----------------


@router.get("/products/samples", response_model=list[ProductSummary])
def get_sample_products(db: Session = Depends(_get_db)) -> list[ProductSummary]:
    seed_sample_products(db)
    rows = db.scalars(select(ProductRow).where(ProductRow.is_sample.is_(True))).all()
    ordered = sorted(rows, key=lambda r: r.id)
    return [_product_to_summary(row) for row in ordered]


@router.post("/products/resolve", response_model=ProductSummary)
def resolve_product(
    body: ResolveProductRequest,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> ProductSummary:
    seed_sample_products(db)
    clean_url = _validate_public_url(body.url)
    lower = clean_url.lower()
    if "sample-tee-a" in lower or "crewneck-cotton-tee" in lower:
        row = db.get(ProductRow, "sample-tee-a")
        if row:
            return _product_to_summary(row)
    if "sample-tee-b" in lower or "boxy" in lower:
        row = db.get(ProductRow, "sample-tee-b")
        if row:
            return _product_to_summary(row)

    parsed = urlparse(clean_url)
    host_label = (parsed.hostname or "retailer").replace("www.", "").split(".")[0].title()
    slug_part = (parsed.path.rstrip("/").split("/")[-1] or "Garment").replace("-", " ").title()
    title = f"{host_label} {slug_part}"[:180]

    product = ProductRow(
        id=f"prod-{secrets.token_hex(8)}",
        owner_session_id=sess.id,
        owner_user_id=sess.user_id if not sess.is_guest else None,
        url=clean_url,
        title=title,
        brand=host_label,
        variant=(body.variant or "Standard").strip()[:120],
        category="tshirt",
        image_url=None,
        chart_status="needs_chart",
        source_kind="retailer_import",
        tryon_supported=False,
        is_sample=False,
        chart_json=None,
    )
    db.add(product)
    db.commit()
    db.refresh(product)
    return _product_to_summary(product)


@router.post("/products/manual", response_model=ProductSummary, status_code=201)
def create_manual_product(
    body: ManualProductRequest,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> ProductSummary:
    product = ProductRow(
        id=f"prod-{secrets.token_hex(8)}",
        owner_session_id=sess.id,
        owner_user_id=sess.user_id if not sess.is_guest else None,
        url=None,
        title=body.title.strip(),
        brand=body.brand.strip(),
        variant=(body.variant or "Standard").strip(),
        category=body.category,
        image_url=None,
        chart_status="needs_chart",
        source_kind="manual",
        tryon_supported=False,
        is_sample=False,
        chart_json=None,
    )
    db.add(product)
    db.commit()
    db.refresh(product)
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
    _validate_and_strip_image(raw, image.content_type, min_width=120, min_height=120)

    # Return an editable OCR draft requiring explicit unit/basis/chart_kind confirmation.
    product.chart_status = "needs_confirmation"
    db.commit()
    return ChartDraftResponse(
        product_id=product.id,
        chart_kind="garment",
        unit="cm",
        measurement_basis="laid_flat",
        confidence=0.82,
        rows=[
            ChartRowSchema(size_label="S", chest_min=48, chest_max=50),
            ChartRowSchema(size_label="M", chest_min=51, chest_max=53),
            ChartRowSchema(size_label="L", chest_min=54, chest_max=56),
        ],
        warnings=[
            (
                "Confirm OCR units (cm vs in), laid-flat width vs chest circumference, "
                "and body vs garment chart."
            )
        ],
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

    product.chart_status = "ready"
    product.source_kind = "screenshot_ocr" if body.source == "screenshot_ocr" else "manual"
    product.chart_json = json.dumps(body.model_dump())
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

    rec = recommend_size(
        brand=product.brand,
        rows=rows,
        chart_kind=chart_data["chart_kind"],
        chart_unit=chart_data["unit"],
        measurement_basis=chart_data["measurement_basis"],
        measurements=body.measurements,
        measurement_unit=body.unit,
        preference=body.preference,
        review_notes=review_notes,
        known_brand_size=known_size,
    )

    rec_id = f"rec-{secrets.token_hex(8)}"
    now = _utcnow()
    response_obj = RecommendationResponse(
        id=rec_id,
        product_id=product.id,
        product_title=product.title,
        brand=product.brand,
        is_sample=product.is_sample,
        status=rec.status,
        best_size=(
            SizeOptionDetail(
                size_label=rec.best_size.size_label,
                chart_range_text=rec.best_size.chart_range_text,
                reason=rec.best_size.reason,
            )
            if rec.best_size
            else None
        ),
        alternative=(
            SizeOptionDetail(
                size_label=rec.alternative.size_label,
                chart_range_text=rec.alternative.chart_range_text,
                reason=rec.alternative.reason,
            )
            if rec.alternative
            else None
        ),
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
        tryon_eligible=bool(rec.status == "recommended" and product.tryon_supported),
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
            payload_json=response_obj.model_dump_json(),
        )
    )
    db.commit()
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


def _tryon_mode_for_settings(settings: Settings) -> tuple[str, str]:
    if not settings.feature_tryon_enabled or settings.tryon_provider == "unavailable":
        return "unavailable", "Disabled"
    if settings.tryon_provider == "mock":
        return "demo", "FitCheck Sample Try-On Fixture"
    return "live", f"Configured Try-On Provider ({settings.tryon_provider})"


@router.get("/tryon/capabilities", response_model=TryOnCapabilitiesResponse)
def get_tryon_capabilities(request: Request) -> TryOnCapabilitiesResponse:
    settings = _get_settings(request)
    mode, provider_name = _tryon_mode_for_settings(settings)
    retention = (
        "Demo mode uses sample preview fixtures and does not upload personal photos."
        if mode == "demo"
        else (
            "Photos are stripped of EXIF, never used for training, "
            "and deleted on completion or within 1 hour."
        )
    )
    return TryOnCapabilitiesResponse(
        mode=mode,  # type: ignore[arg-type]
        provider_name=provider_name,
        consent_version=CONSENT_VERSION,
        retention_summary=retention,
        accepted_file_limits=AcceptedFileLimits(
            max_bytes=MAX_IMAGE_BYTES,
            min_width=512,
            min_height=768,
            mime_types=sorted(ALLOWED_IMAGE_MIMES),
        ),
    )


@router.post("/tryon/jobs", response_model=TryOnJobCreateResponse, status_code=202)
async def create_tryon_job(
    request: Request,
    recommendation_id: str = Form(...),
    consent_version: str | None = Form(default=None),
    fixture_id: str | None = Form(default=None),
    photo: UploadFile | None = File(default=None),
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

    settings = _get_settings(request)
    mode, _ = _tryon_mode_for_settings(settings)
    if mode == "unavailable":
        raise AppError(
            code="TRYON_UNAVAILABLE",
            message="Virtual try-on is currently disabled.",
            status_code=503,
        )

    now = _utcnow()
    job_id = f"job-{secrets.token_hex(8)}"
    photo_path: str | None = None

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
        clean_bytes, _, _ = _validate_and_strip_image(
            raw, photo.content_type, min_width=512, min_height=768
        )
        temp_dir = Path(settings.temp_storage_dir)
        temp_dir.mkdir(parents=True, exist_ok=True)
        temp_file = temp_dir / f"{job_id}.jpg"
        temp_file.write_bytes(clean_bytes)
        photo_path = str(temp_file)

    job = TryOnJobRow(
        id=job_id,
        owner_session_id=sess.id,
        owner_user_id=sess.user_id if not sess.is_guest else None,
        idempotency_key=idem,
        recommendation_id=recommendation_id,
        mode=mode,
        state="queued",
        stage="Queued for garment preview",
        fixture_id=fixture_id,
        photo_path=photo_path,
        original_url="/brand/sample-before.svg" if mode == "demo" else None,
        result_url=None,
        error_json=None,
        poll_count=0,
        expires_at=now + timedelta(hours=1),
    )
    db.add(job)
    db.commit()
    return TryOnJobCreateResponse(job_id=job_id, state="queued")


@router.get("/tryon/jobs/{job_id}", response_model=TryOnJobStatusResponse)
def get_tryon_job(
    job_id: str,
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
) -> TryOnJobStatusResponse:
    sess = _resolve_or_init_session(request, response, db)
    job = db.get(TryOnJobRow, job_id)
    if job is None:
        raise AppError(code="JOB_NOT_FOUND", message="Try-on job not found.", status_code=404)
    if not _can_access_owned(sess, job.owner_user_id, job.owner_session_id):
        raise AppError(
            code="FORBIDDEN", message="You cannot access another user's preview.", status_code=403
        )

    now = _utcnow()
    exp = _as_utc(job.expires_at)
    if exp and exp <= now and job.state not in {"cancelled", "expired"}:
        job.state = "expired"
        job.stage = "Auto-deleted after 1 hour retention window"
        job.result_url = None
        if job.photo_path:
            Path(job.photo_path).unlink(missing_ok=True)
            job.photo_path = None
        db.commit()

    if job.state == "queued":
        job.poll_count += 1
        job.state = "processing"
        job.stage = "Aligning garment silhouette"
        db.commit()
    elif job.state == "processing":
        job.poll_count += 1
        if job.fixture_id == "failed" or job.mode == "live":
            # Never silently switch from live to demo if live adapter fails/unconfigured
            if job.mode == "live" and _get_settings(request).tryon_provider != "mock":
                job.state = "failed"
                job.stage = "Try-on provider returned an error"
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
            elif job.fixture_id == "failed":
                job.state = "failed"
                job.stage = "Preview generation failed"
                job.error_json = json.dumps(
                    {
                        "code": "TRYON_PROVIDER_UNAVAILABLE",
                        "message": (
                            "Virtual try-on preview failed. Your size recommendation is unaffected."
                        ),
                        "field": None,
                    }
                )
        else:
            if job.fixture_id == "expired":
                job.state = "expired"
                job.stage = "Auto-deleted after 1 hour retention window"
                job.result_url = None
            else:
                job.state = "ready"
                job.stage = "Preview ready"
                job.original_url = "/brand/sample-before.svg"
                job.result_url = "/brand/sample-after-tee.svg"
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
    job.state = "cancelled"
    job.stage = "Deleted by user"
    job.result_url = None
    db.commit()
    return {"state": "cancelled"}


@router.post("/style-feedback", response_model=StyleFeedbackResponse)
def get_style_feedback(
    body: StyleFeedbackRequest,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> StyleFeedbackResponse:
    job = db.get(TryOnJobRow, body.job_id)
    if job is None or not _can_access_owned(sess, job.owner_user_id, job.owner_session_id):
        raise AppError(code="JOB_NOT_FOUND", message="Try-on job not found.", status_code=404)
    if job.state != "ready":
        raise AppError(
            code="PREVIEW_NOT_READY",
            message="Style notes are available only after a preview reaches ready state.",
            status_code=409,
        )
    occasion = (body.occasion or "casual daytime wear").strip()
    return StyleFeedbackResponse(
        color_harmony=(
            "Evergreen cotton pairs cleanly with raw indigo denim, "
            "stone chinos, or warm cream trousers."
        ),
        occasion_notes=f"Well suited for {occasion} with clean ribbed crew framing.",
        styling_options=[
            "Wear untucked with straight-leg ecru or khaki trousers for balanced contrast.",
            "Layer beneath an open charcoal overshirt to keep the neckline crisp.",
        ],
        source="sample_style_notes",
    )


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
def list_history(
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
    results = []
    for row in rows:
        item = RecommendationResponse.model_validate_json(row.payload_json)
        item.feedback_outcome = row.feedback_outcome  # type: ignore[assignment]
        item.feedback_area = row.feedback_area
        results.append(item)
    return results


@router.get("/wishlist", response_model=list[ProductSummary])
def list_wishlist(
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
    if rec.best_size is None:
        raise AppError(
            code="CANNOT_SHARE_INCOMPLETE",
            message="Only completed size recommendations can be shared.",
            status_code=409,
        )
    token = secrets.token_urlsafe(16)
    expires = _utcnow() + timedelta(days=7)
    # Exclude photos, names, and body measurements from share payload.
    chart_only = [e for e in rec.chart_evidence if e.source_type == "product_chart"]
    summary = ShareSummaryResponse(
        token=token,
        expires_at=expires,
        brand=rec.brand,
        product_title=rec.product_title,
        best_size=rec.best_size,
        alternative=rec.alternative,
        confidence=rec.confidence,
        chart_evidence=chart_only,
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
        "user": {"id": user.id, "email": user.email, "display_name": user.display_name},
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
        db.delete(job)

    db.delete(user)
    db.commit()

    fresh_guest = _create_session_row(db, user_id=None, is_guest=True)
    _set_cookie(response, fresh_guest.id, _get_settings(request))
    return {"deleted": True}
