// SEC-08: vendored libraries must match the recorded official-release hashes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verifyVendor } from '../../scripts/verify-vendor.mjs';

test('every vendored file matches vendor-hashes.json', () => {
  const results = verifyVendor();
  assert.ok(results.length >= 4, 'expected at least the 4 known vendor files');
  for (const r of results) assert.ok(r.ok, `${r.path} (${r.version}) differs from the recorded hash`);
});
