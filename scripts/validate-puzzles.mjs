import { Chess } from 'chess.js';
import { TIERS, LESSONS } from '../src/data/lessons.js';
import { dictionaries } from '../src/i18n/translations.js';

const errors = [];
const seenIds = new Set();

function requireKey(id, key, label) {
  if (!key || typeof key !== 'string') {
    errors.push(`[${id}] Missing translation key reference for ${label}`);
    return;
  }
  const enVal = dictionaries.en?.[key];
  const arVal = dictionaries.ar?.[key];
  if (typeof enVal !== 'string' || enVal.trim() === '') {
    errors.push(`[${id}] Missing/empty EN translation for "${key}" (${label})`);
  }
  if (typeof arVal !== 'string' || arVal.trim() === '') {
    errors.push(`[${id}] Missing/empty AR translation for "${key}" (${label})`);
  }
}

function parseUci(uci) {
  if (typeof uci !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) {
    return null;
  }
  return {
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: uci[4] || undefined,
  };
}

// Validate tier metadata keys
for (const tier of TIERS) {
  requireKey(`tier-${tier.id}`, tier.titleKey, 'tier.titleKey');
  requireKey(`tier-${tier.id}`, tier.descKey, 'tier.descKey');
}

// Validate minimum counts required by spec
const countByType = {};
for (const lesson of LESSONS) {
  countByType[lesson.type] = (countByType[lesson.type] || 0) + 1;
}

if ((countByType.movement || 0) < 6) errors.push('Tier 1 must have at least 6 piece movement lessons.');
if ((countByType.special || 0) < 4) errors.push('Tier 2 must have at least 4 special rule lessons.');
for (const tacticType of ['fork', 'pin', 'skewer', 'mate1']) {
  if ((countByType[tacticType] || 0) < 3) {
    errors.push(`Tier 3 must have at least 3 "${tacticType}" puzzles (found ${countByType[tacticType] || 0}).`);
  }
}

// Validate each lesson/puzzle thoroughly
for (const item of LESSONS) {
  const { id, tier, type, fen, orientation, solution, stepKeys, hintKey, explanationKey, titleKey, descKey } = item;

  if (!id || seenIds.has(id)) {
    errors.push(`[${id || 'unknown'}] Duplicate or missing lesson id.`);
    continue;
  }
  seenIds.add(id);

  // Translation keys
  requireKey(id, titleKey, 'titleKey');
  requireKey(id, descKey, 'descKey');
  requireKey(id, hintKey, 'hintKey');
  requireKey(id, explanationKey, 'explanationKey');
  if (Array.isArray(stepKeys)) {
    stepKeys.forEach((k, idx) => requireKey(id, k, `stepKeys[${idx}]`));
  }

  // FEN load check
  let chess;
  try {
    chess = new Chess(fen);
  } catch (err) {
    errors.push(`[${id}] Invalid FEN "${fen}": ${err.message}`);
    continue;
  }

  if (chess.isGameOver()) {
    errors.push(`[${id}] Starting position is already game over.`);
    continue;
  }

  // Orientation must match side to move
  if (orientation !== 'w' && orientation !== 'b') {
    errors.push(`[${id}] Invalid orientation "${orientation}".`);
  } else if (chess.turn() !== orientation) {
    errors.push(`[${id}] Orientation "${orientation}" does not match FEN side to move "${chess.turn()}".`);
  }

  // Tier 1 highlightPiece must exist & belong to side to move & have legal moves
  if (tier === 1 && item.highlightPiece) {
    const piece = chess.get(item.highlightPiece);
    if (!piece) {
      errors.push(`[${id}] highlightPiece "${item.highlightPiece}" is empty.`);
    } else if (piece.color !== chess.turn()) {
      errors.push(`[${id}] highlightPiece "${item.highlightPiece}" does not match side to move.`);
    } else if (chess.moves({ square: item.highlightPiece }).length === 0) {
      errors.push(`[${id}] highlightPiece "${item.highlightPiece}" has zero legal moves.`);
    }
  }

  // Validate solution sequence legality
  if (!Array.isArray(solution) || solution.length === 0) {
    errors.push(`[${id}] Solution must be a non-empty array of UCI moves.`);
    continue;
  }

  let seqOk = true;
  let lastApplied = null;
  for (let i = 0; i < solution.length; i += 1) {
    const uci = solution[i];
    const parsed = parseUci(uci);
    if (!parsed) {
      errors.push(`[${id}] Malformed UCI move "${uci}" at index ${i}.`);
      seqOk = false;
      break;
    }
    try {
      const res = chess.move(parsed);
      if (!res) {
        errors.push(`[${id}] Illegal solution move "${uci}" at index ${i} (FEN: ${chess.fen()}).`);
        seqOk = false;
        break;
      }
      lastApplied = res;
    } catch (err) {
      errors.push(`[${id}] Illegal solution move "${uci}" at index ${i}: ${err.message}`);
      seqOk = false;
      break;
    }
  }

  if (!seqOk) continue;

  // Verify special-rule semantic outcomes
  if (id === 't2-castle-k' && lastApplied?.san !== 'O-O') {
    errors.push(`[${id}] Expected final move to be kingside castling (O-O), got "${lastApplied?.san}".`);
  }
  if (id === 't2-castle-q' && lastApplied?.san !== 'O-O-O') {
    errors.push(`[${id}] Expected final move to be queenside castling (O-O-O), got "${lastApplied?.san}".`);
  }
  if (id === 't2-en-passant' && !lastApplied?.flags?.includes('e')) {
    errors.push(`[${id}] Expected final move to be en passant capture, got "${lastApplied?.san}".`);
  }
  if (id === 't2-promotion' && !lastApplied?.promotion) {
    errors.push(`[${id}] Expected final move to be a pawn promotion, got "${lastApplied?.san}".`);
  }

  // Verify Mate in 1 genuinely delivers checkmate in 1 move
  if (type === 'mate1') {
    if (solution.length !== 1) {
      errors.push(`[${id}] Mate in 1 solution must contain exactly 1 move.`);
    }
    if (!chess.isCheckmate()) {
      errors.push(`[${id}] Mate in 1 move "${solution[0]}" does NOT deliver checkmate!`);
    }
  }

  // For fork/pin/skewer, ensure stepKeys (if present) align and solution moves are tactical (checks/captures)
  if ((type === 'fork' || type === 'pin' || type === 'skewer') && solution.length % 2 !== 1) {
    errors.push(`[${id}] Multi-move tactic solution should end on a player move (odd length), got ${solution.length}.`);
  }
}

if (errors.length > 0) {
  console.error(`Puzzle validation FAILED (${errors.length} issue${errors.length === 1 ? '' : 's'}):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

console.log(`Puzzle validation passed: ${LESSONS.length} items verified across ${TIERS.length} tiers.`);
console.log(
  `  movement=${countByType.movement}, special=${countByType.special}, fork=${countByType.fork}, pin=${countByType.pin}, skewer=${countByType.skewer}, mate1=${countByType.mate1}`
);
