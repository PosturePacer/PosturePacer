/*
 * Dependency-free tests for js/breathing-helpers.js and js/breathing-audio.js
 * Run: node tests/breathing-helpers.test.js
 */
'use strict';

const assert = require('assert');
const BH = require('../js/breathing-helpers.js');
globalThis.BreathingHelpers = BH;
const BA = require('../js/breathing-audio.js');
const BP = require('../js/breathing-protocols.js');

const enI18n = { isEn: () => true };
const svI18n = { isEn: () => false };

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('  ok  ' + name);
}

test('formatPaceShort, formatBpmNum, and formatPaceRhythmCompact handle standard and cyclic_sigh paces', () => {
  assert.strictEqual(BH.formatPaceShort(null), '6.0 /min');
  assert.strictEqual(BH.formatPaceShort({ pattern: 'standard', bpm: 6, inhaleSec: 4, holdInSec: 0, exhaleSec: 6, holdOutSec: 0 }), '6.0 /min (4s · 6s)');
  assert.strictEqual(BH.formatPaceShort({ pattern: 'cyclic_sigh', inhaleSec: 2, inhale2Sec: 1, exhaleSec: 6 }), '2+1s / 6s');
  assert.strictEqual(BH.formatBpmNum(5.5), '5.5');
  assert.strictEqual(BH.formatBpmNum(5.25), '5.25');
  assert.strictEqual(BH.formatBpmNum(NaN), '6.0');
  assert.strictEqual(BH.formatPaceRhythmCompact({ pattern: 'standard', inhaleSec: 4, holdInSec: 2, exhaleSec: 6, holdOutSec: 1 }, enI18n), '4s in · 2s hold · 6s out · 1s rest');
  assert.strictEqual(BH.formatPaceRhythmCompact({ pattern: 'standard', inhaleSec: 4, holdInSec: 2, exhaleSec: 6, holdOutSec: 1 }, svI18n), '4s in · 2s paus · 6s ut · 1s vila');
});

test('audio mode helpers, arrows, labels, and wave dots behave correctly', () => {
  assert.strictEqual(BH.isContinuousAudioMode('breath_tone'), true);
  assert.strictEqual(BH.isContinuousAudioMode('chime'), false);
  assert.strictEqual(BH.nextAudioMode('chime'), 'bowl');
  assert.strictEqual(BH.nextAudioMode('off'), 'chime');
  assert.strictEqual(BH.audioModeLabel('bowl', enI18n), 'Singing bowl');
  assert.strictEqual(BH.breathNotifPhaseLabel('inhale', enI18n), 'Inhale');
  assert.strictEqual(BH.breathNotifPhaseLabel('exhale', svI18n), 'Andas ut');
  assert.strictEqual(BH.breathNotifPhaseArrow('inhale'), '↑');
  assert.strictEqual(BH.breathNotifPhaseArrow('exhale'), '↓');
  assert.strictEqual(BH.breathWaveDots(0), '○○○○○');
  assert.strictEqual(BH.breathWaveDots(1), '●●●●●');
  assert.strictEqual(BH.breathWaveDots(0.6), '●●●○○');
  assert.strictEqual(BH.formatBreathNotifTime(61.2), '1:02');
});

test('smoothCurveValues smooths interior spikes without mutating input', () => {
  const input = [10, 20, 10];
  const out = BH.smoothCurveValues(input, 1);
  assert.deepStrictEqual(input, [10, 20, 10]);
  assert.deepStrictEqual(out, [12.5, 15, 12.5]);
  assert.deepStrictEqual(BH.smoothCurveValues([1, 2], 2), [1, 2]);
});

test('presetMinutesFor and defaultAcutePresetFor fall back safely', () => {
  assert.strictEqual(BH.presetMinutesFor({ id: 'daily', defaultMinutes: 10 }, {}), 10);
  assert.strictEqual(BH.presetMinutesFor({ id: 'daily', defaultMinutes: 10 }, { prefs: { presetMinutes: { daily: 15 } } }), 15);
  assert.strictEqual(BH.presetMinutesFor({ id: 'daily', defaultMinutes: 10 }, { prefs: { presetMinutes: { daily: 99 } } }), 10);
  const acute = BH.defaultAcutePresetFor({}, BP);
  assert.ok(acute && acute.id);
});

