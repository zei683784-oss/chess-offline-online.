import { t, toggleLanguage } from '../i18n/translations.js';
import { secureStorage } from '../security/crypto.js';
import { isSoundEnabled, toggleSound, playSfx, unlockAudio } from '../audio/sfx.js';
import { navigate } from '../router.js';
import { CHESS_EMBLEM_SVG } from './splash.js';
import { SAVED_GAME_KEY } from './game.js';
import { LEARN_LESSONS } from '../data/learnLessons.js';
import { TACTICS_PUZZLES } from '../data/tacticsPuzzles.js';
import { showRecentGamesDialog } from '../ui/recentGamesSheet.js';
import { getRecentGames } from '../data/recentGames.js';

const AI_LEVELS = [
  { id: 'beginner', labelKey: 'level.beginner', subKey: 'level.beginnerSub', descKey: 'level.beginnerDesc' },
  { id: 'casual', labelKey: 'level.casual', subKey: 'level.casualSub', descKey: 'level.casualDesc' },
  { id: 'intermediate', labelKey: 'level.intermediate', subKey: 'level.intermediateSub', descKey: 'level.intermediateDesc' },
  { id: 'advanced', labelKey: 'level.advanced', subKey: 'level.advancedSub', descKey: 'level.advancedDesc' },
  { id: 'master', labelKey: 'level.master', subKey: 'level.masterSub', descKey: 'level.masterDesc' },
];

const SIDES = [
  { id: 'white', labelKey: 'side.white' },
  { id: 'black', labelKey: 'side.black' },
  { id: 'random', labelKey: 'side.random' },
];

const ICONS = {
  play: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>`,
  soundOn: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`,
  soundOff: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`,
  gear: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09c-.658.003-1.25.396-1.51 1z"/></svg>`,
  ai: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="6" width="16" height="12" rx="3"/><path d="M12 2v4"/><circle cx="9" cy="12" r="1.2" fill="currentColor"/><circle cx="15" cy="12" r="1.2" fill="currentColor"/><path d="M9 15.5h6"/></svg>`,
  learn: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 6s3-2 10-2 10 2 10 2v12s-3-2-10-2-10 2-10 2V6z"/><path d="M12 4v12"/></svg>`,
  tactics: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
  history: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>`,
  globe: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18"/><path d="M12 3a14 14 0 0 0 0 18"/></svg>`,
  wifi: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/></svg>`,
  chevron: `<svg class="menu-card__chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>`,
  close: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
};

/**
 * Enable backdrop click light-dismiss for browsers lacking `closedby="any"`.
 * @param {HTMLDialogElement} dialog
 */
export function attachDialogLightDismissFallback(dialog) {
  if ('closedBy' in HTMLDialogElement.prototype) return;
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    const isInside =
      rect.top <= event.clientY &&
      event.clientY <= rect.top + rect.height &&
      rect.left <= event.clientX &&
      event.clientX <= rect.left + rect.width;
    if (!isInside) {
      dialog.close();
    }
  });
}

/**
 * Render the Main Menu screen into `container`.
 * @param {HTMLElement} container
 */
