import { loadAtlasData } from './loader.js?v=35';
import { state, setState, subscribe, getFilteredRecords, getFilteredRecordsIgnoringYearRange, isYearRangeNarrowed } from './state.js?v=35';
import * as Atlas from './atlas.js?v=35';
import { initFilters, clearFilters, refreshChipColors } from './filters.js?v=35';
import { initSearch, clearSearch } from './search.js?v=35';
import { initTimeline, resetTimeline, refreshHistogram, updateTimelineNote } from './timeline.js?v=35';
import { initSidebar, renderSidebar } from './sidebar.js?v=35';
import { initDetailPanel, showDetail, hideDetail } from './panels.js?v=35';
import { initChart, updateChart } from './charts.js?v=35';
import { runLoadingSequence, animateThemeSwitch } from './animations.js?v=35';
import { ICONS, trapFocus } from './utils.js?v=35';
import { createActions } from './actions.js?v=35';
import { initTour, startTour, stopTour, isActive as isTourActive, countTourableStops } from './tour.js?v=35';

// Global safety net for anything that goes wrong after the app has already
// loaded successfully (a click-handler exception, a rejected promise from
// some later interaction), without this, such errors fail completely
// silently from the visitor's point of view; console.error at least gets
// them into any error-monitoring tool wired up to capture console output,
// and into DevTools for anyone who happens to have it open.
window.addEventListener('error', (e) => {
  console.error('Unhandled error:', e.error || e.message);
});
window.addEventListener('unhandledrejection', (e) => {
  console.error('Unhandled promise rejection:', e.reason);
});

