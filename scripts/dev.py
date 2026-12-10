"""Start backend (FastAPI) and frontend (Vite) development servers together."""

import os
from pathlib import Path
import signal
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]


def main() -> int:
    backend_cmd = [
        sys.executable,
        "-m",
        "uvicorn",
        "app.main:app",
        "--reload",
        "--host",
        "127.0.0.1",
        "--port",
        "8000",
    ]
    npm_exe = "npm.cmd" if os.name == "nt" else "npm"
    frontend_cmd = [npm_exe, "run", "dev"]

    backend_proc = subprocess.Popen(backend_cmd, cwd=ROOT / "backend")
    frontend_proc = subprocess.Popen(frontend_cmd, cwd=ROOT / "frontend")

    def shutdown(*_args: object) -> None:
        for proc in (frontend_proc, backend_proc):
            if proc.poll() is None:
                proc.terminate()

    signal.signal(signal.SIGINT, shutdown)
    signal.signal(signal.SIGTERM, shutdown)

    try:
        return backend_proc.wait() or frontend_proc.wait()
    finally:
        shutdown()


if __name__ == "__main__":
    raise SystemExit(main())
