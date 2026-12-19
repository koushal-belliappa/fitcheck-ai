"""Durable database-backed background worker for try-on jobs and photo retention cleanup.

Run locally on Windows PowerShell via:
    python -m app.workers.tryon_worker
"""

import base64
import json
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.telemetry import increment_counter, log_safe_event
from app.models.base import build_engine, build_session_factory, initialize_schema
from app.models.v1_models import ProductRow, RecommendationRow, SessionRow, TryOnJobRow
from app.providers.tryon import FashnTryOnAdapter, LocalCompositeTryOnAdapter

DEFAULT_GARMENT_FALLBACK_SVG = (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 280">'
    '<rect width="240" height="280" fill="#F5F1E8"/>'
    '<path d="M88 44 L36 74 L56 116 L80 104 L80 232 L160 232 L160 104 L184 116 '
    'L204 74 L152 44 Q120 64 88 44 Z" fill="#123D32"/>'
    "</svg>"
)


def cleanup_expired_records(db: Session, *, job_id: str | None = None) -> int:
    """Reclaim one bounded batch per poll without loading active image blobs."""
    now = datetime.now(UTC)
    cleaned = 0
    query = select(TryOnJobRow)
    if job_id is not None:
        query = query.where(TryOnJobRow.id == job_id)
    jobs = db.scalars(
        query.where(
            TryOnJobRow.expires_at <= now,
            or_(
                TryOnJobRow.state.not_in(("expired", "cancelled")),
                TryOnJobRow.photo_path.is_not(None),
                TryOnJobRow.result_path.is_not(None),
                TryOnJobRow.original_data_b64.is_not(None),
                TryOnJobRow.result_data_b64.is_not(None),
            ),
        )
        .order_by(TryOnJobRow.expires_at)
        .limit(50)
    )
    for job in jobs:
        if job.photo_path:
            Path(job.photo_path).unlink(missing_ok=True)
            job.photo_path = None
        if job.result_path:
            Path(job.result_path).unlink(missing_ok=True)
            job.result_path = None
        job.original_data_b64 = None
        job.result_data_b64 = None
        job.garment_image_url = None
        job.result_url = None
        job.original_url = None
        if job.state != "cancelled":
            job.state = "expired"
            job.stage = "Auto-deleted after retention window"
            increment_counter(db, "tryon_expired")
        cleaned += 1

    if job_id is not None:
        if cleaned:
            db.commit()
        return cleaned

    sessions = db.scalars(
        select(SessionRow)
        .where(SessionRow.is_guest.is_(True), SessionRow.expires_at <= now)
        .order_by(SessionRow.expires_at)
        .limit(250)
    )
    for sess in sessions:
        db.delete(sess)
        cleaned += 1
    if cleaned:
        db.commit()
    return cleaned


def _advance_demo_job(job: TryOnJobRow, db: Session) -> None:
    if job.state == "queued":
        job.poll_count += 1
        job.state = "processing"
        job.stage = "Aligning garment silhouette"
        db.commit()
        return

    if job.state == "processing":
        job.poll_count += 1
        if job.fixture_id == "failed":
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
            increment_counter(db, "tryon_failed")
        elif job.fixture_id == "expired":
            job.state = "expired"
            job.stage = "Auto-deleted after 1 hour retention window"
            job.result_url = None
            increment_counter(db, "tryon_expired")
        else:
            job.state = "ready"
            job.stage = "Preview ready"
            job.original_url = "/brand/sample-before.svg"
            job.result_url = "/brand/sample-after-tee.svg"
            increment_counter(db, "tryon_ready")
        db.commit()


