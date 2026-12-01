// Cache-busting integrity: every integer ?v=N in index.html and js/*.js must be the same N, or browsers can
// load a mix of old and new modules. `npm run bump` keeps them in lockstep.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentVersions } from '../../scripts/bump-version.mjs';

test('all local ?v= cache-busting versions agree', () => {
  const v = currentVersions();
  assert.equal(v.length, 1, `inconsistent versions found: ${v.join(', ')}, run: npm run bump`);
});
