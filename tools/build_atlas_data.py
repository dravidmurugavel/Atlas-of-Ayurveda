"""
Build-time data pipeline for the Atlas of Archaeological Sources for Ayurveda.

Excel (source of truth) -> clean -> normalize -> approximate-geocode -> GeoJSON

This runs ONCE, offline, at build time. The browser app never parses Excel or
calls a geocoding service at runtime, it just loads the GeoJSON this script
produces. Re-run this script whenever the source spreadsheet changes.

Usage:
    python3 build_atlas_data.py
"""

import json
import re
import statistics
import unicodedata
from pathlib import Path

import pandas as pd

from storytelling import (SOURCE_STATEMENT, build_story, clean_place, split_place,
                          tidy_period, tidy_text, tidy_title)

SRC_XLSX = "data/source/Ayurvedic_Archaeological_sources_data_sheet.xlsx"
OUT_GEOJSON = "data/atlas.geojson"
OUT_REPORT = "data/build_report.json"
OUT_XLSX = "data/source/Ayurvedic_Archaeological_sources_data_sheet_geocoded.xlsx"
STORY_OVERRIDES = "data/source/story_overrides.json"   # optional: hand-written stories, see docs/DATA.md

POST_OFFICE_CSV = "tools/geo/india_post_offices.csv"  # pincode -> office/district/state/lat/lon
                                                        # India Post's post-office directory
                                                        # (157K individual offices, ~19K distinct
                                                        # pincodes). Provenance and licence notes:
                                                        # tools/geo/README.md and NOTICE.

# ---------------------------------------------------------------------------
# 1. Geocoding tiers, most to least precise:
#      site       a curated list of ~60 specific named archaeological sites
#      pincode    the Location text contains a 6-digit Indian PIN code that
#                 matches an open pincode->coordinate dataset (locality level)
#      district   the Location text names a district that matches a district
#                 centroid computed by averaging all known pincodes in it
#      state      state/province/country centroid (the last-resort tier)
#      unresolved no geometry
#
#    NOTE ON ACCURACY: the Location field is free text (village/mandal/
#    district/state, inconsistently formatted, no coordinates in the source).
#    The pincode and district tiers are derived from the India Post post-office
#    directory in tools/geo/ (see tools/geo/README.md for provenance). District
#    centroids are the average of that district's known pincode coordinates,
#    so they're a real geographic center, not a guess. True village-level
#    precision for every record would still need a paid geocoding API pass
#    or manual gazetteer verification, some records will still land at
#    district or state level, and that's tagged honestly via `geocodePrecision`.
# ---------------------------------------------------------------------------

