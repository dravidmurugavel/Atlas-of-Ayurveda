<p align="center">
  <img src="assets/og-image.png" alt="Atlas of Archaeological Sources for Ayurveda" width="720">
</p>

<h1 align="center">Atlas of Archaeological Sources for Ayurveda</h1>

<p align="center">
  An interactive map of the inscriptions, sculptures, excavation sites and artifacts that document the history of Ayurveda across the Indian subcontinent.
</p>

<p align="center">
  <a href="https://github.com/dravidmurugavel/atlas-of-ayurveda/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/dravidmurugavel/atlas-of-ayurveda/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="License: Apache 2.0" src="https://img.shields.io/badge/license-Apache%202.0-blue.svg"></a>
  <img alt="No tracking, no cookies" src="https://img.shields.io/badge/privacy-no%20tracking%20%C2%B7%20no%20cookies-2e7d32.svg">
</p>

<p align="center">
  <b><a href="https://dravidmurugavel.github.io/atlas-of-ayurveda/">Open the live atlas</a></b>
  &nbsp;·&nbsp; <a href="docs/DATA.md">About the data</a>
  &nbsp;·&nbsp; <a href="docs/ARCHITECTURE.md">Architecture</a>
  &nbsp;·&nbsp; <a href="docs/DEPLOYMENT.md">Deploy your own</a>
</p>

---

## What it is

A static, client-side web app that plots **245 archaeological sources** relevant to the history of Ayurveda on an interactive map, each with its period, location and a description drawn from the source dataset. There is no backend, no database, no account system and no tracking: the browser loads one pre-built GeoJSON file and everything else happens locally.