def _advance_local_composite_job(
    job: TryOnJobRow,
    db: Session,
    settings: Settings,
) -> None:
    """Composite the garment/dress onto the uploaded portrait without external API keys."""
    if job.state == "queued":
        job.poll_count += 1
        job.state = "processing"
        job.stage = "Aligning dress & garment silhouette onto your photo"
        db.commit()
        return

    if job.state != "processing":
        return

    person_bytes: bytes | None = None
    if job.photo_path and Path(job.photo_path).is_file():
        person_bytes = Path(job.photo_path).read_bytes()
    elif job.original_data_b64:
        try:
            person_bytes = base64.b64decode(job.original_data_b64)
        except Exception:
            person_bytes = None

    if not person_bytes:
        job.state = "failed"
        job.stage = "Input image missing"
        job.error_json = json.dumps(
            {
                "code": "PHOTO_UNAVAILABLE",
                "message": "Uploaded input photo expired before processing.",
                "field": "photo",
            }
        )
        increment_counter(db, "tryon_failed")
        db.commit()
        return

    rec_row = db.get(RecommendationRow, job.recommendation_id)
    prod = db.get(ProductRow, rec_row.product_id) if rec_row else None
    garment_bytes: bytes | None = None
    if prod and prod.garment_data_b64:
        try:
            garment_bytes = base64.b64decode(prod.garment_data_b64)
        except Exception:
            garment_bytes = None
    garment_ref = job.garment_image_url or (prod.image_url if prod else None)

    compositor = LocalCompositeTryOnAdapter()
    try:
        result_bytes, _tone = compositor.composite(
            person_jpeg=person_bytes,
            garment_bytes=garment_bytes,
            garment_image_url=garment_ref,
            category=prod.category if prod else "tshirt",
            variant=prod.variant if prod else "Evergreen",
        )
    except Exception as exc:
        if job.photo_path:
            Path(job.photo_path).unlink(missing_ok=True)
            job.photo_path = None
        job.state = "failed"
        job.stage = "Preview compositing failed"
        job.error_json = json.dumps(
            {
                "code": "TRYON_COMPOSITE_FAILED",
                "message": f"Could not generate preview: {exc}",
                "field": None,
            }
        )
        increment_counter(db, "tryon_failed")
        db.commit()
        return

    # Save temporary result both in DB (for serverless consistency) and optional temp dir
    results_dir = Path(settings.temp_storage_dir) / "results"
    try:
        results_dir.mkdir(parents=True, exist_ok=True)
        out_path = results_dir / f"{job.id}.jpg"
        out_path.write_bytes(result_bytes)
        job.result_path = str(out_path)
    except Exception:
        job.result_path = None

    job.result_data_b64 = base64.b64encode(result_bytes).decode("ascii")
    job.original_url = f"/api/v1/tryon/originals/{job.id}"
    job.result_url = f"/api/v1/tryon/results/{job.id}"
    # Delete temporary raw file path immediately while keeping expiring original_data_b64 for slider
    if job.photo_path:
        Path(job.photo_path).unlink(missing_ok=True)
        job.photo_path = None
    job.state = "ready"
    job.stage = "Preview ready"
    job.expires_at = datetime.now(UTC) + timedelta(seconds=settings.tryon_retention_seconds)
    increment_counter(db, "tryon_ready")
    db.commit()


