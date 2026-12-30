/**
 * Pure, deterministic Post-Game Review analysis engine.
 * Zero DOM or Web Worker globals — runs identically in Node.js and Web Workers.
 *
 * All evaluations in the public output are WHITE-perspective objects:
 *   { cp: number, mate: number | null }
 * where positive favors White and negative favors Black.
 * Internally, the search uses side-to-move perspective (negamax) and converts
 * explicitly at the boundary.
 *
 * Determinism guarantees:
 * - Zero wall-clock checks in search (node caps only).
 * - Zero randomness (no Math.random).
 * - Deterministic move ordering and tie-breaking.
 * - Iterative deepening ONLY returns scores from fully completed iterations.
 */

import { Chess } from 'chess.js';
import { PIECE_VALUES } from './eval.js';
import { STANDARD_START_FEN, isStandardStartFen, lookupBook, positionKey } from './openingBook.js';

export const REVIEW_VERSION = 2;

// Classification thresholds (named constants for clarity and table testing)
export const THRESHOLDS = Object.freeze({
  BLUNDER_LOSS: 20,
  MISS_BEST_WIN: 75,
  MISS_MIN_LOSS: 12,
  MISTAKE_MIN_LOSS: 10.5,
  INACCURACY_MIN_LOSS: 5.5,
  BRILLIANT_MAX_LOSS: 1.5,
  BRILLIANT_MAX_BEST_WIN: 95,
  BRILLIANT_MIN_PLAYED_WIN: 48,
  GREAT_MAX_LOSS: 1.5,
  GREAT_MIN_GAP: 15,
  GREAT_MAX_BEST_WIN: 99,
  BEST_MAX_LOSS: 0.8,
  EXCELLENT_MAX_LOSS: 2.5,
  GOOD_MAX_LOSS: 5.5,
  SACRIFICE_MIN_DEFICIT: 200,
  VERIFY_BLUNDER_MAX_LOSS: 35,
  VERIFY_DECIDED_WIN: 97,
});

export const CLASS_KEYS = Object.freeze([
  'book',
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
]);

// Symbols are UI identifiers rendered as SVG (no emoji).
export const CLASS_META = Object.freeze({
  book: Object.freeze({ color: '#a88865', symbol: 'book' }),
  brilliant: Object.freeze({ color: '#1baca6', symbol: '!!' }),
  great: Object.freeze({ color: '#5c8bb0', symbol: '!' }),
  best: Object.freeze({ color: '#96bc4b', symbol: 'star' }),
  excellent: Object.freeze({ color: '#96bc4b', symbol: 'check' }),
  good: Object.freeze({ color: '#81b64c', symbol: 'check' }),
  inaccuracy: Object.freeze({ color: '#f7c631', symbol: '?!' }),
  mistake: Object.freeze({ color: '#e58f2a', symbol: '?' }),
  miss: Object.freeze({ color: '#ff7769', symbol: 'cross' }),
  blunder: Object.freeze({ color: '#ca3431', symbol: '??' }),
});

const MODE_CONFIG = Object.freeze({
  quick: Object.freeze({
    depth: 3,
    quiescenceDepth: 2,
    nodeCap: 15_000,
    verifyDepth: 4,
    verifyNodeCap: 40_000,
    ttMaxSize: 50_000,
  }),
  deep: Object.freeze({
    depth: 4,
    quiescenceDepth: 2,
    nodeCap: 60_000,
    verifyDepth: 4,
    verifyNodeCap: 120_000,
    ttMaxSize: 100_000,
  }),
});

const MATE_SCORE = 100_000;
const MATE_THRESHOLD = MATE_SCORE - 1_000;
const INF = 1_000_000_000;

const TT_EXACT = 0;
const TT_LOWER = 1;
const TT_UPPER = 2;

const SAC_PIECE_VALUES = Object.freeze({
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 0,
});

// Piece-square tables oriented from White's perspective (index 0 = a8, 63 = h1).
// Mirrors eval.js weights without calling chess.moves() inside static leaf eval.
const PST_PAWN = [
   0,   0,   0,   0,   0,   0,   0,   0,
  50,  50,  50,  50,  50,  50,  50,  50,
  10,  10,  20,  30,  30,  20,  10,  10,
   5,   5,  10,  27,  27,  10,   5,   5,
   0,   0,   0,  24,  24,   0,   0,   0,
   5,  -5, -10,   0,   0, -10,  -5,   5,
   5,  10,  10, -20, -20,  10,  10,   5,
   0,   0,   0,   0,   0,   0,   0,   0,
];

const PST_KNIGHT = [
 -50, -40, -30, -30, -30, -30, -40, -50,
 -40, -20,   0,   0,   0,   0, -20, -40,
 -30,   0,  10,  15,  15,  10,   0, -30,
 -30,   5,  15,  20,  20,  15,   5, -30,
 -30,   0,  15,  20,  20,  15,   0, -30,
 -30,   5,  10,  15,  15,  10,   5, -30,
 -40, -20,   0,   5,   5,   0, -20, -40,
 -50, -40, -30, -30, -30, -30, -40, -50,
];

const PST_BISHOP = [
 -20, -10, -10, -10, -10, -10, -10, -20,
 -10,   0,   0,   0,   0,   0,   0, -10,
 -10,   0,   8,  10,  10,   8,   0, -10,
 -10,   5,   5,  12,  12,   5,   5, -10,
 -10,   0,  10,  12,  12,  10,   0, -10,
 -10,  10,  10,  10,  10,  10,  10, -10,
 -10,   6,   0,   0,   0,   0,   6, -10,
 -20, -10, -10, -10, -10, -10, -10, -20,
];

