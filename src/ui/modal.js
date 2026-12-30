/**
 * Reusable native <dialog> modal/sheet helpers:
 * confirm dialogs, promotion picker, and game-over celebration modal.
 */

import { t } from '../i18n/translations.js';
import { getPieceSvg } from './board.js';

const RESULT_ICONS = {
  win: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>`,
  loss: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>`,
  draw: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v18"/><path d="M5 9l7-3 7 3"/><path d="M5 15l7 3 7-3"/></svg>`,
};

function prefersReducedMotion() {
  return Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

function attachLightDismissFallback(dialog) {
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
      dialog.close('cancel');
    }
  });
}

function mountDialog({ centered = true, closedBy = 'any', ariaLabelledBy, className = '', innerHtml }) {
  const dialog = document.createElement('dialog');
  const baseClass = centered ? 'sheet sheet--centered' : 'sheet';
  dialog.className = className ? `${baseClass} ${className}` : baseClass;
  dialog.setAttribute('closedby', closedBy);
  if (ariaLabelledBy) dialog.setAttribute('aria-labelledby', ariaLabelledBy);
  dialog.innerHTML = innerHtml;
  document.body.appendChild(dialog);
  if (closedBy === 'any') {
    attachLightDismissFallback(dialog);
  }
  return dialog;
}

/**
 * Show a confirmation dialog. Resolves to `'confirm'` or `'cancel'`.
 *
 * @param {object} opts
 * @param {string} opts.title
 * @param {string} opts.message
 * @param {string} [opts.confirmLabel]
 * @param {string} [opts.cancelLabel]
 * @param {boolean} [opts.danger=false]
 * @returns {Promise<'confirm' | 'cancel'>}
 */
export function showConfirmDialog({
  title,
  message,
  confirmLabel = t('nav.confirm'),
  cancelLabel = t('nav.cancel'),
  danger = false,
}) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      if (dialog.open) dialog.close(value);
      dialog.remove();
      resolve(value);
    };

    const dialog = mountDialog({
      centered: true,
      closedBy: 'any',
      ariaLabelledBy: 'modal-confirm-title',
      innerHtml: `
        <div class="sheet__content">
          <h2 id="modal-confirm-title" class="sheet__title">${title}</h2>
          <p class="about__note">${message}</p>
          <div class="sheet__actions">
            <button type="button" class="btn btn--secondary" data-result="cancel">
              ${cancelLabel}
            </button>
            <button
              type="button"
              class="btn ${danger ? 'btn--danger-solid' : 'btn--primary'}"
              data-result="confirm"
            >
              ${confirmLabel}
            </button>
          </div>
        </div>
      `,
    });

    dialog.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-result]');
      if (!btn) return;
      finish(btn.dataset.result === 'confirm' ? 'confirm' : 'cancel');
    });

    dialog.addEventListener('close', () => finish('cancel'));
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      finish('cancel');
    });

    dialog.showModal();
  });
}

/**
 * Show a promotion piece picker modal for Q / R / B / N.
 * Resolves to the chosen piece letter or `null` if cancelled.
 *
 * @param {'w' | 'b'} color
 * @param {string[]} [choices=['q', 'r', 'b', 'n']]
 * @returns {Promise<'q' | 'r' | 'b' | 'n' | null>}
 */
export function showPromotionDialog(color, choices = ['q', 'r', 'b', 'n']) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      if (dialog.open) dialog.close();
      dialog.remove();
      resolve(value);
    };

    const dialog = mountDialog({
      centered: true,
      closedBy: 'any',
      ariaLabelledBy: 'modal-promo-title',
      innerHtml: `
        <div class="sheet__content">
          <h2 id="modal-promo-title" class="sheet__title">${t('game.promoteTitle')}</h2>
          <div class="promo-grid" role="group" aria-label="${t('game.promoteTitle')}">
            ${choices
              .map(
                (type) => `
                  <button
                    type="button"
                    class="promo-btn"
                    data-piece="${type}"
                    aria-label="${t(`piece.${type}`)}"
                  >
                    <span class="promo-btn__svg">${getPieceSvg(color, type)}</span>
                    <span class="promo-btn__label">${t(`piece.${type}`)}</span>
                  </button>
                `
              )
              .join('')}
          </div>
          <button type="button" class="btn btn--secondary btn--full" data-cancel="true">
            ${t('nav.cancel')}
          </button>
        </div>
      `,
    });

    dialog.addEventListener('click', (event) => {
      const pieceBtn = event.target.closest('[data-piece]');
      if (pieceBtn) {
        finish(pieceBtn.dataset.piece);
        return;
      }
      if (event.target.closest('[data-cancel]')) {
        finish(null);
      }
    });

    dialog.addEventListener('close', () => finish(null));
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      finish(null);
    });

    dialog.showModal();
  });
}

/**
 * Lightweight CSS gold confetti burst for wins (skipped when prefers-reduced-motion: reduce).
 */
