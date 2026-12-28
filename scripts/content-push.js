#!/usr/bin/env node
/**
 * content:push — upload specific content files from the repo to the
 * production Kirby content/ dir on MyHost, then fire the Netlify build hook.
 *
 *   npm run content:push -- <path> [<path> …]      # upload + fire build
 *   npm run content:push -- --dry <path> …         # show what would happen
 *   npm run content:push -- --no-build <path> …    # upload, skip build hook
 *
 * Paths are relative to kirby/content/ (e.g. "site.txt", "4_work/work.txt").
 * Guards:
 *   - refuses anything outside kirby/content/
 *   - refuses _changes/ and _drafts/ (Panel-owned working dirs)
 *   - fires the Netlify build hook AFTER all uploads succeed (Panel saves
 *     trigger it automatically; direct FTP writes do not)
 *
 * Reads from .env (gitignored): FTP_HOST, FTP_USER, FTP_PASS, NETLIFY_BUILD_HOOK
 */
import ftp from "basic-ftp";
import fs from "fs";
import path from "path";
import process from "process";

// ── tiny .env loader (same as content-pull.js) ───────────────────
const envPath = path.resolve(".env");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

const { FTP_HOST, FTP_USER, FTP_PASS, NETLIFY_BUILD_HOOK } = process.env;
if (!FTP_HOST || !FTP_USER || !FTP_PASS) {
  console.error("✗ Missing FTP credentials in .env (FTP_HOST, FTP_USER, FTP_PASS).");
  process.exit(1);
}

const DRY = process.argv.includes("--dry");
const NO_BUILD = process.argv.includes("--no-build");
const files = process.argv.slice(2).filter((a) => !a.startsWith("--"));

if (!files.length) {
  console.error("Usage: npm run content:push -- [--dry] [--no-build] <path> [<path> …]\n       paths are relative to kirby/content/");
  process.exit(1);
}

// ── safety guards ────────────────────────────────────────────────
const ROOT = path.resolve("kirby/content");
const resolved = [];
for (const f of files) {
  const abs = path.resolve(path.join(ROOT, f));
  if (!abs.startsWith(ROOT + path.sep)) {
    console.error(`✗ refused: "${f}" is outside kirby/content/`);
    process.exit(1);
  }
  if ((abs + path.sep).includes(`${path.sep}_changes${path.sep}`) || (abs + path.sep).includes(`${path.sep}_drafts${path.sep}`)) {
    console.error(`✗ refused: "${f}" touches _changes/ or _drafts/ (Panel-owned)`);
    process.exit(1);
  }
  if (!fs.existsSync(abs)) {
    console.error(`✗ not found locally: kirby/content/${f}`);
    process.exit(1);
  }
  if (fs.statSync(abs).isDirectory()) {
    console.error(`✗ directories are not supported: kirby/content/${f} (list files instead)`);
    process.exit(1);
  }
  resolved.push({ abs, rel: f.replace(/\\/g, "/") });
}

if (DRY) {
  console.log("[dry] would upload:");
  for (const { rel } of resolved) console.log(`        kirby/content/${rel}  →  /content/${rel}`);
  console.log(`[dry] ${!NO_BUILD ? "would fire Netlify build hook" : "build hook skipped (--no-build)"}`);
  process.exit(0);
}

// ── upload ───────────────────────────────────────────────────────
const client = new ftp.Client(30_000);
try {
  console.log(`[ftp] connecting to ${FTP_HOST} …`);
  await client.access({
    host: FTP_HOST,
    user: FTP_USER,
    password: FTP_PASS,
    secure: true,
    secureOptions: { rejectUnauthorized: false },
  });

  for (const { abs, rel } of resolved) {
    const remoteDir = path.posix.dirname(`/content/${rel}`);
    await client.ensureDir(remoteDir);
    await client.uploadFrom(abs, path.posix.join(remoteDir, path.posix.basename(rel)));
    console.log(`[push] /content/${rel}`);
  }
} catch (err) {
  console.error("✗ content:push failed:", err.message);
  process.exitCode = 1;
} finally {
  client.close();
}

// ── fire Netlify build hook ──────────────────────────────────────
if (process.exitCode === 1) {
  console.error("[build] skipped — upload failed");
} else if (NO_BUILD) {
  console.log("[build] skipped (--no-build)");
} else if (!NETLIFY_BUILD_HOOK) {
  console.error("⚠ uploads done, but NETLIFY_BUILD_HOOK missing in .env — no build fired!");
} else {
  const res = await fetch(NETLIFY_BUILD_HOOK, { method: "POST" });
  if (res.ok) {
    console.log(`[build] Netlify build hook fired (${res.status}) — check the deploy at app.netlify.com`);
  } else {
    console.error(`✗ build hook returned ${res.status}`);
    process.exitCode = 1;
  }
}