const PST_ROOK = [
   0,   0,   0,   0,   0,   0,   0,   0,
   5,  10,  10,  10,  10,  10,  10,   5,
  -5,   0,   0,   0,   0,   0,   0,  -5,
  -5,   0,   0,   0,   0,   0,   0,  -5,
  -5,   0,   0,   0,   0,   0,   0,  -5,
  -5,   0,   0,   0,   0,   0,   0,  -5,
  -5,   0,   0,   0,   0,   0,   0,  -5,
   0,   0,   0,   6,   6,   0,   0,   0,
];

const PST_QUEEN = [
 -20, -10, -10,  -5,  -5, -10, -10, -20,
 -10,   0,   0,   0,   0,   0,   0, -10,
 -10,   0,   5,   5,   5,   5,   0, -10,
  -5,   0,   5,   5,   5,   5,   0,  -5,
   0,   0,   5,   5,   5,   5,   0,  -5,
 -10,   5,   5,   5,   5,   5,   0, -10,
 -10,   0,   5,   0,   0,   0,   0, -10,
 -20, -10, -10,  -5,  -5, -10, -10, -20,
];

const PST_KING_MID = [
 -30, -40, -40, -50, -50, -40, -40, -30,
 -30, -40, -40, -50, -50, -40, -40, -30,
 -30, -40, -40, -50, -50, -40, -40, -30,
 -30, -40, -40, -50, -50, -40, -40, -30,
 -20, -30, -30, -40, -40, -30, -30, -20,
 -10, -20, -20, -20, -20, -20, -20, -10,
  20,  20,   0,   0,   0,   0,  20,  20,
  20,  30,  10,   0,   0,  10,  30,  20,
];

const PST_KING_END = [
 -50, -40, -30, -20, -20, -30, -40, -50,
 -30, -20, -10,   0,   0, -10, -20, -30,
 -30, -10,  20,  30,  30,  20, -10, -30,
 -30, -10,  30,  40,  40,  30, -10, -30,
 -30, -10,  30,  40,  40,  30, -10, -30,
 -30, -10,  20,  30,  30,  20, -10, -30,
 -30, -30,   0,   0,   0,   0, -30, -30,
 -50, -30, -30, -30, -30, -30, -30, -50,
];

const PST_BY_TYPE = {
  p: PST_PAWN,
  n: PST_KNIGHT,
  b: PST_BISHOP,
  r: PST_ROOK,
  q: PST_QUEEN,
};

const MAX_PHASE_MATERIAL =
  4 * (PIECE_VALUES.n + PIECE_VALUES.b + PIECE_VALUES.r) + 2 * PIECE_VALUES.q;

function clamp(val, min, max) {
  if (Number.isNaN(val)) return min;
  if (val < min) return min;
  if (val > max) return max;
  return val;
}

function winPctFromCp(cp) {
  if (!Number.isFinite(cp)) {
    if (Number.isNaN(cp)) return 50;
    return cp > 0 ? 100 : 0;
  }
  const raw = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
  return clamp(raw, 0, 100);
}

/**
 * Convert centipawns or an eval object ({ cp, mate }) into winning percentage [0, 100].
 * Positive values favor the side whose perspective the input represents.
 * Forced mates map to exactly 100 (positive mate) or 0 (negative mate).
 * @param {number | { cp?: number, mate?: number | null }} input
 * @returns {number}
 */
export function winPct(input) {
  if (input && typeof input === 'object') {
    if (input.mate !== null && input.mate !== undefined && input.mate !== 0) {
      return input.mate > 0 ? 100 : 0;
    }
    return winPctFromCp(input.cp ?? 0);
  }
  return winPctFromCp(Number(input));
}

/**
 * Convert win-percentage loss into a 0..100 accuracy score.
 * @param {number} loss
 * @returns {number}
 */
export function accuracyFromLoss(loss) {
  const safeLoss = Number.isFinite(loss) ? Math.max(0, loss) : 100;
  const raw = 103.1668 * Math.exp(-0.04354 * safeLoss) - 3.1669;
  return clamp(raw, 0, 100);
}

/**
 * Build a deterministic cache key for a game review result.
 * @param {string} gameId
 * @param {'quick' | 'deep'} [mode]
 * @returns {string}
 */
export function reviewCacheKey(gameId, mode = 'quick') {
  const norm = mode === 'deep' ? 'deep' : 'quick';
  return `review:v${REVIEW_VERSION}:${norm}:${String(gameId ?? '')}`;
}

/**
 * Parse a UCI move string (e.g. "e2e4" or "e7e8q") into a chess.js move object.
 * @param {string} uci
 * @returns {{ from: string, to: string, promotion?: string } | null}
 */
export function parseUci(uci) {
  if (typeof uci !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) {
    return null;
  }
  const out = { from: uci.slice(0, 2), to: uci.slice(2, 4) };
  if (uci.length === 5) out.promotion = uci[4];
  return out;
}

function toUci(move) {
  return `${move.from}${move.to}${move.promotion || ''}`;
}

function internalToEval(score) {
  if (Math.abs(score) >= MATE_THRESHOLD) {
    const sign = score > 0 ? 1 : -1;
    const plies = Math.max(0, MATE_SCORE - Math.abs(score));
    // Already checkmated on board uses signed +/-1 so JSON preserves mate sign safely.
    const movesToMate = Math.max(1, Math.ceil(plies / 2));
    return { cp: sign * MATE_SCORE, mate: sign * movesToMate };
  }
  return { cp: Math.round(score), mate: null };
}

