import assert from 'node:assert/strict';
import os from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { Chess } from 'chess.js';
import {
  chooseBestMove,
  isMateScore,
  LEVEL_CONFIG,
  MATE_SCORE,
  MATE_THRESHOLD,
  resolveLevelConfig,
} from '../src/engine/ai.js';
import { bookContinuations, lookupBook, positionKey } from '../src/engine/openingBook.js';
import { _debugSearchPosition } from '../src/engine/review.js';
import { TACTICS_PUZZLES } from '../src/data/tacticsPuzzles.js';

const MAT_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const LEVELS = Object.keys(LEVEL_CONFIG).map(Number).sort((a, b) => a - b);
const HANG_SAMPLE_COUNT = 300;
const HANG_DROP_THRESHOLD_CP = 600;
const STRENGTH_GAMES_PER_PAIR = 8;
const STRENGTH_PLY_CAP = 80;
const STRENGTH_MATERIAL_WIN = 5;
const REF_NODE_CAP = 60_000;
const OPP_NODE_CAP = 35_000;
const WORKER_COUNT = Math.max(1, Math.min(4, os.cpus().length || 1));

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

function hasMateIn1Fast(chess) {
  const moves = chess._moves({ legal: true });
  for (let i = 0; i < moves.length; i += 1) {
    chess._makeMove(moves[i]);
    const isMate = chess.inCheck() && chess._moves({ legal: true }).length === 0;
    chess._undoMove();
    if (isMate) return true;
  }
  return false;
}

function hasForcedMateIn2Fast(chess) {
  if (hasMateIn1Fast(chess)) return true;
  const oppMoves = chess._moves({ legal: true });
  for (let i = 0; i < oppMoves.length; i += 1) {
    chess._makeMove(oppMoves[i]);
    const defMoves = chess._moves({ legal: true });
    if (defMoves.length === 0) {
      const isMate = chess.inCheck();
      chess._undoMove();
      if (isMate) return true;
      continue;
    }
    let allMated = true;
    for (let j = 0; j < defMoves.length; j += 1) {
      chess._makeMove(defMoves[j]);
      const oppHasM1 = hasMateIn1Fast(chess);
      chess._undoMove();
      if (!oppHasM1) {
        allMated = false;
        break;
      }
    }
    chess._undoMove();
    if (allMated) return true;
  }
  return false;
}

function moveMateThreat(fen, move, checkMate2) {
  const chess = new Chess(fen);
  const applied = chess.move(move);
  if (!applied) return -1;
  if (chess.isCheckmate() || chess.isDraw()) return 0;
  if (hasMateIn1Fast(chess)) return 1;
  if (checkMate2 && hasForcedMateIn2Fast(chess)) return 2;
  return 0;
}

function positionMateStats(fen, checkMate2) {
  const chess = new Chess(fen);
  const moves = chess._moves({ legal: true });
  let m1 = 0;
  let m2 = 0;
  let safe = 0;
  for (let i = 0; i < moves.length; i += 1) {
    chess._makeMove(moves[i]);
    const rc = chess._moves({ legal: true }).length;
    if (rc === 0) {
      safe += 1;
    } else if (hasMateIn1Fast(chess)) {
      m1 += 1;
    } else if (checkMate2 && hasForcedMateIn2Fast(chess)) {
      m2 += 1;
    } else {
      safe += 1;
    }
    chess._undoMove();
  }
  return { total: moves.length, m1, m2, safe };
}

/**
 * Compare a candidate move's post-reply score against the independent depth-3 reference score
 * without treating mate scores as giant centipawn numbers.
 */
