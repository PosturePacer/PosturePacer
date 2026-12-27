// Körs med: node tests/pots.test.js
// Testar övnings-/passregistret, att de äldre passen är oförändrade (fixture) och CHOP-styrkepassen.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const root = path.join(__dirname, '..');
const ctx = vm.createContext({ console });
ctx.window = ctx;
['pots-registry.js', 'exercises-legacy.js', 'exercises-groin.js', 'exercises-chop-strength.js', 'exercises-standing-strength.js', 'passes.js'].forEach((f) => {
  vm.runInContext(fs.readFileSync(path.join(root, 'js', f), 'utf8'), ctx, { filename: f });
});
const POTS = ctx.POTS;
// Objekt från vm-kontexten har andra prototyper; jämför via JSON.
const plain = (v) => JSON.parse(JSON.stringify(v));

let passed = 0;
let failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { failed++; console.log('FAIL  ' + name + '\n      ' + e.message); }
}

const snap = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'legacy-snapshot.json'), 'utf8'));
const prefixRule = (id) => /^(c|w|br|lj)/.test(id);

console.log('Äldre pass (oförändrade)');
test('övningsbanken är identisk med ögonblicksbilden (förutom fixedDose)', () => {
  const ids = Object.keys(snap.bank);
  ids.forEach((id) => {
    const actual = plain(POTS.EXERCISE_BANK[id]);
    assert.ok(actual.id, 'saknas: ' + id);
    delete actual.fixedDose;
    assert.deepStrictEqual(actual, snap.bank[id], id);
  });
});
test('fixedDose motsvarar den gamla prefixregeln för alla äldre övningar', () => {
  Object.keys(snap.bank).forEach((id) => {
    assert.strictEqual(POTS.EXERCISE_BANK[id].fixedDose, prefixRule(id), id);
  });
});
test('id-listorna för äldre pass är oförändrade', () => {
  const p = (id) => plain(POTS.passIds(POTS.getPassById(id), { cirkelRounds: 5 }));
  assert.deepStrictEqual(p('pass2'), snap.pass2);
  assert.deepStrictEqual(p('passW'), snap.w);
  assert.deepStrictEqual(p('passC'), snap.c);
  assert.deepStrictEqual(p('passBR'), snap.br);
  assert.deepStrictEqual(p('passLJ'), snap.lj);
  assert.deepStrictEqual(p('pass3'), snap.p3_5);
  assert.deepStrictEqual(plain(POTS.passIds(POTS.getPassById('pass3'), { cirkelRounds: 1 })), snap.p3_1);
  assert.deepStrictEqual(plain(POTS.passIds(POTS.getPassById('pass3'), { cirkelRounds: 3 })), snap.p3_3);
});
test('äldre passnamn i historiken hittar rätt pass', () => {
  assert.strictEqual(POTS.getPassByName('Pass 2-Dagar').id, 'pass2');
  assert.strictEqual(POTS.getPassByName('Cool Down').id, 'passC');
  assert.strictEqual(POTS.getPassByName('Pass W').id, 'passW');
  assert.strictEqual(POTS.getPassByName('finns inte'), undefined);
});
test('ALL_UNIQUE_IDS innehåller alla äldre övningar i passen', () => {
  snap.all.forEach((id) => assert.ok(POTS.ALL_UNIQUE_IDS.indexOf(id) !== -1, id));
});
test('registret kastar vid dubblett-id', () => {
  assert.throws(() => POTS.registerExercises({ vadpress: { id: 'vadpress' } }));
});

console.log('\nPass på startsidan');
test('nya och befintliga inställningar utan synlighetsval visar inga extra pass som standard', () => {
  [undefined, {}, { level: 4 }].forEach(settings => {
    const visible = POTS.PASSES.filter(p => POTS.isPassVisibleOnHome(p, settings)).map(p => p.id);
    assert.deepStrictEqual(plain(visible), []);
  });
});
test('sparade val kan visa dolda pass och dölja dem igen utan att ändra registret', () => {
  const settings = { homePassVisibility: { pass2: true, passLJ: true, chopA: true, passW: false } };
  const visible = POTS.PASSES.filter(p => POTS.isPassVisibleOnHome(p, settings)).map(p => p.id);
  assert.deepStrictEqual(plain(visible), ['pass2', 'passLJ', 'chopA']);
  ['pass2', 'pass3', 'passW', 'passC', 'passBR', 'passLJ', 'chopA', 'chopB'].forEach(id => {
    const pass = POTS.getPassById(id);
    assert.ok(POTS.passIds(pass, settings).length > 0, id);
    assert.strictEqual(POTS.isPassVisibleOnHome(pass), false, id);
  });
});
test('alla pass kan döljas och nya pass utan showOnHome=false är synliga om inget annat anges', () => {
  const settings = { homePassVisibility: Object.fromEntries(POTS.PASSES.map(p => [p.id, false])) };
  assert.strictEqual(POTS.PASSES.filter(p => POTS.isPassVisibleOnHome(p, settings)).length, 0);
  assert.strictEqual(POTS.isPassVisibleOnHome({ id: 'newPass' }, settings), true);
});
test('extra pass kan tas bort helt, men CHOP-styrkepassen kan inte tas bort', () => {
  const chopA = POTS.getPassById('chopA');
  const chopB = POTS.getPassById('chopB');
  const passW = POTS.getPassById('passW');
  const passBR = POTS.getPassById('passBR');
  assert.strictEqual(POTS.isPassRemovable(chopA), false);
  assert.strictEqual(POTS.isPassRemovable(chopB), false);
  assert.strictEqual(POTS.isPassRemovable(passW), true);
  assert.strictEqual(POTS.isPassRemovable(passBR), true);
  const settings = {
    homePassVisibility: { passW: true, chopA: true },
    removedPassIds: ['passW', 'chopA']
  };
  assert.strictEqual(POTS.isPassRemoved(passW, settings), true);
  assert.strictEqual(POTS.isPassVisibleOnHome(passW, settings), false);
  assert.strictEqual(POTS.isPassRemoved(chopA, settings), false);
  assert.strictEqual(POTS.isPassVisibleOnHome(chopA, settings), true);
});

