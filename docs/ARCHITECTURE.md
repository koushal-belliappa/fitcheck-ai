# Architecture Overview

## Principles

1. **Deterministic sizing independent of image gen, log-in, and paid APIs**: Size decisions come exclusively from `backend/app/domain/fit_engine/engine.py` (pure Python with zero FastAPI, SQLAlchemy, HTTP, or LLM imports).
2. **Category module isolation**: Tops (`app/domain/categories/tops.py`) are enabled in the First Working Release; shoes (`shoes.py`) and trousers (`trousers.py`) sit in separate domain modules reserved for post-release expansion.
3. **Permitted retailer safety & 7-day public cache**: External fetches (`app/providers/retailer.py`) accept HTTPS allowlisted hosts (`ALLOWED_RETAILER_HOSTS`), check DNS/IP targets across redirects (`max 3`), bound size/timeout, omit user credentials, store field-level provenance + `observed_at`, cache public products up to 7 days, and isolate manual/uploaded shopper charts in private ownership.
4. **Durable try-on worker & strict private storage**: `app/workers/tryon_worker.py` polls queued/in-flight jobs, deduplicates `(owner_session_id, idempotency_key)` and persisted `provider_job_id`, calls `FashnTryOnAdapter` (`tryon-v1.6`, `return_base64=True`) or `MockTryOnProvider`, serves outputs strictly via authorized `GET /api/v1/tryon/results/{job_id}`, and deletes expired photos/results at `<= 1 hour` or immediately on `DELETE`.
5. **Dual-mode frontend contract**: Shared `/contracts/openapi.yaml` and `/contracts/fixtures/*.json` keep `VITE_API_MODE=live` and `VITE_API_MODE=mock` strictly aligned without silent live-to-demo fallback.

## Directory Layout

- `contracts/`: Canonical OpenAPI 3.1.0 specification (`/api/v1`) and example fixtures.
- `backend/alembic/`: SQLite & PostgreSQL compatible migrations (`0001_initial_schema`).
- `backend/app/{api,core,domain,models,providers,schemas,workers}`: FastAPI routes, isolated fit engine, SQLAlchemy 2.0 models, adapters (`retailer`, `extractors`, `pose`, `tryon`), and durable background worker.
- `frontend/`: React + Vite + TypeScript UI with lazy React Three Fiber 3D scenes, 2D SVG fallbacks, and Motion UI transitions.
- `scripts/`: `seed.py`, `eval.py`, `start.py`, `dev.py`, and CI verification helpers.
