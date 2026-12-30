/**
 * Shared Recent Games modal list helper (used from Main Menu side column).
 * Displays the last 10 completed AI / Wireless LAN games with date,
 * mode/level, result badge, and move count. Tapping any row opens #/review?id=<id>.
 */

import { t, getLanguage } from '../i18n/translations.js';
import { getRecentGames } from '../data/recentGames.js';
import { navigate } from '../router.js';

const CLOSE_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
const CHEVRON_ICON = `<svg class="menu-card__chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>`;

function attachLightDismiss(dialog) {
  if ('closedBy' in HTMLDialogElement.prototype) return;
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    const inside =
      rect.top <= event.clientY &&
      event.clientY <= rect.top + rect.height &&
      rect.left <= event.clientX &&
      event.clientX <= rect.left + rect.width;
    if (!inside) dialog.close();
  });
}

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatGameDate(ts) {
  try {
    const locale = getLanguage() === 'ar' ? 'ar-EG' : 'en-US';
    return new Intl.DateTimeFormat(locale, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleDateString();
  }
}

export function showRecentGamesDialog() {
  const games = getRecentGames();

  const bodyHtml =
    games.length === 0
      ? `<p class="recent-empty">${escapeHtml(t('recent.empty'))}</p>`
      : `<div class="recent-list" role="list">
          ${games
            .map((g) => {
              const dateStr = formatGameDate(g.date);
              const modeStr =
                g.mode === 'lan'
                  ? t('recent.modeLan')
                  : t('recent.modeAi', { level: t(`level.${g.level || 'casual'}`) });
              const movePairs = Math.ceil((g.movesUci?.length || 0) / 2);
              const movesStr = t('recent.movesCount', { count: movePairs });
              const resKey =
                g.result === 'win'
                  ? 'recent.result.win'
                  : g.result === 'loss'
                    ? 'recent.result.loss'
                    : 'recent.result.draw';
              const toneClass =
                g.result === 'win'
                  ? 'badge--success'
                  : g.result === 'loss'
                    ? 'badge--danger'
                    : 'badge--gold';
              return `
                <button
                  type="button"
                  class="recent-row"
                  role="listitem"
                  data-game-id="${escapeHtml(g.id)}"
                  aria-label="${escapeHtml(t('recent.openReviewAria', { date: dateStr }))}"
                >
                  <span class="recent-row__side player-bar__dot player-bar__dot--${g.playerSide === 'b' ? 'b' : 'w'}" aria-hidden="true"></span>
                  <span class="recent-row__body">
                    <span class="recent-row__title">${escapeHtml(modeStr)}</span>
                    <span class="recent-row__meta">${escapeHtml(dateStr)} · ${escapeHtml(movesStr)}</span>
                  </span>
                  <span class="badge ${toneClass}">${escapeHtml(t(resKey))}</span>
                  ${CHEVRON_ICON}
                </button>
              `;
            })
            .join('')}
        </div>`;

  const dialog = document.createElement('dialog');
  dialog.className = 'sheet sheet--centered';
  dialog.setAttribute('closedby', 'any');
  dialog.setAttribute('aria-labelledby', 'recent-games-title');
  dialog.innerHTML = `
    <div class="sheet__content">
      <div class="sheet__header">
        <div>
          <h2 id="recent-games-title" class="sheet__title">${escapeHtml(t('recent.title'))}</h2>
          <p class="setting-row__hint">${escapeHtml(t('recent.desc'))}</p>
        </div>
        <button type="button" class="icon-btn" data-action="close" aria-label="${escapeHtml(t('nav.close'))}">
          ${CLOSE_ICON}
        </button>
      </div>
      ${bodyHtml}
    </div>
  `;

  document.body.appendChild(dialog);
  attachLightDismiss(dialog);

  dialog.addEventListener('click', (event) => {
    if (event.target.closest('[data-action="close"]')) {
      dialog.close();
      return;
    }
    const row = event.target.closest('[data-game-id]');
    if (row) {
      const id = row.dataset.gameId;
      dialog.close();
      void navigate('review', { id });
    }
  });

  dialog.addEventListener('close', () => {
    dialog.remove();
  });

  dialog.showModal();
  return () => {
    if (dialog.open) dialog.close();
    dialog.remove();
  };
}
