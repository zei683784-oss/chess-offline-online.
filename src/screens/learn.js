import { Chess } from 'chess.js';
import { t, toggleLanguage } from '../i18n/translations.js';
import { secureStorage } from '../security/crypto.js';
import { isSoundEnabled, toggleSound, playSfx, unlockAudio } from '../audio/sfx.js';
import { haptic } from '../audio/haptics.js';
import { goBack, setBeforeLeave, getCurrentRoute } from '../router.js';
import { createBoard } from '../ui/board.js';
import { showPromotionDialog } from '../ui/modal.js';
import {
  LEARN_SECTIONS,
  LEARN_LESSONS,
  getLessonsBySection,
  getLearnLessonById,
} from '../data/learnLessons.js';

export const LEARN_PROGRESS_KEY = 'learnProgress';

const ICONS = {
  back: `<svg class="back-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>`,
  check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`,
  soundOn: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`,
  soundOff: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`,
  hint: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z"/></svg>`,
  reset: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><polyline points="21 3 21 8 16 8"/></svg>`,
  next: `<svg class="menu-card__chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="color: currentColor;"><polyline points="9 18 15 12 9 6"/></svg>`,
};

let activeLessonId = null;

function getCompletedSet() {
  const saved = secureStorage.get(LEARN_PROGRESS_KEY);
  const ids = Array.isArray(saved?.completedIds) ? saved.completedIds : [];
  return new Set(ids);
}

