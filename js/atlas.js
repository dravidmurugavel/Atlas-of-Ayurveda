import { MAP_STYLES, INITIAL_VIEW, CLUSTER_RADIUS, CLUSTER_MAX_ZOOM, resourceTypeColors, CLUSTER_COLOR, CLUSTER_STROKE, BADGE_COLOR } from './config.js?v=35';

let map;
let onSelectCallback = () => {};
let allFeaturesById = new Map();
let currentTheme = 'day';

function colorMatchExpr(theme) {
  const c = resourceTypeColors(theme);
  return [
    'match', ['get', 'resourceType'],
    'Inscription', c['Inscription'],
    'Sculpture', c['Sculpture'],
    'Excavation Site', c['Excavation Site'],
    'Artifact', c['Artifact'],
    c['Other'],
  ];
}

// Precision reads as a visual gradient, not a binary: site/pincode placements
// (locality-confirmed) get a tight, solid halo; district-level a medium one;
// state-level (least certain) the largest, softest, most diffuse one ("this
// general area" rather than "exactly here") visible at a glance, no need to
// open the detail panel to find out. Nominatim-derived tiers map onto the
// same gradient by their equivalent specificity.
const PRECISION_HALO_OPACITY_EXPR = [
  'match', ['get', 'geocodePrecision'],
  'site', 0.26, 'pincode', 0.26, 'nominatim-locality', 0.26,
  'district', 0.19, 'nominatim-district', 0.19,
  'state', 0.12, 'nominatim-region', 0.12,
  0.2,
];
const PRECISION_BLUR_EXPR = [
  'match', ['get', 'geocodePrecision'],
  'site', 0.55, 'pincode', 0.55, 'nominatim-locality', 0.55,
  'district', 0.7, 'nominatim-district', 0.7,
  'state', 0.88, 'nominatim-region', 0.88,
  0.6,
];
const PRECISION_HALO_RADIUS_EXPR = [
  'match', ['get', 'geocodePrecision'],
  'site', 13, 'pincode', 13, 'nominatim-locality', 13,
  'district', 17, 'nominatim-district', 17,
  'state', 22, 'nominatim-region', 22,
  15,
];
const PRECISION_HALO_RADIUS_HOVER_EXPR = [
  'match', ['get', 'geocodePrecision'],
  'site', 18, 'pincode', 18, 'nominatim-locality', 18,
  'district', 23, 'nominatim-district', 23,
  'state', 29, 'nominatim-region', 29,
  20,
];
const PRECISION_POINT_OPACITY_EXPR = [
  'match', ['get', 'geocodePrecision'],
  'site', 1, 'pincode', 1, 'nominatim-locality', 1,
  'district', 0.88, 'nominatim-district', 0.88,
  'state', 0.68, 'nominatim-region', 0.68,
  0.8,
];

let mapLoaded = false;
let pendingFeatures = null;
let markersReady = false;
// The features currently shown on the map (post filter/search), kept around
// so a theme switch, which now does a full style swap, see setTheme(),
// can re-add the same source/layers to the new style instead of losing them.
let currentDisplayedFeatures = [];
let resolveMapReady;
const mapReadyPromise = new Promise((resolve) => { resolveMapReady = resolve; });

/** Resolves once markers are actually rendered on the map, both the style/
 * tiles have loaded AND the data has been added as a source. Lets the
 * loading screen wait for genuine readiness instead of guessing with a
 * fixed timer that might dismiss before markers are actually visible. */
export function whenMapReady() {
  return mapReadyPromise;
}

export function initAtlas({ container, theme, onSelect }) {
  onSelectCallback = onSelect;
  currentTheme = theme;

  map = new maplibregl.Map({
    container,
    style: MAP_STYLES[theme] || MAP_STYLES.day,
    center: INITIAL_VIEW.center,
    zoom: INITIAL_VIEW.zoom,
    // Deliberately OFF: MapLibre 4.7.1's attribution control assigns the style/TileJSON
    // `attribution` string (supplied by a third-party origin) straight to innerHTML with
    // no sanitization, see SECURITY.md (CVE-2026-85061 / SEC-01). Attribution is rendered
    // instead as static, first-party markup (.map-attribution in index.html), which the
    // provider's required wording is copied into by hand. Re-evaluate after upgrading to
    // MapLibre >= 6.4.1.
    attributionControl: false,
  });

  map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'bottom-right');

  // MapLibre's own tile-load retries handle transient network blips
  // internally, this is just for visibility into anything unexpected
  // (a genuinely broken style/style URL, a malformed source) that would
  // otherwise fail silently with no trace anywhere.
  map.on('error', (e) => {
    console.error('Map error:', e.error || e);
  });
  map.addControl(new maplibregl.ScaleControl({ maxWidth: 120, unit: 'metric' }), 'bottom-left');

  map.on('load', () => {
    mapLoaded = true;
    wireInteractions();
    // If the data fetch already finished while tiles were still loading,
    // features are waiting here, add them now instead of the map sitting
    // there empty until some later trigger.
    if (pendingFeatures) {
      addSourceAndLayers(pendingFeatures);
      pendingFeatures = null;
    }
  });

  return map;
}

