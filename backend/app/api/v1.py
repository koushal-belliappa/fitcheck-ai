"""Versioned API entry point."""

from fastapi import APIRouter

from app.api import accounts, personal, products, recommendations, tryon
from app.api.shared import seed_sample_products as seed_sample_products

router = APIRouter(prefix="/api/v1", tags=["v1"])
for feature in (accounts, products, recommendations, tryon, personal):
    router.include_router(feature.router)
