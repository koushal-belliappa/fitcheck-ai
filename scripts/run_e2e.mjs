import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FRONTEND_DIR = path.join(ROOT, "frontend");
const BACKEND_DIR = path.join(ROOT, "backend");

function getFreePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.unref();
    probe.on("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const addr = probe.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      probe.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

async function waitForHealth(url, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        return;
      }
    } catch {
      // Server still starting.
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for combined server at ${url}`);
}

function stopProcessTree(proc) {
  if (!proc || proc.pid == null || proc.exitCode !== null) {
    return;
  }
  if (process.platform === "win32") {
    try {
      execFileSync("taskkill", ["/F", "/T", "/PID", String(proc.pid)], { stdio: "ignore" });
      return;
    } catch {
      // Fallback to proc.kill if taskkill fails.
    }
  }
  try {
    proc.kill("SIGTERM");
  } catch {
    // Ignore already exited.
  }
}

const port = Number(process.env.PW_PORT || (await getFreePort()));
const tempDbPath = path.join(os.tmpdir(), `fitcheck-e2e-${process.pid}-${Date.now()}.db`);
const dbUrl = `sqlite:///${tempDbPath.replace(/\\/g, "/")}`;
const venvPythonWin = path.join(BACKEND_DIR, ".venv", "Scripts", "python.exe");
const venvPythonPosix = path.join(BACKEND_DIR, ".venv", "bin", "python");
const pythonBin =
  process.env.PYTHON ||
  (fs.existsSync(venvPythonWin)
    ? venvPythonWin
    : fs.existsSync(venvPythonPosix)
      ? venvPythonPosix
      : "python");

const backendProc = spawn(
  pythonBin,
  ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", String(port)],
  {
    cwd: BACKEND_DIR,
    stdio: "ignore",
    env: {
      ...process.env,
      APP_ENV: "development",
      SERVE_FRONTEND: "true",
      DATABASE_URL: dbUrl,
      GOOGLE_CLIENT_ID: "",
      GOOGLE_CLIENT_SECRET: "",
    },
  }
);

let exitCode = 1;
try {
  await waitForHealth(`http://127.0.0.1:${port}/api/health`);

  const pwCli = path.join(FRONTEND_DIR, "node_modules", "@playwright", "test", "cli.js");
  exitCode = await new Promise((resolve) => {
    const child = spawn(process.execPath, [pwCli, "test", ...process.argv.slice(2)], {
      cwd: FRONTEND_DIR,
      stdio: "inherit",
      env: {
        ...process.env,
        PW_NO_SERVER: "1",
        PW_BASE_URL: `http://127.0.0.1:${port}`,
      },
    });
    child.on("exit", (code) => resolve(code ?? 1));
  });
} finally {
  stopProcessTree(backendProc);
  for (const suffix of ["", "-wal", "-shm"]) {
    try {
      fs.rmSync(`${tempDbPath}${suffix}`, { force: true });
    } catch {
      // Ignore cleanup errors on Windows file locks.
    }
  }
}

process.exit(exitCode);
