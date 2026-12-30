import '../styles/review.css';

import { t, getLanguage, toggleLanguage } from '../i18n/translations.js';
import { secureStorage } from '../security/crypto.js';
import { playSfx } from '../audio/sfx.js';
import { goBack, navigate, getCurrentRoute } from '../router.js';
import { createBoard } from '../ui/board.js';
import { renderClassBadgeHtml } from '../ui/classBadges.js';
import { getRecentGameById } from '../data/recentGames.js';
import {
  REVIEW_VERSION,
  CLASS_KEYS,
  CLASS_META,
  winPct,
  reviewCacheKey,
} from '../engine/review.js';

const BEST_ARROW_COLOR = '#76c043';
const ARROW_CLASSES = new Set(['inaccuracy', 'mistake', 'miss', 'blunder']);
const AUTO_PLAY_MS = 1050;
const AUTO_PLAY_REDUCED_MS = 1500;

const ICONS = {
  back: `<svg class="back-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>`,
  flip: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 21l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>`,
  arrow: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="19" x2="19" y2="5"/><polyline points="10 5 19 5 19 14"/></svg>`,
  book: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6.5A2.5 2.5 0 0 1 5.5 4H12v16H5.5A2.5 2.5 0 0 1 3 17.5z"/><path d="M21 6.5A2.5 2.5 0 0 0 18.5 4H12v16h6.5A2.5 2.5 0 0 0 21 17.5z"/></svg>`,
  // Playback icons — NEVER mirrored in RTL (always inside dir="ltr" bar)
  first: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="4" y="5" width="2.8" height="14" rx="1"/><polygon points="20 5 8.5 12 20 19"/></svg>`,
  prev: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="17 5 6 12 17 19"/></svg>`,
  play: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="7 4.5 19.5 12 7 19.5"/></svg>`,
  pause: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4.5" width="4.5" height="15" rx="1.2"/><rect x="13.5" y="4.5" width="4.5" height="15" rx="1.2"/></svg>`,
  next: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="7 5 18 12 7 19"/></svg>`,
  last: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="4 5 15.5 12 4 19"/><rect x="17.2" y="5" width="2.8" height="14" rx="1"/></svg>`,
  spark: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
};

