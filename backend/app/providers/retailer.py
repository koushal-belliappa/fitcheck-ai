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
from app.domain.categories import TRYON_ELIGIBLE_CATEGORIES
from app.providers.extractors import extract_chart_from_html

ALLOWED_INTERNAL_SAMPLE_HOSTS = {
    "sample.fitcheck.example",
    "loomcraft.example",
    "www.loomcraft.example",
}
MAX_FETCH_BYTES = 1_572_864
MAX_REDIRECTS = 3
FETCH_TIMEOUT_SECONDS = 7.0
_CATEGORY_KEYWORDS: list[tuple[str, re.Pattern[str]]] = [
    (
        "shoes",
        re.compile(
            r"\b(?:shoe|shoes|sneaker|sneakers|trainer|trainers|boot|boots|heel|heels|"
            r"sandal|sandals|loafer|loafers|footwear|mule|mules|pump|pumps|slipper|slippers|"
            r"flat|flats|oxford shoe|running shoe)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "dress",
        re.compile(
            r"\b(?:dress|dresses|gown|gowns|sundress|slip dress|shirt dress|wrap dress|"
            r"midi dress|maxi dress|mini dress|cocktail dress|kaftan|jumpsuit|romper)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "trousers",
        re.compile(
            r"\b(?:trouser|trousers|pant|pants|jean|jeans|denim|chino|chinos|jogger|joggers|"
            r"legging|leggings|short|shorts|skirt|skirts|culottes|slacks)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "outerwear",
        re.compile(
            r"\b(?:jacket|jackets|coat|coats|blazer|blazers|hoodie|hoodies|cardigan|"
            r"sweater|sweaters|pullover|trench|parka|sweatshirt)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "shirt",
        re.compile(r"\b(?:shirt|shirts|blouse|blouses|oxford|button-down|polo)\b", re.IGNORECASE),
    ),
    (
        "top",
        re.compile(r"\b(?:top|tops|camisole|tank|tunic|bodysuit|knit top)\b", re.IGNORECASE),
    ),
]


def detect_category_from_text(text: str, url: str = "") -> str:
    combined = f"{url.replace('-', ' ').replace('/', ' ')} {text}".strip()
    for category, pattern in _CATEGORY_KEYWORDS:
        if pattern.search(combined):
            return category
    return "tshirt"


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


class _ProductPageParser(HTMLParser):
    """Extract title, OG/Twitter metadata, JSON-LD blocks, and candidate product images."""

    def __init__(self) -> None:
        super().__init__()
        self.in_title = False
        self.in_h1 = False
        self.in_ld_json = False
        self.title_parts: list[str] = []
        self.h1_parts: list[str] = []
        self.ld_json_blocks: list[str] = []
        self._cur_ld: list[str] = []
        self.meta: dict[str, str] = {}
        self.img_candidates: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        attr_map = {k.lower(): (v or "") for k, v in attrs if k}
        if t == "title":
            self.in_title = True
        elif t == "h1" and not self.h1_parts:
            self.in_h1 = True
        elif t == "meta":
            key = (attr_map.get("property") or attr_map.get("name") or "").lower().strip()
            content = attr_map.get("content", "").strip()
            if key and content and key not in self.meta:
                self.meta[key] = content
        elif t == "script" and "ld+json" in attr_map.get("type", "").lower():
            self.in_ld_json = True
            self._cur_ld = []
        elif t == "img":
            alt = attr_map.get("alt", "").lower()
            src = (
                attr_map.get("src")
                or attr_map.get("data-src")
                or attr_map.get("data-lazy-src")
                or ""
            ).strip()
            if src and not src.startswith("data:") and "logo" not in alt and "icon" not in alt:
                self.img_candidates.append(src)

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t == "title":
            self.in_title = False
        elif t == "h1":
            self.in_h1 = False
        elif t == "script" and self.in_ld_json:
            self.in_ld_json = False
            block = "".join(self._cur_ld).strip()
            if block:
                self.ld_json_blocks.append(block)
            self._cur_ld = []

    def handle_data(self, data: str) -> None:
        if self.in_title:
            self.title_parts.append(data)
        elif self.in_h1:
            self.h1_parts.append(data)
        elif self.in_ld_json:
            self._cur_ld.append(data)


def _safe_https_image_url(raw_src: str | None, base_url: str) -> str | None:
    if not raw_src:
        return None
    joined = urljoin(base_url, raw_src.strip())
    parsed = urlparse(joined)
    if parsed.scheme != "https" or not parsed.hostname:
        return None
    host = parsed.hostname.lower()
    if host in {"localhost", "127.0.0.1", "0.0.0.0", "::1"} or host.endswith(".local"):
        return None
    try:
        ip = ipaddress.ip_address(host)
        if _is_unsafe_ip(ip):
            return None
    except ValueError:
        pass
    return joined[:1000]


def _extract_ld_product(blocks: list[str]) -> dict[str, object]:
    """Pull product name, brand, category, image, and description from JSON-LD."""

    def find_product(node: object) -> dict[str, object] | None:
        if isinstance(node, list):
            for item in node:
                found = find_product(item)
                if found:
                    return found
        elif isinstance(node, dict):
            node_type = node.get("@type")
            types = (
                [t.lower() for t in node_type]
                if isinstance(node_type, list)
                else ([str(node_type).lower()] if node_type else [])
            )
            if any("product" in t for t in types):
                return node
            if "@graph" in node:
                found = find_product(node["@graph"])
                if found:
                    return found
        return None

    for raw in blocks[:8]:
        try:
            parsed = json.loads(raw)
        except Exception:
            continue
        prod = find_product(parsed)
        if prod:
            return prod
    return {}


def synthetic_loomcraft_import(url: str, variant: str | None = None) -> RetailerImportResult:
    """Documented synthetic adapter fixture for LoomCraft Basics."""
    lower = url.lower()
    now = datetime.now(UTC)

    if "running-shoe" in lower or "/shoe" in lower or "sneaker" in lower:
        return RetailerImportResult(
            canonical_key="loomcraft:running-shoe",
            url=url,
            title="LoomCraft Velocity Knit Trainer (Synthetic Fixture)",
            brand="LoomCraft Basics",
            variant=variant or "Slate",
            category="shoes",
            image_url=None,
            chart_status="ready",
            source_kind="retailer_import",
            tryon_supported=False,
            is_sample=True,
            chart={
                "chart_kind": "body",
                "unit": "cm",
                "measurement_basis": "circumference",
                "source": "loomcraft_footwear_table",
                "rows": [
                    {
                        "size_label": "US 7 / EU 40",
                        "foot_length_min": 24.5,
                        "foot_length_max": 25.0,
                    },
                    {
                        "size_label": "US 8 / EU 41",
                        "foot_length_min": 25.5,
                        "foot_length_max": 26.0,
                    },
                    {
                        "size_label": "US 9 / EU 42",
                        "foot_length_min": 26.5,
                        "foot_length_max": 27.0,
                    },
                    {
                        "size_label": "US 10 / EU 43",
                        "foot_length_min": 27.5,
                        "foot_length_max": 28.0,
                    },
                ],
                "review_notes": [
                    {
                        "area": "length",
                        "direction": "true_to_size",
                        "count": 8,
                        "snippet": "Synthetic fixture reviews: true to EU/CM foot length.",
                    }
                ],
            },
            stock_by_size={"US 7 / EU 40": True, "US 8 / EU 41": True, "US 9 / EU 42": True},
            provenance={"category": "loomcraft_fixture", "chart": "loomcraft_footwear_synthetic"},
            observed_at=now,
        )

    if "dress" in lower:
        return RetailerImportResult(
            canonical_key=f"loomcraft:linen-midi-dress:{(variant or 'forest').lower()}",
            url=url,
            title="LoomCraft Tailored Linen Midi Dress (Synthetic Fixture)",
            brand="LoomCraft Basics",
            variant=variant or "Forest",
            category="dress",
            image_url="/brand/sample-dress.svg",
            chart_status="ready",
            source_kind="retailer_import",
            tryon_supported=True,
            is_sample=True,
            chart={
                "chart_kind": "body",
                "unit": "cm",
                "measurement_basis": "circumference",
                "source": "loomcraft_dress_table",
                "rows": [
                    {
                        "size_label": "S",
                        "chest_min": 84,
                        "chest_max": 88,
                        "waist_min": 66,
                        "waist_max": 70,
                        "hip_min": 90,
                        "hip_max": 94,
                        "length_min": 112,
                        "length_max": 112,
                    },
                    {
                        "size_label": "M",
                        "chest_min": 89,
                        "chest_max": 94,
                        "waist_min": 71,
                        "waist_max": 76,
                        "hip_min": 95,
                        "hip_max": 100,
                        "length_min": 114,
                        "length_max": 114,
                    },
                    {
                        "size_label": "L",
                        "chest_min": 95,
                        "chest_max": 101,
                        "waist_min": 77,
                        "waist_max": 83,
                        "hip_min": 101,
                        "hip_max": 107,
                        "length_min": 116,
                        "length_max": 116,
                    },
                ],
                "review_notes": [],
            },
            provenance={"category": "loomcraft_fixture", "chart": "loomcraft_dress_synthetic"},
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

    # Never fetch outbound HTTP unless PAGE_FETCHER_PROVIDER=http AND host is permitted over HTTPS
    allow_any_public = "*" in settings.allowed_retailer_hosts
    is_allowlisted = allow_any_public or host in settings.allowed_retailer_hosts
    inferred_category = detect_category_from_text(slug_part, clean_url)
    can_tryon_fallback = inferred_category in TRYON_ELIGIBLE_CATEGORIES

    if settings.page_fetcher_provider != "http" or not is_allowlisted or parsed.scheme != "https":
        return RetailerImportResult(
            canonical_key=canonical_key,
            url=clean_url,
            title=fallback_title,
            brand=host_label,
            variant=(variant or "Standard").strip()[:120],
            category=inferred_category,
            image_url=None,
            chart_status="needs_chart",
            source_kind="retailer_import",
            tryon_supported=can_tryon_fallback,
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
            headers={
                "User-Agent": (
                    "Mozilla/5.0 (compatible; FitCheckAI/1.0; +https://fitcheck-ai-tau.vercel.app)"
                ),
                "Accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
                "Accept-Language": "en-US,en;q=0.9",
            },
        ) as client:
            for _ in range(MAX_REDIRECTS + 1):
                resp = client.get(current)
                if resp.status_code in {301, 302, 303, 307, 308} and "location" in resp.headers:
                    nxt = urljoin(current, resp.headers["location"])
                    current = validate_public_url(
                        nxt, allow_http_for_nonfetch=False, check_dns=True
                    )
                    nxt_host = (urlparse(current).hostname or "").lower()
                    if not allow_any_public and nxt_host not in settings.allowed_retailer_hosts:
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
            category=inferred_category,
            image_url=None,
            chart_status="needs_chart",
            source_kind="retailer_import",
            tryon_supported=can_tryon_fallback,
            is_sample=False,
            chart=None,
            provenance={"fetch": "fallback_blocked_or_timeout"},
            observed_at=now,
        )

    parsed_title = fallback_title
    parsed_brand = host_label
    image_url: str | None = None
    parsed_category = inferred_category
    parsed_chart_dict: dict[str, object] | None = None
    chart_status = "needs_chart"
    stock_by_size: dict[str, bool] = {}
    provenance: dict[str, str] = {"title": "https_retailer_fetch"}

    if "application/json" in content_type or response_text.lstrip().startswith("{"):
        try:
            payload = json.loads(response_text)
            prod = payload.get("product", payload)
            parsed_title = sanitize_text(str(prod.get("title") or fallback_title), max_len=180)
            if prod.get("vendor"):
                parsed_brand = sanitize_text(str(prod["vendor"]), max_len=100) or parsed_brand
            ptype = sanitize_text(str(prod.get("product_type") or ""), max_len=120)
            tags = sanitize_text(str(prod.get("tags") or ""), max_len=240)
            parsed_category = detect_category_from_text(f"{parsed_title} {ptype} {tags}", current)
            imgs = prod.get("images") or []
            if isinstance(imgs, list) and imgs and isinstance(imgs[0], dict) and imgs[0].get("src"):
                image_url = _safe_https_image_url(str(imgs[0]["src"]), current)
            elif isinstance(prod.get("image"), dict) and prod["image"].get("src"):
                image_url = _safe_https_image_url(str(prod["image"]["src"]), current)
            for v in prod.get("variants") or []:
                if isinstance(v, dict) and v.get("option1"):
                    lbl = sanitize_text(str(v["option1"]), max_len=24)
                    if lbl and "available" in v:
                        stock_by_size[lbl] = bool(v["available"])
            body_html = str(prod.get("body_html") or "")
            if body_html:
                table_chart = extract_chart_from_html(body_html, category_hint=parsed_category)
                if table_chart is not None:
                    parsed_chart_dict = {
                        "chart_kind": table_chart.chart_kind,
                        "unit": table_chart.unit,
                        "measurement_basis": table_chart.measurement_basis,
                        "source": "retailer_html_table",
                        "rows": table_chart.rows,
                        "review_notes": [],
                    }
                    chart_status = (
                        "needs_confirmation" if table_chart.needs_confirmation else "ready"
                    )
                    provenance["chart"] = "shopify_body_html_table"
        except Exception:
            pass
    elif response_text:
        page_parser = _ProductPageParser()
        page_parser.feed(response_text[:300_000])
        ld_prod = _extract_ld_product(page_parser.ld_json_blocks)

        og_title = page_parser.meta.get("og:title") or page_parser.meta.get("twitter:title")
        h1_title = sanitize_text(" ".join(page_parser.h1_parts), max_len=180)
        doc_title = sanitize_text("".join(page_parser.title_parts), max_len=180)
        ld_name = sanitize_text(str(ld_prod.get("name") or ""), max_len=180)
        parsed_title = (
            ld_name
            or sanitize_text(og_title or "", max_len=180)
            or h1_title
            or doc_title
            or fallback_title
        )

        ld_brand = ld_prod.get("brand")
        if isinstance(ld_brand, dict) and ld_brand.get("name"):
            parsed_brand = sanitize_text(str(ld_brand["name"]), max_len=100) or parsed_brand
        elif isinstance(ld_brand, str) and ld_brand.strip():
            parsed_brand = sanitize_text(ld_brand, max_len=100) or parsed_brand
        elif page_parser.meta.get("product:brand") or page_parser.meta.get("og:site_name"):
            meta_brand = (
                page_parser.meta.get("product:brand") or page_parser.meta.get("og:site_name") or ""
            )
            parsed_brand = sanitize_text(meta_brand, max_len=100) or parsed_brand

        ld_cat = sanitize_text(str(ld_prod.get("category") or ""), max_len=120)
        ld_desc = sanitize_text(str(ld_prod.get("description") or ""), max_len=300)
        meta_desc = sanitize_text(page_parser.meta.get("description") or "", max_len=300)
        parsed_category = detect_category_from_text(
            f"{parsed_title} {ld_cat} {ld_desc} {meta_desc}", current
        )

        ld_img = ld_prod.get("image")
        candidate_img: str | None = None
        if isinstance(ld_img, str):
            candidate_img = ld_img
        elif isinstance(ld_img, list) and ld_img:
            first = ld_img[0]
            candidate_img = first.get("url") if isinstance(first, dict) else str(first)
        elif isinstance(ld_img, dict) and ld_img.get("url"):
            candidate_img = str(ld_img["url"])

        for img_src in (
            candidate_img,
            page_parser.meta.get("og:image:secure_url"),
            page_parser.meta.get("og:image"),
            page_parser.meta.get("twitter:image"),
            page_parser.img_candidates[0] if page_parser.img_candidates else None,
        ):
            safe_img = _safe_https_image_url(img_src, current)
            if safe_img:
                image_url = safe_img
                break

        table_chart = extract_chart_from_html(response_text, category_hint=parsed_category)
        if table_chart is not None:
            parsed_chart_dict = {
                "chart_kind": table_chart.chart_kind,
                "unit": table_chart.unit,
                "measurement_basis": table_chart.measurement_basis,
                "source": "retailer_html_table",
                "rows": table_chart.rows,
                "review_notes": [],
            }
            chart_status = "needs_confirmation" if table_chart.needs_confirmation else "ready"
            provenance["chart"] = "https_html_table"
        else:
            provenance["chart"] = "awaiting_chart_input"

    if parsed_chart_dict is None and "chart" not in provenance:
        provenance["chart"] = "awaiting_chart_input"

    return RetailerImportResult(
        canonical_key=canonical_key,
        url=current,
        title=parsed_title,
        brand=parsed_brand,
        variant=(variant or "Standard").strip()[:120],
        category=parsed_category,
        image_url=image_url,
        chart_status=chart_status,
        source_kind="retailer_import",
        tryon_supported=parsed_category in TRYON_ELIGIBLE_CATEGORIES,
        is_sample=False,
        chart=parsed_chart_dict,
        stock_by_size=stock_by_size,
        provenance=provenance,
        observed_at=now,
    )
