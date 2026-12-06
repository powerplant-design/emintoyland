# Em in Toyland

Emma Hewitt-Johnson — Sexologist, Certified Holistic Sex Educator, writer, podcaster, video host & sex toy expert.

## Architecture

```
Kirby CMS (headless)  ──KQL API──>  Eleventy (SSG)  ──deploy──>  Netlify
     ↑ content editing                                    CDN
     (Kirby Panel)
```

- **Kirby CMS** — flat-file headless CMS, runs on PHP 8.3–8.6 (v6 core, KQL v6 plugin)
- **Eleventy** — static site generator, fetches content at build time via KQL API
- **Netlify** — hosting and CDN

## Development

### Prerequisites
- Node.js 22 (`nvm use`)
- PHP 8.3+ (Kirby 6; 8.2 is no longer supported)

### Start Kirby (CMS backend)
```bash
cd kirby
php -S localhost:8000 kirby/router.php
```
Panel: http://localhost:8000/panel

### Start Eleventy (frontend dev server)
```bash
npm run dev
```
Site: http://localhost:8080

### Build for production
```bash
npm run build
```
Output: `_site/`

## Image Management

All images are managed in Kirby via the Panel:
1. Upload images in the Media tab of any page
2. Select images in page fields (logo, hero image, work thumbnails)
3. Eleventy downloads and optimizes images at build time (avif, webp, png at multiple widths)

## Deployment

### Architecture (production)

```
content.emintoyland.com              emintoyland.com
     ↓                                       ↓
┌─ MyHost NZ (Kirby/PHP 8.3+) ┐    ┌── Netlify (static) ──────┐
│  Panel at /panel            │    │  Generated HTML/JS/CSS   │
│  Media uploads            │    │  AVIF/WebP images /img/ │
│  Content as flat files    │    │  Global CDN             │
│  Daily backups (14 days)  │    │                        │
└──────┬────────────────────┘    └──────────┬──────────────┘
       │ KQL API (build time)               │
       └───────────────┬────────────────────┘
                       ↓
              Netlify build hook
              (triggered on Panel save)
```

### DNS Setup

| Record | Target |
|---|---|
| `content.emintoyland.com` | A record → MyHost IP address |
| `emintoyland.com` | CNAME → Netlify (already configured) |

### Migration Checklist

1. **Sign up for MyHost NZ** — Small plan ($8.95/mo) is sufficient
2. **Verify PHP 8.3+** support in cPanel and set it for the domain (required for Kirby 6; 8.2 unsupported)
3. **Upload Kirby code** to MyHost via FTP/SFTP:
   - `kirby/` — the CMS engine (core + vendor, Kirby 6.0.1)
   - `kirby/site/` — templates, plugins, config, blueprints, assets
   - Exclude `kirby/content/` (starts empty on fresh install; Panel creates it)
4. **Point DNS** — `content.emintoyland.com` → MyHost
5. **Install Kirby on MyHost**:
   - Run Kirby's web installer
   - Create admin account
   - Upload site images via Panel