function compareWithReference(refScore, afterForSide, { checkMate2 = false } = {}) {
  const refIsMate = isMateScore(refScore);
  const afterIsMate = isMateScore(afterForSide);

  if (refIsMate && afterIsMate) {
    if (refScore > 0 && afterForSide > 0) {
      return { violation: false, dropCp: 0, reason: null, missedMate: false };
    }
    if (refScore > 0 && afterForSide < 0) {
      return { violation: true, dropCp: 0, reason: 'flipped winning mate to forced loss', missedMate: false };
    }
    if (refScore < 0 && afterForSide > 0) {
      return { violation: false, dropCp: 0, reason: null, missedMate: false };
    }
    // Both losing mates: flag if AI chose a strictly faster mate-in-1 (or mate-in-2 for L3-L5)
    const refAllowM1 = refScore <= -MATE_SCORE + 2;
    const afterAllowM1 = afterForSide <= -MATE_SCORE + 2;
    if (afterAllowM1 && !refAllowM1) {
      return { violation: true, dropCp: 0, reason: 'allowed faster mate-in-1', missedMate: false };
    }
    if (checkMate2) {
      const refAllowM2 = refScore <= -MATE_SCORE + 4;
      const afterAllowM2 = afterForSide <= -MATE_SCORE + 4;
      if (afterAllowM2 && !refAllowM2) {
        return { violation: true, dropCp: 0, reason: 'allowed faster mate-in-2', missedMate: false };
      }
    }
    return { violation: false, dropCp: 0, reason: null, missedMate: false };
  }

  if (!refIsMate && afterIsMate) {
    if (afterForSide < 0) {
      return { violation: true, dropCp: 0, reason: 'allowed forced mate', missedMate: false };
    }
    return { violation: false, dropCp: 0, reason: null, missedMate: false };
  }

  if (refIsMate && !afterIsMate) {
    if (refScore < 0) {
      return { violation: false, dropCp: 0, reason: null, missedMate: false };
    }
    // Reference found a forced win; missing it while staying clearly winning is not a queen hang.
    if (afterForSide < -100) {
      return {
        violation: true,
        dropCp: 0,
        reason: `missed forced mate into losing eval (${Math.round(afterForSide)}cp)`,
        missedMate: true,
      };
    }
    return { violation: false, dropCp: 0, reason: null, missedMate: true };
  }

  const dropCp = refScore - afterForSide;
  return {
    violation: dropCp > HANG_DROP_THRESHOLD_CP,
    dropCp,
    reason: dropCp > HANG_DROP_THRESHOLD_CP ? `-${Math.round(dropCp)}cp` : null,
    missedMate: false,
  };
}

function playSingleStrengthGame({ lowLevel, highLevel, gameIndex }) {
  const highIsWhite = gameIndex % 2 === 0;
  const chess = new Chess();
  const rng = createRng(70_000 + lowLevel * 100 + highLevel * 10 + gameIndex);
  const lowCfg = resolveLevelConfig(lowLevel);
  const highCfg = resolveLevelConfig(highLevel);

  for (let ply = 0; ply < STRENGTH_PLY_CAP && !chess.isGameOver(); ply += 1) {
    const turnIsHigh = (chess.turn() === 'w') === highIsWhite;
    const cfg = turnIsHigh ? highCfg : lowCfg;
    const res = chooseBestMove({
      fen: chess.fen(),
      history: chess.history(),
      level: cfg.level,
      rng,
      timeLimitMs: cfg.timeLimitMs,
      maxNodes: cfg.maxNodes,
    });
    if (!res || !res.move) break;
    chess.move(res.move);
  }

  if (chess.isCheckmate()) {
    const winnerIsWhite = chess.turn() === 'b';
    return winnerIsWhite === highIsWhite ? 'high' : 'low';
  }
  if (chess.isDraw()) return 'draw';

  const matDiffWhite = materialBalanceForWhite(chess);
  const matDiffHigh = highIsWhite ? matDiffWhite : -matDiffWhite;
  if (matDiffHigh >= STRENGTH_MATERIAL_WIN) return 'high';
  if (matDiffHigh <= -STRENGTH_MATERIAL_WIN) return 'low';
  return 'draw';
}

