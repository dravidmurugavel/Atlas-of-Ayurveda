# Security

Status of the findings from the security audit (19 Oct 2026). "Verified" means a check
actually executed and passed; anything else is stated as such.

| ID | Finding | Status | Evidence / what is still open |
|---|---|---|---|
| SEC-01 | MapLibre 4.7.1 in range of CVE-2026-85061 (attribution HTML injected unsanitized) | **Mitigated, not resolved** | Layer A done: MapLibre's attribution control is off (`js/atlas.js`) and a static first-party credit is used; tripwire tests guard it. Layer B (strict CSP) is configured and statically tested, **not yet proven in a browser**. Layer C (upgrade to MapLibre >= 6.4.1) is **not done**; see below. |
| SEC-02 | CSP lacked `worker-src`/`blob:` (map would not load) | **Fixed in config; browser proof pending** | `tests/unit/headers.test.mjs` passes. `tests/browser/csp.spec.mjs` is written but **has not been run** (needs a browser + internet): run `npm run test:browser`. |
| SEC-03 | Missing HSTS / frame-ancestors / X-Frame-Options / object-src / base-uri / form-action | **Fixed in config; not possible on GitHub Pages** | Present and identical in `_headers` and `vercel.json`; real headers confirmed over HTTP on the local harness. **GitHub Pages cannot send response headers:** there the CSP is delivered as a `<meta>` tag (enforced for scripts, workers and connections), but `frame-ancestors`/`X-Frame-Options` cannot be set, so the site can be framed. Low risk here (no accounts or user data); use a header-capable host if it matters. Live host not yet checked. |
| SEC-04 | `/vendor/*` cached immutable under unversioned URLs | **Fixed** | Vendor URLs carry `?v=<version>`; tripwire test. |
| SEC-05 | Unescaped `data-id` (latent) | **Fixed** | `escapeHtml(r.id)` in both renderers; the build now refuses hostile ids/text (`validate_features`), proven to reject 5 hostile cases and to leave the real data byte-identical. |
| SEC-06 | One third-party origin controls style, tiles, glyphs | **Open: decision needed** | CSP `connect-src` limits where a hostile style could send requests. Accept the risk or mirror/self-host the basemap. |
| SEC-07 | Config files published in `dist/` | **Fixed** | `/netlify.toml`, `/vercel.json`, `/package.json` return 404 on the local harness. |
| SEC-08 | No dependency monitoring | **Fixed in repo; not yet live** | `package.json` + lockfile, `scripts/audit-gate.mjs`, `scripts/verify-vendor.mjs`, `.github/` CI + Dependabot. Nothing runs until the repo is on GitHub with Actions/Dependabot enabled. |

## Known accepted exception (expires 20 Nov 2026)

`audit-allowlist.json` tolerates GHSA-jrc7-96c5-q579 (MapLibre) until **2026-11-20**.
After that date `npm run audit` fails on purpose, so this cannot silently become permanent.

## Remaining work: MapLibre >= 6.4.1 (layer C)

Not applied, because it is a migration and not a file swap: v6 is ES-modules only and ships a
separate worker file, while this app loads a UMD build via `<script>` and uses the `maplibregl`
global. Steps: vendor the module + worker; `import` in `js/atlas.js` and call `setWorkerUrl`;
change the CSP to `worker-src 'self'` (drop `child-src`); update `vendor-hashes.json` and
`DEPENDENCIES.md`; then regression-test clustering and cluster zoom, theme switching
(`setStyle` with `diff: false`), feature state and the virtual tour. The 4.x to 6.x changelogs
have **not** been reviewed, so the effort is unknown until they are.

## Checks you can run

```bash
npm ci
npm test                    # unit, config, data and build-output checks
LAUNCH_CHECK=1 npm test     # also fails while domain placeholders remain
npm run verify-vendor       # vendored files vs official release hashes
npm run audit               # advisories, with the time-boxed allowlist
npm run test:browser        # real-browser CSP + map test (needs internet and browsers)
```

## Reporting a vulnerability

Please **do not open a public issue** for a security problem.

- Use GitHub's private reporting: repository → **Security** → **Report a vulnerability** (the maintainer must enable *Private vulnerability reporting* under Settings → Code security; see below).
- If that is not available, contact the maintainer through https://github.com/dravidmurugavel.

This is a personal, volunteer-maintained project: there is no bounty and no guaranteed response time, but reports are taken seriously and credited if you wish.

### Maintainer setup checklist (GitHub, one-time)

- [ ] Settings → Code security: enable **Private vulnerability reporting**, **Dependabot alerts**, **Dependabot security updates**, **Secret scanning** and **Push protection**.
- [ ] Settings → Pages → Source: **GitHub Actions** (see `docs/DEPLOYMENT.md`).
- [ ] Optional: protect `main` (require the *CI* checks to pass before merging).
