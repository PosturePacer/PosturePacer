// Körs med: node tests/backup.test.js
const assert = require('assert');
const path = require('path');
const B = require(path.join(__dirname, '..', 'js', 'backup.js'));

let passed = 0, failed = 0;
function test(name, fn) {
  Promise.resolve().then(fn).then(() => { passed++; console.log('  ok  ' + name); }, (e) => { failed++; console.log('FAIL  ' + name + '\n      ' + e.message); });
}
const mem = (init) => { const m = Object.assign({}, init); return { m, getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; } }; };

test('export tar bara permanent data, inte pågående pass eller hemlig API-nyckel', () => {
  const s = mem({ pots_v109: '{"a":1}', chop_v1: '{}', adapt_v1: '{"started":true,"stage":2}', breathing_v1: '{"version":1}', hr_last_device_v1: '{"id":"p1","name":"Polar H10"}', pots_gemini_key_v1: 'AIza-secret', chop_timer_v1: '{}', chop_hr_session_v1: '{}', annat: 'x' });
  const e = B.exportAll(s, '2026-01-01T00:00:00Z');
  assert.deepStrictEqual(Object.keys(e.data).sort(), ['adapt_v1', 'breathing_v1', 'chop_v1', 'hr_last_device_v1', 'pots_v109']);
});
test('export -> import till tom lagring ger identisk data', () => {
  const s = mem({
    pots_v109: '{"a":1}',
    adapt_v1: '{"version":1,"started":true,"stage":3,"restingHrByStage":{"3":84}}',
    base_v1: '{"started":true,"idx":5,"useRpe":true}',
    hr_log_v1: '[1,2]',
    hr_last_device_v1: '{"id":"h10","name":"Polar H10"}',
    pots_theme_v1: 'daylight',
    pots_ai_privacy_ack_v1: '1',
    breathing_v1: '{"version":1,"rfResult":{"bpm":5.5},"sessions":[{"id":"bs_1"}]}'
  });
  const t = mem();
  const r = B.importAll(t, JSON.parse(JSON.stringify(B.exportAll(s))));
  assert.ok(r.ok);
  assert.strictEqual(t.m.pots_v109, '{"a":1}');
  assert.strictEqual(t.m.adapt_v1, '{"version":1,"started":true,"stage":3,"restingHrByStage":{"3":84}}');
  assert.strictEqual(t.m.base_v1, '{"started":true,"idx":5,"useRpe":true}');
  assert.strictEqual(t.m.hr_log_v1, '[1,2]');
  assert.strictEqual(t.m.hr_last_device_v1, '{"id":"h10","name":"Polar H10"}');
  assert.strictEqual(t.m.pots_theme_v1, 'daylight');
  assert.strictEqual(t.m.pots_ai_privacy_ack_v1, undefined);
  assert.strictEqual(t.m.breathing_v1, '{"version":1,"rfResult":{"bpm":5.5},"sessions":[{"id":"bs_1"}]}');
});
test('import avvisar fel fil och skadad data utan att skriva något', () => {
  const t = mem({ pots_v109: 'orört' });
  assert.strictEqual(B.importAll(t, { app: 'annat' }).ok, false);
  assert.strictEqual(B.importAll(t, { app: 'pots-pro-backup', data: { pots_v109: '{trasig', chop_v1: '{}' } }).ok, false);
  assert.strictEqual(B.importAll(t, { app: 'pots-pro-backup', data: { pots_theme_v1: 'neon_invalid' } }).ok, false);
  assert.strictEqual(t.m.pots_v109, 'orört'); assert.ok(!('chop_v1' in t.m));
});
test('import ignorerar okända nycklar', () => {
  const t = mem();
  const r = B.importAll(t, { app: 'posturepacer-backup', data: { chop_v1: '{}', evil: '1' } });
  assert.deepStrictEqual(r.restored, ['chop_v1']); assert.ok(!('evil' in t.m));
});
test('påminnelse: aldrig utan data, efter 14 dagar, återställs av backup', () => {
  const s = mem();
  const t0 = new Date('2026-01-01T00:00:00Z').getTime(), day = 86400000;
  B.noteFirstSeen(s, '2026-01-01T00:00:00Z');
  assert.strictEqual(B.needsReminder(s, 14, t0 + 30 * day), false); // ingen data
  s.setItem('pots_v109', '{}'); B.noteFirstSeen(s, '2026-01-01T00:00:00Z');
  assert.strictEqual(B.needsReminder(s, 14, t0 + 13 * day), false);
  assert.strictEqual(B.needsReminder(s, 14, t0 + 14 * day), true);
  B.markBackedUp(s, '2026-01-20T00:00:00Z');
  assert.strictEqual(B.needsReminder(s, 14, new Date('2026-01-25T00:00:00Z').getTime()), false);
});
test('requestPersist utan stöd ger supported:false', async () => {
  const r = await B.requestPersist();
  assert.strictEqual(r.persisted, false);
});
test('clearAll rensar all lokal appdata inkl. hemlig Gemini-nyckel, bike_exp_ack_v1, meta, demo och dynamiska rutinnycklar', () => {
  const s = mem({ pots_v109: '{}', adapt_v1: '{}', pots_backup_meta: '{}', pots_gemini_key_v1: 'AIza-secret', bike_exp_ack_v1: '1', chop_timer_v1: '{}', pots_demo_seed_v1: '1', 'chop_routine_player_v1:stretch-1': '{"step":2}', other: 'keep' });
  B.clearAll(s);
  assert.strictEqual(B.hasData(s), false);
  assert.strictEqual(s.getItem('pots_gemini_key_v1'), null);
  assert.strictEqual(s.getItem('bike_exp_ack_v1'), null);
  assert.strictEqual(s.getItem('pots_backup_meta'), null);
  assert.strictEqual(s.getItem('chop_timer_v1'), null);
  assert.strictEqual(s.getItem('pots_demo_seed_v1'), null);
  assert.strictEqual(s.getItem('chop_routine_player_v1:stretch-1'), null);
  assert.strictEqual(s.getItem('other'), 'keep');
});
test('repo-wide localStorage key audit: alla nycklar täcks av KEYS, meta, EXTRA_CLEAR_KEYS eller rutinprefix', () => {
  const fs = require('fs');
  const rootDir = path.join(__dirname, '..');
  const jsDir = path.join(rootDir, 'js');
  const files = [
    path.join(rootDir, 'index.html'),
    path.join(rootDir, 'scripts', 'demo-seed.js')
  ].concat(
    fs.readdirSync(jsDir)
      .filter((f) => /\.(js|jsx)$/.test(f))
      .map((f) => path.join(jsDir, f))
  );
  const keyRe = /['"`]((?:pots|chop|adapt|base|bike|hr|breathing|routine|timer|demo)_[a-z0-9_]+:?)['"`]/gi;
  const known = new Set(B.KEYS.concat(['pots_backup_meta']).concat(B.EXTRA_CLEAR_KEYS).concat(['chop_routine_player_v1:']));
  const storageContextRe = /localStorage|STORAGE_KEY|PREFS_KEY|ACK_KEY|LAST_DEV_KEY|META_KEY|TIMER_KEY|HR_SESSION_KEY|THEME_KEY|DISMISSED_VCODE_KEY|ROUTINE_PLAYER_KEY|FLAG_KEY|POTS_KEY|HR_KEY|GEMINI_KEY_STORAGE|PRIVATE_STORAGE_KEY|KEY\s*=/;
  const unknown = new Set();
  for (const file of files) {
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      if (!storageContextRe.test(line)) continue;
      let m;
      keyRe.lastIndex = 0;
      while ((m = keyRe.exec(line)) !== null) {
        const k = m[1];
        if (k === 'chop_routine_player_v1') continue;
        if (!known.has(k)) unknown.add(`${path.relative(rootDir, file)}: ${k}`);
      }
    }
  }
  assert.deepStrictEqual(Array.from(unknown), []);
});

