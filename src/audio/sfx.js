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
  preloadStartedForCtx = null;
  sampleBuffers.clear();
  lastVariantIdx.clear();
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

// Sample bank mapped to public/audio/*.wav (relative path works on web + Capacitor)
const SAMPLE_URLS = {
  click: ['./audio/click.wav'],
  move: ['./audio/move-1.wav', './audio/move-2.wav', './audio/move-3.wav'],
  capture: ['./audio/capture-1.wav', './audio/capture-2.wav'],
  castle: ['./audio/castle.wav'],
  promote: ['./audio/promote.wav'],
  check: ['./audio/check.wav'],
  checkmate: ['./audio/checkmate.wav'],
  win: ['./audio/win.wav'],
  lose: ['./audio/lose.wav'],
  draw: ['./audio/draw.wav'],
  gameOver: ['./audio/draw.wav'],
  correct: ['./audio/correct.wav'],
  wrong: ['./audio/wrong.wav'],
};

const sampleBuffers = new Map();
const lastVariantIdx = new Map();
let preloadStartedForCtx = null;

function canUseSamples(ctx) {
  return (
    Boolean(ctx) &&
    typeof globalThis.fetch === 'function' &&
    typeof ctx.decodeAudioData === 'function' &&
    typeof ctx.createBufferSource === 'function'
  );
}

async function fetchAndDecodeSample(ctx, url) {
  try {
    const res = await globalThis.fetch(url);
    if (!res || !res.ok) return null;
    const arrayBuf = await res.arrayBuffer();
    if (audioCtx !== ctx || ctx.state === 'closed') return null;
    return await ctx.decodeAudioData(arrayBuf);
  } catch {
    return null;
  }
}

function preloadSamples(ctx) {
  if (!canUseSamples(ctx) || preloadStartedForCtx === ctx) return;
  preloadStartedForCtx = ctx;

  for (const [name, urls] of Object.entries(SAMPLE_URLS)) {
    const decodedList = new Array(urls.length).fill(null);
    sampleBuffers.set(name, decodedList);
    urls.forEach((url, idx) => {
      void fetchAndDecodeSample(ctx, url).then((audioBuf) => {
        if (audioBuf && audioCtx === ctx) {
          decodedList[idx] = audioBuf;
        }
      });
    });
  }
}

function pickVariantBuffer(name) {
  const list = sampleBuffers.get(name);
  if (!list || list.length === 0) return null;
  const ready = [];
  for (let i = 0; i < list.length; i += 1) {
    if (list[i]) ready.push({ idx: i, buf: list[i] });
  }
  if (ready.length === 0) return null;
  if (ready.length === 1) return ready[0].buf;

  const prev = lastVariantIdx.get(name);
  const candidates = ready.filter((item) => item.idx !== prev);
  const pool = candidates.length > 0 ? candidates : ready;
  const chosen = pool[Math.floor(Math.random() * pool.length)];
  lastVariantIdx.set(name, chosen.idx);
  return chosen.buf;
}

function playDecodedSample(ctx, name) {
  const buffer = pickVariantBuffer(name);
  if (!buffer) return false;

  const source = ctx.createBufferSource();
  source.buffer = buffer;

  // Subtle humanization for piece sounds so repeated moves never feel robotic
  if (source.playbackRate && (name === 'move' || name === 'capture' || name === 'click')) {
    const spread = name === 'move' ? 0.045 : 0.03;
    source.playbackRate.value = 1 - spread + Math.random() * (spread * 2);
  }

  const gainNode = ctx.createGain();
  if (gainNode.gain) {
    let vol = 0.92;
    if (name === 'click') vol = 0.55;
    else if (name === 'move') vol = 0.88 + Math.random() * 0.1;
    else if (name === 'capture' || name === 'checkmate') vol = 0.98;
    gainNode.gain.value = vol;
  }

  source.connect(gainNode);
  gainNode.connect(getOutputNode(ctx));
  source.start(ctx.currentTime || 0);
  return true;
}

