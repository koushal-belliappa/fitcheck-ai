import base64
import hashlib
import hmac
import json
import secrets

from fastapi import APIRouter, Cookie, Response

from app.core.config import get_settings
from app.core.errors import AppError
from app.schemas.auth import AuthUserResponse, LoginRequest

router = APIRouter(prefix="/api/auth", tags=["auth"])
me_router = APIRouter(tags=["auth"])

SESSION_COOKIE_NAME = "fitcheck_session"


def _sign_session(payload: dict[str, object]) -> str:
    secret = get_settings().session_secret.encode("utf-8")
    raw = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    encoded = base64.urlsafe_b64encode(raw).decode("ascii")
    sig = hmac.new(secret, encoded.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{encoded}.{sig}"


def _verify_session(token: str | None) -> dict[str, object] | None:
    if not token or "." not in token:
        return None
    encoded, sig = token.rsplit(".", 1)
    secret = get_settings().session_secret.encode("utf-8")
    expected = hmac.new(secret, encoded.encode("ascii"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected):
        return None
    try:
        raw = base64.urlsafe_b64decode(encoded.encode("ascii"))
        data = json.loads(raw.decode("utf-8"))
        return data if isinstance(data, dict) else None
    except Exception:
        return None


def _set_session_cookie(response: Response, payload: dict[str, object]) -> None:
    settings = get_settings()
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=_sign_session(payload),
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
        max_age=60 * 60 * 24,
    )


@router.post("/login", response_model=AuthUserResponse)
def mock_login(body: LoginRequest, response: Response) -> AuthUserResponse:
    """Phase 0 mocked sign-in endpoint (replaced with DB + Argon2id in Phase 3)."""
    email = body.email.strip().lower()
    if "@" not in email or "." not in email.split("@", 1)[-1]:
        raise AppError(
            code="INVALID_CREDENTIALS",
            message="Email or password did not match.",
            hint="Check your email format and password, or continue as guest.",
            status_code=401,
        )

    user = AuthUserResponse(
        id=f"mock-{hashlib.sha256(email.encode('utf-8')).hexdigest()[:12]}",
        email=email,
        is_guest=False,
        display_name=email.split("@", 1)[0],
    )
    _set_session_cookie(response, user.model_dump())
    return user


@router.post("/guest", response_model=AuthUserResponse)
def mock_guest_session(response: Response) -> AuthUserResponse:
    """Phase 0 guest sign-in session (guest cannot save profiles or history)."""
    user = AuthUserResponse(
        id=f"guest-{secrets.token_hex(6)}",
        email=None,
        is_guest=True,
        display_name="Guest",
    )
    _set_session_cookie(response, user.model_dump())
    return user


@router.post("/logout")
def logout(response: Response) -> dict[str, bool]:
    response.delete_cookie(key=SESSION_COOKIE_NAME, path="/")
    return {"ok": True}


@me_router.get("/api/me", response_model=AuthUserResponse)
def get_me(
    fitcheck_session: str | None = Cookie(default=None),
) -> AuthUserResponse:
    data = _verify_session(fitcheck_session)
    if data is None:
        raise AppError(
            code="UNAUTHENTICATED",
            message="No active session.",
            hint="Sign in or continue as guest to start checking sizes.",
            status_code=401,
        )
    return AuthUserResponse.model_validate(data)
