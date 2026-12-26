// Beroendefria tester för BaseEngine (8 veckor allmän kondition + styrka).
const assert = require('assert');
const B = require('../js/base-engine.js');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok ', name); }
  catch (e) { console.error('  FAIL', name, '\n      ', e.message); process.exitCode = 1; }
}

const T = '2026-12-23';

test('8 veckor × 7 dagar = 56 dagar med exakta veckomål och 2 styrkedagar utan back-to-back', () => {
  assert.strictEqual(B.WEEKS.length, 8);
  assert.strictEqual(B.DAYS.length, 56);
  const expectedTargets = [30, 45, 60, 80, 100, 120, 135, 150];
  B.WEEKS.forEach((wk, i) => {
    assert.strictEqual(wk.days.length, 7);
    const cardioSum = wk.days.reduce((sum, d) => sum + d.cardioMin, 0);
    assert.strictEqual(cardioSum, expectedTargets[i]);
    assert.strictEqual(wk.targetMin, expectedTargets[i]);
    const strCount = wk.days.filter(d => d.strength).length;
    assert.strictEqual(strCount, 2);
  });
  for (let i = 1; i < B.DAYS.length; i++) {
    assert.ok(!(B.DAYS[i].strength && B.DAYS[i - 1].strength), `Consecutive strength days at index ${i - 1} and ${i}`);
  }
});

test('start, status och completePart för enkel- och dubbelpass', () => {
  let s = B.defaultState();
  assert.strictEqual(B.status(s, T), 'not_started');

  s = B.start(s, 1, T);
  assert.strictEqual(s.idx, 0);
  assert.strictEqual(B.status(s, T), 'active');

  // Dag 0 (v1 måndag): 10 min cardio
  s = B.completePart(s, 'cardio', T);
  assert.strictEqual(s.idx, 1);
  assert.strictEqual(s.activeFrom, B.addDays(T, 1));
  assert.strictEqual(B.status(s, T), 'waiting');
  assert.strictEqual(B.status(s, B.addDays(T, 1)), 'active');

  // Hoppa till v7 tisdag (25 min cardio + styrka)
  s = B.goTo(s, B.WEEK_START[7] + 1, T);
  assert.strictEqual(B.currentDay(s).parts.length, 2);
  s = B.completePart(s, 'cardio', T);
  assert.strictEqual(s.idx, B.WEEK_START[7] + 1); // väntar på styrka
  assert.strictEqual(B.isPartDone(s, s.idx, 'cardio'), true);
  assert.strictEqual(B.isPartDone(s, s.idx, 'strength'), false);
  s = B.completePartIfPending(s, 'strength', T);
  assert.strictEqual(s.idx, B.WEEK_START[7] + 2);
  assert.strictEqual(s.activeFrom, B.addDays(T, 1));
});

test('sync passerar vilodagar som datum passerat men väntar på träningsdagar', () => {
  let s = B.start(B.defaultState(), 1, T);
  // Dag 2 (v1 ons: 10 min), dag 3 (v1 to: vila), dag 4 (v1 fre: 10 min)
  s = B.goTo(s, 3, T);
  assert.strictEqual(B.currentDay(s).rest, true);
  assert.strictEqual(B.sync(s, T).idx, 3); // samma dag -> vila visas fortfarande
  assert.strictEqual(B.sync(s, B.addDays(T, 5)).idx, 4); // passerat -> stannar på fredags kondition
});

test('shiftWeek, goTo nollställer framåt och reset behåller konfiguration', () => {
  let s = B.start(B.defaultState(), 1, T);
  s = B.setConfig(s, { warmupMin: 0, cooldownMin: 5, useRpe: false, hrLow: 145, hrHigh: 120, activity: 'walking', position: 'reclined' });
  assert.strictEqual(s.warmupMin, 0);
  assert.strictEqual(s.cooldownMin, 5);
  assert.strictEqual(s.useRpe, false);
  assert.strictEqual(s.hrLow, 145);
  assert.ok(s.hrHigh >= 150);
  assert.strictEqual(s.activity, 'walking');

  s = B.completePart(s, 'cardio', T);
  s = B.goTo(s, 0, T);
  assert.strictEqual(B.isPartDone(s, 0, 'cardio'), false);

  s = B.shiftWeek(s, 3, T);
  assert.strictEqual(B.currentDay(s).week, 4);

  const r = B.reset(s);
  assert.strictEqual(r.started, false);
  assert.strictEqual(r.idx, 0);
  assert.strictEqual(r.useRpe, false);
  assert.strictEqual(r.hrLow, 145);
  assert.strictEqual(r.activity, 'walking');
});

test('buildCardioSession skapar ChopCardioView-kompatibelt pass i både RPE- och pulszonläge', () => {
  let s = B.start(B.defaultState(), 1, T);
  const rpeSess = B.buildCardioSession(s);
  assert.strictEqual(rpeSess.isOpen, true);
  assert.strictEqual(rpeSess.day.program, 'base');
  assert.strictEqual(rpeSess.betaBlocker, true);
  assert.deepStrictEqual(rpeSess.day.cardio.segments.map(x => x.zone), ['warmup', 'base', 'cooldown']);
  assert.strictEqual(rpeSess.day.cardio.totalMin, 16);

  s = B.setConfig(s, { warmupMin: 0, cooldownMin: 0, useRpe: false, hrLow: 118, hrHigh: 138 });
  const hrSess = B.buildCardioSession(s);
  assert.strictEqual(hrSess.betaBlocker, false);
  assert.deepStrictEqual(hrSess.day.cardio.segments.map(x => x.zone), ['base']);
  assert.strictEqual(hrSess.day.cardio.totalMin, 10);
  assert.strictEqual(hrSess.zones.bpLow, 118);
  assert.strictEqual(hrSess.zones.bpHigh, 138);
});

