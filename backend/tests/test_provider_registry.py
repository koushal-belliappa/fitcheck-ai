import pytest
from app.core.config import Settings
from app.core.errors import AppError
from app.providers.mocks import (
    MockChartExtractor,
    MockMailer,
    MockObjectStorage,
    MockPageFetcher,
    MockReviewSignalExtractor,
    MockStyleNotesProvider,
    MockTryOnProvider,
)
from app.providers.registry import build_provider_registry


def test_default_provider_registry_uses_offline_mocks() -> None:
    registry = build_provider_registry(Settings())
    assert isinstance(registry.page_fetcher, MockPageFetcher)
    assert isinstance(registry.chart_extractor, MockChartExtractor)
    assert isinstance(registry.review_signal_extractor, MockReviewSignalExtractor)
    assert isinstance(registry.tryon_provider, MockTryOnProvider)
    assert isinstance(registry.style_notes_provider, MockStyleNotesProvider)
    assert isinstance(registry.object_storage, MockObjectStorage)
    assert isinstance(registry.mailer, MockMailer)


def test_mock_providers_run_offline() -> None:
    registry = build_provider_registry(Settings())
    page = registry.page_fetcher.fetch("https://example.com/sample")
    assert page.is_sample is True
    chart = registry.chart_extractor.extract(page.html)
    assert len(chart.rows) == 3
    signals = registry.review_signal_extractor.extract_signals(page.reviews)
    assert signals[0].direction == "true_to_size"
    notes = registry.style_notes_provider.generate_notes(b"orig", b"tryon")
    assert notes.color_harmony
    key = registry.object_storage.put_temp("abc", b"123")
    assert "mock://temp/abc" in registry.object_storage.get_signed_url(key)
    registry.object_storage.delete(key)
    registry.mailer.send("test@example.com", "Hello", "Body")


def test_unknown_provider_raises_structured_app_error() -> None:
    bad_settings = Settings(tryon_provider="nonexistent")
    with pytest.raises(AppError) as exc_info:
        build_provider_registry(bad_settings)
    assert exc_info.value.code == "UNKNOWN_PROVIDER"