console.log('\nCHOP Styrka A/B');
const ST_REST = { setRest: 30, exRest: 45 };
const stIds = (id) => POTS.passIds(POTS.getPassById(id), {});
const stMin = (id, level) => POTS.estimateSeconds(stIds(id), POTS.EXERCISE_BANK, Object.assign({ level }, ST_REST)) / 60;

const ALL_CHOP_STRENGTH = ['chopOrigA', 'chopOrigB', 'chopA', 'chopB'];

test('A och B (både Original och Band/Hantlar) finns, räknas som CHOP-styrka och hör inte ihop med äldre id', () => {
  ALL_CHOP_STRENGTH.forEach((id) => {
    const p = POTS.getPassById(id);
    assert.ok(p && p.countsAsChopStrength && p.levelScaled && p.chopStrength);
  });
  assert.ok(POTS.getPassById('pass2').countsAsChopStrength);
});
test('alla st_-övningar har fixedDose, unikt id och matchar inte gamla prefixregeln', () => {
  const st = Object.keys(POTS.EXERCISE_BANK).filter((id) => id.startsWith('st_'));
  assert.ok(st.length >= 25);
  st.forEach((id) => {
    const ex = POTS.EXERCISE_BANK[id];
    assert.strictEqual(ex.fixedDose, true, id);
    assert.ok(!prefixRule(id), id);
    assert.ok(ex.progression && ex.progression.sets && ex.progression.reps, id);
  });
  Object.keys(snap.bank).forEach((id) => assert.ok(!id.startsWith('st_')));
});
test('alla övningar i passen finns och passar hemmautrustning (liggande/sittande, aldrig stående)', () => {
  ALL_CHOP_STRENGTH.forEach((id) => stIds(id).forEach((ex) => {
    const e = POTS.EXERCISE_BANK[ex];
    assert.ok(e, ex);
    assert.ok(['liggande', 'sittande'].indexOf(e.posture) !== -1, ex);
  }));
});
test('sittande övningar ligger sist (aldrig stående/sittande mitt i liggande block)', () => {
  ALL_CHOP_STRENGTH.forEach((id) => {
    const postures = stIds(id).map((x) => POTS.EXERCISE_BANK[x].posture).join(',');
    assert.ok(/^(liggande,)+sittande(,sittande)*$/.test(postures), id + ': ' + postures);
  });
});
test('liggande vadersättning ingår endast när sittande är avstängt (både kroppsvikt och redskap)', () => {
  assert.ok(!stIds('chopOrigA').includes('st_p_vadpump'));
  assert.ok(!stIds('chopA').includes('st_eq_vadpress_ligg'));
  const noSeated = { allowedPostures: { liggande: true, sittande: false, 'stående': false } };
  assert.ok(POTS.passIds(POTS.getPassById('chopOrigA'), noSeated).includes('st_p_vadpump'));
  assert.ok(POTS.passIds(POTS.getPassById('chopOrigB'), noSeated).includes('st_p_vadpump'));
  assert.ok(POTS.passIds(POTS.getPassById('chopA'), noSeated).includes('st_eq_vadpress_ligg'));
  assert.ok(POTS.passIds(POTS.getPassById('chopB'), noSeated).includes('st_eq_vadpress_ligg'));
});
test('nivå 4 (Standard): alla fyra CHOP-styrkepass tar 20–33 min', () => {
  ALL_CHOP_STRENGTH.forEach((id) => {
    const m = stMin(id, POTS.DEFAULT_LEVEL);
    assert.ok(m >= 20 && m <= 33, id + ' ' + m.toFixed(1));
  });
});
test('balans, ordning och liggande ersättare (ADaPT Steg 0–2) i CHOP- och stående pass', () => {
  // chopOrigA: pilates före sidolyft (rent rygg → sida → mage → sittande)
  const origA = stIds('chopOrigA');
  assert.ok(origA.indexOf('st_p_pilates') < origA.indexOf('st_p_sidolyft_v'));
  // chopOrigB: hälglidning + skulderdrag, utan marsch
  const origB = stIds('chopOrigB');
  assert.ok(origB.includes('st_p_halglidning'));
  assert.ok(origB.includes('st_p_skulderdrag'));
  assert.ok(!origB.includes('st_p_marsch'));
  // chopA: ingen dubbel quad-volym via benspark, ≤ 31 min på nivå 4
  assert.ok(!stIds('chopA').includes('st_a_benspark_band'));
  assert.ok(stMin('chopA', POTS.DEFAULT_LEVEL) <= 31, 'chopA L4: ' + stMin('chopA', POTS.DEFAULT_LEVEL).toFixed(1));
  // standingOrigB: stående W-drag balanserar armhävning i A
  assert.ok(stIds('standingOrigB').includes('st_sp_skulderdrag'));
  // noSeated (ADaPT Steg 0–2): ersättare infogas i rätt block
  const noSeated = { allowedPostures: { liggande: true, sittande: false, 'stående': false } };
  const oaNS = POTS.passIds(POTS.getPassById('chopOrigA'), noSeated);
  assert.ok(oaNS.indexOf('st_p_knastrack_ligg') > oaNS.indexOf('st_p_knapress'));
  assert.ok(oaNS.indexOf('st_p_vadpump') > oaNS.indexOf('st_p_knastrack_ligg'));
  assert.ok(oaNS.indexOf('st_p_vadpump') < oaNS.indexOf('st_p_sidolyft_v'));
  const obNS = POTS.passIds(POTS.getPassById('chopOrigB'), noSeated);
  assert.ok(obNS.indexOf('st_p_vadpump') > obNS.indexOf('st_p_crunch'));
  assert.ok(obNS.indexOf('st_p_ligg_skulderdrag') > obNS.indexOf('st_p_ryggextension'));
  const aNS = POTS.passIds(POTS.getPassById('chopA'), noSeated);
  assert.ok(aNS.indexOf('st_eq_vadpress_ligg') < aNS.indexOf('st_a_sidolyft_v'));
  const bNS = POTS.passIds(POTS.getPassById('chopB'), noSeated);
  assert.ok(bNS.indexOf('st_eq_band_pull') < bNS.indexOf('st_b_mussla_v'));
  assert.ok(bNS.indexOf('st_eq_vadpress_ligg') < bNS.indexOf('st_b_mussla_v'));
  // Timing-fixar och GIF-filer på disk
  assert.strictEqual(POTS.EXERCISE_BANK.st_a_benspark_band.baseDuration, 5);
  assert.strictEqual(POTS.EXERCISE_BANK.st_p_skulderdrag.baseDuration, 5);
  ['st_p_halglidning', 'st_p_knastrack_ligg', 'st_p_ligg_skulderdrag', 'st_eq_band_pull', 'st_sp_skulderdrag'].forEach((id) => {
    const gif = POTS.EXERCISE_BANK[id].gif;
    assert.ok(gif && fs.existsSync(path.join(root, gif)), 'saknad GIF: ' + id + ' -> ' + gif);
  });
});
test('Stående styrka A/B (två spår): alla övningar finns, stående → liggande ordning, 20–31 min (nivå 4), A→B→A→B', () => {
  const STANDING = ['standingOrigA', 'standingOrigB', 'standingA', 'standingB'];
  STANDING.forEach((id) => {
    const p = POTS.getPassById(id);
    assert.ok(p && p.standingStrength && p.countsAsChopStrength && !p.chopStrength, id);
    const ids = stIds(id);
    ids.forEach((exId) => {
      const ex = POTS.EXERCISE_BANK[exId];
      assert.ok(ex, exId);
      assert.strictEqual(ex.fixedDose, true, exId);
      assert.ok(['stående', 'liggande'].indexOf(ex.posture) !== -1, exId + ': ' + ex.posture);
    });
    const postures = ids.map((x) => POTS.EXERCISE_BANK[x].posture).join(',');
    assert.ok(/^(stående,)+(liggande,)*liggande$/.test(postures), id + ': ' + postures);
    const m = stMin(id, POTS.DEFAULT_LEVEL);
    assert.ok(m >= 20 && m <= 31, id + ' ' + m.toFixed(1));
  });
  assert.strictEqual(POTS.nextStandingStrengthId([], 'protocol'), 'standingOrigA');
  assert.strictEqual(POTS.nextStandingStrengthId([{ name: 'Stående A (Kroppsvikt)' }], 'protocol'), 'standingOrigB');
  assert.strictEqual(POTS.nextStandingStrengthId([{ name: 'Stående B (Kroppsvikt)' }], 'protocol'), 'standingOrigA');
  assert.strictEqual(POTS.nextStandingStrengthId([], 'equipment'), 'standingA');
  assert.strictEqual(POTS.nextStandingStrengthId([{ name: 'Stående A (Redskap)' }], 'equipment'), 'standingB');
  assert.strictEqual(POTS.nextStandingStrengthId([{ name: 'Stående A (Redskap)' }], 'mix'), 'standingB');
  assert.strictEqual(POTS.nextStandingStrengthId([{ name: 'Stående B (Redskap)' }], 'mix'), 'standingOrigA');
});
test('tiden ökar för varje steg över 1–8, och nivå 8 är högst ~48 min', () => {
  ALL_CHOP_STRENGTH.forEach((id) => {
    let prev = 0;
    for (let l = 1; l <= POTS.MAX_LEVEL; l++) {
      const m = stMin(id, l);
      assert.ok(m > prev, id + ' nivå ' + l + ': ' + m.toFixed(1) + ' <= ' + prev.toFixed(1));
      prev = m;
    }
    assert.ok(prev <= 48, id + ' nivå 8: ' + prev.toFixed(1));
  });
});
test('nivå styr set, reps och svårare variant över 1–8', () => {
  const bro = (l) => POTS.resolveExercise(POTS.EXERCISE_BANK.st_a_bro, l);
  assert.strictEqual(bro(1).sets, 2);
  assert.strictEqual(bro(4).sets, 3);
  assert.ok(!/kudde/i.test(bro(4).instruction));
  assert.ok(/kudde/i.test(bro(5).instruction));
  assert.ok(bro(8).baseReps > bro(1).baseReps);
  const plank = (l) => POTS.resolveExercise(POTS.EXERCISE_BANK.st_a_plankan, l);
  assert.strictEqual(plank(8).baseDuration, 60);
  const chest = (l) => POTS.resolveExercise(POTS.EXERCISE_BANK.st_a_brostpress, l);
  assert.strictEqual(chest(8).baseReps, 10);
});
test('nivåmigrering från gamla 1–5 och v2 till v3 (1–8) är förutsägbar och idempotent', () => {
  assert.strictEqual(POTS.migrateLevel(1, undefined), 1);
  assert.strictEqual(POTS.migrateLevel(2, undefined), 2);
  assert.strictEqual(POTS.migrateLevel(3, undefined), 4);
  assert.strictEqual(POTS.migrateLevel(4, undefined), 5);
  assert.strictEqual(POTS.migrateLevel(5, undefined), 7);
  assert.strictEqual(POTS.migrateLevel(5, 2), 4);
  assert.strictEqual(POTS.migrateLevel(1, 2), 1);
  assert.strictEqual(POTS.migrateLevel(7, 3), 7);
  assert.strictEqual(POTS.migrateLevel(99, 3), 8);
  assert.strictEqual(POTS.migrateLevel(0, 3), 1);
});
test('vänster/höger-par delar skipKey och vänster har kort sidbyte', () => {
  const l = POTS.EXERCISE_BANK.st_a_sidolyft_v;
  const r = POTS.EXERCISE_BANK.st_a_sidolyft_h;
  assert.strictEqual(l.skipKey, r.skipKey);
  assert.strictEqual(POTS.loadKeyFor(l), POTS.loadKeyFor(r));
  assert.strictEqual(l.exitRest, 30);
  assert.strictEqual(r.exitRest, undefined);
  assert.ok(/vänstra/.test(l.instruction) && /högra/.test(r.instruction));
});
test('vikt- och Theraband-loggning: mode, format, vänster/höger-delning och historik', () => {
  assert.strictEqual(POTS.loadModeFor(POTS.EXERCISE_BANK.st_a_brostpress), 'weight');
  assert.strictEqual(POTS.loadModeFor(POTS.EXERCISE_BANK.st_b_raka_ben_v), 'weight');
  assert.strictEqual(POTS.loadModeFor(POTS.EXERCISE_BANK.st_b_crunch), 'weight');
  assert.strictEqual(POTS.loadModeFor(POTS.EXERCISE_BANK.st_a_sidolyft_v), 'both');
  assert.strictEqual(POTS.loadModeFor(POTS.EXERCISE_BANK.st_b_hamstringcurl_v), 'both');
  assert.strictEqual(POTS.EXERCISE_BANK.st_b_hamstringcurl_v.loadSideUnit, 'ben');
  assert.strictEqual(POTS.loadModeFor(POTS.EXERCISE_BANK.st_a_benpress_v), 'band');
  assert.strictEqual(POTS.loadModeFor(POTS.EXERCISE_BANK.st_a_plankan), null);
  assert.strictEqual(POTS.loadModeFor(POTS.EXERCISE_BANK.benpress_hsr), 'band');

  let map = {};
  map = POTS.recordLoad(map, 'st_b_raka_ben', { kind: 'weight', kg: 1.5, perSide: true, sideUnit: 'ben' }, '2026-11-20T10:00:00.000Z');
  assert.strictEqual(POTS.formatLoad(map.st_b_raka_ben.latest), '1,5 kg / ben');
  // Uppdatering samma dag ersätter dagens post utan dubblett
  map = POTS.recordLoad(map, 'st_b_raka_ben', { kind: 'weight', kg: 2, perSide: true, sideUnit: 'ben', note: 'ankelvikter' }, '2026-11-20T12:00:00.000Z');
  assert.strictEqual(map.st_b_raka_ben.history.length, 1);
  assert.strictEqual(POTS.formatLoad(map.st_b_raka_ben.latest, { includeNote: true }), '2 kg / ben · ankelvikter');
  // Ny dag lägger till ny post först
  map = POTS.recordLoad(map, 'st_b_raka_ben', { kind: 'weight', kg: 2, perSide: true, sideUnit: 'ben' }, '2026-11-23T10:00:00.000Z');
  assert.strictEqual(map.st_b_raka_ben.history.length, 2);

  // Theraband-färg
  map = POTS.recordLoad(map, 'st_a_benpress', { kind: 'band', band: 'bla', note: 'dubbelt' }, '2026-11-23T10:00:00.000Z');
  assert.strictEqual(POTS.formatLoad(map.st_a_benpress.latest), 'Blått band');
  assert.strictEqual(POTS.formatLoad(map.st_a_benpress.latest, { includeNote: true }), 'Blått band · dubbelt');

  // Ogiltiga värden ignoreras utan att skriva över
  const same = POTS.recordLoad(map, 'st_a_benpress', { kind: 'weight', kg: -5 }, '2026-11-23T11:00:00.000Z');
  assert.strictEqual(same.st_a_benpress.latest.band, 'bla');
});
test('A och B växlar alltid A → B → A → B i alla tre styrkeprofiler (protocol, equipment, mix)', () => {
  // Standard / equipment (bakåtkompatibelt utan mode)
  assert.strictEqual(POTS.nextChopStrengthId([]), 'chopA');
  assert.strictEqual(POTS.nextChopStrengthId(undefined), 'chopA');
  assert.strictEqual(POTS.nextChopStrengthId([{ name: 'CHOP Styrka A' }]), 'chopB');
  assert.strictEqual(POTS.nextChopStrengthId([{ name: 'CHOP Styrka B' }, { name: 'CHOP Styrka A' }]), 'chopA');
  assert.strictEqual(POTS.nextChopStrengthId([{ name: 'Pass 2: Styrka' }, { name: 'CHOP Styrka A' }]), 'chopB');
  // Byter man A mot Original A på en A-dag föreslås ändå B nästa gång
  assert.strictEqual(POTS.nextChopStrengthId([{ name: 'CHOP Original A' }], 'equipment'), 'chopB');

  // Protocol (CHOP Original kroppsvikt)
  assert.strictEqual(POTS.nextChopStrengthId([], 'protocol'), 'chopOrigA');
  assert.strictEqual(POTS.nextChopStrengthId([{ name: 'CHOP Original A' }], 'protocol'), 'chopOrigB');
  assert.strictEqual(POTS.nextChopStrengthId([{ name: 'CHOP Original B' }], 'protocol'), 'chopOrigA');
  assert.strictEqual(POTS.nextChopStrengthId([{ name: 'CHOP Styrka A' }], 'protocol'), 'chopOrigB');

  // Mix: alltid A → B → A → B över alla fyra pass
  assert.strictEqual(POTS.nextChopStrengthId([], 'mix'), 'chopOrigA');
  assert.strictEqual(POTS.nextChopStrengthId([{ name: 'CHOP Original A' }], 'mix'), 'chopOrigB');
  assert.strictEqual(POTS.nextChopStrengthId([{ name: 'CHOP Original B' }], 'mix'), 'chopA');
  assert.strictEqual(POTS.nextChopStrengthId([{ name: 'CHOP Styrka A' }], 'mix'), 'chopB');
  assert.strictEqual(POTS.nextChopStrengthId([{ name: 'CHOP Styrka B' }], 'mix'), 'chopOrigA');

  // Snabbbyte A↔A / B↔B och A↔B
  assert.deepStrictEqual(plain(POTS.altChopStrengthIds('chopOrigA')), { sameSlotId: 'chopA', otherSlotId: 'chopOrigB' });
  assert.deepStrictEqual(plain(POTS.altChopStrengthIds('chopB')), { sameSlotId: 'chopOrigB', otherSlotId: 'chopA' });

  // Filtrering per profil
  assert.deepStrictEqual(plain(POTS.chopStrengthPassesForMode('protocol').map(p => p.id)), ['chopOrigA', 'chopOrigB']);
  assert.deepStrictEqual(plain(POTS.chopStrengthPassesForMode('equipment').map(p => p.id)), ['chopA', 'chopB']);
  assert.deepStrictEqual(plain(POTS.chopStrengthPassesForMode('mix').map(p => p.id)), ['chopOrigA', 'chopOrigB', 'chopA', 'chopB']);
});
test('CHOP-schemat har aldrig styrka två dagar i rad (så A/B alltid hinner vila)', () => {
  const cctx = vm.createContext({});
  cctx.window = cctx;
  vm.runInContext(fs.readFileSync(path.join(root, 'js', 'chop-program.js'), 'utf8'), cctx);
  const days = cctx.CHOP.DAYS;
  for (let i = 1; i < days.length; i++) assert.ok(!(days[i].strength && days[i - 1].strength), 'dag ' + i);
});
test('estimateSeconds speglar motorn för ett äldre pass (Pass C = 5 s mellan övningar)', () => {
  const c = POTS.passIds(POTS.getPassById('passC'), {});
  const s = POTS.estimateSeconds(c, POTS.EXERCISE_BANK, { level: 5, isCoolDown: true });
  assert.ok(s > 180 && s < 600, String(s));
});
test('dagssammanfattning: matchHrLog hittar pulslogg även för äldre poster med avgHr', () => {
  const hrLogs = [
    { id: 'hr-1', date: '2026-11-20T10:30:10.000Z', activity: 'cycling', code: '30 BP', minutes: 50, summary: { avg: 132, max: 149, inZonePct: 84, samples: 120, curve: [[0, 110], [60, 134]] } },
    { id: 'hr-2', date: '2026-11-18T09:00:00.000Z', activity: 'rowing', code: '25 BP', minutes: 45, summary: { avg: 128, max: 144, inZonePct: 78, samples: 90, curve: [[0, 105], [60, 128]] } }
  ];
  // Äldre post utan hrLogId men med avgHr ska ändå matcha hela HR.log-posten samma dag
  const oldEntry = { name: 'CHOP: Cykling', date: '2026-11-20T10:30:12.000Z', activity: 'cycling', minutes: 50, avgHr: 132, maxHr: 149 };
  const matched = POTS.matchHrLog(oldEntry, hrLogs);
  assert.strictEqual(matched.id, 'hr-1');
  assert.strictEqual(matched.summary.inZonePct, 84);
  // Exakt matchning på hrLogId
  assert.strictEqual(POTS.matchHrLog({ name: 'CHOP: Rodd', date: '2026-11-18T09:00:00.000Z', hrLogId: 'hr-2' }, hrLogs).id, 'hr-2');
  // Ingen falsk matchning på styrkepass eller annan dag
  assert.strictEqual(POTS.matchHrLog({ name: 'CHOP Styrka A', date: '2026-11-20T10:30:12.000Z' }, hrLogs), null);
  assert.strictEqual(POTS.matchHrLog({ name: 'CHOP: Cykling', date: '2026-11-21T10:30:12.000Z' }, hrLogs), null);
});
test('dagssammanfattning: entryDurationInfo, loadsForDate och summarizePerformedExercises', () => {
  // Exakt tid föredras framför estimat
  assert.deepStrictEqual(plain(POTS.entryDurationInfo({ name: 'CHOP Styrka A', minutes: 27 }, null, POTS.EXERCISE_BANK)), { minutes: 27, estimated: false });
  // Äldre styrkepass utan minutes beräknas som estimat från performedIds
  const est = POTS.entryDurationInfo({ name: 'CHOP Styrka A', performedIds: POTS.getPassById('chopA').ids, level: 3 }, null, POTS.EXERCISE_BANK);
  assert.strictEqual(est.estimated, true);
  assert.ok(est.minutes >= 25 && est.minutes <= 34, String(est.minutes));
  // Äldre pass utan performedIds faller tillbaka på pass.duration
  assert.deepStrictEqual(plain(POTS.entryDurationInfo({ name: 'Pass 2: Styrka' }, null, POTS.EXERCISE_BANK)), { minutes: 25, estimated: true });

  // loadsForDate returnerar bara loggar från samma datum
  let loads = {};
  loads = POTS.recordLoad(loads, 'st_a_brostpress', { kind: 'weight', kg: 6, perSide: true }, '2026-11-20T11:00:00.000Z');
  loads = POTS.recordLoad(loads, 'st_a_benpress', { kind: 'band', band: 'bla' }, '2026-11-19T11:00:00.000Z');
  const dayLoads = POTS.loadsForDate(loads, '2026-11-20T15:00:00.000Z', POTS.EXERCISE_BANK);
  assert.strictEqual(dayLoads.length, 1);
  assert.strictEqual(dayLoads[0].key, 'st_a_brostpress');

  // summarizePerformedExercises slår ihop vänster/höger-par
  const names = POTS.summarizePerformedExercises(['st_a_bro', 'st_a_benpress_v', 'st_a_benpress_h', 'st_a_plankan'], POTS.EXERCISE_BANK);
  assert.deepStrictEqual(plain(names), ['Höftlyft (brygga) med håll', 'Liggande benpress med band (V+H)', 'Plankan']);
});

