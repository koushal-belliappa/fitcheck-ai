"""Try-On (Mock, Local Studio Composite, & FASHN AI v1.6) and neutral Style Notes."""

import base64
import io
import math
import re
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlparse

import httpx
from PIL import Image, ImageDraw, ImageFilter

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


def classify_rgb_color_name(r: int, g: int, b: int) -> str:
    """Map an average RGB swatch to a calm plain-English color description."""
    brightness = (r + g + b) / 3.0
    if max(r, g, b) - min(r, g, b) < 24:
        if brightness < 55:
            return "charcoal black"
        if brightness < 140:
            return "slate grey"
        if brightness > 215:
            return "warm ivory"
        return "heather stone"
    if g >= r and g >= b:
        return "forest green" if brightness < 140 else "sage green"
    if b >= r and b >= g:
        return "midnight navy" if brightness < 110 else "cobalt blue"
    if r >= g and r >= b:
        if g > 145:
            return "marigold amber" if b < 110 else "soft blush"
        if b > 120:
            return "plum burgundy"
        return "terracotta crimson" if brightness < 150 else "warm coral"
    return "classic tonal"


class LocalCompositeTryOnAdapter:
    """Offline/CPU garment-on-photo preview compositor using Pillow (no body judging)."""

    provider_name = "fitcheck-studio-composite"

    def fetch_garment_bytes_if_url(self, garment_ref: str | None) -> bytes | None:
        if not garment_ref:
            return None
        if garment_ref.startswith("data:image/") and "," in garment_ref:
            try:
                header, payload = garment_ref.split(",", 1)
                if ";base64" in header:
                    return base64.b64decode(payload)
            except Exception:
                return None
        parsed = urlparse(garment_ref)
        if parsed.scheme != "https" or not parsed.hostname:
            return None
        host = parsed.hostname.lower()
        if host in {"localhost", "127.0.0.1", "0.0.0.0", "::1"} or host.endswith(".local"):
            return None
        try:
            with httpx.Client(
                timeout=6.0,
                follow_redirects=False,
                headers={"User-Agent": "FitCheckAI/1.0"},
            ) as client:
                resp = client.get(garment_ref)
                resp.raise_for_status()
                return resp.content[:4_000_000]
        except Exception:
            return None

    def _remove_studio_background(self, garment_img: Image.Image) -> Image.Image:
        rgba = garment_img.convert("RGBA")
        w, h = rgba.size
        if w < 10 or h < 10:
            return rgba
        px = rgba.load()
        assert px is not None
        corners = [
            px[0, 0],
            px[w - 1, 0],
            px[0, h - 1],
            px[w - 1, h - 1],
        ]
        bg_r = sum(c[0] for c in corners) / 4.0
        bg_g = sum(c[1] for c in corners) / 4.0
        bg_b = sum(c[2] for c in corners) / 4.0

        corner_spread = max(math.dist((c[0], c[1], c[2]), (bg_r, bg_g, bg_b)) for c in corners)
        # Only strip uniform corner backgrounds (white/cream/studio backdrops)
        if corner_spread > 55 and bg_r < 220:
            return rgba

        alpha_mask = Image.new("L", (w, h), 255)
        am = alpha_mask.load()
        assert am is not None
        for y in range(h):
            for x in range(w):
                r, g, b, a = px[x, y]
                if a == 0:
                    am[x, y] = 0
                    continue
                dist = math.sqrt((r - bg_r) ** 2 + (g - bg_g) ** 2 + (b - bg_b) ** 2)
                if dist < 24:
                    am[x, y] = 0
                elif dist < 52:
                    am[x, y] = int(((dist - 24) / 28.0) * 255)
                else:
                    am[x, y] = min(a, 255)
        alpha_mask = alpha_mask.filter(ImageFilter.GaussianBlur(radius=1.4))
        rgba.putalpha(alpha_mask)
        bbox = rgba.getbbox()
        if bbox:
            cropped = rgba.crop(bbox)
            if cropped.width >= 20 and cropped.height >= 20:
                return cropped
        return rgba

    def _fallback_silhouette(
        self, target_w: int, target_h: int, *, category: str, tint: tuple[int, int, int]
    ) -> Image.Image:
        layer = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
        draw = ImageDraw.Draw(layer)
        fill = (*tint, 232)
        hem = (max(0, tint[0] - 18), max(0, tint[1] - 18), max(0, tint[2] - 18), 245)
        if category == "dress":
            pts = [
                (int(target_w * 0.25), int(target_h * 0.03)),
                (int(target_w * 0.04), int(target_h * 0.16)),
                (int(target_w * 0.16), int(target_h * 0.26)),
                (int(target_w * 0.24), int(target_h * 0.20)),
                (int(target_w * 0.27), int(target_h * 0.36)),
                (int(target_w * 0.08), int(target_h * 0.96)),
                (int(target_w * 0.92), int(target_h * 0.96)),
                (int(target_w * 0.73), int(target_h * 0.36)),
                (int(target_w * 0.76), int(target_h * 0.20)),
                (int(target_w * 0.84), int(target_h * 0.26)),
                (int(target_w * 0.96), int(target_h * 0.16)),
                (int(target_w * 0.75), int(target_h * 0.03)),
                (int(target_w * 0.61), int(target_h * 0.08)),
                (int(target_w * 0.39), int(target_h * 0.08)),
            ]
        else:
            pts = [
                (int(target_w * 0.27), int(target_h * 0.04)),
                (int(target_w * 0.04), int(target_h * 0.22)),
                (int(target_w * 0.14), int(target_h * 0.42)),
                (int(target_w * 0.24), int(target_h * 0.34)),
                (int(target_w * 0.24), int(target_h * 0.95)),
                (int(target_w * 0.76), int(target_h * 0.95)),
                (int(target_w * 0.76), int(target_h * 0.34)),
                (int(target_w * 0.86), int(target_h * 0.42)),
                (int(target_w * 0.96), int(target_h * 0.22)),
                (int(target_w * 0.73), int(target_h * 0.04)),
                (int(target_w * 0.60), int(target_h * 0.10)),
                (int(target_w * 0.40), int(target_h * 0.10)),
            ]
        draw.polygon(pts, fill=fill, outline=hem)
        return layer

    def _variant_rgb(self, variant: str) -> tuple[int, int, int]:
        v = variant.lower()
        if "forest" in v or "green" in v or "evergreen" in v:
            return (15, 107, 92)
        if "navy" in v or "blue" in v or "indigo" in v:
            return (27, 58, 92)
        if "red" in v or "crimson" in v or "burgundy" in v or "rose" in v:
            return (142, 43, 56)
        if "gold" in v or "marigold" in v or "yellow" in v:
            return (214, 158, 46)
        if "black" in v or "charcoal" in v:
            return (36, 40, 42)
        if "white" in v or "ivory" in v or "cream" in v:
            return (236, 231, 220)
        return (26, 79, 68)

    def composite(
        self,
        *,
        person_jpeg: bytes,
        garment_bytes: bytes | None,
        garment_image_url: str | None,
        category: str = "tshirt",
        variant: str = "Evergreen",
    ) -> tuple[bytes, str]:
        """Composite garment/dress over the uploaded portrait torso and return JPEG + tone."""
        person = Image.open(io.BytesIO(person_jpeg)).convert("RGBA")
        pw, ph = person.size
        is_dress = category in {"dress", "outerwear"}

        box_w = int(pw * (0.56 if category == "dress" else 0.50))
        box_h = int(ph * (0.60 if is_dress else 0.36))
        top_y = int(ph * 0.21)

        loaded_garment: Image.Image | None = None
        raw_g = garment_bytes or self.fetch_garment_bytes_if_url(garment_image_url)
        if raw_g:
            try:
                loaded_garment = self._remove_studio_background(Image.open(io.BytesIO(raw_g)))
            except Exception:
                loaded_garment = None

        if loaded_garment is not None:
            gw, gh = loaded_garment.size
            scale = min(box_w / max(1, gw), box_h / max(1, gh))
            resized = loaded_garment.resize(
                (max(24, int(gw * scale)), max(24, int(gh * scale))),
                Image.Resampling.LANCZOS,
            )
            # Sample center patch to report real garment color tone cleanly
            cx, cy = resized.width // 2, resized.height // 2
            cr, cg, cb, _ = resized.getpixel((cx, cy))
            tone = classify_rgb_color_name(cr, cg, cb)
        else:
            rgb = self._variant_rgb(variant)
            resized = self._fallback_silhouette(box_w, box_h, category=category, tint=rgb)
            tone = classify_rgb_color_name(*rgb)

        paste_x = max(0, (pw - resized.width) // 2)
        paste_y = min(max(0, top_y), max(0, ph - resized.height - 8))

        # Subtle neck feather + drop shadow beneath shoulders/hem for grounded layering
        shadow = Image.new("RGBA", person.size, (0, 0, 0, 0))
        s_alpha = resized.getchannel("A").point(lambda a: int(a * 0.24))
        shadow_patch = Image.new("RGBA", resized.size, (16, 20, 18, 0))
        shadow_patch.putalpha(s_alpha)
        shadow.paste(shadow_patch, (paste_x + 4, paste_y + 8))
        shadow = shadow.filter(ImageFilter.GaussianBlur(radius=6))

        composited = Image.alpha_composite(person, shadow)
        overlay_canvas = Image.new("RGBA", person.size, (0, 0, 0, 0))
        overlay_canvas.paste(resized, (paste_x, paste_y), resized)
        composited = Image.alpha_composite(composited, overlay_canvas)

        out = io.BytesIO()
        composited.convert("RGB").save(out, format="JPEG", quality=90)
        return out.getvalue(), tone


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
        fashn_cat = "one-pieces" if category == "dress" else "tops"
        payload: dict[str, Any] = {
            "model_name": "tryon-v1.6",
            "inputs": {
                "model_image": model_data_uri,
                "garment_image": garment_image_b64_or_url,
                "category": fashn_cat,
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
    *,
    product_title: str,
    brand: str,
    variant: str,
    category: str = "tshirt",
    occasion: str | None = None,
) -> dict[str, object]:
    """Deterministic metadata-based styling suggestions (never judges user body)."""
    occasion_clean = (occasion or "casual daytime wear").strip()
    variant_lower = variant.lower()
    if "forest" in variant_lower or "green" in variant_lower or "evergreen" in variant_lower:
        harmony = (
            f"{variant} tones from {brand} pair cleanly with warm cream, champagne gold, "
            "soft beige outerwear, or dark espresso leather accessories."
            if category == "dress"
            else (
                f"{variant} jersey from {brand} pairs cleanly with raw indigo denim, "
                "stone chinos, or warm cream trousers."
            )
        )
    elif "black" in variant_lower or "charcoal" in variant_lower or "navy" in variant_lower:
        harmony = (
            f"{variant} tones balance high-contrast ecru knitwear, brushed silver accents, "
            "or structured camel tailoring."
        )
    else:
        harmony = (
            f"{variant} palette pairs effortlessly with neutral earth layers, "
            "clean off-white accessories, or tonal denim."
        )

    if category == "dress":
        occasion_note = (
            f"Well suited for {occasion_clean}; balance the neckline and hemline of "
            f"{product_title} with structured footwear or an airy breathable layer."
        )
        options = [
            "Layer an unbuttoned linen blazer or cropped cardigan over the shoulders "
            "for cooler evenings.",
            "Pair with minimal block heels or clean tonal flats to keep focus on the dress drape.",
        ]
    elif category == "outerwear":
        occasion_note = (
            f"Works cleanly for {occasion_clean}; {product_title} layers comfortably over "
            "fine-gauge knits or cotton tees."
        )
        options = [
            "Leave the front open over a monochrome base column for clean vertical framing.",
            "Match cuffs and belt hardware for a cohesive layered palette.",
        ]
    else:
        occasion_note = (
            f"Well suited for {occasion_clean} with balanced crew neckline proportions "
            f"({product_title})."
        )
        options = [
            "Wear untucked over straight-leg trousers to let the stitched hem fall naturally.",
            "Layer beneath an open overshirt or casual blazer to frame the collar cleanly.",
        ]

    payload = {
        "color_harmony": harmony,
        "occasion_notes": occasion_note,
        "styling_options": options,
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
        if banned.startswith("/"):
            matched = banned in combined_text
        else:
            matched = bool(re.search(rf"\b{re.escape(banned)}\b", combined_text))
        if matched:
            raise AppError(
                code="STYLE_POLICY_BLOCKED",
                message="Style suggestion failed neutrality check.",
                status_code=500,
            )

    return payload
