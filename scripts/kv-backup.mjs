#!/usr/bin/env node
// npm run backup:kv — export the STATS_KV namespace to a timestamped JSON file
// using `wrangler kv bulk get`.
//
// Output format (wrangler's native dump): { "<key>": { "value": "<text>" } }.
// This is NOT the app's content.json backup format; it is a raw KV dump used as
// a disaster-recovery snapshot before deploys/releases. Restore with
// `wrangler kv bulk put` after converting to [{ key, value }] (see
// docs/kv-backup-restore.md).
//
// Usage:
//   npm run backup:kv                       # remote (production) export
//   npm run backup:kv -- --local            # local .wrangler/state export
//   npm run backup:kv -- --out backups/x.json
//   npm run backup:kv -- --prefix noapay:   # only keys with a prefix
//   npm run backup:kv -- --exclude-secrets  # drop the secret deny-list keys
//
// Remote mode needs Cloudflare auth: set CLOUDFLARE_API_TOKEN or run
// `wrangler login`. Never commit the output: it may contain secrets.

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);

function flag(name) {
  const i = args.indexOf(name);
  if (i < 0) return null;
  const v = args[i + 1];
  return v === undefined ? true : v;
}

const local = args.includes("--local");
const prefix = flag("--prefix");
const outArg = flag("--out");
const excludeSecrets = args.includes("--exclude-secrets");

const binding = "STATS_KV";
const wranglerFlags = ["--binding", binding];
if (local) wranglerFlags.push("--local");
else wranglerFlags.push("--remote");

// Secret deny-list mirrored from src/backup.js.
const SECRET_EXACT = new Set([
  "noapay:v1",
  "snake:key",
  "content:restore-pending:v1",
  "content:pre-restore:keys:v1",
]);
const SECRET_PREFIXES = ["tg:", "ann:", "idem:", "noapay:delivery:"];

function isSecret(key) {
  if (SECRET_EXACT.has(key)) return true;
  return SECRET_PREFIXES.some((p) => key.startsWith(p));
}

function runWrangler(subArgs) {
  try {
    return execFileSync("npx", ["wrangler", ...subArgs], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 256 * 1024 * 1024,
    });
  } catch (e) {
    const msg = (e.stderr || "").toString().trim() || e.message;
    throw new Error(msg);
  }
}

// 1. List all keys in the namespace (wrangler auto-paginates).
let listJson;
try {
  const out = runWrangler(["kv", "key", "list", ...wranglerFlags]);
  listJson = JSON.parse(out);
} catch (e) {
  console.error("Failed to list KV keys:\n" + e.message);
  process.exit(1);
}

let keys = listJson
  .map((x) => (typeof x === "string" ? x : x?.name))
  .filter((k) => typeof k === "string" && k.length > 0);

if (prefix) keys = keys.filter((k) => k.startsWith(prefix));
if (excludeSecrets) keys = keys.filter((k) => !isSecret(k));

if (keys.length === 0) {
  console.log("No keys matched; nothing to back up.");
  process.exit(0);
}

// 2. Write the key list to a temp file (wrangler bulk get expects a JSON array).
const tmpKeys = join(tmpdir(), `kv-keys-${Date.now()}.json`);
writeFileSync(tmpKeys, JSON.stringify(keys));

// 3. Bulk-get all values.
let dump;
try {
  dump = runWrangler(["kv", "bulk", "get", tmpKeys, ...wranglerFlags]);
} catch (e) {
  console.error("Failed to bulk-get KV values:\n" + e.message);
  rmSync(tmpKeys, { force: true });
  process.exit(1);
}
rmSync(tmpKeys, { force: true });

// Strip any non-JSON preamble (wrangler prints warnings to stderr, but be safe).
let parsed;
try {
  parsed = JSON.parse(dump);
} catch {
  const idx = dump.indexOf("{");
  if (idx >= 0) {
    try {
      parsed = JSON.parse(dump.slice(idx));
      dump = JSON.stringify(parsed, null, 2);
    } catch {
      console.error("Could not parse bulk-get output as JSON.");
      process.exit(1);
    }
  } else {
    console.error("Could not parse bulk-get output as JSON.");
    process.exit(1);
  }
}

// 4. Write the dump to the output path.
const ts = new Date().toISOString().replace(/[:.]/g, "-");
const outDir = join(root, "backups");
mkdirSync(outDir, { recursive: true });
const outPath = outArg ? resolve(root, outArg) : join(outDir, `kv-${ts}.json`);
const serialized = JSON.stringify(parsed, null, 2);
writeFileSync(outPath, serialized + "\n");

const size = Buffer.byteLength(serialized);
console.log(`Backed up ${keys.length} keys to ${outPath}`);
console.log(`Size: ${size} bytes`);
if (!excludeSecrets) {
  console.log(
    "WARNING: this dump may contain secrets (noapay:v1, snake:key, ...). " +
      "Store it securely and never commit it (backups/ is gitignored)."
  );
}
