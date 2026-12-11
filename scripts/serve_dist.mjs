import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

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
  ".txt": "text/plain; charset=utf-8",
};

const server = http.createServer((req, res) => {
  const rawUrl = (req.url || "/").split("?")[0];
  if (rawUrl.startsWith("/api/")) {
    res.writeHead(503, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ code: "OFFLINE", message: "Backend not started", hint: "" }));
    return;
  }

  const safePath = path.normalize(rawUrl).replace(/^(\.\.[/\\])+/, "");
  const routeFile = safePath === "/" ? "landing.html" : safePath === "/signin" ? "signin.html" : safePath;
  let filePath = path.join(DIST_DIR, routeFile);
  if ((safePath === "/" || safePath === "/signin") && !fs.existsSync(filePath)) {
    filePath = path.join(DIST_DIR, "index.html");
  } else if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, "index.html");
  }

  const ext = path.extname(filePath);
  res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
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
