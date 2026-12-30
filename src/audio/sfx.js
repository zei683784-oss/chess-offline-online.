import { secureStorage } from '../security/crypto.js';

const SOUND_KEY = 'soundEnabled';
const MASTER_GAIN = 0.5;

let soundEnabled = true;
let audioCtx = null;
let masterGainNode = null;
let compressorNode = null;
let unlockBound = false;
let silentUnlockedCtx = null;
let stateChangeListenerAttached = false;
let appListenerCleanup = null;

function createMasterChain(ctx) {
  if (typeof ctx.createGain !== 'function' || typeof ctx.createDynamicsCompressor !== 'function') {
    return ctx.destination;
  }
  if (masterGainNode && compressorNode) {
    return masterGainNode;
  }
  const gain = ctx.createGain();
  if (gain.gain) {
    gain.gain.value = MASTER_GAIN;
  }
  const compressor = ctx.createDynamicsCompressor();
  if (compressor.threshold) compressor.threshold.value = -14;
  if (compressor.knee) compressor.knee.value = 18;
  if (compressor.ratio) compressor.ratio.value = 6;
  if (compressor.attack) compressor.attack.value = 0.003;
  if (compressor.release) compressor.release.value = 0.16;

  gain.connect(compressor);
  compressor.connect(ctx.destination);
  masterGainNode = gain;
  compressorNode = compressor;
  return masterGainNode;
}

function getOutputNode(ctx) {
  return createMasterChain(ctx) || ctx.destination;
}

function tryResume(ctx) {
  if (!ctx || typeof ctx.resume !== 'function') return Promise.resolve();
  if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
    try {
      const res = ctx.resume();
      if (res && typeof res.catch === 'function') {
        return res.catch(() => {
          // Ignore autoplay resume rejection before gesture completes
        });
      }
    } catch {
      // Ignore synchronous resume errors
    }
  }
  return Promise.resolve();
}

function playSilentUnlockBuffer(ctx) {
  if (!ctx || silentUnlockedCtx === ctx) return;
  if (typeof ctx.createBuffer !== 'function' || typeof ctx.createBufferSource !== 'function') {
    return;
  }
  try {
    const buffer = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
    silentUnlockedCtx = ctx;
  } catch {
    // Ignore unlock buffer failures
  }
}

function handleStateChange() {
  const ctx = audioCtx;
  if (!ctx || !soundEnabled) return;
  if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
    // Only auto re-resume when document is visible (avoid fighting OS backgrounding)
    const visible =
      typeof globalThis.document === 'undefined' ||
      globalThis.document.visibilityState !== 'hidden';
    if (visible) {
      void tryResume(ctx);
    }
  }
}

function getAudioContext() {
  if (audioCtx) {
    if (audioCtx.state === 'closed') {
      audioCtx = null;
      masterGainNode = null;
      compressorNode = null;
      silentUnlockedCtx = null;
      stateChangeListenerAttached = false;
    } else {
      return audioCtx;
    }
  }
  const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Ctx) return null;
  try {
    audioCtx = new Ctx();
  } catch {
    return null;
  }
  if (typeof audioCtx.addEventListener === 'function' && !stateChangeListenerAttached) {
    audioCtx.addEventListener('statechange', handleStateChange);
    stateChangeListenerAttached = true;
  }
  return audioCtx;
}

/**
 * Initialize sound preference from secureStorage.
 */
export function initSfx() {
  const saved = secureStorage.get(SOUND_KEY);
  soundEnabled = typeof saved === 'boolean' ? saved : true;
  return soundEnabled;
}

/**
 * Returns whether synthesized SFX are enabled.
 */
export function isSoundEnabled() {
  return soundEnabled;
}

/**
 * Enable or disable SFX and persist the preference.
 * @param {boolean} enabled
 */
export function setSoundEnabled(enabled) {
  soundEnabled = Boolean(enabled);
  secureStorage.set(SOUND_KEY, soundEnabled);
  return soundEnabled;
}

/**
 * Toggle SFX state and persist it.
 */
export function toggleSound() {
  return setSoundEnabled(!soundEnabled);
}

/**
 * Create, resume, and prime the AudioContext with a 1-sample silent buffer.
 * Safe to call repeatedly on user gestures and app resume events.
 */
export function unlockAudio() {
  const ctx = getAudioContext();
  if (!ctx) return null;
  void tryResume(ctx);
  playSilentUnlockBuffer(ctx);
  return ctx;
}

