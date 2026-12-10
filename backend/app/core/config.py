import os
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


class Settings(BaseModel):
    app_env: str = "development"
    app_name: str = "FitCheck AI"
    log_level: str = "INFO"
    cors_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]
    session_secret: str = "dev-only-change-before-production"
    cookie_secure: bool = False
    database_url: str = "sqlite:///./fitcheck_dev.db"
    job_queue_backend: str = "in_process"
    redis_url: str = "redis://localhost:6379/0"

    page_fetcher_provider: str = "mock"
    chart_extractor_provider: str = "mock"
    review_signal_provider: str = "mock"
    tryon_provider: str = "mock"
    style_notes_provider: str = "mock"
    object_storage_provider: str = "mock"
    mailer_provider: str = "mock"
    temp_storage_dir: str = "./tmp/fitcheck_temp"

    feature_google_signin: bool = False
    feature_magic_link: bool = False
    feature_tryon_enabled: bool = True

    @classmethod
    def from_env(cls) -> "Settings":
        _load_dotenv_if_present()
        origins_raw = os.environ.get("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
        origins = [item.strip() for item in origins_raw.split(",") if item.strip()]
        return cls(
            app_env=os.environ.get("APP_ENV", "development"),
            app_name=os.environ.get("APP_NAME", "FitCheck AI"),
            log_level=os.environ.get("LOG_LEVEL", "INFO"),
            cors_origins=origins,
            session_secret=os.environ.get("SESSION_SECRET", "dev-only-change-before-production"),
            cookie_secure=_env_bool("COOKIE_SECURE", False),
            database_url=os.environ.get("DATABASE_URL", "sqlite:///./fitcheck_dev.db"),
            job_queue_backend=os.environ.get("JOB_QUEUE_BACKEND", "in_process"),
            redis_url=os.environ.get("REDIS_URL", "redis://localhost:6379/0"),
            page_fetcher_provider=os.environ.get("PAGE_FETCHER_PROVIDER", "mock"),
            chart_extractor_provider=os.environ.get("CHART_EXTRACTOR_PROVIDER", "mock"),
            review_signal_provider=os.environ.get("REVIEW_SIGNAL_PROVIDER", "mock"),
            tryon_provider=os.environ.get("TRYON_PROVIDER", "mock"),
            style_notes_provider=os.environ.get("STYLE_NOTES_PROVIDER", "mock"),
            object_storage_provider=os.environ.get("OBJECT_STORAGE_PROVIDER", "mock"),
            mailer_provider=os.environ.get("MAILER_PROVIDER", "mock"),
            temp_storage_dir=os.environ.get("TEMP_STORAGE_DIR", "./tmp/fitcheck_temp"),
            feature_google_signin=_env_bool("FEATURE_GOOGLE_SIGNIN", False),
            feature_magic_link=_env_bool("FEATURE_MAGIC_LINK", False),
            feature_tryon_enabled=_env_bool("FEATURE_TRYON_ENABLED", True),
        )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings.from_env()