/** Feeds the initial dataset into the map as soon as it's fetched. Called
 * from app.js in parallel with (not after) the map's own tile loading, if
 * the map hasn't finished loading yet, the features are held and applied
 * the moment it does, via the 'load' handler above. This is what lets map
 * tiles and the data fetch happen at the same time instead of one waiting
 * on the other, which was the main cause of a slow-feeling first load. */
export function setInitialData(features) {
  allFeaturesById = new Map(features.map(f => [f.properties.id, f]));
  currentDisplayedFeatures = features;
  if (mapLoaded) {
    addSourceAndLayers(features);
  } else {
    pendingFeatures = features;
  }
}

// ---- Location groups ---------------------------------------------------------
// 30% of the records share an exact position with at least one other (22 positions hold 74
// records; Shravanabelagola alone holds 13). Drawn as separate points they sit exactly on top of
// each other, so only the top one could ever be clicked. Instead every distinct position becomes
// ONE map point whose `groupSize` says how many sources it holds; the detail panel then lists them
// all (see getLocationGroup). Only visible (filtered) records take part, so counts match the list.
const positionKey = (f) => f.geometry.coordinates.map((n) => n.toFixed(5)).join(',');
const yearOrLast = (f) => (f.properties.timePeriodYear == null ? Infinity : f.properties.timePeriodYear);
let groupMembers = new Map(); // lead record id -> member record ids (oldest first)
let idToLead = new Map();     // any record id -> the lead id that represents its position

export function buildMapFeatures(features) {
  const byPosition = new Map();
  for (const f of features) {
    if (!f.geometry) continue;
    const key = positionKey(f);
    if (!byPosition.has(key)) byPosition.set(key, []);
    byPosition.get(key).push(f);
  }
  groupMembers = new Map();
  idToLead = new Map();
  const out = [];
  for (const members of byPosition.values()) {
    // Oldest first, so the group's lead (what gets selected when its point is clicked) is the earliest
    // source; undated ones sort last. Ties fall back to name for a stable, repeatable order.
    members.sort((a, b) => (yearOrLast(a) - yearOrLast(b)) || a.properties.name.localeCompare(b.properties.name));
    const lead = members[0].properties;
    const ids = members.map((m) => m.properties.id);
    groupMembers.set(lead.id, ids);
    for (const id of ids) idToLead.set(id, lead.id);
    // Lean properties only: the map needs just these to style and label a point.
    out.push({
      type: 'Feature',
      geometry: members[0].geometry,
      properties: { id: lead.id, resourceType: lead.resourceType, geocodePrecision: lead.geocodePrecision, groupSize: ids.length },
    });
  }
  return out;
}

/** Ids of every visible source at the same position as `recordId` (itself included), oldest first.
 * A one-element array when it is the only source there. */
export function getLocationGroup(recordId) {
  const lead = idToLead.get(recordId);
  return lead ? groupMembers.get(lead) : [recordId];
}

