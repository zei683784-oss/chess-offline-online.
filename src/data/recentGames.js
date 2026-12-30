/**
 * Persistent Recent Games store (last 10 completed AI / Wireless LAN matches).
 * Stores compact UCI move lists + initial FEN only; SAN is derived on demand.
 * Evicting a game automatically removes its cached quick & deep review entries.
 *
 * Intentionally does NOT import src/engine/review.js so the initial app bundle
 * stays small (scripts/test-review.mjs asserts key format parity with reviewCacheKey).
 */

import { secureStorage } from '../security/crypto.js';

export const RECENT_GAMES_KEY = 'recentGames';
export const MAX_RECENT_GAMES = 10;
export const REVIEW_CACHE_VERSION = 2;

const STANDARD_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/**
 * Matches reviewCacheKey(gameId, mode) in src/engine/review.js exactly.
 * @param {string} gameId
 * @param {'quick' | 'deep'} [mode='quick']
 * @returns {string}
 */
export function buildReviewCacheKey(gameId, mode = 'quick') {
  const norm = mode === 'deep' ? 'deep' : 'quick';
  return `review:v${REVIEW_CACHE_VERSION}:${norm}:${String(gameId ?? '')}`;
}

export function clearReviewCachesForGame(gameId) {
  if (!gameId) return;
  secureStorage.remove(buildReviewCacheKey(gameId, 'quick'));
  secureStorage.remove(buildReviewCacheKey(gameId, 'deep'));
}

function generateGameId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID().slice(0, 12);
  }
  return `g-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Return stored recent games, newest first.
 * @returns {Array<object>}
 */
export function getRecentGames() {
  const list = secureStorage.get(RECENT_GAMES_KEY, []);
  if (!Array.isArray(list)) return [];
  return list.filter((g) => g && typeof g === 'object' && typeof g.id === 'string' && Array.isArray(g.movesUci));
}

/**
 * Look up a single recorded game by its id.
 * @param {string} id
 * @returns {object | null}
 */
export function getRecentGameById(id) {
  if (!id || typeof id !== 'string') return null;
  return getRecentGames().find((g) => g.id === id) || null;
}

/**
 * Extract UCI move strings from a chess.js instance.
 * @param {import('chess.js').Chess} chess
 * @returns {string[]}
 */
export function extractMovesUci(chess) {
  return chess.history({ verbose: true }).map((m) => `${m.from}${m.to}${m.promotion || ''}`);
}

/**
 * Record a finished AI or Wireless LAN match.
 * Evicts anything beyond MAX_RECENT_GAMES along with its quick & deep review caches.
 *
 * @param {object} entry
 * @param {'ai' | 'lan'} entry.mode
 * @param {string | null} [entry.level]
 * @param {'w' | 'b'} entry.playerSide
 * @param {'win' | 'loss' | 'draw'} entry.result
 * @param {string} entry.resultReason
 * @param {string} [entry.initialFen]
 * @param {string[]} entry.movesUci
 * @param {number} [entry.date]
 * @returns {object} The saved record including its generated `id`
 */
export function recordFinishedGame(entry) {
  const record = {
    id: entry.id || generateGameId(),
    date: typeof entry.date === 'number' ? entry.date : Date.now(),
    mode: entry.mode === 'lan' ? 'lan' : 'ai',
    level: entry.level ?? null,
    playerSide: entry.playerSide === 'b' ? 'b' : 'w',
    result: entry.result === 'win' || entry.result === 'loss' ? entry.result : 'draw',
    resultReason: String(entry.resultReason || 'other'),
    initialFen: entry.initialFen || STANDARD_START_FEN,
    movesUci: Array.isArray(entry.movesUci) ? entry.movesUci.slice() : [],
  };

  const existing = getRecentGames().filter((g) => g.id !== record.id);
  const next = [record, ...existing];

  if (next.length > MAX_RECENT_GAMES) {
    const evicted = next.splice(MAX_RECENT_GAMES);
    for (const old of evicted) {
      clearReviewCachesForGame(old.id);
    }
  }

  secureStorage.set(RECENT_GAMES_KEY, next);
  void secureStorage.flush();
  return record;
}

/**
 * Remove all cached review analyses associated with stored recent games.
 * (secureStorage.clear() wipes everything on reset, so this is mainly for targeted cleanup.)
 */
export function removeAllRecentGames() {
  const list = getRecentGames();
  for (const g of list) {
    clearReviewCachesForGame(g.id);
  }
  secureStorage.remove(RECENT_GAMES_KEY);
  void secureStorage.flush();
}
