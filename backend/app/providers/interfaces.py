from dataclasses import dataclass, field
from typing import Any, Protocol


@dataclass(frozen=True)
class FetchedPage:
    url: str
    retailer: str
    title: str
    html: str
    images: list[str] = field(default_factory=list)
    reviews: list[str] = field(default_factory=list)
    is_sample: bool = False


@dataclass(frozen=True)
class ExtractedChart:
    chart_type: str  # "body" | "garment" | "unknown"
    unit: str  # "cm" | "in"
    rows: list[dict[str, Any]] = field(default_factory=list)
    source: str = "html"  # "html" | "ocr" | "manual" | "mock"
    confidence: float = 0.0


@dataclass(frozen=True)
class ReviewFitSignal:
    area: str
    direction: str  # "runs_small" | "true_to_size" | "runs_large"
    count: int
    snippet: str


@dataclass(frozen=True)
class StyleNotesResult:
    color_harmony: str
    style_and_occasion: str
    silhouette_notes: str
    alternatives_to_consider: str


class PageFetcher(Protocol):
    def fetch(self, url: str) -> FetchedPage: ...


class ChartExtractor(Protocol):
    def extract(self, html: str, image_bytes: bytes | None = None) -> ExtractedChart: ...


class ReviewSignalExtractor(Protocol):
    def extract_signals(self, reviews: list[str]) -> list[ReviewFitSignal]: ...


class TryOnProvider(Protocol):
    def generate(self, person_image: bytes, garment_image: bytes, category: str) -> bytes: ...


class StyleNotesProvider(Protocol):
    def generate_notes(self, original_image: bytes, tryon_image: bytes) -> StyleNotesResult: ...


class ObjectStorage(Protocol):
    def put_temp(self, key: str, data: bytes, ttl_seconds: int = 3600) -> str: ...
    def get_signed_url(self, key: str, ttl_seconds: int = 300) -> str: ...
    def delete(self, key: str) -> None: ...


class Mailer(Protocol):
    def send(self, to_email: str, subject: str, body: str) -> None: ...
