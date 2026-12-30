import { Chess } from 'chess.js';
import { t, getLanguage, toggleLanguage } from '../i18n/translations.js';
import { secureStorage } from '../security/crypto.js';
import { isSoundEnabled, toggleSound, playSfx, unlockAudio, getAudioState } from '../audio/sfx.js';
import { haptic } from '../audio/haptics.js';
import { navigate, setBeforeLeave, getCurrentRoute } from '../router.js';
import { createBoard, getPieceSvg } from '../ui/board.js';
import { createHistoryPanel } from '../ui/history.js';
import { showConfirmDialog, showPromotionDialog, showGameOverDialog } from '../ui/modal.js';
import { resolveLevelConfig, pickRandomLegalMove } from '../engine/ai.js';
import { recordFinishedGame, extractMovesUci } from '../data/recentGames.js';

export const SAVED_GAME_KEY = 'savedGame';
const LAST_LEVEL_KEY = 'lastLevel';
const LAST_SIDE_KEY = 'lastSide';
const BOARD_SIDE_KEY = 'boardSide';
const MIN_THINK_MS = 350;
const GAME_OVER_DELAY_MS = 500;

const PIECE_MAT_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const START_COUNTS = { p: 8, n: 2, b: 2, r: 2, q: 1 };
const CAPTURE_ORDER = ['q', 'r', 'b', 'n', 'p'];

const ICONS = {
  back: `<svg class="back-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>`,
  soundOn: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`,
  soundOff: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`,
  undo: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg>`,
  restart: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><polyline points="21 3 21 8 16 8"/></svg>`,
  resign: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>`,
  draw: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="9" x2="19" y2="9"/><line x1="5" y1="15" x2="19" y2="15"/></svg>`,
};

// Preserved across same-route language re-renders so toggling AR/EN never resets a match
let activeSession = null;

function getBoardSidePref() {
  return secureStorage.get(BOARD_SIDE_KEY, 'left') === 'right' ? 'right' : 'left';
}

function getPanelDir() {
  return getLanguage() === 'ar' ? 'rtl' : 'ltr';
}

function resolveSide(sideChoice) {
  if (sideChoice === 'white' || sideChoice === 'w') return 'w';
  if (sideChoice === 'black' || sideChoice === 'b') return 'b';
  return Math.random() < 0.5 ? 'w' : 'b';
}

function findKingSquare(chess, color) {
  const board = chess.board();
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const p = board[r][c];
      if (p && p.type === 'k' && p.color === color) {
        return `${'abcdefgh'[c]}${8 - r}`;
      }
    }
  }
  return null;
}

function computeCapturedAndMaterial(chess) {
  const remaining = {
    w: { p: 0, n: 0, b: 0, r: 0, q: 0 },
    b: { p: 0, n: 0, b: 0, r: 0, q: 0 },
  };
  let whiteMat = 0;
  let blackMat = 0;

  const board = chess.board();
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const piece = board[r][c];
      if (!piece || piece.type === 'k') continue;
      remaining[piece.color][piece.type] += 1;
      const val = PIECE_MAT_VALUE[piece.type] || 0;
      if (piece.color === 'w') whiteMat += val;
      else blackMat += val;
    }
  }

  // Pieces captured BY White are missing Black pieces, and vice versa
  const capturedByWhite = [];
  const capturedByBlack = [];
  for (const type of CAPTURE_ORDER) {
    const missingBlack = Math.max(0, START_COUNTS[type] - remaining.b[type]);
    const missingWhite = Math.max(0, START_COUNTS[type] - remaining.w[type]);
    for (let i = 0; i < missingBlack; i += 1) capturedByWhite.push({ color: 'b', type });
    for (let i = 0; i < missingWhite; i += 1) capturedByBlack.push({ color: 'w', type });
  }

  return {
    capturedByWhite,
    capturedByBlack,
    diffForWhite: whiteMat - blackMat,
  };
}

function buildHighlights(chess) {
  const hist = chess.history({ verbose: true });
  const last = hist.length > 0 ? hist[hist.length - 1] : null;
  const kingInDanger = chess.inCheck() ? findKingSquare(chess, chess.turn()) : null;
  const isMate = chess.isCheckmate();
  return {
    lastMove: last ? { from: last.from, to: last.to } : null,
    checkSquare: isMate ? null : kingInDanger,
    checkmateSquare: isMate ? kingInDanger : null,
  };
}

function resolveEndCopy({ outcome, reasonCode, winner }) {
  const normOutcome = outcome === 'win' || outcome === 'loss' ? outcome : 'draw';
  const headline =
    normOutcome === 'win'
      ? t('game.youWin')
      : normOutcome === 'loss'
        ? t('game.youLose')
        : t('game.draw');

  let reason;
  switch (reasonCode) {
    case 'checkmate':
      reason = t('game.checkmate');
      break;
    case 'resign':
      reason = normOutcome === 'win' ? t('lan.opponentResigned') : t('game.resigned');
      break;
    case 'insufficient':
      reason = t('game.insufficient');
      break;
    case 'threefold':
      reason = t('game.threefold');
      break;
    case 'fiftyMove':
      reason = t('game.fiftyMove');
      break;
    case 'drawAgreed':
      reason = t('lan.drawAgreed');
      break;
    case 'stalemate':
    default:
      reason = t('game.stalemate');
      break;
  }

  const subtext =
    normOutcome === 'draw'
      ? t('game.overTitle')
      : winner === 'w'
        ? t('game.whiteWon')
        : t('game.blackWon');

  return {
    outcome: normOutcome,
    reasonCode: reasonCode || 'stalemate',
    winner: winner || null,
    headline,
    reason,
    subtext,
  };
}

function detectBoardEndMeta(chess, localSide) {
  if (!chess.isGameOver()) return null;
  if (chess.isCheckmate()) {
    const loser = chess.turn();
    const winner = loser === 'w' ? 'b' : 'w';
    const outcome = winner === localSide ? 'win' : 'loss';
    return { outcome, reasonCode: 'checkmate', winner };
  }
  if (chess.isInsufficientMaterial()) {
    return { outcome: 'draw', reasonCode: 'insufficient', winner: null };
  }
  if (chess.isThreefoldRepetition()) {
    return { outcome: 'draw', reasonCode: 'threefold', winner: null };
  }
  if (chess.isStalemate()) {
    return { outcome: 'draw', reasonCode: 'stalemate', winner: null };
  }
  return { outcome: 'draw', reasonCode: 'fiftyMove', winner: null };
}

