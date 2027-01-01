// Beroendefria tester för ADaPT-motorn (js/adapt-engine.js).
// Körs med: node tests/adapt.test.js
'use strict';

const assert = require('assert');
const path = require('path');
const A = require(path.join(__dirname, '..', 'js', 'adapt-engine.js'));
const CHOP = require(path.join(__dirname, '..', 'js', 'chop-program.js'));
const POTS = require(path.join(__dirname, '..', 'js', 'pots-registry.js'));

let passed = 0, failed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ok  ' + name);
  } catch (e) {
    failed++;
    console.log('FAIL  ' + name + '\n      ' + (e.stack || e.message));
  }
}

const makeStorage = (init = {}) => {
  const map = Object.assign({}, init);
  return {
    map,
    getItem: (k) => (k in map ? map[k] : null),
    setItem: (k, v) => { map[k] = String(v); },
    removeItem: (k) => { delete map[k]; }
  };
};

test('STAGES innehåller 5 steg (0–4) med rimliga mål och tvåspråkiga texter', () => {
  assert.strictEqual(A.STAGES.length, 5);
  A.STAGES.forEach((st, i) => {
    assert.strictEqual(st.id, i);
    assert.ok(st.nameSv && st.nameEn && st.shortSv && st.shortEn);
    assert.ok(st.examplesSv && st.examplesEn);
    assert.ok(st.measureHintSv && st.measureHintEn);
  });
  assert.strictEqual(A.getStage(0).maxStep, 1);
  assert.strictEqual(A.getStage(0).goalMin, 10);
  for (let i = 1; i <= 4; i++) {
    assert.strictEqual(A.getStage(i).maxStep, 3);
    assert.strictEqual(A.getStage(i).goalMin, 20);
  }
  assert.strictEqual(A.clampStage(-2), 0);
  assert.strictEqual(A.clampStage(99), 4);
});

test('sanitizeRhr tillåter stående POTS-vilopuls upp till 150 bpm och avvisar ogiltigt', () => {
  assert.strictEqual(A.sanitizeRhr(35), 35);
  assert.strictEqual(A.sanitizeRhr(128), 128);
  assert.strictEqual(A.sanitizeRhr(150), 150);
  assert.strictEqual(A.sanitizeRhr(34), null);
  assert.strictEqual(A.sanitizeRhr(151), null);
  assert.strictEqual(A.sanitizeRhr(''), null);
  assert.strictEqual(A.sanitizeRhr(null), null);
  assert.strictEqual(A.sanitizeRhr('abc'), null);
});

test('targetFor räknar +10–15 i Steg 0, +15–20 i Steg 1–4, +5 per delsteg och styrketak', () => {
  const s0 = A.start(A.defaultState(), { stage: 0, restingHr: 70 }, '2026-05-01');
  const t00 = A.targetFor(s0);
  assert.strictEqual(t00.low, 80);
  assert.strictEqual(t00.high, 85);
  assert.strictEqual(t00.strengthMax, 85);
  assert.strictEqual(t00.rpe, 1);
  assert.strictEqual(t00.useRpe, false);

  const t01 = A.targetFor(A.advanceStep(s0));
  assert.strictEqual(t01.low, 85);
  assert.strictEqual(t01.high, 90);
  assert.strictEqual(t01.strengthMax, 90);
  assert.strictEqual(t01.rpe, 2);

  let s1 = A.start(A.defaultState(), { stage: 1, restingHr: 68 }, '2026-05-01');
  assert.deepStrictEqual([A.targetFor(s1).low, A.targetFor(s1).high, A.targetFor(s1).strengthMax, A.targetFor(s1).rpe], [83, 88, 88, 2]);
  s1 = A.advanceStep(s1);
  assert.deepStrictEqual([A.targetFor(s1).low, A.targetFor(s1).high, A.targetFor(s1).rpe], [88, 93, 3]);
  s1 = A.advanceStep(s1);
  assert.deepStrictEqual([A.targetFor(s1).low, A.targetFor(s1).high, A.targetFor(s1).rpe], [93, 98, 4]);
  s1 = A.advanceStep(s1);
  assert.deepStrictEqual([A.targetFor(s1).low, A.targetFor(s1).high, A.targetFor(s1).rpe], [98, 103, 5]);
  // Förbi maxStep stannar kvar
  assert.strictEqual(A.advanceStep(s1).step, 3);
});

test('targetFor faller tillbaka till RPE utan vilopuls eller vid explicit useRpe', () => {
  const noRhr = A.start(A.defaultState(), { stage: 2 }, '2026-05-01');
  const t1 = A.targetFor(noRhr);
  assert.strictEqual(t1.hasRestingHr, false);
  assert.strictEqual(t1.useRpe, true);
  assert.strictEqual(t1.explicitRpe, false);
  assert.strictEqual(t1.low, null);

  const explicit = A.setUseRpe(A.setRestingHr(noRhr, 2, 74, '2026-05-01'), true);
  const t2 = A.targetFor(explicit);
  assert.strictEqual(t2.hasRestingHr, true);
  assert.strictEqual(t2.useRpe, true);
  assert.strictEqual(t2.explicitRpe, true);
  assert.strictEqual(t2.low, 89);
});

test('orthostaticSummary beräknar Δ bpm från liggande baslinje över ställningar', () => {
  let s = A.defaultState();
  s = A.setRestingHr(s, 1, 64, '2026-05-01');
  s = A.setRestingHr(s, 2, 72, '2026-05-02');
  s = A.setRestingHr(s, 3, 84, '2026-05-03');
  s = A.setRestingHr(s, 4, 108, '2026-05-04');
  const o = A.orthostaticSummary(s);
  assert.strictEqual(o.baseline, 64);
  assert.strictEqual(o.baselineSource, 'supine');
  assert.strictEqual(o.deltaRecumbent, 8);
  assert.strictEqual(o.deltaSeated, 20);
  assert.strictEqual(o.deltaStanding, 44);
  assert.strictEqual(o.rows.length, 5);
});

test('checkTransitionSafety flaggar ok / borderline / high mot föregående stegs övre målzon', () => {
  // Steg 3 med vila 80, nivå 3 (+30–35) => övre målzon 115 bpm
  let s = A.start(A.defaultState(), { stage: 3, step: 3, restingHr: 80 }, '2026-05-01');
  const okRes = A.checkTransitionSafety(s, 4, 102);
  assert.strictEqual(okRes.severity, 'ok');
  assert.strictEqual(okRes.ready, true);
  assert.strictEqual(okRes.prevHigh, 115);
  const borderRes = A.checkTransitionSafety(s, 4, 112);
  assert.strictEqual(borderRes.severity, 'borderline');
  assert.strictEqual(borderRes.ready, true);
  assert.strictEqual(borderRes.delta, -3);
  const highRes = A.checkTransitionSafety(s, 4, 118);
  assert.strictEqual(highRes.severity, 'high');
  assert.strictEqual(highRes.ready, false);
  assert.strictEqual(highRes.delta, 3);
  assert.strictEqual(A.checkTransitionSafety(s, 0, 70), null);
});

test('computeRestingHrFromSamples filtrerar brus och returnerar median', () => {
  assert.strictEqual(A.computeRestingHrFromSamples([]), null);
  assert.strictEqual(A.computeRestingHrFromSamples([10, 250, NaN]), null);
  assert.strictEqual(A.computeRestingHrFromSamples([70, 72, 145, 71, 69]), 71);
  assert.strictEqual(A.computeRestingHrFromSamples([80, 82, 84, 86]), 83);
});

test('buildCardioSession bygger steady, uppdelade block (2/3) och intervaller med korrekt totalSec', () => {
  const base = A.start(A.defaultState(), { stage: 2, restingHr: 75, durationMin: 15, warmupMin: 4, cooldownMin: 4 }, '2026-05-01');
  const steady = A.buildCardioSession(base);
  assert.strictEqual(steady.day.index, 'adapt-2');
  assert.ok(steady.day.cardio.code.startsWith('ADAPT-S2P0'));
  assert.strictEqual(steady.continuous, true);
  assert.strictEqual(steady.day.cardio.segments.length, 3);
  assert.strictEqual(steady.day.cardio.totalSec, (4 + 15 + 4) * 60);
  assert.strictEqual(steady.zones.bpLow, 90);
  assert.strictEqual(steady.zones.bpHigh, 95);

  // 3 block med 2 min aktiv vila mellan varje => 15 + 2 + 2 + 4 + 4 = 27 min
  const split3 = A.buildCardioSession(A.setSplitBlocks(base, 3));
  assert.strictEqual(split3.continuous, false);
  assert.strictEqual(split3.splitBlocks, 3);
  assert.strictEqual(split3.day.cardio.segments.reduce((n, g) => n + g.seconds, 0), split3.day.cardio.totalSec);
  assert.strictEqual(split3.day.cardio.totalMin, 27);

  // Intervaller
  const iv = A.buildCardioSession(A.setSessionMode(A.setDuration(base, 16), 'interval'));
  assert.strictEqual(iv.sessionMode, 'interval');
  assert.strictEqual(iv.continuous, false);
  assert.strictEqual(iv.day.cardio.segments.filter(g => g.zone === 'mss').length, 4);
  assert.strictEqual(iv.day.cardio.segments.reduce((n, g) => n + g.seconds, 0), iv.day.cardio.totalSec);
});

