import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST_ASSETS = path.join(ROOT, "frontend", "dist", "assets");
const DIST_SPA_HTML = path.join(ROOT, "frontend", "dist", "spa.html");
const DIST_INDEX_HTML = path.join(ROOT, "frontend", "dist", "index.html");
const DIST_HTML = fs.existsSync(DIST_SPA_HTML) ? DIST_SPA_HTML : DIST_INDEX_HTML;

if (!fs.existsSync(DIST_HTML) || !fs.existsSync(DIST_ASSETS)) {
  console.error("Build output not found at frontend/dist. Run `npm run build` in frontend first.");
  process.exit(1);
}

const html = fs.readFileSync(DIST_HTML, "utf8");
const files = fs.readdirSync(DIST_ASSETS).filter((f) => f.endsWith(".js"));

// Entry + initial modulepreload scripts referenced in index.html are loaded for the sign-in route before lazy chunks.
const referencedInHtml = new Set();
const scriptRegex = /(?:src|href)="\/assets\/([^"]+\.js)"/g;
let match;
while ((match = scriptRegex.exec(html)) !== null) {
  referencedInHtml.add(match[1]);
}

const stats = files.map((file) => {
  const buf = fs.readFileSync(path.join(DIST_ASSETS, file));
  const gz = zlib.gzipSync(buf, { level: 9 });
  const lower = file.toLowerCase();
  const text = buf.toString("utf8");
  const is3DChunk =
    !referencedInHtml.has(file) &&
    (lower.includes("scene3d") ||
      lower.includes("three") ||
      text.includes("WebGLRenderer") ||
      text.includes("ExtrudeGeometry"));
  return {
    file,
    rawBytes: buf.length,
    gzipBytes: gz.length,
    isInitial: referencedInHtml.has(file),
    is3DChunk,
  };
});

// Check both initial entry chunks AND sign-in route chunk (if route-split)
let initialGzipBytes = 0;
let initialRawBytes = 0;
let lazy3DGzipBytes = 0;

console.log("\n=== FitCheck AI Bundle Budget Report ===");
for (const s of stats) {
  const kbRaw = (s.rawBytes / 1024).toFixed(2);
  const kbGz = (s.gzipBytes / 1024).toFixed(2);
  const tag = s.isInitial ? "[INITIAL]" : s.is3DChunk ? "[3D-LAZY]" : "[LAZY]";
  console.log(`${tag.padEnd(10)} ${s.file.padEnd(42)} raw: ${kbRaw.padStart(7)} KB | gzip: ${kbGz.padStart(7)} KB`);
  if (s.isInitial) {
    initialGzipBytes += s.gzipBytes;
    initialRawBytes += s.rawBytes;
  }
  if (s.is3DChunk) {
    lazy3DGzipBytes += s.gzipBytes;
  }
}

// Check both initial FrontPage (index + FrontPage chunk) and SignInPage (index + SignInPage chunk)
const frontChunk = stats.find((s) => s.file.toLowerCase().includes("frontpage"));
const frontGzipBytes = initialGzipBytes + (frontChunk && !frontChunk.isInitial ? frontChunk.gzipBytes : 0);
const signInChunk = stats.find((s) => s.file.toLowerCase().includes("signinpage"));
const signInGzipBytes = initialGzipBytes + (signInChunk && !signInChunk.isInitial ? signInChunk.gzipBytes : 0);

const INITIAL_LIMIT_BYTES = 150 * 1024;
const CHUNK_3D_LIMIT_BYTES = 400 * 1024;

console.log("\nSummary:");
console.log(
  `  Front page (/) initial JS (gzipped):  ${(frontGzipBytes / 1024).toFixed(2)} KB — limit: 150.00 KB`
);
console.log(
  `  Sign-in route JS (gzipped):           ${(signInGzipBytes / 1024).toFixed(2)} KB — limit: 150.00 KB`
);
console.log(
  `  Lazy 3D chunk(s) (gzipped):           ${(lazy3DGzipBytes / 1024).toFixed(2)} KB — limit: 400.00 KB`
);

let failed = false;
if (frontGzipBytes > INITIAL_LIMIT_BYTES) {
  console.error(`ERROR: Front page initial JS exceeds 150 KB gzipped budget (${(frontGzipBytes / 1024).toFixed(2)} KB).`);
  failed = true;
}
if (signInGzipBytes > INITIAL_LIMIT_BYTES) {
  console.error(`ERROR: Sign-in route JS exceeds 150 KB gzipped budget (${(signInGzipBytes / 1024).toFixed(2)} KB).`);
  failed = true;
}
if (lazy3DGzipBytes === 0) {
  console.error("ERROR: Could not locate lazy 3D chunk in dist/assets (ensure TShirtScene3D is lazy-loaded).");
  failed = true;
} else if (lazy3DGzipBytes > CHUNK_3D_LIMIT_BYTES) {
  console.error(`ERROR: Lazy 3D chunk exceeds 400 KB gzipped budget (${(lazy3DGzipBytes / 1024).toFixed(2)} KB).`);
  failed = true;
}

if (failed) {
  process.exit(1);
}
console.log("PASS: All Phase 0 bundle budgets met.\n");
