# Geocoding reference data

`india_post_offices.csv` (157,127 rows; columns `Pincode, OfficeName, District, StateName, Latitude, Longitude`) is the reference table `tools/build_atlas_data.py` uses to turn a PIN code or district name into coordinates. It is **build-time only**: it is never deployed and the website never reads it.

## Provenance, and an open question

The file is derived from **India Post's post-office directory** (the nationwide PIN-code directory that the Government of India publishes as open data). **Two things were not recorded when the file was added to this project: the exact download location, and the licence terms of this particular copy.** Datasets of this kind are usually published under India's *Government Open Data License (GODL-India)*, which generally allows redistribution with attribution, but **that has not been verified for this copy**.

Before relying on this repository being redistributable, the maintainer should:

1. Re-download the directory from the official source (<https://data.gov.in>, search "All India Pincode Directory"), confirm its licence, and either replace this file or note the confirmed licence here and in `NOTICE`.
2. If the licence turns out not to permit redistribution, delete this file from the repository. Nothing at runtime depends on it; only `python3 tools/build_atlas_data.py` needs it, and the shipped `data/atlas.geojson` is already built.

## Format required by the build

A UTF-8 CSV with the header `Pincode,OfficeName,District,StateName,Latitude,Longitude`, one row per post office, decimal-degree coordinates. Rows with missing or zero coordinates are ignored by the build.
