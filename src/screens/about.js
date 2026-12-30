import { t, toggleLanguage, initLanguage } from '../i18n/translations.js';
import { secureStorage } from '../security/crypto.js';
import { isSoundEnabled, toggleSound, initSfx, playSfx, unlockAudio } from '../audio/sfx.js';
import { isHapticsEnabled, toggleHaptics, initHaptics } from '../audio/haptics.js';
import { goBack, rerenderCurrentRoute } from '../router.js';
import { attachDialogLightDismissFallback } from './menu.js';
import { applyBoardTheme } from '../ui/board.js';

const BACK_ICON = `<svg class="back-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>`;

const BOARD_THEMES = [
  { id: 'classic-green', labelKey: 'theme.classicGreen', light: '#eeeed2', dark: '#769656' },
  { id: 'tournament-wood', labelKey: 'theme.tournamentWood', light: '#f0d9b5', dark: '#b58863' },
  { id: 'ocean-slate', labelKey: 'theme.oceanSlate', light: '#dee3e6', dark: '#8ca2ad' },
  { id: 'night-comfort', labelKey: 'theme.nightComfort', light: '#8c97a4', dark: '#556170' },
];

/**
 * Render the About & Settings screen.
 * @param {HTMLElement} container
 */
export function renderAbout(container) {
  const version = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.1.0';
  const encrypted = secureStorage.isEncrypted();
  const mode = secureStorage.getMode();
  const soundOn = isSoundEnabled();
  const hapticsOn = isHapticsEnabled();
  let activeTheme = secureStorage.get('boardTheme', 'classic-green');
  if (!BOARD_THEMES.some((th) => th.id === activeTheme)) activeTheme = 'classic-green';
  let activeBoardSide = secureStorage.get('boardSide', 'left') === 'right' ? 'right' : 'left';

  const storageNote =
    mode === 'memory-plain' || mode === 'memory-encrypted'
      ? `${encrypted ? t('about.encryptedNote') : t('about.plainNote')} ${t('about.memoryNote')}`
      : encrypted
        ? t('about.encryptedNote')
        : t('about.plainNote');

  const screen = document.createElement('section');
  screen.className = 'screen screen--entering';
  screen.setAttribute('aria-label', t('about.title'));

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
        <h1 class="topbar__title">${t('about.title')}</h1>
      </header>

      <main class="about__sections">
        <section class="panel" aria-labelledby="prefs-heading">
          <h2 id="prefs-heading" class="about__section-title">${t('about.preferences')}</h2>

          <div class="setting-row">
            <div class="setting-row__info">
              <span class="setting-row__label">${t('about.language')}</span>
              <span class="setting-row__hint">${t('about.languageHint')}</span>
            </div>
            <button
              type="button"
              class="toggle-btn"
              data-action="toggle-lang"
              aria-label="${t('action.langSwitchAria')}"
            >
              ${t('action.langSwitch')}
            </button>
          </div>

          <div class="setting-row">
            <div class="setting-row__info">
              <span class="setting-row__label">${t('about.boardSide')}</span>
              <span class="setting-row__hint">${t('about.boardSideHint')}</span>
            </div>
            <div class="segmented-pair" role="group" aria-label="${t('about.boardSide')}">
              <button
                type="button"
                class="toggle-btn"
                data-board-side="left"
                aria-pressed="${activeBoardSide === 'left'}"
              >
                ${t('boardSide.left')}
              </button>
              <button
                type="button"
                class="toggle-btn"
                data-board-side="right"
                aria-pressed="${activeBoardSide === 'right'}"
              >
                ${t('boardSide.right')}
              </button>
            </div>
          </div>

          <div class="setting-row" style="flex-direction: column; align-items: stretch;">
            <div class="setting-row__info">
              <span class="setting-row__label">${t('about.boardTheme')}</span>
              <span class="setting-row__hint">${t('about.boardThemeHint')}</span>
            </div>
            <div class="theme-grid" role="group" aria-label="${t('about.boardTheme')}">
              ${BOARD_THEMES.map(
                (theme) => `
                  <button
                    type="button"
                    class="theme-pill"
                    data-theme="${theme.id}"
                    aria-pressed="${theme.id === activeTheme}"
                  >
                    <span class="theme-swatch" aria-hidden="true">
                      <span style="background-color:${theme.light};"></span>
                      <span style="background-color:${theme.dark};"></span>
                    </span>
                    <span>${t(theme.labelKey)}</span>
                  </button>
                `
              ).join('')}
            </div>
          </div>

          <div class="setting-row">
            <div class="setting-row__info">
              <span class="setting-row__label">${t('about.sound')}</span>
              <span class="setting-row__hint">${t('about.soundHint')}</span>
            </div>
            <button
              type="button"
              class="toggle-btn"
              data-action="toggle-sound"
              data-no-click-sfx="true"
              aria-pressed="${soundOn}"
            >
              ${soundOn ? t('action.on') : t('action.off')}
            </button>
          </div>

          <div class="setting-row">
            <div class="setting-row__info">
              <span class="setting-row__label">${t('about.haptics')}</span>
              <span class="setting-row__hint">${t('about.hapticsHint')}</span>
            </div>
            <button
              type="button"
              class="toggle-btn"
              data-action="toggle-haptics"
              aria-pressed="${hapticsOn}"
            >
              ${hapticsOn ? t('action.on') : t('action.off')}
            </button>
          </div>
        </section>

        <section class="panel" aria-labelledby="storage-heading">
          <div class="about__status">
            <h2 id="storage-heading" class="about__section-title" style="margin-block-end: 0;">
              ${t('about.storage')}
            </h2>
            <span class="badge ${encrypted ? 'badge--success' : 'badge--warning'}">
              ${encrypted ? t('about.encryptedBadge') : t('about.plainBadge')}
            </span>
          </div>
          <p class="about__note selectable" style="margin-block-start: var(--space-3);">
            ${storageNote}
          </p>
        </section>

        <section class="panel" aria-labelledby="data-heading">
          <h2 id="data-heading" class="about__section-title">${t('about.dataSection')}</h2>
          <div class="setting-row">
            <div class="setting-row__info">
              <span class="setting-row__label">${t('about.reset')}</span>
              <span class="setting-row__hint">${t('about.resetHint')}</span>
            </div>
            <button type="button" class="btn btn--danger" data-action="open-reset">
              ${t('about.reset')}
            </button>
          </div>
        </section>

        <section class="panel">
          <div class="setting-row">
            <span class="setting-row__label">${t('about.authorLabel')}</span>
            <span class="setting-row__hint selectable">${t('about.authorValue')}</span>
          </div>
          <div class="setting-row">
            <span class="setting-row__label">${t('app.title')}</span>
            <span class="setting-row__hint ltr">${t('app.version', { version })}</span>
          </div>
        </section>
      </main>

      <footer class="about__footer">
        <p class="credit-line">${t('app.credit')}</p>
      </footer>
    </div>

    <dialog class="sheet sheet--centered" closedby="any" aria-labelledby="reset-dialog-title">
      <div class="sheet__content">
        <h2 id="reset-dialog-title" class="sheet__title">${t('about.resetConfirmTitle')}</h2>
        <p class="about__note">${t('about.resetConfirmDesc')}</p>
        <div class="sheet__actions">
          <button type="button" class="btn btn--secondary" data-action="cancel-reset">
            ${t('nav.cancel')}
          </button>
          <button type="button" class="btn btn--danger-solid" data-action="confirm-reset">
            ${t('about.resetConfirmAction')}
          </button>
        </div>
      </div>
    </dialog>
  `;

  container.replaceChildren(screen);

  const resetDialog = screen.querySelector('dialog.sheet');
  attachDialogLightDismissFallback(resetDialog);

  screen.addEventListener('click', (event) => {
    const boardSideBtn = event.target.closest('[data-board-side]');
    if (boardSideBtn) {
      activeBoardSide = boardSideBtn.dataset.boardSide === 'right' ? 'right' : 'left';
      secureStorage.set('boardSide', activeBoardSide);
      screen.querySelectorAll('[data-board-side]').forEach((b) => {
        b.setAttribute('aria-pressed', String(b.dataset.boardSide === activeBoardSide));
      });
      return;
    }

    const themeBtn = event.target.closest('[data-theme]');
    if (themeBtn) {
      activeTheme = applyBoardTheme(themeBtn.dataset.theme);
      secureStorage.set('boardTheme', activeTheme);
      screen.querySelectorAll('[data-theme]').forEach((b) => {
        b.setAttribute('aria-pressed', String(b.dataset.theme === activeTheme));
      });
      return;
    }

    const btn = event.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'back') {
      goBack();
    } else if (action === 'toggle-lang') {
      toggleLanguage();
    } else if (action === 'toggle-sound') {
      unlockAudio();
      const active = toggleSound();
      btn.setAttribute('aria-pressed', String(active));
      btn.textContent = active ? t('action.on') : t('action.off');
      if (active) playSfx('click');
    } else if (action === 'toggle-haptics') {
      const active = toggleHaptics();
      btn.setAttribute('aria-pressed', String(active));
      btn.textContent = active ? t('action.on') : t('action.off');
    } else if (action === 'open-reset') {
      resetDialog.showModal();
    } else if (action === 'cancel-reset') {
      resetDialog.close();
    } else if (action === 'confirm-reset') {
      resetDialog.close();
      secureStorage.clear();
      applyBoardTheme('classic-green');
      initLanguage();
      initSfx();
      initHaptics();
      rerenderCurrentRoute();
    }
  });

  return () => {
    if (resetDialog.open) resetDialog.close();
  };
}
