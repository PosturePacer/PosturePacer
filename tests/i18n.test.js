'use strict';

const assert = require('assert');
global.window = global;
const I18N = require('../js/i18n.js');
const POTS = require('../js/pots-registry.js');
require('../js/exercises-legacy.js');
require('../js/exercises-groin.js');
require('../js/exercises-chop-strength.js');
require('../js/passes.js');
const CHOP = require('../js/chop-program.js');
const CP = require('../js/custom-passes.js');
const Backup = require('../js/backup.js');

// Mock localStorage in Node
function makeStorage(initial = {}) {
  const map = Object.assign({}, initial);
  return {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null),
    setItem: (k, v) => { map[k] = String(v); },
    removeItem: (k) => { delete map[k]; },
    _map: map
  };
}

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
  } catch (err) {
    console.error('FAIL:', name);
    throw err;
  }
}

test('defaults to sv in Node without navigator', () => {
  assert.strictEqual(I18N.getLang(), 'sv');
  assert.strictEqual(I18N.isEn(), false);
  assert.strictEqual(I18N.locale(), 'sv-SE');
  assert.strictEqual(I18N.t('Svenska', 'English'), 'Svenska');
});

test('setLang toggles between en and sv', () => {
  I18N.setLang('en');
  assert.strictEqual(I18N.getLang(), 'en');
  assert.strictEqual(I18N.isEn(), true);
  assert.strictEqual(I18N.locale(), 'en-US');
  assert.strictEqual(I18N.t('Svenska', 'English'), 'English');

  I18N.setLang('sv');
  assert.strictEqual(I18N.getLang(), 'sv');
  assert.strictEqual(I18N.isEn(), false);
});

test('txExercise translates CHOP Strength A/B, CHOP Original A/B and GroinPrep without mutating originals', () => {
  I18N.setLang('en');
  const chopPasses = ['chopOrigA', 'chopOrigB', 'chopA', 'chopB'].map(id => POTS.getPassById(id));
  assert.ok(chopPasses.every(Boolean));

  for (const id of chopPasses.flatMap(p => p.ids)) {
    const orig = POTS.EXERCISE_BANK[id];
    const origName = orig.name;
    const origInst = orig.instruction;
    const tx = I18N.txExercise(orig);
    assert.notStrictEqual(tx.name, origName, `Expected English name for ${id}`);
    assert.notStrictEqual(tx.instruction, origInst, `Expected English instruction for ${id}`);
    // Ensure original object was NOT mutated
    assert.strictEqual(orig.name, origName);
    assert.strictEqual(orig.instruction, origInst);
  }

  for (const id of ['gp_slide_v', 'gp_slide_h', 'gp_20', 'gp_40', 'gp_60', 'gp_80']) {
    const orig = POTS.EXERCISE_BANK[id];
    const tx = I18N.txExercise(orig);
    assert.notStrictEqual(tx.name, orig.name, `Expected English name for ${id}`);
  }

  // Legacy pass exercises remain in Swedish
  const leg = POTS.EXERCISE_BANK['benpress'];
  if (leg) {
    assert.strictEqual(I18N.txExercise(leg).name, leg.name);
  }
  I18N.setLang('sv');
});

test('txPass translates core passes and leaves legacy passes intact', () => {
  I18N.setLang('en');
  const a = POTS.getPassById('chopA');
  const txA = I18N.txPass(a);
  assert.strictEqual(txA.name, 'Strength A (Equipment)');
  assert.strictEqual(a.name, 'Styrka A (Redskap)');
  assert.strictEqual(I18N.txPassName('CHOP Styrka A'), 'Strength A (Equipment)');

  const oa = POTS.getPassById('chopOrigA');
  const txOA = I18N.txPass(oa);
  assert.strictEqual(txOA.name, 'Strength A (Bodyweight)');
  assert.strictEqual(txOA.subtitle, 'Bodyweight · Floor & seated');
  assert.strictEqual(POTS.getPassByName('CHOP Original A'), oa);

  const p2 = POTS.getPassById('pass2');
  const txP2 = I18N.txPass(p2);
  assert.strictEqual(txP2.name, p2.name);
  I18N.setLang('sv');
});

test('txStage translates stretches and groin prep stages', () => {
  I18N.setLang('en');
  const ham = I18N.txStage({
    name: 'Gör dig redo: Baksida lår – Vänster',
    instruction: 'sv',
    posture: 'Liggande',
    stretchKey: 'ham',
    side: 'left',
    transition: true
  });
  assert.strictEqual(ham.name, 'Get ready: Hamstrings – Left');
  assert.strictEqual(ham.posture, 'Lying');
  assert.ok(ham.instruction.includes('Hamstrings') || ham.instruction.includes('Lie on your back'));

  const finish = I18N.txStage({ name: 'Avsluta lugnt', instruction: 'sv', posture: 'Liggande' });
  assert.strictEqual(finish.name, 'Finish calmly');
  I18N.setLang('sv');
});

