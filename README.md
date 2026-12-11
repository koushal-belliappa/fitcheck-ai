# FitCheck AI

> Same chest. Different tag.

FitCheck AI recommends the best garment size for an online shopping link using deterministic size-chart math, review signals, and optional brand size memory — plus an optional virtual preview on a shopper's photo or sample silhouette.

---

## Architecture & Contracts

- **Shared OpenAPI contract & fixtures**: [`/contracts/openapi.yaml`](contracts/openapi.yaml) and [`/contracts/fixtures/`](contracts/fixtures/) (`samples.json`, `recommendations.json`, `tryon.json`, `intake.json`).
- **Backend (`/backend`)**: FastAPI + Pydantic v2 + SQLAlchemy 2.0 (`SQLite` in development) serving `/api/v1/*`, deterministic pure fit engine in `backend/app/domain/fit_engine/engine.py` (zero web/DB/LLM imports), Pillow image validation + EXIF stripping, SSRF URL blocking, scrypt password hashing, HMAC-signed HTTP-only session cookies, and CSRF token checks.
- **Frontend (`/frontend`)**: React + Vite + TypeScript + Tailwind CSS (Fitting Table tokens `#F5F1E8`, `#123D32`, `#EABC49`, `#18211E` + charcoal dark mode, self-hosted `Barlow Condensed` & `DM Sans` fonts, `<Logo>` brand marks), React Three Fiber lazy 3D scenes (`FittingTableScene3D`, `TShirtScene3D`) with 2D SVG fallbacks, and Motion for React UI transitions.

---

## Dual-Mode Client (`VITE_API_MODE`)

Choose how the frontend talks to `/api/v1` via `.env` (see [`.env.example`](.env.example)):

| Mode | Behavior | Use Case |
| --- | --- | --- |
| `VITE_API_MODE=live` *(default)* | Sends requests to FastAPI `/api/v1` with session cookies & `X-CSRF-Token`. Server errors render visibly; never silently falls back to mock data. | Combined server (`python scripts/start.py`) or split dev (`python scripts/dev.py`) |
| `VITE_API_MODE=mock` | Uses the in-memory fixture client seeded directly from `/contracts/fixtures/*.json`, supporting `Sample Tee A/B`, OCR screenshot draft flow, delayed preview stages, expiry, and failure states. | Offline frontend development & standalone preview without Python |

---

## Windows VS Code Setup & Commands

Open `d:\SizeSage` in VS Code and use a **PowerShell** terminal:

### 1. First-Time Install

```powershell
# Backend dependencies
cd backend
python -m pip install -e ".[dev]"

# Frontend dependencies & Playwright browser
cd ..\frontend
npm install
npx playwright install chromium
```

### 2. Combined Single-Port Mode (Recommended Live Stack)

Builds `frontend/dist` and serves both the SPA and FastAPI `/api/v1` API from **`http://127.0.0.1:8000`**:

```powershell
python scripts/start.py --build
```

### 3. Split Dev Mode (Hot Reload)

Runs Vite HMR (`http://localhost:5173`, proxying `/api` -> `:8000`) alongside FastAPI (`http://127.0.0.1:8000`):

```powershell
python scripts/dev.py
```

### 4. Standalone Offline Mock Mode (`VITE_API_MODE=mock`)

```powershell
cd frontend
$env:VITE_API_MODE="mock"
npm run dev
```

---

## Which Flows Use Fixtures vs Live Adapters

- **Two Sample Tees (`Sample Tee A`, `Sample Tee B`)**: Seeded sample brands (`Sample Heritage Studio` and `Sample Workwear Co.`) with fixed chest charts (`100 cm` maps to `M` on Tee A and `S` on Tee B) and sample review notes, labelled `SAMPLE` in both `live` and `mock` modes.
- **Retailer link intake (`POST /api/v1/products/resolve`) & Chart OCR scan (`POST /api/v1/products/{id}/chart/scan`)**: Public URL links that are not recognized samples cleanly return `needs_chart` so shoppers can upload a chart screenshot (validated via Pillow in `live` mode, returning an editable draft requiring unit/basis/chart-kind confirmation) or enter rows manually.
- **Virtual Try-On (`TRYON_PROVIDER`)**:
  - Defaults to `TRYON_PROVIDER=mock`, which reports `mode: "demo"` and serves labelled sample before/after pairs (`/brand/sample-before.svg`, `/brand/sample-after-tee.svg`) along with delayed, expired, and failure scenario toggles.
  - Setting `TRYON_PROVIDER` to a non-mock provider enables `mode: "live"` requiring versioned user consent and `>= 512x768` EXIF-stripped image upload, and explicitly surfaces `TRYON_PROVIDER_UNAVAILABLE` if the upstream adapter is unconfigured rather than silently switching to `demo`.

---

## Verification & Test Commands

```powershell
# Backend lint, formatting, fit-engine property tests, and /api/v1 suite
cd backend
python -m ruff check app tests
python -m ruff format --check app tests
python -m pytest -v

# Frontend lint, format check, typecheck, unit tests, production build & budgets
cd ..\frontend
npm run lint
npx prettier --check "src/**/*.{ts,tsx,css}" "e2e/**/*.ts"
npm run typecheck
npm run test
npm run build
node ..\scripts\check_budgets.mjs

# End-to-end Playwright + axe WCAG 2.2 AA (offline mock preview server)
$env:VITE_API_MODE="mock"
npm run build
npm run test:e2e

# End-to-end Playwright + axe against running live FastAPI on port 8000
Remove-Item Env:VITE_API_MODE -ErrorAction SilentlyContinue
npm run build
# Start `python scripts/start.py` in another terminal first, then:
$env:PW_BASE_URL="http://127.0.0.1:8000"
npx playwright test

# Mobile Lighthouse performance & accessibility audit
npm run test:lighthouse
```
