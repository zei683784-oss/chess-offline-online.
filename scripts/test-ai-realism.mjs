import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { chooseBestMove, resolveLevelConfig } from '../src/engine/ai.js';
import { bookContinuations, lookupBook, positionKey } from '../src/engine/openingBook.js';
import { _debugSearchPosition } from '../src/engine/review.js';
import { TACTICS_PUZZLES } from '../src/data/tacticsPuzzles.js';

const MAT_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9 };

function createRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function materialBalanceForWhite(chess) {
  let diff = 0;
  for (const row of chess.board()) {
    for (const p of row) {
      if (!p || p.type === 'k') continue;
      const v = MAT_VALUE[p.type] || 0;
      diff += p.color === 'w' ? v : -v;
    }
  }
  return diff;
}

// 13 verified mate-in-1 positions (6 from tacticsPuzzles.js + 7 classics)
const MATE_IN_1_FENS = [
  ...TACTICS_PUZZLES.filter((p) => p.category === 'mate1').map((p) => ({ id: p.id, fen: p.fen })),
  { id: 'fools-mate', fen: 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2' },
  { id: 'kq-edge-mate', fen: 'k7/8/1K6/8/8/8/8/3Q4 w - - 0 1' },
  { id: 'back-rank-black-r', fen: '2r3k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1' },
  { id: 'q-b-f7-black', fen: 'rnb1k1nr/pppp1ppp/8/2b1p3/4P2q/3P4/PPP2PPP/RNBQKBNR b KQkq - 0 4' },
  { id: 'two-rooks-ladder', fen: '7k/1R6/8/8/8/8/R7/4K3 w - - 0 1' },
  { id: 'king-queen-g7', fen: '6k1/8/6K1/8/8/8/6Q1/8 w - - 0 1' },
  { id: 'arabian-mate', fen: '7k/R7/5N2/8/8/8/8/4K3 w - - 0 1' },
];

function testOpeningBookApi() {
  const t0 = Date.now();
  const startFen = new Chess().fen();
  const startCont = bookContinuations(startFen);
  assert.ok(startCont.length >= 4, `Expected >=4 start continuations, got ${startCont.length}`);
  const startMoves = new Chess().moves({ verbose: true });
  const legalUci = new Set(startMoves.map((m) => `${m.from}${m.to}${m.promotion || ''}`));
  for (const c of startCont) {
    assert.ok(legalUci.has(c.uci), `Book continuation ${c.uci} is not legal from startpos`);
    assert.ok(c.weight > 0, `Book continuation ${c.uci} must have positive weight`);
  }

  // Transposition test: 1.e4 e5 2.Nf3 Nc6 vs 1.Nc3 e5 2.e4 Nc6? Use Italian/Scotch/QGD transpo:
  // 1.d4 Nf6 2.c4 e6 3.Nc3 Bb4  === 1.c4 e6 2.Nc3 Nf6 3.d4 Bb4
  const c1 = new Chess();
  for (const s of ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4']) c1.move(s);
  const c2 = new Chess();
  for (const s of ['c4', 'e6', 'Nc3', 'Nf6', 'd4', 'Bb4']) c2.move(s);
  assert.equal(positionKey(c1.fen()), positionKey(c2.fen()));
  assert.deepEqual(bookContinuations(c1.fen()), bookContinuations(c2.fen()));
  assert.ok(bookContinuations(c1.fen()).length > 0, 'Expected Nimzo-Indian continuation');

  // Unknown position returns []
  const unknown = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
  assert.deepEqual(bookContinuations(unknown), []);

  console.log(`✓ Opening book API & transposition check passed (${Date.now() - t0}ms)`);
}

function testOpeningRealism() {
  const t0 = Date.now();
  const GAMES_PER_LEVEL = 40;
  console.log('\n--- Opening Realism (40 seeded games/level, first 6 plies in book) ---');

  for (let level = 1; level <= 5; level += 1) {
    let bookGames = 0;
    for (let g = 0; g < GAMES_PER_LEVEL; g += 1) {
      const rng = createRng(10_000 + level * 1000 + g);
      const chess = new Chess();
      let allInBook = true;

      for (let ply = 0; ply < 6; ply += 1) {
        const conts = bookContinuations(chess.fen());
        const allowedUci = new Set(conts.map((c) => c.uci));
        const res = chooseBestMove({
          fen: chess.fen(),
          history: chess.history(),
          level,
          rng,
        });
        assert.ok(res && res.move, `L${level} g${g} ply ${ply}: no move`);
        const uci = `${res.move.from}${res.move.to}${res.move.promotion || ''}`;
        if (!allowedUci.has(uci)) {
          allInBook = false;
        }
        chess.move(res.move);
        if (!lookupBook(chess.fen())) {
          allInBook = false;
        }
      }
      if (allInBook) bookGames += 1;
    }

    const rate = bookGames / GAMES_PER_LEVEL;
    const cfg = resolveLevelConfig(level);
    console.log(
      `  L${level} (${cfg.id.padEnd(12)}): ${bookGames}/${GAMES_PER_LEVEL} (${(rate * 100).toFixed(1)}%)`
    );
    assert.ok(rate >= 0.9, `L${level} opening book rate ${(rate * 100).toFixed(1)}% < 90%`);
  }
  console.log(`✓ Opening realism passed (${Date.now() - t0}ms)`);
}

function testPlausibility() {
  const t0 = Date.now();
  const GAMES = 40;
  let totalEdgePawns = 0;

  for (let g = 0; g < GAMES; g += 1) {
    const rng = createRng(20_000 + g);
    const chess = new Chess();
    let edgePawnsInFirst8 = 0;

    for (let ply = 0; ply < 8; ply += 1) {
      const res = chooseBestMove({
        fen: chess.fen(),
        history: chess.history(),
        level: 1,
        rng,
        timeLimitMs: 500,
        maxNodes: 6000,
      });
      assert.ok(res && res.move);
      const moved = chess.move(res.move);
      assert.ok(moved);
      if (moved.piece === 'p' && !moved.captured && (moved.from[0] === 'a' || moved.from[0] === 'h')) {
        edgePawnsInFirst8 += 1;
      }
    }
    totalEdgePawns += edgePawnsInFirst8;
  }

  const avg = totalEdgePawns / GAMES;
  console.log(
    `\n--- Plausibility (L1 edge-pawn pushes in first 8 plies, ${GAMES} games) ---\n  avg = ${avg.toFixed(2)} (required <= 1.00) (${Date.now() - t0}ms)`
  );
  assert.ok(avg <= 1.0, `L1 avg a/h pawn pushes in first 8 plies too high: ${avg.toFixed(2)}`);
}

function testMateIn1() {
  const t0 = Date.now();
  console.log(`\n--- Mate in 1 (${MATE_IN_1_FENS.length} verified positions) ---`);

  // Verify every fixture actually has a legal mate in 1
  for (const pos of MATE_IN_1_FENS) {
    const chess = new Chess(pos.fen);
    const hasMate = chess.moves({ verbose: true }).some((m) => {
      chess.move(m);
      const isMate = chess.isCheckmate();
      chess.undo();
      return isMate;
    });
    assert.ok(hasMate, `Fixture ${pos.id} does NOT actually have mate in 1: ${pos.fen}`);
  }

  for (let level = 1; level <= 5; level += 1) {
    const trialsPerPos = level === 1 ? 5 : 1;
    let found = 0;
    let total = 0;

    for (let i = 0; i < MATE_IN_1_FENS.length; i += 1) {
      const pos = MATE_IN_1_FENS[i];
      for (let t = 0; t < trialsPerPos; t += 1) {
        const rng = createRng(30_000 + level * 500 + i * 17 + t);
        const res = chooseBestMove({ fen: pos.fen, level, rng, useBook: false });
        assert.ok(res && res.move, `L${level} returned no move on ${pos.id}`);
        const chess = new Chess(pos.fen);
        chess.move(res.move);
        if (chess.isCheckmate()) found += 1;
        total += 1;
      }
    }

    const rate = found / total;
    const req = level === 1 ? 0.9 : 1.0;
    console.log(
      `  L${level}: ${found}/${total} (${(rate * 100).toFixed(1)}%, required >= ${(req * 100).toFixed(0)}%)`
    );
    assert.ok(rate >= req, `L${level} mate-in-1 rate ${(rate * 100).toFixed(1)}% < ${req * 100}%`);
  }
  console.log(`✓ Mate-in-1 check passed (${Date.now() - t0}ms)`);
}

function samplePositions(targetCount = 300) {
  const seen = new Set();
  const positions = [];
  let seed = 40_000;

  while (positions.length < targetCount) {
    const rng = createRng(seed++);
    const chess = new Chess();

    // Play 4..10 book plies first so positions start from realistic openings
    const targetBookPlies = 4 + Math.floor(rng() * 6);
    for (let p = 0; p < targetBookPlies; p += 1) {
      const conts = bookContinuations(chess.fen());
      if (conts.length === 0) break;
      const total = conts.reduce((s, c) => s + c.weight, 0);
      let r = rng() * total;
      let pick = conts[conts.length - 1];
      for (const c of conts) {
        r -= c.weight;
        if (r < 0) {
          pick = c;
          break;
        }
      }
      chess.move({ from: pick.uci.slice(0, 2), to: pick.uci.slice(2, 4), promotion: pick.uci[4] || undefined });
    }

    // Then continue seeded play up to 34 plies, collecting unique middlegame/endgame positions
    for (let ply = 0; ply < 28 && !chess.isGameOver() && positions.length < targetCount; ply += 1) {
      const key = positionKey(chess.fen());
      const legalCount = chess.moves().length;
      if (!seen.has(key) && legalCount >= 2 && chess.history().length >= 6) {
        // Avoid sampling positions with immediate forced mate to keep hang metric crisp
        const hasMate1 = chess.moves({ verbose: true }).some((m) => m.san && m.san.includes('#'));
        if (!hasMate1) {
          seen.add(key);
          positions.push({ fen: chess.fen(), history: chess.history() });
        }
      }

      // Advance with a fast L2 move (or occasional safe random move for variety)
      const res = chooseBestMove({
        fen: chess.fen(),
        history: chess.history(),
        level: ply % 3 === 0 ? 1 : 2,
        rng,
        timeLimitMs: 120,
        maxNodes: 2500,
        useBook: false,
      });
      if (!res || !res.move) break;
      chess.move(res.move);
    }
  }

  return positions;
}

function testNoFreeQueenRookHangs() {
  const t0 = Date.now();
  const SAMPLE_COUNT = 300;
  console.log(`\n--- No Free Queen/Rook Hangs (${SAMPLE_COUNT} positions, depth-3 check, >600cp drop) ---`);

  const positions = samplePositions(SAMPLE_COUNT);
  console.log(`  Sampled ${positions.length} unique positions in ${Date.now() - t0}ms`);

  // Precompute independent depth-3 best score & cache evaluated moves per position
  const bestCache = new Map();
  const moveCache = new Map();

  function getDrop(pos, chosenMove) {
    const mk = `${chosenMove.from}${chosenMove.to}${chosenMove.promotion || ''}`;
    let ref = bestCache.get(pos.fen);
    if (!ref) {
      ref = _debugSearchPosition(pos.fen, { depth: 3, quiescenceDepth: 2, nodeCap: 35_000 });
      bestCache.set(pos.fen, ref);
    }
    if (ref.bestMoveUci === mk) return 0;

    const cacheKey = `${pos.fen}|${mk}`;
    let afterForSide = moveCache.get(cacheKey);
    if (afterForSide === undefined) {
      const chess = new Chess(pos.fen);
      chess.move(chosenMove);
      if (chess.isCheckmate()) {
        afterForSide = 100_000;
      } else if (chess.isDraw()) {
        afterForSide = 0;
      } else {
        const opp = _debugSearchPosition(chess.fen(), { depth: 2, quiescenceDepth: 2, nodeCap: 20_000 });
        afterForSide = -opp.score;
      }
      moveCache.set(cacheKey, afterForSide);
    }
    return ref.score - afterForSide;
  }

  for (let level = 1; level <= 5; level += 1) {
    const lt0 = Date.now();
    const cfg = resolveLevelConfig(level);
    let violations = 0;
    const sampleExamples = [];

    for (let i = 0; i < positions.length; i += 1) {
      const pos = positions[i];
      const rng = createRng(50_000 + level * 1000 + i);
      const res = chooseBestMove({
        fen: pos.fen,
        history: pos.history,
        level,
        rng,
        useBook: false,
        // Bounded caps keep full 300x5 suite fast and deterministic across CPUs
        timeLimitMs: level <= 2 ? 400 : level === 3 ? 250 : level === 4 ? 350 : 450,
        maxNodes: level <= 2 ? 12_000 : level === 3 ? 16_000 : level === 4 ? 22_000 : 28_000,
      });
      assert.ok(res && res.move);
      const drop = getDrop(pos, res.move);
      if (drop > 600) {
        violations += 1;
        if (sampleExamples.length < 3) {
          sampleExamples.push(`${res.move.san} (-${Math.round(drop)}cp)`);
        }
      }
    }

    const rate = violations / positions.length;
    const maxAllowed = level >= 3 ? 0 : 0.01;
    console.log(
      `  L${level} (${cfg.id.padEnd(12)}): ${violations}/${positions.length} (${(rate * 100).toFixed(2)}%, max ${(maxAllowed * 100).toFixed(0)}%) [${Date.now() - lt0}ms]${
        sampleExamples.length ? ` e.g. ${sampleExamples.join(', ')}` : ''
      }`
    );
    assert.ok(
      rate <= maxAllowed,
      `L${level} hang rate ${(rate * 100).toFixed(2)}% exceeds ${(maxAllowed * 100).toFixed(0)}% (${violations}/${positions.length}): ${sampleExamples.join(', ')}`
    );
  }
  console.log(`✓ No free queen/rook hangs passed (${Date.now() - t0}ms)`);
}

function playMatch(lowLevel, highLevel, numGames = 6) {
  let highWins = 0;
  let lowWins = 0;
  let draws = 0;

  for (let g = 0; g < numGames; g += 1) {
    const highIsWhite = g % 2 === 0;
    const chess = new Chess();
    const rng = createRng(70_000 + lowLevel * 100 + highLevel * 10 + g);

    for (let ply = 0; ply < 80 && !chess.isGameOver(); ply += 1) {
      const turnIsHigh = (chess.turn() === 'w') === highIsWhite;
      const lvl = turnIsHigh ? highLevel : lowLevel;
      const res = chooseBestMove({
        fen: chess.fen(),
        history: chess.history(),
        level: lvl,
        rng,
        timeLimitMs: lvl <= 2 ? 250 : lvl === 3 ? 350 : lvl === 4 ? 500 : 700,
        maxNodes: lvl <= 2 ? 8_000 : lvl === 3 ? 16_000 : lvl === 4 ? 26_000 : 40_000,
      });
      if (!res || !res.move) break;
      chess.move(res.move);
    }

    if (chess.isCheckmate()) {
      const winnerIsWhite = chess.turn() === 'b';
      if (winnerIsWhite === highIsWhite) highWins += 1;
      else lowWins += 1;
    } else if (chess.isDraw()) {
      draws += 1;
    } else {
      const matDiffWhite = materialBalanceForWhite(chess);
      const matDiffHigh = highIsWhite ? matDiffWhite : -matDiffWhite;
      if (matDiffHigh >= 5) highWins += 1;
      else if (matDiffHigh <= -5) lowWins += 1;
      else draws += 1;
    }
  }

  const scorePct = ((highWins + 0.5 * draws) / numGames) * 100;
  return { highWins, lowWins, draws, numGames, scorePct };
}

function testStrengthOrdering() {
  const t0 = Date.now();
  const pairs = [
    [1, 3],
    [2, 4],
    [3, 5],
  ];
  console.log('\n--- Strength Ordering (6 games each, alternating colors, cap 80 plies) ---');

  for (const [low, high] of pairs) {
    const pt0 = Date.now();
    const res = playMatch(low, high, 6);
    console.log(
      `  L${high} vs L${low}: +${res.highWins} =${res.draws} -${res.lowWins} -> L${high} scored ${res.scorePct.toFixed(1)}% (req >= 66.0%) [${Date.now() - pt0}ms]`
    );
    assert.ok(
      res.scorePct >= 66,
      `L${high} scored ${res.scorePct.toFixed(1)}% vs L${low} (< 66%)`
    );
  }
  console.log(`✓ Strength ordering passed (${Date.now() - t0}ms)`);
}

function testConversionAvoidsDrawWhenWinning() {
  const t0 = Date.now();
  // Stalemate avoidance: K+Q vs K where Qg6 is stalemate
  const staleFen = '7k/8/5K2/8/8/8/6Q1/8 w - - 0 1';
  const res = chooseBestMove({ fen: staleFen, level: 5, useBook: false, rng: createRng(99) });
  assert.ok(res && res.move);
  const check = new Chess(staleFen);
  check.move(res.move);
  assert.ok(!check.isStalemate(), `Winning L5 played stalemate ${res.move.san}`);
  console.log(`\n✓ Conversion check: winning AI avoided stalemate (${res.move.san}) (${Date.now() - t0}ms)`);
}

async function main() {
  const start = Date.now();
  console.log('Running AI Realism & Calibration tests...');
  testOpeningBookApi();
  testOpeningRealism();
  testPlausibility();
  testMateIn1();
  testConversionAvoidsDrawWhenWinning();
  testNoFreeQueenRookHangs();
  testStrengthOrdering();
  console.log(`\nAll AI realism tests passed in ${((Date.now() - start) / 1000).toFixed(2)}s!`);
}

main().catch((err) => {
  console.error('AI realism test failed:', err);
  process.exit(1);
});
