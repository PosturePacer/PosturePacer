// Kör: node tests/chop.test.js
const assert = require('assert');
const CHOP = require('../js/chop-program.js');
const E = require('../js/chop-engine.js');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { console.error('  FAIL ' + name + '\n       ' + e.message); process.exitCode = 1; }
}
const day = (m, w, dow) => CHOP.DAYS[CHOP.weekStartIndex(m, w) + dow];

console.log('Program data');
test('8 månader, rätt antal veckor', () => {
  assert.deepStrictEqual(CHOP.MONTHS.map(m => m.weeks.length), [4, 5, 4, 4, 4, 4, 4, 5]);
  assert.strictEqual(CHOP.DAYS.length, 34 * 7);
});
test('Månad 1 v1 må: 10+3+2+3+10 = 28 min', () => {
  const d = day(1, 1, 1);
  assert.strictEqual(d.cardio.totalMin, 28);
  assert.deepStrictEqual(d.cardio.segments.map(s => s.zone), ['warmup', 'base', 'active_rest', 'base', 'cooldown']);
  assert.strictEqual(d.cardio.mode, '1');
});
test('Månad 2 v1 fr: tre 8-min block', () => {
  const d = day(2, 1, 5);
  assert.strictEqual(d.cardio.segments.filter(s => s.zone === 'base').length, 3);
  assert.strictEqual(d.cardio.totalMin, 10 + 8 * 3 + 2 * 2 + 10);
});
test('Månad 3 v2: MSS fredag följs av recovery lördag', () => {
  assert.strictEqual(day(3, 2, 5).kind, 'mss');
  assert.strictEqual(day(3, 2, 6).kind, 'recovery');
  assert.strictEqual(day(3, 2, 6).cardio.totalMin, 40);
});
test('Månad 4 lägen', () => {
  assert.strictEqual(day(4, 1, 3).cardio.mode, '2');
  assert.strictEqual(day(4, 2, 0).cardio.mode, '1 or 2');
  assert.strictEqual(day(4, 4, 4).cardio.mode, '2 or 3');
  assert.ok(day(4, 3, 2).rest);
});
test('Månad 5 tryckfel tolkat som 30 min', () => {
  assert.strictEqual(day(5, 2, 3).cardio.segments[1].minutes, 30);
  assert.strictEqual(day(5, 2, 3).kind, 'mss');
  assert.strictEqual(day(5, 3, 3).cardio.segments[1].minutes, 30);
});
test('Månad 5 v2 to: recovery + styrka', () => {
  const d = day(5, 2, 4);
  assert.deepStrictEqual(d.parts, ['cardio', 'strength']);
  assert.strictEqual(d.kind, 'recovery');
});
test('Intervaller 5x2: 5 race, 4 vila, + REC20', () => {
  const d = day(7, 2, 1);
  const z = d.cardio.segments.map(s => s.zone);
  assert.strictEqual(z.filter(x => x === 'race').length, 5);
  assert.strictEqual(z.filter(x => x === 'interval_rest').length, 4);
  assert.strictEqual(z[z.length - 1], 'recovery');
  assert.strictEqual(d.cardio.totalMin, 10 + 5 * 2 + 4 * 2 + 10 + 20);
});
test('Månad 8 v4 ti: 10x2', () => {
  assert.strictEqual(day(8, 4, 2).cardio.segments.filter(s => s.zone === 'race').length, 10);
});
test('Antal pass per typ', () => {
  const count = k => CHOP.DAYS.filter(d => d.kind === k).length;
  assert.strictEqual(count('interval'), 3 + 4 + 4);
  assert.ok(count('mss') > 10);
  assert.ok(CHOP.DAYS.every(d => d.rest || d.parts.length > 0));
});
test('describeDay', () => {
  assert.strictEqual(CHOP.describeDay(day(1, 1, 1)), '3 BP · 2 Vila · 3 BP');
  assert.strictEqual(CHOP.describeDay(day(7, 2, 1)), '5×2 min intervaller');
  assert.strictEqual(CHOP.describeDay(day(5, 2, 4)), '40 min Recovery + Styrka');
});
test('zoneTarget använder egna zoner', () => {
  assert.strictEqual(CHOP.zoneTarget('base', { ...CHOP.DEFAULT_ZONES, bpLow: 120 }).text, '120–145');
});
test('estimateZonesByAge följer publicerad CHOP/Modified Dallas-formel (HRR -> MSS -> 75-85% av MSS)', () => {
  assert.strictEqual(CHOP.estimateZonesByAge(''), null);
  assert.strictEqual(CHOP.estimateZonesByAge(8), null);
  assert.strictEqual(CHOP.estimateZonesByAge(17), null);
  // Referensexempel (PMC6023605 Tabell 4): 20 år, liggande vilopuls 76 bpm
  const z20 = CHOP.estimateZonesByAge(20, 76);
  assert.strictEqual(z20.mssLow, 164);
  assert.strictEqual(z20.mssHigh, 174);
  assert.strictEqual(z20.bpLow, 127);
  assert.strictEqual(z20.bpHigh, 144);
  assert.strictEqual(z20.rpLow, 175);
  assert.strictEqual(z20.rpHigh, 185);
  assert.strictEqual(z20.recMax, 127);
  assert.strictEqual(z20.assumedRestingHr, false);
  const z45 = CHOP.estimateZonesByAge(45);
  assert.strictEqual(z45.assumedRestingHr, true);
  assert.ok(z45.bpLow < z20.bpLow && z45.rpHigh < z20.rpHigh);
  assert.ok(z45.bpLow < z45.bpHigh && z45.bpHigh < z45.mssLow && z45.mssLow < z45.mssHigh && z45.mssHigh < z45.rpLow);
});
test('modeStage och POSTURE_TRANSITION_GUIDE', () => {
  assert.strictEqual(CHOP.modeStage('1'), 'recumbent');
  assert.strictEqual(CHOP.modeStage('1 or 2'), 'transition');
  assert.strictEqual(CHOP.modeStage('1-2'), 'transition');
  assert.strictEqual(CHOP.modeStage('2'), 'transition');
  assert.strictEqual(CHOP.modeStage('2 or 3'), 'upright');
  assert.strictEqual(CHOP.modeStage('2-3'), 'upright');
  assert.strictEqual(CHOP.modeStage('3'), 'upright');
  assert.strictEqual(CHOP.modeStage('any'), 'any');
  const g = CHOP.POSTURE_TRANSITION_GUIDE;
  assert.ok(g && g.title && g.intro && g.ready && g.pemNote);
  assert.strictEqual(g.options.length, 4);
});