async function main() {
  injectIcons();

  // Start the map loading its tiles immediately, at the same time as the
  // data fetch below, these are two independent network operations that
  // were previously serialized (fetch data, THEN create the map), which
  // meant tile loading didn't even begin until the data request finished.
  Atlas.initAtlas({
    container: 'map',
    theme: state.theme,
    onSelect: (id) => selectRecord(id),
  });

  const { geojson, withGeometry, all } = await loadAtlasData();
  state.allRecords = all;
  Atlas.setInitialData(withGeometry);

  let featuresById = new Map(withGeometry.map(f => [f.properties.id, f]));

  // --- Filters -----------------------------------------------------------
  initFilters({
    typeEl: document.getElementById('type-filters'),
    regionEl: document.getElementById('region-filters'),
    records: all,
    onRegionsChange: (activeRegions) => zoomToActiveRegions(activeRegions),
  });

  function zoomToActiveRegions(activeRegions) {
    if (!activeRegions.size) { Atlas.resetView(); return; }
    const matching = withGeometry.filter(f => activeRegions.has(f.properties.region));
    Atlas.fitToFeatures(matching);
  }

  // --- Search --------------------------------------------------------------
  initSearch({
    inputEl: document.getElementById('search-input'),
    resultsEl: document.getElementById('search-results'),
    onPick: (id) => selectRecord(id),
  });

  // --- Timeline --------------------------------------------------------------
  initTimeline({
    histogramElement: document.getElementById('timeline-histogram'),
    minInput: document.getElementById('timeline-min'),
    maxInput: document.getElementById('timeline-max'),
    labelElement: document.getElementById('timeline-label'),
    noteElement: document.getElementById('timeline-note'),
    records: all,
    onCommit: () => showAllMatches(),
  });

  // --- Sidebar / list --------------------------------------------------------
  initSidebar({
    listElement: document.getElementById('record-list'),
    statTotal: document.getElementById('stat-total'),
    statVisible: document.getElementById('stat-visible'),
    onPick: (id) => selectRecord(id),
  });

  // --- Detail panel ------------------------------------------------------------
  initDetailPanel({
    panelEl: document.getElementById('detail-panel'),
    bodyEl: document.getElementById('detail-body'),
    closeBtn: document.getElementById('detail-close'),
    features: withGeometry,
    onSelect: (id) => selectRecord(id),
    statement: geojson.sourceStatement || '',
  });

  // --- Chart -----------------------------------------------------------------
  if (typeof Chart !== 'undefined') initChart(document.getElementById('type-chart'));

  // --- Virtual tour ------------------------------------------------------------
  const startTourBtn = document.getElementById('start-tour');
  initTour({
    atlas: {
      tourFlyTo: Atlas.tourFlyTo,
      tourPulseAt: Atlas.tourPulseAt,
      endTourView: Atlas.endTourView,
      selectFeature: Atlas.selectFeature,
      onUserInteractionStart: Atlas.onUserInteractionStart,
    },
    appEl: document.getElementById('app'),
    panel: document.getElementById('tour-panel'),
    exitBtn: document.getElementById('tour-exit'),
    prevBtn: document.getElementById('tour-prev'),
    nextBtn: document.getElementById('tour-next'),
    playBtn: document.getElementById('tour-playpause'),
  });
  startTourBtn.addEventListener('click', () => {
    selectRecord(null); // close any open detail view first, the tour takes over the map itself
    startTour(getFilteredRecords(), featuresById);
  });

  // --- React to any filter/search/timeline change --------------------------
  subscribe(({ source }) => {
    const filtered = getFilteredRecords();
    const filteredIds = new Set(filtered.map(r => r.id));
    const visibleFeatures = withGeometry.filter(f => filteredIds.has(f.properties.id));
    Atlas.updateMapData(visibleFeatures);
    renderSidebar();
    updateChart();
    // Skip when the change came from the timeline itself, the histogram
    // intentionally ignores the year range, so sliding it never changes
    // what this would render anyway; no need to redo the work.
    if (source !== 'timeline') {
      refreshHistogram(getFilteredRecordsIgnoringYearRange());
    }

    updateTimelineNote(isYearRangeNarrowed()
      ? getFilteredRecordsIgnoringYearRange().filter(r => r.timePeriodYear == null).length
      : 0);

    const tourableCount = countTourableStops(filtered, featuresById);
    startTourBtn.disabled = tourableCount < 2;
    startTourBtn.title = tourableCount < 2
      ? 'Show at least two mapped sources to start a tour'
      : `Take a virtual tour of ${tourableCount} mapped source${tourableCount === 1 ? '' : 's'} currently showing`;
  });

  // --- Selection -------------------------------------------------------------
  function selectRecord(id) {
    setState({ selectedId: id });
    const explorePanel = document.getElementById('explore-panel');
    const detailPanel = document.getElementById('detail-panel');
    if (id == null) {
      detailPanel.style.display = 'none';
      explorePanel.style.display = 'flex';
      Atlas.selectFeature(null, { fly: false });
      hideDetail();
      return;
    }
    const record = state.allRecords.find(r => r.id === id);
    if (!record) return;
    explorePanel.style.display = 'none';
    detailPanel.style.display = 'flex';
    const feature = featuresById.get(id);
    showDetail(record, feature, Atlas.getLocationGroup(id));
    Atlas.selectFeature(id, { fly: true });
    document.getElementById('search-results').classList.remove('open');
  }

  // --- Controls ----------------------------------------------------------------
  const clearAllFilters = () => clearFilters(document.getElementById('type-filters'), document.getElementById('region-filters'));
  const { showAllMatches, resetEverything } = createActions({
    atlas: Atlas,
    tour: { isActive: isTourActive, stop: stopTour },
    features: withGeometry,
    getFilteredRecords,
    clearSearch,
    clearFilters: clearAllFilters,
    resetTimeline,
    deselect: () => selectRecord(null),
    refresh: () => setState({}, { source: 'reset' }),
  });
  document.getElementById('reset-view').addEventListener('click', resetEverything);

  document.getElementById('clear-filters').addEventListener('click', () => {
    clearSearch();
    clearAllFilters();
    resetTimeline();
    setState({}, { source: 'clear' });
    Atlas.resetView();
  });

  const aboutModal = document.getElementById('about-modal');
  const aboutCloseBtn = document.getElementById('about-modal-close');
  const aboutToggleBtn = document.getElementById('about-toggle');
  const appShellEl = document.getElementById('app');
  let aboutTriggerEl = null;
  let releaseAboutFocusTrap = null;
  const openAbout = () => {
    renderAboutStats();
    aboutTriggerEl = document.activeElement;
    aboutModal.classList.add('open');
    aboutCloseBtn.focus();
    // Keyboard Tab can otherwise escape the dialog into the map/sidebar
    // behind it, and a screen reader's virtual cursor can reach that same
    // visually-obscured content, inert removes it from both entirely
    // while the dialog is open.
    releaseAboutFocusTrap = trapFocus(aboutModal);
    appShellEl.setAttribute('inert', '');
  };
  const closeAbout = () => {
    aboutModal.classList.remove('open');
    appShellEl.removeAttribute('inert');
    if (releaseAboutFocusTrap) { releaseAboutFocusTrap(); releaseAboutFocusTrap = null; }
    (aboutTriggerEl || aboutToggleBtn).focus();
  };
  aboutToggleBtn.addEventListener('click', openAbout);
  aboutCloseBtn.addEventListener('click', closeAbout);
  aboutModal.addEventListener('click', (e) => { if (e.target === aboutModal) closeAbout(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && aboutModal.classList.contains('open')) closeAbout();
  });

  document.getElementById('theme-toggle').addEventListener('click', (e) => {
    const next = state.theme === 'day' ? 'night' : 'day';
    const btn = e.currentTarget;
    btn.classList.remove('icon-spin'); void btn.offsetWidth; btn.classList.add('icon-spin');
    animateThemeSwitch(() => {
      state.theme = next;
      document.body.setAttribute('data-theme', next);
      Atlas.setTheme(next);
      updateThemeIcon();
      refreshChipColors(document.getElementById('type-filters'));
      renderSidebar();
      updateChart();
      if (state.selectedId != null) {
        const record = state.allRecords.find(r => r.id === state.selectedId);
        const feature = featuresById.get(state.selectedId);
        if (record) showDetail(record, feature);
      }
    });
  });

  const filterToggleBtn = document.getElementById('filter-toggle');
  const filterbarEl = document.getElementById('filterbar');
  filterToggleBtn.addEventListener('click', () => {
    const open = filterbarEl.classList.toggle('mobile-open');
    filterToggleBtn.setAttribute('aria-expanded', String(open));
  });

  // Kick initial render
  setState({}, { source: 'init' });

  // --- Loading sequence (single gate, see initAccuracyNote) -------------------
  const alreadyDismissedAccuracyNote = getAccuracyNoteDismissed();
  const accuracyNoteEl = document.getElementById('accuracy-note');
  const accuracyCheckbox = document.getElementById('accuracy-dontshow');
  if (alreadyDismissedAccuracyNote) {
    accuracyNoteEl.hidden = true;
  }

  await runLoadingSequence({
    screenEl: document.getElementById('loading-screen'),
    titleEl: document.getElementById('loading-title'),
    compassEl: document.getElementById('loading-compass'),
    skipBtn: document.getElementById('skip-loading'),
    requireExplicitDismiss: !alreadyDismissedAccuracyNote,
    readyPromise: Atlas.whenMapReady(),
  });
  document.getElementById('app').removeAttribute('aria-hidden');

  if (!alreadyDismissedAccuracyNote && accuracyCheckbox.checked) {
    setAccuracyNoteDismissed();
  }
}

