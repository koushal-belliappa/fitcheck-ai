"""Shoes category extension boundary (post-release)."""

from dataclasses import dataclass


@dataclass(frozen=True)
class ShoeCategoryExtension:
    category: str = "shoes"
    supported: bool = False
    tryon_supported: bool = False
    required_dimensions: tuple[str, ...] = ("foot_length", "foot_width")
    note: str = "Shoes use separate regional US/UK/EU/CM conversion tables (planned extension)."
