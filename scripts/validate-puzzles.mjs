import { Chess } from 'chess.js';
import { LEARN_SECTIONS, LEARN_LESSONS } from '../src/data/learnLessons.js';
import { TACTICS_CATEGORIES, TACTICS_PUZZLES } from '../src/data/tacticsPuzzles.js';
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

/* ============================================================
   1. Validate Learn Chess metadata & counts
   ============================================================ */
for (const sec of LEARN_SECTIONS) {
  requireKey(`learn-sec-${sec.id}`, sec.titleKey, 'section.titleKey');
  requireKey(`learn-sec-${sec.id}`, sec.descKey, 'section.descKey');
}

const sec1Count = LEARN_LESSONS.filter((l) => l.section === 1).length;
const sec2Count = LEARN_LESSONS.filter((l) => l.section === 2).length;
if (sec1Count < 6) errors.push(`Learn Section 1 must have at least 6 Piece Movement lessons (found ${sec1Count}).`);
if (sec2Count < 6) errors.push(`Learn Section 2 must have at least 6 Special Rules & Basics lessons (found ${sec2Count}).`);

/* ============================================================
   2. Validate Tactics & Puzzles metadata & counts
   ============================================================ */
for (const cat of TACTICS_CATEGORIES) {
  requireKey(`tactics-cat-${cat.id}`, cat.titleKey, 'category.titleKey');
  requireKey(`tactics-cat-${cat.id}`, cat.descKey, 'category.descKey');
}

const requiredCategoryCounts = {
  mate1: 6,
  mate2: 5,
  fork: 5,
  pin: 4,
  skewer: 4,
  discovered: 4,
  sacrifice: 4,
};

const countByCat = {};
for (const p of TACTICS_PUZZLES) {
  countByCat[p.category] = (countByCat[p.category] || 0) + 1;
}

for (const [cat, min] of Object.entries(requiredCategoryCounts)) {
  if ((countByCat[cat] || 0) < min) {
    errors.push(`Tactics category "${cat}" must have at least ${min} puzzles (found ${countByCat[cat] || 0}).`);
  }
}

if (TACTICS_PUZZLES.length < 32) {
  errors.push(`Tactics catalog must contain at least 32 puzzles (found ${TACTICS_PUZZLES.length}).`);
}

/* ============================================================
   3. Validate every Learn lesson
   ============================================================ */
for (const item of LEARN_LESSONS) {
  const { id, section, fen, orientation, solution, stepKeys, hintKey, explanationKey, titleKey, descKey } = item;

  if (!id || seenIds.has(id)) {
    errors.push(`[${id || 'unknown'}] Duplicate or missing lesson id.`);
    continue;
  }
  seenIds.add(id);

  requireKey(id, titleKey, 'titleKey');
  requireKey(id, descKey, 'descKey');
  requireKey(id, hintKey, 'hintKey');
  requireKey(id, explanationKey, 'explanationKey');
  if (Array.isArray(stepKeys)) {
    stepKeys.forEach((k, idx) => requireKey(id, k, `stepKeys[${idx}]`));
  }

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

  if (orientation !== 'w' && orientation !== 'b') {
    errors.push(`[${id}] Invalid orientation "${orientation}".`);
  } else if (chess.turn() !== orientation) {
    errors.push(`[${id}] Orientation "${orientation}" does not match FEN side to move "${chess.turn()}".`);
  }

  if (section === 1 && item.highlightPiece) {
    const piece = chess.get(item.highlightPiece);
    if (!piece) {
      errors.push(`[${id}] highlightPiece "${item.highlightPiece}" is empty.`);
    } else if (piece.color !== chess.turn()) {
      errors.push(`[${id}] highlightPiece "${item.highlightPiece}" does not match side to move.`);
    } else if (chess.moves({ square: item.highlightPiece }).length === 0) {
      errors.push(`[${id}] highlightPiece "${item.highlightPiece}" has zero legal moves.`);
    }
  }

  if (id === 't2-escape-check' && !chess.inCheck()) {
    errors.push(`[${id}] Escaping Check starting position must be in check.`);
  }

  if (!Array.isArray(solution) || solution.length === 0) {
    errors.push(`[${id}] Solution must be a non-empty array of UCI moves.`);
    continue;
  }

  let seqOk = true;
  let lastApplied = null;
  for (let i = 0; i < solution.length; i += 1) {
    const parsed = parseUci(solution[i]);
    if (!parsed) {
      errors.push(`[${id}] Malformed UCI move "${solution[i]}" at index ${i}.`);
      seqOk = false;
      break;
    }
    try {
      const res = chess.move(parsed);
      if (!res) {
        errors.push(`[${id}] Illegal solution move "${solution[i]}" at index ${i}.`);
        seqOk = false;
        break;
      }
      lastApplied = res;
    } catch (err) {
      errors.push(`[${id}] Illegal solution move "${solution[i]}" at index ${i}: ${err.message}`);
      seqOk = false;
      break;
    }
  }
  if (!seqOk) continue;

  if (id === 't2-castle-k' && lastApplied?.san !== 'O-O') {
    errors.push(`[${id}] Expected final move O-O, got "${lastApplied?.san}".`);
  }
  if (id === 't2-castle-q' && lastApplied?.san !== 'O-O-O') {
    errors.push(`[${id}] Expected final move O-O-O, got "${lastApplied?.san}".`);
  }
  if (id === 't2-en-passant' && !lastApplied?.flags?.includes('e')) {
    errors.push(`[${id}] Expected en passant capture, got "${lastApplied?.san}".`);
  }
  if (id === 't2-promotion' && !lastApplied?.promotion) {
    errors.push(`[${id}] Expected pawn promotion, got "${lastApplied?.san}".`);
  }
  if (id === 't2-basic-mate' && !chess.isCheckmate()) {
    errors.push(`[${id}] Basic Checkmate lesson does NOT deliver checkmate!`);
  }
}