test('träningshistorik: slår ihop pass + pulsloggar, klassificerar och bygger svårighetsgrad', () => {
  const workouts = [
    { id: 'w1', name: 'CHOP: Cykling', date: '2026-11-20T10:00:00.000Z', activity: 'cycling', position: 'reclined', kind: 'base', minutes: 45, month: 2, hrLogId: 'hr1' },
    { id: 'w2', name: 'CHOP Styrka A', date: '2026-11-18T17:00:00.000Z', level: 5, levelMax: 8, minutes: 28, performedIds: ['st_a_bro', 'st_a_plankan'] },
    { id: 'w3', name: 'Pass C: Rörlighet', date: '2026-10-15T09:00:00.000Z', minutes: 6 }
  ];
  const hrLogs = [
    { id: 'hr1', date: '2026-11-20T10:00:00.000Z', activity: 'cycling', kind: 'base', label: 'M2 v1 · Cykling', minutes: 45, summary: { avg: 132, max: 148, inZonePct: 86, samples: 100, byZone: { base: { avg: 135, max: 148 } } } },
    { id: 'hr-old', date: '2026-10-05T08:00:00.000Z', activity: 'rowing', kind: 'base', label: 'M1 v3 · Rodd', minutes: 35, summary: { avg: 140, max: 152, inZonePct: 75, samples: 80, byZone: { base: { avg: 142, max: 152 } } } }
  ];
  const sessions = POTS.buildTrainingHistory(workouts, hrLogs, POTS.EXERCISE_BANK, {}, null);
  // 3 workouts + 1 omatchad äldre hrLog (hr1 ska inte dubbleras)
  assert.strictEqual(sessions.length, 4);
  assert.strictEqual(sessions[0].id, 'w1');
  assert.strictEqual(sessions[0].category, 'cardio');
  assert.strictEqual(sessions[0].passType, 'chop_cycling');
  assert.strictEqual(sessions[0].hr.avg, 132);
  assert.deepStrictEqual(plain(sessions[0].difficulty), ['Base Pace', 'Tillbakalutad', 'Månad 2']);

  assert.strictEqual(sessions[1].id, 'w2');
  assert.strictEqual(sessions[1].category, 'strength');
  assert.strictEqual(sessions[1].level, 5);
  assert.strictEqual(sessions[1].hr, null);
  assert.ok(sessions[1].difficulty[0].includes('Nivå 5/8'));

  assert.strictEqual(sessions[2].category, 'rehab');
  assert.strictEqual(sessions[3].source, 'hr_only');
  assert.strictEqual(sessions[3].passType, 'chop_rowing');
});

