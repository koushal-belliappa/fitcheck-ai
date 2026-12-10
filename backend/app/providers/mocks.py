from app.providers.interfaces import (
    ExtractedChart,
    FetchedPage,
    ReviewFitSignal,
    StyleNotesResult,
)


class MockPageFetcher:
    def fetch(self, url: str) -> FetchedPage:
        return FetchedPage(
            url=url,
            retailer="SAMPLE Retailer",
            title="SAMPLE Crewneck Cotton T-Shirt",
            html="<table><tr><th>Size</th><th>Chest (cm)</th></tr></table>",
            images=[],
            reviews=["SAMPLE: Fits true to size across the chest."],
            is_sample=True,
        )


class MockChartExtractor:
    def extract(self, html: str, image_bytes: bytes | None = None) -> ExtractedChart:
        return ExtractedChart(
            chart_type="body",
            unit="cm",
            rows=[
                {"size": "S", "chest_min": 88, "chest_max": 94},
                {"size": "M", "chest_min": 95, "chest_max": 101},
                {"size": "L", "chest_min": 102, "chest_max": 108},
            ],
            source="mock",
            confidence=0.9,
        )


class MockReviewSignalExtractor:
    def extract_signals(self, reviews: list[str]) -> list[ReviewFitSignal]:
        return [
            ReviewFitSignal(
                area="chest",
                direction="true_to_size",
                count=len(reviews) or 1,
                snippet="SAMPLE: Most shoppers report a standard chest fit.",
            )
        ]


class MockTryOnProvider:
    def generate(self, person_image: bytes, garment_image: bytes, category: str) -> bytes:
        return person_image


class MockStyleNotesProvider:
    def generate_notes(self, original_image: bytes, tryon_image: bytes) -> StyleNotesResult:
        return StyleNotesResult(
            color_harmony="Deep forest and neutral tones pair cleanly with everyday denim.",
            style_and_occasion="Well suited for casual daytime layering or relaxed office wear.",
            silhouette_notes=(
                "Balanced shoulder seam with a straight, clean drape through the torso."
            ),
            alternatives_to_consider="Consider a lighter heather tone if you want softer contrast.",
        )


class MockObjectStorage:
    def __init__(self) -> None:
        self._store: dict[str, bytes] = {}

    def put_temp(self, key: str, data: bytes, ttl_seconds: int = 3600) -> str:
        self._store[key] = data
        return key

    def get_signed_url(self, key: str, ttl_seconds: int = 300) -> str:
        return f"mock://temp/{key}?ttl={ttl_seconds}"

    def delete(self, key: str) -> None:
        self._store.pop(key, None)


class MockMailer:
    def __init__(self) -> None:
        self.outbox: list[tuple[str, str, str]] = []

    def send(self, to_email: str, subject: str, body: str) -> None:
        self.outbox.append((to_email, subject, body))
