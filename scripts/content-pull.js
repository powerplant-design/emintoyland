#!/usr/bin/env node
/**
 * content:pull — sync production Kirby content from MyHost → repo.
 *
 *   npm run content:pull          # requires a clean git status for kirby/content/
 *   npm run content:pull -- --force   # overwrite local content changes too
 *
 * Reads FTP credentials from .env (gitignored):
 *   FTP_HOST=ftp.emintoyland.com
 *   FTP_USER=deploy@content.emintoyland.com
 *   FTP_PASS=…
 *
 * Read-only against the server: downloads content/ to a temp dir, then
 * swaps it into kirby/content/. Nothing is ever uploaded. Server content
 * remains owned by the Panel; the repo copy is for version control and
 * local dev.
 */
import ftp from "basic-ftp";
import fs from "fs";
import path from "path";
import { execSync } from "child_process";
import os from "os";

// ── tiny .env loader (no dotenv dep) ─────────────────────────────
const envPath = path.resolve(".env");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

const { FTP_HOST, FTP_USER, FTP_PASS } = process.env;
if (!FTP_HOST || !FTP_USER || !FTP_PASS) {
  console.error(
    "✗ Missing FTP credentials in .env. Add:\n\n" +
      "  FTP_HOST=ftp.emintoyland.com\n" +
      "  FTP_USER=deploy@content.emintoyland.com\n" +
      "  FTP_PASS=<ftp account password>\n"
  );
  process.exit(1);
}

const REPO_CONTENT = path.resolve("kirby/content");
const FORCE = process.argv.includes("--force");

// Refuse to clobber uncommitted content edits (git is the safety net)
let dirty = "";
try {
  dirty = execSync(`git status --porcelain -- "kirby/content/"`, {
    encoding: "utf8",
  });
} catch {
  // not a git checkout (unlikely) — proceed
}
if (dirty && !FORCE) {
  console.error(
    "✗ kirby/content/ has uncommitted changes. Commit or stash them first,\n" +
      "  or run `npm run content:pull -- --force` to discard them."
  );
  process.exit(1);
}

// ── download ─────────────────────────────────────────────────────
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "content-pull-"));
const client = new ftp.Client(30_000);
client.ftp.verbose = false;

try {
  console.log(`[ftp] connecting to ${FTP_HOST} …`);
  await client.access({
    host: FTP_HOST,
    user: FTP_USER,
    password: FTP_PASS,
    secure: true, // FTPS (explicit TLS)
    // MyHost's FTP cert may be self-signed / issued for another hostname.
    // We still authenticate with credentials; downloads are read-only.
    secureOptions: { rejectUnauthorized: false },
  });

  // FTP account logs in directly inside the (sub)domain docroot. This
  // server's FTP daemon mis-handles relative paths in recursive downloads,
  // so use the absolute path (docroot = FTP login dir = /).
  const remote = "/content";
  await client.cd(remote);

  console.log(`[ftp] downloading ${remote}/ (read-only) …`);
  // NB: downloadToDir copies the remote dir's *contents* into the target dir
  await client.downloadToDir(tmp, remote);

  const count = (dir) => {
    let n = 0;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) {
        if (e.name === "_changes") continue; // draft dirs, gitignored
        n += count(path.join(dir, e.name));
      } else n++;
    }
    return n;
  };
  console.log(`[pull] ${count(tmp)} content files downloaded`);

  // ── swap into the repo ─────────────────────────────────────────
  fs.rmSync(REPO_CONTENT, { recursive: true, force: true });
  fs.renameSync(tmp, REPO_CONTENT);
  fs.mkdirSync(tmp, { recursive: true }); // keep the finally-block cleanup happy
  console.log("[pull] kirby/content/ replaced with production copy");

  const status = execSync(
    `git status --porcelain -- "kirby/content/" | head -40`,
    { encoding: "utf8" }
  ).trim();
  const lines = status ? status.split("\n") : [];
  console.log(
    `\n[pull] git sees ${lines.length} changed path(s)${
      lines.length ? " (first 40 shown)" : " — server matches the repo exactly"
    }`
  );
  for (const l of lines) console.log("  " + l);
  console.log(
    "\nNext: commit as `content: sync from production` if this looks right."
  );
} catch (err) {
  console.error("✗ content:pull failed:", err.message);
  process.exitCode = 1;
} finally {
  client.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