def _advance_live_job(
    job: TryOnJobRow,
    db: Session,
    settings: Settings,
    adapter: FashnTryOnAdapter,
) -> None:
    if settings.tryon_provider == "local_composite":
        _advance_local_composite_job(job, db, settings)
        return

    if job.provider_job_id is None:
        if not job.photo_path or not Path(job.photo_path).is_file():
            job.state = "failed"
            job.stage = "Input image missing"
            job.error_json = json.dumps(
                {
                    "code": "PHOTO_UNAVAILABLE",
                    "message": "Uploaded input photo expired before processing.",
                    "field": "photo",
                }
            )
            increment_counter(db, "tryon_failed")
            db.commit()
            return

        # Persist attempt BEFORE calling external API so crash retries cannot blindly re-bill
        job.attempt_count += 1
        job.stage = "Submitting to FASHN v1.6"
        db.commit()

        rec_row = db.get(RecommendationRow, job.recommendation_id)
        prod = db.get(ProductRow, rec_row.product_id) if rec_row else None
        garment_ref = prod.image_url if (prod and prod.image_url) else DEFAULT_GARMENT_FALLBACK_SVG
        if not garment_ref.startswith("http") and not garment_ref.startswith("data:"):
            garment_ref = (
                "data:image/svg+xml;utf8," + garment_ref
                if garment_ref.startswith("<svg")
                else f"data:image/svg+xml;utf8,{DEFAULT_GARMENT_FALLBACK_SVG}"
            )

        try:
            person_bytes = Path(job.photo_path).read_bytes()
            submission = adapter.submit(
                person_jpeg=person_bytes,
                garment_image_b64_or_url=garment_ref,
                category="tops",
            )
            # Re-check cancellation before updating
            db.refresh(job)
            if job.state == "cancelled":
                if job.photo_path:
                    Path(job.photo_path).unlink(missing_ok=True)
                    job.photo_path = None
                db.commit()
                return
            job.provider_name = submission.provider_name
            job.provider_job_id = submission.provider_job_id
            job.state = "processing"
            job.stage = "FASHN v1.6 queued"
            # Delete uploaded personal photo immediately once submitted cleanly
            if job.photo_path:
                Path(job.photo_path).unlink(missing_ok=True)
                job.photo_path = None
            db.commit()
        except Exception as exc:
            if job.photo_path:
                Path(job.photo_path).unlink(missing_ok=True)
                job.photo_path = None
            job.state = "failed"
            job.stage = "Try-on provider returned an error"
            job.error_json = json.dumps(
                {
                    "code": getattr(exc, "code", "TRYON_PROVIDER_UNAVAILABLE"),
                    "message": str(getattr(exc, "message", exc)),
                    "field": None,
                }
            )
            increment_counter(db, "tryon_failed")
            db.commit()
        return

    # Poll persisted provider job ID cleanly (supports reconciliation across restarts)
    job.poll_count += 1
    if job.poll_count > 30:
        job.state = "failed"
        job.stage = "Try-on provider timed out"
        job.error_json = json.dumps(
            {
                "code": "TRYON_TIMEOUT",
                "message": "Preview generation timed out. Your size recommendation is unaffected.",
                "field": None,
            }
        )
        increment_counter(db, "tryon_failed")
        db.commit()
        return

    poll_res = adapter.poll(job.provider_job_id)
    # Critical cancellation check before surfacing late results
    db.refresh(job)
    if job.state == "cancelled":
        if job.photo_path:
            Path(job.photo_path).unlink(missing_ok=True)
            job.photo_path = None
        if job.result_path:
            Path(job.result_path).unlink(missing_ok=True)
            job.result_path = None
        job.result_url = None
        db.commit()
        return

    if poll_res.state == "ready" and poll_res.result_bytes:
        results_dir = Path(settings.temp_storage_dir) / "results"
        try:
            results_dir.mkdir(parents=True, exist_ok=True)
            out_path = results_dir / f"{job.id}.jpg"
            out_path.write_bytes(poll_res.result_bytes)
            job.result_path = str(out_path)
        except Exception:
            job.result_path = None
        job.result_data_b64 = base64.b64encode(poll_res.result_bytes).decode("ascii")
        if job.original_data_b64 and not job.original_url:
            job.original_url = f"/api/v1/tryon/originals/{job.id}"
        job.result_url = f"/api/v1/tryon/results/{job.id}"
        job.state = "ready"
        job.stage = poll_res.stage
        job.expires_at = datetime.now(UTC) + timedelta(seconds=settings.tryon_retention_seconds)
        increment_counter(db, "tryon_ready")
    elif poll_res.state == "failed":
        job.state = "failed"
        job.stage = poll_res.stage
        job.error_json = json.dumps(
            {
                "code": poll_res.error_code or "TRYON_PROVIDER_FAILED",
                "message": poll_res.error_message or "Virtual try-on failed.",
                "field": None,
            }
        )
        increment_counter(db, "tryon_failed")
    else:
        job.state = "processing"
        job.stage = poll_res.stage

    db.commit()


def run_worker_once(
    db: Session,
    settings: Settings,
    *,
    live_adapter: FashnTryOnAdapter | None = None,
) -> int:
    """Process expired cleanup + queued/in-flight jobs once and return work count."""
    processed = cleanup_expired_records(db)
    pending = db.scalars(
        select(TryOnJobRow).where(
            TryOnJobRow.state.in_(["queued", "processing"]),
            or_(TryOnJobRow.expires_at.is_(None), TryOnJobRow.expires_at > datetime.now(UTC)),
        )
    ).all()
    adapter = live_adapter or FashnTryOnAdapter(settings)

    for job in pending:
        if job.mode == "demo":
            _advance_demo_job(job, db)
            processed += 1
        elif job.mode == "live":
            _advance_live_job(job, db, settings, adapter)
            processed += 1

    return processed


def run_worker_loop(poll_interval_seconds: float = 0.8) -> None:
    settings = get_settings()
    engine = build_engine(settings.database_url)
    initialize_schema(engine)
    session_factory = build_session_factory(engine)
    log_safe_event("worker_started", outcome="ready")
    while True:
        with session_factory() as db:
            run_worker_once(db, settings)
        time.sleep(poll_interval_seconds)


if __name__ == "__main__":
    run_worker_loop()
