"""Retailer import adapters, HTML/JSON extraction, and outbound SSRF protections."""

import base64
import html as html_module
import ipaddress
import json
import re
import socket
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime
from html.parser import HTMLParser
from typing import Any
from urllib.parse import urljoin, urlparse

import httpx

from app.core.config import Settings
from app.core.errors import AppError
from app.domain.categories import TRYON_ELIGIBLE_CATEGORIES
from app.providers.extractors import extract_chart_from_html
from app.providers.pose import validate_and_strip_image

ALLOWED_INTERNAL_SAMPLE_HOSTS = {
    "sample.fitcheck.example",
    "loomcraft.example",
    "www.loomcraft.example",
}
MAX_FETCH_BYTES = 3_145_728
MAX_HTML_PARSE_CHARS = 2_500_000
MAX_REDIRECTS = 6
FETCH_TIMEOUT_SECONDS = 9.0
_RETAILER_BRAND_MAP: dict[str, str] = {
    "amzn": "Amazon",
    "amazon": "Amazon",
    "fkrt": "Flipkart",
    "flipkart": "Flipkart",
    "myntra": "Myntra",
    "ajio": "AJIO",
    "meesho": "Meesho",
    "hm": "H&M",
    "zara": "Zara",
    "uniqlo": "Uniqlo",
    "nykaa": "Nykaa Fashion",
    "nykaafashion": "Nykaa Fashion",
    "tatacliq": "Tata CLiQ",
    "bewakoof": "Bewakoof",
    "thesouledstore": "The Souled Store",
    "souledstore": "The Souled Store",
    "westside": "Westside",
    "snitch": "Snitch",
    "zudio": "Zudio",
}
_MATERIAL_REGEX = re.compile(
    r"\b(?:\d{1,3}%\s*(?:(?:organic|combed|merino|recycled|virgin|stretch|pure)\s+)?"
    r"(?:cotton|polyester|linen|wool|cashmere|silk|viscose|rayon|nylon|polyamide|acrylic|"
    r"elastane|spandex|fleece|modal|bamboo|lyocell|denim|jersey|canvas|leather|suede)"
    r"(?:\s*,\s*\d{1,3}%\s*(?:(?:organic|combed|merino|recycled|virgin|stretch|pure)\s+)?"
    r"(?:cotton|polyester|linen|wool|cashmere|silk|viscose|rayon|nylon|polyamide|acrylic|"
    r"elastane|spandex|fleece|modal|bamboo|lyocell|jersey|leather|suede))*)\b",
    re.IGNORECASE,
)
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
    provenance: dict[str, object] = field(default_factory=dict)
    details: dict[str, Any] = field(default_factory=dict)
    image_bytes_b64: str | None = None
    observed_at: datetime = field(default_factory=lambda: datetime.now(UTC))


_NAT64_NET = ipaddress.IPv6Network("64:ff9b::/96")


