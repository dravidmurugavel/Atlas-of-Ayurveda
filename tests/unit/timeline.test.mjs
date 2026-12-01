// The chronology bar, driven through the real DOM exactly as a person would: clicking bars, moving
// handles, releasing them. Every assertion compares the app's result with an independent count taken
// straight from the dataset.
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { installDom, loadData, loadModule } from './helpers/dom.mjs';

installDom();
const { records } = loadData();
const stateMod = await loadModule('state');
const timeline = await loadModule('timeline');
const { state, getFilteredRecords, getFilteredRecordsIgnoringYearRange, isYearRangeNarrowed } = stateMod;

const BUCKETS = 32;
const el = (id) => document.getElementById(id);
const dated = records.filter((r) => r.timePeriodYear != null);
const years = dated.map((r) => r.timePeriodYear);
const [dlo, dhi] = [Math.min(...years), Math.max(...years)];
const bucketOf = (y) => Math.min(BUCKETS - 1, Math.floor(((y - dlo) / Math.max(dhi - dlo, 1)) * BUCKETS));
const cols = () => [...el('timeline-histogram').querySelectorAll('.timeline-col')];
const fire = (node, type) => node.dispatchEvent(new window.Event(type, { bubbles: true }));

let commits = 0;
before(() => {
  mock.timers.enable({ apis: ['setTimeout'] });
  state.allRecords = records;
  timeline.initTimeline({
    histogramElement: el('timeline-histogram'), minInput: el('timeline-min'), maxInput: el('timeline-max'),
    labelElement: el('timeline-label'), noteElement: el('timeline-note'), records, onCommit: () => { commits++; },
  });
});
beforeEach(() => { timeline.resetTimeline(); commits = 0; mock.timers.tick(1000); commits = 0; });
after(() => mock.timers.reset());

test('with the full span selected, every source is shown, undated ones included', () => {
  assert.equal(isYearRangeNarrowed(), false);
  assert.equal(getFilteredRecords().length, records.length);
});

test('the histogram has one clickable column per period, and the counts add up to every dated source', () => {
  assert.equal(cols().length, BUCKETS);
  const sum = cols().reduce((n, c) => n + Number(c.title.match(/: (\d+) source/)[1]), 0);
  assert.equal(sum, dated.length, 'no source lost or counted twice across the bars');
});

test('clicking EACH bar selects exactly the sources in that bar, no more and no fewer', () => {
  for (let i = 0; i < BUCKETS; i++) {
    const expected = new Set(dated.filter((r) => bucketOf(r.timePeriodYear) === i).map((r) => r.id));
    cols()[i].click();
    const got = new Set(getFilteredRecords().map((r) => r.id));
    assert.deepEqual([...got].sort(), [...expected].sort(), `bar ${i} (${cols()[i].title})`);
    cols()[i].click(); // clicking the selected bar again clears it
    assert.equal(getFilteredRecords().length, records.length, `bar ${i} did not clear on second click`);
  }
});

test('a period leaves out undated sources, which come back when the period is cleared', () => {
  const undated = records.filter((r) => r.timePeriodYear == null).length;
  assert.ok(undated > 0, 'the dataset should contain undated sources for this test to mean anything');
  el('timeline-min').value = 800; fire(el('timeline-min'), 'input');
  el('timeline-max').value = 1200; fire(el('timeline-max'), 'input');
  const expected = dated.filter((r) => r.timePeriodYear >= 800 && r.timePeriodYear <= 1200).length;
  assert.equal(getFilteredRecords().length, expected);
  assert.ok(getFilteredRecords().every((r) => r.timePeriodYear != null));
  assert.equal(isYearRangeNarrowed(), true);
  timeline.resetTimeline();
  assert.equal(getFilteredRecords().length, records.length);
});

test('the handles stop at each other instead of crossing', () => {
  el('timeline-max').value = 0; fire(el('timeline-max'), 'input');
  el('timeline-min').value = 500; fire(el('timeline-min'), 'input'); // dragged past the upper handle
  assert.equal(Number(el('timeline-min').value), 0, 'lower handle clamps at the upper one');
  assert.deepEqual(state.activeYearRange, [0, 0]);
  el('timeline-min').value = -1000; fire(el('timeline-min'), 'input');
  el('timeline-max').value = -2000; fire(el('timeline-max'), 'input'); // upper dragged below the lower
  assert.equal(Number(el('timeline-max').value), -1000);
});

test('releasing a handle re-frames the map once, after the choice settles (debounced)', () => {
  fire(el('timeline-min'), 'change'); fire(el('timeline-min'), 'change'); fire(el('timeline-max'), 'change');
  assert.equal(commits, 0, 'not before the debounce delay');
  mock.timers.tick(400);
  assert.equal(commits, 1, 'several quick releases produce a single re-frame');
});

test('clicking a bar re-frames the map straight away', () => {
  cols()[10].click();
  mock.timers.tick(5);
  assert.equal(commits, 1);
});

test('the bars follow the other filters, ignoring the period itself', () => {
  state.activeTypes = new Set(['Sculpture']);
  timeline.refreshHistogram(getFilteredRecordsIgnoringYearRange());
  const shown = cols().reduce((n, c) => n + Number(c.title.match(/: (\d+) source/)[1]), 0);
  assert.equal(shown, dated.filter((r) => r.resourceType === 'Sculpture').length);
  state.activeTypes = new Set();
  timeline.refreshHistogram(getFilteredRecordsIgnoringYearRange());
});

test('the note says plainly how many undated sources a period hides', () => {
  timeline.updateTimelineNote(13);
  assert.match(el('timeline-note').textContent, /^13 undated sources are hidden while a period is selected\.$/);
  timeline.updateTimelineNote(1);
  assert.match(el('timeline-note').textContent, /^1 undated source is hidden/);
  timeline.updateTimelineNote(0);
  assert.equal(el('timeline-note').textContent, '');
});
