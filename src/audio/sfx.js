import { secureStorage } from '../security/crypto.js';

const SOUND_KEY = 'soundEnabled';

let soundEnabled = true;
let audioCtx = null;

function getAudioContext() {
  if (audioCtx) return audioCtx;
  const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Ctx) return null;
  try {
    audioCtx = new Ctx();
  } catch {
    return null;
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
 * Create and resume the AudioContext on the first user gesture.
 */
export function unlockAudio() {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {
      // Ignore autoplay resume rejection before gesture completes
    });
  }
}

function playTone(ctx, {
  type = 'sine',
  freq = 440,
  freqEnd = null,
  start = 0,
  duration = 0.08,
  gain = 0.14,
}) {
  const now = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (freqEnd !== null) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
  }
  amp.gain.setValueAtTime(0.0001, now);
  amp.gain.linearRampToValueAtTime(gain, now + 0.008);
  amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(amp);
  amp.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

function playNoiseBurst(ctx, { start = 0, duration = 0.05, gain = 0.08, filterFreq = 1200 }) {
  const sampleRate = ctx.sampleRate;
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
  const now = ctx.currentTime + start;
  amp.gain.setValueAtTime(gain, now);
  amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  source.connect(filter);
  filter.connect(amp);
  amp.connect(ctx.destination);
  source.start(now);
  source.stop(now + duration + 0.01);
}

const EFFECTS = {
  click(ctx) {
    playTone(ctx, { type: 'triangle', freq: 580, freqEnd: 420, duration: 0.045, gain: 0.08 });
  },
  move(ctx) {
    playNoiseBurst(ctx, { duration: 0.035, gain: 0.06, filterFreq: 950 });
    playTone(ctx, { type: 'triangle', freq: 210, freqEnd: 130, duration: 0.07, gain: 0.14 });
  },
  capture(ctx) {
    playNoiseBurst(ctx, { duration: 0.055, gain: 0.12, filterFreq: 1450 });
    playTone(ctx, { type: 'triangle', freq: 280, freqEnd: 105, duration: 0.11, gain: 0.18 });
    playTone(ctx, { type: 'square', freq: 140, freqEnd: 90, start: 0.02, duration: 0.07, gain: 0.05 });
  },
  check(ctx) {
    playTone(ctx, { type: 'sine', freq: 587.33, duration: 0.11, gain: 0.13 });
    playTone(ctx, { type: 'triangle', freq: 880, start: 0.09, duration: 0.16, gain: 0.12 });
  },
  gameOver(ctx) {
    playTone(ctx, { type: 'triangle', freq: 523.25, duration: 0.18, gain: 0.12 });
    playTone(ctx, { type: 'triangle', freq: 392.0, start: 0.15, duration: 0.2, gain: 0.12 });
    playTone(ctx, { type: 'triangle', freq: 329.63, start: 0.32, duration: 0.36, gain: 0.14 });
  },
  correct(ctx) {
    playTone(ctx, { type: 'sine', freq: 523.25, duration: 0.1, gain: 0.12 });
    playTone(ctx, { type: 'sine', freq: 659.25, start: 0.08, duration: 0.12, gain: 0.12 });
    playTone(ctx, { type: 'sine', freq: 783.99, start: 0.16, duration: 0.2, gain: 0.14 });
  },
  wrong(ctx) {
    playTone(ctx, { type: 'sawtooth', freq: 210, freqEnd: 155, duration: 0.16, gain: 0.08 });
    playTone(ctx, { type: 'sawtooth', freq: 165, freqEnd: 120, start: 0.12, duration: 0.2, gain: 0.07 });
  },
};

/**
 * Play a synthesized sound effect if enabled and supported.
 * @param {'click' | 'move' | 'capture' | 'check' | 'gameOver' | 'correct' | 'wrong'} name
 */
export function playSfx(name) {
  if (!soundEnabled) return;
  const effect = EFFECTS[name];
  if (!effect) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    ctx.resume().then(() => effect(ctx)).catch(() => {});
    return;
  }
  effect(ctx);
}
