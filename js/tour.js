import { state } from './state.js?v=35';
import { resourceTypeColors } from './config.js?v=35';
import { ICONS, trapFocus } from './utils.js?v=35';

const STOP_DWELL_MS = 7000;   // how long the camera lingers at each stop before auto-advancing
const FLIGHT_MS = 2200;       // matches the flight duration atlas.js's tourFlyTo uses internally
const PULSE_INTERVAL_MS = 1600; // how often the "you are here" marker pulse repeats while dwelling

let atlas = null;       // { tourFlyTo, endTourView, selectFeature, onUserInteractionStart }
let appEl = null;
let els = null;
let onEndCallback = () => {};

let stops = [];
let index = -1;
let playing = false;
let advanceTimer = null;
let pulseStartTimer = null;
let pulseInterval = null;
let manuallyPaused = false; // distinguishes "paused because the person took the wheel" from a fresh tour
let releaseFocusTrap = null; // Tab cycles within the tour card's own controls only, see the comment on #tour-panel in index.html for why this isn't a full page-wide modal trap

export function initTour({ atlas: atlasApi, appEl: app, panel, exitBtn, prevBtn, nextBtn, playBtn, onEnd }) {
  atlas = atlasApi;
  appEl = app;
  onEndCallback = onEnd || (() => {});

  els = {
    panel,
    playBtn,
    counter: panel.querySelector('#tour-counter'),
    badge: panel.querySelector('#tour-type-badge'),
    name: panel.querySelector('#tour-name'),
    period: panel.querySelector('#tour-period'),
    locationText: panel.querySelector('#tour-location-text'),
    text: panel.querySelector('#tour-text'),
    card: panel.querySelector('.tour-card'),
    fill: panel.querySelector('#tour-progress-fill'),
  };

  exitBtn.addEventListener('click', endTour);
  prevBtn.addEventListener('click', () => goTo(index - 1));
  nextBtn.addEventListener('click', () => goTo(index + 1));
  playBtn.addEventListener('click', togglePlay);

  document.addEventListener('keydown', (e) => {
    if (!isActive()) return;
    if (e.key === 'Escape') endTour();
    else if (e.key === 'ArrowRight') goTo(index + 1);
    else if (e.key === 'ArrowLeft') goTo(index - 1);
    else if (e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); togglePlay(); }
  });

  // The moment someone manually drags or zooms, hand control back to them,
  // an auto-advancing camera fighting a manual pan is the single most
  // disorienting thing a "tour" feature can do.
  atlas.onUserInteractionStart(() => {
    if (isActive() && playing) pause();
  });
}

export function isActive() {
  return !!(els && els.panel && !els.panel.hidden);
}

/** How many of the given records could actually appear in a tour (i.e. have
 * mapped coordinates), used by app.js to enable/disable the start button
 * and explain why, without this module needing to touch that UI itself. */
export function countTourableStops(records, featuresById) {
  return records.filter(r => {
    const f = featuresById.get(r.id);
    return f && f.geometry;
  }).length;
}

/** Starts a tour through `records`, in chronological order where a parsed
 * year is available (undated sources are pushed to the end, in their
 * original relative order, rather than dropped). Returns false without
 * doing anything if fewer than two stops have mappable coordinates. */
export function startTour(records, featuresById) {
  const built = records
    .map((record, i) => ({ record, feature: featuresById.get(record.id), i }))
    .filter(s => s.feature && s.feature.geometry)
    .sort((a, b) => {
      const ay = a.record.timePeriodYear, by = b.record.timePeriodYear;
      if (ay == null && by == null) return a.i - b.i;
      if (ay == null) return 1;
      if (by == null) return -1;
      return ay - by;
    });

  if (built.length < 2) return false;

  stops = built;
  playing = true;
  manuallyPaused = false;
  updatePlayIcon();

  appEl.classList.add('touring');
  els.panel.hidden = false;
  els.panel.classList.remove('anim-in');
  void els.panel.offsetWidth; // restart the entrance animation
  els.panel.classList.add('anim-in');
  releaseFocusTrap = trapFocus(els.panel);

  goTo(0);
  return true;
}

