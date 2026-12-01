# Changelog

All notable changes are recorded here. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/).

## [1.1.0] - 2026-11-09

### Added
- **A story for every source**, in plain language: category, title, period and region, the compiler's description word for word, a labelled place, and an honest note on how precisely the marker is placed. Wording rotates deterministically so the text reads as written by a person. Stories add no historical claims; hand-written ones can replace them through `data/source/story_overrides.json` ([docs/DATA.md](docs/DATA.md#stories)).
- **A source statement on every record** crediting Dravid Murugavel and the published archaeological and epigraphical sources the research drew on. It is in every spreadsheet row, once in the dataset, at the foot of every source in the app, and in the About panel.
- **The geocoded spreadsheet is laid out for readers**: `Category`, `Title`, `Period`, `Place`, `Location Details`, `Story` and `Source Statement` come first; the original columns and the geocoding columns follow.
- **Several sources at one place**: sources that share an exact position (22 positions hold 74 sources; the largest holds 13) now share one marker with a count badge, and the detail panel shows an expandable tree of every source there. Cluster counts add up *sources*, not markers.
- **Chronology bars are clickable**: select a bar to choose exactly that period (select it again to clear it), and the map re-frames to show every matching source. A note says how many undated sources a period hides.
- **Data tidying**: locations are tidied for display (`place`, `locationNote`) without losing any original word, ALL-CAPS titles are title-cased, and placeholder periods (`NA`) read `Not recorded`.
- Tests for all of the above, driven through a real DOM, including a Python suite for the data pipeline; CI runs both.

### Changed
- **One click on a cluster** now zooms in and opens it, centred on the cluster you chose. Nested clusters open one level per click. (This replaces the earlier double-click behaviour.)
- **Reset View now resets everything**: tour, search, filters, the chosen period, the selection, and the camera (centre, zoom, bearing and pitch). Previously it moved only the camera's centre and zoom.
- **Clear filters** now also clears the search box.
- **Virtual tour**: the camera is aimed so the selected marker lands in the clear area above the information card, and the card shows the short account for each source. The marker is highlighted for the first time (see below).
- Interface and documentation text refined for a consistent, natural style: no em dashes, British spelling, plainer wording, and an About panel that describes what the application actually does.
- The loading screen's "Digital Atlas · Indian Subcontinent" line is centred (letter-spacing no longer pulls it off-centre).

### Fixed
- **Marker hover and the selected-marker highlight never worked.** MapLibre silently drops non-numeric feature ids (`src-0001`), so there was nothing to attach the state to (and every hover logged an error). Ids are now promoted from the `id` property.
- The explorer list silently stopped at 120 of 245 sources.
- A chosen period no longer shows every undated source regardless of the period.
- The timeline handles swapped values when crossed; they now stop at each other.
- Clearing filters left a typed search active.
- A pending search could re-apply itself after Reset.
- "Nearby sources" listed sources at the same spot as "0 km away"; those now live in the location tree.
- A `data-id` built from a nearby source's id was not escaped.

## [1.0.0] - 2026-10-19

First public release.

### Added
- Interactive clustered map of 245 archaeological sources on a free, key-less OpenFreeMap basemap, with search, resource-type and region filters, and a chronology timeline (histogram + range slider).
- Source detail panel with period, location, precision tag, the dataset's description, and nearby sources.
- Guided virtual tour in chronological order, with cinematic camera moves and a pulsing marker; day/night themes; precision-aware marker styling.
- Accessibility work toward WCAG 2.2 AA: keyboard operation, visible focus, reduced-motion support, measured contrast in both themes, 24 px minimum touch targets ([docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md)).
- Offline data pipeline (`tools/`) with a layered geocoder and **output validation** that refuses malformed ids or markup-like text ([docs/DATA.md](docs/DATA.md)).
- No cookies, no analytics; self-hosted fonts; static first-party map credit.
- Automated test suite, real-browser CSP test, CI, GitHub Pages deployment workflow, Dependabot, and an integrity check for the vendored libraries.
- Hosting configuration for header-capable hosts (`_headers`, `vercel.json`, `netlify.toml`): Content-Security-Policy, HSTS, framing protection, caching. A `<meta>` CSP is generated for GitHub Pages.

### Data
- **Derived years for 46 dual-dated records** (e.g. `Saka 491 (Corresponding to 569 AD)`) now use the Gregorian year the text states. A pre-release review found they had been computed as the *average* of the era year and the Gregorian year: off by a median of 39 years, with `Kali Era 4530 (1428 A.D.)` dated 2979. This corrects the timeline range (now up to 1878 CE) and the tour order. Displayed text is unchanged, and no other field or coordinate changed. A regression test guards it.

### Security
- Mitigated CVE-2026-85061 (MapLibre attribution XSS) by disabling MapLibre's attribution control; upgrade to MapLibre ≥ 6.4.1 is **pending**. Full status of every audit finding: [SECURITY.md](SECURITY.md).

### Known issues
- MapLibre upgrade pending (above); the temporary advisory exception expires 2026-11-20.
- The real-browser CSP test (`npm run test:browser`) had **not been run** when this release was prepared. Run it before relying on the CSP.
- 13 records have no parseable period, and 3 give only a Saka-era year ([docs/DATA.md](docs/DATA.md#time-periods)).
- No `<main>` landmark; no screen-reader testing ([docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md)).
- GitHub Pages cannot send `X-Frame-Options`/`frame-ancestors` ([docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)).
