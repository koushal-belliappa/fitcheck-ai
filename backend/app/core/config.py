import os
import tempfile
from functools import lru_cache
from pathlib import Path

from pydantic import BaseModel


def _load_dotenv_if_present() -> None:
    """Load key=value pairs from workspace .env without overriding real environment variables."""
    env_candidates = [Path(".env"), Path("../.env")]
    for candidate in env_candidates:
        if not candidate.is_file():
            continue
        for raw_line in candidate.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            key = key.strip()
            value = value.strip().strip('"').strip("'")
            os.environ.setdefault(key, value)
        break


def _env_bool(name: str, default: bool) -> bool:
    raw = os.environ.get(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _env_int(name: str, default: int) -> int:
    raw = os.environ.get(name)
    if raw is None:
        return default
    try:
        return int(raw.strip())
    except ValueError:
        return default


class Settings(BaseModel):
    app_env: str = "development"
    app_name: str = "FitCheck AI"
    log_level: str = "INFO"
    cors_origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:8000",
        "http://localhost:8000",
    ]
    session_secret: str = "dev-only-change-before-production"
    cookie_secure: bool = False
    guest_session_ttl_hours: int = 24
    account_session_ttl_days: int = 14
    serve_frontend: bool = True
    frontend_dist_dir: str = ""
    database_url: str = "sqlite:///./fitcheck_dev.db"
    job_queue_backend: str = "in_process"
    redis_url: str = "redis://localhost:6379/0"

    # Providers & External Retailer Allowlist
    page_fetcher_provider: str = "mock"
    chart_extractor_provider: str = "mock"
    review_signal_provider: str = "mock"
    tryon_provider: str = "mock"
    pose_validator_provider: str = "heuristic"  # heuristic | mediapipe | unavailable
    style_notes_provider: str = "mock"
    object_storage_provider: str = "mock"
    mailer_provider: str = "mock"

    # Server-only secrets and host allowlists (never exposed to browser)
    allowed_retailer_hosts: list[str] = ["loomcraft.example", "www.loomcraft.example"]
    fashn_api_key: str = ""
    fashn_base_url: str = "https://api.fashn.ai/v1"
    temp_storage_dir: str = "./tmp/fitcheck_temp"
    tryon_hourly_quota: int = 8
    tryon_retention_seconds: int = 3600

    feature_google_signin: bool = True
    feature_magic_link: bool = False
    feature_tryon_enabled: bool = True
    google_client_id: str | None = None
    google_client_secret: str | None = None
    google_redirect_uri: str | None = None

    @classmethod
    def from_env(cls) -> "Settings":
        _load_dotenv_if_present()
        is_vercel = os.environ.get("VERCEL") == "1" or bool(os.environ.get("VERCEL_ENV"))
        app_env = os.environ.get("APP_ENV") or (
            "production" if os.environ.get("VERCEL_ENV") == "production" else "development"
        )
        origins_raw = os.environ.get(
            "CORS_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173,http://127.0.0.1:8000,http://localhost:8000",
        )
        origins = [item.strip() for item in origins_raw.split(",") if item.strip()]
        for vercel_host_var in (
            "VERCEL_URL",
            "VERCEL_BRANCH_URL",
            "VERCEL_PROJECT_PRODUCTION_URL",
        ):
            host = os.environ.get(vercel_host_var, "").strip().removeprefix("https://").rstrip("/")
            if host:
                origin = f"https://{host}"
                if origin not in origins:
                    origins.append(origin)

        vercel_tmp_root = Path(tempfile.gettempdir())
        vercel_sqlite_url = f"sqlite:///{(vercel_tmp_root / 'fitcheck.db').as_posix()}"
        raw_database_url = (
            os.environ.get("DATABASE_URL")
            or os.environ.get("POSTGRES_URL")
            or os.environ.get("POSTGRES_PRISMA_URL")
            or (vercel_sqlite_url if is_vercel else "sqlite:///./fitcheck_dev.db")
        ).strip()
        if raw_database_url.startswith("postgres://"):
            raw_database_url = "postgresql://" + raw_database_url[len("postgres://") :]

        hosts_raw = os.environ.get(
            "ALLOWED_RETAILER_HOSTS", "loomcraft.example,www.loomcraft.example"
        )
        allowed_hosts = [item.strip().lower() for item in hosts_raw.split(",") if item.strip()]
        return cls(
            app_env=app_env,
            app_name=os.environ.get("APP_NAME", "FitCheck AI"),
            log_level=os.environ.get("LOG_LEVEL", "INFO"),
            cors_origins=origins,
            session_secret=os.environ.get("SESSION_SECRET", "dev-only-change-before-production"),
            cookie_secure=_env_bool("COOKIE_SECURE", is_vercel or app_env == "production"),
            guest_session_ttl_hours=max(1, _env_int("GUEST_SESSION_TTL_HOURS", 24)),
            account_session_ttl_days=max(1, _env_int("ACCOUNT_SESSION_TTL_DAYS", 14)),
            serve_frontend=_env_bool("SERVE_FRONTEND", not is_vercel),
            frontend_dist_dir=os.environ.get("FRONTEND_DIST_DIR", "").strip(),
            database_url=raw_database_url,
            job_queue_backend=os.environ.get("JOB_QUEUE_BACKEND", "in_process"),
            redis_url=os.environ.get("REDIS_URL", "redis://localhost:6379/0"),
            page_fetcher_provider=os.environ.get("PAGE_FETCHER_PROVIDER", "mock"),
            chart_extractor_provider=os.environ.get("CHART_EXTRACTOR_PROVIDER", "mock"),
            review_signal_provider=os.environ.get("REVIEW_SIGNAL_PROVIDER", "mock"),
            tryon_provider=os.environ.get("TRYON_PROVIDER", "mock"),
            pose_validator_provider=os.environ.get("POSE_VALIDATOR_PROVIDER", "heuristic"),
            style_notes_provider=os.environ.get("STYLE_NOTES_PROVIDER", "mock"),
            object_storage_provider=os.environ.get("OBJECT_STORAGE_PROVIDER", "mock"),
            mailer_provider=os.environ.get("MAILER_PROVIDER", "mock"),
            allowed_retailer_hosts=allowed_hosts,
            fashn_api_key=os.environ.get("FASHN_API_KEY", "").strip(),
            fashn_base_url=os.environ.get("FASHN_BASE_URL", "https://api.fashn.ai/v1").rstrip("/"),
            temp_storage_dir=os.environ.get(
                "TEMP_STORAGE_DIR",
                str(vercel_tmp_root / "fitcheck_temp") if is_vercel else "./tmp/fitcheck_temp",
            ),
            tryon_hourly_quota=max(1, _env_int("TRYON_HOURLY_QUOTA", 8)),
            tryon_retention_seconds=min(3600, max(60, _env_int("TRYON_RETENTION_SECONDS", 3600))),
            feature_google_signin=_env_bool("FEATURE_GOOGLE_SIGNIN", True),
            feature_magic_link=_env_bool("FEATURE_MAGIC_LINK", False),
            feature_tryon_enabled=_env_bool("FEATURE_TRYON_ENABLED", True),
            google_client_id=os.environ.get("GOOGLE_CLIENT_ID", "").strip() or None,
            google_client_secret=os.environ.get("GOOGLE_CLIENT_SECRET", "").strip() or None,
            google_redirect_uri=os.environ.get("GOOGLE_REDIRECT_URI", "").strip() or None,
        )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings.from_env()


def resolve_frontend_dist_dir(settings: Settings) -> Path | None:
    """Resolve the built frontend dist directory if present."""
    if not settings.serve_frontend:
        return None
    if settings.frontend_dist_dir:
        explicit = Path(settings.frontend_dist_dir).expanduser().resolve()
        return explicit if (explicit / "index.html").is_file() else None
    repo_dist = Path(__file__).resolve().parents[3] / "frontend" / "dist"
    if (repo_dist / "index.html").is_file():
        return repo_dist
    return None
