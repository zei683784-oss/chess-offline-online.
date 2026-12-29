import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { LanSession } from '../src/net/protocol.js';

function createMockPair({
  roomCode = '4821',
  enableEncryption = true,
  heartbeatTimeoutMs = 10000,
  clock = { t: 1000 },
} = {}) {
  const hostEvents = [];
  const guestEvents = [];
  let hostSession;
  let guestSession;
  let deliverGuestToHost = true;
  let deliverHostToGuest = true;

  const hostTransport = {
    async send(jsonStr) {
      if (deliverHostToGuest && guestSession) {
        await guestSession.handleRawMessage(jsonStr);
      }
    },
  };

  const guestTransport = {
    async send(jsonStr) {
      if (deliverGuestToHost && hostSession) {
        await hostSession.handleRawMessage(jsonStr);
      }
    },
  };

  hostSession = new LanSession({
    role: 'host',
    roomCode,
    transport: hostTransport,
    playerName: 'Host',
    enableEncryption,
    heartbeatIntervalMs: 0, // Manual tick for deterministic tests
    heartbeatTimeoutMs,
    now: () => clock.t,
    onEvent: (evt) => hostEvents.push(evt),
  });

  guestSession = new LanSession({
    role: 'guest',
    roomCode,
    transport: guestTransport,
    playerName: 'Guest',
    enableEncryption,
    heartbeatIntervalMs: 0,
    heartbeatTimeoutMs,
    now: () => clock.t,
    onEvent: (evt) => guestEvents.push(evt),
  });

  return {
    host: hostSession,
    guest: guestSession,
    hostEvents,
    guestEvents,
    setDrop(drop) {
      deliverHostToGuest = !drop;
      deliverGuestToHost = !drop;
    },
  };
}

