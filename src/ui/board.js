/**
 * Reusable, responsive, touch-friendly Chessboard component.
 * Always dir="ltr" (coordinates & orientation never mirror in RTL languages).
 * Supports configurable FEN, orientation, interactivity, custom highlights,
 * move animation, and piece/target restrictions for future Learn & Tactics use.
 */

import { Chess } from 'chess.js';
import { t } from '../i18n/translations.js';
import { getPieceSvg } from './pieces.js';
import { BADGE_META, getClassSymbolSvg } from './classBadges.js';

export { getPieceSvg };

const DEFAULT_ARROW_COLOR = '#76c043';
const SVG_NS = 'http://www.w3.org/2000/svg';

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
 * @param {{ square: string, type: string } | null} [options.moveBadge=null] Review-only badge overlay
 * @param {Array<{ from: string, to: string, color?: string }>} [options.arrows=[]] Review-only arrow overlays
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
    checkmateSquare: options.highlights?.checkmateSquare || null,
    squares: options.highlights?.squares ? { ...options.highlights.squares } : {},
  };
  let moveBadge = options.moveBadge || null;
  let arrows = Array.isArray(options.arrows) ? options.arrows.slice() : [];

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
    grid.dataset.orientation = orientation;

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
      const isCheckmate = highlights.checkmateSquare === sq;
      const targetMoves = legalTargets.get(sq);
      const isHint = Boolean(targetMoves);
      const isCapture = Boolean(targetMoves && (piece || targetMoves.some((m) => m.flags.includes('e'))));

      btn.classList.toggle('sq--selected', isSelected);
      btn.classList.toggle('sq--last-move', isLastFrom || isLastTo);
      btn.classList.toggle('sq--check', isCheck && !isCheckmate);
      btn.classList.toggle('sq--checkmate', isCheckmate);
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

    syncArrowsOverlay();
    syncBadgeOverlay();
  }

  function squareToDisplayCoords(sq) {
    if (typeof sq !== 'string' || !/^[a-h][1-8]$/.test(sq)) return null;
    const fileIdx = FILES.indexOf(sq[0]);
    const rankNum = Number(sq[1]);
    if (orientation === 'w') {
      return { col: fileIdx, row: 8 - rankNum };
    }
    return { col: 7 - fileIdx, row: rankNum - 1 };
  }

  function buildArrowShape(from, to, color) {
    const a = squareToDisplayCoords(from);
    const b = squareToDisplayCoords(to);
    if (!a || !b || (a.col === b.col && a.row === b.row)) return null;

    const sqSize = 100;
    const x1 = (a.col + 0.5) * sqSize;
    const y1 = (a.row + 0.5) * sqSize;
    const x2 = (b.col + 0.5) * sqSize;
    const y2 = (b.row + 0.5) * sqSize;

    const dc = b.col - a.col;
    const dr = b.row - a.row;
    const isKnight = (Math.abs(dc) === 2 && Math.abs(dr) === 1) || (Math.abs(dc) === 1 && Math.abs(dr) === 2);

    const shaftW = 20;
    const headW = 48;
    const headL = 36;
    const startPull = 16;
    const endTipPull = 10;

    const g = document.createElementNS(SVG_NS, 'g');
    g.setAttribute('opacity', '0.86');

    if (isKnight) {
      // L-shaped Chess.com-style bent arrow along the longer axis first
      const horizFirst = Math.abs(dc) === 2;
      const elbowX = horizFirst ? x2 : x1;
      const elbowY = horizFirst ? y1 : y2;

      const sdx = Math.sign(elbowX - x1);
      const sdy = Math.sign(elbowY - y1);
      const edx = Math.sign(x2 - elbowX);
      const edy = Math.sign(y2 - elbowY);

      const sx = x1 + sdx * startPull;
      const sy = y1 + sdy * startPull;
      const tipX = x2 - edx * endTipPull;
      const tipY = y2 - edy * endTipPull;
      const baseX = tipX - edx * headL;
      const baseY = tipY - edy * headL;

      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', `M ${sx} ${sy} L ${elbowX} ${elbowY} L ${baseX} ${baseY}`);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', color);
      path.setAttribute('stroke-width', String(shaftW));
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      g.appendChild(path);

      const px = -edy * (headW / 2);
      const py = edx * (headW / 2);
      const head = document.createElementNS(SVG_NS, 'polygon');
      head.setAttribute('points', `${tipX},${tipY} ${baseX + px},${baseY + py} ${baseX - px},${baseY - py}`);
      head.setAttribute('fill', color);
      g.appendChild(head);
      return g;
    }

    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 1) return null;
    const ux = dx / len;
    const uy = dy / len;

    const sx = x1 + ux * startPull;
    const sy = y1 + uy * startPull;
    const tipX = x2 - ux * endTipPull;
    const tipY = y2 - uy * endTipPull;
    const baseX = tipX - ux * headL;
    const baseY = tipY - uy * headL;

    const line = document.createElementNS(SVG_NS, 'line');
    line.setAttribute('x1', String(sx));
    line.setAttribute('y1', String(sy));
    line.setAttribute('x2', String(baseX));
    line.setAttribute('y2', String(baseY));
    line.setAttribute('stroke', color);
    line.setAttribute('stroke-width', String(shaftW));
    line.setAttribute('stroke-linecap', 'round');
    g.appendChild(line);

    const px = -uy * (headW / 2);
    const py = ux * (headW / 2);
    const head = document.createElementNS(SVG_NS, 'polygon');
    head.setAttribute('points', `${tipX},${tipY} ${baseX + px},${baseY + py} ${baseX - px},${baseY - py}`);
    head.setAttribute('fill', color);
    g.appendChild(head);
    return g;
  }

  function syncArrowsOverlay() {
    const existing = grid.querySelector('.board-arrows');
    if (!Array.isArray(arrows) || arrows.length === 0) {
      if (existing) existing.remove();
      return;
    }

    let svg = existing;
    if (!svg) {
      svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('class', 'board-arrows');
      svg.setAttribute('viewBox', '0 0 800 800');
      svg.setAttribute('aria-hidden', 'true');
      svg.setAttribute('dir', 'ltr');
    }
    svg.replaceChildren();

    let count = 0;
    for (const arrow of arrows) {
      if (!arrow || !arrow.from || !arrow.to) continue;
      const shape = buildArrowShape(arrow.from, arrow.to, arrow.color || DEFAULT_ARROW_COLOR);
      if (shape) {
        svg.appendChild(shape);
        count += 1;
      }
    }

    if (count === 0) {
      svg.remove();
      return;
    }
    if (!svg.parentNode) {
      grid.appendChild(svg);
    }
  }

  function syncBadgeOverlay() {
    const existing = grid.querySelector('.board-badge-layer');
    if (!moveBadge || !moveBadge.square || !BADGE_META[moveBadge.type]) {
      if (existing) existing.remove();
      return;
    }

    const pos = squareToDisplayCoords(moveBadge.square);
    if (!pos) {
      if (existing) existing.remove();
      return;
    }

    const meta = BADGE_META[moveBadge.type];
    let layer = existing;
    if (!layer) {
      layer = document.createElement('div');
      layer.className = 'board-badge-layer';
      layer.setAttribute('aria-hidden', 'true');
      layer.setAttribute('dir', 'ltr');
    }

    const badge = document.createElement('span');
    badge.className = 'sq__badge';
    badge.dataset.badgeType = moveBadge.type;
    badge.dataset.badgeSquare = moveBadge.square;
    badge.style.setProperty('--badge-color', meta.color);

    // Position strictly in displayed top-right corner without clipping at board edges.
    // Board is 8x8 => 12.5% per square; badge width/height is 4.75% (~38% of a square).
    const rightPct = pos.col === 7 ? 0.35 : (7 - pos.col) * 12.5 - 0.35;
    const topPct = pos.row === 0 ? 0.35 : pos.row * 12.5 - 0.35;
    badge.style.right = `${rightPct}%`;
    badge.style.top = `${topPct}%`;
    badge.innerHTML = getClassSymbolSvg(moveBadge.type);

    layer.replaceChildren(badge);
    if (!layer.parentNode) {
      grid.appendChild(layer);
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
          checkmateSquare: opts.highlights.checkmateSquare ?? null,
          squares: opts.highlights.squares ? { ...opts.highlights.squares } : {},
        };
      }
      if ('moveBadge' in opts) {
        moveBadge = opts.moveBadge || null;
      }
      if ('arrows' in opts) {
        arrows = Array.isArray(opts.arrows) ? opts.arrows.slice() : [];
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

    setMoveBadge(nextBadge = null) {
      moveBadge = nextBadge || null;
      syncBadgeOverlay();
    },

    setArrows(nextArrows = []) {
      arrows = Array.isArray(nextArrows) ? nextArrows.slice() : [];
      syncArrowsOverlay();
    },

    setHighlights(next = {}) {
      highlights = {
        lastMove: next.lastMove ?? null,
        checkSquare: next.checkSquare ?? null,
        checkmateSquare: next.checkmateSquare ?? null,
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
