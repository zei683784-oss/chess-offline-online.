import { t } from '../i18n/translations.js';
import { goBack, setBeforeLeave } from '../router.js';

const BACK_ICON = `<svg class="back-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>`;
const BOARD_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/></svg>`;

/**
 * Placeholder Game screen for Step 1.
 * Receives `{ mode, level, side }` options from the router.
 * @param {HTMLElement} container
 * @param {{ mode?: string, level?: string, side?: string } | null} params
 */
export function renderGame(container, params) {
  // Extension point for Step 2: intercept Back navigation to show a confirm dialog
  // when a match is in progress.
  setBeforeLeave(null);

  const levelKey = params?.level ? `level.${params.level}` : 'level.casual';
  const sideKey = params?.side ? `side.${params.side}` : 'side.white';

  const screen = document.createElement('section');
  screen.className = 'screen screen--entering';
  screen.setAttribute('aria-label', t('game.title'));

  screen.innerHTML = `
    <div class="screen__inner">
      <header class="topbar">
        <button
          type="button"
          class="icon-btn"
          data-action="back"
          aria-label="${t('nav.back')}"
        >
          ${BACK_ICON}
        </button>
        <h1 class="topbar__title">${t('game.title')}</h1>
      </header>

      <main class="placeholder">
        <div class="panel placeholder__card">
          <div class="placeholder__icon">${BOARD_ICON}</div>
          <h2>${t('game.placeholderTitle')}</h2>
          <p class="about__note">${t('game.placeholderDesc')}</p>
          <div class="placeholder__meta">
            <span class="badge badge--gold">${t('game.selectedLevel', { level: t(levelKey) })}</span>
            <span class="badge badge--gold">${t('game.selectedSide', { side: t(sideKey) })}</span>
          </div>
          <button type="button" class="btn btn--primary" data-action="back">
            ${t('game.backToMenu')}
          </button>
        </div>
      </main>
    </div>
  `;

  container.replaceChildren(screen);

  screen.addEventListener('click', (event) => {
    if (event.target.closest('[data-action="back"]')) {
      goBack();
    }
  });

  return () => {
    setBeforeLeave(null);
  };
}
