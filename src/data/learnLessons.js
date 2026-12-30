/**
 * Learn Chess data catalog (pure ES module, zero DOM globals).
 * Focused strictly on chess rules, piece movement, and fundamentals.
 *
 * Schema per lesson:
 * {
 *   id: string,
 *   section: 1 | 2,              // 1 = Piece Movement, 2 = Special Rules & Basics
 *   type: 'movement' | 'special' | 'basics',
 *   titleKey: string,
 *   descKey: string,
 *   fen: string,
 *   orientation: 'w' | 'b',
 *   solution: string[],          // UCI moves [player, opp, player, ...]
 *   stepKeys?: string[],         // Optional per-player-step instruction keys
 *   highlightPiece?: string,     // Highlighted starting square in Section 1
 *   allowAnyLegalTarget?: boolean,
 *   acceptAnyMate?: boolean,     // Basic checkmate lesson accepts any legal mate
 *   acceptAnyEscape?: boolean,   // Escaping check lesson accepts any legal move out of check
 *   hintKey: string,
 *   explanationKey: string,
 * }
 */

export const LEARN_SECTIONS = Object.freeze([
  {
    id: 1,
    slug: 'movement',
    titleKey: 'learn.section1Title',
    descKey: 'learn.section1Desc',
  },
  {
    id: 2,
    slug: 'special',
    titleKey: 'learn.section2Title',
    descKey: 'learn.section2Desc',
  },
]);

