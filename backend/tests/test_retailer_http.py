import httpx
import pytest
from app.core.config import Settings
from app.core.errors import AppError
from app.providers.extractors import extract_chart_from_html
from app.providers.retailer import (
    fetch_permitted_retailer_product,
    sanitize_text,
    validate_public_url,
)


def test_http_fetch_ssrf_and_redirect_protections(monkeypatch: pytest.MonkeyPatch) -> None:
    # Private IP blocked
    with pytest.raises(AppError) as err1:
        validate_public_url("https://169.254.169.254/latest/meta-data", check_dns=False)
    assert err1.value.code == "UNSAFE_URL"

    # Embedded credentials blocked
    with pytest.raises(AppError) as err2:
        validate_public_url("https://user:pass@loomcraft.example/tee", check_dns=False)
    assert err2.value.code == "UNSAFE_URL"

    # HTTP rejected when allow_http_for_nonfetch=False
    with pytest.raises(AppError) as err3:
        validate_public_url("http://shop.example.org/item", allow_http_for_nonfetch=False)
    assert err3.value.code == "INVALID_URL"

    # Cross-domain redirect blocked during permitted HTTPS fetch
    def fake_get(self: httpx.Client, url: str, **kwargs: object) -> httpx.Response:
        return httpx.Response(
            status_code=302,
            headers={"Location": "https://evil-other.example/steal"},
            request=httpx.Request("GET", url),
        )

    monkeypatch.setattr(
        "socket.getaddrinfo", lambda host, port: [(2, 1, 6, "", ("93.184.216.34", 0))]
    )
    monkeypatch.setattr(httpx.Client, "get", fake_get)

    settings = Settings(
        page_fetcher_provider="http",
        allowed_retailer_hosts=["partner-shop.example"],
    )
    with pytest.raises(AppError) as err4:
        fetch_permitted_retailer_product(
            "https://partner-shop.example/products/tee", settings=settings
        )
    assert err4.value.code == "UNSAFE_REDIRECT"


