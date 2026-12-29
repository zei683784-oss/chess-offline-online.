/**
 * Pure, testable offline LAN/Hotspot chess protocol.
 * Zero DOM, Capacitor, or Node-specific globals so it runs identically
 * inside Android WebView and Node.js unit tests.
 *
 * Host is ALWAYS White ('w') and moves first.
 * Guest is ALWAYS Black ('b').
 */

import { Chess } from 'chess.js';
import {
  isCryptoAvailable,
  deriveKey,
  encryptData,
  decryptData,
} from '../security/crypto.js';

export const PROTOCOL_VERSION = 1;
export const DEFAULT_TCP_PORT = 45678;
export const DEFAULT_UDP_PORT = 45679;
export const HEARTBEAT_INTERVAL_MS = 3000;
export const HEARTBEAT_TIMEOUT_MS = 10000;

export const MESSAGE_TYPES = Object.freeze({
  HELLO: 'hello',
  WELCOME: 'welcome',
  REJECT: 'reject',
  MOVE: 'move',
  PING: 'ping',
  PONG: 'pong',
  RESIGN: 'resign',
  DRAW_OFFER: 'draw_offer',
  DRAW_RESPONSE: 'draw_response',
  REMATCH_REQUEST: 'rematch_request',
  REMATCH_RESPONSE: 'rematch_response',
  LEAVE: 'leave',
  ENC: 'enc',
});

// Handshake & heartbeat stay unencrypted; gameplay payloads use AES-GCM-256 when available
const UNENCRYPTED_TYPES = new Set([
  MESSAGE_TYPES.HELLO,
  MESSAGE_TYPES.WELCOME,
  MESSAGE_TYPES.REJECT,
  MESSAGE_TYPES.PING,
  MESSAGE_TYPES.PONG,
]);

function generateSaltBase64(byteLength = 16) {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(byteLength));
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return globalThis.btoa(binary);
}

/**
 * Generate a 4-digit numeric Room PIN (1000–9999).
 * @returns {string}
 */
export function generateRoomPin() {
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    globalThis.crypto.getRandomValues(arr);
    return String(1000 + (arr[0] % 9000));
  }
  return String(1000 + Math.floor(Math.random() * 9000));
}

function parseUci(uci) {
  if (typeof uci !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) {
    return null;
  }
  return {
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: uci[4] || undefined,
  };
}

function toUci(moveObj) {
  return `${moveObj.from}${moveObj.to}${moveObj.promotion || ''}`;
}

/**
 * Stateful LAN match session coordinating handshake, optional AES-GCM-256
 * session encryption derived once from the Room PIN, strict chess.js move
 * & FEN validation, heartbeat monitoring, draw/resign/rematch flows.
 */
export class LanSession {
  /**
   * @param {object} options
   * @param {'host' | 'guest'} options.role
   * @param {string} options.roomCode
   * @param {{ send: (jsonStr: string) => Promise<any> | void, close?: () => Promise<any> | void }} options.transport
   * @param {string} [options.playerName]
   * @param {boolean} [options.enableEncryption=true]
   * @param {number} [options.heartbeatIntervalMs=3000]
   * @param {number} [options.heartbeatTimeoutMs=10000]
   * @param {() => number} [options.now]
   * @param {(event: object) => void} [options.onEvent]
   */
  constructor(options) {
    this.role = options.role === 'guest' ? 'guest' : 'host';
    this.localSide = this.role === 'host' ? 'w' : 'b';
    this.remoteSide = this.role === 'host' ? 'b' : 'w';
    this.roomCode = String(options.roomCode || '');
    this.transport = options.transport;
    this.playerName = options.playerName || (this.role === 'host' ? 'Host' : 'Guest');
    this.enableEncryption = options.enableEncryption !== false && isCryptoAvailable();
    this.heartbeatIntervalMs = options.heartbeatIntervalMs ?? HEARTBEAT_INTERVAL_MS;
    this.heartbeatTimeoutMs = options.heartbeatTimeoutMs ?? HEARTBEAT_TIMEOUT_MS;
    this.now = options.now || (() => Date.now());
    this.onEvent = options.onEvent || (() => {});

    this.chess = new Chess();
    this.seq = 0;
    this.sessionKey = null;
    this.encrypted = false;
    this.connected = false;
    this.started = false;
    this.gameOver = false;
    this.disconnected = false;
    this.opponentName = this.role === 'host' ? 'Guest' : 'Host';

    this.drawOfferPending = false;
    this.rematchRequestedLocal = false;
    this.rematchRequestedRemote = false;

    this.lastRxAt = this.now();
    this.heartbeatTimer = null;
    this.destroyed = false;
    this._inboundQueue = Promise.resolve();
  }