test('importAll avvisar felaktiga typer, JSON-primitiver och fel rotcontainer utan att röra lagringen', () => {
  const t = mem({ pots_v109: '{"ok":true}', chop_timer_v1: '{"id":"t1"}' });
  const badCases = [
    { app: 'posturepacer-backup', data: ['not-obj'] },
    { app: 'posturepacer-backup', data: { pots_v109: 123 } },
    { app: 'posturepacer-backup', data: { pots_v109: null } },
    { app: 'posturepacer-backup', data: { pots_v109: {} } },
    { app: 'posturepacer-backup', data: { pots_v109: 'null' } },
    { app: 'posturepacer-backup', data: { pots_v109: '123' } },
    { app: 'posturepacer-backup', data: { pots_v109: '"str"' } },
    { app: 'posturepacer-backup', data: { pots_v109: '[]' } },
    { app: 'posturepacer-backup', data: { chop_v1: '[]' } },
    { app: 'posturepacer-backup', data: { hr_log_v1: '{}' } },
    { app: 'posturepacer-backup', data: { hr_log_v1: 'null' } }
  ];
  for (const payload of badCases) {
    const r = B.importAll(t, payload);
    assert.strictEqual(r.ok, false, `borde avvisa ${JSON.stringify(payload)}`);
  }
  assert.strictEqual(t.m.pots_v109, '{"ok":true}');
  assert.strictEqual(t.m.chop_timer_v1, '{"id":"t1"}');
});