def _is_unsafe_ip(ip: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    if isinstance(ip, ipaddress.IPv6Address):
        if ip.ipv4_mapped is not None:
            return _is_unsafe_ip(ip.ipv4_mapped)
        if ip in _NAT64_NET:
            embedded_v4 = ipaddress.IPv4Address(int(ip) & 0xFFFFFFFF)
            return _is_unsafe_ip(embedded_v4)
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
    unescaped = html_module.unescape(raw or "")
    without_tags = re.sub(r"<[^>]+>", " ", unescaped)
    collapsed = re.sub(r"\s+", " ", without_tags).strip()
    return collapsed[:max_len]


def _friendly_retailer_name(host: str) -> str:
    cleaned = host.lower().strip()
    for prefix in ("www.", "www2.", "m.", "shop."):
        if cleaned.startswith(prefix):
            cleaned = cleaned[len(prefix) :]
            break
    root = cleaned.split(".")[0]
    if root in _RETAILER_BRAND_MAP:
        return _RETAILER_BRAND_MAP[root]
    return sanitize_text(root.replace("-", " ").title(), max_len=80) or "Retailer"


def _human_fallback_title(host_label: str, path: str) -> str:
    raw_seg = (path.rstrip("/").split("/")[-1] or "").strip()
    if not raw_seg:
        return f"{host_label} Garment"[:180]
    has_mixed_alnum = (
        "-" not in raw_seg
        and "_" not in raw_seg
        and len(raw_seg) <= 16
        and any(ch.isdigit() for ch in raw_seg)
        and any(ch.isalpha() for ch in raw_seg)
    )
    if has_mixed_alnum:
        return f"{host_label} item ({raw_seg})"[:180]
    slug_part = sanitize_text(raw_seg.replace("-", " ").replace("_", " ").title(), max_len=100)
    return f"{host_label} {slug_part}"[:180]


def _clean_retailer_brand(raw: str, fallback: str) -> str:
    cleaned = sanitize_text(raw, max_len=120)
    cleaned = re.sub(r"^(?:visit\s+the\s+|brand:\s*|by\s+)", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\s+store$", "", cleaned, flags=re.IGNORECASE).strip()
    return (cleaned or fallback)[:100]


def _clean_title_suffixes(raw: str) -> str:
    cleaned = sanitize_text(raw, max_len=240)
    cleaned = re.sub(
        r"^(?:limited time deal:\s*|deal of the day:\s*|buy\s+)", "", cleaned, flags=re.IGNORECASE
    )
    cleaned = re.sub(
        r"(?:\s*[:|\-]\s*Amazon(?:\.[a-z.]+)+(?:\s*:\s*[A-Za-z &]+)?|\s*\|\s*Flipkart\.com|"
        r"\s*-\s*Buy\s+.+?\s+Online\s+at\s+Best\s+Prices.*)$",
        "",
        cleaned,
        flags=re.IGNORECASE,
    )
    return cleaned.strip()[:180]


def _looks_like_bot_challenge(html_text: str) -> bool:
    sample = html_text[:40_000].lower()
    return (
        "errors/validatecaptcha" in sample
        or "enter the characters you see below" in sample
        or "type the characters you see in this image" in sample
    )


def _extract_material_from_text(text: str) -> str | None:
    if not text:
        return None
    label_match = re.search(
        r"(?:Material composition|Fabric|Material type)\s*[:\-]?\s*([A-Za-z0-9%, /&-]{3,60})",
        text,
        re.IGNORECASE,
    )
    if label_match:
        cand = sanitize_text(label_match.group(1), max_len=90)
        for stop_kw in (" sleeve type", " fit type", " length", " neck style", " country"):
            idx = cand.lower().find(stop_kw)
            if idx > 0:
                cand = cand[:idx].strip()
        if cand:
            return cand
    pct_match = _MATERIAL_REGEX.search(text)
    if pct_match:
        return sanitize_text(pct_match.group(0), max_len=90)
    return None


_HTML_VOID_TAGS = {
    "area",
    "base",
    "br",
    "col",
    "embed",
    "hr",
    "img",
    "input",
    "link",
    "meta",
    "param",
    "source",
    "track",
    "wbr",
}


class _ProductPageParser(HTMLParser):
    """Extract title, OG/Twitter metadata, JSON-LD/Next blocks, retailer DOM details, and images."""

    def __init__(self) -> None:
        super().__init__()
        self.in_title = False
        self.in_h1 = False
        self.in_ld_json = False
        self.in_next_data = False
        self._in_ignored_block = False
        self._prod_title_depth = 0
        self._byline_depth = 0
        self._price_root_depth = 0
        self._in_price_whole = False
        self._in_price_symbol = False
        self._in_offscreen_price = False
        self._in_rating_count = False
        self._facts_depth = 0
        self.title_parts: list[str] = []
        self.h1_parts: list[str] = []
        self.product_title_parts: list[str] = []
        self.byline_parts: list[str] = []
        self.price_symbol_parts: list[str] = []
        self.price_whole_parts: list[str] = []
        self.offscreen_price_parts: list[str] = []
        self.rating_popover_title: str = ""
        self.rating_count_parts: list[str] = []
        self.facts_parts: list[str] = []
        self.ld_json_blocks: list[str] = []
        self.next_data_raw: str = ""
        self._cur_ld: list[str] = []
        self._cur_next: list[str] = []
        self.meta: dict[str, str] = {}
        self.meta_imgs: list[str] = []
        self.itemprops: dict[str, str] = {}
        self.priority_imgs: list[str] = []
        self.img_candidates: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        is_void = t in _HTML_VOID_TAGS
        attr_map = {k.lower(): (v or "") for k, v in attrs if k}
        el_id = attr_map.get("id", "").strip()
        el_cls = attr_map.get("class", "").lower()

        if t == "title":
            self.in_title = True
        if t == "h1" and not self.h1_parts:
            self.in_h1 = True
        if el_id == "productTitle" and not is_void:
            self._prod_title_depth = 1
        elif self._prod_title_depth > 0 and not is_void:
            self._prod_title_depth += 1

        if el_id in {"bylineInfo", "brand"} and not is_void:
            self._byline_depth = 1
        elif self._byline_depth > 0 and not is_void:
            self._byline_depth += 1

        if (
            el_id
            in {"corePriceDisplay_desktop_feature_div", "apex_desktop", "corePrice_feature_div"}
            and not is_void
        ):
            self._price_root_depth = 1
        elif self._price_root_depth > 0 and not is_void:
            self._price_root_depth += 1

        if self._price_root_depth > 0 or "pricetopay" in el_cls:
            if "a-price-whole" in el_cls and not self.price_whole_parts:
                self._in_price_whole = True
            elif "a-price-symbol" in el_cls and not self.price_symbol_parts:
                self._in_price_symbol = True
            elif "a-offscreen" in el_cls and not self.offscreen_price_parts:
                self._in_offscreen_price = True

        if el_id == "acrPopover" and not self.rating_popover_title:
            self.rating_popover_title = attr_map.get("title", "").strip()
        elif el_id == "acrCustomerReviewText" and not self.rating_count_parts:
            self._in_rating_count = True

        if (
            el_id in {"productFactsDesktopExpander", "feature-bullets", "productDescription"}
            and not is_void
        ):
            self._facts_depth = 1
        elif self._facts_depth > 0 and not is_void:
            self._facts_depth += 1

        if t == "meta":
            key = (attr_map.get("property") or attr_map.get("name") or "").lower().strip()
            itemprop = attr_map.get("itemprop", "").lower().strip()
            content = attr_map.get("content", "").strip()
            if (
                key
                in {
                    "og:image",
                    "og:image:secure_url",
                    "og:image:url",
                    "twitter:image",
                    "twitter:image:src",
                }
                and content
            ):
                if content not in self.meta_imgs:
                    self.meta_imgs.append(content)
            if key and content and key not in self.meta:
                self.meta[key] = content
            if itemprop and content and itemprop not in self.itemprops:
                if itemprop == "image":
                    if content not in self.meta_imgs:
                        self.meta_imgs.append(content)
                else:
                    self.itemprops[itemprop] = content
        elif t == "link":
            rel = attr_map.get("rel", "").lower()
            href = attr_map.get("href", "").strip()
            if href and "image_src" in rel:
                self.priority_imgs.insert(0, href)
            if attr_map.get("itemprop", "").lower().strip() == "image" and href:
                if href not in self.meta_imgs:
                    self.meta_imgs.append(href)
        elif t == "style":
            self._in_ignored_block = True
        elif t == "script":
            stype = attr_map.get("type", "").lower()
            if "ld+json" in stype:
                self.in_ld_json = True
                self._cur_ld = []
            elif el_id == "__NEXT_DATA__" and not self.next_data_raw:
                self.in_next_data = True
                self._cur_next = []
            else:
                self._in_ignored_block = True
        elif t == "img":
            alt = attr_map.get("alt", "").lower()
            dyn_raw = attr_map.get("data-a-dynamic-image", "").strip()
            best_dyn = ""
            if dyn_raw.startswith("{"):
                try:
                    dyn_map = json.loads(html_module.unescape(dyn_raw))
                    if isinstance(dyn_map, dict) and dyn_map:
                        best_dyn = max(
                            dyn_map.items(),
                            key=lambda kv: (
                                (kv[1][0] * kv[1][1])
                                if isinstance(kv[1], list) and len(kv[1]) >= 2
                                else 0
                            ),
                        )[0]
                except Exception:
                    best_dyn = ""
            srcset = (attr_map.get("data-srcset") or attr_map.get("srcset") or "").strip()
            best_srcset = ""
            if srcset:
                parts = [p.strip().split(" ")[0] for p in srcset.split(",") if p.strip()]
                if parts:
                    best_srcset = parts[-1]
            src = (
                attr_map.get("data-old-hires")
                or best_dyn
                or attr_map.get("data-zoom-image")
                or best_srcset
                or attr_map.get("data-src")
                or attr_map.get("data-lazy-src")
                or attr_map.get("src")
                or ""
            ).strip()
            lower_src = src.lower()
            if (
                src
                and not lower_src.startswith("data:")
                and "logo" not in alt
                and "icon" not in alt
                and "1x1" not in lower_src
                and "pixel" not in lower_src
                and "spacer" not in lower_src
                and "sprite" not in lower_src
                and not lower_src.endswith(".gif")
            ):
                if el_id in {"landingImage", "imgBlkFront", "main-image", "pdp-image"}:
                    self.priority_imgs.insert(0, src)
                else:
                    self.img_candidates.append(src)

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t in _HTML_VOID_TAGS:
            return
        if t == "title":
            self.in_title = False
        if t == "h1":
            self.in_h1 = False
        if self._prod_title_depth > 0:
            self._prod_title_depth -= 1
        if self._byline_depth > 0:
            self._byline_depth -= 1
        if self._price_root_depth > 0:
            self._price_root_depth -= 1
        if t == "span":
            self._in_price_whole = False
            self._in_price_symbol = False
            self._in_offscreen_price = False
            self._in_rating_count = False
        if self._facts_depth > 0:
            if t in {"li", "p", "tr", "div"} and self.facts_parts:
                self.facts_parts.append(" ")
            self._facts_depth -= 1
        if t == "style":
            self._in_ignored_block = False
        if t == "script":
            self._in_ignored_block = False
            if self.in_ld_json:
                self.in_ld_json = False
                block = "".join(self._cur_ld).strip()
                if block:
                    self.ld_json_blocks.append(block)
                self._cur_ld = []
            elif self.in_next_data:
                self.in_next_data = False
                self.next_data_raw = "".join(self._cur_next).strip()
                self._cur_next = []

    def handle_data(self, data: str) -> None:
        if self.in_ld_json:
            self._cur_ld.append(data)
            return
        if self.in_next_data:
            self._cur_next.append(data)
            return
        if self._in_ignored_block:
            return
        if self.in_title:
            self.title_parts.append(data)
        if self.in_h1:
            self.h1_parts.append(data)
        if self._prod_title_depth > 0:
            self.product_title_parts.append(data)
        if self._byline_depth > 0:
            self.byline_parts.append(data)
        if self._in_price_whole:
            self.price_whole_parts.append(data)
        if self._in_price_symbol:
            self.price_symbol_parts.append(data)
        if self._in_offscreen_price:
            self.offscreen_price_parts.append(data)
        if self._in_rating_count:
            self.rating_count_parts.append(data)
        if self._facts_depth > 0 and len(self.facts_parts) < 250:
            self.facts_parts.append(data)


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
            for key in ("mainEntity", "@graph", "itemOffered"):
                if key in node:
                    found = find_product(node[key])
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


def _format_price_text(currency: object, amount: object) -> str | None:
    if amount is None:
        return None
    raw_amt = str(amount).strip()
    if not raw_amt:
        return None
    curr = str(currency or "").strip().upper()
    sym = {"USD": "$", "EUR": "€", "GBP": "£", "INR": "₹"}.get(curr, f"{curr} " if curr else "")
    return f"{sym}{raw_amt}"[:48]


def _extract_ld_offers_and_meta(
    ld_prod: dict[str, object], stock_by_size: dict[str, bool]
) -> tuple[str | None, str | None, str | None, str | None]:
    price_text: str | None = None
    material: str | None = None
    color_variant: str | None = None
    rating_text: str | None = None

    raw_mat = ld_prod.get("material")
    if isinstance(raw_mat, str) and raw_mat.strip():
        material = sanitize_text(raw_mat, max_len=120)
    raw_col = ld_prod.get("color")
    if isinstance(raw_col, str) and raw_col.strip():
        color_variant = sanitize_text(raw_col, max_len=80)

    agg = ld_prod.get("aggregateRating")
    if isinstance(agg, dict):
        r_val = agg.get("ratingValue")
        r_cnt = agg.get("reviewCount") or agg.get("ratingCount")
        if r_val is not None:
            rating_text = (
                f"{r_val} / 5 ({r_cnt} reviews)" if r_cnt is not None else f"{r_val} / 5"
            )[:64]

    offers = ld_prod.get("offers")
    offer_list: list[dict[str, Any]] = []
    if isinstance(offers, dict):
        inner = offers.get("offers")
        if isinstance(inner, list):
            offer_list = [o for o in inner if isinstance(o, dict)]
        else:
            offer_list = [offers]
    elif isinstance(offers, list):
        offer_list = [o for o in offers if isinstance(o, dict)]

    # Support schema.org ProductGroup hasVariant arrays (Zara, H&M, Uniqlo, Shopify Plus)
    has_variant = ld_prod.get("hasVariant")
    if isinstance(has_variant, list):
        for var in has_variant[:30]:
            if not isinstance(var, dict):
                continue
            if not color_variant and isinstance(var.get("color"), str) and var["color"].strip():
                color_variant = sanitize_text(var["color"], max_len=80)
            v_size = var.get("size")
            v_offers = var.get("offers")
            v_offer_items = (
                [o for o in v_offers if isinstance(o, dict)]
                if isinstance(v_offers, list)
                else ([v_offers] if isinstance(v_offers, dict) else [])
            )
            for vo in v_offer_items:
                offer_list.append(vo)
                if isinstance(v_size, str) and not vo.get("size"):
                    clean_sz = sanitize_text(v_size, max_len=24)
                    avail = str(vo.get("availability") or "").lower()
                    if clean_sz and len(clean_sz) <= 16:
                        stock_by_size[clean_sz] = "outofstock" not in avail

    for off in offer_list:
        if not price_text:
            curr = off.get("priceCurrency")
            price = off.get("price") or off.get("lowPrice")
            price_text = _format_price_text(curr, price)
        size_lbl = off.get("size") or off.get("name")
        if isinstance(size_lbl, str):
            clean_sz = sanitize_text(size_lbl, max_len=24)
            avail = str(off.get("availability") or "").lower()
            if clean_sz and len(clean_sz) <= 16 and ("instock" in avail or "outofstock" in avail):
                stock_by_size[clean_sz] = "instock" in avail

    return price_text, material, color_variant, rating_text


def _extract_next_data_fields(raw_json: str) -> dict[str, Any]:
    """Recursively pull product details, gallery URLs, pricing, and stock from __NEXT_DATA__."""
    out: dict[str, Any] = {
        "title": None,
        "brand": None,
        "description": None,
        "price_text": None,
        "material": None,
        "rating_text": None,
        "color": None,
        "images": [],
        "sizes": {},
    }
    if not raw_json or len(raw_json) > 1_500_000:
        return out
    try:
        parsed = json.loads(raw_json)
    except Exception:
        return out

    root = parsed.get("props", {}).get("pageProps", parsed) if isinstance(parsed, dict) else parsed
    visited = 0

    def walk(node: object, depth: int = 0) -> None:
        nonlocal visited
        if depth > 10 or visited > 600:
            return
        visited += 1
        if isinstance(node, list):
            for entry in node[:30]:
                walk(entry, depth + 1)
            return
        if not isinstance(node, dict):
            return

        # Candidate product dict keys
        if not out["title"]:
            for tk in ("productName", "productTitle", "title", "name"):
                val = node.get(tk)
                if (
                    isinstance(val, str)
                    and len(val.strip()) >= 6
                    and (
                        "slug" in node
                        or "price" in node
                        or "images" in node
                        or "sku" in node
                        or "variants" in node
                    )
                ):
                    out["title"] = sanitize_text(val, max_len=180)
                    break

        if not out["brand"]:
            bval = node.get("brand") or node.get("brandName") or node.get("vendor")
            if isinstance(bval, dict) and isinstance(bval.get("name"), str):
                out["brand"] = sanitize_text(bval["name"], max_len=100)
            elif isinstance(bval, str) and 2 <= len(bval.strip()) <= 60:
                out["brand"] = sanitize_text(bval, max_len=100)

        if not out["description"]:
            for dk in ("description", "shortDescription", "productDescription"):
                dval = node.get(dk)
                if isinstance(dval, str) and len(dval.strip()) >= 16:
                    out["description"] = sanitize_text(dval, max_len=360)
                    break

        if not out["price_text"]:
            curr = node.get("currency") or node.get("currencyCode") or node.get("priceCurrency")
            for pk in (
                "sellingPrice",
                "discountedPrice",
                "finalPrice",
                "salePrice",
                "price",
                "mrp",
            ):
                pval = node.get(pk)
                if isinstance(pval, (int, float)) and pval > 0:
                    out["price_text"] = _format_price_text(curr or "USD", pval)
                    break
                if isinstance(pval, dict) and isinstance(
                    pval.get("amount") or pval.get("value"), (int, float, str)
                ):
                    amt = pval.get("amount") or pval.get("value")
                    out["price_text"] = _format_price_text(
                        pval.get("currencyCode") or curr or "USD", amt
                    )
                    break

        if not out["material"]:
            for mk in ("material", "fabric", "composition"):
                mval = node.get(mk)
                if isinstance(mval, str) and mval.strip():
                    out["material"] = sanitize_text(mval, max_len=90)
                    break

        if not out["color"] and isinstance(node.get("color"), str) and node["color"].strip():
            out["color"] = sanitize_text(node["color"], max_len=60)

        if not out["rating_text"]:
            rval = node.get("averageRating") or node.get("ratingValue")
            rcnt = node.get("ratingCount") or node.get("reviewCount")
            if isinstance(rval, (int, float)) and 0 < rval <= 5:
                out["rating_text"] = (
                    f"{round(float(rval), 1)} / 5 ({rcnt} reviews)"
                    if rcnt
                    else f"{round(float(rval), 1)} / 5"
                )[:64]

        for ik in ("images", "gallery", "media", "imageUrls"):
            ivals = node.get(ik)
            if isinstance(ivals, list):
                for item in ivals[:12]:
                    u = (
                        item
                        if isinstance(item, str)
                        else (
                            item.get("url")
                            or item.get("src")
                            or item.get("secureUrl")
                            or item.get("imageUrl")
                            if isinstance(item, dict)
                            else None
                        )
                    )
                    if isinstance(u, str) and len(out["images"]) < 8:
                        out["images"].append(u)

        for sk in ("sizes", "variants", "skus", "sizeOptions"):
            svals = node.get(sk)
            if isinstance(svals, list):
                for sv in svals[:24]:
                    if isinstance(sv, dict):
                        lbl = sv.get("label") or sv.get("size") or sv.get("name") or sv.get("title")
                        if isinstance(lbl, str):
                            clean_lbl = sanitize_text(lbl, max_len=24)
                            if clean_lbl and len(clean_lbl) <= 16:
                                in_stk = sv.get("available")
                                if in_stk is None:
                                    in_stk = sv.get("inStock")
                                if in_stk is None and isinstance(sv.get("stock"), (int, float)):
                                    in_stk = sv["stock"] > 0
                                out["sizes"][clean_lbl] = True if in_stk is None else bool(in_stk)
                    elif isinstance(sv, str) and len(sv.strip()) <= 16:
                        out["sizes"][sanitize_text(sv, max_len=16)] = True

        for v in list(node.values())[:40]:
            if isinstance(v, (dict, list)):
                walk(v, depth + 1)

    walk(root)
    return out


def _fetch_verified_image_b64(
    image_urls: str | list[str] | None, *, settings: Settings, referer_url: str
) -> str | None:
    if not image_urls or settings.page_fetcher_provider != "http":
        return None
    candidates = [image_urls] if isinstance(image_urls, str) else list(image_urls)
    seen: list[str] = []
    for raw_url in candidates:
        if raw_url and raw_url not in seen:
            seen.append(raw_url)
    for img_candidate in seen[:4]:
        for use_referer in (True, False):
            try:
                current = validate_public_url(
                    img_candidate, allow_http_for_nonfetch=False, check_dns=True
                )
                req_headers = {
                    "User-Agent": (
                        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                        "(KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36"
                    ),
                    "Accept": "image/webp,image/jpeg,image/png,image/*;q=0.8",
                }
                if use_referer:
                    req_headers["Referer"] = referer_url
                with httpx.Client(
                    timeout=5.0,
                    follow_redirects=False,
                    headers=req_headers,
                ) as client:
                    for _ in range(MAX_REDIRECTS + 1):
                        resp = client.get(current)
                        if (
                            resp.status_code in {301, 302, 303, 307, 308}
                            and "location" in resp.headers
                        ):
                            nxt = urljoin(current, resp.headers["location"])
                            current = validate_public_url(
                                nxt, allow_http_for_nonfetch=False, check_dns=True
                            )
                            continue
                        resp.raise_for_status()
                        ctype = (
                            (resp.headers.get("content-type") or "").split(";")[0].strip().lower()
                        )
                        if not ctype.startswith("image/") or ctype == "image/svg+xml":
                            break
                        raw_img = resp.content[:3_500_000]
                        clean_bytes, _, _, _ = validate_and_strip_image(
                            raw_img,
                            ctype
                            if ctype in {"image/jpeg", "image/png", "image/webp"}
                            else "image/jpeg",
                            min_width=48,
                            min_height=48,
                            target_size=(720, 960),
                        )
                        return base64.b64encode(clean_bytes).decode("ascii")
            except httpx.HTTPStatusError as exc:
                if exc.response.status_code in {401, 403} and use_referer:
                    continue
                break
            except (AppError, httpx.HTTPError, ValueError):
                break
    return None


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


def _extract_amazon_script_fields(
    html_text: str,
) -> tuple[list[str], list[str], str | None]:
    """Pull Amazon gallery URLs, variationValues sizes, and color from inline scripts."""
    gallery_imgs: list[str] = []
    sizes: list[str] = []
    color_variant: str | None = None

    m_ci = re.search(
        r"['\"]colorImages['\"]\s*:\s*\{\s*['\"]initial['\"]\s*:\s*A\.\$\.parseJSON\('([^']+)'\)",
        html_text,
    )
    if m_ci:
        try:
            raw_json = m_ci.group(1).encode("utf-8").decode("unicode_escape")
            arr = json.loads(raw_json)
            if isinstance(arr, list):
                for item in arr:
                    if isinstance(item, dict):
                        src = item.get("hiRes") or item.get("large") or item.get("thumb")
                        if isinstance(src, str) and src.startswith("https://"):
                            gallery_imgs.append(src)
        except Exception:
            pass
    else:
        m_ci2 = re.search(
            r"['\"]colorImages['\"]\s*:\s*\{\s*['\"]initial['\"]\s*:\s*(\[\{.*?\}\])\s*\}",
            html_text,
            re.S,
        )
        if m_ci2:
            try:
                arr = json.loads(m_ci2.group(1))
                if isinstance(arr, list):
                    for item in arr:
                        if isinstance(item, dict):
                            src = item.get("hiRes") or item.get("large")
                            if isinstance(src, str) and src.startswith("https://"):
                                gallery_imgs.append(src)
            except Exception:
                pass

    m_var = re.search(
        r"['\"]variationValues['\"]\s*:\s*(\{[^{}]*(?:\[[^\]]*\][^{}]*)*\})",
        html_text,
    )
    if m_var:
        try:
            var_obj = json.loads(m_var.group(1))
            if isinstance(var_obj, dict):
                raw_sizes = var_obj.get("size_name")
                if isinstance(raw_sizes, list):
                    for sz in raw_sizes:
                        clean = sanitize_text(str(sz), max_len=24)
                        if clean and len(clean) <= 16:
                            sizes.append(clean)
                raw_colors = var_obj.get("color_name")
                if isinstance(raw_colors, list) and raw_colors:
                    color_variant = sanitize_text(str(raw_colors[0]), max_len=80) or None
        except Exception:
            pass

    return gallery_imgs, sizes, color_variant


def extract_product_from_html(
    response_text: str,
    *,
    current_url: str,
    canonical_key: str,
    host_label: str,
    fallback_title: str,
    content_type: str = "text/html",
    variant: str | None = None,
    settings: Settings | None = None,
    provenance_source: str = "https_retailer_fetch",
    download_image: bool = True,
) -> RetailerImportResult:
    now = datetime.now(UTC)
    parsed_title = fallback_title
    parsed_brand = host_label
    parsed_variant = (variant or "").strip()[:120]
    image_url: str | None = None
    gallery_urls: list[str] = []
    parsed_category = detect_category_from_text(fallback_title, current_url)
    parsed_chart_dict: dict[str, object] | None = None
    chart_status = "needs_chart"
    stock_by_size: dict[str, bool] = {}
    provenance: dict[str, object] = {"title": provenance_source}
    price_text: str | None = None
    description: str | None = None
    material: str | None = None
    rating_text: str | None = None

    colour_images: dict[str, str] = {}
    attributes: dict[str, str] = {}
    options: dict[str, list[str]] = {}

    def add_option(label: str, values: object) -> None:
        for value in values if isinstance(values, list) else [values]:
            if isinstance(value, dict):
                value = value.get("name") or value.get("value")
            if isinstance(value, (str, int, float)):
                clean = sanitize_text(str(value), max_len=80)
                if clean:
                    group = options.setdefault(label, [])
                    if clean not in group and len(group) < 40:
                        group.append(clean)

    def add_pricing(offer: dict[str, Any]) -> None:
        currency = offer.get("priceCurrency") or offer.get("currency")
        original = offer.get("compare_at_price") or offer.get("listPrice")
        specs = offer.get("priceSpecification")
        for spec in specs if isinstance(specs, list) else [specs]:
            if isinstance(spec, dict) and str(spec.get("priceType")).endswith(
                ("StrikethroughPrice", "ListPrice")
            ):
                original = spec.get("price")
                currency = spec.get("priceCurrency") or currency
        try:
            previous = float(str(original))
            current = float(str(offer.get("price")))
            if 0 <= current < previous and previous < float("inf"):
                attributes["Original price"] = _format_price_text(currency, original) or str(
                    original
                )
                attributes["Discount"] = f"{(1 - current / previous):.0%}"
        except (ValueError, TypeError):
            pass

    def _add_gallery(src: str | None) -> None:
        safe = _safe_https_image_url(src, current_url)
        if safe and safe not in gallery_urls and len(gallery_urls) < 40:
            gallery_urls.append(safe)

    if response_text and _looks_like_bot_challenge(response_text):
        return RetailerImportResult(
            canonical_key=canonical_key,
            url=current_url,
            title=fallback_title,
            brand=host_label,
            variant=parsed_variant or "Standard",
            category=parsed_category,
            image_url=None,
            chart_status="needs_chart",
            source_kind="retailer_import",
            tryon_supported=parsed_category in TRYON_ELIGIBLE_CATEGORIES,
            is_sample=False,
            chart=None,
            provenance={"fetch": "interactive_challenge_fallback"},
            details={
                "source_url": current_url,
                "retailer_name": host_label,
                "fetch_note": (
                    f"{host_label} asked for interactive verification on automated requests. "
                    "Upload the item photo or chart screenshot below, or use the open-tab "
                    "importer to extract details directly."
                ),
            },
            observed_at=now,
        )

    if "application/json" in content_type or response_text.lstrip().startswith("{"):
        try:
            payload = json.loads(response_text)
            prod = payload.get("product", payload)
            parsed_title = sanitize_text(str(prod.get("title") or fallback_title), max_len=180)
            if prod.get("vendor"):
                parsed_brand = _clean_retailer_brand(str(prod["vendor"]), parsed_brand)
            ptype = sanitize_text(str(prod.get("product_type") or ""), max_len=120)
            tags = sanitize_text(str(prod.get("tags") or ""), max_len=240)
            parsed_category = detect_category_from_text(
                f"{parsed_title} {ptype} {tags}", current_url
            )
            imgs = prod.get("images") or []
            if isinstance(imgs, list):
                for img_item in imgs:
                    if isinstance(img_item, str):
                        _add_gallery(img_item)
                    elif isinstance(img_item, dict) and img_item.get("src"):
                        _add_gallery(str(img_item["src"]))
            if isinstance(prod.get("image"), dict) and prod["image"].get("src"):
                _add_gallery(str(prod["image"]["src"]))
            image_url = gallery_urls[0] if gallery_urls else None
            variants_list = prod.get("variants") or []
            size_key = None if prod.get("options") else "option1"
            for index, option in enumerate(prod.get("options") or [], start=1):
                if not isinstance(option, dict):
                    continue
                name = str(option.get("name") or "").lower()
                if name == "size":
                    size_key = f"option{index}"
                    add_option("Sizes", option.get("values"))
                elif name in ("color", "colour"):
                    add_option("Colours", option.get("values"))
            for v in variants_list:
                if isinstance(v, dict):
                    if not price_text and v.get("price") is not None:
                        price_text = _format_price_text(prod.get("currency"), v["price"])
                        add_pricing({**v, "currency": prod.get("currency")})
                    if size_key and v.get(size_key):
                        lbl = sanitize_text(str(v[size_key]), max_len=24)
                        if lbl and isinstance(v.get("available"), bool):
                            stock_by_size[lbl] = stock_by_size.get(lbl, False) or v["available"]
            body_html = str(prod.get("body_html") or "")
            if body_html:
                description = sanitize_text(body_html, max_len=400) or None
                material = _extract_material_from_text(description or "")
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
        page_parser.feed(response_text[:MAX_HTML_PARSE_CHARS])
        ld_prod = _extract_ld_product(page_parser.ld_json_blocks)
        next_data = _extract_next_data_fields(page_parser.next_data_raw)

        og_title = page_parser.meta.get("og:title") or page_parser.meta.get("twitter:title")
        prod_title = sanitize_text(" ".join(page_parser.product_title_parts), max_len=180)
        h1_title = sanitize_text(" ".join(page_parser.h1_parts), max_len=180)
        doc_title = _clean_title_suffixes("".join(page_parser.title_parts))
        ld_name = sanitize_text(str(ld_prod.get("name") or ""), max_len=180)
        item_title = page_parser.itemprops.get("name") or ""
        cleaned_og = _clean_title_suffixes(og_title or "") if og_title else ""
        parsed_title = (
            prod_title
            or ld_name
            or next_data.get("title")
            or item_title
            or cleaned_og
            or h1_title
            or doc_title
            or fallback_title
        )

        ld_brand_raw = ld_prod.get("brand")
        ld_brand = (
            ld_brand_raw[0] if isinstance(ld_brand_raw, list) and ld_brand_raw else ld_brand_raw
        )
        dom_brand = sanitize_text(" ".join(page_parser.byline_parts), max_len=120)
        if isinstance(ld_brand, dict) and ld_brand.get("name"):
            parsed_brand = _clean_retailer_brand(str(ld_brand["name"]), parsed_brand)
        elif isinstance(ld_brand, str) and ld_brand.strip():
            parsed_brand = _clean_retailer_brand(ld_brand, parsed_brand)
        elif next_data.get("brand"):
            parsed_brand = _clean_retailer_brand(str(next_data["brand"]), parsed_brand)
        elif page_parser.itemprops.get("brand"):
            parsed_brand = _clean_retailer_brand(page_parser.itemprops["brand"], parsed_brand)
        elif dom_brand:
            parsed_brand = _clean_retailer_brand(dom_brand, parsed_brand)
        elif page_parser.meta.get("product:brand") or page_parser.meta.get("og:site_name"):
            meta_brand = (
                page_parser.meta.get("product:brand") or page_parser.meta.get("og:site_name") or ""
            )
            parsed_brand = _clean_retailer_brand(meta_brand, parsed_brand)

        ld_cat = sanitize_text(str(ld_prod.get("category") or ""), max_len=120)
        ld_desc = sanitize_text(str(ld_prod.get("description") or ""), max_len=400)
        og_desc = sanitize_text(
            page_parser.meta.get("og:description") or page_parser.meta.get("description") or "",
            max_len=400,
        )
        facts_desc = sanitize_text(" ".join(page_parser.facts_parts), max_len=400)
        description = (
            ld_desc
            or next_data.get("description")
            or facts_desc
            or page_parser.itemprops.get("description")
            or og_desc
            or None
        )
        parsed_category = detect_category_from_text(
            f"{parsed_title} {ld_cat} {description or ''}", current_url
        )

        ld_price, ld_material, ld_color, ld_rating = _extract_ld_offers_and_meta(
            ld_prod, stock_by_size
        )
        dom_price_sym = sanitize_text("".join(page_parser.price_symbol_parts), max_len=8)
        dom_price_whole = sanitize_text("".join(page_parser.price_whole_parts), max_len=32).rstrip(
            "."
        )
        dom_offscreen_price = sanitize_text("".join(page_parser.offscreen_price_parts), max_len=32)
        dom_price = (
            f"{dom_price_sym}{dom_price_whole}"
            if dom_price_whole
            else (dom_offscreen_price or None)
        )
        item_price = _format_price_text(
            page_parser.itemprops.get("priceCurrency"),
            page_parser.itemprops.get("price"),
        )
        price_text = (
            ld_price
            or next_data.get("price_text")
            or dom_price
            or item_price
            or _format_price_text(
                page_parser.meta.get("product:price:currency")
                or page_parser.meta.get("og:price:currency"),
                page_parser.meta.get("product:price:amount")
                or page_parser.meta.get("og:price:amount"),
            )
        )
        material = (
            ld_material
            or next_data.get("material")
            or _extract_material_from_text(facts_desc)
            or _extract_material_from_text(description or "")
            or _extract_material_from_text(parsed_title)
        )

        dom_rating: str | None = None
        if page_parser.rating_popover_title:
            m_rate = re.search(r"(\d+(?:\.\d+)?)\s*out of\s*5", page_parser.rating_popover_title)
            cnt_raw = sanitize_text("".join(page_parser.rating_count_parts), max_len=24).strip(
                "() "
            )
            if m_rate:
                dom_rating = (
                    f"{m_rate.group(1)} / 5 ({cnt_raw} reviews)"
                    if cnt_raw and cnt_raw[0].isdigit()
                    else f"{m_rate.group(1)} / 5"
                )[:64]
        rating_text = ld_rating or next_data.get("rating_text") or dom_rating

        amz_imgs, amz_sizes, amz_color = _extract_amazon_script_fields(
            response_text[:MAX_HTML_PARSE_CHARS]
        )
        if not parsed_variant and (ld_color or next_data.get("color") or amz_color):
            parsed_variant = str(ld_color or next_data.get("color") or amz_color or "")
        if not stock_by_size and next_data.get("sizes"):
            stock_by_size.update(next_data["sizes"])
        if not stock_by_size and amz_sizes:
            for sz in amz_sizes:
                stock_by_size[sz] = True

        for label, key in (("Fit", "fit"), ("SKU", "sku"), ("Pattern", "pattern")):
            add_option(label, ld_prod.get(key))
        properties = ld_prod.get("additionalProperty")
        for prop in properties if isinstance(properties, list) else [properties]:
            if isinstance(prop, dict) and str(prop.get("name")).lower() in ("fit", "fit type"):
                add_option("Fit", prop.get("value"))
        variants = ld_prod.get("hasVariant")
        for item in [ld_prod, *(variants[:100] if isinstance(variants, list) else [])]:
            if not isinstance(item, dict):
                continue
            add_option("Colours", item.get("color"))
            add_option("Sizes", item.get("size"))
            offers = item.get("offers")
            for offer in offers if isinstance(offers, list) else [offers]:
                if not isinstance(offer, dict):
                    continue
                add_option("Sizes", offer.get("size"))
                availability = offer.get("availability")
                if isinstance(availability, str):
                    add_option("Availability", availability.rsplit("/", 1)[-1])
                if item is ld_prod and "Original price" not in attributes:
                    add_pricing(offer)
        reviews = ld_prod.get("review")
        for review in reviews if isinstance(reviews, list) else [reviews]:
            if isinstance(review, dict) and isinstance(review.get("reviewBody"), str):
                attributes["Review"] = sanitize_text(review["reviewBody"], max_len=350)
                break

        ld_img = ld_prod.get("image")
        if isinstance(ld_img, str):
            _add_gallery(ld_img)
        elif isinstance(ld_img, list):
            for entry in ld_img:
                if isinstance(entry, dict):
                    _add_gallery(str(entry.get("url") or entry.get("contentUrl") or ""))
                else:
                    _add_gallery(str(entry))
        elif isinstance(ld_img, dict):
            _add_gallery(str(ld_img.get("url") or ld_img.get("contentUrl") or ""))

        ld_variants = ld_prod.get("hasVariant")
        if isinstance(ld_variants, list):
            for v_item in ld_variants:
                if not isinstance(v_item, dict):
                    continue
                v_img = v_item.get("image")
                for photo in v_img if isinstance(v_img, list) else [v_img]:
                    if isinstance(photo, dict):
                        photo = photo.get("url") or photo.get("contentUrl")
                    if not isinstance(photo, str):
                        continue
                    _add_gallery(photo)
                    safe_photo = _safe_https_image_url(photo, current_url)
                    colour = v_item.get("color")
                    if isinstance(colour, str) and safe_photo and safe_photo in gallery_urls:
                        colour_images.setdefault(sanitize_text(colour, max_len=80), safe_photo)

        for p_img in page_parser.priority_imgs:
            _add_gallery(p_img)
        for amz_img in amz_imgs:
            _add_gallery(amz_img)
        for m_img in page_parser.meta_imgs:
            _add_gallery(m_img)
        for n_img in next_data.get("images") or []:
            _add_gallery(n_img)
        _add_gallery(page_parser.itemprops.get("image"))
        for cand in page_parser.img_candidates[:40]:
            _add_gallery(cand)
        image_url = gallery_urls[0] if gallery_urls else None

        table_chart = extract_chart_from_html(
            response_text[:MAX_HTML_PARSE_CHARS], category_hint=parsed_category
        )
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

    image_bytes_b64 = (
        _fetch_verified_image_b64(
            gallery_urls or image_url, settings=settings, referer_url=current_url
        )
        if (download_image and settings is not None)
        else None
    )
    attributes.update({name: ", ".join(values) for name, values in options.items()})
    details_payload: dict[str, Any] = {
        "attributes": attributes,
        "colour_images": colour_images,
        "source_url": current_url,
        "retailer_name": host_label,
        "price_text": price_text,
        "description": description,
        "material": material,
        "rating_text": rating_text,
        "gallery_urls": gallery_urls,
        "fetch_note": None,
    }

    return RetailerImportResult(
        canonical_key=canonical_key,
        url=current_url,
        title=parsed_title,
        brand=parsed_brand,
        variant=parsed_variant or "Standard",
        category=parsed_category,
        image_url=image_url,
        chart_status=chart_status,
        source_kind="retailer_import",
        tryon_supported=parsed_category in TRYON_ELIGIBLE_CATEGORIES,
        is_sample=False,
        chart=parsed_chart_dict,
        stock_by_size=stock_by_size,
        provenance=provenance,
        details=details_payload,
        image_bytes_b64=image_bytes_b64,
        observed_at=now,
    )


def _extract_from_plain_pasted_text(
    raw_text: str,
    *,
    current_url: str,
    canonical_key: str,
    host_label: str,
    fallback_title: str,
    variant: str | None = None,
) -> RetailerImportResult:
    """Extract title, brand, pricing, material, sizes, and size rows from copied page text."""
    now = datetime.now(UTC)
    lines = [sanitize_text(ln, max_len=240) for ln in raw_text.splitlines()]
    lines = [ln for ln in lines if ln]
    joined = " ".join(lines)[:8000]

    parsed_title = fallback_title
    for ln in lines[:12]:
        if re.match(r"^https?://", ln, re.I):
            continue
        if re.match(r"^[₹$€£]\s?[\d,]+(?:\.\d{1,2})?$", ln):
            continue
        if re.match(r"^\d(?:\.\d)?\s*(?:out of\s*5|/\s*5)", ln, re.I):
            continue
        if len(ln) >= 4:
            parsed_title = _clean_title_suffixes(ln[:180]) or ln[:180]
            break

    parsed_brand = host_label
    m_brand = re.search(
        r"(?:Visit the\s+([A-Za-z0-9 &'.-]{2,48}?)\s+Store|"
        r"Brand\s*[:\-]\s*([A-Za-z0-9 &'.-]{2,48}))",
        joined,
        re.I,
    )
    if m_brand:
        cand_brand = (m_brand.group(1) or m_brand.group(2) or "").strip()
        if cand_brand:
            parsed_brand = _clean_retailer_brand(cand_brand, host_label)

    price_text: str | None = None
    m_price = re.search(r"([₹$€£]\s?[\d,]{1,9}(?:\.\d{1,2})?)", joined)
    if m_price:
        price_text = re.sub(r"\s+", "", m_price.group(1))[:48]

    rating_text: str | None = None
    m_rate = re.search(
        r"(\d(?:\.\d)?)\s*(?:out of\s*5|/\s*5)"
        r"(?:\s*(?:stars?)?\s*\(?([\d,]+)\s*(?:ratings?|reviews?)?\)?)?",
        joined,
        re.I,
    )
    if m_rate:
        cnt = m_rate.group(2)
        rating_text = (
            f"{m_rate.group(1)} / 5 ({cnt} reviews)" if cnt else f"{m_rate.group(1)} / 5"
        )[:64]

    material = _extract_material_from_text(joined)
    desc_lines = [
        ln
        for ln in lines[1:8]
        if not re.match(r"^https?://", ln, re.I)
        and ln != parsed_title
        and not re.match(r"^(?:XS|S|M|L|XL|XXL|2XL|3XL)$", ln, re.I)
    ]
    description = sanitize_text(" ".join(desc_lines), max_len=360) or None

    gallery_urls: list[str] = []
    for raw_img_url in re.findall(
        r"https://[^\s\"'<>]+\.(?:jpg|jpeg|png|webp|avif)(?:\?[^\s\"'<>]+)?",
        raw_text,
        re.I,
    ):
        safe = _safe_https_image_url(raw_img_url, current_url)
        if safe and safe not in gallery_urls and len(gallery_urls) < 4:
            gallery_urls.append(safe)

    stock_by_size: dict[str, bool] = {}
    for tok in re.findall(r"\b(?:XXS|XS|S|M|L|XL|XXL|2XL|3XL)\b", joined):
        stock_by_size[tok] = True

    table_candidates: list[list[str]] = []
    for ln in lines:
        if any(sep in ln for sep in ("\t", "|", ":")):
            cells = [c.strip() for c in re.split(r"[\t|:]+", ln) if c.strip()]
        else:
            cells = [c.strip() for c in re.split(r"\s{2,}", ln) if c.strip()]
            if len(cells) < 2:
                m_row = re.match(
                    r"^(XXS|XS|S|M|L|XL|XXL|2XL|3XL|US\s*\d+|EU\s*\d+|UK\s*\d+)\s+(\d+(?:\.\d+)?(?:\s*[-–to]+\s*\d+(?:\.\d+)?)?)(?:\s+(\d+(?:\.\d+)?))?$",
                    ln,
                    re.I,
                )
                if m_row:
                    cells = [c for c in m_row.groups() if c]
        if len(cells) >= 2:
            table_candidates.append(cells[:8])

    parsed_category = detect_category_from_text(f"{parsed_title} {description or ''}", current_url)
    parsed_chart_dict: dict[str, object] | None = None
    chart_status = "needs_chart"
    chart_prov = "awaiting_chart_input"
    if len(table_candidates) >= 2:
        has_header = any(
            kw in " ".join(table_candidates[0]).lower()
            for kw in ("chest", "bust", "waist", "hip", "inseam", "foot", "size")
        )
        rows_for_html = (
            table_candidates
            if has_header
            else [
                [
                    "Size",
                    "Chest (cm)"
                    if parsed_category in {"tshirt", "top", "shirt", "outerwear"}
                    else "Measurement",
                ]
            ]
            + table_candidates
        )
        row_html_parts: list[str] = []
        for idx, row in enumerate(rows_for_html[:20]):
            cell_tag = "th" if idx == 0 else "td"
            cells_html = "".join(f"<{cell_tag}>{html_module.escape(c)}</{cell_tag}>" for c in row)
            row_html_parts.append(f"<tr>{cells_html}</tr>")
        synth_html = f"<table>{''.join(row_html_parts)}</table>"
        parsed_tbl = extract_chart_from_html(synth_html, category_hint=parsed_category)
        if parsed_tbl is not None:
            parsed_chart_dict = {
                "chart_kind": parsed_tbl.chart_kind,
                "unit": parsed_tbl.unit,
                "measurement_basis": parsed_tbl.measurement_basis,
                "source": "retailer_html_table",
                "rows": parsed_tbl.rows,
                "review_notes": [],
            }
            chart_status = "needs_confirmation" if parsed_tbl.needs_confirmation else "ready"
            chart_prov = "browser_pasted_text_table"

    return RetailerImportResult(
        canonical_key=canonical_key,
        url=current_url,
        title=parsed_title,
        brand=parsed_brand,
        variant=(variant or "").strip()[:120] or "Standard",
        category=parsed_category,
        image_url=gallery_urls[0] if gallery_urls else None,
        chart_status=chart_status,
        source_kind="retailer_import",
        tryon_supported=parsed_category in TRYON_ELIGIBLE_CATEGORIES,
        is_sample=False,
        chart=parsed_chart_dict,
        stock_by_size=stock_by_size,
        provenance={"title": "browser_pasted_text", "chart": chart_prov},
        details={
            "source_url": current_url,
            "retailer_name": host_label,
            "price_text": price_text,
            "description": description,
            "material": material,
            "rating_text": rating_text,
            "gallery_urls": gallery_urls,
            "fetch_note": None,
        },
        observed_at=now,
    )


def import_product_from_page_snapshot(
    url: str,
    *,
    settings: Settings,
    variant: str | None = None,
    html: str | None = None,
    extracted: dict[str, Any] | None = None,
) -> RetailerImportResult:
    """Build a complete RetailerImportResult from user-supplied browser HTML or DOM snapshot."""
    clean_url = validate_public_url(url, allow_http_for_nonfetch=True, check_dns=False)
    parsed = urlparse(clean_url)
    host = (parsed.hostname or "").lower()
    host_label = _friendly_retailer_name(host)
    fallback_title = _human_fallback_title(host_label, parsed.path)
    canonical_key = f"url:{host}:{parsed.path.rstrip('/')}:{(variant or 'standard').lower()}"[:240]

    base: RetailerImportResult | None = None
    if html and html.strip():
        stripped_html = html[:MAX_HTML_PARSE_CHARS].strip()
        looks_like_html = bool(
            re.search(
                r"<(?:html|head|body|meta|title|div|span|table|tr|img|script|p|h1)\b",
                stripped_html,
                re.I,
            )
        )
        if looks_like_html:
            base = extract_product_from_html(
                stripped_html,
                current_url=clean_url,
                canonical_key=canonical_key,
                host_label=host_label,
                fallback_title=fallback_title,
                variant=variant,
                settings=settings,
                provenance_source="browser_html_upload",
                download_image=False,
            )
        else:
            base = _extract_from_plain_pasted_text(
                stripped_html,
                current_url=clean_url,
                canonical_key=canonical_key,
                host_label=host_label,
                fallback_title=fallback_title,
                variant=variant,
            )

    ext = extracted or {}
    raw_title = sanitize_text(str(ext.get("title") or ""), max_len=180)
    title = (
        _clean_title_suffixes(raw_title) if raw_title else (base.title if base else fallback_title)
    ) or fallback_title
    raw_brand = sanitize_text(str(ext.get("brand") or ""), max_len=120)
    brand = (
        _clean_retailer_brand(raw_brand, host_label)
        if raw_brand
        else (base.brand if base else host_label)
    )
    resolved_variant = (
        sanitize_text(str(ext.get("variant") or variant or ""), max_len=120)
        or (base.variant if base else "Standard")
    )[:120]
    description = sanitize_text(str(ext.get("description") or ""), max_len=400) or (
        str(base.details.get("description") or "") if base else ""
    )
    material = (
        sanitize_text(str(ext.get("material") or ""), max_len=90)
        or (str(base.details.get("material") or "") if base else "")
        or _extract_material_from_text(f"{description} {title}")
    )
    price_text = sanitize_text(str(ext.get("price_text") or ""), max_len=48) or (
        base.details.get("price_text") if base else None
    )
    rating_text = sanitize_text(str(ext.get("rating_text") or ""), max_len=64) or (
        base.details.get("rating_text") if base else None
    )

    explicit_cat = str(ext.get("category") or "").strip().lower()
    allowed_cats = {"tshirt", "top", "shirt", "dress", "outerwear", "shoes", "trousers"}
    category = (
        explicit_cat
        if explicit_cat in allowed_cats
        else detect_category_from_text(
            f"{title} {description} {base.category if base else ''}", clean_url
        )
    )

    gallery_urls: list[str] = []
    raw_gallery: list[str] = []
    if ext.get("image_url"):
        raw_gallery.append(str(ext["image_url"]))
    if isinstance(ext.get("gallery_urls"), list):
        raw_gallery.extend(str(u) for u in ext["gallery_urls"])
    if base and base.details.get("gallery_urls"):
        raw_gallery.extend(str(u) for u in base.details["gallery_urls"])
    for raw_u in raw_gallery:
        safe = _safe_https_image_url(raw_u, clean_url)
        if safe and safe not in gallery_urls and len(gallery_urls) < 40:
            gallery_urls.append(safe)
    image_url = gallery_urls[0] if gallery_urls else (base.image_url if base else None)

    stock_by_size: dict[str, bool] = dict(base.stock_by_size) if base else {}
    raw_sizes = ext.get("available_sizes")
    if isinstance(raw_sizes, list):
        for s_item in raw_sizes:
            clean_sz = sanitize_text(str(s_item), max_len=24)
            if clean_sz and len(clean_sz) <= 16:
                stock_by_size.setdefault(clean_sz, True)

    chart_dict: dict[str, object] | None = base.chart if base else None
    chart_status = base.chart_status if base else "needs_chart"
    chart_prov = (
        str(base.provenance.get("chart") or "awaiting_chart_input")
        if base
        else "awaiting_chart_input"
    )

    chart_rows = ext.get("chart_rows")
    chart_html = str(ext.get("chart_html") or "")
    if isinstance(chart_rows, list) and chart_rows:
        chart_dict = {
            "chart_kind": str(
                ext.get("chart_kind")
                or ("garment" if category in {"tshirt", "top", "shirt"} else "body")
            ),
            "unit": str(ext.get("chart_unit") or "cm"),
            "measurement_basis": str(ext.get("measurement_basis") or "circumference"),
            "source": "retailer_html_table",
            "rows": chart_rows,
            "review_notes": [],
        }
        chart_status = "ready"
        chart_prov = "browser_snapshot_table"
    elif chart_html.strip() and chart_dict is None:
        parsed_tbl = extract_chart_from_html(chart_html, category_hint=category)
        if parsed_tbl is not None:
            chart_dict = {
                "chart_kind": str(ext.get("chart_kind") or parsed_tbl.chart_kind),
                "unit": str(ext.get("chart_unit") or parsed_tbl.unit),
                "measurement_basis": str(
                    ext.get("measurement_basis") or parsed_tbl.measurement_basis
                ),
                "source": "retailer_html_table",
                "rows": parsed_tbl.rows,
                "review_notes": [],
            }
            chart_status = "needs_confirmation" if parsed_tbl.needs_confirmation else "ready"
            chart_prov = "browser_snapshot_html_table"

    image_bytes_b64 = _fetch_verified_image_b64(
        gallery_urls or image_url, settings=settings, referer_url=clean_url
    )

    return RetailerImportResult(
        canonical_key=canonical_key,
        url=clean_url,
        title=title,
        brand=brand,
        variant=resolved_variant or "Standard",
        category=category,
        image_url=image_url,
        chart_status=chart_status,
        source_kind="retailer_import",
        tryon_supported=category in TRYON_ELIGIBLE_CATEGORIES,
        is_sample=False,
        chart=chart_dict,
        stock_by_size=stock_by_size,
        provenance={"title": "browser_page_import", "chart": chart_prov},
        details={
            "source_url": clean_url,
            "retailer_name": host_label,
            "price_text": price_text,
            "description": description or None,
            "material": material or None,
            "rating_text": rating_text,
            "gallery_urls": gallery_urls,
            "fetch_note": None,
        },
        image_bytes_b64=image_bytes_b64,
        observed_at=datetime.now(UTC),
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
    host_label = _friendly_retailer_name(host)
    fallback_title = _human_fallback_title(host_label, parsed.path)
    canonical_key = f"url:{host}:{parsed.path.rstrip('/')}:{(variant or 'standard').lower()}"[:240]

    # Never fetch outbound HTTP unless PAGE_FETCHER_PROVIDER=http AND host is permitted over HTTPS
    allow_any_public = "*" in settings.allowed_retailer_hosts
    is_allowlisted = allow_any_public or host in settings.allowed_retailer_hosts
    inferred_category = detect_category_from_text(fallback_title, clean_url)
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
            details={
                "source_url": clean_url,
                "retailer_name": host_label,
                "fetch_note": (
                    "Only HTTPS product links can be fetched automatically; "
                    "add product details or use Read from Browser / upload HTML below."
                ),
            },
            observed_at=now,
        )

    # Safe HTTPS-only bounded redirect loop (zero user cookies or credentials forwarded)
    current = validate_public_url(clean_url, allow_http_for_nonfetch=False, check_dns=True)
    response_text = ""
    content_type = ""
    fetch_error_note: str | None = None
    request_headers = {
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
            "(KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36"
        ),
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-IN,en-US;q=0.9,en;q=0.8",
        "Accept-Encoding": "gzip, deflate",
    }
    try:
        with httpx.Client(
            timeout=FETCH_TIMEOUT_SECONDS,
            follow_redirects=False,
            headers=request_headers,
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
    except httpx.HTTPStatusError as exc:
        final_host = (urlparse(current).hostname or host).lower()
        final_label = _friendly_retailer_name(final_host)
        fetch_error_note = (
            f"{final_label} did not allow direct cloud sync (HTTP {exc.response.status_code}). "
            "Upload the item photo or chart screenshot below, or use Import from open tab."
        )
    except Exception:
        final_host = (urlparse(current).hostname or host).lower()
        final_label = _friendly_retailer_name(final_host)
        fetch_error_note = (
            f"Could not sync full page details from {final_label}. "
            "Upload the item photo or chart screenshot below, or use Import from open tab."
        )

    final_parsed = urlparse(current)
    final_host = (final_parsed.hostname or host).lower()
    final_host_label = _friendly_retailer_name(final_host)
    final_fallback_title = _human_fallback_title(final_host_label, final_parsed.path)

    if fetch_error_note is not None:
        return RetailerImportResult(
            canonical_key=canonical_key,
            url=current,
            title=final_fallback_title,
            brand=final_host_label,
            variant=(variant or "Standard").strip()[:120],
            category=detect_category_from_text(final_fallback_title, current),
            image_url=None,
            chart_status="needs_chart",
            source_kind="retailer_import",
            tryon_supported=can_tryon_fallback,
            is_sample=False,
            chart=None,
            provenance={"fetch": "fallback_blocked_or_timeout"},
            details={
                "source_url": current,
                "retailer_name": final_host_label,
                "fetch_note": fetch_error_note,
            },
            observed_at=now,
        )

    extracted = extract_product_from_html(
        response_text,
        current_url=current,
        canonical_key=canonical_key,
        host_label=final_host_label,
        fallback_title=final_fallback_title,
        content_type=content_type,
        variant=variant,
        settings=settings,
        provenance_source="https_retailer_fetch",
        download_image=True,
    )
    if (
        "application/json" not in content_type
        and "/products/" in final_parsed.path
        and not final_parsed.path.endswith(".json")
        and (
            not extracted.details.get("gallery_urls")
            or extracted.chart is None
            or not extracted.details.get("price_text")
        )
    ):
        shopify_json_url = (
            f"{final_parsed.scheme}://{final_parsed.netloc}{final_parsed.path.rstrip('/')}.json"
        )
        try:
            safe_json_url = validate_public_url(
                shopify_json_url, allow_http_for_nonfetch=False, check_dns=True
            )
            with httpx.Client(
                timeout=5.0,
                follow_redirects=False,
                headers={"User-Agent": request_headers["User-Agent"], "Accept": "application/json"},
            ) as j_client:
                j_resp = j_client.get(safe_json_url)
                if j_resp.status_code == 200 and "{" in j_resp.text[:32]:
                    s_res = extract_product_from_html(
                        j_resp.text[:MAX_FETCH_BYTES],
                        current_url=current,
                        canonical_key=canonical_key,
                        host_label=final_host_label,
                        fallback_title=final_fallback_title,
                        content_type="application/json",
                        variant=variant,
                        settings=settings,
                        provenance_source="shopify_json_enrichment",
                        download_image=extracted.image_bytes_b64 is None,
                    )
                    merged_gal: list[str] = list(extracted.details.get("gallery_urls") or [])
                    for g in s_res.details.get("gallery_urls") or []:
                        if g not in merged_gal and len(merged_gal) < 40:
                            merged_gal.append(g)
                    merged_details = dict(extracted.details)
                    merged_details["gallery_urls"] = merged_gal
                    merged_details["attributes"] = {
                        **s_res.details.get("attributes", {}),
                        **extracted.details.get("attributes", {}),
                    }
                    for d_key in ("price_text", "material", "description"):
                        if not merged_details.get(d_key) and s_res.details.get(d_key):
                            merged_details[d_key] = s_res.details[d_key]
                    merged_prov = dict(extracted.provenance)
                    merged_chart = extracted.chart
                    merged_chart_status = extracted.chart_status
                    if merged_chart is None and s_res.chart is not None:
                        merged_chart = s_res.chart
                        merged_chart_status = s_res.chart_status
                        merged_prov["chart"] = s_res.provenance.get(
                            "chart", "shopify_body_html_table"
                        )
                    merged_brand = (
                        s_res.brand
                        if (
                            extracted.brand == final_host_label
                            and s_res.brand
                            and s_res.brand != final_host_label
                        )
                        else extracted.brand
                    )
                    merged_title = (
                        s_res.title
                        if (extracted.title == final_fallback_title and s_res.title)
                        else extracted.title
                    )
                    extracted = replace(
                        extracted,
                        title=merged_title,
                        brand=merged_brand,
                        image_url=extracted.image_url or s_res.image_url,
                        image_bytes_b64=extracted.image_bytes_b64 or s_res.image_bytes_b64,
                        stock_by_size=extracted.stock_by_size or s_res.stock_by_size,
                        chart=merged_chart,
                        chart_status=merged_chart_status,
                        provenance=merged_prov,
                        details=merged_details,
                    )
        except Exception:
            pass
    if (
        not extracted.details.get("price_text")
        and not extracted.chart
        and not extracted.stock_by_size
        and not extracted.details.get("fetch_note")
        and (not extracted.image_url or urlparse(current).path in ("", "/"))
    ):
        extracted.details["fetch_note"] = (
            "The store did not return a complete product page. "
            "Check the link or use Import from open tab."
        )
        if urlparse(current).path in ("", "/") and parsed.path not in ("", "/"):
            extracted.details["gallery_urls"] = []
            extracted = replace(
                extracted, title=fallback_title, image_url=None, image_bytes_b64=None
            )
    return extracted
