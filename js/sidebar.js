import { state, getFilteredRecords } from './state.js?v=35';
import { resourceTypeColors } from './config.js?v=35';
import { escapeHtml, ICONS, tweenNumber } from './utils.js?v=35';

let listEl, statTotalEl, statVisibleEl;
let onPickCallback = () => {};

export function initSidebar({ listElement, statTotal, statVisible, onPick }) {
  listEl = listElement;
  statTotalEl = statTotal;
  statVisibleEl = statVisible;
  onPickCallback = onPick;
  statTotalEl.textContent = state.allRecords.length;
  render();
}

export function renderSidebar() {
  render();
}

function render() {
  const records = getFilteredRecords();
  const colors = resourceTypeColors(state.theme);
  tweenNumber(statVisibleEl, records.length);

  if (!records.length) {
    listEl.innerHTML = `
      <li class="empty-state">
        ${ICONS.scroll}
        <p>No sources match the current filters.<br>Try widening the time range or clearing a filter.</p>
      </li>`;
    return;
  }

  const sorted = [...records].sort((a, b) => (a.timePeriodYear ?? 1e9) - (b.timePeriodYear ?? 1e9));

  listEl.innerHTML = sorted.map((r, i) => {
    const staggerIndex = Math.min(i, 14);
    return `
    <li>
      <button class="record-card anim-in" type="button" data-id="${escapeHtml(r.id)}" style="--i:${staggerIndex}">
        <span class="rc-top">
          <span class="rc-type-dot" style="background:${colors[r.resourceType] || colors.Other}"></span>
          <span class="rc-name">${escapeHtml(r.name)}</span>
        </span>
        <span class="rc-meta">${escapeHtml(r.timePeriodDisplay || 'Not recorded')} &middot; ${escapeHtml(r.region || 'Unplaced')}</span>
      </button>
    </li>
  `;
  }).join('');

  listEl.querySelectorAll('.record-card').forEach(btn => {
    btn.addEventListener('click', () => onPickCallback(btn.dataset.id));
  });
}
