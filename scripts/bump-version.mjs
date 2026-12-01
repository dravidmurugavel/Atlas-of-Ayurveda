#!/usr/bin/env node
// Cache-busting helper. The app has no bundler, so every local <link>/<script>/import carries an integer
// `?v=N` query that must change whenever a file changes (otherwise browsers keep serving stale JS/CSS,
// this caused real "I fixed it but nothing changed" confusion during development). This bumps ALL of
// them together so they can never disagree. Vendored libraries use semantic versions (?v=4.7.1) and are
// deliberately left alone, those change only when a library is upgraded (see docs/DEPENDENCIES.md).
//
//   npm run bump            # N -> N+1
//   node scripts/bump-version.mjs --to=40
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const INT_VERSION = /\?v=(\d+)(?![\d.])/g; // integer only: skips ?v=4.7.1

export const versionedFiles = () => ['index.html', ...readdirSync(join(root, 'js')).filter(f => f.endsWith('.js')).map(f => `js/${f}`)];

export function currentVersions() {
  const found = new Set();
  for (const f of versionedFiles()) for (const m of readFileSync(join(root, f), 'utf8').matchAll(INT_VERSION)) found.add(Number(m[1]));
  return [...found].sort((a, b) => a - b);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const versions = currentVersions();
  if (versions.length !== 1) { console.error(`Versions are inconsistent (${versions.join(', ')}). Fix by hand once, then re-run.`); process.exit(1); }
  const to = Number((process.argv.find(a => a.startsWith('--to=')) || '').split('=')[1]) || versions[0] + 1;
  let n = 0;
  for (const f of versionedFiles()) {
    const path = join(root, f), src = readFileSync(path, 'utf8');
    const out = src.replace(INT_VERSION, () => { n++; return `?v=${to}`; });
    if (out !== src) writeFileSync(path, out);
  }
  console.log(`?v=${versions[0]} -> ?v=${to} (${n} references updated)`);
}