test('träningshistorik: vecko-/månadsgruppering och trender över tid', () => {
  const workouts = [
    { id: 'a', name: 'CHOP: Cykling', date: '2026-11-20T10:00:00.000Z', activity: 'cycling', kind: 'base', minutes: 45, hrLogId: 'h1' },
    { id: 'b', name: 'CHOP Styrka A', date: '2026-11-18T17:00:00.000Z', level: 5, levelMax: 8, minutes: 30 },
    { id: 'c', name: 'CHOP: Cykling', date: '2026-11-11T10:00:00.000Z', activity: 'cycling', kind: 'base', minutes: 40, hrLogId: 'h2' },
    { id: 'd', name: 'CHOP Styrka B', date: '2026-10-20T17:00:00.000Z', level: 4, levelMax: 8, minutes: 25 }
  ];
  const hrLogs = [
    { id: 'h1', date: '2026-11-20T10:00:00.000Z', activity: 'cycling', kind: 'base', minutes: 45, summary: { avg: 130, max: 145, inZonePct: 90, samples: 100, byZone: { base: { avg: 132, max: 145 } } } },
    { id: 'h2', date: '2026-11-11T10:00:00.000Z', activity: 'cycling', kind: 'base', minutes: 40, summary: { avg: 138, max: 150, inZonePct: 80, samples: 90, byZone: { base: { avg: 140, max: 150 } } } }
  ];
  const sessions = POTS.buildTrainingHistory(workouts, hrLogs, POTS.EXERCISE_BANK, {}, null);

  const weeks = POTS.groupTrainingPeriods(sessions, 'week');
  assert.strictEqual(weeks.length, 3);
  assert.strictEqual(weeks[0].count, 2);
  assert.strictEqual(weeks[0].totalMinutes, 75);
  assert.strictEqual(weeks[0].cardioCount, 1);
  assert.strictEqual(weeks[0].strengthCount, 1);
  assert.strictEqual(weeks[0].days.length, 7);

  const months = POTS.groupTrainingPeriods(sessions, 'month');
  assert.strictEqual(months.length, 2);
  assert.strictEqual(months[0].key, '2026-11');
  assert.strictEqual(months[0].count, 3);
  assert.strictEqual(months[0].totalMinutes, 115);
  assert.strictEqual(months[1].key, '2026-10');

  const minTrend = POTS.buildTrendSeries(sessions, 'week', 'minutes', 6, '2026-11-22T12:00:00.000Z');
  assert.strictEqual(minTrend.length, 6);
  assert.strictEqual(minTrend[minTrend.length - 1].value, 75);

  const baseHrTrend = POTS.buildTrendSeries(sessions, 'week', 'baseHr', 8);
  assert.deepStrictEqual(plain(baseHrTrend.map(p => p.value)), [140, 132]);

  const lvlTrend = POTS.buildTrendSeries(sessions, 'month', 'level', 6);
  assert.deepStrictEqual(plain(lvlTrend.map(p => p.value)), [4, 5]);
});

