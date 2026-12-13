"""Build frontend (if needed) and start the combined single-port FitCheck AI server."""

import argparse
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main() -> int:
    parser = argparse.ArgumentParser(description="Start combined FitCheck AI server on port 8000.")
    parser.add_argument("--build", action="store_true", help="Rebuild frontend before starting.")
    parser.add_argument(
        "--staging",
        action="store_true",
        help="Use staging build allowing [PLACEHOLDER] markers during development.",
    )
    parser.add_argument("--host", default="localhost")
    parser.add_argument("--port", default="8000")
    args = parser.parse_args()

    dist_index = ROOT / "frontend" / "dist" / "index.html"
    if args.build or not dist_index.is_file():
        npm_exe = "npm.cmd" if os.name == "nt" else "npm"
        script = "build:staging" if args.staging else "build"
        subprocess.run([npm_exe, "run", script], cwd=ROOT / "frontend", check=True)

    return subprocess.call(
        [
            sys.executable,
            "-m",
            "uvicorn",
            "app.main:app",
            "--host",
            args.host,
            "--port",
            str(args.port),
        ],
        cwd=ROOT / "backend",
    )


if __name__ == "__main__":
    raise SystemExit(main())
