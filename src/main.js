import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/screens.css';

import { secureStorage } from './security/crypto.js';
import { initLanguage, onLanguageChange } from './i18n/translations.js';
import { initSfx, playSfx, unlockAudio } from './audio/sfx.js';
import { initHaptics, hapticTap } from './audio/haptics.js';
import { initRouter, onRouteChange, rerenderCurrentRoute } from './router.js';
import { renderSplash } from './screens/splash.js';
import { renderMenu } from './screens/menu.js';
import { renderGame } from './screens/game.js';
import { renderLearn } from './screens/learn.js';
import { renderAbout } from './screens/about.js';

const SCREENS = {
  splash: renderSplash,
  menu: renderMenu,
  game: renderGame,
  learn: renderLearn,
  about: renderAbout,
};

let activeCleanup = null;

function mountScreen(appRoot, route, params) {
  if (typeof activeCleanup === 'function') {
    activeCleanup();
    activeCleanup = null;
  }
  const render = SCREENS[route] || renderMenu;
  const cleanup = render(appRoot, params);
  if (typeof cleanup === 'function') {
    activeCleanup = cleanup;
  }
}

function attachGlobalFeedback() {
  // Unlock Web Audio on the first pointer/key gesture
  const unlockOnce = () => {
    unlockAudio();
  };
  document.addEventListener('pointerdown', unlockOnce, { once: true, passive: true });
  document.addEventListener('keydown', unlockOnce, { once: true, passive: true });

  // Unified click SFX + light haptic feedback on every enabled button
  document.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button || button.disabled || button.getAttribute('aria-disabled') === 'true') {
      return;
    }
    unlockAudio();
    hapticTap();
    if (!button.hasAttribute('data-no-click-sfx')) {
      playSfx('click');
    }
  });
}

async function bootstrap() {
  const appRoot = document.getElementById('app');
  if (!appRoot) return;

  // Must initialize encrypted storage before rendering the first screen
  await secureStorage.init();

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
