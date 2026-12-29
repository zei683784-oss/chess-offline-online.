import { t } from '../i18n/translations.js';
import { goBack } from '../router.js';

const BACK_ICON = `<svg class="back-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>`;
const BOOK_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 6s3-2 10-2 10 2 10 2v12s-3-2-10-2-10 2-10 2V6z"/><path d="M12 4v12"/></svg>`;

/**
 * Placeholder Learn & Tactics screen for Step 1.
 * @param {HTMLElement} container
 */
export function renderLearn(container) {
  const screen = document.createElement('section');
  screen.className = 'screen screen--entering';
  screen.setAttribute('aria-label', t('learn.title'));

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
        <h1 class="topbar__title">${t('learn.title')}</h1>
      </header>

      <main class="placeholder">
        <div class="panel placeholder__card">
          <div class="placeholder__icon">${BOOK_ICON}</div>
          <h2>${t('learn.placeholderTitle')}</h2>
          <p class="about__note">${t('learn.placeholderDesc')}</p>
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
}