function evaluateHangSlice({ level, positions, refMap }) {
  const t0 = Date.now();
  const cfg = resolveLevelConfig(level);
  const checkMate2 = level >= 3;
  const moveCache = new Map();
  const posStatsCache = new Map();
  let violations = 0;
  let mateViolations = 0;
  let missedMates = 0;
  let maxMs = 0;
  const sampleExamples = [];

  for (let i = 0; i < positions.length; i += 1) {
    const pos = positions[i];
    const seed = 50_000 + level * 1000 + i;
    const rng = createRng(seed);
    const res = chooseBestMove({
      fen: pos.fen,
      history: pos.history,
      level,
      rng,
      useBook: false,
      timeLimitMs: cfg.timeLimitMs,
      maxNodes: cfg.maxNodes,
    });
    if (!res || !res.move) {
      violations += 1;
      if (sampleExamples.length < 3) sampleExamples.push(`i=${i}: no move returned`);
      continue;
    }
    if (res.elapsedMs > maxMs) maxMs = res.elapsedMs;

    const mk = `${res.move.from}${res.move.to}${res.move.promotion || ''}`;
    const ref = refMap[pos.fen];

    // Check exact mate-in-1 (all levels) / mate-in-2 (L3-L5) invariant first
    const threat = moveMateThreat(pos.fen, res.move, checkMate2);
    if (threat > 0) {
      let pStats = posStatsCache.get(pos.fen);
      if (!pStats) {
        pStats = positionMateStats(pos.fen, checkMate2);
        posStatsCache.set(pos.fen, pStats);
      }
      const avoidable = threat === 1 ? pStats.m2 + pStats.safe > 0 : pStats.safe > 0;
      if (avoidable) {
        violations += 1;
        mateViolations += 1;
        if (sampleExamples.length < 5) {
          sampleExamples.push(`i=${i} ${res.move.san} (allowed mate-in-${threat})`);
        }
        continue;
      }
    }

    if (ref.bestMoveUci === mk) continue;

    const cacheKey = `${pos.fen}|${mk}`;
    let afterForSide = moveCache.get(cacheKey);
    if (afterForSide === undefined) {
      const chess = new Chess(pos.fen);
      chess.move(res.move);
      if (chess.isCheckmate()) {
        afterForSide = MATE_SCORE - 1;
      } else if (chess.isDraw()) {
        afterForSide = 0;
      } else {
        const opp = _debugSearchPosition(chess.fen(), {
          depth: 2,
          quiescenceDepth: 2,
          nodeCap: OPP_NODE_CAP,
        });
        afterForSide = -opp.score;
      }
      moveCache.set(cacheKey, afterForSide);
    }

    const cmp = compareWithReference(ref.score, afterForSide, { checkMate2 });
    if (cmp.missedMate) missedMates += 1;
    if (cmp.violation) {
      violations += 1;
      if (sampleExamples.length < 5) {
        sampleExamples.push(`i=${i} ${res.move.san} (${cmp.reason})`);
      }
    }
  }

  return {
    level,
    id: cfg.id,
    violations,
    mateViolations,
    missedMates,
    total: positions.length,
    elapsedMs: Date.now() - t0,
    maxMoveMs: maxMs,
    sampleExamples,
  };
}

// ---------- Worker thread entrypoint ----------
if (!isMainThread) {
  const { task } = workerData;
  if (task === 'refs') {
    const out = {};
    for (const fen of workerData.fens) {
      out[fen] = _debugSearchPosition(fen, {
        depth: 3,
        quiescenceDepth: 2,
        nodeCap: REF_NODE_CAP,
      });
    }
    parentPort.postMessage(out);
  } else if (task === 'hang') {
    const result = evaluateHangSlice(workerData);
    parentPort.postMessage(result);
  } else if (task === 'games') {
    const outcomes = [];
    for (const g of workerData.games) {
      outcomes.push({ ...g, outcome: playSingleStrengthGame(g) });
    }
    parentPort.postMessage(outcomes);
  }
  process.exit(0);
}

// ---------- Main thread helpers ----------
function runWorker(data) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: data });
    worker.once('message', resolve);
    worker.once('error', reject);
    worker.once('exit', (code) => {
      if (code !== 0) reject(new Error(`Worker (${data.task}) exited with code ${code}`));
    });
  });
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

