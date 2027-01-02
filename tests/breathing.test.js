// Körs med: node tests/breathing.test.js
// Testar BLE RR-fidelitet, signalbehandling (BreathingDSP), protokoll (BreathingProtocols) och backup.
const assert = require('assert');
const path = require('path');

const root = path.join(__dirname, '..', 'js');
const HR = require(path.join(root, 'hr-bluetooth.js'));
const DSP = require(path.join(root, 'breathing-dsp.js'));
const BP = require(path.join(root, 'breathing-protocols.js'));
const Backup = require(path.join(root, 'backup.js'));

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    const res = fn();
    if (res && typeof res.then === 'function') {
      res.then(
        () => { passed++; console.log('  ok  ' + name); },
        (e) => { failed++; console.log('FAIL  ' + name + '\n      ' + (e && e.stack ? e.stack.split('\n')[0] : e)); }
      );
    } else {
      passed++;
      console.log('  ok  ' + name);
    }
  } catch (e) {
    failed++;
    console.log('FAIL  ' + name + '\n      ' + (e && e.message ? e.message : e));
  }
}

// Deterministisk PRNG för reproducerbara syntetiska hjärtslag.
function makeRng(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Genererar fysiologiskt realistisk RR-ström under styrd andning vid `rateBpm`,
// med en resonanskurva centrerad kring `trueRfBpm`.
function genSyntheticRR(rateBpm, trueRfBpm, durationSec, opts = {}) {
  const baseHr = opts.baseHr || 72;
  const peakAmp = opts.peakAmp != null ? opts.peakAmp : 9.5; // +/- bpm vid resonans
  const phaseRad = opts.phaseRad != null ? opts.phaseRad : 1.9; // ~109 grader (Lehrer 2020)
  const noiseAmp = opts.noiseAmp != null ? opts.noiseAmp : 0.7;
  const driftBpm = opts.driftBpm != null ? opts.driftBpm : 0;
  const rng = makeRng(opts.seed || Math.round(rateBpm * 100 + trueRfBpm * 10));

  // Resonansförstärkning (Lorentz-liknande topp runt trueRfBpm)
  const dist = Math.abs(rateBpm - trueRfBpm);
  const gain = 1 / (1 + Math.pow(dist / 0.55, 2));
  const amp = peakAmp * (0.28 + 0.72 * gain);
  const fBreath = rateBpm / 60;
  const rr = [];
  let t = 0;

  while (t < durationSec) {
    const drift = driftBpm * (t / durationSec);
    // Vid frekvenser långt från RF finns lite mer högfrekvent/bakgrundsbrus
    const hfNoise = (noiseAmp * (1.2 - 0.5 * gain)) * Math.sin(2 * Math.PI * 0.27 * t + 0.4)
      + (rng() - 0.5) * noiseAmp;
    const hr = Math.max(42, Math.min(180, baseHr + drift + amp * Math.sin(2 * Math.PI * fBreath * t - phaseRad) + hfNoise));
    const beatMs = 60000 / hr;
    rr.push(beatMs);
    t += beatMs / 1000;
  }
  return { rrMs: rr, wallMs: t * 1000 };
}

// Genererar 1 Hz smartklocke-BPM med justerbar utjämning (glidande medelvärde i sekunder).
function genWatchBpm(rateBpm, trueRfBpm, durationSec, smoothSec, opts = {}) {
  const synth = genSyntheticRR(rateBpm, trueRfBpm, durationSec, opts);
  // Bygg 1 Hz sanna HR-värden
  const raw1Hz = [];
  let t = 0;
  let idx = 0;
  let beatTime = synth.rrMs[0] / 1000;
  for (let sec = 0; sec < durationSec; sec++) {
    while (idx < synth.rrMs.length - 1 && beatTime < sec) {
      idx++;
      beatTime += synth.rrMs[idx] / 1000;
    }
    raw1Hz.push(60000 / synth.rrMs[idx]);
  }
  // Glidande medelvärde + heltalskvantisering (som smartklocka)
  const win = Math.max(1, Math.round(smoothSec));
  const samples = [];
  for (let i = 0; i < raw1Hz.length; i++) {
    let sum = 0;
    let cnt = 0;
    for (let j = Math.max(0, i - win + 1); j <= i; j++) {
      sum += raw1Hz[j];
      cnt++;
    }
    samples.push({ tSec: i, bpm: Math.round(sum / cnt) });
  }
  return samples;
}

const mem = (init) => {
  const m = Object.assign({}, init);
  return {
    m,
    getItem: (k) => (k in m ? m[k] : null),
    setItem: (k, v) => { m[k] = String(v); },
    removeItem: (k) => { delete m[k]; }
  };
};

console.log('BLE RR-fidelitet');
test('parseHeartRate behåller exakt float rrMs och hasRR', () => {
  const dv = new DataView(new Uint8Array([0x16, 75, 0x33, 0x03]).buffer); // 819 / 1024 * 1000 = 799.8046875
  const p = HR.parseHeartRate(dv);
  assert.strictEqual(p.hasRR, true);
  assert.strictEqual(p.rr[0], 800);
  assert.ok(Math.abs(p.rrMs[0] - (819 * 1000 / 1024)) < 1e-6);
});

test('packetSeq ökar bara vid riktiga HR-paket, inte vid status/batteri/subscribe', async () => {
  const listeners = {};
  const chr = {
    addEventListener: (n, f) => { listeners[n] = f; },
    removeEventListener: () => {},
    startNotifications: async () => {}
  };
  const device = {
    name: 'Polar H10',
    addEventListener: () => {},
    gatt: {
      connect: async () => ({
        getPrimaryService: async (s) => s === 'battery_service'
          ? { getCharacteristic: async () => ({ readValue: async () => new DataView(new Uint8Array([92]).buffer) }) }
          : { getCharacteristic: async () => chr }
      }),
      disconnect: () => {}
    }
  };
  const bt = { requestDevice: async () => device };
  const m = HR.createMonitor({ bluetooth: bt });
  const seqs = [];
  m.subscribe((s) => seqs.push(s.packetSeq));
  await m.connect();
  assert.strictEqual(m.getState().packetSeq, 0);
  listeners.characteristicvaluechanged({ target: { value: new DataView(new Uint8Array([0x10, 68, 0x00, 0x04]).buffer) } });
  assert.strictEqual(m.getState().packetSeq, 1);
  // Ny prenumerant får samma packetSeq (1) -> kan lätt deduplicera
  let replaySeq = null;
  m.subscribe((s) => { replaySeq = s.packetSeq; });
  assert.strictEqual(replaySeq, 1);
});

console.log('Sensor-tier & artefaktfiltrering');
test('detectSensorTier skiljer på Polar H10 (rr), smartklocka (bpm) och ingen sensor', () => {
  assert.strictEqual(DSP.detectSensorTier([]).tier, 'none');
  const h10 = [
    { bpm: 70, hasRR: true, rrMs: [850.5], contact: true },
    { bpm: 71, hasRR: true, rrMs: [842.1], contact: true },
    { bpm: 72, hasRR: true, rrMs: [835.0], contact: true }
  ];
  assert.strictEqual(DSP.detectSensorTier(h10).tier, 'rr');
  const watch = [
    { bpm: 70, hasRR: false, rrMs: [], contact: null },
    { bpm: 71, hasRR: false, rrMs: [], contact: null },
    { bpm: 71, hasRR: false, rrMs: [], contact: null }
  ];
  assert.strictEqual(DSP.detectSensorTier(watch).tier, 'bpm');
});

test('cleanRR klipper INTE stora friska RSA-svängningar (>300 ms topp-till-dal)', () => {
  // 6 bpm med stor frisk RSA: 58–84 bpm (~714–1034 ms = 320 ms svängning)
  const { rrMs } = genSyntheticRR(6.0, 6.0, 90, { baseHr: 71, peakAmp: 13, noiseAmp: 0.2, seed: 42 });
  const minR = Math.min(...rrMs);
  const maxR = Math.max(...rrMs);
  assert.ok(maxR - minR > 280, 'förväntade >280 ms RSA-svängning, fick ' + (maxR - minR));
  const res = DSP.cleanRR(rrMs);
  assert.strictEqual(res.artifactCount, 0, 'fick falska artefakter på frisk RSA: ' + res.artifactCount);
});

test('cleanRR fångar PVC-par, missade slag och extra delslag', () => {
  const { rrMs } = genSyntheticRR(6.0, 6.0, 90, { baseHr: 72, peakAmp: 8, noiseAmp: 0.3, seed: 99 });
  const dirty = rrMs.slice();
  // Missat slag (2x)
  dirty[20] = dirty[20] * 2;
  // Extra delat slag (2 halvor)
  const orig40 = dirty[40];
  dirty.splice(40, 1, orig40 * 0.45, orig40 * 0.55);
  // PVC + kompensatorisk paus
  dirty[65] = dirty[65] - 280;
  dirty[66] = dirty[66] + 290;
  // Enstaka spik
  dirty[85] = dirty[85] + 320;

  const res = DSP.cleanRR(dirty);
  assert.strictEqual(res.missedCount, 1);
  assert.strictEqual(res.extraCount, 1);
  assert.ok(res.ectopicCount >= 2, 'borde fånga PVC + spik, fick ' + res.ectopicCount);
  assert.ok(res.artifactPct > 0 && res.artifactPct < 10);
});

test('sanitizeRR fångar Garmin HRM 600 dubblett-RR och noll-placeholders', () => {
  const { rrMs, wallMs } = genSyntheticRR(6.0, 6.0, 60, { seed: 7 });
  const duplicated = [0, 0].concat(rrMs, rrMs.slice(0, Math.floor(rrMs.length * 0.45)));
  const san = DSP.sanitizeRR(duplicated, wallMs);
  assert.strictEqual(san.droppedZero, 2);
  assert.strictEqual(san.duplicateRrSuspected, true);
  assert.strictEqual(san.wallClockAnomaly, true);
});

console.log('Resonansfrekvens-detektion (RFA)');
[5.0, 5.5, 6.0, 6.5, 7.0].forEach((plantedRf) => {
  test(`hittar exakt inplanterad resonansfrekvens ${plantedRf.toFixed(1)} bpm (Tier 1 Polar H10)`, () => {
    const grid = [7.0, 6.5, 6.0, 5.5, 5.0];
    const epochs = grid.map((rate) => {
      const { rrMs, wallMs } = genSyntheticRR(rate, plantedRf, 105, { baseHr: 74, peakAmp: 9.5, phaseRad: 1.9 });
      return DSP.analyzeEpoch({
        rateBpm: rate,
        rrMs,
        wallMs,
        baselineHr: 74,
        sensorTier: 'rr',
        comfort: 'comfortable'
      });
    });
    const ranked = DSP.rankCandidates(epochs);
    assert.ok(ranked.winner, 'måste ha en vinnare');
    assert.strictEqual(ranked.winner.rateBpm, plantedRf);
    assert.strictEqual(ranked.confidence, 'high');
    assert.ok(ranked.winner.plv > 0.85, 'PLV borde vara hög trots 109° fasskift, fick ' + ranked.winner.plv);
    assert.ok(ranked.winner.adherenceOk, 'spektraltopp borde matcha målet');
  });
});

test('hittar rätt RF med 6% injicerade artefakter (ektopiska/missade slag)', () => {
  const plantedRf = 5.5;
  const grid = [7.0, 6.5, 6.0, 5.5, 5.0];
  const epochs = grid.map((rate) => {
    const { rrMs, wallMs } = genSyntheticRR(rate, plantedRf, 105, { baseHr: 72, peakAmp: 9, seed: rate * 100 });
    const noisy = rrMs.slice();
    for (let i = 15; i < noisy.length - 5; i += 22) {
      noisy[i] = noisy[i] - 260;
      noisy[i + 1] = noisy[i + 1] + 270;
    }
    return DSP.analyzeEpoch({ rateBpm: rate, rrMs: noisy, wallMs, baselineHr: 72, sensorTier: 'rr', comfort: 'comfortable' });
  });
  const ranked = DSP.rankCandidates(epochs);
  assert.strictEqual(ranked.winner.rateBpm, plantedRf);
});

test('hittar rätt RF vid låg betablockerar-amplitud (+/-3.5 bpm)', () => {
  const plantedRf = 6.0;
  const grid = [7.0, 6.5, 6.0, 5.5, 5.0];
  const epochs = grid.map((rate) => {
    const { rrMs, wallMs } = genSyntheticRR(rate, plantedRf, 105, { baseHr: 60, peakAmp: 3.5, noiseAmp: 0.35 });
    return DSP.analyzeEpoch({ rateBpm: rate, rrMs, wallMs, baselineHr: 60, sensorTier: 'rr', comfort: 'comfortable' });
  });
  const ranked = DSP.rankCandidates(epochs);
  assert.strictEqual(ranked.winner.rateBpm, plantedRf);
});

test('Tier 2 smartklocka: lätt utjämning (2 s) hittar rätt RF', () => {
  const plantedRf = 6.0;
  const grid = [7.0, 6.5, 6.0, 5.5, 5.0];
  const epochs = grid.map((rate) => {
    const bpmSamples = genWatchBpm(rate, plantedRf, 105, 2, { baseHr: 75, peakAmp: 8.5 });
    return DSP.analyzeEpoch({ rateBpm: rate, bpmSamples, baselineHr: 75, sensorTier: 'bpm', comfort: 'comfortable' });
  });
  const ranked = DSP.rankCandidates(epochs);
  assert.strictEqual(ranked.watchOverSmoothed, false);
  assert.strictEqual(ranked.winner.rateBpm, plantedRf);
});

test('Tier 2 smartklocka: tung 10 s utjämning triggar watchOverSmoothed-varning', () => {
  const grid = [7.0, 6.5, 6.0, 5.5, 5.0];
  const epochs = grid.map((rate) => {
    const bpmSamples = genWatchBpm(rate, 6.0, 105, 10, { baseHr: 75, peakAmp: 6.5, noiseAmp: 0.1 });
    return DSP.analyzeEpoch({ rateBpm: rate, bpmSamples, baselineHr: 75, sensorTier: 'bpm', comfort: 'comfortable' });
  });
  const ranked = DSP.rankCandidates(epochs);
  assert.strictEqual(ranked.watchOverSmoothed, true);
  assert.strictEqual(ranked.confidence, 'low');
});

test('komfort-veto diskvalificerar obehagligt/lufthungrigt tempo trots hög amplitud', () => {
  const grid = [7.0, 6.5, 6.0, 5.5, 5.0];
  const epochs = grid.map((rate) => {
    const { rrMs, wallMs } = genSyntheticRR(rate, 5.0, 105, { baseHr: 72, peakAmp: 10 });
    return DSP.analyzeEpoch({
      rateBpm: rate,
      rrMs,
      wallMs,
      baselineHr: 72,
      sensorTier: 'rr',
      comfort: rate === 5.0 ? 'uncomfortable' : 'comfortable'
    });
  });
  const ranked = DSP.rankCandidates(epochs);
  const bad = ranked.ranked.find((e) => e.rateBpm === 5.0);
  assert.strictEqual(bad.disqualified, true);
  assert.strictEqual(ranked.winner.rateBpm, 5.5);
});

test('Hasuo antropometrisk uppskattning ligger inom 4.5–7.0 bpm', () => {
  assert.strictEqual(DSP.estimateRfByHeight(165, 'female'), 6.0);
  assert.strictEqual(DSP.estimateRfByHeight(185, 'male'), 5.0);
  assert.strictEqual(DSP.estimateRfByHeight(140, 'female'), 7.0);
  assert.strictEqual(DSP.estimateRfByHeight(205, 'male'), 4.5);
});

console.log('Protokoll, pacer & lagring');
test('paceFromBpm och paceFromPhases räknar rätt och varnar vid lång andningshållning', () => {
  const p6 = BP.paceFromBpm(6.0, '40:60');
  assert.strictEqual(p6.inhaleSec, 4.0);
  assert.strictEqual(p6.exhaleSec, 6.0);
  assert.strictEqual(p6.bpm, 6.0);
  assert.strictEqual(p6.holdWarning, false);

  const risky = BP.paceFromPhases({ inhaleSec: 4, holdInSec: 4, exhaleSec: 4, holdOutSec: 0 });
  assert.strictEqual(risky.holdWarning, true);
  assert.strictEqual(risky.holdInSec, 2.0);
  assert.strictEqual(risky.bpm, 6.0);
});

test('evaluateBreathPhase: mjuk sinus-orb & cyklisk suck med dubbel inandning', () => {
  const std = BP.paceFromBpm(6.0, '40:60');
  assert.strictEqual(BP.evaluateBreathPhase(0, std).orbScale, 0);
  assert.ok(Math.abs(BP.evaluateBreathPhase(2.0, std).orbScale - 0.5) < 1e-6);
  assert.ok(Math.abs(BP.evaluateBreathPhase(4.0, std).orbScale - 1.0) < 1e-6);
  assert.strictEqual(BP.evaluateBreathPhase(7.0, std).phase, 'exhale');

  const sigh = BP.DOSAGE_PRESETS.find((d) => d.id === 'adrenaline_sigh').pace;
  assert.strictEqual(BP.evaluateBreathPhase(1.5, sigh).phase, 'inhale');
  assert.strictEqual(BP.evaluateBreathPhase(3.5, sigh).phase, 'inhale2');
  assert.ok(BP.evaluateBreathPhase(3.5, sigh).orbScale > 0.78);
  assert.strictEqual(BP.evaluateBreathPhase(5.0, sigh).phase, 'exhale');
});

test('buildRfaPlan skapar full plan, centrerad plan och snabb 3-stegs återtest', () => {
  const full = BP.buildRfaPlan({ mode: 'full' });
  assert.deepStrictEqual(full.steps.map((s) => s.rateBpm), [7.0, 6.5, 6.0, 5.5, 5.0]);
  const quick = BP.buildRfaPlan({ mode: 'quick', savedRfBpm: 5.5 });
  assert.deepStrictEqual(quick.steps.map((s) => s.rateBpm), [6.0, 5.5, 5.0]);
  const refine = BP.buildRefineSteps(6.0, '40:60');
  assert.deepStrictEqual(refine.map((s) => s.rateBpm), [6.25, 5.75]);
});

test('lagring av RF-resultat, egna presets, sessioner och backup-roundtrip', () => {
  const st = mem();
  BP.markMechanicsDone(st, 16.4, '2026-12-04T10:00:00Z');
  BP.recordRfaResult(st, { bpm: 5.5, posture: 'supine', sensorTier: 'rr', confidence: 'high', candidates: [] }, true, '2026-12-04T10:15:00Z');
  BP.saveCustomPreset(st, 'Kvällslugn', { inhaleSec: 4.5, exhaleSec: 6.5 });
  BP.logSession(st, { mode: 'daily', bpm: 5.5, durationSec: 600, posture: 'supine', sensorTier: 'rr', meanHr: 66, avgCoherencePct: 74 });

  const loaded = BP.load(st);
  assert.strictEqual(loaded.rfResult.bpm, 5.5);
  assert.strictEqual(loaded.activePace.bpm, 5.5);
  assert.strictEqual(loaded.activePace.source, 'rf');
  assert.strictEqual(loaded.rfHistory.length, 1);
  assert.strictEqual(loaded.customPresets.length, 1);
  assert.strictEqual(loaded.sessions.length, 1);
  assert.strictEqual(loaded.lastGentlePauseSec, 16.4);

  // Kontrollera att POTSBackup tar med breathing_v1
  const exported = Backup.exportAll(st, '2026-12-04T10:30:00Z');
  assert.ok(exported.data.breathing_v1, 'breathing_v1 måste ingå i backup-export');
  const fresh = mem();
  const imp = Backup.importAll(fresh, JSON.parse(JSON.stringify(exported)));
  assert.strictEqual(imp.ok, true);
  assert.strictEqual(BP.load(fresh).rfResult.bpm, 5.5);
});

test('5-minuters flödande mekanikguide har 7 faser (~5 min), 10->8->6-nedtrappning och alla 14 SV/EN MP3-filer', () => {
  const fs = require('fs');
  const repoRoot = path.join(__dirname, '..');
  assert.strictEqual(BP.MECHANICS_STEPS.length, 7);
  const totalSec = BP.MECHANICS_STEPS.reduce((a, s) => a + s.durationSec, 0);
  assert.ok(totalSec >= 290 && totalSec <= 320, 'förväntade ~5 min (290–320s), fick ' + totalSec);
  const paced = BP.MECHANICS_STEPS.filter((s) => s.bpm != null).map((s) => s.bpm);
  assert.deepStrictEqual(paced, [10, 8, 6]);
  BP.MECHANICS_STEPS.forEach((s) => {
    ['sv', 'en'].forEach((lang) => {
      const rel = BP.getMechanicsAudioUrl(s.audioId, lang);
      const abs = path.join(repoRoot, rel);
      assert.ok(fs.existsSync(abs), 'saknar röstfil: ' + rel);
      const sz = fs.statSync(abs).size;
      assert.ok(sz > 60000, 'röstfil verkar avhuggen: ' + rel + ' (' + sz + ' B)');
    });
  });
});

test('Resonanslabb: bygger 3-stegs I:E-plan vid 5.5 bpm, rankar rytmer och sammanfattar framsteg & positioner', () => {
  const plan = BP.buildRhythmLabPlan({ bpm: 5.5 });
  assert.strictEqual(plan.bpm, 5.5);
  assert.deepStrictEqual(plan.steps.map((s) => s.ieStyle), ['40:60', '45:55', '40:50:10']);
  assert.ok(plan.estMinutes >= 4 && plan.estMinutes <= 5);

  // Simulera att 40:50:10 ger starkast/renast 5.5 bpm-svängning
  const epochs = plan.steps.map((step) => {
    const amp = step.ieStyle === '40:50:10' ? 10.5 : (step.ieStyle === '40:60' ? 7.5 : 6.0);
    const { rrMs, wallMs } = genSyntheticRR(5.5, 5.5, 85, { baseHr: 70, peakAmp: amp, seed: step.ieStyle.length * 31 });
    return DSP.analyzeEpoch({
      rateBpm: 5.5,
      ieStyle: step.ieStyle,
      rrMs,
      wallMs,
      sensorTier: 'rr',
      comfort: 'comfortable'
    });
  });
  const ranked = DSP.rankCandidates(epochs);
  assert.strictEqual(ranked.winner.ieStyle, '40:50:10');

  const st = mem();
  BP.recordRfaResult(st, { bpm: 5.5, posture: 'supine', sensorTier: 'rr', confidence: 'high', candidates: [] }, true, '2026-12-01T08:00:00Z');
  BP.recordRfaResult(st, { bpm: 6.0, posture: 'seated', sensorTier: 'rr', confidence: 'medium', candidates: [] }, false, '2026-12-03T08:00:00Z');
  BP.recordRhythmLabResult(st, { bpm: 5.5, winningStyle: '40:50:10', posture: 'supine', sensorTier: 'rr', candidates: ranked.ranked }, true, '2026-12-04T09:00:00Z');
  BP.logSession(st, { mode: 'daily', bpm: 5.5, durationSec: 600, posture: 'supine', sensorTier: 'rr', meanHr: 68, hrDelta: -3.2, avgCoherencePct: 62, rsaAmp: 9.4 }, '2026-12-02T09:00:00Z');
  BP.logSession(st, { mode: 'daily', bpm: 5.5, durationSec: 600, posture: 'supine', sensorTier: 'rr', meanHr: 65, hrDelta: -4.8, avgCoherencePct: 78, rsaAmp: 12.1 }, '2026-12-04T09:30:00Z');

  const loaded = BP.load(st);
  assert.strictEqual(loaded.prefs.ieStyle, '40:50:10');
  assert.strictEqual(loaded.activePace.holdOutSec > 0, true);
  assert.strictEqual(loaded.rhythmLabResult.winningStyle, '40:50:10');

  const prog = BP.summarizeProgress(loaded, Date.parse('2026-12-04T12:00:00Z'));
  assert.strictEqual(prog.sessionsLast7d, 2);
  assert.strictEqual(prog.minutesLast7d, 20);
  assert.strictEqual(prog.avgCoherencePct, 70);
  assert.strictEqual(prog.bestRsaAmp, 12.1);
  assert.strictEqual(prog.coherenceSeries.length, 2);
  assert.strictEqual(prog.coherenceSeries[0].value, 62);
  assert.strictEqual(prog.coherenceSeries[1].value, 78);
  assert.strictEqual(prog.rfByPosture.supine.bpm, 5.5);
  assert.strictEqual(prog.rfByPosture.seated.bpm, 6.0);
});

test('Auto-Resonans: startar på valfritt starttempo (t.ex. 5.5 eller 6.5) och låser på dagens sanna resonans', () => {
  // Scenario A: användarens sparade RF är 5.5, men idag ligger toppen vid 6.0 bpm
  const ctrlUp = DSP.createAutoResonanceController({ startBpm: 5.5, windowSec: 45, trimSec: 15 });
  assert.strictEqual(ctrlUp.getState().anchorBpm, 5.5);
  assert.deepStrictEqual(ctrlUp.getState().corridor, [4.75, 6.25]);
  let t = 0;
  let st = ctrlUp.getState();
  for (let step = 0; step < 8 && st.status !== 'locked'; step++) {
    t += 45;
    const { rrMs } = genSyntheticRR(st.targetBpm, 6.0, 45, { baseHr: 72, peakAmp: 10.5, noiseAmp: 0.4, seed: step + 11 });
    st = ctrlUp.evaluate({ elapsedSec: t, rrMs, sensorTier: 'rr', baselineHr: 72 });
  }
  assert.strictEqual(st.status, 'locked');
  assert.strictEqual(st.bestBpm, 6.0);

  // Scenario B: en annan användare startar på 6.5, dagens topp ligger på 6.0 bpm
  const ctrlDown = DSP.createAutoResonanceController({ startBpm: 6.5, windowSec: 45, trimSec: 15 });
  t = 0;
  st = ctrlDown.getState();
  for (let step = 0; step < 8 && st.status !== 'locked'; step++) {
    t += 45;
    const { rrMs } = genSyntheticRR(st.targetBpm, 6.0, 45, { baseHr: 70, peakAmp: 10.5, noiseAmp: 0.4, seed: step + 21 });
    st = ctrlDown.evaluate({ elapsedSec: t, rrMs, sensorTier: 'rr', baselineHr: 70 });
  }
  assert.strictEqual(st.status, 'locked');
  assert.strictEqual(st.bestBpm, 6.0);

  // Scenario C: redan på dagens topp (5.5) -> prövar grannar men låser tillbaka på 5.5 utan skak
  const ctrlStay = DSP.createAutoResonanceController({ startBpm: 5.5, windowSec: 45, trimSec: 15 });
  t = 0;
  st = ctrlStay.getState();
  for (let step = 0; step < 6 && st.status !== 'locked'; step++) {
    t += 45;
    const { rrMs } = genSyntheticRR(st.targetBpm, 5.5, 45, { baseHr: 72, peakAmp: 10.5, noiseAmp: 0.4, seed: step + 31 });
    st = ctrlStay.evaluate({ elapsedSec: t, rrMs, sensorTier: 'rr', baselineHr: 72 });
  }
  assert.strictEqual(st.status, 'locked');
  assert.strictEqual(st.bestBpm, 5.5);

  // Scenario D: hårt utjämnad smartklocka (Tier 2) -> pausar auto och håller starttempo
  const ctrlWatch = DSP.createAutoResonanceController({ startBpm: 5.5, windowSec: 45, trimSec: 15 });
  const flatBpm = genWatchBpm(5.5, 5.5, 45, 10, { baseHr: 74, peakAmp: 5.0, noiseAmp: 0.1 });
  const sw = ctrlWatch.evaluate({ elapsedSec: 45, bpmSamples: flatBpm, sensorTier: 'bpm', baselineHr: 74 });
  assert.strictEqual(sw.status, 'paused_smoothed');
  assert.strictEqual(sw.targetBpm, 5.5);

  // Scenario E: låg RSA-amplitud (t.ex. betablockerare) -> ska ändå hitta toppen 5.5 från start 6.0
  const ctrlLow = DSP.createAutoResonanceController({ startBpm: 6.0, windowSec: 45, trimSec: 15 });
  t = 0;
  st = ctrlLow.getState();
  for (let step = 0; step < 8 && st.status !== 'locked'; step++) {
    t += 45;
    const { rrMs } = genSyntheticRR(st.targetBpm, 5.5, 45, { baseHr: 62, peakAmp: 3.5, noiseAmp: 0.25, seed: step + 41 });
    st = ctrlLow.evaluate({ elapsedSec: t, rrMs, sensorTier: 'rr', baselineHr: 62 });
  }
  assert.strictEqual(st.status, 'locked');
  assert.strictEqual(st.bestBpm, 5.5);
});

test('HRV-mått (SDNN & RMSSD ms) beräknas vid RR-sensor, är null utan RR och sparas i sessionsloggen', () => {
  const { rrMs } = genSyntheticRR(5.5, 5.5, 45, { baseHr: 64, peakAmp: 9.0, noiseAmp: 0.3, seed: 77 });
  const live = DSP.computeLiveMetrics({ rateBpm: 5.5, rrMs, sensorTier: 'rr' });
  assert.strictEqual(live.ready, true);
  assert.ok(live.sdnnMs > 20 && live.sdnnMs < 250, 'orimlig sdnnMs: ' + live.sdnnMs);
  assert.ok(live.rmssdMs > 10 && live.rmssdMs < 250, 'orimlig rmssdMs: ' + live.rmssdMs);

  const watchBpm = genWatchBpm(5.5, 5.5, 45, 2, { baseHr: 68, peakAmp: 8.0, noiseAmp: 0.2 });
  const liveBpm = DSP.computeLiveMetrics({ rateBpm: 5.5, bpmSamples: watchBpm, sensorTier: 'bpm' });
  assert.strictEqual(liveBpm.sdnnMs, null);
  assert.strictEqual(liveBpm.rmssdMs, null);

  const st = mem();
  BP.logSession(st, { mode: 'daily', bpm: 5.5, durationSec: 600, posture: 'supine', sensorTier: 'rr', meanHr: 64, avgCoherencePct: 68, rsaAmp: 9.2, sdnnMs: live.sdnnMs, rmssdMs: live.rmssdMs }, '2026-12-05T16:00:00Z');
  const saved = BP.load(st).sessions[0];
  assert.strictEqual(saved.sdnnMs, live.sdnnMs);
  assert.strictEqual(saved.rmssdMs, live.rmssdMs);
});

test('summarizeProgress ger RMSSD/SDNN-trender, positionsfilter och jämförelse per kroppsläge', () => {
  const st = mem();
  BP.logSession(st, { mode: 'daily', bpm: 5.5, durationSec: 600, posture: 'supine', sensorTier: 'rr', meanHr: 64, avgCoherencePct: 60, rsaAmp: 8.5, sdnnMs: 52, rmssdMs: 44 }, '2026-12-01T08:00:00Z');
  BP.logSession(st, { mode: 'daily', bpm: 5.5, durationSec: 600, posture: 'supine', sensorTier: 'rr', meanHr: 62, avgCoherencePct: 70, rsaAmp: 10.0, sdnnMs: 64, rmssdMs: 56 }, '2026-12-03T08:00:00Z');
  BP.logSession(st, { mode: 'daily', bpm: 6.0, durationSec: 480, posture: 'seated', sensorTier: 'rr', meanHr: 78, avgCoherencePct: 55, rsaAmp: 6.5, sdnnMs: 38, rmssdMs: 30 }, '2026-12-04T08:00:00Z');
  BP.logSession(st, { mode: 'daily', bpm: 5.5, durationSec: 600, posture: 'supine', sensorTier: 'rr', meanHr: 60, avgCoherencePct: 80, rsaAmp: 11.5, sdnnMs: 74, rmssdMs: 68 }, '2026-12-05T08:00:00Z');
  const loaded = BP.load(st);
  const now = Date.parse('2026-12-05T12:00:00Z');

  const all = BP.summarizeProgress(loaded, now);
  assert.strictEqual(all.totalSessions, 4);
  assert.strictEqual(all.rmssdSeries.length, 4);
  assert.strictEqual(all.sdnnSeries.length, 4);
  assert.strictEqual(all.byPosture.supine.sessions, 3);
  assert.strictEqual(all.byPosture.supine.avgRmssdMs, 56);
  assert.strictEqual(all.byPosture.seated.sessions, 1);
  assert.strictEqual(all.byPosture.seated.avgRmssdMs, 30);

  const supineOnly = BP.summarizeProgress(loaded, now, { posture: 'supine' });
  assert.strictEqual(supineOnly.totalSessions, 3);
  assert.strictEqual(supineOnly.latestRmssdMs, 68);
  assert.strictEqual(supineOnly.rmssdTrendDelta, 24);
  assert.strictEqual(supineOnly.sdnnTrendDelta, 22);
  assert.strictEqual(supineOnly.byPosture.seated.sessions, 1);
});

test('rullande basläge: collecting, dygnsmedel, dålig signal exkluderas, normalzon-status, lyft och rolling7d', () => {
  const now = Date.parse('2026-12-05T18:00:00Z');
  const dayIso = (n, h) => new Date(Date.parse('2026-12-05T00:00:00Z') - n * 86400000 + (h || 12) * 3600000).toISOString();
  const entry = (base, sess, extra) => Object.assign({
    mode: 'daily', bpm: 5.5, durationSec: 600, posture: 'supine', sensorTier: 'rr',
    baselineRmssdMs: base, rmssdMs: sess
  }, extra || {});

  // < 4 dagar => collecting, ingen normalzon; två pass samma dag = en dag
  let st = mem();
  BP.logSession(st, entry(40, 55), dayIso(2, 8));
  BP.logSession(st, entry(44, 60), dayIso(2, 18));
  BP.logSession(st, entry(42, 58), dayIso(1));
  let s = BP.summarizeProgress(BP.load(st), now);
  assert.strictEqual(s.rollingBaseline.days60d, 2);
  assert.strictEqual(s.rollingBaseline.status, 'collecting');
  assert.strictEqual(s.rollingBaseline.normalZone, null);

  // Dålig signal räknas inte med
  BP.logSession(st, entry(5, 6, { signalQuality: { rating: 'poor' } }), dayIso(0));
  s = BP.summarizeProgress(BP.load(st), now);
  assert.strictEqual(s.rollingBaseline.excludedPoorCount, 1);
  assert.strictEqual(s.rollingBaseline.days60d, 2);

  // above: lågt tidigare, högt senaste 7 d
  const build = (older, recent) => {
    const m = mem();
    for (let d = 15; d >= 8; d--) BP.logSession(m, entry(older, older + 10), dayIso(d));
    for (let d = 6; d >= 0; d--) BP.logSession(m, entry(recent, recent + 10), dayIso(d));
    return BP.summarizeProgress(BP.load(m), now);
  };
  const up = build(30, 60);
  assert.strictEqual(up.rollingBaseline.status, 'above');
  assert.ok(up.rollingBaseline.normalZone && up.rollingBaseline.normalZone.confidence === 'established');
  assert.ok(up.rollingBaseline.normalZone.score.low < up.rollingBaseline.normalZone.score.high);
  assert.strictEqual(build(60, 30).rollingBaseline.status, 'below');
  assert.strictEqual(build(40, 40).rollingBaseline.status, 'normal');

  // lyft + rolling7d på serier
  assert.strictEqual(up.rollingResponse.lift.pairedSessions, 15);
  assert.ok(up.rollingResponse.lift.avg7dScore > 0);
  assert.ok(up.rollingResponse.lift.latestRmssdMs > 0);
  assert.ok(up.liftHrvScoreSeries.length > 0 && typeof up.liftHrvScoreSeries[0].rolling7d === 'number');
  assert.ok(typeof up.hrvScoreSeries[up.hrvScoreSeries.length - 1].rolling7d === 'number');
  assert.ok(typeof up.baselineHrvScoreSeries[up.baselineHrvScoreSeries.length - 1].rolling7d === 'number');

  // postureMixed
  BP.logSession(st, entry(40, 50, { posture: 'seated' }), dayIso(3));
  const mixed = BP.summarizeProgress(BP.load(st), now);
  assert.strictEqual(mixed.rollingBaseline.postureMixed, true);
  assert.strictEqual(BP.summarizeProgress(BP.load(st), now, { posture: 'supine' }).rollingBaseline.postureMixed, false);
});

test('createLiveWaveTracker rensar ektopiska Polar H10-spikar och ger jämn 4 Hz-tidslinje utan hopp', () => {
  const tracker = DSP.createLiveWaveTracker();
  // Simulera 20 s Polar H10-ström runt 70 bpm med 2-RR-paket, BLE-jitter och en 105 bpm-spik + kompensatorisk paus
  let t = 0;
  for (let sec = 0; sec < 20; sec++) {
    const jitter = (sec % 2 === 0) ? 0.05 : -0.05;
    const pktT = Math.max(0.01, sec + jitter);
    let rrMs = [855];
    if (sec === 8) rrMs = [570, 1180]; // 105 bpm spik + 51 bpm paus (exempel på lågkvalitets-signal)
    else if (sec % 3 === 0) rrMs = [845, 865]; // 2 RR-intervall i samma BLE-paket
    tracker.ingest(pktT, { bpm: 70, hasRR: true, rrMs });
    // Simulera 60 fps advance under sekunden
    for (let f = 1; f <= 20; f++) {
      t = sec + f * 0.05;
      tracker.advance(t);
    }
  }
  const st = tracker.getState(t);
  assert.ok(st.rejectedCount >= 2, `förväntade minst 2 avvisade spikar, fick ${st.rejectedCount}`);
  assert.ok(st.points.length >= 60, `förväntade >=60 jämna 4 Hz-punkter, fick ${st.points.length}`);
  assert.ok(st.tip && Math.abs(st.tip.tSec - t) < 1e-6, 'tip ska vara förankrad vid nowSec');
  for (let i = 0; i < st.points.length; i++) {
    assert.ok(st.points[i].bpm >= 65 && st.points[i].bpm <= 75,
      `spiken ska inte slå igenom i visningskurvan: fick ${st.points[i].bpm} vid t=${st.points[i].tSec}`);
    if (i > 0) {
      const dt = st.points[i].tSec - st.points[i - 1].tSec;
      assert.ok(dt > 0.20 && dt < 0.30, `förväntade jämn ~0.25 s grid, fick dt=${dt}`);
    }
  }
});

test('createLiveWaveTracker bevarar äkta 6/min RSA-våg och anpassar sig vid verklig pulsökning', () => {
  const tracker = DSP.createLiveWaveTracker();
  // 24 s lugn 6/min resonansandning: 70 ± 8 bpm (62–78 bpm)
  for (let sec = 0; sec < 24; sec++) {
    const trueBpm = 70 + 8 * Math.sin(2 * Math.PI * 0.1 * sec);
    const rr = 60000 / trueBpm;
    tracker.ingest(sec, { bpm: Math.round(trueBpm), hasRR: true, rrMs: [rr] });
    for (let f = 1; f <= 10; f++) tracker.advance(sec + f * 0.1);
  }
  const rsaState = tracker.getState(24);
  const recentVals = rsaState.points.slice(-40).map(p => p.bpm);
  const rsaSpan = Math.max(...recentVals) - Math.min(...recentVals);
  assert.ok(rsaSpan >= 11 && rsaSpan <= 17, `förväntade bevarad RSA-svängning ~13-15 bpm, fick ${rsaSpan.toFixed(1)}`);

  // Simulera verklig uppresning i POTS: 70 -> 105 bpm under 8 sekunder
  for (let sec = 24; sec < 34; sec++) {
    const target = Math.min(105, 70 + (sec - 23) * 6);
    tracker.ingest(sec, { bpm: target, hasRR: true, rrMs: [60000 / target] });
    for (let f = 1; f <= 10; f++) tracker.advance(sec + f * 0.1);
  }
  const standState = tracker.getState(34);
  assert.ok(standState.displayBpm >= 98, `ska följa verklig pulsökning vid uppresning, fick ${standState.displayBpm}`);
});

test('load() sanerar korrupt JSON, array-rot, trasig activePace/prefs/rfResult och null-poster', () => {
  const m = {};
  const st = { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); } };
  for (const bad of ['{trasig', 'null', '[]', '99']) {
    st.setItem(BP.STORAGE_KEY, bad);
    const loaded = BP.load(st);
    assert.strictEqual(loaded.activePace.bpm, 6);
    assert.deepStrictEqual(loaded.sessions, []);
  }
  st.setItem(BP.STORAGE_KEY, JSON.stringify({
    activePace: { inhaleSec: -1, exhaleSec: 'bad' },
    rfResult: ['bad'],
    rhythmLabResult: 'bad',
    prefs: ['not-obj'],
    rfHistory: [null, 'x', { id: 'r1', bpm: 5.5 }],
    customPresets: [null, { id: 'c1', name: 'Calm' }],
    sessions: [null, 42, { id: 's1', durationSec: 300 }]
  }));
  const loaded = BP.load(st);
  assert.strictEqual(loaded.activePace.bpm, 6);
  assert.strictEqual(loaded.rfResult, null);
  assert.strictEqual(loaded.rhythmLabResult, null);
  assert.strictEqual(loaded.prefs.ieStyle, BP.DEFAULT_PREFS.ieStyle);
  assert.strictEqual(loaded.rfHistory.length, 1);
  assert.strictEqual(loaded.customPresets.length, 1);
  assert.strictEqual(loaded.sessions.length, 1);
});

