#!/usr/bin/env node
// Assembles the PUBLIC site into dist/, only what the running app needs. Excluded on purpose:
// tools/, data/source/ (build-time inputs), docs, tests, package files, the og-image SVG source.
//
//   node scripts/build-dist.mjs [--target=static|pages]
//   SITE_URL=https://user.github.io/repo node scripts/build-dist.mjs --target=pages
//
// Targets
//   static (default)  Hosts that can send response headers (Netlify, Cloudflare Pages, Vercel, Nginx...).
//                     Ships `_headers` (read by Netlify/Cloudflare; Vercel/Nginx use their own config).
//   pages             GitHub Pages, which cannot send custom headers. Instead the Content-Security-Policy
//                     is injected as a <meta> tag, derived from the SAME `_headers` file so the two can
//                     never drift. (frame-ancestors is not honoured in <meta>, so it is dropped.)
//
// SITE_URL replaces the https://REPLACE-WITH-YOUR-DOMAIN placeholder in index.html (canonical / Open
// Graph), robots.txt and sitemap.xml, and sets the <base> of 404.html. Without it, placeholders stay
// (fine for local use; `LAUNCH_CHECK=1 npm test` fails until it is set).
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const PLACEHOLDER = 'https://REPLACE-WITH-YOUR-DOMAIN';

/** Headers from the `/*` block of `_headers`, the single source of truth for response headers. */
export function readGlobalHeaders(rootDir = root) {
  const block = readFileSync(join(rootDir, '_headers'), 'utf8').split(/\n(?=\S)/).find(b => b.startsWith('/*\n'));
  if (!block) throw new Error('_headers has no /* block');
  return Object.fromEntries(block.split('\n').slice(1).filter(l => /^\s+\S+:/.test(l))
    .map(l => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
}

/** CSP as it can be expressed in a <meta> tag (frame-ancestors is ignored there, so drop it). */
export function cspForMeta(csp) {
  return csp.split(';').map(d => d.trim()).filter(d => d && !d.startsWith('frame-ancestors')).join('; ');
}

export function buildDist({ target = 'static', siteUrl = '', outDir = join(root, 'dist') } = {}) {
  if (!['static', 'pages'].includes(target)) throw new Error(`unknown target "${target}" (use static or pages)`);
  const site = siteUrl.replace(/\/+$/, '');

  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(join(outDir, 'data'), { recursive: true });
  for (const p of ['index.html', '404.html', 'robots.txt', 'sitemap.xml', 'LICENSE', 'NOTICE', 'css', 'js', 'vendor'])
    cpSync(join(root, p), join(outDir, p), { recursive: true });
  cpSync(join(root, 'assets'), join(outDir, 'assets'), { recursive: true, filter: s => !s.endsWith('og-source.svg') });
  for (const p of ['data/atlas.geojson', 'data/build_report.json']) cpSync(join(root, p), join(outDir, p));

  const edit = (file, fn) => { const f = join(outDir, file); writeFileSync(f, fn(readFileSync(f, 'utf8'))); };

  if (site) {
    for (const f of ['index.html', 'robots.txt', 'sitemap.xml']) edit(f, s => s.replaceAll(PLACEHOLDER, site));
    edit('404.html', s => s.replace('<base href="/">', `<base href="${site}/">`));
  }

  if (target === 'static') {
    cpSync(join(root, '_headers'), join(outDir, '_headers'));
  } else {
    writeFileSync(join(outDir, '.nojekyll'), '');
    const meta = `<meta http-equiv="Content-Security-Policy" content="${cspForMeta(readGlobalHeaders()['Content-Security-Policy'])}">`;
    for (const f of ['index.html', '404.html'])
      edit(f, s => { if (!s.includes('<meta charset="UTF-8">')) throw new Error(`${f}: no charset meta to anchor the CSP`); return s.replace('<meta charset="UTF-8">', `<meta charset="UTF-8">\n${meta}`); });
  }
  return { outDir, target, site };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const target = (process.argv.find(a => a.startsWith('--target=')) || '--target=static').split('=')[1];
  const { outDir, site } = buildDist({ target, siteUrl: process.env.SITE_URL || '' });
  console.log(`dist/ built (target: ${target}${site ? `, site: ${site}` : ''}) -> ${outDir}`);
  if (!site) console.warn(`note: SITE_URL not set, ${PLACEHOLDER} placeholders remain (set SITE_URL for a real deployment).`);
}