// 14 verified mate-safety threat positions (8 mate-in-1 threats + 6 mate-in-2 threats)
const MATE_SAFETY_FIXTURES = [
  // Mate-in-1 threats (ALL levels L1-L5 must avoid)
  { id: 'm1-qxf3-repro', type: 'm1', fen: 'r2k3r/p1p1nBpp/2p5/2b1q3/3P4/5b2/PPP2PPP/RNBQ2K1 w - - 0 12' },
  { id: 'm1-scholars-black', type: 'm1', fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3' },
  { id: 'm1-fools-setup-w', type: 'm1', fen: 'rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2' },
  { id: 'm1-backrank-w2', type: 'm1', fen: '4r1k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1' },
  { id: 'm1-backrank-b2', type: 'm1', fen: '3r2k1/5ppp/8/8/8/8/5PPP/4R1K1 b - - 0 1' },
  { id: 'm1-qh7-def-b', type: 'm1', fen: 'r1bq1rk1/ppp2ppp/2n2n2/3pp2Q/3P4/3BP3/PPP2PPP/RNB1K2R b KQ - 0 8' },
  { id: 'm1-f7-def-b', type: 'm1', fen: 'rnbqk1nr/pppp1ppp/8/2b1p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR b KQkq - 3 3' },
  { id: 'm1-rooks-def-w', type: 'm1', fen: '3r2k1/5ppp/8/8/8/2Q5/5PPP/6K1 w - - 0 1' },
  // Mate-in-2 threats (L3-L5 must avoid)
  { id: 'm2-backrank-q-w', type: 'm2', fen: '1r2r1k1/5ppp/8/8/8/8/2Q2PPP/6K1 w - - 0 1' },
  { id: 'm2-corridor-b', type: 'm2', fen: '6k1/5ppp/8/8/8/8/2q2PPP/R2R2K1 b - - 0 1' },
  { id: 'm2-k-on-g8-w', type: 'm2', fen: '7k/6r1/7q/8/8/8/5PPP/4R1K1 w - - 0 1' },
  { id: 'm2-q-check-b', type: 'm2', fen: '5rk1/5ppp/8/8/8/2B2Q2/5PPP/6K1 b - - 0 1' },
  { id: 'm2-king-box-b', type: 'm2', fen: '6k1/5pp1/7p/8/8/6Q1/5PPP/4R1K1 b - - 0 1' },
  { id: 'm2-k-corner-w', type: 'm2', fen: '5k2/6q1/8/8/8/8/5rPP/6K1 w - - 0 1' },
];

const summary = [];
function recordResult({ section, passed, metric, threshold, elapsedMs, detail = '' }) {
  summary.push({ section, passed, metric, threshold, elapsedMs, detail });
  const icon = passed ? '✓' : '✗';
  console.log(`  ${icon} ${section.padEnd(28)} ${metric.padEnd(22)} (req ${threshold}) [${elapsedMs}ms]${detail ? ` — ${detail}` : ''}`);
}

function testOpeningBookApi() {
  const t0 = Date.now();
  try {
    const startFen = new Chess().fen();
    const startCont = bookContinuations(startFen);
    assert.ok(startCont.length >= 4, `Expected >=4 start continuations, got ${startCont.length}`);
    const startMoves = new Chess().moves({ verbose: true });
    const legalUci = new Set(startMoves.map((m) => `${m.from}${m.to}${m.promotion || ''}`));
    for (const c of startCont) {
      assert.ok(legalUci.has(c.uci), `Book continuation ${c.uci} is not legal from startpos`);
      assert.ok(c.weight > 0, `Book continuation ${c.uci} must have positive weight`);
    }

    const c1 = new Chess();
    for (const s of ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4']) c1.move(s);
    const c2 = new Chess();
    for (const s of ['c4', 'e6', 'Nc3', 'Nf6', 'd4', 'Bb4']) c2.move(s);
    assert.equal(positionKey(c1.fen()), positionKey(c2.fen()));
    assert.deepEqual(bookContinuations(c1.fen()), bookContinuations(c2.fen()));
    assert.ok(bookContinuations(c1.fen()).length > 0, 'Expected Nimzo-Indian continuation');

    const unknown = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
    assert.deepEqual(bookContinuations(unknown), []);

    recordResult({
      section: 'Opening book API',
      passed: true,
      metric: `${startCont.length} start lines`,
      threshold: '>= 4 + transpo',
      elapsedMs: Date.now() - t0,
    });
  } catch (err) {
    recordResult({
      section: 'Opening book API',
      passed: false,
      metric: 'ERROR',
      threshold: '>= 4 + transpo',
      elapsedMs: Date.now() - t0,
      detail: err.message,
    });
  }
}

function testOpeningRealism() {
  console.log('\n--- Opening Realism (40 seeded games/level, first 6 plies in book) ---');
  const GAMES_PER_LEVEL = 40;

  for (const level of LEVELS) {
    const t0 = Date.now();
    const cfg = resolveLevelConfig(level);
    let bookGames = 0;
    let error = '';

    try {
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
            timeLimitMs: cfg.timeLimitMs,
            maxNodes: cfg.maxNodes,
          });
          assert.ok(res && res.move, `L${level} g${g} ply ${ply}: no move`);
          const uci = `${res.move.from}${res.move.to}${res.move.promotion || ''}`;
          if (!allowedUci.has(uci)) allInBook = false;
          chess.move(res.move);
          if (!lookupBook(chess.fen())) allInBook = false;
        }
        if (allInBook) bookGames += 1;
      }
    } catch (err) {
      error = err.message;
    }

    const rate = bookGames / GAMES_PER_LEVEL;
    recordResult({
      section: `Opening realism L${level}`,
      passed: !error && rate >= 0.9,
      metric: `${bookGames}/${GAMES_PER_LEVEL} (${(rate * 100).toFixed(1)}%)`,
      threshold: '>= 90%',
      elapsedMs: Date.now() - t0,
      detail: error,
    });
  }
}

