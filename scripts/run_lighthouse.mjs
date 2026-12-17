import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FRONTEND_DIR = path.join(ROOT, "frontend");
const DIST_DIR = path.join(FRONTEND_DIR, "dist");

const require = createRequire(path.join(FRONTEND_DIR, "package.json"));
const lighthouse = require("lighthouse").default ?? require("lighthouse");
const chromeLauncher = require("chrome-launcher");
const { chromium } = require("playwright");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

const COMPRESSIBLE_EXTS = new Set([".html", ".js", ".css", ".svg", ".json", ".webmanifest", ".txt"]);

const CSP_HEADER =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'self';";

function startStaticServer() {
  const server = http.createServer((req, res) => {
    const rawUrl = (req.url || "/").split("?")[0];
    if (rawUrl === "/api/v1/session" && (req.method === "GET" || req.method === "HEAD")) {
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(
        JSON.stringify({
          authenticated: false,
          user: {
            id: "guest-preview",
            email: null,
            display_name: "Guest",
            is_guest: true,
          },
          csrf_token: "static-preview-csrf",
          google_signin_mode: "disabled",
          google_client_configured: false,
        })
      );
      return;
    }
    const posixPath = path.posix.normalize(rawUrl.replace(/\\/g, "/")).replace(/^(\.\.\/)+/, "");
    const routeFile =
      posixPath === "/"
        ? "landing.html"
        : posixPath === "/signin"
          ? "signin.html"
          : posixPath.replace(/^\/+/, "");
    const distRoot = path.resolve(DIST_DIR);
    const spaFallback = fs.existsSync(path.join(distRoot, "spa.html"))
      ? path.join(distRoot, "spa.html")
      : path.join(distRoot, "index.html");
    let filePath = path.resolve(distRoot, routeFile);
    if (!filePath.startsWith(distRoot)) {
      filePath = spaFallback;
    } else if ((posixPath === "/" || posixPath === "/signin") && !fs.existsSync(filePath)) {
      filePath = spaFallback;
    } else if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = spaFallback;
    }

    const ext = path.extname(filePath);
    const cacheControl =
      rawUrl.startsWith("/assets/") || rawUrl.startsWith("/fonts/")
        ? "public, max-age=31536000, immutable"
        : rawUrl.startsWith("/brand/") || rawUrl === "/theme-init.js"
          ? "public, max-age=86400"
          : "no-cache";
    const headers = {
      "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
      "Cache-Control": cacheControl,
      "Content-Security-Policy": CSP_HEADER,
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
    };
    const acceptEncoding = String(req.headers["accept-encoding"] || "");
    if (ext === ".html") {
      let html = fs.readFileSync(filePath, "utf8");
      if (html.includes("https://fitcheck-ai.example")) {
        const origin = `http://${req.headers.host || `127.0.0.1:${server.address().port}`}`;
        html = html.replaceAll("https://fitcheck-ai.example", origin);
      }
      const raw = Buffer.from(html, "utf8");
      if (/\bgzip\b/i.test(acceptEncoding)) {
        const gz = zlib.gzipSync(raw);
        headers["Content-Encoding"] = "gzip";
        headers["Vary"] = "Accept-Encoding";
        headers["Content-Length"] = String(gz.length);
        res.writeHead(200, headers);
        res.end(gz);
        return;
      }
      headers["Content-Length"] = String(raw.length);
      res.writeHead(200, headers);
      res.end(raw);
      return;
    }
    if (COMPRESSIBLE_EXTS.has(ext) && /\bgzip\b/i.test(acceptEncoding)) {
      const raw = fs.readFileSync(filePath);
      const gz = zlib.gzipSync(raw);
      headers["Content-Encoding"] = "gzip";
      headers["Vary"] = "Accept-Encoding";
      headers["Content-Length"] = String(gz.length);
      res.writeHead(200, headers);
      res.end(gz);
      return;
    }
    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(res);
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

async function auditRoute(chromePort, baseUrl, routePath) {
  const url = `${baseUrl}${routePath}`;
  const runnerResult = await lighthouse(url, {
    port: chromePort,
    output: "json",
    logLevel: "error",
    onlyCategories: ["performance", "accessibility", "best-practices", "seo"],
    formFactor: "mobile",
  });

  const { categories, audits } = runnerResult.lhr;
  const scores = {
    performance: Math.round((categories.performance.score ?? 0) * 100),
    accessibility: Math.round((categories.accessibility.score ?? 0) * 100),
    bestPractices: Math.round((categories["best-practices"].score ?? 0) * 100),
    seo: Math.round((categories.seo.score ?? 0) * 100),
    cls: Number((audits["cumulative-layout-shift"]?.numericValue ?? 0).toFixed(4)),
    fcpMs: Math.round(audits["first-contentful-paint"]?.numericValue ?? 0),
    lcpMs: Math.round(audits["largest-contentful-paint"]?.numericValue ?? 0),
  };

  console.log(`\nLighthouse Mobile Audit (${routePath}):`);
  console.log(
    `  Perf: ${scores.performance} | A11y: ${scores.accessibility} | Best Practices: ${scores.bestPractices} | SEO: ${scores.seo}`
  );
  const lcpNode =
    audits["largest-contentful-paint-element"]?.details?.items?.[0]?.items?.[0]?.node?.snippet ||
    audits["largest-contentful-paint-element"]?.details?.items?.[0]?.node?.snippet ||
    "";
  console.log(
    `  FCP: ${scores.fcpMs} ms | LCP: ${scores.lcpMs} ms | CLS: ${scores.cls}${lcpNode ? ` | LCP node: ${lcpNode.slice(0, 80)}` : ""}`
  );

  const failures = [];
  if (scores.performance < 90) failures.push(`Performance ${scores.performance} < 90`);
  if (scores.accessibility < 100) failures.push(`Accessibility ${scores.accessibility} < 100`);
  if (scores.bestPractices < 100) failures.push(`Best Practices ${scores.bestPractices} < 100`);
  if (scores.seo < 100) failures.push(`SEO ${scores.seo} < 100`);
  if (scores.cls >= 0.05) failures.push(`CLS ${scores.cls} >= 0.05`);

  if (failures.length > 0) {
    for (const [key, cat] of Object.entries(categories)) {
      if ((cat.score ?? 1) < 1) {
        const failedAudits = cat.auditRefs
          .map((ref) => audits[ref.id])
          .filter((a) => a && a.score !== null && a.score < 1);
        for (const a of failedAudits) {
          console.log(`  [FAIL ${key}] ${a.id}: ${a.title} (${a.displayValue || ""})`);
        }
      }
    }
    throw new Error(`Lighthouse budget failed on ${routePath}: ${failures.join(", ")}`);
  }
}

const server = await startStaticServer();
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}`;
const chromePath = chromium.executablePath();
const chrome = await chromeLauncher.launch({
  chromePath,
  chromeFlags: ["--headless=new", "--no-sandbox", "--disable-gpu"],
});

try {
  await auditRoute(chrome.port, baseUrl, "/");
  await auditRoute(chrome.port, baseUrl, "/signin");
  console.log("\nPASS: All Lighthouse mobile budgets met.\n");
} finally {
  await chrome.kill();
  server.closeAllConnections?.();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 250).unref();
}
