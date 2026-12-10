# Retailer Adapters & Fetch Policy

FitCheck AI respects retailer terms of service and `robots.txt` rules:

1. **Cache aggressively**: Product metadata, size charts, and review fit signals are cached for 7 days (`7d` TTL), with concurrent resolve deduplication.
2. **Low-impact extraction**: Prefer structured page data (JSON-LD / schema / embedded size-chart tables), the Phase 7 Manifest V3 browser extension (which operates on pages the user already opened), or user-supplied screenshots/manual entry over heavy automated scraping.
3. **Never invent retailer data**: Seed products are explicitly marked `SAMPLE` in both files and UI.

| Adapter | Status | Data Read | Policy / Notes |
| --- | --- | --- | --- |
| `mock` | Active (Phase 0) | Local `SAMPLE` fixtures only | Zero network requests; offline development & testing |
| Retailer Adapter 1 | Planned (Phase 2) | Product title, price/variant, size chart table, public fit reviews | Obeys `robots.txt`, rate limits, and SSRF protections |
