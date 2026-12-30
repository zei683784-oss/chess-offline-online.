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