  _emit(type, payload = {}) {
    if (this.destroyed) return;
    this.onEvent({ type, ...payload });
  }

  async _sendRawObject(obj) {
    if (this.destroyed || !this.transport) return false;
    let toSend = obj;

    if (
      this.encrypted &&
      this.sessionKey &&
      !UNENCRYPTED_TYPES.has(obj.type)
    ) {
      const envelope = await encryptData(obj, this.sessionKey);
      toSend = { type: MESSAGE_TYPES.ENC, payload: envelope };
    }

    const serialized = JSON.stringify(toSend);
    await this.transport.send(serialized);
    return true;
  }

  /**
   * Guest initiates the handshake by sending `hello` with the 4-digit Room PIN.
   */
  async sendHello() {
    if (this.role !== 'guest') return;
    this.connected = true;
    this.lastRxAt = this.now();
    await this._sendRawObject({
      type: MESSAGE_TYPES.HELLO,
      version: PROTOCOL_VERSION,
      role: 'guest',
      roomCode: this.roomCode,
      name: this.playerName,
    });
  }

  /**
   * Feed a raw newline-delimited JSON line received from the transport.
   * Serialized internally so async decryption preserves message order.
   * @param {string} rawLine
   * @returns {Promise<void>}
   */
  handleRawMessage(rawLine) {
    this._inboundQueue = this._inboundQueue
      .then(() => this._processRawMessage(rawLine))
      .catch((err) => {
        this._emit('error', { code: 'PROTOCOL_ERROR', message: err?.message || String(err) });
      });
    return this._inboundQueue;
  }

  async _processRawMessage(rawLine) {
    if (this.destroyed || typeof rawLine !== 'string') return;
    const trimmed = rawLine.trim();
    if (!trimmed) return;

    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      this._emit('error', { code: 'BAD_JSON', message: 'Received malformed JSON message.' });
      return;
    }

    if (!parsed || typeof parsed !== 'object' || typeof parsed.type !== 'string') {
      return;
    }

    this.lastRxAt = this.now();

    // Unwrap encrypted gameplay payload if present
    let msg = parsed;
    if (parsed.type === MESSAGE_TYPES.ENC) {
      if (!this.sessionKey) {
        this._emit('error', { code: 'NO_SESSION_KEY', message: 'Encrypted message received before key setup.' });
        return;
      }
      try {
        msg = await decryptData(parsed.payload, this.sessionKey);
      } catch {
        this._emit('error', { code: 'DECRYPT_FAILED', message: 'Failed to decrypt or authenticate peer message.' });
        return;
      }
      if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;
    }

