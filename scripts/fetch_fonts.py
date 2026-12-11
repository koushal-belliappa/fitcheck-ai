"""Download self-hosted Barlow Condensed, DM Sans, Space Grotesk, and Inter .woff2 fonts."""

from pathlib import Path
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
FONTS_DIR = ROOT / "frontend" / "public" / "fonts"

FONT_FILES = {
    "barlow-condensed-600.woff2": (
        "https://cdn.jsdelivr.net/npm/@fontsource/barlow-condensed@5.2.5/files/"
        "barlow-condensed-latin-600-normal.woff2"
    ),
    "barlow-condensed-700.woff2": (
        "https://cdn.jsdelivr.net/npm/@fontsource/barlow-condensed@5.2.5/files/"
        "barlow-condensed-latin-700-normal.woff2"
    ),
    "dm-sans-400.woff2": (
        "https://cdn.jsdelivr.net/npm/@fontsource/dm-sans@5.2.5/files/"
        "dm-sans-latin-400-normal.woff2"
    ),
    "dm-sans-500.woff2": (
        "https://cdn.jsdelivr.net/npm/@fontsource/dm-sans@5.2.5/files/"
        "dm-sans-latin-500-normal.woff2"
    ),
    "dm-sans-700.woff2": (
        "https://cdn.jsdelivr.net/npm/@fontsource/dm-sans@5.2.5/files/"
        "dm-sans-latin-700-normal.woff2"
    ),
    "space-grotesk-500.woff2": (
        "https://cdn.jsdelivr.net/npm/@fontsource/space-grotesk@5.2.5/files/"
        "space-grotesk-latin-500-normal.woff2"
    ),
    "space-grotesk-700.woff2": (
        "https://cdn.jsdelivr.net/npm/@fontsource/space-grotesk@5.2.5/files/"
        "space-grotesk-latin-700-normal.woff2"
    ),
    "inter-400.woff2": (
        "https://cdn.jsdelivr.net/npm/@fontsource/inter@5.2.5/files/"
        "inter-latin-400-normal.woff2"
    ),
    "inter-500.woff2": (
        "https://cdn.jsdelivr.net/npm/@fontsource/inter@5.2.5/files/"
        "inter-latin-500-normal.woff2"
    ),
    "inter-600.woff2": (
        "https://cdn.jsdelivr.net/npm/@fontsource/inter@5.2.5/files/"
        "inter-latin-600-normal.woff2"
    ),
}


def main() -> int:
    FONTS_DIR.mkdir(parents=True, exist_ok=True)
    for filename, url in FONT_FILES.items():
        target = FONTS_DIR / filename
        if target.exists() and target.stat().st_size > 1000:
            print(f"Already present {target.relative_to(ROOT)}")
            continue
        req = urllib.request.Request(url, headers={"User-Agent": "FitCheckAI-Setup/1.0"})
        with urllib.request.urlopen(req, timeout=30) as resp:
            data = resp.read()
        target.write_bytes(data)
        print(f"Saved {target.relative_to(ROOT)} ({len(data)} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