console.log('Engine');
const T = '2026-11-09'; // måndag
test('Start hoppar över inledande vilodag', () => {
  const s = E.start(E.defaultState(), 1, 1, T);
  assert.strictEqual(s.idx, CHOP.weekStartIndex(1, 1) + 1);
  assert.strictEqual(E.status(s, T), 'today');
});
test('Klar cardio -> nästa dag imorgon', () => {
  let s = E.start(E.defaultState(), 1, 1, T);
  s = E.completePart(s, 'cardio', T);
  assert.strictEqual(s.idx, 2);
  assert.strictEqual(s.activeFrom, '2026-11-10');
  assert.strictEqual(E.status(s, T), 'done');
  assert.strictEqual(E.status(s, '2026-11-10'), 'today');
});
test('Träningsdag väntar, vilodag passeras automatiskt', () => {
  let s = E.start(E.defaultState(), 1, 1, T);
  s = E.goTo(s, 5, T); // fredag
  s = E.completePart(s, 'cardio', T); // -> lördag (vila) från 11-10
  assert.strictEqual(s.idx, 6);
  s = E.sync(s, '2026-11-10');
  assert.strictEqual(s.idx, 6, 'vilodag är dagens');
  s = E.sync(s, '2026-11-11');
  assert.strictEqual(s.idx, 7, 'söndag v2 (vila) är dagens');
  s = E.sync(s, '2026-11-15');
  assert.strictEqual(s.idx, 8, 'stannar på måndag v2 (träning)');
  s = E.sync(s, '2026-11-20');
  assert.strictEqual(s.idx, 8, 'träning väntar');
});
test('Kombinerad dag kräver båda delar', () => {
  let s = E.start(E.defaultState(), 5, 2, T);
  s = E.goTo(s, CHOP.weekStartIndex(5, 2) + 4, T);
  const idx = s.idx;
  s = E.completePart(s, 'cardio', T);
  assert.strictEqual(s.idx, idx);
  s = E.completePart(s, 'strength', T);
  assert.strictEqual(s.idx, idx + 1);
});
test('Del som inte finns ignoreras', () => {
  let s = E.start(E.defaultState(), 1, 1, T);
  assert.strictEqual(E.completePart(s, 'strength', T), s);
});
test('Bakåt nollställer klara dagar framåt', () => {
  let s = E.start(E.defaultState(), 1, 1, T);
  s = E.completePart(s, 'cardio', T);
  s = E.completePart(E.sync(s, '2026-11-10'), 'strength', '2026-11-10');
  assert.ok(E.isDayComplete(s, 1));
  s = E.shiftWeek(s, 0, '2026-11-11');
  assert.strictEqual(s.idx, 0);
  assert.ok(!E.isDayComplete(s, 1));
  assert.strictEqual(E.dayStatus(s, 1, '2026-11-11'), 'upcoming');
});
test('Vecka fram/bak och gränser', () => {
  let s = E.start(E.defaultState(), 2, 1, T);
  s = E.shiftWeek(s, -1, T);
  assert.strictEqual(s.idx, CHOP.weekStartIndex(1, 4));
  s = E.goTo(s, -50, T);
  assert.strictEqual(s.idx, 0);
  s = E.goTo(s, 99999, T);
  assert.strictEqual(s.idx, CHOP.DAYS.length - 1);
});
test('Sista dagen -> programmet klart', () => {
  let s = E.start(E.defaultState(), 8, 5, T);
  s = E.goTo(s, CHOP.DAYS.length - 2, T); // fredag v5
  s = E.completePart(s, 'cardio', T);
  s = E.sync(s, '2026-11-12');
  assert.ok(E.isFinished(s));
  assert.strictEqual(E.status(s, '2026-11-12'), 'finished');
});
test('Missade dagar', () => {
  let s = E.start(E.defaultState(), 1, 1, T);
  assert.strictEqual(E.missedInfo(s, '2026-11-11'), null);
  assert.strictEqual(E.missedInfo(s, '2026-11-13').advice, 'repeat_week');
  assert.strictEqual(E.missedInfo(s, '2026-11-20').advice, 'back_week');
  assert.strictEqual(E.missedInfo(s, '2026-12-01').advice, 'restart_month');
});
test('Schemalagda vilodagar ger ingen missad-varning', () => {
  let s = E.start(E.defaultState(), 1, 1, T);
  s = E.goTo(s, 5, T);                       // fredag
  s = E.completePart(s, 'cardio', T);        // klar fredag, lördag/söndag vila
  const mon = E.addDays(T, 3);
  s = E.sync(s, mon);
  assert.strictEqual(CHOP.DAYS[s.idx].dayShort, 'Må');
  assert.strictEqual(E.missedInfo(s, mon), null);
  assert.strictEqual(E.missedInfo(s, E.addDays(mon, 2)), null);
  assert.strictEqual(E.missedInfo(s, E.addDays(mon, 3)).advice, 'repeat_week');
});
test('Datumhjälp över månadsskifte', () => {
  assert.strictEqual(E.addDays('2026-11-30', 1), '2026-12-01');
  assert.strictEqual(E.diffDays('2026-12-30', '2027-01-02'), 3);
});

