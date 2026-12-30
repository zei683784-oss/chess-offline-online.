/**
 * Compatibility barrel re-exporting separated Learn & Tactics catalogs.
 * Prefer importing directly from ./learnLessons.js or ./tacticsPuzzles.js.
 */
export { LEARN_SECTIONS as TIERS, LEARN_LESSONS as LESSONS, getLessonsBySection as getLessonsByTier, getLearnLessonById as getLessonById } from './learnLessons.js';
export { TACTICS_CATEGORIES, TACTICS_PUZZLES as TACTICS, getPuzzlesByCategory, getPuzzleById } from './tacticsPuzzles.js';