function markCompleted(lessonId) {
  const set = getCompletedSet();
  set.add(lessonId);
  secureStorage.set(LEARN_PROGRESS_KEY, { completedIds: Array.from(set) });
  void secureStorage.flush();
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
 * Dedicated Learn Chess screen (rules, piece movement, special rules & basics).
 * @param {HTMLElement} container
 */
export function renderLearn(container) {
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

  function renderHome() {
    destroyActiveBoard();
    activeLessonId = null;
    setBeforeLeave(null);

    const completed = getCompletedSet();
    const totalCount = LEARN_LESSONS.length;
    const totalDone = LEARN_LESSONS.filter((l) => completed.has(l.id)).length;
    const overallPct = totalCount > 0 ? Math.round((totalDone / totalCount) * 100) : 0;

    const screen = document.createElement('section');
    screen.className = 'screen screen--entering';
    screen.setAttribute('aria-label', t('learn.title'));

    screen.innerHTML = `
      <div class="screen__inner">
        <header class="topbar">
          <button type="button" class="icon-btn" data-action="back" aria-label="${t('nav.back')}">
            ${ICONS.back}
          </button>
          <h1 class="topbar__title">${t('learn.title')}</h1>
          <button type="button" class="icon-btn" data-action="toggle-lang" aria-label="${t('action.langSwitchAria')}">
            ${t('action.langSwitch')}
          </button>
        </header>

        <div class="panel learn-summary">
          <div class="learn-summary__row">
            <span class="learn-summary__label">${t('learn.overallProgress', { done: totalDone, total: totalCount })}</span>
            <span class="badge badge--gold ltr">${overallPct}%</span>
          </div>
          <div class="learn-progress-track" aria-hidden="true">
            <div class="learn-progress-fill" style="inline-size: ${overallPct}%;"></div>
          </div>
        </div>

        <div class="learn-tiers">
          ${LEARN_SECTIONS.map((sec) => {
            const items = getLessonsBySection(sec.id);
            const doneCount = items.filter((l) => completed.has(l.id)).length;
            const pct = items.length > 0 ? Math.round((doneCount / items.length) * 100) : 0;
            return `
              <section class="tier-section" aria-labelledby="learn-sec-${sec.id}">
                <div class="tier-card">
                  <div class="tier-card__header">
                    <h2 id="learn-sec-${sec.id}" class="tier-card__title">${t(sec.titleKey)}</h2>
                    <span class="badge badge--gold ltr">${t('learn.tierProgress', {
                      done: doneCount,
                      total: items.length,
                    })}</span>
                  </div>
                  <p class="tier-card__desc">${t(sec.descKey)}</p>
                  <div class="learn-progress-track" aria-hidden="true">
                    <div class="learn-progress-fill" style="inline-size: ${pct}%;"></div>
                  </div>
                </div>

                <div class="lesson-list">
                  ${items
                    .map((item) => {
                      const done = completed.has(item.id);
                      return `
                        <button
                          type="button"
                          class="lesson-row ${done ? 'lesson-row--done' : ''}"
                          data-lesson-id="${item.id}"
                        >
                          <span class="lesson-row__body">
                            <span class="lesson-row__title">${t(item.titleKey)}</span>
                            <span class="lesson-row__desc">${t(item.descKey)}</span>
                          </span>
                          <span class="lesson-row__status">
                            <span class="badge">${t(`learn.type.${item.type}`)}</span>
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
              </section>
            `;
          }).join('')}
        </div>
      </div>
    `;

    container.replaceChildren(screen);

    screen.addEventListener('click', (event) => {
      const lessonBtn = event.target.closest('[data-lesson-id]');
      if (lessonBtn) {
        renderLesson(lessonBtn.dataset.lessonId);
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

  function renderLesson(lessonId) {
    const lesson = getLearnLessonById(lessonId);
    if (!lesson) {
      renderHome();
      return;
    }

    destroyActiveBoard();
    activeLessonId = lesson.id;

    setBeforeLeave(({ to }) => {
      if (to === 'learn') return true;
      renderHome();
      return false;
    });

    const lessonIndex = LEARN_LESSONS.findIndex((l) => l.id === lesson.id);
    const nextLesson = lessonIndex >= 0 && lessonIndex + 1 < LEARN_LESSONS.length ? LEARN_LESSONS[lessonIndex + 1] : null;
    const totalPlayerSteps = Math.ceil(lesson.solution.length / 2);

    const chess = new Chess(lesson.fen);
    let stepIndex = 0;
    let hintLevel = 0;
    let solved = false;
    let awaitingReply = false;
    let lastMove = null;
    let flashSquares = {};

    const soundOn = isSoundEnabled();

    const screen = document.createElement('section');
    screen.className = 'learn-player-screen screen--entering';
    screen.setAttribute('aria-label', t(lesson.titleKey));

    screen.innerHTML = `
      <div class="learn-player__inner">
        <header class="topbar game-topbar">
          <button type="button" class="icon-btn" data-action="back-home" aria-label="${t('nav.back')}">
            ${ICONS.back}
          </button>
          <div class="game-topbar__center">
            <h1 class="game-topbar__title">${t(lesson.titleKey)}</h1>
            <span class="badge badge--gold">${t(`learn.type.${lesson.type}`)}</span>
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
            <span class="badge ltr" data-el="step-badge" hidden></span>
          </div>
          <p class="learn-prompt__text" data-el="prompt-text"></p>
        </div>

        <div class="game-playfield" data-el="playfield"></div>

        <div class="learn-feedback" data-el="feedback" role="status" aria-live="polite" hidden></div>

        <div class="learn-explain" data-el="explain" hidden>
          <div class="learn-explain__title">${t('learn.completedBadge')}</div>
          <p>${t(lesson.explanationKey)}</p>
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
            <span>${nextLesson ? t('learn.next') : t('learn.doneList')}</span>
            ${nextLesson ? ICONS.next : ''}
          </button>
        </div>
      </div>
    `;

    container.replaceChildren(screen);

    const playfield = screen.querySelector('[data-el="playfield"]');
    const turnBadge = screen.querySelector('[data-el="turn-badge"]');
    const stepBadge = screen.querySelector('[data-el="step-badge"]');
    const promptText = screen.querySelector('[data-el="prompt-text"]');
    const feedbackEl = screen.querySelector('[data-el="feedback"]');
    const explainEl = screen.querySelector('[data-el="explain"]');
    const controlsEl = screen.querySelector('[data-el="controls"]');
    const nextBtn = screen.querySelector('[data-action="next"]');
    const hintBtn = screen.querySelector('[data-action="hint"]');

    function buildBoardHighlights() {
      const squares = { ...flashSquares };
      if (!solved && !awaitingReply) {
        if (lesson.section === 1 && lesson.highlightPiece && hintLevel === 0) {
          squares[lesson.highlightPiece] = 'gold';
        }
        const expectedUci = lesson.solution[stepIndex];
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

    function updateHeaderAndPrompt() {
      // UI Bug Fix: never show "Black's turn" after a lesson step or lesson is solved!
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
        const playerStepNum = Math.min(totalPlayerSteps, Math.floor(stepIndex / 2) + 1);
        if (totalPlayerSteps > 1) {
          stepBadge.hidden = false;
          stepBadge.textContent = t('learn.stepLabel', { current: playerStepNum, total: totalPlayerSteps });
        } else {
          stepBadge.hidden = true;
        }
      }

      const playerStepNum = Math.min(totalPlayerSteps, Math.floor(stepIndex / 2) + 1);
      if (Array.isArray(lesson.stepKeys) && lesson.stepKeys.length > 0 && !solved) {
        const key = lesson.stepKeys[Math.min(playerStepNum - 1, lesson.stepKeys.length - 1)];
        promptText.textContent = t(key);
      } else {
        promptText.textContent = t(lesson.descKey);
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

    function finishLessonSolved() {
      solved = true;
      awaitingReply = false;
      markCompleted(lesson.id);
      activeBoard.setInteractive(false);
      hintBtn.disabled = true;
      explainEl.hidden = false;
      nextBtn.hidden = false;
      controlsEl.classList.add('learn-controls--solved');
      setFeedback('', 'good');
      updateHeaderAndPrompt();
    }

    function resetLesson() {
      clearTimers();
      chess.load(lesson.fen);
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
      updateHeaderAndPrompt();
    }

    function handleMoveAttempt(moveObj) {
      if (solved || awaitingReply) return;

      const uciAttempt = toUci(moveObj);
      const expectedUci = lesson.solution[stepIndex];

      // Section 1 movement or Escaping Check: any legal move completes the lesson
      if (lesson.allowAnyLegalTarget || lesson.acceptAnyEscape) {
        const res = chess.move(moveObj);
        if (!res) return;
        lastMove = { from: res.from, to: res.to };
        playSfx('correct');
        haptic('light');
        flashTempSquare(res.to, 'good', 700);
        activeBoard.setPosition(chess.fen(), {
          highlights: buildBoardHighlights(),
          animateMove: { from: res.from, to: res.to },
        });
        finishLessonSolved();
        return;
      }

      // Basic Checkmate: accept any immediate legal checkmate
      let acceptedAsAltMate = false;
      if (lesson.acceptAnyMate && uciAttempt !== expectedUci) {
        const test = new Chess(chess.fen());
        const res = test.move(moveObj);
        if (res && test.isCheckmate()) {
          acceptedAsAltMate = true;
        }
      }

      if (uciAttempt !== expectedUci && !acceptedAsAltMate) {
        playSfx('wrong');
        haptic('error');
        flashTempSquare(moveObj.to, 'bad', 500);
        setFeedback(t('learn.tryAgain'), 'bad');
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

      if (acceptedAsAltMate || stepIndex + 1 >= lesson.solution.length) {
        finishLessonSolved();
        return;
      }

      // Auto-play scripted opponent reply
      stepIndex += 1;
      awaitingReply = true;
      activeBoard.setInteractive(false);
      setFeedback(t('learn.stepCorrect'), 'info');
      updateHeaderAndPrompt();

      const replyUci = lesson.solution[stepIndex];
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
        setFeedback('');
        if (stepIndex >= lesson.solution.length) {
          finishLessonSolved();
        } else {
          activeBoard.setInteractive(true);
          updateHeaderAndPrompt();
        }
      }, 460);
    }

    activeBoard = createBoard({
      fen: chess.fen(),
      orientation: lesson.orientation,
      interactive: true,
      highlights: buildBoardHighlights(),
      allowPiece:
        lesson.section === 1 && lesson.highlightPiece
          ? (sq) => sq === lesson.highlightPiece
          : null,
      onPromotionRequest: ({ color, choices }) => showPromotionDialog(color, choices),
      onMove: (moveObj) => handleMoveAttempt(moveObj),
    });

    playfield.appendChild(activeBoard.el);
    updateHeaderAndPrompt();

    screen.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;

      if (action === 'back-home') {
        renderHome();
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
        setFeedback(t(lesson.hintKey), 'info');
        activeBoard.setHighlights(buildBoardHighlights());
      } else if (action === 'reset') {
        resetLesson();
      } else if (action === 'next') {
        if (nextLesson) {
          renderLesson(nextLesson.id);
        } else {
          renderHome();
        }
      }
    });
  }

  if (activeLessonId && getLearnLessonById(activeLessonId)) {
    renderLesson(activeLessonId);
  } else {
    renderHome();
  }

  return () => {
    destroyActiveBoard();
    if (getCurrentRoute() !== 'learn') {
      setBeforeLeave(null);
      activeLessonId = null;
    }
  };
}
