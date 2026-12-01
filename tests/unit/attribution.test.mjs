// SEC-01 (CVE-2026-85061) mitigation tripwires: MapLibre 4.7.1's attribution control writes a
// third-party-supplied string to innerHTML unsanitized, so it must stay OFF while we are on it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (p) => readFileSync(root + p, 'utf8');
const jsFiles = readdirSync(root + 'js').filter(f => f.endsWith('.js'));

test('MapLibre attribution control is disabled and never re-added', () => {
  const atlas = read('js/atlas.js');
  assert.match(atlas, /attributionControl:\s*false/);
  assert.doesNotMatch(atlas, /attributionControl:\s*\{/);
  for (const f of jsFiles) {
    const src = read('js/' + f);
    assert.doesNotMatch(src, /AttributionControl/, `${f} adds a MapLibre AttributionControl`);
    assert.doesNotMatch(src, /\.setHTML\(|new maplibregl\.Popup/, `${f} uses MapLibre HTML-injecting APIs`);
  }
});

test('static first-party attribution is present, complete and safe', () => {
  const html = read('index.html');
  const m = html.match(/<p class="map-attribution">([\s\S]*?)<\/p>/);
  assert.ok(m, 'missing .map-attribution');
  const links = [...m[1].matchAll(/<a\s+([^>]*)>/g)].map(x => x[1]);
  assert.equal(links.length, 3);
  for (const a of links) assert.match(a, /rel="noopener noreferrer"/);
  for (const host of ['openfreemap.org', 'openmaptiles.org', 'openstreetmap.org/copyright'])
    assert.ok(links.some(a => a.includes(host)), `missing credit link for ${host}`);
  assert.match(m[1], /Data from/);
});

test('SEC-05 tripwire: no data-id attribute is ever filled from an unescaped value', () => {
  for (const f of jsFiles) {
    const bad = read('js/' + f).match(/data-id="\$\{(?!escapeHtml\()[^}]*\}"/g);
    assert.equal(bad, null, `${f} interpolates a data-id without escapeHtml: ${bad}`);
  }
});
