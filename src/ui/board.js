/**
 * Reusable, responsive, touch-friendly Chessboard component.
 * Always dir="ltr" (coordinates & orientation never mirror in RTL languages).
 * Supports configurable FEN, orientation, interactivity, custom highlights,
 * move animation, and piece/target restrictions for future Learn & Tactics use.
 */

import { Chess } from 'chess.js';
import { t } from '../i18n/translations.js';
import { getPieceSvg } from './pieces.js';

export { getPieceSvg };

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

export const BOARD_THEME_IDS = ['classic-green', 'tournament-wood', 'ocean-slate', 'night-comfort'];

/**
 * Apply a board theme preset via documentElement data attribute.
 * @param {string} themeId
 * @returns {'classic-green' | 'tournament-wood' | 'ocean-slate' | 'night-comfort'}
 */
export function applyBoardTheme(themeId) {
  const normalized = BOARD_THEME_IDS.includes(themeId) ? themeId : 'classic-green';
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
