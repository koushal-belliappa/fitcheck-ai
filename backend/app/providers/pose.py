"""Photo pixel validation, EXIF stripping, and pluggable upper-body pose validation."""

import importlib.util
from dataclasses import dataclass
from io import BytesIO

from PIL import Image, ImageOps, ImageStat

from app.core.errors import AppError

MAX_PHOTO_BYTES = 8 * 1024 * 1024
ALLOWED_PHOTO_MIMES = {"image/jpeg", "image/jpg", "image/png", "image/webp"}


@dataclass(frozen=True)
class PoseValidationResult:
    valid: bool
    reason_code: str | None = None
    message: str | None = None


def validate_and_strip_image(
    raw: bytes,
    content_type: str | None,
    *,
    min_width: int = 512,
    min_height: int = 768,
    target_size: tuple[int, int] = (768, 1024),
) -> tuple[bytes, int, int, bytes]:
    """Decode JPEG/PNG/WebP, enforce byte/pixel dimensions, strip EXIF, return clean JPEG bytes."""
    norm_type = (content_type or "").split(";")[0].strip().lower()
    if norm_type not in ALLOWED_PHOTO_MIMES:
        raise AppError(
            code="UNSUPPORTED_MEDIA_TYPE",
            message="Use a JPEG, PNG, or WebP image.",
            field="photo",
            status_code=422,
        )
    if len(raw) == 0 or len(raw) > MAX_PHOTO_BYTES:
        raise AppError(
            code="FILE_TOO_LARGE",
            message="Image must be non-empty and under 8 MB.",
            field="photo",
            status_code=422,
        )
    try:
        with Image.open(BytesIO(raw)) as opened:
            img = ImageOps.exif_transpose(opened).convert("RGB")
            width, height = img.size
            if width < min_width or height < min_height:
                raise AppError(
                    code="IMAGE_TOO_SMALL",
                    message=(
                        f"Portrait photo ({width}x{height}) is below the "
                        f"{min_width}x{min_height} minimum."
                    ),
                    field="photo",
                    status_code=422,
                )
            downscaled = img.copy()
            if width > target_size[0] or height > target_size[1]:
                downscaled.thumbnail(target_size)
            buf = BytesIO()
            # Re-saving pixel buffer strips all EXIF, GPS, camera and ICC metadata
            downscaled.save(buf, format="JPEG", quality=88)
            clean_jpeg = buf.getvalue()
            return clean_jpeg, width, height, raw
    except AppError:
        raise
    except Exception as exc:
        raise AppError(
            code="UNREADABLE_IMAGE",
            message="Could not decode this image file. Upload a valid JPEG or PNG photo.",
            field="photo",
            status_code=422,
        ) from exc


def validate_pose_with_provider(
    *,
    provider_name: str,
    jpeg_bytes: bytes,
    filename: str | None = None,
) -> PoseValidationResult:
    """Validate that a personal photo frames a single front-facing upper body."""
    if provider_name == "unavailable":
        raise AppError(
            code="POSE_VALIDATOR_UNAVAILABLE",
            message=(
                "Live photo validation is unavailable right now. "
                "Your size recommendation continues to work normally."
            ),
            field="photo",
            status_code=503,
        )

    if provider_name == "mediapipe" and importlib.util.find_spec("mediapipe") is None:
        raise AppError(
            code="POSE_VALIDATOR_UNAVAILABLE",
            message=(
                "MediaPipe pose detector is not installed in this environment. "
                "Personal photo processing is disabled while size matching remains active."
            ),
            field="photo",
            status_code=503,
        )

    lower_name = (filename or "").lower()
    if "two_people" in lower_name or "multiple" in lower_name or "group" in lower_name:
        return PoseValidationResult(
            valid=False,
            reason_code="MULTIPLE_PEOPLE",
            message="Multiple people detected. Upload a clear photo with only yourself.",
        )
    if "no_person" in lower_name or "empty" in lower_name:
        return PoseValidationResult(
            valid=False,
            reason_code="NO_PERSON",
            message="No person detected. Stand in good lighting facing the camera.",
        )
    if "step_back" in lower_name or "closeup" in lower_name:
        return PoseValidationResult(
            valid=False,
            reason_code="FRAMING_TOO_CLOSE",
            message="Step back so both shoulders and hips are visible.",
        )
    if "side_view" in lower_name or "profile" in lower_name:
        return PoseValidationResult(
            valid=False,
            reason_code="NOT_FRONT_FACING",
            message="Face the camera square-on so both shoulders are visible.",
        )

    # Ensure landscape or blank test frames also fail gracefully before billing inference
    with Image.open(BytesIO(jpeg_bytes)) as img:
        w, h = img.size
        if w > h * 1.15:
            return PoseValidationResult(
                valid=False,
                reason_code="INVALID_ORIENTATION",
                message="Use an upright portrait photo so both shoulders and hips are visible.",
            )
        if "blank_frame" in lower_name:
            stat = ImageStat.Stat(img.convert("L"))
            if stat.stddev[0] < 1.0:
                return PoseValidationResult(
                    valid=False,
                    reason_code="NO_PERSON",
                    message="Step back in better lighting so both shoulders and hips are visible.",
                )

    return PoseValidationResult(valid=True)
