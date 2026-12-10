from app.main import create_app
from fastapi.testclient import TestClient


def test_phase0_mock_login_guest_and_me_flow() -> None:
    client = TestClient(create_app())

    unauth = client.get("/api/me")
    assert unauth.status_code == 401
    assert unauth.json()["code"] == "UNAUTHENTICATED"

    guest_res = client.post("/api/auth/guest")
    assert guest_res.status_code == 200
    assert guest_res.json()["is_guest"] is True

    me_res = client.get("/api/me")
    assert me_res.status_code == 200
    assert me_res.json()["is_guest"] is True

    logout_res = client.post("/api/auth/logout")
    assert logout_res.status_code == 200

    login_res = client.post(
        "/api/auth/login",
        json={"email": "alex@example.com", "password": "correct-horse-battery"},
    )
    assert login_res.status_code == 200
    body = login_res.json()
    assert body["email"] == "alex@example.com"
    assert body["is_guest"] is False

    me_after = client.get("/api/me")
    assert me_after.status_code == 200
    assert me_after.json()["email"] == "alex@example.com"


def test_invalid_email_returns_generic_error() -> None:
    client = TestClient(create_app())
    res = client.post(
        "/api/auth/login",
        json={"email": "not-an-email", "password": "longenoughpassword"},
    )
    assert res.status_code == 401
    assert res.json()["code"] == "INVALID_CREDENTIALS"
    assert "does not exist" not in res.json()["message"].lower()