function addSourceAndLayers(features) {
  const colorExpr = colorMatchExpr(currentTheme);
  const clusterColor = CLUSTER_COLOR[currentTheme] || CLUSTER_COLOR.day;
  const clusterStroke = CLUSTER_STROKE[currentTheme] || CLUSTER_STROKE.day;

  const badge = BADGE_COLOR[currentTheme] || BADGE_COLOR.day;

  map.addSource('sources', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: buildMapFeatures(features) },
    // Our ids are strings ("src-0001"). MapLibre silently DROPS any feature id that isn't numeric,
    // which left hover and selection feature-state with nothing to attach to (and logged a "feature
    // id must be provided" error on every hover). promoteId makes the `id` property the feature id.
    promoteId: 'id',
    cluster: true,
    clusterRadius: CLUSTER_RADIUS,
    clusterMaxZoom: CLUSTER_MAX_ZOOM,
    // A cluster counts SOURCES, not map points: several sources can share one point (see above).
    clusterProperties: { sites: ['+', ['get', 'groupSize']] },
  });

  // A soft halo beneath each point (larger, translucent, same hue) gives
  // markers presence on the map rather than reading as flat data-dots, and
  // doubles as extra visual weight so they don't get lost against dark tiles.
  map.addLayer({
    id: 'unclustered-halo',
    type: 'circle',
    source: 'sources',
    filter: ['!', ['has', 'point_count']],
    paint: {
      'circle-color': colorExpr,
      'circle-opacity': PRECISION_HALO_OPACITY_EXPR,
      'circle-opacity-transition': { duration: 250 },
      'circle-radius': ['case', ['boolean', ['feature-state', 'hover'], false], PRECISION_HALO_RADIUS_HOVER_EXPR, PRECISION_HALO_RADIUS_EXPR],
      'circle-radius-transition': { duration: 220, delay: 0 },
      'circle-blur': PRECISION_BLUR_EXPR,
    },
  });

  map.addLayer({
    id: 'clusters',
    type: 'circle',
    source: 'sources',
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': clusterColor,
      'circle-color-transition': { duration: 300 },
      'circle-opacity': 0.92,
      'circle-opacity-transition': { duration: 250 },
      'circle-radius': ['step', ['get', 'sites'], 17, 10, 21, 30, 27, 80, 33],
      'circle-radius-transition': { duration: 350, delay: 0 },
      'circle-stroke-width': 2,
      'circle-stroke-color': clusterStroke,
      'circle-stroke-color-transition': { duration: 300 },
    },
  });

  map.addLayer({
    id: 'cluster-count',
    type: 'symbol',
    source: 'sources',
    filter: ['has', 'point_count'],
    layout: {
      'text-field': ['to-string', ['get', 'sites']],
      'text-font': ['Noto Sans Bold'],
      'text-size': 12,
    },
    paint: { 'text-color': clusterStroke, 'text-color-transition': { duration: 300 } },
  });

  map.addLayer({
    id: 'unclustered-point',
    type: 'circle',
    source: 'sources',
    filter: ['!', ['has', 'point_count']],
    paint: {
      'circle-color': colorExpr,
      'circle-color-transition': { duration: 300 },
      'circle-radius': ['case', ['boolean', ['feature-state', 'hover'], false], 9.5, 7],
      'circle-radius-transition': { duration: 200, delay: 0 },
      'circle-stroke-width': ['case', ['boolean', ['feature-state', 'selected'], false], 3, 1.75],
      'circle-stroke-width-transition': { duration: 200 },
      'circle-stroke-color': ['case', ['boolean', ['feature-state', 'selected'], false], '#B0512E', clusterStroke],
      'circle-stroke-color-transition': { duration: 300 },
      'circle-opacity': PRECISION_POINT_OPACITY_EXPR,
      'circle-opacity-transition': { duration: 250 },
    },
  });

  // Count badge on any point that holds more than one source: the visible cue that "there is more
  // than one thing here". Offset up and to the right so it never covers the point itself.
  const GROUP = ['all', ['!', ['has', 'point_count']], ['>', ['get', 'groupSize'], 1]];
  map.addLayer({
    id: 'group-badge',
    type: 'circle',
    source: 'sources',
    filter: GROUP,
    paint: {
      'circle-radius': 9,
      'circle-color': badge.bg,
      'circle-stroke-width': 1.5,
      'circle-stroke-color': badge.ring,
      'circle-translate': [11, -11],
    },
  });
  map.addLayer({
    id: 'group-badge-count',
    type: 'symbol',
    source: 'sources',
    filter: GROUP,
    layout: {
      'text-field': ['to-string', ['get', 'groupSize']],
      'text-font': ['Noto Sans Bold'],
      'text-size': 11,
      'text-allow-overlap': true,
      'text-ignore-placement': true,
    },
    paint: { 'text-color': badge.text, 'text-translate': [11, -11] },
  });

  if (!markersReady) {
    markersReady = true;
    resolveMapReady();
  }
}

let hoveredId = null;
let selectedRecordId = null; // the record the person picked (may not be its group's lead)
let selectedMapId = null;    // the map feature currently carrying the 'selected' state
let lastClusterClickAt = 0;
let lastPick = { id: null, time: 0 };