test('buildOpenCardioSession skapar fristående pass med standardvärden, noll-uppvärmning, pulszon och klampning', () => {
  const def = CHOP.buildOpenCardioSession();
  assert.strictEqual(def.isOpen, true);
  assert.strictEqual(def.betaBlocker, true);
  assert.strictEqual(def.day.program, 'open');
  assert.strictEqual(def.day.index, 'open-cardio');
  assert.deepStrictEqual(def.day.cardio.segments.map(s => s.zone), ['warmup', 'base', 'cooldown']);
  assert.strictEqual(def.day.cardio.totalMin, 26);
  assert.strictEqual(def.day.cardio.totalSec, 26 * 60);

  const noWuCd = CHOP.buildOpenCardioSession({ durationMin: 15, warmupMin: 0, cooldownMin: 0, useRpe: true, rpe: 4 });
  assert.deepStrictEqual(noWuCd.day.cardio.segments.map(s => s.zone), ['base']);
  assert.strictEqual(noWuCd.day.cardio.totalMin, 15);
  assert.deepStrictEqual(noWuCd.day.cardio.segments[0].rpe, [4, 4]);

  const hrMode = CHOP.buildOpenCardioSession({ useRpe: false, hrLow: 140, hrHigh: 120, activity: 'rowing' });
  assert.strictEqual(hrMode.betaBlocker, false);
  assert.strictEqual(hrMode.zones.bpLow, 140);
  assert.ok(hrMode.zones.bpHigh >= hrMode.zones.bpLow + 5);
  assert.strictEqual(hrMode.defaultActivity, 'rowing');

  const low = CHOP.buildOpenCardioSession({ durationMin: 1 });
  const high = CHOP.buildOpenCardioSession({ durationMin: 200 });
  assert.strictEqual(low.workMinutes, 5);
  assert.strictEqual(high.workMinutes, 90);
});

