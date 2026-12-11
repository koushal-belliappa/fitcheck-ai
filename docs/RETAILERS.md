# Retailer Adapters & Fetch Policy

FitCheck AI respects retailer terms of service, `robots.txt`, and strict outbound SSRF rules:

1. **HTTPS Allowlist & Safe Fetch**: External server HTTP fetching runs ONLY when `PAGE_FETCHER_PROVIDER=http` AND the host appears in `ALLOWED_RETAILER_HOSTS`. Only `https://` is accepted for fetching; DNS lookups and every redirect (`max 3`) block private, loopback, link-local, and reserved IPs. Timeout is `5s`, response cap is `1 MB`, and user cookies/credentials are never forwarded.
2. **Permitted Protocol**: Prefers structured Shopify-style public product JSON (`/products/<handle>.json`), JSON-LD, and HTML size tables, storing per-field provenance and `observed_at` UTC timestamps.
3. **7-Day Public Cache vs Private Entries**: Resolved public retailer products cache for up to 7 days by canonical key (`url:host:path:variant`). Shopper-uploaded chart screenshots and manual charts stay isolated per session/account.
4. **Always-Available Fallback**: Blocked URLs, unsupported categories (`shoes`, `trousers`), or missing charts degrade cleanly to screenshot draft scan (`POST /api/v1/products/{id}/chart/scan`) or manual chart confirmation (`PUT /api/v1/products/{id}/chart`).

| Retailer / Source | Adapter | Verification Status | Data Read |
| --- | --- | --- | --- |
| `Sample Heritage Studio` (`sample-tee-a`) & `Sample Workwear Co.` (`sample-tee-b`) | Seeded DB Fixtures | Verified offline & E2E | Fictional body-chest charts (`92–96`, `97–101`, `102–106 cm`) + sample reviews |
| **LoomCraft Basics** (`loomcraft.example`) | Documented Synthetic Adapter (`retailer.py`) | Verified offline & E2E | Synthetic Shopify JSON + laid-flat HTML `<table>` (`50–59 cm` + linear sleeve + stock flags) |
| External HTTPS Shopify/HTML Partner | `fetch_permitted_retailer_product` (`PAGE_FETCHER_PROVIDER=http`) | Unit-tested via mock HTTP transport (live external internet calls require allowlist + network) | Sanitized JSON title/image and public `<table>` rows |
