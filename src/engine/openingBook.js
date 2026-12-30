/**
 * Compact offline opening book with transposition detection.
 * Pure ES module (zero DOM/worker globals) — safe for Node.js and Web Workers.
 *
 * Lines are stored as SAN arrays (6-10 plies each) with English and Arabic names.
 * On first lookup, every line is replayed lazily with chess.js into a Map keyed
 * by FEN fields 1-3 (piece placement, side to move, castling rights), so move-order
 * transpositions resolve to the same opening entry.
 */

import { Chess } from 'chess.js';

export const STANDARD_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/**
 * Canonical parent names for shared opening prefixes (1-5+ plies) so shared
 * trunks always carry the parent opening name rather than the first child line.
 */
export const PARENT_OPENINGS = Object.freeze([
  // 1-2 ply broad trunks
  { nameEn: "King's Pawn Opening", nameAr: 'افتتاح بيدق الملك', moves: ['e4'] },
  { nameEn: "Queen's Pawn Opening", nameAr: 'افتتاح بيدق الوزير', moves: ['d4'] },
  { nameEn: 'English Opening', nameAr: 'الافتتاح الإنجليزي', moves: ['c4'] },
  { nameEn: 'Reti Opening', nameAr: 'افتتاح ريتي', moves: ['Nf3'] },
  { nameEn: 'Open Game', nameAr: 'اللعبة المفتوحة', moves: ['e4', 'e5'] },
  { nameEn: "King's Knight Opening", nameAr: 'افتتاح حصان الملك', moves: ['e4', 'e5', 'Nf3'] },
  { nameEn: 'Italian Game', nameAr: 'الافتتاح الإيطالي', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'] },
  { nameEn: 'Ruy Lopez', nameAr: 'روي لوبيز (الافتتاح الإسباني)', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'] },
  { nameEn: 'Scotch Game', nameAr: 'الافتتاح الأسكتلندي', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'd4'] },
  { nameEn: "Petrov's Defense", nameAr: 'دفاع بتروف', moves: ['e4', 'e5', 'Nf3', 'Nf6'] },
  { nameEn: 'Philidor Defense', nameAr: 'دفاع فيليدور', moves: ['e4', 'e5', 'Nf3', 'd6'] },
  { nameEn: "King's Gambit", nameAr: 'غامبيت الملك', moves: ['e4', 'e5', 'f4'] },
  { nameEn: 'Vienna Game', nameAr: 'افتتاح فيينا', moves: ['e4', 'e5', 'Nc3'] },
  { nameEn: 'Four Knights Game', nameAr: 'افتتاح الأحصنة الأربعة', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Nc3', 'Nf6'] },
  { nameEn: 'Sicilian Defense', nameAr: 'الدفاع الصقلي', moves: ['e4', 'c5'] },
  { nameEn: 'Open Sicilian', nameAr: 'الصقلي المفتوح', moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4'] },
  { nameEn: 'French Defense', nameAr: 'الدفاع الفرنسي', moves: ['e4', 'e6'] },
  { nameEn: 'Caro-Kann Defense', nameAr: 'دفاع كارو-كان', moves: ['e4', 'c6'] },
  { nameEn: 'Scandinavian Defense', nameAr: 'الدفاع الإسكندنافي', moves: ['e4', 'd5'] },
  { nameEn: 'Pirc Defense', nameAr: 'دفاع بيرك', moves: ['e4', 'd6'] },
  { nameEn: 'Modern Defense', nameAr: 'الدفاع الحديث', moves: ['e4', 'g6'] },
  { nameEn: "Alekhine's Defense", nameAr: 'دفاع أليخين', moves: ['e4', 'Nf6'] },
  { nameEn: "Queen's Gambit", nameAr: 'غامبيت الوزير', moves: ['d4', 'd5', 'c4'] },
  { nameEn: "Queen's Gambit Accepted", nameAr: 'غامبيت الوزير المقبول', moves: ['d4', 'd5', 'c4', 'dxc4'] },
  { nameEn: "Queen's Gambit Declined", nameAr: 'غامبيت الوزير المرفوض', moves: ['d4', 'd5', 'c4', 'e6'] },
  { nameEn: 'Slav Defense', nameAr: 'الدفاع السلافي', moves: ['d4', 'd5', 'c4', 'c6'] },
  { nameEn: 'London System', nameAr: 'نظام لندن', moves: ['d4', 'd5', 'Bf4'] },
  { nameEn: 'Colle System', nameAr: 'نظام كولي', moves: ['d4', 'd5', 'Nf3', 'Nf6', 'e3'] },
  { nameEn: 'Indian Defense', nameAr: 'الدفاع الهندي', moves: ['d4', 'Nf6'] },
  { nameEn: "King's Indian Defense", nameAr: 'الدفاع الهندي الملكي', moves: ['d4', 'Nf6', 'c4', 'g6'] },
  { nameEn: 'Nimzo-Indian Defense', nameAr: 'دفاع نيمزو-إنديان', moves: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4'] },
  { nameEn: "Queen's Indian Defense", nameAr: 'الدفاع الهندي الوزيري', moves: ['d4', 'Nf6', 'c4', 'e6', 'Nf3', 'b6'] },
  { nameEn: 'Grunfeld Defense', nameAr: 'دفاع غرونفيلد', moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'd5'] },
  { nameEn: 'Dutch Defense', nameAr: 'الدفاع الهولندي', moves: ['d4', 'f5'] },
]);

/**
 * 55 common opening lines (6-10 plies each) with natural English and Arabic names.
 */
export const OPENING_LINES = Object.freeze([
  // Italian Game
  {
    nameEn: 'Italian Game: Giuoco Piano',
    nameAr: 'الافتتاح الإيطالي: اللعبة الهادئة',
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6'],
  },
  {
    nameEn: 'Italian Game: Giuoco Pianissimo',
    nameAr: 'الافتتاح الإيطالي: اللعبة الأشد هدوءاً',
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'd3', 'Nf6', 'c3', 'd6'],
  },
  {
    nameEn: 'Italian Game: Two Knights Defense',
    nameAr: 'الافتتاح الإيطالي: دفاع الحصانين',
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5', 'd5', 'exd5', 'Na5'],
  },
  {
    nameEn: 'Italian Game: Evans Gambit',
    nameAr: 'الافتتاح الإيطالي: غامبيت إيفانز',
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'b4', 'Bxb4', 'c3', 'Ba5'],
  },
  {
    nameEn: 'Italian Game: Hungarian Defense',
    nameAr: 'الافتتاح الإيطالي: الدفاع المجري',
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Be7', 'd4', 'd6'],
  },

  // Ruy Lopez
  {
    nameEn: 'Ruy Lopez: Morphy Defense',
    nameAr: 'روي لوبيز: دفاع مورفي',
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7'],
  },
  {
    nameEn: 'Ruy Lopez: Berlin Defense',
    nameAr: 'روي لوبيز: دفاع برلين',
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'Nf6', 'O-O', 'Nxe4', 'd4', 'Nd6'],
  },
  {
    nameEn: 'Ruy Lopez: Exchange Variation',
    nameAr: 'روي لوبيز: تفريعة التبادل',
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Bxc6', 'dxc6', 'O-O', 'f6'],
  },
  {
    nameEn: 'Ruy Lopez: Classical Defense',
    nameAr: 'روي لوبيز: الدفاع الكلاسيكي',
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'Bc5', 'c3', 'Nf6'],
  },
  {
    nameEn: 'Ruy Lopez: Steinitz Defense',
    nameAr: 'روي لوبيز: دفاع شتاينيتز',
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'd6', 'd4', 'Bd7', 'Nc3', 'Nf6'],
  },

  // Scotch & Open Games
  {
    nameEn: 'Scotch Game: Classical Variation',
    nameAr: 'الافتتاح الأسكتلندي: التفريعة الكلاسيكية',
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Nxd4', 'Bc5'],
  },
  {
    nameEn: 'Scotch Game: Schmidt Variation',
    nameAr: 'الافتتاح الأسكتلندي: تفريعة شميت',
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Nxd4', 'Nf6', 'Nc3', 'Bb4'],
  },
  {
    nameEn: "Petrov's Defense: Classical Variation",
    nameAr: 'دفاع بتروف: التفريعة الكلاسيكية',
    moves: ['e4', 'e5', 'Nf3', 'Nf6', 'Nxe5', 'd6', 'Nf3', 'Nxe4', 'd4', 'd5'],
  },
  {
    nameEn: 'Philidor Defense: Exchange Variation',
    nameAr: 'دفاع فيليدور: تفريعة التبادل',
    moves: ['e4', 'e5', 'Nf3', 'd6', 'd4', 'exd4', 'Nxd4', 'Nf6'],
  },
  {
    nameEn: "King's Gambit Accepted",
    nameAr: 'غامبيت الملك المقبول',
    moves: ['e4', 'e5', 'f4', 'exf4', 'Nf3', 'g5', 'h4', 'g4'],
  },
  {
    nameEn: 'Four Knights Game: Spanish Variation',
    nameAr: 'افتتاح الأحصنة الأربعة: التفريعة الإسبانية',
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Nc3', 'Nf6', 'Bb5', 'Bb4'],
  },
  {
    nameEn: 'Vienna Game: Center Fork Trick',
    nameAr: 'افتتاح فيينا: فخ الشوكة الوسطية',
    moves: ['e4', 'e5', 'Nc3', 'Nf6', 'Bc4', 'Nxe4', 'Qh5', 'Nd6'],
  },

  // Sicilian Defense
  {
    nameEn: 'Sicilian Defense: Najdorf Variation',
    nameAr: 'الدفاع الصقلي: تفريعة نايدورف',
    moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'],
  },
  {
    nameEn: 'Sicilian Defense: Dragon Variation',
    nameAr: 'الدفاع الصقلي: تفريعة التنين',
    moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'g6'],
  },
  {
    nameEn: 'Sicilian Defense: Classical Variation',
    nameAr: 'الدفاع الصقلي: التفريعة الكلاسيكية',
    moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'Nc6'],
  },
  {
    nameEn: 'Sicilian Defense: Scheveningen Variation',
    nameAr: 'الدفاع الصقلي: تفريعة شيفيننغن',
    moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'e6'],
  },
  {
    nameEn: 'Sicilian Defense: Sveshnikov Variation',
    nameAr: 'الدفاع الصقلي: تفريعة سفيشنيكوف',
    moves: ['e4', 'c5', 'Nf3', 'Nc6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'e5'],
  },
  {
    nameEn: 'Sicilian Defense: Taimanov Variation',
    nameAr: 'الدفاع الصقلي: تفريعة تايمانوف',
    moves: ['e4', 'c5', 'Nf3', 'e6', 'd4', 'cxd4', 'Nxd4', 'Nc6', 'Nc3', 'Qc7'],
  },
  {
    nameEn: 'Sicilian Defense: Alapin Variation',
    nameAr: 'الدفاع الصقلي: تفريعة ألابين',
    moves: ['e4', 'c5', 'c3', 'd5', 'exd5', 'Qxd5', 'd4', 'Nf6'],
  },
  {
    nameEn: 'Sicilian Defense: Closed Variation',
    nameAr: 'الدفاع الصقلي: التفريعة المغلقة',
    moves: ['e4', 'c5', 'Nc3', 'Nc6', 'g3', 'g6', 'Bg2', 'Bg7'],
  },
  {
    nameEn: 'Sicilian Defense: Accelerated Dragon',
    nameAr: 'الدفاع الصقلي: التنين المعجل',
    moves: ['e4', 'c5', 'Nf3', 'Nc6', 'd4', 'cxd4', 'Nxd4', 'g6'],
  },

  // French Defense
  {
    nameEn: 'French Defense: Advance Variation',
    nameAr: 'الدفاع الفرنسي: تفريعة التقدم',
    moves: ['e4', 'e6', 'd4', 'd5', 'e5', 'c5', 'c3', 'Nc6'],
  },
  {
    nameEn: 'French Defense: Winawer Variation',
    nameAr: 'الدفاع الفرنسي: تفريعة فيناور',
    moves: ['e4', 'e6', 'd4', 'd5', 'Nc3', 'Bb4', 'e5', 'c5', 'a3', 'Bxc3+'],
  },
  {
    nameEn: 'French Defense: Classical Variation',
    nameAr: 'الدفاع الفرنسي: التفريعة الكلاسيكية',
    moves: ['e4', 'e6', 'd4', 'd5', 'Nc3', 'Nf6', 'e5', 'Nfd7'],
  },
  {
    nameEn: 'French Defense: Tarrasch Variation',
    nameAr: 'الدفاع الفرنسي: تفريعة تاراش',
    moves: ['e4', 'e6', 'd4', 'd5', 'Nd2', 'Nf6', 'e5', 'Nfd7'],
  },
  {
    nameEn: 'French Defense: Exchange Variation',
    nameAr: 'الدفاع الفرنسي: تفريعة التبادل',
    moves: ['e4', 'e6', 'd4', 'd5', 'exd5', 'exd5', 'Nf3', 'Bd6'],
  },

  // Caro-Kann Defense
  {
    nameEn: 'Caro-Kann Defense: Classical Variation',
    nameAr: 'دفاع كارو-كان: التفريعة الكلاسيكية',
    moves: ['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Bf5'],
  },
  {
    nameEn: 'Caro-Kann Defense: Advance Variation',
    nameAr: 'دفاع كارو-كان: تفريعة التقدم',
    moves: ['e4', 'c6', 'd4', 'd5', 'e5', 'Bf5', 'Nf3', 'e6'],
  },
  {
    nameEn: 'Caro-Kann Defense: Exchange Variation',
    nameAr: 'دفاع كارو-كان: تفريعة التبادل',
    moves: ['e4', 'c6', 'd4', 'd5', 'exd5', 'cxd5', 'Bd3', 'Nc6'],
  },
  {
    nameEn: 'Caro-Kann Defense: Panov Attack',
    nameAr: 'دفاع كارو-كان: هجوم بانوف',
    moves: ['e4', 'c6', 'd4', 'd5', 'exd5', 'cxd5', 'c4', 'Nf6'],
  },

  // Scandinavian, Pirc, Modern, Alekhine
  {
    nameEn: 'Scandinavian Defense: Main Line',
    nameAr: 'الدفاع الإسكندنافي: الخط الرئيسي',
    moves: ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qa5', 'd4', 'Nf6'],
  },
  {
    nameEn: 'Pirc Defense: Classical Variation',
    nameAr: 'دفاع بيرك: التفريعة الكلاسيكية',
    moves: ['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6', 'Nf3', 'Bg7'],
  },
  {
    nameEn: 'Modern Defense: Standard Line',
    nameAr: 'الدفاع الحديث: الخط القياسي',
    moves: ['e4', 'g6', 'd4', 'Bg7', 'Nc3', 'd6', 'Nf3', 'c6'],
  },
  {
    nameEn: "Alekhine's Defense: Modern Variation",
    nameAr: 'دفاع أليخين: التفريعة الحديثة',
    moves: ['e4', 'Nf6', 'e5', 'Nd5', 'd4', 'd6', 'Nf3', 'dxe5'],
  },

  // Queen's Gambit & Slav
  {
    nameEn: "Queen's Gambit Accepted: Classical",
    nameAr: 'غامبيت الوزير المقبول: الكلاسيكي',
    moves: ['d4', 'd5', 'c4', 'dxc4', 'Nf3', 'Nf6', 'e3', 'e6'],
  },
  {
    nameEn: "Queen's Gambit Declined: Orthodox",
    nameAr: 'غامبيت الوزير المرفوض: الأرثوذكسي',
    moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Be7'],
  },
  {
    nameEn: "Queen's Gambit Declined: Tartakower",
    nameAr: 'غامبيت الوزير المرفوض: تارتاكوفر',
    moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Be7', 'e3', 'O-O'],
  },
  {
    nameEn: "Queen's Gambit Declined: Exchange",
    nameAr: 'غامبيت الوزير المرفوض: تفريعة التبادل',
    moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'cxd5', 'exd5', 'Bg5', 'c6'],
  },
  {
    nameEn: 'Slav Defense: Main Line',
    nameAr: 'الدفاع السلافي: الخط الرئيسي',
    moves: ['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3', 'dxc4'],
  },
  {
    nameEn: 'Semi-Slav Defense',
    nameAr: 'الدفاع شبه السلافي',
    moves: ['d4', 'd5', 'c4', 'c6', 'Nf3', 'Nf6', 'Nc3', 'e6', 'e3', 'Nbd7'],
  },

  // d4 Systems
  {
    nameEn: 'London System: Main Line',
    nameAr: 'نظام لندن: الخط الرئيسي',
    moves: ['d4', 'd5', 'Bf4', 'Nf6', 'e3', 'e6', 'Nf3', 'Bd6'],
  },
  {
    nameEn: 'Colle System',
    nameAr: 'نظام كولي',
    moves: ['d4', 'd5', 'Nf3', 'Nf6', 'e3', 'e6', 'Bd3', 'c5'],
  },

  // Indian Defenses, Grunfeld, Dutch
  {
    nameEn: "King's Indian Defense: Classical",
    nameAr: 'الدفاع الهندي الملكي: الكلاسيكي',
    moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6'],
  },
  {
    nameEn: 'Nimzo-Indian Defense: Rubinstein',
    nameAr: 'دفاع نيمزو-إنديان: روبنشتاين',
    moves: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4', 'e3', 'O-O'],
  },
  {
    nameEn: "Queen's Indian Defense: Fianchetto",
    nameAr: 'الدفاع الهندي الوزيري: الفيانتشيتو',
    moves: ['d4', 'Nf6', 'c4', 'e6', 'Nf3', 'b6', 'g3', 'Bb7'],
  },
  {
    nameEn: 'Grunfeld Defense: Exchange Variation',
    nameAr: 'دفاع غرونفيلد: تفريعة التبادل',
    moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'd5', 'cxd5', 'Nxd5'],
  },
  {
    nameEn: 'Dutch Defense: Classical Variation',
    nameAr: 'الدفاع الهولندي: التفريعة الكلاسيكية',
    moves: ['d4', 'f5', 'c4', 'Nf6', 'g3', 'e6', 'Bg2', 'Be7'],
  },

  // Flank Openings
  {
    nameEn: 'English Opening: Symmetrical',
    nameAr: 'الافتتاح الإنجليزي: المتماثل',
    moves: ['c4', 'c5', 'Nc3', 'Nc6', 'g3', 'g6', 'Bg2', 'Bg7'],
  },
  {
    nameEn: 'English Opening: Reversed Sicilian',
    nameAr: 'الافتتاح الإنجليزي: الصقلي المعكوس',
    moves: ['c4', 'e5', 'Nc3', 'Nf6', 'Nf3', 'Nc6', 'g3', 'd5'],
  },
  {
    nameEn: 'Reti Opening: King-Side Fianchetto',
    nameAr: 'افتتاح ريتي: الخط الرئيسي',
    moves: ['Nf3', 'd5', 'c4', 'e6', 'g3', 'Nf6', 'Bg2', 'Be7'],
  },
]);