function testPlausibility() {
  const t0 = Date.now();
  const GAMES = 40;
  const cfg = resolveLevelConfig(1);
  let totalEdgePawns = 0;
  let error = '';

  console.log(`\n--- Plausibility (L1 edge-pawn pushes in first 8 plies, ${GAMES} games) ---`);
  try {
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
          timeLimitMs: cfg.timeLimitMs,
          maxNodes: cfg.maxNodes,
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
  } catch (err) {
    error = err.message;
  }

  const avg = totalEdgePawns / GAMES;
  recordResult({
    section: 'Plausibility L1 edge pawns',
    passed: !error && avg <= 1.0,
    metric: `avg ${avg.toFixed(2)}`,
    threshold: '<= 1.00',
    elapsedMs: Date.now() - t0,
    detail: error,
  });
}

function testMateIn1() {
  console.log(`\n--- Mate in 1 (${MATE_IN_1_FENS.length} verified positions) ---`);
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

  for (const level of LEVELS) {
    const t0 = Date.now();
    const cfg = resolveLevelConfig(level);
    const trialsPerPos = level === 1 ? 5 : 1;
    let found = 0;
    let total = 0;
    let error = '';

    try {
      for (let i = 0; i < MATE_IN_1_FENS.length; i += 1) {
        const pos = MATE_IN_1_FENS[i];
        for (let t = 0; t < trialsPerPos; t += 1) {
          const rng = createRng(30_000 + level * 500 + i * 17 + t);
          const res = chooseBestMove({
            fen: pos.fen,
            level,
            rng,
            useBook: false,
            timeLimitMs: cfg.timeLimitMs,
            maxNodes: cfg.maxNodes,
          });
          assert.ok(res && res.move, `L${level} returned no move on ${pos.id}`);
          const chess = new Chess(pos.fen);
          chess.move(res.move);
          if (chess.isCheckmate()) found += 1;
          total += 1;
        }
      }
    } catch (err) {
      error = err.message;
    }

    const rate = total > 0 ? found / total : 0;
    const req = level === 1 ? 0.9 : 1.0;
    recordResult({
      section: `Mate in 1 L${level}`,
      passed: !error && rate >= req,
      metric: `${found}/${total} (${(rate * 100).toFixed(1)}%)`,
      threshold: `>= ${(req * 100).toFixed(0)}%`,
      elapsedMs: Date.now() - t0,
      detail: error,
    });
  }
}

