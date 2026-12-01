// Tripwires on atlas.js, which needs a WebGL map and so cannot run here. Each line guards a defect
// that really occurred; the comments say what it looked like when it happened.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const atlas = readFileSync(root + 'js/atlas.js', 'utf8');
const tour = readFileSync(root + 'js/tour.js', 'utf8');
const between = (src, from, to) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));

test('feature ids are promoted from the "id" property', () => {
  // MapLibre silently drops non-numeric feature ids ("src-0001"), so without promoteId hover and the
  // selected-marker highlight never worked and every hover logged "feature id must be provided".
  assert.match(atlas, /promoteId:\s*'id'/);
});

test('a single click on a cluster zooms into it', () => {
  assert.match(atlas, /map\.on\('click',\s*'clusters'/);
  assert.doesNotMatch(atlas, /pointerdown|tryActivate|lastPointerDown/, 'the old double-click detectors are gone');
});

test('getClusterExpansionZoom is used as a Promise, never with a callback', () => {
  // Passing (err, zoom) is silently ignored by this MapLibre: the burst animation played, the zoom never did.
  assert.match(atlas, /await map\.getSource\('sources'\)\.getClusterExpansionZoom\(f\.properties\.cluster_id\)/);
  assert.doesNotMatch(atlas, /getClusterExpansionZoom\([^)]*,\s*\(?\s*err/);
});

test('cluster labels and sizes count SOURCES, not map points', () => {
  assert.match(atlas, /clusterProperties:\s*\{\s*sites:\s*\['\+',\s*\['get',\s*'groupSize'\]\]\s*\}/);
  assert.match(atlas, /'text-field':\s*\['to-string',\s*\['get',\s*'sites'\]\]/);
  assert.doesNotMatch(atlas, /point_count_abbreviated/);
});

test('points holding several sources get a count badge', () => {
  assert.match(atlas, /id:\s*'group-badge'/);
  assert.match(atlas, /id:\s*'group-badge-count'/);
  assert.match(atlas, /map\.on\('click',\s*'group-badge'/);
});

test('Reset View returns to a flat, north-up default and cancels animations in progress', () => {
  const reset = between(atlas, 'export function resetView()', '\n}\n');
  assert.match(reset, /map\.stop\(\)/);
  assert.match(reset, /bearing:\s*0/);
  assert.match(reset, /pitch:\s*0/);
  assert.match(reset, /INITIAL_VIEW\.center/);
  assert.match(reset, /INITIAL_VIEW\.zoom/);
});

test('the tour aims the camera so the marker sits above the card', () => {
  assert.match(tour, /offset:\s*markerOffset\(\)/);
  const fly = between(atlas, 'export function tourFlyTo', '\n}\n');
  assert.match(fly, /offset,\s*\/\/ lands the marker/);
  assert.match(fly, /easeTo\(\{\s*center:\s*coords,\s*offset,/, 'rotation pivots on the marker so it stays put');
  assert.match(between(atlas, 'export function endTourView', '\n}\n'), /offset:\s*\[0,\s*0\]/);
});

test('the tour card is measured at flight time, after its text is in place', () => {
  const goTo = between(tour, 'function goTo(', '\nfunction restartProgress');
  const iText = goTo.indexOf('els.text.textContent');
  const iMeasure = goTo.indexOf('markerOffset()');
  assert.ok(iText >= 0 && iMeasure >= 0, 'both the text update and the measurement must exist');
  assert.ok(iText < iMeasure, 'text first, then measure');
});