function playEndFeedback(outcome) {
  const sfxName = outcome === 'win' ? 'win' : outcome === 'loss' ? 'lose' : 'draw';
  playSfx(sfxName);
  haptic(sfxName);
}

function playMoveAudioAndHaptic(chess, moveResult) {
  // Always let the last move/capture sound play, layering checkmate sting on mate
  if (moveResult?.captured) {
    playSfx('capture');
    haptic('capture');
  } else {
    playSfx('move');
    haptic('light');
  }
  if (chess.isCheckmate()) {
    playSfx('checkmate');
    haptic('checkmate');
  } else if (chess.inCheck()) {
    playSfx('check');
    haptic('check');
  }
}

function loadChessFromSaved(saved) {
  const chess = new Chess();
  if (saved?.pgn && typeof saved.pgn === 'string') {
    try {
      chess.loadPgn(saved.pgn);
      return chess;
    } catch {
      // Fallback to move array
    }
  }
  if (Array.isArray(saved?.moves)) {
    try {
      for (const san of saved.moves) {
        chess.move(san);
      }
      return chess;
    } catch {
      // Return empty board
    }
  }
  return new Chess();
}

function getSavedGame() {
  const saved = secureStorage.get(SAVED_GAME_KEY);
  if (!saved || typeof saved !== 'object') return null;
  if (!saved.pgn && (!Array.isArray(saved.moves) || saved.moves.length === 0)) return null;
  return saved;
}

function clearSavedGame() {
  secureStorage.remove(SAVED_GAME_KEY);
  void secureStorage.flush();
}

function saveCurrentGame(session) {
  const payload = {
    pgn: session.chess.pgn(),
    moves: session.chess.history(),
    options: { ...session.options },
    side: session.playerSide,
    startedAt: session.startedAt,
  };
  secureStorage.set(SAVED_GAME_KEY, payload);
}

/**
 * Full Game Screen against the offline minimax AI (running in a Web Worker).
 * @param {HTMLElement} container
 * @param {{ mode?: string, level?: string | number, side?: string, resume?: boolean, session?: object, transport?: object } | null} params
 */