test('save() trimmar gamla sparklines och sessioner vid QuotaExceededError', () => {
  const m = {};
  let limit = 2500;
  const st = {
    getItem: (k) => (k in m ? m[k] : null),
    setItem: (k, v) => {
      if (String(v).length > limit) throw new Error('QuotaExceededError');
      m[k] = String(v);
    }
  };
  const data = BP.defaultState();
  data.rfHistory = Array.from({ length: 12 }, (_, i) => ({
    id: 'r' + i,
    bpm: 5.5,
    candidates: [{ rateBpm: 5.5, sparkline: Array.from({ length: 40 }, () => 72) }]
  }));
  data.sessions = Array.from({ length: 40 }, (_, i) => ({ id: 's' + i, durationSec: 300 }));
  assert.ok(JSON.stringify(data).length > limit);
  assert.strictEqual(BP.save(st, data), true);
  const saved = BP.load(st);
  assert.ok(saved.rfHistory.length >= 3 && saved.rfHistory.length < 12);
  assert.ok(saved.sessions.length >= 10 && saved.sessions.length < 40);
});

test('computeHrvScore: öppen ln(RMSSD)-skala [1.5, 5.5] -> 0..100 och null vid ogiltig indata', () => {
  assert.strictEqual(DSP.computeHrvScore(null), null);
  assert.strictEqual(DSP.computeHrvScore(0), null);
  assert.strictEqual(DSP.computeHrvScore(-10), null);
  assert.strictEqual(DSP.computeHrvScore(NaN), null);
  const s15 = DSP.computeHrvScore(15);
  const s38 = DSP.computeHrvScore(38.9);
  const s120 = DSP.computeHrvScore(120);
  assert.ok(s15 < s38 && s38 < s120, `ska vara monotont stigande: ${s15}, ${s38}, ${s120}`);
  assert.strictEqual(s15, 30);
  assert.strictEqual(s38, 54);
  assert.strictEqual(s120, 82);
  assert.strictEqual(DSP.computeHrvScore(2), 0);
  assert.strictEqual(DSP.computeHrvScore(400), 100);
});

