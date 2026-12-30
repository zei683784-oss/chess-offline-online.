/**
 * Pure Minimax + Alpha-Beta + Iterative Deepening chess AI engine
 * with opening book integration, safety filtering, softmax human-like
 * move selection, mate-in-1 detection, and realistic win conversion.
 *
 * Uses chess.js 1.4.0's internal 0x88 board (`_board`, `_turn`, `_moves`,
 * `_makeMove`, `_undoMove`, `_hash`) inside the search tree to run ~25× faster
 * on mobile WebViews and Node.js while keeping exact legal move validation.
 *
 * No DOM or Web Worker globals — runs cleanly in Node.js tests and workers.
 */

import { Chess } from 'chess.js';
import { PIECE_VALUES } from './eval.js';
import { bookContinuations, positionKey } from './openingBook.js';

export const MATE_SCORE = 100_000;
export const MATE_THRESHOLD = MATE_SCORE - 500;
const INF = 1_000_000_000;

export function isMateScore(score) {
  return Math.abs(score) >= MATE_THRESHOLD;
}

// Piece-square tables oriented from White's perspective (index 0 = a8, index 63 = h1),
// mirroring src/engine/eval.js so ai.js stays consistent while eval.js remains untouched.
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

const PROMO_ID = { '': 0, q: 1, r: 2, b: 3, n: 4 };
const FILES = 'abcdefgh';

/**
 * Human-like root evaluation adjustments (centipawns, side-to-move perspective).
 * Applied only at levels with `humanBonuses: true` (L1–L3), after safety filtering.
 */
export const HUMAN_BONUS = Object.freeze({
  DEVELOP_CENTER_KNIGHT: 28,
  DEVELOP_BISHOP: 22,
  DEVELOP_MINOR_OTHER: 16,
  CASTLE: 40,
  CENTER_PAWN: 10,
  EARLY_QUEEN: -30,
  REPEAT_PIECE: -15,
  EDGE_PAWN: -20,
  UNDO_MOVE: -60,
});

export const CONVERSION_WIN_THRESHOLD_CP = 200;
export const CONVERSION_DRAW_PENALTY_CP = 300;

const CENTER_PAWN_SQUARES = new Set(['e4', 'd4', 'e5', 'd5']);
const CENTER_KNIGHT_SQUARES = new Set(['c3', 'f3', 'c6', 'f6']);

// chess.js internal bitflags (matches chess.js 1.4.0)
const BITS_CAPTURE = 2;
const BITS_EP_CAPTURE = 8;
const BITS_KSIDE_CASTLE = 32;
const BITS_QSIDE_CASTLE = 64;

/**
 * Named difficulty level definitions.
 * - `bookDepth`: maximum ply (1-indexed) to play weighted moves from the opening book
 * - `maxDepth`: iterative-deepening target search depth
 * - `quiescenceDepth`: capture/promotion quiescence depth
 * - `safetyMargin`: discard root moves worse than the best move by more than this (cp)
 * - `topN`: maximum number of safe candidates considered during selection
 * - `temperature`: softmax temperature in cp (0 = always pick best move)
 * - `mistakeRate`: probability of uniformly slipping to rank 2..topN (within safetyMargin)
 * - `humanBonuses`: enable opening/style centipawn adjustments on safe candidates
 * - `mateIn1Prob`: probability of immediately playing a forced mate in 1
 * - `timeLimitMs`: hard per-move search time cap
 * - `maxNodes`: deterministic per-move search node cap guard
 * - `thinkMinMs` / `thinkMaxMs`: natural UI thinking delay range (ms)
 */