export function renderMenu(container) {
  const version = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.1.0';
  const soundOn = isSoundEnabled();
  const recentCount = getRecentGames().length;
  const savedGame = secureStorage.get(SAVED_GAME_KEY);
  const hasSavedGame = Boolean(
    savedGame &&
    typeof savedGame === 'object' &&
    (savedGame.pgn || (Array.isArray(savedGame.moves) && savedGame.moves.length > 0))
  );
  const savedLevel = savedGame?.options?.level || 'casual';
  const savedMovesCount = Array.isArray(savedGame?.moves) ? savedGame.moves.length : 0;

  // Read Learn & Tactics progress counts (including safe legacy migration for t3-* ids)
  const rawLearn = secureStorage.get('learnProgress');
  const legacyIds = Array.isArray(rawLearn?.completedIds) ? rawLearn.completedIds : [];
  const learnSet = new Set(legacyIds);
  const learnDone = LEARN_LESSONS.filter((l) => learnSet.has(l.id)).length;
  const learnTotal = LEARN_LESSONS.length;

  const rawTactics = secureStorage.get('tacticsProgress');
  const tacticsSet = new Set([
    ...(Array.isArray(rawTactics?.completedIds) ? rawTactics.completedIds : []),
    ...legacyIds.filter((id) => TACTICS_PUZZLES.some((p) => p.id === id)),
  ]);
  const tacticsDone = TACTICS_PUZZLES.filter((p) => tacticsSet.has(p.id)).length;
  const tacticsTotal = TACTICS_PUZZLES.length;

  let selectedLevel = secureStorage.get('lastLevel', 'casual');
  if (!AI_LEVELS.some((l) => l.id === selectedLevel)) selectedLevel = 'casual';
  let selectedSide = secureStorage.get('lastSide', 'white');
  if (!SIDES.some((s) => s.id === selectedSide)) selectedSide = 'white';

  const screen = document.createElement('section');
  screen.className = 'screen screen--entering';
  screen.setAttribute('aria-label', t('nav.menu'));

  screen.innerHTML = `
    <div class="screen__inner menu-shell">
      <aside class="menu-shell__side">
        <header class="topbar menu-topbar">
          <div class="topbar__group">
            <button
              type="button"
              class="icon-btn"
              data-action="toggle-lang"
              aria-label="${t('action.langSwitchAria')}"
            >
              ${t('action.langSwitch')}
            </button>
          </div>
          <div class="topbar__group">
            <button
              type="button"
              class="icon-btn ${soundOn ? 'icon-btn--active' : 'icon-btn--muted'}"
              data-action="toggle-sound"
              data-no-click-sfx="true"
              aria-pressed="${soundOn}"
              aria-label="${soundOn ? t('action.soundOnAria') : t('action.soundOffAria')}"
            >
              ${soundOn ? ICONS.soundOn : ICONS.soundOff}
            </button>
            <button
              type="button"
              class="icon-btn"
              data-action="open-about"
              aria-label="${t('action.settingsAria')}"
            >
              ${ICONS.gear}
            </button>
          </div>
        </header>

        <div class="menu__hero">
          <div class="menu__emblem">${CHESS_EMBLEM_SVG}</div>
          <div class="menu__hero-text">
            <h1 class="menu__title">${t('app.title')}</h1>
            <p class="menu__tagline">${t('app.subtitle')}</p>
          </div>
        </div>

        <button type="button" class="menu-recent-btn" data-action="open-recent">
          ${ICONS.history}
          <span>${t('recent.title')}</span>
          ${recentCount > 0 ? `<span class="badge badge--gold ltr">${recentCount}</span>` : ''}
        </button>

        <footer class="menu__footer">
          <p class="credit-line">${t('app.credit')}</p>
          <p class="menu__version ltr">${t('app.version', { version })}</p>
        </footer>
      </aside>

      <nav class="menu__actions menu-shell__main" aria-label="${t('nav.menu')}">
        <div id="menu-resume-slot" class="menu__resume-slot" data-slot="resume-game">${
          hasSavedGame
            ? `<button type="button" class="menu-card menu-card--primary" data-action="resume-game">
                <span class="menu-card__icon">${ICONS.play}</span>
                <span class="menu-card__body">
                  <span class="menu-card__title">${t('menu.resume')}</span>
                  <span class="menu-card__desc">${t('menu.resumeDesc', {
                    level: t(`level.${savedLevel}`),
                    moves: savedMovesCount,
                  })}</span>
                </span>
                ${ICONS.chevron}
              </button>`
            : ''
        }</div>

        <button type="button" class="menu-card ${hasSavedGame ? '' : 'menu-card--primary'}" data-action="open-ai-setup">
          <span class="menu-card__icon">${ICONS.ai}</span>
          <span class="menu-card__body">
            <span class="menu-card__title">${t('menu.playAi')}</span>
            <span class="menu-card__desc">${t('menu.playAiDesc')}</span>
          </span>
          ${ICONS.chevron}
        </button>

        <button type="button" class="menu-card" data-action="open-multiplayer">
          <span class="menu-card__icon">${ICONS.wifi}</span>
          <span class="menu-card__body">
            <span class="menu-card__title">${t('menu.multiplayer')}</span>
            <span class="menu-card__desc">${t('menu.multiplayerDesc')}</span>
          </span>
          ${ICONS.chevron}
        </button>

        <button type="button" class="menu-card" data-action="open-learn">
          <span class="menu-card__icon">${ICONS.learn}</span>
          <span class="menu-card__body">
            <span class="menu-card__title-row">
              <span class="menu-card__title">${t('menu.learn')}</span>
              <span class="badge badge--gold ltr">${learnDone}/${learnTotal}</span>
            </span>
            <span class="menu-card__desc">${t('menu.learnDesc')}</span>
          </span>
          ${ICONS.chevron}
        </button>

        <button type="button" class="menu-card" data-action="open-tactics">
          <span class="menu-card__icon">${ICONS.tactics}</span>
          <span class="menu-card__body">
            <span class="menu-card__title-row">
              <span class="menu-card__title">${t('menu.tactics')}</span>
              <span class="badge badge--gold ltr">${tacticsDone}/${tacticsTotal}</span>
            </span>
            <span class="menu-card__desc">${t('menu.tacticsDesc')}</span>
          </span>
          ${ICONS.chevron}
        </button>
      </nav>
    </div>

    <dialog class="sheet" closedby="any" aria-labelledby="ai-setup-title">
      <div class="sheet__content">
        <div class="sheet__handle" aria-hidden="true"></div>
        <div class="sheet__header">
          <h2 id="ai-setup-title" class="sheet__title">${t('setup.title')}</h2>
          <button
            type="button"
            class="icon-btn"
            data-action="close-sheet"
            aria-label="${t('nav.close')}"
          >
            ${ICONS.close}
          </button>
        </div>

        <div class="sheet__group">
          <span class="sheet__label">${t('setup.levelLabel')}</span>
          <div class="option-grid" role="group" aria-label="${t('setup.levelLabel')}">
            ${AI_LEVELS.map(
              (lvl) => `
                <button
                  type="button"
                  class="option-pill"
                  data-level="${lvl.id}"
                  aria-pressed="${lvl.id === selectedLevel}"
                >
                  <span>${t(lvl.labelKey)}</span>
                  <span class="option-pill__sub ltr">${t(lvl.subKey)}</span>
                </button>
              `
            ).join('')}
          </div>
          <p class="option-desc" data-el="level-desc" aria-live="polite">${t(
            AI_LEVELS.find((l) => l.id === selectedLevel)?.descKey || 'level.casualDesc'
          )}</p>
        </div>

        <div class="sheet__group">
          <span class="sheet__label">${t('setup.sideLabel')}</span>
          <div class="option-grid option-grid--3" role="group" aria-label="${t('setup.sideLabel')}">
            ${SIDES.map(
              (side) => `
                <button
                  type="button"
                  class="option-pill"
                  data-side="${side.id}"
                  aria-pressed="${side.id === selectedSide}"
                >
                  <span>${t(side.labelKey)}</span>
                </button>
              `
            ).join('')}
          </div>
        </div>

        <div class="sheet__actions">
          <button type="button" class="btn btn--secondary" data-action="close-sheet">
            ${t('nav.cancel')}
          </button>
          <button type="button" class="btn btn--primary" data-action="start-ai-game">
            ${t('setup.start')}
          </button>
        </div>
      </div>
    </dialog>
  `;

  container.replaceChildren(screen);

  const dialog = screen.querySelector('dialog.sheet');
  const levelDescEl = screen.querySelector('[data-el="level-desc"]');
  attachDialogLightDismissFallback(dialog);
  let closeRecentDialog = null;

  const updateSoundButton = (btn) => {
    const active = isSoundEnabled();
    btn.classList.toggle('icon-btn--active', active);
    btn.classList.toggle('icon-btn--muted', !active);
    btn.setAttribute('aria-pressed', String(active));
    btn.setAttribute('aria-label', active ? t('action.soundOnAria') : t('action.soundOffAria'));
    btn.innerHTML = active ? ICONS.soundOn : ICONS.soundOff;
  };

  screen.addEventListener('click', (event) => {
    const levelBtn = event.target.closest('[data-level]');
    if (levelBtn) {
      selectedLevel = levelBtn.dataset.level;
      screen.querySelectorAll('[data-level]').forEach((b) => {
        b.setAttribute('aria-pressed', String(b.dataset.level === selectedLevel));
      });
      const matched = AI_LEVELS.find((l) => l.id === selectedLevel);
      if (levelDescEl && matched) {
        levelDescEl.textContent = t(matched.descKey);
      }
      return;
    }

    const sideBtn = event.target.closest('[data-side]');
    if (sideBtn) {
      selectedSide = sideBtn.dataset.side;
      screen.querySelectorAll('[data-side]').forEach((b) => {
        b.setAttribute('aria-pressed', String(b.dataset.side === selectedSide));
      });
      return;
    }

    const actionBtn = event.target.closest('[data-action]');
    if (!actionBtn) return;

    const action = actionBtn.dataset.action;
    if (action === 'toggle-lang') {
      toggleLanguage();
    } else if (action === 'toggle-sound') {
      unlockAudio();
      const next = toggleSound();
      updateSoundButton(actionBtn);
      if (next) playSfx('click');
    } else if (action === 'open-about') {
      void navigate('about');
    } else if (action === 'open-recent') {
      closeRecentDialog?.();
      closeRecentDialog = showRecentGamesDialog();
    } else if (action === 'open-learn') {
      void navigate('learn');
    } else if (action === 'open-tactics') {
      void navigate('tactics');
    } else if (action === 'open-multiplayer') {
      void navigate('multiplayer');
    } else if (action === 'resume-game') {
      void navigate('game', { resume: true });
    } else if (action === 'open-ai-setup') {
      dialog.showModal();
    } else if (action === 'close-sheet') {
      dialog.close();
    } else if (action === 'start-ai-game') {
      dialog.close();
      void navigate('game', {
        mode: 'ai',
        level: selectedLevel,
        side: selectedSide,
      });
    }
  });

  return () => {
    if (dialog.open) dialog.close();
    closeRecentDialog?.();
  };
}