test('collectPassEquipment samlar unika redskap i ordning och följer nivåupplösning', () => {
  const chopA = POTS.getPassById('chopA');
  const idsA = POTS.passIds(chopA, {});
  const resolved4 = POTS.resolveExercises(POTS.EXERCISE_BANK, idsA, 4);
  const resolved6 = POTS.resolveExercises(POTS.EXERCISE_BANK, idsA, 6);
  assert.deepStrictEqual(
    plain(POTS.collectPassEquipment(idsA, resolved4).map(e => e.name)),
    ['Långt gummiband', 'Hantlar']
  );
  assert.deepStrictEqual(
    plain(POTS.collectPassEquipment(idsA, resolved6).map(e => e.name)),
    ['Kraftigare gummiband', 'Tyngre hantlar', 'Loopband']
  );
  // Inga dubbletter när samma redskap återkommer
  const passLJ = POTS.getPassById('passLJ');
  assert.deepStrictEqual(
    plain(POTS.collectPassEquipment(POTS.passIds(passLJ, {}), POTS.EXERCISE_BANK).map(e => e.name)),
    ['Mjukt block / kudde']
  );
  // Tom lista när inga redskap finns
  assert.deepStrictEqual(plain(POTS.collectPassEquipment(['st_plank'], POTS.EXERCISE_BANK)), []);
});

