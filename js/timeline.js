import { state, setState } from './state.js?v=35';
import { formatYear } from './utils.js?v=35';

const BUCKET_COUNT = 32;
const COMMIT_DELAY_MS = 350;

let domain = null; // [min, max] year of the dataset
let histogramEl, minInputEl, maxInputEl, labelEl, noteEl, sliderEl;
let onCommit = () => {};
let commitTimer = null;

/**
 * The chronology panel: a histogram of the dataset by period and a two-handle range slider.
 * Choosing a period (by dragging a handle, using the arrow keys, or clicking a bar) filters the
 * app, and, once the choice settles, `onCommit` is called so the map can be re-framed to show
 * every matching source rather than whatever happened to be in view.
 */
export function initTimeline({ histogramElement, minInput, maxInput, labelElement, noteElement, records, onCommit: commit }) {
  histogramEl = histogramElement;
  minInputEl = minInput;
  maxInputEl = maxInput;
  labelEl = labelElement;
  noteEl = noteElement || null;
  sliderEl = minInput.parentElement;
  onCommit = commit || (() => {});

  const years = records.map(r => r.timePeriodYear).filter(y => y != null);
  if (!years.length) {
    histogramEl.parentElement.parentElement.style.display = 'none';
    return;
  }
  domain = [Math.min(...years), Math.max(...years)];
  state.yearRange = domain;
  state.activeYearRange = domain;

  minInputEl.min = maxInputEl.min = Math.floor(domain[0]);
  minInputEl.max = maxInputEl.max = Math.ceil(domain[1]);
  minInputEl.value = Math.floor(domain[0]);
  maxInputEl.value = Math.ceil(domain[1]);

  renderHistogram(records);
  updateLabel();
  updateStacking();

  // The handles may touch but never cross: the one being dragged stops at the other. (An earlier
  // version swapped the two values when they crossed, which left each thumb on the opposite side
  // from its label and made the control feel unpredictable.)
  const onSlide = (e) => {
    let lo = Number(minInputEl.value);
    let hi = Number(maxInputEl.value);
    if (lo > hi) {
      if (e.target === minInputEl) { lo = hi; minInputEl.value = lo; }
      else { hi = lo; maxInputEl.value = hi; }
    }
    setRange(lo, hi);
  };
  for (const input of [minInputEl, maxInputEl]) {
    input.addEventListener('input', onSlide);
    input.addEventListener('change', () => scheduleCommit());   // fires on release / each key press
  }

  // Clicking a bar selects exactly that bar's period; clicking the selected bar again clears it.
  histogramEl.addEventListener('click', (e) => {
    const col = e.target.closest('.timeline-col');
    if (!col) return;
    const [lo, hi] = bucketBounds(Number(col.dataset.idx));
    if (isBucketSelected(lo, hi)) resetTimeline();
    else setRange(lo, hi, { syncInputs: true });
    scheduleCommit(0);
  });
}

/** Period covered by bar `i`. Bars are half-open ([lo, hi)), so the upper edge stops just short of
 * the next bar's first year; the last bar includes the dataset's final year. */
function bucketBounds(i) {
  const [dlo, dhi] = domain;
  const span = Math.max(dhi - dlo, 1);
  const lo = dlo + (i / BUCKET_COUNT) * span;
  const hi = i === BUCKET_COUNT - 1 ? dhi : dlo + ((i + 1) / BUCKET_COUNT) * span - 1e-6;
  return [lo, hi];
}

function isBucketSelected(lo, hi) {
  const [a, b] = state.activeYearRange;
  return Math.abs(a - lo) < 1 && Math.abs(b - hi) < 1;
}

function setRange(lo, hi, { syncInputs = false } = {}) {
  if (syncInputs) {
    minInputEl.value = Math.round(lo);
    maxInputEl.value = Math.round(hi);
  }
  setState({ activeYearRange: [lo, hi] }, { source: 'timeline' });
  updateLabel();
  updateStacking();
}

/** Calls onCommit once the choice has settled (debounced so holding an arrow key does not fire a
 * camera move per step). */
function scheduleCommit(delay = COMMIT_DELAY_MS) {
  clearTimeout(commitTimer);
  commitTimer = setTimeout(() => onCommit(), delay);
}

/** When both handles sit at the same spot the top one hides the other. Raise whichever can still
 * move away: the lower handle when they meet in the upper half, otherwise the upper handle. */
function updateStacking() {
  const mid = (Number(minInputEl.min) + Number(minInputEl.max)) / 2;
  sliderEl.classList.toggle('min-on-top', Number(minInputEl.value) > mid);
}

/** Re-renders the histogram bars against the current type/region/search
 * selection (ignoring the year range itself, to avoid a feedback loop),
 * called whenever those filters change, so the chronology view stays in
 * sync with the rest of the app instead of always showing the full
 * dataset's shape regardless of what is filtered elsewhere. */
export function refreshHistogram(records) {
  if (!domain) return;
  renderHistogram(records);
  highlightBuckets();
}

function renderHistogram(records) {
  const [lo, hi] = domain;
  const span = Math.max(hi - lo, 1);
  const buckets = new Array(BUCKET_COUNT).fill(0);
  records.forEach(r => {
    if (r.timePeriodYear == null) return;
    const idx = Math.min(BUCKET_COUNT - 1, Math.floor(((r.timePeriodYear - lo) / span) * BUCKET_COUNT));
    buckets[idx]++;
  });
  const max = Math.max(...buckets, 1);
  histogramEl.innerHTML = buckets.map((c, i) => {
    const h = Math.max(2, Math.round((c / max) * 100));
    const [blo, bhi] = bucketBounds(i);
    const label = `${formatYear(blo)} to ${formatYear(bhi)}: ${c} source${c === 1 ? '' : 's'}`;
    // The column (full height) is the click target; the bar inside it only draws the count. An empty
    // period would otherwise be a 2 px sliver nobody could hit.
    return `<div class="timeline-col" data-idx="${i}" title="${label}"><div class="timeline-bar" style="height:${h}%"></div></div>`;
  }).join('');
}

function highlightBuckets() {
  const [lo, hi] = state.activeYearRange;
  histogramEl.querySelectorAll('.timeline-col').forEach(col => {
    const [blo, bhi] = bucketBounds(Number(col.dataset.idx));
    col.firstElementChild.classList.toggle('active', bhi >= lo && blo <= hi);
  });
}

function updateLabel() {
  const [lo, hi] = state.activeYearRange;
  labelEl.textContent = `${formatYear(lo)} \u2013 ${formatYear(hi)}`;
  highlightBuckets();
}

/** Says plainly what a selected period leaves out, so a smaller result is never a mystery. */
export function updateTimelineNote(undatedHidden) {
  if (!noteEl) return;
  noteEl.textContent = undatedHidden > 0
    ? `${undatedHidden} undated source${undatedHidden === 1 ? ' is' : 's are'} hidden while a period is selected.`
    : '';
}

export function resetTimeline() {
  if (!domain) return;
  clearTimeout(commitTimer);
  minInputEl.value = Math.floor(domain[0]);
  maxInputEl.value = Math.ceil(domain[1]);
  setState({ activeYearRange: domain }, { source: 'timeline' });
  updateLabel();
  updateStacking();
}