export const LEVEL_CONFIG = Object.freeze({
  1: Object.freeze({
    id: 'beginner',
    level: 1,
    approxElo: '~600',
    maxDepth: 2,
    quiescenceDepth: 2,
    safetyMargin: 400,
    topN: 6,
    temperature: 110,
    mistakeRate: 0.1,
    humanBonuses: true,
    bookDepth: 6,
    mateIn1Prob: 0.95,
    timeLimitMs: 350,
    maxNodes: 25_000,
    thinkMinMs: 400,
    thinkMaxMs: 560,
  }),
  2: Object.freeze({
    id: 'casual',
    level: 2,
    approxElo: '~900',
    maxDepth: 2,
    quiescenceDepth: 2,
    safetyMargin: 250,
    topN: 5,
    temperature: 70,
    mistakeRate: 0.06,
    humanBonuses: true,
    bookDepth: 8,
    mateIn1Prob: 1,
    timeLimitMs: 500,
    maxNodes: 35_000,
    thinkMinMs: 450,
    thinkMaxMs: 650,
  }),
  3: Object.freeze({
    id: 'intermediate',
    level: 3,
    approxElo: '~1250',
    maxDepth: 3,
    quiescenceDepth: 1,
    safetyMargin: 150,
    topN: 4,
    temperature: 40,
    mistakeRate: 0.03,
    humanBonuses: true,
    bookDepth: 10,
    mateIn1Prob: 1,
    timeLimitMs: 800,
    maxNodes: 100_000,
    thinkMinMs: 520,
    thinkMaxMs: 740,
  }),
  4: Object.freeze({
    id: 'advanced',
    level: 4,
    approxElo: '~1600',
    maxDepth: 4,
    quiescenceDepth: 1,
    safetyMargin: 80,
    topN: 3,
    temperature: 18,
    mistakeRate: 0,
    humanBonuses: false,
    bookDepth: Infinity,
    mateIn1Prob: 1,
    timeLimitMs: 1000,
    maxNodes: 160_000,
    thinkMinMs: 600,
    thinkMaxMs: 820,
  }),
  5: Object.freeze({
    id: 'master',
    level: 5,
    approxElo: '~2000+',
    maxDepth: 5,
    quiescenceDepth: 2,
    safetyMargin: 0,
    topN: 1,
    temperature: 0,
    mistakeRate: 0,
    humanBonuses: false,
    bookDepth: Infinity,
    mateIn1Prob: 1,
    timeLimitMs: 1500,
    maxNodes: 250_000,
    thinkMinMs: 680,
    thinkMaxMs: 900,
  }),
});

const LEVEL_ID_MAP = {
  beginner: 1,
  casual: 2,
  intermediate: 3,
  advanced: 4,
  master: 5,
};

/**
 * Normalize a numeric (1..5) or string ('beginner'..'master') level into a config object.
 * @param {number | string} level
 */
export function resolveLevelConfig(level) {
  if (typeof level === 'number' && LEVEL_CONFIG[level]) {
    return LEVEL_CONFIG[level];
  }
  if (typeof level === 'string') {
    const mapped = LEVEL_ID_MAP[level.toLowerCase()];
    if (mapped && LEVEL_CONFIG[mapped]) {
      return LEVEL_CONFIG[mapped];
    }
  }
  return LEVEL_CONFIG[2];
}

function sq0x88ToAlg(sq) {
  return FILES[sq & 7] + (8 - (sq >> 4));
}

function internalMoveCode(m) {
  return (m.from << 10) | (m.to << 3) | (PROMO_ID[m.promotion || ''] || 0);
}

function moveKey(move) {
  return `${move.from}${move.to}${move.promotion || ''}`;
}

function toCompactMove(move) {
  const out = { from: move.from, to: move.to, san: move.san };
  if (move.promotion) {
    out.promotion = move.promotion;
  }
  return out;
}

function buildChessPosition(fen, history) {
  if (Array.isArray(history) && history.length > 0) {
    try {
      const fromHistory = new Chess();
      for (const san of history) {
        const applied = fromHistory.move(san);
        if (!applied) break;
      }
      if (!fen || fromHistory.fen() === fen) {
        return fromHistory;
      }
    } catch {
      // Fall back to direct FEN
    }
  }
  return new Chess(fen);
}

function getPlyCount(chess, fen) {
  const histLen = chess.history().length;
  if (histLen > 0) return histLen;
  const parts = (fen || chess.fen()).trim().split(/\s+/);
  const fullmove = Number.parseInt(parts[5], 10);
  const turn = parts[1];
  if (Number.isFinite(fullmove) && fullmove >= 1) {
    return (fullmove - 1) * 2 + (turn === 'b' ? 1 : 0);
  }
  return 0;
}

/**
 * Fast zero-allocation static evaluation reading chess.js internal 0x88 board.
 * Returns centipawns from White's perspective (+ favors White, - favors Black).
 */
function staticEvalWhite(chess) {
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
    score +=
      PST_KING_MID[whiteKingIdx] * (1 - endgameRatio) +
      PST_KING_END[whiteKingIdx] * endgameRatio;
  }
  if (blackKingIdx >= 0) {
    score -=
      PST_KING_MID[blackKingIdx] * (1 - endgameRatio) +
      PST_KING_END[blackKingIdx] * endgameRatio;
  }

  if (whiteBishops >= 2) score += 28;
  if (blackBishops >= 2) score -= 28;

  return Math.round(score);
}

function internalOrderScore(m, pvCode) {
  const code = internalMoveCode(m);
  if (pvCode && code === pvCode) return 1_000_000;
  let score = 0;
  if (m.captured) {
    const victim = PIECE_VALUES[m.captured] || 0;
    const attacker = PIECE_VALUES[m.piece] || 0;
    score += 100_000 + victim * 10 - attacker;
  }
  if (m.promotion) {
    score += 80_000 + (PIECE_VALUES[m.promotion] || 0);
  }
  if (m.flags & (BITS_KSIDE_CASTLE | BITS_QSIDE_CASTLE)) {
    score += 5_000;
  }
  return score;
}

