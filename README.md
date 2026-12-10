# FitCheck AI

> Find the size that actually fits.

FitCheck AI recommends the best clothing size for an online-shopping item using deterministic fit rules and structured product/size-chart evidence, with an optional virtual try-on preview.

## Current Status

- **Phase 0 (Foundations and brand)** — in progress / initial scaffold:
  - Repository layout, CI, linting/formatting, environment config, and `docker-compose.yml`
  - Light/dark design tokens, self-hosted typography (`Space Grotesk` + `Inter`), `<Logo>` component, and `/frontend/public/brand/` SVG/PNG assets
  - Mobile-first (`390 px`) Sign-in screen with lazy-loaded React Three Fiber 3D scene, 2D SVG fallback, `prefers-reduced-motion` support, and Phase 0 mock auth endpoints

## Quick Start (Local, Offline-Ready)

### Combined Single-Port Mode (Recommended)

Builds the React frontend and serves both the SPA and FastAPI API from `http://127.0.0.1:8000`:

```powershell
python scripts/start.py --build
```

### Split Dev Mode (Hot Reload)

Run Vite HMR (`http://localhost:5173`) + FastAPI (`http://127.0.0.1:8000`, proxied via `/api`) together:

```powershell
python scripts/dev.py
```

## Environment Variables & Swapping Providers

Copy `.env.example` to `.env`. Every external capability sits behind an interface in `backend/app/providers/interfaces.py` and defaults to `mock` so the entire application works offline:

| Variable | Options | Default | Purpose |
| --- | --- | --- | --- |
| `PAGE_FETCHER_PROVIDER` | `mock` (more in Phase 2) | `mock` | Fetches product metadata/HTML |
| `CHART_EXTRACTOR_PROVIDER` | `mock` (more in Phase 2) | `mock` | Extracts size charts from tables/OCR |
| `REVIEW_SIGNAL_PROVIDER` | `mock` (more in Phase 2) | `mock` | Extracts structured fit signals from reviews |
| `TRYON_PROVIDER` | `mock` (more in Phase 4/5) | `mock` | Generates virtual try-on previews |
| `STYLE_NOTES_PROVIDER` | `mock` (more in Phase 5) | `mock` | Generates schema-validated neutral style notes |
| `OBJECT_STORAGE_PROVIDER` | `mock` (more in Phase 4) | `mock` | Temporary signed storage for photos |
| `MAILER_PROVIDER` | `mock` (more in Phase 3) | `mock` | Sends verification & reset emails |

## Tests & Budgets

```powershell
# Backend tests & lint
cd backend
python -m pytest -v
python -m ruff check app tests
python -m ruff format --check app tests

# Frontend lint, unit tests, production build & bundle budgets
cd frontend
npm run lint
npm run typecheck
npm run test
npm run build
node ../scripts/check_budgets.mjs

# End-to-end & axe accessibility checks
npm run test:e2e
```
