// `npm audit` with an explicit, time-boxed allowlist (audit-allowlist.json).
// Fails on: any advisory not allowlisted, or any allowlist entry past its expiry date.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const allow = JSON.parse(readFileSync(new URL('../audit-allowlist.json', import.meta.url), 'utf8')).allow;
const today = new Date().toISOString().slice(0, 10);

let raw;
try { raw = execFileSync('npm', ['audit', '--omit=dev', '--json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); }
catch (e) { raw = e.stdout; } // npm audit exits non-zero when it finds anything
const report = JSON.parse(raw);
if (report.error) { console.error('npm audit failed to run:', report.error.summary || report.error); process.exit(2); }

const found = [];
for (const v of Object.values(report.vulnerabilities || {}))
  for (const via of v.via) if (typeof via === 'object') found.push({ id: via.url.split('/').pop(), pkg: v.name, sev: via.severity, title: via.title });

let failed = false;
for (const a of found) {
  const entry = allow.find(x => x.id === a.id);
  if (!entry) { console.error(`FAIL  not allowlisted: ${a.id} (${a.sev}) ${a.pkg}, ${a.title}`); failed = true; }
  else if (entry.expires < today) { console.error(`FAIL  allowlist EXPIRED ${entry.expires}: ${a.id} (${a.pkg}), fix it or consciously renew with a new reason`); failed = true; }
  else console.log(`WARN  tolerated until ${entry.expires}: ${a.id} (${a.sev}) ${a.pkg}`);
}
for (const e of allow) if (!found.some(a => a.id === e.id)) console.log(`NOTE  allowlist entry no longer reported, remove it: ${e.id}`);
if (!found.length) console.log('No advisories reported.');
process.exit(failed ? 1 : 0);