test('weekStats & evaluateReadiness täcker needs_rhr, keep_building, build_duration, reduce_splits, advance_step, advance_stage, maintenance och backoff', () => {
  const today = '2026-05-10';

  // needs_rhr
  const noRhr = A.start(A.defaultState(), { stage: 1, durationMin: 10 }, today);
  assert.strictEqual(A.evaluateReadiness(noRhr, today).status, 'needs_rhr');

  // keep_building (1 pass)
  let s = A.start(A.defaultState(), { stage: 1, restingHr: 68, durationMin: 10 }, '2026-05-01');
  s = A.recordSession(s, { id: 'c1', date: '2026-05-08', type: 'cardio', workMinutes: 10, minutes: 18, continuous: true, symptom: 'ok' }, today);
  assert.strictEqual(A.evaluateReadiness(s, today).status, 'keep_building');

  // build_duration (2 ok-dagar under goalMin 20)
  s = A.recordSession(s, { id: 'c2', date: '2026-05-10', type: 'cardio', workMinutes: 10, minutes: 18, continuous: true, symptom: 'ok' }, today);
  const bd = A.evaluateReadiness(s, today);
  assert.strictEqual(bd.status, 'build_duration');
  assert.ok(bd.suggestedDuration > 10 && bd.suggestedDuration <= 20);

  // reduce_splits (goalMin uppnådd men splitBlocks === 2)
  let sp = A.start(A.defaultState(), { stage: 1, restingHr: 68, durationMin: 20, splitBlocks: 2 }, '2026-05-01');
  sp = A.recordSession(sp, { id: 's1', date: '2026-05-08', type: 'cardio', workMinutes: 20, continuous: false, symptom: 'ok' }, today);
  sp = A.recordSession(sp, { id: 's2', date: '2026-05-09', type: 'cardio', workMinutes: 20, continuous: false, symptom: 'ok' }, today);
  sp = A.recordSession(sp, { id: 's3', date: '2026-05-10', type: 'cardio', workMinutes: 20, continuous: false, symptom: 'ok' }, today);
  assert.strictEqual(A.weekStats(sp, today).qualifyingDays, 0); // ej continuous
  assert.strictEqual(A.evaluateReadiness(sp, today).status, 'reduce_splits');

  // advance_step (3 sammanhängande 20-min ok-dagar på 3 olika datum)
  let adv = A.start(A.defaultState(), { stage: 1, step: 0, restingHr: 68, durationMin: 20 }, '2026-05-01');
  ['2026-05-05', '2026-05-07', '2026-05-09'].forEach((d, i) => {
    adv = A.recordSession(adv, { id: 'a' + i, date: d, type: 'cardio', workMinutes: 20, continuous: true, symptom: 'ok' }, today);
  });
  const advRes = A.evaluateReadiness(adv, today);
  assert.strictEqual(advRes.status, 'advance_step');
  assert.strictEqual(advRes.nextStep, 1);

  // Fördröjd PEM-uppdatering av senaste passet (inom 48h) triggar backoff direkt!
  assert.strictEqual(A.weekStats(adv, today).latestEditable.id, 'a2');
  const afterPem = A.updateSessionSymptom(adv, 'a2', 'worse');
  assert.strictEqual(A.evaluateReadiness(afterPem, today).status, 'backoff');

  // advance_stage (på maxStep i Steg 1)
  let stg = A.start(A.defaultState(), { stage: 1, step: 3, restingHr: 68, durationMin: 20 }, '2026-05-01');
  ['2026-05-06', '2026-05-08', '2026-05-10'].forEach((d, i) => {
    stg = A.recordSession(stg, { id: 'g' + i, date: d, type: 'cardio', workMinutes: 20, continuous: true, symptom: 'ok' }, today);
  });
  const stgRes = A.evaluateReadiness(stg, today);
  assert.strictEqual(stgRes.status, 'advance_stage');
  assert.strictEqual(stgRes.nextStage, 2);

  // maintenance (på maxStep i Steg 4)
  let maint = A.start(A.defaultState(), { stage: 4, step: 3, restingHr: 96, durationMin: 20 }, '2026-05-01');
  ['2026-05-06', '2026-05-08', '2026-05-10'].forEach((d, i) => {
    maint = A.recordSession(maint, { id: 'm' + i, date: d, type: 'cardio', workMinutes: 20, continuous: true, symptom: 'ok' }, today);
  });
  assert.strictEqual(A.evaluateReadiness(maint, today).status, 'maintenance');
});

test('stepBack går ned delsteg, sedan föregående ställnings mildare delsteg (1), sedan kortar tid i Steg 0', () => {
  let s = A.start(A.defaultState(), { stage: 2, step: 1, durationMin: 20 }, '2026-05-01');
  s = A.stepBack(s);
  assert.strictEqual(s.stage, 2);
  assert.strictEqual(s.step, 0);
  s = A.stepBack(s);
  assert.strictEqual(s.stage, 1);
  assert.strictEqual(s.step, 1);

  let s0 = A.start(A.defaultState(), { stage: 0, step: 0, durationMin: 8 }, '2026-05-01');
  s0 = A.stepBack(s0);
  assert.strictEqual(s0.stage, 0);
  assert.strictEqual(s0.durationMin, 6);
});

test('suggestStageFromChop & suggestChopFromAdapt ger rimliga förslag', () => {
  const m4Idx = CHOP.DAYS.findIndex(d => d.month === 4);
  const fromM4 = A.suggestStageFromChop({ started: true, idx: m4Idx }, CHOP.DAYS);
  assert.strictEqual(fromM4.stage, 3);

  const fromS3 = A.suggestChopFromAdapt({ started: true, stage: 3, step: 0, durationMin: 15 });
  assert.deepStrictEqual(fromS3, { month: 4, week: 1 });
  const fromS4 = A.suggestChopFromAdapt({ started: true, stage: 4, step: 0, durationMin: 15 });
  assert.deepStrictEqual(fromS4, { month: 5, week: 1 });
});

test('load/save rundtrippar state säkert och klämpar ogiltiga fält', () => {
  const st = makeStorage();
  const s = A.start(A.defaultState(), { stage: 3, step: 2, restingHr: 88, durationMin: 18, warmupMin: 5, cooldownMin: 3 }, '2026-05-01');
  A.save(s, st);
  const loaded = A.load(st);
  assert.strictEqual(loaded.started, true);
  assert.strictEqual(loaded.stage, 3);
  assert.strictEqual(loaded.step, 2);
  assert.strictEqual(loaded.restingHrByStage['3'], 88);
  assert.strictEqual(loaded.durationMin, 18);
  assert.strictEqual(loaded.warmupMin, 5);
  assert.strictEqual(loaded.cooldownMin, 3);

  const bad = makeStorage({ [A.STORAGE_KEY]: JSON.stringify({ stage: 99, step: 99, durationMin: 999, splitBlocks: 9 }) });
  const clamped = A.load(bad);
  assert.strictEqual(clamped.stage, 4);
  assert.strictEqual(clamped.step, 3);
  assert.strictEqual(clamped.durationMin, A.BOUNDS.durMax);
  assert.strictEqual(clamped.splitBlocks, 3);
});

test('POTS.buildTrainingHistory klassificerar ADaPT-kondition och gång korrekt', () => {
  const rows = POTS.buildTrainingHistory([
    { id: 'ad1', name: 'ADaPT: Gång', program: 'adapt', stage: 4, step: 1, activity: 'walking', date: '2026-05-10T10:00:00Z', minutes: 24, avgHr: 118, maxHr: 129 },
    { id: 'ad0', name: 'ADaPT: Cykling', program: 'adapt', stage: 0, step: 0, activity: 'cycling', position: 'reclined', date: '2026-05-09T10:00:00Z', minutes: 12 }
  ], [], {});
  assert.strictEqual(rows.length, 2);
  assert.strictEqual(rows[0].category, 'cardio');
  assert.ok(String(rows[0].difficulty || '').includes('ADaPT'));
  assert.strictEqual(rows[1].category, 'cardio');
  assert.ok(String(rows[1].difficulty || '').includes('Förfas'));
});

test('recommendedPosturesForStage & effectiveStrengthPostures matchar styrkepositioner efter ADaPT-steg', () => {
  const all = { liggande: true, sittande: true, 'stående': true };
  assert.deepStrictEqual(A.recommendedPosturesForStage(0), { liggande: true, sittande: false, 'stående': false });
  assert.deepStrictEqual(A.recommendedPosturesForStage(2), { liggande: true, sittande: false, 'stående': false });
  assert.deepStrictEqual(A.recommendedPosturesForStage(3), { liggande: true, sittande: true, 'stående': false });
  assert.deepStrictEqual(A.recommendedPosturesForStage(4), all);

  let s = A.start(A.defaultState(), { stage: 2 }, '2026-05-01');
  assert.deepStrictEqual(A.effectiveStrengthPostures(s, all), { liggande: true, sittande: false, 'stående': false }); // på som default
  s = A.setAutoMatchStrengthPostures(s, false);
  assert.deepStrictEqual(A.effectiveStrengthPostures(s, all), all);
  s = A.setAutoMatchStrengthPostures(s, true);
  s = A.setStage(s, 3, {}, '2026-05-02');
  assert.deepStrictEqual(A.effectiveStrengthPostures(s, { liggande: true, sittande: false, 'stående': false }), { liggande: true, sittande: false, 'stående': false });
});