/** Pixel offset that puts the camera's focus point in the UNOBSTRUCTED part of the screen: left of
 * the explorer panel on desktop, above the bottom sheet on mobile. Used with MapLibre's `offset`
 * option (not `padding`, which would stick to the camera and skew every later move). */
function viewOffset() {
  const side = document.querySelector('.sidebar');
  if (!side || getComputedStyle(side).display === 'none') return [0, 0];
  const r = side.getBoundingClientRect();
  if (!r.width || !r.height) return [0, 0];
  if (window.innerWidth <= 720) {
    const coveredBottom = Math.max(0, window.innerHeight - r.top);
    const topBar = document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0;
    return [0, (topBar - coveredBottom) / 2];
  }
  return [-Math.max(0, window.innerWidth - r.left) / 2, 0];
}

function wireInteractions() {
  map.on('mousemove', 'unclustered-point', (e) => {
    if (!e.features.length) return;
    map.getCanvas().style.cursor = 'pointer';
    const id = e.features[0].properties.id;
    if (hoveredId !== null && hoveredId !== id) {
      map.setFeatureState({ source: 'sources', id: hoveredId }, { hover: false });
    }
    hoveredId = id;
    map.setFeatureState({ source: 'sources', id }, { hover: true });
  });
  map.on('mouseleave', 'unclustered-point', () => {
    map.getCanvas().style.cursor = '';
    if (hoveredId !== null) map.setFeatureState({ source: 'sources', id: hoveredId }, { hover: false });
    hoveredId = null;
  });
  for (const layer of ['clusters', 'group-badge']) {
    map.on('mouseenter', layer, () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', layer, () => { map.getCanvas().style.cursor = ''; });
  }

  // Picking a source: its point, or the count badge beside it. The two can overlap by a pixel or
  // two, so a repeat pick of the same id within 60 ms is treated as one click.
  const pickPoint = (e) => {
    if (tourActive) return; // marker selection during the tour is driven by the tour itself
    const id = e.features[0].properties.id;
    const now = Date.now();
    if (lastPick.id === id && now - lastPick.time < 60) return;
    lastPick = { id, time: now };
    selectFeature(id, { fly: false });
    onSelectCallback(id);
  };
  map.on('click', 'unclustered-point', pickPoint);
  map.on('click', 'group-badge', pickPoint);

  // One click on a cluster zooms to the level at which THAT cluster splits, centred on it. If it
  // holds sub-clusters they appear as clusters again, so each click opens exactly one level: the
  // person drills down progressively, always into the cluster they chose.
  map.on('click', 'clusters', async (e) => {
    if (tourActive) return;
    lastClusterClickAt = Date.now();
    const f = e.features[0];
    const center = f.geometry.coordinates.slice();
    burstAt(center, CLUSTER_COLOR[currentTheme] || CLUSTER_COLOR.day);
    try {
      // getClusterExpansionZoom is Promise-based in this MapLibre version; a (err, zoom) callback is
      // silently ignored (that mistake once made cluster zooming do nothing at all).
      const splitZoom = await map.getSource('sources').getClusterExpansionZoom(f.properties.cluster_id);
      map.easeTo({
        center,
        // Never less than a clear step in, even if the library reports a level we are already at.
        zoom: Math.min(Math.max(splitZoom, map.getZoom() + 0.75), map.getMaxZoom()),
        offset: viewOffset(),
        duration: 800,
        essential: true,
        easing: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2), // ease-in-out-quad
      });
    } catch (err) {
      // The cluster vanished between click and answer (the data was just re-filtered): nothing to do.
    }
  });

  // A double-click is two single clicks. Stop MapLibre's own double-click zoom from stacking on top of
  // the cluster zoom we just started (the cluster may already have moved from under the pointer).
  map.on('dblclick', (e) => {
    const justZoomedCluster = Date.now() - lastClusterClickAt < 700;
    const overCluster = map.getLayer('clusters') && map.queryRenderedFeatures(e.point, { layers: ['clusters'] }).length > 0;
    if (justZoomedCluster || overCluster) e.preventDefault();
  });
}

/** A short-lived expanding, fading ring at a point, visual feedback that a
 * cluster is "opening up" into its member sources, fired the instant you
 * click, before the (slower) camera zoom catches up. */
