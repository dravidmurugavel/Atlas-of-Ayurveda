// SEC-02 / SEC-01: the proof that matters and that static checks cannot give, in a real browser,
// under the PRODUCTION headers, the map loads with zero CSP violations and attribution is first-party.
// Needs internet (OpenFreeMap tiles). Run: npm run test:browser
import { test, expect } from '@playwright/test';

test('map loads under the enforced CSP with zero violations; attribution is static', async ({ page }) => {
  const consoleErrors = [];
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', e =>
      window.__cspViolations.push(`${e.violatedDirective} blocked ${e.blockedURI}`));
  });
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', e => consoleErrors.push(String(e)));

  const res = await page.goto('/');
  // static target: CSP arrives as a response header; pages target (GitHub Pages): as a <meta> tag.
  const policy = res.headers()['content-security-policy']
    ?? await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(policy).toContain("worker-src 'self' blob:");

  await expect(page.locator('#loading-screen')).toBeHidden({ timeout: 45_000 });
  await expect(page.locator('#map canvas.maplibregl-canvas')).toBeVisible();
  await page.waitForTimeout(3_000); // let the worker, sprites, glyphs and first tiles load

  expect(await page.evaluate(() => window.__cspViolations)).toEqual([]);
  expect(consoleErrors.filter(e => /content security policy|refused to|violat/i.test(e))).toEqual([]);

  // SEC-01 layer A: MapLibre's own (unsanitized-innerHTML) attribution control must not exist.
  await expect(page.locator('.maplibregl-ctrl-attrib')).toHaveCount(0);
  await expect(page.locator('.map-attribution')).toBeVisible();
  await expect(page.locator('.map-attribution a')).toHaveCount(3);
});