function orderInternalMoves(moves, pvCode = 0) {
  const n = moves.length;
  if (n <= 1) return moves;
  const decorated = new Array(n);
  for (let i = 0; i < n; i += 1) {
    const m = moves[i];
    decorated[i] = { m, s: internalOrderScore(m, pvCode), c: internalMoveCode(m) };
  }
  decorated.sort((a, b) => b.s - a.s || a.c - b.c);
  for (let i = 0; i < n; i += 1) {
    moves[i] = decorated[i].m;
  }
  return moves;
}

function buildPositionCounts(chess) {
  const counts = new Map();
  const verbose = chess.history({ verbose: true });
  if (verbose.length === 0) {
    counts.set(positionKey(chess.fen()), 1);
    return counts;
  }
  try {
    const replay = new Chess();
    counts.set(positionKey(replay.fen()), 1);
    for (const m of verbose) {
      replay.move(m);
      const k = positionKey(replay.fen());
      counts.set(k, (counts.get(k) || 0) + 1);
    }
  } catch {
    counts.set(positionKey(chess.fen()), 1);
  }
  return counts;
}

function buildMovedPieceSquares(priorMoves, rootColor) {
  const moved = new Set();
  for (const m of priorMoves) {
    moved.delete(m.from);
    if (m.color === rootColor) {
      moved.add(m.to);
    } else if (m.captured) {
      moved.delete(m.to);
    }
  }
  return moved;
}

function computeHumanBonus(move, { nextPly, rootColor, movedPieceSquares, lastOwnMove }) {
  let bonus = 0;
  const isCastle = Boolean(move.flags && (move.flags.includes('k') || move.flags.includes('q')));

  if (isCastle) {
    bonus += HUMAN_BONUS.CASTLE;
  }

  if (nextPly <= 10) {
    const backRank = rootColor === 'w' ? '1' : '8';
    if (
      (move.piece === 'n' || move.piece === 'b') &&
      move.from[1] === backRank &&
      move.to[1] !== backRank
    ) {
      if (move.piece === 'n') {
        bonus += CENTER_KNIGHT_SQUARES.has(move.to)
          ? HUMAN_BONUS.DEVELOP_CENTER_KNIGHT
          : HUMAN_BONUS.DEVELOP_MINOR_OTHER;
      } else {
        bonus += HUMAN_BONUS.DEVELOP_BISHOP;
      }
    }

    if (move.piece === 'p' && CENTER_PAWN_SQUARES.has(move.to)) {
      bonus += HUMAN_BONUS.CENTER_PAWN;
    }

    if (move.piece === 'p' && !move.captured && (move.from[0] === 'a' || move.from[0] === 'h')) {
      bonus += HUMAN_BONUS.EDGE_PAWN;
    }
  }

  if (nextPly < 8 && move.piece === 'q') {
    bonus += HUMAN_BONUS.EARLY_QUEEN;
  }

  if (
    nextPly <= 12 &&
    move.piece !== 'p' &&
    !isCastle &&
    !move.captured &&
    movedPieceSquares.has(move.from)
  ) {
    bonus += HUMAN_BONUS.REPEAT_PIECE;
  }

  if (
    lastOwnMove &&
    lastOwnMove.color === rootColor &&
    !move.captured &&
    move.from === lastOwnMove.to &&
    move.to === lastOwnMove.from
  ) {
    bonus += HUMAN_BONUS.UNDO_MOVE;
  }

  return bonus;
}

function pickWeightedBookMove(fen, rootMoves, rng) {
  const continuations = bookContinuations(fen);
  if (continuations.length === 0) return null;

  const legalByKey = new Map();
  for (const m of rootMoves) {
    legalByKey.set(moveKey(m), m);
  }

  const legalEntries = [];
  let totalWeight = 0;
  for (const entry of continuations) {
    const move = legalByKey.get(entry.uci);
    if (move && entry.weight > 0) {
      legalEntries.push({ move, weight: entry.weight });
      totalWeight += entry.weight;
    }
  }

  if (legalEntries.length === 0 || totalWeight <= 0) return null;

  let threshold = rng() * totalWeight;
  for (const entry of legalEntries) {
    threshold -= entry.weight;
    if (threshold < 0) {
      return entry.move;
    }
  }
  return legalEntries[legalEntries.length - 1].move;
}

