import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FRONTEND_DIR = path.join(ROOT, "frontend");
const DIST_DIR = path.join(FRONTEND_DIR, "dist");
const PORT = Number(process.env.PW_PORT || 0);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".json": "application/json; charset=utf-8",
};

const server = http.createServer((req, res) => {
  const rawUrl = (req.url || "/").split("?")[0];
  if (rawUrl.startsWith("/api/")) {
    res.writeHead(503, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ code: "OFFLINE", message: "Backend not started", hint: "" }));
    return;
  }

  const safePath = path.normalize(rawUrl).replace(/^(\.\.[/\\])+/, "");
  let filePath = path.join(DIST_DIR, safePath === "/" ? "index.html" : safePath);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, "index.html");
  }

  const ext = path.extname(filePath);
  res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
});

server.keepAliveTimeout = 100;

await new Promise((resolve) => server.listen(PORT, "127.0.0.1", resolve));
const actualPort = server.address().port;

const pwCli = path.join(FRONTEND_DIR, "node_modules", "@playwright", "test", "cli.js");
const child = spawn(process.execPath, [pwCli, "test", ...process.argv.slice(2)], {
  cwd: FRONTEND_DIR,
  stdio: "inherit",
  env: { ...process.env, PW_NO_SERVER: "1", PW_BASE_URL: `http://127.0.0.1:${actualPort}` },
});

child.on("exit", (code) => {
  server.closeAllConnections?.();
  server.close(() => process.exit(code ?? 1));
  setTimeout(() => process.exit(code ?? 1), 300).unref();
});
