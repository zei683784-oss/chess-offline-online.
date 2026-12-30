/**
 * Thin Web Worker wrapper around the pure chess AI engine and Post-Game Review engine.
 *
 * Existing AI messages (UNCHANGED):
 *   Receives: { id, fen, history, level }
 *   Replies:  { id, move, score, depth, elapsedMs } (or { id, move: null, error })
 *
 * Added Post-Game Review messages:
 *   Receives: { type: 'analyzeGame', id, movesUci, initialFen, mode }
 *             { type: 'cancelAnalysis', id }
 *   Replies:  { id, type: 'reviewProgress', current, total }
 *             { id, type: 'reviewComplete', result }
 *             { id, type: 'reviewCancelled' }
 *             { id, type: 'reviewError', message }
 *
 * Review runs in its own separate Worker instance in step B, never the live game's worker.
 */

import { chooseBestMove } from './ai.js';
import { analyzeGame } from './review.js';

/**
 * Create a message handler bound to a postMessage callback.
 * Exported so Node.js tests can exercise the exact worker handler directly.
 *
 * @param {(message: object) => void} postMessageFn
 * @returns {(event: { data: object }) => void}
 */
export function createWorkerHandler(postMessageFn) {
  const cancelledIds = new Set();

  return function handleWorkerMessage(event) {
    const data = event?.data;
    if (!data || typeof data !== 'object') return;

    if (data.type === 'cancelAnalysis') {
      if (data.id !== undefined) {
        cancelledIds.add(data.id);
      }
      return;
    }

    if (data.type === 'analyzeGame') {
      const { id, movesUci = [], initialFen, mode = 'quick' } = data;
      cancelledIds.delete(id);

      analyzeGame({
        initialFen,
        movesUci,
        mode,
        onProgress: (current, total) => {
          postMessageFn({ id, type: 'reviewProgress', current, total });
        },
        isCancelled: () => cancelledIds.has(id),
      })
        .then((result) => {
          if (cancelledIds.has(id) || result === null) {
            cancelledIds.delete(id);
            postMessageFn({ id, type: 'reviewCancelled' });
            return;
          }
          postMessageFn({ id, type: 'reviewComplete', result });
        })
        .catch((err) => {
          cancelledIds.delete(id);
          postMessageFn({
            id,
            type: 'reviewError',
            message: err instanceof Error ? err.message : String(err),
          });
        });
      return;
    }

    // Existing live-AI message handling (unchanged)
    const { id, fen, history = null, level = 'casual' } = data;
    try {
      const result = chooseBestMove({ fen, history, level });
      postMessageFn({
        id,
        move: result ? result.move : null,
        score: result ? result.score : 0,
        depth: result ? result.depth : 0,
        elapsedMs: result ? result.elapsedMs : 0,
      });
    } catch (err) {
      postMessageFn({
        id,
        move: null,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  };
}

if (typeof globalThis.addEventListener === 'function' && typeof globalThis.postMessage === 'function') {
  globalThis.addEventListener(
    'message',
    createWorkerHandler((msg) => globalThis.postMessage(msg))
  );
}