test('ChopEngine.load() sanerar korrupt JSON, array-rot, ogiltiga idx/datum/log/done/zones', () => {
  const m = {};
  const st = { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); } };
  for (const bad of ['{trasig', 'null', '[]', '123']) {
    st.setItem(E.STORAGE_KEY, bad);
    assert.deepStrictEqual(E.load(st), E.defaultState());
  }
  st.setItem(E.STORAGE_KEY, JSON.stringify({
    started: true,
    idx: -5,
    activeFrom: 'bad',
    lastTrainingDate: 42,
    startedAt: 'not-date',
    betaBlocker: 'nope',
    done: ['bad'],
    log: [null, 'bad', { idx: 1, part: 'cardio', date: '2026-01-01' }],
    zones: { bpLow: -10, bpHigh: 'bad', mssLow: 155 }
  }));
  const loaded = E.load(st);
  assert.strictEqual(loaded.idx, 0);
  assert.strictEqual(loaded.activeFrom, null);
  assert.strictEqual(loaded.lastTrainingDate, null);
  assert.strictEqual(loaded.startedAt, undefined);
  assert.strictEqual(loaded.betaBlocker, true);
  assert.deepStrictEqual(loaded.done, {});
  assert.strictEqual(loaded.log.length, 1);
  assert.strictEqual(loaded.zones.bpLow, CHOP.DEFAULT_ZONES.bpLow);
  assert.strictEqual(loaded.zones.bpHigh, CHOP.DEFAULT_ZONES.bpHigh);
  assert.strictEqual(loaded.zones.mssLow, 155);

  st.setItem(E.STORAGE_KEY, JSON.stringify({ started: true, idx: CHOP.DAYS.length, done: { '0': { cardio: '2026-01-01' }, '1': null } }));
  const fin = E.load(st);
  assert.strictEqual(fin.idx, CHOP.DAYS.length);
  assert.deepStrictEqual(fin.done, { '0': { cardio: '2026-01-01' } });
});

test('zonesConfigured bevaras via ChopEngine.load()', () => {
  const m = {};
  const st = { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); } };
  const s = Object.assign(E.defaultState(), { zonesConfigured: true });
  E.save(s, st);
  assert.strictEqual(E.load(st).zonesConfigured, true);
});