test('sista träningsdagen markerar completedAt', () => {
  let s = B.goTo(B.defaultState(), B.DAYS.length - 2, T); // v8 lördag (sista träningsdagen, söndag är vila)
  s = B.completePart(s, 'cardio', T);
  assert.strictEqual(B.currentDay(s).rest, true);
  s = B.sync(s, B.addDays(T, 2));
  assert.strictEqual(s.completedAt, B.addDays(T, 1));
  assert.strictEqual(B.status(s, B.addDays(T, 2)), 'finished');
});

test('vecka 5–8 intensitetsval (z2, z3_intervals, z3_tempo, z3_pyramid) gäller bara onsdag v5–8', () => {
  // Vecka 4 onsdag ska förbli ren Zon 2 även om z3_intervals är aktivt
  let s = B.goTo(B.setConfig(B.defaultState(), {
    useRpe: false, hrLow: 112, hrHigh: 132, warmupMin: 0, cooldownMin: 0, intensityMode: 'z3_intervals'
  }), B.WEEK_START[4] + 2, T);
  assert.strictEqual(B.isIntensityDay(B.currentDay(s), s), false);
  assert.deepStrictEqual(B.buildCardioSession(s).day.cardio.segments.map(x => x.zone), ['base']);

  // Vecka 5 måndag (inte onsdag) ska förbli ren Zon 2
  s = B.goTo(s, B.WEEK_START[5], T);
  assert.strictEqual(B.isIntensityDay(B.currentDay(s), s), false);

  // Vecka 5 onsdag (25 min) i z3_intervals -> 5 × (3m mss + 2m base) = 25 min
  s = B.goTo(s, B.WEEK_START[5] + 2, T);
  assert.strictEqual(B.isIntensityDay(B.currentDay(s), s), true);
  const intSess = B.buildCardioSession(s);
  assert.strictEqual(intSess.intensityMode, 'z3_intervals');
  assert.strictEqual(intSess.day.cardio.totalMin, 25);
  assert.strictEqual(intSess.day.cardio.segments.length, 10);
  assert.strictEqual(intSess.zones.mssLow, 132);
  assert.strictEqual(intSess.zones.mssHigh, 152);

  // Vecka 8 onsdag (30 min) i z3_intervals -> 5 × (4m mss + 2m base) = 30 min
  let s8 = B.goTo(s, B.WEEK_START[8] + 2, T);
  const int8 = B.buildCardioSession(s8);
  assert.strictEqual(int8.day.cardio.totalMin, 30);
  assert.strictEqual(int8.day.cardio.segments[0].minutes, 4);

  // z3_tempo -> ett helt 30-minuters mss-block
  const tempo = B.buildCardioSession(B.setConfig(s8, { intensityMode: 'z3_tempo' }));
  assert.deepStrictEqual(tempo.day.cardio.segments.map(x => x.zone), ['mss']);
  assert.strictEqual(tempo.day.cardio.totalMin, 30);

  // z3_pyramid -> base -> mss -> base som summerar till 30 min
  const pyr = B.buildCardioSession(B.setConfig(s8, { intensityMode: 'z3_pyramid' }));
  assert.deepStrictEqual(pyr.day.cardio.segments.map(x => x.zone), ['base', 'mss', 'base']);
  assert.strictEqual(pyr.day.cardio.totalMin, 30);
});

test('load() sanerar korrupt JSON, array-rot, ogiltiga intervall/datum/aktivitet och done', () => {
  const mem = () => {
    const m = {};
    return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); } };
  };
  const st = mem();
  for (const bad of ['{trasig', 'null', '[]', '42']) {
    st.setItem(B.STORAGE_KEY, bad);
    assert.deepStrictEqual(B.load(st), B.defaultState());
  }
  st.setItem(B.STORAGE_KEY, JSON.stringify({
    started: true,
    idx: 999,
    activeFrom: 'not-a-date',
    completedAt: 123,
    done: ['bad'],
    hrLow: 185,
    hrHigh: 100,
    activity: 'swimming',
    position: 'upside_down',
    intensityMode: 'sprint',
    useRpe: 'yes'
  }));
  const loaded = B.load(st);
  assert.strictEqual(loaded.idx, B.DAYS.length);
  assert.strictEqual(loaded.activeFrom, null);
  assert.strictEqual(loaded.completedAt, null);
  assert.deepStrictEqual(loaded.done, {});
  assert.strictEqual(loaded.hrLow, 185);
  assert.strictEqual(loaded.hrHigh, 190);
  assert.strictEqual(loaded.activity, 'cycling');
  assert.strictEqual(loaded.position, 'upright');
  assert.strictEqual(loaded.intensityMode, 'z2');
  assert.strictEqual(loaded.useRpe, true);

  st.setItem(B.STORAGE_KEY, JSON.stringify({ done: { '0': { cardio: '2026-01-01' }, '1': null, '2': [] } }));
  assert.deepStrictEqual(B.load(st).done, { '0': { cardio: '2026-01-01' } });
});

console.log(`\n${passed} test(er) gick igenom${process.exitCode ? ', men några misslyckades' : ''}.`);
