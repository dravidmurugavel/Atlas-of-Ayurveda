// Minimal observable state store. Deliberately not a framework, the app is
// small enough that a plain pub/sub object keeps things simple and dependency-free.

const listeners = new Set();

export const state = {
  allRecords: [],       // every record's properties (with or without geometry)
  activeTypes: new Set(),   // empty set = "all types"
  activeRegions: new Set(), // empty set = "all regions"
  yearRange: null,          // [minYear, maxYear] bounds of the dataset
  activeYearRange: null,    // current filter range, same shape
  searchQuery: '',
  selectedId: null,
  theme: 'day',
};

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function notify(change = {}) {
  for (const fn of listeners) fn(change);
}

export function setState(partial, change = {}) {
  Object.assign(state, partial);
  notify(change);
}

/**
 * Returns records passing the current search/type/region/year filters.
 * This is the single source of truth for "what's currently visible",
 * the map, list, and stats panel all derive from this.
 */
export function getFilteredRecords() {
  return filterRecords({ includeYearRange: true });
}

/**
 * Same as getFilteredRecords but ignores the active year range, used by
 * the chronology histogram itself, which needs to show the time
 * distribution of the current type/region/search selection, not shrink
 * to whatever range the histogram's own sliders currently express.
 */
export function getFilteredRecordsIgnoringYearRange() {
  return filterRecords({ includeYearRange: false });
}

/** True when the chosen period is narrower than the dataset's full span. */
export function isYearRangeNarrowed() {
  const full = state.yearRange;
  const cur = state.activeYearRange;
  return !!(full && cur && (cur[0] > full[0] || cur[1] < full[1]));
}

function filterRecords({ includeYearRange }) {
  const q = state.searchQuery.trim().toLowerCase();
  // With the full span selected nothing is filtered by date, so undated sources are shown. As soon
  // as a period is chosen they cannot belong to it, so they are left out (the timeline says so)
  // instead of appearing in every period, which made results look wrong for any selection.
  const byPeriod = includeYearRange && isYearRangeNarrowed();
  const [lo, hi] = byPeriod ? state.activeYearRange : [0, 0];
  return state.allRecords.filter(r => {
    if (state.activeTypes.size && !state.activeTypes.has(r.resourceType)) return false;
    if (state.activeRegions.size && !state.activeRegions.has(r.region)) return false;
    if (byPeriod && (r.timePeriodYear == null || r.timePeriodYear < lo || r.timePeriodYear > hi)) return false;
    if (q) {
      const hay = `${r.name} ${r.description} ${r.locationDisplay} ${r.place || ''} ${r.region || ''} ${r.resourceType}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
