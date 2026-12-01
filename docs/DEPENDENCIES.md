# Dependencies

The app has **no npm runtime dependencies**. Three libraries are *vendored*: copied as files into `vendor/` and loaded by `<script>` tags. They are also listed in `package.json` (with exact versions) so that `npm audit`, Dependabot and the integrity check can see them.

| Library | Version | License | Files | Used for |
|---|---|---|---|---|
| [MapLibre GL JS](https://maplibre.org/) | 4.7.1 | BSD-3-Clause | `vendor/maplibre-gl.js`, `.css` | The map |
| [Chart.js](https://www.chartjs.org/) | 4.4.4 | MIT | `vendor/chart.umd.min.js` | The resource-type doughnut |
| [GSAP](https://gsap.com/) | 3.12.5 | GreenSock Standard License ("no charge") | `vendor/gsap.min.js` | Small UI animations |

Fonts (Fraunces, Source Sans 3, IBM Plex Mono) are self-hosted in `assets/fonts/` under the SIL Open Font License; the licence texts sit beside them.

> **GSAP's licence is not OSI open source.** It is free to use, including commercially, with restrictions (for example on building tools that compete with GreenSock's own). Read it at <https://gsap.com/standard-license> if you plan anything beyond a free, non-commercial atlas.

## Integrity

`vendor-hashes.json` records the SHA-256 of each vendored file, **verified byte-identical to the official npm release**. `npm run verify-vendor` (and CI, and the Pages deployment) fails on any difference, so a tampered or accidentally edited vendor file cannot ship.

## Advisories and the known issue

`npm run audit` runs `npm audit` with an explicit, **time-boxed** allowlist (`audit-allowlist.json`): every exception needs a reason and an expiry date, and the command fails once an exception expires.

**Known issue: MapLibre GL JS 4.7.1 is affected by CVE-2026-85061** (GHSA-jrc7-96c5-q579; an XSS sanitizer weakness in the attribution control; fixed in 6.4.1). The app is mitigated rather than fixed: the attribution control is disabled and replaced with a static credit, and a strict CSP is in place. The exception expires **2026-11-20**. Details and the migration plan are in [SECURITY.md](../SECURITY.md).

## How to upgrade a vendored library

Dependabot cannot update vendored files: a Dependabot PR here is an **alert**. To act on one:

1. Download the new official release (`npm pack <package>@<version>`) and copy the right file over the one in `vendor/`. The mapping from npm path to vendored name is in `vendor-hashes.json`.
2. Update `vendor-hashes.json` (version and SHA-256) and the version in `package.json`, then refresh the lockfile (`npm install --package-lock-only`).
3. Update the `?v=<semver>` on that file's tag in `index.html` (vendor files are cached as immutable, so an unchanged URL would never refresh for returning visitors).
4. Read the library's changelog for breaking changes. `npm test`, then `npm run test:browser`, then try the app: clustering, cluster zoom, theme switch, tour.

**MapLibre ≥ 6 needs a migration, not just a file swap.** It ships as ES modules only with a separate worker file, while this app loads a UMD build through a `<script>` tag. See [SECURITY.md](../SECURITY.md).
