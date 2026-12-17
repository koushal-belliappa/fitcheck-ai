import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST_DIR = path.join(ROOT, "frontend", "dist");
const port = Number(process.argv[2] || 4173);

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
  if (rawUrl.startsWith("/api/")) {
    res.writeHead(503, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ code: "OFFLINE", message: "Backend not started", hint: "" }));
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
  };
  const acceptEncoding = String(req.headers["accept-encoding"] || "");
  if (ext === ".html") {
    let html = fs.readFileSync(filePath, "utf8");
    if (html.includes("https://fitcheck-ai.example")) {
      const origin = `http://${req.headers.host || `127.0.0.1:${port}`}`;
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

server.keepAliveTimeout = 100;
server.listen(port, "127.0.0.1", () => {
  console.log(`Static preview listening at http://127.0.0.1:${port}`);
});

const shutdown = () => {
  server.closeAllConnections?.();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 200).unref();
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
process.stdin.on("end", shutdown);
