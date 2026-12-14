# Em in Toyland

Emma Hewitt-Johnson — Sexologist, Certified Holistic Sex Educator, writer, podcaster, video host & sex toy expert.

## Quick reference

| Thing | Where |
|---|---|
| CMS / Panel (production) | `https://content.emintoyland.com/panel` |
| Frontend (test URL until cutover) | `https://emintoylandfrontend.netlify.app` |
| Live public site | `https://www.emintoyland.com` — **still Webflow** until DNS cutover |
| CMS deploy | GitHub Action → FTPS → MyHost (on push to `main`) |
| Frontend deploy | Netlify (on push to `main`) + build hook on Panel saves |
| Repo | `powerplant-design/emintoyland` — `main` is the deploy branch |

## Architecture

```
Emma edits in Panel ──save──> Kirby CMS (MyHost NZ)
                                  │
                                  ├── POST ──> Netlify build hook
                                  │
content.emintoyland.com           ▼
     Kirby 6 / PHP 8.3      Eleventy build (Netlify cloud)
     KQL API (Basic auth)        │  fetches content via KQL at build time
     Panel + media               ▼
                            emintoylandfrontend.netlify.app (static CDN)
                                  │  (custom domain at DNS cutover)
                                  ▼
                            emintoyland.com
```

- **Kirby CMS** — flat-file headless CMS, Kirby 6.0.2 (licensed), PHP 8.3 on MyHost NZ. Content is `.txt` files on the server. **The server owns `content/`** — Emma's Panel edits never touch git.
- **KQL** — read-only JSON API over the content, Basic auth (HTTPS only).
- **Eleventy** — static site generator; fetches everything via KQL at build time, optimizes images (avif/webp), outputs `_site/`.
- **Netlify** — hosting + CDN + build automation + contact form handling.

## Current state (as of Dec 2026)

- ✅ Kirby 6.0.2 live on MyHost (`content.emintoyland.com`, HTTPS via AutoSSL, PHP 8.3) — **licensed** (Kirby Basic, activated Dec 14, bound to `content.emintoyland.com`, license file `site/config/.license` lives server-side, never deployed)
- ✅ Emma has a Panel admin account; content is fully migrated; Panel site view reorganised (Website tab: regular pages / Content / Publications, tab icons)
- ✅ Netlify frontend builds green, pulling real content, Lighthouse 94/98/100/100
- ✅ Panel-save → build hook → auto rebuild working end-to-end
- ✅ Contact form detected by Netlify Forms (`bot-field`, `name`, `email`, `message`)
- ✅ `content:pull` script — FTPS download of server content into the repo (`npm run content:pull`)
- ✅ Shipped frontend features (Dec 14): image credit badges (hover/tap, blog + work), full-width figure/iframe styling in article bodies, custom 404 page (`/404.html`, Netlify auto-serves), footer privacy-policy link (only when the page is `listed`), mobile card hover state, banner + navbar mobile fixes
- ⏳ **DNS cutover** — `emintoyland.com` / `www` still point at Webflow (see checklist below)
- ⏳ **sitemap.xml + robots.txt** — not yet built (404 page done); needed before cutover

## Local development

### Prerequisites
- Node.js 22 (`nvm use`; `.nvmrc` pins it)
- PHP 8.3+ (Kirby 6 requirement; 8.2 is unsupported)

### Start the stack

```bash
# 1. Kirby CMS (backend)
cd kirby && php -S localhost:8000 kirby/router.php
# Panel: http://localhost:8000/panel

# 2. Eleventy (frontend) — repo root
npm run dev
# Site: http://localhost:8080
```

### Environment variables

`.env` (repo root, gitignored) is used by local Eleventy runs:

```
KIRBY_API_URL=https://content.emintoyland.com   # local dev builds against LIVE production content
KIRBY_USER=<API user email>
KIRBY_PASS=<API user password>
```

- Production values live in **Netlify → Site configuration → Environment variables** ("Same value for all deploy contexts"). Netlify injects them at build time; the repo never carries secrets.
- Because local dev points at the production API, you preview **real content** while building features. To develop against a *local* Kirby instead, set `KIRBY_API_URL=http://localhost:8000` (local config has `kql.auth` off / `allowInsecure` on).
- If you change npm packages, **restart the local servers** — stale module resolution has broken rebuilds before.

## The deploy loop — how changes go live