function burstAt(coords, color, { radius = 46, duration = 650 } = {}) {
  const id = `burst-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  map.addSource(id, { type: 'geojson', data: { type: 'Feature', geometry: { type: 'Point', coordinates: coords }, properties: {} } });
  map.addLayer({
    id, type: 'circle', source: id,
    paint: {
      'circle-radius': 8,
      'circle-radius-transition': { duration },
      'circle-color': color,
      'circle-opacity': 0.5,
      'circle-opacity-transition': { duration },
      'circle-stroke-width': 1.5,
      'circle-stroke-color': color,
      'circle-stroke-opacity': 0.6,
      'circle-stroke-opacity-transition': { duration },
    },
  });
  requestAnimationFrame(() => {
    if (!map.getLayer(id)) return;
    map.setPaintProperty(id, 'circle-radius', radius);
    map.setPaintProperty(id, 'circle-opacity', 0);
    map.setPaintProperty(id, 'circle-stroke-opacity', 0);
  });
  setTimeout(() => {
    if (map.getLayer(id)) map.removeLayer(id);
    if (map.getSource(id)) map.removeSource(id);
  }, duration + 100);
}

/** A slower, larger sibling of the cluster-click burst, meant to be called
 * repeatedly (see tour.js) rather than once, it's how the virtual tour
 * keeps its current stop visibly "live" on the map for as long as the
 * camera lingers there, instead of only flashing once on arrival and then
 * going quiet while the narration panel does all the work. */
export function tourPulseAt(coords) {
  burstAt(coords, CLUSTER_COLOR[currentTheme] || CLUSTER_COLOR.day, { radius: 60, duration: 1000 });
}

/** Puts the 'selected' highlight on the map point that represents the chosen record. When several
 * sources share a position the point belongs to the group's lead, so the highlight goes there. */
function applySelection() {
  if (!map || !map.getSource('sources')) return;
  const target = selectedRecordId === null ? null : (idToLead.get(selectedRecordId) ?? null);
  if (selectedMapId !== null && selectedMapId !== target) {
    map.setFeatureState({ source: 'sources', id: selectedMapId }, { selected: false });
  }
  selectedMapId = target;
  if (target !== null) map.setFeatureState({ source: 'sources', id: target }, { selected: true });
}

export function selectFeature(id, { fly = true } = {}) {
  selectedRecordId = id;
  applySelection();
  if (fly && id !== null) {
    const feat = allFeaturesById.get(id);
    if (feat && feat.geometry) flyTo(feat.geometry.coordinates, 9);
  }
}

export function flyTo(coords, zoom = 8) {
  map.flyTo({
    center: coords,
    zoom: Math.max(map.getZoom(), zoom),
    offset: viewOffset(), // keep the target clear of the explorer / detail panel
    speed: 0.9,
    curve: 1.3,
    essential: true,
  });
}

/** Restores the camera to the app's default view: the same centre and zoom the map opens with, and
 * (unlike the earlier version, which only moved centre and zoom) a flat, north-up camera, so it is also
 * correct after a tour has tilted and rotated the map. Cancels any animation already running. */
export function resetView() {
  map.stop();
  map.flyTo({
    center: INITIAL_VIEW.center,
    zoom: INITIAL_VIEW.zoom,
    bearing: 0,
    pitch: 0,
    offset: [0, 0],
    speed: 0.9,
    curve: 1.4,
    essential: true,
  });
}

/** True while the virtual tour is driving the camera, used to suppress
 * ordinary marker/cluster click handling (see wireInteractions above) so a
 * stray click during a cinematic move doesn't fight the tour's own camera
 * control or jump the app into the regular detail-panel flow. */
let tourActive = false;
let tourRotateTimer = null;

/** Cinematic camera move for the virtual tour: flies to a stop with a
 * deliberate bearing (so each stop reads as its own "shot" rather than a
 * flat top-down pan) and a slight pitch for depth, then keeps slowly
 * rotating for the rest of the dwell time, a gentle continuous "look
 * around" rather than a static held frame. Also flashes the same arrival
 * burst used when a cluster is opened, and index-based bearing rather than
 * random keeps repeated visits to the same stop looking consistent.
 */
export function tourFlyTo(coords, { index = 0, zoom = 9.2, dwellMs = 7000, flightMs = 2200, offset = [0, 0] } = {}) {
  tourActive = true;
  clearTimeout(tourRotateTimer);
  map.stop(); // cancel any camera motion left over from the previous stop

  const bearing = (index * 47) % 360;
  map.flyTo({
    center: coords,
    zoom,
    bearing,
    pitch: 45,
    offset, // lands the marker in the clear area ABOVE the tour card, not behind it
    speed: 0.85,
    curve: 1.4,
    essential: true,
  });
  burstAt(coords, CLUSTER_COLOR[currentTheme] || CLUSTER_COLOR.day);

  tourRotateTimer = setTimeout(() => {
    if (!tourActive) return;
    const remaining = Math.max(dwellMs - flightMs, 800);
    // Same centre and offset: the camera rotates about the marker, so it stays put on screen.
    map.easeTo({ center: coords, offset, bearing: bearing + 22, duration: remaining, easing: (t) => t });
  }, flightMs);
}

/** Levels the camera back to a plain top-down view without otherwise moving
 * it, used when the virtual tour ends, since relocating the map underneath
 * the person right as they exit would be jarring. */
export function endTourView() {
  tourActive = false;
  clearTimeout(tourRotateTimer);
  map.stop();
  map.easeTo({ pitch: 0, bearing: 0, offset: [0, 0], duration: 700 });
}

/** Fires cb only for genuinely user-initiated pans/zooms (drag, scroll,
 * touch), not the tour's own programmatic camera moves, which also raise
 * 'dragstart'/'zoomstart'-adjacent events internally but without an
 * originalEvent attached. Used by the tour to auto-pause itself the moment
 * someone takes manual control of the map. */
export function onUserInteractionStart(cb) {
  map.on('dragstart', (e) => { if (e.originalEvent) cb(); });
  map.on('zoomstart', (e) => { if (e.originalEvent) cb(); });
}

/** Zoom-to-region: fits the camera to a set of features' bounding box,
 * padded so the result isn't hidden behind the filterbar/sidebar/timeline
 * overlays. Falls back to a single-point fly-to or the full reset view for
 * degenerate cases (one feature, or none). */
export function fitToFeatures(features) {
  const coords = features.filter(f => f.geometry).map(f => f.geometry.coordinates);
  if (!coords.length) { resetView(); return; }
  if (coords.length === 1) { flyTo(coords[0], 9); return; }

  let minLng = Infinity, minLat = Infinity, maxLng = -Infinity, maxLat = -Infinity;
  for (const [lng, lat] of coords) {
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }

  const isMobile = window.innerWidth <= 720;
  map.fitBounds([[minLng, minLat], [maxLng, maxLat]], {
    padding: isMobile
      ? { top: 140, bottom: window.innerHeight * 0.6 + 40, left: 24, right: 24 }
      : { top: 100, bottom: 150, left: 340, right: 470 }, // right widened along with the sidebar (see --sidebar-width in main.css)
    duration: 900,
    maxZoom: 10,
  });
}

/** Called whenever filters/search change, re-clusters against only the visible set. */
export function updateMapData(features) {
  currentDisplayedFeatures = features;
  const src = map.getSource('sources');
  if (src) {
    src.setData({ type: 'FeatureCollection', features: buildMapFeatures(features) });
    applySelection(); // group leads can change as filters change; keep the highlight on the right point
  }
}

export function setTheme(theme) {
  currentTheme = theme;

  // The two basemaps (OpenFreeMap "positron" and "dark") are genuinely
  // different vector styles with their own sources/sprites/glyphs, unlike
  // the old single-raster-source setup, there's no single property to swap
  // in place, so this now goes through a full setStyle(). That replaces
  // every layer, including our own marker/cluster layers, so we re-add them
  // once the new style has actually finished loading (the 'style.load'
  // event, 'load' only ever fires once, for the very first style). The
  // currently-displayed feature set (post filter/search) is kept in
  // currentDisplayedFeatures precisely so it's available here.
  // diff:false forces a full style reload every time. By default setStyle()
  // tries to diff the old and new style and patch in place when it can,
  // and since our two OpenFreeMap styles share the same vector source, that
  // diff often succeeds. A successful diff never fires 'style.load' (it's
  // not a full reload), so our re-add below would simply never run and the
  // custom marker/cluster layers would vanish on every switch to dark mode
  // and stay gone. Forcing a full reload guarantees 'style.load' fires.
  map.setStyle(MAP_STYLES[theme] || MAP_STYLES.day, { diff: false });
  map.once('style.load', () => {
    addSourceAndLayers(currentDisplayedFeatures);
    selectedMapId = null; // the rebuilt source starts with no feature state
    applySelection();
    if (hoveredId !== null) {
      map.setFeatureState({ source: 'sources', id: hoveredId }, { hover: true });
    }
  });
}

export function getMap() {
  return map;
}