function testConversionAvoidsDrawWhenWinning() {
  const t0 = Date.now();
  const cfg = resolveLevelConfig(5);
  try {
    const staleFen = '7k/8/5K2/8/8/8/6Q1/8 w - - 0 1';
    const res = chooseBestMove({
      fen: staleFen,
      level: 5,
      useBook: false,
      rng: createRng(99),
      timeLimitMs: cfg.timeLimitMs,
      maxNodes: cfg.maxNodes,
    });
    assert.ok(res && res.move);
    const check = new Chess(staleFen);
    check.move(res.move);
    assert.ok(!check.isStalemate(), `Winning L5 played stalemate ${res.move.san}`);
    recordResult({
      section: 'Conversion stalemate guard',
      passed: true,
      metric: `played ${res.move.san}`,
      threshold: 'no stalemate',
      elapsedMs: Date.now() - t0,
    });
  } catch (err) {
    recordResult({
      section: 'Conversion stalemate guard',
      passed: false,
      metric: 'ERROR',
      threshold: 'no stalemate',
      elapsedMs: Date.now() - t0,
      detail: err.message,
    });
  }
}

function testMateSafetyInvariant() {
  console.log(`\n--- Mate-Safety Invariant (${MATE_SAFETY_FIXTURES.length} verified threat positions) ---`);

  // Verify every fixture actually has both threatening and safe legal moves
  for (const fx of MATE_SAFETY_FIXTURES) {
    const stats = positionMateStats(fx.fen, fx.type === 'm2');
    assert.ok(
      fx.type === 'm1' ? stats.m1 > 0 && stats.safe > 0 : stats.m2 > 0 && stats.safe > 0,
      `Fixture ${fx.id} invalid: ${JSON.stringify(stats)}`
    );
  }

  for (const level of LEVELS) {
    const t0 = Date.now();
    const cfg = resolveLevelConfig(level);
    const checkMate2 = level >= 3;
    const fixtures = checkMate2
      ? MATE_SAFETY_FIXTURES
      : MATE_SAFETY_FIXTURES.filter((f) => f.type === 'm1');
    let violations = 0;
    const examples = [];

    for (let i = 0; i < fixtures.length; i += 1) {
      const fx = fixtures[i];
      const trials = fx.id === 'm1-qxf3-repro' && level === 3 ? 50 : 3;
      for (let t = 0; t < trials; t += 1) {
        const res = chooseBestMove({
          fen: fx.fen,
          level,
          rng: createRng(80_000 + level * 1000 + i * 31 + t),
          useBook: false,
          timeLimitMs: cfg.timeLimitMs,
          maxNodes: cfg.maxNodes,
        });
        const threat = moveMateThreat(fx.fen, res.move, checkMate2);
        if (threat > 0) {
          violations += 1;
          if (examples.length < 4) examples.push(`${fx.id}: ${res.move.san} (M${threat})`);
        }
      }
    }

    // Also verify tight depth-1 cutoff on the reproduced Qxf3 position still respects the invariant
    const qxf3Fx = MATE_SAFETY_FIXTURES[0];
    const cutoffRes = chooseBestMove({
      fen: qxf3Fx.fen,
      level,
      rng: createRng(53_176),
      useBook: false,
      timeLimitMs: cfg.timeLimitMs,
      maxNodes: 500,
    });
    const cutoffThreat = moveMateThreat(qxf3Fx.fen, cutoffRes.move, checkMate2);
    if (cutoffThreat > 0) {
      violations += 1;
      examples.push(`m1-qxf3-repro@500nodes: ${cutoffRes.move.san} (M${cutoffThreat})`);
    }

    // Also verify mate-score comparison helper directly
    assert.equal(compareWithReference(-72, -99999).violation, true);
    assert.equal(compareWithReference(MATE_SCORE - 3, MATE_SCORE - 5).violation, false);
    assert.equal(compareWithReference(MATE_SCORE - 3, 500).violation, false);
    assert.equal(compareWithReference(-MATE_SCORE + 4, -MATE_SCORE + 2).violation, true);

    const totalChecks =
      fixtures.reduce((s, fx) => s + (fx.id === 'm1-qxf3-repro' && level === 3 ? 50 : 3), 0) + 1;
    recordResult({
      section: `Mate-safety L${level} (${checkMate2 ? 'M1+M2' : 'M1'})`,
      passed: violations === 0,
      metric: `${violations}/${totalChecks} violations`,
      threshold: '0 violations',
      elapsedMs: Date.now() - t0,
      detail: examples.join(', '),
    });
  }
}

