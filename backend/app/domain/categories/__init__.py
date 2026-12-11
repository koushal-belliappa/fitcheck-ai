"""Category sizing extension boundaries.

Tops (T-shirts and tops) are supported in the First Working Release.
Shoes and trousers are isolated modules reserved for post-release expansion.
"""

from app.domain.categories.shoes import ShoeCategoryExtension
from app.domain.categories.tops import TOPS_CATEGORY, TopCategorySpec
from app.domain.categories.trousers import TrousersCategoryExtension

__all__ = [
    "ShoeCategoryExtension",
    "TOPS_CATEGORY",
    "TopCategorySpec",
    "TrousersCategoryExtension",
]