test('decodeNativeBlePackets decodes valid packets and skips invalid entries', () => {
  const raw = JSON.stringify([
    [1000, Buffer.from([0x00, 72]).toString('base64')],
    [2000, Buffer.from([0x00, 0]).toString('base64')],
    ['bad', Buffer.from([0x00, 80]).toString('base64')],
    [3000, Buffer.from([0x00, 75]).toString('base64')]
  ]);
  const parsed = BH.decodeNativeBlePackets(raw, (dv) => ({ bpm: dv.getUint8(1) }));
  assert.strictEqual(parsed.length, 2);
  assert.strictEqual(parsed[0].tsMs, 1000);
  assert.strictEqual(parsed[0].parsed.bpm, 72);
  assert.strictEqual(parsed[1].parsed.bpm, 75);
  assert.deepStrictEqual(BH.decodeNativeBlePackets('not-json', () => ({ bpm: 70 })), []);
});

test('createBreathAudio disconnects finished chime nodes and closes AudioContext on dispose()', () => {
  const disconnected = [];
  const createdOscs = [];
  let closedCount = 0;

  class MockAudioContext {
    constructor() { this.state = 'running'; this.currentTime = 0; this.sampleRate = 44100; this.destination = {}; }
    resume() { return Promise.resolve(); }
    close() { this.state = 'closed'; closedCount++; return Promise.resolve(); }
    createDynamicsCompressor() {
      const p = () => ({ setValueAtTime() {} });
      return { threshold: p(), knee: p(), ratio: p(), attack: p(), release: p(), connect() {}, context: this };
    }
    createOscillator() {
      const osc = {
        type: 'sine',
        frequency: { setValueAtTime() {} },
        connect() {},
        start() {},
        stop() {},
        disconnect() { disconnected.push('osc'); },
        onended: null
      };
      createdOscs.push(osc);
      return osc;
    }
    createGain() {
      return {
        gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {}, setTargetAtTime() {} },
        connect() {},
        disconnect() { disconnected.push('gain'); }
      };
    }
  }

  const prevWindow = globalThis.window;
  globalThis.window = { AudioContext: MockAudioContext };
  try {
    const audio = BA.createBreathAudio();
    // No-op when idle
    audio.stopTone();
    assert.strictEqual(createdOscs.length, 0);

    audio.playChime('inhale', 0.8);
    assert.strictEqual(createdOscs.length, 2);
    createdOscs[0].onended();
    assert.deepStrictEqual(disconnected, ['osc', 'gain']);

    audio.dispose();
    // dispose schedules close with 0ms when no continuous tone is active
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        try {
          assert.strictEqual(closedCount, 1, 'AudioContext should close on dispose()');
          resolve();
        } catch (err) {
          reject(err);
        } finally {
          globalThis.window = prevWindow;
        }
      }, 20);
    });
  } catch (err) {
    globalThis.window = prevWindow;
    throw err;
  }
});

test('startDualTicker switches between rAF and setInterval on visibilitychange and cleans up', () => {
  const prevDoc = globalThis.document;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCaf = globalThis.cancelAnimationFrame;
  const prevSetI = globalThis.setInterval;
  const prevClrI = globalThis.clearInterval;

  let visListener = null;
  let rafCount = 0, cafCount = 0, setICount = 0, clrICount = 0;
  const doc = {
    hidden: false,
    addEventListener(type, fn) { if (type === 'visibilitychange') visListener = fn; },
    removeEventListener(type, fn) { if (type === 'visibilitychange' && visListener === fn) visListener = null; }
  };
  globalThis.document = doc;
  globalThis.requestAnimationFrame = () => ++rafCount;
  globalThis.cancelAnimationFrame = () => { cafCount++; };
  globalThis.setInterval = () => ++setICount;
  globalThis.clearInterval = () => { clrICount++; };

  try {
    const stop = BA.startDualTicker(() => true, null, 120, null);
    assert.strictEqual(rafCount, 1);
    assert.strictEqual(setICount, 1); // foreground watchdog interval
    doc.hidden = true;
    visListener();
    assert.strictEqual(cafCount, 1);
    assert.strictEqual(setICount, 2); // watchdog + background interval
    stop();
    assert.strictEqual(clrICount, 2); // clears both bgId and watchdogId
    assert.strictEqual(visListener, null);
  } finally {
    globalThis.document = prevDoc;
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCaf;
    globalThis.setInterval = prevSetI;
    globalThis.clearInterval = prevClrI;
  }
});