const EFFECTS = {
  click(ctx) {
    playNoiseBurst(ctx, { duration: 0.018, gain: 0.06, filterFreq: 1650 });
    playTone(ctx, { type: 'triangle', freq: 520, freqEnd: 340, duration: 0.032, gain: 0.09 });
  },
  move(ctx) {
    playNoiseBurst(ctx, { duration: 0.028, gain: 0.11, filterFreq: 1050 });
    playTone(ctx, { type: 'triangle', freq: 188, freqEnd: 118, duration: 0.06, gain: 0.22 });
  },
  capture(ctx) {
    playNoiseBurst(ctx, { duration: 0.042, gain: 0.18, filterFreq: 1580 });
    playTone(ctx, { type: 'triangle', freq: 245, freqEnd: 96, duration: 0.095, gain: 0.28 });
    playTone(ctx, { type: 'sine', freq: 132, freqEnd: 88, start: 0.035, duration: 0.075, gain: 0.16 });
  },
  castle(ctx) {
    EFFECTS.move(ctx);
    playNoiseBurst(ctx, { start: 0.11, duration: 0.028, gain: 0.11, filterFreq: 1180 });
    playTone(ctx, { type: 'triangle', freq: 204, freqEnd: 126, start: 0.11, duration: 0.06, gain: 0.22 });
  },
  promote(ctx) {
    EFFECTS.move(ctx);
    playTone(ctx, { type: 'sine', freq: 587.33, start: 0.03, duration: 0.22, gain: 0.16 });
    playTone(ctx, { type: 'sine', freq: 880, start: 0.085, duration: 0.22, gain: 0.14 });
  },
  check(ctx) {
    playNoiseBurst(ctx, { duration: 0.022, gain: 0.09, filterFreq: 1450 });
    playTone(ctx, { type: 'sine', freq: 659.25, start: 0.02, duration: 0.16, gain: 0.18 });
  },
  checkmate(ctx) {
    playNoiseBurst(ctx, { duration: 0.06, gain: 0.15, filterFreq: 980 });
    playTone(ctx, { type: 'triangle', freq: 175, freqEnd: 92, duration: 0.26, gain: 0.26 });
    playTone(ctx, { type: 'sine', freq: 220, start: 0.03, duration: 0.36, gain: 0.2 });
    playTone(ctx, { type: 'sine', freq: 329.63, start: 0.05, duration: 0.34, gain: 0.16 });
    playTone(ctx, { type: 'sine', freq: 440, start: 0.08, duration: 0.32, gain: 0.14 });
  },
  win(ctx) {
    playTone(ctx, { type: 'triangle', freq: 523.25, start: 0.0, duration: 0.24, gain: 0.2 });
    playTone(ctx, { type: 'triangle', freq: 659.25, start: 0.11, duration: 0.26, gain: 0.2 });
    playTone(ctx, { type: 'triangle', freq: 783.99, start: 0.22, duration: 0.28, gain: 0.22 });
    playTone(ctx, { type: 'triangle', freq: 1046.5, start: 0.34, duration: 0.5, gain: 0.24 });
    playTone(ctx, { type: 'sine', freq: 523.25, start: 0.34, duration: 0.48, gain: 0.12 });
  },
  lose(ctx) {
    playTone(ctx, { type: 'sine', freq: 392.0, start: 0.0, duration: 0.26, gain: 0.18 });
    playTone(ctx, { type: 'sine', freq: 349.23, start: 0.18, duration: 0.26, gain: 0.16 });
    playTone(ctx, { type: 'sine', freq: 293.66, start: 0.36, duration: 0.32, gain: 0.18 });
  },
  draw(ctx) {
    playTone(ctx, { type: 'sine', freq: 440.0, start: 0.0, duration: 0.24, gain: 0.17 });
    playTone(ctx, { type: 'sine', freq: 329.63, start: 0.16, duration: 0.3, gain: 0.17 });
  },
  gameOver(ctx) {
    EFFECTS.draw(ctx);
  },
  correct(ctx) {
    playTone(ctx, { type: 'sine', freq: 523.25, duration: 0.14, gain: 0.16 });
    playTone(ctx, { type: 'sine', freq: 783.99, start: 0.09, duration: 0.2, gain: 0.18 });
  },
  wrong(ctx) {
    playNoiseBurst(ctx, { duration: 0.04, gain: 0.12, filterFreq: 420 });
    playTone(ctx, { type: 'triangle', freq: 138, freqEnd: 98, duration: 0.11, gain: 0.16 });
    playTone(ctx, { type: 'triangle', freq: 112, freqEnd: 82, start: 0.095, duration: 0.12, gain: 0.14 });
  },
};

function dispatchSound(ctx, name, fallbackEffect) {
  preloadSamples(ctx);
  if (playDecodedSample(ctx, name)) return;
  fallbackEffect(ctx);
}

/**
 * Play a wooden chessboard sound effect (real decoded WAV sample when loaded,
 * warm acoustic fallback synth before load or in headless environments).
 * Always ensures the AudioContext is resumed before playback.
 * @param {'click' | 'move' | 'capture' | 'castle' | 'promote' | 'check' | 'checkmate' | 'win' | 'lose' | 'draw' | 'gameOver' | 'correct' | 'wrong'} name
 */
export function playSfx(name) {
  if (!soundEnabled) return false;
  const effect = EFFECTS[name];
  if (!effect) return false;
  const ctx = getAudioContext();
  if (!ctx) return false;
  preloadSamples(ctx);
  if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
    void tryResume(ctx).then(() => {
      if (soundEnabled && ctx.state === 'running') {
        dispatchSound(ctx, name, effect);
      }
    });
    return true;
  }
  dispatchSound(ctx, name, effect);
  return true;
}