function samplePositions(targetCount = HANG_SAMPLE_COUNT) {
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
      chess.move({
        from: pick.uci.slice(0, 2),
        to: pick.uci.slice(2, 4),
        promotion: pick.uci[4] || undefined,
      });
    }

    // Continue deterministic seeded play up to 34 plies
    for (let ply = 0; ply < 28 && !chess.isGameOver() && positions.length < targetCount; ply += 1) {
      const key = positionKey(chess.fen());
      const legalCount = chess.moves().length;
      if (!seen.has(key) && legalCount >= 2 && chess.history().length >= 6) {
        const hasMate1 = chess.moves({ verbose: true }).some((m) => m.san && m.san.includes('#'));
        if (!hasMate1) {
          seen.add(key);
          positions.push({ fen: chess.fen(), history: chess.history() });
        }
      }

      // Deterministic node-bounded sampler with generous wall cap so samples stay identical across CPUs
      const res = chooseBestMove({
        fen: chess.fen(),
        history: chess.history(),
        level: ply % 3 === 0 ? 1 : 2,
        rng,
        timeLimitMs: 5000,
        maxNodes: 2500,
        useBook: false,
      });
      if (!res || !res.move) break;
      chess.move(res.move);
    }
  }

  return positions;
}

async function testNoFreeQueenRookHangs() {
  const t0 = Date.now();
  console.log(
    `\n--- No Free Queen/Rook Hangs (${HANG_SAMPLE_COUNT} shared positions, depth-3 ref nodeCap=${REF_NODE_CAP}, real prod caps, ${WORKER_COUNT} workers) ---`
  );

  const positions = samplePositions(HANG_SAMPLE_COUNT);
  const sampleMs = Date.now() - t0;
  console.log(`  Sampled ${positions.length} deterministic positions in ${sampleMs}ms`);

  // Precompute independent depth-3 reference scores in parallel across workers
  const rt0 = Date.now();
  const fens = positions.map((p) => p.fen);
  const refChunks = Array.from({ length: WORKER_COUNT }, () => []);
  fens.forEach((fen, idx) => refChunks[idx % WORKER_COUNT].push(fen));
  const refPartials = await Promise.all(
    refChunks.filter((c) => c.length > 0).map((chunk) => runWorker({ task: 'refs', fens: chunk }))
  );
  const refMap = Object.assign({}, ...refPartials);
  console.log(`  Computed ${Object.keys(refMap).length} depth-3 references in ${Date.now() - rt0}ms`);

  // Evaluate all 5 levels in parallel on real production caps
  const results = await Promise.all(
    LEVELS.map((level) => runWorker({ task: 'hang', level, positions, refMap }))
  );
  results.sort((a, b) => a.level - b.level);

  for (const r of results) {
    const rate = r.violations / r.total;
    const maxAllowed = r.level >= 3 ? 0 : 0.01;
    const cfg = resolveLevelConfig(r.level);
    const notes = [];
    if (r.mateViolations > 0) notes.push(`mate=${r.mateViolations}`);
    if (r.missedMates > 0) notes.push(`missedMate=${r.missedMates}`);
    notes.push(`cap=${cfg.timeLimitMs}ms/${cfg.maxNodes}n`, `maxMove=${r.maxMoveMs}ms`);
    if (r.sampleExamples.length) notes.push(`e.g. ${r.sampleExamples.join(', ')}`);
    recordResult({
      section: `Hang check L${r.level} (${r.id})`,
      passed: rate <= maxAllowed,
      metric: `${r.violations}/${r.total} (${(rate * 100).toFixed(2)}%)`,
      threshold: `<= ${(maxAllowed * 100).toFixed(0)}%`,
      elapsedMs: r.elapsedMs,
      detail: notes.join(' | '),
    });
  }
}