test('sliceRecentRRBySec anpassar antal slag efter puls (55 vs 105 bpm)', () => {
  const rrSlow = Array.from({ length: 80 }, () => 60000 / 55); // ~1091 ms/slag
  const rrFast = Array.from({ length: 120 }, () => 60000 / 105); // ~571 ms/slag
  const wSlow = DSP.sliceRecentRRBySec(rrSlow, 45, 16, 120);
  const wFast = DSP.sliceRecentRRBySec(rrFast, 45, 16, 120);
  const durSlow = wSlow.reduce((a, b) => a + b, 0) / 1000;
  const durFast = wFast.reduce((a, b) => a + b, 0) / 1000;
  assert.ok(durSlow >= 45 && durSlow < 47, `oväntad slow dur: ${durSlow}`);
  assert.ok(durFast >= 45 && durFast < 47, `oväntad fast dur: ${durFast}`);
  assert.ok(wFast.length > wSlow.length + 25, `snabb puls ska ge fler slag: ${wFast.length} vs ${wSlow.length}`);
});

test('computeHrvMetrics & analyzeSession: tidsdomän, Peak HRV, LF/HF i ms², signalkvalitet och kurva', () => {
  const { rrMs, wallMs } = genSyntheticRR(6.0, 6.0, 180, { baseHr: 70, peakAmp: 9.0, noiseAmp: 0.25, seed: 314 });
  const hrv = DSP.computeHrvMetrics(rrMs, { wallMs, curvePoints: 72 });
  assert.strictEqual(hrv.valid, true);
  assert.ok(hrv.rmssdMs > 20 && hrv.rmssdMs < 180, 'orimlig rmssd: ' + hrv.rmssdMs);
  assert.ok(hrv.sdnnMs > 20 && hrv.sdnnMs < 200, 'orimlig sdnn: ' + hrv.sdnnMs);
  assert.ok(Math.abs(hrv.lnRmssd - Math.log(hrv.rmssdMs)) < 0.02);
  assert.strictEqual(hrv.hrvScore, DSP.computeHrvScore(hrv.rmssdMs));
  assert.ok(hrv.peakHrvScore >= hrv.hrvScore);
  assert.ok(hrv.peakRmssdMs >= hrv.rmssdMs);
  assert.ok(hrv.pnn50Pct >= 0 && hrv.pnn50Pct <= 100);
  assert.ok(hrv.meanRrMs > 700 && hrv.meanRrMs < 1000);
  assert.ok(hrv.minHr <= hrv.meanHr && hrv.meanHr <= hrv.maxHr);
  assert.ok(hrv.lfPowerMs2 > hrv.hfPowerMs2, `6/min resonans ska ge LF > HF, fick LF=${hrv.lfPowerMs2}, HF=${hrv.hfPowerMs2}`);
  assert.ok(hrv.lfHfRatio > 1.5, 'förväntade LF/HF > 1.5, fick ' + hrv.lfHfRatio);
  assert.ok(Math.abs(hrv.totalPowerMs2 - (hrv.lfPowerMs2 + hrv.hfPowerMs2)) < 0.5);
  assert.strictEqual(hrv.quality.rating, 'good');
  assert.ok(hrv.hrCurve.length > 10 && hrv.hrCurve.length <= 72);

  // Full analyzeSession med baslinjepuls
  const full = DSP.analyzeSession({
    rateBpm: 6.0,
    rrMs,
    bpmSamples: [],
    wallMs,
    sensorTier: 'rr',
    baselineHr: 74,
    contactLostPct: 0
  });
  assert.strictEqual(full.valid, true);
  assert.strictEqual(full.hrDeltaSource, 'baseline');
  assert.ok(full.hrDelta < 0, '70 - 74 ska ge negativ hrDelta');
  assert.ok(full.avgCoherencePct >= 60, 'ren resonans ska ge hög koherens, fick ' + full.avgCoherencePct);
  assert.ok(full.signalQuality && full.signalQuality.rating === 'good');

  // Hög artefakthalt / dubblett-RR -> poor kvalitet
  const dup = rrMs.concat(rrMs.slice(0, Math.floor(rrMs.length * 0.4)));
  const hrvDup = DSP.computeHrvMetrics(dup, { wallMs });
  assert.strictEqual(hrvDup.quality.duplicateRrSuspected, true);
  assert.strictEqual(hrvDup.quality.rating, 'poor');

  // Smartklocka (Tier 2): inga RR-mått eller falsk signalkvalitet
  const watchBpm = genWatchBpm(6.0, 6.0, 120, 2, { baseHr: 72, peakAmp: 8.5, seed: 88 });
  const fullBpm = DSP.analyzeSession({ rateBpm: 6.0, bpmSamples: watchBpm, sensorTier: 'bpm', baselineHr: 75 });
  assert.strictEqual(fullBpm.valid, true);
  assert.strictEqual(fullBpm.hrvScore, null);
  assert.strictEqual(fullBpm.signalQuality, null);
  assert.ok(fullBpm.hrCurve.length >= 10);
});