# Curated specific sites (checked first, most precise)
SITE_COORDS = {
    "phanigiri": (17.2167, 79.5167),
    "nandaluru": (14.1167, 79.2667),
    "nagarjuna konda": (16.5333, 79.2333),
    "nagarjunakonda": (16.5333, 79.2333),
    "nagarjuna sagar": (16.5667, 79.3167),
    "kaluvacheru": (16.0, 79.9),
    "khazana building": (17.3833, 78.4011),
    "golconda": (17.3833, 78.4011),
    "pitalkhora": (20.4667, 75.5667),
    "kuda cave": (18.2333, 73.0833),
    "nasic": (19.9975, 73.7898),
    "nashik": (19.9975, 73.7898),
    "lucknow": (26.8467, 80.9462),
    "ganesagumpha": (20.2647, 85.7794),
    "udayagiri and khandagiri": (20.2647, 85.7794),
    "dhauli": (20.1889, 85.8386),
    "sirohi": (24.8850, 72.8600),
    "sundha hill": (24.9333, 72.4667),
    "jaswantpura": (24.9333, 72.4667),
    "dabok": (24.6864, 73.8567),
    "udaipur": (24.5854, 73.7125),
    "girnar": (21.5222, 70.4708),
    "junagadh": (21.5222, 70.4833),
    "lakshmeshwar": (15.1300, 75.4700),
    "gajendragad": (15.7833, 75.9333),
    "sirsi": (14.6197, 74.8354),
    "desani": (13.2833, 76.2833),
    "mosale": (12.9167, 76.2167),
    "sravanabelagola": (12.8544, 76.4834),
    "harihara": (14.5167, 75.8),
    "devarabelakere": (14.5167, 75.8),
    "maleyuru": (11.9333, 76.9333),
    "chamarajnagar": (11.9236, 76.9391),
    "belgami": (14.1667, 75.3333),
    "belligavi": (14.1667, 75.3333),
    "shikaripura": (14.3167, 75.5167),
    "somalapuram": (15.2667, 76.3833),
    "hospet": (15.2667, 76.3833),
    "bellary": (15.1394, 76.9214),
    "srirangam": (10.8636, 78.6947),
    "tiruchirappalli": (10.7905, 78.7047),
    "trichy": (10.7905, 78.7047),
    "keerakalur": (10.5333, 79.4333),
    "thiruthuraipoondi": (10.5333, 79.6333),
    "tiruvarur": (10.7661, 79.6347),
    "kovil devarayan pettai": (10.7833, 79.1333),
    "thanjavur": (10.7870, 79.1378),
    "papanasam": (10.9167, 79.2667),
    "mihintale": (8.3597, 80.5083),
    "anuradhapura": (8.3114, 80.4037),
    "kolhapur": (16.7050, 74.2433),
    "chandikawadi": (19.8762, 75.3433),
    "aurangabad": (19.8762, 75.3433),
    "pathardi phata": (19.9975, 73.7898),
    "mohenjodaro": (27.3294, 68.1381),
    "mohenjo-daro": (27.3294, 68.1381),
    "dehradun": (30.3165, 78.0322),
    "khalsi": (30.3165, 78.0322),
    "mardan": (34.1989, 72.0403),
    "shahbaz garhi": (34.2214, 72.1367),

    # Manually researched, these sites are outside India (Bangladesh,
    # Cambodia, Myanmar, Nepal, Pakistan, Sri Lanka), so they're outside the
    # India Post pincode dataset's coverage entirely and needed individual
    # verification. Each was checked against a specific source this round,
    # not guessed:
    "gunaighar": (23.43, 90.97),          # Debidwar area, Comilla, Bangladesh, approximate,
                                            # placed from "~18 miles NW of Comilla town"; no more
                                            # precise village-level source found
    "ba phnum": (11.233, 105.367),        # Ba Phnum district, Prey Veng, Cambodia (Wikipedia)
    "kdei doung": (11.233, 105.367),      # same, the village named in that record's own text
    "sambor prei kuk": (12.867, 105.037), # Kampong Thom, Cambodia. UNESCO site, multiple sources agree
    "paschimbhag": (24.47, 91.85),        # Rajnagar/Moulvibazar, Bangladesh, approximate, district center
    "ta prohm": (13.435, 103.889),        # Angkor Archaeological Park, Siem Reap, Cambodia
    "takshashila": (33.7463, 72.7854),    # Taxila, Pakistan
    "gal vihara": (7.9506, 81.0021),      # Polonnaruwa, Sri Lanka
    "thonigala": (8.80, 80.55),           # near Vavuniya, Sri Lanka, approximate (source describes
                                            # "~9.5km from Vavuniya on the Horowpathana road")
    "jaugada": (19.55, 84.833),           # Ganjam district, Odisha, India, verified 19°33'N 84°50'E
    "bungmati": (27.629, 85.304),         # Lalitpur district, Nepal (Wikipedia)
    "deopatan": (27.7106, 85.3487),       # Pashupatinath area, Kathmandu, Nepal
    "banepa": (27.6294, 85.5218),         # Kavrepalanchok district, Nepal
    "bago": (17.333, 96.464),             # Kalyani Ordination Hall, Bago, Myanmar, covers both
                                            # Kalyani Inscription records (obverse/reverse face)
    "mrohaung": (20.6144, 93.1978),        # Mrauk U (old name Mrohaung), Rakhine State, Myanmar
}