Every push to `main` fires **two independent pipelines** automatically:

| Pipeline | What deploys | Trigger | Mechanism |
|---|---|---|---|
| **Frontend** | `_site/` static build | push to `main`, or Panel save (build hook) | Netlify cloud build (`node scripts/netlify-build.js`) |
| **CMS** | `kirby/` code to MyHost | push to `main` | GitHub Action `deploy-cms.yml` (SamKirkland FTP-Deploy, FTPS) |

Both are **incremental**: Netlify caches the Eleventy image pipeline (165+ images cached between builds); the FTP Action diffs against a sync-state file on the server and uploads only changed files (a typical config change takes seconds).

### Safety invariants

The FTP deploy **always excludes** — i.e. the server keeps its own copies of:

- `kirby/content/` — Emma's edits (the server is the source of truth)
- `kirby/site/accounts/` — Panel users
- `kirby/media/` — generated thumbnails (regenerates automatically)
- `kirby/site/cache/`

So pushing code can **never** wipe content, users, or media. The frontend, likewise, is rebuilt from scratch in Netlify's cloud — nothing on MyHost is touched by frontend changes.

## Content workflow (Emma's loop, no developer needed)

1. Edit in Panel → Save
2. The `netlify-hook` plugin (`kirby/site/plugins/netlify-hook/`) POSTs the build hook URL from `powerplant.deployHook` in the production config
3. Netlify rebuilds (~1 min) and publishes to the frontend URL

The hook fires on every content mutation: page create/update/delete/sort/hide/slug/status/title, file create/update/delete/replace/name, site settings.

### Pulling content down (repo ↔ server discipline)

**The server owns content; the repo owns code.** Panel edits go to the server and never to git. Before starting any feature branch (and after Emma makes significant edits you want preserved in version control), sync server → repo:

```bash
npm run content:pull
```

- Downloads `content/` from MyHost over FTPS (read-only — nothing is ever uploaded) and swaps it into `kirby/content/`
- Refuses to run if `kirby/content/` has uncommitted changes (commit or stash first; `-- --force` to discard)
- Credentials live in `.env` (see `.env.example`): `FTP_HOST`, `FTP_USER`, `FTP_PASS` — the same `deploy@…` FTP account used by the CMS deploy workflow
- Diff summary shows exactly what changed vs the repo; commit as `content: sync from production`

Manual fallback (if the script is unavailable): cPanel → File Manager → compress `~/content.emintoyland.com/content/` → download → unzip over `kirby/content/` (the `_changes/` draft dirs are gitignored).

Rules of thumb:

- **Never push `content/` from repo → server** via any manual FTP step — deploys exclude it, and that's deliberate. The only writer of server content is the Panel.
- Don't pull while Emma is mid-edit (lock conflicts confuse the Panel); pulling is read-only for the server, so worst case is a stale snapshot.
- MyHost keeps daily backups for 14 days; the repo copy is an extra history layer, not the primary backup.

## Code workflow (features & fixes)

```
feature branch ──merge──> main ──push──> ┬─ Netlify build  (frontend)
                                         └─ GitHub Action  (CMS files → MyHost)
```

1. Branch off `main` (e.g. `feat/newsletter-page`)
2. Build locally — `npm run dev` shows real production content
3. Merge to `main`, push → both pipelines run
4. Verify on `emintoylandfrontend.netlify.app` (frontend) and the Panel/CMS (backend)

What a change actually touches:

| Change type | Netlify build | MyHost upload |
|---|---|---|
| CSS/JS/njk/src only | ✅ rebuild | ⬜ nothing (0 files) |
| Eleventy config, `src/_data/kirby.js` | ✅ rebuild | ⬜ nothing |
| Kirby blueprints/templates/plugins/config | ✅ rebuild (if output changes) | ✅ changed files only |
| Kirby core/vendor | ✅ | ✅ core/vendor |

### Rollback

- **Frontend**: Netlify → Deploys → publish any previous deploy (instant), or `git revert` + push (clean, keeps history).
- **CMS code**: `git revert` + push → Action re-uploads the previous files (incremental, seconds).
- **Content**: MyHost daily backups (cPanel → Backup → restore), or the last content-sync commit in the repo.

### Adding a feature (playbook)

