import ast
from pathlib import Path

from app.main import create_app
from fastapi.testclient import TestClient


def test_health_endpoint_reports_mock_providers() -> None:
    client = TestClient(create_app())
    response = client.get("/api/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["app_name"] == "FitCheck AI"
    assert payload["providers"] == {
        "page_fetcher": "mock",
        "chart_extractor": "mock",
        "review_signal": "mock",
        "tryon": "mock",
        "style_notes": "mock",
        "object_storage": "mock",
        "mailer": "mock",
    }


def test_security_headers_present() -> None:
    client = TestClient(create_app())
    response = client.get("/api/health")
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"


def test_validation_error_uses_stable_error_shape() -> None:
    client = TestClient(create_app())
    response = client.post("/api/auth/login", json={"email": "a", "password": "123"})
    assert response.status_code == 422
    payload = response.json()
    assert set(payload.keys()) == {"code", "message", "hint"}
    assert payload["code"] == "VALIDATION_ERROR"


def test_fit_engine_has_no_web_or_llm_imports() -> None:
    fit_engine_dir = Path(__file__).resolve().parents[1] / "app" / "domain" / "fit_engine"
    forbidden = {"fastapi", "starlette", "sqlalchemy", "httpx", "requests", "openai", "anthropic"}
    for py_file in fit_engine_dir.rglob("*.py"):
        tree = ast.parse(py_file.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                names = {alias.name.split(".")[0] for alias in node.names}
                assert names.isdisjoint(forbidden), f"Forbidden import in {py_file}: {names}"
            elif isinstance(node, ast.ImportFrom) and node.module:
                root_pkg = node.module.split(".")[0]
                assert root_pkg not in forbidden, f"Forbidden import in {py_file}: {root_pkg}"