export function renderGame(container, params) {
  if (params?.mode === 'lan' && params?.session && params?.transport) {
    return renderLanGame(container, params);
  }

  let session;

  if (params?.resume) {
    const saved = getSavedGame();
    if (saved) {
      const levelCfg = resolveLevelConfig(saved.options?.level ?? 'casual');
      session = {
        chess: loadChessFromSaved(saved),
        options: {
          mode: 'ai',
          level: levelCfg.id,
          selectedSide: saved.options?.selectedSide ?? (saved.side === 'b' ? 'black' : 'white'),
        },
        playerSide: saved.side === 'b' ? 'b' : 'w',
        startedAt: saved.startedAt || Date.now(),
        gameOver: false,
        gameOverMeta: null,
        gameOverShown: false,
        aiThinking: false,
      };
    }
  } else if (activeSession && params?.__sameSession) {
    session = activeSession;
  }

  if (
    !session &&
    activeSession &&
    !params?.restart &&
    !params?.resume &&
    params?.level === activeSession.options.level &&
    params?.side === activeSession.options.selectedSide
  ) {
    // Same-route language toggle re-render preserves live game state
    session = activeSession;
  }

  if (!session) {
    const levelCfg = resolveLevelConfig(params?.level ?? secureStorage.get(LAST_LEVEL_KEY, 'casual'));
    const requestedSide = params?.side ?? secureStorage.get(LAST_SIDE_KEY, 'white');
    const resolvedSide = resolveSide(requestedSide);

    secureStorage.set(LAST_LEVEL_KEY, levelCfg.id);
    secureStorage.set(LAST_SIDE_KEY, requestedSide);

    session = {
      chess: new Chess(),
      options: {
        mode: 'ai',
        level: levelCfg.id,
        selectedSide: requestedSide,
      },
      playerSide: resolvedSide,
      startedAt: Date.now(),
      gameOver: false,
      gameOverMeta: null,
      gameOverShown: false,
      aiThinking: false,
    };
  }

  activeSession = session;
  const aiSide = session.playerSide === 'w' ? 'b' : 'w';
  const levelConfig = resolveLevelConfig(session.options.level);
  const boardSide = getBoardSidePref();
  const panelDir = getPanelDir();

  let worker = null;
  let aiRequestId = 0;
  let aiDelayTimer = null;
  let aiTimeoutTimer = null;
  let gameOverTimer = null;
  let closeGameOver = null;
  let mounted = true;
  let confirmingLeave = false;

  const screen = document.createElement('section');
  screen.className = 'game-screen screen--entering';
  screen.setAttribute('aria-label', t('game.title'));

  const soundOn = isSoundEnabled();
  const topPlayerColor = aiSide;
  const bottomPlayerColor = session.playerSide;

  screen.innerHTML = `
    <div class="game-screen__inner" data-board-side="${boardSide}" dir="ltr">
      <div class="game-playfield" data-el="playfield"></div>

      <div class="game-panel" dir="${panelDir}">
        <header class="topbar game-topbar">
          <button
            type="button"
            class="icon-btn"
            data-action="back"
            aria-label="${t('nav.back')}"
          >
            ${ICONS.back}
          </button>
          <div class="game-topbar__center">
            <h1 class="game-topbar__title">${t('game.title')}</h1>
            <span class="badge badge--gold">${t(`level.${levelConfig.id}`)}</span>
          </div>
          <div class="topbar__group">
            <button
              type="button"
              class="icon-btn ${soundOn ? 'icon-btn--active' : 'icon-btn--muted'}"
              data-action="toggle-sound"
              data-no-click-sfx="true"
              aria-pressed="${soundOn}"
              aria-label="${soundOn ? t('action.soundOnAria') : t('action.soundOffAria')}"
            >
              ${soundOn ? ICONS.soundOn : ICONS.soundOff}
            </button>
            <button
              type="button"
              class="icon-btn"
              data-action="toggle-lang"
              aria-label="${t('action.langSwitchAria')}"
            >
              ${t('action.langSwitch')}
            </button>
          </div>
        </header>

        <div class="player-bar" data-bar="top">
          <div class="player-bar__meta">
            <span class="player-bar__dot player-bar__dot--${topPlayerColor}" aria-hidden="true"></span>
            <span class="player-bar__name">${t('game.ai', { level: t(`level.${levelConfig.id}`) })}</span>
            <span class="player-bar__thinking thinking-dots" data-el="opponent-thinking" hidden aria-hidden="true"><span></span><span></span><span></span></span>
          </div>
          <div class="player-bar__captured" data-captured="${topPlayerColor}"></div>
        </div>

        <div class="game-status" data-el="status" role="status" aria-live="polite"></div>

        <div class="game-history-slot" data-el="history-slot" style="display: contents;"></div>

        <div class="player-bar" data-bar="bottom">
          <div class="player-bar__meta">
            <span class="player-bar__dot player-bar__dot--${bottomPlayerColor}" aria-hidden="true"></span>
            <span class="player-bar__name">${t('game.you')}</span>
          </div>
          <div class="player-bar__captured" data-captured="${bottomPlayerColor}"></div>
        </div>

        <div class="game-controls" role="toolbar" aria-label="${t('game.title')}">
          <button type="button" class="ctrl-btn" data-action="undo" aria-label="${t('game.undo')}">
            ${ICONS.undo}
            <span class="ctrl-btn__label">${t('game.undo')}</span>
          </button>
          <button type="button" class="ctrl-btn" data-action="restart" aria-label="${t('game.restart')}">
            ${ICONS.restart}
            <span class="ctrl-btn__label">${t('game.restart')}</span>
          </button>
          <button type="button" class="ctrl-btn" data-action="resign" aria-label="${t('game.resign')}">
            ${ICONS.resign}
            <span class="ctrl-btn__label">${t('game.resign')}</span>
          </button>
        </div>
      </div>
    </div>
  `;

  container.replaceChildren(screen);

  const playfield = screen.querySelector('[data-el="playfield"]');
  const statusEl = screen.querySelector('[data-el="status"]');
  const opponentThinkingEl = screen.querySelector('[data-el="opponent-thinking"]');
  const undoBtn = screen.querySelector('[data-action="undo"]');
  const resignBtn = screen.querySelector('[data-action="resign"]');
  const historySlot = screen.querySelector('[data-el="history-slot"]');

  const historyPanel = createHistoryPanel();
  historySlot.replaceWith(historyPanel.el);

  const board = createBoard({
    fen: session.chess.fen(),
    orientation: session.playerSide,
    interactive: !session.gameOver && session.chess.turn() === session.playerSide,
    highlights: buildHighlights(session.chess),
    allowPiece: (_sq, piece) => piece.color === session.playerSide && !session.aiThinking && !session.gameOver,
    onPromotionRequest: ({ color, choices }) => showPromotionDialog(color, choices),
    onMove: (moveObj) => handlePlayerMove(moveObj),
  });
  playfield.appendChild(board.el);

  function clearGameOverTimer() {
    globalThis.clearTimeout(gameOverTimer);
    gameOverTimer = null;
  }

  function createWorker() {
    terminateWorker();
    try {
      worker = new Worker(new URL('../engine/worker.js', import.meta.url), {
        type: 'module',
      });
      worker.addEventListener('message', handleWorkerMessage);
      worker.addEventListener('error', () => {
        if (!mounted || !session.aiThinking) return;
        applyFallbackAiMove(aiRequestId);
      });
    } catch {
      worker = null;
    }
  }

  function terminateWorker() {
    globalThis.clearTimeout(aiDelayTimer);
    globalThis.clearTimeout(aiTimeoutTimer);
    aiDelayTimer = null;
    aiTimeoutTimer = null;
    if (worker) {
      worker.terminate();
      worker = null;
    }
  }

  function updateCapturedStrips() {
    const { capturedByWhite, capturedByBlack, diffForWhite } = computeCapturedAndMaterial(session.chess);

    const renderStrip = (color) => {
      const stripEl = screen.querySelector(`[data-captured="${color}"]`);
      if (!stripEl) return;
      const list = color === 'w' ? capturedByWhite : capturedByBlack;
      const adv = color === 'w' ? diffForWhite : -diffForWhite;
      const iconsHtml = list
        .map((p) => `<span class="captured-piece">${getPieceSvg(p.color, p.type)}</span>`)
        .join('');
      const diffHtml = adv > 0 ? `<span class="material-diff ltr">+${adv}</span>` : '';
      stripEl.innerHTML = iconsHtml + diffHtml;
    };

    renderStrip('w');
    renderStrip('b');
  }

  function updateStatusAndControls() {
    const chess = session.chess;
    const isPlayerTurn = chess.turn() === session.playerSide;

    statusEl.className = 'game-status';
    if (opponentThinkingEl) {
      opponentThinkingEl.hidden = !session.aiThinking || session.gameOver;
    }

    if (session.gameOver && session.gameOverMeta) {
      const copy = resolveEndCopy(session.gameOverMeta);
      statusEl.textContent = `${copy.headline} • ${copy.reason}`;
      statusEl.classList.add('game-status--turn');
    } else if (session.aiThinking) {
      statusEl.classList.add('game-status--thinking');
      statusEl.innerHTML = `
        <span>${t('game.aiThinking')}</span>
        <span class="thinking-dots" aria-hidden="true"><span></span><span></span><span></span></span>
      `;
    } else if (chess.inCheck()) {
      statusEl.classList.add('game-status--check');
      statusEl.textContent = `${t('game.check')} • ${isPlayerTurn ? t('game.yourTurn') : t('game.aiThinking')}`;
    } else {
      statusEl.classList.add('game-status--turn');
      statusEl.textContent = isPlayerTurn ? t('game.yourTurn') : t('game.aiThinking');
    }

    const canUndo =
      !session.aiThinking &&
      !session.gameOver &&
      session.chess.history().length >= (session.playerSide === 'b' ? 2 : 1);
    undoBtn.disabled = !canUndo;
    resignBtn.disabled = session.gameOver;
    board.setInteractive(!session.gameOver && !session.aiThinking && isPlayerTurn);
    historyPanel.setMoves(chess.history());
    updateCapturedStrips();
  }

  function ensureAiGameRecorded(outcome, reasonCode) {
    if (session.recordedGameId) return session.recordedGameId;
    const movesUci = extractMovesUci(session.chess);
    const rec = recordFinishedGame({
      mode: 'ai',
      level: levelConfig.id,
      playerSide: session.playerSide,
      result: outcome,
      resultReason: reasonCode || 'other',
      movesUci,
    });
    session.recordedGameId = rec.id;
    return rec.id;
  }

  function openGameOverModal(meta, { celebrate = true } = {}) {
    const copy = resolveEndCopy(meta);
    const gameId = ensureAiGameRecorded(copy.outcome, copy.reasonCode);
    session.gameOverMeta = {
      outcome: copy.outcome,
      reasonCode: copy.reasonCode,
      winner: copy.winner,
    };
    session.gameOverShown = true;
    closeGameOver?.();
    closeGameOver = showGameOverDialog({
      ...copy,
      celebrate,
      onReview: () => {
        activeSession = null;
        void navigate('review', { id: gameId }, { replace: true, skipGuard: true });
      },
      onRematch: () => startFreshMatch(),
      onMenu: () => {
        activeSession = null;
        void navigate('menu', null, { replace: true, skipGuard: true });
      },
    });
  }

  function scheduleGameOver(meta, { delayMs = GAME_OVER_DELAY_MS } = {}) {
    session.gameOver = true;
    session.aiThinking = false;
    session.gameOverMeta = meta;
    session.gameOverShown = false;
    clearSavedGame();
    updateStatusAndControls();

    clearGameOverTimer();
    gameOverTimer = globalThis.setTimeout(() => {
      gameOverTimer = null;
      if (!mounted || !session.gameOver) return;
      playEndFeedback(meta.outcome);
      openGameOverModal(meta, { celebrate: true });
    }, delayMs);
  }

  function evaluateGameOver() {
    const meta = detectBoardEndMeta(session.chess, session.playerSide);
    if (!meta) return false;
    scheduleGameOver(meta);
    return true;
  }

  function applyMoveAndUpdate(moveObj) {
    const result = session.chess.move(moveObj);
    if (!result) return null;

    board.setPosition(session.chess.fen(), {
      highlights: buildHighlights(session.chess),
      animateMove: { from: result.from, to: result.to },
    });

    playMoveAudioAndHaptic(session.chess, result);

    if (!evaluateGameOver()) {
      saveCurrentGame(session);
      updateStatusAndControls();
    }

    return result;
  }

  function handlePlayerMove(moveObj) {
    if (session.gameOver || session.aiThinking || session.chess.turn() !== session.playerSide) {
      return;
    }
    const applied = applyMoveAndUpdate(moveObj);
    if (!applied) return;
    if (!session.gameOver) {
      requestAiMove();
    }
  }

  function applyAiMove(move, requestId) {
    if (!mounted || requestId !== aiRequestId || session.gameOver) return;
    globalThis.clearTimeout(aiTimeoutTimer);
    aiTimeoutTimer = null;
    session.aiThinking = false;

    if (!move) {
      evaluateGameOver();
      updateStatusAndControls();
      return;
    }

    const applied = applyMoveAndUpdate(move);
    if (!applied) {
      const fallback = pickRandomLegalMove(session.chess.fen());
      if (fallback) applyMoveAndUpdate(fallback);
    }
  }

  function applyFallbackAiMove(requestId) {
    if (!mounted || requestId !== aiRequestId || session.gameOver) return;
    const fallback = pickRandomLegalMove(session.chess.fen());
    applyAiMove(fallback, requestId);
  }

  let aiRequestStart = 0;

  function getTargetThinkMs() {
    const minMs = levelConfig.thinkMinMs ?? MIN_THINK_MS;
    const maxMs = Math.max(minMs, levelConfig.thinkMaxMs ?? minMs);
    return minMs + Math.floor(Math.random() * (maxMs - minMs + 1));
  }

  function handleWorkerMessage(event) {
    const data = event.data;
    if (!data || data.id !== aiRequestId || !mounted || !session.aiThinking) {
      return;
    }
    const elapsed = Date.now() - aiRequestStart;
    const targetThinkMs = getTargetThinkMs();
    const waitMs = Math.max(0, targetThinkMs - elapsed);

    globalThis.clearTimeout(aiDelayTimer);
    aiDelayTimer = globalThis.setTimeout(() => {
      if (data.move) {
        applyAiMove(data.move, data.id);
      } else {
        applyFallbackAiMove(data.id);
      }
    }, waitMs);
  }

  function requestAiMove() {
    if (session.gameOver || session.chess.turn() !== aiSide) return;
    if (session.chess.isGameOver()) {
      evaluateGameOver();
      return;
    }

    aiRequestId += 1;
    const currentReqId = aiRequestId;
    aiRequestStart = Date.now();
    session.aiThinking = true;
    updateStatusAndControls();

    const safetyTimeoutMs = levelConfig.timeLimitMs + 2500;
    globalThis.clearTimeout(aiTimeoutTimer);
    aiTimeoutTimer = globalThis.setTimeout(() => {
      applyFallbackAiMove(currentReqId);
    }, safetyTimeoutMs);

    if (!worker) {
      createWorker();
    }

    if (worker) {
      worker.postMessage({
        id: currentReqId,
        fen: session.chess.fen(),
        history: session.chess.history(),
        level: levelConfig.id,
      });
    } else {
      aiDelayTimer = globalThis.setTimeout(() => {
        applyFallbackAiMove(currentReqId);
      }, MIN_THINK_MS);
    }
  }

  function handleUndo() {
    if (session.aiThinking || session.gameOver) return;
    const historyLen = session.chess.history().length;
    if (historyLen === 0) return;

    aiRequestId += 1;

    if (session.chess.turn() === session.playerSide && historyLen >= 2) {
      session.chess.undo();
      session.chess.undo();
    } else if (session.chess.turn() !== session.playerSide && historyLen >= 1) {
      session.chess.undo();
    } else {
      return;
    }

    board.setPosition(session.chess.fen(), { highlights: buildHighlights(session.chess) });
    if (session.chess.history().length > 0) {
      saveCurrentGame(session);
    } else {
      clearSavedGame();
    }
    updateStatusAndControls();
  }

  function startFreshMatch() {
    clearGameOverTimer();
    closeGameOver?.();
    closeGameOver = null;
    clearSavedGame();
    aiRequestId += 1;
    createWorker();

    activeSession = null;
    void navigate(
      'game',
      {
        mode: 'ai',
        level: session.options.level,
        side: session.options.selectedSide,
        restart: true,
      },
      { replace: true, skipGuard: true }
    );
  }

  async function confirmLeave() {
    if (session.gameOver || session.chess.history().length === 0 || confirmingLeave) return true;
    confirmingLeave = true;
    const res = await showConfirmDialog({
      title: t('game.leaveTitle'),
      message: t('game.leaveDesc'),
      confirmLabel: t('game.leaveConfirm'),
      cancelLabel: t('game.stay'),
    });
    confirmingLeave = false;
    if (res === 'confirm') {
      if (session.chess.history().length > 0) {
        saveCurrentGame(session);
        await secureStorage.flush();
      }
      activeSession = null;
      return true;
    }
    return false;
  }

  setBeforeLeave(async ({ to }) => {
    if (to === 'game') return true;
    return confirmLeave();
  });

  const handleVisibility = () => {
    if (!mounted || document.visibilityState !== 'visible') return;
    if (!session.gameOver && !session.aiThinking && session.chess.turn() === aiSide) {
      requestAiMove();
    }
  };
  document.addEventListener('visibilitychange', handleVisibility);

  screen.addEventListener('click', async (event) => {
    const btn = event.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'back') {
      const allowed = await confirmLeave();
      if (allowed) {
        activeSession = null;
        void navigate('menu', null, { replace: true, skipGuard: true });
      }
    } else if (action === 'toggle-lang') {
      toggleLanguage();
    } else if (action === 'toggle-sound') {
      unlockAudio();
      const active = toggleSound();
      btn.classList.toggle('icon-btn--active', active);
      btn.classList.toggle('icon-btn--muted', !active);
      btn.setAttribute('aria-pressed', String(active));
      btn.setAttribute('aria-label', active ? t('action.soundOnAria') : t('action.soundOffAria'));
      btn.innerHTML = active ? ICONS.soundOn : ICONS.soundOff;
      if (active) playSfx('click');
    } else if (action === 'undo') {
      handleUndo();
    } else if (action === 'restart') {
      const res = await showConfirmDialog({
        title: t('game.restartTitle'),
        message: t('game.restartDesc'),
        confirmLabel: t('game.restartConfirm'),
        cancelLabel: t('nav.cancel'),
        danger: true,
      });
      if (res === 'confirm') startFreshMatch();
    } else if (action === 'resign') {
      if (session.gameOver) return;
      const res = await showConfirmDialog({
        title: t('game.resignTitle'),
        message: t('game.resignDesc'),
        confirmLabel: t('game.resignConfirm'),
        cancelLabel: t('nav.cancel'),
        danger: true,
      });
      if (res === 'confirm') {
        aiRequestId += 1;
        scheduleGameOver({
          outcome: 'loss',
          reasonCode: 'resign',
          winner: session.playerSide === 'w' ? 'b' : 'w',
        });
      }
    }
  });

  if (import.meta.env.DEV) {
    window.__chessTest = {
      getAudioState,
      getGameState: () => ({
        gameOver: session.gameOver,
        meta: session.gameOverMeta,
        moves: session.chess.history(),
        turn: session.chess.turn(),
        playerSide: session.playerSide,
        boardSide: getBoardSidePref(),
      }),
      setMoves(sanList) {
        if (!Array.isArray(sanList)) return;
        aiRequestId += 1;
        session.aiThinking = false;
        session.chess = new Chess();
        for (const san of sanList) {
          session.chess.move(san);
        }
        board.setPosition(session.chess.fen(), { highlights: buildHighlights(session.chess) });
        updateStatusAndControls();
      },
      triggerEnd(kind) {
        aiRequestId += 1;
        session.aiThinking = false;
        const winSide = session.playerSide;
        const loseSide = winSide === 'w' ? 'b' : 'w';
        if (kind === 'win-checkmate') {
          session.chess = new Chess();
          // Scholar's mate (White wins)
          session.chess.move('e4');
          session.chess.move('e5');
          session.chess.move('Qh5');
          session.chess.move('Nc6');
          session.chess.move('Bc4');
          session.chess.move('Nf6');
          const m = session.chess.move('Qxf7#');
          session.playerSide = 'w';
          board.setOrientation('w');
          board.setPosition(session.chess.fen(), { highlights: buildHighlights(session.chess) });
          playMoveAudioAndHaptic(session.chess, m);
          evaluateGameOver();
        } else if (kind === 'loss-checkmate') {
          session.chess = new Chess();
          // Fool's mate (White loses)
          session.chess.move('f3');
          session.chess.move('e5');
          session.chess.move('g4');
          const m = session.chess.move('Qh4#');
          session.playerSide = 'w';
          board.setOrientation('w');
          board.setPosition(session.chess.fen(), { highlights: buildHighlights(session.chess) });
          playMoveAudioAndHaptic(session.chess, m);
          evaluateGameOver();
        } else if (kind === 'draw-stalemate') {
          scheduleGameOver({ outcome: 'draw', reasonCode: 'stalemate', winner: null });
        } else if (kind === 'draw-threefold') {
          scheduleGameOver({ outcome: 'draw', reasonCode: 'threefold', winner: null });
        } else if (kind === 'draw-fiftyMove') {
          scheduleGameOver({ outcome: 'draw', reasonCode: 'fiftyMove', winner: null });
        } else if (kind === 'draw-insufficient') {
          scheduleGameOver({ outcome: 'draw', reasonCode: 'insufficient', winner: null });
        } else if (kind === 'loss-resign') {
          scheduleGameOver({ outcome: 'loss', reasonCode: 'resign', winner: loseSide });
        } else if (kind === 'win-resign') {
          scheduleGameOver({ outcome: 'win', reasonCode: 'resign', winner: winSide });
        }
      },
    };
  }

  createWorker();
  updateStatusAndControls();

  if (!session.gameOver && session.chess.turn() === aiSide) {
    requestAiMove();
  } else if (session.gameOver && session.gameOverMeta) {
    if (session.gameOverShown) {
      openGameOverModal(session.gameOverMeta, { celebrate: false });
    } else {
      scheduleGameOver(session.gameOverMeta, { delayMs: GAME_OVER_DELAY_MS });
    }
  }

  return () => {
    mounted = false;
    session.aiThinking = false;
    clearGameOverTimer();
    terminateWorker();
    document.removeEventListener('visibilitychange', handleVisibility);
    closeGameOver?.();
    board.destroy();
    if (import.meta.env.DEV && window.__chessTest) {
      delete window.__chessTest;
    }
    if (getCurrentRoute() !== 'game') {
      setBeforeLeave(null);
      activeSession = null;
    }
  };
}

