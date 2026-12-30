/**
 * Reusable native <dialog> modal/sheet helpers:
 * confirm dialogs, promotion picker, and game-over modal.
 */

import { t } from '../i18n/translations.js';
import { getPieceSvg } from './board.js';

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

function mountDialog({ centered = true, closedBy = 'any', ariaLabelledBy, innerHtml }) {
  const dialog = document.createElement('dialog');
  dialog.className = centered ? 'sheet sheet--centered' : 'sheet';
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
 * Show the Game Over modal with result details, Rematch, and Main Menu buttons.
 *
 * @param {object} opts
 * @param {string} opts.headline
 * @param {string} opts.reason
 * @param {string} opts.subtext
 * @param {'win' | 'loss' | 'draw'} opts.outcome
 * @param {() => void} [opts.onRematch]
 * @param {() => void} [opts.onMenu]
 * @param {() => void} [opts.onReview]
 */
export function showGameOverDialog({
  headline,
  reason,
  subtext,
  outcome = 'draw',
  onRematch,
  onMenu,
  onReview,
}) {
  const toneClass =
    outcome === 'win'
      ? 'gameover__badge--win'
      : outcome === 'loss'
        ? 'gameover__badge--loss'
        : 'gameover__badge--draw';

  const reviewBtnHtml =
    typeof onReview === 'function'
      ? `<button type="button" class="btn btn--review btn--full" data-action="review">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>
          <span>${t('game.review')}</span>
        </button>`
      : '';

  const dialog = mountDialog({
    centered: true,
    closedBy: 'closerequest',
    ariaLabelledBy: 'modal-gameover-title',
    innerHtml: `
      <div class="sheet__content gameover">
        <div class="gameover__badge ${toneClass}">${reason}</div>
        <h2 id="modal-gameover-title" class="gameover__title">${headline}</h2>
        <p class="about__note gameover__sub">${subtext}</p>
        ${reviewBtnHtml}
        <div class="sheet__actions">
          <button type="button" class="btn btn--secondary" data-action="menu">
            ${t('game.mainMenu')}
          </button>
          <button type="button" class="btn btn--primary" data-action="rematch">
            ${t('game.rematch')}
          </button>
        </div>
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
