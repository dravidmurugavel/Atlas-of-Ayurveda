import { state, setState, getFilteredRecords } from './state.js?v=35';
import { debounce, escapeHtml } from './utils.js?v=35';

let onPickCallback = () => {};
let searchInput = null;
let searchResults = null;
const MAX_DROPDOWN_RESULTS = 20;

export function initSearch({ inputEl, resultsEl, onPick }) {
  onPickCallback = onPick;
  searchInput = inputEl;
  searchResults = resultsEl;

  // Reads the box when it fires, not when the key was pressed: otherwise pressing Reset inside the
  // debounce window would let the old text re-apply itself a moment later.
  const runSearch = debounce(() => {
    setState({ searchQuery: inputEl.value }, { source: 'search' });
    renderResults(inputEl, resultsEl);
  }, 150);

  inputEl.addEventListener('input', () => runSearch());
  inputEl.addEventListener('focus', () => renderResults(inputEl, resultsEl));
  document.addEventListener('click', (e) => {
    if (!resultsEl.contains(e.target) && e.target !== inputEl) {
      resultsEl.classList.remove('open');
    }
  });
  inputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { resultsEl.classList.remove('open'); inputEl.blur(); }
  });
}

/** Empties the search box and its results, and removes the search from the filters. */
export function clearSearch() {
  if (!searchInput) return;
  searchInput.value = '';
  searchResults.classList.remove('open');
  searchResults.innerHTML = '';
  setState({ searchQuery: '' }, { source: 'search' });
}

function renderResults(inputEl, resultsEl) {
  const q = state.searchQuery.trim();
  if (!q) { resultsEl.classList.remove('open'); resultsEl.innerHTML = ''; return; }

  const all = getFilteredRecords();
  const matches = all.slice(0, MAX_DROPDOWN_RESULTS);
  if (!matches.length) {
    resultsEl.innerHTML = `<div class="search-result-item" role="status">No sources match &ldquo;${escapeHtml(q)}&rdquo;.</div>`;
    resultsEl.classList.add('open');
    return;
  }

  resultsEl.innerHTML = matches.map(r => `
    <button class="search-result-item" type="button" data-id="${escapeHtml(r.id)}">
      <span class="rname">${escapeHtml(r.name)}</span>
      <span class="rmeta">${escapeHtml(r.resourceType)} &middot; ${escapeHtml(r.timePeriodDisplay || 'Not recorded')} &middot; ${escapeHtml(r.region || r.locationDisplay.slice(0, 40))}</span>
    </button>
  `).join('') + (all.length > matches.length
    ? `<div class="search-result-note" role="status">Showing the first ${matches.length} of ${all.length} matches. The explorer list shows every match.</div>`
    : '');
  resultsEl.classList.add('open');

  resultsEl.querySelectorAll('.search-result-item[data-id]').forEach(btn => {
    btn.addEventListener('click', () => {
      onPickCallback(btn.dataset.id);
      resultsEl.classList.remove('open');
    });
  });
}
