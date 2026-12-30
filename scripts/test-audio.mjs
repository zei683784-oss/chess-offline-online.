import assert from 'node:assert/strict';

// Minimal mock DOM/document event hub for lifecycle tests
function createMockDocument() {
  const listeners = new Map();
  return {
    visibilityState: 'visible',
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    dispatch(type) {
      for (const fn of listeners.get(type) || []) fn();
    },
    listenerCount(type) {
      return listeners.get(type)?.size || 0;
    },
  };
}

class MockAudioNode {
  constructor() {
    this.connections = [];
  }
  connect(dest) {
    this.connections.push(dest);
    return dest;
  }
}

class MockParam {
  constructor(v = 0) {
    this.value = v;
    this.events = [];
  }
  setValueAtTime(val, t) {
    this.value = val;
    this.events.push(['set', val, t]);
  }
  linearRampToValueAtTime(val, t) {
    this.value = val;
    this.events.push(['linear', val, t]);
  }
  exponentialRampToValueAtTime(val, t) {
    this.value = val;
    this.events.push(['exp', val, t]);
  }
}

function createMockAudioContextClass(log) {
  return class MockAudioContext {
    constructor() {
      this.state = 'suspended';
      this.sampleRate = 44100;
      this.currentTime = 0;
      this.destination = { id: 'destination' };
      this._listeners = new Map();
      this.resumeCalls = 0;
      this.silentBuffers = 0;
      this.oscillators = [];
      this.gains = [];
      this.compressors = [];
      this.buffers = [];
      this.events = [];
      log.instance = this;
    }

    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, new Set());
      this._listeners.get(type).add(fn);
    }

    removeEventListener(type, fn) {
      this._listeners.get(type)?.delete(fn);
    }

    emitState(nextState) {
      this.state = nextState;
      for (const fn of this._listeners.get('statechange') || []) fn();
    }

    resume() {
      this.resumeCalls += 1;
      this.events.push('resume');
      this.state = 'running';
      return Promise.resolve();
    }

    createGain() {
      const node = new MockAudioNode();
      node.gain = new MockParam(1);
      this.gains.push(node);
      return node;
    }

    createDynamicsCompressor() {
      const node = new MockAudioNode();
      node.threshold = new MockParam(-24);
      node.knee = new MockParam(30);
      node.ratio = new MockParam(12);
      node.attack = new MockParam(0.003);
      node.release = new MockParam(0.25);
      this.compressors.push(node);
      return node;
    }

    createOscillator() {
      const node = new MockAudioNode();
      node.type = 'sine';
      node.frequency = new MockParam(440);
      node.start = (t) => {
        this.events.push(`osc:start:${t}`);
      };
      node.stop = () => {};
      this.oscillators.push(node);
      return node;
    }

    createBiquadFilter() {
      const node = new MockAudioNode();
      node.type = 'lowpass';
      node.frequency = new MockParam(350);
      node.Q = new MockParam(1);
      return node;
    }

    createBuffer(channels, length, sampleRate) {
      const data = new Float32Array(length);
      const buf = {
        channels,
        length,
        sampleRate,
        getChannelData: () => data,
      };
      this.buffers.push(buf);
      if (channels === 1 && length === 1) {
        this.silentBuffers += 1;
      }
      return buf;
    }

    createBufferSource() {
      const node = new MockAudioNode();
      node.buffer = null;
      node.start = (t) => {
        if (node.buffer && node.buffer.length === 1) {
          this.events.push(`silent:start:${t}`);
        } else {
          this.events.push(`noise:start:${t}`);
        }
      };
      node.stop = () => {};
      return node;
    }
  };
}