# State / province / country centroids (fallback when no specific site matches)
REGION_COORDS = {
    # India
    "andhra pradesh": (15.9129, 79.7400),
    "telangana": (18.1124, 79.0193),
    "tamil nadu": (11.1271, 78.6569),
    "karnataka": (15.3173, 75.7139),
    "maharashtra": (19.7515, 75.7139),
    "odisha": (20.9517, 85.0985),
    "rajasthan": (27.0238, 74.2179),
    "uttar pradesh": (26.8467, 80.9462),
    "gujarat": (22.2587, 71.1924),
    "bihar": (25.0961, 85.3131),
    "madhya pradesh": (22.9734, 78.6569),
    "kerala": (10.8505, 76.2711),
    "chhattisgarh": (21.2787, 81.8661),
    "west bengal": (22.9868, 87.8550),
    "punjab": (31.1471, 75.3412),
    "haryana": (29.0588, 76.0856),
    # Sri Lanka
    "north central province": (8.3333, 80.5000),
    # Cambodia
    "siem reap province": (13.3556, 103.8590),
    # Nepal
    "bagmati province": (27.7172, 85.3240),
    # Myanmar
    "burma": (21.9162, 95.9560),
    "myanmar": (21.9162, 95.9560),
    "jammu and kashmir": (33.7782, 76.5762),
    "jammu & kashmir": (33.7782, 76.5762),
    "uttarakhand": (30.0668, 79.0193),
    "tripura": (23.9408, 91.9882),
    # Bangladesh
    "chittagong division": (22.9, 91.4),
    "sylhet": (24.8949, 91.8687),
    # Cambodia provinces
    "prey veng province": (11.3667, 105.3167),
    "prey veng": (11.3667, 105.3167),
    "kampong thom province": (12.7111, 104.8887),
    "kampong thom": (12.7111, 104.8887),
    "preah sihanouk province": (10.6167, 103.5167),
    "preah sihanouk": (10.6167, 103.5167),
    "phnom penh": (11.5564, 104.9282),
    # Pakistan
    "khyber pakhtunkhwa": (34.9526, 72.3311),
    "sindh": (25.8943, 68.5247),
}

STATE_DISPLAY = {
    "andhra pradesh": "Andhra Pradesh, India", "telangana": "Telangana, India",
    "tamil nadu": "Tamil Nadu, India", "karnataka": "Karnataka, India",
    "maharashtra": "Maharashtra, India", "odisha": "Odisha, India",
    "rajasthan": "Rajasthan, India", "uttar pradesh": "Uttar Pradesh, India",
    "gujarat": "Gujarat, India", "bihar": "Bihar, India",
    "madhya pradesh": "Madhya Pradesh, India", "kerala": "Kerala, India",
    "chhattisgarh": "Chhattisgarh, India", "west bengal": "West Bengal, India",
    "punjab": "Punjab, India", "haryana": "Haryana, India",
    "north central province": "North Central Province, Sri Lanka",
    "siem reap province": "Siem Reap Province, Cambodia",
    "bagmati province": "Bagmati Province, Nepal",
    "burma": "Myanmar (Burma)", "myanmar": "Myanmar (Burma)",
    "jammu and kashmir": "Jammu & Kashmir, India", "jammu & kashmir": "Jammu & Kashmir, India",
    "uttarakhand": "Uttarakhand, India", "tripura": "Tripura, India",
    "chittagong division": "Chittagong Division, Bangladesh", "sylhet": "Sylhet, Bangladesh",
    "prey veng province": "Prey Veng Province, Cambodia",
    "prey veng": "Prey Veng Province, Cambodia",
    "kampong thom province": "Kampong Thom Province, Cambodia",
    "kampong thom": "Kampong Thom Province, Cambodia",
    "preah sihanouk province": "Preah Sihanouk Province, Cambodia",
    "preah sihanouk": "Preah Sihanouk Province, Cambodia",
    "phnom penh": "Phnom Penh, Cambodia",
    "khyber pakhtunkhwa": "Khyber Pakhtunkhwa, Pakistan", "sindh": "Sindh, Pakistan",
}

# Normalize state-name spelling variants onto the canonical keys above
STATE_ALIASES = {
    "andhrapradesh": "andhra pradesh", "andhra pradesh": "andhra pradesh",
    "andhra pradesh.": "andhra pradesh",
    "tamilnadu": "tamil nadu", "tamil nadu": "tamil nadu", "tamil nādu": "tamil nadu",
    "maharastra": "maharashtra", "maharashtra": "maharashtra",
    "telangana state": "telangana", "telangana": "telangana",
    "andra pradesh": "andhra pradesh",
}


