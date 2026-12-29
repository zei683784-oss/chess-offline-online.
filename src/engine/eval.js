/**
 * Pure static position evaluation for chess.js boards.
 * No DOM or Web Worker globals — safe to run in Node.js tests.
 *
 * Scores are in centipawns from White's perspective:
 * positive favors White, negative favors Black.
 */

export const PIECE_VALUES = Object.freeze({
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
});

// Piece-square tables oriented from White's perspective (index 0 = a8, index 63 = h1).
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

const MAX_PHASE_MATERIAL = 4 * (PIECE_VALUES.n + PIECE_VALUES.b + PIECE_VALUES.r) + 2 * PIECE_VALUES.q;

/**
 * Return standard centipawn value of a piece type.
 * @param {string} type
 * @returns {number}
 */
export function getPieceValue(type) {
  return PIECE_VALUES[type] ?? 0;
}

/**
 * Score a chess.js verbose move for move ordering:
 * PV/best move first, captures by MVV-LVA, promotions, checks, then quiet.
 * @param {object} move
 * @param {string | null} [pvKey]
 * @returns {number}
 */
export function getMoveOrderScore(move, pvKey = null) {
  const moveKey = `${move.from}${move.to}${move.promotion || ''}`;
  if (pvKey && moveKey === pvKey) {
    return 1_000_000;
  }

  let score = 0;

  if (move.captured) {
    const victim = getPieceValue(move.captured);
    const attacker = getPieceValue(move.piece);
    score += 100_000 + victim * 10 - attacker;
  }

  if (move.promotion) {
    score += 80_000 + getPieceValue(move.promotion);
  }

  if (move.san && move.san.includes('+')) {
    score += 10_000;
  } else if (move.san && move.san.includes('#')) {
    return 900_000;
  }

  if (move.flags && (move.flags.includes('k') || move.flags.includes('q'))) {
    score += 5_000;
  }

  return score;
}

/**
 * Evaluate the current position of a `Chess` instance from White's perspective.
 * @param {import('chess.js').Chess} chess
 * @returns {number} centipawns (+ favors White, - favors Black)
 */
export function evaluateBoard(chess) {
  const board = chess.board();
  let score = 0;
  let phaseMaterial = 0;
  let whiteBishops = 0;
  let blackBishops = 0;
  let whiteKingIdx = -1;
  let blackKingIdx = -1;

  for (let row = 0; row < 8; row += 1) {
    const rank = board[row];
    for (let col = 0; col < 8; col += 1) {
      const piece = rank[col];
      if (!piece) continue;

      const idx = row * 8 + col;
      const isWhite = piece.color === 'w';
      const pstIdx = isWhite ? idx : (7 - row) * 8 + col;

      if (piece.type === 'k') {
        if (isWhite) whiteKingIdx = pstIdx;
        else blackKingIdx = pstIdx;
        continue;
      }

      const material = PIECE_VALUES[piece.type];
      const pst = PST_BY_TYPE[piece.type][pstIdx];
      const term = material + pst;
      score += isWhite ? term : -term;

      if (piece.type !== 'p') {
        phaseMaterial += material;
      }
      if (piece.type === 'b') {
        if (isWhite) whiteBishops += 1;
        else blackBishops += 1;
      }
    }
  }

  // Smoothly interpolate king PST between middlegame and endgame
  const endgameRatio = 1 - Math.min(1, phaseMaterial / MAX_PHASE_MATERIAL);
  if (whiteKingIdx >= 0) {
    score += PST_KING_MID[whiteKingIdx] * (1 - endgameRatio) + PST_KING_END[whiteKingIdx] * endgameRatio;
  }
  if (blackKingIdx >= 0) {
    score -= PST_KING_MID[blackKingIdx] * (1 - endgameRatio) + PST_KING_END[blackKingIdx] * endgameRatio;
  }

  // Bishop pair bonus
  if (whiteBishops >= 2) score += 28;
  if (blackBishops >= 2) score -= 28;

  // Lightweight mobility term for the side to move
  const turnSign = chess.turn() === 'w' ? 1 : -1;
  const mobility = chess.moves().length;
  score += turnSign * Math.min(mobility, 35) * 1.5;

  // Small check pressure term
  if (chess.inCheck()) {
    score -= turnSign * 22;
  }

  return Math.round(score);
}
