// Reset View and "show all matches": which things are touched, and in which order.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createActions } from '../../js/actions.js';

const feature = (id) => ({ properties: { id } });
function setup({ tourActive = false, visible = ['a', 'b', 'c'] } = {}) {
  const log = [];
  const features = ['a', 'b', 'c'].map(feature);
  const actions = createActions({
    atlas: { resetView: () => log.push('camera:reset'), fitToFeatures: (f) => log.push(`camera:fit:${f.map((x) => x.properties.id)}`) },
    tour: { isActive: () => tourActive, stop: () => log.push('tour:stop') },
    features,
    getFilteredRecords: () => visible.map((id) => ({ id })),
    clearSearch: () => log.push('search:clear'),
    clearFilters: () => log.push('filters:clear'),
    resetTimeline: () => log.push('timeline:reset'),
    deselect: () => log.push('deselect'),
    refresh: () => log.push('refresh'),
  });
  return { actions, log };
}

test('reset restores everything the app opened with, and moves the camera LAST', () => {
  const { actions, log } = setup();
  actions.resetEverything();
  assert.deepEqual(log, ['search:clear', 'filters:clear', 'timeline:reset', 'deselect', 'refresh', 'camera:reset']);
});

test('reset also ends a running tour, first', () => {
  const { actions, log } = setup({ tourActive: true });
  actions.resetEverything();
  assert.equal(log[0], 'tour:stop');
  assert.equal(log.at(-1), 'camera:reset');
});

test('reset does not touch the tour when none is running', () => {
  const { actions, log } = setup();
  actions.resetEverything();
  assert.ok(!log.includes('tour:stop'));
});

test('show-all-matches frames exactly the matching sources', () => {
  const { actions, log } = setup({ visible: ['a', 'c'] });
  actions.showAllMatches();
  assert.deepEqual(log, ['camera:fit:a,c']);
});

test('when nothing is filtered out it returns to the default view instead of fitting everything', () => {
  const { actions, log } = setup({ visible: ['a', 'b', 'c'] });
  actions.showAllMatches();
  assert.deepEqual(log, ['camera:reset']);
});

test('when nothing matches the camera is left alone', () => {
  const { actions, log } = setup({ visible: [] });
  actions.showAllMatches();
  assert.deepEqual(log, []);
});