/**
 * Extract the transposition-invariant position key: FEN fields 1-3
 * (piece placement, active color, castling availability).
 * @param {string} fen
 * @returns {string}
 */
export function positionKey(fen) {
  if (typeof fen !== 'string') return '';
  const parts = fen.trim().split(/\s+/);
  if (parts.length < 3) return fen.trim();
  return `${parts[0]} ${parts[1]} ${parts[2]}`;
}

let cachedBook = null;

/**
 * Build the opening book lookup Map deterministically from PARENT_OPENINGS
 * and OPENING_LINES. Shared prefixes keep the canonical parent name; any
 * terminal-position conflict is resolved deterministically by keeping the
 * first entry in declaration order.
 * @returns {Map<string, { nameEn: string, nameAr: string, key: string }>}
 */
export function buildBookMap() {
  const map = new Map();

  // First seed canonical parent names at their exact terminal positions.
  for (const parent of PARENT_OPENINGS) {
    const chess = new Chess();
    for (const san of parent.moves) {
      const moved = chess.move(san);
      if (!moved) {
        throw new Error(`Invalid parent opening move "${san}" in "${parent.nameEn}"`);
      }
    }
    const key = positionKey(chess.fen());
    if (!map.has(key)) {
      map.set(key, { nameEn: parent.nameEn, nameAr: parent.nameAr, key });
    }
  }

  // Replay each full line and populate intermediate & terminal positions.
  // First-writer-wins guarantees parent trunks keep their canonical name and
  // terminal conflicts resolve deterministically.
  for (const line of OPENING_LINES) {
    const chess = new Chess();
    for (let i = 0; i < line.moves.length; i += 1) {
      const san = line.moves[i];
      const moved = chess.move(san);
      if (!moved) {
        throw new Error(`Invalid opening move "${san}" (ply ${i + 1}) in "${line.nameEn}"`);
      }
      const key = positionKey(chess.fen());
      if (!map.has(key)) {
        map.set(key, { nameEn: line.nameEn, nameAr: line.nameAr, key });
      }
    }
  }

  return map;
}