test('missedInfo().daysSinceLast och weekStatus() fångar 2-dagarsregel, utdragen vecka och styrka igår', () => {
  let s = E.start(E.defaultState(), 1, 1, '2026-11-09'); // måndag
  s = E.goTo(s, 5, '2026-11-09'); // fredag
  s = E.completePart(s, 'cardio', '2026-11-09'); // klar fredag, lör/sön vila
  const mon = '2026-11-12';
  s = E.sync(s, mon);
  assert.strictEqual(E.weekStatus(s, mon).daysOffInRow, 2); // lör+sön = 2 dagar vila (OK)
  const tue = '2026-11-13';
  assert.strictEqual(E.weekStatus(s, tue).daysOffInRow, 3); // 3 dagar i rad utan träning!
  const thu = '2026-11-15';
  const mi = E.missedInfo(s, thu);
  assert.strictEqual(mi.days, 3);
  assert.strictEqual(mi.daysSinceLast, 6);

  // Styrka igår + utdragen vecka (>7 dagar)
  let s2 = E.start(E.defaultState(), 1, 1, '2026-11-09');
  s2 = E.completePart(s2, 'cardio', '2026-11-09');
  s2 = E.completePart(E.sync(s2, '2026-11-10'), 'strength', '2026-11-10');
  const ws = E.weekStatus(s2, '2026-11-11');
  assert.strictEqual(ws.strengthYesterday, true);
  assert.strictEqual(ws.weekStretched, false);
  const wsLate = E.weekStatus(s2, '2026-11-17');
  assert.strictEqual(wsLate.weekSpanDays, 9);
  assert.strictEqual(wsLate.weekStretched, true);
});

test('goTo keepDone, completePartAt med auto-skip och undoLastToday', () => {
  let s = E.start(E.defaultState(), 1, 1, T); // måndag idx=1
  // Klarmarkera tisdagens styrka (idx=2) i förtid
  s = E.completePartAt(s, 2, 'strength', T);
  assert.ok(E.isPartDone(s, 2, 'strength'));
  assert.strictEqual(s.idx, 1);
  // Hoppa tillbaka/fram med keepDone bevarar klarmarkeringar
  s = E.goTo(s, 1, T, { keepDone: true });
  assert.ok(E.isPartDone(s, 2, 'strength'));
  // Klarmarkera måndagens cardio -> hoppar förbi redan klara tisdag (idx=2) till onsdag (idx=3)
  s = E.completePart(s, 'cardio', T);
  assert.strictEqual(s.idx, 3);
  // Ångra senaste idag -> backar tillbaka till måndag (idx=1)
  s = E.undoLastToday(s, T);
  assert.strictEqual(s.idx, 1);
  assert.ok(!E.isPartDone(s, 1, 'cardio'));
  assert.ok(E.isPartDone(s, 2, 'strength'));
});

test('Mode 4, EXPECTATIONS_GUIDE och buildCardioSegments()', () => {
  assert.ok(CHOP.MODE_INFO['4'] && CHOP.MODE_INFO['4'].label === 'Läge 4');
  assert.strictEqual(CHOP.modeStage('4'), 'upright');
  assert.ok(CHOP.EXPECTATIONS_GUIDE && CHOP.EXPECTATIONS_GUIDE.points.length === 4);

  const mssDay = day(3, 2, 5); // WU10 MSS20 CD10
  const scaled = CHOP.buildCardioSegments(mssDay, { warmupMin: 5, cooldownMin: 5, workScale: 0.5 });
  assert.deepStrictEqual(scaled.map(x => [x.zone, x.minutes]), [['warmup', 5], ['mss', 10], ['cooldown', 5]]);

  const asBp = CHOP.buildCardioSegments(mssDay, { asBasePace: true, workScale: 0.75 });
  assert.deepStrictEqual(asBp.map(x => [x.zone, x.minutes]), [['warmup', 10], ['base', 15], ['cooldown', 10]]);

  const ivDay = day(7, 2, 1); // WU10 I5x2 CD10 REC20
  const ivMod = CHOP.buildCardioSegments(ivDay, { intervalRestFactor: 1.5, skipIntervalRecovery: true });
  assert.strictEqual(ivMod.filter(x => x.zone === 'race').length, 5);
  assert.strictEqual(ivMod.filter(x => x.zone === 'interval_rest')[0].minutes, 3);
  assert.ok(!ivMod.some(x => x.zone === 'recovery'));

  const ivBp = CHOP.buildCardioSegments(ivDay, { asBasePace: true });
  assert.deepStrictEqual(ivBp.map(x => x.zone), ['warmup', 'base', 'cooldown']);
  assert.strictEqual(ivBp[1].minutes, 18); // 5*2 + 4*2 = 18 min
});

console.log(`\n${passed} test(er) gick igenom${process.exitCode ? ', men några misslyckades' : ''}.`);
