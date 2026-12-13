"""Shoes category specification (foot-length and US/UK/EU label support)."""

from dataclasses import dataclass


@dataclass(frozen=True)
class ShoeCategoryExtension:
    category: str = "shoes"
    supported: bool = True
    tryon_supported: bool = False
    primary_dimension: str = "foot_length"
    required_dimensions: tuple[str, ...] = ("foot_length",)
    note: str = "Shoes match measured foot length (cm/in) to brand US/UK/EU/CM charts."


SHOES_CATEGORY = ShoeCategoryExtension()