test('buildTrainingHistory och matchHrLog: överhoppat cardio-pass utan pulsdata stjäl aldrig styrkepassets pulslogg', () => {
  const workouts = [
    { name: 'CHOP: Cykling', date: '2026-11-26T16:01:00.000Z', minutes: 28, activity: 'cycling', kind: 'base' },
    { name: 'CHOP Styrka A', date: '2026-11-26T16:40:00.000Z', minutes: 35, level: 5, hrLogId: 'hr_str_1' }
  ];
  const hrLogs = [
    {
      id: 'hr_str_1',
      date: '2026-11-26T16:40:00.000Z',
      kind: 'strength',
      label: 'CHOP Styrka A',
      minutes: 35,
      summary: { avg: 92, max: 152, min: 71, inZonePct: null, byZone: { strength: { avg: 92, max: 152, inZonePct: null } }, curve: [[0, 92, 'strength', null]] }
    }
  ];
  const sessions = POTS.buildTrainingHistory(workouts, hrLogs, POTS.EXERCISE_BANK, {}, []);
  const cardio = sessions.find(s => s.name === 'CHOP: Cykling');
  const strength = sessions.find(s => s.name === 'CHOP Styrka A');
  assert.strictEqual(cardio.hr, null);
  assert.ok(strength.hr && strength.hr.avg === 92 && strength.hr.max === 152);
  // Även utan hrLogId ska matchHrLog aldrig koppla en strength-logg till ett cardio-pass
  assert.strictEqual(POTS.matchHrLog(workouts[0], hrLogs), null);
});

