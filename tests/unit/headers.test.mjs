// SEC-02 / SEC-03 / SEC-04: the shipped hosting config must stay correct AND stay
// compatible with what the app actually loads. Static checks only, the real proof
// is tests/browser/csp.spec.mjs, which needs a browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (p) => readFileSync(fileURLToPath(new URL(`../../${p}`, import.meta.url)), 'utf8');

function netlifyGlobalHeaders() {
  const block = read('_headers').split(/\n(?=\S)/).find(b => b.startsWith('/*\n'));
  assert.ok(block, '_headers has no /* block');
  return Object.fromEntries(block.split('\n').slice(1).filter(l => /^\s+\S+:/.test(l))
    .map(l => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
}
function vercelGlobalHeaders() {
  const blk = JSON.parse(read('vercel.json')).headers.find(h => h.source === '/(.*)');
  return Object.fromEntries(blk.headers.map(h => [h.key, h.value]));
}
const parseCsp = (csp) => Object.fromEntries(csp.split(';').map(s => s.trim()).filter(Boolean)
  .map(d => { const [name, ...vals] = d.split(/\s+/); return [name, vals]; }));

const REQUIRED = ['Content-Security-Policy', 'X-Frame-Options', 'Strict-Transport-Security',
  'X-Content-Type-Options', 'Referrer-Policy', 'Permissions-Policy'];

test('Netlify/Cloudflare and Vercel configs carry the same required headers, with identical values', () => {
  const n = netlifyGlobalHeaders(), v = vercelGlobalHeaders();
  for (const h of REQUIRED) {
    assert.ok(n[h], `_headers missing ${h}`);
    assert.ok(v[h], `vercel.json missing ${h}`);
    assert.equal(n[h], v[h], `${h} differs between _headers and vercel.json`);
  }
});

test('CSP: strict script policy, no wildcards, clickjacking and plugin lockdown', () => {
  const csp = parseCsp(netlifyGlobalHeaders()['Content-Security-Policy']);
  assert.deepEqual(csp['script-src'], ["'self'"], 'script-src must be exactly self (no unsafe-inline/unsafe-eval)');
  assert.deepEqual(csp['frame-ancestors'], ["'none'"]);
  assert.deepEqual(csp['object-src'], ["'none'"]);
  assert.deepEqual(csp['base-uri'], ["'self'"]);
  assert.deepEqual(csp['form-action'], ["'none'"]);
  for (const [name, vals] of Object.entries(csp))
    for (const val of vals) assert.ok(val !== '*' && !val.startsWith('http:'), `${name} allows ${val}`);
});

test('CSP allows what MapLibre 4.7.1 needs (blob worker, blob/data images). SEC-02', () => {
  const csp = parseCsp(netlifyGlobalHeaders()['Content-Security-Policy']);
  assert.ok(csp['worker-src']?.includes('blob:'), 'worker-src must allow blob: (MapLibre 4.x starts its worker from a blob URL)');
  assert.ok(csp['child-src']?.includes('blob:'), 'child-src blob: (older Safari worker fallback)');
  assert.ok(csp['img-src'].includes('blob:') && csp['img-src'].includes('data:'));
});

test('every https origin in js/config.js is allowed by connect-src', () => {
  const csp = parseCsp(netlifyGlobalHeaders()['Content-Security-Policy']);
  // Strip comments first: URLs in prose comments are documentation, not fetch targets.
  const code = read('js/config.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  const origins = [...new Set(code.match(/https:\/\/[^/'"\s]+/g) || [])];
  assert.ok(origins.length > 0, 'expected at least the basemap origin');
  for (const o of origins) assert.ok(csp['connect-src'].includes(o), `${o} is used by the app but not in connect-src`);
});

test('HTML has no inline scripts, inline event handlers or javascript: URLs (CSP script-src self depends on it)', () => {
  for (const file of ['index.html', '404.html']) {
    const html = read(file);
    for (const m of html.matchAll(/<script\b([^>]*)>/gi)) assert.match(m[1], /\bsrc=/, `${file}: inline <script>`);
    assert.doesNotMatch(html, /\son[a-z]+\s*=\s*["']/i, `${file}: inline event handler`);
    assert.doesNotMatch(html, /javascript:/i, `${file}: javascript: URL`);
  }
});

test('SEC-04: /vendor/* is cached immutable, so every vendor reference MUST be versioned', () => {
  assert.match(read('_headers'), /\/vendor\/\*\n\s+Cache-Control:.*immutable/);
  const refs = [...read('index.html').matchAll(/(?:href|src)="(vendor\/[^"]+)"/g)].map(m => m[1]);
  assert.ok(refs.length >= 4);
  for (const r of refs) assert.match(r, /\?v=[\w.-]+$/, `${r} is immutable-cached but has no version`);
});