    switch (msg.type) {
      case MESSAGE_TYPES.HELLO:
        await this._handleHello(msg);
        break;
      case MESSAGE_TYPES.WELCOME:
        await this._handleWelcome(msg);
        break;
      case MESSAGE_TYPES.REJECT:
        this._emit('rejected', { reason: msg.reason || 'rejected' });
        break;
      case MESSAGE_TYPES.PING:
        await this._sendRawObject({ type: MESSAGE_TYPES.PONG, ts: msg.ts || this.now() });
        break;
      case MESSAGE_TYPES.PONG:
        // lastRxAt already updated above
        break;
      case MESSAGE_TYPES.MOVE:
        this._handleIncomingMove(msg);
        break;
      case MESSAGE_TYPES.RESIGN:
        this.gameOver = true;
        this._emit('resign', { by: this.remoteSide });
        break;
      case MESSAGE_TYPES.DRAW_OFFER:
        this.drawOfferPending = true;
        this._emit('drawOffer', { from: this.remoteSide });
        break;
      case MESSAGE_TYPES.DRAW_RESPONSE:
        if (msg.accepted) {
          this.gameOver = true;
          this.drawOfferPending = false;
        }
        this._emit('drawResponse', { accepted: Boolean(msg.accepted) });
        break;
      case MESSAGE_TYPES.REMATCH_REQUEST:
        this.rematchRequestedRemote = true;
        if (this.rematchRequestedLocal) {
          this._performRematchReset();
        } else {
          this._emit('rematchRequest', { from: this.remoteSide });
        }
        break;
      case MESSAGE_TYPES.REMATCH_RESPONSE:
        if (msg.accepted) {
          this._performRematchReset();
        } else {
          this.rematchRequestedLocal = false;
          this._emit('rematchResponse', { accepted: false });
        }
        break;
      case MESSAGE_TYPES.LEAVE:
        this.stopHeartbeat();
        this.disconnected = true;
        this._emit('peerLeft', { reason: msg.reason || 'leave' });
        break;
      default:
        break;
    }
  }

  async _handleHello(msg) {
    if (this.role !== 'host') return;
    if (this.started) {
      await this._sendRawObject({ type: MESSAGE_TYPES.REJECT, reason: 'room_full' });
      return;
    }
    if (String(msg.roomCode || '') !== this.roomCode) {
      await this._sendRawObject({ type: MESSAGE_TYPES.REJECT, reason: 'wrong_pin' });
      this._emit('wrongPin', { attempted: String(msg.roomCode || '') });
      return;
    }

    this.opponentName = msg.name || 'Guest';
    let salt = null;
    if (this.enableEncryption && this.roomCode.length > 0) {
      try {
        salt = generateSaltBase64(16);
        this.sessionKey = await deriveKey(this.roomCode, salt);
        this.encrypted = true;
      } catch {
        this.sessionKey = null;
        this.encrypted = false;
        salt = null;
      }
    }

    await this._sendRawObject({
      type: MESSAGE_TYPES.WELCOME,
      version: PROTOCOL_VERSION,
      hostSide: 'w',
      guestSide: 'b',
      hostName: this.playerName,
      encrypted: this.encrypted,
      salt,
    });

    this.connected = true;
    this.started = true;
    this.lastRxAt = this.now();
    this.startHeartbeat();
    this._emit('ready', {
      role: this.role,
      side: this.localSide,
      opponentName: this.opponentName,
      encrypted: this.encrypted,
    });
  }

  async _handleWelcome(msg) {
    if (this.role !== 'guest') return;
    if (msg.guestSide && msg.guestSide !== 'b') {
      this._emit('error', { code: 'INVALID_ROLE', message: 'Host did not assign Guest to Black.' });
      return;
    }

    this.opponentName = msg.hostName || 'Host';
    if (msg.encrypted && msg.salt && this.enableEncryption) {
      try {
        this.sessionKey = await deriveKey(this.roomCode, msg.salt);
        this.encrypted = true;
      } catch {
        this._emit('error', { code: 'KEY_DERIVATION_FAILED', message: 'Could not derive session key.' });
        return;
      }
    } else {
      this.sessionKey = null;
      this.encrypted = false;
    }

    this.connected = true;
    this.started = true;
    this.lastRxAt = this.now();
    this.startHeartbeat();
    this._emit('ready', {
      role: this.role,
      side: this.localSide,
      opponentName: this.opponentName,
      encrypted: this.encrypted,
    });
  }

  _handleIncomingMove(msg) {
    if (!this.started || this.gameOver) return;
    if (this.chess.turn() !== this.remoteSide) {
      this._emit('illegalMove', { uci: msg.uci, reason: 'not_opponent_turn' });
      return;
    }
    const parsed = parseUci(msg.uci);
    if (!parsed) {
      this._emit('illegalMove', { uci: msg.uci, reason: 'malformed_uci' });
      return;
    }

    let applied;
    try {
      applied = this.chess.move(parsed);
    } catch {
      applied = null;
    }

    if (!applied) {
      this._emit('illegalMove', { uci: msg.uci, reason: 'illegal_move' });
      return;
    }

    if (msg.fen && msg.fen !== this.chess.fen()) {
      this._emit('desync', { expectedFen: msg.fen, actualFen: this.chess.fen(), uci: msg.uci });
      return;
    }

    if (typeof msg.seq === 'number' && msg.seq > this.seq) {
      this.seq = msg.seq;
    }
    if (this.chess.isGameOver()) {
      this.gameOver = true;
    }
    this._emit('move', { move: applied, uci: toUci(applied), fen: this.chess.fen(), by: this.remoteSide });
  }

  /**
   * Attempt and broadcast a local move. Validates turn and legality via chess.js.
   * @param {{ from: string, to: string, promotion?: string }} moveObj
   * @returns {Promise<object | null>}
   */
  async sendMove(moveObj) {
    if (!this.started || this.gameOver || this.disconnected) return null;
    if (this.chess.turn() !== this.localSide) return null;

    let applied;
    try {
      applied = this.chess.move(moveObj);
    } catch {
      return null;
    }
    if (!applied) return null;

    this.seq += 1;
    const uci = toUci(applied);
    const fen = this.chess.fen();
    if (this.chess.isGameOver()) {
      this.gameOver = true;
    }

    await this._sendRawObject({
      type: MESSAGE_TYPES.MOVE,
      uci,
      fen,
      seq: this.seq,
    });
    return applied;
  }

  async sendResign() {
    if (this.gameOver) return;
    this.gameOver = true;
    await this._sendRawObject({ type: MESSAGE_TYPES.RESIGN });
  }

  async offerDraw() {
    if (this.gameOver) return;
    await this._sendRawObject({ type: MESSAGE_TYPES.DRAW_OFFER });
  }

  async respondDraw(accepted) {
    this.drawOfferPending = false;
    if (accepted) {
      this.gameOver = true;
    }
    await this._sendRawObject({
      type: MESSAGE_TYPES.DRAW_RESPONSE,
      accepted: Boolean(accepted),
    });
  }

  async requestRematch() {
    this.rematchRequestedLocal = true;
    await this._sendRawObject({ type: MESSAGE_TYPES.REMATCH_REQUEST });
    if (this.rematchRequestedRemote) {
      this._performRematchReset();
    }
  }

  async respondRematch(accepted) {
    const yes = Boolean(accepted);
    await this._sendRawObject({
      type: MESSAGE_TYPES.REMATCH_RESPONSE,
      accepted: yes,
    });
    if (yes) {
      this._performRematchReset();
    } else {
      this.rematchRequestedRemote = false;
    }
  }

  _performRematchReset() {
    this.chess = new Chess();
    this.seq = 0;
    this.gameOver = false;
    this.drawOfferPending = false;
    this.rematchRequestedLocal = false;
    this.rematchRequestedRemote = false;
    // Host ALWAYS stays White ('w') and Guest stays Black ('b')
    this._emit('rematchStart', { side: this.localSide, fen: this.chess.fen() });
  }

  async sendLeave(reason = 'leave') {
    this.stopHeartbeat();
    try {
      await this._sendRawObject({ type: MESSAGE_TYPES.LEAVE, reason });
    } catch {
      // Ignore send errors while leaving
    }
  }

  startHeartbeat() {
    this.stopHeartbeat();
    if (this.heartbeatIntervalMs <= 0) return;
    this.heartbeatTimer = globalThis.setInterval(() => {
      void this.checkHeartbeat();
    }, this.heartbeatIntervalMs);
  }

  stopHeartbeat() {
    if (this.heartbeatTimer !== null) {
      globalThis.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  /**
   * Check elapsed silence since last peer traffic and send a ping if still healthy.
   * Exposed for deterministic timeout testing.
   */
  async checkHeartbeat() {
    if (this.destroyed || this.disconnected || !this.connected) return false;
    const elapsed = this.now() - this.lastRxAt;
    if (elapsed >= this.heartbeatTimeoutMs) {
      this.disconnected = true;
      this.stopHeartbeat();
      this._emit('disconnected', { reason: 'heartbeat_timeout', elapsedMs: elapsed });
      return false;
    }
    try {
      await this._sendRawObject({ type: MESSAGE_TYPES.PING, ts: this.now() });
    } catch {
      this.disconnected = true;
      this.stopHeartbeat();
      this._emit('disconnected', { reason: 'send_failed' });
      return false;
    }
    return true;
  }

  notifyTransportDisconnected(reason = 'disconnected') {
    if (this.disconnected || this.destroyed) return;
    this.disconnected = true;
    this.stopHeartbeat();
    this._emit('disconnected', { reason });
  }

  destroy() {
    this.destroyed = true;
    this.stopHeartbeat();
  }
}
