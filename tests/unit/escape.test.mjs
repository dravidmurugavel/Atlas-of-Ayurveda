// Exercises the REAL escapeHtml from js/utils.js (SEC-05 / XSS defence).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escapeHtml } from '../../js/utils.js';

const hostile = [
  '<img src=x onerror=alert(1)>',
  '" onmouseover="alert(1)',
  "' onfocus='alert(1)",
  '</script><script>alert(1)</script>',
  '<svg/onload=alert(1)>',
  'javascript:alert(1)',
  '&lt;already&gt; & more',
];

test('no raw HTML-significant characters survive, in text or attribute context', () => {
  for (const p of hostile) {
    const out = escapeHtml(p);
    assert.doesNotMatch(out, /[<>"']/, `raw char left in output for ${JSON.stringify(p)} -> ${out}`);
  }
});

test('ampersands are escaped first (no double-decoding trick)', () => {
  assert.equal(escapeHtml('&lt;'), '&amp;lt;');
});

test('non-string and empty inputs are handled', () => {
  assert.equal(escapeHtml(), '');
  assert.equal(escapeHtml(42), '42');
  assert.equal(escapeHtml(null), 'null'); // documents current behaviour: callers must not pass null for blank
});

test('ordinary text, including non-ASCII, is unchanged', () => {
  assert.equal(escapeHtml('Ashoka\u2019s Second rock edict, 258\u2013257 BCE'), 'Ashoka\u2019s Second rock edict, 258\u2013257 BCE'.replace(/'/g, '&#39;'));
});