test('tidsjusteringar (bromstid, aktiv fas, rep-vila): CHOP, äldre pass, gruppering och estimat', () => {
  // Normalisering klämmer värden och ser till att brakeTime < baseDuration
  assert.strictEqual(POTS.normalizeTimingOverride(null), null);
  assert.strictEqual(POTS.normalizeTimingOverride({}), null);
  assert.deepStrictEqual(
    plain(POTS.normalizeTimingOverride({ baseDuration: 6, brakeTime: 10, repPause: -2 })),
    { baseDuration: 6, brakeTime: 5, repPause: 0 }
  );

  // CHOP Styrka A: öka bromstiden på sittande vadpress från 3s till 5s (baseDuration 5 -> 7)
  const overrides = { st_a_vadpress: { baseDuration: 7, brakeTime: 5, repPause: 1 } };
  const resolved = POTS.resolveExercise(POTS.EXERCISE_BANK.st_a_vadpress, 4, overrides);
  assert.strictEqual(resolved.baseDuration, 7);
  assert.strictEqual(resolved.brakeTime, 5);
  assert.strictEqual(resolved.repPause, 1);
  assert.strictEqual(resolved.fixedDuration, true);
  assert.strictEqual(resolved.sets, 3);
  assert.strictEqual(resolved.reps, 10);

  // Estimatet ökar exakt 3 set * 10 reps * +2 s = +60 s på nivå 4
  const chopA = POTS.getPassById('chopA');
  const baseSec = POTS.estimateSeconds(chopA.ids, POTS.EXERCISE_BANK, { level: 4, ...chopA.rest });
  const modSec = POTS.estimateSeconds(chopA.ids, POTS.EXERCISE_BANK, { level: 4, ...chopA.rest, timingOverrides: overrides });
  assert.strictEqual(modSec - baseSec, 60);

  // CHOP Plankan (progression.dur) låter användarens override vinna över nivåns dur
  const plankResolved = POTS.resolveExercise(POTS.EXERCISE_BANK.st_a_plankan, 6, { st_a_plankan: { baseDuration: 25, brakeTime: 0, repPause: 0 } });
  assert.strictEqual(plankResolved.baseDuration, 25);
  assert.strictEqual(plankResolved.sets, 3);

  // Äldre icke-fixedDose-övning (statisk_mage): fixedDuration hindrar nivåskalning av den manuella tiden
  const mageOverridden = POTS.applyTimingOverride(POTS.EXERCISE_BANK.statisk_mage, { baseDuration: 30, brakeTime: 0, repPause: 0 });
  assert.strictEqual(POTS.effDur(mageOverridden, 1, false), 30);
  assert.strictEqual(POTS.effDur(mageOverridden, 8, false), 30);

  // Gruppering: CHOP A slår ihop vänster/höger-par (9 id -> 7 grupper), Pass 3 dedubblerar upprepade varv
  const groupsA = POTS.groupPassExercisesForTiming(chopA, POTS.EXERCISE_BANK, {});
  assert.strictEqual(groupsA.length, 7);
  const benpressGroup = groupsA.find(g => g.key === 'st_a_benpress');
  assert.ok(benpressGroup && benpressGroup.isPair);
  assert.deepStrictEqual(plain(benpressGroup.ids), ['st_a_benpress_v', 'st_a_benpress_h']);

  const pass3 = POTS.getPassById('pass3');
  const groups3 = POTS.groupPassExercisesForTiming(pass3, POTS.EXERCISE_BANK, { cirkelRounds: 5 });
  assert.strictEqual(groups3.length, 9);

  // hasPassTimingOverride upptäcker anpassning per pass
  assert.strictEqual(POTS.hasPassTimingOverride(chopA, POTS.EXERCISE_BANK, { exerciseTimingOverrides: overrides }), true);
  assert.strictEqual(POTS.hasPassTimingOverride(POTS.getPassById('chopB'), POTS.EXERCISE_BANK, { exerciseTimingOverrides: overrides }), false);
  assert.strictEqual(POTS.hasPassTimingOverride(POTS.getPassById('pass2'), POTS.EXERCISE_BANK, { exerciseTimingOverrides: { vadpress: { baseDuration: 8, brakeTime: 6, repPause: 1 } } }), true);
});