export const LEARN_LESSONS = Object.freeze([
  /* ============================================================
     Section 1: Piece Movement (6 lessons)
     ============================================================ */
  {
    id: 't1-pawn',
    section: 1,
    type: 'movement',
    titleKey: 'lesson.t1Pawn.title',
    descKey: 'lesson.t1Pawn.desc',
    fen: '4k3/8/8/8/8/3p4/4P3/4K3 w - - 0 1',
    orientation: 'w',
    highlightPiece: 'e2',
    allowAnyLegalTarget: true,
    solution: ['e2e4'],
    hintKey: 'lesson.t1Pawn.hint',
    explanationKey: 'lesson.t1Pawn.explain',
  },
  {
    id: 't1-rook',
    section: 1,
    type: 'movement',
    titleKey: 'lesson.t1Rook.title',
    descKey: 'lesson.t1Rook.desc',
    fen: '4k3/8/8/8/3R4/8/8/4K3 w - - 0 1',
    orientation: 'w',
    highlightPiece: 'd4',
    allowAnyLegalTarget: true,
    solution: ['d4d7'],
    hintKey: 'lesson.t1Rook.hint',
    explanationKey: 'lesson.t1Rook.explain',
  },
  {
    id: 't1-bishop',
    section: 1,
    type: 'movement',
    titleKey: 'lesson.t1Bishop.title',
    descKey: 'lesson.t1Bishop.desc',
    fen: '4k3/7p/8/8/3B4/8/8/4K3 w - - 0 1',
    orientation: 'w',
    highlightPiece: 'd4',
    allowAnyLegalTarget: true,
    solution: ['d4g7'],
    hintKey: 'lesson.t1Bishop.hint',
    explanationKey: 'lesson.t1Bishop.explain',
  },
  {
    id: 't1-knight',
    section: 1,
    type: 'movement',
    titleKey: 'lesson.t1Knight.title',
    descKey: 'lesson.t1Knight.desc',
    fen: '4k3/7p/8/8/3N4/8/8/4K3 w - - 0 1',
    orientation: 'w',
    highlightPiece: 'd4',
    allowAnyLegalTarget: true,
    solution: ['d4f5'],
    hintKey: 'lesson.t1Knight.hint',
    explanationKey: 'lesson.t1Knight.explain',
  },
  {
    id: 't1-queen',
    section: 1,
    type: 'movement',
    titleKey: 'lesson.t1Queen.title',
    descKey: 'lesson.t1Queen.desc',
    fen: '4k3/8/8/8/3Q4/8/8/4K3 w - - 0 1',
    orientation: 'w',
    highlightPiece: 'd4',
    allowAnyLegalTarget: true,
    solution: ['d4h8'],
    hintKey: 'lesson.t1Queen.hint',
    explanationKey: 'lesson.t1Queen.explain',
  },
  {
    id: 't1-king',
    section: 1,
    type: 'movement',
    titleKey: 'lesson.t1King.title',
    descKey: 'lesson.t1King.desc',
    fen: '4k3/7p/8/8/3K4/8/8/8 w - - 0 1',
    orientation: 'w',
    highlightPiece: 'd4',
    allowAnyLegalTarget: true,
    solution: ['d4e5'],
    hintKey: 'lesson.t1King.hint',
    explanationKey: 'lesson.t1King.explain',
  },

  /* ============================================================
     Section 2: Special Rules & Basics (6 lessons)
     ============================================================ */
  {
    id: 't2-castle-k',
    section: 2,
    type: 'special',
    titleKey: 'lesson.t2CastleK.title',
    descKey: 'lesson.t2CastleK.desc',
    fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
    orientation: 'w',
    solution: ['f1c4', 'f8c5', 'e1g1'],
    stepKeys: ['lesson.t2CastleK.step1', 'lesson.t2CastleK.step2'],
    hintKey: 'lesson.t2CastleK.hint',
    explanationKey: 'lesson.t2CastleK.explain',
  },
  {
    id: 't2-castle-q',
    section: 2,
    type: 'special',
    titleKey: 'lesson.t2CastleQ.title',
    descKey: 'lesson.t2CastleQ.desc',
    fen: 'r3kbnr/ppp1pppp/2n5/3p4/3P1B2/2N5/PPP1PPPP/R2QK2R w KQkq - 0 6',
    orientation: 'w',
    solution: ['d1d2', 'e7e6', 'e1c1'],
    stepKeys: ['lesson.t2CastleQ.step1', 'lesson.t2CastleQ.step2'],
    hintKey: 'lesson.t2CastleQ.hint',
    explanationKey: 'lesson.t2CastleQ.explain',
  },
  {
    id: 't2-en-passant',
    section: 2,
    type: 'special',
    titleKey: 'lesson.t2EnPassant.title',
    descKey: 'lesson.t2EnPassant.desc',
    fen: '4k3/3p4/8/8/4P3/8/8/4K3 w - - 0 1',
    orientation: 'w',
    solution: ['e4e5', 'd7d5', 'e5d6'],
    stepKeys: ['lesson.t2EnPassant.step1', 'lesson.t2EnPassant.step2'],
    hintKey: 'lesson.t2EnPassant.hint',
    explanationKey: 'lesson.t2EnPassant.explain',
  },
  {
    id: 't2-promotion',
    section: 2,
    type: 'special',
    titleKey: 'lesson.t2Promotion.title',
    descKey: 'lesson.t2Promotion.desc',
    fen: 'k7/8/4P3/8/8/8/8/4K3 w - - 0 1',
    orientation: 'w',
    solution: ['e6e7', 'a8b8', 'e7e8q'],
    stepKeys: ['lesson.t2Promotion.step1', 'lesson.t2Promotion.step2'],
    hintKey: 'lesson.t2Promotion.hint',
    explanationKey: 'lesson.t2Promotion.explain',
  },
  {
    id: 't2-escape-check',
    section: 2,
    type: 'basics',
    titleKey: 'lesson.t2EscapeCheck.title',
    descKey: 'lesson.t2EscapeCheck.desc',
    fen: '4k3/8/8/8/8/8/4r3/4K3 w - - 0 1',
    orientation: 'w',
    acceptAnyEscape: true,
    solution: ['e1d1'],
    hintKey: 'lesson.t2EscapeCheck.hint',
    explanationKey: 'lesson.t2EscapeCheck.explain',
  },
  {
    id: 't2-basic-mate',
    section: 2,
    type: 'basics',
    titleKey: 'lesson.t2BasicMate.title',
    descKey: 'lesson.t2BasicMate.desc',
    fen: '6k1/5Q2/6K1/8/8/8/8/8 w - - 0 1',
    orientation: 'w',
    acceptAnyMate: true,
    solution: ['f7g7'],
    hintKey: 'lesson.t2BasicMate.hint',
    explanationKey: 'lesson.t2BasicMate.explain',
  },
]);

export function getLessonsBySection(sectionId) {
  return LEARN_LESSONS.filter((item) => item.section === sectionId);
}

export function getLearnLessonById(id) {
  return LEARN_LESSONS.find((item) => item.id === id) || null;
}
