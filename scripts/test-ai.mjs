import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import {
  chooseBestMove,
  LEVEL_CONFIG,
  resolveLevelConfig,
  pickRandomLegalMove,
} from '../src/engine/ai.js';

const TEST_POSITIONS = [
  // Openings
  { name: 'startpos', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' },
  { name: 'sicilian', fen: 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq c6 0 2' },
  { name: 'italian', fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3' },
  { name: 'queens-gambit', fen: 'rnbqkbnr/ppp1pppp/8/3p4/2PP4/8/PP2PPPP/RNBQKBNR b KQkq c3 0 2' },
  { name: 'french', fen: 'rnbqkbnr/pppp1ppp/4p3/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2' },

  // Castling available (both sides)
  { name: 'castle-white', fen: 'r3k2r/pppq1ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPPQ1PPP/R3K2R w KQkq - 6 8' },
  { name: 'castle-black', fen: 'r3k2r/pppq1ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPPQ1PPP/R3K2R b KQkq - 6 8' },

  // En passant available
  { name: 'en-passant-white', fen: 'rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3' },
  { name: 'en-passant-black', fen: 'rnbqkbnr/pppp1ppp/8/8/3PpP2/8/PPP1P1PP/RNBQKBNR b KQkq f3 0 3' },

  // Middlegame tactical
  { name: 'middlegame-1', fen: 'r2q1rk1/ppp2ppp/2n1bn2/3pp3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 0 8' },
  { name: 'middlegame-2', fen: 'r1bq1rk1/pp2bppp/2n1pn2/3p4/3P4/2NBPN2/PP3PPP/R1BQ1RK1 b - - 2 8' },
  { name: 'middlegame-3', fen: '2r2rk1/1p1qbppp/p2ppn2/4n3/4P3/1NN1B3/PPP1BPPP/2RQ1RK1 w - - 0 13' },
  { name: 'middlegame-fork', fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p1N1/2B1P3/8/PPPP1PPP/RNBQK2R b KQkq - 5 4' },

  // Promotion positions
  { name: 'promotion-white', fen: '3qk3/4P3/8/8/8/8/8/4K3 w - - 0 1' },
  { name: 'promotion-black', fen: '4k3/8/8/8/8/8/4p3/3QK3 b - - 0 1' },
  { name: 'promotion-capture', fen: '3r4/4P3/8/8/8/8/7k/4K3 w - - 0 1' },

  // In-check positions
  { name: 'in-check-white', fen: '4k3/8/8/8/8/8/4r3/4K3 w - - 0 1' },
  { name: 'in-check-black', fen: '4k3/4Q3/8/8/8/8/8/4K3 b - - 0 1' },

  // Only one legal move
  { name: 'single-legal-move', fen: '7k/5R2/6K1/8/8/8/8/8 b - - 0 1' },
  { name: 'single-legal-king', fen: 'k7/R7/1K6/8/8/8/8/8 b - - 0 1' },

  // Endgames
  { name: 'endgame-kp', fen: '8/8/4k3/8/4P3/4K3/8/8 w - - 0 1' },
  { name: 'endgame-rook', fen: '8/5pk1/6p1/8/8/6P1/5PK1/3R4 w - - 0 1' },
  { name: 'endgame-queen', fen: '8/3k4/8/8/4Q3/8/5K2/8 w - - 0 1' },
  { name: 'endgame-minor', fen: '8/2k5/8/3b4/8/3N4/2K5/8 w - - 0 1' },
];

// Position with zero legal moves (checkmate & stalemate)
const NO_LEGAL_MOVES = [
  { name: 'checkmate', fen: '7k/6Q1/5K2/8/8/8/8/8 b - - 0 1' },
  { name: 'stalemate', fen: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1' },
];

async function runTests() {
  const levels = Object.keys(LEVEL_CONFIG).map(Number).sort((a, b) => a - b);
  assert.deepEqual(levels, [1, 2, 3, 4, 5], 'Expected LEVEL_CONFIG to define levels 1..5');
  for (const level of levels) {
    const cfg = LEVEL_CONFIG[level];
    assert.ok(cfg.timeLimitMs > 0 && cfg.maxNodes > 0 && cfg.maxDepth >= 1, `Invalid config for L${level}`);
  }
  console.log(`Testing AI across ${TEST_POSITIONS.length} positions × ${levels.length} levels...\n`);

  // Verify zero-legal-moves positions return null safely
  for (const pos of NO_LEGAL_MOVES) {
    const res = chooseBestMove({ fen: pos.fen, level: 4 });
    assert.equal(res, null, `Expected null for ${pos.name}`);
  }
  console.log('✓ Positions with zero legal moves safely return null');

  for (const level of levels) {
    const cfg = resolveLevelConfig(level);
    let maxMs = 0;
    let totalMs = 0;
    const maxAllowedMs = cfg.timeLimitMs + 400; // scheduling + mate-safety guard tolerance

    for (const pos of TEST_POSITIONS) {
      const t0 = Date.now();
      const result = chooseBestMove({
        fen: pos.fen,
        level,
        timeLimitMs: cfg.timeLimitMs,
        maxNodes: cfg.maxNodes,
      });
      const wallMs = Date.now() - t0;

      assert.ok(result && result.move, `Level ${level} returned no move for ${pos.name}`);
      const chess = new Chess(pos.fen);
      const applied = chess.move(result.move);
      assert.ok(applied, `Level ${level} returned ILLEGAL move ${JSON.stringify(result.move)} for ${pos.name}`);
      assert.ok(
        wallMs <= maxAllowedMs,
        `Level ${level} (${cfg.id}) exceeded time cap on ${pos.name}: ${wallMs}ms > ${maxAllowedMs}ms`
      );

      if (wallMs > maxMs) maxMs = wallMs;
      totalMs += wallMs;
    }

    const avgMs = Math.round(totalMs / TEST_POSITIONS.length);
    console.log(
      `✓ Level ${level} (${cfg.id.padEnd(12)}): avg=${String(avgMs).padStart(4)}ms  max=${String(maxMs).padStart(4)}ms  cap=${cfg.timeLimitMs}ms  nodeCap=${cfg.maxNodes}`
    );
  }

  // Play 5 full AI-vs-random games to completion without errors (using production caps)
  console.log('\nPlaying 5 full AI-vs-random games to completion...');
  for (let g = 1; g <= 5; g += 1) {
    const chess = new Chess();
    const aiColor = g % 2 === 1 ? 'w' : 'b';
    const aiLevel = ((g - 1) % 3) + 1; // Levels 1-3 for quick full games
    const aiCfg = resolveLevelConfig(aiLevel);
    let plies = 0;
    const maxPlies = 300;

    while (!chess.isGameOver() && plies < maxPlies) {
      let chosen;
      if (chess.turn() === aiColor) {
        const res = chooseBestMove({
          fen: chess.fen(),
          history: chess.history(),
          level: aiLevel,
          timeLimitMs: aiCfg.timeLimitMs,
          maxNodes: aiCfg.maxNodes,
        });
        assert.ok(res && res.move, `Game ${g}: AI returned null before game over`);
        chosen = res.move;
      } else {
        chosen = pickRandomLegalMove(chess.fen());
        assert.ok(chosen, `Game ${g}: Random pick returned null before game over`);
      }
      const applied = chess.move(chosen);
      assert.ok(applied, `Game ${g}: Failed to apply move ${JSON.stringify(chosen)}`);
      plies += 1;
    }

    const outcome = chess.isCheckmate()
      ? 'checkmate'
      : chess.isStalemate()
        ? 'stalemate'
        : chess.isDraw()
          ? 'draw'
          : 'ply-cap';
    console.log(`✓ Game ${g} (AI=${aiColor}, L${aiLevel}): finished in ${plies} plies (${outcome})`);
  }

  console.log('\nAll AI engine tests passed!');
}

runTests().catch((err) => {
  console.error('AI test failed:', err);
  process.exit(1);
});