test('CHOP translators produce English month, mode, zone, RPE text, transition guide and day descriptions', () => {
  I18N.setLang('en');
  assert.strictEqual(I18N.txMonthInfo(1, CHOP.MONTH_INFO[1]).title, 'Supine/recumbent start');
  assert.strictEqual(I18N.txModeInfo('1', CHOP.MODE_INFO['1']).label, 'Mode 1');
  assert.strictEqual(I18N.txZoneInfo('warmup', CHOP.ZONES.warmup).name, 'Warm-up');
  assert.strictEqual(I18N.txRpeText(2, 4, 'sv'), 'Very light – light');
  assert.strictEqual(I18N.txDayShort('Sö'), 'Sun');
  assert.strictEqual(I18N.txDescribeDay(CHOP.DAYS[0], 'Vilodag'), 'Rest day');
  assert.strictEqual(I18N.txDescribeDay(CHOP.DAYS[2], 'Styrka'), 'Strength');
  // RPE guide numbers in English must match CHOP.RPE_GUIDE (timer zones)
  const rpeEn = I18N.txRpeGuide(CHOP.RPE_GUIDE);
  assert.strictEqual(rpeEn.length, CHOP.RPE_GUIDE.length);
  CHOP.RPE_GUIDE.forEach((svItem, i) => {
    assert.strictEqual(rpeEn[i].rpe, svItem.rpe, `RPE mismatch at index ${i}`);
  });
  const guideEn = I18N.txTransitionGuide(CHOP.POSTURE_TRANSITION_GUIDE);
  assert.ok(guideEn && guideEn.title && guideEn.title !== CHOP.POSTURE_TRANSITION_GUIDE.title);
  assert.strictEqual(guideEn.options.length, CHOP.POSTURE_TRANSITION_GUIDE.options.length);
  I18N.setLang('sv');
});

test('CustomPasses.getAiPrompt returns English prompt for en and Swedish for sv', () => {
  const svPrompt = CP.getAiPrompt('sv');
  const enPrompt = CP.getAiPrompt('en');
  assert.ok(svPrompt.includes('svenska'));
  assert.ok(enPrompt.includes('English'));
  assert.notStrictEqual(svPrompt, enPrompt);
});

test('POTSBackup includes pots_lang_v1 in KEYS and round-trips it', () => {
  assert.ok(Backup.KEYS.includes('pots_lang_v1'));
  const st1 = makeStorage({ pots_lang_v1: 'en', pots_v109: JSON.stringify({ history: [] }) });
  const exported = Backup.exportAll(st1);
  assert.strictEqual(exported.data.pots_lang_v1, 'en');

  const st2 = makeStorage();
  Backup.importAll(st2, exported);
  assert.strictEqual(st2.getItem('pots_lang_v1'), 'en');
});

test('walking activity and ADaPT pass names translate cleanly to English', () => {
  I18N.setLang('en');
  assert.strictEqual(I18N.txActivity('walking', 'Gång'), 'Walking');
  assert.strictEqual(I18N.txPassName('CHOP: Gång'), 'Cardio: Walking');
  assert.strictEqual(I18N.txPassName('ADaPT: Cykling'), 'ADaPT: Cycling');
  assert.strictEqual(I18N.txPassName('ADaPT: Rodd'), 'ADaPT: Rowing');
  assert.strictEqual(I18N.txPassName('ADaPT: Crosstrainer'), 'ADaPT: Elliptical');
  assert.strictEqual(I18N.txPassName('ADaPT: Gång'), 'ADaPT: Walking');
  assert.strictEqual(I18N.txDifficultyTag('ADaPT Förfas'), 'ADaPT Preconditioning');
  assert.strictEqual(I18N.txDifficultyTag('ADaPT Steg 2'), 'ADaPT Stage 2');
  assert.strictEqual(I18N.txDifficultyTag('Tillbakalutad'), 'Recumbent');
  assert.strictEqual(I18N.txDifficultyTag('Upprätt'), 'Upright');
  assert.strictEqual(I18N.txDifficultyTag('Månad 4'), 'Month 4');
  assert.strictEqual(I18N.txDifficultyTag('Nivå 4/8'), 'Level 4/8');
  assert.strictEqual(I18N.txDifficultyTag('Nivå 2/8 · Lätt'), 'Level 2/8 · Light');
  assert.strictEqual(I18N.txDifficultyTag('Nivå 5/8 · Utmanande'), 'Level 5/8 · Challenging');
  I18N.setLang('sv');
});

test('Base Builder, Open Cardio, classifySession labels, and Yogablock translate cleanly to English', () => {
  I18N.setLang('en');
  assert.strictEqual(I18N.txPassName('Basbyggare: Cykling'), 'Base Builder: Cycling');
  assert.strictEqual(I18N.txPassName('Fri kondition: Gång'), 'Open Cardio: Walking');
  assert.strictEqual(I18N.txPassName('CHOP Cykling'), 'CHOP Cycling');
  assert.strictEqual(I18N.txPassName('ADaPT Rodd'), 'ADaPT Rowing');
  assert.strictEqual(I18N.txPassName('Bas Crosstrainer'), 'Base Elliptical');
  assert.strictEqual(I18N.txPassName('Fri Cykling'), 'Open Cycling');
  assert.strictEqual(I18N.txPassName('Styrka'), 'Strength');
  assert.strictEqual(I18N.txPassName('Övrigt pass'), 'Other workout');
  assert.strictEqual(I18N.txRoutineTitle('Stretch efter Basbyggare: Cykling'), 'Stretch after Base Builder: Cycling');
  assert.strictEqual(I18N.txEquipment('Yogablock'), 'Yoga block');
  assert.strictEqual(I18N.txKind('interval', 'Intervaller'), 'Intervals');
  assert.strictEqual(I18N.txActivity('swimming', 'Simning'), 'Swimming');
  assert.strictEqual(I18N.txActivity('stepper', 'Sittande stepper'), 'Seated stepper');
  assert.strictEqual(I18N.txActivity('jogging', 'Jogg'), 'Jogging');
  assert.strictEqual(I18N.txModeInfo('4', CHOP.MODE_INFO['4']).label, 'Mode 4');
  const expEn = I18N.txExpectationsGuide(CHOP.EXPECTATIONS_GUIDE);
  assert.ok(expEn && expEn.title && expEn.points.length === CHOP.EXPECTATIONS_GUIDE.points.length);
  I18N.setLang('sv');
});

console.log(`i18n.test.js: ${passed} passed`);
