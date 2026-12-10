"""Generate all FitCheck AI SVG brand files in /frontend/public/brand/.

PNG raster variants (favicon-32.png, apple-touch-icon-180.png, icon-512.png,
icon-512-maskable.png, og-image-1200x630.png) are rendered via scripts/render_brand_pngs.mjs
using Playwright Chromium so Space Grotesk typography and exact vector marks match pixel-for-pixel.
"""

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BRAND_DIR = ROOT / "frontend" / "public" / "brand"

# Exact primary mark SVG specified in the brand system
LOGO_MARK_SVG = """<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="FitCheck AI">
  <rect width="64" height="64" rx="16" fill="#0F6B5C"/>
  <g transform="translate(8 8)">
    <path d="M14 8 L6 14 L10 22 L15 20 L15 40 L33 40 L33 20 L38 22 L42 14 L34 8 Q24 14 14 8 Z" fill="#FFFFFF" stroke="#FFFFFF" stroke-width="1" stroke-linejoin="round"/>
    <path d="M15 30 H33 M18 30 V33 M21 30 V31.5 M24 30 V33 M27 30 V31.5 M30 30 V33" stroke="#0F6B5C" stroke-width="1.2" stroke-linecap="round"/>
  </g>
</svg>
"""

LOGO_MARK_REVERSE_SVG = """<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="FitCheck AI">
  <rect width="64" height="64" rx="16" fill="#DDEEE9"/>
  <g transform="translate(8 8)">
    <path d="M14 8 L6 14 L10 22 L15 20 L15 40 L33 40 L33 20 L38 22 L42 14 L34 8 Q24 14 14 8 Z" fill="#0F6B5C" stroke="#0F6B5C" stroke-width="1" stroke-linejoin="round"/>
    <path d="M15 30 H33 M18 30 V33 M21 30 V31.5 M24 30 V33 M27 30 V31.5 M30 30 V33" stroke="#DDEEE9" stroke-width="1.2" stroke-linecap="round"/>
  </g>
</svg>
"""

LOGO_LOCKUP_SVG = """<svg viewBox="0 0 288 80" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="FitCheck AI">
  <g transform="translate(12 12)">
    <rect width="56" height="56" rx="14" fill="#0F6B5C"/>
    <g transform="translate(7 7) scale(0.875)">
      <path d="M14 8 L6 14 L10 22 L15 20 L15 40 L33 40 L33 20 L38 22 L42 14 L34 8 Q24 14 14 8 Z" fill="#FFFFFF" stroke="#FFFFFF" stroke-width="1" stroke-linejoin="round"/>
      <path d="M15 30 H33 M18 30 V33 M21 30 V31.5 M24 30 V33 M27 30 V31.5 M30 30 V33" stroke="#0F6B5C" stroke-width="1.2" stroke-linecap="round"/>
    </g>
  </g>
  <text x="82" y="50" font-family="'Space Grotesk', system-ui, sans-serif" font-size="31" letter-spacing="-0.02em">
    <tspan font-weight="700" fill="#1B1B1F">FitCheck</tspan><tspan font-weight="500" fill="#0F6B5C"> AI</tspan>
  </text>
</svg>
"""

LOGO_LOCKUP_REVERSE_SVG = """<svg viewBox="0 0 288 80" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="FitCheck AI">
  <g transform="translate(12 12)">
    <rect width="56" height="56" rx="14" fill="#DDEEE9"/>
    <g transform="translate(7 7) scale(0.875)">
      <path d="M14 8 L6 14 L10 22 L15 20 L15 40 L33 40 L33 20 L38 22 L42 14 L34 8 Q24 14 14 8 Z" fill="#0F6B5C" stroke="#0F6B5C" stroke-width="1" stroke-linejoin="round"/>
      <path d="M15 30 H33 M18 30 V33 M21 30 V31.5 M24 30 V33 M27 30 V31.5 M30 30 V33" stroke="#DDEEE9" stroke-width="1.2" stroke-linecap="round"/>
    </g>
  </g>
  <text x="82" y="50" font-family="'Space Grotesk', system-ui, sans-serif" font-size="31" letter-spacing="-0.02em">
    <tspan font-weight="700" fill="#FFFFFF">FitCheck</tspan><tspan font-weight="500" fill="#4FB8A3"> AI</tspan>
  </text>
</svg>
"""


def main() -> int:
    BRAND_DIR.mkdir(parents=True, exist_ok=True)
    files = {
        "logo-mark.svg": LOGO_MARK_SVG,
        "logo-mark-reverse.svg": LOGO_MARK_REVERSE_SVG,
        "logo-lockup.svg": LOGO_LOCKUP_SVG,
        "logo-lockup-reverse.svg": LOGO_LOCKUP_REVERSE_SVG,
        "favicon.svg": LOGO_MARK_SVG,
    }
    for name, content in files.items():
        target = BRAND_DIR / name
        target.write_text(content, encoding="utf-8")
        print(f"Generated {target.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