test('import avvisar icke-strängvärden, fel JSON-typ, för stor backup och raderar osäkra nycklar/URL:er', () => {
  const t = mem({ pots_v109: '{"orig":true}' });
  assert.strictEqual(B.importAll(t, { app: 'posturepacer-backup', data: { pots_v109: 123 } }).ok, false);
  assert.strictEqual(B.importAll(t, { app: 'posturepacer-backup', data: { pots_v109: '[1,2]' } }).ok, false);
  assert.strictEqual(B.importAll(t, { app: 'posturepacer-backup', data: { hr_log_v1: '{"not":"array"}' } }).ok, false);
  assert.strictEqual(B.importAll(t, { app: 'posturepacer-backup', data: { chop_v1: '"primitive"' } }).ok, false);
  assert.strictEqual(B.importAll(t, { app: 'posturepacer-backup', data: [] }).ok, false);
  assert.strictEqual(t.m.pots_v109, '{"orig":true}');

  const huge = '{"x":"' + 'a'.repeat(10 * 1024 * 1024 + 5) + '"}';
  assert.strictEqual(B.importAll(t, { app: 'posturepacer-backup', data: { chop_v1: huge } }).ok, false);
  assert.strictEqual(t.m.pots_v109, '{"orig":true}');

  const polluted = '{"__proto__":{"p":1},"constructor":{"c":2},"prototype":{"r":3},"exercises":{"e1":{"gif":"javascript:alert(1)"},"e2":{"gif":"data:image/svg+xml;utf8,<svg onload=alert(1)></svg>"},"e3":{"gif":"assets/ok.gif"}},"settings":{"customPasses":[{"exercises":[{"image":"data:text/html,<script>1</script>"},{"image":"https://example.com/ok.png"}]}]}}';
  const r = B.importAll(t, { app: 'posturepacer-backup', data: { pots_v109: polluted } });
  assert.strictEqual(r.ok, true);
  assert.ok(!t.m.pots_v109.includes('__proto__'));
  assert.ok(!t.m.pots_v109.includes('constructor'));
  assert.ok(!t.m.pots_v109.includes('prototype'));
  const clean = JSON.parse(t.m.pots_v109);
  assert.strictEqual(clean.exercises.e1.gif, '');
  assert.strictEqual(clean.exercises.e2.gif, '');
  assert.strictEqual(clean.exercises.e3.gif, 'assets/ok.gif');
  assert.strictEqual(clean.settings.customPasses[0].exercises[0].image, '');
  assert.strictEqual(clean.settings.customPasses[0].exercises[1].image, 'https://example.com/ok.png');
});

test('importAll rensar gamla permanenta/ephemerala nycklar men behåller språk & tema om backupen saknar dem', () => {
  const t = mem({
    pots_v109: '{"old":1}',
    adapt_v1: '{"old":1}',
    pots_lang_v1: 'en',
    pots_theme_v1: 'daylight',
    chop_timer_v1: '{"id":"t1"}',
    chop_hr_session_v1: '{"idx":1}',
    'chop_routine_player_v1:old-s': '{"index":0}'
  });
  const r = B.importAll(t, { app: 'posturepacer-backup', data: { pots_v109: '{"new":1}' } });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(t.m.pots_v109, '{"new":1}');
  assert.strictEqual(t.m.adapt_v1, undefined);
  assert.strictEqual(t.m.chop_timer_v1, undefined);
  assert.strictEqual(t.m.chop_hr_session_v1, undefined);
  assert.strictEqual(t.m['chop_routine_player_v1:old-s'], undefined);
  assert.strictEqual(t.m.pots_lang_v1, 'en');
  assert.strictEqual(t.m.pots_theme_v1, 'daylight');
});

test('importAll återställer tidigare lagring atomiskt vid QuotaExceededError', () => {
  const orig = { pots_v109: '{"orig":1}', chop_v1: '{"orig":2}', chop_timer_v1: '{"id":"keep"}' };
  const m = Object.assign({}, orig);
  let writes = 0;
  const st = {
    m,
    getItem: (k) => (k in m ? m[k] : null),
    setItem: (k, v) => {
      writes++;
      if (writes === 2) throw new Error('QuotaExceededError');
      m[k] = String(v);
    },
    removeItem: (k) => { delete m[k]; }
  };
  const r = B.importAll(st, { app: 'posturepacer-backup', data: { pots_v109: '{"new":1}', chop_v1: '{"new":2}', adapt_v1: '{"new":3}' } });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(m.pots_v109, '{"orig":1}');
  assert.strictEqual(m.chop_v1, '{"orig":2}');
  assert.strictEqual(m.adapt_v1, undefined);
  assert.strictEqual(m.chop_timer_v1, '{"id":"keep"}');
});