const ACCURACY_NOTE_KEY = 'atlas-accuracy-note-dismissed';

function getAccuracyNoteDismissed() {
  try { return localStorage.getItem(ACCURACY_NOTE_KEY) === '1'; } catch (e) { return false; }
}

function setAccuracyNoteDismissed() {
  try { localStorage.setItem(ACCURACY_NOTE_KEY, '1'); } catch (e) { /* storage unavailable, note will just show again next time */ }
}

function injectIcons() {
  document.querySelector('.search-icon').innerHTML = ICONS.search;
  updateThemeIcon();
  document.getElementById('reset-view').innerHTML = ICONS.reset;
  document.getElementById('about-toggle').innerHTML = ICONS.info;
  document.getElementById('detail-close').innerHTML = ICONS.close;
  document.getElementById('about-modal-close').innerHTML = ICONS.close;
  document.getElementById('filter-toggle').innerHTML = ICONS.filter;
  document.querySelector('.btn-tour-icon').innerHTML = ICONS.compass;
  document.getElementById('tour-exit').innerHTML = ICONS.close;
  document.getElementById('tour-prev').innerHTML = ICONS.prev;
  document.getElementById('tour-next').innerHTML = ICONS.next;
  document.getElementById('tour-playpause').innerHTML = ICONS.pause; // tour always starts playing
  document.getElementById('tour-location-icon').innerHTML = ICONS.location;
}

function updateThemeIcon() {
  // Icon shows the theme you'd switch TO, not the current one, the usual convention.
  document.getElementById('theme-toggle').innerHTML = state.theme === 'day' ? ICONS.moon : ICONS.sun;
}

function renderAboutStats() {
  const el = document.getElementById('about-stats');
  const records = state.allRecords;
  const total = records.length;
  const precise = records.filter(r => r.geocodePrecision === 'site' || r.geocodePrecision === 'pincode').length;
  const approximate = records.filter(r => r.geocodePrecision === 'district' || r.geocodePrecision === 'state').length;
  const unresolved = records.filter(r => r.geocodePrecision === 'unresolved').length;

  el.innerHTML = `
    <div class="about-stats-grid">
      <div class="about-stat"><span class="n">${total}</span><span class="l">Total sources</span></div>
      <div class="about-stat"><span class="n">${precise}</span><span class="l">Precisely mapped</span></div>
      <div class="about-stat"><span class="n">${approximate}</span><span class="l">Approximate</span></div>
    </div>
    ${unresolved > 0 ? `<p style="font-size:0.72rem;margin-top:6px;">${unresolved} source${unresolved === 1 ? '' : 's'} could not be placed on the map at all, though still visible via search and the list.</p>` : ''}
  `;
}

main().catch(err => {
  // Logged in full for diagnosis, but the visitor sees a calm, generic
  // message rather than the raw error text, err.message here happens to
  // be a controlled string from loader.js (nothing sensitive), but showing
  // raw technical error text to end users is still bad practice on
  // principle, and this reads better regardless of what actually failed.
  console.error(err);
  const screen = document.getElementById('loading-screen');
  if (screen) {
    screen.innerHTML = `<div style="max-width:420px;text-align:center;padding:0 24px;">
      <h1>The atlas couldn’t load</h1>
      <p style="color:#cbbfa4;">Please check your connection and try refreshing the page.</p>
    </div>`;
  }
});
