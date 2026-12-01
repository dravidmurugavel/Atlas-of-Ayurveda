# Development

## Prerequisites

| | Needed for |
|---|---|
| Any static file server (e.g. `python3 -m http.server`) | Just running the app |
| Node.js **22+** | Tests, build, preview, version bump |
| Python **3.12** | Only the offline data pipeline (`tools/`) |

The app has **no build step and no runtime dependencies**. `npm ci` installs only test tooling (Playwright) and the vendored libraries' manifest entries used for integrity and advisory checks.

## Everyday commands

| Command | What it does |
|---|---|
| `npm ci` | Install exact, locked dev dependencies |
| `npm run preview` | Build `dist/` and serve it at http://localhost:4173 **with the production security headers**. Use this rather than a bare file server when touching anything security- or loading-related |
| `npm test` | Unit/config/data/build tests (`node:test`), a few seconds |
| `npm run bump` | Bump the `?v=` cache-busting version everywhere (see below) |
| `npm run test:pipeline` | The Python tests for the data pipeline (needs `pip install -r tools/requirements.txt`) |
| `npm run test:all` | Both of the above |
| `npm run build` / `build:pages` | Build `dist/` for header-capable hosts / for GitHub Pages |
| `npm run verify-vendor` | Check the vendored libraries against their recorded official hashes |
| `npm run audit` | `npm audit` with the time-boxed allowlist in `audit-allowlist.json` |
| `npm run test:browser` | Real-browser test: the map loads under the production CSP, with zero violations. Needs internet and `npx playwright install chromium firefox`. `TARGET=pages` tests the GitHub Pages variant |

## The change loop

```bash
# 1. edit js/ css/ index.html
npm run bump          # 2. REQUIRED after changing any JS/CSS (see "Cache busting")
npm test              # 3.
npm run preview       # 4. look at it, with the real CSP
```

### Cache busting

There is no bundler, so every local `<link>`, `<script>` and `import` carries an integer `?v=N`. If you change a file and don't bump it, browsers happily keep serving the old version (and a stale module mix can fail in confusing ways). `npm run bump` updates every reference together; `tests/unit/versions.test.mjs` fails if they ever disagree. If the page "isn't picking up my change", bump, then hard-refresh (Ctrl/Cmd+Shift+R) with DevTools' *Disable cache* ticked.

## Conventions

These exist because breaking them has broken things before. Tests enforce most of them.

- **Escape everything.** Any value interpolated into an `innerHTML` template goes through `escapeHtml()` unless it is a number or a fixed constant. This includes ids.
- **No inline scripts and no inline event handlers** (`onclick=`…) in HTML. The CSP forbids them (`script-src 'self'`).
- **Relative paths only** for local files (no leading `/`). The site is hosted from a sub-path on GitHub Pages.
- **Don't re-enable MapLibre's attribution control**; it is disabled for a security reason, and a static credit replaces it ([ARCHITECTURE.md](ARCHITECTURE.md)).
- **Comments explain *why*.** The code base is full of notes about past failures; keep that habit.
- **Derived data changes need a test.** If you touch how periods or locations are derived (`tools/build_atlas_data.py`), diff the regenerated `atlas.geojson` and add or extend a test in `tests/unit/data.test.mjs`.

## Tests

| File | Guards |
|---|---|
| `timeline.test.mjs` | Driven through a real DOM: clicking **each** of the 32 bars selects exactly that bar's sources (checked against an independent count); clicking again clears it; handles stop at each other; undated sources are hidden by a period and return when it is cleared; one debounced re-frame per choice |
| `panels.test.mjs` | The detail panel: the expandable location tree lists every source at a position, siblings are selectable, "nearby" never repeats them, the story and source statement appear, and hostile text (including ids in attributes) cannot become markup |
| `groups.test.mjs` | Sources at one position collapse into one map point with the right count; none is lost; the lead is the oldest; only filtered-in sources take part |
| `sidebar.test.mjs` | The explorer lists every source (it once stopped silently at 120) and always matches its counter |
| `actions.test.mjs` | Reset View clears state first and moves the camera last; ends a running tour; "show all matches" frames exactly the matches |
| `atlas-source.test.mjs` | Source-level tripwires for the map code, which needs WebGL: `promoteId`, single-click cluster zoom as a Promise, summed cluster counts, count badges, Reset View flattening the camera, the tour's offset and its order of operations |
| `escape.test.mjs` | The real `escapeHtml` neutralises hostile strings in text and attribute context |
| `headers.test.mjs` | `_headers` and `vercel.json` agree; CSP is strict *and* still allows what MapLibre needs; HTML has no inline script; vendor URLs are versioned |
| `attribution.test.mjs` | MapLibre attribution control stays off; static credit is present; no `data-id` is ever filled from an unescaped value |
| `data.test.mjs` | Ids, no markup, valid coordinates, no future dates, dual-dated periods, stories, tidy places, no em dashes, the source statement |
| `build.test.mjs` | Build output contains only public files; Pages vs static targets; `SITE_URL` handling; CSP meta equals the header CSP |
| `versions.test.mjs` | All `?v=` versions agree |
| `paths.test.mjs` | No root-absolute local references |
| `vendor.test.mjs` | Vendored files match official hashes |
| `tests/python/test_pipeline.py` | Location tidying (with the real raw strings that once came out wrong), title and period tidying, story construction, the validator, the produced spreadsheet and dataset, and hand-written story overrides |

Tests that share app state load modules through `tests/unit/helpers/dom.mjs`. Node treats `state.js` and `state.js?v=N` as two different modules, so a test must import under the **same** URL the app uses; the helper reads the version from the bump tool so it never goes stale.

The unit tests are static checks. They cannot tell you the map renders; that is `npm run test:browser`'s job, and **it should be run before each release**.

## Upgrading a vendored library

See [DEPENDENCIES.md](DEPENDENCIES.md). The short version: download the new official release, replace the file in `vendor/`, update `vendor-hashes.json` (version + SHA-256), update the `?v=<semver>` in `index.html` and `package.json`, then run the tests and the browser test.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| Blank map, console shows `Refused to create a worker…` | A CSP without `worker-src blob:` (MapLibre 4.x). Check your headers |
| Edits don't appear | Forgot `npm run bump`, or the browser cache; hard-refresh |
| Markers vanish after switching to night mode | `setStyle` was called without `{ diff: false }` ([ARCHITECTURE.md](ARCHITECTURE.md)) |
| Clicking a cluster animates but doesn't zoom | `getClusterExpansionZoom` used with a callback instead of `.then()` |
| `npm run audit` fails with *allowlist EXPIRED* | The MapLibre advisory exception has expired. Complete the MapLibre upgrade ([SECURITY.md](../SECURITY.md)) rather than renewing it |