test('Auto-Resonans: evaluated-flagga, markSegmentStarted, låst-läge utan falsk dubblett-RR och setMinFloor', () => {
  const ctrl = DSP.createAutoResonanceController({ startBpm: 6.0, windowSec: 60, trimSec: 15, lockSec: 120 });
  const early = ctrl.evaluate({ elapsedSec: 30, rrMs: [], sensorTier: 'rr' });
  assert.strictEqual(early.evaluated, false);
  assert.strictEqual(early.changed, false);

  // Warmup vid 6.0 -> ska byta till 5.75 och sätta evaluated: true
  const s1 = genSyntheticRR(6.0, 6.0, 60, { baseHr: 72, peakAmp: 10, noiseAmp: 0.25, seed: 101 });
  const r1 = ctrl.evaluate({ elapsedSec: 60, rrMs: s1.rrMs, sensorTier: 'rr' });
  assert.strictEqual(r1.evaluated, true);
  assert.strictEqual(r1.changed, true);
  assert.strictEqual(r1.targetBpm, 5.75);

  // Simulera 8 s fördröjning till nästa inandning
  ctrl.markSegmentStarted(68);
  const tooSoon = ctrl.evaluate({ elapsedSec: 120, rrMs: s1.rrMs, sensorTier: 'rr' });
  assert.strictEqual(tooSoon.evaluated, false, 'ska vänta fullt 60 s fönster från markSegmentStarted (68+60=128)');

  // Kör vidare tills locked
  let t = 68;
  let st = ctrl.getState();
  for (let i = 0; i < 6 && st.status !== 'locked'; i++) {
    t += 60;
    const seg = genSyntheticRR(st.targetBpm, 6.0, 60, { baseHr: 72, peakAmp: 10, noiseAmp: 0.25, seed: 200 + i });
    st = ctrl.evaluate({ elapsedSec: t, rrMs: seg.rrMs, sensorTier: 'rr' });
  }
  assert.strictEqual(st.status, 'locked');

  // Locked-läge: 2 nya 120 s segment ska evalueras utan falsk duplicateRrSuspected
  const goodLock = genSyntheticRR(st.targetBpm, 6.0, 120, { baseHr: 72, peakAmp: 10, noiseAmp: 0.25, seed: 301 });
  const lockOk = ctrl.evaluate({ elapsedSec: t + 120, rrMs: goodLock.rrMs, sensorTier: 'rr' });
  assert.strictEqual(lockOk.evaluated, true);
  assert.strictEqual(lockOk.lastEpoch.duplicateRrSuspected, false);
  assert.strictEqual(lockOk.status, 'locked');

  // setMinFloor höjer golvet och knuffar upp currentBpm direkt om under golvet
  const ctrlFloor = DSP.createAutoResonanceController({ startBpm: 5.5, windowSec: 60, trimSec: 15 });
  const f1 = ctrlFloor.evaluate({ elapsedSec: 60, rrMs: genSyntheticRR(5.5, 5.5, 60, { seed: 401 }).rrMs, sensorTier: 'rr' });
  assert.strictEqual(f1.targetBpm, 5.25);
  const raised = ctrlFloor.setMinFloor(5.5);
  assert.strictEqual(raised.changed, true);
  assert.strictEqual(raised.targetBpm, 5.5);
  assert.strictEqual(raised.corridor[0], 5.5);
});

