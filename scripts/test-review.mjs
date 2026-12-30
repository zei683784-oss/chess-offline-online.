import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import {
  REVIEW_VERSION,
  CLASS_KEYS,
  CLASS_META,
  winPct,
  accuracyFromLoss,
  classifyMove,
  detectSacrifice,
  analyzeGame,
  summarize,
  reviewCacheKey,
  _debugSearchPosition,
} from '../src/engine/review.js';
import { lookupBook } from '../src/engine/openingBook.js';
import { createWorkerHandler } from '../src/engine/worker.js';
import { BADGE_META } from '../src/ui/classBadges.js';
import { buildReviewCacheKey, REVIEW_CACHE_VERSION } from '../src/data/recentGames.js';

function sanListToUci(initialFen, sanMoves) {
  const chess = initialFen ? new Chess(initialFen) : new Chess();
  const uci = [];
  for (const san of sanMoves) {
    const m = chess.move(san);
    assert.ok(m, `Illegal SAN move "${san}" in test fixture`);
    uci.push(`${m.from}${m.to}${m.promotion || ''}`);
  }
  return uci;
}

/**
 * Mirror a FEN vertically and swap colors (for perspective symmetry tests).
 */
function mirrorFen(fen) {
  const parts = fen.split(' ');
  const rows = parts[0].split('/').reverse().map((row) =>
    row.replace(/[a-zA-Z]/g, (ch) =>
      ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase()
    )
  );
  const turn = parts[1] === 'w' ? 'b' : 'w';
  let castling = '-';
  if (parts[2] !== '-') {
    const mapped = parts[2]
      .split('')
      .map((ch) => (ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase()));
    const order = ['K', 'Q', 'k', 'q'];
    castling = order.filter((ch) => mapped.includes(ch)).join('') || '-';
  }
  const ep =
    parts[3] === '-'
      ? '-'
      : parts[3][0] + String(9 - Number(parts[3][1]));
  return `${rows.join('/')} ${turn} ${castling} ${ep} ${parts[4]} ${parts[5]}`;
}

function mirrorUci(uci) {
  const f = uci[0] + String(9 - Number(uci[1]));
  const t = uci[2] + String(9 - Number(uci[3]));
  return `${f}${t}${uci[4] || ''}`;
}

const SAMPLE_40_SAN = [
  'e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd4', 'exd4',
  'cxd4', 'Bb4+', 'Bd2', 'Bxd2+', 'Nbxd2', 'd5', 'exd5', 'Nxd5', 'O-O', 'O-O',
  'Qb3', 'Na5', 'Qa4', 'Nxc4', 'Nxc4', 'c6', 'Rfe1', 'Bg4', 'Nfe5', 'Be6',
  'Qb3', 'Nb6', 'Rad1', 'Nxc4', 'Nxc4', 'b5', 'Qxb5', 'cxb5', 'Re2', 'bxc4',
];

