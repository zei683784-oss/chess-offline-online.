/**
 * Thin Web Worker wrapper around the pure chess AI engine.
 * Receives: { id, fen, history, level }
 * Replies:  { id, move, score, depth, elapsedMs }
 */

import { chooseBestMove } from './ai.js';

globalThis.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  const { id, fen, history = null, level = 'casual' } = data;
  try {
    const result = chooseBestMove({ fen, history, level });
    globalThis.postMessage({
      id,
      move: result ? result.move : null,
      score: result ? result.score : 0,
      depth: result ? result.depth : 0,
      elapsedMs: result ? result.elapsedMs : 0,
    });
  } catch (err) {
    globalThis.postMessage({
      id,
      move: null,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});
