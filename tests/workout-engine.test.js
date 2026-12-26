/*
 * Dependency-free tests for js/workout-engine.js
 * Run: node tests/workout-engine.test.js
 */
'use strict';

const assert = require('assert');
const POTS = require('../js/pots-registry.js');
const WE = require('../js/workout-engine.js');

const enI18n = {
  isEn: () => true,
  txExercise: (ex) => ({ ...ex, name: ex.nameEn || ex.name }),
  txPassName: (name) => name === 'Pass 2: Styrka' ? 'Workout 2: Strength' : name
};
const svI18n = {
  isEn: () => false,
  txExercise: (ex) => ex,
  txPassName: (name) => name
};

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('  ok  ' + name);
}

test('buildWorkoutTimeline returns empty timeline for empty passIds', () => {
  const tl = WE.buildWorkoutTimeline({ passIds: [], exercises: {}, settings: { level: 4 }, isCoolDown: true, pots: POTS, i18n: svI18n });
  assert.deepStrictEqual(tl.segments, []);
  assert.strictEqual(tl.totalSec, 0);
  assert.strictEqual(tl.doneCue, 'cooldownDone');
});

test('buildWorkoutTimeline scales doses across levels 1–8 and respects fixedDose / weighted cap', () => {
  const exercises = {
    ex_scaled: { id: 'ex_scaled', name: 'Knäböj', nameEn: 'Squat', type: 'reps', baseReps: 10, baseDuration: 4, sets: 1, brakeTime: 2 },
    ex_fixed: { id: 'ex_fixed', name: 'Planka', type: 'hold', fixedDose: true, baseReps: 1, baseDuration: 20, sets: 1 },
    ex_weighted: { id: 'ex_weighted', name: 'Hantel', type: 'weighted', baseReps: 8, baseDuration: 5, sets: 1 }
  };

  const tl1 = WE.buildWorkoutTimeline({
    passIds: ['ex_scaled'], exercises, settings: { level: 1, setRest: 20, exRest: 40 },
    isCardioPass: false, isCoolDown: false,
    startExIdx: 0, startSetIdx: 1, startRepIdx: 1, startPhase: WE.PHASES.PREPARE, startTimeLeft: 5,
    pots: POTS, i18n: svI18n
  });
  const tl8 = WE.buildWorkoutTimeline({
    passIds: ['ex_scaled'], exercises, settings: { level: 8, setRest: 20, exRest: 40 },
    isCardioPass: false, isCoolDown: false,
    startExIdx: 0, startSetIdx: 1, startRepIdx: 1, startPhase: WE.PHASES.PREPARE, startTimeLeft: 5,
    pots: POTS, i18n: svI18n
  });
  const work1 = tl1.segments.filter(s => s.phase === WE.PHASES.WORK);
  const work8 = tl8.segments.filter(s => s.phase === WE.PHASES.WORK);
  assert.ok(work8.length > work1.length, 'level 8 should have more reps than level 1');
  assert.strictEqual(work1[0].brakeAt, 2, 'brakeAt should be dur - brakeTime (4 - 2)');

  const tlFixed = WE.buildWorkoutTimeline({
    passIds: ['ex_fixed'], exercises, settings: { level: 8 },
    isCardioPass: false, isCoolDown: false,
    startExIdx: 0, startSetIdx: 1, startRepIdx: 1, startPhase: WE.PHASES.PREPARE, startTimeLeft: 5,
    pots: POTS, i18n: svI18n
  });
  const fixedWork = tlFixed.segments.find(s => s.phase === WE.PHASES.WORK);
  assert.strictEqual(fixedWork.seconds, 20, 'fixedDose hold duration must not scale');

  const tlWeightedHard = WE.buildWorkoutTimeline({
    passIds: ['ex_weighted'], exercises, settings: { level: POTS.WEIGHTED_HARD_LEVEL },
    isCardioPass: false, isCoolDown: false,
    startExIdx: 0, startSetIdx: 1, startRepIdx: 1, startPhase: WE.PHASES.PREPARE, startTimeLeft: 5,
    pots: POTS, i18n: svI18n
  });
  assert.strictEqual(tlWeightedHard.segments.filter(s => s.phase === WE.PHASES.WORK).length, 8, 'weighted hard level caps reps at baseReps');
});