function evalToWhite(ev, sideToMove) {
  if (sideToMove === 'w') {
    return { cp: ev.cp, mate: ev.mate };
  }
  return {
    cp: ev.cp === 0 ? 0 : -ev.cp,
    mate: ev.mate === null ? null : -ev.mate,
  };
}

function evalToMover(whiteEval, moverColor) {
  if (moverColor === 'w') {
    return { cp: whiteEval.cp, mate: whiteEval.mate };
  }
  return {
    cp: whiteEval.cp === 0 ? 0 : -whiteEval.cp,
    mate: whiteEval.mate === null ? null : -whiteEval.mate,
  };
}

function isPositiveMate(ev) {
  return ev.mate !== null && ev.mate !== undefined && ev.mate > 0;
}

function isNegativeMate(ev) {
  return ev.mate !== null && ev.mate !== undefined && ev.mate < 0;
}

/**
 * Pure move classifier applying the exact priority order specified for Post-Game Review.
 *
 * @param {{
 *   inBook?: boolean,
 *   playedIsBest?: boolean,
 *   bestWin: number,
 *   secondWin: number | null,
 *   playedWin: number,
 *   loss: number,
 *   legalMoveCount: number,
 *   isRecapture?: boolean,
 *   sacrifice?: boolean,
 *   allowsForcedMate?: boolean,
 *   bestHadMate?: boolean,
 *   playedKeepsMate?: boolean,
 * }} inputs
 * @returns {string} One of CLASS_KEYS
 */
export function classifyMove(inputs) {
  const {
    inBook = false,
    playedIsBest = false,
    bestWin = 50,
    secondWin = null,
    playedWin = 50,
    loss = 0,
    legalMoveCount = 2,
    isRecapture = false,
    sacrifice = false,
    allowsForcedMate = false,
    bestHadMate = false,
    playedKeepsMate = false,
  } = inputs;

  // 1. book
  if (inBook) return 'book';
  // 2. forced move (never brilliant/great)
  if (legalMoveCount === 1) return 'best';
  // 3. blunder
  if (loss > THRESHOLDS.BLUNDER_LOSS || allowsForcedMate) return 'blunder';
  // 4. miss
  if (
    (bestWin >= THRESHOLDS.MISS_BEST_WIN &&
      loss > THRESHOLDS.MISS_MIN_LOSS &&
      loss <= THRESHOLDS.BLUNDER_LOSS) ||
    (bestHadMate && !playedKeepsMate && loss <= THRESHOLDS.BLUNDER_LOSS)
  ) {
    return 'miss';
  }
  // 5. mistake
  if (loss > THRESHOLDS.MISTAKE_MIN_LOSS && loss <= THRESHOLDS.BLUNDER_LOSS) {
    return 'mistake';
  }
  // 6. inaccuracy
  if (loss > THRESHOLDS.INACCURACY_MIN_LOSS && loss <= THRESHOLDS.MISTAKE_MIN_LOSS) {
    return 'inaccuracy';
  }
  // 7. brilliant
  if (
    loss <= THRESHOLDS.BRILLIANT_MAX_LOSS &&
    sacrifice &&
    !isRecapture &&
    bestWin < THRESHOLDS.BRILLIANT_MAX_BEST_WIN &&
    playedWin >= THRESHOLDS.BRILLIANT_MIN_PLAYED_WIN
  ) {
    return 'brilliant';
  }
  // 8. great
  if (
    loss <= THRESHOLDS.GREAT_MAX_LOSS &&
    secondWin !== null &&
    secondWin !== undefined &&
    bestWin - secondWin >= THRESHOLDS.GREAT_MIN_GAP &&
    bestWin < THRESHOLDS.GREAT_MAX_BEST_WIN &&
    !isRecapture
  ) {
    return 'great';
  }
  // 9. best
  if (playedIsBest || loss <= THRESHOLDS.BEST_MAX_LOSS) return 'best';
  // 10. excellent
  if (loss <= THRESHOLDS.EXCELLENT_MAX_LOSS) return 'excellent';
  // 11. good
  if (loss <= THRESHOLDS.GOOD_MAX_LOSS) return 'good';
  return 'good';
}

function materialBalanceFast(chess, perspectiveColor) {
  const board = chess._board;
  let score = 0;
  for (let r = 0; r < 128; r += 16) {
    for (let c = 0; c < 8; c += 1) {
      const piece = board[r + c];
      if (!piece) continue;
      const val = SAC_PIECE_VALUES[piece.type] || 0;
      score += piece.color === perspectiveColor ? val : -val;
    }
  }
  return score;
}

const PROMO_TO_CODE = { n: 1, b: 2, r: 3, q: 4 };

function internalMoveCode(m) {
  return (m.from << 12) | (m.to << 4) | (m.promotion ? (PROMO_TO_CODE[m.promotion] || 0) : 0);
}

/**
 * Pure sacrifice detector using chess.js and a capped material-only capture quiescence.
 * Returns true when the mover's material deficit grows by >= 200 versus before the move
 * and a non-pawn piece of the mover is involved (moved or captured in the forcing reply).
 *
 * @param {string} fenBefore
 * @param {string | { from: string, to: string, promotion?: string }} move
 * @returns {boolean}
 */
