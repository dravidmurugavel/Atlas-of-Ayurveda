// SEC-05: the dataset the front end renders must be well-formed and free of markup-like text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const data = JSON.parse(readFileSync(fileURLToPath(new URL('../../data/atlas.geojson', import.meta.url)), 'utf8'));
const feats = data.features;

test('dataset is a non-empty FeatureCollection', () => {
  assert.equal(data.type, 'FeatureCollection');
  assert.ok(feats.length > 0);
});

test('ids are unique and match ^[A-Za-z0-9_-]+$', () => {
  const ids = feats.map(f => f.properties.id);
  assert.equal(new Set(ids).size, ids.length, 'duplicate ids');
  for (const id of ids) assert.match(id, /^[A-Za-z0-9_-]+$/);
});

test('no string field contains markup-like content', () => {
  const bad = /<[a-z/!]|javascript:|\bon[a-z]+\s*=|&#/i;
  for (const f of feats)
    for (const [k, v] of Object.entries(f.properties))
      if (typeof v === 'string') assert.doesNotMatch(v, bad, `${f.properties.id}.${k}`);
});

test('coordinates, where present, are valid lon/lat', () => {
  for (const f of feats) if (f.geometry) {
    const [lon, lat] = f.geometry.coordinates;
    assert.ok(lon >= -180 && lon <= 180 && lat >= -90 && lat <= 90, f.properties.id);
  }
});

// Regression: dual-dated entries ("Saka 491 (Corresponding to 569 AD)", "Kali Era 4530 (1428 A.D.)") once had
// their era year and Gregorian year AVERAGED (530; and 2979, a date in the future). The derived year must be
// the Gregorian year the text itself states.
test('no record is dated in the future', () => {
  const now = new Date().getFullYear();
  for (const f of feats) { const y = f.properties.timePeriodYear; if (y != null) assert.ok(y <= now, `${f.properties.id}: ${y}`); }
});

test('dual-dated entries use their stated Gregorian year, not an average with the era year', () => {
  const tailRe = /(?:\(|=|corresponding(?:\s+to)?)(.*)$/i;
  const markRe = /\bA\.?\s?D\b|\bC\.?\s?E\b/i;
  let checked = 0;
  for (const f of feats) {
    const { id, timePeriodDisplay: text, timePeriodYear: year } = f.properties;
    const m = text.match(tailRe);
    if (!m || !markRe.test(m[1])) continue;
    const stated = [...m[1].matchAll(/\b(\d{3,4})\b/g)].map(x => Number(x[1]));
    if (!stated.length) continue;
    checked++;
    assert.ok(year >= Math.min(...stated) && year <= Math.max(...stated), `${id}: "${text}" parsed as ${year}, stated ${stated.join('-')}`);
  }
  assert.ok(checked >= 40, `expected to exercise the ~46 dual-dated records, only found ${checked}`);
});

// ---- Stories, tidied places and the source statement ----
const top = data;
test('every record has a story body, a place, and no raw "NA" period', () => {
  for (const f of feats) {
    const p = f.properties;
    assert.ok(p.storyBody && p.storyBody.length > 40, `${p.id} story`);
    assert.ok(p.place, `${p.id} place`);
    assert.ok(p.timePeriodDisplay && !/^NA$/i.test(p.timePeriodDisplay), `${p.id} period "${p.timePeriodDisplay}"`);
  }
});

test('generated text follows house style: no em dashes and no markup', () => {
  for (const f of feats) for (const k of ['place', 'locationNote', 'storyBody', 'name'])
    assert.ok(!String(f.properties[k] ?? '').includes('\u2014'), `${f.properties.id}.${k} has an em dash`);
});

test('every story says honestly how precisely its marker is placed', () => {
  for (const f of feats) {
    const p = f.properties;
    assert.match(p.storyBody, /marker/i, `${p.id} has no placement note`);
  }
});

test('the source statement credits the researcher and the publications, once, for the whole dataset', () => {
  const s = top.sourceStatement;
  assert.match(s, /Dravid Murugavel/);
  for (const title of ['Indian Archaeology: A Review', 'South Indian Inscriptions', 'Epigraphia Indica',
                       'Corpus Inscriptionum Indicarum', 'Annual Report on Indian Epigraphy', 'Ancient India', 'other relevant publications'])
    assert.ok(s.includes(title), `missing: ${title}`);
  assert.ok(!s.includes('\u2014'));
});

test('locations: the tidy form never contains the raw punctuation noise it exists to remove', () => {
  for (const f of feats) {
    const place = f.properties.place;
    assert.doesNotMatch(place, /\s,|,,|\s{2}|: PIN|State: \d|No PIN/, `${f.properties.id}: ${place}`);
  }
});
