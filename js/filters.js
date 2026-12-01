import { state, setState } from './state.js?v=35';
import { resourceTypeColors } from './config.js?v=35';
import { escapeHtml } from './utils.js?v=35';

export function initFilters({ typeEl, regionEl, records, onRegionsChange }) {
  const types = uniqueSorted(records.map(r => r.resourceType));
  const regions = uniqueSorted(records.map(r => r.region).filter(Boolean));
  const colors = resourceTypeColors(state.theme);

  typeEl.innerHTML = types.map(t => chipHtml(t, colors[t] || colors.Other)).join('');
  regionEl.innerHTML = regions.map(r => chipHtml(r)).join('');

  typeEl.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    toggleSetValue(state.activeTypes, chip.dataset.value);
    chip.setAttribute('aria-pressed', state.activeTypes.has(chip.dataset.value) ? 'true' : 'false');
    setState({}, { source: 'filters' });
  });

  regionEl.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    toggleSetValue(state.activeRegions, chip.dataset.value);
    chip.setAttribute('aria-pressed', state.activeRegions.has(chip.dataset.value) ? 'true' : 'false');
    setState({}, { source: 'filters' });
    if (onRegionsChange) onRegionsChange(state.activeRegions);
  });
}

/** Re-colors existing type chips after a theme switch without rebuilding them
 * (rebuilding would drop the aria-pressed / active-filter state mid-interaction). */
export function refreshChipColors(typeEl) {
  const colors = resourceTypeColors(state.theme);
  typeEl.querySelectorAll('.chip[data-value]').forEach(chip => {
    const dot = chip.querySelector('.dot');
    if (dot) dot.style.background = colors[chip.dataset.value] || colors.Other;
  });
}

export function clearFilters(typeEl, regionEl, onRegionsChange) {
  state.activeTypes.clear();
  state.activeRegions.clear();
  [typeEl, regionEl].forEach(el => {
    el.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', 'false'));
  });
  if (onRegionsChange) onRegionsChange(state.activeRegions);
}

function toggleSetValue(set, value) {
  if (set.has(value)) set.delete(value); else set.add(value);
}

function uniqueSorted(arr) {
  return [...new Set(arr)].sort();
}

function chipHtml(value, color) {
  const dot = color ? `<span class="dot" style="background:${color}"></span>` : '';
  return `<button class="chip" type="button" role="switch" aria-pressed="false" data-value="${escapeHtml(value)}">${dot}${escapeHtml(value)}</button>`;
}
