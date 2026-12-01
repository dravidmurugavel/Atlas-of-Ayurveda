# Deployment

The site is fully static. The build (`scripts/build-dist.mjs`) assembles **only the public files** into `dist/`: never `tools/`, `data/source/`, docs, tests or package files. Publish `dist/` and nothing else.

## Option A: GitHub Pages (included, recommended to start)

The repository already contains the workflow `.github/workflows/pages.yml`. One-time setup:

1. Create the repository and push `main`:
   ```bash
   git init -b main
   git add .
   git commit -m "Initial release"
   git remote add origin https://github.com/dravidmurugavel/atlas-of-ayurveda.git
   git push -u origin main
   ```
2. In the repository: **Settings → Pages → Build and deployment → Source: _GitHub Actions_**.
3. Open the **Actions** tab. The *Deploy to GitHub Pages* run tests, builds and publishes. The site appears at `https://dravidmurugavel.github.io/atlas-of-ayurveda/`.

Every later push to `main` redeploys. The workflow runs `npm test` and the vendor-integrity check first, so a failing build never ships, and it stamps the real site URL into the canonical/Open Graph tags and `sitemap.xml` (it refuses to publish if a placeholder survives). Pages is free for public repositories.

**Custom domain:** add it under Settings → Pages. The workflow reads the site URL from GitHub, so canonical URLs follow the custom domain; re-run the workflow after adding one.

**Renaming the repository** (or using a different account)? These strings contain the repo path and should be updated together:

```bash
grep -rlI "dravidmurugavel/atlas-of-ayurveda" . --exclude-dir=node_modules --exclude-dir=.git \
  | xargs sed -i 's#dravidmurugavel/atlas-of-ayurveda#YOUR-USER/YOUR-REPO#g'
grep -rlI "dravidmurugavel.github.io/atlas-of-ayurveda" . --exclude-dir=node_modules --exclude-dir=.git \
  | xargs sed -i 's#dravidmurugavel.github.io/atlas-of-ayurveda#YOUR-USER.github.io/YOUR-REPO#g'
```

### What GitHub Pages cannot do

Pages serves files only: **you cannot set response headers.** The build compensates where it can, and the gaps are real:

| | GitHub Pages | Header-capable host (Option B) |
|---|---|---|
| Content-Security-Policy | Delivered as a `<meta>` tag, generated from the same `_headers` source so it cannot drift. Fully enforced for scripts, workers, connections | Real response header |
| Framing protection (`frame-ancestors`, `X-Frame-Options`) | **Not possible.** `frame-ancestors` is ignored in a `<meta>` tag, so the site can be embedded in another page | Enforced |
| Cache-Control | Set by GitHub, short; cannot be tuned (versioned `?v=` URLs still make updates safe) | Long-lived immutable caching for versioned assets |
| HTTPS / HSTS | Managed by GitHub; not under your control | Configurable |
| `robots.txt` / `sitemap.xml` | Crawlers only read these at a domain **root**. On a project site (`user.github.io/repo/`) they are ignored; submit the sitemap in Google Search Console instead | Honoured |

For a site with no accounts and no user data, the missing framing protection is a **low** risk (the worst case is the page being embedded elsewhere). If it matters to you, use Option B. See [SECURITY.md](../SECURITY.md).

## Option B: a host that can set headers (Netlify, Cloudflare Pages, Vercel, Nginx)

Use the `static` target, which also ships `_headers` (CSP, HSTS, framing protection, caching).

| Host | Setup |
|---|---|
| **Netlify** | Import the repo. `netlify.toml` already sets the build command (`node scripts/build-dist.mjs`) and publish directory (`dist`); `_headers` is applied automatically. Set the environment variable `SITE_URL` to your site's URL |
| **Cloudflare Pages** | Build command `node scripts/build-dist.mjs`, output directory `dist`, variable `SITE_URL`. `_headers` is applied automatically |
| **Vercel** | Import the repo; `vercel.json` sets the build command, output directory and headers. Set `SITE_URL` |
| **Nginx / other** | Run `SITE_URL=https://example.org node scripts/build-dist.mjs`, upload `dist/`, and replicate the headers from `_headers` (an Nginx example is below) |

```nginx
# Example, adjust paths. Keep this CSP identical to _headers (a test checks _headers and vercel.json agree).
add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
add_header Permissions-Policy "geolocation=(), camera=(), microphone=()" always;
add_header X-Frame-Options "DENY" always;
add_header Strict-Transport-Security "max-age=31536000" always;
add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob: https://tiles.openfreemap.org; connect-src 'self' https://tiles.openfreemap.org; worker-src 'self' blob:; child-src blob:; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'" always;

location = /index.html { add_header Cache-Control "no-cache"; }
location ~* ^/(js|css|vendor|assets/fonts)/ { add_header Cache-Control "public, max-age=31536000, immutable"; }
location = /data/atlas.geojson { add_header Cache-Control "public, max-age=3600"; }
error_page 404 /404.html;
```

(Nginx note: `add_header` in a `location` block replaces inherited ones. Repeat the security headers there or use `include`.)

**Start with the CSP in report-only mode** (`Content-Security-Policy-Report-Only`) on a new host, check the browser console for violations, then switch to enforcing. HSTS is `max-age` only on purpose; add `includeSubDomains`/`preload` only after confirming every subdomain is HTTPS.

## `SITE_URL` and the placeholders

`index.html`, `robots.txt` and `sitemap.xml` contain `https://REPLACE-WITH-YOUR-DOMAIN`. The build replaces it with `SITE_URL`. Without it, placeholders remain (fine for local use). To enforce it in your own pipeline: `SITE_URL=… LAUNCH_CHECK=1 npm test`.

## After deploying: verify

```bash
URL=https://dravidmurugavel.github.io/atlas-of-ayurveda
curl -sI $URL/                             | head -1   # 200
curl -sI $URL/tools/build_atlas_data.py    | head -1   # 404  (build tooling must not be public)
curl -sI $URL/data/source/                 | head -1   # 404
curl -sI $URL/package.json                 | head -1   # 404
curl -sI $URL/this-does-not-exist          | head -1   # 404 (custom page, real 404 status)
```

Then open the site and check: the map and markers load, the credit "OpenFreeMap © OpenMapTiles Data from OpenStreetMap" is visible bottom-right, the day/night toggle keeps the markers, clicking a cluster zooms in and opens it, a stack of sources shows its tree in the panel, Reset View restores everything, and the virtual tour runs. On a header-capable host, also scan the headers (securityheaders.com or Mozilla Observatory). Browser console should show no *Content Security Policy* errors.

## Rolling back

Static hosting makes this simple: revert the commit and push (Pages redeploys), or use the host's "rollback to previous deploy" feature (Netlify, Vercel and Cloudflare keep prior deploys).