export function detectSacrifice(fenBefore, move) {
  const chess = new Chess(fenBefore);
  const moverColor = chess._turn;
  const beforeBalance = materialBalanceFast(chess, moverColor);

  const parsed = typeof move === 'string' ? (parseUci(move) || move) : move;
  let applied;
  try {
    applied = chess.move(parsed);
  } catch {
    return false;
  }
  if (!applied) return false;

  const movedNonPawn = applied.piece !== 'p';
  let opponentCanCaptureNonPawn = false;
  let nodes = 0;
  const MAX_NODES = 64;

  function capQ(depth, isMoverTurn) {
    nodes += 1;
    const standPat = materialBalanceFast(chess, moverColor);
    if (depth <= 0 || nodes >= MAX_NODES) return standPat;

    const allMoves = chess._moves({ legal: true });
    const captures = [];
    for (let i = 0; i < allMoves.length; i += 1) {
      if (allMoves[i].captured) captures.push(allMoves[i]);
    }
    if (captures.length === 0) return standPat;

    // Deterministic MVV-LVA insertion sort
    const scores = new Int32Array(captures.length);
    for (let i = 0; i < captures.length; i += 1) {
      const m = captures[i];
      scores[i] = (SAC_PIECE_VALUES[m.captured] || 0) * 10 - (SAC_PIECE_VALUES[m.piece] || 0);
    }
    for (let i = 1; i < captures.length; i += 1) {
      const m = captures[i];
      const s = scores[i];
      const code = internalMoveCode(m);
      let j = i - 1;
      while (j >= 0 && (scores[j] < s || (scores[j] === s && internalMoveCode(captures[j]) > code))) {
        captures[j + 1] = captures[j];
        scores[j + 1] = scores[j];
        j -= 1;
      }
      captures[j + 1] = m;
      scores[j + 1] = s;
    }

    if (isMoverTurn) {
      let best = standPat;
      for (let i = 0; i < captures.length; i += 1) {
        if (nodes >= MAX_NODES) break;
        chess._makeMove(captures[i]);
        const val = capQ(depth - 1, false);
        chess._undoMove();
        if (val > best) best = val;
      }
      return best;
    }

    let best = standPat;
    for (let i = 0; i < captures.length; i += 1) {
      if (nodes >= MAX_NODES) break;
      const m = captures[i];
      if (m.captured && m.captured !== 'p') {
        opponentCanCaptureNonPawn = true;
      }
      chess._makeMove(m);
      const val = capQ(depth - 1, true);
      chess._undoMove();
      if (val < best) best = val;
    }
    return best;
  }

  const afterBalance = capQ(4, false);
  const deficitGrown = beforeBalance - afterBalance;
  return deficitGrown >= THRESHOLDS.SACRIFICE_MIN_DEFICIT && (movedNonPawn || opponentCanCaptureNonPawn);
}

/**
 * Compute per-player accuracies and classification counts from analyzed plies.
 * @param {Array<{ color: 'w' | 'b', classification: string, accuracy: number }>} plies
 */
export function summarize(plies) {
  const emptyCounts = () => {
    const obj = {};
    for (const k of CLASS_KEYS) obj[k] = 0;
    return obj;
  };
  const counts = { w: emptyCounts(), b: emptyCounts() };
  let wSum = 0;
  let wN = 0;
  let bSum = 0;
  let bN = 0;

  for (const ply of plies) {
    const color = ply.color === 'b' ? 'b' : 'w';
    if (counts[color][ply.classification] !== undefined) {
      counts[color][ply.classification] += 1;
    }
    if (ply.classification !== 'book') {
      if (color === 'w') {
        wSum += ply.accuracy;
        wN += 1;
      } else {
        bSum += ply.accuracy;
        bN += 1;
      }
    }
  }

  return {
    whiteAccuracy: wN > 0 ? wSum / wN : 100,
    blackAccuracy: bN > 0 ? bSum / bN : 100,
    counts,
  };
}

/**
 * Fast zero-allocation static evaluation reading chess.js internal 0x88 board directly.
 * Returns centipawns from the side-to-move's perspective.
 */
function staticEvalSideToMove(chess) {
  const board = chess._board;
  let score = 0;
  let phaseMaterial = 0;
  let whiteBishops = 0;
  let blackBishops = 0;
  let whiteKingIdx = -1;
  let blackKingIdx = -1;

  for (let row = 0; row < 8; row += 1) {
    const rowOff = row << 4;
    const wRowBase = row << 3;
    const bRowBase = (7 - row) << 3;
    for (let col = 0; col < 8; col += 1) {
      const piece = board[rowOff | col];
      if (!piece) continue;

      const isWhite = piece.color === 'w';
      const pstIdx = isWhite ? wRowBase | col : bRowBase | col;
      const type = piece.type;

      if (type === 'k') {
        if (isWhite) whiteKingIdx = pstIdx;
        else blackKingIdx = pstIdx;
        continue;
      }

      const material = PIECE_VALUES[type];
      const term = material + PST_BY_TYPE[type][pstIdx];
      score += isWhite ? term : -term;

      if (type !== 'p') phaseMaterial += material;
      if (type === 'b') {
        if (isWhite) whiteBishops += 1;
        else blackBishops += 1;
      }
    }
  }

  const endgameRatio = 1 - Math.min(1, phaseMaterial / MAX_PHASE_MATERIAL);
  if (whiteKingIdx >= 0) {
    score += PST_KING_MID[whiteKingIdx] * (1 - endgameRatio) + PST_KING_END[whiteKingIdx] * endgameRatio;
  }
  if (blackKingIdx >= 0) {
    score -= PST_KING_MID[blackKingIdx] * (1 - endgameRatio) + PST_KING_END[blackKingIdx] * endgameRatio;
  }
  if (whiteBishops >= 2) score += 28;
  if (blackBishops >= 2) score -= 28;

  const turnSign = chess._turn === 'w' ? 1 : -1;
  return Math.round(score * turnSign);
}

