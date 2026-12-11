# Privacy & Data Handling

FitCheck AI is built with privacy by default:

- **Photos**:
  - Demo mode (`TRYON_PROVIDER=mock`) uses static sample before/after assets and never accepts personal photos.
  - Live mode (`TRYON_PROVIDER=fashn`) requires explicit versioned consent (`2026-12-v1`), validates portrait JPEG/PNG/WebP (`512x768` min, `<= 8 MB`), runs pose validation before inference, strips EXIF/GPS metadata by re-encoding pixels, and enforces per-session hourly quotas (`TRYON_HOURLY_QUOTA`).
  - Uploaded input photos are deleted immediately once submitted cleanly to the provider; private generated preview files live outside public static directories, are served solely via owner/session-checked `GET /api/v1/tryon/results/{id}` with `Cache-Control: no-store, private`, and are deleted automatically within `<= 1 hour` or immediately on `DELETE /api/v1/tryon/jobs/{id}`.
- **External Processor Retention (FASHN AI v1.6)**: When live try-on uses FASHN (`return_base64=true`), FASHN deletes temporary base64 processing inputs on completion (1-day cycle) and clears base64 outputs within 60 minutes, without using customer images for model training.
- **Guest Expiration & Account Deletion**: Guest sessions carry a short configurable TTL (`GUEST_SESSION_TTL_HOURS=24`) and are pruned alongside expired media by the worker (`tryon_worker.py`). Accounts support full JSON export (`GET /api/v1/privacy/export`) and cascading deletion (`DELETE /api/v1/account`) gated behind recent authentication (`<= 15 min`).
- **Share Links**: Revocable share tokens (`POST /api/v1/recommendations/{id}/shares`) expose an explicit public allowlist (brand, title, recommended size, generic chart range) and exclude personal measurements, photos, account emails, and custom charts.
- **Zero-PII Logging & Anonymized Telemetry**: Application telemetry stores only aggregate counters (`telemetry_counters`) and structural logs (`event`, `route`, `outcome`) without user IDs, raw measurements, emails, or image paths.
