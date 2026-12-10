# Architecture Overview

## Principles

1. **Deterministic first, LLM second**: Size decisions come exclusively from `backend/app/domain/fit_engine` (pure Python with zero web or LLM imports). LLMs are restricted to structured review-signal extraction, chart image OCR/vision when structured tables fail, and neutral style notes.
2. **Provider isolation**: External services (`PageFetcher`, `ChartExtractor`, `ReviewSignalExtractor`, `TryOnProvider`, `StyleNotesProvider`, `ObjectStorage`, `Mailer`) sit behind typed interfaces in `backend/app/providers/interfaces.py` and are selected via environment variables (`backend/app/providers/registry.py`), with offline mocks enabled by default.
3. **Budget-conscious frontend**: Route-level lazy loading keeps the initial Sign-in JavaScript payload under 150 KB before the lazy-loaded React Three Fiber 3D chunk (kept under 400 KB gzipped), rendering a 2D SVG fallback immediately during load or when WebGL/low-power/reduced-motion conditions apply.

## Directory Layout & Runtime Serving

- `frontend/`: React + Vite + TypeScript + Tailwind CSS v4 + React Router + TanStack Query + React Hook Form + Zod + lazy React Three Fiber.
- `backend/app/api/`: FastAPI route handlers with typed Pydantic v2 schemas and stable `{code, message, hint}` error payloads.
- `backend/app/core/`: Environment config, structured error handling, and security headers.
- `backend/app/domain/`: Pure domain packages (`fit_engine`, `categories`) with no FastAPI, SQLAlchemy, or LLM imports.
- `backend/app/providers/`: Provider interfaces, offline mocks, and env-driven registry.
- `backend/app/models/` & `backend/app/schemas/`: SQLAlchemy 2.0 models (with Alembic migrations) and Pydantic v2 schemas.
- `backend/app/workers/`: Background job queue abstraction (in-process local fallback + Redis/ARQ).
- **Combined deployment**: In production (and `python scripts/start.py --build`), FastAPI serves `frontend/dist` directly on port `8000` with strict `script-src 'self'` CSP on the SPA and `default-src 'none'` on `/api/*`. During local UI editing, `scripts/dev.py` runs Vite HMR (`5173`) proxied to FastAPI (`8000`).