function hasMateIn1(chess) {
  const moves = chess._moves({ legal: true });
  for (let i = 0; i < moves.length; i += 1) {
    chess._makeMove(moves[i]);
    const isMate = chess.inCheck() && chess._moves({ legal: true }).length === 0;
    chess._undoMove();
    if (isMate) return true;
  }
  return false;
}

function hasForcedMateIn2(chess) {
  if (hasMateIn1(chess)) return true;
  const oppMoves = chess._moves({ legal: true });
  for (let i = 0; i < oppMoves.length; i += 1) {
    chess._makeMove(oppMoves[i]);
    const defMoves = chess._moves({ legal: true });
    if (defMoves.length === 0) {
      const isMate = chess.inCheck();
      chess._undoMove();
      if (isMate) return true;
      continue;
    }
    let allMated = true;
    for (let j = 0; j < defMoves.length; j += 1) {
      chess._makeMove(defMoves[j]);
      const oppHasM1 = hasMateIn1(chess);
      chess._undoMove();
      if (!oppHasM1) {
        allMated = false;
        break;
      }
    }
    chess._undoMove();
    if (allMated) return true;
  }
  return false;
}

/**
 * Check whether playing internal move `im` allows the opponent a forced mate.
 * Returns 1 if it allows mate-in-1, 2 if it allows mate-in-2 (when `checkMate2`), or 0 if safe.
 */
function moveMateThreat(chess, im, checkMate2) {
  chess._makeMove(im);
  const replyCount = chess._moves({ legal: true }).length;
  let threat = 0;
  if (replyCount === 0) {
    threat = 0; // Checkmate delivered or stalemate — no opponent mate threat
  } else if (hasMateIn1(chess)) {
    threat = 1;
  } else if (checkMate2 && hasForcedMateIn2(chess)) {
    threat = 2;
  }
  chess._undoMove();
  return threat;
}

function findMateIn1Moves(chess, rootMoves) {
  const mates = [];
  for (const move of rootMoves) {
    if (move.san && move.san.includes('#')) {
      chess.move(move);
      const isMate = chess.isCheckmate();
      chess.undo();
      if (isMate) mates.push(move);
    }
  }
  mates.sort((a, b) => moveKey(a).localeCompare(moveKey(b)));
  return mates;
}

function selectWithSoftmax(candidates, config, rng) {
  const n = Math.min(config.topN, candidates.length);
  if (n <= 1 || config.temperature <= 0) {
    return candidates[0];
  }

  // Never apply mistakeRate or centipawn softmax arithmetic to forced mate scores
  if (isMateScore(candidates[0].safeForSide) || isMateScore(candidates[0].rankingScore)) {
    return candidates[0];
  }

  // Keep only non-mate candidates for centipawn softmax/mistake sampling
  const pool = [];
  for (let i = 0; i < n; i += 1) {
    const c = candidates[i];
    if (!isMateScore(c.safeForSide) && !isMateScore(c.rankingScore)) {
      pool.push(c);
    }
  }
  if (pool.length <= 1) {
    return pool[0] || candidates[0];
  }

  // Occasional believable slip among candidates ranked 2..N (all still inside safetyMargin)
  if (config.mistakeRate > 0 && pool.length >= 2 && rng() < config.mistakeRate) {
    const idx = 1 + Math.floor(rng() * (pool.length - 1));
    return pool[Math.min(idx, pool.length - 1)];
  }

  const topScore = pool[0].rankingScore;
  const weights = new Array(pool.length);
  let total = 0;
  for (let i = 0; i < pool.length; i += 1) {
    const w = Math.exp((pool[i].rankingScore - topScore) / config.temperature);
    weights[i] = w;
    total += w;
  }

  if (!(total > 0) || !Number.isFinite(total)) {
    return pool[0];
  }

  let r = rng() * total;
  for (let i = 0; i < pool.length; i += 1) {
    r -= weights[i];
    if (r < 0) return pool[i];
  }
  return pool[pool.length - 1];
}

/**
 * Choose the best legal move for the given position and AI level.
 * Always returns a legal move when at least one exists, even if the time cap hits.
 * Returns `null` when there are zero legal moves.
 *
 * @param {{
 *   fen: string,
 *   history?: string[] | null,
 *   level?: number | string,
 *   timeLimitMs?: number,
 *   maxNodes?: number,
 *   rng?: () => number,
 *   useBook?: boolean,
 * }} params
 * @returns {{ move: { from: string, to: string, promotion?: string, san: string }, score: number, depth: number, nodes: number, elapsedMs: number, fromBook?: boolean } | null}
 */
