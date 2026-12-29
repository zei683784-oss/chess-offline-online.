/**
 * Reusable, responsive, touch-friendly Chessboard component.
 * Always dir="ltr" (coordinates & orientation never mirror in RTL languages).
 * Supports configurable FEN, orientation, interactivity, custom highlights,
 * move animation, and piece/target restrictions for future Learn & Tactics use.
 */

import { Chess } from 'chess.js';
import { t } from '../i18n/translations.js';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

/**
 * Clean, high-contrast Staunton-inspired inline SVG chess pieces.
 * Colors come from theme CSS variables so pieces remain legible on every theme.
 */
function makePieceSvg(type, color) {
  const isWhite = color === 'w';
  const fill = isWhite ? 'var(--piece-white-fill)' : 'var(--piece-black-fill)';
  const stroke = isWhite ? 'var(--piece-white-stroke)' : 'var(--piece-black-stroke)';
  const detail = isWhite ? 'var(--piece-white-detail)' : 'var(--piece-black-detail)';
  const sw = isWhite ? '1.8' : '1.5';

  const paths = {
    p: `
      <circle cx="22.5" cy="12" r="4.5" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>
      <path d="M16 25c0-4 2.5-6.8 6.5-6.8S29 21 29 25c0 2.6-1.2 4.6-3 5.8 3.2 1.8 5.5 5 6 9.2H13c.5-4.2 2.8-7.4 6-9.2-1.8-1.2-3-3.2-3-5.8z" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/>
      <path d="M15.5 36.5h14" stroke="${detail}" stroke-width="1.6" stroke-linecap="round"/>
    `,
    r: `
      <path d="M11 10h4v4h5v-4h5v4h5v-4h4v8l-3 3v12l4 3v4H10v-4l4-3V21l-3-3v-8z" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/>
      <path d="M14 21h17M14 33h17M11 36.5h23" stroke="${detail}" stroke-width="1.4" stroke-linecap="round"/>
    `,
    n: `
      <path d="M13 40h20v-4c-1-3-3-5-2-9 1-4.5 3.5-8.5 1-14-1.8-4-6-6.2-10-6.5l-1-3.5c-1.8.8-2.8 2.2-3.4 4-3.8 1.5-6.6 5-7.6 10-.5 2.5 1 4.2 3.2 4.2l4.8-.3c.5 1.8-.4 3.4-2.2 4.4-2.4 1.3-4.2 3.8-4.2 7.2V36l1.4 4z" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/>
      <circle cx="19.5" cy="14" r="1.4" fill="${stroke}"/>
      <path d="M22.5 10c4.8 1.4 7.5 6.2 7 12.2M13 36h19.5" stroke="${detail}" stroke-width="1.5" stroke-linecap="round"/>
    `,
    b: `
      <circle cx="22.5" cy="7.5" r="2.2" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>
      <path d="M22.5 10c-5.5 4.2-7.5 9.8-6 15.2.8 2.8 2.4 4.8 4 6-3.2 1.2-5.5 3.4-6.5 6.3H31c-1-2.9-3.3-5.1-6.5-6.3 1.6-1.2 3.2-3.2 4-6 1.5-5.4-.5-11-6-15.2z" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/>
      <path d="M12 40h21v-2.5H12V40z" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/>
      <path d="M22.5 16v7M19 19.5h7" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round"/>
      <path d="M16.5 32.5h12" stroke="${detail}" stroke-width="1.5" stroke-linecap="round"/>
    `,
    q: `
      <circle cx="8" cy="14" r="2.3" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>
      <circle cx="15" cy="10" r="2.3" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>
      <circle cx="22.5" cy="8.5" r="2.3" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>
      <circle cx="30" cy="10" r="2.3" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>
      <circle cx="37" cy="14" r="2.3" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>
      <path d="M9.5 16.5l4 13.5h18l4-13.5-7 7.5-6-12.5-6 12.5-7-7.5z" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/>
      <path d="M12.5 30h20l1.5 6.5c0 2-1 3.5-2.5 3.5h-18c-1.5 0-2.5-1.5-2.5-3.5L12.5 30z" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/>
      <path d="M13 33.5h19M12.5 36.8h20" stroke="${detail}" stroke-width="1.4" stroke-linecap="round"/>
    `,
    k: `
      <path d="M22.5 5v8M18.5 8.5h8" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M22.5 13c-3.5-1.8-7.5-1-9 2.5-1.8 4.2 1 9 4.5 12h9c3.5-3 6.3-7.8 4.5-12-1.5-3.5-5.5-4.3-9-2.5z" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/>
      <path d="M13.5 19c-4.2-2-7.5 1-6.5 5.8.8 3.6 3.8 6.4 6.5 7.7M31.5 19c4.2-2 7.5 1 6.5 5.8-.8 3.6-3.8 6.4-6.5 7.7" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/>
      <path d="M12 31h21l1 5.5c0 2-1.2 3.5-3 3.5H14c-1.8 0-3-1.5-3-3.5L12 31z" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/>
      <path d="M12.5 34h20M12 37h21" stroke="${detail}" stroke-width="1.4" stroke-linecap="round"/>
    `,
  };

  return `<svg class="piece-svg" viewBox="0 0 45 45" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${paths[type]}</svg>`;
}

