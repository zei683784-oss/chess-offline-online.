import { Chess } from 'chess.js';
import { t, toggleLanguage } from '../i18n/translations.js';
import { secureStorage } from '../security/crypto.js';
import { isSoundEnabled, toggleSound, playSfx, unlockAudio } from '../audio/sfx.js';
import { haptic } from '../audio/haptics.js';
import { goBack, setBeforeLeave, getCurrentRoute } from '../router.js';
import { createBoard } from '../ui/board.js';
import { showPromotionDialog } from '../ui/modal.js';
import {
  TACTICS_CATEGORIES,
  TACTICS_PUZZLES,
  getPuzzlesByCategory,
  getPuzzleById,
} from '../data/tacticsPuzzles.js';
import { LEARN_PROGRESS_KEY } from './learn.js';

export const TACTICS_PROGRESS_KEY = 'tacticsProgress';

const ICONS = {
  back: `<svg class="back-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>`,
  check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`,
  soundOn: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`,
  soundOff: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`,
  hint: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z"/></svg>`,
  reset: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><polyline points="21 3 21 8 16 8"/></svg>`,
  next: `<svg class="menu-card__chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="color: currentColor;"><polyline points="9 18 15 12 9 6"/></svg>`,
  flame: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2s4 4 4 8a4 4 0 1 1-8 0c0-2 1-4 1-4s.5 2 2 2c0-2 1-4 1-6z"/></svg>`,
};

// Preserves view state across language re-renders inside #/tactics
let activeCategoryId = null;
let activePuzzleId = null;

function readProgress() {
  const saved = secureStorage.get(TACTICS_PROGRESS_KEY);
  const completedIds = new Set(Array.isArray(saved?.completedIds) ? saved.completedIds : []);
  let streak = typeof saved?.streak === 'number' && Number.isFinite(saved.streak) && saved.streak >= 0 ? Math.floor(saved.streak) : 0;

  // One-time safe migration: pull any legacy Tier 3 puzzle IDs from learnProgress
  const legacyLearn = secureStorage.get(LEARN_PROGRESS_KEY);
  const legacyIds = Array.isArray(legacyLearn?.completedIds) ? legacyLearn.completedIds : [];
  let migrated = false;
  for (const id of legacyIds) {
    if (TACTICS_PUZZLES.some((p) => p.id === id) && !completedIds.has(id)) {
      completedIds.add(id);
      migrated = true;
    }
  }
  if (migrated) {
    secureStorage.set(TACTICS_PROGRESS_KEY, { completedIds: Array.from(completedIds), streak });
    void secureStorage.flush();
  }

  return { completedIds, streak };
}

function saveProgress(completedIds, streak) {
  secureStorage.set(TACTICS_PROGRESS_KEY, {
    completedIds: Array.from(completedIds),
    streak: Math.max(0, Math.floor(streak)),
  });
  void secureStorage.flush();
}

function recordSolved(puzzleId, cleanAttempt) {
  const { completedIds, streak } = readProgress();
  const isNew = !completedIds.has(puzzleId);
  completedIds.add(puzzleId);
  const nextStreak = cleanAttempt || isNew ? streak + 1 : streak;
  saveProgress(completedIds, nextStreak);
  return { completedIds, streak: nextStreak };
}

function recordWrongAttempt() {
  const { completedIds } = readProgress();
  saveProgress(completedIds, 0);
}

function parseUci(uci) {
  return {
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: uci[4] || undefined,
  };
}

