# Changelog

## Phase 0 - Foundations and brand (2026-12-10)

### Added
- Repository scaffold (`/frontend`, `/backend/app/{api,core,domain/fit_engine,domain/categories,providers,workers,models,schemas}`, `/backend/tests`, `/docs`, `/scripts`), `Makefile`, `docker-compose.yml`, `.env.example`, and GitHub Actions CI workflow.
- Brand system: `<Logo>` React component (`mark` and `lockup`, standard and reverse, enforced >= 16 px and quarter-mark clear space) plus SVG/PNG brand deliverables in `/frontend/public/brand/`.
- Design tokens in CSS custom properties (light and dark themes), self-hosted `Space Grotesk` (500/700) and `Inter` (400/500/600) `.woff2` fonts, `52 px` controls, `>= 44 px` touch targets, and WCAG 2.2 AA focus/contrast/reduced-motion rules.
- Mobile-first (`390 px`) Sign-in screen with React Hook Form + Zod validation, show/hide password toggle, `"Sign in"`, `"Continue as guest"`, mock auth endpoints (`/api/auth/login`, `/api/auth/guest`, `/api/me`), and app shell routing with theme switcher.
- Lazy-loaded React Three Fiber + `@react-three/drei` 3D scene (low-poly T-shirt, chest measuring-tape ribbon, floating `"M"` badge, soft shadow, pointer/gyro parallax, `dpr <= 2`, visibility & intersection pause) plus a static 2D SVG fallback when WebGL is unavailable, device is low-power/Save-Data, or `prefers-reduced-motion` is enabled.
- Provider interface abstractions and offline mock implementations in `backend/app/providers/`.

### Combined Runtime Update
- Configured FastAPI to serve the built React SPA (`frontend/dist`) on a single origin/port (`8000`) with strict `script-src 'self'` CSP (extracted `/theme-init.js`), `API_NOT_FOUND` JSON 404 isolation, path-traversal protection, unified multi-stage `Dockerfile`, updated `docker-compose.yml`, and `scripts/start.py` (`make start`).
- Added `backend/tests/test_spa_serving.py` covering SPA routes, immutable asset cache headers, CSP headers, API 404 isolation, and path traversal checks.
