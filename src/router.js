import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';

/**
 * Hash-based screen router using history.pushState / popstate.
 *
 * Routes: #/splash, #/menu, #/game, #/review?id=<gameId>, #/learn, #/tactics, #/multiplayer, #/about
 * - Android hardware/gesture Back navigates to previous screen.
 * - Splash is never navigable-back-to (replaced in history when leaving).
 * - Deep-linking to #/game without options redirects to #/menu.
 * - Deep-linking to #/review without id redirects to #/menu.
 * - Supports a before-leave interceptor hook (used later by the Game screen).
 */

const VALID_ROUTES = new Set(['splash', 'menu', 'game', 'review', 'learn', 'tactics', 'multiplayer', 'about']);

let currentRoute = null;
let currentParams = null;
let splashCompleted = false;
let beforeLeaveHook = null;
let routeHandler = null;
let initialized = false;

function parseHash(hashStr = globalThis.location.hash) {
  const cleaned = String(hashStr || '').replace(/^#\/?/, '').split('?')[0].trim().toLowerCase();
  return VALID_ROUTES.has(cleaned) ? cleaned : '';
}

function parseHashParams(hashStr = globalThis.location.hash) {
  const raw = String(hashStr || '').replace(/^#\/?/, '');
  const qIndex = raw.indexOf('?');
  if (qIndex === -1) return null;
  const search = new URLSearchParams(raw.slice(qIndex + 1));
  const out = {};
  for (const [k, v] of search.entries()) {
    out[k] = v;
  }
  return Object.keys(out).length > 0 ? out : null;
}

function hashFor(route, params) {
  if (route === 'review' && params?.id) {
    return `#/review?id=${encodeURIComponent(String(params.id))}`;
  }
  return `#/${route}`;
}

function buildState(route, params) {
  return { route, params: params ?? null };
}

function notify() {
  if (typeof routeHandler === 'function') {
    routeHandler(currentRoute, currentParams);
  }
}

function applyRoute(route, params, { replace = false } = {}) {
  currentRoute = route;
  currentParams = params ?? null;
  const targetHash = hashFor(route, currentParams);
  const state = buildState(route, currentParams);

  if (replace) {
    globalThis.history.replaceState(state, '', targetHash);
  } else {
    globalThis.history.pushState(state, '', targetHash);
  }
  notify();
}

/**
 * Register a callback invoked whenever the active route changes.
 * @param {(route: string, params: any) => void} handler
 */
export function onRouteChange(handler) {
  routeHandler = handler;
}

/**
 * Register an optional interceptor called before leaving the current screen.
 * Returning `false` (or a Promise resolving to `false`) cancels navigation.
 * @param {((ctx: { from: string, to: string }) => boolean | Promise<boolean>) | null} hook
 */
export function setBeforeLeave(hook) {
  beforeLeaveHook = typeof hook === 'function' ? hook : null;
}

/**
 * Current route name.
 */
export function getCurrentRoute() {
  return currentRoute;
}

/**
 * Current route parameters (e.g. game setup options).
 */
export function getCurrentParams() {
  return currentParams;
}

/**
 * Re-render the active screen with the same route and parameters
 * (for example, right after switching language).
 */
export function rerenderCurrentRoute() {
  if (currentRoute) {
    notify();
  }
}

/**
 * Navigate to a named route.
 * @param {'splash' | 'menu' | 'game' | 'learn' | 'about'} route
 * @param {any} [params]
 * @param {{ replace?: boolean, skipGuard?: boolean }} [options]
 */
export async function navigate(route, params = null, options = {}) {
  const target = VALID_ROUTES.has(route) ? route : 'menu';
  const { replace = false, skipGuard = false } = options;

  // Never navigate back to splash once completed
  if (target === 'splash' && splashCompleted) {
    applyRoute('menu', null, { replace: true });
    return;
  }

  // Deep-linking / navigating to game without options redirects to menu
  if (target === 'game' && !params) {
    applyRoute('menu', null, { replace: true });
    return;
  }

  // Navigating to review without id redirects to menu
  if (target === 'review' && !params?.id) {
    applyRoute('menu', null, { replace: true });
    return;
  }

  if (!skipGuard && beforeLeaveHook && currentRoute && currentRoute !== target) {
    const allowed = await beforeLeaveHook({ from: currentRoute, to: target });
    if (!allowed) return;
  }

  if (currentRoute === 'splash' && target !== 'splash') {
    splashCompleted = true;
    beforeLeaveHook = null;
    applyRoute(target, params, { replace: true });
    return;
  }

  beforeLeaveHook = null;
  const shouldReplace = replace || currentRoute === target;
  applyRoute(target, params, { replace: shouldReplace });
}

/**
 * Go back cleanly. From Game, always return to Menu (with interceptor support).
 */
export function goBack() {
  if (currentRoute === 'game') {
    void navigate('menu', null, { replace: true });
    return;
  }
  if (currentRoute === 'menu' || currentRoute === 'splash') {
    return;
  }
  if (currentRoute === 'review' && globalThis.history.length <= 1) {
    void navigate('menu', null, { replace: true });
    return;
  }
  globalThis.history.back();
}

async function handlePopState(event) {
  const state = event.state;
  const rawRoute = parseHash();
  let nextRoute = state?.route && VALID_ROUTES.has(state.route) ? state.route : rawRoute || 'menu';
  let nextParams = state?.params ?? parseHashParams() ?? null;

  // Never allow back-navigation onto Splash once finished
  if (nextRoute === 'splash' && splashCompleted) {
    nextRoute = 'menu';
    nextParams = null;
    globalThis.history.replaceState(buildState('menu', null), '', hashFor('menu', null));
  }

  // Redirect game without options to menu
  if (nextRoute === 'game' && !nextParams) {
    nextRoute = 'menu';
    nextParams = null;
    globalThis.history.replaceState(buildState('menu', null), '', hashFor('menu', null));
  }

  // Redirect review without id to menu
  if (nextRoute === 'review' && !nextParams?.id) {
    nextRoute = 'menu';
    nextParams = null;
    globalThis.history.replaceState(buildState('menu', null), '', hashFor('menu', null));
  }

  // Check interceptor before leaving current screen
  if (beforeLeaveHook && currentRoute && currentRoute !== nextRoute) {
    const allowed = await beforeLeaveHook({ from: currentRoute, to: nextRoute });
    if (!allowed) {
      globalThis.history.pushState(buildState(currentRoute, currentParams), '', hashFor(currentRoute, currentParams));
      return;
    }
  }

  beforeLeaveHook = null;
  currentRoute = nextRoute;
  currentParams = nextParams;
  notify();
}

let nativeBackBound = false;

function bindNativeBackButton() {
  if (nativeBackBound || !Capacitor.isNativePlatform()) return;
  nativeBackBound = true;

  CapApp.addListener('backButton', async ({ canGoBack }) => {
    // Let open modal dialogs close first on Back if possible
    const openDialog = globalThis.document?.querySelector('dialog[open]');
    if (openDialog) {
      openDialog.dispatchEvent(new Event('cancel', { cancelable: true }));
      if (openDialog.open) openDialog.close();
      return;
    }

    // Intercept Back on active screens (e.g., active Game confirm or Learn lesson -> Learn home)
    if (beforeLeaveHook && currentRoute) {
      const allowed = await beforeLeaveHook({ from: currentRoute, to: 'menu' });
      if (!allowed) return;
      beforeLeaveHook = null;
      applyRoute('menu', null, { replace: true });
      return;
    }

    if (currentRoute === 'menu' || currentRoute === 'splash') {
      await CapApp.minimizeApp();
      return;
    }

    if (currentRoute === 'game') {
      applyRoute('menu', null, { replace: true });
      return;
    }

    if (canGoBack) {
      globalThis.history.back();
    } else {
      applyRoute('menu', null, { replace: true });
    }
  });
}

/**
 * Initialize router on startup and render the initial screen.
 */
export function initRouter() {
  if (!initialized) {
    globalThis.addEventListener('popstate', handlePopState);
    bindNativeBackButton();
    initialized = true;
  }

  const initialHash = parseHash();
  const initialParams = parseHashParams();

  if (initialHash === 'game') {
    // Deep-linking to #/game without options redirects to menu
    splashCompleted = true;
    applyRoute('menu', null, { replace: true });
    return;
  }

  if (initialHash === 'review') {
    splashCompleted = true;
    if (initialParams?.id) {
      applyRoute('review', initialParams, { replace: true });
    } else {
      applyRoute('menu', null, { replace: true });
    }
    return;
  }

  if (initialHash && initialHash !== 'splash') {
    splashCompleted = true;
    applyRoute(initialHash, initialParams, { replace: true });
    return;
  }

  applyRoute('splash', null, { replace: true });
}
