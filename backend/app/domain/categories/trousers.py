"""Trousers & bottoms category specification."""

from dataclasses import dataclass


@dataclass(frozen=True)
class TrousersCategoryExtension:
    category: str = "trousers"
    supported: bool = True
    tryon_supported: bool = False
    primary_dimension: str = "waist"
    required_dimensions: tuple[str, ...] = ("waist", "hip", "inseam")
    note: str = "Trousers match waist, hip, and inseam chart measurements."


TROUSERS_CATEGORY = TrousersCategoryExtension()
