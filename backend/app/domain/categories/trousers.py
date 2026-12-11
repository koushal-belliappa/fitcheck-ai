"""Trousers category extension boundary (post-release)."""

from dataclasses import dataclass


@dataclass(frozen=True)
class TrousersCategoryExtension:
    category: str = "trousers"
    supported: bool = False
    tryon_supported: bool = False
    required_dimensions: tuple[str, ...] = ("waist", "hip", "inseam")
    note: str = "Trousers require waist/hip/inseam tables (planned extension)."