function goTo(newIndex) {
  if (!stops.length) return;
  index = ((newIndex % stops.length) + stops.length) % stops.length;
  clearTimeout(advanceTimer);
  clearPulse();

  const { record, feature } = stops[index];
  const colors = resourceTypeColors(state.theme);
  const color = colors[record.resourceType] || colors.Other;

  els.card.classList.remove('tour-stop-in');
  void els.card.offsetWidth; // restart the per-stop reveal
  els.card.classList.add('tour-stop-in');

  els.counter.textContent = `${index + 1} / ${stops.length}`;
  els.badge.textContent = record.resourceType;
  els.badge.style.background = `${color}22`;
  els.badge.style.color = color;
  els.badge.style.borderColor = `${color}55`;
  els.name.textContent = record.name;
  els.period.textContent = record.timePeriodDisplay || 'Not recorded';
  els.locationText.textContent = record.place || record.locationDisplay || '';
  els.text.textContent = tourText(record);

  const coords = feature.geometry.coordinates;
  atlas.tourFlyTo(coords, {
    index,
    zoom: 9.2,
    dwellMs: STOP_DWELL_MS,
    flightMs: FLIGHT_MS,
    offset: markerOffset(), // measured AFTER the card text above is in place, so its height is current
  });
  atlas.selectFeature(record.id, { fly: false });

  // Once the camera actually settles on the site, start a slow repeating
  // pulse on its marker, a continuous "you are here" cue for as long as
  // the tour dwells there, rather than a single flash on arrival that's
  // easy to miss while still mid-flight.
  pulseStartTimer = setTimeout(() => {
    atlas.tourPulseAt(coords);
    pulseInterval = setInterval(() => atlas.tourPulseAt(coords), PULSE_INTERVAL_MS);
  }, FLIGHT_MS);

  restartProgress();
}

/** The short account shown on the card: the first paragraph of the story (the detail panel shows
 * the rest), falling back to the plain description for records without one. */
function tourText(record) {
  const body = (record.storyBody || '').trim();
  const first = body ? body.split(/\n{2,}/)[0].trim() : '';
  if (first) return first;
  return (record.description || '').trim() || 'No description has been recorded for this source.';
}

/** Pixel offset (from the viewport centre) at which the camera should place the marker so that it
 * sits in the clear band between the top bar and the tour card, never behind the card. The card
 * is a DOM overlay and the marker is drawn on the map canvas, so the camera has to be aimed
 * rather than the marker raised. Recomputed for every stop because the card's height follows
 * the length of that stop's text. */
function markerOffset() {
  const cardTop = els.panel.getBoundingClientRect().top;
  const barBottom = document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0;
  const clearTop = barBottom + 12;
  const clearBottom = Math.max(clearTop + 80, cardTop - 24); // never collapse the band to nothing
  return [0, (clearTop + clearBottom) / 2 - window.innerHeight / 2];
}

function clearPulse() {
  clearTimeout(pulseStartTimer);
  clearInterval(pulseInterval);
}

function restartProgress() {
  els.fill.style.transition = 'none';
  els.fill.style.width = '0%';
  void els.fill.offsetWidth; // flush before re-enabling the transition, or the reset never paints
  if (playing) {
    els.fill.style.transition = `width ${STOP_DWELL_MS}ms linear`;
    els.fill.style.width = '100%';
    advanceTimer = setTimeout(() => goTo(index + 1), STOP_DWELL_MS);
  }
}

function togglePlay() {
  playing = !playing;
  manuallyPaused = !playing;
  updatePlayIcon();
  if (playing) {
    restartProgress();
  } else {
    clearTimeout(advanceTimer);
    // Freeze the bar exactly where it is rather than snapping it back to 0.
    const computedWidth = getComputedStyle(els.fill).width;
    els.fill.style.transition = 'none';
    els.fill.style.width = computedWidth;
  }
}

function pause() {
  if (playing) togglePlay();
}

function updatePlayIcon() {
  els.playBtn.innerHTML = playing ? ICONS.pause : ICONS.play;
  els.playBtn.setAttribute('aria-label', playing ? 'Pause tour' : 'Resume tour');
}

/** Ends the tour from outside (Reset View uses this). Safe to call when no tour is running. */
export function stopTour() {
  endTour();
}

function endTour() {
  if (!isActive()) return;
  clearTimeout(advanceTimer);
  clearPulse();
  appEl.classList.remove('touring');
  els.panel.hidden = true;
  if (releaseFocusTrap) { releaseFocusTrap(); releaseFocusTrap = null; }
  atlas.selectFeature(null, { fly: false });
  atlas.endTourView();
  stops = [];
  index = -1;
  onEndCallback();
}