async function runTests() {
  const mockDoc = createMockDocument();
  const ctxLog = { instance: null };
  globalThis.document = mockDoc;
  globalThis.AudioContext = createMockAudioContextClass(ctxLog);

  const sfx = await import('../src/audio/sfx.js');
  sfx.__resetAudioForTests();

  // 1. Play when AudioContext starts suspended -> resume MUST be called before oscillators start
  const played = sfx.playSfx('win');
  assert.equal(played, true, 'playSfx should return true when enabled');
  assert.ok(ctxLog.instance, 'AudioContext should be created lazily');
  assert.equal(ctxLog.instance.resumeCalls, 1, 'resume() must be called when suspended');
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(ctxLog.instance.state, 'running', 'AudioContext should be running after resume');
  assert.equal(ctxLog.instance.events[0], 'resume', 'resume must run before audio synthesis');
  assert.ok(
    ctxLog.instance.oscillators.length >= 4,
    'win arpeggio should schedule at least 4 oscillators'
  );
  console.log('✓ Suspended AudioContext resumes before playing win arpeggio');

  // 2. Master gain (~0.5) + DynamicsCompressor chain wired to destination
  assert.ok(ctxLog.instance.compressors.length >= 1, 'DynamicsCompressor must be created');
  const compressor = ctxLog.instance.compressors[0];
  const masterGain = ctxLog.instance.gains.find((g) => g.connections.includes(compressor));
  assert.ok(masterGain, 'Master gain must route into DynamicsCompressor');
  assert.ok(Math.abs(masterGain.gain.value - 0.5) < 0.01, 'Master gain should be ~0.5');
  assert.ok(
    compressor.connections.includes(ctxLog.instance.destination),
    'DynamicsCompressor must route into destination'
  );
  console.log('✓ Master gain (~0.5) + DynamicsCompressor chain verified');

  // 3. unlockAudio plays 1-sample silent buffer once
  sfx.unlockAudio();
  sfx.unlockAudio();
  assert.equal(ctxLog.instance.silentBuffers, 1, '1-sample silent buffer should be primed once');
  console.log('✓ unlockAudio primes AudioContext with 1-sample silent buffer');

  // 4. statechange re-resumes when visible, does not fight background when hidden
  const beforeCalls = ctxLog.instance.resumeCalls;
  mockDoc.visibilityState = 'visible';
  ctxLog.instance.emitState('suspended');
  assert.equal(ctxLog.instance.resumeCalls, beforeCalls + 1, 'statechange while visible must re-resume');
  assert.equal(ctxLog.instance.state, 'running');

  mockDoc.visibilityState = 'hidden';
  ctxLog.instance.emitState('suspended');
  assert.equal(
    ctxLog.instance.resumeCalls,
    beforeCalls + 1,
    'statechange while hidden should not force re-resume'
  );
  mockDoc.visibilityState = 'visible';
  console.log('✓ statechange listener re-resumes only while visible');

  // 5. All new end-of-game effects synthesize cleanly (also proves suspended -> resume -> play)
  for (const fx of ['lose', 'draw', 'checkmate']) {
    const prevOsc = ctxLog.instance.oscillators.length;
    sfx.playSfx(fx);
    await Promise.resolve();
    await Promise.resolve();
    assert.ok(ctxLog.instance.oscillators.length > prevOsc, `${fx} effect should schedule tones`);
  }
  console.log('✓ lose, draw, and checkmate effects synthesize cleanly');

  // 6. Lifecycle listeners bind pointerdown, touchstart, keydown, visibilitychange, and app resume
  let resumeCb = null;
  sfx.bindAudioLifecycle({
    addResumeListener(cb) {
      resumeCb = cb;
      return () => {};
    },
  });
  assert.ok(mockDoc.listenerCount('pointerdown') >= 1, 'pointerdown listener missing');
  assert.ok(mockDoc.listenerCount('touchstart') >= 1, 'touchstart listener missing');
  assert.ok(mockDoc.listenerCount('keydown') >= 1, 'keydown listener missing');
  assert.ok(mockDoc.listenerCount('visibilitychange') >= 1, 'visibilitychange listener missing');
  assert.equal(typeof resumeCb, 'function', 'app resume callback should be registered');

  ctxLog.instance.state = 'suspended';
  const beforeResumeEvent = ctxLog.instance.resumeCalls;
  resumeCb();
  assert.equal(ctxLog.instance.resumeCalls, beforeResumeEvent + 1, 'App resume must re-resume context');
  console.log('✓ Gesture, visibilitychange, and app resume lifecycle listeners verified');

  // 7. Disabled sound suppresses playback
  sfx.setSoundEnabled(false);
  const oscBeforeMute = ctxLog.instance.oscillators.length;
  assert.equal(sfx.playSfx('win'), false, 'playSfx must return false when muted');
  assert.equal(ctxLog.instance.oscillators.length, oscBeforeMute, 'Muted playSfx must schedule no tones');
  sfx.setSoundEnabled(true);
  console.log('✓ Muted state suppresses playback');

  console.log('All audio tests passed.');
}

runTests().catch((err) => {
  console.error('Audio tests failed:', err);
  process.exit(1);
});
