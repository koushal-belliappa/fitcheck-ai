import hashlib
import hmac
import re
import secrets
from datetime import UTC, datetime, timedelta
from typing import Literal
from urllib.parse import urlencode

import httpx
from fastapi import (
    APIRouter,
    Depends,
    Request,
    Response,
)
from fastapi.responses import RedirectResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.shared import (
    EPHEMERAL_RESET_COOKIE,
    EPHEMERAL_SESSION_VERSION,
    GOOGLE_OAUTH_COOKIE,
    PHONE_CLEAN_RE,
    _as_utc,
    _create_session_row,
    _get_db,
    _get_settings,
    _google_signin_mode,
    _hash_password,
    _is_ephemeral_runtime,
    _migrate_guest_workspace,
    _normalize_username,
    _require_auth,
    _require_csrf,
    _resolve_google_redirect_uri,
    _resolve_or_init_session,
    _session_payload,
    _set_cookie,
    _sign_ephemeral_claims,
    _unsign_ephemeral_claims,
    _user_has_password,
    _utcnow,
    _validate_dob,
    _verify_password,
)
from app.core.config import Settings
from app.core.errors import AppError
from app.core.telemetry import log_safe_event
from app.models.v1_models import (
    PasswordResetTokenRow,
    SessionRow,
    UserRow,
)
from app.providers.registry import build_provider_registry
from app.providers.retailer import (
    sanitize_text,
)
from app.schemas.v1 import (
    AuthLoginRequest,
    AuthRegisterRequest,
    ChangePasswordRequest,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    ResetPasswordRequest,
    ResetPasswordResponse,
    SessionResponse,
    UpdateAccountRequest,
    VerifyResetCodeRequest,
    VerifyResetCodeResponse,
)

router = APIRouter()

# ---------------- Session & Auth Helpers ----------------


def _normalize_email(raw: str | None) -> str | None:
    if not raw:
        return None
    cleaned = raw.strip().lower()
    if "@" not in cleaned or any(ch.isspace() for ch in cleaned):
        return None
    local, domain = cleaned.split("@", 1)
    if not local or "." not in domain:
        return None
    domain_parts = domain.split(".")
    if any(not part for part in domain_parts):
        return None
    return cleaned


def _normalize_phone(raw: str | None) -> str | None:
    if not raw:
        return None
    stripped = re.sub(r"[\s\-().]+", "", raw.strip())
    if stripped.startswith("00") and len(stripped) > 4:
        stripped = f"+{stripped[2:]}"
    if not PHONE_CLEAN_RE.fullmatch(stripped):
        return None
    return stripped


def _classify_identifier(raw: str | None) -> tuple[Literal["email", "phone"] | None, str | None]:
    if not raw or not raw.strip():
        return None, None
    trimmed = raw.strip()
    if "@" in trimmed:
        norm_email = _normalize_email(trimmed)
        return ("email", norm_email) if norm_email else (None, None)
    norm_phone = _normalize_phone(trimmed)
    return ("phone", norm_phone) if norm_phone else (None, None)


def _mask_destination(channel: Literal["email", "phone"], normalized: str) -> str:
    if channel == "email":
        local, domain = normalized.split("@", 1)
        prefix = local[:2] if len(local) >= 2 else local[:1]
        return f"{prefix}***@{domain}"
    tail = normalized[-4:]
    return f"+•••{tail}" if normalized.startswith("+") else f"•••{tail}"