/**
 * Returns the current AudioContext state (or 'unavailable') for diagnostics/tests.
 */
export function getAudioState() {
  return audioCtx ? audioCtx.state : 'unavailable';
}

/**
 * Attach global gesture, visibility, and optional Capacitor App resume listeners
 * so the AudioContext stays unlocked across WebView lifecycle transitions.
 * @param {{ addResumeListener?: (cb: () => void) => (() => void) | Promise<() => void> }} [opts]
 */
export function bindAudioLifecycle(opts = {}) {
  if (!unlockBound && typeof globalThis.document !== 'undefined') {
    unlockBound = true;
    const onGesture = () => {
      unlockAudio();
    };
    globalThis.document.addEventListener('pointerdown', onGesture, { passive: true });
    globalThis.document.addEventListener('touchstart', onGesture, { passive: true });
    globalThis.document.addEventListener('keydown', onGesture, { passive: true });
    globalThis.document.addEventListener('visibilitychange', () => {
      if (globalThis.document.visibilityState === 'visible' && soundEnabled && audioCtx) {
        void tryResume(audioCtx);
      }
    });
  }
  if (typeof opts.addResumeListener === 'function' && !appListenerCleanup) {
    try {
      const cleanup = opts.addResumeListener(() => {
        if (soundEnabled && audioCtx) {
          void tryResume(audioCtx);
        }
      });
      if (typeof cleanup === 'function') {
        appListenerCleanup = cleanup;
      } else if (cleanup && typeof cleanup.then === 'function') {
        cleanup.then((fn) => {
          if (typeof fn === 'function') appListenerCleanup = fn;
        }).catch(() => {});
      }
    } catch {
      // Ignore if native app listener unavailable
    }
  }
}

/**
 * Reset internal AudioContext state for unit tests.
 */
export function __resetAudioForTests() {
  if (audioCtx && typeof audioCtx.removeEventListener === 'function' && stateChangeListenerAttached) {
    audioCtx.removeEventListener('statechange', handleStateChange);
  }
  audioCtx = null;
  masterGainNode = null;
  compressorNode = null;
  silentUnlockedCtx = null;
  stateChangeListenerAttached = false;
  soundEnabled = true;
}

function playTone(ctx, {
  type = 'sine',
  freq = 440,
  freqEnd = null,
  start = 0,
  duration = 0.08,
  gain = 0.14,
}) {
  const now = (ctx.currentTime || 0) + start;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (freqEnd !== null) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
  }
  amp.gain.setValueAtTime(0.0001, now);
  amp.gain.linearRampToValueAtTime(gain, now + 0.01);
  amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(amp);
  amp.connect(getOutputNode(ctx));
  osc.start(now);
  osc.stop(now + duration + 0.03);
}

function playNoiseBurst(ctx, { start = 0, duration = 0.05, gain = 0.08, filterFreq = 1200 }) {
  const sampleRate = ctx.sampleRate || 44100;
  const frameCount = Math.max(1, Math.floor(sampleRate * duration));
  const buffer = ctx.createBuffer(1, frameCount, sampleRate);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < frameCount; i += 1) {
    channel[i] = (Math.random() * 2 - 1) * (1 - i / frameCount);
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = filterFreq;
  filter.Q.value = 1.4;

  const amp = ctx.createGain();
  const now = (ctx.currentTime || 0) + start;
  amp.gain.setValueAtTime(gain, now);
  amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  source.connect(filter);
  filter.connect(amp);
  amp.connect(getOutputNode(ctx));
  source.start(now);
  source.stop(now + duration + 0.02);
}

