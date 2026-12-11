"""Retailer import adapters, HTML/JSON extraction, and outbound SSRF protections."""

import ipaddress
import json
import re
import socket
from dataclasses import dataclass, field
from datetime import UTC, datetime
from html.parser import HTMLParser
from urllib.parse import urljoin, urlparse

import httpx

from app.core.config import Settings
from app.core.errors import AppError

ALLOWED_INTERNAL_SAMPLE_HOSTS = {
    "sample.fitcheck.example",
    "loomcraft.example",
    "www.loomcraft.example",
}
MAX_FETCH_BYTES = 1_048_576
MAX_REDIRECTS = 3
FETCH_TIMEOUT_SECONDS = 5.0


@dataclass(frozen=True)
class RetailerImportResult:
    canonical_key: str
    url: str
    title: str
    brand: str
    variant: str
    category: str
    image_url: str | None
    chart_status: str  # ready | needs_chart | needs_confirmation | unsupported
    source_kind: str  # sample | retailer_import
    tryon_supported: bool
    is_sample: bool
    chart: dict[str, object] | None
    stock_by_size: dict[str, bool] = field(default_factory=dict)
    provenance: dict[str, str] = field(default_factory=dict)
    observed_at: datetime = field(default_factory=lambda: datetime.now(UTC))


def _is_unsafe_ip(ip: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_reserved
        or ip.is_multicast
        or ip.is_unspecified
    )


def validate_public_url(
    raw_url: str, *, allow_http_for_nonfetch: bool = True, check_dns: bool = False
) -> str:
    try:
        parsed = urlparse(raw_url.strip())
    except Exception as exc:
        raise AppError(
            code="INVALID_URL",
            message="Enter a valid shopping product link.",
            field="url",
            status_code=422,
        ) from exc

    allowed_schemes = {"http", "https"} if allow_http_for_nonfetch else {"https"}
    if parsed.scheme not in allowed_schemes or not parsed.hostname:
        raise AppError(
            code="INVALID_URL",
            message=(
                "Only HTTPS URLs are permitted for external fetching."
                if not allow_http_for_nonfetch
                else "Product links must start with http:// or https://."
            ),
            field="url",
            status_code=422,
        )
    if parsed.username or parsed.password:
        raise AppError(
            code="UNSAFE_URL",
            message="URLs containing embedded credentials are not allowed.",
            field="url",
            status_code=422,
        )

    host = parsed.hostname.lower()
    if host in ALLOWED_INTERNAL_SAMPLE_HOSTS:
        return raw_url.strip()

    if host in {"localhost", "127.0.0.1", "0.0.0.0", "::1"} or host.endswith(".local"):
        raise AppError(
            code="UNSAFE_URL",
            message="Local or private network links are blocked for security.",
            field="url",
            status_code=422,
        )

    try:
        ip = ipaddress.ip_address(host)
        if _is_unsafe_ip(ip):
            raise AppError(
                code="UNSAFE_URL",
                message="Private or reserved IP addresses are not allowed.",
                field="url",
                status_code=422,
            )
    except ValueError:
        if check_dns:
            try:
                infos = socket.getaddrinfo(host, None)
            except socket.gaierror as exc:
                raise AppError(
                    code="FETCH_DNS_FAILED",
                    message=(
                        "Could not resolve hostname cleanly; "
                        "upload a chart screenshot or enter rows manually."
                    ),
                    field="url",
                    status_code=422,
                ) from exc
            for info in infos:
                addr_str = info[4][0]
                try:
                    resolved_ip = ipaddress.ip_address(addr_str)
                    if _is_unsafe_ip(resolved_ip):
                        raise AppError(
                            code="UNSAFE_URL",
                            message="Destination resolved to a blocked private network address.",
                            field="url",
                            status_code=422,
                        )
                except ValueError:
                    continue

    return raw_url.strip()


def sanitize_text(raw: str, max_len: int = 200) -> str:
    without_tags = re.sub(r"<[^>]+>", " ", raw or "")
    collapsed = re.sub(r"\s+", " ", without_tags).strip()
    return collapsed[:max_len]


class _TitleAndMetaParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.in_title = False
        self.title_parts: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() == "title":
            self.in_title = True

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "title":
            self.in_title = False

    def handle_data(self, data: str) -> None:
        if self.in_title:
            self.title_parts.append(data)