const FILES = 'abcdefgh';
function sq0x88ToAlg(sq) {
  return FILES[sq & 7] + (8 - (sq >> 4));
}

function internalToUci(m) {
  return `${sq0x88ToAlg(m.from)}${sq0x88ToAlg(m.to)}${m.promotion || ''}`;
}

/**
 * Create a deterministic review searcher backed by a shared transposition table,
 * killer moves, and history heuristic table.
 *
 * Uses chess.js internal `_moves`, `_makeMove`, `_undoMove`, `_board`, `_turn`,
 * and BigInt `_hash` with integer move keys to avoid SAN/FEN/string allocations
 * inside the search tree.
 */
function createChessJsSearcher(ttMaxSize) {
  const tt = new Map();
  const killersA = new Int32Array(32);
  const killersB = new Int32Array(32);
  const history = new Int32Array(64 * 64);
  const sortScores = Array.from({ length: 32 }, () => new Int32Array(256));
  const sortCodes = Array.from({ length: 32 }, () => new Int32Array(256));

  function ttSet(key, depth, score, flag, bestCode) {
    const existing = tt.get(key);
    if (existing) {
      if (depth >= existing.depth) {
        existing.depth = depth;
        existing.score = score;
        existing.flag = flag;
        existing.bestCode = bestCode;
      }
      return;
    }
    if (tt.size >= ttMaxSize) {
      // Deterministic eviction: delete oldest inserted entry (Map insertion order)
      const oldestKey = tt.keys().next().value;
      tt.delete(oldestKey);
    }
    tt.set(key, { depth, score, flag, bestCode });
  }

  function orderInternalMoves(moves, ttBestCode, ply) {
    const n = moves.length;
    if (n <= 1) return moves;
    const pIdx = ply < 32 ? ply : 31;
    const k0 = killersA[pIdx];
    const k1 = killersB[pIdx];
    const scores = sortScores[pIdx];
    const codes = sortCodes[pIdx];

    for (let i = 0; i < n; i += 1) {
      const m = moves[i];
      const code = internalMoveCode(m);
      codes[i] = code;
      if (ttBestCode !== 0 && code === ttBestCode) {
        scores[i] = 10_000_000;
      } else if (m.captured) {
        scores[i] = 1_000_000 + (PIECE_VALUES[m.captured] || 0) * 10 - (PIECE_VALUES[m.piece] || 0);
      } else if (m.promotion) {
        scores[i] = 900_000 + (PIECE_VALUES[m.promotion] || 0);
      } else if (k0 !== 0 && code === k0) {
        scores[i] = 800_000;
      } else if (k1 !== 0 && code === k1) {
        scores[i] = 700_000;
      } else {
        const f64 = ((m.from >> 4) << 3) | (m.from & 7);
        const t64 = ((m.to >> 4) << 3) | (m.to & 7);
        scores[i] = history[(f64 << 6) | t64];
      }
    }

    // In-place deterministic insertion sort (primary: score desc, tie: moveCode asc)
    for (let i = 1; i < n; i += 1) {
      const m = moves[i];
      const s = scores[i];
      const c = codes[i];
      let j = i - 1;
      while (j >= 0 && (scores[j] < s || (scores[j] === s && codes[j] > c))) {
        moves[j + 1] = moves[j];
        scores[j + 1] = scores[j];
        codes[j + 1] = codes[j];
        j -= 1;
      }
      moves[j + 1] = m;
      scores[j + 1] = s;
      codes[j + 1] = c;
    }
    return moves;
  }

  function clearHeuristics() {
    killersA.fill(0);
    killersB.fill(0);
    history.fill(0);
  }

  /**
   * Deterministic top-2 multi-PV iterative-deepening root search.
   * Only returns results from FULLY completed iterations.
   */
  function searchTop2(fen, maxDepth, quiescenceDepth, nodeCap) {
    const chess = new Chess(fen);
    const rootInternal = chess._moves({ legal: true });
    const legalMoveCount = rootInternal.length;

    if (legalMoveCount === 0) {
      const isMate = chess.isCheckmate();
      const score = isMate ? -MATE_SCORE : 0;
      return {
        score,
        bestMoveUci: null,
        secondScore: null,
        secondMoveUci: null,
        legalMoveCount: 0,
        depthCompleted: maxDepth,
        nodes: 1,
        aborted: false,
        terminal: true,
        isCheckmate: isMate,
      };
    }

    clearHeuristics();

    const state = {
      nodes: 0,
      aborted: false,
      nodeCap,
    };

    const checkNodeCap = () => {
      if (state.nodes >= state.nodeCap) {
        state.aborted = true;
      }
      return state.aborted;
    };

    function quiescence(alpha, beta, qDepth, ply) {
      state.nodes += 1;
      if (checkNodeCap()) return 0;

      const standPat = staticEvalSideToMove(chess);
      if (qDepth <= 0) return standPat;
      if (standPat >= beta) return beta;
      if (standPat > alpha) alpha = standPat;

      const moves = chess._moves({ legal: true });
      const captures = [];
      for (let i = 0; i < moves.length; i += 1) {
        const m = moves[i];
        if (m.captured || m.promotion) captures.push(m);
      }
      if (captures.length === 0) return standPat;

      orderInternalMoves(captures, 0, ply);
      for (let i = 0; i < captures.length; i += 1) {
        chess._makeMove(captures[i]);
        const val = -quiescence(-beta, -alpha, qDepth - 1, ply + 1);
        chess._undoMove();
        if (state.aborted) return 0;
        if (val >= beta) return beta;
        if (val > alpha) alpha = val;
      }
      return alpha;
    }

    function negamax(depth, alpha, beta, ply) {
      state.nodes += 1;
      if (checkNodeCap()) return 0;

      const origAlpha = alpha;
      const hashKey = chess._hash;
      const ttEntry = tt.get(hashKey);
      let ttBestCode = 0;

      if (ttEntry) {
        ttBestCode = ttEntry.bestCode;
        if (ttEntry.depth >= depth) {
          let ttScore = ttEntry.score;
          if (ttScore > MATE_THRESHOLD) ttScore -= ply;
          else if (ttScore < -MATE_THRESHOLD) ttScore += ply;

          if (ttEntry.flag === TT_EXACT) return ttScore;
          if (ttEntry.flag === TT_LOWER && ttScore >= beta) return ttScore;
          if (ttEntry.flag === TT_UPPER && ttScore <= alpha) return ttScore;
        }
      }

      if (depth <= 0) {
        return quiescence(alpha, beta, quiescenceDepth, ply);
      }

      const moves = chess._moves({ legal: true });
      if (moves.length === 0) {
        if (chess.inCheck()) {
          return -MATE_SCORE + ply;
        }
        return 0; // Stalemate
      }

      orderInternalMoves(moves, ttBestCode, ply);
      let bestScore = -INF;
      let bestCode = internalMoveCode(moves[0]);

      for (let i = 0; i < moves.length; i += 1) {
        const m = moves[i];
        chess._makeMove(m);
        const val = -negamax(depth - 1, -beta, -alpha, ply + 1);
        chess._undoMove();

        if (state.aborted) return 0;

        if (val > bestScore) {
          bestScore = val;
          bestCode = internalMoveCode(m);
        }
        if (val > alpha) {
          alpha = val;
        }
        if (alpha >= beta) {
          if (!m.captured && !m.promotion && ply < 32) {
            const mk = internalMoveCode(m);
            if (killersA[ply] !== mk) {
              killersB[ply] = killersA[ply];
              killersA[ply] = mk;
            }
            const f64 = ((m.from >> 4) << 3) | (m.from & 7);
            const t64 = ((m.to >> 4) << 3) | (m.to & 7);
            const hIdx = (f64 << 6) | t64;
            history[hIdx] = Math.min(history[hIdx] + depth * depth, 500_000);
          }
          break;
        }
      }

      let storedScore = bestScore;
      if (storedScore > MATE_THRESHOLD) storedScore += ply;
      else if (storedScore < -MATE_THRESHOLD) storedScore -= ply;

      let flag = TT_EXACT;
      if (bestScore <= origAlpha) flag = TT_UPPER;
      else if (bestScore >= beta) flag = TT_LOWER;

      ttSet(hashKey, depth, storedScore, flag, bestCode);
      return bestScore;
    }

    let pvCode = 0;
    let completedDepth = 0;
    let bestScore = 0;
    let bestMoveObj = rootInternal[0];
    let secondScore = null;
    let secondMoveObj = null;
    let lastAborted = false;

    for (let depth = 1; depth <= maxDepth; depth += 1) {
      if (state.nodes >= state.nodeCap) {
        lastAborted = true;
        break;
      }

      orderInternalMoves(rootInternal, pvCode, 0);
      let top1Score = -INF;
      let top1Move = rootInternal[0];
      let top2Score = -INF;
      let top2Move = null;

      // Top-2 multi-PV root search:
      // First two root moves use full window; subsequent moves lower alpha to
      // current second-best score - 1 so top-2 ordering and scores stay exact.
      for (let i = 0; i < legalMoveCount; i += 1) {
        const m = rootInternal[i];
        const alpha = i < 2 ? -INF : top2Score - 1;
        const beta = INF;

        chess._makeMove(m);
        const score = -negamax(depth - 1, -beta, -alpha, 1);
        chess._undoMove();

        if (state.aborted) {
          lastAborted = true;
          break;
        }

        if (score > top1Score) {
          top2Score = top1Score;
          top2Move = top1Move;
          top1Score = score;
          top1Move = m;
        } else if (score > top2Score) {
          top2Score = score;
          top2Move = m;
        }
      }

      if (state.aborted) {
        // NEVER commit a partially searched iteration
        lastAborted = true;
        break;
      }

      bestScore = top1Score;
      bestMoveObj = top1Move;
      pvCode = internalMoveCode(top1Move);
      if (legalMoveCount >= 2 && top2Move !== null && top2Score > -INF) {
        secondScore = top2Score;
        secondMoveObj = top2Move;
      } else {
        secondScore = null;
        secondMoveObj = null;
      }
      completedDepth = depth;

      ttSet(chess._hash, depth, bestScore, TT_EXACT, pvCode);

      if (Math.abs(bestScore) >= MATE_THRESHOLD) {
        break;
      }
    }

    return {
      score: bestScore,
      bestMoveUci: internalToUci(bestMoveObj),
      secondScore,
      secondMoveUci: secondMoveObj ? internalToUci(secondMoveObj) : null,
      legalMoveCount,
      depthCompleted: completedDepth,
      nodes: state.nodes,
      aborted: lastAborted,
      terminal: false,
      isCheckmate: false,
    };
  }

  return { searchTop2 };
}

