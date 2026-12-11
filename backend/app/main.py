from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from app.api.auth import me_router
from app.api.auth import router as auth_router
from app.api.health import router as health_router
from app.api.v1 import router as v1_router
from app.api.v1 import seed_sample_products
from app.core.config import Settings, get_settings, resolve_frontend_dist_dir
from app.core.errors import AppError, register_exception_handlers
from app.core.security import SecurityHeadersMiddleware
from app.models.base import Base, build_engine, build_session_factory
from app.models.v1_models import (  # noqa: F401 - ensure tables are registered
    ProductRow,
    ProfileRow,
    RecommendationRow,
    SessionRow,
    ShareLinkRow,
    TelemetryCounterRow,
    TryOnJobRow,
    UserRow,
    WishlistItemRow,
)
from app.workers.tryon_worker import cleanup_expired_records


def _mount_frontend_spa(app: FastAPI, dist_dir: Path) -> None:
    dist_root = dist_dir.resolve()
    index_file = dist_root / "index.html"
    landing_file = dist_root / "landing.html"
    signin_file = dist_root / "signin.html"

    @app.api_route("/api/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
    def api_not_found(path: str) -> None:
        raise AppError(
            code="API_NOT_FOUND",
            message=f"Unknown API endpoint '/api/{path}'.",
            hint="Check the API route path and HTTP method.",
            status_code=404,
        )

    @app.get("/", include_in_schema=False)
    def serve_spa_root() -> FileResponse:
        target = landing_file if landing_file.is_file() else index_file
        return FileResponse(target, headers={"Cache-Control": "no-cache"})

    @app.get("/signin", include_in_schema=False)
    def serve_spa_signin() -> FileResponse:
        target = signin_file if signin_file.is_file() else index_file
        return FileResponse(target, headers={"Cache-Control": "no-cache"})

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa_or_asset(full_path: str) -> FileResponse:
        rel_path = full_path.lstrip("/")
        if rel_path == "api" or rel_path.startswith("api/"):
            raise AppError(
                code="API_NOT_FOUND",
                message=f"Unknown API endpoint '/{rel_path}'.",
                hint="Check the API route path and HTTP method.",
                status_code=404,
            )
        if rel_path:
            candidate = (dist_root / rel_path).resolve()
            if candidate.is_file() and candidate.is_relative_to(dist_root):
                cache_header = (
                    "public, max-age=31536000, immutable"
                    if rel_path.startswith("assets/")
                    else "public, max-age=3600"
                )
                return FileResponse(candidate, headers={"Cache-Control": cache_header})
        return FileResponse(index_file, headers={"Cache-Control": "no-cache"})


def create_app(settings: Settings | None = None) -> FastAPI:
    cfg = settings or get_settings()
    engine = build_engine(cfg.database_url)
    Base.metadata.create_all(bind=engine)
    session_factory = build_session_factory(engine)
    with session_factory() as db:
        seed_sample_products(db)
        cleanup_expired_records(db)

    app = FastAPI(
        title=cfg.app_name,
        version="1.0.0",
        docs_url="/api/docs" if cfg.app_env != "production" else None,
        redoc_url=None,
    )
    app.state.settings = cfg
    app.state.db_engine = engine
    app.state.db_session_factory = session_factory
    app.state.login_failures = {}

    app.add_middleware(SecurityHeadersMiddleware, app_env=cfg.app_env)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-CSRF-Token", "Idempotency-Key"],
    )

    register_exception_handlers(app)
    app.include_router(health_router)
    app.include_router(auth_router)
    app.include_router(me_router)
    app.include_router(v1_router)

    dist_dir = resolve_frontend_dist_dir(cfg)
    if dist_dir is not None:
        _mount_frontend_spa(app, dist_dir)

    return app


app = create_app()