test('restingHrTrend lagrar vilopulshistorik per ställning, deduplicerar samma dag och räknar förändring', () => {
  let s = A.start(A.defaultState(), { stage: 4, restingHr: 114 }, '2026-05-01');
  s = A.setRestingHr(s, 4, 110, '2026-05-01'); // samma dag skriver över
  s = A.setRestingHr(s, 4, 96, '2026-06-15');
  s = A.setRestingHr(s, 1, 66, '2026-05-01');
  const trend = A.restingHrTrend(s);
  assert.strictEqual(trend.totalMeasurements, 3);
  assert.strictEqual(trend.byStage['4'].count, 2);
  assert.strictEqual(trend.byStage['4'].first.bpm, 110);
  assert.strictEqual(trend.byStage['4'].latest.bpm, 96);
  assert.strictEqual(trend.byStage['4'].change, -14);

  // Bakåtkompatibilitet: seedar från restingHrByStage om restingHrHistory saknas
  const legacy = { restingHrByStage: { '2': 74 }, measuredAtByStage: { '2': '2026-04-01' } };
  const legTrend = A.restingHrTrend(legacy);
  assert.strictEqual(legTrend.byStage['2'].count, 1);
  assert.strictEqual(legTrend.byStage['2'].latest.bpm, 74);
});

test('buildGentleOverride bygger ett skonsamt dagspass utan att ändra ordinarie state', () => {
  const s = A.start(A.defaultState(), { stage: 3, step: 2, durationMin: 20, warmupMin: 5, cooldownMin: 5, restingHr: 84 }, '2026-05-01');
  const ov = A.buildGentleOverride(s);
  assert.strictEqual(ov.stage, 2);
  assert.strictEqual(ov.step, 0);
  assert.strictEqual(ov.durationMin, 10);
  assert.strictEqual(ov.warmupMin, 3);
  assert.strictEqual(ov.cooldownMin, 3);
  assert.strictEqual(ov.gentle, true);

  const sess = A.buildCardioSession(s, ov);
  assert.strictEqual(sess.gentle, true);
  assert.strictEqual(sess.stageInfo.id, 2);
  assert.strictEqual(sess.workMinutes, 10);
  assert.ok(sess.kickerSv.includes('Skonsamt pass'));
  assert.ok(sess.kickerEn.includes('Gentle day'));
  // Ordinarie state helt orört
  assert.strictEqual(s.stage, 3);
  assert.strictEqual(s.durationMin, 20);
});

test('recommendToday ger rytmen Kondition -> Styrka -> Kondition -> Vila -> Styrka -> Kondition -> Vila och respekterar >=48h styrkeåterhämtning', () => {
  let s = A.start(A.defaultState(), { stage: 2, restingHr: 74, durationMin: 15 }, '2026-05-04');
  // Dag 1 (mån): färsk start -> kondition
  assert.strictEqual(A.recommendToday(s, '2026-05-04').type, 'cardio');
  s = A.recordSession(s, { id: 'd1', date: '2026-05-04', type: 'cardio', workMinutes: 15, symptom: 'ok' }, '2026-05-04');
  // Samma dag -> done, imorgon -> strength
  const done1 = A.recommendToday(s, '2026-05-04');
  assert.strictEqual(done1.type, 'done');
  assert.strictEqual(done1.tomorrowType, 'strength');

  // Dag 2 (tis): kondition igår -> styrka
  assert.strictEqual(A.recommendToday(s, '2026-05-05').type, 'strength');
  s = A.recordSession(s, { id: 'd2', date: '2026-05-05', type: 'strength', minutes: 25, symptom: 'ok' }, '2026-05-05');

  // Dag 3 (ons): styrka igår -> kondition (aldrig styrka två dagar i rad)
  assert.strictEqual(A.recommendToday(s, '2026-05-06').type, 'cardio');
  s = A.recordSession(s, { id: 'd3', date: '2026-05-06', type: 'cardio', workMinutes: 15, symptom: 'ok' }, '2026-05-06');

  // Dag 4 (tor): 3 träningsdagar i rad -> vilodag
  const d4 = A.recommendToday(s, '2026-05-07');
  assert.strictEqual(d4.type, 'rest');
  assert.strictEqual(d4.reason, 'recovery_streak');

  // Dag 5 (fre): vilodag igår, styrka för 3 d sen -> styrka
  const d5 = A.recommendToday(s, '2026-05-08');
  assert.strictEqual(d5.type, 'strength');
  assert.strictEqual(d5.daysSinceStrength, 3);
  s = A.recordSession(s, { id: 'd5', date: '2026-05-08', type: 'strength', minutes: 25, symptom: 'ok' }, '2026-05-08');

  // Dag 6 (lör): styrka igår -> kondition (3/3)
  assert.strictEqual(A.recommendToday(s, '2026-05-09').type, 'cardio');
  s = A.recordSession(s, { id: 'd6', date: '2026-05-09', type: 'cardio', workMinutes: 15, symptom: 'ok' }, '2026-05-09');

  // Dag 7 (sön): veckomål 3+2 uppfyllt -> vilodag
  const d7 = A.recommendToday(s, '2026-05-10');
  assert.strictEqual(d7.type, 'rest');
  assert.strictEqual(d7.reason, 'weekly_goal');
});

test('recommendToday reagerar på skov (worse), Förfas (varannan dag) och CHOP-historik vid programbyte', () => {
  // Skov igår -> vilodag (flare)
  let sf = A.start(A.defaultState(), { stage: 2, restingHr: 72 }, '2026-05-01');
  sf = A.recordSession(sf, { id: 'f1', date: '2026-05-09', type: 'cardio', workMinutes: 12, symptom: 'worse' }, '2026-05-09');
  const rf = A.recommendToday(sf, '2026-05-10');
  assert.strictEqual(rf.type, 'rest');
  assert.strictEqual(rf.reason, 'flare');

  // Förfas (Steg 0): tränade igår -> varannan dag vila
  let s0 = A.start(A.defaultState(), { stage: 0, restingHr: 70 }, '2026-05-01');
  s0 = A.recordSession(s0, { id: 'p1', date: '2026-05-09', type: 'cardio', workMinutes: 5, symptom: 'ok' }, '2026-05-09');
  const r0 = A.recommendToday(s0, '2026-05-10');
  assert.strictEqual(r0.type, 'rest');
  assert.strictEqual(r0.reason, 'stage0_pacing');

  // Programbyte: styrka körd i CHOP igår via extraEvents -> ADaPT rekommenderar kondition (inte styrka 2 d i rad)
  const fresh = A.start(A.defaultState(), { stage: 2, restingHr: 72 }, '2026-05-10');
  const rSwitch = A.recommendToday(fresh, '2026-05-10', [{ date: '2026-05-09', type: 'strength' }]);
  assert.strictEqual(rSwitch.type, 'cardio');
  assert.strictEqual(rSwitch.daysSinceStrength, 1);
  assert.strictEqual(rSwitch.strengthDays7, 1);
});

test('autoProgress är avaktiverad (alltid manuellt läge) och ändrar aldrig dosering automatiskt', () => {
  const sess = (s, id, date, symptom, mins) => A.recordSession(s, { id, date, type: 'cardio', workMinutes: mins, minutes: mins, symptom, continuous: true }, date);

  // Manuellt läge gäller alltid även om 'auto' skickas in
  let m = A.start(A.defaultState(), { stage: 2, restingHr: 72, durationMin: 10, progressionMode: 'auto' }, '2026-06-01');
  assert.strictEqual(m.progressionMode, 'manual');
  assert.strictEqual(A.setProgressionMode(m, 'auto').progressionMode, 'manual');
  assert.strictEqual(A.reset(m).progressionMode, 'manual');

  m = sess(m, 'a1', '2026-06-01', 'ok', 10);
  m = sess(m, 'a2', '2026-06-02', 'ok', 10);
  assert.strictEqual(A.autoProgress(m, '2026-06-03'), m);
  assert.strictEqual(m.durationMin, 10);
  assert.strictEqual(m.step, 0);

  // Inte heller vid 'worse' ändras doseringen automatiskt — användaren väljer själv manuellt
  let w = A.start(A.defaultState(), { stage: 2, restingHr: 72, durationMin: 20, step: 2 }, '2026-06-01');
  w = sess(w, 'd1', '2026-06-03', 'worse', 20);
  assert.strictEqual(A.autoProgress(w, '2026-06-03'), w);
  assert.strictEqual(w.step, 2);
  assert.strictEqual(w.durationMin, 20);

  // Äldre sparad state med progressionMode: 'auto' normaliseras till 'manual' vid laddning
  const st = makeStorage();
  st.setItem(A.STORAGE_KEY, JSON.stringify({ version: 1, started: true, stage: 2, step: 1, durationMin: 15, progressionMode: 'auto', lastAutoKey: 'x', lastAutoChange: { kind: 'duration' }, log: [] }));
  const loaded = A.load(st);
  assert.strictEqual(loaded.progressionMode, 'manual');
  assert.strictEqual(loaded.lastAutoKey, null);
  assert.strictEqual(loaded.lastAutoChange, null);
});

