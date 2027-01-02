// Körs med: node tests/recovery.test.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const B = require('../js/backup.js');
const ctx = vm.createContext({ console });
ctx.window = ctx;
['pots-registry.js', 'exercises-legacy.js', 'exercises-groin.js', 'exercises-chop-strength.js', 'passes.js', 'chop-stretch.js'].forEach(f => {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'), ctx);
});
const { GroinPrep: G, ChopStretch: S, POTS: P } = ctx;
const plain = v => JSON.parse(JSON.stringify(v));
const all = { stående: true, sittande: true, liggande: true };
let passed = 0;
function test(name, fn) { fn(); passed++; console.log('ok ' + name); }
test('full A/B and actual cardio variants each take 3–5 minutes with compact transitions', () => {
  const contexts = ['chopOrigA', 'chopOrigB', 'chopA', 'chopB', 'pass2'].map(id => ({ label: id, performedIds: P.passIds(P.getPassById(id), {}) }));
  ['cycling', 'rowing', 'swimming', 'stepper', 'cross', 'walking', 'jogging'].forEach(activity => ['upright', 'reclined'].forEach(position => contexts.push({ label: activity, activity, position })));
  contexts.forEach(context => {
    const r = S.build(context, all), seconds = S.seconds(r);
    assert.ok(seconds >= 180 && seconds <= 300, JSON.stringify(context) + ': ' + seconds);
    assert.ok(r.stages.every(s => s.posture !== 'stående'));
  });
});
test('actual exercises and sides determine content; revisits are deduplicated', () => {
  const one = S.build({ label: 'A', performedIds: ['st_a_benpress_v'] }, all);
  const twice = S.build({ label: 'A', performedIds: ['st_a_benpress_v', 'st_a_benpress_v'] }, all);
  assert.deepStrictEqual(plain(one), plain(twice));
  assert.ok(one.stages.some(s => s.name.includes('vänster')));
  assert.ok(!one.stages.some(s => /höger|Bröst|Vad/.test(s.name)));
  const both = S.build({ label: 'A', performedIds: ['st_a_benpress_v', 'st_a_benpress_h'] }, all);
  assert.ok(S.seconds(both) > S.seconds(one));
});
test('activity and cycling position genuinely change selection', () => {
  const names = (activity, position) => S.build({ label: activity, activity, position }, all).stages.map(s => s.name).join('|');
  assert.notStrictEqual(names('cycling', 'reclined'), names('cycling', 'upright'));
  assert.notStrictEqual(names('cycling', 'upright'), names('rowing'));
  assert.notStrictEqual(names('cycling', 'reclined'), names('cross'));
  assert.throws(() => S.build({ activity: 'invalid' }, all), /aktivitet/);
});
test('posture exclusions and no performed work never produce invented stretches', () => {
  assert.strictEqual(S.build({ label: 'A', performedIds: [] }, all).stages.length, 0);
  assert.strictEqual(S.build({ label: 'A', performedIds: ['st_a_benpress_v'] }, { sittande: true }).stages.length, 0);
  const r = S.build({ label: 'A', performedIds: ['st_a_benpress_v', 'st_a_vadpress'] }, { sittande: true });
  assert.ok(r.excluded.length > 0);
  assert.ok(r.stages.every(s => !s.posture || s.posture === 'sittande'));
});
test('performed-work accumulation records work, not duplicate visits', () => {
  let ids = S.recordWork([], 'st_a_benpress_v');
  ids = S.recordWork(ids, 'st_a_benpress_v');
  assert.deepStrictEqual(plain(ids), ['st_a_benpress_v']);
});
test('groin defaults include bilateral slides, warmup, and complete final relaxation', () => {
  const r = G.routine(undefined, all);
  ['gp_slide_v', 'gp_slide_h'].forEach(id => {
    const work = r.stages.filter(s => s.exerciseId === id && s.kind === 'work');
    assert.strictEqual(work.length, 20); // 10 gånger ut + in.
    assert.strictEqual(work.reduce((n, s) => n + s.seconds, 0), 40);
    assert.strictEqual(r.stages.filter(s => s.exerciseId === id && s.kind === 'rest').length, 9);
  });
  assert.strictEqual(r.stages.find(s => s.exerciseId === 'gp_20' && s.kind === 'work').seconds, 45);
  ['gp_40', 'gp_60'].forEach(id => {
    const stages = r.stages.filter(s => s.exerciseId === id && s.kind !== 'prepare');
    assert.strictEqual(stages.length, 4);
    assert.strictEqual(stages.reduce((n, s) => n + s.seconds, 0), 60);
    assert.strictEqual(stages[3].kind, 'rest');
  });
  const p80 = r.stages.filter(s => s.exerciseId === 'gp_80' && s.kind !== 'prepare');
  assert.strictEqual(p80.length, 8);
  assert.strictEqual(p80.filter(s => s.kind === 'work').reduce((n, s) => n + s.seconds, 0), 20);
  assert.strictEqual(p80[7].kind, 'rest');
  assert.ok(!P.EXERCISE_BANK.lj_block_max);
  assert.strictEqual(P.getPassByName('Pass LJ').id, 'passLJ');
});
test('configurable groin doses and sides are snapshotted without level scaling', () => {
  const config = { sides: 'right', slideReps: 2, slideSeconds: 6, slideRest: 2, p20Seconds: 30, p40Reps: 3, p40Seconds: 10, p40Rest: 12, p80Reps: 5 };
  const r = G.routine(config, all);
  assert.ok(!r.stages.some(s => s.exerciseId === 'gp_slide_v'));
  const slides = r.stages.filter(s => s.exerciseId === 'gp_slide_h' && s.kind === 'work');
  assert.strictEqual(slides.length, 4);
  assert.ok(slides.every(s => s.seconds === 3));
  assert.strictEqual(r.stages.find(s => s.exerciseId === 'gp_20' && s.kind === 'work').seconds, 30);
  assert.strictEqual(r.stages.filter(s => s.exerciseId === 'gp_40' && s.kind !== 'prepare').reduce((n, s) => n + s.seconds, 0), 66);
  assert.strictEqual(r.stages.filter(s => s.exerciseId === 'gp_80' && s.kind === 'work').length, 5);
  config.slideSeconds = 100;
  assert.ok(slides.every(s => s.seconds === 3));
  assert.strictEqual(P.resolveExercise(G.exercises().gp_40, 5).baseDuration, 15);
});
test('standing filter excludes slides visibly but preserves lying preparation', () => {
  const r = G.routine(undefined, { liggande: true, stående: false });
  assert.strictEqual(r.excluded.length, 2);
  assert.ok(!r.stages.some(s => s.posture === 'stående'));
  assert.ok(r.stages.some(s => s.exerciseId === 'gp_80'));
});
test('invalid input is rejected rather than silently changing the dose', () => {
  [{ slideReps: 1.5 }, { slideSeconds: 0 }, { p40Seconds: NaN }, { p60Rest: -1 }, { p80Reps: Infinity }, { p20Seconds: '45' }, { sides: 'invalid' }].forEach(c => assert.throws(() => G.validate(c)));
  assert.strictEqual(G.validate({ slideRest: 0 }).slideRest, 0);
});
test('player groups slide phases and rests into exercises without changing the dose', () => {
  const routine = G.routine(undefined, all);
  const snapshot = JSON.stringify(routine);
  const steps = routine.stages.map((s, i) => S.playerStep(routine, i));
  assert.strictEqual(steps[0].name, 'Sidoglidning – vänster');
  assert.strictEqual(steps[0].exerciseCount, 6);
  assert.strictEqual(steps[0].label, 'GÖR DIG REDO');
  assert.strictEqual(steps[1].label, 'GLID UT');
  assert.strictEqual(steps[2].label, 'DRA IN');
  assert.strictEqual(steps[3].label, 'VILA');
  assert.strictEqual(steps[3].repetition, 'Rep 1 / 10');
  const next = steps[0].end;
  assert.ok(steps.slice(0, next).every(s => s.start === 0 && s.name === steps[0].name));
  assert.strictEqual(steps[next].name, 'Sidoglidning – höger');
  assert.strictEqual(steps[next].exerciseIndex, 1);
  assert.strictEqual(steps[steps.length - 1].phase, 'rest');
  assert.strictEqual(steps[steps.length - 1].end, routine.stages.length);
  assert.strictEqual(JSON.stringify(routine), snapshot);
  // 2*(10+40+9) slides = 118s + 285s presses = 403s
  assert.strictEqual(S.seconds(routine), 403);
});
test('player moves whole exercises backward and forward from any phase', () => {
  const routine = G.routine(undefined, all);
  const first = S.playerStep(routine, 0);
  const previousStart = S.playerMove(routine, 2, -1);
  const nextStart = S.playerMove(routine, 2, 1);
  assert.strictEqual(first.exerciseIndex, 0);
  assert.strictEqual(previousStart, null);
  assert.strictEqual(nextStart, first.end);
  const laterIndex = S.playerStep(routine, first.end).start + 2;
  assert.strictEqual(S.playerMove(routine, laterIndex, -1), first.start);
  assert.strictEqual(S.playerMove(routine, routine.stages.length - 1, 1), null);
});
test('player catches up through stages delayed by background throttling', () => {
  const routine = { stages: [{ seconds: 10 }, { seconds: 20 }, { seconds: 30 }] };
  assert.deepStrictEqual(plain(S.playerAdvance(routine, 0, 10000, 4000)), { index: 0, startedAt: 0, remaining: 6 });
  assert.deepStrictEqual(plain(S.playerAdvance(routine, 0, 10000, 25000)), { index: 1, startedAt: 10000, remaining: 5 });
  assert.deepStrictEqual(plain(S.playerAdvance(routine, 0, 10000, 55000)), { index: 2, startedAt: 30000, remaining: 5 });
  assert.deepStrictEqual(plain(S.playerAdvance(routine, 0, 10000, 60000)), { index: 3, startedAt: 60000, remaining: 0 });
});
test('player supports saved stretch snapshots and repeated holds without repeated exercise changes', () => {
  const routine = plain(S.build({ label: 'rodd', activity: 'rowing' }, all));
  assert.ok(routine.stages.every(s => !s.kind));
  const backIndex = routine.stages.findIndex(s => s.name === 'Gör dig redo: Övre rygg – vänster');
  const first = S.playerStep(routine, backIndex);
  assert.strictEqual(first.name, 'Övre rygg – vänster');
  for (let i = backIndex + 1; i < first.end; i++) {
    const step = S.playerStep(routine, i);
    assert.strictEqual(step.start, first.start);
    assert.strictEqual(step.name, first.name);
    assert.strictEqual(step.phase, (i - backIndex) % 2 ? 'work' : 'rest');
  }
  assert.strictEqual(S.playerStep(routine, first.end - 1).repetition, 'Rep 5 / 5');
  const holds = routine.stages.slice(backIndex + 1, first.end);
  assert.strictEqual(holds.filter(s => s.name !== 'Släpp sträckningen').length, 5);
  assert.strictEqual(holds.filter(s => s.name === 'Släpp sträckningen').length, 4);
  assert.ok(holds.every(s => s.seconds === (s.name === 'Släpp sträckningen' ? 2 : 5)));
  assert.strictEqual(S.playerStep(routine, first.end).name, 'Övre rygg – höger');
  const last = S.playerStep(routine, routine.stages.length - 1);
  assert.strictEqual(last.name, 'Avsluta lugnt');
  assert.strictEqual(last.phase, 'rest');
  assert.strictEqual(last.start, routine.stages.length - 1);
});
test('saved stretches combine release and preparation without mutating snapshots or shortening holds', () => {
  const legacy = { version: 1, title: 'Sparad stretch', excluded: [], stages: [
    { name: 'Gör dig redo: Baksida lår – vänster', seconds: 10, posture: 'liggande', instruction: 'Första instruktionen.' },
    { name: 'Baksida lår – vänster', seconds: 20, posture: 'liggande' },
    { name: 'Släpp sträckningen', seconds: 10, posture: 'liggande' },
    { name: 'Gör dig redo: Baksida lår – höger', seconds: 10, posture: 'liggande', instruction: 'Nästa instruktion.', source: 'NHS' },
    { name: 'Baksida lår – höger', seconds: 20, posture: 'liggande' },
    { name: 'Släpp sträckningen', seconds: 10, posture: 'liggande' },
    { name: 'Avsluta lugnt', seconds: 30 }
  ] };
  const snapshot = JSON.stringify(legacy);
  const routine = S.compactTransitions(legacy);
  assert.strictEqual(JSON.stringify(legacy), snapshot);
  assert.deepStrictEqual(plain(routine.stages.map(s => s.seconds)), [10, 20, 5, 20, 30]);
  assert.strictEqual(S.seconds(routine), 85);
  assert.strictEqual(S.playerStep(routine, 2).name, 'Baksida lår – höger');
  assert.strictEqual(S.playerStep(routine, 2).label, 'SLÄPP OCH BYT');
  assert.strictEqual(S.playerCue(routine, 2, true), 'cooldownChange');
  assert.strictEqual(routine.stages[2].instruction, 'Släpp sträckningen lugnt och byt till nästa position. Nästa instruktion.');
  assert.strictEqual(routine.stages[2].source, 'NHS');
  assert.deepStrictEqual(plain(S.compactTransitions(routine)), plain(routine));
  legacy.stages[3].posture = 'sittande';
  assert.strictEqual(S.compactTransitions(legacy).stages[2].seconds, 10);
  assert.deepStrictEqual(plain(S.compactTransitions({ stages: [] }).stages), []);
});
test('new cycling stretches use one transition per change and keep the final calm rest', () => {
  ['reclined', 'upright'].forEach(position => {
    const routine = S.build({ label: 'cykling', activity: 'cycling', position }, all);
    assert.strictEqual(routine.stages.length, 13);
    assert.strictEqual(S.seconds(routine), position === 'reclined' ? 185 : 190);
    assert.strictEqual(routine.stages[0].seconds, 10);
    assert.strictEqual(S.playerCue(routine, 0, true), null);
    assert.strictEqual(routine.stages.filter(s => s.transition).length, 5);
    assert.ok(!routine.stages.some(s => s.name === 'Släpp sträckningen'));
    assert.deepStrictEqual(plain(routine.stages.slice(-1).map(s => [s.name, s.seconds])), [['Avsluta lugnt', 30]]);
  });
});
test('slide directions use distinct work and brake cues, with silence during preparation', () => {
  const routine = G.routine({ slideReps: 2, slideRest: 0.5 }, all);
  const cues = routine.stages.slice(0, 6).map((_, i) => S.playerCue(routine, i, false));
  assert.deepStrictEqual(plain(cues), [null, 'work', 'brake', 'rest', 'work', 'brake']);
  assert.strictEqual(S.playerCue(routine, routine.stages.length, false), 'done');
  const noRest = G.routine({ slideReps: 2, slideRest: 0 }, all);
  assert.deepStrictEqual(plain(noRest.stages.slice(1, 5).map((_, i) => S.playerCue(noRest, i + 1, false))), ['work', 'brake', 'work', 'brake']);
});
test('saved stretch stages use soft cooldown cues for holds, releases and completion', () => {
  const routine = plain(S.build({ label: 'rodd', activity: 'rowing' }, all));
  routine.stages.forEach((_, i) => {
    const phase = S.playerStep(routine, i).phase;
    assert.strictEqual(S.playerCue(routine, i, true), phase === 'prepare' && !routine.stages[i].transition ? null : phase === 'work' ? 'cooldownStart' : 'cooldownChange');
  });
  assert.strictEqual(S.playerCue(routine, routine.stages.length, true), 'cooldownDone');
});
test('only the latest workout has a pending reminder, including after backup', () => {
  const routine = S.build({ label: 'A', performedIds: ['st_a_benpress_v'] }, all);
  const strength = { id: 'strength', date: new Date(2026, 0, 1, 10).toISOString(), routine };
  const cardio = { id: 'cardio', date: new Date(2026, 0, 1, 11).toISOString(), routine };
  let pending = S.enqueue([], strength);
  pending = S.enqueue(pending, cardio);
  assert.deepStrictEqual(plain(pending).map(s => s.id), ['cardio']);
  const settings = { pendingStretches: pending, groinPrep: G.validate(), workoutHistory: Array.from({ length: 60 }, (_, i) => ({ id: i })).slice(0, 50) };
  const data = { pots_v109: JSON.stringify({ settings }) };
  const source = { getItem: key => data[key] || null };
  const targetData = {};
  const target = { setItem: (key, value) => { targetData[key] = value; } };
  assert.ok(B.importAll(target, B.exportAll(source)).ok);
  const restored = JSON.parse(targetData.pots_v109).settings;
  assert.deepStrictEqual(restored.pendingStretches.map(s => s.id), ['cardio']);
  assert.deepStrictEqual(restored.groinPrep, plain(G.defaults));
  assert.deepStrictEqual(plain(S.remove(restored.pendingStretches, 'cardio')), []);
});
test('existing queues select the latest workout and expire at local midnight', () => {
  const strength = { id: 'strength', date: new Date(2026, 0, 1, 23, 50).toISOString() };
  const cardio = { id: 'cardio', date: new Date(2026, 0, 1, 23, 59).toISOString() };
  const beforeMidnight = new Date(2026, 0, 1, 23, 59, 59, 999);
  const midnight = new Date(2026, 0, 2);
  const ids = (pending, history, now) => plain(S.current(pending, history, now)).map(s => s.id);
  assert.deepStrictEqual(ids([cardio, strength], [cardio, strength], beforeMidnight), ['cardio']);
  assert.deepStrictEqual(ids([cardio, strength], [cardio, strength], midnight), []);
  assert.deepStrictEqual(ids([cardio, strength], [{ id: 'other', date: new Date(2026, 0, 1, 23, 59, 30).toISOString() }, cardio], beforeMidnight), []);
  assert.deepStrictEqual(ids([cardio], [cardio, { id: 'earlier', date: cardio.date }], beforeMidnight), ['cardio']);
  assert.deepStrictEqual(ids([cardio], [{ id: 'other', date: cardio.date }, cardio], beforeMidnight), []);
  assert.deepStrictEqual(ids([{ id: 'invalid', date: 'invalid' }, cardio], [cardio], beforeMidnight), ['cardio']);
});
test('local-day expiry accounts for UTC offsets and daylight-saving transitions', () => {
  const session = { id: 'cardio', date: new Date(2026, 2, 29, 0, 30).toISOString() };
  assert.deepStrictEqual(plain(S.current([session], [session], new Date(2026, 2, 29, 23, 59))).map(s => s.id), ['cardio']);
  assert.deepStrictEqual(plain(S.current([session], [session], new Date(2026, 2, 30))), []);
});
test('stageGif resolves groin exercise overrides, stretch snapshots, and omits final calm rest', () => {
  const bank = { gp_ankles: { gif: 'assets/exercises/gp_ankles.gif' } };
  assert.strictEqual(S.stageGif({ name: 'Blockpress mellan anklarna', exerciseId: 'gp_ankles' }, bank), 'assets/exercises/gp_ankles.gif');
  assert.strictEqual(S.stageGif({ name: 'Avsluta lugnt', gif: 'ignored.gif' }, bank), '');
  const prev = S.catalog.ham.gif;
  S.catalog.ham.gif = 'assets/exercises/str_ham_{side}.gif';
  try {
    assert.strictEqual(S.stageGif({ name: 'Gör dig redo: Baksida lår – höger' }), 'assets/exercises/str_ham_h.gif');
    assert.strictEqual(S.stageGif({ name: 'Baksida lår – vänster', stretchKey: 'ham', side: 'left' }), 'assets/exercises/str_ham_v.gif');
  } finally {
    S.catalog.ham.gif = prev;
  }
});
test('applyTiming clamps hold and transition durations within safe bounds without altering back reps or final rest', () => {
  const base = S.build({ activity: 'rowing', label: 'Rodd' }, all);
  assert.strictEqual(S.applyTiming(base, null), base);
  const clamped = S.clampTiming({ holdSec: 999, transitionSec: 1 });
  assert.deepStrictEqual(plain(clamped), { holdSec: 60, transitionSec: 5 });
  const custom = S.applyTiming(base, { holdSec: 35, transitionSec: 20 });
  const holds = custom.stages.filter(s => s.stretchKey === 'ham' && s.name.indexOf('Gör dig redo:') !== 0);
  assert.ok(holds.length >= 2 && holds.every(s => s.seconds === 35));
  const preps = custom.stages.filter(s => s.name.indexOf('Gör dig redo:') === 0);
  assert.ok(preps.length >= 2 && preps.every(s => s.seconds === 20));
  const backReps = custom.stages.filter(s => s.stretchKey === 'back' && s.name.indexOf('Övre rygg') === 0);
  assert.ok(backReps.length > 0 && backReps.every(s => s.seconds === 5));
  assert.strictEqual(custom.stages[custom.stages.length - 1].seconds, 30);
  const clampedSets = S.clampTiming({ sets: 5 });
  assert.deepStrictEqual(plain(clampedSets), { sets: 3 });
  const twoSets = S.applyTiming(base, { holdSec: 30, sets: 2 });
  const hamWork = twoSets.stages.filter(s => s.stretchKey === 'ham' && s.name.indexOf('Gör dig redo:') !== 0 && s.name !== 'Släpp sträckningen');
  assert.strictEqual(hamWork.length, 4); // 2 sides × 2 sets
  assert.ok(hamWork.every(s => s.seconds === 30));
  const hamRel = twoSets.stages.filter(s => s.stretchKey === 'ham' && s.name === 'Släpp sträckningen');
  assert.strictEqual(hamRel.length, 2); // 1 brief release per side between sets
});
console.log(passed + ' recovery tests passed');
