r"""Clear all user accounts, sessions, cached products, and temp try-on artifacts.

Run from repo root on Windows PowerShell:
    .\backend\.venv\Scripts\python.exe scripts\reset_db.py

Pass --with-samples to immediately re-seed the two SAMPLE tees and synthetic fixture
with zero user accounts. Without --with-samples, all application tables are cleared
to 0 rows while keeping schema and Alembic version history intact.
"""

from __future__ import annotations

import argparse
import os
import shutil
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import app.models.v1_models  # noqa: F401,E402 - register all ORM tables
from app.core.config import Settings  # noqa: E402
from app.models.base import Base, build_engine, build_session_factory, initialize_schema  # noqa: E402
from sqlalchemy import delete, func, inspect, select, text  # noqa: E402


def _resolve_target_database_url() -> str:
    explicit = os.environ.get("DATABASE_URL") or os.environ.get("POSTGRES_URL")
    if explicit:
        return explicit.strip()
    return f"sqlite:///{(BACKEND_DIR / 'fitcheck_dev.db').as_posix()}"


def _clear_temp_dirs(settings: Settings) -> list[str]:
    removed: list[str] = []
    candidates = {
        (BACKEND_DIR / "tmp" / "fitcheck_temp").resolve(),
        (REPO_ROOT / "tmp" / "fitcheck_temp").resolve(),
        Path(settings.temp_storage_dir).expanduser().resolve(),
    }
    for folder in sorted(candidates):
        if folder.exists() and folder.is_dir():
            shutil.rmtree(folder, ignore_errors=True)
            removed.append(str(folder))
    for stray in (REPO_ROOT / "fitcheck_dev.db",):
        if stray.is_file():
            stray.unlink()
            removed.append(str(stray))
    return removed


def reset_database(*, with_samples: bool = False) -> dict[str, tuple[int, int]]:
    db_url = _resolve_target_database_url()
    os.environ["DATABASE_URL"] = db_url
    settings = Settings.from_env()
    engine = build_engine(settings.database_url)
    initialize_schema(engine)

    session_factory = build_session_factory(engine)
    inspector = inspect(engine)
    existing_tables = set(inspector.get_table_names())
    counts: dict[str, tuple[int, int]] = {}

    with session_factory() as db:
        before: dict[str, int] = {}
        for table in Base.metadata.sorted_tables:
            if table.name in existing_tables:
                before[table.name] = int(db.scalar(select(func.count()).select_from(table)) or 0)
            else:
                before[table.name] = 0

        for table in reversed(Base.metadata.sorted_tables):
            if table.name in existing_tables:
                db.execute(delete(table))
        db.commit()

        if with_samples:
            import scripts.seed as seed_mod  # noqa: WPS433

            seed_mod.main()

        for table in Base.metadata.sorted_tables:
            after_count = (
                int(db.scalar(select(func.count()).select_from(table)) or 0)
                if table.name in existing_tables
                else 0
            )
            counts[table.name] = (before[table.name], after_count)

    if settings.database_url.startswith("sqlite"):
        with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as conn:
            conn.execute(text("VACUUM"))

    _clear_temp_dirs(settings)
    return counts


def main() -> int:
    parser = argparse.ArgumentParser(description="Clear FitCheck AI accounts and database state.")
    parser.add_argument(
        "--with-samples",
        action="store_true",
        help="Re-seed SAMPLE Tee A, Sample Tee B, and synthetic LoomCraft fixture after clearing.",
    )
    args = parser.parse_args()

    if str(REPO_ROOT) not in sys.path:
        sys.path.insert(0, str(REPO_ROOT))

    counts = reset_database(with_samples=args.with_samples)
    print(f"Database cleared ({_resolve_target_database_url()}):")
    for table_name, (before_n, after_n) in counts.items():
        print(f"  {table_name}: {before_n} -> {after_n}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