test('removeSession tar bort felaktigt loggat pass och uppdaterar dagens rekommendation', () => {
  let s = A.start(A.defaultState(), { stage: 2, restingHr: 72, durationMin: 10 }, '2026-06-01');
  s = A.recordSession(s, { id: 'c1', date: '2026-06-01', type: 'cardio', workMinutes: 10, minutes: 10, symptom: 'ok' }, '2026-06-01');
  // Dag 2: styrka rekommenderas -> användaren råkar klicka Klar på styrka
  assert.strictEqual(A.recommendToday(s, '2026-06-02').type, 'strength');
  s = A.recordSession(s, { id: 'st1', date: '2026-06-02', type: 'strength', minutes: 20, passName: 'CHOP Styrka A', symptom: 'ok' }, '2026-06-02');
  assert.strictEqual(A.weekStats(s, '2026-06-02').strengthDoneToday, true);
  assert.strictEqual(A.recommendToday(s, '2026-06-02').type, 'done');
  assert.strictEqual(s.lastTrainingDate, '2026-06-02');

  // Ta tillbaka styrkepasset -> tillbaka till styrkerekommendation och tidigare lastTrainingDate
  s = A.removeSession(s, 'st1');
  assert.strictEqual(A.weekStats(s, '2026-06-02').strengthDoneToday, false);
  assert.strictEqual(A.recommendToday(s, '2026-06-02').type, 'strength');
  assert.strictEqual(s.lastTrainingDate, '2026-06-01');

  // Ta bort enda konditionspasset nollställer lastTrainingDate
  let s0 = A.start(A.defaultState(), { stage: 0, restingHr: 70, durationMin: 10 }, '2026-06-01');
  s0 = A.recordSession(s0, { id: 'bad1', date: '2026-06-01', type: 'cardio', workMinutes: 10, minutes: 10, symptom: 'worse' }, '2026-06-01');
  s0 = A.removeSession(s0, 'bad1');
  assert.strictEqual(s0.durationMin, 10);
  assert.strictEqual(s0.lastTrainingDate, null);
});

test('recommendStart föreslår rätt startsteg och starttid utifrån tålighet och träningsvana', () => {
  const r0 = A.recommendStart({ tolerance: 'very_low', fitness: 'new' });
  assert.strictEqual(r0.stage, 0);
  assert.strictEqual(r0.durationMin, 5);
  assert.ok(r0.reasonSv && r0.reasonEn);

  const r1 = A.recommendStart({ tolerance: 'supine', fitness: 'new' });
  assert.strictEqual(r1.stage, 1);
  assert.strictEqual(r1.durationMin, 5);

  const r2 = A.recommendStart({ tolerance: 'recumbent', fitness: 'some' });
  assert.strictEqual(r2.stage, 2);
  assert.strictEqual(r2.durationMin, 10);

  const r3 = A.recommendStart({ tolerance: 'standing', fitness: 'regular' });
  assert.strictEqual(r3.stage, 4);
  assert.strictEqual(r3.durationMin, 15);

  const rSens = A.recommendStart({ tolerance: 'standing', fitness: 'some', aftermath: 'sensitive' });
  assert.strictEqual(rSens.stage, 3);
  assert.strictEqual(rSens.durationMin, 5);
});

test('pacingMode behandlar puls som tak (vila + 15), pausar upptrappning, tvingar vilodag emellan och sparas säkert', () => {
  let s = A.start(A.defaultState(), { stage: 2, step: 2, restingHr: 70, durationMin: 10, progressionMode: 'auto', pacingMode: true }, '2026-06-01');
  const t = A.targetFor(s);
  assert.strictEqual(t.pacingMode, true);
  assert.strictEqual(t.low, null);
  assert.strictEqual(t.high, 85);
  assert.strictEqual(t.strengthMax, 85);
  assert.strictEqual(t.rpe, 2);

  // buildCardioSession tvingar steady + recovery-zon med recMax === taket
  const sessObj = A.buildCardioSession(A.setSessionMode(s, 'interval'));
  assert.strictEqual(sessObj.sessionMode, 'steady');
  assert.strictEqual(sessObj.pacingMode, true);
  assert.strictEqual(sessObj.zones.recMax, 85);
  assert.ok(sessObj.day.cardio.segments.some(g => g.zone === 'recovery'));

  // evaluateReadiness & autoProgress höjer aldrig tid/intensitet i pacingMode
  s = A.recordSession(s, { id: 'p1', date: '2026-06-01', type: 'cardio', workMinutes: 10, continuous: true, symptom: 'ok' }, '2026-06-01');
  s = A.recordSession(s, { id: 'p2', date: '2026-06-03', type: 'cardio', workMinutes: 10, continuous: true, symptom: 'ok' }, '2026-06-03');
  assert.strictEqual(A.evaluateReadiness(s, '2026-06-04').status, 'pacing');
  const afterAuto = A.autoProgress(s, '2026-06-04');
  assert.strictEqual(afterAuto.durationMin, 10);
  assert.strictEqual(afterAuto.step, 2);

  // recommendToday lägger vilodag efter träningsdag i pacingMode
  const recNext = A.recommendToday(s, '2026-06-04');
  assert.strictEqual(recNext.type, 'rest');
  assert.strictEqual(recNext.reason, 'pacing_rest');

  // Sparas/laddas och bevaras vid reset
  const st = makeStorage();
  A.save(s, st);
  assert.strictEqual(A.load(st).pacingMode, true);
  assert.strictEqual(A.reset(s).pacingMode, true);
  assert.strictEqual(A.setPacingMode(s, false).pacingMode, false);
});

test('72h symtomfönster, 21d pacing-förslag (>=3 worse), 10d återkomst-tips och intervallmetadata', () => {
  // 72h symtomredigering (age <= 3)
  let s = A.start(A.defaultState(), { stage: 2, restingHr: 72, durationMin: 16 }, '2026-06-01');
  s = A.recordSession(s, { id: 'e1', date: '2026-06-01', type: 'cardio', workMinutes: 16, symptom: 'ok' }, '2026-06-01');
  assert.strictEqual(A.weekStats(s, '2026-06-04').latestEditable.id, 'e1'); // 3 dagar = 72h
  assert.strictEqual(A.weekStats(s, '2026-06-05').latestEditable, null);     // 4 dagar -> borta

  // 10-dagars uppehåll -> reentrySuggested
  assert.strictEqual(A.weekStats(s, '2026-06-10').reentrySuggested, false);  // 9 dagar
  assert.strictEqual(A.weekStats(s, '2026-06-11').reentrySuggested, true);   // 10 dagar

  // Pacing-förslag först vid >=3 worse på 21 dagar (inte vid 2)
  let w = A.start(A.defaultState(), { stage: 2, restingHr: 72, durationMin: 12 }, '2026-06-01');
  w = A.recordSession(w, { id: 'w1', date: '2026-06-01', type: 'cardio', workMinutes: 12, symptom: 'worse' }, '2026-06-01');
  w = A.recordSession(w, { id: 'w2', date: '2026-06-08', type: 'cardio', workMinutes: 12, symptom: 'worse' }, '2026-06-08');
  const r2 = A.evaluateReadiness(w, '2026-06-10');
  assert.strictEqual(r2.status, 'backoff');
  assert.strictEqual(r2.suggestPacing, false);

  w = A.recordSession(w, { id: 'w3', date: '2026-06-15', type: 'cardio', workMinutes: 12, symptom: 'worse' }, '2026-06-15');
  const r3 = A.evaluateReadiness(w, '2026-06-16');
  assert.strictEqual(r3.status, 'backoff');
  assert.strictEqual(r3.suggestPacing, true);
  assert.strictEqual(r3.stats.worseCount21, 3);

  // Intervallmetadata matchar faktiska segment
  const iv = A.buildCardioSession(A.setSessionMode(s, 'interval'));
  assert.strictEqual(iv.intervalReps, 4);
  assert.strictEqual(iv.intervalWorkMin, 2);
  assert.strictEqual(iv.intervalRestMin, 2);
});

