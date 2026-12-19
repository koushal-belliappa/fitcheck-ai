from pathlib import Path

from app.core.config import Settings
from app.main import create_app
from fastapi.testclient import TestClient


def _make_dist(tmp_path: Path) -> Path:
    dist = tmp_path / "dist"
    assets = dist / "assets"
    assets.mkdir(parents=True)
    (dist / "index.html").write_text("<!doctype html><html><body>FitCheck SPA</body></html>")
    (dist / "landing.html").write_text(
        "<!doctype html><html><body>Prerendered Front Page</body></html>"
    )
    (dist / "theme-init.js").write_text("console.log('theme');")
    (assets / "app-123.js").write_text("export default 1;")
    return dist


def test_combined_server_serves_spa_assets_and_api(tmp_path: Path) -> None:
    dist = _make_dist(tmp_path)
    app = create_app(
        Settings(
            serve_frontend=True,
            frontend_dist_dir=str(dist),
            database_url=f"sqlite:///{tmp_path.as_posix()}/spa.db",
        )
    )
    client = TestClient(app)

    root_res = client.get("/")
    assert root_res.status_code == 200
    assert "Prerendered Front Page" in root_res.text
    assert root_res.headers["cache-control"] == "no-cache"
    assert "script-src 'self'" in root_res.headers["content-security-policy"]

    spa_route = client.get("/signin")
    assert spa_route.status_code == 200
    assert "FitCheck SPA" in spa_route.text

    asset_res = client.get("/assets/app-123.js")
    assert asset_res.status_code == 200
    assert asset_res.headers["cache-control"] == "public, max-age=31536000, immutable"

    health_res = client.get("/api/health")
    assert health_res.status_code == 200
    assert health_res.json()["status"] == "ok"
    assert health_res.headers["content-security-policy"].startswith("default-src 'none'")


def test_unknown_api_routes_return_json_404_not_spa(tmp_path: Path) -> None:
    dist = _make_dist(tmp_path)
    app = create_app(
        Settings(
            serve_frontend=True,
            frontend_dist_dir=str(dist),
            database_url=f"sqlite:///{tmp_path.as_posix()}/spa.db",
        )
    )
    client = TestClient(app)

    res = client.get("/api/does-not-exist")
    assert res.status_code == 404
    assert res.json()["code"] == "API_NOT_FOUND"

    exact_api = client.get("/api")
    assert exact_api.status_code == 404
    assert exact_api.json()["code"] == "API_NOT_FOUND"


def test_static_handler_blocks_path_traversal(tmp_path: Path) -> None:
    dist = _make_dist(tmp_path)
    secret = tmp_path / "secret.txt"
    secret.write_text("do-not-expose")

    app = create_app(
        Settings(
            serve_frontend=True,
            frontend_dist_dir=str(dist),
            database_url=f"sqlite:///{tmp_path.as_posix()}/spa.db",
        )
    )
    client = TestClient(app)

    res = client.get("/../secret.txt")
    assert res.status_code == 200
    assert "do-not-expose" not in res.text
    assert "FitCheck SPA" in res.text


def test_login_spa_route_docs_openapi_and_missing_assets_404(tmp_path: Path) -> None:
    dist = _make_dist(tmp_path)
    app = create_app(
        Settings(
            serve_frontend=True,
            frontend_dist_dir=str(dist),
            database_url=f"sqlite:///{tmp_path.as_posix()}/spa.db",
        )
    )
    client = TestClient(app)

    # Direct navigation and refresh on React routes like /login serve SPA index.html
    login_res = client.get("/login")
    assert login_res.status_code == 200
    assert "FitCheck SPA" in login_res.text

    # /docs and /openapi.json remain working
    docs_res = client.get("/docs")
    assert docs_res.status_code == 200
    assert "swagger-ui" in docs_res.text.lower()

    openapi_res = client.get("/openapi.json")
    assert openapi_res.status_code == 200
    assert "/api/v1/recommendations" in openapi_res.json().get("paths", {})

    # Missing assets return 404 instead of falling back to index.html
    for missing in [
        "/assets/missing-chunk.js",
        "/brand/does-not-exist.svg",
        "/fonts/missing.woff2",
        "/missing.css",
    ]:
        miss_res = client.get(missing)
        assert miss_res.status_code == 404, (
            f"Expected 404 for {missing}, got {miss_res.status_code}"
        )
        assert miss_res.json()["code"] == "ASSET_NOT_FOUND"

    # Unknown v1 API route returns structured OpenAPI JSON 404
    v1_miss = client.get("/api/v1/does-not-exist")
    assert v1_miss.status_code == 404
    assert v1_miss.json()["error"]["code"] == "API_NOT_FOUND"


def test_vercel_settings_defaults_and_postgres_scheme(monkeypatch) -> None:
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setenv("VERCEL_ENV", "production")
    monkeypatch.setenv("VERCEL_URL", "fitcheck-ai-preview.vercel.app")
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setenv("POSTGRES_URL", "postgres://user:pass@host.neon.tech/fitcheck")
    monkeypatch.delenv("SERVE_FRONTEND", raising=False)
    monkeypatch.delenv("COOKIE_SECURE", raising=False)
    monkeypatch.delenv("APP_ENV", raising=False)

    cfg = Settings.from_env()
    assert cfg.app_env == "production"
    assert cfg.serve_frontend is False
    assert cfg.cookie_secure is True
    assert cfg.database_url == "postgresql://user:pass@host.neon.tech/fitcheck"
    assert cfg.temp_storage_dir.endswith("fitcheck_temp")
    assert "https://fitcheck-ai-preview.vercel.app" in cfg.cors_origins

    monkeypatch.delenv("POSTGRES_URL", raising=False)
    fallback_cfg = Settings.from_env()
    assert fallback_cfg.database_url.startswith("sqlite:///")
    assert fallback_cfg.database_url.endswith("/fitcheck.db")


def test_gallery_and_google_photos_allowed_only_as_images() -> None:
    from app.core.security import SPA_CSP

    assert "img-src 'self' data: blob: https:;" in SPA_CSP
    assert "script-src 'self';" in SPA_CSP
    assert "connect-src 'self';" in SPA_CSP
