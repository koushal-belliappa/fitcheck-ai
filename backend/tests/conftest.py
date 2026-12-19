"""Isolate the module-level ASGI application during test collection."""

import os
from pathlib import Path
from tempfile import TemporaryDirectory

_test_database = TemporaryDirectory(prefix="fitcheck-tests-", ignore_cleanup_errors=True)
os.environ["DATABASE_URL"] = f"sqlite:///{Path(_test_database.name).as_posix()}/default.db"