function buildConfettiMarkup() {
  if (prefersReducedMotion()) return '';
  const colors = ['#f2d48b', '#e2bd6b', '#ffd43b', '#fff3c4', '#c99e46', '#96c65f'];
  const count = 26;
  const pieces = [];
  for (let i = 0; i < count; i += 1) {
    const left = Math.round(((i * 37) % 100));
    const delay = ((i % 7) * 0.14).toFixed(2);
    const dur = (1.9 + (i % 5) * 0.3).toFixed(2);
    const color = colors[i % colors.length];
    const size = 6 + (i % 3) * 2;
    const drift = ((i % 2 === 0 ? 1 : -1) * (14 + (i % 4) * 9));
    pieces.push(
      `<span class="confetti-piece" style="--c-left:${left}%;--c-delay:${delay}s;--c-dur:${dur}s;--c-color:${color};--c-size:${size}px;--c-drift:${drift}px"></span>`
    );
  }
  return `<div class="gameover-confetti" aria-hidden="true">${pieces.join('')}</div>`;
}

/**
 * Show the Game Over modal with icon banner, reason, optional win confetti,
 * and Game Review (primary), Rematch, and Main Menu buttons.
 * Uses a 2-column layout in landscape so it fits 800x360 without scrolling.
 *
 * @param {object} opts
 * @param {string} opts.headline
 * @param {string} opts.reason
 * @param {string} opts.subtext
 * @param {'win' | 'loss' | 'draw'} opts.outcome
 * @param {boolean} [opts.celebrate=true]
 * @param {() => void} [opts.onRematch]
 * @param {() => void} [opts.onMenu]
 * @param {() => void} [opts.onReview]
 */
export function showGameOverDialog({
  headline,
  reason,
  subtext,
  outcome = 'draw',
  celebrate = true,
  onRematch,
  onMenu,
  onReview,
}) {
  const normalizedOutcome = outcome === 'win' || outcome === 'loss' ? outcome : 'draw';
  const toneClass = `gameover__badge--${normalizedOutcome}`;
  const bannerToneClass = `gameover__banner--${normalizedOutcome}`;
  const iconSvg = RESULT_ICONS[normalizedOutcome];
  const confettiHtml = normalizedOutcome === 'win' && celebrate ? buildConfettiMarkup() : '';

  const reviewBtnHtml =
    typeof onReview === 'function'
      ? `<button type="button" class="btn btn--primary btn--full gameover__btn-primary" data-action="review" autofocus>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>
          <span>${t('game.review')}</span>
        </button>`
      : '';

  const dialog = mountDialog({
    centered: true,
    closedBy: 'closerequest',
    className: `gameover-dialog gameover-dialog--${normalizedOutcome}`,
    ariaLabelledBy: 'modal-gameover-title',
    innerHtml: `
      ${confettiHtml}
      <div class="sheet__content gameover">
        <div class="gameover__banner ${bannerToneClass}">
          <span class="gameover__icon" aria-hidden="true">${iconSvg}</span>
          <h2 id="modal-gameover-title" class="gameover__title">${headline}</h2>
          <div class="gameover__badge ${toneClass}">${reason}</div>
          <p class="gameover__sub">${subtext}</p>
        </div>
        <div class="gameover__actions">
          ${reviewBtnHtml}
          <button type="button" class="btn btn--secondary btn--full" data-action="rematch">
            ${t('game.rematch')}
          </button>
          <button type="button" class="btn btn--ghost btn--full gameover__btn-menu" data-action="menu">
            ${t('game.mainMenu')}
          </button>
        </div>
      </div>
    `,
  });

  dialog.dataset.outcome = normalizedOutcome;

  let closed = false;
  const closeAnd = (cb) => {
    if (closed) return;
    closed = true;
    if (dialog.open) dialog.close();
    dialog.remove();
    cb?.();
  };

  dialog.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'rematch') {
      closeAnd(onRematch);
    } else if (btn.dataset.action === 'menu') {
      closeAnd(onMenu);
    } else if (btn.dataset.action === 'review') {
      closeAnd(onReview);
    }
  });

  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    closeAnd(onMenu);
  });

  dialog.showModal();

  return () => {
    if (!closed) {
      closed = true;
      if (dialog.open) dialog.close();
      dialog.remove();
    }
  };
}

/**
 * Show a sleek match pause/menu dialog during fullscreen gameplay.
 * Keeps secondary actions (Sound, Language, Restart/Draw, Resign, Menu)
 * neatly tucked away so the chessboard owns the entire screen.
 *
 * @param {object} opts
 * @param {string} [opts.badge]
 * @param {boolean} opts.soundOn
 * @param {boolean} [opts.showRestart=false]
 * @param {boolean} [opts.showDraw=false]
 * @param {boolean} [opts.canResign=true]
 * @param {boolean} [opts.canDraw=true]
 * @param {() => boolean} [opts.onToggleSound]
 * @param {() => void} [opts.onToggleLang]
 * @param {() => void} [opts.onRestart]
 * @param {() => void} [opts.onDraw]
 * @param {() => void} [opts.onResign]
 * @param {() => void} [opts.onMenu]
 * @returns {() => void} cleanup function
 */
