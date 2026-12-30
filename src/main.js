import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/screens.css';
import './styles/game.css';
import './styles/learn.css';
import './styles/multiplayer.css';

import { secureStorage } from './security/crypto.js';
import { initLanguage, onLanguageChange } from './i18n/translations.js';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { initSfx, playSfx, unlockAudio, bindAudioLifecycle } from './audio/sfx.js';
import { initHaptics, hapticTap } from './audio/haptics.js';
import { initRouter, onRouteChange, rerenderCurrentRoute } from './router.js';
import { renderSplash } from './screens/splash.js';
import { renderMenu } from './screens/menu.js';
import { renderGame } from './screens/game.js';
import { renderLearn } from './screens/learn.js';
import { renderTactics } from './screens/tactics.js';
import { renderMultiplayer } from './screens/multiplayer.js';
import { renderAbout } from './screens/about.js';
import { applyBoardTheme } from './ui/board.js';

const SCREENS = {
  splash: renderSplash,
  menu: renderMenu,
  game: renderGame,
  learn: renderLearn,
  tactics: renderTactics,
  multiplayer: renderMultiplayer,
  about: renderAbout,
};

let activeCleanup = null;
let mountSeq = 0;

function mountScreen(appRoot, route, params) {
  mountSeq += 1;
  const seq = mountSeq;
  if (typeof activeCleanup === 'function') {
    activeCleanup();
    activeCleanup = null;
  }

  if (route === 'review') {
    void import('./screens/review.js').then(({ renderReview }) => {
      if (seq !== mountSeq) return;
      const cleanup = renderReview(appRoot, params);
      if (typeof cleanup === 'function') {
        activeCleanup = cleanup;
      }
    });
    return;
  }

  const render = SCREENS[route] || renderMenu;
  const cleanup = render(appRoot, params);
  if (typeof cleanup === 'function') {
    activeCleanup = cleanup;
  }
}

function attachGlobalFeedback() {
  bindAudioLifecycle({
    addResumeListener(cb) {
      if (!Capacitor.isNativePlatform()) return null;
      return CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) cb();
      }).then((handle) => () => handle?.remove?.());
    },
  });

  document.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button || button.disabled || button.getAttribute('aria-disabled') === 'true') {
      return;
    }
    unlockAudio();
    if (!button.hasAttribute('data-no-click-sfx')) {
      hapticTap();
      playSfx('click');
    }
  });
}

async function bootstrap() {
  const appRoot = document.getElementById('app');
  if (!appRoot) return;

  await secureStorage.init();

  applyBoardTheme(secureStorage.get('boardTheme', 'classic-green'));
  initLanguage();
  initSfx();
  initHaptics();
  attachGlobalFeedback();

  onRouteChange((route, params) => {
    mountScreen(appRoot, route, params);
  });

  onLanguageChange(() => {
    rerenderCurrentRoute();
  });

  initRouter();
}

void bootstrap();