test('exportAll hoppar över korrupta värden så backupfilen alltid är giltig att importera', () => {
  const s = mem({ pots_v109: '{trasig', hr_log_v1: '{}', chop_v1: '{"ok":true}', pots_theme_v1: 'invalid' });
  const exp = B.exportAll(s, '2026-01-01T00:00:00Z');
  assert.deepStrictEqual(Object.keys(exp.data), ['chop_v1']);
  assert.strictEqual(B.importAll(mem(), exp).ok, true);
});

test('hasData ignorerar enbart tema/språk, meta/reminder tål skrivfel och korrupt meta', () => {
  const prefOnly = mem({ pots_lang_v1: 'en', pots_theme_v1: 'midnight' });
  assert.strictEqual(B.hasData(prefOnly), false);
  assert.strictEqual(B.needsReminder(prefOnly, 0), false);

  const badMeta = mem({ pots_v109: '{}', pots_backup_meta: 'null' });
  assert.strictEqual(B.daysSinceBackup(badMeta), null);
  badMeta.setItem('pots_backup_meta', '[]');
  assert.strictEqual(B.daysSinceBackup(badMeta), null);
  badMeta.setItem('pots_backup_meta', '{bad');
  assert.strictEqual(B.daysSinceBackup(badMeta), null);
  badMeta.setItem('pots_backup_meta', JSON.stringify({ lastBackupAt: 'not-a-date' }));
  assert.strictEqual(B.daysSinceBackup(badMeta), null);

  const throwing = {
    getItem: (k) => (k === 'pots_v109' ? '{}' : null),
    setItem: () => { throw new Error('QuotaExceededError'); },
    removeItem: () => {}
  };
  B.noteFirstSeen(throwing, '2026-01-01T00:00:00Z');
  B.markBackedUp(throwing, '2026-01-01T00:00:00Z');
});

test('restoreFromNativeIfEmpty ignorerar korrupt snapshot-data och synkar tema till native', () => {
  const savedTheme = [];
  const prevNative = globalThis.AndroidStorage;
  globalThis.AndroidStorage = {
    loadSnapshot: () => JSON.stringify({
      pots_v109: '{"ok":true}',
      hr_log_v1: '{}',
      pots_theme_v1: 'daylight',
      pots_backup_meta: '[]'
    }),
    setTheme: (t) => savedTheme.push(t)
  };
  try {
    const st = mem({ pots_lang_v1: 'en' });
    const restored = B.restoreFromNativeIfEmpty(st);
    assert.strictEqual(restored, true);
    assert.strictEqual(st.m.pots_v109, '{"ok":true}');
    assert.strictEqual(st.m.hr_log_v1, undefined);
    assert.strictEqual(st.m.pots_backup_meta, undefined);
    assert.strictEqual(st.m.pots_theme_v1, 'daylight');
    assert.strictEqual(st.m.pots_lang_v1, 'en');
    assert.deepStrictEqual(savedTheme, ['daylight']);
  } finally {
    if (prevNative === undefined) delete globalThis.AndroidStorage;
    else globalThis.AndroidStorage = prevNative;
  }
});

test('pruneRoutineSnapshots rensar övergivna rutinnycklar men behåller aktiva id', () => {
  const st = mem({
    'chop_routine_player_v1:keep-1': '{"index":1}',
    'chop_routine_player_v1:old-1': '{"index":0}',
    'chop_routine_player_v1:old-2': '{"index":2}',
    pots_v109: '{}'
  });
  const pruned = B.pruneRoutineSnapshots(st, ['keep-1']);
  assert.strictEqual(pruned, 2);
  assert.strictEqual(st.getItem('chop_routine_player_v1:keep-1'), '{"index":1}');
  assert.strictEqual(st.getItem('chop_routine_player_v1:old-1'), null);
  assert.strictEqual(st.getItem('chop_routine_player_v1:old-2'), null);
  assert.strictEqual(st.getItem('pots_v109'), '{}');
});
setTimeout(() => { console.log(`\n${passed} lyckades, ${failed} misslyckades`); process.exit(failed ? 1 : 0); }, 200);
(function () { const B = require('../js/backup.js'); const t = { getItem(){return null;}, setItem(){}, removeItem(){} }; const r = B.importAll(t, { app: 'pots-pro-backup', data: { chop_v1: '{}' } }); require('assert').strictEqual(r.ok, true); require('assert').strictEqual(B.exportAll(t).app, 'posturepacer-backup'); console.log('legacy backup accepted'); })();