export function showGameMenuDialog({
  badge = '',
  soundOn = true,
  showRestart = false,
  showDraw = false,
  canResign = true,
  canDraw = true,
  onToggleSound,
  onToggleLang,
  onRestart,
  onDraw,
  onResign,
  onMenu,
}) {
  const iconSoundOn = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`;
  const iconSoundOff = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`;
  const iconLang = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>`;
  const iconRestart = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><polyline points="21 3 21 8 16 8"/></svg>`;
  const iconDraw = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="9" x2="19" y2="9"/><line x1="5" y1="15" x2="19" y2="15"/></svg>`;
  const iconResign = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>`;
  const iconMenu = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`;

  const dialog = mountDialog({
    centered: true,
    closedBy: 'any',
    className: 'game-menu-dialog',
    ariaLabelledBy: 'modal-gamemenu-title',
    innerHtml: `
      <div class="sheet__content game-menu">
        <div class="game-menu__head">
          <h2 id="modal-gamemenu-title" class="sheet__title game-menu__title">${t('game.menu')}</h2>
          ${badge ? `<span class="badge badge--gold">${badge}</span>` : ''}
        </div>

        <div class="game-menu__toggles">
          <button
            type="button"
            class="game-menu__chip ${soundOn ? 'is-active' : ''}"
            data-action="toggle-sound"
            data-no-click-sfx="true"
            aria-pressed="${soundOn}"
          >
            <span class="game-menu__chip-icon" data-el="sound-icon">${soundOn ? iconSoundOn : iconSoundOff}</span>
            <span>${t('action.sound')}</span>
            <span class="game-menu__chip-state" data-el="sound-state">${soundOn ? t('action.on') : t('action.off')}</span>
          </button>

          <button type="button" class="game-menu__chip" data-action="toggle-lang">
            <span class="game-menu__chip-icon">${iconLang}</span>
            <span>${t('action.language')}</span>
            <span class="game-menu__chip-state">${t('action.langSwitch')}</span>
          </button>
        </div>

        <div class="game-menu__list">
          ${showRestart ? `
            <button type="button" class="game-menu__item" data-action="restart">
              ${iconRestart}
              <span>${t('game.restart')}</span>
            </button>
          ` : ''}
          ${showDraw ? `
            <button type="button" class="game-menu__item" data-action="draw" ${canDraw ? '' : 'disabled'}>
              ${iconDraw}
              <span>${t('lan.drawOffer')}</span>
            </button>
          ` : ''}
          <button type="button" class="game-menu__item game-menu__item--danger" data-action="resign" ${canResign ? '' : 'disabled'}>
            ${iconResign}
            <span>${t('game.resign')}</span>
          </button>
          <button type="button" class="game-menu__item" data-action="menu">
            ${iconMenu}
            <span>${t('game.mainMenu')}</span>
          </button>
        </div>

        <button type="button" class="btn btn--primary btn--full game-menu__resume" data-action="resume">
          ${t('game.resume')}
        </button>
      </div>
    `,
  });

  let closed = false;
  const closeAnd = (cb) => {
    if (closed) return;
    closed = true;
    if (dialog.open) dialog.close();
    dialog.remove();
    cb?.();
  };

  dialog.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-action]');
    if (!btn || btn.disabled) return;
    const action = btn.dataset.action;

    if (action === 'toggle-sound') {
      const next = Boolean(onToggleSound?.());
      btn.classList.toggle('is-active', next);
      btn.setAttribute('aria-pressed', String(next));
      const iconEl = btn.querySelector('[data-el="sound-icon"]');
      const stateEl = btn.querySelector('[data-el="sound-state"]');
      if (iconEl) iconEl.innerHTML = next ? iconSoundOn : iconSoundOff;
      if (stateEl) stateEl.textContent = next ? t('action.on') : t('action.off');
    } else if (action === 'toggle-lang') {
      closeAnd(onToggleLang);
    } else if (action === 'restart') {
      closeAnd(onRestart);
    } else if (action === 'draw') {
      closeAnd(onDraw);
    } else if (action === 'resign') {
      closeAnd(onResign);
    } else if (action === 'menu') {
      closeAnd(onMenu);
    } else if (action === 'resume') {
      closeAnd(null);
    }
  });

  dialog.addEventListener('close', () => {
    if (!closed) {
      closed = true;
      dialog.remove();
    }
  });

  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    closeAnd(null);
  });

  dialog.showModal();

  return () => {
    if (!closed) {
      closed = true;
      if (dialog.open) dialog.close();
      dialog.remove();
    }
  };
}
