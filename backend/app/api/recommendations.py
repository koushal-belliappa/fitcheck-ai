import json
import secrets

from fastapi import (
    APIRouter,
    Depends,
    Request,
    Response,
)
from sqlalchemy.orm import Session

from app.api.shared import (
    _can_access_owned,
    _get_db,
    _require_auth,
    _require_csrf,
    _resolve_or_init_session,
    _utcnow,
    seed_sample_products,
)
from app.core.errors import AppError
from app.core.telemetry import increment_counter, log_safe_event
from app.domain.categories import SUPPORTED_CATEGORIES, TRYON_ELIGIBLE_CATEGORIES
from app.domain.fit_engine.engine import (
    ChartRowSpec,
    ReviewNote,
    recommend_size,
)
from app.models.v1_models import (
    ProductRow,
    ProfileRow,
    RecommendationRow,
    SessionRow,
)
from app.schemas.v1 import (
    EvidenceItem,
    RecommendationRequest,
    RecommendationResponse,
    SizeOptionDetail,
)

router = APIRouter()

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
