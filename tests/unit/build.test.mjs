// The build output: only public files, correct per-target headers/CSP, and SITE_URL handling.
// Builds into a temp dir, so it never touches your dist/.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PLACEHOLDER, buildDist, cspForMeta, readGlobalHeaders } from '../../scripts/build-dist.mjs';

const SITE = 'https://example.github.io/atlas-of-ayurveda';
let tmp;
before(() => { tmp = mkdtempSync(join(tmpdir(), 'atlas-build-')); });
after(() => rmSync(tmp, { recursive: true, force: true }));
const build = (name, opts) => { const outDir = join(tmp, name); buildDist({ outDir, ...opts }); return outDir; };
const read = (dir, f) => readFileSync(join(dir, f), 'utf8');

test('static build publishes only public files', () => {
  const d = build('static', { target: 'static' });
  for (const p of ['index.html', '404.html', '_headers', 'LICENSE', 'NOTICE', 'robots.txt', 'sitemap.xml', 'data/atlas.geojson', 'css/main.css', 'js/app.js', 'vendor/maplibre-gl.js', 'assets/fonts/Fraunces-Variable.woff2'])
    assert.ok(existsSync(join(d, p)), `${p} should be published`);
  for (const p of ['tools', 'data/source', 'docs', 'tests', 'scripts', '.github', 'package.json', 'package-lock.json', 'netlify.toml', 'vercel.json', 'SECURITY.md', 'assets/og-source.svg', 'vendor/turf.min.js', '.nojekyll'])
    assert.ok(!existsSync(join(d, p)), `${p} must NOT be published (static target)`);
});

test('pages build: no _headers, .nojekyll present, CSP delivered via <meta> BEFORE any script/stylesheet', () => {
  const d = build('pages', { target: 'pages' });
  assert.ok(!existsSync(join(d, '_headers')), '_headers is meaningless (and would be publicly served) on GitHub Pages');
  assert.ok(existsSync(join(d, '.nojekyll')));
  const html = read(d, 'index.html');
  const meta = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
  assert.ok(meta, 'CSP <meta> missing');
  assert.ok(html.indexOf(meta[0]) < html.search(/<link rel="stylesheet"|<script/), 'CSP meta must precede resources it governs');
  assert.ok(existsSync(join(d, '404.html')) && /Content-Security-Policy/.test(read(d, '404.html')));
});

test('pages CSP meta equals the header CSP minus frame-ancestors (single source of truth, no drift)', () => {
  const headerCsp = readGlobalHeaders()['Content-Security-Policy'];
  const meta = read(build('pages2', { target: 'pages' }), 'index.html').match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  assert.equal(meta, cspForMeta(headerCsp));
  assert.doesNotMatch(meta, /frame-ancestors/, 'frame-ancestors is ignored in <meta> and only logs a console warning');
  assert.match(meta, /worker-src 'self' blob:/, 'MapLibre needs the blob worker allowance');
  assert.match(meta, /script-src 'self'(;|$)/);
});

test('SITE_URL replaces every placeholder and sets the 404 <base>', () => {
  const d = build('site', { target: 'static', siteUrl: `${SITE}/` }); // trailing slash tolerated
  for (const f of ['index.html', 'robots.txt', 'sitemap.xml']) assert.ok(!read(d, f).includes(PLACEHOLDER), `${f} still has the placeholder`);
  assert.match(read(d, 'index.html'), new RegExp(`<link rel="canonical" href="${SITE}/">`));
  assert.match(read(d, 'sitemap.xml'), new RegExp(`<loc>${SITE}/</loc>`));
  assert.match(read(d, '404.html'), new RegExp(`<base href="${SITE}/">`));
});

test('without SITE_URL the placeholders stay, so a launch can be blocked on them', () => {
  assert.ok(read(build('nosite', {}), 'index.html').includes(PLACEHOLDER));
});

test('unknown target is rejected', () => assert.throws(() => buildDist({ target: 'nope', outDir: join(tmp, 'x') }), /unknown target/));

// Opt-in: LAUNCH_CHECK=1 npm test, for CI/deploy jobs that set SITE_URL via the environment.
test('launch: no placeholders in the public output', { skip: !process.env.LAUNCH_CHECK && 'set LAUNCH_CHECK=1 (and SITE_URL) to enforce' }, () => {
  const d = build('launch', { target: 'static', siteUrl: process.env.SITE_URL || '' });
  for (const f of ['index.html', 'robots.txt', 'sitemap.xml'])
    assert.ok(!read(d, f).includes(PLACEHOLDER), `${f} still has the domain placeholder, set SITE_URL`);
});