**New field / section on an existing page:**
1. Edit the blueprint in `kirby/site/blueprints/pages/…yml` locally
2. Use it in the template (`kirby/site/templates/…`) + styles in `src/assets/styles/`
3. Preview locally (`npm run dev` + local Panel if needed)
4. Push → deploy → Emma fills the new field in Panel → save → auto-rebuild
5. Adding fields is always safe: the frontend simply ignores content until the template renders it

**New page type:** blueprint under `site/blueprints/pages/`, template under `site/templates/`, and a route/data hook in `src/_data/kirby.js` if it needs new KQL queries.

**Kirby plugin:** drop it in `kirby/site/plugins/<name>/` (see `netlify-hook`, `media-proxy`, `svg-metadata` for patterns).

## Maintenance

### Kirby core updates (e.g. 6.0.1 → 6.1.x)

Do it locally first, then push (`main`) and let the Action upload:

- Core: download the release ZIP (or version-tag source archive), `rsync -av --delete` over `kirby/kirby/`, rebuild `vendor/` with `composer.phar install --no-dev` (no composer binary installed locally), test with the local PHP server, then push.
- **KQL plugin** tracks the official `getkirby/kql` `v6` branch (4.0.0) — no Kirby-6 tagged release exists yet. Switch to the tag when it appears.
- **Stay on Kirby 6**: v6 writes content YAML differently from v5 — never sync content between v5 and v6 installs.

| Upload (safe to overwrite) | Do NOT upload (server owns it) |
|---|---|
| `kirby/kirby/` core engine | `kirby/content/` — all Panel edits, images |
| `kirby/vendor/` dependencies | `kirby/site/accounts/` — Panel users |
| `kirby/index.php`, `kirby/router.php` | `kirby/media/` — cached thumbnails |
| `kirby/.htaccess` | `kirby/site/cache/` |

(The GitHub Action enforces the exclusions; this table matters for any manual FTP.)

### npm dependencies

Update locally, run `npm run build` + audit, test in the browser, then push. Netlify builds with Node 22 (`.nvmrc`).

### PHP version

MyHost cPanel sets PHP **8.3** for both domains. Kirby 6 supports 8.3–8.6; bump in cPanel only after testing locally on the target version.

### Users & access

| Account | Purpose | Where |
|---|---|---|
| Emma's admin | Content editing | Panel |
| `build@…` (API user) | KQL Basic auth for Netlify builds | Panel (role: Admin; can be tightened to a custom read role later) |
| MyHost cPanel | Hosting, PHP, SSL, backups, File Manager | MyHost |
| Netlify team | Frontend, env vars, build hooks, forms | Netlify |
| GoDaddy | DNS | domaincontrol.com |

### Secrets inventory

