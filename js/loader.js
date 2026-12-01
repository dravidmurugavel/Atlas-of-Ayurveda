import { DATA_URL } from './config.js?v=35';

/**
 * Loads the pre-built atlas.geojson. This is a static file generated offline
 * by tools/build_atlas_data.py, the browser never parses Excel or geocodes
 * at runtime.
 */
export async function loadAtlasData() {
  // No explicit cache option, let the browser use normal HTTP caching
  // (governed by real Cache-Control headers at the server, see deployment
  // docs). This file only changes when the source spreadsheet is rebuilt,
  // an infrequent manual step, so forcing a revalidation round-trip on
  // every single page load (the previous {cache:'no-cache'} did exactly
  // that) was pure wasted latency.
  const res = await fetch(DATA_URL);
  if (!res.ok) {
    throw new Error(`Failed to load atlas data (${res.status})`);
  }
  const geojson = await res.json();
  // Keep only features that resolved to coordinates for map rendering,
  // but retain the full list for search/list views that don't need geometry.
  const withGeometry = geojson.features.filter(f => f.geometry);
  const all = geojson.features.map(f => f.properties);
  return { geojson, withGeometry, all };
}