def load_pincode_datasets():
    """Loads India Post's own post-office directory (pincode, office name,
    district, state, lat/lon per office) and builds two lookups from it:
    pincode -> (lat, lon), and district -> centroid (median of that
    district's known DISTINCT office coordinates, see the dedup note below
    for why not a straight mean of every office)."""
    import csv

    pin_points = {}       # pincode -> [(lat, lon), ...] (a pincode can have multiple offices)
    district_points = {}  # district name (lower) -> [(lat, lon), ...]
    district_states = {}  # district name (lower) -> {state names}

    # This dataset has a real data-quality issue of its own: ~2.8% of rows
    # (4,462 of 157,126) have clearly corrupted coordinates, a garbled
    # degree/minute conversion producing nonsensical repeated values (e.g.
    # several Budgam, Kashmir pincodes all showing "129.6, 72.36" instead of
    # their real ~34°N 74-75°E position). Confirmed this silently placed one
    # real record's marker outside India entirely before this filter caught
    # it. Reject anything outside a generous India + immediate-neighbors
    # bounding box before it can pollute any median/centroid computation.
    VALID_LAT = (5.0, 38.0)
    VALID_LON = (67.0, 99.0)

    with open(POST_OFFICE_CSV, encoding="utf-8") as f:
        for row in csv.DictReader(f):
            try:
                lat, lon = float(row["Latitude"]), float(row["Longitude"])
            except (KeyError, ValueError):
                continue
            if not (VALID_LAT[0] <= lat <= VALID_LAT[1] and VALID_LON[0] <= lon <= VALID_LON[1]):
                continue
            pin = row.get("Pincode", "").strip()
            dist = row.get("District", "").strip()
            state = row.get("StateName", "").strip()

            if pin:
                pin_points.setdefault(pin, []).append((lat, lon))
            if dist:
                key = dist.lower()
                district_points.setdefault(key, []).append((lat, lon))
                if state:
                    district_states.setdefault(key, set()).add(state)

    # Multiple post offices can share one pincode; a pincode's representative
    # point is the median of its (deduplicated) office coordinates, same
    # outlier-robust logic as the district centroids below, for the same reason.
    pin_latlon = {
        pin: (statistics.median(p[0] for p in set(pts)), statistics.median(p[1] for p in set(pts)))
        for pin, pts in pin_points.items()
    }

    # A handful of district names exist in more than one, often distant,
    # state (e.g. "Aurangabad" is both in Bihar and Maharashtra, "Bilaspur"
    # in Chhattisgarh and Himachal Pradesh). Averaging those together would
    # produce a meaningless point between two unrelated regions. Exclude them
    # from the district-level lookup entirely, safer to fall back to the
    # (still-approximate-but-honest) state centroid than to confidently guess
    # the wrong place.
    ambiguous_names = {name for name, states in district_states.items() if len(states) > 1}

    # Distinct real postal localities should have naturally varying
    # coordinates, so a coordinate repeated across many different offices
    # within one district is treated as suspect and deduplicated to a single
    # vote before computing the median, this is what fixed a real bug found
    # in an earlier, lower-quality dataset (see docs/DATA.md);
    # kept here defensively even though this richer per-office dataset
    # doesn't show the same contamination pattern.
    district_centroid = {
        name: (
            statistics.median(p[0] for p in set(pts)),
            statistics.median(p[1] for p in set(pts)),
        )
        for name, pts in district_points.items()
        if name not in ambiguous_names
    }
    return pin_latlon, district_centroid


PIN_RE = re.compile(r"\b(\d{6})\b")
DISTRICT_AFTER_RE = re.compile(r"Distr?ict\s*[:\-]?\s*([A-Za-z&.' ]+)", re.IGNORECASE)
DISTRICT_BEFORE_RE = re.compile(r"([A-Za-z'.]+(?:\s+[A-Za-z'.]+){0,2})\s+Distr?ict\b", re.IGNORECASE)


def find_pincode(text: str, pin_latlon: dict):
    m = PIN_RE.search(text)
    if m and m.group(1) in pin_latlon:
        return pin_latlon[m.group(1)]
    return None


DISTRICT_ALIASES = {
    "nellore": "spsr nellore",
}


def find_district(text: str, district_centroid: dict):
    normalized = text.replace("\u2013", "-").replace("\u2014", "-")

    def resolve(name):
        if name in district_centroid:
            return name, district_centroid[name]
        alias = DISTRICT_ALIASES.get(name)
        if alias and alias in district_centroid:
            return alias, district_centroid[alias]
        return None, None

    m = DISTRICT_AFTER_RE.search(normalized)
    if m:
        cut = re.split(r"[,.\d]|\s+State\b", m.group(1), maxsplit=1)[0].strip().lower()
        found, coords = resolve(cut)
        if found:
            return found, coords
    m = DISTRICT_BEFORE_RE.search(normalized)
    if m:
        words = m.group(1).strip().lower().split()
        for i in range(len(words)):
            sub = " ".join(words[i:])
            found, coords = resolve(sub)
            if found:
                return found, coords
    return None, None


def fix_corruption(text: str) -> str:
    """The source document has a systematic corruption where the substring
    'uc' was replaced with 'thumbnail' (e.g. 'construction' -> 'constrthumbnailtion',
    'Lucknow' -> 'Lthumbnailknow'). Reverse it."""
    if not isinstance(text, str):
        return text
    text = text.replace("thumbnail", "uc").replace("Thumbnail", "Uc")
    return text