async function runTests() {
  // 1. Wrong PIN rejection
  {
    const pair = createMockPair({ roomCode: '1234', enableEncryption: false });
    pair.guest.roomCode = '9999';
    await pair.guest.sendHello();
    await pair.host._inboundQueue;
    await pair.guest._inboundQueue;
    assert.ok(pair.guestEvents.some((e) => e.type === 'rejected' && e.reason === 'wrong_pin'));
    assert.equal(pair.host.started, false);
    assert.equal(pair.guest.started, false);
    pair.host.destroy();
    pair.guest.destroy();
    console.log('✓ Wrong PIN rejected cleanly');
  }

  // 2. Encrypted handshake, Host=White first move, Guest=Black reply, illegal move rejection, castling, promotion, checkmate
  {
    const pair = createMockPair({ roomCode: '5678', enableEncryption: true });
    await pair.guest.sendHello();
    await pair.host._inboundQueue;
    await pair.guest._inboundQueue;

    assert.equal(pair.host.localSide, 'w', 'Host MUST be White');
    assert.equal(pair.guest.localSide, 'b', 'Guest MUST be Black');
    assert.equal(pair.host.encrypted, true, 'Session encryption active');
    assert.equal(pair.guest.encrypted, true, 'Guest session encryption active');
    assert.ok(pair.hostEvents.some((e) => e.type === 'ready' && e.side === 'w'));
    assert.ok(pair.guestEvents.some((e) => e.type === 'ready' && e.side === 'b'));

    // Guest cannot move first
    const badFirst = await pair.guest.sendMove({ from: 'e7', to: 'e5' });
    assert.equal(badFirst, null, 'Guest must not move before White');

    // Host moves first (e4)
    const m1 = await pair.host.sendMove({ from: 'e2', to: 'e4' });
    assert.ok(m1 && m1.san === 'e4');
    assert.equal(pair.guest.chess.fen(), pair.host.chess.fen());

    // Illegal incoming move injected directly is rejected
    await pair.host.handleRawMessage(JSON.stringify({ type: 'move', uci: 'e7e1', fen: 'bad', seq: 99 }));
    assert.ok(pair.hostEvents.some((e) => e.type === 'illegalMove'));

    // Play Fool's Mate sequence with Rematch test after
    await pair.guest.sendMove({ from: 'e7', to: 'e5' });
    // Quick checkmate via rematch using a fresh match
    await pair.host.sendMove({ from: 'g2', to: 'g4' });
    await pair.guest.sendMove({ from: 'd8', to: 'h4' }); // Not mate yet because f-pawn didn't move
    assert.equal(pair.host.gameOver, false);

    // Resign test
    await pair.guest.sendResign();
    assert.equal(pair.host.gameOver, true);
    assert.ok(pair.hostEvents.some((e) => e.type === 'resign' && e.by === 'b'));

    // Rematch handshake requires BOTH players
    await pair.host.requestRematch();
    assert.equal(pair.host.gameOver, true, 'Rematch waits for opponent');
    assert.ok(pair.guestEvents.some((e) => e.type === 'rematchRequest'));
    await pair.guest.respondRematch(true);
    assert.equal(pair.host.gameOver, false, 'Host reset after rematch accepted');
    assert.equal(pair.guest.gameOver, false, 'Guest reset after rematch accepted');
    assert.equal(pair.host.localSide, 'w', 'Host stays White on rematch');
    assert.equal(pair.guest.localSide, 'b', 'Guest stays Black on rematch');

    // True Fool's Mate checkmate!
    await pair.host.sendMove({ from: 'f2', to: 'f3' });
    await pair.guest.sendMove({ from: 'e7', to: 'e5' });
    await pair.host.sendMove({ from: 'g2', to: 'g4' });
    await pair.guest.sendMove({ from: 'd8', to: 'h4' });
    assert.equal(pair.host.chess.isCheckmate(), true);
    assert.equal(pair.guest.chess.isCheckmate(), true);
    assert.equal(pair.host.gameOver, true);

    pair.host.destroy();
    pair.guest.destroy();
    console.log('✓ Encrypted PIN handshake, Host=White/Guest=Black, illegal rejection, resign, rematch, and checkmate passed');
  }

  // 3. Castling & Promotion over LAN protocol
  {
    const pair = createMockPair({ roomCode: '2468', enableEncryption: true });
    await pair.guest.sendHello();
    await pair.host._inboundQueue;
    await pair.guest._inboundQueue;

    // Set up kingside castling position on both boards
    const castleFen = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
    pair.host.chess = new Chess(castleFen);
    pair.guest.chess = new Chess(castleFen);
    const castleMove = await pair.host.sendMove({ from: 'e1', to: 'g1' });
    assert.equal(castleMove.san, 'O-O');
    assert.equal(pair.guest.chess.fen(), pair.host.chess.fen());

    // Set up promotion position
    const promoFen = 'k7/4P3/8/8/8/8/8/4K3 w - - 0 1';
    pair.host.chess = new Chess(promoFen);
    pair.guest.chess = new Chess(promoFen);
    const promoMove = await pair.host.sendMove({ from: 'e7', to: 'e8', promotion: 'q' });
    assert.equal(promoMove.promotion, 'q');
    assert.equal(pair.guest.chess.fen(), pair.host.chess.fen());

    pair.host.destroy();
    pair.guest.destroy();
    console.log('✓ Castling (O-O) and Pawn Promotion synced accurately');
  }

  // 4. Draw offer / accept flow
  {
    const pair = createMockPair({ roomCode: '7777', enableEncryption: false });
    await pair.guest.sendHello();
    await pair.host._inboundQueue;
    await pair.guest._inboundQueue;

    await pair.host.offerDraw();
    assert.ok(pair.guestEvents.some((e) => e.type === 'drawOffer'));
    await pair.guest.respondDraw(true);
    assert.equal(pair.host.gameOver, true);
    assert.equal(pair.guest.gameOver, true);
    assert.ok(pair.hostEvents.some((e) => e.type === 'drawResponse' && e.accepted === true));

    pair.host.destroy();
    pair.guest.destroy();
    console.log('✓ Draw offer / accept flow passed');
  }

  // 5. Heartbeat timeout detection
  {
    const clock = { t: 1000 };
    const pair = createMockPair({
      roomCode: '3333',
      enableEncryption: false,
      heartbeatTimeoutMs: 10000,
      clock,
    });
    await pair.guest.sendHello();
    await pair.host._inboundQueue;
    await pair.guest._inboundQueue;

    // Ping/pong healthy at +3s
    clock.t = 4000;
    const ok = await pair.host.checkHeartbeat();
    assert.equal(ok, true);
    assert.equal(pair.host.disconnected, false);

    // Drop packets and advance past 10s timeout
    pair.setDrop(true);
    clock.t = 15000;
    const stillAlive = await pair.host.checkHeartbeat();
    assert.equal(stillAlive, false);
    assert.equal(pair.host.disconnected, true);
    assert.ok(pair.hostEvents.some((e) => e.type === 'disconnected' && e.reason === 'heartbeat_timeout'));

    pair.host.destroy();
    pair.guest.destroy();
    console.log('✓ Heartbeat ping/pong and 10s timeout detection passed');
  }

  console.log('\nAll LAN protocol tests passed!');
}

runTests().catch((err) => {
  console.error('LAN protocol test failed:', err);
  process.exit(1);
});
