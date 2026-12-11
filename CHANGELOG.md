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

## Phase A - Static front page (2026-12-10)

### Added
- Public front page (`/`) in `frontend/src/pages/FrontPage.tsx` with all 11 sections: sticky compacting header + focus-trapped mobile menu (`FrontHeader.tsx`), Deep-surface hero (`FrontHero.tsx`), URL-validated link demo strip (`LinkDemoForm.tsx`) handing off to `/app`, 3-step How It Works, explicitly labelled `SAMPLE` size result showcase card (`M` recommended, `L` trade-off, `"Tight shoulders"` note), 6 feature cards, flat SVG before/after try-on illustration (`TryOnIllustration.tsx`) with exact preview disclaimer, privacy & trust block, keyboard-accessible FAQ accordion (`FaqAccordion.tsx`), final CTA strip, and footer.
- Build-time SSR prerendering (`scripts/prerender.mjs`, `src/entry-prerender.tsx`) generating `landing.html` (`/`) and `signin.html` (`/signin`) with `<link rel="canonical">`, Open Graph, Twitter cards, `robots.txt`, and `Organization` + `FAQPage` JSON-LD.
- Placeholder guard (`PlaceholderBadge.tsx`, `scripts/check_placeholders.mjs`) flagging undecided items (`[PLACEHOLDER]`) in development/staging builds and failing strict production builds if placeholders remain.
- Local mobile Lighthouse runner (`scripts/run_lighthouse.mjs`), unit tests (`LinkDemoForm.test.tsx`, `FrontPage.test.tsx`), and Playwright E2E + axe-core checks (`e2e/frontpage.spec.ts`).

## Phase B - 3D hero (2026-12-10)

### Added
- Lazy-loaded interactive 3D hero (`frontend/src/components/HeroScene3D.tsx`) integrated into `FrontHero.tsx` with zero CLS (`0.0001`).
- Procedural 6-layer stacked-extrusion T-shirt in Forest/Mist/Deep tones, curved chest measuring-tape ribbon with ticks, round white `"M"` floating badge, ambient floating tick marks, soft floor contact shadow, `±30°` idle Y swing + gentle float, desktop pointer parallax, and permission-gated mobile device-orientation tilt.
- Drag-to-rotate with inertia, double-click reset, and accessible `"Rotate left"`, `"Rotate right"`, and `"Reset view"` buttons outside the decorative `role="img"` canvas container.
- DPR capped at `2` (`1.5` on low-end devices), `visibilitychange` + `IntersectionObserver` pause, geometry/material/texture disposal, and automatic 2D SVG fallback for missing WebGL, Save-Data/low-memory, `prefers-reduced-motion`, or WebGL context loss.
- Added `FrontHero.test.tsx` and Playwright WebGL/non-WebGL/keyboard-controls E2E tests.

## Fitting Table Creative Direction & Fullstack /api/v1 Integration (2026-12-10)

### Added
- **Shared Contract & Fixtures**: Added [`/contracts/openapi.yaml`](contracts/openapi.yaml) for all `/api/v1` endpoints (`session`, `auth/*`, `products/*`, `recommendations/*`, `tryon/*`, `style-feedback`, `profiles/*`, `history`, `wishlist/*`, `shares/*`, `public/shares/*`, `privacy/export`, `account`) with snake_case schemas, standard `{"error":{"code","message","field"}}` errors, and matching fixtures in [`/contracts/fixtures/`](contracts/fixtures/).
- **Pure Deterministic Fit Engine & `/api/v1` Backend**: Implemented `backend/app/domain/fit_engine/engine.py` (body vs garment ease, laid-flat vs circumference basis, `cm` vs `in` conversion, `needs_input` / `outside_chart` handling, review & brand memory provenance) tested with Hypothesis property tests; added SQLAlchemy models (`v1_models.py`), guest session auto-init, `X-CSRF-Token` validation, guest-to-account migration, SSRF URL validation, Pillow chart/photo validation & EXIF stripping, idempotent try-on jobs, and account privacy export/delete routes (`backend/app/api/v1.py`, `backend/tests/test_v1_api.py`).
- **Dual-Mode Frontend API Client (`VITE_API_MODE=live|mock`)**: Created `frontend/src/lib/v1Api.ts` and `workspaceStorage.ts` supporting strict live FastAPI integration (with visible error propagation) and offline fixture mock simulation (`src/lib/v1Api.test.ts`).
- **Fitting Table Design System & 5-Beat Sequence**:
  - Updated `index.css` & self-hosted `Barlow Condensed` + `DM Sans` fonts (`#F5F1E8` cutting-table paper, `#123D32` evergreen, `#EABC49` marigold, `#18211E` ink, plus charcoal dark mode and `.tabular-nums`).
  - Beat 1–2 (`FrontHero.tsx` + `FittingTableScene3D.tsx` + `TShirtScene2D.tsx`): Procedural evergreen T-shirt with hanger drop settle, yellow measuring tape curling through sleeve, horizontal drag + keyboard viewer controls (`Rotate left`, `Rotate right`, `Reset`, `Pause`), and normalized scroll-linked camera/chest-tape progression.
  - Beat 3 (`SampleComparisonRuler.tsx`): Interactive `100 cm` fixed chest ruler switching between `Sample Tee A` (`M`, `97–101 cm`) and `Sample Tee B` (`S`, `97–101 cm`).
  - Beat 4 (`SignInPage.tsx` + `TShirtScene3D.tsx`): Hanger settle garment behind side panel, focus-drawn 2D SVG field stitches, password manager support, `"Continue as guest"`, and workspace return preservation.
  - Full `/app` Workspace, Personal Tools (`/tools`), Public Share (`/share/:token`), and Privacy Center (`/privacy`) with smoked-glass `Snug / Regular / Relaxed` liquid capsule, magnetic wishlist bookmark gated on persistence, intake screenshot draft/confirm UI, try-on stage polling with keyboard Original/Preview toggle, and unit/E2E test coverage.
