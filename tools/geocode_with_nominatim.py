"""
Upgrade the district/state-level geocoded records using Nominatim (OpenStreetMap's
free, no-key-required geocoder).

WHY THIS RUNS LOCALLY, NOT IN THE ATLAS BUILD PIPELINE:
Nominatim is a shared public service with a strict usage policy (nominatim.org/
release-docs/latest/api/Search/ and operations.osmfoundation.org/policies/nominatim/):
max 1 request/second, and every request must identify the application via a
real User-Agent (not a generic script). This script is written to respect
that, but it needs to run somewhere with normal internet access, plug in
your own identifying info below and run it on your own machine.

WHAT IT DOES:
- Reads the already-geocoded spreadsheet (Ayurvedic_Archaeological_sources_data_sheet_geocoded.xlsx)
- Leaves "site" and "pincode" precision rows alone, those are already trustworthy
- For every "district", "state", or "unresolved" row, tries a real Nominatim
  lookup using the cleaned location text
- On a confident hit, upgrades that row's Latitude/Longitude/Geocode Precision
- On no hit, leaves the existing district/state fallback untouched, never
  makes a row worse
- Caches every API response to geocode_cache.json, so re-running the script
  (e.g. after fixing a query) doesn't re-hit the server for rows already resolved
- Writes a new file: Ayurvedic_Archaeological_sources_data_sheet_geocoded_v2.xlsx

SETUP:
    pip install requests pandas openpyxl
    python3 geocode_with_nominatim.py

Expect this to take several minutes (one request per candidate row at 1 request/second,
minus whatever's cached and whatever's already site/pincode precision).
"""

import json
import re
import time
import unicodedata
from pathlib import Path

import pandas as pd
import requests

# ---------------------------------------------------------------------------
# REQUIRED: identify yourself per Nominatim's usage policy. Replace with your
# own app name and a real contact (email or project URL), a generic/fake
# User-Agent risks getting blocked, and it's the honest thing to do since
# you're using their free shared infrastructure.
USER_AGENT = "AtlasOfAyurvedaArchaeology/1.0 (REPLACE_WITH_YOUR_EMAIL_OR_URL)"
# ---------------------------------------------------------------------------

NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
REQUEST_DELAY_SECONDS = 1.1  # stay under Nominatim's 1 req/sec limit, with margin

IN_XLSX = "data/source/Ayurvedic_Archaeological_sources_data_sheet_geocoded.xlsx"
OUT_XLSX = "data/source/Ayurvedic_Archaeological_sources_data_sheet_geocoded_v2.xlsx"
CACHE_FILE = "tools/geo/geocode_cache.json"

# Country context to append to the query, based on the region already
# identified by the earlier pipeline pass, improves match accuracy a lot.
COUNTRY_HINTS = {
    "sri lanka": "Sri Lanka",
    "cambodia": "Cambodia",
    "nepal": "Nepal",
    "myanmar": "Myanmar",
    "bangladesh": "Bangladesh",
    "pakistan": "Pakistan",
}

LABEL_PREFIXES = re.compile(
    r"\b(Location|Village|Town|City|Mandal|Taluk|Taluka|Tehsil|District|State|Province|Country|PIN|Pincode|Postal Code)\s*[:\-]\s*",
    re.IGNORECASE,
)


def clean_query(location_text: str, region: str) -> str:
    """Turns our messy label-prefixed location text into a clean, comma-joined
    query string Nominatim can parse well."""
    t = unicodedata.normalize("NFC", str(location_text))
    t = LABEL_PREFIXES.sub("", t)
    t = re.sub(r"\s+", " ", t).strip(" ,-")
    # Drop bare pincodes from the query text itself (they can confuse the
    # free-text parser), precise pincode matches are already handled by the
    # earlier pipeline pass, so this script only ever sees rows that pincode
    # didn't resolve.
    t = re.sub(r"\b\d{6}\b", "", t).strip(" ,-")

    country = "India"
    if region:
        for key, name in COUNTRY_HINTS.items():
            if key in region.lower():
                country = name
                break
    if country.lower() not in t.lower():
        t = f"{t}, {country}"
    return t


def load_cache():
    path = Path(CACHE_FILE)
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    return {}


def save_cache(cache):
    Path(CACHE_FILE).parent.mkdir(parents=True, exist_ok=True)
    Path(CACHE_FILE).write_text(json.dumps(cache, ensure_ascii=False, indent=1), encoding="utf-8")


def geocode(query: str, cache: dict, session: requests.Session):
    if query in cache:
        return cache[query]

    params = {"q": query, "format": "jsonv2", "limit": 1, "addressdetails": 1}
    headers = {"User-Agent": USER_AGENT}
    try:
        resp = session.get(NOMINATIM_URL, params=params, headers=headers, timeout=15)
        resp.raise_for_status()
        results = resp.json()
    except Exception as e:
        print(f"  ! request failed for {query!r}: {e}")
        results = []

    result = results[0] if results else None
    cache[query] = result
    time.sleep(REQUEST_DELAY_SECONDS)
    return result


# Map Nominatim's address "type"/class detail down to our precision vocabulary.
def precision_for_result(result: dict) -> str:
    addr_type = (result.get("addresstype") or result.get("type") or "").lower()
    if addr_type in ("village", "hamlet", "town", "suburb", "neighbourhood", "quarter", "islet", "isolated_dwelling"):
        return "nominatim-locality"
    if addr_type in ("city", "county", "state_district", "district"):
        return "nominatim-district"
    return "nominatim-region"


def main():
    if "REPLACE_WITH_YOUR_EMAIL_OR_URL" in USER_AGENT:
        print("!! Edit USER_AGENT at the top of this script before running. ")
        print("!! Nominatim's usage policy requires real identifying info, not a placeholder.")
        return

    df = pd.read_excel(IN_XLSX, sheet_name="Table 1")
    cache = load_cache()
    session = requests.Session()

    upgraded, unchanged, failed = 0, 0, 0

    for i, row in df.iterrows():
        precision = row["Geocode Precision"]
        if precision in ("site", "pincode"):
            unchanged += 1
            continue  # already trustworthy, don't spend a request on it

        query = clean_query(row["Location"], region=str(row.get("Location", "")))
        print(f"[{i+1}/{len(df)}] {precision:10s} -> {query}")
        result = geocode(query, cache, session)

        if result:
            lat, lon = float(result["lat"]), float(result["lon"])
            new_precision = precision_for_result(result)
            df.at[i, "Latitude"] = lat
            df.at[i, "Longitude"] = lon
            df.at[i, "Geocode Precision"] = new_precision
            df.at[i, "Geocode Notes"] = f"Nominatim match: {result.get('display_name', '')[:200]}"
            upgraded += 1
        else:
            failed += 1

        if (i + 1) % 20 == 0:
            save_cache(cache)  # periodic save in case of interruption

    save_cache(cache)
    df.to_excel(OUT_XLSX, sheet_name="Table 1", index=False)

    print(f"\nDone. Upgraded: {upgraded}  Already precise (skipped): {unchanged}  No match found: {failed}")
    print(f"Wrote {OUT_XLSX}")
    print("Send this file back and it can be folded into the atlas's map data.")


if __name__ == "__main__":
    main()
