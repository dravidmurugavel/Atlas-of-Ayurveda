// Sources that share an exact position: 30% of the dataset. They must collapse into ONE map point
// each (so none hides under another) with a truthful count, and every one must stay reachable.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadData, loadModule } from './helpers/dom.mjs';

const { features, records } = loadData();
const { buildMapFeatures, getLocationGroup } = await loadModule('atlas');
const posKey = (f) => f.geometry.coordinates.map((n) => n.toFixed(5)).join(',');
const independentGroups = () => {
  const m = new Map();
  for (const f of features) { const k = posKey(f); m.set(k, [...(m.get(k) || []), f.properties.id]); }
  return m;
};

test('one map point per distinct position, and no source is lost', () => {
  const expected = independentGroups();
  const points = buildMapFeatures(features);
  assert.equal(points.length, expected.size);
  assert.equal(points.reduce((n, p) => n + p.properties.groupSize, 0), features.length, 'group sizes sum to every source');
});

test('the dataset really does stack sources (so this feature is exercised)', () => {
  const stacked = [...independentGroups().values()].filter((g) => g.length > 1);
  assert.ok(stacked.length >= 10, `expected many shared positions, found ${stacked.length}`);
  assert.ok(Math.max(...stacked.map((g) => g.length)) >= 10, 'expected at least one large stack');
});

test('every source is reachable through its position, and each group lists exactly its members', () => {
  buildMapFeatures(features);
  for (const [, ids] of independentGroups()) {
    for (const id of ids) assert.deepEqual([...getLocationGroup(id)].sort(), [...ids].sort(), `group of ${id}`);
  }
});

test('the lead is the oldest source at the position, with undated ones last', () => {
  const points = buildMapFeatures(features);
  const byId = new Map(records.map((r) => [r.id, r]));
  const yr = (id) => (byId.get(id).timePeriodYear == null ? Infinity : byId.get(id).timePeriodYear);
  for (const p of points) {
    const ids = getLocationGroup(p.properties.id);
    assert.equal(ids[0], p.properties.id, 'the point is represented by its first (oldest) member');
    for (let i = 1; i < ids.length; i++) assert.ok(yr(ids[i - 1]) <= yr(ids[i]), `order within ${p.properties.id}`);
  }
});

test('only the sources that pass the filters take part, so counts always match the list', () => {
  const inscriptions = features.filter((f) => f.properties.resourceType === 'Inscription');
  const points = buildMapFeatures(inscriptions);
  assert.equal(points.reduce((n, p) => n + p.properties.groupSize, 0), inscriptions.length);
  const hidden = features.find((f) => f.properties.resourceType !== 'Inscription');
  assert.deepEqual(getLocationGroup(hidden.properties.id), [hidden.properties.id], 'a filtered-out source is not in any group');
});

test('map points carry only what styling needs (the full story text stays out of the map)', () => {
  for (const p of buildMapFeatures(features)) {
    assert.deepEqual(Object.keys(p.properties).sort(), ['geocodePrecision', 'groupSize', 'id', 'resourceType']);
  }
});
