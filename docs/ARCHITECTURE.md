# Architecture

A static, client-side single-page app. There is no server-side code at runtime.

```
 OFFLINE (developer machine)                 RUNTIME (visitor's browser)
 ───────────────────────────                 ───────────────────────────
 data/source/*.xlsx                           index.html ─► js/app.js  (composition root)
        │  tools/build_atlas_data.py                          │
        ▼                                                     ├─ loader.js ──► fetch data/atlas.geojson
 data/atlas.geojson + build_report.json ─────────────────────►│
                                                              ├─ state.js     (store + filtering)
                                                              ├─ atlas.js     (MapLibre map)  ◄── tiles.openfreemap.org
                                                              └─ UI modules   (sidebar, filters, search,
                                                                               timeline, panels, charts, tour)
```

The browser never parses Excel and never geocodes: both happen offline in the pipeline ([DATA.md](DATA.md)). The only network requests at runtime are the same-origin data file and the basemap provider's style, tiles, sprites and glyphs.

## Design principles

- **No framework, no bundler.** Plain ES modules and a small pub/sub store keep the app dependency-free apart from three vendored libraries. The trade-off is manual cache-busting (see [Cache busting](#cache-busting)).
- **Static and private.** Nothing is collected, stored server-side, or sent anywhere except map-tile requests.
- **Honest about uncertainty.** Location precision is part of the data model and is surfaced in the UI, not hidden.
- **Safe by construction.** Every dynamic string written with `innerHTML` goes through `escapeHtml()`; there are no inline scripts or event-handler attributes, which is what lets the Content-Security-Policy be strict (`script-src 'self'`).

## Modules

| Module | Responsibility |
|---|---|
| `js/app.js` | Composition root. Loads data, builds lookup maps, initialises every module, wires the top bar (search, theme, reset, About, filters), runs the loading sequence, and re-renders on state changes. |
| `js/config.js` | Constants: basemap style URLs (day/night), `DATA_URL`, initial map view, clustering radius and max zoom, marker/cluster colours per theme. |
| `js/loader.js` | Fetches `data/atlas.geojson`; splits records into those with geometry (for the map) and all records (for lists/search). |
| `js/state.js` | A minimal observable store: current theme, selected filters, year range, search query, and `getFilteredRecords()`. Modules `subscribe()` to be told when anything changes. |
| `js/atlas.js` | Everything MapLibre: the clustered GeoJSON source (`sources`), its layers (`unclustered-halo`, `clusters`, `cluster-count`, `unclustered-point`, plus the `group-badge` pair), merging of sources that share a position into one map point, hover/selection feature-state, single-click cluster navigation, theme switching, Reset View, and the cinematic camera helpers used by the tour. |
| `js/actions.js` | App-level actions that coordinate several modules (Reset View, "show all matches"). Dependencies are injected, so the order of operations is unit-tested without a browser or map. |
| `js/sidebar.js` | The "Explore" list and counters for the current filter result. |
| `js/filters.js` | Resource-type and region filter chips (`role="switch"`, `aria-pressed`). |
| `js/search.js` | Debounced substring search across name, description, location and resource type, with a results dropdown. |
| `js/timeline.js` | The chronology panel: a 32-bucket histogram whose bars are clickable, a two-handle range slider whose handles stop at each other, and a debounced "commit" that re-frames the map once a period is chosen. |
| `js/charts.js` | The resource-type doughnut chart (Chart.js). |
| `js/panels.js` | The source detail panel: the story, the tidied place, the expandable "sources at this location" tree, the "nearby sources" list (haversine distance, excluding sources at the same spot), and the source statement. |
| `js/tour.js` | The virtual tour: orders stops chronologically, auto-advances, pauses on user interaction, drives the camera and marker pulse. |
| `js/animations.js` | The loading sequence and the theme-switch transition. |
| `js/utils.js` | Inline SVG icon set, `escapeHtml`, `debounce`, number tweening, year formatting, and the `trapFocus` helper. |

## Data flow

1. `app.js` calls `loadAtlasData()` → `{ withGeometry, all }`.
2. `atlas.js` receives the GeoJSON features and adds them to a clustered source.
3. UI modules read from `state.js`. Changing a filter, the search text or the year range calls `setState()`, which notifies subscribers.
4. The subscriber in `app.js` recomputes `getFilteredRecords()`, pushes the visible features to the map (`updateMapData`), and refreshes the list, chart and histogram.
5. Selecting a marker or list item opens the detail panel and sets the map's selected feature-state.

## The map

- **One point per place.** Roughly 30% of the sources share an exact position with another (22 positions hold 74 sources; the largest stack is 13). Drawn separately they would sit on top of each other and only the top one could be clicked, so `buildMapFeatures` collapses every distinct position into **one** map point carrying a `groupSize`. The oldest source is the point's *lead*; the detail panel lists the rest in an expandable tree. Only sources that pass the current filters take part, so counts always match the list.
- **Source:** one clustered GeoJSON source named `sources` (`CLUSTER_RADIUS = 48`, `CLUSTER_MAX_ZOOM = 9`). Clusters carry a summed `sites` property (`clusterProperties`), so a cluster label counts *sources*, not map points.
- **Layers:** a faint halo and the point for each location (opacity and halo size scale with precision tier), a circle plus count for clusters, and a small count badge (`group-badge`, `group-badge-count`) on any point that holds more than one source.
- **Clusters:** a single click zooms to the level at which *that* cluster splits and centres on it. A cluster inside a cluster appears again as a cluster, so each click opens exactly one level.
- **Theming:** the day and night basemaps are two different vector styles from OpenFreeMap (`positron`, `dark`).
- **Camera placement:** whenever the focus must not be hidden (behind the explorer panel, or behind the tour card) the camera is aimed with MapLibre's `offset` option, computed from the real position of the obstructing element.

## Things that are easy to get wrong

These each cost real debugging time, so they are written down.

1. **Theme switching must use `map.setStyle(url, { diff: false })`.** By default MapLibre *diffs* the old and new style and patches in place when it can. A successful diff never fires `style.load`, so the code that re-adds the app's source and layers never runs and every marker disappears in dark mode. `diff: false` forces a full reload and guarantees `style.load`. (`atlas.js`, `setTheme`.)
2. **`getClusterExpansionZoom` is Promise-based in the bundled MapLibre (4.7.1).** It takes only the cluster id and returns a Promise; passing a `(err, zoom)` callback is silently ignored. This single mistake made cluster zooming do nothing while the burst animation still played. Use `.then()`. (This will change when MapLibre is upgraded; check the docs for the target version.)
3. **Feature ids must be promoted.** Our ids are strings (`src-0001`). MapLibre silently drops any feature id that is not numeric, so without `promoteId: 'id'` hover and the selected-marker highlight have nothing to attach to, and each hover logs "feature id must be provided". Always read ids from `feature.properties.id`. A test guards the option.
4. **MapLibre's attribution control is disabled on purpose.** In 4.7.1 it writes a provider-supplied string to `innerHTML` without sanitization (CVE-2026-85061). The credit is a static first-party element instead (`.map-attribution` in `index.html`). Do not re-enable it before upgrading; a test enforces this. See [SECURITY.md](../SECURITY.md).
5. **The CSP needs `worker-src blob:`** for MapLibre 4.x, which starts its Web Worker from a blob URL. Remove it only after upgrading to a version with a separate worker file.
6. **No root-absolute paths.** The site is served from a sub-path on GitHub Pages (`/<repo>/`). A reference like `/js/app.js` would break there; a test enforces relative paths.
7. **Escape everything.** If you add a field to the data model, route it through `escapeHtml()` before any `innerHTML` use, including ids placed in attributes (`data-id`). The build also refuses ids or text that look like markup, and a test fails on any unescaped `data-id`.
8. **Use `offset`, not `padding`, to keep a target clear of the interface.** MapLibre's `padding` option sticks to the camera and skews every later move; `offset` applies to one move only. The tour recomputes its offset for every stop because the card's height follows the length of that stop's text, and it must be measured *after* the text is set.
9. **Reset View resets everything the person can change**: tour, search, filters, period, selection, and the camera (centre, zoom, bearing, pitch). It once moved only centre and zoom, so a narrowed period or a search term kept the map showing a subset after a "reset". State is cleared first and the camera moved last.
10. **A chosen period excludes undated sources** (they cannot belong to it) and the map is re-framed to show every match, so results are never left off-screen. The timeline says how many undated sources are hidden.

## Cache busting

Because there is no bundler, every local `<link>`, `<script>` and `import` carries an integer query string (`?v=N`). When it is not changed, browsers keep serving stale JS and CSS. After changing any file in `js/` or `css/`, run:

```bash
npm run bump
```

which rewrites every reference together. A test fails if they ever disagree. Vendored libraries use their semantic version instead (`?v=4.7.1`) and change only when a library is upgraded ([DEPENDENCIES.md](DEPENDENCIES.md)).

## The virtual tour

`tour.js` takes the records currently passing the filters, keeps those with coordinates, sorts them by parsed year (undated sources go last, in their original order), and walks them. For each stop it flies the camera there with a per-stop bearing and a slight pitch (`atlas.tourFlyTo`), aimed with an `offset` so the marker lands in the clear band between the top bar and the tour card rather than behind it. It keeps rotating gently while dwelling (pivoting on the marker so it stays put), flashes a ring on arrival, and repeats a slower pulse on the marker until the next stop. The card shows the first paragraph of the source's story. Dragging or scrolling the map auto-pauses the tour. While touring, the sidebar, timeline and filters are hidden and ordinary marker clicks are ignored.

## Security model in one paragraph

The app trusts only itself. Data is generated offline and validated; every rendered string is escaped; the CSP forbids inline script and restricts network access to the app's own origin plus the basemap origin; vendored libraries are hash-checked against their official releases; the one third party that can influence the page (the basemap provider) is constrained by the CSP and no longer feeds raw HTML into the DOM. Remaining risk and open items are in [SECURITY.md](../SECURITY.md).