| Secret | Stored in | Never in |
|---|---|---|
| `KIRBY_API_URL`, `KIRBY_USER`, `KIRBY_PASS` | Netlify env vars (+ local `.env` for dev) | repo, git |
| `FTP_SERVER_PRODUCTION`, `FTP_USER_PRODUCTION`, `FTP_PASSWORD_PRODUCTION` | GitHub Actions secrets | repo, git |
| Kirby `content.salt`, `cookie.key` | `config.content.emintoyland.com.php` (committed — they're server-side keys, not credentials) | — |
| Netlify build hook URL | same config file (harmless if leaked; it only triggers builds) | — |

## Production config reference

Per-domain config split (`kirby/site/config/`):

- `config.php` — local dev: `kql.auth: false`, `allowInsecure: true` (deliberately loose)
- `config.content.emintoyland.com.php` — production: `kql.auth: true`, `basicAuth: true`, no `allowInsecure`, `debug: false`, `panel.install: true`, Panel theme/css, `powerplant.deployHook`

Plugins: `netlify-hook` (Panel-save → build), `media-proxy` (image URLs + SVG `?fill=HEX` recoloring), `svg-metadata` (relaxes Kirby 6 SVG sanitizer for designer-export metadata).

Custom Panel theme: `kirby/assets/css/panel.css` (light-mode pink).

## DNS cutover to `emintoyland.com` (pending — do NOT do casually)

Current DNS (GoDaddy / domaincontrol.com):

| Record | Points at | Status |
|---|---|---|
| `emintoyland.com` (apex) | A → `75.2.70.75` / `99.83.190.102` | **Webflow** (301s to www) |
| `www` | CNAME → `proxy-ssl.webflow.com` | **Webflow** (live site) |
| `content` | A → `103.250.232.176` | MyHost CMS ✅ live |

⚠️ Do not "reuse" the current apex IPs by memory — Webflow and Netlify publish their load-balancer IPs in their respective dashboards; take the exact values from **Netlify → Domain management** after adding the domain.

**Cutover checklist:**
1. Netlify → **Domain management** → Add domain alias `emintoyland.com` + `www.emintoyland.com` (primary). Note: once attached as primary, the `netlify.app` URL will 301 to the custom domain — fine at this point.
2. GoDaddy: apex A records → the IPs Netlify displays; `www` CNAME → Netlify's shown target.
3. Wait for TTL, verify with `curl -I https://www.emintoyland.com` (expect Netlify headers: `x-nf-request-id`).
4. Netlify auto-provisions Let's Encrypt certificates for both hostnames.
5. Keep the `content` record untouched.
6. Cancel/archive the Webflow site + subscription only after the live domain serves Netlify cleanly.

## Backups & recovery

- **MyHost**: daily automatic backups, 14-day retention (included in plan)
- **Repo**: content synced from the server as git history before/after major edit sessions
- **Netlify**: the frontend is static HTML — if the CMS is down, the live site is unaffected; builds simply can't run until it's back
- **Rollback**: see "Rollback" above

## Licenses

- **Kirby Basic** — one license for `content.emintoyland.com` (€79 before the Dec 14 promo, €99 after; for revenue < €1M). Activate: Panel → System → License. Unlicensed Kirby is fully functional but shows a purchase reminder and a small badge.
- **Netlify** — free tier is sufficient at current traffic.
- **Kirby 6** is a free upgrade with a valid Basic license (3 years of updates included).

## Known quirks / troubleshooting

- **Kirby login & Basic auth accept email only** — never a username.
- **Kirby 6 UUID churn**: content refs are stored as **filename refs** (`image: hero.jpg`) rather than uuids, so Panel-side uuid regeneration can't break the frontend. Both ref forms are valid; Panel saves may re-assert uuids — harmless.
- **Panel quoting**: Panel saves wrap field values in quotes (`- 'file://x'`); the KQL data pipeline (`src/_data/kirby.js` → `cleanFieldValue`/`cleanQuotes`) strips them, so raw quoting never leaks into the frontend.
- **HTTPS cert on content subdomain**: AutoSSL issued via cPanel (SSL/TLS Status). If it ever lapses, re-run it there — Netlify builds fail with TLS errors until it's valid.
- **Netlify build failures never take the live site down** — the last good deploy keeps serving; fix the cause and rebuild.
- **`PWA: 40` in Lighthouse is expected** — no service worker / web manifest by design.
- **Newsletter form is a ConvertKit iframe** (uid `a95fa68963`) — style it only in the Kit form designer; page CSS cannot reach inside (the `.formkit-*` rules in `newsletter-block.css` are dead code, documented intentionally).
- **Logo marquee order** = Publications drag-order in Panel (data-driven carousel; pink recolor via `media-proxy?fill=FC47B3`).
- **MyHost has no Node** — the frontend can never be built on-host; it's built in Netlify's cloud. PHP-FPM toggle exists in cPanel but is off (fine).

## Content structure

| Page | Kirby Path | Template |
|------|-----------|----------|
| Home | `content/home/` | `pages.njk` (uri == "home") |
| About | `content/about/` | `pages.njk` (generic) |
| Work | `content/work/` | `pages.njk` (uri == "work") |
| Work Item | `content/work/[slug]/` | `pages.njk` (parentSlug == "work") |
| Blog | `content/blog/` | `pages.njk` (generic) |
| Contact | `content/contact/` | `pages.njk` (generic) |
| Publications | `content/8_publications/` | collection (name, website, logo) — powers homepage marquee |
| Privacy | `content/privacy-policy/` | `pages.njk` (generic) |

## Stack versions (current)

- Kirby 6.0.1 · KQL v6 branch (4.0.0) · PHP 8.3 (prod) / 8.5 (local)
- Eleventy 3.1.8 · eleventy-img 7.1.1 · markdown-it 15.0.3 · Node 22
- No Tailwind (CUBE CSS + Utopia fluid type scale) · no Swup (native CSS view transitions) · Lenis smooth scroll
- Brand pink `#FC47B3`; accents: honeydew `#E3FD88`, sploosh `#AAE4F2`, pizzaz `#8b5cf6`
