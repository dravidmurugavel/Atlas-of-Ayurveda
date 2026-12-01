# About the data

This document describes where the atlas data comes from, **every transformation applied to it**, how to rebuild it, and its known limitations. Read it before drawing conclusions from the map or the timeline.

## Provenance

The archaeological source data (names, resource types, time periods, locations, descriptions) was compiled and is maintained by [Dravid Murugavel](https://github.com/dravidmurugavel) and is released with this repository under the [Apache License 2.0](../LICENSE). The original spreadsheet is kept in the repo as the build input:

| File | Role |
|---|---|
| `data/source/Ayurvedic_Archaeological_sources_data_sheet.xlsx` | The original compilation (5 columns, 245 rows). **Never edited by the pipeline.** |
| `data/source/Ayurvedic_Archaeological_sources_data_sheet_geocoded.xlsx` | Pipeline output, laid out for people: category, title, period, place, a story and the source statement first, then coordinates and the original columns. See [The spreadsheet](#the-spreadsheet). |
| `data/source/story_overrides.json` | Optional. Hand-written stories that replace the generated ones. See [Writing a story by hand](#writing-a-story-by-hand). |
| `data/atlas.geojson` | Pipeline output: **the only data file the website loads.** |
| `data/build_report.json` | Pipeline output: counts per precision tier, unresolved periods, duplicate names. |

Source columns: `Source Name`, `Resource Type`, `Time Period`, `Location`, `Description`.

**Attribution.** Every source carries the same statement, in every spreadsheet row and once in the dataset (`sourceStatement`): *"Source: Researched and compiled by Dravid Murugavel from published archaeological and epigraphical sources, including Indian Archaeology: A Review, South Indian Inscriptions, Epigraphia Indica, Corpus Inscriptionum Indicarum, Annual Report on Indian Epigraphy, Ancient India, and other relevant publications."* The text lives in `tools/storytelling.py` (`SOURCE_STATEMENT`) and is shown at the foot of every source on the site.

The compiler's description is never rewritten. Where it appears (in the story) it is word for word, after only the clean-ups listed below.

## Dataset at a glance

(Authoritative figures for any build are in `data/build_report.json`; these were taken from the build shipped with this release.)

| | |
|---|---|
| Records | 245 |
| Resource types | 240 Inscription · 3 Sculpture · 1 Excavation Site · 1 Artifact |
| Location precision | 74 `site` · 163 `pincode` · 4 `district` · 4 `state` · 0 unresolved |
| Records with a parseable period (timeline/tour) | 232 of 245 (13 have none) |
| Positions shared by several sources | 22 positions hold 74 sources (the largest holds 13), so 245 sources occupy 193 map points |
| Duplicate source names (kept as-is) | *Perumal Temple Inscription*, *Sirur Inscription of Bhuvanaikamalladeva*, *Inscription from Belgaum* |

The collection is overwhelmingly inscriptions. That reflects the source compilation; the atlas does not claim to be a representative sample of all Ayurveda-related archaeology.

## Output schema (`data/atlas.geojson`)

A GeoJSON `FeatureCollection` with a top-level `sourceStatement`. Each feature's top-level `id` equals `properties.id`, and its geometry is a `Point` (`[longitude, latitude]`).

| Property | Type | Meaning |
|---|---|---|
| `id` | string | Stable identifier, `src-0001` … `src-0245` (row order in the source). Must match `^[A-Za-z0-9_-]+$`; the build refuses anything else. |
| `name` | string | Source name, with repeated label prefixes and leading row numbers removed. |
| `resourceType` | string | One of `Inscription`, `Sculpture`, `Excavation Site`, `Artifact`. |
| `timePeriodDisplay` | string | The period text as given in the source, tidied (spacing only). Placeholders such as `NA` become `Not recorded`. Shown to users. |
| `timePeriodYear` | number or null | An **approximate, derived** sort key for the timeline and tour (negative = BCE). See [Time periods](#time-periods). Not shown as a date. |
| `locationDisplay` | string | The location text as given in the source. Kept for search and traceability; the site shows `place`. |
| `place` | string | The location tidied for display: consistent `Label: value` punctuation, one comma style, PIN codes written `PIN 123456`, repeated state names dropped. Every original word is kept. |
| `locationNote` | string | Where the source opens with a long descriptive sentence before the structured place, that sentence (so `place` stays concise). Often empty. |
| `region` | string | Normalised region/state used by the region filter. |
| `description` | string | The source description (after the clean-ups below). Searched, but not shown on its own: it appears word for word inside the story. |
| `storyBody` | string | What the site shows under the title, period and place it already displays: the account (the description after a short lead-in), any location details, and a note on how precisely the marker is placed. Paragraphs are separated by a blank line. |
| `geocodePrecision` | string | `site`, `pincode`, `district` or `state`. See [Locations](#locations). |
| `precisionGroupSize` | number | How many records share this record's approximate position. |

## Transformations applied to the source

1. **Reversed a systematic text corruption.** In the source spreadsheet every `uc` had been replaced by the word `thumbnail` (e.g. "Lucknow" → "Lthumbnailknow", "construction" → "constrthumbnailtion"). It affects **44 of the 245 rows**. The pipeline reverses it; the shipped data contains zero remaining instances. This is the "data-entry artifact" the app's About panel refers to.
2. **Stripped repeated field-label prefixes** such as `Resource Type:`, `Time-Period -`, `Location:`, `Description:`, and leading row numbers in the source name.
3. **Normalised resource type** into the four categories above.
4. **Tidied titles and periods** (spacing only): `( Corresponding to 569 AD)` becomes `(Corresponding to 569 AD)`, and an ALL-CAPS title becomes title case (one record). `NA` and blank periods become `Not recorded`.
5. **Tidied locations for display** into `place` (and `locationNote`), keeping every original word. The raw text stays in `locationDisplay`. A test checks that no word is lost across the whole dataset; the single deliberate deletion is the compiler's aside `No PIN (Nepal location)`.
6. **Derived `timePeriodYear`** from the free-text period (next section).
7. **Derived coordinates and a precision tier** from the free-text location (below).
8. **Wrote a story for every source** (see [Stories](#stories)).

Nothing else is changed.

## Stories

Each source gets a short story for general readers. **A script cannot responsibly rewrite a historian's one-line description into richer prose without inventing history**, so the story adds no facts. It is assembled from exactly four things already in the record:

1. **An opening** stating the category, title, period and region (for example: *"From 300-400 CE comes Phanigiri Ikshvaku Inscription, an inscription linked to Telangana, India."*).
2. **The compiler's own description**, word for word, after a short lead-in ("What does it say?", "Here is what the record tells us.", …).
3. **A labelled location line**, plus the location details where the source gave a descriptive sentence.
4. **A note on how precisely the marker is placed** (named site, locality, district centre, or only the general area).

The wording rotates deterministically between a few phrasings (by record id), so the stories read as written by a person rather than stamped from one template, and rebuilding never reshuffles them. Undated records and records with no description are handled in plain words ("whose date has not been recorded", "The source gives no description of its contents").

The website shows the account and the placement note (`storyBody`) beneath the facts it already displays. The spreadsheet holds the full story.

### Writing a story by hand

For a richer story on any record, add an entry to `data/source/story_overrides.json` and rebuild:

```json
{
  "src-0001": {
    "story": "The full story, as it should appear in the spreadsheet.\n\nSecond paragraph.",
    "storyBody": "What the site shows under the title.\n\nSecond paragraph."
  }
}
```

`storyBody` is optional (it defaults to `story`). An override replaces the generated text for that id only; every other record is untouched (a test checks this). Overrides go through the same validation, so a stray em dash or markup fails the build.

## The spreadsheet

`…_geocoded.xlsx` is laid out for people first. A warm header marks the reader-facing columns and a grey one the technical ones:

| Group | Columns |
|---|---|
| Reader-facing | `ID`, `Category`, `Title`, `Period`, `Place`, `Location Details`, `Story`, `Source Statement` |
| Original source (unchanged) | `Source Name`, `Resource Type`, `Time Period`, `Location`, `Description` |
| Geocoding | `Latitude`, `Longitude`, `Geocode Precision`, `Geocode Notes`, `Sources Sharing This Approximate Location` |

Tests confirm that all 245 rows have a category, title, period, place and story; that every row carries the identical source statement; that each story contains its own title and period; that the spreadsheet and the website data agree; and that the original columns are preserved exactly.

## Time periods

The `Time Period` column is free text ("10th century AD", "300–400 CE", "Saka 1058", "11th regnal year of …"). `timePeriodYear` is a best-effort number used only to order and filter records:

- A single year is used as is; a range (`1181-1218`) takes its midpoint; a century (`10th century`) takes its midpoint (950); BCE values are negative.
- **Dual-dated entries** state one date in two calendars, e.g. `Saka 491 (Corresponding to 569 AD)` or `Kali Era 4530 (1428 A.D.)`. The **stated Gregorian year is used** (569, 1428). *Fixed in 1.0.0:* an earlier version averaged the two numbers, which put 46 records off by a median of 39 years (and one, the Kali Era entry, in the year 2979). A regression test now guards this.

**Known limitations** (the displayed text is always the original):

- **13 records have no usable year and sort last** in the tour and are excluded by the timeline: `NA` (5), regnal-year-only dates, the "Vishnukundin period", and a few strings the parser does not handle (`100to50 BCE`, `10th and 11th centuries AD`, `4th and 5th centuries AD`).
- **Three records give only a Saka-era year** with no Gregorian equivalent (`SAKA 1389`, `SAKA 1415`, `Saka 1058`) and are treated as if the number were a CE year, so they sort roughly 78 years too early. Converting them would be straightforward but is a scholarly judgement that has not been made for the user.
- Century and range midpoints are approximations, not dates.

## Locations

The `Location` column has no coordinates. Each record is placed by the first matching tier:

| Tier | Meaning | Reliability |
|---|---|---|
| `site` | Matched a curated list of named archaeological sites, or a manually researched position (including sites outside India) | Best: the specific place |
| `pincode` | The text contains a 6-digit PIN code, matched to a post-office coordinate from the India Post directory | Locality level. Roughly the right village/town, not the findspot |
| `district` | A named district, matched to the centroid of that district's post offices | District level |
| `state` | A state/province/country centroid, spread with a small deterministic offset so records do not stack | Region only. The marker's position carries almost no information beyond the region |

The tier is displayed on each record and drives the marker's visual weight. Markers are never presented as exact.

## Rebuilding the data

Requires Python 3.12 and the packages in `tools/requirements.txt` (the versions below are the ones the shipped data was verified with).

```bash
python3 -m venv .venv && source .venv/bin/activate     # optional
pip install -r tools/requirements.txt
python3 tools/build_atlas_data.py                       # run from the repository root
```

This reads `data/source/…sheet.xlsx` and `tools/geo/india_post_offices.csv`, and writes `data/atlas.geojson`, `data/build_report.json` and the geocoded spreadsheet. **The build validates its own output** and refuses to write if an id is malformed or duplicated, if any text field contains markup-like content (`<tag`, `javascript:`, `onerror=`, `&#`), or if generated text (`place`, `locationNote`, `storyBody`) contains an em dash, so a bad row fails loudly instead of reaching the page.

The build is deterministic: rebuilding the unchanged source reproduces `atlas.geojson` and `build_report.json` byte-for-byte (verified from a fresh clone when this release was prepared). The geocoded `.xlsx` is regenerated with fresh file metadata, so git will list it as modified after *every* rebuild even though its cell contents are identical. Commit it only when the data actually changed.

After a rebuild, run `npm test` (ids, markup, coordinates, period parsing, stories) and `npm run test:pipeline` (the Python tests: location tidying, story construction, the spreadsheet's columns and the source statement on every row, and consistency between the spreadsheet and the website data).

### Adding or correcting a record

1. Edit the original spreadsheet in `data/source/` (add a row, or fix a cell).
2. Rebuild as above and check the diff in `data/atlas.geojson`.
3. Run `npm test` and `npm run test:pipeline`, then commit the spreadsheet and the regenerated outputs together.

To suggest a correction without editing the spreadsheet, open an issue with the **Data correction** template.

### Optional: improving individual locations with Nominatim

`tools/geocode_with_nominatim.py` can look up district- and state-level records against OpenStreetMap's Nominatim to find a more specific position. It respects Nominatim's usage policy (one request per second, a cache so nothing is looked up twice) and **requires you to set `USER_AGENT` to your own contact details** before it will run. It writes `…_geocoded_v2.xlsx`; on the next build, rows it upgraded (tagged `nominatim-*`) override the district/state position and carry that tier instead. The shipped data does not use it: all 245 records resolve through the tiers above.

## Reference data used by the pipeline

`tools/geo/india_post_offices.csv` (157,127 rows: pincode, office, district, state, latitude, longitude) is derived from India Post's post-office directory. It is used only at build time and is never deployed. Its provenance and licence notes are in [`tools/geo/README.md`](../tools/geo/README.md).
