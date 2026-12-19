# FitCheck AI

> Same chest. Different tag.

FitCheck AI recommends which clothing size to buy from an online shopping link — and why — using deterministic chart math, shopper review signals, and optional brand size memory. An explicitly optional second workflow validates an upper-body portrait and generates a visual preview. Sizing works independently of image generation, log-in, and paid APIs.

---

## Architecture & Contracts

- **Shared OpenAPI 3.1 contract & fixtures**: [`contracts/openapi.yaml`](contracts/openapi.yaml) and [`contracts/fixtures/`](contracts/fixtures/) (`samples.json`, `recommendations.json`, `tryon.json`, `intake.json`).
- **Backend (`/backend`)**: Python, FastAPI, Pydantic v2, SQLAlchemy 2.0, Alembic (SQLite in dev, PostgreSQL compatible), pure deterministic `fit_engine` (`backend/app/domain/fit_engine/engine.py`), category boundaries (`backend/app/domain/categories/`), typed adapters (`retailer.py`, `extractors.py`, `pose.py`, `tryon.py`), durable try-on worker (`backend/app/workers/tryon_worker.py`), and scrypt + httpOnly cookie + CSRF authentication.
- **Frontend (`/frontend`)**: React + Vite + TypeScript + Tailwind CSS (`#F5F1E8`, `#123D32`, `#EABC49`, `#18211E`, dark charcoal theme, self-hosted `Barlow Condensed` + `DM Sans` fonts, lazy R3F 3D scenes with 2D SVG fallbacks) communicating with `/api/v1` via [`v1Api.ts`](frontend/src/lib/v1Api.ts).

---

## Windows PowerShell Quickstart

Open `d:\SizeSage` in **VS Code** using **PowerShell**:

### 1. Single-Command Combined Local Startup (Recommended)

Run everything (backend virtual environment, frontend dependencies + Vite build, Alembic migrations, sample fixtures, background try-on worker, and FastAPI on `http://localhost:8000`) with one command:

```powershell
cd d:\SizeSage
.\run-local.ps1
```

Once started:
- Landing page & SPA: `http://localhost:8000`
- Login & Sign-in screen: `http://localhost:8000/login` (and `/signin`)
- Sizing workspace: `http://localhost:8000/app`
- Swagger UI & OpenAPI schema: `http://localhost:8000/docs` and `http://localhost:8000/openapi.json`

Press `Ctrl+C` to stop FastAPI and automatically shut down the background try-on worker. If port `8000` is occupied or the Vite build fails, `.\run-local.ps1` exits with an explicit error and never switches ports silently.

### 2. Manual Setup (Step-by-Step Alternative)

```powershell
cd d:\SizeSage\backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt

# Apply SQLite schema migration (PostgreSQL uses same migration via DATABASE_URL)
python -m alembic upgrade head

# Seed Sample Tee A, Sample Tee B, and synthetic LoomCraft Basics fixture
cd ..
python scripts\seed.py

# Reset database (clear all user accounts, sessions, and temporary try-on files)
python scripts\reset_db.py
```

### 3. Manual Multi-Terminal Dev Mode (Optional)

Copy `.env.example` to `.env` (all providers default to offline/demo `mock`), then start the API, optional worker, and Vite dev server (or use `.\run-local.ps1` above for single-port `http://localhost:8000` serving):

**Terminal 1 — FastAPI API (`http://127.0.0.1:8000`):**
```powershell
cd d:\SizeSage\backend
.\.venv\Scripts\Activate.ps1
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

**Terminal 2 — Durable Try-On & Expiry Cleanup Worker:**
```powershell
cd d:\SizeSage\backend
.\.venv\Scripts\Activate.ps1
python -m app.workers.tryon_worker
```

**Terminal 3 — React / Vite Frontend (`http://localhost:5173`, proxying `/api` to `:8000`):**
```powershell
cd d:\SizeSage\frontend
npm install
npm run dev
```

*(Alternatively, run both frontend + backend together on port `8000` with `python scripts\start.py --build`, or offline frontend fixture mode without Python using `$env:VITE_API_MODE="mock"; npm run dev`.)*

### 4. Health Check

```powershell
Invoke-RestMethod http://localhost:8000/api/health
```

### 5. Live Mode Configuration (FASHN v1.6 + Allowlisted HTTPS Retailer)

Set environment variables in `.env` on the server (keys never leave the backend):

```env
PAGE_FETCHER_PROVIDER=http
ALLOWED_RETAILER_HOSTS=partner-shop.example
TRYON_PROVIDER=fashn
FASHN_API_KEY=fa-your-server-key
POSE_VALIDATOR_PROVIDER=heuristic
DATABASE_URL=postgresql+psycopg2://user:pass@localhost:5432/fitcheck
```

If `TRYON_PROVIDER=fashn` and `FASHN_API_KEY` is omitted or unreachable, live preview fails explicitly with `TRYON_PROVIDER_UNAVAILABLE` without switching silently to `demo`.

---

## Sample 100 cm Proof Request & Response

With `Sample Tee A` (`S 92–96`, `M 97–101`, `L 102–106 cm`) and `Sample Tee B` (`XS 92–96`, `S 97–101`, `M 102–106 cm`) seeded:

**Request:**
```json
POST /api/v1/recommendations
{
  "product_id": "sample-tee-a",
  "measurements": { "chest": 100 },
  "unit": "cm",
  "preference": "regular"
}
```

**Response (`sample-tee-a` -> `M`, while `sample-tee-b` returns `S` for the exact same `97–101 cm` chest band):**
```json
{
  "product_id": "sample-tee-a",
  "brand": "Sample Heritage Studio",
  "status": "recommended",
  "best_size": {
    "size_label": "M",
    "chart_range_text": "97–101 cm chest",
    "reason": "100 cm sits cleanly inside Sample Heritage Studio's 97–101 cm chest range for a Regular fit.",
    "normalized_cm_range": "97–101 cm chest"
  },
  "alternative": {
    "size_label": "L",
    "chart_range_text": "102–106 cm chest",
    "reason": "Size up to L for +5 cm more room."
  },
  "confidence": "high"
}
```

---

## Which Flows Use Fixtures vs External Credentials

| Flow | Offline / Default Behavior | External Integration (When Configured) |
| --- | --- | --- |
| Sample Catalog (`Sample Tee A / B`) | Seeded synthetic tees (`SAMPLE` badge) | N/A (fixed reference demo) |
| Retailer Product Intake | **LoomCraft Basics** synthetic adapter + manual/screenshot fallback (`needs_chart`) | Allowlisted HTTPS JSON/HTML fetch (`PAGE_FETCHER_PROVIDER=http`) — live public store tests require network & allowlist |
| Try-On Generation | Demo SVG fixture preview (`TRYON_PROVIDER=mock`) | **FASHN AI Try-On v1.6** (`TRYON_PROVIDER=fashn`, requires `FASHN_API_KEY`) |
| Evaluation (`scripts/eval.py`) | Compares `chart_only` vs `full` engine on **12 synthetic labelled fixtures** (distinct from real-world accuracy) | Expandable cleanly via DB feedback outcomes |

---

## Verification Commands

```powershell
# Backend Alembic migration + seed + synthetic eval + lint + pytest
cd d:\SizeSage\backend
python -m alembic upgrade head
python ..\scripts\seed.py
python ..\scripts\eval.py
python -m ruff check app tests ..\scripts\seed.py ..\scripts\eval.py
python -m ruff format --check app tests ..\scripts\seed.py ..\scripts\eval.py
python -m pytest -v

# Frontend lint, Prettier check, TypeScript, Vitest, build & bundle budgets
cd d:\SizeSage\frontend
npm run lint
npm run format:check
npm run typecheck
npm run test
npm run build
node ..\scripts\check_budgets.mjs

# End-to-End Playwright + axe WCAG 2.2 AA
npm run test:e2e
```

---

## Running the app and worker in Docker

Run `docker compose build app` followed by `docker compose up -d --no-build`.
All three services share the same image. The migration job must exit successfully
before the web service and worker start. Open http://localhost:8000 and check
`docker compose ps -a` and `docker compose logs worker`. Use `docker compose down`
to stop the services while preserving the named data volume.

Compose stores SQLite and temporary media under /data. Set COMPOSE_DATABASE_URL
to use a shared PostgreSQL database. The separate local DATABASE_URL does not
override the Compose volume. For production, configure APP_ENV=production,
a unique SESSION_SECRET, HTTPS, the permitted retailer hosts, OAuth credentials
and any required provider keys. Set TRYON_PROVIDER=fashn and FASHN_API_KEY for
external generation. The default Compose provider is local_composite.

Outside Docker, start from backend with `python -m alembic upgrade head` before
launching the API and `python -m app.workers.tryon_worker` using the same database
and storage. The Windows launcher runs these steps. Screenshot scanning requires
Tesseract with English language data on PATH. The Docker image includes it.

## Deploying on Vercel

The root [`vercel.json`](vercel.json), [`requirements.txt`](requirements.txt), and [`api/index.py`](api/index.py) bundle the React + Vite frontend (`frontend/dist`) onto Vercel's static CDN and deploy the FastAPI backend as a Python Serverless Function at `/api/*`:

- Static assets and prerendered SPA routes are served from `frontend/dist` (`installCommand`: `cd frontend && npm ci`, `buildCommand`: `cd frontend && npm run build`).
- `/api` and `/api/*` rewrite to [`api/index.py`](api/index.py), exposing `app` from `backend/app/main.py`.
- For persistent accounts, saved profiles, history, and wishlists across serverless invocations, set `DATABASE_URL` (for example a Vercel Marketplace Neon Postgres store) and a random `SESSION_SECRET` in your Vercel Project Environment Variables. Without `DATABASE_URL`, Vercel falls back to an ephemeral `/tmp/fitcheck.db` SQLite store per warm instance.


### Serverless limitations

Run Alembic against the shared database before publishing an updated API.
The Vercel function does not host the polling worker or package Tesseract.
Use a persistent worker with access to the same database and any referenced
media. For full local OCR and shared filesystem support use the Docker deployment.
Set PAGE_FETCHER_PROVIDER=http and ALLOWED_RETAILER_HOSTS for live product
imports. Configure GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET on the server and
register the HTTPS /api/v1/auth/google/callback URL for your deployment domain.
