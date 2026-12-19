import base64
import importlib.util
import json
import secrets
from datetime import timedelta
from pathlib import Path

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
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.shared import (
    CONSENT_VERSION,
    _as_utc,
    _can_access_owned,
    _get_db,
    _get_settings,
    _require_csrf,
    _resolve_or_init_session,
    _utcnow,
)
from app.core.config import Settings
from app.core.errors import AppError
from app.core.telemetry import increment_counter, log_safe_event
from app.models.v1_models import (
    ProductRow,
    RecommendationRow,
    SessionRow,
    TryOnJobRow,
)
from app.providers.pose import (
    ALLOWED_PHOTO_MIMES,
    MAX_PHOTO_BYTES,
    validate_and_strip_image,
    validate_pose_with_provider,
)
from app.providers.tryon import generate_local_style_notes
from app.schemas.v1 import (
    AcceptedFileLimits,
    ErrorDetailSchema,
    RecommendationResponse,
    StyleFeedbackRequest,
    StyleFeedbackResponse,
    TryOnCapabilitiesResponse,
    TryOnJobCreateResponse,
    TryOnJobStatusResponse,
)
from app.workers.tryon_worker import (
    _advance_demo_job,
    _advance_local_composite_job,
    cleanup_expired_records,
)

router = APIRouter()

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
    cleanup_expired_records(db, job_id=job_id)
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
    cleanup_expired_records(db, job_id=job_id)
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
    cleanup_expired_records(db, job_id=job_id)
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
