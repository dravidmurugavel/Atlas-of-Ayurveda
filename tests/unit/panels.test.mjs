// The detail panel, rendered by the real code into a real DOM.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { installDom, loadData, loadModule } from './helpers/dom.mjs';

installDom();
const { geojson, features, records } = loadData();
const { state } = await loadModule('state');
const panels = await loadModule('panels');
const { buildMapFeatures, getLocationGroup } = await loadModule('atlas');
const $ = (sel) => document.querySelector(sel);
const body = () => $('#detail-body');
const picked = [];
const recordOf = (id) => records.find((r) => r.id === id);
const featureOf = (id) => features.find((f) => f.properties.id === id);

before(() => {
  state.allRecords = records;
  state.theme = 'day';
  panels.initDetailPanel({
    panelEl: $('#detail-panel'), bodyEl: body(), closeBtn: $('#detail-close'), features,
    onSelect: (id) => picked.push(id), statement: geojson.sourceStatement,
  });
  buildMapFeatures(features);
});
beforeEach(() => { picked.length = 0; });

const biggestGroup = () => {
  const lead = buildMapFeatures(features).sort((a, b) => b.properties.groupSize - a.properties.groupSize)[0].properties.id;
  return { lead, ids: getLocationGroup(lead) };
};
const singleton = () => buildMapFeatures(features).find((p) => p.properties.groupSize === 1).properties.id;

test('a position holding several sources shows an expandable tree listing every one of them', () => {
  const { lead, ids } = biggestGroup();
  assert.ok(ids.length >= 10);
  panels.showDetail(recordOf(lead), featureOf(lead), ids);
  const tree = $('.location-tree');
  assert.ok(tree, 'tree present');
  assert.equal(tree.tagName, 'DETAILS', 'natively expandable and keyboard accessible');
  assert.ok(tree.open, 'open by default so it can be discovered');
  assert.equal(tree.querySelectorAll('.lt-item').length, ids.length);
  assert.equal(tree.querySelectorAll('.is-current').length, 1);
  assert.equal(tree.querySelector('.is-current').getAttribute('aria-current'), 'true');
  assert.equal(tree.querySelectorAll('button[data-id]').length, ids.length - 1, 'every other source is a button');
  assert.match(tree.querySelector('summary').textContent, new RegExp(`^${ids.length} sources at this location`));
});

test('choosing another source in the tree selects it', () => {
  const { lead, ids } = biggestGroup();
  panels.showDetail(recordOf(lead), featureOf(lead), ids);
  const other = $('.location-tree button[data-id]');
  other.click();
  assert.deepEqual(picked, [other.dataset.id]);
  assert.notEqual(other.dataset.id, lead);
});

test('a source alone at its position has no tree', () => {
  const id = singleton();
  panels.showDetail(recordOf(id), featureOf(id), getLocationGroup(id));
  assert.equal($('.location-tree'), null);
});

test('"nearby" never repeats sources that are at this exact spot', () => {
  const { lead, ids } = biggestGroup();
  panels.showDetail(recordOf(lead), featureOf(lead), ids);
  const nearby = [...body().querySelectorAll('.record-list .record-card')].map((b) => b.dataset.id);
  for (const id of nearby) assert.ok(!ids.includes(id), `${id} is at this location and belongs in the tree`);
});

test('the story, the tidied place and the source statement are shown for every kind of record', () => {
  for (const r of [recordOf(singleton()), recordOf(biggestGroup().lead), records.find((r) => r.timePeriodYear == null)]) {
    panels.showDetail(r, featureOf(r.id), getLocationGroup(r.id));
    assert.ok(body().querySelector('.narrative-text').textContent.length > 20, `${r.id} story`);
    assert.match(body().querySelector('.source-statement').textContent, /Dravid Murugavel/);
    assert.equal(body().querySelector('.detail-location').textContent.includes(r.place || r.locationDisplay), true);
    assert.ok(!body().textContent.includes('\u2014'), `${r.id}: no em dash reaches the screen`);
    assert.ok(!/\bNA\b/.test(body().querySelector('.detail-period').textContent), `${r.id}: no raw "NA" period`);
  }
});

test('hostile text in any field cannot become markup, including inside the tree and its attributes', () => {
  const evil = { ...recordOf(singleton()), id: 'x" onmouseover="alert(1)', name: '<img src=x onerror=alert(1)>',
                 place: '<script>alert(1)</script>', storyBody: '<b onmouseover=alert(1)>Hi</b>' };
  const sibling = { ...evil, id: 'y" onfocus="alert(2)', name: '<svg onload=alert(3)>' };
  state.allRecords = [...records, evil, sibling];
  panels.initDetailPanel({ panelEl: $('#detail-panel'), bodyEl: body(), closeBtn: $('#detail-close'), features, onSelect() {}, statement: '<i>s</i>' });
  panels.showDetail(evil, featureOf(singleton()), [evil.id, sibling.id]);
  // The panel legitimately contains its own inline <svg> icons, so those are not counted; what must
  // never exist is an element built from hostile text.
  const injected = [...body().querySelectorAll('img, script, b, i, svg')].filter((n) => n.tagName !== 'svg' || !n.closest('.detail-location, .lt-place'));
  assert.deepEqual(injected.map((n) => n.outerHTML.slice(0, 60)), [], 'no injected elements');
  assert.equal(body().querySelectorAll('[onmouseover], [onerror], [onfocus], [onload]').length, 0, 'no injected attributes');
  assert.equal($('.lt-pick').dataset.id, sibling.id, 'a hostile id survives intact as text, not as markup');
  state.allRecords = records;
});
