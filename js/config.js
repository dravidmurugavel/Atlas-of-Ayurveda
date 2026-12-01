// Central configuration: color/type tables, map sources, constants.
// Editing this file is the intended way to re-theme or extend categories
// without touching logic elsewhere.

export const RESOURCE_TYPE_COLORS = {
  'Inscription':      '#9C6B2E', // bronze
  'Sculpture':        '#3C4A68', // indigo
  'Excavation Site':  '#4B5F44', // forest
  'Artifact':         '#3E8E85', // turquoise
  'Other':            '#7C7364', // stone
};

// The day palette above reads as muted/earthy against the light parchment
// basemap on purpose, but those same dark, desaturated tones nearly vanish
// against the night basemap's near-black tiles. Night mode gets a brighter,
// higher-chroma register of the same hues so markers stay legible.
export const RESOURCE_TYPE_COLORS_NIGHT = {
  'Inscription':      '#E3A75E', // warm amber
  'Sculpture':         '#8FA6D9', // periwinkle
  'Excavation Site':  '#8FC08A', // sage
  'Artifact':         '#6FD4C7', // bright teal
  'Other':            '#C9BFAF', // warm light grey
};

export function resourceTypeColors(theme) {
  return theme === 'night' ? RESOURCE_TYPE_COLORS_NIGHT : RESOURCE_TYPE_COLORS;
}

export const CLUSTER_COLOR = { day: '#7A5222', night: '#C68A44' };
export const CLUSTER_STROKE = { day: '#FBF8F1', night: '#171410' };

// Count badge on map points that hold several sources. Dark-on-light in the day theme and the reverse at
// night; text/background contrast is above 14:1 in both.
export const BADGE_COLOR = {
  day:   { bg: '#2B241C', text: '#FBF8F1', ring: '#FBF8F1' },
  night: { bg: '#EFE7D6', text: '#171410', ring: '#171410' },
};

export const GEOCODE_PRECISION_LABEL = {
  site: 'Located at a specific known site',
  pincode: 'Located at the mapped postal locality (precise, though not necessarily the exact building/plot)',
  district: 'Approximate: placed at the centre of the district; exact site unconfirmed',
  state: 'Approximate: placed at the centre of the region; exact site unconfirmed',
  'nominatim-locality': 'Located via OpenStreetMap\u2019s geocoder, matched to a specific village/town',
  'nominatim-district': 'Located via OpenStreetMap\u2019s geocoder, matched to a district/county-level area',
  'nominatim-region': 'Located via OpenStreetMap\u2019s geocoder, matched only at a broader regional level',
  unresolved: 'Location text could not be placed on the map',
};

// Free, no-API-key vector basemaps from OpenFreeMap (https://openfreemap.org).
// CARTO's raster tiles (the previous basemap here) began requiring a paid API
// key and now render an "API KEY REQUIRED" watermark over every tile with no
// key attached, see https://docs.carto.com/faqs/carto-basemaps. OpenFreeMap
// is a genuinely free, open-source, key-less alternative (MIT-licensed
// styles, OpenStreetMap data), so these are full MapLibre style URLs rather
// than a hand-built raster style object. MapLibre fetches and applies the
// style JSON itself, sources/layers, glyphs, attribution and all.
export const MAP_STYLES = {
  day: 'https://tiles.openfreemap.org/styles/positron',
  night: 'https://tiles.openfreemap.org/styles/dark',
};

export const INITIAL_VIEW = { center: [80.5, 18.5], zoom: 4.4 };

export const DATA_URL = 'data/atlas.geojson';

export const CLUSTER_RADIUS = 48;
export const CLUSTER_MAX_ZOOM = 9;