test('startDualTicker survives an error thrown inside onTick in foreground rAF', () => {
  const prevDoc = globalThis.document;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCaf = globalThis.cancelAnimationFrame;
  const prevSetI = globalThis.setInterval;
  const prevClrI = globalThis.clearInterval;

  let queuedRaf = null;
  let rafCount = 0;
  let calls = 0;
  globalThis.document = {
    hidden: false,
    addEventListener() {},
    removeEventListener() {}
  };
  globalThis.requestAnimationFrame = (fn) => { queuedRaf = fn; return ++rafCount; };
  globalThis.cancelAnimationFrame = () => { queuedRaf = null; };
  globalThis.setInterval = () => 1;
  globalThis.clearInterval = () => {};

  try {
    const stop = BA.startDualTicker(() => {
      calls++;
      if (calls === 1) throw new Error('transient tick error');
      return true;
    }, null, 120, null);
    assert.strictEqual(rafCount, 1);
    queuedRaf(); // frame 1 throws -> should still schedule frame 2
    assert.strictEqual(calls, 1);
    assert.strictEqual(rafCount, 2);
    queuedRaf(); // frame 2 succeeds -> schedules frame 3
    assert.strictEqual(calls, 2);
    assert.strictEqual(rafCount, 3);
    stop();
  } finally {
    globalThis.document = prevDoc;
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCaf;
    globalThis.setInterval = prevSetI;
    globalThis.clearInterval = prevClrI;
  }
});

test('updateContinuous handles breath_tone without ReferenceError', () => {
  const prevWin = globalThis.window;
  let oscStarts = 0;
  function FakeAudioContext() {
    this.currentTime = 0;
    this.state = 'running';
    this.destination = {};
    this.resume = () => Promise.resolve();
    this.close = () => Promise.resolve();
    this.createDynamicsCompressor = () => ({
      threshold: { setValueAtTime() {} },
      knee: { setValueAtTime() {} },
      ratio: { setValueAtTime() {} },
      attack: { setValueAtTime() {} },
      release: { setValueAtTime() {} },
      connect() {}
    });
    this.createOscillator = () => ({
      type: 'sine',
      frequency: { setValueAtTime() {}, setTargetAtTime() {} },
      connect() {},
      start() { oscStarts++; },
      stop() {},
      disconnect() {}
    });
    this.createBiquadFilter = () => ({
      type: 'lowpass',
      frequency: { setValueAtTime() {}, setTargetAtTime() {} },
      Q: { setValueAtTime() {} },
      connect() {},
      disconnect() {}
    });
    this.createGain = () => ({
      gain: { setValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} },
      connect() {},
      disconnect() {}
    });
  }
  globalThis.window = { AudioContext: FakeAudioContext };
  try {
    const audio = BA.createBreathAudio();
    audio.updateContinuous('breath_tone', 'inhale', 0.5, 0.4, 0.8);
    assert.strictEqual(oscStarts, 2);
    audio.dispose();
  } finally {
    globalThis.window = prevWin;
  }
});

