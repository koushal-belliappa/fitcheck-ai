from dataclasses import dataclass

from app.core.config import Settings, get_settings
from app.core.errors import AppError
from app.providers.interfaces import (
    ChartExtractor,
    Mailer,
    ObjectStorage,
    PageFetcher,
    ReviewSignalExtractor,
    StyleNotesProvider,
    TryOnProvider,
)
from app.providers.mocks import (
    MockChartExtractor,
    MockMailer,
    MockObjectStorage,
    MockPageFetcher,
    MockReviewSignalExtractor,
    MockStyleNotesProvider,
    MockTryOnProvider,
)


@dataclass
class ProviderRegistry:
    page_fetcher: PageFetcher
    chart_extractor: ChartExtractor
    review_signal_extractor: ReviewSignalExtractor
    tryon_provider: TryOnProvider
    style_notes_provider: StyleNotesProvider
    object_storage: ObjectStorage
    mailer: Mailer


def _resolve_provider(kind: str, name: str, registry: dict[str, object]) -> object:
    provider = registry.get(name)
    if provider is None:
        raise AppError(
            code="UNKNOWN_PROVIDER",
            message=f"Unsupported {kind} provider '{name}'.",
            hint=f"Set a supported provider name ({', '.join(registry.keys())}).",
            status_code=500,
        )
    return provider


def build_provider_registry(settings: Settings | None = None) -> ProviderRegistry:
    cfg = settings or get_settings()
    page_fetchers = {"mock": MockPageFetcher(), "http": MockPageFetcher()}
    chart_extractors = {"mock": MockChartExtractor(), "html_ocr": MockChartExtractor()}
    review_extractors = {"mock": MockReviewSignalExtractor(), "rules": MockReviewSignalExtractor()}
    tryon_providers = {
        "mock": MockTryOnProvider(),
        "local_composite": MockTryOnProvider(),
        "fashn": MockTryOnProvider(),
        "hosted-vton": MockTryOnProvider(),
        "unavailable": MockTryOnProvider(),
    }
    style_providers = {"mock": MockStyleNotesProvider(), "local_rules": MockStyleNotesProvider()}
    storages = {"mock": MockObjectStorage(), "local_temp": MockObjectStorage()}
    mailers = {"mock": MockMailer()}

    return ProviderRegistry(
        page_fetcher=_resolve_provider(
            "PAGE_FETCHER_PROVIDER", cfg.page_fetcher_provider, page_fetchers
        ),  # type: ignore[arg-type]
        chart_extractor=_resolve_provider(
            "CHART_EXTRACTOR_PROVIDER", cfg.chart_extractor_provider, chart_extractors
        ),  # type: ignore[arg-type]
        review_signal_extractor=_resolve_provider(
            "REVIEW_SIGNAL_PROVIDER", cfg.review_signal_provider, review_extractors
        ),  # type: ignore[arg-type]
        tryon_provider=_resolve_provider("TRYON_PROVIDER", cfg.tryon_provider, tryon_providers),  # type: ignore[arg-type]
        style_notes_provider=_resolve_provider(
            "STYLE_NOTES_PROVIDER", cfg.style_notes_provider, style_providers
        ),  # type: ignore[arg-type]
        object_storage=_resolve_provider(
            "OBJECT_STORAGE_PROVIDER", cfg.object_storage_provider, storages
        ),  # type: ignore[arg-type]
        mailer=_resolve_provider("MAILER_PROVIDER", cfg.mailer_provider, mailers),  # type: ignore[arg-type]
    )
