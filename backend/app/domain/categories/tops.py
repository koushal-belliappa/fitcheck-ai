"""Tops & T-shirts category definition for the First Working Release."""

from dataclasses import dataclass


@dataclass(frozen=True)
class TopCategorySpec:
    category: str = "tshirt"
    supported: bool = True
    tryon_supported: bool = True
    primary_dimension: str = "chest"
    linear_dimensions: tuple[str, ...] = ("shoulder", "sleeve", "length")


TOPS_CATEGORY = TopCategorySpec()
