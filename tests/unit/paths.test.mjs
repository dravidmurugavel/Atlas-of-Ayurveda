// The site must work from a sub-path (https://user.github.io/<repo>/), so no local reference may be
// root-absolute ("/js/app.js" would resolve to https://user.github.io/js/app.js and 404).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (p) => readFileSync(root + p, 'utf8');

test('HTML has no root-absolute local href/src (the 404 <base> is the one deliberate exception)', () => {
  for (const f of ['index.html', '404.html']) {
    const html = read(f).replace(/<base\b[^>]*>/gi, '');
    assert.doesNotMatch(html, /(?:href|src)=["']\/(?!\/)/, `${f} has a root-absolute reference`);
  }
});

test('CSS url() and JS fetch/import paths are relative', () => {
  for (const f of readdirSync(root + 'css')) assert.doesNotMatch(read('css/' + f), /url\(\s*['"]?\/(?!\/)/, `css/${f}`);
  for (const f of readdirSync(root + 'js')) assert.doesNotMatch(read('js/' + f), /(?:fetch|import)\(?\s*['"]\/(?!\/)|from\s+['"]\/(?!\/)/, `js/${f}`);
});

test('404.html declares a <base> so it works at any missing path', () => {
  assert.match(read('404.html'), /<base href="\/">/);
});
