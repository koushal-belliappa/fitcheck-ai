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
    app = create_app(Settings(serve_frontend=True, frontend_dist_dir=str(dist)))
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
    app = create_app(Settings(serve_frontend=True, frontend_dist_dir=str(dist)))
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

    app = create_app(Settings(serve_frontend=True, frontend_dist_dir=str(dist)))
    client = TestClient(app)

    res = client.get("/../secret.txt")
    assert res.status_code == 200
    assert "do-not-expose" not in res.text
    assert "FitCheck SPA" in res.text