const EFFECTS = {
  click(ctx) {
    playTone(ctx, { type: 'triangle', freq: 580, freqEnd: 420, duration: 0.045, gain: 0.12 });
  },
  move(ctx) {
    playNoiseBurst(ctx, { duration: 0.035, gain: 0.1, filterFreq: 950 });
    playTone(ctx, { type: 'triangle', freq: 210, freqEnd: 130, duration: 0.07, gain: 0.22 });
  },
  capture(ctx) {
    playNoiseBurst(ctx, { duration: 0.055, gain: 0.18, filterFreq: 1450 });
    playTone(ctx, { type: 'triangle', freq: 280, freqEnd: 105, duration: 0.11, gain: 0.28 });
    playTone(ctx, { type: 'square', freq: 140, freqEnd: 90, start: 0.02, duration: 0.07, gain: 0.08 });
  },
  check(ctx) {
    playTone(ctx, { type: 'sine', freq: 587.33, duration: 0.11, gain: 0.2 });
    playTone(ctx, { type: 'triangle', freq: 880, start: 0.09, duration: 0.16, gain: 0.18 });
  },
  checkmate(ctx) {
    // Dramatic sting layered with final move sound
    playNoiseBurst(ctx, { duration: 0.08, gain: 0.14, filterFreq: 1100 });
    playTone(ctx, { type: 'triangle', freq: 220, freqEnd: 110, duration: 0.28, gain: 0.26 });
    playTone(ctx, { type: 'triangle', freq: 554.37, start: 0.04, duration: 0.24, gain: 0.18 });
    playTone(ctx, { type: 'sine', freq: 880, start: 0.08, duration: 0.34, gain: 0.2 });
  },
  win(ctx) {
    // Bright ascending arpeggio (~1.0s): C5 -> E5 -> G5 -> C6 with warm harmonic
    playTone(ctx, { type: 'triangle', freq: 523.25, start: 0.0, duration: 0.24, gain: 0.22 });
    playTone(ctx, { type: 'triangle', freq: 659.25, start: 0.13, duration: 0.26, gain: 0.22 });
    playTone(ctx, { type: 'triangle', freq: 783.99, start: 0.26, duration: 0.28, gain: 0.24 });
    playTone(ctx, { type: 'triangle', freq: 1046.5, start: 0.4, duration: 0.58, gain: 0.26 });
    playTone(ctx, { type: 'sine', freq: 523.25, start: 0.4, duration: 0.55, gain: 0.14 });
    playTone(ctx, { type: 'sine', freq: 1318.51, start: 0.54, duration: 0.45, gain: 0.14 });
  },
  lose(ctx) {
    // Soft descending minor figure (~0.8s): E4 -> Eb4 -> C4 -> A3
    playTone(ctx, { type: 'triangle', freq: 329.63, start: 0.0, duration: 0.22, gain: 0.2 });
    playTone(ctx, { type: 'triangle', freq: 311.13, start: 0.18, duration: 0.22, gain: 0.18 });
    playTone(ctx, { type: 'sine', freq: 261.63, start: 0.36, duration: 0.22, gain: 0.18 });
    playTone(ctx, { type: 'sine', freq: 220.0, freqEnd: 205.0, start: 0.5, duration: 0.32, gain: 0.2 });
  },
  draw(ctx) {
    // Two calm neutral tones (~0.5s): A4 -> E4
    playTone(ctx, { type: 'sine', freq: 440.0, start: 0.0, duration: 0.22, gain: 0.18 });
    playTone(ctx, { type: 'sine', freq: 329.63, start: 0.2, duration: 0.28, gain: 0.18 });
  },
  gameOver(ctx) {
    EFFECTS.draw(ctx);
  },
  correct(ctx) {
    playTone(ctx, { type: 'sine', freq: 523.25, duration: 0.1, gain: 0.18 });
    playTone(ctx, { type: 'sine', freq: 659.25, start: 0.08, duration: 0.12, gain: 0.18 });
    playTone(ctx, { type: 'sine', freq: 783.99, start: 0.16, duration: 0.2, gain: 0.2 });
  },
  wrong(ctx) {
    playTone(ctx, { type: 'sawtooth', freq: 210, freqEnd: 155, duration: 0.16, gain: 0.12 });
    playTone(ctx, { type: 'sawtooth', freq: 165, freqEnd: 120, start: 0.12, duration: 0.2, gain: 0.1 });
  },
};

/**
 * Play a synthesized sound effect if enabled and supported.
 * Always ensures the AudioContext is resumed before synthesizing.
 * @param {'click' | 'move' | 'capture' | 'check' | 'checkmate' | 'win' | 'lose' | 'draw' | 'gameOver' | 'correct' | 'wrong'} name
 */
export function playSfx(name) {
  if (!soundEnabled) return false;
  const effect = EFFECTS[name];
  if (!effect) return false;
  const ctx = getAudioContext();
  if (!ctx) return false;
  if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
    void tryResume(ctx).then(() => {
      if (soundEnabled && ctx.state === 'running') {
        effect(ctx);
      }
    });
    return true;
  }
  effect(ctx);
  return true;
}