/**
 * Helper: given a starting FEN and list of UCI moves, generate SAN strings & FENs.
 */
function buildTimeline(initialFen, movesUci) {
  const chess = new Chess(initialFen);
  const fens = [chess.fen()];
  const moves = [];

  for (let i = 0; i < movesUci.length; i += 1) {
    const rawUci = movesUci[i];
    const parsed = parseUci(rawUci);
    if (!parsed) {
      throw new Error(`Invalid UCI move "${rawUci}" at ply ${i + 1}`);
    }
    const fenBefore = chess.fen();
    const applied = chess.move(parsed);
    if (!applied) {
      throw new Error(`Illegal UCI move "${rawUci}" at ply ${i + 1}`);
    }
    const fenAfter = chess.fen();
    moves.push({
      ply: i,
      color: applied.color,
      uci: toUci(applied),
      san: applied.san,
      from: applied.from,
      to: applied.to,
      captured: applied.captured || null,
      fenBefore,
      fenAfter,
    });
    fens.push(fenAfter);
  }

  return { fens, moves };
}

function uciToSan(fen, uci) {
  if (!uci) return null;
  const parsed = parseUci(uci);
  if (!parsed) return null;
  const chess = new Chess(fen);
  const applied = chess.move(parsed);
  return applied ? applied.san : null;
}

