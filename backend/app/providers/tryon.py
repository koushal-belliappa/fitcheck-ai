"""Try-On (Mock & FASHN AI v1.6) and neutral Local Style Notes adapters."""

import base64
from dataclasses import dataclass
from typing import Any

import httpx

from app.core.config import Settings
from app.core.errors import AppError

BANNED_STYLE_WORDS = (
    "score",
    "/10",
    "attractive",
    "flattering body",
    "weight",
    "overweight",
    "skinny",
)


@dataclass(frozen=True)
class TryOnSubmission:
    provider_name: str
    provider_job_id: str


@dataclass(frozen=True)
class TryOnPollResult:
    state: str  # processing | ready | failed
    stage: str
    result_bytes: bytes | None = None
    error_code: str | None = None
    error_message: str | None = None


class FashnTryOnAdapter:
    """Official FASHN AI Virtual Try-On v1.6 client (API keys isolated server-side)."""

    provider_name = "fashn-v1.6"

    def __init__(self, settings: Settings) -> None:
        self.api_key = settings.fashn_api_key
        self.base_url = settings.fashn_base_url

    def _headers(self) -> dict[str, str]:
        if not self.api_key:
            raise AppError(
                code="TRYON_PROVIDER_UNAVAILABLE",
                message="Live FASHN API key is not configured on the server.",
                status_code=503,
            )
        return {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }

    def submit(
        self, *, person_jpeg: bytes, garment_image_b64_or_url: str, category: str = "tops"
    ) -> TryOnSubmission:
        model_data_uri = f"data:image/jpeg;base64,{base64.b64encode(person_jpeg).decode('ascii')}"
        payload: dict[str, Any] = {
            "model_name": "tryon-v1.6",
            "inputs": {
                "model_image": model_data_uri,
                "garment_image": garment_image_b64_or_url,
                "category": "tops" if category in {"tshirt", "top", "shirt", "tops"} else "tops",
                "mode": "balanced",
                "num_samples": 1,
                "return_base64": True,
            },
        }
        try:
            with httpx.Client(timeout=15.0) as client:
                resp = client.post(f"{self.base_url}/run", headers=self._headers(), json=payload)
                resp.raise_for_status()
                body = resp.json()
                pred_id = str(body["id"])
                return TryOnSubmission(provider_name=self.provider_name, provider_job_id=pred_id)
        except AppError:
            raise
        except Exception as exc:
            raise AppError(
                code="TRYON_PROVIDER_UNAVAILABLE",
                message=(
                    "Could not submit job to FASHN AI v1.6. Your size recommendation is unaffected."
                ),
                status_code=503,
            ) from exc

    def poll(self, provider_job_id: str) -> TryOnPollResult:
        try:
            with httpx.Client(timeout=15.0) as client:
                resp = client.get(
                    f"{self.base_url}/status/{provider_job_id}", headers=self._headers()
                )
                resp.raise_for_status()
                body = resp.json()
        except AppError as exc:
            return TryOnPollResult(
                state="failed",
                stage="Try-on provider error",
                error_code=exc.code,
                error_message=exc.message,
            )
        except Exception:
            return TryOnPollResult(
                state="failed",
                stage="Try-on provider unreachable",
                error_code="TRYON_PROVIDER_UNAVAILABLE",
                error_message="Virtual try-on provider timed out while checking preview status.",
            )

        raw_status = str(body.get("status", "")).lower()
        if raw_status in {"starting", "in_queue", "processing"}:
            return TryOnPollResult(state="processing", stage=f"FASHN v1.6: {raw_status}")
        if raw_status == "completed":
            outputs = body.get("output") or []
            if isinstance(outputs, list) and outputs:
                first = str(outputs[0])
                if first.startswith("data:image/") and "," in first:
                    raw_b64 = first.split(",", 1)[1]
                    return TryOnPollResult(
                        state="ready",
                        stage="Preview ready",
                        result_bytes=base64.b64decode(raw_b64),
                    )
                if first.startswith("https://"):
                    with httpx.Client(timeout=15.0) as client:
                        img_resp = client.get(first)
                        img_resp.raise_for_status()
                        return TryOnPollResult(
                            state="ready", stage="Preview ready", result_bytes=img_resp.content
                        )
            return TryOnPollResult(
                state="failed",
                stage="Preview output missing",
                error_code="TRYON_OUTPUT_EMPTY",
                error_message="Provider completed without returning image bytes.",
            )

        return TryOnPollResult(
            state="failed",
            stage="Preview generation failed",
            error_code="TRYON_PROVIDER_FAILED",
            error_message=str(body.get("error") or "FASHN AI reported generation failure."),
        )


def generate_local_style_notes(
    *, product_title: str, brand: str, variant: str, occasion: str | None = None
) -> dict[str, object]:
    """Deterministic metadata-based styling suggestions (never judges user body)."""
    occasion_clean = (occasion or "casual daytime wear").strip()
    variant_lower = variant.lower()
    if "forest" in variant_lower or "green" in variant_lower or "evergreen" in variant_lower:
        harmony = (
            f"{variant} jersey from {brand} pairs cleanly with raw indigo denim, "
            "stone chinos, or warm cream trousers."
        )
    elif "black" in variant_lower or "charcoal" in variant_lower or "navy" in variant_lower:
        harmony = (
            f"{variant} tones balance high-contrast light ecru denim, olive twill, "
            "or structured grey wool trousers."
        )
    else:
        harmony = (
            f"{variant} knitwear anchors tonal monochrome bottoms or dark washed denim cleanly."
        )

    payload = {
        "color_harmony": harmony,
        "occasion_notes": (
            f"Well suited for {occasion_clean} with balanced crew neckline proportions "
            f"({product_title})."
        ),
        "styling_options": [
            "Wear untucked over straight-leg trousers to let the stitched hem fall naturally.",
            "Layer beneath an open overshirt or casual blazer to frame the collar cleanly.",
        ],
        "source": "local_rules_v1",
    }

    combined_text = " ".join(
        [
            str(payload["color_harmony"]),
            str(payload["occasion_notes"]),
            *payload["styling_options"],  # type: ignore[arg-type]
        ]
    ).lower()
    for banned in BANNED_STYLE_WORDS:
        if banned in combined_text:
            raise AppError(
                code="STYLE_POLICY_BLOCKED",
                message="Style suggestion failed neutrality check.",
                status_code=500,
            )

    return payload