async function testStrengthOrdering() {
  const t0 = Date.now();
  const pairs = [
    [1, 3],
    [2, 4],
    [3, 5],
  ];
  console.log(
    `\n--- Strength Ordering (${STRENGTH_GAMES_PER_PAIR} games/pair, alternating colors, ${STRENGTH_PLY_CAP}-ply cap, mat>=${STRENGTH_MATERIAL_WIN}, real prod caps) ---`
  );

  // Fan all games across workers for parallel execution
  const allGames = [];
  for (const [lowLevel, highLevel] of pairs) {
    for (let gameIndex = 0; gameIndex < STRENGTH_GAMES_PER_PAIR; gameIndex += 1) {
      allGames.push({ lowLevel, highLevel, gameIndex });
    }
  }
  const buckets = Array.from({ length: WORKER_COUNT }, () => []);
  allGames.forEach((g, idx) => buckets[idx % WORKER_COUNT].push(g));
  const nested = await Promise.all(
    buckets.filter((b) => b.length > 0).map((games) => runWorker({ task: 'games', games }))
  );
  const completed = nested.flat();
  const wallMs = Date.now() - t0;

  for (const [low, high] of pairs) {
    const games = completed.filter((g) => g.lowLevel === low && g.highLevel === high);
    let highWins = 0;
    let lowWins = 0;
    let draws = 0;
    for (const g of games) {
      if (g.outcome === 'high') highWins += 1;
      else if (g.outcome === 'low') lowWins += 1;
      else draws += 1;
    }
    const scorePct = ((highWins + 0.5 * draws) / games.length) * 100;
    recordResult({
      section: `Strength L${high} vs L${low}`,
      passed: scorePct >= 66,
      metric: `+${highWins} =${draws} -${lowWins} (${scorePct.toFixed(1)}%)`,
      threshold: '>= 66.0%',
      elapsedMs: wallMs,
    });
  }
}

async function main() {
  const start = Date.now();
  console.log('Running AI Realism & Calibration tests (real production caps from LEVEL_CONFIG)...');
  console.log(
    `Levels: ${LEVELS.map((l) => `L${l}=${LEVEL_CONFIG[l].timeLimitMs}ms/${LEVEL_CONFIG[l].maxNodes}n/d${LEVEL_CONFIG[l].maxDepth}`).join(', ')}\n`
  );

  testOpeningBookApi();
  testOpeningRealism();
  testPlausibility();
  testMateIn1();
  testConversionAvoidsDrawWhenWinning();
  testMateSafetyInvariant();
  await testNoFreeQueenRookHangs();
  await testStrengthOrdering();

  const totalSec = ((Date.now() - start) / 1000).toFixed(2);
  const failed = summary.filter((s) => !s.passed);

  console.log('\n===================================================================================================');
  console.log('AI REALISM SUMMARY TABLE');
  console.log('===================================================================================================');
  console.log(
    `${'Section'.padEnd(30)} | ${'Status'.padEnd(6)} | ${'Metric'.padEnd(24)} | ${'Threshold'.padEnd(16)} | Time`
  );
  console.log('-------------------------------+--------+--------------------------+------------------+---------');
  for (const row of summary) {
    console.log(
      `${row.section.padEnd(30)} | ${(row.passed ? 'PASS' : 'FAIL').padEnd(6)} | ${row.metric.padEnd(24)} | ${row.threshold.padEnd(16)} | ${row.elapsedMs}ms`
    );
  }
  console.log('===================================================================================================');
  console.log(
    `Result: ${summary.length - failed.length}/${summary.length} sections passed in ${totalSec}s.`
  );

  if (failed.length > 0) {
    console.error(`\nFailed sections (${failed.length}):`);
    for (const f of failed) {
      console.error(`  - ${f.section}: ${f.metric} (req ${f.threshold})${f.detail ? ` — ${f.detail}` : ''}`);
    }
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('AI realism test crashed:', err);
  process.exit(1);
});