test('lätta/övriga pass räknas in i aktiva dagar, dagar i rad och veckotak (utan att öka totalmängden)', () => {
  let s = A.start(A.defaultState(), { stage: 2, restingHr: 72, durationMin: 20 }, '2026-07-01');
  // 2 kondition + 2 styrka + 1 lätt pass på vilodag = 5 aktiva dagar (standardtak 5)
  s = A.recordSession(s, { id: 'c1', date: '2026-07-01', type: 'cardio', workMinutes: 20, symptom: 'ok' }, '2026-07-01');
  s = A.recordSession(s, { id: 's1', date: '2026-07-02', type: 'strength', symptom: 'ok' }, '2026-07-02');
  s = A.recordSession(s, { id: 'c2', date: '2026-07-04', type: 'cardio', workMinutes: 20, symptom: 'ok' }, '2026-07-04');
  s = A.recordSession(s, { id: 's2', date: '2026-07-05', type: 'strength', symptom: 'ok' }, '2026-07-05');
  const lightEvents = [{ date: '2026-07-03', type: 'light' }];

  const rec = A.recommendToday(s, '2026-07-07', lightEvents);
  assert.strictEqual(rec.type, 'rest');
  assert.strictEqual(rec.reason, 'weekly_cap');
  assert.strictEqual(rec.activeDays7, 5);
  assert.strictEqual(rec.lightDays7, 1);
  assert.strictEqual(rec.activeGoal, 5);
  // Lätt pass räknas inte som kvalificerande för progression (fortfarande 2/3)
  assert.strictEqual(A.weekStats(s, '2026-07-07').qualifyingDays, 2);

  // Lätt pass på samma dag som kondition dubbelräknas inte
  const sameDay = A.recommendToday(s, '2026-07-07', [{ date: '2026-07-04', type: 'light' }]);
  assert.strictEqual(sameDay.activeDays7, 4);
  assert.strictEqual(sameDay.lightDays7, 0);
  assert.strictEqual(sameDay.type, 'cardio');

  // 3 dagar i rad inkl. 1 lätt pass -> vilodag (recovery_streak)
  let s2 = A.start(A.defaultState(), { stage: 2, restingHr: 72, durationMin: 15 }, '2026-07-01');
  s2 = A.recordSession(s2, { id: 'a1', date: '2026-07-01', type: 'cardio', workMinutes: 15, symptom: 'ok' }, '2026-07-01');
  s2 = A.recordSession(s2, { id: 'a2', date: '2026-07-02', type: 'strength', symptom: 'ok' }, '2026-07-02');
  const recStreak = A.recommendToday(s2, '2026-07-04', [{ date: '2026-07-03', type: 'light' }]);
  assert.strictEqual(recStreak.type, 'rest');
  assert.strictEqual(recStreak.reason, 'recovery_streak');
  assert.strictEqual(recStreak.consecutiveDays, 3);

  // Lätt pass idag -> 'done'
  const recTodayLight = A.recommendToday(s2, '2026-07-05', [{ date: '2026-07-05', type: 'light' }]);
  assert.strictEqual(recTodayLight.type, 'done');
  assert.strictEqual(recTodayLight.todayHasLight, true);
});

test('ställbart veckomål (4–6 dagar/v, inkl. ökning till 6 dagar) och lagring', () => {
  let s = A.start(A.defaultState(), { stage: 2, restingHr: 72, durationMin: 20 }, '2026-07-01');
  // Höj till 6 dagar: 4 kondition + 2 styrka
  s = A.setWeeklyGoals(s, 4, 2);
  assert.strictEqual(s.weeklyCardioGoal, 4);
  assert.strictEqual(s.weeklyStrengthGoal, 2);
  assert.strictEqual(A.weekStats(s, '2026-07-07').activeGoal, 6);

  // Med 5 aktiva dagar (2 kond + 2 styrka + 1 lätt) och mål 6 dagar ska kondition fortfarande föreslås
  s = A.recordSession(s, { id: 'c1', date: '2026-07-01', type: 'cardio', workMinutes: 20, symptom: 'ok' }, '2026-07-01');
  s = A.recordSession(s, { id: 's1', date: '2026-07-02', type: 'strength', symptom: 'ok' }, '2026-07-02');
  s = A.recordSession(s, { id: 'c2', date: '2026-07-04', type: 'cardio', workMinutes: 20, symptom: 'ok' }, '2026-07-04');
  s = A.recordSession(s, { id: 's2', date: '2026-07-05', type: 'strength', symptom: 'ok' }, '2026-07-05');
  const rec6 = A.recommendToday(s, '2026-07-07', [{ date: '2026-07-03', type: 'light' }]);
  assert.strictEqual(rec6.type, 'cardio');
  assert.strictEqual(rec6.activeDays7, 5);
  assert.strictEqual(rec6.activeGoal, 6);

  // Klampas till max 6 dagar (alltid minst 1 vilodag)
  const clamped = A.setWeeklyGoals(s, 5, 3);
  assert.strictEqual(clamped.weeklyCardioGoal + clamped.weeklyStrengthGoal, 6);

  // Sparas och laddas korrekt
  const st = makeStorage();
  A.save(s, st);
  const loaded = A.load(st);
  assert.strictEqual(loaded.weeklyCardioGoal, 4);
  assert.strictEqual(loaded.weeklyStrengthGoal, 2);
});

test('inkörningsvecka (calibration): tidig avstämning, veckoavstämning med Autoläge, skip och bakåtkompatibilitet', () => {
  // Ny start -> pending, in_progress dag 1 i manuellt läge
  let s = A.start(A.defaultState(), { stage: 2, restingHr: 72, durationMin: 10 }, '2026-08-01');
  assert.strictEqual(s.progressionMode, 'manual');
  let cal = A.evaluateCalibration(s, '2026-08-01');
  assert.strictEqual(cal.active, true);
  assert.strictEqual(cal.phase, 'in_progress');
  assert.strictEqual(cal.dayNumber, 1);

  // Efter 1 konditionspass -> early_checkin
  s = A.recordSession(s, { id: 'c1', date: '2026-08-02', type: 'cardio', workMinutes: 10, symptom: 'ok' }, '2026-08-02');
  cal = A.evaluateCalibration(s, '2026-08-02');
  assert.strictEqual(cal.phase, 'early_checkin');

  // Efter tidig avstämning -> tillbaka till in_progress tills >=7 d och >=2 pass
  s = A.recordEarlyCheckIn(s, 'too_hard', '2026-08-02');
  cal = A.evaluateCalibration(s, '2026-08-04');
  assert.strictEqual(cal.phase, 'in_progress');
  assert.strictEqual(cal.earlyDone, true);
  assert.strictEqual(cal.earlyChoice, 'too_hard');

  // Dag 8 (7 dagar sedan start) med >=2 pass och vilopuls -> week_checkin men canRecommendAuto = false (endast manuellt läge)
  s = A.recordSession(s, { id: 's1', date: '2026-08-05', type: 'strength', minutes: 20, symptom: 'ok' }, '2026-08-05');
  cal = A.evaluateCalibration(s, '2026-08-08');
  assert.strictEqual(cal.phase, 'week_checkin');
  assert.strictEqual(cal.canRecommendAuto, false);

  // Slutför veckoavstämning — progressionMode förblir alltid 'manual'
  const doneAuto = A.completeWeekCheckIn(s, { enableAuto: true }, '2026-08-08');
  assert.strictEqual(doneAuto.progressionMode, 'manual');
  assert.strictEqual(A.evaluateCalibration(doneAuto, '2026-08-08').active, false);
  assert.strictEqual(A.evaluateCalibration(doneAuto, '2026-08-08').phase, 'done');

  // Utan vilopuls och utan RPE -> canRecommendAuto = false
  let noRhr = A.start(A.defaultState(), { stage: 1, durationMin: 10 }, '2026-08-01');
  noRhr = A.recordSession(noRhr, { id: 'nr1', date: '2026-08-02', type: 'cardio', workMinutes: 10, symptom: 'ok' }, '2026-08-02');
  noRhr = A.recordSession(noRhr, { id: 'nr2', date: '2026-08-05', type: 'cardio', workMinutes: 10, symptom: 'ok' }, '2026-08-05');
  const calNoRhr = A.evaluateCalibration(noRhr, '2026-08-08');
  assert.strictEqual(calNoRhr.phase, 'week_checkin');
  assert.strictEqual(calNoRhr.hasBaseline, false);
  assert.strictEqual(calNoRhr.canRecommendAuto, false);

  // skipCalibration stänger inkörningsveckan direkt
  const skipped = A.skipCalibration(noRhr, '2026-08-03');
  assert.strictEqual(A.evaluateCalibration(skipped, '2026-08-03').active, false);

  // Bakåtkompatibilitet: äldre sparad started-state utan calibration-fält ska laddas som 'done'
  const st = makeStorage();
  st.setItem(A.STORAGE_KEY, JSON.stringify({ version: 1, started: true, startedAt: '2026-01-01', stage: 2, step: 1, progressionMode: 'auto', log: [] }));
  const legacyLoaded = A.load(st);
  assert.strictEqual(legacyLoaded.calibration.status, 'done');
  assert.strictEqual(A.evaluateCalibration(legacyLoaded, '2026-08-08').active, false);
});

test('AdaptEngine.load() sanerar korrupt JSON, array-rot, ogiltiga RHR/datum och null-loggposter', () => {
  const st = makeStorage();
  for (const bad of ['{trasig', 'null', '[]', '123', '"str"']) {
    st.setItem(A.STORAGE_KEY, bad);
    const loaded = A.load(st);
    assert.strictEqual(loaded.started, false);
    assert.strictEqual(loaded.stage, A.defaultState().stage);
    assert.deepStrictEqual(loaded.log, []);
  }
  st.setItem(A.STORAGE_KEY, JSON.stringify({
    started: true,
    startedAt: 'bad-date',
    stageEnteredAt: 123,
    lastSessionDate: '2026-99-99-extra',
    restingHrByStage: { '0': 65, '2': 'nope', '3': 999, '9': 70 },
    measuredAtByStage: { '0': '2026-01-01', '1': 12345 },
    log: [null, 'bad', [], { id: 'ok', date: '2026-01-01', type: 'cardio' }]
  }));
  const loaded = A.load(st);
  assert.strictEqual(loaded.startedAt, null);
  assert.strictEqual(loaded.stageEnteredAt, null);
  assert.strictEqual(loaded.lastSessionDate, null);
  assert.deepStrictEqual(loaded.restingHrByStage, { '0': 65 });
  assert.deepStrictEqual(loaded.measuredAtByStage, { '0': '2026-01-01' });
  assert.strictEqual(loaded.log.length, 1);
  assert.strictEqual(loaded.log[0].id, 'ok');

  st.setItem(A.STORAGE_KEY, JSON.stringify({ restingHrByStage: [1, 2], measuredAtByStage: [1], log: 'nope' }));
  const loadedArr = A.load(st);
  assert.deepStrictEqual(loadedArr.restingHrByStage, {});
  assert.deepStrictEqual(loadedArr.measuredAtByStage, {});
  assert.deepStrictEqual(loadedArr.log, []);

  // Ogiltigt lastTrainingDate saneras till null
  st.setItem(A.STORAGE_KEY, JSON.stringify({ lastTrainingDate: 'not-a-date' }));
  assert.strictEqual(A.load(st).lastTrainingDate, null);
  st.setItem(A.STORAGE_KEY, JSON.stringify({ lastTrainingDate: '2026-06-05' }));
  assert.strictEqual(A.load(st).lastTrainingDate, '2026-06-05');
});

