"""Category sizing specifications for tops, dresses, outerwear, trousers, and shoes."""

from app.domain.categories.dresses import DRESS_CATEGORY, DressCategorySpec
from app.domain.categories.shoes import SHOES_CATEGORY, ShoeCategoryExtension
from app.domain.categories.tops import TOPS_CATEGORY, TopCategorySpec
from app.domain.categories.trousers import TROUSERS_CATEGORY, TrousersCategoryExtension

TRYON_ELIGIBLE_CATEGORIES: frozenset[str] = frozenset(
    {"tshirt", "top", "shirt", "dress", "outerwear"}
)
SUPPORTED_CATEGORIES: frozenset[str] = frozenset(
    {"tshirt", "top", "shirt", "dress", "outerwear", "trousers", "shoes"}
)

__all__ = [
    "DRESS_CATEGORY",
    "DressCategorySpec",
    "SHOES_CATEGORY",
    "SUPPORTED_CATEGORIES",
    "ShoeCategoryExtension",
    "TOPS_CATEGORY",
    "TROUSERS_CATEGORY",
    "TRYON_ELIGIBLE_CATEGORIES",
    "TopCategorySpec",
    "TrousersCategoryExtension",
]
