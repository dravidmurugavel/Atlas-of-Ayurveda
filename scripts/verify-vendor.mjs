// Fails if any vendored library differs from the hash recorded in vendor-hashes.json.
// Run: npm run verify-vendor. Also exercised by tests/unit/vendor.test.mjs and CI.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

export function verifyVendor() {
  const { files } = JSON.parse(readFileSync(join(root, 'vendor-hashes.json'), 'utf8'));
  return Object.entries(files).map(([path, meta]) => {
    const actual = createHash('sha256').update(readFileSync(join(root, path))).digest('hex');
    return { path, version: meta.version, expected: meta.sha256, actual, ok: actual === meta.sha256 };
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const results = verifyVendor();
  for (const r of results) console.log(`${r.ok ? 'OK      ' : 'MISMATCH'} ${r.path} (${r.version})`);
  if (results.some(r => !r.ok)) { console.error('\nVendored file does not match the recorded official hash.'); process.exit(1); }
}