def clean_text(text: str) -> str:
    text = fix_corruption(str(text))
    text = unicodedata.normalize("NFC", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text


def strip_prefix(text: str, prefixes) -> str:
    t = text
    for p in prefixes:
        pattern = re.compile(r"^\s*" + re.escape(p) + r"\s*[:\-]?\s*", re.IGNORECASE)
        t = pattern.sub("", t)
    return t.strip()


def clean_source_name(raw: str) -> str:
    t = clean_text(raw)
    t = re.sub(r"^\d+\.\s*", "", t)  # drop leading "12. "
    return t


RESOURCE_TYPE_MAP = {
    "inscription": "Inscription",
    "sculpture": "Sculpture",
    "excavation site": "Excavation Site",
    "artifact": "Artifact",
}


def clean_resource_type(raw: str) -> str:
    t = clean_text(raw)
    t = strip_prefix(t, ["Resource Type"])
    t = t.replace(",", " ").lower()
    for key, label in RESOURCE_TYPE_MAP.items():
        if key in t:
            return label
    return "Other"


def clean_time_period(raw: str):
    t = clean_text(raw)
    t = strip_prefix(t, ["Time-Period", "Time Period"])
    t = t.strip(" -")
    if not t or t.upper() == "NA":
        return t or "Unknown", None
    return t, extract_year(t)


CENTURY_RE = re.compile(r"(\d{1,2})(?:st|nd|rd|th)\s+century", re.IGNORECASE)
YEAR_RE = re.compile(r"\b(\d{3,4})\b")
ERA_BCE = re.compile(r"\bB\.?\s*C\.?\s*E?\.?\b", re.IGNORECASE)


# Dual-dated entries state one date in two calendars, e.g. "Saka 491 (Corresponding to 569 AD)" or
# "Kali Era 4530 (1428 A.D.)". The generic path below averages every 3-4 digit number it finds, which
# for these produces a year that is neither date (530, and 2979 -- a date in the future). When the
# text spells out a Gregorian (AD/CE) equivalent after "(" / "=" / "corresponding to", that stated year
# is the one to use. BCE strings never match (the AD/CE marker needs a word boundary before it).
GREGORIAN_TAIL_RE = re.compile(r"(?:\(|=|corresponding(?:\s+to)?)(.*)$", re.IGNORECASE)
GREGORIAN_MARK_RE = re.compile(r"\bA\.?\s?D\b|\bC\.?\s?E\b", re.IGNORECASE)


def extract_year(t: str):
    """Best-effort extraction of an approximate sortable year (negative = BCE)."""
    tail = GREGORIAN_TAIL_RE.search(t)
    if tail and GREGORIAN_MARK_RE.search(tail.group(1)):
        stated = [int(y) for y in YEAR_RE.findall(tail.group(1))]
        if stated:
            return sum(stated) / len(stated)  # a range like "(1119-1120 A.D.)" still takes its midpoint
    is_bce = bool(ERA_BCE.search(t))
    m = CENTURY_RE.search(t)
    if m:
        century = int(m.group(1))
        year = century * 100 - 50  # midpoint of the century
        return -year if is_bce else year
    years = [int(y) for y in YEAR_RE.findall(t)]
    if years:
        year = sum(years) / len(years)  # midpoint if a range like "1181-1218"
        return -year if is_bce else year
    return None


def clean_description(raw: str) -> str:
    t = clean_text(raw)
    t = strip_prefix(t, ["Description"])
    return t


def find_region(lower: str):
    for alias, canonical in STATE_ALIASES.items():
        if alias in lower:
            return canonical
    for canonical in REGION_COORDS:
        if canonical in lower:
            return canonical
    return None


def parse_location(raw: str, pin_latlon: dict, district_centroid: dict):
    t = clean_text(raw)
    t = strip_prefix(t, ["Location"])
    t = strip_prefix(t, ["Location"])  # some rows double-prefix "Location: Location:"
    display = t

    lower = t.lower()
    canonical_region = find_region(lower)
    region_display = STATE_DISPLAY.get(canonical_region) if canonical_region else None

    # 1. Try a specific known site (most precise coordinates), but still keep
    #    the region label for filtering even when precision is "site".
    for key, coords in SITE_COORDS.items():
        if key in lower:
            return {
                "displayLocation": display,
                "lat": coords[0], "lon": coords[1],
                "geocodePrecision": "site",
                "region": region_display,
            }

    # 2. Try a 6-digit Indian PIN code embedded in the text, matched against
    #    an open pincode->coordinate dataset (locality-level precision).
    pin_coords = find_pincode(t, pin_latlon)
    if pin_coords:
        return {
            "displayLocation": display,
            "lat": pin_coords[0], "lon": pin_coords[1],
            "geocodePrecision": "pincode",
            "region": region_display,
        }

    # 3. Try matching a named district against a district centroid computed
    #    from that same open pincode dataset (average of its known pincodes,
    #    a real geographic center, not a guess).
    _, dist_coords = find_district(t, district_centroid)
    if dist_coords:
        return {
            "displayLocation": display,
            "lat": dist_coords[0], "lon": dist_coords[1],
            "geocodePrecision": "district",
            "region": region_display,
        }

    # 4. Fall back to the state/province/country centroid
    if canonical_region:
        coords = REGION_COORDS[canonical_region]
        return {
            "displayLocation": display,
            "lat": coords[0], "lon": coords[1],
            "geocodePrecision": "state",
            "region": region_display,
        }

    # 5. Unresolved
    return {
        "displayLocation": display,
        "lat": None, "lon": None,
        "geocodePrecision": "unresolved",
        "region": None,
    }


def jitter(lat, lon, index, precision):
    """Deterministically spread points that share an approximate centroid so
    they don't render as a single stacked marker. Skipped for site/pincode
    precision, where the point is already meaningfully specific."""
    if precision not in ("state", "district") or lat is None:
        return lat, lon
    import math
    angle = (index * 137.508) % 360  # golden-angle spiral, evenly distributed
    radius = (0.35 if precision == "state" else 0.06) + (index % 7) * (0.05 if precision == "state" else 0.008)
    dlat = radius * math.cos(math.radians(angle))
    dlon = radius * math.sin(math.radians(angle))
    return round(lat + dlat, 5), round(lon + dlon, 5)


NOMINATIM_OVERRIDE_XLSX = "data/source/Ayurvedic_Archaeological_sources_data_sheet_geocoded_v2.xlsx"


def load_nominatim_overrides():
    """If tools/geocode_with_nominatim.py has been run (see that file's docstring),
    its output sits at NOMINATIM_OVERRIDE_XLSX. Pick up any upgraded rows , 
    identified by a 'nominatim-*' precision tag, keyed by row position (both
    files preserve the original spreadsheet's row order)."""
    path = Path(NOMINATIM_OVERRIDE_XLSX)
    if not path.exists():
        return {}
    odf = pd.read_excel(path, sheet_name="Table 1")
    overrides = {}
    for i, row in odf.iterrows():
        precision = str(row.get("Geocode Precision", ""))
        if precision.startswith("nominatim"):
            overrides[i] = {
                "lat": row["Latitude"], "lon": row["Longitude"],
                "precision": precision, "notes": row.get("Geocode Notes", ""),
            }
    return overrides


# --- Output validation ------------------------------------------------------
# The front end writes record ids and text into the page as HTML (always through
# escapeHtml(), but defence in depth is cheap): fail the BUILD rather than ship a
# record the browser would have to treat as hostile. See SECURITY.md (SEC-05).
_ID_RE = re.compile(r"^[A-Za-z0-9_-]+$")
_MARKUP_RE = re.compile(r"<[A-Za-z/!]|javascript:|\bon[a-z]+\s*=|&#", re.IGNORECASE)


_GENERATED_TEXT_FIELDS = {"place", "locationNote", "storyBody"}


def validate_features(features):
    problems = []
    seen = set()
    for f in features:
        rid = f.get("id")
        if not isinstance(rid, str) or not _ID_RE.fullmatch(rid):
            problems.append(f"bad id {rid!r}: must match {_ID_RE.pattern}")
        elif rid in seen:
            problems.append(f"duplicate id {rid!r}")
        seen.add(rid)
        for key, value in f.get("properties", {}).items():
            if isinstance(value, str) and _MARKUP_RE.search(value):
                problems.append(f"{rid}: field {key!r} contains markup-like text: {value[:60]!r}")
            if key in _GENERATED_TEXT_FIELDS and isinstance(value, str) and "\u2014" in value:
                problems.append(f"{rid}: field {key!r} contains an em dash (house style: use commas, colons or full stops)")
    if problems:
        raise SystemExit("Refusing to write atlas.geojson, validation failed:\n  " + "\n  ".join(problems))


def main():
    df = pd.read_excel(SRC_XLSX, sheet_name="Table 1")
    df = df[["Source Name", "Resource Type", "Time Period", "Location", "Description"]]

    pin_latlon, district_centroid = load_pincode_datasets()
    nominatim_overrides = load_nominatim_overrides()
    if nominatim_overrides:
        print(f"Found {len(nominatim_overrides)} Nominatim-upgraded rows, applying them.")

    story_overrides = {}
    if Path(STORY_OVERRIDES).exists():
        story_overrides = json.loads(Path(STORY_OVERRIDES).read_text(encoding="utf-8"))
        print(f"Found {len(story_overrides)} hand-written story override(s).")

    features = []
    report = {"total": 0, "geocode_site": 0, "geocode_pincode": 0, "geocode_district": 0,
              "geocode_state": 0, "geocode_unresolved": 0, "time_unresolved": 0, "duplicate_names": []}

    seen_names = {}
    coord_index = {}  # dedup/jitter key -> running count, keyed by rounded (lat,lon)

    output_rows = []  # for the geocoded Excel export
    parsed_rows = []  # first pass: everything except the group-size-dependent fields

    for i, row in df.iterrows():
        name = clean_source_name(row["Source Name"])
        resource_type = clean_resource_type(row["Resource Type"])
        time_display, time_year = clean_time_period(row["Time Period"])
        description = clean_description(row["Description"])
        loc = parse_location(row["Location"], pin_latlon, district_centroid)
        name = tidy_title(name)                      # spacing; ALL-CAPS titles to title case
        time_display = tidy_period(time_display)     # spacing; "NA" and blanks become "Not recorded"

        if i in nominatim_overrides:
            ov = nominatim_overrides[i]
            loc = {**loc, "lat": ov["lat"], "lon": ov["lon"], "geocodePrecision": ov["precision"]}
            override_notes = ov["notes"]
        else:
            override_notes = None

        precision = loc["geocodePrecision"]
        coord_key = (round(loc["lat"], 3), round(loc["lon"], 3)) if loc["lat"] is not None else None
        idx_for_jitter = coord_index.get(coord_key, 0) if coord_key else 0
        if coord_key:
            coord_index[coord_key] = idx_for_jitter + 1
        lat, lon = jitter(loc["lat"], loc["lon"], idx_for_jitter, precision)

        record_id = f"src-{i+1:04d}"
        seen_names[name] = seen_names.get(name, 0) + 1

        parsed_rows.append({
            "record_id": record_id, "name": name, "resource_type": resource_type,
            "time_display": time_display, "time_year": time_year, "description": description,
            "loc": loc, "precision": precision, "coord_key": coord_key, "lat": lat, "lon": lon,
            "raw_row": row, "override_notes": override_notes,
        })

        report["total"] += 1
        report[f"geocode_{precision}"] = report.get(f"geocode_{precision}", 0) + 1
        if time_year is None:
            report["time_unresolved"] += 1

    # Second pass: now that every record's (precision, coord_key) is known, count
    # how many records share the same approximate centroid, this is what lets
    # the app say "this is 1 of 9 sources approximated to this district" instead
    # of implying nine separately-confirmed locations that happen to be jittered
    # apart on the map.
    group_counts = {}
    for r in parsed_rows:
        if r["coord_key"] is not None and r["precision"] in ("district", "state"):
            key = (r["precision"], r["coord_key"])
            group_counts[key] = group_counts.get(key, 0) + 1

    for r in parsed_rows:
        group_size = 1
        if r["coord_key"] is not None and r["precision"] in ("district", "state"):
            group_size = group_counts[(r["precision"], r["coord_key"])]

        place, place_note = split_place(clean_place(r["loc"]["displayLocation"], r["loc"]["region"]))
        story, story_body = build_story(
            r["record_id"], r["name"], r["resource_type"], r["time_display"], r["loc"]["region"],
            place, r["description"], r["precision"], place_note)
        if r["record_id"] in story_overrides:
            ov = story_overrides[r["record_id"]]
            story = ov["story"].strip()
            story_body = ov.get("storyBody", story).strip()

        props = {
            "id": r["record_id"],
            "name": r["name"],
            "resourceType": r["resource_type"],
            "timePeriodDisplay": r["time_display"],
            "timePeriodYear": r["time_year"],
            "locationDisplay": r["loc"]["displayLocation"],
            "place": place,
            "locationNote": place_note,
            "region": r["loc"]["region"],
            "description": r["description"],
            "storyBody": story_body,   # what the site shows; the full `story` lives in the spreadsheet
            "geocodePrecision": r["precision"],
            "precisionGroupSize": group_size,
        }

        geometry = None
        if r["lat"] is not None and r["lon"] is not None:
            geometry = {"type": "Point", "coordinates": [r["lon"], r["lat"]]}

        features.append({"type": "Feature", "id": r["record_id"], "properties": props, "geometry": geometry})

        output_rows.append({
            "ID": r["record_id"],
            "Category": r["resource_type"],
            "Title": r["name"],
            "Period": r["time_display"],
            "Place": place,
            "Location Details": place_note,
            "Story": story,
            "Source Statement": SOURCE_STATEMENT,
            "Source Name": r["raw_row"]["Source Name"],
            "Resource Type": r["raw_row"]["Resource Type"],
            "Time Period": r["raw_row"]["Time Period"],
            "Location": r["raw_row"]["Location"],
            "Description": r["raw_row"]["Description"],
            "Latitude": r["lat"],
            "Longitude": r["lon"],
            "Geocode Precision": r["precision"],
            "Geocode Notes": r["override_notes"] or GEOCODE_NOTE.get(r["precision"], ""),
            "Sources Sharing This Approximate Location": group_size if group_size > 1 else "",
        })

    report["duplicate_names"] = [n for n, c in seen_names.items() if c > 1]

    validate_features(features)
    geojson = {"type": "FeatureCollection", "sourceStatement": SOURCE_STATEMENT, "features": features}

    with open(OUT_GEOJSON, "w", encoding="utf-8") as f:
        json.dump(geojson, f, ensure_ascii=False, indent=1)

    with open(OUT_REPORT, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)

    out_df = pd.DataFrame(output_rows)
    out_df.to_excel(OUT_XLSX, sheet_name="Table 1", index=False)
    format_output_workbook(OUT_XLSX)

    print(json.dumps(report, indent=2))
    print(f"\nWrote geocoded spreadsheet to {OUT_XLSX}")


def format_output_workbook(path):
    """Formatting pass: frozen bold header, readable widths, wrapped text. Columns are styled by
    NAME, not letter, so adding a column can never silently misalign the layout. The first group
    (what a reader wants: category, title, period, place, story, source) has a warm header; the
    technical and original columns have a grey one."""
    from openpyxl import load_workbook
    from openpyxl.styles import Alignment, Font, PatternFill

    reader_columns = ["ID", "Category", "Title", "Period", "Place", "Location Details", "Story", "Source Statement"]
    widths = {"ID": 10, "Category": 16, "Title": 36, "Period": 22, "Place": 48, "Location Details": 40,
              "Story": 90, "Source Statement": 70, "Source Name": 34, "Resource Type": 22, "Time Period": 20,
              "Location": 44, "Description": 60, "Latitude": 11, "Longitude": 11, "Geocode Precision": 14,
              "Geocode Notes": 46, "Sources Sharing This Approximate Location": 16}
    wrapped = {"Title", "Place", "Location Details", "Story", "Source Statement", "Source Name", "Location",
               "Description", "Geocode Notes"}

    wb = load_workbook(path)
    ws = wb["Table 1"]
    headers = [c.value for c in ws[1]]
    warm = PatternFill("solid", fgColor="6B4A22")
    grey = PatternFill("solid", fgColor="5F5F5F")
    body_font = Font(name="Arial", size=10)

    for cell, name in zip(ws[1], headers):
        cell.font = Font(name="Arial", bold=True, color="FFFFFF")
        cell.fill = warm if name in reader_columns else grey
        cell.alignment = Alignment(vertical="center", wrap_text=True)
        ws.column_dimensions[cell.column_letter].width = widths.get(name, 18)
    ws.freeze_panes = "C2"          # keep ID and Category visible while scrolling across

    for row in ws.iter_rows(min_row=2):
        for cell, name in zip(row, headers):
            cell.font = body_font
            cell.alignment = Alignment(vertical="top", wrap_text=name in wrapped)

    wb.save(path)


GEOCODE_NOTE = {
    "site": "Precise: matched a specific known archaeological site.",
    "pincode": "Precise (locality level): matched a 6-digit PIN code in the location text against an "
               "open India pincode and coordinate dataset.",
    "district": "Approximate (district level): matched a named district against a centroid computed from "
                "that district's known pincodes (a real geographic average, not a guess).",
    "state": "Approximate (state or province level): no matchable pincode or district was found in the "
             "location text, so the record is placed at the state or province centroid.",
    "unresolved": "Could not be placed: the location text did not match any known site, pincode, "
                  "district, or state or province.",
}


if __name__ == "__main__":
    main()
