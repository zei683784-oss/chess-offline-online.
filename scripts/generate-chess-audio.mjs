/**
 * Generates physically-modeled wooden Staunton chessboard WAV samples
 * into public/audio/ (22.05 kHz, 16-bit mono PCM).
 *
 * Zero external dependencies — deterministic seeded PRNG so builds are reproducible.
 * Run with: node scripts/generate-chess-audio.mjs
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(__dirname, '..', 'public', 'audio');
const SAMPLE_RATE = 22050;

// Deterministic PRNG (Mulberry32)
function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createBuffer(durationSec) {
  return new Float32Array(Math.max(1, Math.floor(SAMPLE_RATE * durationSec)));
}

function writeWav(filePath, samples) {
  const numSamples = samples.length;
  const dataBytes = numSamples * 2;
  const buf = Buffer.alloc(44 + dataBytes);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); // PCM chunk size
  buf.writeUInt16LE(1, 20); // PCM format
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(SAMPLE_RATE * 2, 28); // byte rate
  buf.writeUInt16LE(2, 32); // block align
  buf.writeUInt16LE(16, 34); // bits per sample
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);

  for (let i = 0; i < numSamples; i += 1) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  writeFileSync(filePath, buf);
}

// Simple 1-pole lowpass filter
function applyLowpass(samples, cutoffHz) {
  const rc = 1 / (2 * Math.PI * cutoffHz);
  const dt = 1 / SAMPLE_RATE;
  const alpha = dt / (rc + dt);
  let y = 0;
  for (let i = 0; i < samples.length; i += 1) {
    y += alpha * (samples[i] - y);
    samples[i] = y;
  }
}

// Simple 1-pole highpass (DC blocker)
function removeDc(samples, cutoffHz = 28) {
  const rc = 1 / (2 * Math.PI * cutoffHz);
  const dt = 1 / SAMPLE_RATE;
  const alpha = rc / (rc + dt);
  let prevX = 0;
  let prevY = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const y = alpha * (prevY + samples[i] - prevX);
    prevX = samples[i];
    prevY = y;
    samples[i] = y;
  }
}

// Subtle warm study-room early reflections so impacts feel natural, not sterile
function addRoomReflections(samples, wet = 0.14) {
  const dry = Float32Array.from(samples);
  const taps = [
    { delayMs: 9.5, gain: 0.55 },
    { delayMs: 17.8, gain: 0.34 },
    { delayMs: 28.4, gain: 0.2 },
  ];
  const rev = new Float32Array(samples.length);
  for (const tap of taps) {
    const offset = Math.round((tap.delayMs / 1000) * SAMPLE_RATE);
    for (let i = offset; i < samples.length; i += 1) {
      rev[i] += dry[i - offset] * tap.gain;
    }
  }
  applyLowpass(rev, 2400);
  for (let i = 0; i < samples.length; i += 1) {
    samples[i] = dry[i] + rev[i] * wet;
  }
}

// Gentle analog saturation + peak normalization + short fade-out to avoid clicks
function master(samples, peakDb = -1.5, drive = 1.15) {
  removeDc(samples, 30);
  let peak = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const s = Math.tanh(samples[i] * drive);
    samples[i] = s;
    const a = Math.abs(s);
    if (a > peak) peak = a;
  }
  const target = Math.pow(10, peakDb / 20);
  const scale = peak > 1e-6 ? target / peak : 1;
  const fadeSamples = Math.min(samples.length, Math.floor(SAMPLE_RATE * 0.008));
  for (let i = 0; i < samples.length; i += 1) {
    let env = 1;
    if (i >= samples.length - fadeSamples) {
      env = (samples.length - i) / fadeSamples;
    }
    samples[i] *= scale * env;
  }
  return samples;
}

/**
 * Adds a physically-modeled wooden chess piece impact to `out` at `offsetSec`.
 * Combines:
 *   1. Felt/lacquer contact transient (shaped filtered noise)
 *   2. Hollow wooden board modal body resonances (inharmonic damped modes)
 *   3. Optional slight secondary settle tap (weighted Staunton piece feel)
 */