test('createBreathAudio does not trigger per-cue ducking on cues or continuous frames', () => {
  const prevWin = globalThis.window;
  const legacyCalls = [];
  function FakeAudioContext() {
    this.currentTime = 0;
    this.state = 'running';
    this.destination = {};
    this.resume = () => Promise.resolve();
    this.close = () => Promise.resolve();
    this.createDynamicsCompressor = () => ({
      threshold: { setValueAtTime() {} },
      knee: { setValueAtTime() {} },
      ratio: { setValueAtTime() {} },
      attack: { setValueAtTime() {} },
      release: { setValueAtTime() {} },
      connect() {}
    });
    this.createOscillator = () => ({
      type: 'sine',
      frequency: { setValueAtTime() {}, setTargetAtTime() {} },
      connect() {},
      start() {},
      stop() {},
      disconnect() {},
      onended: null
    });
    this.createBiquadFilter = () => ({
      type: 'lowpass',
      frequency: { setValueAtTime() {}, setTargetAtTime() {} },
      Q: { setValueAtTime() {} },
      connect() {},
      disconnect() {}
    });
    this.createGain = () => ({
      gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {}, setTargetAtTime() {} },
      connect() {},
      disconnect() {}
    });
  }
  globalThis.window = {
    AudioContext: FakeAudioContext,
    AndroidCardio: {
      requestBreathingDuck(ms) { legacyCalls.push(['duck', ms]); },
      setBreathingContinuousFocus(a) { legacyCalls.push(['cont', a]); },
      setBreathingVoiceFocus(a) { legacyCalls.push(['voice', a]); }
    }
  };
  try {
    const audio = BA.createBreathAudio();
    audio.playChime('inhale', 0.8);
    audio.playBowl('exhale', 0.8);
    audio.playTransitionChime(0.8);
    audio.playCompleteChord(0.8);
    audio.updateContinuous('breath_tone', 'inhale', 0.5, 0.4, 0.8);
    audio.stopTone();
    audio.dispose();
    assert.deepStrictEqual(legacyCalls, []);
  } finally {
    globalThis.window = prevWin;
  }
});

test('setNativeBreathingSessionDuck forwards booleans safely and duckOtherAudio persists in prefs', () => {
  const prevWin = globalThis.window;
  const calls = [];
  globalThis.window = {
    AndroidCardio: {
      setBreathingSessionDuck(active) { calls.push(active); }
    }
  };
  try {
    BA.setNativeBreathingSessionDuck(true);
    BA.setNativeBreathingSessionDuck(false);
    assert.deepStrictEqual(calls, [true, false]);

    globalThis.window = {};
    BA.setNativeBreathingSessionDuck(true); // safe no-op without AndroidCardio

    assert.strictEqual(BP.defaultState().prefs.duckOtherAudio, true);
    const fakeStore = {
      data: { breathing_v1: JSON.stringify({ prefs: { duckOtherAudio: false } }) },
      getItem(k) { return this.data[k] || null; },
      setItem(k, v) { this.data[k] = v; }
    };
    assert.strictEqual(BP.load(fakeStore).prefs.duckOtherAudio, false);
  } finally {
    globalThis.window = prevWin;
  }
});

test('createBlePacketDeduper prevents double-counting live + background-buffered BLE packets', () => {
  const dedup = BH.createBlePacketDeduper({ windowMs: 5000 });
  const pktA = 'EEFBQg==';
  const pktB = 'EEFBQw==';

  // Live first, then same packet drained from background buffer -> skipped
  assert.strictEqual(dedup.acceptLive(10000, pktA), true);
  assert.strictEqual(dedup.acceptDrained(9950, pktA), false);

  // Two legitimate consecutive identical packets live -> both accepted; draining one skips once, second duplicate skips once, third is accepted
  assert.strictEqual(dedup.acceptLive(11000, pktA), true);
  assert.strictEqual(dedup.acceptLive(12000, pktA), true);
  assert.strictEqual(dedup.acceptDrained(11020, pktA), false);
  assert.strictEqual(dedup.acceptDrained(12020, pktA), false);
  assert.strictEqual(dedup.acceptDrained(13020, pktA), true); // genuine background-only packet

  // Reverse race: drained first on resume, then queued live packet arrives -> skipped
  assert.strictEqual(dedup.acceptDrained(20000, pktB), true);
  assert.strictEqual(dedup.acceptLive(20150, pktB), false);

  // Reset clears history
  dedup.reset();
  assert.strictEqual(dedup.acceptDrained(20000, pktB), true);

  // decodeNativeBlePackets preserves raw b64 for deduplication
  const raw = JSON.stringify([[1000, pktA]]);
  const decoded = BH.decodeNativeBlePackets(raw, () => ({ bpm: 65, hasRR: true, rrMs: [923] }));
  assert.strictEqual(decoded.length, 1);
  assert.strictEqual(decoded[0].b64, pktA);
});

// Allow async test promise from createBreathAudio to settle cleanly
setTimeout(() => console.log('\n' + passed + ' passed, 0 failed'), 40);