/* ============================================================
   4. Validate every Tactics puzzle
   ============================================================ */
for (const item of TACTICS_PUZZLES) {
  const { id, category, fen, orientation, solution, hintKey, explanationKey, titleKey, descKey } = item;

  if (!id || seenIds.has(id)) {
    errors.push(`[${id || 'unknown'}] Duplicate or missing puzzle id.`);
    continue;
  }
  seenIds.add(id);

  requireKey(id, titleKey, 'titleKey');
  requireKey(id, descKey, 'descKey');
  requireKey(id, hintKey, 'hintKey');
  requireKey(id, explanationKey, 'explanationKey');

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

  if (orientation !== 'w' && orientation !== 'b') {
    errors.push(`[${id}] Invalid orientation "${orientation}".`);
  } else if (chess.turn() !== orientation) {
    errors.push(`[${id}] Orientation "${orientation}" does not match FEN side to move "${chess.turn()}".`);
  }

  if (!Array.isArray(solution) || solution.length === 0) {
    errors.push(`[${id}] Solution must be a non-empty array of UCI moves.`);
    continue;
  }

  let seqOk = true;
  for (let i = 0; i < solution.length; i += 1) {
    const parsed = parseUci(solution[i]);
    if (!parsed) {
      errors.push(`[${id}] Malformed UCI move "${solution[i]}" at index ${i}.`);
      seqOk = false;
      break;
    }
    try {
      const res = chess.move(parsed);
      if (!res) {
        errors.push(`[${id}] Illegal move "${solution[i]}" at index ${i}.`);
        seqOk = false;
        break;
      }
      if (category === 'mate2' && i === 0 && chess.isCheckmate()) {
        errors.push(`[${id}] Mate in 2 move 1 "${solution[0]}" is already checkmate (should be Mate in 1)!`);
        seqOk = false;
        break;
      }
    } catch (err) {
      errors.push(`[${id}] Illegal move "${solution[i]}" at index ${i}: ${err.message}`);
      seqOk = false;
      break;
    }
  }
  if (!seqOk) continue;

  if (category === 'mate1') {
    if (solution.length !== 1) {
      errors.push(`[${id}] Mate in 1 must have solution length 1 (got ${solution.length}).`);
    }
    if (!chess.isCheckmate()) {
      errors.push(`[${id}] Mate in 1 move "${solution[0]}" does NOT deliver checkmate!`);
    }
  } else if (category === 'mate2') {
    if (solution.length !== 3) {
      errors.push(`[${id}] Mate in 2 must have solution length 3 (got ${solution.length}).`);
    }
    if (!chess.isCheckmate()) {
      errors.push(`[${id}] Mate in 2 final move "${solution[2]}" does NOT deliver checkmate!`);
    }
    // Verify forced mate-in-2 against ALL legal opponent replies after move 1
    const afterM1 = new Chess(fen);
    afterM1.move(parseUci(solution[0]));
    const oppReplies = afterM1.moves({ verbose: true });
    for (const om of oppReplies) {
      const c2 = new Chess(afterM1.fen());
      c2.move(om);
      const canMate = c2.moves({ verbose: true }).some((r) => {
        const c3 = new Chess(c2.fen());
        c3.move(r);
        return c3.isCheckmate();
      });
      if (!canMate) {
        errors.push(`[${id}] Mate in 2 has non-mated opponent reply "${om.san}" (${om.from}${om.to})!`);
        break;
      }
    }
  } else if (item.requiresMateAtEnd) {
    if (!chess.isCheckmate()) {
      errors.push(`[${id}] Sacrifice tactic marked requiresMateAtEnd does NOT end in checkmate!`);
    }
  } else if (solution.length % 2 !== 1) {
    errors.push(`[${id}] Tactical puzzle solution must end on a player move (odd length), got ${solution.length}.`);
  }
}

if (errors.length > 0) {
  console.error(`Validation FAILED (${errors.length} issue${errors.length === 1 ? '' : 's'}):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

console.log(`Validation passed!`);
console.log(`  Learn Chess: ${LEARN_LESSONS.length} lessons (movement=${sec1Count}, special+basics=${sec2Count})`);
console.log(
  `  Tactics & Puzzles: ${TACTICS_PUZZLES.length} puzzles ` +
    Object.entries(countByCat)
      .map(([k, v]) => `${k}=${v}`)
      .join(', ')
);