function toUci(moveObj) {
  return `${moveObj.from}${moveObj.to}${moveObj.promotion || ''}`;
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

/**
 * Dedicated Tactics & Puzzles screen (Hub + Category list + Landscape puzzle player).
 * @param {HTMLElement} container
 */
export function renderTactics(container) {
  let activeBoard = null;
  let replyTimer = null;
  let flashTimer = null;

  function clearTimers() {
    globalThis.clearTimeout(replyTimer);
    globalThis.clearTimeout(flashTimer);
    replyTimer = null;
    flashTimer = null;
  }

  function destroyActiveBoard() {
    clearTimers();
    if (activeBoard) {
      activeBoard.destroy();
      activeBoard = null;
    }
  }

  function renderHub() {
    destroyActiveBoard();
    activePuzzleId = null;
    activeCategoryId = null;
    setBeforeLeave(null);

    const { completedIds, streak } = readProgress();
    const totalCount = TACTICS_PUZZLES.length;
    const totalDone = TACTICS_PUZZLES.filter((p) => completedIds.has(p.id)).length;
    const overallPct = totalCount > 0 ? Math.round((totalDone / totalCount) * 100) : 0;

    const screen = document.createElement('section');
    screen.className = 'screen screen--entering';
    screen.setAttribute('aria-label', t('tactics.title'));

    screen.innerHTML = `
      <div class="screen__inner">
        <header class="topbar">
          <button type="button" class="icon-btn" data-action="back" aria-label="${t('nav.back')}">
            ${ICONS.back}
          </button>
          <h1 class="topbar__title">${t('tactics.title')}</h1>
          <button type="button" class="icon-btn" data-action="toggle-lang" aria-label="${t('action.langSwitchAria')}">
            ${t('action.langSwitch')}
          </button>
        </header>

        <div class="tactics-stats">
          <div class="panel tactics-stat-card">
            <div class="learn-summary__row">
              <span class="learn-summary__label">${t('tactics.overallSolved', { done: totalDone, total: totalCount })}</span>
              <span class="badge badge--gold ltr">${overallPct}%</span>
            </div>
            <div class="learn-progress-track" aria-hidden="true">
              <div class="learn-progress-fill" style="inline-size: ${overallPct}%;"></div>
            </div>
          </div>

          <div class="panel tactics-streak-card">
            <span class="tactics-streak-icon" aria-hidden="true">${ICONS.flame}</span>
            <div class="tactics-streak-body">
              <span class="tactics-streak-label">${t('tactics.streakLabel')}</span>
              <span class="tactics-streak-value ltr" data-el="streak-value">${streak}</span>
            </div>
          </div>
        </div>

        <div class="tactics-cat-grid">
          ${TACTICS_CATEGORIES.map((cat) => {
            const list = getPuzzlesByCategory(cat.id);
            const doneCount = list.filter((p) => completedIds.has(p.id)).length;
            const pct = list.length > 0 ? Math.round((doneCount / list.length) * 100) : 0;
            const complete = list.length > 0 && doneCount === list.length;
            return `
              <button
                type="button"
                class="tier-card tier-card--btn ${complete ? 'lesson-row--done' : ''}"
                data-category-id="${cat.id}"
              >
                <div class="tier-card__header">
                  <span class="tier-card__title">${t(cat.titleKey)}</span>
                  <span class="badge ${complete ? 'badge--success' : 'badge--gold'} ltr">${doneCount}/${list.length}</span>
                </div>
                <span class="tier-card__desc">${t(cat.descKey)}</span>
                <div class="learn-progress-track" aria-hidden="true">
                  <div class="learn-progress-fill" style="inline-size: ${pct}%;"></div>
                </div>
              </button>
            `;
          }).join('')}
        </div>
      </div>
    `;

    container.replaceChildren(screen);

    screen.addEventListener('click', (event) => {
      const catBtn = event.target.closest('[data-category-id]');
      if (catBtn) {
        renderCategory(catBtn.dataset.categoryId);
        return;
      }
      const actionBtn = event.target.closest('[data-action]');
      if (!actionBtn) return;
      if (actionBtn.dataset.action === 'back') {
        goBack();
      } else if (actionBtn.dataset.action === 'toggle-lang') {
        toggleLanguage();
      }
    });
  }

  function renderCategory(categoryId) {
    const cat = TACTICS_CATEGORIES.find((c) => c.id === categoryId);
    if (!cat) {
      renderHub();
      return;
    }

    destroyActiveBoard();
    activeCategoryId = cat.id;
    activePuzzleId = null;

    setBeforeLeave(({ to }) => {
      if (to === 'tactics') return true;
      renderHub();
      return false;
    });

    const { completedIds } = readProgress();
    const puzzles = getPuzzlesByCategory(cat.id);
    const doneCount = puzzles.filter((p) => completedIds.has(p.id)).length;
    const pct = puzzles.length > 0 ? Math.round((doneCount / puzzles.length) * 100) : 0;

    const screen = document.createElement('section');
    screen.className = 'screen screen--entering';
    screen.setAttribute('aria-label', t(cat.titleKey));

    screen.innerHTML = `
      <div class="screen__inner">
        <header class="topbar">
          <button type="button" class="icon-btn" data-action="back-hub" aria-label="${t('nav.back')}">
            ${ICONS.back}
          </button>
          <h1 class="topbar__title">${t(cat.titleKey)}</h1>
          <button type="button" class="icon-btn" data-action="toggle-lang" aria-label="${t('action.langSwitchAria')}">
            ${t('action.langSwitch')}
          </button>
        </header>

        <div class="panel learn-summary">
          <div class="learn-summary__row">
            <span class="tier-card__desc">${t(cat.descKey)}</span>
            <span class="badge badge--gold ltr">${doneCount}/${puzzles.length}</span>
          </div>
          <div class="learn-progress-track" aria-hidden="true">
            <div class="learn-progress-fill" style="inline-size: ${pct}%;"></div>
          </div>
        </div>

        <div class="lesson-list">
          ${puzzles
            .map((p, idx) => {
              const done = completedIds.has(p.id);
              return `
                <button
                  type="button"
                  class="lesson-row ${done ? 'lesson-row--done' : ''}"
                  data-puzzle-id="${p.id}"
                >
                  <span class="lesson-row__body">
                    <span class="lesson-row__title">
                      <span class="ltr">#${idx + 1}</span> · ${t(p.titleKey)}
                    </span>
                    <span class="lesson-row__desc">${t(p.descKey)}</span>
                  </span>
                  <span class="lesson-row__status">
                    <span class="badge">${p.orientation === 'w' ? t('learn.whiteToMove') : t('learn.blackToMove')}</span>
                    ${
                      done
                        ? `<span class="lesson-check" aria-label="${t('learn.completed')}">${ICONS.check}</span>`
                        : ''
                    }
                  </span>
                </button>
              `;
            })
            .join('')}
        </div>
      </div>
    `;

    container.replaceChildren(screen);

    screen.addEventListener('click', (event) => {
      const pBtn = event.target.closest('[data-puzzle-id]');
      if (pBtn) {
        renderPuzzle(pBtn.dataset.puzzleId);
        return;
      }
      const actionBtn = event.target.closest('[data-action]');
      if (!actionBtn) return;
      if (actionBtn.dataset.action === 'back-hub') {
        renderHub();
      } else if (actionBtn.dataset.action === 'toggle-lang') {
        toggleLanguage();
      }
    });
  }

  function renderPuzzle(puzzleId) {
    const puzzle = getPuzzleById(puzzleId);
    if (!puzzle) {
      renderHub();
      return;
    }

    destroyActiveBoard();
    activePuzzleId = puzzle.id;
    activeCategoryId = puzzle.category;

    setBeforeLeave(({ to }) => {
      if (to === 'tactics') return true;
      renderCategory(puzzle.category);
      return false;
    });

    const catPuzzles = getPuzzlesByCategory(puzzle.category);
    const idxInCat = catPuzzles.findIndex((p) => p.id === puzzle.id);
    const nextPuzzleInCat = idxInCat >= 0 && idxInCat + 1 < catPuzzles.length ? catPuzzles[idxInCat + 1] : null;
    const globalIdx = TACTICS_PUZZLES.findIndex((p) => p.id === puzzle.id);
    const nextPuzzle = nextPuzzleInCat || (globalIdx >= 0 && globalIdx + 1 < TACTICS_PUZZLES.length ? TACTICS_PUZZLES[globalIdx + 1] : null);
    const totalPlayerSteps = Math.ceil(puzzle.solution.length / 2);

    const chess = new Chess(puzzle.fen);
    let stepIndex = 0;
    let hintLevel = 0;
    let solved = false;
    let awaitingReply = false;
    let madeMistake = false;
    let lastMove = null;
    let flashSquares = {};
    let currentStreak = readProgress().streak;

    const soundOn = isSoundEnabled();

    const screen = document.createElement('section');
    screen.className = 'learn-player-screen screen--entering';
    screen.setAttribute('aria-label', t(puzzle.titleKey));

    screen.innerHTML = `
      <div class="learn-player__inner">
        <header class="topbar game-topbar">
          <button type="button" class="icon-btn" data-action="back-cat" aria-label="${t('nav.back')}">
            ${ICONS.back}
          </button>
          <div class="game-topbar__center">
            <h1 class="game-topbar__title">${t(puzzle.titleKey)}</h1>
            <span class="badge badge--gold">${t(`tactics.cat.${puzzle.category}`)}</span>
          </div>
          <div class="topbar__group">
            <button type="button" class="icon-btn" data-action="toggle-lang" aria-label="${t('action.langSwitchAria')}">
              ${t('action.langSwitch')}
            </button>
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
          </div>
        </header>

        <div class="learn-prompt">
          <div class="learn-prompt__meta">
            <span class="badge badge--gold" data-el="turn-badge"></span>
            <span class="badge ltr" data-el="streak-badge"></span>
            <span class="badge ltr" data-el="step-badge" hidden></span>
          </div>
          <p class="learn-prompt__text">${t(puzzle.descKey)}</p>
        </div>

        <div class="game-playfield" data-el="playfield"></div>

        <div class="learn-feedback" data-el="feedback" role="status" aria-live="polite" hidden></div>

        <div class="learn-explain" data-el="explain" hidden>
          <div class="learn-explain__title">${t('learn.completedBadge')}</div>
          <p>${t(puzzle.explanationKey)}</p>
        </div>

        <div class="learn-controls" data-el="controls">
          <button type="button" class="btn btn--secondary" data-action="hint">
            ${ICONS.hint}
            <span>${t('learn.hint')}</span>
          </button>
          <button type="button" class="btn btn--secondary" data-action="reset">
            ${ICONS.reset}
            <span>${t('learn.reset')}</span>
          </button>
          <button type="button" class="btn btn--primary" data-action="next" hidden>
            <span>${nextPuzzle ? t('tactics.nextPuzzle') : t('tactics.backToHub')}</span>
            ${nextPuzzle ? ICONS.next : ''}
          </button>
        </div>
      </div>
    `;

    container.replaceChildren(screen);

    const playfield = screen.querySelector('[data-el="playfield"]');
    const turnBadge = screen.querySelector('[data-el="turn-badge"]');
    const streakBadge = screen.querySelector('[data-el="streak-badge"]');
    const stepBadge = screen.querySelector('[data-el="step-badge"]');
    const feedbackEl = screen.querySelector('[data-el="feedback"]');
    const explainEl = screen.querySelector('[data-el="explain"]');
    const controlsEl = screen.querySelector('[data-el="controls"]');
    const nextBtn = screen.querySelector('[data-action="next"]');
    const hintBtn = screen.querySelector('[data-action="hint"]');

    function buildBoardHighlights() {
      const squares = { ...flashSquares };
      if (!solved && !awaitingReply) {
        const expectedUci = puzzle.solution[stepIndex];
        if (expectedUci && hintLevel >= 1) {
          const parsed = parseUci(expectedUci);
          squares[parsed.from] = 'gold';
          if (hintLevel >= 2) {
            squares[parsed.to] = 'good';
          }
        }
      }
      const checkSquare = chess.inCheck() ? findKingSquare(chess, chess.turn()) : null;
      return {
        lastMove,
        checkSquare,
        squares,
      };
    }

    function setFeedback(text, tone = 'info') {
      if (!text) {
        feedbackEl.hidden = true;
        feedbackEl.textContent = '';
        feedbackEl.className = 'learn-feedback';
        return;
      }
      feedbackEl.hidden = false;
      feedbackEl.textContent = text;
      feedbackEl.className = `learn-feedback learn-feedback--${tone}`;
    }

    function updateStatusBadges() {
      streakBadge.textContent = t('tactics.streakBadge', { count: currentStreak });
      if (solved) {
        turnBadge.textContent = t('learn.completedBadge');
        turnBadge.className = 'badge badge--success';
        stepBadge.hidden = true;
      } else if (awaitingReply) {
        turnBadge.textContent = t('learn.replying');
        turnBadge.className = 'badge';
        stepBadge.hidden = true;
      } else {
        turnBadge.textContent = chess.turn() === 'w' ? t('learn.whiteToMove') : t('learn.blackToMove');
        turnBadge.className = 'badge badge--gold';
        if (totalPlayerSteps > 1) {
          const playerStepNum = Math.min(totalPlayerSteps, Math.floor(stepIndex / 2) + 1);
          stepBadge.hidden = false;
          stepBadge.textContent = t('learn.stepLabel', { current: playerStepNum, total: totalPlayerSteps });
        } else {
          stepBadge.hidden = true;
        }
      }
    }

    function flashTempSquare(sq, tone, durationMs = 450) {
      globalThis.clearTimeout(flashTimer);
      flashSquares = { [sq]: tone };
      activeBoard.setHighlights(buildBoardHighlights());
      flashTimer = globalThis.setTimeout(() => {
        flashSquares = {};
        activeBoard?.setHighlights(buildBoardHighlights());
      }, durationMs);
    }

    function finishPuzzleSolved() {
      solved = true;
      awaitingReply = false;
      const updated = recordSolved(puzzle.id, !madeMistake);
      currentStreak = updated.streak;
      activeBoard.setInteractive(false);
      hintBtn.disabled = true;
      explainEl.hidden = false;
      nextBtn.hidden = false;
      controlsEl.classList.add('learn-controls--solved');
      setFeedback('', 'good');
      updateStatusBadges();
    }

    function resetPuzzle() {
      clearTimers();
      chess.load(puzzle.fen);
      stepIndex = 0;
      hintLevel = 0;
      solved = false;
      awaitingReply = false;
      lastMove = null;
      flashSquares = {};
      hintBtn.disabled = false;
      explainEl.hidden = true;
      nextBtn.hidden = true;
      controlsEl.classList.remove('learn-controls--solved');
      setFeedback('');
      activeBoard.setPosition(chess.fen(), { highlights: buildBoardHighlights() });
      activeBoard.setInteractive(true);
      updateStatusBadges();
    }

    function handleMoveAttempt(moveObj) {
      if (solved || awaitingReply) return;

      const uciAttempt = toUci(moveObj);
      const expectedUci = puzzle.solution[stepIndex];

      // Mate-in-1 (and final mating move of Mate-in-2): accept exact move OR any immediate legal checkmate
      let acceptedAsAltMate = false;
      const canAcceptAltMate =
        Boolean(puzzle.acceptAnyMate) ||
        (Boolean(puzzle.requiresMateAtEnd) && stepIndex === puzzle.solution.length - 1);

      if (canAcceptAltMate && uciAttempt !== expectedUci) {
        const test = new Chess(chess.fen());
        const res = test.move(moveObj);
        if (res && test.isCheckmate()) {
          acceptedAsAltMate = true;
        }
      }

      if (uciAttempt !== expectedUci && !acceptedAsAltMate) {
        madeMistake = true;
        currentStreak = 0;
        recordWrongAttempt();
        playSfx('wrong');
        haptic('error');
        flashTempSquare(moveObj.to, 'bad', 500);
        setFeedback(t('learn.tryAgain'), 'bad');
        updateStatusBadges();
        return;
      }

      const applied = chess.move(moveObj);
      if (!applied) return;

      lastMove = { from: applied.from, to: applied.to };
      hintLevel = 0;
      playSfx(applied.captured ? 'capture' : 'correct');
      haptic(applied.captured ? 'capture' : 'light');

      activeBoard.setPosition(chess.fen(), {
        highlights: buildBoardHighlights(),
        animateMove: { from: applied.from, to: applied.to },
      });
      flashTempSquare(applied.to, 'good', 550);

      if (acceptedAsAltMate || stepIndex + 1 >= puzzle.solution.length) {
        finishPuzzleSolved();
        return;
      }

      // Multi-move tactic: auto-play scripted opponent reply after ~450ms
      stepIndex += 1;
      awaitingReply = true;
      activeBoard.setInteractive(false);
      setFeedback(t('tactics.keepGoing'), 'info');
      updateStatusBadges();

      const replyUci = puzzle.solution[stepIndex];
      replyTimer = globalThis.setTimeout(() => {
        const replyParsed = parseUci(replyUci);
        const replyRes = chess.move(replyParsed);
        if (replyRes) {
          lastMove = { from: replyRes.from, to: replyRes.to };
          playSfx(replyRes.captured ? 'capture' : 'move');
          activeBoard.setPosition(chess.fen(), {
            highlights: buildBoardHighlights(),
            animateMove: { from: replyRes.from, to: replyRes.to },
          });
        }
        stepIndex += 1;
        awaitingReply = false;
        setFeedback(t('tactics.yourTurnFinish'), 'info');
        if (stepIndex >= puzzle.solution.length) {
          finishPuzzleSolved();
        } else {
          activeBoard.setInteractive(true);
          updateStatusBadges();
        }
      }, 450);
    }

    activeBoard = createBoard({
      fen: chess.fen(),
      orientation: puzzle.orientation,
      interactive: true,
      highlights: buildBoardHighlights(),
      onPromotionRequest: ({ color, choices }) => showPromotionDialog(color, choices),
      onMove: (moveObj) => handleMoveAttempt(moveObj),
    });

    playfield.appendChild(activeBoard.el);
    updateStatusBadges();

    screen.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;

      if (action === 'back-cat') {
        renderCategory(puzzle.category);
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
      } else if (action === 'hint') {
        if (solved || awaitingReply) return;
        hintLevel = Math.min(2, hintLevel + 1);
        setFeedback(t(puzzle.hintKey), 'info');
        activeBoard.setHighlights(buildBoardHighlights());
      } else if (action === 'reset') {
        resetPuzzle();
      } else if (action === 'next') {
        if (nextPuzzle) {
          renderPuzzle(nextPuzzle.id);
        } else {
          renderHub();
        }
      }
    });
  }

  if (activePuzzleId && getPuzzleById(activePuzzleId)) {
    renderPuzzle(activePuzzleId);
  } else if (activeCategoryId) {
    renderCategory(activeCategoryId);
  } else {
    renderHub();
  }

  return () => {
    destroyActiveBoard();
    if (getCurrentRoute() !== 'tactics') {
      setBeforeLeave(null);
      activePuzzleId = null;
      activeCategoryId = null;
    }
  };
}
