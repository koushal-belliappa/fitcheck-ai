"""Anonymized aggregate telemetry helpers and zero-PII log helpers."""

import logging
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.models.v1_models import TelemetryCounterRow

logger = logging.getLogger("fitcheck.telemetry")


def increment_counter(db: Session, metric_key: str, delta: int = 1) -> None:
    """Increment an anonymized aggregate counter cleanly without personal fields."""
    now = datetime.now(UTC)
    row = db.get(TelemetryCounterRow, metric_key)
    if row is None:
        db.add(TelemetryCounterRow(metric_key=metric_key, count=delta, updated_at=now))
    else:
        row.count += delta
        row.updated_at = now
    db.commit()


def log_safe_event(event: str, *, route: str | None = None, outcome: str | None = None) -> None:
    """Log structural events strictly without user inputs, photos, emails, or measurements."""
    logger.info("event=%s route=%s outcome=%s", event, route or "-", outcome or "-")