test('träningshistorik: ofullständig pulstäckning (<60%) exkluderas från periodsnitt men passet räknas', () => {
  const workouts = [
    { id: 'w1', name: 'CHOP: Cykling', date: '2026-11-20T10:00:00.000Z', activity: 'cycling', kind: 'base', minutes: 30, hrLogId: 'h1' },
    { id: 'w2', name: 'CHOP: Cykling', date: '2026-11-18T10:00:00.000Z', activity: 'cycling', kind: 'base', minutes: 30, hrLogId: 'h2' }
  ];
  const hrLogs = [
    { id: 'h1', date: '2026-11-20T10:00:00.000Z', activity: 'cycling', kind: 'base', minutes: 30, summary: { avg: 158, max: 168, inZonePct: 30, coveragePct: 45, durationSec: 1800, byZone: { base: { avg: 158 } } } },
    { id: 'h2', date: '2026-11-18T10:00:00.000Z', activity: 'cycling', kind: 'base', minutes: 30, summary: { avg: 132, max: 145, inZonePct: 86, coveragePct: 96, durationSec: 1800, byZone: { base: { avg: 134 } } } }
  ];
  const sessions = POTS.buildTrainingHistory(workouts, hrLogs, POTS.EXERCISE_BANK, {}, null);
  assert.strictEqual(sessions[0].hr.durationSec, 1800);
  const weeks = POTS.groupTrainingPeriods(sessions, 'week');
  assert.strictEqual(weeks.length, 1);
  assert.strictEqual(weeks[0].count, 2);
  assert.strictEqual(weeks[0].totalMinutes, 60);
  assert.strictEqual(weeks[0].avgHr, 132);
  assert.strictEqual(weeks[0].basePaceAvgHr, 134);
  assert.strictEqual(weeks[0].avgInZonePct, 86);
});

test('träningshistorik: Fri kondition / Open Cardio och Basbyggare klassas som kondition', () => {
  const workouts = [
    { id: 'o1', name: 'Fri kondition: Cykling', program: 'open', date: '2026-12-23T10:00:00.000Z', activity: 'cycling', kind: 'base', minutes: 20 },
    { id: 'b1', name: 'Basbyggare: Cykling', program: 'base', date: '2026-12-22T10:00:00.000Z', activity: 'cycling', kind: 'base', minutes: 10 }
  ];
  const sessions = POTS.buildTrainingHistory(workouts, [], POTS.EXERCISE_BANK, {}, null);
  assert.strictEqual(sessions.length, 2);
  assert.strictEqual(sessions[0].category, 'cardio');
  assert.strictEqual(sessions[0].passType, 'open_cycling');
  assert.strictEqual(sessions[0].passTypeLabel, 'Fri Cykling');
  assert.strictEqual(sessions[1].category, 'cardio');
  assert.strictEqual(sessions[1].passType, 'base_cycling');
  assert.strictEqual(sessions[1].passTypeLabel, 'Bas Cykling');
});

console.log(`\n${passed} godkända, ${failed} misslyckade`);
process.exit(failed ? 1 : 0);