async function runTests() {
  console.log('Running Post-Game Review tests...\n');

  // -1. Dependency safety: verify every chess.js internal used by src/engine/review.js
  {
    const probe = new Chess();
    const requiredProps = [
      ['_board', 'object'],
      ['_turn', 'string'],
      ['_hash', 'bigint'],
      ['_moves', 'function'],
      ['_makeMove', 'function'],
      ['_undoMove', 'function'],
    ];
    for (const [name, expectedType] of requiredProps) {
      assert.equal(
        typeof probe[name],
        expectedType,
        `chess.js internal "${name}" is missing or changed type (expected ${expectedType}, got ${typeof probe[name]}). Review engine (src/engine/review.js) depends on this internal API.`
      );
    }
    assert.ok(
      Array.isArray(probe._board) && probe._board.length === 128,
      'chess.js internal "_board" must be a 128-slot 0x88 array for review.js.'
    );
    const startHash = probe._hash;
    const moves = probe._moves({ legal: true });
    assert.ok(Array.isArray(moves) && moves.length === 20, 'chess.js internal "_moves({ legal: true })" must return 20 starting moves.');
    const m0 = moves[0];
    assert.equal(typeof m0.from, 'number', 'chess.js internal move.from must be a 0x88 numeric square.');
    assert.equal(typeof m0.to, 'number', 'chess.js internal move.to must be a 0x88 numeric square.');
    assert.equal(typeof m0.piece, 'string', 'chess.js internal move.piece must be a string.');
    probe._makeMove(m0);
    assert.notEqual(probe._hash, startHash, 'chess.js internal "_hash" must change after _makeMove().');
    assert.equal(probe._turn, 'b', 'chess.js internal "_turn" must toggle to "b" after White moves.');
    probe._undoMove();
    assert.equal(probe._hash, startHash, 'chess.js internal "_hash" must restore after _undoMove().');
    assert.equal(probe._turn, 'w', 'chess.js internal "_turn" must restore to "w" after _undoMove().');
    console.log('✓ chess.js internal API contract verified (_board, _turn, _hash, _moves, _makeMove, _undoMove)');
  }

  // 0. Metadata & cache key
  assert.equal(REVIEW_VERSION, 2);
  assert.equal(CLASS_KEYS.length, 10);
  for (const key of CLASS_KEYS) {
    assert.ok(CLASS_META[key], `Missing CLASS_META for ${key}`);
    assert.match(CLASS_META[key].color, /^#[0-9a-f]{6}$/i);
    assert.ok(typeof CLASS_META[key].symbol === 'string' && CLASS_META[key].symbol.length > 0);
  }
  assert.equal(reviewCacheKey('g1', 'quick'), `review:v${REVIEW_VERSION}:quick:g1`);
  assert.equal(reviewCacheKey('g1', 'deep'), `review:v${REVIEW_VERSION}:deep:g1`);
  assert.notEqual(reviewCacheKey('g1', 'quick'), reviewCacheKey('g1', 'deep'));
  assert.equal(REVIEW_CACHE_VERSION, REVIEW_VERSION, 'recentGames REVIEW_CACHE_VERSION must match review.js REVIEW_VERSION');
  assert.equal(buildReviewCacheKey('g1', 'quick'), reviewCacheKey('g1', 'quick'));
  assert.equal(buildReviewCacheKey('g1', 'deep'), reviewCacheKey('g1', 'deep'));
  for (const key of CLASS_KEYS) {
    assert.deepEqual(BADGE_META[key], CLASS_META[key], `BADGE_META["${key}"] must match CLASS_META["${key}"]`);
  }
  console.log('✓ Metadata, CLASS_META, BADGE_META parity, and reviewCacheKey');

  // 1. Math bounds: winPct & accuracyFromLoss
  for (const cp of [-100000, -10000, -1000, -300, 0, 300, 1000, 10000, 100000, -Infinity, Infinity]) {
    const wp = winPct(cp);
    assert.ok(wp >= 0 && wp <= 100, `winPct(${cp}) out of bounds: ${wp}`);
  }
  assert.equal(winPct(0), 50);
  assert.equal(winPct({ cp: 100, mate: 3 }), 100);
  assert.equal(winPct({ cp: -100, mate: -3 }), 0);
  assert.equal(winPct({ cp: 100000, mate: 1 }), 100);
  assert.equal(winPct({ cp: -100000, mate: -1 }), 0);

  for (let loss = 0; loss <= 100; loss += 1) {
    const acc = accuracyFromLoss(loss);
    assert.ok(acc >= 0 && acc <= 100, `accuracyFromLoss(${loss}) out of bounds: ${acc}`);
  }
  assert.ok(accuracyFromLoss(0) > 99.9);
  assert.equal(accuracyFromLoss(100), 0);
  assert.equal(accuracyFromLoss(-5), accuracyFromLoss(0));
  console.log('✓ winPct and accuracyFromLoss stay in [0, 100] for extreme inputs');

  // 2. classifyMove table tests, boundaries, and priority conflicts
  const base = {
    inBook: false,
    playedIsBest: false,
    bestWin: 55,
    secondWin: 52,
    playedWin: 55,
    loss: 0,
    legalMoveCount: 20,
    isRecapture: false,
    sacrifice: false,
    allowsForcedMate: false,
    bestHadMate: false,
    playedKeepsMate: false,
  };
  const cases = [
    ['book overrides all', { ...base, inBook: true, loss: 99, allowsForcedMate: true }, 'book'],
    ['forced move -> best (never great)', { ...base, legalMoveCount: 1, secondWin: null, loss: 0 }, 'best'],
    ['forced move -> best (never brilliant)', { ...base, legalMoveCount: 1, sacrifice: true, loss: 0 }, 'best'],
    ['blunder via loss > 20', { ...base, loss: 20.01 }, 'blunder'],
    ['blunder beats miss when loss 25 & bestWin >= 75', { ...base, bestWin: 80, loss: 25 }, 'blunder'],
    ['blunder via allowsForcedMate even at low loss', { ...base, loss: 0.5, allowsForcedMate: true }, 'blunder'],
    ['miss at loss 15 with bestWin 80', { ...base, bestWin: 80, loss: 15 }, 'miss'],
    ['miss at boundary loss 20 with bestWin 75', { ...base, bestWin: 75, loss: 20 }, 'miss'],
    ['miss via lost forced mate', { ...base, bestWin: 100, bestHadMate: true, playedKeepsMate: false, loss: 10 }, 'miss'],
    ['boundary loss 12 with bestWin 80 is mistake (miss needs > 12)', { ...base, bestWin: 80, loss: 12 }, 'mistake'],
    ['mistake at loss 15 with bestWin 50', { ...base, bestWin: 50, loss: 15 }, 'mistake'],
    ['mistake at boundary loss 20 with bestWin 60', { ...base, bestWin: 60, loss: 20 }, 'mistake'],
    ['inaccuracy at boundary loss 10.5', { ...base, loss: 10.5 }, 'inaccuracy'],
    ['mistake just above 10.5', { ...base, loss: 10.51 }, 'mistake'],
    ['good at boundary loss 5.5', { ...base, loss: 5.5 }, 'good'],
    ['inaccuracy just above 5.5', { ...base, loss: 5.51 }, 'inaccuracy'],
    ['brilliant qualifying', { ...base, loss: 1.5, sacrifice: true, bestWin: 65, playedWin: 63.5 }, 'brilliant'],
    ['brilliant rejected on recapture', { ...base, loss: 0.5, sacrifice: true, isRecapture: true, bestWin: 65, playedWin: 64.5 }, 'best'],
    ['brilliant rejected when bestWin >= 95', { ...base, loss: 0.5, sacrifice: true, bestWin: 95, secondWin: 90, playedWin: 94.5 }, 'best'],
    ['brilliant rejected when playedWin < 48', { ...base, loss: 1.0, sacrifice: true, bestWin: 48.5, secondWin: 45, playedWin: 47.5 }, 'excellent'],
    ['great qualifying at boundary loss 1.5 & gap 15', { ...base, loss: 1.5, bestWin: 70, secondWin: 55, playedWin: 68.5 }, 'great'],
    ['great rejected on recapture', { ...base, loss: 0.5, bestWin: 70, secondWin: 50, isRecapture: true }, 'best'],
    ['great rejected when bestWin >= 99', { ...base, loss: 0.5, bestWin: 99, secondWin: 70 }, 'best'],
    ['best at boundary loss 0.8', { ...base, loss: 0.8 }, 'best'],
    ['best when playedIsBest', { ...base, playedIsBest: true, loss: 1.2 }, 'best'],
    ['excellent at loss 1.5 (non-brilliant/non-great)', { ...base, loss: 1.5 }, 'excellent'],
    ['excellent at boundary loss 2.5', { ...base, loss: 2.5 }, 'excellent'],
    ['good just above 2.5', { ...base, loss: 2.51 }, 'good'],
  ];
  for (const [label, input, expected] of cases) {
    assert.equal(classifyMove(input), expected, `classifyMove failed: ${label}`);
  }
  console.log(`✓ classifyMove passed all ${cases.length} table, boundary, and priority tests`);

  // 3. summarize() with all-book game => 100 accuracy
  const allBookSummary = summarize([
    { color: 'w', classification: 'book', accuracy: 100 },
    { color: 'b', classification: 'book', accuracy: 100 },
  ]);
  assert.equal(allBookSummary.whiteAccuracy, 100);
  assert.equal(allBookSummary.blackAccuracy, 100);
  assert.equal(allBookSummary.counts.w.book, 1);
  assert.equal(allBookSummary.counts.b.book, 1);
  console.log('✓ summarize() handles all-book games and counts');

  // 4. Opening book & transpositions
  const italianUci = sanListToUci(null, ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']);
  const italianReview = await analyzeGame({ movesUci: italianUci, mode: 'quick', yieldFn: async () => {} });
  assert.equal(italianReview.plies.length, 5);
  for (const ply of italianReview.plies) {
    assert.equal(ply.classification, 'book', `Expected ply ${ply.ply} (${ply.san}) to be book`);
  }
  assert.ok(italianReview.opening, 'Expected opening metadata');
  assert.equal(italianReview.opening.nameEn, 'Italian Game');
  assert.equal(italianReview.opening.nameAr, 'الافتتاح الإيطالي');
  assert.equal(italianReview.whiteAccuracy, 100);
  assert.equal(italianReview.blackAccuracy, 100);

  // Transposition: QGD via d4 Nf6 c4 e6 Nc3 d5 == d4 d5 c4 e6 Nc3 Nf6
  const qgdA = new Chess();
  for (const m of ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6']) qgdA.move(m);
  const qgdB = new Chess();
  for (const m of ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'd5']) qgdB.move(m);
  const hitA = lookupBook(qgdA.fen());
  const hitB = lookupBook(qgdB.fen());
  assert.ok(hitA && hitB, 'Expected both transposed QGD lines to hit book');
  assert.equal(hitA.key, hitB.key);
  assert.equal(hitA.nameEn, hitB.nameEn);
  console.log('✓ Opening book & transposition detection');

  // 5. Perspective symmetry: White hangs queen vs Black mirrored hangs queen
  // Equal position where Qh5?? is legal and immediately hung to Nxh5
  const queenHangStart = 'r1bqkb1r/pppp1ppp/2n2n2/4p3/4P3/2NP4/PPP2PPP/R1BQKBNR w KQkq - 1 4';
  const hangUciW = 'd1h5'; // Qh5?? hung to Nxh5
  const queenHangStartB = mirrorFen(queenHangStart);
  const hangUciB = mirrorUci(hangUciW);

  const symW = await analyzeGame({ initialFen: queenHangStart, movesUci: [hangUciW], mode: 'quick', yieldFn: async () => {} });
  const symB = await analyzeGame({ initialFen: queenHangStartB, movesUci: [hangUciB], mode: 'quick', yieldFn: async () => {} });
  assert.equal(symW.plies[0].classification, 'blunder', `Expected White Qh5?? to be blunder, got ${symW.plies[0].classification}`);
  assert.equal(symB.plies[0].classification, 'blunder', `Expected Black ...Qh4?? to be blunder, got ${symB.plies[0].classification}`);
  assert.ok(
    Math.abs(symW.plies[0].loss - symB.plies[0].loss) < 5,
    `Expected mirrored losses to match closely: W=${symW.plies[0].loss.toFixed(2)}, B=${symB.plies[0].loss.toFixed(2)}`
  );
  // Best move must be legal
  const checkLegal = new Chess(queenHangStart);
  assert.ok(checkLegal.move({ from: symW.plies[0].bestMoveUci.slice(0, 2), to: symW.plies[0].bestMoveUci.slice(2, 4) }));
  console.log(
    `✓ Blunder & perspective symmetry (W loss=${symW.plies[0].loss.toFixed(1)}, B loss=${symB.plies[0].loss.toFixed(1)})`
  );

  // 6. Single winning/saving move (must be 'great' or 'best' and played == best)
  // White has a hanging queen on d4 attacked by a pawn on e5? Even clearer: mate in 1 via Qf7# vs non-mate losing moves
  const onlyWinningFen = '6k1/5ppp/8/8/8/8/5Q1P/r5K1 w - - 0 1'; // White in check: wait — Qf1 only move to avoid mate?
  // Let's use a clear tactical position where White is down a queen unless taking Black's queen on e4:
  const saveFen = '4k3/8/8/8/4q3/8/4R3/4K3 w - - 0 1'; // Rxe4 (wins Q) vs moving K/R (losing)
  const onlyCheck = new Chess(saveFen);
  assert.ok(onlyCheck.move('Rxe4'));
  const saveReview = await analyzeGame({
    initialFen: saveFen,
    movesUci: ['e2e4'],
    mode: 'quick',
    yieldFn: async () => {},
  });
  assert.equal(saveReview.plies[0].bestMoveUci, 'e2e4');
  assert.ok(
    saveReview.plies[0].classification === 'great' || saveReview.plies[0].classification === 'best',
    `Expected great or best, got ${saveReview.plies[0].classification}`
  );
  console.log(`✓ Single winning move (${saveReview.plies[0].classification})`);

  // 7. Sacrifice detection
  // Clear piece sacrifice: Bxf7+ (White loses B for P after Kxf7)
  const sacFen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 3 3';
  assert.equal(detectSacrifice(sacFen, 'c4f7'), true, 'Expected Bxf7+ to be detected as a sacrifice');
  // Equal trade: Rxc6 dxc6? Better: Bc4xc6 bxc6? Let's use Bxc6 dxc6 in Ruy Lopez
  const tradeFen = 'r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 4';
  assert.equal(detectSacrifice(tradeFen, 'b5c6'), false, 'Expected Bxc6 (equal trade) NOT to be detected as sacrifice');
  console.log('✓ detectSacrifice (piece sac = true, equal trade = false)');

  // 8. Iterative deepening: tight node cap must never return a partially searched iteration
  const testFen = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 4 5';
  const lowCap = _debugSearchPosition(testFen, { depth: 4, quiescenceDepth: 2, nodeCap: 800 });
  const exactPrev = _debugSearchPosition(testFen, { depth: lowCap.depthCompleted, quiescenceDepth: 2, nodeCap: 200_000 });
  assert.ok(lowCap.aborted, 'Expected tight node cap to abort higher depth');
  assert.ok(lowCap.depthCompleted >= 1 && lowCap.depthCompleted < 4, `Unexpected depthCompleted: ${lowCap.depthCompleted}`);
  assert.equal(lowCap.score, exactPrev.score, 'Aborted ID must match exact score of last completed depth');
  assert.equal(lowCap.bestMoveUci, exactPrev.bestMoveUci, 'Aborted ID must match exact best move of last completed depth');
  console.log(`✓ Iterative deepening never returns partial iteration (completed=${lowCap.depthCompleted})`);

  // 9. Determinism & Performance on 20-ply and 40-ply sample game
  const sample40Uci = sanListToUci(null, SAMPLE_40_SAN);
  assert.equal(sample40Uci.length, 40);

  const timings = {};
  for (const mode of ['quick', 'deep']) {
    const t20 = performance.now();
    await analyzeGame({ movesUci: sample40Uci.slice(0, 20), mode, yieldFn: async () => {} });
    const ms20 = performance.now() - t20;

    const prof = {};
    const t40a = performance.now();
    const runA = await analyzeGame({ movesUci: sample40Uci, mode, yieldFn: async () => {}, _profile: prof });
    const ms40 = performance.now() - t40a;
    const runB = await analyzeGame({ movesUci: sample40Uci, mode, yieldFn: async () => {} });

    assert.equal(JSON.stringify(runA), JSON.stringify(runB), `Non-deterministic output in ${mode} mode!`);
    const blunderPly = runA.plies[36]; // 19.Qxb5?? hangs Queen to cxb5
    assert.equal(
      blunderPly.classification,
      'blunder',
      `Expected deliberate blunder Qxb5 (ply 36) to be blunder in ${mode} mode, got ${blunderPly.classification} (loss=${blunderPly.loss.toFixed(1)})`
    );

    timings[mode] = {
      ms20: Math.round(ms20),
      ms40: Math.round(ms40),
      nodes: prof.totalNodes,
      nps: Math.round(prof.totalNodes / (prof.searchTimeMs / 1000)),
      verifyCount: prof.verifyCount,
      whiteAcc: runA.whiteAccuracy.toFixed(1),
      blackAcc: runA.blackAccuracy.toFixed(1),
    };
  }
  console.log(`✓ Determinism passed for both quick and deep modes`);
  console.log(
    `  quick: 20-ply=${timings.quick.ms20}ms, 40-ply=${timings.quick.ms40}ms (nodes=${timings.quick.nodes}, nps=${timings.quick.nps}, verify=${timings.quick.verifyCount})`
  );
  console.log(
    `  deep:  20-ply=${timings.deep.ms20}ms, 40-ply=${timings.deep.ms40}ms (nodes=${timings.deep.nodes}, nps=${timings.deep.nps}, verify=${timings.deep.verifyCount})`
  );
  assert.ok(
    timings.quick.ms40 <= 15_000,
    `quick mode 40-ply exceeded 15s budget: ${timings.quick.ms40}ms`
  );
  console.log('✓ Performance budget passed (quick 40-ply <= 15s)');

  // 10. Cancellation stops promptly (<= ~100ms)
  let cancelled = false;
  let cancelAt = 0;
  let progressSeen = 0;
  const cancelRes = await analyzeGame({
    movesUci: sample40Uci,
    mode: 'quick',
    onProgress: (cur) => {
      progressSeen = cur;
      if (cur === 10 && !cancelled) {
        cancelled = true;
        cancelAt = performance.now();
      }
    },
    isCancelled: () => cancelled,
  });
  const cancelElapsed = performance.now() - cancelAt;
  assert.equal(cancelRes, null, 'Expected cancelled analyzeGame to return null');
  assert.ok(progressSeen < 40, `Expected early cancellation, got progress=${progressSeen}`);
  assert.ok(cancelElapsed < 250, `Cancellation took too long: ${Math.round(cancelElapsed)}ms`);
  console.log(`✓ Cancellation stopped at ply ${progressSeen} in ${Math.round(cancelElapsed)}ms`);

  // 11. Worker handler: live AI unchanged, review progress + complete, mid-analysis cancel
  const messages = [];
  const handler = createWorkerHandler((msg) => messages.push(msg));

  // 11a. Live AI response shape unchanged
  handler({
    data: {
      id: 'ai-1',
      fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      history: null,
      level: 1,
    },
  });
  assert.equal(messages.length, 1);
  assert.equal(messages[0].id, 'ai-1');
  assert.ok(messages[0].move && messages[0].move.from && messages[0].move.to && messages[0].move.san);
  assert.equal(typeof messages[0].score, 'number');
  assert.equal(typeof messages[0].depth, 'number');
  assert.equal(typeof messages[0].elapsedMs, 'number');
  assert.equal(messages[0].type, undefined, 'Live AI response must not add a type field');

  // 11b. analyzeGame progress + complete
  const revMsgs = [];
  await new Promise((resolve, reject) => {
    const revHandler = createWorkerHandler((msg) => {
      revMsgs.push(msg);
      if (msg.type === 'reviewComplete') resolve();
      if (msg.type === 'reviewError') reject(new Error(msg.message));
      if (msg.type === 'reviewCancelled') reject(new Error('Unexpected cancel'));
    });
    revHandler({
      data: {
        type: 'analyzeGame',
        id: 'rev-1',
        movesUci: italianUci,
        mode: 'quick',
      },
    });
  });
  const progresses = revMsgs.filter((m) => m.type === 'reviewProgress');
  assert.equal(progresses.length, italianUci.length);
  assert.equal(progresses[progresses.length - 1].current, italianUci.length);
  const doneMsg = revMsgs[revMsgs.length - 1];
  assert.equal(doneMsg.type, 'reviewComplete');
  assert.equal(doneMsg.id, 'rev-1');
  assert.equal(doneMsg.result.plies.length, italianUci.length);

  // 11c. Mid-analysis cancelAnalysis -> reviewCancelled
  const cancelMsgs = [];
  await new Promise((resolve, reject) => {
    let sentCancel = false;
    const cancelHandler = createWorkerHandler((msg) => {
      cancelMsgs.push(msg);
      if (msg.type === 'reviewProgress' && msg.current === 5 && !sentCancel) {
        sentCancel = true;
        cancelHandler({ data: { type: 'cancelAnalysis', id: 'rev-2' } });
      }
      if (msg.type === 'reviewCancelled') resolve();
      if (msg.type === 'reviewComplete') reject(new Error('Expected cancellation, got complete'));
      if (msg.type === 'reviewError') reject(new Error(msg.message));
    });
    cancelHandler({
      data: {
        type: 'analyzeGame',
        id: 'rev-2',
        movesUci: sample40Uci,
        mode: 'quick',
      },
    });
  });
  assert.equal(cancelMsgs[cancelMsgs.length - 1].type, 'reviewCancelled');
  assert.equal(cancelMsgs[cancelMsgs.length - 1].id, 'rev-2');
  console.log('✓ Worker handler (live AI unchanged, analyzeGame progress+complete, mid-analysis cancel)');

  console.log('\nAll Post-Game Review tests passed!');
}

runTests().catch((err) => {
  console.error('Review test failed:', err);
  process.exit(1);
});