def test_http_fetch_parses_shopify_json_without_forwarding_credentials(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    seen_headers: dict[str, str] = {}

    def fake_get(self: httpx.Client, url: str, **kwargs: object) -> httpx.Response:
        seen_headers.update({k.lower(): v for k, v in self.headers.items()})
        return httpx.Response(
            status_code=200,
            headers={"content-type": "application/json"},
            json={
                "product": {
                    "title": "<b>Heritage Crew Tee</b>",
                    "images": [{"src": "https://cdn.partner-shop.example/tee.jpg"}],
                }
            },
            request=httpx.Request("GET", url),
        )

    monkeypatch.setattr(
        "socket.getaddrinfo", lambda host, port: [(2, 1, 6, "", ("93.184.216.34", 0))]
    )
    monkeypatch.setattr(httpx.Client, "get", fake_get)

    settings = Settings(
        page_fetcher_provider="http",
        allowed_retailer_hosts=["partner-shop.example"],
    )
    res = fetch_permitted_retailer_product(
        "https://partner-shop.example/products/tee.json", settings=settings
    )
    assert res.title == "Heritage Crew Tee"
    assert res.image_url == "https://cdn.partner-shop.example/tee.jpg"
    assert "cookie" not in seen_headers
    assert "authorization" not in seen_headers


def test_html_table_extractor_parses_mixed_labels_and_keeps_sleeve_linear() -> None:
    html = """
    <table>
      <tr><th>Size</th><th>Flat Chest (cm)</th><th>Sleeve (cm)</th></tr>
      <tr><td>XS/S</td><td>50 - 52</td><td>21</td></tr>
      <tr><td>M/L</td><td>54 - 56</td><td>22</td></tr>
    </table>
    """
    parsed = extract_chart_from_html(html)
    assert parsed is not None
    assert parsed.measurement_basis == "laid_flat"
    assert parsed.chart_kind == "garment"
    assert parsed.unit == "cm"
    assert parsed.rows[0]["size_label"] == "XS/S"
    assert parsed.rows[1]["sleeve_min"] == 22.0
    assert sanitize_text("<script>alert(1)</script> Cotton   Tee") == "alert(1) Cotton Tee"


def test_http_fetch_extracts_dress_jsonld_og_and_table_with_wildcard_allowlist(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    html = """
    <html>
      <head>
        <meta property="og:title" content="Meadow Silk Wrap Dress" />
        <meta property="og:image" content="https://cdn.atelier.example/wrap-dress.jpg" />
        <script type="application/ld+json">
          {
            "@type": "Product",
            "name": "Meadow Silk Wrap Dress",
            "brand": {"@type": "Brand", "name": "Atelier Studio"}
          }
        </script>
      </head>
      <body>
        <table><tr><th>Fabric</th><th>Care</th></tr><tr><td>Silk</td></tr></table>
        <table>
          <tr>
            <th>Size</th><th>Bust (cm)</th><th>Waist (cm)</th>
            <th>Hip (cm)</th><th>Length (cm)</th>
          </tr>
          <tr><td>S</td><td>84-88</td><td>66-70</td><td>90-94</td><td>114</td></tr>
          <tr><td>M</td><td>89-94</td><td>71-76</td><td>95-100</td><td>116</td></tr>
        </table>
      </body>
    </html>
    """

    def fake_get(self: httpx.Client, url: str, **kwargs: object) -> httpx.Response:
        return httpx.Response(
            status_code=200,
            headers={"content-type": "text/html; charset=utf-8"},
            text=html,
            request=httpx.Request("GET", url),
        )

    monkeypatch.setattr(
        "socket.getaddrinfo", lambda host, port: [(2, 1, 6, "", ("93.184.216.34", 0))]
    )
    monkeypatch.setattr(httpx.Client, "get", fake_get)

    settings = Settings(page_fetcher_provider="http", allowed_retailer_hosts=["*"])
    res = fetch_permitted_retailer_product(
        "https://shop.atelier.example/dresses/meadow-wrap-dress", settings=settings
    )
    assert res.category == "dress"
    assert res.brand == "Atelier Studio"
    assert res.title == "Meadow Silk Wrap Dress"
    assert res.image_url == "https://cdn.atelier.example/wrap-dress.jpg"
    assert res.chart_status == "ready"
    assert res.tryon_supported is True
    assert res.chart is not None and len(res.chart["rows"]) == 2  # type: ignore[arg-type]


def test_html_table_extractor_parses_shoes_without_inseam_unit_false_positive() -> None:
    shoe_html = """
    <table>
      <tr><th>Size</th><th>Foot Length (cm)</th></tr>
      <tr><td>US 8 / EU 41</td><td>25.5 - 26.0</td></tr>
      <tr><td>US 9 / EU 42</td><td>26.5 - 27.0</td></tr>
    </table>
    """
    shoe_parsed = extract_chart_from_html(shoe_html, category_hint="shoes")
    assert shoe_parsed is not None
    assert shoe_parsed.unit == "cm"
    assert shoe_parsed.rows[1]["size_label"] == "US 9 / EU 42"
    assert shoe_parsed.rows[1]["foot_length_min"] == 26.5

    trouser_html = """
    <table>
      <tr><th>Size</th><th>Waist</th><th>Hip</th><th>Inseam</th></tr>
      <tr><td>32</td><td>80-84</td><td>96-100</td><td>79</td></tr>
    </table>
    """
    trouser_parsed = extract_chart_from_html(trouser_html, category_hint="trousers")
    assert trouser_parsed is not None
    assert trouser_parsed.unit == "cm"  # 'inseam' does not trigger 'in' unit false-positive
    assert trouser_parsed.rows[0]["waist_min"] == 80.0
    assert trouser_parsed.rows[0]["inseam_min"] == 79.0