def _hash_reset_secret(raw_value: str, settings: Settings) -> str:
    return hmac.new(
        settings.session_secret.encode("utf-8"),
        raw_value.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def _find_user_by_channel(
    db: Session, channel: Literal["email", "phone"], normalized: str
) -> UserRow | None:
    if channel == "email":
        return db.scalar(select(UserRow).where(UserRow.email == normalized))
    return db.scalar(select(UserRow).where(UserRow.phone == normalized))


def _set_ephemeral_reset_cookie(
    response: Response,
    token_row: PasswordResetTokenRow,
    settings: Settings,
    user: UserRow,
    *,
    channel: str,
    normalized: str,
) -> None:
    if not _is_ephemeral_runtime(settings):
        return
    exp_dt = _as_utc(token_row.expires_at) or (_utcnow() + timedelta(minutes=15))
    claims = {
        "ver": EPHEMERAL_SESSION_VERSION,
        "tid": token_row.id,
        "uid": user.id,
        "email": user.email,
        "phone": user.phone,
        "display_name": user.display_name,
        "channel": channel,
        "norm": normalized,
        "masked": token_row.destination_masked,
        "code_hash": token_row.code_hash,
        "reset_token_hash": token_row.reset_token_hash,
        "attempts": token_row.attempts,
        "used": token_row.used,
        "exp_ts": exp_dt.timestamp(),
    }
    response.set_cookie(
        key=EPHEMERAL_RESET_COOKIE,
        value=_sign_ephemeral_claims(claims, settings),
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/api/v1/auth/password",
        max_age=900,
    )


def _hydrate_ephemeral_reset_row(
    request: Request,
    db: Session,
    settings: Settings,
    *,
    channel: str | None = None,
    normalized: str | None = None,
    reset_token_hash: str | None = None,
) -> PasswordResetTokenRow | None:
    if not _is_ephemeral_runtime(settings):
        return None
    claims = _unsign_ephemeral_claims(request.cookies.get(EPHEMERAL_RESET_COOKIE), settings)
    if not claims or claims.get("used"):
        return None
    if claims.get("ver") != EPHEMERAL_SESSION_VERSION:
        return None
    exp_ts = claims.get("exp_ts")
    if not isinstance(exp_ts, (int, float)) or exp_ts <= _utcnow().timestamp():
        return None
    if channel and normalized:
        if claims.get("channel") != channel or claims.get("norm") != normalized:
            return None
    elif reset_token_hash:
        tok_hash = claims.get("reset_token_hash")
        if not isinstance(tok_hash, str) or not hmac.compare_digest(tok_hash, reset_token_hash):
            return None
    else:
        return None

    uid = claims.get("uid")
    tid = claims.get("tid")
    code_hash = claims.get("code_hash")
    if not isinstance(uid, str) or not isinstance(tid, str) or not isinstance(code_hash, str):
        return None

    user = db.get(UserRow, uid)
    if user is None:
        email = claims.get("email") if isinstance(claims.get("email"), str) else None
        phone = claims.get("phone") if isinstance(claims.get("phone"), str) else None
        if email is None and phone is None:
            return None
        display = claims.get("display_name")
        user = UserRow(
            id=uid,
            email=email,
            phone=phone,
            password_hash="__ephemeral_session_only__",
            display_name=str(display or "Shopper"),
        )
        db.add(user)
        db.commit()

    existing_tok = db.get(PasswordResetTokenRow, tid)
    if existing_tok is not None:
        return existing_tok

    tok = PasswordResetTokenRow(
        id=tid,
        user_id=user.id,
        delivery_channel=str(claims.get("channel") or "email"),
        destination_masked=str(claims.get("masked") or ""),
        code_hash=code_hash,
        reset_token_hash=(
            claims.get("reset_token_hash")
            if isinstance(claims.get("reset_token_hash"), str)
            else None
        ),
        attempts=int(claims.get("attempts") or 0),
        used=bool(claims.get("used", False)),
        expires_at=datetime.fromtimestamp(float(exp_ts), tz=UTC),
    )
    db.add(tok)
    db.commit()
    db.refresh(tok)
    return tok


def _clear_rate_limits_for_user(request: Request, user: UserRow) -> None:
    rate_map: dict[str, list[float]] = getattr(request.app.state, "login_failures", {})
    for key in (user.email, user.phone):
        if key:
            rate_map.pop(key, None)


# ---------------- Session & Auth ----------------


@router.get("/session", response_model=SessionResponse)
def get_session(
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
) -> SessionResponse:
    sess = _resolve_or_init_session(request, response, db)
    return _session_payload(sess, db, _get_settings(request))


@router.post("/auth/register", response_model=SessionResponse, status_code=201)
def register_account(
    body: AuthRegisterRequest,
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> SessionResponse:
    raw_email = body.email.strip() if body.email else ""
    raw_phone = body.phone.strip() if body.phone else ""
    if not raw_email and not raw_phone:
        raise AppError(
            code="VALIDATION_ERROR",
            message="Enter an email address or phone number.",
            field="email",
            status_code=422,
        )

    email: str | None = None
    if raw_email:
        email = _normalize_email(raw_email)
        if email is None:
            raise AppError(
                code="INVALID_EMAIL",
                message="Enter a valid email address.",
                field="email",
                status_code=422,
            )
        if db.scalar(select(UserRow).where(UserRow.email == email)) is not None:
            raise AppError(
                code="ACCOUNT_EXISTS",
                message="An account with this email already exists. Try signing in instead.",
                field="email",
                status_code=409,
            )

    phone: str | None = None
    if raw_phone:
        phone = _normalize_phone(raw_phone)
        if phone is None:
            raise AppError(
                code="INVALID_PHONE",
                message="Enter a valid phone number (7–15 digits, optional + country code).",
                field="phone",
                status_code=422,
            )
        if db.scalar(select(UserRow).where(UserRow.phone == phone)) is not None:
            raise AppError(
                code="ACCOUNT_EXISTS",
                message="An account with this phone number already exists. Try signing in instead.",
                field="phone",
                status_code=409,
            )

    username: str | None = None
    if body.username and body.username.strip():
        username = _normalize_username(body.username)
        if db.scalar(select(UserRow).where(UserRow.username == username)) is not None:
            raise AppError(
                code="USERNAME_TAKEN",
                message="That username is already taken.",
                field="username",
                status_code=409,
            )

    date_of_birth: str | None = None
    if body.date_of_birth and body.date_of_birth.strip():
        date_of_birth = _validate_dob(body.date_of_birth)

    clean_full_name = sanitize_text(body.full_name or "", max_len=100)
    display_name = clean_full_name or (
        username
        or (email.split("@", 1)[0] if email else f"Shopper ••{phone[-4:]}" if phone else "Shopper")
    )
    user = UserRow(
        id=f"usr-{secrets.token_hex(10)}",
        email=email,
        phone=phone,
        username=username,
        date_of_birth=date_of_birth,
        auth_provider="password",
        password_hash=_hash_password(body.password),
        display_name=display_name,
    )
    db.add(user)
    db.commit()

    if sess.is_guest:
        _migrate_guest_workspace(db, sess.id, user.id)

    settings = _get_settings(request)
    new_sess = _create_session_row(db, settings, user_id=user.id, is_guest=False, persistent=True)
    db.delete(sess)
    db.commit()
    _set_cookie(
        response,
        new_sess.id,
        settings,
        is_guest=False,
        persistent=True,
        session_row=new_sess,
        user=user,
    )
    log_safe_event("auth_register", route="/api/v1/auth/register", outcome="created")
    return _session_payload(new_sess, db, settings)


@router.post("/auth/login", response_model=SessionResponse)
def login_account(
    body: AuthLoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> SessionResponse:
    raw_identifier = (body.identifier or body.email or body.phone or "").strip()
    if len(raw_identifier) < 3:
        raise AppError(
            code="VALIDATION_ERROR",
            message="Enter your email address or phone number.",
            field="identifier",
            status_code=422,
        )

    channel, normalized = _classify_identifier(raw_identifier)
    rate_key = normalized or raw_identifier.lower()
    rate_map: dict[str, list[float]] = request.app.state.login_failures
    now_ts = _utcnow().timestamp()
    recent_failures = [t for t in rate_map.get(rate_key, []) if now_ts - t < 300]
    if len(recent_failures) >= 5:
        raise AppError(
            code="RATE_LIMITED",
            message="Too many sign-in attempts. Wait 5 minutes before trying again.",
            field=None,
            status_code=429,
        )

    user = (
        _find_user_by_channel(db, channel, normalized)
        if channel is not None and normalized is not None
        else None
    )
    if (
        user is None
        or user.password_hash == "__ephemeral_session_only__"
        or not _verify_password(body.password, user.password_hash)
    ):
        recent_failures.append(now_ts)
        rate_map[rate_key] = recent_failures
        raise AppError(
            code="INVALID_CREDENTIALS",
            message="Email, phone number, or password did not match.",
            field=None,
            status_code=401,
        )

    rate_map.pop(rate_key, None)
    if sess.is_guest:
        _migrate_guest_workspace(db, sess.id, user.id)

    settings = _get_settings(request)
    new_sess = _create_session_row(
        db, settings, user_id=user.id, is_guest=False, persistent=body.remember_me
    )
    db.delete(sess)
    db.commit()
    _set_cookie(
        response,
        new_sess.id,
        settings,
        is_guest=False,
        persistent=body.remember_me,
        session_row=new_sess,
        user=user,
    )
    log_safe_event("auth_login", route="/api/v1/auth/login", outcome="authenticated")
    return _session_payload(new_sess, db, settings)


@router.post("/auth/logout", response_model=SessionResponse)
def logout_account(
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> SessionResponse:
    settings = _get_settings(request)
    db.delete(sess)
    db.commit()
    fresh_guest = _create_session_row(db, settings, user_id=None, is_guest=True)
    _set_cookie(response, fresh_guest.id, settings, is_guest=True, session_row=fresh_guest)
    return _session_payload(fresh_guest, db, settings)


@router.post("/auth/password/forgot", response_model=ForgotPasswordResponse)
def forgot_password(
    body: ForgotPasswordRequest,
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),  # noqa: ARG001 - enforces active session & CSRF
) -> ForgotPasswordResponse:
    channel, normalized = _classify_identifier(body.identifier)
    if channel is None or normalized is None:
        raise AppError(
            code="INVALID_IDENTIFIER",
            message="Enter a valid email address or phone number.",
            field="identifier",
            status_code=422,
        )

    settings = _get_settings(request)
    reset_rate_map: dict[str, list[float]] = getattr(request.app.state, "reset_requests", {})
    now = _utcnow()
    now_ts = now.timestamp()
    recent_req = [t for t in reset_rate_map.get(normalized, []) if now_ts - t < 300]
    if len(recent_req) >= 5:
        raise AppError(
            code="RATE_LIMITED",
            message="Too many verification code requests. Wait 5 minutes before trying again.",
            field=None,
            status_code=429,
        )
    recent_req.append(now_ts)
    reset_rate_map[normalized] = recent_req

    masked = _mask_destination(channel, normalized)
    raw_code = f"{secrets.randbelow(1_000_000):06d}"
    user = _find_user_by_channel(db, channel, normalized)
    if user is not None:
        prior_rows = db.scalars(
            select(PasswordResetTokenRow).where(
                PasswordResetTokenRow.user_id == user.id,
                PasswordResetTokenRow.used.is_(False),
            )
        ).all()
        for row in prior_rows:
            row.used = True

        token_row = PasswordResetTokenRow(
            id=f"rstotp-{secrets.token_hex(8)}",
            user_id=user.id,
            delivery_channel=channel,
            destination_masked=masked,
            code_hash=_hash_reset_secret(raw_code, settings),
            reset_token_hash=None,
            attempts=0,
            used=False,
            expires_at=now + timedelta(minutes=15),
        )
        db.add(token_row)
        db.commit()
        db.refresh(token_row)

        providers = build_provider_registry(settings)
        providers.mailer.send(
            normalized,
            "FitCheck AI password reset code",
            f"Your FitCheck AI 6-digit password reset code is {raw_code}. Expires in 15 minutes.",
        )
        _set_ephemeral_reset_cookie(
            response, token_row, settings, user, channel=channel, normalized=normalized
        )

    log_safe_event("password_reset_requested", route="/api/v1/auth/password/forgot", outcome="sent")
    return ForgotPasswordResponse(
        sent=True,
        delivery_channel=channel,
        masked_destination=masked,
        code_length=6,
        expires_in_seconds=900,
        dev_preview_code=raw_code if settings.mailer_provider == "mock" else None,
    )


@router.post("/auth/password/verify-code", response_model=VerifyResetCodeResponse)
def verify_reset_code(
    body: VerifyResetCodeRequest,
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),  # noqa: ARG001 - enforces active session & CSRF
) -> VerifyResetCodeResponse:
    channel, normalized = _classify_identifier(body.identifier)
    digits = re.sub(r"\D", "", body.code)
    if channel is None or normalized is None:
        raise AppError(
            code="INVALID_IDENTIFIER",
            message="Enter a valid email address or phone number.",
            field="identifier",
            status_code=422,
        )
    if len(digits) != 6:
        raise AppError(
            code="OTP_INVALID",
            message="Enter the 6-digit verification code.",
            field="code",
            status_code=400,
        )

    settings = _get_settings(request)
    user = _find_user_by_channel(db, channel, normalized)
    token_row: PasswordResetTokenRow | None = None
    if user is not None:
        token_row = db.scalar(
            select(PasswordResetTokenRow)
            .where(
                PasswordResetTokenRow.user_id == user.id,
                PasswordResetTokenRow.used.is_(False),
            )
            .order_by(PasswordResetTokenRow.created_at.desc())
        )
    if token_row is None:
        token_row = _hydrate_ephemeral_reset_row(
            request, db, settings, channel=channel, normalized=normalized
        )
        if token_row is not None and user is None:
            user = db.get(UserRow, token_row.user_id)

    if token_row is None or user is None:
        raise AppError(
            code="OTP_INVALID",
            message="That verification code did not match or expired. Request a fresh code.",
            field="code",
            status_code=400,
        )

    exp = _as_utc(token_row.expires_at)
    if exp is None or exp <= _utcnow():
        token_row.used = True
        db.commit()
        raise AppError(
            code="OTP_EXPIRED",
            message="This verification code has expired. Request a new code.",
            field="code",
            status_code=410,
        )

    if token_row.attempts >= 5:
        token_row.used = True
        db.commit()
        raise AppError(
            code="OTP_EXPIRED",
            message="Too many incorrect code attempts. Request a fresh verification code.",
            field="code",
            status_code=429,
        )

    expected_hash = _hash_reset_secret(digits, settings)
    if not hmac.compare_digest(expected_hash, token_row.code_hash):
        token_row.attempts += 1
        if token_row.attempts >= 5:
            token_row.used = True
        db.commit()
        if user is not None:
            _set_ephemeral_reset_cookie(
                response, token_row, settings, user, channel=channel, normalized=normalized
            )
        raise AppError(
            code="OTP_INVALID",
            message="That verification code did not match. Try again or request a fresh code.",
            field="code",
            status_code=400,
        )

    raw_reset_token = f"rst-{secrets.token_urlsafe(24)}"
    token_row.reset_token_hash = _hash_reset_secret(raw_reset_token, settings)
    db.commit()
    _set_ephemeral_reset_cookie(
        response, token_row, settings, user, channel=channel, normalized=normalized
    )
    remaining_secs = max(60, int((exp - _utcnow()).total_seconds()))
    return VerifyResetCodeResponse(
        verified=True, reset_token=raw_reset_token, expires_in_seconds=remaining_secs
    )


@router.post("/auth/password/reset", response_model=ResetPasswordResponse)
def reset_password(
    body: ResetPasswordRequest,
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),  # noqa: ARG001 - enforces active session & CSRF
) -> ResetPasswordResponse:
    settings = _get_settings(request)
    now = _utcnow()
    token_row: PasswordResetTokenRow | None = None
    user: UserRow | None = None

    if body.reset_token:
        tok_hash = _hash_reset_secret(body.reset_token.strip(), settings)
        token_row = db.scalar(
            select(PasswordResetTokenRow).where(
                PasswordResetTokenRow.reset_token_hash == tok_hash,
                PasswordResetTokenRow.used.is_(False),
            )
        )
        if token_row is None:
            token_row = _hydrate_ephemeral_reset_row(
                request, db, settings, reset_token_hash=tok_hash
            )
        if token_row is not None:
            user = db.get(UserRow, token_row.user_id)
    elif body.identifier and body.code:
        channel, normalized = _classify_identifier(body.identifier)
        digits = re.sub(r"\D", "", body.code)
        if channel and normalized and len(digits) == 6:
            user = _find_user_by_channel(db, channel, normalized)
            if user is not None:
                token_row = db.scalar(
                    select(PasswordResetTokenRow)
                    .where(
                        PasswordResetTokenRow.user_id == user.id,
                        PasswordResetTokenRow.used.is_(False),
                    )
                    .order_by(PasswordResetTokenRow.created_at.desc())
                )
            if token_row is None:
                token_row = _hydrate_ephemeral_reset_row(
                    request, db, settings, channel=channel, normalized=normalized
                )
                if token_row is not None and user is None:
                    user = db.get(UserRow, token_row.user_id)
            if token_row is not None:
                exp_check = _as_utc(token_row.expires_at)
                if exp_check is None or exp_check <= now:
                    token_row.used = True
                    db.commit()
                    raise AppError(
                        code="OTP_EXPIRED",
                        message="This verification code has expired. Request a new code.",
                        field="code",
                        status_code=410,
                    )
                if not hmac.compare_digest(
                    _hash_reset_secret(digits, settings), token_row.code_hash
                ):
                    token_row.attempts += 1
                    if token_row.attempts >= 5:
                        token_row.used = True
                    db.commit()
                    raise AppError(
                        code="OTP_INVALID",
                        message="That verification code did not match.",
                        field="code",
                        status_code=400,
                    )
    else:
        raise AppError(
            code="VALIDATION_ERROR",
            message="Provide a verified reset token or your identifier with the 6-digit code.",
            status_code=422,
        )

    if token_row is None or user is None:
        raise AppError(
            code="RESET_TOKEN_INVALID",
            message="This password reset link or code is invalid or expired. Request a new code.",
            status_code=400,
        )

    exp = _as_utc(token_row.expires_at)
    if exp is None or exp <= now:
        token_row.used = True
        db.commit()
        raise AppError(
            code="OTP_EXPIRED",
            message="Your password reset session expired. Request a fresh code.",
            status_code=410,
        )

    user.password_hash = _hash_password(body.new_password)
    token_row.used = True

    active_sessions = db.scalars(select(SessionRow).where(SessionRow.user_id == user.id)).all()
    for active in active_sessions:
        db.delete(active)
    db.commit()

    _clear_rate_limits_for_user(request, user)
    if _is_ephemeral_runtime(settings):
        response.delete_cookie(key=EPHEMERAL_RESET_COOKIE, path="/api/v1/auth/password")
    log_safe_event("password_reset", route="/api/v1/auth/password/reset", outcome="updated")
    return ResetPasswordResponse(
        reset=True,
        message="Password updated. You can now sign in with your new password.",
    )


@router.post("/auth/password/change", response_model=SessionResponse)
def change_password(
    body: ChangePasswordRequest,
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> SessionResponse:
    user = _require_auth(sess, db)
    settings = _get_settings(request)
    has_pw = _user_has_password(user)

    if has_pw:
        if not body.current_password:
            raise AppError(
                code="VALIDATION_ERROR",
                message="Enter your current password.",
                field="current_password",
                status_code=422,
            )
        if body.new_password == body.current_password:
            raise AppError(
                code="SAME_PASSWORD",
                message="Choose a new password that differs from your current password.",
                field="new_password",
                status_code=422,
            )

        if user.password_hash == "__ephemeral_session_only__":
            raise AppError(
                code="EPHEMERAL_REAUTH_REQUIRED",
                message=(
                    "Could not verify your current password on this temporary serverless instance. "
                    "Use 'Forgot password?' on the sign-in page to set a new password."
                ),
                field="current_password",
                status_code=409,
            )

        if not _verify_password(body.current_password, user.password_hash):
            raise AppError(
                code="INVALID_CREDENTIALS",
                message="Current password did not match.",
                field="current_password",
                status_code=401,
            )

    user.password_hash = _hash_password(body.new_password)
    other_sessions = db.scalars(
        select(SessionRow).where(SessionRow.user_id == user.id, SessionRow.id != sess.id)
    ).all()
    for other in other_sessions:
        db.delete(other)

    new_sess = _create_session_row(db, settings, user_id=user.id, is_guest=False)
    db.delete(sess)
    db.commit()

    _clear_rate_limits_for_user(request, user)
    _set_cookie(response, new_sess.id, settings, is_guest=False, session_row=new_sess, user=user)
    log_safe_event("password_changed", route="/api/v1/auth/password/change", outcome="updated")
    return _session_payload(new_sess, db, settings)


@router.patch("/account", response_model=SessionResponse)
def update_account(
    body: UpdateAccountRequest,
    request: Request,
    response: Response,
    db: Session = Depends(_get_db),
    sess: SessionRow = Depends(_require_csrf),
) -> SessionResponse:
    user = _require_auth(sess, db)
    settings = _get_settings(request)

    if body.username is not None:
        username = _normalize_username(body.username)
        existing_uname = db.scalar(
            select(UserRow).where(UserRow.username == username, UserRow.id != user.id)
        )
        if existing_uname is not None:
            raise AppError(
                code="USERNAME_TAKEN",
                message="That username is already taken.",
                field="username",
                status_code=409,
            )
        user.username = username

    if body.date_of_birth is not None:
        user.date_of_birth = _validate_dob(body.date_of_birth)

    if body.full_name is not None:
        clean_name = sanitize_text(body.full_name, max_len=100)
        if not clean_name:
            raise AppError(
                code="VALIDATION_ERROR",
                message="Display name cannot be empty.",
                field="full_name",
                status_code=422,
            )
        user.display_name = clean_name

    if body.email is not None:
        raw_email = body.email.strip()
        if raw_email:
            norm_email = _normalize_email(raw_email)
            if norm_email is None:
                raise AppError(
                    code="INVALID_EMAIL",
                    message="Enter a valid email address.",
                    field="email",
                    status_code=422,
                )
            existing_email = db.scalar(
                select(UserRow).where(UserRow.email == norm_email, UserRow.id != user.id)
            )
            if existing_email is not None:
                raise AppError(
                    code="ACCOUNT_EXISTS",
                    message="Another account already uses this email address.",
                    field="email",
                    status_code=409,
                )
            user.email = norm_email

    if body.phone is not None:
        raw_phone = body.phone.strip()
        if raw_phone:
            norm_phone = _normalize_phone(raw_phone)
            if norm_phone is None:
                raise AppError(
                    code="INVALID_PHONE",
                    message="Enter a valid phone number (7–15 digits, optional + country code).",
                    field="phone",
                    status_code=422,
                )
            existing_phone = db.scalar(
                select(UserRow).where(UserRow.phone == norm_phone, UserRow.id != user.id)
            )
            if existing_phone is not None:
                raise AppError(
                    code="ACCOUNT_EXISTS",
                    message="Another account already uses this phone number.",
                    field="phone",
                    status_code=409,
                )
            user.phone = norm_phone

    db.commit()
    db.refresh(user)
    _set_cookie(
        response,
        sess.id,
        settings,
        is_guest=False,
        persistent=True,
        session_row=sess,
        user=user,
    )
    log_safe_event("account_updated", route="/api/v1/account", outcome="updated")
    return _session_payload(sess, db, settings)


def _complete_google_login(
    db: Session,
    sess: SessionRow,
    settings: Settings,
    response: Response,
    *,
    email: str,
    full_name: str | None = None,
    picture_url: str | None = None,
) -> SessionResponse:
    norm_email = _normalize_email(email)
    if norm_email is None:
        raise AppError(
            code="INVALID_EMAIL",
            message="Enter a valid Google email address.",
            field="email",
            status_code=422,
        )

    user = db.scalar(select(UserRow).where(UserRow.email == norm_email))
    if user is None:
        clean_name = sanitize_text(full_name or "", max_len=100)
        user = UserRow(
            id=f"usr-{secrets.token_hex(10)}",
            email=norm_email,
            phone=None,
            picture_url=picture_url,
            auth_provider="google",
            password_hash="!oauth:google",
            display_name=clean_name or norm_email.split("@", 1)[0],
        )
        db.add(user)
        db.commit()
    else:
        changed = user.picture_url != picture_url
        user.picture_url = picture_url
        if full_name and not user.display_name:
            user.display_name = sanitize_text(full_name, max_len=100) or user.display_name
            changed = True
        if changed:
            db.commit()

    if sess.is_guest:
        _migrate_guest_workspace(db, sess.id, user.id)

    new_sess = _create_session_row(db, settings, user_id=user.id, is_guest=False, persistent=True)
    db.delete(sess)
    db.commit()
    _set_cookie(
        response,
        new_sess.id,
        settings,
        is_guest=False,
        persistent=True,
        session_row=new_sess,
        user=user,
    )
    log_safe_event("google_login", route="/api/v1/auth/google", outcome="authenticated")
    return _session_payload(new_sess, db, settings)


def _safe_return_path(raw: str | None, fallback: str = "/signin") -> str:
    if not raw or not raw.startswith("/") or raw.startswith("//"):
        return fallback
    return raw


@router.get("/auth/google/start")
def google_oauth_start(
    request: Request,
    return_to: str = "/signin",
    db: Session = Depends(_get_db),
) -> Response:
    settings = _get_settings(request)
    mode, configured = _google_signin_mode(settings)
    if mode == "disabled":
        raise AppError(
            code="FEATURE_DISABLED",
            message="Google Sign-In is disabled on this server.",
            status_code=403,
        )
    if not configured or not settings.google_client_id:
        raise AppError(
            code="GOOGLE_OAUTH_NOT_CONFIGURED",
            message=(
                "Google OAuth credentials are not configured. "
                "Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET."
            ),
            status_code=501,
        )

    state = secrets.token_urlsafe(24)
    safe_return = _safe_return_path(return_to)
    redirect_uri = _resolve_google_redirect_uri(request, settings)
    params = urlencode(
        {
            "client_id": settings.google_client_id,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": "openid email profile",
            "state": state,
            "prompt": "select_account",
            "access_type": "online",
            "include_granted_scopes": "true",
        }
    )
    resp = RedirectResponse(
        url=f"https://accounts.google.com/o/oauth2/v2/auth?{params}",
        status_code=302,
    )
    _resolve_or_init_session(request, resp, db)
    oauth_ctx = _sign_ephemeral_claims(
        {
            "state": state,
            "return_to": safe_return,
            "redirect_uri": redirect_uri,
            "exp_ts": (_utcnow() + timedelta(minutes=10)).timestamp(),
        },
        settings,
    )
    resp.set_cookie(
        key=GOOGLE_OAUTH_COOKIE,
        value=oauth_ctx,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
        max_age=600,
    )
    return resp


def _google_error_redirect(safe_return: str, reason: str) -> RedirectResponse:
    sep = "&" if "?" in safe_return else "?"
    resp = RedirectResponse(url=f"{safe_return}{sep}google_error={reason}", status_code=302)
    resp.delete_cookie(GOOGLE_OAUTH_COOKIE, path="/")
    return resp


@router.get("/auth/google/callback", name="google_oauth_callback")
def google_oauth_callback(
    request: Request,
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
    db: Session = Depends(_get_db),
) -> Response:
    settings = _get_settings(request)
    raw_ctx = request.cookies.get(GOOGLE_OAUTH_COOKIE)
    claims = _unsign_ephemeral_claims(raw_ctx, settings) if raw_ctx else None
    safe_return = _safe_return_path(
        claims.get("return_to") if isinstance(claims, dict) else None,
        "/signin",
    )

    if error or not code or not state or not claims:
        return _google_error_redirect(safe_return, "cancelled")

    expected_state = claims.get("state")
    exp_ts = claims.get("exp_ts")
    if (
        not isinstance(expected_state, str)
        or not hmac.compare_digest(expected_state, state)
        or not isinstance(exp_ts, (int, float))
        or _utcnow().timestamp() > float(exp_ts)
    ):
        return _google_error_redirect(safe_return, "invalid_state")

    if not settings.google_client_id or not settings.google_client_secret:
        return _google_error_redirect(safe_return, "unconfigured")

    redirect_uri = str(
        claims.get("redirect_uri") or _resolve_google_redirect_uri(request, settings)
    )
    try:
        with httpx.Client(timeout=8.0) as client:
            tok_res = client.post(
                "https://oauth2.googleapis.com/token",
                data={
                    "code": code,
                    "client_id": settings.google_client_id,
                    "client_secret": settings.google_client_secret,
                    "redirect_uri": redirect_uri,
                    "grant_type": "authorization_code",
                },
            )
            tok_res.raise_for_status()
            access_token = tok_res.json().get("access_token")
            if not isinstance(access_token, str) or not access_token:
                raise ValueError("Missing access token")
            user_res = client.get(
                "https://www.googleapis.com/oauth2/v3/userinfo",
                headers={"Authorization": f"Bearer {access_token}"},
            )
            user_res.raise_for_status()
            profile = user_res.json()
            if not isinstance(profile, dict):
                raise ValueError("Invalid Google profile")
    except Exception:
        return _google_error_redirect(safe_return, "exchange_failed")

    email = profile.get("email") if isinstance(profile.get("email"), str) else None
    if not email or profile.get("email_verified") is not True:
        return _google_error_redirect(safe_return, "unverified_email")

    full_name = profile.get("name") if isinstance(profile.get("name"), str) else None
    sep = "&" if "?" in safe_return else "?"
    ok_resp = RedirectResponse(url=f"{safe_return}{sep}google=ok", status_code=302)
    sess = _resolve_or_init_session(request, Response(), db)
    picture = profile.get("picture")
    if (
        not isinstance(picture, str)
        or len(picture) > 1024
        or not re.fullmatch(r"https://[a-z0-9-]+\.googleusercontent\.com/[^\s]+", picture)
    ):
        picture = None
    _complete_google_login(
        db, sess, settings, ok_resp, email=email, full_name=full_name, picture_url=picture
    )
    ok_resp.delete_cookie(GOOGLE_OAUTH_COOKIE, path="/")
    return ok_resp