export function chooseBestMove({
  fen,
  history = null,
  level = 'casual',
  timeLimitMs = undefined,
  maxNodes = undefined,
  rng = Math.random,
  useBook = true,
}) {
  const startTime = Date.now();
  const config = resolveLevelConfig(level);
  const capMs = Math.max(50, timeLimitMs ?? config.timeLimitMs);
  const deadline = startTime + capMs;

  const chess = buildChessPosition(fen, history);
  const rootMoves = chess.moves({ verbose: true });

  if (rootMoves.length === 0) {
    return null;
  }

  // Only one legal move: return immediately without wasting search time
  if (rootMoves.length === 1) {
    return {
      move: toCompactMove(rootMoves[0]),
      score: 0,
      depth: 0,
      nodes: 1,
      elapsedMs: Date.now() - startTime,
    };
  }

  const rootIsWhite = chess.turn() === 'w';
  const rootColor = chess.turn();
  const currentPly = getPlyCount(chess, fen);
  const nextPly = currentPly + 1;

  // Immediate Mate-in-1 check: always played at L2–L5, 95% at L1
  const mateMoves = findMateIn1Moves(chess, rootMoves);
  if (mateMoves.length > 0 && (config.mateIn1Prob >= 1 || rng() < config.mateIn1Prob)) {
    return {
      move: toCompactMove(mateMoves[0]),
      score: rootIsWhite ? MATE_SCORE - 1 : -(MATE_SCORE - 1),
      depth: 1,
      nodes: rootMoves.length,
      elapsedMs: Date.now() - startTime,
    };
  }

  const checkMate2 = config.level >= 3;

  // Opening book lookup (weighted random while within level's bookDepth)
  if (useBook && nextPly <= config.bookDepth) {
    const bookMove = pickWeightedBookMove(chess.fen(), rootMoves, rng);
    if (bookMove) {
      const targetUci = moveKey(bookMove);
      const bookInternal = chess
        ._moves({ legal: true })
        .find((im) => `${sq0x88ToAlg(im.from)}${sq0x88ToAlg(im.to)}${im.promotion || ''}` === targetUci);
      if (!bookInternal || moveMateThreat(chess, bookInternal, checkMate2) === 0) {
        return {
          move: toCompactMove(bookMove),
          score: 0,
          depth: 0,
          nodes: 1,
          elapsedMs: Date.now() - startTime,
          fromBook: true,
        };
      }
      // If a book move unexpectedly allows mate-in-1 (or mate-in-2 for L3-L5), fall through to search
    }
  }

  const priorMoves = chess.history({ verbose: true });
  const positionCounts = buildPositionCounts(chess);
  const movedPieceSquares = config.humanBonuses
    ? buildMovedPieceSquares(priorMoves, rootColor)
    : null;
  const lastOwnMove =
    config.humanBonuses && priorMoves.length >= 2 ? priorMoves[priorMoves.length - 2] : null;

  // Map verbose root moves by UCI key and precompute repetition/stalemate draws
  const verboseByKey = new Map();
  const drawsByMoveKey = new Set();
  for (const move of rootMoves) {
    const k = moveKey(move);
    verboseByKey.set(k, move);
    chess.move(move);
    const pk = positionKey(chess.fen());
    const nextCount = (positionCounts.get(pk) || 0) + 1;
    if (nextCount >= 2 || chess.isStalemate() || chess.isThreefoldRepetition()) {
      drawsByMoveKey.add(k);
    }
    chess.undo();
  }

  // Prepare internal 0x88 root moves for fast zero-alloc tree search
  const internalRootMoves = chess._moves({ legal: true });
  const rootPairs = internalRootMoves.map((im) => {
    const uci = `${sq0x88ToAlg(im.from)}${sq0x88ToAlg(im.to)}${im.promotion || ''}`;
    return { im, verbose: verboseByKey.get(uci), key: uci, code: internalMoveCode(im) };
  });
  const pairByKey = new Map(rootPairs.map((p) => [p.key, p]));

  const tt = new Map();
  const TT_EXACT = 0;
  const TT_LOWER = 1;
  const TT_UPPER = 2;

  const state = {
    nodes: 0,
    maxNodes: Number.isFinite(maxNodes) && maxNodes > 0 ? maxNodes : config.maxNodes,
    aborted: false,
    deadline,
    maxQuiescence: config.quiescenceDepth,
  };

  const checkAbort = () => {
    if (state.aborted) return true;
    if (state.nodes >= state.maxNodes) {
      state.aborted = true;
      return true;
    }
    if ((state.nodes & 255) === 0 && Date.now() >= state.deadline) {
      state.aborted = true;
      return true;
    }
    return false;
  };

  const maxCheckPly = config.maxDepth + 2;

  // Negamax quiescence search (returns score from side-to-move's perspective)
  function quiescence(alpha, beta, qDepth, ply) {
    state.nodes += 1;
    if (checkAbort()) return 0;

    const inCheck = chess.inCheck();
    if (!inCheck) {
      const sign = chess._turn === 'w' ? 1 : -1;
      const standPat = staticEvalWhite(chess) * sign;
      if (qDepth <= 0) return standPat;

      if (standPat >= beta) return beta;
      if (standPat > alpha) alpha = standPat;

      const all = chess._moves({ legal: true });
      const captures = [];
      for (let i = 0; i < all.length; i += 1) {
        const m = all[i];
        if ((m.flags & (BITS_CAPTURE | BITS_EP_CAPTURE)) || m.promotion) {
          captures.push(m);
        }
      }
      if (captures.length === 0) return standPat;

      orderInternalMoves(captures, 0);

      for (let i = 0; i < captures.length; i += 1) {
        const m = captures[i];
        chess._makeMove(m);
        const score = -quiescence(-beta, -alpha, qDepth - 1, ply + 1);
        chess._undoMove();

        if (state.aborted) return standPat;
        if (score >= beta) return beta;
        if (score > alpha) alpha = score;
      }

      return alpha;
    }

    // In check: cannot stand pat. Always detect checkmate before ply cutoff.
    const evasions = chess._moves({ legal: true });
    if (evasions.length === 0) {
      return -MATE_SCORE + ply;
    }

    if (ply >= maxCheckPly) {
      return staticEvalWhite(chess) * (chess._turn === 'w' ? 1 : -1);
    }

    orderInternalMoves(evasions, 0);

    let best = -INF;
    for (let i = 0; i < evasions.length; i += 1) {
      const m = evasions[i];
      chess._makeMove(m);
      const score = -quiescence(-beta, -alpha, qDepth - 1, ply + 1);
      chess._undoMove();

      if (state.aborted) return best === -INF ? 0 : best;
      if (score > best) best = score;
      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    }

    return best;
  }

  // Negamax alpha-beta search with TT (returns score from side-to-move's perspective)
  function negamax(depth, alpha, beta, ply) {
    state.nodes += 1;
    if (checkAbort()) return 0;

    const origAlpha = alpha;
    const hash = chess._hash;
    let ttBestCode = 0;

    const ttEntry = tt.get(hash);
    if (ttEntry) {
      ttBestCode = ttEntry.bestCode;
      if (ttEntry.depth >= depth) {
        let ttScore = ttEntry.score;
        if (ttScore > MATE_SCORE - 500) ttScore -= ply;
        else if (ttScore < -MATE_SCORE + 500) ttScore += ply;
        if (ttEntry.flag === TT_EXACT) return ttScore;
        if (ttEntry.flag === TT_LOWER && ttScore >= beta) return ttScore;
        if (ttEntry.flag === TT_UPPER && ttScore <= alpha) return ttScore;
      }
    }

    if (depth === 0) {
      return state.maxQuiescence > 0
        ? quiescence(alpha, beta, state.maxQuiescence, ply)
        : staticEvalWhite(chess) * (chess._turn === 'w' ? 1 : -1);
    }

    const moves = chess._moves({ legal: true });
    if (moves.length === 0) {
      return chess.inCheck() ? -MATE_SCORE + ply : 0;
    }

    orderInternalMoves(moves, ttBestCode);

    let best = -INF;
    let bestCode = internalMoveCode(moves[0]);

    for (let i = 0; i < moves.length; i += 1) {
      const m = moves[i];
      chess._makeMove(m);
      const val = -negamax(depth - 1, -beta, -alpha, ply + 1);
      chess._undoMove();

      if (state.aborted) return best === -INF ? 0 : best;

      if (val > best) {
        best = val;
        bestCode = internalMoveCode(m);
      }
      if (val > alpha) alpha = val;
      if (beta <= alpha) break;
    }

    if (!state.aborted && tt.size < 40_000) {
      let stored = best;
      if (stored > MATE_SCORE - 500) stored += ply;
      else if (stored < -MATE_SCORE + 500) stored -= ply;
      const flag = best <= origAlpha ? TT_UPPER : best >= beta ? TT_LOWER : TT_EXACT;
      tt.set(hash, { depth, score: stored, flag, bestCode });
    }

    return best;
  }

  const needsMarginScores =
    config.safetyMargin > 0 && (config.topN > 1 || config.mistakeRate > 0);
  const bonusCushion = config.humanBonuses ? 120 : 20;

  let pvCode = 0;
  let completedDepth = 0;
  let bestMove = rootMoves[0];
  let bestScoreForSide = 0;
  let lastRootScored = rootPairs.map((pair) => ({
    move: pair.verbose,
    key: pair.key,
    scoreForSide: 0,
    failedLow: false,
  }));

  for (let depth = 1; depth <= config.maxDepth; depth += 1) {
    if (depth > 1 && (Date.now() >= state.deadline || state.nodes >= state.maxNodes)) break;

    const ordered = [...rootPairs].sort(
      (a, b) => internalOrderScore(b.im, pvCode) - internalOrderScore(a.im, pvCode) || a.code - b.code
    );
    const iterResults = [];
    let alpha = -INF;
    let iterBestPair = ordered[0];
    let iterBestScore = -INF;
    let iterBestIsDraw = false;

    for (let i = 0; i < ordered.length; i += 1) {
      const pair = ordered[i];
      let searchAlpha = alpha;
      const searchBeta = INF;

      if (needsMarginScores) {
        if (i === 0) {
          // Always search the PV move with full window to establish the exact baseline
          searchAlpha = -INF;
        } else if (isMateScore(iterBestScore)) {
          // Never do centipawn margin arithmetic on mate scores
          searchAlpha = iterBestScore > 0 ? MATE_THRESHOLD - 1 : -INF;
        } else {
          const drawMargin =
            iterBestIsDraw && iterBestScore > CONVERSION_WIN_THRESHOLD_CP
              ? CONVERSION_DRAW_PENALTY_CP
              : 0;
          searchAlpha = iterBestScore - (config.safetyMargin + bonusCushion + drawMargin);
        }
      } else if (i > 0 && iterBestIsDraw && iterBestScore > CONVERSION_WIN_THRESHOLD_CP && !isMateScore(iterBestScore)) {
        // When the current best move is a winning draw/repetition, widen alpha so a winning alternative is found
        searchAlpha = iterBestScore - CONVERSION_DRAW_PENALTY_CP;
      }

      chess._makeMove(pair.im);
      const scoreForSide = -negamax(depth - 1, -searchBeta, -searchAlpha, 1);
      chess._undoMove();

      if (state.aborted) break;

      const failedLow = i > 0 && scoreForSide <= searchAlpha;
      iterResults.push({
        move: pair.verbose,
        key: pair.key,
        code: pair.code,
        scoreForSide,
        failedLow,
      });

      if (!failedLow) {
        if (
          scoreForSide > iterBestScore ||
          (scoreForSide === iterBestScore && pair.key.localeCompare(iterBestPair.key) < 0)
        ) {
          iterBestScore = scoreForSide;
          iterBestPair = pair;
          iterBestIsDraw = drawsByMoveKey.has(pair.key);
        }
        if (!needsMarginScores && scoreForSide > alpha) {
          alpha = scoreForSide;
        }
      }
    }

    if (state.aborted) {
      if (completedDepth === 0 && iterResults.length > 0) {
        iterResults.sort(
          (a, b) =>
            Number(a.failedLow) - Number(b.failedLow) ||
            b.scoreForSide - a.scoreForSide ||
            a.key.localeCompare(b.key)
        );
        bestMove = iterResults[0].move;
        bestScoreForSide = iterResults[0].scoreForSide;
        lastRootScored = iterResults;
        completedDepth = 1;
      }
      break;
    }

    iterResults.sort(
      (a, b) =>
        Number(a.failedLow) - Number(b.failedLow) ||
        b.scoreForSide - a.scoreForSide ||
        a.key.localeCompare(b.key)
    );
    bestMove = iterBestPair.verbose;
    bestScoreForSide = iterBestScore;
    pvCode = iterBestPair.code;
    lastRootScored = iterResults;
    completedDepth = depth;

    // Early exit on forced mate found
    if (isMateScore(bestScoreForSide)) {
      break;
    }
  }

  // Apply realistic conversion penalty when clearly winning (non-mate) and a move repeats or stalemates
  const rawBestForSide = lastRootScored[0].scoreForSide;
  const clearlyWinning = !isMateScore(rawBestForSide) && rawBestForSide > CONVERSION_WIN_THRESHOLD_CP;

  const withConversion = lastRootScored.map((entry) => {
    const isRepOrStale = drawsByMoveKey.has(entry.key);
    const convPenalty =
      clearlyWinning && isRepOrStale && !isMateScore(entry.scoreForSide)
        ? CONVERSION_DRAW_PENALTY_CP
        : 0;
    return {
      move: entry.move,
      key: entry.key,
      rawScore: rootIsWhite ? entry.scoreForSide : -entry.scoreForSide,
      rawForSide: entry.scoreForSide,
      safeForSide: entry.scoreForSide - convPenalty,
      failedLow: Boolean(entry.failedLow),
    };
  });

  withConversion.sort(
    (a, b) =>
      Number(a.failedLow) - Number(b.failedLow) ||
      b.safeForSide - a.safeForSide ||
      a.key.localeCompare(b.key)
  );

  // Safety filter: separate mate scores from centipawn safetyMargin math
  const bestSafeForSide = withConversion[0].safeForSide;
  let safeCandidates;
  if (bestSafeForSide >= MATE_THRESHOLD) {
    safeCandidates = withConversion.filter(
      (entry) => !entry.failedLow && entry.safeForSide >= MATE_THRESHOLD
    );
  } else if (bestSafeForSide <= -MATE_THRESHOLD) {
    // Only keep moves tied for the longest forced-mate defense (never drop to a faster mate)
    safeCandidates = withConversion.filter(
      (entry) => !entry.failedLow && entry.safeForSide === bestSafeForSide
    );
  } else if (config.safetyMargin > 0) {
    safeCandidates = withConversion.filter(
      (entry) =>
        !entry.failedLow &&
        entry.safeForSide > -MATE_THRESHOLD &&
        bestSafeForSide - entry.safeForSide <= config.safetyMargin
    );
  } else {
    safeCandidates = [withConversion[0]];
  }
  if (safeCandidates.length === 0) {
    safeCandidates = [withConversion[0]];
  }

  // Apply human-like bonuses (L1–L3 only, never on forced mate scores)
  const rankedCandidates = safeCandidates.map((entry) => {
    const bonus =
      config.humanBonuses && !isMateScore(entry.safeForSide)
        ? computeHumanBonus(entry.move, {
            nextPly,
            rootColor,
            movedPieceSquares,
            lastOwnMove,
          })
        : 0;
    return {
      ...entry,
      rankingScore: entry.safeForSide + bonus,
    };
  });

  rankedCandidates.sort(
    (a, b) => b.rankingScore - a.rankingScore || a.key.localeCompare(b.key)
  );

  // Mate-safety invariant:
  // - ALL levels never allow a forced mate in 1 when any legal alternative avoids it.
  // - L3–L5 never allow a forced mate in 2 when any legal alternative avoids it
  //   (and if every move allows mate in 2, still prefer one that avoids mate in 1).
  const threatCache = new Map();
  const getThreat = (key) => {
    if (threatCache.has(key)) return threatCache.get(key);
    const pair = pairByKey.get(key);
    const t = pair ? moveMateThreat(chess, pair.im, checkMate2) : 0;
    threatCache.set(key, t);
    return t;
  };

  // Build ordered pool for softmax up to topN, keeping only completely safe candidates (threat === 0)
  const safeTopPool = [];
  for (let i = 0; i < rankedCandidates.length && safeTopPool.length < config.topN; i += 1) {
    const cand = rankedCandidates[i];
    if (getThreat(cand.key) === 0) {
      safeTopPool.push(cand);
    }
  }

  let chosen = null;
  if (safeTopPool.length > 0) {
    chosen = selectWithSoftmax(safeTopPool, config, rng);
  } else {
    // Expand fallback search to ALL remaining scored moves and any unsearched root moves (e.g. after depth-1 cutoff)
    const seenKeys = new Set(rankedCandidates.map((c) => c.key));
    const fallbackPool = [...withConversion.filter((c) => !seenKeys.has(c.key))];
    for (const entry of withConversion) {
      seenKeys.add(entry.key);
    }
    for (const pair of rootPairs) {
      if (!seenKeys.has(pair.key)) {
        fallbackPool.push({
          move: pair.verbose,
          key: pair.key,
          rawScore: 0,
          rawForSide: 0,
          safeForSide: 0,
          failedLow: true,
        });
      }
    }

    let firstMate2AvoidsMate1 = null;
    for (const cand of fallbackPool) {
      const t = getThreat(cand.key);
      if (t === 0) {
        chosen = cand;
        break;
      }
      if (t === 2 && !firstMate2AvoidsMate1) {
        firstMate2AvoidsMate1 = cand;
      }
    }
    if (!chosen) {
      if (firstMate2AvoidsMate1) {
        chosen = firstMate2AvoidsMate1;
      } else {
        for (const cand of rankedCandidates) {
          if (getThreat(cand.key) === 2) {
            chosen = cand;
            break;
          }
        }
      }
    }
    if (!chosen) {
      chosen = rankedCandidates[0];
    }
  }

  bestMove = chosen.move;

  return {
    move: toCompactMove(bestMove),
    score: chosen.rawScore,
    depth: completedDepth,
    nodes: state.nodes,
    elapsedMs: Date.now() - startTime,
  };
}

/**
 * Pick a random legal move for fallback recovery if a worker fails or times out.
 * @param {string} fen
 * @returns {{ from: string, to: string, promotion?: string, san: string } | null}
 */
export function pickRandomLegalMove(fen) {
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) return null;
  const pick = moves[Math.floor(Math.random() * moves.length)];
  return toCompactMove(pick);
}