const PIECE_SVGS = {};
for (const c of ['w', 'b']) {
  for (const p of ['p', 'n', 'b', 'r', 'q', 'k']) {
    PIECE_SVGS[`${c}${p}`] = makePieceSvg(p, c);
  }
}

/**
 * Return the inline SVG markup for a chess piece code (e.g., 'wp', 'bk').
 * @param {'w'|'b'} color
 * @param {'p'|'n'|'b'|'r'|'q'|'k'} type
 * @returns {string}
 */
export function getPieceSvg(color, type) {
  return PIECE_SVGS[`${color}${type}`] || '';
}

export const BOARD_THEME_IDS = ['obsidian-gold', 'classic-walnut', 'slate-blue'];

/**
 * Apply a board theme preset via documentElement data attribute.
 * @param {string} themeId
 * @returns {'obsidian-gold' | 'classic-walnut' | 'slate-blue'}
 */
export function applyBoardTheme(themeId) {
  const normalized = BOARD_THEME_IDS.includes(themeId) ? themeId : 'obsidian-gold';
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.dataset.boardTheme = normalized;
  }
  return normalized;
}

function prefersReducedMotion() {
  return Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

/**
 * Create a reusable interactive chessboard component.
 *
 * @param {object} [options]
 * @param {string} [options.fen] Starting FEN
 * @param {'w'|'b'} [options.orientation='w'] Bottom side
 * @param {boolean} [options.interactive=true] Whether clicks trigger moves
 * @param {{ lastMove?: {from:string,to:string}|null, checkSquare?: string|null, squares?: Record<string,string> }} [options.highlights]
 * @param {((square: string, piece: {type:string,color:string}) => boolean) | null} [options.allowPiece]
 * @param {((from: string, to: string, move: object) => boolean) | null} [options.allowTarget]
 * @param {((move: {from:string,to:string,promotion?:string,san?:string}) => void) | null} [options.onMove]
 * @param {((ctx: {from:string,to:string,color:'w'|'b',choices:string[]}) => Promise<string|null>) | null} [options.onPromotionRequest]
 * @param {((square: string|null) => void) | null} [options.onSelect]
 */
export function createBoard(options = {}) {
  const chess = new Chess(options.fen || undefined);
  let orientation = options.orientation === 'b' ? 'b' : 'w';
  let interactive = options.interactive !== false;
  let allowPiece = options.allowPiece || null;
  let allowTarget = options.allowTarget || null;
  let onMove = options.onMove || null;
  let onPromotionRequest = options.onPromotionRequest || null;
  let onSelect = options.onSelect || null;
  let highlights = {
    lastMove: options.highlights?.lastMove || null,
    checkSquare: options.highlights?.checkSquare || null,
    squares: options.highlights?.squares ? { ...options.highlights.squares } : {},
  };

  let selectedSquare = null;
  let legalTargets = new Map(); // targetSquare -> array of verbose moves
  let pendingPromotion = false;
  let destroyed = false;

  const wrapper = document.createElement('div');
  wrapper.className = 'board-wrap';
  wrapper.setAttribute('dir', 'ltr');

  const grid = document.createElement('div');
  grid.className = 'board';
  grid.setAttribute('dir', 'ltr');
  grid.setAttribute('role', 'grid');
  grid.setAttribute('aria-label', t('game.boardLabel'));
  wrapper.appendChild(grid);

  const squareEls = new Map();

  function getOrderedSquares() {
    const ranks = orientation === 'w' ? RANKS : [...RANKS].reverse();
    const files = orientation === 'w' ? FILES : [...FILES].reverse();
    const list = [];
    for (let r = 0; r < 8; r += 1) {
      for (let f = 0; f < 8; f += 1) {
        const rank = ranks[r];
        const file = files[f];
        const sq = `${file}${rank}`;
        const fileIdx = FILES.indexOf(file);
        const rankNum = Number(rank);
        const isLight = (fileIdx + rankNum) % 2 === 0;
        list.push({
          sq,
          file,
          rank,
          isLight,
          showRankCoord: f === 0,
          showFileCoord: r === 7,
        });
      }
    }
    return list;
  }

  function renderGrid() {
    grid.replaceChildren();
    squareEls.clear();

    const ordered = getOrderedSquares();
    for (const info of ordered) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `sq ${info.isLight ? 'sq--light' : 'sq--dark'}`;
      btn.dataset.square = info.sq;
      btn.setAttribute('role', 'gridcell');
      btn.setAttribute('aria-label', info.sq);
      btn.setAttribute('data-no-click-sfx', 'true');

      if (info.showRankCoord) {
        const rc = document.createElement('span');
        rc.className = 'sq__coord sq__coord--rank ltr';
        rc.setAttribute('aria-hidden', 'true');
        rc.textContent = info.rank;
        btn.appendChild(rc);
      }

      if (info.showFileCoord) {
        const fc = document.createElement('span');
        fc.className = 'sq__coord sq__coord--file ltr';
        fc.setAttribute('aria-hidden', 'true');
        fc.textContent = info.file;
        btn.appendChild(fc);
      }

      grid.appendChild(btn);
      squareEls.set(info.sq, btn);
    }

    syncPiecesAndHighlights();
  }

  function syncPiecesAndHighlights() {
    for (const [sq, btn] of squareEls.entries()) {
      const piece = chess.get(sq);

      // Update highlight classes
      const isSelected = sq === selectedSquare;
      const isLastFrom = highlights.lastMove?.from === sq;
      const isLastTo = highlights.lastMove?.to === sq;
      const isCheck = highlights.checkSquare === sq;
      const targetMoves = legalTargets.get(sq);
      const isHint = Boolean(targetMoves);
      const isCapture = Boolean(targetMoves && (piece || targetMoves.some((m) => m.flags.includes('e'))));

      btn.classList.toggle('sq--selected', isSelected);
      btn.classList.toggle('sq--last-move', isLastFrom || isLastTo);
      btn.classList.toggle('sq--check', isCheck);
      btn.classList.toggle('sq--hint', isHint && !isCapture);
      btn.classList.toggle('sq--capture', isHint && isCapture);

      // Custom highlight tags (for Step 3 Learn & Tactics)
      const prevCustom = btn.dataset.highlight;
      const nextCustom = highlights.squares?.[sq];
      if (nextCustom) {
        btn.dataset.highlight = nextCustom;
      } else if (prevCustom) {
        delete btn.dataset.highlight;
      }

      // Render piece SVG cleanly without disturbing coordinate spans
      const existingPiece = btn.querySelector('.sq__piece');
      const nextCode = piece ? `${piece.color}${piece.type}` : '';
      if (existingPiece) {
        if (existingPiece.dataset.piece !== nextCode) {
          if (nextCode) {
            existingPiece.dataset.piece = nextCode;
            existingPiece.innerHTML = getPieceSvg(piece.color, piece.type);
          } else {
            existingPiece.remove();
          }
        }
      } else if (nextCode) {
        const pieceWrap = document.createElement('span');
        pieceWrap.className = 'sq__piece';
        pieceWrap.dataset.piece = nextCode;
        pieceWrap.innerHTML = getPieceSvg(piece.color, piece.type);
        btn.appendChild(pieceWrap);
      }

      // Accessible square label
      btn.setAttribute('aria-label', nextCode ? `${sq} ${nextCode}` : sq);
    }
  }

  function animatePieceMove(from, to, color, type) {
    if (prefersReducedMotion()) return;
    const fromEl = squareEls.get(from);
    const toEl = squareEls.get(to);
    if (!fromEl || !toEl) return;

    const boardRect = grid.getBoundingClientRect();
    const fromRect = fromEl.getBoundingClientRect();
    const toRect = toEl.getBoundingClientRect();
    if (!boardRect.width || !fromRect.width) return;

    const ghost = document.createElement('div');
    ghost.className = 'board-ghost-piece';
    ghost.innerHTML = getPieceSvg(color, type);
    ghost.style.inlineSize = `${toRect.width}px`;
    ghost.style.blockSize = `${toRect.height}px`;
    ghost.style.insetInlineStart = `${fromRect.left - boardRect.left}px`;
    ghost.style.insetBlockStart = `${fromRect.top - boardRect.top}px`;

    // Temporarily hide destination piece during short slide
    const targetPieceEl = toEl.querySelector('.sq__piece');
    if (targetPieceEl) targetPieceEl.style.visibility = 'hidden';

    grid.appendChild(ghost);
    const dx = toRect.left - fromRect.left;
    const dy = toRect.top - fromRect.top;

    const anim = ghost.animate(
      [
        { transform: 'translate3d(0, 0, 0)' },
        { transform: `translate3d(${dx}px, ${dy}px, 0)` },
      ],
      { duration: 170, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
    );

    const cleanup = () => {
      ghost.remove();
      if (targetPieceEl) targetPieceEl.style.visibility = '';
    };
    anim.onfinish = cleanup;
    anim.oncancel = cleanup;
  }

  function clearSelection() {
    selectedSquare = null;
    legalTargets.clear();
    syncPiecesAndHighlights();
    onSelect?.(null);
  }

  function selectSquare(sq) {
    const piece = chess.get(sq);
    if (!piece) {
      clearSelection();
      return;
    }
    if (piece.color !== chess.turn()) {
      clearSelection();
      return;
    }
    if (allowPiece && !allowPiece(sq, piece)) {
      clearSelection();
      return;
    }

    selectedSquare = sq;
    legalTargets.clear();

    const moves = chess.moves({ square: sq, verbose: true });
    for (const move of moves) {
      if (allowTarget && !allowTarget(sq, move.to, move)) continue;
      if (!legalTargets.has(move.to)) {
        legalTargets.set(move.to, []);
      }
      legalTargets.get(move.to).push(move);
    }

    syncPiecesAndHighlights();
    onSelect?.(sq);
  }

  async function handleSquareTap(sq) {
    if (!interactive || pendingPromotion || destroyed) return;

    const piece = chess.get(sq);

    if (selectedSquare) {
      // Tapping selected square deselects
      if (sq === selectedSquare) {
        clearSelection();
        return;
      }

      // Tapping a legal target triggers the move
      const candidateMoves = legalTargets.get(sq);
      if (candidateMoves && candidateMoves.length > 0) {
        const from = selectedSquare;
        let chosenPromotion;

        if (candidateMoves.some((m) => Boolean(m.promotion))) {
          if (typeof onPromotionRequest === 'function') {
            pendingPromotion = true;
            const choices = ['q', 'r', 'b', 'n'];
            const picked = await onPromotionRequest({
              from,
              to: sq,
              color: chess.turn(),
              choices,
            });
            pendingPromotion = false;
            if (!picked || destroyed) {
              return;
            }
            chosenPromotion = picked;
          } else {
            chosenPromotion = 'q';
          }
        }

        clearSelection();
        const moveObj = { from, to: sq };
        if (chosenPromotion) moveObj.promotion = chosenPromotion;
        onMove?.(moveObj);
        return;
      }

      // Tapping another own piece switches selection smoothly
      if (piece && piece.color === chess.turn()) {
        selectSquare(sq);
        return;
      }

      clearSelection();
      return;
    }

    if (piece && piece.color === chess.turn()) {
      selectSquare(sq);
    }
  }

  const handleClick = (event) => {
    const btn = event.target.closest('.sq');
    if (!btn || !grid.contains(btn)) return;
    void handleSquareTap(btn.dataset.square);
  };

  grid.addEventListener('click', handleClick);

  renderGrid();

  return {
    el: wrapper,

    /**
     * Load a new position FEN, optionally animating a move `{ from, to, color, type }`.
     */
    setPosition(fen, opts = {}) {
      if (opts.highlights) {
        highlights = {
          lastMove: opts.highlights.lastMove ?? null,
          checkSquare: opts.highlights.checkSquare ?? null,
          squares: opts.highlights.squares ? { ...opts.highlights.squares } : {},
        };
      }
      chess.load(fen);
      selectedSquare = null;
      legalTargets.clear();
      syncPiecesAndHighlights();

      if (opts.animateMove) {
        const { from, to } = opts.animateMove;
        const movedPiece = chess.get(to);
        if (movedPiece) {
          animatePieceMove(from, to, movedPiece.color, movedPiece.type);
        }
      }
    },

    setHighlights(next = {}) {
      highlights = {
        lastMove: next.lastMove ?? null,
        checkSquare: next.checkSquare ?? null,
        squares: next.squares ? { ...next.squares } : {},
      };
      syncPiecesAndHighlights();
    },

    setOrientation(nextOrientation) {
      const normalized = nextOrientation === 'b' ? 'b' : 'w';
      if (orientation === normalized) return;
      orientation = normalized;
      renderGrid();
    },

    setInteractive(next) {
      interactive = Boolean(next);
      wrapper.classList.toggle('board-wrap--locked', !interactive);
      if (!interactive && selectedSquare) {
        clearSelection();
      }
    },

    setRestrictions({ allowPiece: ap = null, allowTarget: at = null } = {}) {
      allowPiece = ap;
      allowTarget = at;
      clearSelection();
    },

    flip() {
      orientation = orientation === 'w' ? 'b' : 'w';
      renderGrid();
    },

    clearSelection,

    destroy() {
      destroyed = true;
      grid.removeEventListener('click', handleClick);
      wrapper.remove();
    },
  };
}
