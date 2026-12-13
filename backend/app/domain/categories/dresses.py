"""Dresses category definition and sizing specification."""

from dataclasses import dataclass


@dataclass(frozen=True)
class DressCategorySpec:
    category: str = "dress"
    supported: bool = True
    tryon_supported: bool = True
    primary_dimension: str = "chest"
    required_dimensions: tuple[str, ...] = ("chest", "waist", "hip", "length")
    note: str = "Dresses combine bust/chest, waist, hip, and garment length proportions."


DRESS_CATEGORY = DressCategorySpec()