def synthetic_loomcraft_import(url: str, variant: str | None = None) -> RetailerImportResult:
    """Documented synthetic adapter fixture for LoomCraft Basics."""
    lower = url.lower()
    now = datetime.now(UTC)

    if "running-shoe" in lower or "/shoes" in lower:
        return RetailerImportResult(
            canonical_key="loomcraft:running-shoe",
            url=url,
            title="LoomCraft Velocity Knit Trainer (Synthetic Fixture)",
            brand="LoomCraft Basics",
            variant=variant or "Slate",
            category="shoes",
            image_url=None,
            chart_status="unsupported",
            source_kind="retailer_import",
            tryon_supported=False,
            is_sample=True,
            chart=None,
            provenance={"category": "loomcraft_fixture", "note": "shoes_planned_extension"},
            observed_at=now,
        )

    if "ambiguous" in lower:
        return RetailerImportResult(
            canonical_key="loomcraft:ambiguous-unit-tee",
            url=url,
            title="LoomCraft Unlabeled Knit Tee (Synthetic Ambiguous Fixture)",
            brand="LoomCraft Basics",
            variant=variant or "Navy",
            category="tshirt",
            image_url="/brand/sample-tee-a.svg",
            chart_status="needs_confirmation",
            source_kind="retailer_import",
            tryon_supported=True,
            is_sample=True,
            chart={
                "chart_kind": "garment",
                "unit": "cm",
                "measurement_basis": "laid_flat",
                "source": "retailer_html_table",
                "rows": [
                    {"size_label": "XS/S", "chest_min": 50, "chest_max": 52},
                    {"size_label": "M/L", "chest_min": 54, "chest_max": 56},
                ],
                "review_notes": [],
            },
            provenance={
                "chart": "loomcraft_html_table_synthetic",
                "ambiguity": "header_missing_unit_and_basis",
            },
            observed_at=now,
        )

    return RetailerImportResult(
        canonical_key=f"loomcraft:organic-crew-tee:{(variant or 'evergreen').lower()}",
        url=url,
        title="LoomCraft Organic Midweight Crew Tee (Synthetic Fixture)",
        brand="LoomCraft Basics",
        variant=variant or "Evergreen",
        category="tshirt",
        image_url="/brand/sample-tee-a.svg",
        chart_status="ready",
        source_kind="retailer_import",
        tryon_supported=True,
        is_sample=True,
        chart={
            "chart_kind": "garment",
            "unit": "cm",
            "measurement_basis": "laid_flat",
            "source": "shopify_json_plus_table",
            "rows": [
                {
                    "size_label": "S",
                    "chest_min": 50,
                    "chest_max": 52,
                    "sleeve_min": 21,
                    "sleeve_max": 21,
                },
                {
                    "size_label": "M",
                    "chest_min": 54,
                    "chest_max": 56,
                    "sleeve_min": 22,
                    "sleeve_max": 22,
                },
                {
                    "size_label": "L",
                    "chest_min": 57,
                    "chest_max": 59,
                    "sleeve_min": 23,
                    "sleeve_max": 23,
                },
            ],
            "review_notes": [
                {
                    "area": "chest",
                    "direction": "true_to_size",
                    "count": 11,
                    "snippet": (
                        "Synthetic fixture reviews: standard unisex midweight drape; "
                        "sleeve measured linearly."
                    ),
                }
            ],
        },
        stock_by_size={"S": True, "M": False, "L": True},
        provenance={
            "title": "loomcraft_json_fixture",
            "chart": "loomcraft_html_table_synthetic",
            "stock": "loomcraft_variant_inventory",
        },
        observed_at=now,
    )