> **Read this before trusting a marker.** The source spreadsheet gives locations as free text, not coordinates. Positions on the map are *derived* (see [How locations are placed](#how-locations-are-placed)) and range from an exact named site to a state-level centroid. The app shows each record's precision tier on its marker and in its detail panel. Treat the map as a guide to *where in the region*, not a survey.

## Features

- **Interactive map** with clustering. One click on a cluster zooms in and opens it; a cluster inside a cluster opens one level at a time.
- **Several sources at one place** share a single marker with a count badge. Select it and the panel shows an expandable tree of every source there, so none is hidden underneath another.
- **Search** across source names, descriptions, places, regions and resource types.
- **Filters** by resource type and region, plus a **chronology timeline**: select a bar, or drag the handles, to choose a period, and the map re-frames to show every matching source.
- **A short story for every source** in plain language: category, title, period and place, the compiler's own description word for word, and an honest note on how precisely the marker is placed. A source statement crediting the research appears on every one.
- **Virtual tour**: a guided, auto-advancing journey through the sources currently showing, in chronological order, with cinematic camera moves and a pulsing marker at each stop. Pauses itself the moment you touch the map. Keyboard: `←` `→` `Space` `Esc`.
- **Reset view** returns the map, search, filters and period to how the atlas first opened.
- **Day / night themes**.
- **Precision-aware markers**: visual weight reflects how confidently each source was placed.
- **Accessible by design**: keyboard operable, visible focus, skip link, `prefers-reduced-motion` respected, and AA contrast checked in both themes (see [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md)).
- **Private by default**: no cookies, no analytics, self-hosted fonts. The only third party contacted is the map-tile provider ([details](#privacy)).

## The data at a glance

| | |
|---|---|
| Records | 245 |
| Resource types | 240 inscriptions · 3 sculptures · 1 excavation site · 1 artifact |
| Records with a parseable period (for the timeline) | 232 of 245 |
| Positions shared by several sources | 22 positions hold 74 sources (largest: 13) |
| Location precision | 74 named site · 163 PIN code · 4 district · 4 state |

The dataset is dominated by inscriptions, and that is a property of the source compilation, not a design choice. Full details, the schema, and every transformation applied to the source spreadsheet are in **[docs/DATA.md](docs/DATA.md)**. The authoritative counts for any build are in [`data/build_report.json`](data/build_report.json).

## Quick start

No installation is needed to *run* the app. It is plain HTML, CSS and ES modules:

```bash
git clone https://github.com/dravidmurugavel/atlas-of-ayurveda.git
cd atlas-of-ayurveda
python3 -m http.server 8000      # or any static file server
# open http://localhost:8000
```

An internet connection is required for the base map (tiles are fetched from OpenFreeMap).

To preview exactly what production serves, **including the Content-Security-Policy**, use the build and preview scripts (Node 22+):

```bash
npm ci
npm run preview                  # builds dist/ and serves it with the production headers
```

## Project structure

```
index.html, 404.html        Entry page and custom 404
css/                        Tokens + layout, components, animations
js/                         Application code (ES modules, no bundler)
vendor/                     Vendored libraries: MapLibre GL, Chart.js, GSAP (integrity-checked)
assets/                     Icons, social image, self-hosted fonts (SIL OFL)
data/atlas.geojson          The pre-built dataset the app loads
data/source/                Source spreadsheets (build input; never deployed)
tools/                      Offline Python pipeline: spreadsheet -> geocoded GeoJSON
scripts/                    Build, preview server, version bump, integrity and audit checks
tests/                      Unit/config/data tests (node:test) and real-browser tests (Playwright)
docs/                       Architecture, data, deployment, development, accessibility, dependencies
_headers, netlify.toml, vercel.json    Hosting configuration (security headers, caching)
.github/                    CI, GitHub Pages deployment, Dependabot, issue/PR templates
```

## How locations are placed

Each source is placed by the first matching tier below. The tier is stored as `geocodePrecision` and shown in the UI.

| Tier | Meaning |
|---|---|
| `site` | Matched a curated list of named archaeological sites, or a manually researched position |
| `pincode` | The location text contains a 6-digit PIN code matched to a post-office coordinate (locality level) |
| `district` | A named district matched to the centroid of that district's known post offices |
| `state` | Fell back to a state / province / country centroid, spread with a small deterministic offset so records don't stack |

True village-level placement for every record would require a paid geocoding pass or manual gazetteer verification. See [docs/DATA.md](docs/DATA.md).

## Development

```bash
npm ci
npm test                 # unit, config, data and build-output tests (a few seconds)
npm run verify-vendor    # vendored libraries match their official releases
npm run audit            # dependency advisories (with a time-boxed allowlist)
npm run test:pipeline    # data-pipeline tests (Python)
npm run test:browser     # real-browser CSP + map test (needs browsers and internet)
npm run bump             # bump the ?v= cache-busting version after changing JS/CSS
```

See **[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)** for the workflow and conventions, and **[CONTRIBUTING.md](CONTRIBUTING.md)** to contribute (including how to report a **data correction**).

## Deployment

The repository ships a GitHub Actions workflow that tests, builds and publishes to **GitHub Pages** on every push to `main`. After pushing, enable it once under **Settings → Pages → Source: GitHub Actions**. Netlify, Cloudflare Pages, Vercel and Nginx are also supported, and have the advantage of real response headers. See **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)** for the steps and the trade-offs.

## Security

There is no server, account system or user-submitted content, so the attack surface is the static front end and its dependencies. The project was security-audited before release; the status of every finding, including **what is still open**, is tracked in **[SECURITY.md](SECURITY.md)**. To report a vulnerability, please follow the instructions there.

## Privacy

- No cookies, no analytics, no advertising, no accounts, no forms.
- One value is kept in your browser's `localStorage`: whether you dismissed the marker-accuracy note.
- Fonts are self-hosted, so no font provider is contacted.
- Displaying the map requests tiles from **OpenFreeMap**, which, as with any interactive map, necessarily receives your IP address.

## Browser support

Any current evergreen browser with WebGL. Development and manual testing have mainly been done in Firefox. The Playwright suite (Chromium and Firefox) is included but should be run by you; Safari is not covered by automated tests.

## License and attribution

- **Code and compiled dataset**: [Apache License 2.0](LICENSE), © 2026 Dravid Murugavel. The archaeological source data was compiled and is maintained by [Dravid Murugavel](https://github.com/dravidmurugavel).
- **Third-party components keep their own licenses** (MapLibre GL JS: BSD-3-Clause, Chart.js: MIT, GSAP: GreenSock Standard License, fonts: SIL OFL 1.1). See [`NOTICE`](NOTICE).
- **Map data** © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, served by [OpenFreeMap](https://openfreemap.org/) with [OpenMapTiles](https://www.openmaptiles.org/) schema data. This credit is shown on the map.
- **Geocoding reference data**: India Post post-office directory (see [`tools/geo/README.md`](tools/geo/README.md) and `NOTICE` for provenance notes).

## Citing

If you use this atlas in research, please cite it using the metadata in [`CITATION.cff`](CITATION.cff) (GitHub's "Cite this repository" button reads it).
