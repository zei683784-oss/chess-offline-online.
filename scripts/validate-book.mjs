import { Chess } from 'chess.js';
import {
  OPENING_LINES,
  PARENT_OPENINGS,
  buildBookMap,
  lookupBook,
  positionKey,
} from '../src/engine/openingBook.js';

const errors = [];

function checkName(label, entry) {
  if (typeof entry.nameEn !== 'string' || entry.nameEn.trim() === '') {
    errors.push(`[${label}] Missing or empty nameEn`);
  }
  if (typeof entry.nameAr !== 'string' || entry.nameAr.trim() === '') {
    errors.push(`[${label}] Missing or empty nameAr`);
  }
}

const parentTerminalKeys = new Map();
for (const parent of PARENT_OPENINGS) {
  const label = `parent:${parent.nameEn || 'unnamed'}`;
  checkName(label, parent);
  if (!Array.isArray(parent.moves) || parent.moves.length === 0) {
    errors.push(`[${label}] Must have at least 1 move`);
    continue;
  }
  const chess = new Chess();
  let ok = true;
  for (let i = 0; i < parent.moves.length; i += 1) {
    try {
      const m = chess.move(parent.moves[i]);
      if (!m) {
        errors.push(`[${label}] Illegal move "${parent.moves[i]}" at ply ${i + 1}`);
        ok = false;
        break;
      }
    } catch (err) {
      errors.push(`[${label}] Illegal move "${parent.moves[i]}" at ply ${i + 1}: ${err.message}`);
      ok = false;
      break;
    }
  }
  if (ok) {
    const key = positionKey(chess.fen());
    const prev = parentTerminalKeys.get(key);
    if (prev && (prev.nameEn !== parent.nameEn || prev.nameAr !== parent.nameAr)) {
      errors.push(
        `[conflict] Duplicate parent key "${key}" between "${prev.nameEn}" and "${parent.nameEn}"`
      );
    } else {
      parentTerminalKeys.set(key, { nameEn: parent.nameEn, nameAr: parent.nameAr });
    }
  }
}

const lineTerminalKeys = new Map();
for (const line of OPENING_LINES) {
  const label = line.nameEn || 'unnamed';
  checkName(label, line);

  if (!Array.isArray(line.moves) || line.moves.length < 6 || line.moves.length > 10) {
    errors.push(
      `[${label}] Expected 6-10 plies, got ${Array.isArray(line.moves) ? line.moves.length : 0}`
    );
    continue;
  }

  const chess = new Chess();
  let ok = true;
  for (let i = 0; i < line.moves.length; i += 1) {
    const san = line.moves[i];
    try {
      const m = chess.move(san);
      if (!m) {
        errors.push(`[${label}] Illegal move "${san}" at ply ${i + 1}`);
        ok = false;
        break;
      }
    } catch (err) {
      errors.push(`[${label}] Illegal move "${san}" at ply ${i + 1}: ${err.message}`);
      ok = false;
      break;
    }
  }

  if (ok) {
    const key = positionKey(chess.fen());
    const prev = lineTerminalKeys.get(key);
    if (prev && (prev.nameEn !== line.nameEn || prev.nameAr !== line.nameAr)) {
      errors.push(
        `[conflict] Duplicate terminal key "${key}" between "${prev.nameEn}" and "${line.nameEn}"`
      );
    } else {
      lineTerminalKeys.set(key, { nameEn: line.nameEn, nameAr: line.nameAr });
    }
    const parentPrev = parentTerminalKeys.get(key);
    if (parentPrev && (parentPrev.nameEn !== line.nameEn || parentPrev.nameAr !== line.nameAr)) {
      errors.push(
        `[conflict] Terminal key "${key}" of "${line.nameEn}" collides with parent "${parentPrev.nameEn}"`
      );
    }
  }
}

if (errors.length === 0) {
  const map = buildBookMap();
  // Spot-check every terminal position resolves via lookupBook
  for (const [key, expected] of lineTerminalKeys.entries()) {
    const hit = lookupBook(`${key} - 0 1`);
    if (!hit || hit.nameEn !== expected.nameEn || hit.nameAr !== expected.nameAr) {
      errors.push(
        `[lookup] Key "${key}" expected "${expected.nameEn}", got "${hit ? hit.nameEn : 'null'}"`
      );
    }
  }
  console.log(
    `Opening book valid: ${OPENING_LINES.length} lines, ${PARENT_OPENINGS.length} parents, ${map.size} indexed positions.`
  );
}

if (errors.length > 0) {
  console.error('Opening book validation failed:');
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}