def fetch_permitted_retailer_product(
    url: str, *, settings: Settings, variant: str | None = None
) -> RetailerImportResult:
    clean_url = validate_public_url(url, allow_http_for_nonfetch=True, check_dns=False)
    parsed = urlparse(clean_url)
    host = (parsed.hostname or "").lower()

    # Route synthetic LoomCraft adapter directly in offline/synthetic mode
    if host in {"loomcraft.example", "www.loomcraft.example"}:
        return synthetic_loomcraft_import(clean_url, variant=variant)

    now = datetime.now(UTC)
    host_label = (
        sanitize_text(host.replace("www.", "").split(".")[0].title(), max_len=80) or "Retailer"
    )
    slug_part = sanitize_text(
        (parsed.path.rstrip("/").split("/")[-1] or "Garment").replace("-", " ").title(), max_len=100
    )
    fallback_title = f"{host_label} {slug_part}"[:180]
    canonical_key = f"url:{host}:{parsed.path.rstrip('/')}:{(variant or 'standard').lower()}"[:240]

    # Never fetch outbound HTTP unless PAGE_FETCHER_PROVIDER=http AND host is allowlisted over HTTPS
    is_allowlisted = host in settings.allowed_retailer_hosts
    if settings.page_fetcher_provider != "http" or not is_allowlisted or parsed.scheme != "https":
        return RetailerImportResult(
            canonical_key=canonical_key,
            url=clean_url,
            title=fallback_title,
            brand=host_label,
            variant=(variant or "Standard").strip()[:120],
            category="tshirt",
            image_url=None,
            chart_status="needs_chart",
            source_kind="retailer_import",
            tryon_supported=False,
            is_sample=False,
            chart=None,
            provenance={"url": "user_supplied", "fetch": "manual_fallback_unlisted_or_offline"},
            observed_at=now,
        )

    # Safe HTTPS-only bounded redirect loop (zero user cookies or credentials forwarded)
    current = validate_public_url(clean_url, allow_http_for_nonfetch=False, check_dns=True)
    response_text = ""
    content_type = ""
    try:
        with httpx.Client(
            timeout=FETCH_TIMEOUT_SECONDS,
            follow_redirects=False,
            headers={"User-Agent": "FitCheckAI/1.0 (size-chart-reader)"},
        ) as client:
            for _ in range(MAX_REDIRECTS + 1):
                resp = client.get(current)
                if resp.status_code in {301, 302, 303, 307, 308} and "location" in resp.headers:
                    nxt = urljoin(current, resp.headers["location"])
                    current = validate_public_url(
                        nxt, allow_http_for_nonfetch=False, check_dns=True
                    )
                    nxt_host = (urlparse(current).hostname or "").lower()
                    if nxt_host not in settings.allowed_retailer_hosts:
                        raise AppError(
                            code="UNSAFE_REDIRECT",
                            message="Redirect left the permitted retailer domain.",
                            field="url",
                            status_code=422,
                        )
                    continue
                resp.raise_for_status()
                raw_bytes = resp.content[:MAX_FETCH_BYTES]
                content_type = (resp.headers.get("content-type") or "").lower()
                response_text = raw_bytes.decode("utf-8", errors="ignore")
                break
    except AppError:
        raise
    except Exception:
        return RetailerImportResult(
            canonical_key=canonical_key,
            url=clean_url,
            title=fallback_title,
            brand=host_label,
            variant=(variant or "Standard").strip()[:120],
            category="tshirt",
            image_url=None,
            chart_status="needs_chart",
            source_kind="retailer_import",
            tryon_supported=False,
            is_sample=False,
            chart=None,
            provenance={"fetch": "fallback_blocked_or_timeout"},
            observed_at=now,
        )

    parsed_title = fallback_title
    image_url: str | None = None
    if "application/json" in content_type:
        try:
            payload = json.loads(response_text)
            prod = payload.get("product", payload)
            parsed_title = sanitize_text(str(prod.get("title") or fallback_title), max_len=180)
            imgs = prod.get("images") or []
            if isinstance(imgs, list) and imgs and isinstance(imgs[0], dict) and imgs[0].get("src"):
                img_src = str(imgs[0]["src"])
                if img_src.startswith("https://"):
                    image_url = img_src[:500]
        except Exception:
            pass
    elif response_text:
        parser = _TitleAndMetaParser()
        parser.feed(response_text[:200_000])
        if parser.title_parts:
            parsed_title = sanitize_text("".join(parser.title_parts), max_len=180) or fallback_title

    return RetailerImportResult(
        canonical_key=canonical_key,
        url=current,
        title=parsed_title,
        brand=host_label,
        variant=(variant or "Standard").strip()[:120],
        category="tshirt",
        image_url=image_url,
        chart_status="needs_chart",
        source_kind="retailer_import",
        tryon_supported=False,
        is_sample=False,
        chart=None,
        provenance={"title": "https_retailer_fetch", "chart": "awaiting_chart_input"},
        observed_at=now,
    )