test('logSession & summarizeProgress: nya HRV-/baslinjefält, stående läge, icke-HRV-filter, kurvbeskärning och backup-roundtrip', () => {
  const st = mem();
  const sampleCurve = Array.from({ length: 40 }, (_, i) => 68 + Math.sin(i * 0.4) * 5);
  // Logga 32 pass så äldre hrCurve beskärs
  for (let i = 0; i < 32; i++) {
    BP.logSession(st, {
      mode: i === 31 ? 'acute' : 'daily',
      usesHrv: i !== 31,
      bpm: i === 31 ? 12.0 : 5.5,
      inhaleSec: i === 31 ? 2.0 : 4.4,
      exhaleSec: i === 31 ? 2.0 : 6.5,
      durationSec: 600,
      posture: i % 4 === 0 ? 'standing' : 'supine',
      sensorTier: 'rr',
      meanHr: 70,
      minHr: 60,
      maxHr: 84,
      avgCoherencePct: i === 31 ? 10 : 72,
      rsaAmp: i === 31 ? 1.5 : 9.8,
      rmssdMs: 42 + (i % 5) * 4,
      sdnnMs: 58,
      pnn50Pct: 18.5,
      meanRrMs: 857.2,
      lfPowerMs2: 1850.4,
      hfPowerMs2: 320.2,
      totalPowerMs2: 2170.6,
      lfHfRatio: 5.78,
      baselineHr: 74,
      baselineRmssdMs: 24.0,
      baselineSdnnMs: 36.0,
      signalQuality: { rating: 'good', artifactCount: 2, artifactPct: 0.3, beatCount: 700 },
      hrCurve: sampleCurve,
      baselineHrCurve: sampleCurve.slice(0, 20)
    }, `2026-12-${String(Math.min(28, 1 + i)).padStart(2, '0')}T08:00:00Z`);
  }

  const loaded = BP.load(st);
  assert.strictEqual(loaded.sessions.length, 32);
  // Senaste sessionen (index 0) är akutpasset (usesHrv: false)
  assert.strictEqual(loaded.sessions[0].usesHrv, false);
  assert.ok(Array.isArray(loaded.sessions[0].hrCurve));
  assert.strictEqual(loaded.sessions[31].hrCurve, undefined, 'hrCurve ska beskäras efter 30 sessioner');
  assert.strictEqual(loaded.sessions[31].baselineHrCurve, undefined, 'baselineHrCurve ska beskäras efter 30 sessioner');
  assert.strictEqual(loaded.sessions[1].lfHfRatio, 5.78);
  assert.strictEqual(loaded.sessions[1].hrvScore, DSP.computeHrvScore(loaded.sessions[1].rmssdMs));

  const prog = BP.summarizeProgress(loaded, Date.parse('2026-12-28T12:00:00Z'));
  assert.ok(prog.byPosture.standing.sessions > 0, 'standing ska finnas i byPosture');
  assert.strictEqual(prog.avgCoherencePct, 72, 'usesHrv: false akutpass (10%) får inte dra ner koherenssnittet');
  assert.ok(prog.hrvScoreSeries.length >= 20);
  assert.ok(prog.baselineRmssdSeries.length >= 20);
  assert.ok(prog.baselineHrvScoreSeries.length >= 20);

  // Backup roundtrip bevarar de utökade fälten
  const exp = Backup.exportAll(st, '2026-12-28T12:00:00Z');
  const fresh = mem();
  assert.strictEqual(Backup.importAll(fresh, JSON.parse(JSON.stringify(exp))).ok, true);
  assert.strictEqual(BP.load(fresh).sessions[1].totalPowerMs2, 2170.6);
  assert.strictEqual(BP.load(fresh).sessions[1].signalQuality.rating, 'good');
});

setTimeout(() => {
  console.log(`\n${passed} lyckades, ${failed} misslyckades`);
  process.exit(failed ? 1 : 0);
}, 250);
