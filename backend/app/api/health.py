from fastapi import APIRouter

from app.core.config import get_settings
from app.schemas.common import HealthResponse

router = APIRouter(tags=["health"])


@router.get("/api/health", response_model=HealthResponse)
def health_check() -> HealthResponse:
    settings = get_settings()
    return HealthResponse(
        status="ok",
        app_name=settings.app_name,
        phase="phase-0",
        providers={
            "page_fetcher": settings.page_fetcher_provider,
            "chart_extractor": settings.chart_extractor_provider,
            "review_signal": settings.review_signal_provider,
            "tryon": settings.tryon_provider,
            "style_notes": settings.style_notes_provider,
            "object_storage": settings.object_storage_provider,
            "mailer": settings.mailer_provider,
        },
    )