test('intervall-återhämtning använder recovery-zon (< rhr + 15) och konfigurerbar längd 2–5 min samt one-off override', () => {
  // Steg 3 nivå 4 (+30–35): RHR 70 -> arbete 100–105, återhämtning < 85 (inte < 100!)
  let s = A.start(A.defaultState(), { stage: 3, step: 3, restingHr: 70, durationMin: 18 }, '2026-09-01');
  s = A.setIntervalWorkMin(s, 3);
  assert.strictEqual(s.intervalWorkMin, 3);
  assert.strictEqual(A.setIntervalWorkMin(s, 1).intervalWorkMin, 2);
  assert.strictEqual(A.setIntervalWorkMin(s, 9).intervalWorkMin, 5);

  const iv = A.buildCardioSession(A.setSessionMode(s, 'interval'));
  assert.strictEqual(iv.sessionMode, 'interval');
  assert.strictEqual(iv.intervalWorkMin, 3);
  assert.strictEqual(iv.intervalRestMin, 3);
  assert.strictEqual(iv.intervalReps, 3);
  const restSegs = iv.day.cardio.segments.filter(g => g.zone === 'recovery');
  assert.strictEqual(restSegs.length, 2);
  assert.strictEqual(iv.day.cardio.segments.filter(g => g.zone === 'active_rest').length, 0);
  assert.strictEqual(CHOP.zoneTarget('recovery', iv.zones).high, 85);
  assert.strictEqual(iv.zones.mssLow, 100);
  assert.strictEqual(iv.zones.mssHigh, 105);

  // buildIntervalOverride ändrar inte ordinarie state.sessionMode
  assert.strictEqual(s.sessionMode, 'steady');
  const ov = A.buildIntervalOverride(s, { intervalWorkMin: 4 });
  assert.strictEqual(ov.oneOffInterval, true);
  assert.strictEqual(ov.intervalWorkMin, 4);
  const oneOff = A.buildCardioSession(s, ov);
  assert.strictEqual(oneOff.oneOffInterval, true);
  assert.strictEqual(oneOff.sessionMode, 'interval');
  assert.strictEqual(oneOff.intervalWorkMin, 4);
  assert.ok(oneOff.kickerSv.includes('Intervallpass'));
  assert.strictEqual(s.sessionMode, 'steady');
});

test('Förfas (Steg 0) stöder 1–2 min och 1:2-mikroblock (30_60/45_90/60_120) samt persistens', () => {
  assert.strictEqual(A.BOUNDS.durMin, 1);
  let s0 = A.start(A.defaultState(), { stage: 0, restingHr: 70, durationMin: 2 }, '2026-09-01');
  assert.strictEqual(s0.durationMin, 2);
  s0 = A.stepBack(s0);
  assert.strictEqual(s0.durationMin, 1);
  assert.strictEqual(A.stepBack(s0).durationMin, 1);

  s0 = A.start(A.defaultState(), { stage: 0, restingHr: 70, durationMin: 3 }, '2026-09-01');
  s0 = A.setMicroPreset(s0, '30_60');
  assert.strictEqual(s0.microPreset, '30_60');
  const sess = A.buildCardioSession(s0);
  assert.strictEqual(sess.continuous, false);
  assert.strictEqual(sess.microPreset, '30_60');
  assert.strictEqual(sess.microWorkSec, 30);
  assert.strictEqual(sess.microRestSec, 60);
  assert.strictEqual(sess.microReps, 6);
  const workSegs = sess.day.cardio.segments.filter(g => g.zone === 'base');
  const restSegs = sess.day.cardio.segments.filter(g => g.zone === 'recovery');
  assert.strictEqual(workSegs.length, 6);
  assert.strictEqual(restSegs.length, 5);
  assert.strictEqual(workSegs[0].seconds, 30);
  assert.strictEqual(restSegs[0].seconds, 60);

  // Ogiltigt preset blir null
  assert.strictEqual(A.setMicroPreset(s0, 'bad').microPreset, null);

  // Persistens via save/load
  const st = makeStorage();
  A.save(A.setIntervalWorkMin(s0, 4), st);
  const loaded = A.load(st);
  assert.strictEqual(loaded.microPreset, '30_60');
  assert.strictEqual(loaded.intervalWorkMin, 4);
  assert.strictEqual(loaded.durationMin, 3);
});

test('maintenanceMode fungerar i valfritt steg men släpper fortfarande igenom backoff vid worse', () => {
  let s = A.start(A.defaultState(), { stage: 2, step: 3, restingHr: 74, durationMin: 20, maintenanceMode: true }, '2026-09-01');
  ['2026-09-02', '2026-09-04', '2026-09-06'].forEach((d, i) => {
    s = A.recordSession(s, { id: 'm' + i, date: d, type: 'cardio', workMinutes: 20, continuous: true, symptom: 'ok' }, '2026-09-07');
  });
  const mRes = A.evaluateReadiness(s, '2026-09-07');
  assert.strictEqual(mRes.status, 'maintenance');
  assert.strictEqual(mRes.userMaintenance, true);

  // Vid skov ('worse') ska backoff ändå vinna över underhållsläge
  const flare = A.recordSession(s, { id: 'mw', date: '2026-09-07', type: 'cardio', workMinutes: 20, continuous: true, symptom: 'worse' }, '2026-09-07');
  assert.strictEqual(A.evaluateReadiness(flare, '2026-09-07').status, 'backoff');

  const st = makeStorage();
  A.save(s, st);
  assert.strictEqual(A.load(st).maintenanceMode, true);
});

test('personalGoal bevarar mellanslag vid inmatning, kapas vid 140 tecken och trimmas vid load', () => {
  let s = A.defaultState();
  s = A.setPersonalGoal(s, 'Promenera 20 min ');
  assert.strictEqual(s.personalGoal, 'Promenera 20 min '); // mellanslag bevaras under skrivning

  const long = 'a'.repeat(160);
  s = A.setPersonalGoal(s, long);
  assert.strictEqual(s.personalGoal.length, 140);

  const st = makeStorage();
  A.save(A.setPersonalGoal(s, '  Laga mat stående  \n'), st);
  const loaded = A.load(st);
  assert.strictEqual(loaded.personalGoal, 'Laga mat stående');
});

test('weekStats räknar oskattade pass (symptom: null) separat i unratedCardio7', () => {
  let s = A.start(A.defaultState(), { stage: 2, restingHr: 74, durationMin: 20 }, '2026-09-01');
  s = A.recordSession(s, { id: 'u1', date: '2026-09-02', type: 'cardio', workMinutes: 20, continuous: true, symptom: null }, '2026-09-05');
  s = A.recordSession(s, { id: 'u2', date: '2026-09-04', type: 'cardio', workMinutes: 20, continuous: true, symptom: 'ok' }, '2026-09-05');
  const stats = A.weekStats(s, '2026-09-05');
  assert.strictEqual(stats.qualifyingDays, 1);
  assert.strictEqual(stats.unratedCardio7, 1);
});

test('buildGentleStrengthPlan bygger liggande 1-set nivå 1 pass utan plankor/magläge', () => {
  const fs = require('fs');
  const vm = require('vm');
  const ctx = vm.createContext({ console });
  ctx.window = ctx;
  ['pots-registry.js', 'exercises-legacy.js', 'exercises-groin.js', 'exercises-chop-strength.js', 'exercises-standing-strength.js', 'passes.js'].forEach((f) => {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'), ctx, { filename: f });
  });
  const pApi = ctx.POTS;
  const bank = JSON.parse(JSON.stringify(pApi.EXERCISE_BANK));

  ['chopOrigA', 'chopOrigB', 'chopA', 'chopB', 'standingOrigA'].forEach((pid) => {
    const plan = A.buildGentleStrengthPlan(pid, bank, { level: 5, allowedPostures: { liggande: true, sittande: true, 'stående': true } }, pApi);
    assert.ok(plan && plan.gentle === true, pid);
    assert.ok(plan.ids.length > 0, pid + ' har övningar');
    assert.ok(plan.minutes >= 1 && plan.minutes <= 30, pid + ' rimlig tid: ' + plan.minutes);
    if (pid === 'standingOrigA') {
      assert.strictEqual(plan.passId, 'chopOrigA');
    }
    plan.ids.forEach((id) => {
      const ex = plan.exercises[id];
      assert.ok(ex, id + ' löst');
      assert.strictEqual(ex.sets, 1, id + ' sets=1');
      assert.strictEqual(ex.progression, undefined, id + ' progression borttagen');
      assert.ok(!ex.posture || ex.posture === 'liggande', id + ' bara liggande');
      assert.strictEqual(!!A.GENTLE_STRENGTH_SKIP[id], false, id + ' ska vara exkluderad');
    });
  });

  // Respekterar bortvalda övningar (chopSkipped)
  const withSkip = A.buildGentleStrengthPlan('chopOrigA', bank, { chopSkipped: { chop_brygga: true } }, pApi);
  assert.ok(withSkip && withSkip.ids.length > 0);
  withSkip.ids.forEach((id) => {
    assert.notStrictEqual((bank[id] && bank[id].skipKey), 'chop_brygga');
  });
});

