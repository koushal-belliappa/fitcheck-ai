# FitCheck AI architecture

## Request flow

React Router serves the landing and sign-in pages and lazy-loads workspace routes.
The production build creates landing.html, signin.html and spa.html in frontend/dist.
FastAPI can serve this directory directly. Vercel serves static files and directs
API requests to api/index.py. The browser client in frontend/src/lib/v1Api.ts
uses live requests by default. Explicit mock mode uses offline fixtures.

The FastAPI entry point is backend/app/main.py. The v1 router mounts these modules
under /api/v1.

| Module | Responsibilities |
| --- | --- |
| shared.py | Sessions, CSRF, ownership, serialization and sample catalog |
| accounts.py | Sign-in, password recovery, Google OAuth and account updates |
| products.py | URL import, browser snapshots, chart confirmation and photos |
| recommendations.py | Measurements and deterministic size selection |
| tryon.py | Consent, jobs, private media and style feedback |
| personal.py | Profiles, history, wishlist, shares, export and account deletion |

Google sign-in requires server-side client credentials and an exact callback URL.
The callback verifies state and email. The live API has no demo Google login.
The older auth.py and health.py routers are mounted separately.

## Import and sizing

The HTTP provider checks public HTTPS targets against the configured retailer
allowlist and handles bounded redirects. It parses structured data, HTML tables,
storefront metadata and selected embedded JSON. A product can contain up to 40
gallery candidates. Retailers can redirect, block requests, or omit measurements.
Use browser import or manual entry when the returned details are incomplete.

The screenshot endpoint validates and re-encodes pixels, then runs local English
Tesseract with a 12-second timeout. It expects a header and aligned measurement
rows. Crop unrelated text, include units and review all rows before confirming.
Unusable images return 422. Missing or failed OCR returns 503. Manual entry
continues to work. The deterministic engine in domain/fit_engine/engine.py uses
the confirmed measurements independently of image generation.

## Storage and lifecycle

Alembic owns versioned database changes. Run migrations once before starting
the API and worker. The shared database initializer checks the revision and
creates metadata for unversioned disposable databases. For legacy databases
without migration history, back up first and compare the schema with the
migration chain before establishing a baseline. Never stamp an unknown schema.
SQLite connections enable foreign keys so user deletion cascades to owned rows.
The account endpoint also removes job files. Account deletion requires recent
authentication.

Use one worker per deployment. It polls database jobs and processes bounded
cleanup batches of up to 50 expired jobs and 250 expired guest sessions.
Private media requests check expiration separately. Expired rows can await the
next cleanup batch. Keep the worker running even during idle traffic.
The local composite provider overlays an image. FASHN requires external
credentials and network access. Try-on images remain private to the owner.

## Frontend maintenance review

ProductIntakePanel combines retailer import, browser snapshots, gallery state,
manual entry and the editable size chart. Extracting the chart editor and
gallery first would let each reset its own state when the product changes.
PersonalToolsPage manages profiles, history and saved items. Keep requests and
loading states scoped to the relevant tab when separating these views.
SignInPage coordinates recovery, profile completion, OAuth return and animations.
Preserve return URLs and keyboard focus when moving these transitions into a
dedicated hook. The workspace, sign-in and browser tests cover these boundaries.

## Deployment

See README.md for Compose, environment variables and Vercel limitations.
The OpenAPI contract and examples live in contracts/. Tests run against
temporary databases. The real pixel test requires the Tesseract executable.