6. **Update Netlify env vars**:
   - `KIRBY_API_URL` → `https://content.emintoyland.com`
   - `KIRBY_USER` → **Emma's email address** (Kirby 6 login/Basic auth accepts only email, not usernames)
   - `KIRBY_PASS` → her password (or a dedicated build account's credentials)
7. **Update Kirby config** (`kirby/site/config/config.php`):
   - Set `baseUrl: https://content.emintoyland.com`
   - Enable KQL auth (`kql.auth: true`)
   - Create a Panel user for the client (Emma)
8. **Activate auto-rebuilds** (`netlify-hook` plugin):
   - In Netlify: Site settings → Build & deploy → Deploy hooks → "Add deploy hook"
     - Name: `Kirby Panel save`
     - Branch to deploy: `main`
   - Copy the generated URL (looks like `https://api.netlify.com/build_hooks/XXXX`)
   - Add to `kirby/site/config/config.php`:
     ```php
     'powerplant' => [
         'deployHook' => 'https://api.netlify.com/build_hooks/XXXX'
     ]
     ```
   - FTP the updated `config.php` to the server
   - Test: make a small Panel edit and save → watch Netlify build log
9. **Re-deploy Eleventy** — trigger a Netlify build to verify KQL API works
10. **Switch main domain** — `emintoyland.com` already points to Netlify

### Deploying Code Changes (post-migration)

Since MyHost shared hosting doesn't include SSH, use **FTP/SFTP** (Transmit, Cyberduck, or cPanel File Manager) to upload changed files.

#### Routine code changes (plugins, config, templates)

```bash
kirby/site/plugins/     # Custom plugins
kirby/site/templates/   # Nunjucks templates
kirby/site/config/      # Config changes
kirby/site/blueprints/  # Panel blueprints
kirby/assets/           # Panel CSS, JS
```

#### Kirby version updates (e.g. 6.0.1 → 6.1.x)

Do this locally first (download, replace `kirby/kirby/`, test), then upload to the server:

- Core updates: download the release (GitHub release ZIP; if none exists, the
  version tag source archive), `rsync -av --delete` over `kirby/kirby/`, then
  rebuild `vendor/` with `composer.phar install --no-dev` (no composer
  installed locally). Verify locally before uploading.
- The KQL plugin currently tracks the official `getkirby/kql` `v6` branch
  (4.0.0) because no Kirby-6-compatible tagged release exists yet. When one is
  tagged, switch to it.
- All installs must stay on **Kirby 6**: v6 writes content YAML slightly
  differently than v5, so never sync content from this site back to a
  Kirby 5 install (and vice versa).

Do this locally first (download, replace `kirby/kirby/`, test), then upload to the server:

| Upload (safe to overwrite) | Do NOT upload (keep server's copy) |
|---|---|
| `kirby/kirby/` — core engine | `kirby/content/` — all Panel edits, pages, images |
| `kirby/vendor/` — dependencies | `kirby/site/accounts/` — admin user accounts |
| `kirby/index.php` — entry point | `kirby/media/` — cached thumbnails (regenerated) |
| `kirby/router.php` — dev router | |
| `kirby/.htaccess` — Apache rules | |

The safe rule: **always exclude `content/`, `site/accounts/`, and `media/`** when uploading from local to server. Everything else is replaceable code.

#### Before first FTP upload

Download a full copy of the server's `kirby/` directory via FTP as a safety net (MyHost also keeps daily backups).

### Content Backups

- **MyHost automatic**: Daily backups stored 14 days (included in plan)
- **Manual download**: Periodically SFTP `kirby/content/` to your local machine
- **Netlify**: The built site on Netlify is static HTML — even if Kirby goes down, the frontend stays live

### Licenses

- **Kirby**: 1 license needed for `content.emintoyland.com` (the CMS domain). Kirby 6 is a free upgrade with a valid Basic/Enterprise license.
- **`emintoyland.com`**: Static HTML on Netlify — no Kirby license required
- **Panel access**: `https://content.emintoyland.com/panel`
- **Panel browsers**: Kirby 6's Panel needs Chrome/Edge 124+, Firefox 125+, Safari 17.5+ (desktop or iOS) — any browser from ~mid-2024 onwards

### Build Trigger

Set up a deploy hook in Netlify (`Site settings → Build & deploy → Deploy hooks`) and configure Kirby to POST to it on content changes. The hook URL is stored in Kirby config or a Panel plugin.

## Content Structure

| Page | Kirby Path | Template |
|------|-----------|----------|
| Home | `content/home/` | `pages.njk` (uri == "home") |
| About | `content/about/` | `pages.njk` (generic) |
| Work | `content/work/` | `pages.njk` (uri == "work") |
| Work Item | `content/work/[slug]/` | `pages.njk` (parentSlug == "work") |
| Blog | `content/blog/` | `pages.njk` (generic) |
| Contact | `content/contact/` | `pages.njk` (generic) |
| Privacy | `content/privacy-policy/` | `pages.njk` (generic) |
