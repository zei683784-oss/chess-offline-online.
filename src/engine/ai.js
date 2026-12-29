/**
 * Pure Minimax + Alpha-Beta + Iterative Deepening chess AI engine.
 * No DOM or Web Worker globals — runs cleanly in Node.js tests and workers.
 */

import { Chess } from 'chess.js';
import { evaluateBoard, getMoveOrderScore } from './eval.js';

const MATE_SCORE = 100_000;
const INF = 1_000_000_000;

export const LEVEL_CONFIG = Object.freeze({
  1: { id: 'beginner', level: 1, maxDepth: 1, noise: 260, topK: 5, timeLimitMs: 350, quiescenceDepth: 0 },
  2: { id: 'casual', level: 2, maxDepth: 2, noise: 110, topK: 4, timeLimitMs: 500, quiescenceDepth: 0 },
  3: { id: 'intermediate', level: 3, maxDepth: 3, noise: 35, topK: 2, timeLimitMs: 800, quiescenceDepth: 1 },
  4: { id: 'advanced', level: 4, maxDepth: 4, noise: 0, topK: 1, timeLimitMs: 1000, quiescenceDepth: 1 },
  5: { id: 'master', level: 5, maxDepth: 5, noise: 0, topK: 1, timeLimitMs: 1500, quiescenceDepth: 2 },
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

function orderMoves(moves, pvKey = null) {
  if (moves.length <= 1) return moves;
  return moves
    .map((move) => ({ move, order: getMoveOrderScore(move, pvKey) }))
    .sort((a, b) => b.order - a.order)
    .map((entry) => entry.move);
}

/**
 * Choose the best legal move for the given position and AI level.
 * Always returns a legal move when at least one exists, even if the time cap hits.
 * Returns `null` when there are zero legal moves.
 *
 * @param {{ fen: string, history?: string[] | null, level?: number | string, timeLimitMs?: number, rng?: () => number }} params
 * @returns {{ move: { from: string, to: string, promotion?: string, san: string }, score: number, depth: number, nodes: number, elapsedMs: number } | null}
 */
export function chooseBestMove({
  fen,
  history = null,
  level = 'casual',
  timeLimitMs = undefined,
  rng = Math.random,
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

  const state = {
    nodes: 0,
    aborted: false,
    deadline,
    maxQuiescence: config.quiescenceDepth,
  };

  const checkAbort = () => {
    if ((state.nodes & 63) === 0 && Date.now() >= state.deadline) {
      state.aborted = true;
    }
    return state.aborted;
  };

  function quiescence(alpha, beta, qDepth, isMaximizing) {
    state.nodes += 1;
    if (checkAbort()) return 0;

    const standPat = evaluateBoard(chess);
    if (qDepth <= 0) return standPat;

    if (isMaximizing) {
      if (standPat >= beta) return beta;
      if (standPat > alpha) alpha = standPat;
    } else {
      if (standPat <= alpha) return alpha;
      if (standPat < beta) beta = standPat;
    }

    const captures = orderMoves(
      chess.moves({ verbose: true }).filter((m) => Boolean(m.captured || m.promotion))
    );

    if (captures.length === 0) return standPat;

    for (const move of captures) {
      chess.move(move);
      const score = quiescence(alpha, beta, qDepth - 1, !isMaximizing);
      chess.undo();

      if (state.aborted) return standPat;

      if (isMaximizing) {
        if (score >= beta) return beta;
        if (score > alpha) alpha = score;
      } else {
        if (score <= alpha) return alpha;
        if (score < beta) beta = score;
      }
    }

    return isMaximizing ? alpha : beta;
  }

  function alphaBeta(depth, alpha, beta, isMaximizing, ply) {
    state.nodes += 1;
    if (checkAbort()) return 0;

    if (chess.isGameOver()) {
      if (chess.isCheckmate()) {
        // Side to move is checkmated: prefer faster mates and slower losses
        return isMaximizing ? -MATE_SCORE + ply : MATE_SCORE - ply;
      }
      return 0; // Stalemate / draw
    }

    if (depth === 0) {
      if (state.maxQuiescence > 0) {
        return quiescence(alpha, beta, state.maxQuiescence, isMaximizing);
      }
      return evaluateBoard(chess);
    }

    const moves = orderMoves(chess.moves({ verbose: true }));
    if (moves.length === 0) {
      return 0;
    }

    if (isMaximizing) {
      let best = -INF;
      for (const move of moves) {
        chess.move(move);
        const val = alphaBeta(depth - 1, alpha, beta, false, ply + 1);
        chess.undo();
        if (state.aborted) return best === -INF ? 0 : best;
        if (val > best) best = val;
        if (val > alpha) alpha = val;
        if (beta <= alpha) break;
      }
      return best;
    }

    let best = INF;
    for (const move of moves) {
      chess.move(move);
      const val = alphaBeta(depth - 1, alpha, beta, true, ply + 1);
      chess.undo();
      if (state.aborted) return best === INF ? 0 : best;
      if (val < best) best = val;
      if (val < beta) beta = val;
      if (beta <= alpha) break;
    }
    return best;
  }

  const rootIsWhite = chess.turn() === 'w';
  let pvKey = null;
  let completedDepth = 0;
  let bestMove = rootMoves[0];
  let bestScore = 0;
  let lastRootScored = rootMoves.map((move) => ({ move, score: 0 }));

  for (let depth = 1; depth <= config.maxDepth; depth += 1) {
    if (depth > 1 && Date.now() >= state.deadline) break;

    const ordered = orderMoves(rootMoves, pvKey);
    const iterResults = [];
    let alpha = -INF;
    let beta = INF;
    let iterBestMove = ordered[0];
    let iterBestScore = rootIsWhite ? -INF : INF;

    for (const move of ordered) {
      chess.move(move);
      const score = alphaBeta(depth - 1, alpha, beta, !rootIsWhite, 1);
      chess.undo();

      if (state.aborted) break;

      iterResults.push({ move, score });

      if (rootIsWhite) {
        if (score > iterBestScore) {
          iterBestScore = score;
          iterBestMove = move;
        }
        if (score > alpha) alpha = score;
      } else {
        if (score < iterBestScore) {
          iterBestScore = score;
          iterBestMove = move;
        }
        if (score < beta) beta = score;
      }
    }

    if (state.aborted) {
      // Only discard incomplete depth if we already have at least depth 1 completed
      if (completedDepth === 0 && iterResults.length > 0) {
        iterResults.sort((a, b) => (rootIsWhite ? b.score - a.score : a.score - b.score));
        bestMove = iterResults[0].move;
        bestScore = iterResults[0].score;
        lastRootScored = iterResults;
        completedDepth = 1;
      }
      break;
    }

    iterResults.sort((a, b) => (rootIsWhite ? b.score - a.score : a.score - b.score));
    bestMove = iterBestMove;
    bestScore = iterBestScore;
    pvKey = moveKey(iterBestMove);
    lastRootScored = iterResults;
    completedDepth = depth;

    // Early exit on forced mate found
    if (Math.abs(bestScore) >= MATE_SCORE - 100) {
      break;
    }
  }

  // Apply level-based noise / randomized selection among top candidates for human-like weaker levels
  if (config.noise > 0 && lastRootScored.length > 1) {
    const noisy = lastRootScored.map((entry) => {
      const jitter = (rng() * 2 - 1) * config.noise;
      return {
        move: entry.move,
        rawScore: entry.score,
        adjusted: rootIsWhite ? entry.score + jitter : entry.score - jitter,
      };
    });
    noisy.sort((a, b) => (rootIsWhite ? b.adjusted - a.adjusted : a.adjusted - b.adjusted));
    const poolSize = Math.min(config.topK, noisy.length);
    const chosenIdx = Math.floor(rng() * poolSize);
    const chosen = noisy[Math.min(chosenIdx, poolSize - 1)];
    bestMove = chosen.move;
    bestScore = chosen.rawScore;
  }

  return {
    move: toCompactMove(bestMove),
    score: bestScore,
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
