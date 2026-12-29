import { t } from '../i18n/translations.js';
import { navigate } from '../router.js';
import { playSfx, unlockAudio } from '../audio/sfx.js';
import { hapticTap } from '../audio/haptics.js';

const SPLASH_DURATION_MS = 2200;
const SPLASH_FADE_MS = 420;

export const CHESS_EMBLEM_SVG = `
<svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="goldMain" x1="20" y1="12" x2="100" y2="108" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#f9e6ad" />
      <stop offset="50%" stop-color="#e2bd6b" />
      <stop offset="100%" stop-color="#a57f30" />
    </linearGradient>
    <linearGradient id="goldEdge" x1="0" y1="0" x2="120" y2="120" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#fff4d1" stop-opacity="0.9" />
      <stop offset="100%" stop-color="#8b6822" stop-opacity="0.4" />
    </linearGradient>
  </defs>
  <rect x="8" y="8" width="104" height="104" rx="26" fill="#13161d" stroke="url(#goldEdge)" stroke-width="2" />
  <circle cx="60" cy="60" r="40" fill="none" stroke="#e2bd6b" stroke-opacity="0.16" stroke-width="1.2" />
  <!-- Royal Crowned Knight silhouette -->
  <path d="M51 22l4 7 5-9 5 9 4-7 2 11H49l2-11z" fill="url(#goldMain)" />
  <path d="M40 88h40c1.5 0 2.5 1.2 2.5 2.7v3.8c0 1.4-1.1 2.5-2.5 2.5H40c-1.4 0-2.5-1.1-2.5-2.5v-3.8C37.5 89.2 38.6 88 40 88z" fill="url(#goldMain)" />
  <path d="M44 84h32l-3-18c1.8-6.2 1.2-13.5-2.5-19.5-3.4-5.5-8.8-8.8-15.2-9.5l-4.2-4.5c-.8-.9-2.2-.3-2.2.9v5.2c-5.8 1.5-10.4 5.2-14.2 10.6-2.4 3.4-4 7.3-4.6 11-.2 1.3.7 2.5 2 2.6l8.2.8c1.1.1 2.1-.6 2.5-1.6l1.7-4.3c.5-1.2 1.9-1.7 3-1 1.4.8 1.5 2.7.3 3.7l-7.2 6.2C44.8 70.3 43.2 74.5 44 84z" fill="url(#goldMain)" />
  <circle cx="51" cy="48" r="2.2" fill="#13161d" />
  <path d="M62 43c4.2 3.8 6.8 9.2 7.2 15.4" stroke="#13161d" stroke-opacity="0.35" stroke-width="2" stroke-linecap="round" />
</svg>
`;

/**
 * Render the Splash screen into `container`.
 * Returns a cleanup function that clears pending timers/listeners.
 * @param {HTMLElement} container
 */
export function renderSplash(container) {
  let finished = false;
  let autoTimer = null;
  let fadeTimer = null;

  const el = document.createElement('section');
  el.className = 'splash';
  el.setAttribute('role', 'button');
  el.setAttribute('tabindex', '0');
  el.setAttribute('aria-label', t('app.skipHint'));

  el.innerHTML = `
    <div class="splash__spacer" aria-hidden="true"></div>
    <div class="splash__center">
      <div class="splash__emblem-wrap">
        <div class="splash__emblem">${CHESS_EMBLEM_SVG}</div>
        <div class="splash__shimmer" aria-hidden="true"></div>
      </div>
      <div>
        <h1 class="splash__title">${t('app.title')}</h1>
        <p class="splash__subtitle">${t('app.subtitle')}</p>
      </div>
      <div class="splash__progress-wrap">
        <div class="splash__progress-track" aria-hidden="true">
          <div class="splash__progress-bar"></div>
        </div>
        <span class="splash__skip-hint">${t('app.skipHint')}</span>
      </div>
    </div>
    <footer class="splash__footer">
      <p class="credit-line">${t('app.credit')}</p>
    </footer>
  `;

  container.replaceChildren(el);

  const finishSplash = (skipped = false) => {
    if (finished) return;
    finished = true;
    globalThis.clearTimeout(autoTimer);
    if (skipped) {
      unlockAudio();
      playSfx('click');
      hapticTap();
    }
    el.classList.add('splash--leaving');
    fadeTimer = globalThis.setTimeout(() => {
      void navigate('menu', null, { replace: true });
    }, SPLASH_FADE_MS);
  };

  const handleClick = () => finishSplash(true);
  const handleKeyDown = (event) => {
    if (event.key === 'Enter' || event.key === ' ' || event.key === 'Escape') {
      event.preventDefault();
      finishSplash(true);
    }
  };

  el.addEventListener('click', handleClick);
  el.addEventListener('keydown', handleKeyDown);

  autoTimer = globalThis.setTimeout(() => finishSplash(false), SPLASH_DURATION_MS);

  return () => {
    finished = true;
    globalThis.clearTimeout(autoTimer);
    globalThis.clearTimeout(fadeTimer);
    el.removeEventListener('click', handleClick);
    el.removeEventListener('keydown', handleKeyDown);
  };
}