test('buildWorkoutTimeline covers REP_REST, SET_REST, EX_REST, isCoolDown, isCardioPass, and English labels', () => {
  const exercises = {
    a: { id: 'a', name: 'A', nameEn: 'Alpha', fixedDose: true, baseReps: 2, baseDuration: 4, sets: 2, repPause: 2 },
    b: { id: 'b', name: 'B', nameEn: 'Beta', fixedDose: true, baseReps: 1, baseDuration: 6, sets: 1 }
  };

  const tlEn = WE.buildWorkoutTimeline({
    passIds: ['a', 'b'], exercises, settings: { level: 4, setRest: 15, exRest: 25 },
    isCardioPass: false, isCoolDown: false,
    startExIdx: 0, startSetIdx: 1, startRepIdx: 1, startPhase: WE.PHASES.PREPARE, startTimeLeft: 5,
    pots: POTS, i18n: enI18n
  });
  assert.ok(tlEn.segments.some(s => s.phase === WE.PHASES.REP_REST && s.phaseLabel.startsWith('Short pause')));
  assert.ok(tlEn.segments.some(s => s.phase === WE.PHASES.SET_REST && s.phaseLabel.startsWith('Set rest') && s.seconds === 15));
  assert.ok(tlEn.segments.some(s => s.phase === WE.PHASES.EX_REST && s.phaseLabel.includes('Beta') && s.seconds === 25));
  assert.strictEqual(tlEn.segments[0].badge, 'READY');
  assert.strictEqual(tlEn.doneCue, 'done');

  const tlCardio = WE.buildWorkoutTimeline({
    passIds: ['a', 'b'], exercises, settings: { level: 4, setRest: 30, exRest: 60 },
    isCardioPass: true, isCoolDown: false,
    startExIdx: 0, startSetIdx: 1, startRepIdx: 1, startPhase: WE.PHASES.WORK, startTimeLeft: 4,
    pots: POTS, i18n: svI18n
  });
  assert.strictEqual(tlCardio.segments.find(s => s.phase === WE.PHASES.SET_REST).seconds, 7);
  assert.strictEqual(tlCardio.segments.find(s => s.phase === WE.PHASES.EX_REST).seconds, 7);

  const tlCool = WE.buildWorkoutTimeline({
    passIds: ['a', 'b'], exercises, settings: { level: 4 },
    isCardioPass: false, isCoolDown: true,
    startExIdx: 0, startSetIdx: 1, startRepIdx: 1, startPhase: WE.PHASES.PREPARE, startTimeLeft: 5,
    pots: POTS, i18n: svI18n
  });
  assert.ok(tlCool.segments.some(s => s.cue === 'cooldownChange'));
  assert.ok(!tlCool.segments.some(s => s.phase === WE.PHASES.EX_REST));
  assert.strictEqual(tlCool.doneCue, 'cooldownDone');
});

test('buildWorkoutNotifPayload formats Swedish and English titles/bodies and HR contact', () => {
  const displayEx = { name: 'Hip Bridge', sets: 3 };
  const en = WE.buildWorkoutNotifPayload({
    displayEx, isExRest: false, passIds: ['a', 'b'], exIdx: 0, phase: WE.PHASES.WORK,
    timeLeft: 12, repIdx: 2, effReps: 5, displaySetIdx: 1, passName: 'Pass 2: Styrka',
    hr: { status: 'connected', bpm: 118, contact: true }, i18n: enI18n
  });
  assert.strictEqual(en.title, 'Workout 2: Strength · Hip Bridge');
  assert.match(en.body, /Work · Set 1\/3 · Rep 2\/5 · 12 s left/);
  assert.match(en.body, /Exercise 1\/2 · ♥ 118 bpm/);
  assert.strictEqual(en.pulse, 118);

  const noContact = WE.buildWorkoutNotifPayload({
    displayEx, isExRest: true, passIds: ['a', 'b'], exIdx: 0, phase: WE.PHASES.EX_REST,
    timeLeft: 30, repIdx: 1, effReps: 1, displaySetIdx: 1, passName: 'Pass 2: Styrka',
    hr: { status: 'connected', bpm: 118, contact: false }, i18n: svI18n
  });
  assert.strictEqual(noContact.title, 'Pass 2: Styrka · Nästa: Hip Bridge');
  assert.match(noContact.body, /Övningsvila · 30 s kvar/);
  assert.strictEqual(noContact.pulse, null);
});

test('getRelativeTime, getLastDone, and getRecommendedPass are deterministic with explicit now', () => {
  const now = new Date('2026-12-26T12:00:00');
  assert.strictEqual(WE.getRelativeTime('2026-12-26T08:00:00', now, svI18n), 'Idag');
  assert.strictEqual(WE.getRelativeTime('2026-12-25T23:00:00', now, enI18n), 'Yesterday');
  assert.strictEqual(WE.getRelativeTime('2026-12-21T10:00:00', now, enI18n), '5d ago');
  assert.strictEqual(WE.getRelativeTime('2026-11-01T10:00:00', now, enI18n), null);

  const hist = [
    { name: 'Pass 2: Styrka', date: '2026-12-24T10:00:00' },
    { name: 'Pass 3: POTS-Cirkel', date: '2026-12-25T10:00:00' }
  ];
  assert.strictEqual(WE.getLastDone('Pass 2: Styrka', hist, now, enI18n), '2d ago');
  assert.strictEqual(WE.getRecommendedPass(hist, now), 'Pass 2: Styrka');
  assert.strictEqual(WE.getRecommendedPass([{ name: 'Pass 2: Styrka', date: '2026-12-26T09:00:00' }], now), null);
});

test('getDayHistory and getDayClasses classify workouts properly', () => {
  const day = new Date('2026-12-26T12:00:00');
  assert.deepStrictEqual(WE.getDayClasses(day, [], POTS), { classes: 'pt-day-empty', roundsText: '' });

  const both = [
    { name: 'CHOP: Cykling', date: '2026-12-26T09:00:00', activity: 'cycling' },
    { name: 'Pass 2: Styrka', date: '2026-12-26T15:00:00' }
  ];
  assert.strictEqual(WE.getDayHistory(day, both).length, 2);
  assert.deepStrictEqual(WE.getDayClasses(day, both, POTS), { classes: 'pt-day-both', roundsText: '' });

  const cardio = [{ name: 'Pass 3: POTS-Cirkel', date: '2026-12-26T09:00:00', rounds: 4 }];
  assert.deepStrictEqual(WE.getDayClasses(day, cardio, POTS), { classes: 'pt-day-cardio', roundsText: '4v' });

  const adapt = [{ name: 'ADaPT: Recumbent', date: '2026-12-26T09:00:00' }];
  assert.deepStrictEqual(WE.getDayClasses(day, adapt, POTS), { classes: 'pt-day-cardio', roundsText: '' });
});

console.log('\n' + passed + ' passed, 0 failed');