test('buildNextStageTrialOverride skapar 5 min testpass i nästa steg utan att ändra state', () => {
  const s2 = A.start(A.defaultState(), { stage: 2, step: 3, restingHr: 72, durationMin: 20 }, '2026-09-01');
  const ov = A.buildNextStageTrialOverride(s2);
  assert.ok(ov);
  assert.strictEqual(ov.stage, 3);
  assert.strictEqual(ov.step, 0);
  assert.strictEqual(ov.durationMin, 5);
  assert.strictEqual(ov.splitBlocks, 1);
  assert.strictEqual(ov.sessionMode, 'steady');
  assert.strictEqual(ov.nextStageTrial, true);
  assert.strictEqual(s2.stage, 2);
  assert.strictEqual(s2.step, 3);

  const sess = A.buildCardioSession(s2, ov);
  assert.strictEqual(sess.nextStageTrial, true);
  assert.strictEqual(sess.stageInfo.id, 3);
  assert.strictEqual(sess.workMinutes, 5);
  assert.ok(sess.kickerSv.includes('Prova nästa ställning'));
  assert.ok(sess.subtitleSv.includes('ändrar inte ditt aktiva steg'));
  assert.strictEqual(s2.stage, 2);

  // På Steg 4 finns inget nästa steg
  const s4 = A.start(A.defaultState(), { stage: 4, step: 0, restingHr: 85 }, '2026-09-01');
  assert.strictEqual(A.buildNextStageTrialOverride(s4), null);
});

test('recordSession sparar och klämmer inZonePct till 0–100 eller null', () => {
  let s = A.start(A.defaultState(), { stage: 2, restingHr: 74, durationMin: 20 }, '2026-09-01');
  s = A.recordSession(s, { id: 'iz1', date: '2026-09-02', type: 'cardio', workMinutes: 20, inZonePct: 78.4 }, '2026-09-02');
  s = A.recordSession(s, { id: 'iz2', date: '2026-09-03', type: 'cardio', workMinutes: 20, inZonePct: 120 }, '2026-09-03');
  s = A.recordSession(s, { id: 'iz3', date: '2026-09-04', type: 'cardio', workMinutes: 20, inZonePct: -5 }, '2026-09-04');
  s = A.recordSession(s, { id: 'iz4', date: '2026-09-05', type: 'cardio', workMinutes: 20 }, '2026-09-05');
  assert.strictEqual(s.log.find(x => x.id === 'iz1').inZonePct, 78);
  assert.strictEqual(s.log.find(x => x.id === 'iz2').inZonePct, 100);
  assert.strictEqual(s.log.find(x => x.id === 'iz3').inZonePct, 0);
  assert.strictEqual(s.log.find(x => x.id === 'iz4').inZonePct, null);
});

test('weekStats sätter shortGapSuggested vid 4–9 dagars uppehåll och reentrySuggested vid ≥10 dagar', () => {
  let s = A.start(A.defaultState(), { stage: 1, restingHr: 70, durationMin: 10 }, '2026-09-01');
  s = A.recordSession(s, { id: 'g1', date: '2026-09-01', type: 'cardio', workMinutes: 10, symptom: 'ok' }, '2026-09-01');

  assert.strictEqual(A.weekStats(s, '2026-09-04').shortGapSuggested, false); // 3 d
  assert.strictEqual(A.weekStats(s, '2026-09-04').reentrySuggested, false);

  assert.strictEqual(A.weekStats(s, '2026-09-05').shortGapSuggested, true);  // 4 d
  assert.strictEqual(A.weekStats(s, '2026-09-05').reentrySuggested, false);

  assert.strictEqual(A.weekStats(s, '2026-09-10').shortGapSuggested, true);  // 9 d
  assert.strictEqual(A.weekStats(s, '2026-09-10').reentrySuggested, false);

  assert.strictEqual(A.weekStats(s, '2026-09-11').shortGapSuggested, false); // 10 d
  assert.strictEqual(A.weekStats(s, '2026-09-11').reentrySuggested, true);
});

test('forecastWeek simulerar 7 dagar framåt utan att mutera state (standard 3 kond + 2 styrka)', () => {
  const s = A.start(A.defaultState(), { stage: 2, restingHr: 74, durationMin: 12 }, '2026-09-01');
  const fc = A.forecastWeek(s, '2026-09-01');
  assert.strictEqual(fc.days.length, 7);
  assert.strictEqual(fc.days[0].date, '2026-09-01');
  assert.strictEqual(fc.days[6].date, '2026-09-07');
  assert.strictEqual(fc.days[0].offset, 0);
  assert.strictEqual(fc.days[0].type, 'cardio');
  assert.strictEqual(fc.days[1].type, 'strength');
  assert.strictEqual(fc.days[2].type, 'cardio');
  assert.strictEqual(fc.days[3].type, 'rest'); // 3 dagar i rad -> vilodag
  assert.strictEqual(fc.summary.cardio, 3);
  assert.strictEqual(fc.summary.strength, 2);
  assert.strictEqual(fc.summary.rest, 2);
  assert.strictEqual(fc.summary.doneToday, false);
  // State och logg får aldrig muteras
  assert.strictEqual(s.log.length, 0);
});

test('forecastWeek respekterar pacingMode (varannan dag), dagens klara pass och skov (worse)', () => {
  // Pacing mode -> varannan dag vila
  const sp = A.setPacingMode(A.start(A.defaultState(), { stage: 1, restingHr: 70, durationMin: 8 }, '2026-09-01'), true);
  const fcp = A.forecastWeek(sp, '2026-09-01');
  assert.strictEqual(fcp.pacingMode, true);
  assert.strictEqual(fcp.days[0].type, 'cardio');
  assert.strictEqual(fcp.days[1].type, 'rest');
  assert.strictEqual(fcp.days[2].type, 'strength');
  assert.strictEqual(fcp.days[3].type, 'rest');

  // Redan kört kondition idag -> dag 0 blir 'done' men räknas in i summary.cardio
  let sd = A.start(A.defaultState(), { stage: 2, restingHr: 74, durationMin: 15 }, '2026-09-01');
  sd = A.recordSession(sd, { id: 'td1', date: '2026-09-01', type: 'cardio', workMinutes: 15, symptom: 'ok' }, '2026-09-01');
  const fcd = A.forecastWeek(sd, '2026-09-01');
  assert.strictEqual(fcd.days[0].type, 'done');
  assert.strictEqual(fcd.days[0].todayHasCardio, true);
  assert.strictEqual(fcd.summary.doneToday, true);
  assert.strictEqual(fcd.days[1].type, 'strength');
  assert.strictEqual(fcd.summary.cardio, 3);
  assert.strictEqual(fcd.summary.strength, 2);

  // Skov igår -> 2 vilodagar (idag + imorgon), sedan tillbaka till träning
  let sf = A.start(A.defaultState(), { stage: 2, restingHr: 74, durationMin: 10 }, '2026-09-01');
  sf = A.recordSession(sf, { id: 'fl1', date: '2026-09-01', type: 'cardio', workMinutes: 10, symptom: 'worse' }, '2026-09-02');
  const fcf = A.forecastWeek(sf, '2026-09-02');
  assert.strictEqual(fcf.days[0].type, 'rest');
  assert.strictEqual(fcf.days[0].reason, 'flare');
  assert.strictEqual(fcf.days[1].type, 'rest');
  assert.strictEqual(fcf.days[1].reason, 'flare');
  assert.notStrictEqual(fcf.days[2].type, 'rest');

  // Anpassat veckomål (4 d: 2 kond + 2 styrka) + extraEvents
  const s4 = A.setWeeklyGoals(A.start(A.defaultState(), { stage: 2, restingHr: 74, durationMin: 10 }, '2026-09-01'), 2, 2);
  const fc4 = A.forecastWeek(s4, '2026-09-01', [{ date: '2026-09-01', type: 'light' }]);
  assert.strictEqual(fc4.days[0].type, 'done');
  assert.strictEqual(fc4.days[0].todayHasLight, true);
  assert.strictEqual(fc4.summary.active, 4); // 1 light idag + 3 pass = 4 aktiva dagar
});