/**
 * Offline Wireless / Hotspot multiplayer match screen.
 * Host is ALWAYS White ('w') and moves first; Guest is ALWAYS Black ('b').
 */
function renderLanGame(container, params) {
  const { session: lanSession, transport } = params;
  const role = lanSession.role === 'guest' ? 'guest' : 'host';
  const localSide = role === 'host' ? 'w' : 'b';
  const opponentSide = localSide === 'w' ? 'b' : 'w';
  const soundOn = isSoundEnabled();
  const boardSide = getBoardSidePref();
  const panelDir = getPanelDir();

  let mounted = true;
  let confirmingLeave = false;
  let closeGameOver = null;
  let gameOverTimer = null;
  let drawDeclinedBanner = false;
  let rematchWaiting = Boolean(lanSession.rematchRequestedLocal && !lanSession.rematchRequestedRemote);
  let leavingConfirmed = false;

  const screen = document.createElement('section');
  screen.className = 'game-screen screen--entering';
  screen.setAttribute('aria-label', t('game.title'));

  screen.innerHTML = `
    <div class="game-screen__inner" data-board-side="${boardSide}" dir="ltr">
      <div class="game-playfield" data-el="playfield"></div>

      <div class="game-panel" dir="${panelDir}">
        <header class="topbar game-topbar">
          <button
            type="button"
            class="icon-btn"
            data-action="back"
            aria-label="${t('nav.back')}"
          >
            ${ICONS.back}
          </button>
          <div class="game-topbar__center">
            <h1 class="game-topbar__title">${t('game.title')}</h1>
            <div class="game-topbar__badges">
              <span class="badge badge--gold">${role === 'host' ? t('lan.badgeHost') : t('lan.badgeGuest')}</span>
              ${lanSession.encrypted ? `<span class="badge badge--success">${t('lan.encrypted')}</span>` : ''}
            </div>
          </div>
          <div class="topbar__group">
            <button
              type="button"
              class="icon-btn ${soundOn ? 'icon-btn--active' : 'icon-btn--muted'}"
              data-action="toggle-sound"
              data-no-click-sfx="true"
              aria-pressed="${soundOn}"
              aria-label="${soundOn ? t('action.soundOnAria') : t('action.soundOffAria')}"
            >
              ${soundOn ? ICONS.soundOn : ICONS.soundOff}
            </button>
            <button
              type="button"
              class="icon-btn"
              data-action="toggle-lang"
              aria-label="${t('action.langSwitchAria')}"
            >
              ${t('action.langSwitch')}
            </button>
          </div>
        </header>

        <div class="player-bar" data-bar="top">
          <div class="player-bar__meta">
            <span class="player-bar__dot player-bar__dot--${opponentSide}" aria-hidden="true"></span>
            <span class="player-bar__name">${lanSession.opponentName || t('lan.opponent')}</span>
            <span class="player-bar__thinking thinking-dots" data-el="opponent-thinking" hidden aria-hidden="true"><span></span><span></span><span></span></span>
          </div>
          <div class="player-bar__captured" data-captured="${opponentSide}"></div>
        </div>

        <div class="game-status" data-el="status" role="status" aria-live="polite"></div>

        <div class="game-history-slot" data-el="history-slot" style="display: contents;"></div>

        <div class="player-bar" data-bar="bottom">
          <div class="player-bar__meta">
            <span class="player-bar__dot player-bar__dot--${localSide}" aria-hidden="true"></span>
            <span class="player-bar__name">${t('game.you')}</span>
          </div>
          <div class="player-bar__captured" data-captured="${localSide}"></div>
        </div>

        <div class="game-controls" role="toolbar" aria-label="${t('game.title')}">
          <button type="button" class="ctrl-btn" data-action="undo" disabled aria-disabled="true" aria-label="${t('game.undo')}">
            ${ICONS.undo}
            <span class="ctrl-btn__label">${t('game.undo')}</span>
          </button>
          <button type="button" class="ctrl-btn" data-action="draw" aria-label="${t('lan.drawOffer')}">
            ${ICONS.draw}
            <span class="ctrl-btn__label">${t('lan.drawOffer')}</span>
          </button>
          <button type="button" class="ctrl-btn" data-action="resign" aria-label="${t('game.resign')}">
            ${ICONS.resign}
            <span class="ctrl-btn__label">${t('game.resign')}</span>
          </button>
        </div>
      </div>
    </div>
  `;

  container.replaceChildren(screen);

  const playfield = screen.querySelector('[data-el="playfield"]');
  const statusEl = screen.querySelector('[data-el="status"]');
  const opponentThinkingEl = screen.querySelector('[data-el="opponent-thinking"]');
  const drawBtn = screen.querySelector('[data-action="draw"]');
  const resignBtn = screen.querySelector('[data-action="resign"]');
  const historySlot = screen.querySelector('[data-el="history-slot"]');

  const historyPanel = createHistoryPanel();
  historySlot.replaceWith(historyPanel.el);

  const board = createBoard({
    fen: lanSession.chess.fen(),
    orientation: localSide,
    interactive: !lanSession.gameOver && !lanSession.disconnected && lanSession.chess.turn() === localSide,
    highlights: buildHighlights(lanSession.chess),
    allowPiece: (_sq, piece) =>
      piece.color === localSide &&
      !lanSession.gameOver &&
      !lanSession.disconnected &&
      lanSession.chess.turn() === localSide,
    onPromotionRequest: ({ color, choices }) => showPromotionDialog(color, choices),
    onMove: (moveObj) => {
      void handleLocalMove(moveObj);
    },
  });
  playfield.appendChild(board.el);

  function clearGameOverTimer() {
    globalThis.clearTimeout(gameOverTimer);
    gameOverTimer = null;
  }

  function updateCapturedStrips() {
    const { capturedByWhite, capturedByBlack, diffForWhite } = computeCapturedAndMaterial(lanSession.chess);
    const renderStrip = (color) => {
      const stripEl = screen.querySelector(`[data-captured="${color}"]`);
      if (!stripEl) return;
      const list = color === 'w' ? capturedByWhite : capturedByBlack;
      const adv = color === 'w' ? diffForWhite : -diffForWhite;
      const iconsHtml = list
        .map((p) => `<span class="captured-piece">${getPieceSvg(p.color, p.type)}</span>`)
        .join('');
      const diffHtml = adv > 0 ? `<span class="material-diff ltr">+${adv}</span>` : '';
      stripEl.innerHTML = iconsHtml + diffHtml;
    };
    renderStrip('w');
    renderStrip('b');
  }

  function updateUi() {
    const chess = lanSession.chess;
    const isMyTurn = chess.turn() === localSide;
    statusEl.className = 'game-status';
    if (opponentThinkingEl) {
      opponentThinkingEl.hidden =
        lanSession.gameOver || lanSession.disconnected || isMyTurn;
    }

    if (lanSession.disconnected) {
      statusEl.classList.add('game-status--check');
      statusEl.textContent = t('lan.disconnectedTitle');
    } else if (rematchWaiting) {
      statusEl.classList.add('game-status--thinking');
      statusEl.innerHTML = `<span>${t('lan.rematchWait')}</span><span class="thinking-dots" aria-hidden="true"><span></span><span></span><span></span></span>`;
    } else if (lanSession.gameOver && lanSession._uiGameOverMeta) {
      const copy = resolveEndCopy(lanSession._uiGameOverMeta);
      statusEl.classList.add('game-status--turn');
      statusEl.textContent = `${copy.headline} • ${copy.reason}`;
    } else if (drawDeclinedBanner) {
      statusEl.classList.add('game-status--turn');
      statusEl.textContent = t('lan.drawDeclined');
    } else if (chess.inCheck()) {
      statusEl.classList.add('game-status--check');
      statusEl.textContent = `${t('game.check')} • ${
        isMyTurn
          ? localSide === 'w'
            ? t('lan.yourTurnWhite')
            : t('lan.yourTurnBlack')
          : t('lan.waitingOpponentMove')
      }`;
    } else if (isMyTurn) {
      statusEl.classList.add('game-status--turn');
      statusEl.textContent = localSide === 'w' ? t('lan.yourTurnWhite') : t('lan.yourTurnBlack');
    } else {
      statusEl.classList.add('game-status--thinking');
      statusEl.innerHTML = `<span>${t('lan.waitingOpponentMove')}</span><span class="thinking-dots" aria-hidden="true"><span></span><span></span><span></span></span>`;
    }

    drawBtn.disabled = lanSession.gameOver || lanSession.disconnected;
    resignBtn.disabled = lanSession.gameOver || lanSession.disconnected;
    board.setInteractive(!lanSession.gameOver && !lanSession.disconnected && isMyTurn);
    historyPanel.setMoves(chess.history());
    updateCapturedStrips();
  }

  async function leaveToMenu() {
    if (leavingConfirmed) return;
    leavingConfirmed = true;
    clearGameOverTimer();
    closeGameOver?.();
    await lanSession.sendLeave();
    lanSession.destroy();
    await transport.stopAll();
    void navigate('menu', null, { replace: true, skipGuard: true });
  }

  async function leaveToReview(gameId) {
    if (leavingConfirmed) return;
    leavingConfirmed = true;
    clearGameOverTimer();
    closeGameOver?.();
    await lanSession.sendLeave();
    lanSession.destroy();
    await transport.stopAll();
    void navigate('review', { id: gameId }, { replace: true, skipGuard: true });
  }

  function ensureLanGameRecorded(outcome, reasonCode) {
    if (lanSession._recordedGameId) return lanSession._recordedGameId;
    const rec = recordFinishedGame({
      mode: 'lan',
      level: null,
      playerSide: localSide,
      result: outcome,
      resultReason: reasonCode || 'other',
      movesUci: extractMovesUci(lanSession.chess),
    });
    lanSession._recordedGameId = rec.id;
    return rec.id;
  }

  function openLanGameOver(meta, { celebrate = true } = {}) {
    const copy = resolveEndCopy(meta);
    const gameId = ensureLanGameRecorded(copy.outcome, copy.reasonCode);
    lanSession._uiGameOverMeta = {
      outcome: copy.outcome,
      reasonCode: copy.reasonCode,
      winner: copy.winner,
    };
    lanSession._uiGameOverShown = true;
    closeGameOver?.();
    closeGameOver = showGameOverDialog({
      ...copy,
      celebrate,
      onReview: () => {
        void leaveToReview(gameId);
      },
      onRematch: () => {
        rematchWaiting = true;
        updateUi();
        void lanSession.requestRematch();
      },
      onMenu: () => {
        void leaveToMenu();
      },
    });
  }

  function scheduleLanGameOver(meta, { delayMs = GAME_OVER_DELAY_MS } = {}) {
    lanSession.gameOver = true;
    lanSession._uiGameOverMeta = meta;
    lanSession._uiGameOverShown = false;
    updateUi();

    clearGameOverTimer();
    gameOverTimer = globalThis.setTimeout(() => {
      gameOverTimer = null;
      if (!mounted || !lanSession.gameOver) return;
      playEndFeedback(meta.outcome);
      openLanGameOver(meta, { celebrate: true });
    }, delayMs);
  }

  function checkBoardGameOver() {
    const meta = detectBoardEndMeta(lanSession.chess, localSide);
    if (!meta) return false;
    scheduleLanGameOver(meta);
    return true;
  }

  async function handleLocalMove(moveObj) {
    drawDeclinedBanner = false;
    const applied = await lanSession.sendMove(moveObj);
    if (!applied) return;

    board.setPosition(lanSession.chess.fen(), {
      highlights: buildHighlights(lanSession.chess),
      animateMove: { from: applied.from, to: applied.to },
    });
    playMoveAudioAndHaptic(lanSession.chess, applied);
    if (!checkBoardGameOver()) {
      updateUi();
    }
  }

  async function handleDisconnectModal(reasonText) {
    clearGameOverTimer();
    closeGameOver?.();
    updateUi();
    await showConfirmDialog({
      title: t('lan.disconnectedTitle'),
      message: reasonText || t('lan.disconnectedDesc'),
      confirmLabel: t('game.mainMenu'),
      cancelLabel: t('nav.close'),
    });
    if (mounted) {
      await leaveToMenu();
    }
  }

  lanSession.onEvent = async (evt) => {
    if (!mounted) return;
    if (evt.type === 'move') {
      drawDeclinedBanner = false;
      board.setPosition(lanSession.chess.fen(), {
        highlights: buildHighlights(lanSession.chess),
        animateMove: { from: evt.move.from, to: evt.move.to },
      });
      playMoveAudioAndHaptic(lanSession.chess, evt.move);
      if (!checkBoardGameOver()) {
        updateUi();
      }
    } else if (evt.type === 'resign') {
      scheduleLanGameOver({
        outcome: 'win',
        reasonCode: 'resign',
        winner: localSide,
      });
    } else if (evt.type === 'drawOffer') {
      const choice = await showConfirmDialog({
        title: t('lan.drawIncomingTitle'),
        message: t('lan.drawIncomingDesc'),
        confirmLabel: t('lan.drawAccept'),
        cancelLabel: t('lan.drawDecline'),
      });
      await lanSession.respondDraw(choice === 'confirm');
      if (choice === 'confirm') {
        scheduleLanGameOver({
          outcome: 'draw',
          reasonCode: 'drawAgreed',
          winner: null,
        });
      }
    } else if (evt.type === 'drawResponse') {
      if (evt.accepted) {
        scheduleLanGameOver({
          outcome: 'draw',
          reasonCode: 'drawAgreed',
          winner: null,
        });
      } else {
        drawDeclinedBanner = true;
        updateUi();
      }
    } else if (evt.type === 'rematchRequest') {
      clearGameOverTimer();
      closeGameOver?.();
      const choice = await showConfirmDialog({
        title: t('lan.rematchIncomingTitle'),
        message: t('lan.rematchIncomingDesc'),
        confirmLabel: t('lan.rematchAccept'),
        cancelLabel: t('lan.rematchDecline'),
      });
      await lanSession.respondRematch(choice === 'confirm');
    } else if (evt.type === 'rematchStart') {
      rematchWaiting = false;
      drawDeclinedBanner = false;
      lanSession._uiGameOverMeta = null;
      lanSession._uiGameOverShown = false;
      lanSession._recordedGameId = null;
      clearGameOverTimer();
      closeGameOver?.();
      board.setPosition(lanSession.chess.fen(), { highlights: {} });
      updateUi();
    } else if (evt.type === 'peerLeft' || evt.type === 'disconnected') {
      void handleDisconnectModal(t('lan.disconnectedDesc'));
    } else if (evt.type === 'desync') {
      void handleDisconnectModal(t('lan.desyncError'));
    }
  };

  void transport.clearListeners().then(() =>
    transport.onLanEvent((evt) => {
      if (!mounted) return;
      if (evt.type === 'message' && evt.data) {
        void lanSession.handleRawMessage(evt.data);
      } else if (evt.type === 'disconnected') {
        lanSession.notifyTransportDisconnected(evt.reason);
      }
    })
  );

  async function confirmLeaveLan() {
    if (confirmingLeave || leavingConfirmed) return true;
    confirmingLeave = true;
    const res = await showConfirmDialog({
      title: t('lan.leaveTitle'),
      message: t('lan.leaveDesc'),
      confirmLabel: t('lan.leaveConfirm'),
      cancelLabel: t('game.stay'),
      danger: true,
    });
    confirmingLeave = false;
    if (res === 'confirm') {
      leavingConfirmed = true;
      await lanSession.sendLeave();
      lanSession.destroy();
      await transport.stopAll();
      return true;
    }
    return false;
  }

  setBeforeLeave(async ({ to }) => {
    if (to === 'game') return true;
    return confirmLeaveLan();
  });

  screen.addEventListener('click', async (event) => {
    const btn = event.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'back') {
      const ok = await confirmLeaveLan();
      if (ok) {
        void navigate('menu', null, { replace: true, skipGuard: true });
      }
    } else if (action === 'toggle-lang') {
      toggleLanguage();
    } else if (action === 'toggle-sound') {
      unlockAudio();
      const active = toggleSound();
      btn.classList.toggle('icon-btn--active', active);
      btn.classList.toggle('icon-btn--muted', !active);
      btn.setAttribute('aria-pressed', String(active));
      btn.setAttribute('aria-label', active ? t('action.soundOnAria') : t('action.soundOffAria'));
      btn.innerHTML = active ? ICONS.soundOn : ICONS.soundOff;
      if (active) playSfx('click');
    } else if (action === 'draw') {
      if (lanSession.gameOver || lanSession.disconnected) return;
      const res = await showConfirmDialog({
        title: t('lan.drawOfferTitle'),
        message: t('lan.drawOfferDesc'),
        confirmLabel: t('lan.drawOfferSend'),
        cancelLabel: t('nav.cancel'),
      });
      if (res === 'confirm') {
        await lanSession.offerDraw();
      }
    } else if (action === 'resign') {
      if (lanSession.gameOver || lanSession.disconnected) return;
      const res = await showConfirmDialog({
        title: t('game.resignTitle'),
        message: t('game.resignDesc'),
        confirmLabel: t('game.resignConfirm'),
        cancelLabel: t('nav.cancel'),
        danger: true,
      });
      if (res === 'confirm') {
        await lanSession.sendResign();
        scheduleLanGameOver({
          outcome: 'loss',
          reasonCode: 'resign',
          winner: opponentSide,
        });
      }
    }
  });

  updateUi();
  if (lanSession.gameOver && lanSession._uiGameOverMeta) {
    if (lanSession._uiGameOverShown) {
      openLanGameOver(lanSession._uiGameOverMeta, { celebrate: false });
    } else {
      scheduleLanGameOver(lanSession._uiGameOverMeta, { delayMs: GAME_OVER_DELAY_MS });
    }
  }

  return () => {
    mounted = false;
    clearGameOverTimer();
    closeGameOver?.();
    board.destroy();
    if (getCurrentRoute() !== 'game') {
      setBeforeLeave(null);
      if (!leavingConfirmed) {
        lanSession.destroy();
        void transport.stopAll();
      }
    }
  };
}