/**
 * Analyze a completed (or partial) chess game asynchronously with deterministic results.
 *
 * NOTE on one-ply depth asymmetry:
 * Each position p_i is searched ONCE at depth D (returning top-2 moves and scores).
 * For ply i, if the played move is NOT one of the top-2 root moves from p_i, its
 * evaluation is taken as the negated score of the search of p_{i+1} (depth D).
 * This introduces at most a 1-ply horizon difference relative to bestEval; winPct
 * loss is always clamped at >= 0.
 *
 * NOTE on book plies:
 * Moves recognized by the offline opening book are classified 'book' without searching
 * and assigned neutral { cp: 0, mate: null } evals for the graph/eval bar. The position
 * immediately after the last book move IS searched normally because it is the first
 * non-book ply's "before" position.
 *
 * @param {{
 *   initialFen?: string,
 *   movesUci: string[],
 *   mode?: 'quick' | 'deep',
 *   onProgress?: (current: number, total: number) => void,
 *   isCancelled?: () => boolean,
 *   yieldFn?: () => Promise<void>,
 *   _profile?: object,
 * }} options
 * @returns {Promise<object | null>}
 */
export async function analyzeGame(options) {
  const {
    initialFen = STANDARD_START_FEN,
    movesUci = [],
    mode: rawMode = 'quick',
    onProgress = null,
    isCancelled = () => false,
    yieldFn = () => new Promise((resolve) => setTimeout(resolve, 0)),
    _profile = null,
  } = options || {};

  const mode = rawMode === 'deep' ? 'deep' : 'quick';
  const cfg = MODE_CONFIG[mode];
  const total = movesUci.length;

  if (isCancelled()) return null;

  const { fens, moves } = buildTimeline(initialFen, movesUci);
  const useBook = isStandardStartFen(initialFen);

  // Determine which plies are in the opening book (contiguous prefix from ply 0).
  const inBookPly = new Array(total).fill(false);
  let deepestOpening = null;
  if (useBook) {
    for (let i = 0; i < total; i += 1) {
      const hit = lookupBook(moves[i].fenAfter);
      if (!hit) break;
      inBookPly[i] = true;
      deepestOpening = hit;
    }
  }

  const searcher = createChessJsSearcher(cfg.ttMaxSize);
  const posResults = new Array(total + 1).fill(null);
  const verifyCache = new Map();

  let totalNodes = 0;
  let verifyCount = 0;
  let searchTimeMs = 0;

  const nowMs = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

  function getPosSearch(posIdx) {
    if (posResults[posIdx] !== null) return posResults[posIdx];
    const t0 = nowMs();
    const res = searcher.searchTop2(fens[posIdx], cfg.depth, cfg.quiescenceDepth, cfg.nodeCap);
    searchTimeMs += nowMs() - t0;
    totalNodes += res.nodes;
    posResults[posIdx] = res;
    return res;
  }

  function getVerifiedSearch(posIdx) {
    if (verifyCache.has(posIdx)) return verifyCache.get(posIdx);
    verifyCount += 1;
    const t0 = nowMs();
    const res = searcher.searchTop2(
      fens[posIdx],
      cfg.verifyDepth,
      cfg.quiescenceDepth,
      cfg.verifyNodeCap
    );
    searchTimeMs += nowMs() - t0;
    totalNodes += res.nodes;
    verifyCache.set(posIdx, res);
    return res;
  }

  function computePlyMetrics(i, resBefore, resAfter) {
    const m = moves[i];
    const moverColor = m.color;
    const oppColor = moverColor === 'w' ? 'b' : 'w';

    const bestEvalMover = internalToEval(resBefore.score);
    const bestEvalWhite = evalToWhite(bestEvalMover, moverColor);

    const playedIsBest = resBefore.bestMoveUci === m.uci;
    const playedIsSecond = resBefore.secondMoveUci === m.uci && resBefore.secondScore !== null;

    let playedEvalMover;
    if (playedIsBest) {
      playedEvalMover = bestEvalMover;
    } else if (playedIsSecond) {
      playedEvalMover = internalToEval(resBefore.secondScore);
    } else {
      // Negated score from the search of p_{i+1} (opponent-to-move perspective)
      playedEvalMover = internalToEval(-resAfter.score);
    }
    const playedEvalWhite = evalToWhite(playedEvalMover, moverColor);

    const bestWin = winPct(bestEvalMover);
    const playedWin = winPct(playedEvalMover);
    const secondWin =
      resBefore.legalMoveCount >= 2 && resBefore.secondScore !== null
        ? winPct(internalToEval(resBefore.secondScore))
        : null;
    const loss = Math.max(0, bestWin - playedWin);

    const bestHadMate = isPositiveMate(bestEvalMover);
    const playedKeepsMate = isPositiveMate(playedEvalMover);
    const allowsForcedMate = isNegativeMate(playedEvalMover) && !isNegativeMate(bestEvalMover);

    const prevMove = i > 0 ? moves[i - 1] : null;
    const isRecapture = Boolean(prevMove && prevMove.captured && m.captured && prevMove.to === m.to);
    const sacrifice = detectSacrifice(m.fenBefore, m.uci);

    const classification = classifyMove({
      inBook: false,
      playedIsBest,
      bestWin,
      secondWin,
      playedWin,
      loss,
      legalMoveCount: resBefore.legalMoveCount,
      isRecapture,
      sacrifice,
      allowsForcedMate,
      bestHadMate,
      playedKeepsMate,
    });

    return {
      bestEvalWhite,
      playedEvalWhite,
      bestWin,
      playedWin,
      loss,
      classification,
      sacrifice,
      bestMoveUci: resBefore.bestMoveUci,
      oppColor,
    };
  }

  const plies = [];

  for (let i = 0; i < total; i += 1) {
    if (isCancelled()) return null;

    const m = moves[i];

    if (inBookPly[i]) {
      const bookHit = lookupBook(m.fenAfter);
      plies.push({
        ply: i,
        color: m.color,
        uci: m.uci,
        san: m.san,
        fenBefore: m.fenBefore,
        fenAfter: m.fenAfter,
        // Book plies carry neutral cp 0 for the eval graph/bar without searching.
        evalBefore: { cp: 0, mate: null },
        evalAfter: { cp: 0, mate: null },
        bestMoveUci: m.uci,
        bestMoveSan: m.san,
        loss: 0,
        accuracy: 100,
        classification: 'book',
        bookName: bookHit ? { nameEn: bookHit.nameEn, nameAr: bookHit.nameAr } : null,
        sacrifice: false,
      });
    } else {
      const resBefore = getPosSearch(i);
      const playedIsTop2 =
        resBefore.bestMoveUci === m.uci ||
        (resBefore.secondMoveUci === m.uci && resBefore.secondScore !== null);
      // Only search p_{i+1} here if needed for playedEval; otherwise it will be searched
      // when ply i+1 becomes the current ply.
      const resAfter = playedIsTop2 ? null : getPosSearch(i + 1);

      let metrics = computePlyMetrics(i, resBefore, resAfter);

      // Lazy verification: re-search at verification depth only for notable/borderline classes.
      const needsVerify =
        (metrics.classification === 'brilliant' ||
          metrics.classification === 'great' ||
          metrics.classification === 'miss' ||
          (metrics.classification === 'blunder' && metrics.loss < THRESHOLDS.VERIFY_BLUNDER_MAX_LOSS)) &&
        metrics.bestWin < THRESHOLDS.VERIFY_DECIDED_WIN &&
        metrics.bestWin > 100 - THRESHOLDS.VERIFY_DECIDED_WIN &&
        cfg.verifyNodeCap > cfg.nodeCap;

      if (needsVerify) {
        const vBefore = getVerifiedSearch(i);
        const vPlayedIsTop2 =
          vBefore.bestMoveUci === m.uci ||
          (vBefore.secondMoveUci === m.uci && vBefore.secondScore !== null);
        const vAfter = vPlayedIsTop2 ? null : getVerifiedSearch(i + 1);
        metrics = computePlyMetrics(i, vBefore, vAfter);
      }

      const accuracy = accuracyFromLoss(metrics.loss);
      const bestMoveSan =
        metrics.bestMoveUci === m.uci ? m.san : uciToSan(m.fenBefore, metrics.bestMoveUci);

      plies.push({
        ply: i,
        color: m.color,
        uci: m.uci,
        san: m.san,
        fenBefore: m.fenBefore,
        fenAfter: m.fenAfter,
        evalBefore: metrics.bestEvalWhite,
        evalAfter: metrics.playedEvalWhite,
        bestMoveUci: metrics.bestMoveUci,
        bestMoveSan,
        loss: metrics.loss,
        accuracy,
        classification: metrics.classification,
        sacrifice: metrics.sacrifice,
      });
    }

    if (typeof onProgress === 'function') {
      onProgress(i + 1, total);
    }

    if (i < total - 1) {
      await yieldFn();
      if (isCancelled()) return null;
    }
  }

  if (_profile && typeof _profile === 'object') {
    _profile.totalNodes = totalNodes;
    _profile.verifyCount = verifyCount;
    _profile.searchTimeMs = searchTimeMs;
    _profile.searchedPositions = posResults.filter(Boolean).length;
  }

  const summary = summarize(plies);
  return {
    version: REVIEW_VERSION,
    mode,
    plies,
    whiteAccuracy: summary.whiteAccuracy,
    blackAccuracy: summary.blackAccuracy,
    counts: summary.counts,
    opening: deepestOpening,
  };
}

/**
 * Exposed solely for unit testing iterative-deepening determinism & node-cap safety.
 */
export function _debugSearchPosition(fen, options = {}) {
  const {
    depth = 4,
    quiescenceDepth = 2,
    nodeCap = 15_000,
    ttMaxSize = 50_000,
  } = options;
  const searcher = createChessJsSearcher(ttMaxSize);
  return searcher.searchTop2(fen, depth, quiescenceDepth, nodeCap);
}

export { evalToMover };