test('buildScheduleWindow alignerar alltid mån–sön över 3 veckor (mån, fre, sön) utan att mutera state', () => {
  const s = A.start(A.defaultState(), { stage: 2, restingHr: 74, durationMin: 10 }, '2026-12-28');
  const dow = (dStr) => {
    const p = dStr.split('-');
    return new Date(+p[0], +p[1] - 1, +p[2]).getDay(); // 1 = mån, 0 = sön
  };
  [
    { today: '2027-01-04', start: '2026-12-28', end: '2027-01-17' }, // måndag
    { today: '2027-01-01', start: '2026-12-21', end: '2027-01-10' }, // fredag
    { today: '2027-01-03', start: '2026-12-21', end: '2027-01-10' }  // söndag
  ].forEach(({ today, start, end }) => {
    const sw = A.buildScheduleWindow(s, today);
    assert.strictEqual(sw.days.length, 21);
    assert.strictEqual(sw.weeks.length, 3);
    assert.strictEqual(sw.startDate, start);
    assert.strictEqual(sw.endDate, end);
    assert.strictEqual(dow(sw.days[0].date), 1, `Första dagen ska vara måndag för today=${today}`);
    assert.strictEqual(dow(sw.days[20].date), 0, `Sista dagen ska vara söndag för today=${today}`);
    const pastCount = sw.days.filter(d => d.isPast).length;
    const futureCount = sw.days.filter(d => d.isFuture).length;
    assert.ok(pastCount >= 7 && pastCount <= 13, `pastCount=${pastCount} för ${today}`);
    assert.ok(futureCount >= 7 && futureCount <= 13, `futureCount=${futureCount} för ${today}`);
    const fc7 = A.forecastWeek(s, today, null, 7);
    assert.deepStrictEqual(sw.next7Summary, fc7.summary);
  });
  assert.strictEqual(s.log.length, 0);
});

test('buildScheduleWindow deduplicerar loggar/extraEvents, prioriterar värsta symtom och sätter displayKind', () => {
  let s = A.start(A.defaultState(), { stage: 2, restingHr: 74, durationMin: 12 }, '2026-12-20');
  s = A.recordSession(s, { id: 'c1', date: '2026-12-29', type: 'cardio', workMinutes: 12, symptom: 'ok' }, '2026-12-29');
  s = A.recordSession(s, { id: 'c2', date: '2026-12-29', type: 'cardio', workMinutes: 5, symptom: 'worse' }, '2026-12-29');
  s = A.recordSession(s, { id: 's1', date: '2026-12-29', type: 'strength', minutes: 20, symptom: 'mild' }, '2026-12-29');
  s = A.recordSession(s, { id: 's2', date: '2026-12-30', type: 'strength', minutes: 18, symptom: 'mild' }, '2026-12-30');
  const extras = [
    // Samma id som adapt-loggen -> ingen dubblett, fyller i passName
    { id: 'c1', date: '2026-12-29', type: 'cardio', name: 'ADaPT: Recumbent', minutes: 12 },
    // Olika id men samma datum + typ som adapt-styrka -> ingen dubblett, fyller i passName
    { id: 'hist-s2', date: '2026-12-30', type: 'strength', name: 'CHOP Styrka A', minutes: 18 },
    // Lätt pass på egen dag
    { id: 'l1', date: '2026-12-31', type: 'light', name: 'Rörlighet', minutes: 10 },
    // Ren historik-kondition utan adapt-logg
    { id: 'h-cardio', date: '2026-12-27', type: 'cardio', name: 'CHOP: Cykel', minutes: 15 }
  ];
  const sw = A.buildScheduleWindow(s, '2027-01-01', extras);
  const byDate = Object.fromEntries(sw.days.map(d => [d.date, d]));

  assert.strictEqual(byDate['2026-12-29'].displayKind, 'both');
  assert.strictEqual(byDate['2026-12-29'].worstSymptom, 'worse');
  assert.strictEqual(byDate['2026-12-29'].sessions.length, 3);
  assert.strictEqual(byDate['2026-12-29'].sessions.find(x => x.id === 'c1').passName, 'ADaPT: Recumbent');

  assert.strictEqual(byDate['2026-12-30'].displayKind, 'strength');
  assert.strictEqual(byDate['2026-12-30'].worstSymptom, 'mild');
  assert.strictEqual(byDate['2026-12-30'].sessions.length, 1);
  assert.strictEqual(byDate['2026-12-30'].sessions[0].passName, 'CHOP Styrka A');

  assert.strictEqual(byDate['2026-12-31'].displayKind, 'light');
  assert.strictEqual(byDate['2026-12-31'].isPlanned, false);
  assert.strictEqual(byDate['2026-12-27'].displayKind, 'cardio');
  assert.strictEqual(byDate['2026-12-28'].displayKind, 'rest');
  assert.strictEqual(byDate['2026-12-28'].isPlanned, false);
});

test('buildScheduleWindow räknar rullande 7-dagarsfönster korrekt för idag, framtid och historik', () => {
  let s = A.start(A.defaultState(), { stage: 2, restingHr: 74, durationMin: 10 }, '2026-12-20');
  s = A.recordSession(s, { id: 'p1', date: '2026-12-26', type: 'cardio', workMinutes: 10, symptom: 'ok' }, '2026-12-26');
  s = A.recordSession(s, { id: 'p2', date: '2026-12-29', type: 'strength', minutes: 20, symptom: 'ok' }, '2026-12-29');
  s = A.recordSession(s, { id: 'p3', date: '2026-12-31', type: 'cardio', workMinutes: 10, symptom: 'ok' }, '2026-12-31');

  // Idag (2027-01-01) EJ klar: window7 ska matcha recommendToday exakt (räknar ej planerat pass idag)
  const recToday = A.recommendToday(s, '2027-01-01');
  const swOpen = A.buildScheduleWindow(s, '2027-01-01');
  const todayOpen = swOpen.days.find(d => d.isToday);
  assert.strictEqual(todayOpen.isPlanned, true);
  assert.strictEqual(todayOpen.window7.includesPlanned, false);
  assert.strictEqual(todayOpen.window7.cardio, recToday.cardioDays7);
  assert.strictEqual(todayOpen.window7.strength, recToday.strengthDays7);
  assert.strictEqual(todayOpen.window7.light, recToday.lightDays7);
  assert.strictEqual(todayOpen.window7.active, recToday.activeDays7);

  // Med lättare pass idag (2027-01-01): räknas in i dagens window7 och i framtida weekly_cap (5/5)
  const extras = [{ id: 'lt-today', date: '2027-01-01', type: 'light', name: 'Stretch' }];
  const recWithLight = A.recommendToday(s, '2027-01-01', extras);
  const swLight = A.buildScheduleWindow(s, '2027-01-01', extras);
  const byDate = Object.fromEntries(swLight.days.map(d => [d.date, d]));

  assert.strictEqual(byDate['2027-01-01'].isPlanned, false);
  assert.strictEqual(byDate['2027-01-01'].window7.light, recWithLight.lightDays7);
  assert.strictEqual(byDate['2027-01-01'].window7.active, recWithLight.activeDays7);

  const capDay = swLight.days.find(d => d.isFuture && d.reason === 'weekly_cap');
  assert.ok(capDay, 'Borde hitta en framtida vilodag pga weekly_cap');
  assert.strictEqual(capDay.window7.includesPlanned, true);
  assert.strictEqual(capDay.window7.active, capDay.window7.activeGoal);
  assert.strictEqual(capDay.window7.light, 1);

  // Historisk dag (2026-12-30): [2026-12-24 .. 2026-12-30] -> bara p1 (cardio) och p2 (strength)
  assert.strictEqual(byDate['2026-12-30'].window7.start, '2026-12-24');
  assert.strictEqual(byDate['2026-12-30'].window7.end, '2026-12-30');
  assert.strictEqual(byDate['2026-12-30'].window7.cardio, 1);
  assert.strictEqual(byDate['2026-12-30'].window7.strength, 1);
  assert.strictEqual(byDate['2026-12-30'].window7.active, 2);
});

test('buildScheduleWindow stöder bakåtnavigering med weekOffset och summerar loggade pass', () => {
  let s = A.start(A.defaultState(), { stage: 2, restingHr: 74, durationMin: 10 }, '2026-12-01');
  s = A.recordSession(s, { id: 'o1', date: '2026-12-10', type: 'cardio', workMinutes: 10, symptom: 'ok' }, '2026-12-10');
  s = A.recordSession(s, { id: 'o2', date: '2026-12-12', type: 'strength', minutes: 20, symptom: 'ok' }, '2026-12-12');
  const extras = [{ id: 'ol', date: '2026-12-15', type: 'light', name: 'Gång' }];

  const sw0 = A.buildScheduleWindow(s, '2027-01-01', extras, { weekOffset: 0 });
  const sw1 = A.buildScheduleWindow(s, '2027-01-01', extras, { weekOffset: -1 });
  const sw2 = A.buildScheduleWindow(s, '2027-01-01', extras, { weekOffset: -2 });

  assert.strictEqual(sw1.startDate, A.addDays(sw0.startDate, -7));
  assert.strictEqual(sw1.endDate, A.addDays(sw0.endDate, -7));
  assert.strictEqual(sw2.startDate, A.addDays(sw0.startDate, -14));
  assert.strictEqual(sw2.endDate, A.addDays(sw0.endDate, -14));
  assert.strictEqual(sw2.visibleLoggedSummary.cardio, 1);
  assert.strictEqual(sw2.visibleLoggedSummary.strength, 1);
  assert.strictEqual(sw2.visibleLoggedSummary.light, 1);
  assert.strictEqual(sw2.visibleLoggedSummary.active, 3);
});

console.log(`\n${passed} lyckades, ${failed} misslyckades`);
process.exit(failed ? 1 : 0);
