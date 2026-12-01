// The explorer list used to stop silently at 120 entries while the counter said 245.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { installDom, loadData, loadModule } from './helpers/dom.mjs';

installDom();
const { records } = loadData();
const { state, getFilteredRecords } = await loadModule('state');
const sidebar = await loadModule('sidebar');
const cards = () => [...document.querySelectorAll('#record-list .record-card')];

before(() => {
  state.allRecords = records;
  state.theme = 'day';
  sidebar.initSidebar({
    listElement: document.getElementById('record-list'),
    statTotal: document.getElementById('stat-total'),
    statVisible: document.getElementById('stat-visible'),
    onSelect() {},
  });
});

test('every source is listed, not just the first 120', () => {
  assert.ok(records.length > 120, 'the dataset must be larger than the old cap for this test to mean anything');
  sidebar.renderSidebar();
  assert.equal(cards().length, records.length);
  assert.equal(document.getElementById('stat-visible').textContent, String(records.length));
});

test('the list always matches the counter, whatever the filters', () => {
  state.activeTypes = new Set(['Inscription']);
  sidebar.renderSidebar();
  assert.equal(cards().length, getFilteredRecords().length);
  assert.equal(document.getElementById('stat-visible').textContent, String(getFilteredRecords().length));
  state.activeTypes = new Set();
});

test('a source with no period reads "Not recorded", never "NA" or "Unknown period"', () => {
  sidebar.renderSidebar();
  const text = cards().map((c) => c.textContent).join('\n');
  assert.doesNotMatch(text, /Unknown period|\bNA\b/);
  assert.match(text, /Not recorded/);
});

test('ids are escaped in the list markup', () => {
  const evil = { ...records[0], id: 'q" onclick="alert(1)', name: 'Hostile' };
  state.allRecords = [...records, evil];
  sidebar.renderSidebar();
  assert.equal(document.querySelectorAll('#record-list [onclick]').length, 0);
  state.allRecords = records;
});
