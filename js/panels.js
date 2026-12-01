import { state } from './state.js?v=35';
import { resourceTypeColors } from './config.js?v=35';
import { escapeHtml, ICONS } from './utils.js?v=35';

let detailPanelEl, detailBodyEl, allFeatures, sourceStatement = '';
let recordsById = new Map();
let onSelectCallback = () => {};

export function initDetailPanel({ panelEl, bodyEl, closeBtn, features, onSelect, statement = '' }) {
  detailPanelEl = panelEl;
  detailBodyEl = bodyEl;
  allFeatures = features; // GeoJSON features with geometry, for nearby lookup
  sourceStatement = statement;
  recordsById = new Map(state.allRecords.map((r) => [r.id, r]));
  onSelectCallback = onSelect;
  closeBtn.addEventListener('click', () => onSelectCallback(null));
}

/** The story as paragraphs: the account itself, optional location details, and the note on how
 * precisely the marker is placed. Records built before stories existed fall back to the description. */
function storyParagraphs(record) {
  const body = (record.storyBody || '').trim();
  if (body) return body.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const description = (record.description || '').trim();
  return description ? [description] : [];
}

/** The expandable "Sites at this location" tree. Only rendered when several sources share a position,
 * which is exactly when their markers sit on top of each other and only one could be clicked. */
function locationTreeHtml(record, groupIds, colors) {
  if (groupIds.length < 2) return '';
  const members = groupIds.map((id) => recordsById.get(id)).filter(Boolean);
  const place = record.place || record.locationDisplay || '';
  const items = members.map((m) => {
    const dot = `<span class="lt-dot" style="background:${colors[m.resourceType] || colors.Other}"></span>`;
    const text = `<span class="lt-name">${escapeHtml(m.name)}</span>
        <span class="lt-meta">${escapeHtml(m.resourceType)} &middot; ${escapeHtml(m.timePeriodDisplay || 'Not recorded')}</span>`;
    return m.id === record.id
      ? `<li class="lt-item is-current" aria-current="true"><span class="lt-row">${dot}<span>${text}</span></span><span class="lt-here">Viewing</span></li>`
      : `<li class="lt-item"><button type="button" class="lt-row lt-pick" data-id="${escapeHtml(m.id)}">${dot}<span>${text}</span></button></li>`;
  }).join('');
  return `
    <details class="location-tree" open>
      <summary><span class="lt-title">${members.length} sources at this location</span></summary>
      ${place ? `<p class="lt-place">${ICONS.location}${escapeHtml(place)}</p>` : ''}
      <ul class="lt-list">${items}</ul>
    </details>`;
}

export function showDetail(record, feature, groupIds = [record.id]) {
  const colors = resourceTypeColors(state.theme);
  const color = colors[record.resourceType] || colors.Other;
  const sameSpot = new Set(groupIds);
  const nearby = feature && feature.geometry ? findNearby(feature, sameSpot) : [];

  const precise = new Set(['site', 'pincode', 'nominatim-locality']);
  const districtLike = new Set(['district', 'nominatim-district']);
  const precisionCategory = precise.has(record.geocodePrecision) ? 'precise'
    : districtLike.has(record.geocodePrecision) ? 'district'
    : record.geocodePrecision === 'unresolved' ? 'unresolved'
    : 'state';
  const precisionTag = precisionCategory === 'precise' ? ''
    : `<span class="precision-tag ${precisionCategory}">${
        precisionCategory === 'unresolved' ? 'not mapped'
        : precisionCategory === 'district' ? 'district level'
        : 'approximate'
      }</span>`;

  // Several sources placed at one approximate centre are spread slightly apart so each can be clicked.
  // That is a different situation from sources at one exact position (the location tree above).
  const spreadSize = record.precisionGroupSize || 1;
  const spreadNote = spreadSize > 1
    ? `<div class="precision-note group-note">This marker is spread slightly apart from its neighbours only so that it can be clicked. It and <strong>${spreadSize - 1} other source${spreadSize - 1 === 1 ? '' : 's'}</strong> share the same approximate ${precisionCategory === 'district' ? 'district' : 'region'} centre. They are not ${spreadSize} separately confirmed locations.</div>`
    : '';

  const paragraphs = storyParagraphs(record);
  const storyHtml = paragraphs.length
    ? `<div class="narrative-desc anim-in" style="animation-delay:140ms">
        <span class="narrative-label">The story</span>
        <p class="narrative-text">${escapeHtml(paragraphs[0])}</p>
        ${paragraphs.slice(1).map((p) => `<p class="narrative-more">${escapeHtml(p)}</p>`).join('')}
      </div>`
    : '<p class="narrative-empty">No description has been recorded for this source.</p>';

  detailBodyEl.innerHTML = `
    <span class="detail-type-badge" style="background:${color}22;color:${color};border:1px solid ${color}55">${escapeHtml(record.resourceType)}</span>
    <h2>${escapeHtml(record.name)}</h2>
    <div class="detail-period mono">${escapeHtml(record.timePeriodDisplay || 'Not recorded')}</div>
    <div class="detail-location">${ICONS.location}${escapeHtml(record.place || record.locationDisplay)}${precisionTag}</div>
    ${storyHtml}
    ${locationTreeHtml(record, groupIds, colors)}
    ${nearby.length ? `
      <h3 class="detail-subhead">Nearby sources</h3>
      <ul class="record-list">
        ${nearby.map(n => `
          <li><button class="record-card" type="button" data-id="${escapeHtml(n.id)}">
            <span class="rc-top"><span class="rc-name">${escapeHtml(n.name)}</span></span>
            <span class="rc-meta">${n.distanceKm.toFixed(0)} km away &middot; ${escapeHtml(n.resourceType)}</span>
          </button></li>
        `).join('')}
      </ul>` : ''}
    ${spreadNote}
    ${sourceStatement ? `<p class="source-statement">${escapeHtml(sourceStatement)}</p>` : ''}
  `;

  detailBodyEl.querySelectorAll('button[data-id]').forEach(btn => {
    btn.addEventListener('click', () => onSelectCallback(btn.dataset.id));
  });

  detailPanelEl.classList.add('open');
  detailPanelEl.classList.remove('anim-in-right');
  void detailPanelEl.offsetWidth; // restart animation
  detailPanelEl.classList.add('anim-in-right');
}

export function hideDetail() {
  detailPanelEl.classList.remove('open');
}

// Great-circle distance in km between two [lng, lat] pairs (haversine
// formula). Replaces what used to be the ENTIRE vendored Turf.js library
// (592 KB) for these two calls, turf.point()/turf.distance() were the only
// uses of turf anywhere in the app.
function distanceKm([lng1, lat1], [lng2, lat2]) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function findNearby(feature, exclude = new Set(), limit = 4, maxKm = 300) {
  const from = feature.geometry.coordinates;
  const results = [];
  for (const f of allFeatures) {
    // Sources at this exact spot belong to the location tree, not to "nearby".
    if (!f.geometry || f.properties.id === feature.properties.id || exclude.has(f.properties.id)) continue;
    const d = distanceKm(from, f.geometry.coordinates);
    if (d <= maxKm) results.push({ ...f.properties, distanceKm: d });
  }
  return results.sort((a, b) => a.distanceKm - b.distanceKm).slice(0, limit);
}