// Preserved across same-route AR/EN language toggles so we never re-run analysis
let activeViewState = null;

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function prefersReducedMotion() {
  return Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

function isValidCachedResult(data, expectedMode) {
  return Boolean(
    data &&
      typeof data === 'object' &&
      data.version === REVIEW_VERSION &&
      data.mode === expectedMode &&
      Array.isArray(data.plies) &&
      data.plies.length > 0 &&
      typeof data.whiteAccuracy === 'number' &&
      typeof data.blackAccuracy === 'number' &&
      data.counts &&
      typeof data.counts === 'object'
  );
}

function formatEvalScore(ev, isBook) {
  if (isBook) {
    return t('review.evalBook');
  }
  if (!ev || typeof ev !== 'object') return '0.0';
  if (ev.mate !== null && ev.mate !== undefined && ev.mate !== 0) {
    const absM = Math.abs(Math.round(ev.mate));
    return ev.mate > 0 ? `+M${absM}` : `-M${absM}`;
  }
  const pawns = (ev.cp ?? 0) / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  const sign = pawns > 0 ? '+' : '';
  return `${sign}${pawns.toFixed(1)}`;
}

function formatEvalBarShort(ev, isBook) {
  if (isBook) return '—';
  if (!ev || typeof ev !== 'object') return '0.0';
  if (ev.mate !== null && ev.mate !== undefined && ev.mate !== 0) {
    const absM = Math.abs(Math.round(ev.mate));
    return `M${absM}`;
  }
  const pawns = (ev.cp ?? 0) / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  const absP = Math.abs(pawns);
  const formatted = absP >= 10 ? absP.toFixed(0) : absP.toFixed(1);
  return pawns > 0 ? `+${formatted}` : `-${formatted}`;
}

function getLocalizedOpening(opening) {
  if (!opening) return t('review.unknownOpening');
  const lang = getLanguage();
  return lang === 'ar'
    ? opening.nameAr || opening.nameEn || t('review.unknownOpening')
    : opening.nameEn || opening.nameAr || t('review.unknownOpening');
}

function bdiMove(san) {
  return `<bdi dir="ltr" class="notation">${escapeHtml(san)}</bdi>`;
}

/**
 * Lazy-loaded Post-Game Review screen (#/review?id=<gameId>).
 * Runs analysis in its own dedicated Web Worker, never the live game's worker.
 *
 * @param {HTMLElement} container
 * @param {{ id?: string } | null} params
 */
export function renderReview(container, params) {
  const gameId = params?.id ? String(params.id) : '';
  const game = getRecentGameById(gameId);

  if (!game) {
    void navigate('menu', null, { replace: true, skipGuard: true });
    return undefined;
  }

  // Reuse UI state on same-route language toggles
  const reuse = activeViewState && activeViewState.gameId === gameId;
  const state = reuse
    ? activeViewState
    : {
        gameId,
        orientation: game.playerSide === 'b' ? 'b' : 'w',
        plyIndex: 0, // -1 = starting position, 0..N-1 = after ply i
        showArrow: true,
        activeTab: 'review', // 'review' | 'summary'
        result: null,
        analysisError: null,
        loadingMode: null, // 'quick' | 'deep' | null
        progressCurrent: 0,
        progressTotal: game.movesUci.length,
        tooShort: game.movesUci.length < 2,
        worker: null,
        activeRequestId: null,
        onWorkerEvent: null,
        onWorkerError: null,
      };
  activeViewState = state;

  let mounted = true;
  let reqSeq = 0;
  let autoPlayTimer = null;
  let isPlaying = false;
  let draggingGraph = false;

  // Check cache only on fresh entry (prefer deep over quick)
  if (!state.tooShort && !state.result && !state.loadingMode) {
    const cachedDeep = secureStorage.get(reviewCacheKey(gameId, 'deep'));
    const cachedQuick = secureStorage.get(reviewCacheKey(gameId, 'quick'));
    if (isValidCachedResult(cachedDeep, 'deep')) {
      state.result = cachedDeep;
      state.plyIndex = 0;
    } else if (isValidCachedResult(cachedQuick, 'quick')) {
      state.result = cachedQuick;
      state.plyIndex = 0;
    }
  }

  const screen = document.createElement('section');
  screen.className = 'review-screen screen--entering';
  screen.setAttribute('aria-label', t('review.title'));

  screen.innerHTML = `
    <div class="review-shell">
      <div class="review-board-cluster" dir="ltr">
        <div
          class="eval-bar"
          dir="ltr"
          data-el="eval-bar"
          data-orientation="${state.orientation}"
          role="img"
          aria-label="${escapeHtml(t('review.evalBarAria', { score: '0.0' }))}"
        >
          <div class="eval-bar__fill" data-el="eval-fill"></div>
          <div class="eval-bar__midline" aria-hidden="true"></div>
          <span class="eval-bar__label eval-bar__label--top eval-bar__label--on-dark ltr" data-el="eval-label-top"></span>
          <span class="eval-bar__label eval-bar__label--bottom eval-bar__label--on-white ltr" data-el="eval-label-bottom">0.0</span>
        </div>
        <div class="review-board-slot" data-el="board-slot"></div>
      </div>

      <aside class="review-panel">
        <header class="review-topbar">
          <button
            type="button"
            class="icon-btn"
            data-action="back"
            aria-label="${escapeHtml(t('nav.back'))}"
          >
            ${ICONS.back}
          </button>
          <div class="review-opening" data-el="opening-badge">
            ${ICONS.book}
            <span class="review-opening__text" data-el="opening-text">${escapeHtml(t('review.openingLabel'))}</span>
          </div>
          <button
            type="button"
            class="icon-btn"
            data-action="flip"
            aria-label="${escapeHtml(t('review.flipBoard'))}"
            title="${escapeHtml(t('review.flipBoard'))}"
          >
            ${ICONS.flip}
          </button>
          <button
            type="button"
            class="icon-btn ${state.showArrow ? 'icon-btn--active' : 'icon-btn--muted'}"
            data-action="toggle-arrow"
            aria-pressed="${state.showArrow}"
            aria-label="${escapeHtml(state.showArrow ? t('review.hideArrow') : t('review.showArrow'))}"
            title="${escapeHtml(state.showArrow ? t('review.hideArrow') : t('review.showArrow'))}"
          >
            ${ICONS.arrow}
          </button>
          <button
            type="button"
            class="icon-btn"
            data-action="toggle-lang"
            aria-label="${escapeHtml(t('action.langSwitchAria'))}"
          >
            ${escapeHtml(t('action.langSwitch'))}
          </button>
        </header>

        <div class="review-tabs" role="tablist" aria-label="${escapeHtml(t('review.tabsAria'))}" data-el="tablist">
          <button
            type="button"
            role="tab"
            id="review-tab-btn"
            class="review-tab"
            data-tab="review"
            aria-selected="${state.activeTab === 'review'}"
            tabindex="${state.activeTab === 'review' ? '0' : '-1'}"
          >${escapeHtml(t('review.tabReview'))}</button>
          <button
            type="button"
            role="tab"
            id="summary-tab-btn"
            class="review-tab"
            data-tab="summary"
            aria-selected="${state.activeTab === 'summary'}"
            tabindex="${state.activeTab === 'summary' ? '0' : '-1'}"
          >${escapeHtml(t('review.tabSummary'))}</button>
        </div>

        <div class="review-state" data-el="state-box" hidden></div>

        <div
          class="review-tabpanel"
          role="tabpanel"
          id="review-tabpanel"
          aria-labelledby="review-tab-btn"
          data-panel="review"
          ${state.activeTab === 'review' ? '' : 'hidden'}
        >
          <div class="coach-card" data-el="coach-card"></div>
          <div class="deep-bar" data-el="deep-bar-review" hidden></div>
          <div class="review-moves" dir="ltr" data-el="move-list" aria-label="${escapeHtml(t('review.moveListAria'))}"></div>
        </div>

        <div
          class="review-tabpanel"
          role="tabpanel"
          id="summary-tabpanel"
          aria-labelledby="summary-tab-btn"
          data-panel="summary"
          ${state.activeTab === 'summary' ? '' : 'hidden'}
        >
          <div class="summary-scroll" data-el="summary-scroll"></div>
        </div>

        <nav class="review-playback" dir="ltr" aria-label="${escapeHtml(t('review.playbackAria'))}">
          <button type="button" class="playback-btn" data-nav="first" data-no-click-sfx="true" aria-label="${escapeHtml(t('review.firstMove'))}">
            ${ICONS.first}
          </button>
          <button type="button" class="playback-btn" data-nav="prev" data-no-click-sfx="true" aria-label="${escapeHtml(t('review.prevMove'))}">
            ${ICONS.prev}
          </button>
          <button type="button" class="playback-btn playback-btn--play" data-nav="play" data-no-click-sfx="true" aria-label="${escapeHtml(t('review.autoPlay'))}">
            ${ICONS.play}
          </button>
          <button type="button" class="playback-btn" data-nav="next" data-no-click-sfx="true" aria-label="${escapeHtml(t('review.nextMove'))}">
            ${ICONS.next}
          </button>
          <button type="button" class="playback-btn" data-nav="last" data-no-click-sfx="true" aria-label="${escapeHtml(t('review.lastMove'))}">
            ${ICONS.last}
          </button>
        </nav>
      </aside>
    </div>
  `;

  container.replaceChildren(screen);

  const boardSlot = screen.querySelector('[data-el="board-slot"]');
  const evalBarEl = screen.querySelector('[data-el="eval-bar"]');
  const evalFillEl = screen.querySelector('[data-el="eval-fill"]');
  const evalTopEl = screen.querySelector('[data-el="eval-label-top"]');
  const evalBottomEl = screen.querySelector('[data-el="eval-label-bottom"]');
  const openingTextEl = screen.querySelector('[data-el="opening-text"]');
  const arrowBtn = screen.querySelector('[data-action="toggle-arrow"]');
  const tablistEl = screen.querySelector('[data-el="tablist"]');
  const stateBoxEl = screen.querySelector('[data-el="state-box"]');
  const reviewPanelEl = screen.querySelector('[data-panel="review"]');
  const summaryPanelEl = screen.querySelector('[data-panel="summary"]');
  const coachCardEl = screen.querySelector('[data-el="coach-card"]');
  const deepBarReviewEl = screen.querySelector('[data-el="deep-bar-review"]');
  const moveListEl = screen.querySelector('[data-el="move-list"]');
  const summaryScrollEl = screen.querySelector('[data-el="summary-scroll"]');
  const firstBtn = screen.querySelector('[data-nav="first"]');
  const prevBtn = screen.querySelector('[data-nav="prev"]');
  const playBtn = screen.querySelector('[data-nav="play"]');
  const nextBtn = screen.querySelector('[data-nav="next"]');
  const lastBtn = screen.querySelector('[data-nav="last"]');

  const board = createBoard({
    fen: game.initialFen,
    orientation: state.orientation,
    interactive: false,
  });
  boardSlot.appendChild(board.el);

  function stopAutoPlay() {
    if (autoPlayTimer !== null) {
      globalThis.clearInterval(autoPlayTimer);
      autoPlayTimer = null;
    }
    if (isPlaying) {
      isPlaying = false;
      updatePlaybackButtons();
    }
  }

  function startAutoPlay() {
    if (!state.result) return;
    const total = state.result.plies.length;
    if (total === 0) return;
    if (state.plyIndex >= total - 1) {
      jumpToPly(-1, { silent: true });
    }
    isPlaying = true;
    updatePlaybackButtons();
    const delay = prefersReducedMotion() ? AUTO_PLAY_REDUCED_MS : AUTO_PLAY_MS;
    autoPlayTimer = globalThis.setInterval(() => {
      if (!mounted || !state.result) {
        stopAutoPlay();
        return;
      }
      if (state.plyIndex >= state.result.plies.length - 1) {
        stopAutoPlay();
        return;
      }
      jumpToPly(state.plyIndex + 1, { silent: false });
    }, delay);
  }

  function terminateWorker(sendCancel = true) {
    if (state.worker) {
      if (sendCancel && state.activeRequestId !== null) {
        try {
          state.worker.postMessage({ type: 'cancelAnalysis', id: state.activeRequestId });
        } catch {
          // Ignore if already closed
        }
      }
      state.worker.terminate();
      state.worker = null;
    }
    state.activeRequestId = null;
    state.onWorkerEvent = null;
    state.onWorkerError = null;
  }

  function handleWorkerMessage(msg) {
    if (!mounted) return;
    if (!msg || msg.id !== state.activeRequestId) return;

    if (msg.type === 'reviewProgress') {
      state.progressCurrent = msg.current;
      state.progressTotal = msg.total;
      updateProgressUI();
      return;
    }

    if (msg.type === 'reviewCancelled') {
      terminateWorker(false);
      state.loadingMode = null;
      if (state.result) {
        renderStateOrContent();
      }
      return;
    }

    if (msg.type === 'reviewError') {
      terminateWorker(false);
      state.loadingMode = null;
      state.analysisError = msg.message || t('review.errorDesc');
      renderStateOrContent();
      return;
    }

    if (msg.type === 'reviewComplete') {
      const res = msg.result;
      const doneMode = res?.mode === 'deep' ? 'deep' : 'quick';
      terminateWorker(false);
      state.loadingMode = null;
      state.analysisError = null;
      state.result = res;
      secureStorage.set(reviewCacheKey(gameId, doneMode), res);
      void secureStorage.flush();
      if (state.plyIndex >= res.plies.length) {
        state.plyIndex = 0;
      }
      renderStateOrContent();
    }
  }

  function handleWorkerError(err) {
    if (!mounted) return;
    terminateWorker(false);
    state.loadingMode = null;
    state.analysisError = err?.message || t('review.errorDesc');
    renderStateOrContent();
  }

  // Re-attach UI callbacks if a worker is already running (e.g. after AR/EN toggle)
  if (state.worker) {
    state.onWorkerEvent = handleWorkerMessage;
    state.onWorkerError = handleWorkerError;
  }

  function cancelDeepOrQuick() {
    if (!state.loadingMode) return;
    const wasDeep = state.loadingMode === 'deep' && state.result;
    terminateWorker(true);
    state.loadingMode = null;
    state.progressCurrent = 0;
    if (wasDeep) {
      // Keep the existing quick result intact
      renderReadyView();
    } else {
      goBack();
    }
  }

  function startAnalysis(mode) {
    stopAutoPlay();
    terminateWorker(true);

    const normalizedMode = mode === 'deep' ? 'deep' : 'quick';
    state.loadingMode = normalizedMode;
    state.analysisError = null;
    state.progressCurrent = 0;
    state.progressTotal = game.movesUci.length;

    renderStateOrContent();

    let nextWorker;
    try {
      nextWorker = new Worker(new URL('../engine/worker.js', import.meta.url), {
        type: 'module',
      });
    } catch (err) {
      state.loadingMode = null;
      state.analysisError = err instanceof Error ? err.message : String(err);
      renderStateOrContent();
      return;
    }

    reqSeq += 1;
    const requestId = `rev-${Date.now()}-${reqSeq}`;
    state.worker = nextWorker;
    state.activeRequestId = requestId;
    state.onWorkerEvent = handleWorkerMessage;
    state.onWorkerError = handleWorkerError;

    nextWorker.addEventListener('message', (event) => {
      state.onWorkerEvent?.(event.data);
    });

    nextWorker.addEventListener('error', (err) => {
      state.onWorkerError?.(err);
    });

    nextWorker.postMessage({
      type: 'analyzeGame',
      id: requestId,
      initialFen: game.initialFen,
      movesUci: game.movesUci,
      mode: normalizedMode,
    });
  }

  function updateProgressUI() {
    const cur = state.progressCurrent;
    const tot = Math.max(1, state.progressTotal);
    const labelKey = state.loadingMode === 'deep' ? 'review.analyzingDeep' : 'review.analyzing';
    const text = t(labelKey, { current: cur, total: tot });

    const mainProgress = stateBoxEl.querySelector('progress');
    const mainText = stateBoxEl.querySelector('[data-el="progress-text"]');
    if (mainProgress) {
      mainProgress.max = tot;
      mainProgress.value = cur;
    }
    if (mainText) mainText.textContent = text;

    const deepBarText = screen.querySelector('[data-el="deep-progress-text"]');
    const deepBarProg = screen.querySelector('[data-el="deep-progress-bar"]');
    if (deepBarText) deepBarText.textContent = text;
    if (deepBarProg) {
      deepBarProg.max = tot;
      deepBarProg.value = cur;
    }
  }

  function updateEvalBar() {
    evalBarEl.dataset.orientation = state.orientation;
    const res = state.result;
    let ev = { cp: 0, mate: null };
    let isBook = false;

    if (res && state.plyIndex >= 0 && res.plies[state.plyIndex]) {
      const ply = res.plies[state.plyIndex];
      isBook = ply.classification === 'book';
      ev = ply.evalAfter || { cp: 0, mate: null };
    }

    const whitePct = isBook ? 50 : winPct(ev);
    evalFillEl.style.blockSize = `${whitePct.toFixed(1)}%`;
    evalBarEl.classList.toggle('eval-bar--book', isBook);

    const shortLabel = formatEvalBarShort(ev, isBook);
    const ariaScore = formatEvalScore(ev, isBook);
    evalBarEl.setAttribute('aria-label', t('review.evalBarAria', { score: ariaScore }));

    const whiteLeading = whitePct >= 50;
    if (state.orientation === 'w') {
      // White fill rises from bottom
      evalBottomEl.textContent = whiteLeading ? shortLabel : '';
      evalBottomEl.className = 'eval-bar__label eval-bar__label--bottom eval-bar__label--on-white ltr';
      evalTopEl.textContent = whiteLeading ? '' : shortLabel;
      evalTopEl.className = 'eval-bar__label eval-bar__label--top eval-bar__label--on-dark ltr';
    } else {
      // Flipped: White fill drops from top
      evalTopEl.textContent = whiteLeading ? shortLabel : '';
      evalTopEl.className = 'eval-bar__label eval-bar__label--top eval-bar__label--on-white ltr';
      evalBottomEl.textContent = whiteLeading ? '' : shortLabel;
      evalBottomEl.className = 'eval-bar__label eval-bar__label--bottom eval-bar__label--on-dark ltr';
    }
  }

  function updateBoardOverlays() {
    const res = state.result;
    if (!res || state.plyIndex < 0 || !res.plies[state.plyIndex]) {
      board.setPosition(game.initialFen, {
        highlights: {},
        moveBadge: null,
        arrows: [],
      });
      return;
    }

    const ply = res.plies[state.plyIndex];
    const fromSq = ply.uci.slice(0, 2);
    const toSq = ply.uci.slice(2, 4);

    const arrows = [];
    if (
      state.showArrow &&
      ARROW_CLASSES.has(ply.classification) &&
      ply.bestMoveUci &&
      ply.bestMoveUci !== ply.uci &&
      ply.bestMoveUci.length >= 4
    ) {
      arrows.push({
        from: ply.bestMoveUci.slice(0, 2),
        to: ply.bestMoveUci.slice(2, 4),
        color: BEST_ARROW_COLOR,
      });
    }

    board.setPosition(ply.fenAfter, {
      highlights: { lastMove: { from: fromSq, to: toSq } },
      moveBadge: { square: toSq, type: ply.classification },
      arrows,
    });
  }

  function updateCoachCard() {
    const res = state.result;
    if (!res || state.plyIndex < 0 || !res.plies[state.plyIndex]) {
      coachCardEl.style.setProperty('--coach-color', '#81b64c');
      coachCardEl.innerHTML = `
        <div class="coach-card__body">
          <div class="coach-card__title">${escapeHtml(t('review.startPosition'))}</div>
          <div class="coach-card__desc">${escapeHtml(t('review.startHint'))}</div>
        </div>
        <div class="coach-card__meta">
          <span class="mode-badge ${res?.mode === 'deep' ? 'mode-badge--deep' : ''}" aria-label="${escapeHtml(
            t('review.modeBadgeAria', { mode: t(res?.mode === 'deep' ? 'review.modeDeep' : 'review.modeQuick') })
          )}">${escapeHtml(t(res?.mode === 'deep' ? 'review.modeDeep' : 'review.modeQuick'))}</span>
        </div>
      `;
      return;
    }

    const ply = res.plies[state.plyIndex];
    const cls = ply.classification;
    const meta = CLASS_META[cls] || CLASS_META.good;
    const label = t(`review.class.${cls}`);
    const isBook = cls === 'book';
    const showBest =
      ARROW_CLASSES.has(cls) && ply.bestMoveSan && ply.bestMoveUci !== ply.uci;

    let titleHtml;
    let descHtml;

    if (isBook) {
      const opName = getLocalizedOpening(ply.bookName || res.opening);
      titleHtml = `${escapeHtml(t('review.bookMoveOpening', { opening: opName }))}`;
      descHtml = `${bdiMove(ply.san)} · ${escapeHtml(t('review.msg.book'))}`;
    } else if (showBest) {
      titleHtml = escapeHtml(t('review.reason.withBest', { label, best: '___BEST___' })).replace(
        '___BEST___',
        bdiMove(ply.bestMoveSan)
      );
      descHtml = `${bdiMove(ply.san)} · ${escapeHtml(t(`review.msg.${cls}`))}`;
    } else {
      titleHtml = `${escapeHtml(label)} · ${bdiMove(ply.san)}`;
      descHtml = escapeHtml(t(`review.msg.${cls}`));
    }

    const evalText = formatEvalScore(ply.evalAfter, isBook);
    coachCardEl.style.setProperty('--coach-color', meta.color);
    coachCardEl.innerHTML = `
      ${renderClassBadgeHtml(cls, 'class-badge--lg')}
      <div class="coach-card__body">
        <div class="coach-card__title">${titleHtml}</div>
        <div class="coach-card__desc">${descHtml}</div>
      </div>
      <div class="coach-card__meta">
        <span class="mode-badge ltr">${escapeHtml(evalText)}</span>
      </div>
    `;
  }

  function renderDeepBars() {
    const res = state.result;
    if (!res) {
      deepBarReviewEl.hidden = true;
      return;
    }

    if (state.loadingMode === 'deep') {
      const cur = state.progressCurrent;
      const tot = Math.max(1, state.progressTotal);
      deepBarReviewEl.hidden = false;
      deepBarReviewEl.innerHTML = `
        <div class="deep-bar__progress-wrap">
          <progress class="review-progress review-progress--compact" max="${tot}" value="${cur}" aria-label="${escapeHtml(t('review.progressAria'))}"></progress>
          <span class="deep-bar__progress-text" data-el="deep-progress-text">${escapeHtml(t('review.analyzingDeep', { current: cur, total: tot }))}</span>
          <button type="button" class="deep-bar__btn" data-action="cancel-deep">${escapeHtml(t('review.cancelAnalysis'))}</button>
        </div>
      `;
      return;
    }

    if (res.mode === 'quick') {
      deepBarReviewEl.hidden = false;
      const errNote = state.analysisError
        ? ` — ${escapeHtml(t('review.errorTitle'))}`
        : '';
      deepBarReviewEl.innerHTML = `
        <span class="deep-bar__hint">${escapeHtml(t('review.deepHint'))}${errNote}</span>
        <button type="button" class="deep-bar__btn" data-action="run-deep">
          ${ICONS.spark}
          <span>${escapeHtml(t('review.deepBtn'))}</span>
        </button>
      `;
    } else {
      deepBarReviewEl.hidden = true;
    }
  }

  function renderMoveList() {
    const res = state.result;
    if (!res) {
      moveListEl.replaceChildren();
      return;
    }

    const rows = [];
    for (let i = 0; i < res.plies.length; i += 2) {
      const moveNum = Math.floor(i / 2) + 1;
      const wPly = res.plies[i];
      const bPly = res.plies[i + 1] || null;
      const wActive = state.plyIndex === i;
      const bActive = bPly && state.plyIndex === i + 1;

      const wBtn = `
        <button type="button" class="review-move-btn" data-ply="${i}" data-no-click-sfx="true" aria-current="${wActive ? 'true' : 'false'}">
          ${renderClassBadgeHtml(wPly.classification, 'class-badge--sm')}
          <span class="review-move-btn__san">${escapeHtml(wPly.san)}</span>
        </button>
      `;
      const bBtn = bPly
        ? `
          <button type="button" class="review-move-btn" data-ply="${i + 1}" data-no-click-sfx="true" aria-current="${bActive ? 'true' : 'false'}">
            ${renderClassBadgeHtml(bPly.classification, 'class-badge--sm')}
            <span class="review-move-btn__san">${escapeHtml(bPly.san)}</span>
          </button>
        `
        : `<span></span>`;

      rows.push(`
        <div class="review-move-row">
          <span class="review-move-row__num">${moveNum}.</span>
          ${wBtn}
          ${bBtn}
        </div>
      `);
    }

    moveListEl.innerHTML = rows.join('');
    scrollActiveMoveIntoView();
  }

  function syncActiveMoveHighlight() {
    moveListEl.querySelectorAll('.review-move-btn').forEach((btn) => {
      const ply = Number(btn.dataset.ply);
      btn.setAttribute('aria-current', ply === state.plyIndex ? 'true' : 'false');
    });
    scrollActiveMoveIntoView();
  }

  function scrollActiveMoveIntoView() {
    const active = moveListEl.querySelector('[aria-current="true"]');
    if (active) {
      active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }

  function buildAdvantageGraphSvg(res) {
    const width = 320;
    const height = 72;
    const padX = 4;
    const padY = 4;
    const plotW = width - padX * 2;
    const plotH = height - padY * 2;
    const midY = padY + plotH / 2;

    const totalPlies = res.plies.length;
    const points = [{ x: padX, y: midY, pct: 50, isBook: true }];
    for (let i = 0; i < totalPlies; i += 1) {
      const ply = res.plies[i];
      const isBook = ply.classification === 'book';
      const pct = isBook ? 50 : winPct(ply.evalAfter || { cp: 0, mate: null });
      const x = padX + ((i + 1) / Math.max(1, totalPlies)) * plotW;
      const y = padY + (1 - pct / 100) * plotH;
      points.push({ x, y, pct, isBook });
    }

    const linePath = points
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(height - padY).toFixed(1)} L ${padX} ${(height - padY).toFixed(1)} Z`;

    const cursorIdx = Math.max(0, Math.min(totalPlies, state.plyIndex + 1));
    const cursorPt = points[cursorIdx] || points[0];

    return `
      <svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true" data-el="graph-svg">
        <rect x="0" y="0" width="${width}" height="${height}" fill="#2b2a26" />
        <path d="${areaPath}" fill="rgba(240, 239, 233, 0.86)" />
        <line x1="${padX}" y1="${midY}" x2="${width - padX}" y2="${midY}" stroke="rgba(168, 136, 101, 0.5)" stroke-width="1" stroke-dasharray="3 3" />
        <path d="${linePath}" fill="none" stroke="rgba(226, 189, 107, 0.9)" stroke-width="1.6" />
        <line data-el="graph-cursor" x1="${cursorPt.x.toFixed(1)}" y1="0" x2="${cursorPt.x.toFixed(1)}" y2="${height}" stroke="#e2bd6b" stroke-width="2" />
        <circle data-el="graph-dot" cx="${cursorPt.x.toFixed(1)}" cy="${cursorPt.y.toFixed(1)}" r="3.6" fill="#e2bd6b" stroke="#1c1912" stroke-width="1.2" />
      </svg>
    `;
  }

  function updateGraphCursor() {
    const res = state.result;
    if (!res) return;
    const svg = summaryScrollEl.querySelector('[data-el="graph-svg"]');
    if (!svg) return;
    const width = 320;
    const height = 72;
    const padX = 4;
    const padY = 4;
    const plotW = width - padX * 2;
    const plotH = height - padY * 2;
    const totalPlies = res.plies.length;
    const idx = Math.max(0, Math.min(totalPlies, state.plyIndex + 1));

    let pct = 50;
    if (idx > 0) {
      const ply = res.plies[idx - 1];
      pct = ply.classification === 'book' ? 50 : winPct(ply.evalAfter || { cp: 0, mate: null });
    }
    const x = padX + (idx / Math.max(1, totalPlies)) * plotW;
    const y = padY + (1 - pct / 100) * plotH;

    const cursorLine = svg.querySelector('[data-el="graph-cursor"]');
    const dot = svg.querySelector('[data-el="graph-dot"]');
    if (cursorLine) {
      cursorLine.setAttribute('x1', x.toFixed(1));
      cursorLine.setAttribute('x2', x.toFixed(1));
    }
    if (dot) {
      dot.setAttribute('cx', x.toFixed(1));
      dot.setAttribute('cy', y.toFixed(1));
    }
  }

  function renderSummaryTab() {
    const res = state.result;
    if (!res) {
      summaryScrollEl.replaceChildren();
      return;
    }

    const modeLabel = t(res.mode === 'deep' ? 'review.modeDeep' : 'review.modeQuick');
    const modeCls = res.mode === 'deep' ? 'mode-badge mode-badge--deep' : 'mode-badge';

    const deepActionHtml =
      state.loadingMode === 'deep'
        ? `
          <div class="deep-bar">
            <div class="deep-bar__progress-wrap">
              <progress class="review-progress review-progress--compact" max="${Math.max(1, state.progressTotal)}" value="${state.progressCurrent}" aria-label="${escapeHtml(t('review.progressAria'))}"></progress>
              <span class="deep-bar__progress-text" data-el="deep-progress-text">${escapeHtml(t('review.analyzingDeep', { current: state.progressCurrent, total: state.progressTotal }))}</span>
              <button type="button" class="deep-bar__btn" data-action="cancel-deep">${escapeHtml(t('review.cancelAnalysis'))}</button>
            </div>
          </div>
        `
        : res.mode === 'quick'
          ? `
            <div class="deep-bar">
              <span class="deep-bar__hint">${escapeHtml(t('review.deepHint'))}</span>
              <button type="button" class="deep-bar__btn" data-action="run-deep">
                ${ICONS.spark}
                <span>${escapeHtml(t('review.deepBtn'))}</span>
              </button>
            </div>
          `
          : '';

    const breakdownRows = CLASS_KEYS.map((key) => {
      const wCount = res.counts?.w?.[key] ?? 0;
      const bCount = res.counts?.b?.[key] ?? 0;
      return `
        <tr>
          <td>
            <div class="breakdown-table__name">
              ${renderClassBadgeHtml(key, 'class-badge--sm')}
              <span>${escapeHtml(t(`review.class.${key}`))}</span>
            </div>
          </td>
          <td class="breakdown-table__count ${wCount > 0 ? 'breakdown-table__count--nonzero' : ''}">${wCount}</td>
          <td class="breakdown-table__count ${bCount > 0 ? 'breakdown-table__count--nonzero' : ''}">${bCount}</td>
        </tr>
      `;
    }).join('');

    summaryScrollEl.innerHTML = `
      <div class="accuracy-grid">
        <div class="accuracy-card">
          <div class="accuracy-card__side">
            <span class="player-bar__dot player-bar__dot--w" aria-hidden="true"></span>
            <span>${escapeHtml(t('review.white'))}</span>
          </div>
          <span class="accuracy-card__value ltr">${res.whiteAccuracy.toFixed(1)}%</span>
        </div>
        <div class="accuracy-card">
          <div class="accuracy-card__side">
            <span class="player-bar__dot player-bar__dot--b" aria-hidden="true"></span>
            <span>${escapeHtml(t('review.black'))}</span>
          </div>
          <span class="accuracy-card__value ltr">${res.blackAccuracy.toFixed(1)}%</span>
        </div>
      </div>

      <div class="eval-graph-card">
        <div class="eval-graph-card__head">
          <span class="eval-graph-card__title">${escapeHtml(t('review.graphTitle'))}</span>
          <span class="${modeCls}" aria-label="${escapeHtml(t('review.modeBadgeAria', { mode: modeLabel }))}">${escapeHtml(modeLabel)}</span>
        </div>
        <div
          class="eval-graph-wrap"
          data-el="eval-graph"
          role="slider"
          tabindex="0"
          aria-label="${escapeHtml(t('review.graphAria'))}"
          aria-valuemin="0"
          aria-valuemax="${res.plies.length}"
          aria-valuenow="${state.plyIndex + 1}"
        >
          ${buildAdvantageGraphSvg(res)}
        </div>
      </div>

      ${deepActionHtml}

      <div class="breakdown-card">
        <table class="breakdown-table" aria-label="${escapeHtml(t('review.breakdownTitle'))}">
          <thead>
            <tr>
              <th>${escapeHtml(t('review.breakdownTitle'))}</th>
              <th>${escapeHtml(t('review.white'))}</th>
              <th>${escapeHtml(t('review.black'))}</th>
            </tr>
          </thead>
          <tbody>${breakdownRows}</tbody>
        </table>
      </div>
    `;
  }

  function updatePlaybackButtons() {
    const res = state.result;
    const hasResult = Boolean(res && res.plies.length > 0);
    const total = hasResult ? res.plies.length : 0;

    firstBtn.disabled = !hasResult || state.plyIndex <= -1;
    prevBtn.disabled = !hasResult || state.plyIndex <= -1;
    playBtn.disabled = !hasResult;
    nextBtn.disabled = !hasResult || state.plyIndex >= total - 1;
    lastBtn.disabled = !hasResult || state.plyIndex >= total - 1;

    playBtn.innerHTML = isPlaying ? ICONS.pause : ICONS.play;
    playBtn.setAttribute('aria-label', isPlaying ? t('review.pause') : t('review.autoPlay'));
  }

  function jumpToPly(nextIdx, { silent = false } = {}) {
    const res = state.result;
    if (!res) return;
    const clamped = Math.max(-1, Math.min(res.plies.length - 1, nextIdx));
    const changed = clamped !== state.plyIndex;
    state.plyIndex = clamped;

    updateBoardOverlays();
    updateEvalBar();
    updateCoachCard();
    syncActiveMoveHighlight();
    updateGraphCursor();
    updatePlaybackButtons();

    const graphEl = summaryScrollEl.querySelector('[data-el="eval-graph"]');
    if (graphEl) graphEl.setAttribute('aria-valuenow', String(clamped + 1));

    if (changed && !silent && clamped >= 0) {
      const ply = res.plies[clamped];
      if (ply.san.includes('#')) playSfx('checkmate');
      else if (ply.san.includes('+')) playSfx('check');
      else if (ply.san.includes('=')) playSfx('promote');
      else if (ply.san.startsWith('O-O')) playSfx('castle');
      else if (ply.san.includes('x')) playSfx('capture');
      else playSfx('move');
    }
  }

  function switchTab(nextTab) {
    state.activeTab = nextTab === 'summary' ? 'summary' : 'review';
    const isReview = state.activeTab === 'review';

    tablistEl.querySelectorAll('[role="tab"]').forEach((tab) => {
      const selected = tab.dataset.tab === state.activeTab;
      tab.setAttribute('aria-selected', String(selected));
      tab.setAttribute('tabindex', selected ? '0' : '-1');
    });

    reviewPanelEl.hidden = !isReview;
    summaryPanelEl.hidden = isReview;

    if (!isReview) {
      updateGraphCursor();
    } else {
      scrollActiveMoveIntoView();
    }
  }

  function renderReadyView() {
    stateBoxEl.hidden = true;
    tablistEl.hidden = false;
    reviewPanelEl.hidden = state.activeTab !== 'review';
    summaryPanelEl.hidden = state.activeTab !== 'summary';

    const openingName = getLocalizedOpening(state.result?.opening);
    openingTextEl.textContent = openingName;
    openingTextEl.title = openingName;

    updateBoardOverlays();
    updateEvalBar();
    updateCoachCard();
    renderDeepBars();
    renderMoveList();
    renderSummaryTab();
    updatePlaybackButtons();
  }

  function renderStateOrContent() {
    if (state.tooShort) {
      tablistEl.hidden = true;
      reviewPanelEl.hidden = true;
      summaryPanelEl.hidden = true;
      stateBoxEl.hidden = false;
      stateBoxEl.innerHTML = `
        <h2 class="review-state__title">${escapeHtml(t('review.tooShortTitle'))}</h2>
        <p class="review-state__desc">${escapeHtml(t('review.tooShortDesc'))}</p>
        <button type="button" class="btn btn--primary" data-action="back-menu">${escapeHtml(t('review.backToMenu'))}</button>
      `;
      updateEvalBar();
      updatePlaybackButtons();
      return;
    }

    if (state.loadingMode === 'quick' || (state.loadingMode === 'deep' && !state.result)) {
      tablistEl.hidden = true;
      reviewPanelEl.hidden = true;
      summaryPanelEl.hidden = true;
      stateBoxEl.hidden = false;
      const tot = Math.max(1, state.progressTotal);
      const cur = state.progressCurrent;
      stateBoxEl.innerHTML = `
        <h2 class="review-state__title">${escapeHtml(t('review.title'))}</h2>
        <progress class="review-progress" max="${tot}" value="${cur}" aria-label="${escapeHtml(t('review.progressAria'))}"></progress>
        <p class="review-state__desc" data-el="progress-text" role="status" aria-live="polite">${escapeHtml(
          t(state.loadingMode === 'deep' ? 'review.analyzingDeep' : 'review.analyzing', { current: cur, total: tot })
        )}</p>
        <button type="button" class="btn btn--secondary" data-action="cancel-analysis">${escapeHtml(t('review.cancelAnalysis'))}</button>
      `;
      updateEvalBar();
      updatePlaybackButtons();
      return;
    }

    if (!state.result && state.analysisError) {
      tablistEl.hidden = true;
      reviewPanelEl.hidden = true;
      summaryPanelEl.hidden = true;
      stateBoxEl.hidden = false;
      stateBoxEl.innerHTML = `
        <h2 class="review-state__title">${escapeHtml(t('review.errorTitle'))}</h2>
        <p class="review-state__desc">${escapeHtml(t('review.errorDesc'))}</p>
        <div class="sheet__actions">
          <button type="button" class="btn btn--secondary" data-action="back-menu">${escapeHtml(t('review.backToMenu'))}</button>
          <button type="button" class="btn btn--primary" data-action="retry">${escapeHtml(t('review.retry'))}</button>
        </div>
      `;
      updateEvalBar();
      updatePlaybackButtons();
      return;
    }

    if (state.result) {
      renderReadyView();
      return;
    }

    // Should not normally hit here; kick off quick analysis
    startAnalysis('quick');
  }

  function handleGraphPointer(event, graphEl) {
    const res = state.result;
    if (!res || res.plies.length === 0) return;
    const rect = graphEl.getBoundingClientRect();
    if (rect.width <= 0) return;
    const rel = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const idx = Math.round(rel * res.plies.length) - 1;
    stopAutoPlay();
    jumpToPly(idx, { silent: draggingGraph });
  }

  screen.addEventListener('pointerdown', (event) => {
    const graphEl = event.target.closest('[data-el="eval-graph"]');
    if (!graphEl) return;
    draggingGraph = true;
    graphEl.setPointerCapture?.(event.pointerId);
    handleGraphPointer(event, graphEl);
  });

  screen.addEventListener('pointermove', (event) => {
    if (!draggingGraph) return;
    const graphEl = summaryScrollEl.querySelector('[data-el="eval-graph"]');
    if (!graphEl) return;
    handleGraphPointer(event, graphEl);
  });

  const endGraphDrag = () => {
    draggingGraph = false;
  };
  screen.addEventListener('pointerup', endGraphDrag);
  screen.addEventListener('pointercancel', endGraphDrag);

  screen.addEventListener('click', (event) => {
    const moveBtn = event.target.closest('[data-ply]');
    if (moveBtn) {
      stopAutoPlay();
      jumpToPly(Number(moveBtn.dataset.ply));
      return;
    }

    const tabBtn = event.target.closest('[data-tab]');
    if (tabBtn) {
      switchTab(tabBtn.dataset.tab);
      return;
    }

    const navBtn = event.target.closest('[data-nav]');
    if (navBtn && !navBtn.disabled) {
      const nav = navBtn.dataset.nav;
      if (nav === 'first') {
        stopAutoPlay();
        jumpToPly(-1);
      } else if (nav === 'prev') {
        stopAutoPlay();
        jumpToPly(state.plyIndex - 1);
      } else if (nav === 'play') {
        if (isPlaying) stopAutoPlay();
        else startAutoPlay();
      } else if (nav === 'next') {
        stopAutoPlay();
        jumpToPly(state.plyIndex + 1);
      } else if (nav === 'last') {
        stopAutoPlay();
        jumpToPly((state.result?.plies.length ?? 1) - 1);
      }
      return;
    }

    const actionBtn = event.target.closest('[data-action]');
    if (!actionBtn) return;
    const action = actionBtn.dataset.action;

    if (action === 'back') {
      stopAutoPlay();
      terminateWorker(true);
      goBack();
    } else if (action === 'back-menu') {
      stopAutoPlay();
      terminateWorker(true);
      void navigate('menu', null, { replace: true, skipGuard: true });
    } else if (action === 'flip') {
      state.orientation = state.orientation === 'w' ? 'b' : 'w';
      board.setOrientation(state.orientation);
      updateEvalBar();
    } else if (action === 'toggle-arrow') {
      state.showArrow = !state.showArrow;
      arrowBtn.classList.toggle('icon-btn--active', state.showArrow);
      arrowBtn.classList.toggle('icon-btn--muted', !state.showArrow);
      arrowBtn.setAttribute('aria-pressed', String(state.showArrow));
      const label = state.showArrow ? t('review.hideArrow') : t('review.showArrow');
      arrowBtn.setAttribute('aria-label', label);
      arrowBtn.setAttribute('title', label);
      updateBoardOverlays();
    } else if (action === 'toggle-lang') {
      toggleLanguage();
    } else if (action === 'run-deep') {
      startAnalysis('deep');
    } else if (action === 'cancel-deep') {
      cancelDeepOrQuick();
    } else if (action === 'cancel-analysis') {
      cancelDeepOrQuick();
    } else if (action === 'retry') {
      startAnalysis('quick');
    }
  });

  // Keyboard navigation: Left/Right arrows move plies; tablist supports arrow keys
  const handleKeyDown = (event) => {
    if (!mounted) return;
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (document.querySelector('dialog[open]')) return;

    if (tablistEl.contains(event.target) && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault();
      const nextTab = state.activeTab === 'review' ? 'summary' : 'review';
      switchTab(nextTab);
      const focused = tablistEl.querySelector(`[data-tab="${nextTab}"]`);
      focused?.focus();
      return;
    }

    if (!state.result) return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      stopAutoPlay();
      jumpToPly(state.plyIndex - 1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      stopAutoPlay();
      jumpToPly(state.plyIndex + 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      stopAutoPlay();
      jumpToPly(-1);
    } else if (event.key === 'End') {
      event.preventDefault();
      stopAutoPlay();
      jumpToPly(state.result.plies.length - 1);
    }
  };
  document.addEventListener('keydown', handleKeyDown);

  renderStateOrContent();

  return () => {
    mounted = false;
    stopAutoPlay();
    document.removeEventListener('keydown', handleKeyDown);
    if (getCurrentRoute() !== 'review') {
      terminateWorker(true);
      activeViewState = null;
    }
    board.destroy();
  };
}