function addWoodImpact(out, {
  offsetSec = 0,
  gain = 1,
  pitchMul = 1,
  hardness = 0.55,
  bounce = true,
  rng,
}) {
  const startIdx = Math.floor(offsetSec * SAMPLE_RATE);

  // Walnut/maple hollow-box modal frequencies (Hz), relative amp, decay time (sec)
  const modes = [
    { f: 142, a: 0.92, d: 0.036 }, // deep board cavity thump
    { f: 238, a: 0.68, d: 0.025 }, // lower wood plate
    { f: 386, a: 0.56, d: 0.017 }, // classic "tok" wood core
    { f: 618, a: 0.44 * (0.65 + hardness * 0.65), d: 0.011 }, // crisp edge knock
    { f: 992, a: 0.30 * (0.5 + hardness * 0.9), d: 0.0072 }, // lacquered tap
    { f: 1580, a: 0.22 * (0.4 + hardness * 1.1), d: 0.0046 }, // upper wood snap
    { f: 2460, a: 0.14 * hardness, d: 0.0028 }, // bright felt-wood crack
  ];

  // Randomize tiny per-mode phase/freq offsets for organic wood character
  const phaseOffsets = modes.map(() => rng() * 0.6);
  const freqJitter = modes.map(() => 0.96 + rng() * 0.08);

  const impactLen = Math.min(out.length - startIdx, Math.floor(SAMPLE_RATE * 0.11));
  let lpNoise = 0;
  let hpNoise = 0;

  for (let n = 0; n < impactLen; n += 1) {
    const t = n / SAMPLE_RATE;
    // Slight soft attack (0.8ms) removes harsh digital impulse spike
    const attack = t < 0.0008 ? t / 0.0008 : 1;

    // 1. Damped wooden modal resonances with slight pitch drop on initial impact
    let body = 0;
    const pitchBend = 1 + 0.045 * Math.exp(-t / 0.004);
    for (let m = 0; m < modes.length; m += 1) {
      const mode = modes[m];
      const f = mode.f * pitchMul * freqJitter[m] * pitchBend;
      body += mode.a * Math.exp(-t / mode.d) * Math.sin(2 * Math.PI * f * t + phaseOffsets[m]);
    }

    // 2. Band-shaped contact transient noise (felt hitting lacquered wood)
    const raw = rng() * 2 - 1;
    lpNoise += (0.28 + hardness * 0.32) * (raw - lpNoise);
    hpNoise += 0.09 * (lpNoise - hpNoise);
    const bandNoise = lpNoise - hpNoise;
    const noiseEnv = Math.exp(-t / (0.0028 + hardness * 0.002));
    const transient = bandNoise * noiseEnv * (0.9 + hardness * 0.8);

    out[startIdx + n] += (body * 0.42 + transient * 0.52) * attack * gain;
  }

  // 3. Weighted piece micro-bounce settle tap (~19-24ms later, much softer)
  if (bounce) {
    const bounceDelay = 0.019 + rng() * 0.006;
    addWoodImpact(out, {
      offsetSec: offsetSec + bounceDelay,
      gain: gain * 0.13,
      pitchMul: pitchMul * 1.14,
      hardness: hardness * 0.65,
      bounce: false,
      rng,
    });
  }
}

/**
 * Adds a warm felt-piano / rosewood-marimba acoustic note (no harsh synth waves!).
 */
function addAcousticNote(out, {
  offsetSec = 0,
  freq = 440,
  durationSec = 0.42,
  gain = 0.5,
  brightness = 0.45,
  rng,
}) {
  const startIdx = Math.floor(offsetSec * SAMPLE_RATE);
  const len = Math.min(out.length - startIdx, Math.floor(durationSec * SAMPLE_RATE));

  // Slightly inharmonic acoustic partials (piano/marimba warmth)
  const partials = [
    { ratio: 1.0, amp: 1.0, decay: durationSec * 0.48 },
    { ratio: 2.002, amp: 0.34 * brightness, decay: durationSec * 0.28 },
    { ratio: 3.006, amp: 0.14 * brightness, decay: durationSec * 0.18 },
    { ratio: 4.012, amp: 0.06 * brightness, decay: durationSec * 0.11 },
  ];

  let hammerLp = 0;
  for (let n = 0; n < len; n += 1) {
    const t = n / SAMPLE_RATE;
    const attack = t < 0.006 ? Math.sin((t / 0.006) * (Math.PI / 2)) : 1;
    let tone = 0;
    for (const p of partials) {
      tone += p.amp * Math.exp(-t / p.decay) * Math.sin(2 * Math.PI * freq * p.ratio * t);
    }
    // Very faint felt hammer thump at note onset
    const raw = rng() * 2 - 1;
    hammerLp += 0.16 * (raw - hammerLp);
    const hammer = hammerLp * Math.exp(-t / 0.005) * 0.18;

    out[startIdx + n] += (tone * 0.58 + hammer) * attack * gain;
  }
}

