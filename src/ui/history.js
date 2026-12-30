/**
 * Compact SAN move history list (always visible inside the game panel).
 * Always dir="ltr" with Western digits and auto-scroll to latest move.
 */

import { t } from '../i18n/translations.js';

/**
 * Create an always-visible move history component.
 */
export function createHistoryPanel() {
  let moves = [];

  const panel = document.createElement('aside');
  panel.className = 'history-panel';
  panel.setAttribute('aria-label', t('game.historyTitle'));

  const listWrap = document.createElement('div');
  listWrap.className = 'history-panel__list ltr';
  listWrap.setAttribute('dir', 'ltr');

  panel.append(listWrap);

  function renderMoves() {
    if (moves.length === 0) {
      listWrap.innerHTML = `<p class="history-panel__empty">${t('game.noMoves')}</p>`;
      return;
    }

    const rows = [];
    for (let i = 0; i < moves.length; i += 2) {
      const moveNum = Math.floor(i / 2) + 1;
      const whiteSan = moves[i];
      const blackSan = moves[i + 1] ?? '';
      const isWhiteLast = i === moves.length - 1;
      const isBlackLast = i + 1 === moves.length - 1;
      rows.push(
        `<div class="history-row">` +
          `<span class="history-row__num">${moveNum}.</span>` +
          `<span class="history-row__move ${isWhiteLast ? 'history-row__move--last' : ''}">${whiteSan}</span>` +
          `<span class="history-row__move ${isBlackLast ? 'history-row__move--last' : ''}">${blackSan}</span>` +
        `</div>`
      );
    }
    listWrap.innerHTML = rows.join('');
    // Auto-scroll to latest move
    listWrap.scrollTop = listWrap.scrollHeight;
  }

  renderMoves();

  return {
    el: panel,
    setMoves(sanList) {
      moves = Array.isArray(sanList) ? sanList : [];
      renderMoves();
    },
    scrollToLatest() {
      listWrap.scrollTop = listWrap.scrollHeight;
    },
    open() {},
    close() {},
    toggle() {},
    isOpen() {
      return true;
    },
  };
}
