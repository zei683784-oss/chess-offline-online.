/**
 * Compact SAN move history drawer/panel.
 * Always dir="ltr" with Western digits and auto-scroll to latest move.
 */

import { t } from '../i18n/translations.js';

const CLOSE_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;

/**
 * Create a toggleable move history drawer component.
 * @param {{ onToggle?: (open: boolean) => void }} [options]
 */
export function createHistoryPanel(options = {}) {
  let isOpen = false;
  let moves = [];

  const panel = document.createElement('aside');
  panel.className = 'history-panel';
  panel.hidden = true;
  panel.setAttribute('aria-label', t('game.historyTitle'));

  const header = document.createElement('div');
  header.className = 'history-panel__header';
  header.innerHTML = `
    <h2 class="history-panel__title">${t('game.historyTitle')}</h2>
    <button
      type="button"
      class="icon-btn history-panel__close"
      data-action="close-history"
      aria-label="${t('nav.close')}"
    >
      ${CLOSE_ICON}
    </button>
  `;

  const listWrap = document.createElement('div');
  listWrap.className = 'history-panel__list ltr';
  listWrap.setAttribute('dir', 'ltr');

  panel.append(header, listWrap);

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
      rows.push(`
        <div class="history-row">
          <span class="history-row__num">${moveNum}.</span>
          <span class="history-row__move ${isWhiteLast ? 'history-row__move--last' : ''}">${whiteSan}</span>
          <span class="history-row__move ${isBlackLast ? 'history-row__move--last' : ''}">${blackSan}</span>
        </div>
      `);
    }
    listWrap.innerHTML = rows.join('');
    listWrap.scrollTop = listWrap.scrollHeight;
  }

  function setOpen(next) {
    isOpen = Boolean(next);
    panel.hidden = !isOpen;
    if (isOpen) {
      listWrap.scrollTop = listWrap.scrollHeight;
    }
    options.onToggle?.(isOpen);
  }

  header.addEventListener('click', (event) => {
    if (event.target.closest('[data-action="close-history"]')) {
      setOpen(false);
    }
  });

  renderMoves();

  return {
    el: panel,
    setMoves(sanList) {
      moves = Array.isArray(sanList) ? sanList : [];
      renderMoves();
    },
    open() {
      setOpen(true);
    },
    close() {
      setOpen(false);
    },
    toggle() {
      setOpen(!isOpen);
    },
    isOpen() {
      return isOpen;
    },
  };
}