function buildAll() {
  mkdirSync(OUT_DIR, { recursive: true });
  const files = [];

  const save = (name, samples, peakDb = -1.5, drive = 1.15) => {
    master(samples, peakDb, drive);
    writeWav(join(OUT_DIR, name), samples);
    files.push(name);
  };

  // 1. Move variations (3 subtly distinct wooden piece placements)
  const moveConfigs = [
    { name: 'move-1.wav', seed: 101, pitchMul: 0.96, hardness: 0.50 },
    { name: 'move-2.wav', seed: 202, pitchMul: 1.03, hardness: 0.56 },
    { name: 'move-3.wav', seed: 303, pitchMul: 1.09, hardness: 0.45 },
  ];
  for (const cfg of moveConfigs) {
    const rng = makeRng(cfg.seed);
    const buf = createBuffer(0.115);
    addWoodImpact(buf, { offsetSec: 0.002, gain: 1.0, pitchMul: cfg.pitchMul, hardness: cfg.hardness, bounce: true, rng });
    addRoomReflections(buf, 0.13);
    save(cfg.name, buf, -2.0, 1.12);
  }

  // 2. Capture variations (wooden collision clack + solid weighted placement)
  const captureConfigs = [
    { name: 'capture-1.wav', seed: 404, pitch1: 1.38, pitch2: 0.88 },
    { name: 'capture-2.wav', seed: 505, pitch1: 1.46, pitch2: 0.94 },
  ];
  for (const cfg of captureConfigs) {
    const rng = makeRng(cfg.seed);
    const buf = createBuffer(0.175);
    // Piece knocks captured piece away
    addWoodImpact(buf, { offsetSec: 0.002, gain: 0.72, pitchMul: cfg.pitch1, hardness: 0.86, bounce: false, rng });
    // Capturing piece lands solidly on the board
    addWoodImpact(buf, { offsetSec: 0.041, gain: 1.12, pitchMul: cfg.pitch2, hardness: 0.68, bounce: true, rng });
    addRoomReflections(buf, 0.16);
    save(cfg.name, buf, -1.2, 1.24);
  }

  // 3. Castling (distinct King + Rook double wood placement)
  {
    const rng = makeRng(606);
    const buf = createBuffer(0.28);
    addWoodImpact(buf, { offsetSec: 0.002, gain: 0.95, pitchMul: 0.94, hardness: 0.52, bounce: true, rng });
    addWoodImpact(buf, { offsetSec: 0.115, gain: 1.0, pitchMul: 1.06, hardness: 0.60, bounce: true, rng });
    addRoomReflections(buf, 0.15);
    save('castle.wav', buf, -1.8, 1.16);
  }

  // 4. Promotion (solid wooden set-down + warm subtle chime)
  {
    const rng = makeRng(707);
    const buf = createBuffer(0.36);
    addWoodImpact(buf, { offsetSec: 0.002, gain: 0.92, pitchMul: 1.02, hardness: 0.62, bounce: true, rng });
    addAcousticNote(buf, { offsetSec: 0.032, freq: 587.33, durationSec: 0.28, gain: 0.32, brightness: 0.55, rng });
    addAcousticNote(buf, { offsetSec: 0.088, freq: 880.0, durationSec: 0.26, gain: 0.28, brightness: 0.5, rng });
    addRoomReflections(buf, 0.18);
    save('promote.wav', buf, -1.8, 1.1);
  }

  // 5. Check (crisp wooden tap + understated warm tournament alert tone)
  {
    const rng = makeRng(808);
    const buf = createBuffer(0.24);
    addWoodImpact(buf, { offsetSec: 0.002, gain: 0.72, pitchMul: 1.18, hardness: 0.76, bounce: false, rng });
    addAcousticNote(buf, { offsetSec: 0.025, freq: 659.25, durationSec: 0.19, gain: 0.34, brightness: 0.42, rng });
    addRoomReflections(buf, 0.16);
    save('check.wav', buf, -2.0, 1.08);
  }

  // 6. Checkmate (deep decisive wood thud + dignified warm minor/fifth chord)
  {
    const rng = makeRng(909);
    const buf = createBuffer(0.58);
    addWoodImpact(buf, { offsetSec: 0.002, gain: 1.15, pitchMul: 0.80, hardness: 0.72, bounce: true, rng });
    addAcousticNote(buf, { offsetSec: 0.03, freq: 220.0, durationSec: 0.52, gain: 0.44, brightness: 0.45, rng });
    addAcousticNote(buf, { offsetSec: 0.05, freq: 329.63, durationSec: 0.48, gain: 0.34, brightness: 0.42, rng });
    addAcousticNote(buf, { offsetSec: 0.08, freq: 440.0, durationSec: 0.46, gain: 0.28, brightness: 0.38, rng });
    addRoomReflections(buf, 0.22);
    save('checkmate.wav', buf, -1.2, 1.15);
  }

  // 7. UI Click (ultra-short tactile wooden tick)
  {
    const rng = makeRng(1010);
    const buf = createBuffer(0.048);
    addWoodImpact(buf, { offsetSec: 0.001, gain: 0.7, pitchMul: 1.75, hardness: 0.65, bounce: false, rng });
    save('click.wav', buf, -4.5, 1.05);
  }

  // 8. Win (warm acoustic felt-piano ascending resolution: C5 -> E5 -> G5 -> C6)
  {
    const rng = makeRng(1111);
    const buf = createBuffer(0.92);
    addAcousticNote(buf, { offsetSec: 0.0, freq: 523.25, durationSec: 0.45, gain: 0.42, brightness: 0.5, rng });
    addAcousticNote(buf, { offsetSec: 0.11, freq: 659.25, durationSec: 0.48, gain: 0.42, brightness: 0.5, rng });
    addAcousticNote(buf, { offsetSec: 0.22, freq: 783.99, durationSec: 0.54, gain: 0.46, brightness: 0.52, rng });
    addAcousticNote(buf, { offsetSec: 0.34, freq: 1046.5, durationSec: 0.56, gain: 0.44, brightness: 0.48, rng });
    addAcousticNote(buf, { offsetSec: 0.34, freq: 523.25, durationSec: 0.56, gain: 0.22, brightness: 0.35, rng });
    addRoomReflections(buf, 0.22);
    save('win.wav', buf, -1.6, 1.06);
  }

  // 9. Lose (gentle muted acoustic descending figure)
  {
    const rng = makeRng(1212);
    const buf = createBuffer(0.76);
    addAcousticNote(buf, { offsetSec: 0.0, freq: 392.0, durationSec: 0.36, gain: 0.36, brightness: 0.32, rng });
    addAcousticNote(buf, { offsetSec: 0.18, freq: 349.23, durationSec: 0.36, gain: 0.34, brightness: 0.28, rng });
    addAcousticNote(buf, { offsetSec: 0.36, freq: 293.66, durationSec: 0.38, gain: 0.38, brightness: 0.25, rng });
    addRoomReflections(buf, 0.2);
    save('lose.wav', buf, -2.5, 1.05);
  }

  // 10. Draw (calm balanced wooden/piano fifth)
  {
    const rng = makeRng(1313);
    const buf = createBuffer(0.58);
    addAcousticNote(buf, { offsetSec: 0.0, freq: 440.0, durationSec: 0.36, gain: 0.35, brightness: 0.36, rng });
    addAcousticNote(buf, { offsetSec: 0.16, freq: 329.63, durationSec: 0.40, gain: 0.35, brightness: 0.32, rng });
    addRoomReflections(buf, 0.2);
    save('draw.wav', buf, -2.8, 1.05);
  }

  // 11. Tactics/Learn Correct (crisp pleasant warm wood chime)
  {
    const rng = makeRng(1414);
    const buf = createBuffer(0.36);
    addAcousticNote(buf, { offsetSec: 0.0, freq: 523.25, durationSec: 0.24, gain: 0.36, brightness: 0.48, rng });
    addAcousticNote(buf, { offsetSec: 0.09, freq: 783.99, durationSec: 0.26, gain: 0.40, brightness: 0.5, rng });
    addRoomReflections(buf, 0.18);
    save('correct.wav', buf, -2.2, 1.06);
  }

  // 12. Tactics/Learn Wrong (soft dull double wood knock — no harsh sawtooth buzz!)
  {
    const rng = makeRng(1515);
    const buf = createBuffer(0.24);
    addWoodImpact(buf, { offsetSec: 0.0, gain: 0.72, pitchMul: 0.68, hardness: 0.22, bounce: false, rng });
    addWoodImpact(buf, { offsetSec: 0.095, gain: 0.62, pitchMul: 0.58, hardness: 0.18, bounce: false, rng });
    addRoomReflections(buf, 0.12);
    save('wrong.wav', buf, -3.2, 1.1);
  }

  console.log(`Generated ${files.length} wooden chess audio samples in public/audio/`);
}

buildAll();
