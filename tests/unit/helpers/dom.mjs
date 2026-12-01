// Shared helpers for tests that run the REAL front-end modules against a REAL DOM (jsdom) and the
// REAL dataset. No mocks of the code under test.
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { currentVersions } from '../../../scripts/bump-version.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));

/** index.html's markup (scripts stripped) as a live DOM, exposed as the globals the modules expect. */
export function installDom() {
  const html = readFileSync(root + 'index.html', 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
  const dom = new JSDOM(html, { pretendToBeVisual: true });
  const { window } = dom;
  // Report "prefers reduced motion" so number tweening sets values immediately instead of animating.
  window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
  Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement });
  return dom;
}

/**
 * Loads an app module under the SAME URL the app itself uses (with its ?v= cache-busting query).
 * Node treats `state.js` and `state.js?v=33` as two separate module instances, so a test that
 * imported `state.js` directly would silently get its own copy of the state, not the one the
 * modules under test share. The version is read from the bump tool so this never goes stale.
 */
export function loadModule(name) {
  return import(`../../../js/${name}.js?v=${currentVersions()[0]}`);
}

export function loadData() {
  const geojson = JSON.parse(readFileSync(root + 'data/atlas.geojson', 'utf8'));
  return {
    geojson,
    features: geojson.features.filter((f) => f.geometry),
    records: geojson.features.map((f) => f.properties),
  };
}
