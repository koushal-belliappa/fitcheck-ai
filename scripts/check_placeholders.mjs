import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST_DIR = path.join(ROOT, "frontend", "dist");
const allowPlaceholders =
  process.argv.includes("--allow-placeholders") || process.env.ALLOW_PLACEHOLDERS === "true";

function walkFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (entry.name.endsWith(".html") || entry.name.endsWith(".js")) {
      results.push(full);
    }
  }
  return results;
}

if (!fs.existsSync(DIST_DIR)) {
  console.error("frontend/dist not found. Run Vite build first.");
  process.exit(1);
}

const found = [];
const pattern = /\[PLACEHOLDER[^\]]*\]/g;

for (const file of walkFiles(DIST_DIR)) {
  const text = fs.readFileSync(file, "utf8");
  const matches = text.match(pattern);
  if (matches) {
    for (const m of new Set(matches)) {
      found.push({ file: path.relative(ROOT, file), marker: m });
    }
  }
}

if (found.length === 0) {
  console.log("PASS: Zero [PLACEHOLDER] markers in production bundle.");
  process.exit(0);
}

console.log(`\nFound ${found.length} [PLACEHOLDER] occurrence(s) in built output:`);
for (const item of found) {
  console.log(`  - ${item.file}: ${item.marker}`);
}

if (allowPlaceholders) {
  console.log("ALLOW_PLACEHOLDERS enabled (staging build). Resolve all placeholders before final production release.\n");
  process.exit(0);
}

console.error("\nERROR: Production build failed because [PLACEHOLDER] markers remain. Resolve them or run staging build.\n");
process.exit(1);
