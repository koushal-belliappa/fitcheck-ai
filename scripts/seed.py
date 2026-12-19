"""Repeatable idempotent database seed script for FitCheck AI.

Run from repo root on Windows PowerShell:
    python scripts/seed.py
"""

import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import json  # noqa: E402

from app.api.v1 import seed_sample_products  # noqa: E402
from app.core.config import get_settings  # noqa: E402
from app.models.base import build_engine, build_session_factory, initialize_schema  # noqa: E402
from app.models.v1_models import ProductRow  # noqa: E402
from app.providers.retailer import synthetic_loomcraft_import  # noqa: E402


def main() -> int:
    settings = get_settings()
    engine = build_engine(settings.database_url)
    initialize_schema(engine)
    session_factory = build_session_factory(engine)

    with session_factory() as db:
        seed_sample_products(db)
        loomcraft = synthetic_loomcraft_import(
            "https://loomcraft.example/products/organic-crew-tee"
        )
        if db.get(ProductRow, "synthetic-loomcraft-tee") is None:
            db.add(
                ProductRow(
                    id="synthetic-loomcraft-tee",
                    owner_session_id=None,
                    owner_user_id=None,
                    canonical_key=loomcraft.canonical_key,
                    url=loomcraft.url,
                    title=loomcraft.title,
                    brand=loomcraft.brand,
                    variant=loomcraft.variant,
                    category=loomcraft.category,
                    image_url=loomcraft.image_url,
                    chart_status=loomcraft.chart_status,
                    source_kind="retailer_import",
                    tryon_supported=loomcraft.tryon_supported,
                    is_sample=True,
                    chart_version=1,
                    chart_json=json.dumps(loomcraft.chart),
                    stock_json=json.dumps(loomcraft.stock_by_size),
                    provenance_json=json.dumps(loomcraft.provenance),
                    observed_at=loomcraft.observed_at,
                    cached_until=None,
                )
            )
            db.commit()

    print("Seeded Sample Tee A, Sample Tee B, and synthetic LoomCraft Basics fixture cleanly.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
