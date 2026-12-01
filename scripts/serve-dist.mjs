// Tiny static server for dist/. If dist/_headers exists (static target) it APPLIES those real header rules,
// so what you preview (and what the browser tests run against) is the exact policy production sends.
// With the pages target there is no _headers; the CSP then arrives via the <meta> tag, as on GitHub Pages.
// Usage: npm run preview   (PORT=4173 by default)
import http from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('../', import.meta.url)), 'dist');
let headers = {};
if (existsSync(join(root, '_headers'))) {
  const block = readFileSync(join(root, '_headers'), 'utf8').split(/\n(?=\S)/).find(b => b.startsWith('/*\n'));
  headers = Object.fromEntries(block.split('\n').slice(1).filter(l => /^\s+\S+:/.test(l))
    .map(l => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
}
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.geojson': 'application/geo+json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain' };

http.createServer((req, res) => {
  let p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  let file = join(root, p);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  const ok = existsSync(file) && file.startsWith(root);
  if (!ok) file = join(root, '404.html');
  res.writeHead(ok ? 200 : 404, { ...headers, 'Content-Type': types[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
}).listen(Number(process.env.PORT) || 4173, () => console.log(`serving dist/ on http://localhost:${Number(process.env.PORT) || 4173} (${Object.keys(headers).length ? 'with production headers' : 'no _headers: CSP via <meta>'})`));
