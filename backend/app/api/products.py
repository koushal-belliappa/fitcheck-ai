import base64
import json
import secrets
from datetime import timedelta

from fastapi import (
    APIRouter,
    Depends,
    File,
    Request,
    Response,
    UploadFile,
)
from sqlalchemy import select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from app.api.shared import (
    _as_utc,
    _can_access_owned,
    _get_db,
    _get_settings,
    _product_to_summary,
    _require_csrf,
    _resolve_or_init_session,
    _utcnow,
    seed_sample_products,
)
from app.core.errors import AppError
from app.core.telemetry import increment_counter
from app.domain.categories import SUPPORTED_CATEGORIES, TRYON_ELIGIBLE_CATEGORIES
from app.models.v1_models import (
    ProductRow,
    SessionRow,
)
from app.providers.extractors import scan_chart
from app.providers.pose import (
    validate_and_strip_image,
)
from app.providers.retailer import (
    fetch_permitted_retailer_product,
    import_product_from_page_snapshot,
    sanitize_text,
)
from app.schemas.v1 import (
    ChartDraftResponse,
    ChartRowSchema,
    ConfirmChartRequest,
    ImportPageRequest,
    ManualProductRequest,
    ProductSummary,
    ResolveProductRequest,
)

router = APIRouter()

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
    sample_url = body.url.strip().lower().rstrip("/")
    for sample_id in ("sample-tee-a", "sample-tee-b"):
        if sample_url == f"https://sample.fitcheck.example/items/{sample_id}":
            row = db.get(ProductRow, sample_id)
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
        if (
            cached
            and cached_exp
            and cached_exp > now
            and cached.image_url
            and not imported.image_url
            and not imported.image_bytes_b64
        ):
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
    clean, _, _, _ = validate_and_strip_image(
        raw, image.content_type, min_width=120, min_height=120
    )
    chart = await run_in_threadpool(scan_chart, clean, product.category)
    draft = ChartDraftResponse(
        product_id=product.id,
        chart_kind=chart.chart_kind,
        unit=chart.unit,
        measurement_basis=chart.measurement_basis,
        confidence=chart.confidence,
        rows=[ChartRowSchema.model_validate(row) for row in chart.rows],
        warnings=["Check every measurement, unit and fit basis before confirming this OCR draft."],
    )
    product.chart_status = "needs_confirmation"
    db.commit()
    return draft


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
