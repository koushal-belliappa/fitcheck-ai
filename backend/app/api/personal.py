import json
import secrets
from datetime import timedelta
from pathlib import Path
from typing import Any

from fastapi import (
    APIRouter,
    Depends,
    Request,
    Response,
)
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.shared import (
    _as_utc,
    _can_access_owned,
    _create_session_row,
    _get_db,
    _get_settings,
    _product_to_summary,
    _require_auth,
    _require_csrf,
    _resolve_or_init_session,
    _set_cookie,
    _utcnow,
)
from app.core.errors import AppError
from app.core.telemetry import log_safe_event
from app.models.v1_models import (
    PasswordResetTokenRow,
    ProductRow,
    ProfileRow,
    RecommendationRow,
    SessionRow,
    ShareLinkRow,
    TryOnJobRow,
    WishlistItemRow,
)
from app.schemas.v1 import (
    FeedbackRequest,
    ProductSummary,
    ProfileCreateRequest,
    ProfileResponse,
    RecommendationResponse,
    ShareSummaryResponse,
)

router = APIRouter()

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