function getBookMap() {
  if (!cachedBook) {
    cachedBook = buildBookMap();
  }
  return cachedBook;
}

/**
 * Look up a position FEN in the offline opening book.
 * Recognizes transpositions via FEN fields 1-3.
 * @param {string} fen
 * @returns {{ nameEn: string, nameAr: string, key: string } | null}
 */
export function lookupBook(fen) {
  const key = positionKey(fen);
  if (!key) return null;
  const hit = getBookMap().get(key);
  return hit ? { nameEn: hit.nameEn, nameAr: hit.nameAr, key: hit.key } : null;
}

/**
 * True when the given FEN matches the standard chess starting position
 * (comparing piece placement, side to move, and castling rights).
 * @param {string} fen
 * @returns {boolean}
 */
export function isStandardStartFen(fen) {
  return positionKey(fen) === positionKey(STANDARD_START_FEN);
}

let cachedContinuations = null;

/**
 * Build a transposition-aware map from positionKey(fen) to weighted UCI
 * continuation candidates derived from all OPENING_LINES.
 * @returns {Map<string, Array<{ uci: string, weight: number }>>}
 */
export function buildContinuationsMap() {
  const countsByKey = new Map();

  for (const line of OPENING_LINES) {
    const chess = new Chess();
    for (let i = 0; i < line.moves.length; i += 1) {
      const key = positionKey(chess.fen());
      const san = line.moves[i];
      const moved = chess.move(san);
      if (!moved) {
        throw new Error(`Invalid opening move "${san}" (ply ${i + 1}) in "${line.nameEn}"`);
      }
      const uci = `${moved.from}${moved.to}${moved.promotion || ''}`;

      let moveCounts = countsByKey.get(key);
      if (!moveCounts) {
        moveCounts = new Map();
        countsByKey.set(key, moveCounts);
      }
      moveCounts.set(uci, (moveCounts.get(uci) || 0) + 1);
    }
  }

  const map = new Map();
  for (const [key, moveCounts] of countsByKey.entries()) {
    const entries = [];
    for (const [uci, weight] of moveCounts.entries()) {
      entries.push({ uci, weight });
    }
    entries.sort((a, b) => b.weight - a.weight || a.uci.localeCompare(b.uci));
    map.set(key, entries);
  }

  return map;
}

function getContinuationsMap() {
  if (!cachedContinuations) {
    cachedContinuations = buildContinuationsMap();
  }
  return cachedContinuations;
}

/**
 * Return weighted legal book continuations for a FEN position.
 * Transposition-aware via positionKey(fen) (FEN fields 1-3).
 * Returns an empty array when the position is not in any opening line prefix.
 *
 * @param {string} fen
 * @returns {Array<{ uci: string, weight: number }>}
 */
export function bookContinuations(fen) {
  const key = positionKey(fen);
  if (!key) return [];
  const entries = getContinuationsMap().get(key);
  if (!entries) return [];
  return entries.map((e) => ({ uci: e.uci, weight: e.weight }));
}

