import { secureStorage } from '../security/crypto.js';

const HAPTICS_KEY = 'hapticsEnabled';

let hapticsEnabled = true;

const PATTERNS = {
  light: 12,
  tap: 12,
  capture: [22, 18, 28],
  check: [18, 24, 18, 24, 30],
  checkmate: [35, 30, 50],
  win: [40, 45, 40, 45, 90],
  lose: [70, 50, 110],
  draw: [30, 50, 30],
  error: [40, 28, 40],
};

function canVibrate() {
  return typeof globalThis.navigator?.vibrate === 'function';
}

/**
 * Initialize haptics preference from secureStorage.
 */
export function initHaptics() {
  const saved = secureStorage.get(HAPTICS_KEY);
  hapticsEnabled = typeof saved === 'boolean' ? saved : true;
  return hapticsEnabled;
}

/**
 * Returns whether haptic feedback is enabled.
 */
export function isHapticsEnabled() {
  return hapticsEnabled;
}

/**
 * Enable or disable haptics and persist the preference.
 * @param {boolean} enabled
 */
export function setHapticsEnabled(enabled) {
  hapticsEnabled = Boolean(enabled);
  secureStorage.set(HAPTICS_KEY, hapticsEnabled);
  return hapticsEnabled;
}

/**
 * Toggle haptics state and persist it.
 */
export function toggleHaptics() {
  return setHapticsEnabled(!hapticsEnabled);
}

/**
 * Trigger a haptic feedback pattern if supported and enabled.
 * @param {'light' | 'tap' | 'capture' | 'check' | 'error'} [type='light']
 */
export function haptic(type = 'light') {
  if (!hapticsEnabled || !canVibrate()) return;
  const pattern = PATTERNS[type] ?? PATTERNS.light;
  try {
    globalThis.navigator.vibrate(pattern);
  } catch {
    // Ignore blocked vibration calls
  }
}

export const hapticTap = () => haptic('light');
export const hapticCapture = () => haptic('capture');
export const hapticCheck = () => haptic('check');
export const hapticError = () => haptic('error');
