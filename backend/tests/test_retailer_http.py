import httpx
import pytest
from app.core.config import Settings
from app.core.errors import AppError
from app.providers.extractors import extract_chart_from_html
from app.providers.retailer import (
    fetch_permitted_retailer_product,
    import_product_from_page_snapshot,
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


def test_nat64_ipv6_unwrapping_allows_public_and_blocks_loopback(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(
        "socket.getaddrinfo", lambda host, port: [(23, 1, 6, "", ("64:ff9b::3fd:a79e", 0, 0, 0))]
    )
    assert validate_public_url("https://amzn.in/d/06P9VZiI", check_dns=True)

    monkeypatch.setattr(
        "socket.getaddrinfo", lambda host, port: [(23, 1, 6, "", ("64:ff9b::127.0.0.1", 0, 0, 0))]
    )
    with pytest.raises(AppError) as err_nat_local:
        validate_public_url("https://amzn.in/d/06P9VZiI", check_dns=True)
    assert err_nat_local.value.code == "UNSAFE_URL"


def test_large_amazon_style_html_past_400kb_and_captcha_fallback(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    padding = "<!-- " + ("a" * 410_000) + " -->"
    rich_amazon_html = f"""
    <html>
      <head><title>Buy Test Anime Hoodie Online</title></head>
      <body>
        {padding}
        <a id="bylineInfo">Visit the Sample Brand Store</a>
        <h1 id="title"><span id="productTitle">Anime Print Unisex Hoodie</span></h1>
        <div id="corePriceDisplay_desktop_feature_div">
          <span class="a-price-symbol">₹</span><span class="a-price-whole">900</span>
        </div>
        <span id="acrPopover" title="4.8 out of 5 stars"></span>
        <span id="acrCustomerReviewText">(12)</span>
        <img
          id="landingImage"
          data-old-hires="https://cdn.example.com/hoodie-hires.jpg"
          src="https://cdn.example.com/hoodie.jpg"
        />
        <div id="productFactsDesktopExpander">
          Material composition 100% Cotton Fit type Regular
        </div>
        <table>
          <tr><th>Brand Size</th><th>Chest (in)</th><th>Length (in)</th></tr>
          <tr><td>S</td><td>38</td><td>28</td></tr>
          <tr><td>M</td><td>40</td><td>29</td></tr>
          <tr><td>L</td><td>42</td><td>30</td></tr>
        </table>
        <script>
          var opts = {{'variationValues': {{
            "size_name": ["S", "M", "L"],
            "color_name": ["Black"]
          }}}};
        </script>
      </body>
    </html>
    """

    def fake_get(self: httpx.Client, url: str, **kwargs: object) -> httpx.Response:
        return httpx.Response(
            status_code=200,
            headers={"content-type": "text/html; charset=utf-8"},
            text=rich_amazon_html,
            request=httpx.Request("GET", url),
        )

    monkeypatch.setattr(
        "socket.getaddrinfo", lambda host, port: [(2, 1, 6, "", ("93.184.216.34", 0))]
    )
    monkeypatch.setattr(httpx.Client, "get", fake_get)

    settings = Settings(page_fetcher_provider="http", allowed_retailer_hosts=["*"])
    res = fetch_permitted_retailer_product("https://amzn.in/d/06P9VZiI", settings=settings)
    assert res.title == "Anime Print Unisex Hoodie"
    assert res.brand == "Sample Brand"
    assert res.variant == "Black"
    assert res.category == "outerwear"
    assert res.details["retailer_name"] == "Amazon"
    assert res.details["price_text"] == "₹900"
    assert res.details["material"] == "100% Cotton"
    assert res.details["rating_text"] == "4.8 / 5 (12 reviews)"
    assert res.image_url == "https://cdn.example.com/hoodie-hires.jpg"
    assert res.stock_by_size == {"S": True, "M": True, "L": True}
    assert res.chart_status == "ready"
    assert res.chart is not None and len(res.chart["rows"]) == 3  # type: ignore[arg-type]

    def fake_captcha_get(self: httpx.Client, url: str, **kwargs: object) -> httpx.Response:
        captcha_html = (
            "<html><form action='/errors/validateCaptcha'><title>Amazon.in</title></form></html>"
        )
        return httpx.Response(
            status_code=200,
            headers={"content-type": "text/html"},
            text=captcha_html,
            request=httpx.Request("GET", url),
        )

    monkeypatch.setattr(httpx.Client, "get", fake_captcha_get)
    blocked = fetch_permitted_retailer_product("https://amzn.in/d/06P9VZiI", settings=settings)
    assert blocked.chart_status == "needs_chart"
    assert blocked.brand == "Amazon"
    assert "06P9VZiI" in blocked.title
    assert "interactive verification" in str(blocked.details["fetch_note"]).lower()


def test_import_page_snapshot_parses_plain_copied_text_and_table() -> None:
    pasted_text = "\n".join(
        [
            "Oversized Cotton Graphic Tee",
            "Brand: LoomCraft Studio",
            "₹899",
            "4.7 out of 5 stars (45 ratings)",
            "100% Cotton regular fit crew neck tee",
            "https://cdn.example.com/graphic-tee.jpg",
            "Size\tChest (in)",
            "S\t38",
            "M\t40",
            "L\t42",
        ]
    )
    settings = Settings(page_fetcher_provider="http", allowed_retailer_hosts=["*"])
    res = import_product_from_page_snapshot(
        "https://www.amazon.in/dp/B0CLDBWC24",
        settings=settings,
        html=pasted_text,
    )
    assert res.title == "Oversized Cotton Graphic Tee"
    assert res.brand == "LoomCraft Studio"
    assert res.details["price_text"] == "₹899"
    assert res.details["material"] == "100% Cotton"
    assert res.image_url == "https://cdn.example.com/graphic-tee.jpg"
    assert res.chart_status == "ready"
    assert res.chart is not None and len(res.chart["rows"]) == 3  # type: ignore[arg-type]


def test_next_data_productgroup_multi_og_and_shopify_enrichment(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from io import BytesIO

    from PIL import Image

    buf = BytesIO()
    Image.new("RGB", (120, 140), color=(18, 61, 50)).save(buf, format="PNG")
    png_bytes = buf.getvalue()

    html_next = """
    <html>
      <head>
        <meta property="og:image" content="https://cdn.shop.example/og-1.png" />
        <meta property="og:image" content="https://cdn.shop.example/og-2.png" />
        <script type="application/ld+json">
          {
            "@type": "ProductGroup",
            "name": "Heavy Knit Overshirt",
            "brand": [{"@type": "Brand", "name": "Nordic Loom"}],
            "image": [{"@type": "ImageObject", "contentUrl": "https://cdn.shop.example/ld-1.png"}],
            "hasVariant": [
              {
                "color": "Sage",
                "size": "M",
                "image": "https://cdn.shop.example/var-1.png",
                "offers": {"priceCurrency": "USD", "price": "68", "availability": "https://schema.org/InStock"}
              },
              {
                "size": "L",
                "offers": {"priceCurrency": "USD", "price": "68", "availability": "https://schema.org/OutOfStock"}
              }
            ]
          }
        </script>
        <script id="__NEXT_DATA__" type="application/json">
          {
            "props":{"pageProps":{"product":{
              "material":"100% Cotton","averageRating":4.9,"ratingCount":31
            }}}
          }
        </script>
      </head>
      <body>
        <table>
          <tr><th>Size</th><th>Chest (cm)</th></tr>
          <tr><td>M</td><td>98-102</td></tr>
          <tr><td>L</td><td>103-108</td></tr>
        </table>
      </body>
    </html>
    """

    def fake_get(self: httpx.Client, url: str, **kwargs: object) -> httpx.Response:
        if url.endswith(".png"):
            # Image #1 rejects cross-origin Referer and succeeds cleanly without Referer
            if "referer" in {k.lower() for k in self.headers.keys()}:
                return httpx.Response(status_code=403, request=httpx.Request("GET", url))
            return httpx.Response(
                status_code=200,
                headers={"content-type": "image/png"},
                content=png_bytes,
                request=httpx.Request("GET", url),
            )
        return httpx.Response(
            status_code=200,
            headers={"content-type": "text/html; charset=utf-8"},
            text=html_next,
            request=httpx.Request("GET", url),
        )

    monkeypatch.setattr(
        "socket.getaddrinfo", lambda host, port: [(2, 1, 6, "", ("93.184.216.34", 0))]
    )
    monkeypatch.setattr(httpx.Client, "get", fake_get)

    settings = Settings(page_fetcher_provider="http", allowed_retailer_hosts=["*"])
    res = fetch_permitted_retailer_product(
        "https://shop.example/items/heavy-knit-overshirt", settings=settings
    )
    assert res.title == "Heavy Knit Overshirt"
    assert res.brand == "Nordic Loom"
    assert res.variant == "Sage"
    assert res.details["price_text"] == "$68"
    assert res.details["material"] == "100% Cotton"
    assert res.details["rating_text"] == "4.9 / 5 (31 reviews)"
    assert res.stock_by_size == {"M": True, "L": False}
    assert len(res.details["gallery_urls"]) >= 4
    assert res.image_bytes_b64 is not None


def test_shopify_json_enrichment_fills_missing_gallery_price_and_chart(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from io import BytesIO

    from PIL import Image

    buf = BytesIO()
    Image.new("RGB", (120, 140), color=(36, 105, 87)).save(buf, format="PNG")
    png_bytes = buf.getvalue()

    html_shell = """
    <html>
      <head><title>Alpine Merino Crew Tee — TrailThread</title></head>
      <body><h1>Alpine Merino Crew Tee</h1></body>
    </html>
    """
    shopify_payload = {
        "product": {
            "title": "Alpine Merino Crew Tee",
            "vendor": "TrailThread",
            "product_type": "T-Shirt",
            "body_html": (
                "<p>100% Merino Wool midweight knit.</p>"
                "<table><tr><th>Size</th><th>Chest (cm)</th></tr>"
                "<tr><td>S</td><td>92-96</td></tr>"
                "<tr><td>M</td><td>98-102</td></tr></table>"
            ),
            "images": [
                {"src": "https://cdn.trailthread.example/tee-front.png"},
                {"src": "https://cdn.trailthread.example/tee-back.png"},
            ],
            "currency": "USD",
            "options": [{"name": "Size", "values": ["S", "M"]}],
            "variants": [
                {"option1": "S", "price": "54.00", "available": True},
                {"option1": "M", "price": "54.00", "available": False},
            ],
        }
    }

    def fake_get(self: httpx.Client, url: str, **kwargs: object) -> httpx.Response:
        if url.endswith(".json"):
            return httpx.Response(
                status_code=200,
                headers={"content-type": "application/json"},
                json=shopify_payload,
                request=httpx.Request("GET", url),
            )
        if url.endswith(".png"):
            return httpx.Response(
                status_code=200,
                headers={"content-type": "image/png"},
                content=png_bytes,
                request=httpx.Request("GET", url),
            )
        return httpx.Response(
            status_code=200,
            headers={"content-type": "text/html"},
            text=html_shell,
            request=httpx.Request("GET", url),
        )

    monkeypatch.setattr(
        "socket.getaddrinfo", lambda host, port: [(2, 1, 6, "", ("93.184.216.34", 0))]
    )
    monkeypatch.setattr(httpx.Client, "get", fake_get)

    settings = Settings(page_fetcher_provider="http", allowed_retailer_hosts=["*"])
    res = fetch_permitted_retailer_product(
        "https://trailthread.example/products/alpine-merino-crew-tee", settings=settings
    )
    assert res.brand == "TrailThread"
    assert res.details["price_text"] == "$54.00"
    assert res.details["material"] == "100% Merino Wool"
    assert res.stock_by_size == {"S": True, "M": False}
    assert res.chart_status == "ready"
    assert len(res.details["gallery_urls"]) == 2
    assert res.image_bytes_b64 is not None


def test_nested_product_gallery_and_variants() -> None:
    import json

    from app.providers.retailer import extract_product_from_html

    product = {
        "@type": "ProductGroup",
        "name": "Boxy cotton shirt",
        "image": [f"/images/{i}.jpg" for i in range(9)],
        "hasVariant": [{"color": "Blue", "image": ["/blue.jpg", "/images/0.jpg"], "size": "M"}],
        "offers": {"price": "80", "listPrice": "100", "availability": "https://schema.org/InStock"},
    }
    payload = json.dumps({"mainEntity": product})
    result = extract_product_from_html(
        f'<script type="application/ld+json">{payload}</script>',
        current_url="https://store.example/boxy",
        canonical_key="shirt",
        host_label="Store",
        fallback_title="Fallback",
        download_image=False,
    )
    assert len(result.details["gallery_urls"]) == 10
    assert result.details["attributes"]["Discount"] == "20%"
    assert result.details["attributes"]["Original price"] == "100"
    assert result.details["colour_images"] == {"Blue": "https://store.example/blue.jpg"}
