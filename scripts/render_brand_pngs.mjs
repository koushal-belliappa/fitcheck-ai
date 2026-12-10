import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(SCRIPT_DIR, "..");
const require = createRequire(path.join(ROOT, "frontend", "package.json"));
const { chromium } = require("playwright");

const BRAND_DIR = path.join(ROOT, "frontend", "public", "brand");
const FONTS_DIR = path.join(ROOT, "frontend", "public", "fonts");

function fontBase64(filename) {
  const file = path.join(FONTS_DIR, filename);
  return fs.readFileSync(file).toString("base64");
}

const MARK_SVG = fs.readFileSync(path.join(BRAND_DIR, "logo-mark.svg"), "utf8");
const MARK_REVERSE_SVG = fs.readFileSync(path.join(BRAND_DIR, "logo-mark-reverse.svg"), "utf8");

async function renderHtmlToPng(page, html, width, height, outFile, transparent = false) {
  await page.setViewportSize({ width, height });
  await page.setContent(html, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: path.join(BRAND_DIR, outFile),
    omitBackground: transparent,
  });
  console.log(`Generated frontend/public/brand/${outFile} (${width}x${height})`);
}

async function main() {
  const sg500 = fontBase64("space-grotesk-500.woff2");
  const sg700 = fontBase64("space-grotesk-700.woff2");
  const inter500 = fontBase64("inter-500.woff2");

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ deviceScaleFactor: 1 });

    // 1. Standard mark PNGs (transparent outside rounded rect)
    for (const [size, name] of [
      [32, "favicon-32.png"],
      [180, "apple-touch-icon-180.png"],
      [512, "icon-512.png"],
    ]) {
      await renderHtmlToPng(
        page,
        `<!doctype html><html><body style="margin:0;width:${size}px;height:${size}px;background:transparent;display:grid;place-items:center;">
          <div style="width:${size}px;height:${size}px;">${MARK_SVG.replace("<svg ", `<svg width="${size}" height="${size}" `)}</div>
        </body></html>`,
        size,
        size,
        name,
        true
      );
    }

    // 2. Maskable 512 icon (full-bleed Forest background, centered white shirt within 72% safe zone)
    await renderHtmlToPng(
      page,
      `<!doctype html><html><body style="margin:0;width:512px;height:512px;background:#0F6B5C;display:grid;place-items:center;">
        <div style="width:368px;height:368px;">${MARK_SVG.replace("<svg ", `<svg width="368" height="368" `)}</div>
      </body></html>`,
      512,
      512,
      "icon-512-maskable.png",
      false
    );

    // 3. Open Graph 1200x630 card
    const ogHtml = `<!doctype html>
<html>
<head>
<style>
  @font-face { font-family: 'Space Grotesk'; font-weight: 500; src: url('data:font/woff2;base64,${sg500}') format('woff2'); }
  @font-face { font-family: 'Space Grotesk'; font-weight: 700; src: url('data:font/woff2;base64,${sg700}') format('woff2'); }
  @font-face { font-family: 'Inter'; font-weight: 500; src: url('data:font/woff2;base64,${inter500}') format('woff2'); }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    width: 1200px;
    height: 630px;
    background: radial-gradient(circle at 80% 30%, #14584C 0%, #0B3D35 65%, #082B25 100%);
    color: #FFFFFF;
    font-family: 'Inter', sans-serif;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 72px 84px;
  }
  .left { max-width: 680px; }
  .lockup { display: flex; align-items: center; gap: 22px; margin-bottom: 34px; }
  .wordmark { font-family: 'Space Grotesk', sans-serif; font-size: 56px; letter-spacing: -0.02em; line-height: 1; }
  .fit { font-weight: 700; color: #FFFFFF; }
  .ai { font-weight: 500; color: #4FB8A3; }
  .tagline { font-family: 'Space Grotesk', sans-serif; font-weight: 700; font-size: 46px; line-height: 1.15; margin: 0 0 20px 0; color: #F6F4EF; }
  .sub { font-size: 24px; line-height: 1.45; color: #DDEEE9; margin: 0; max-width: 580px; }
  .badge {
    width: 260px;
    height: 290px;
    border-radius: 28px;
    background: rgba(246, 244, 239, 0.08);
    border: 2px solid rgba(221, 238, 233, 0.24);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 18px;
  }
  .pill {
    font-family: 'Space Grotesk', sans-serif;
    font-weight: 700;
    font-size: 22px;
    padding: 10px 24px;
    border-radius: 14px;
    background: #DDEEE9;
    color: #0B3D35;
  }
</style>
</head>
<body>
  <div class="left">
    <div class="lockup">
      <div style="width:76px;height:76px;">${MARK_REVERSE_SVG.replace("<svg ", `<svg width="76" height="76" `)}</div>
      <div class="wordmark"><span class="fit">FitCheck</span><span class="ai"> AI</span></div>
    </div>
    <h1 class="tagline">Find the size that actually fits.</h1>
    <p class="sub">Deterministic size-chart evidence, body measurement matching, and optional virtual try-on preview.</p>
  </div>
  <div class="badge">
    <div style="width:136px;height:136px;">${MARK_REVERSE_SVG.replace("<svg ", `<svg width="136" height="136" `)}</div>
    <div class="pill">Recommended: M</div>
  </div>
</body>
</html>`;
    await renderHtmlToPng(page, ogHtml, 1200, 630, "og-image-1200x630.png", false);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
