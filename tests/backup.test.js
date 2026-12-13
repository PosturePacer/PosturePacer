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
  assert.strictEqual(t.m.hr_log_v1, '[1,2]');
  assert.strictEqual(t.m.hr_last_device_v1, '{"id":"h10","name":"Polar H10"}');
  assert.strictEqual(t.m.pots_theme_v1, 'daylight');
  assert.strictEqual(t.m.pots_ai_privacy_ack_v1, '1');
  assert.strictEqual(t.m.breathing_v1, '{"version":1,"rfResult":{"bpm":5.5},"sessions":[{"id":"bs_1"}]}');
});
test('import avvisar fel fil och skadad data utan att skriva något', () => {
  const t = mem({ pots_v109: 'orört' });
  assert.strictEqual(B.importAll(t, { app: 'annat' }).ok, false);
  assert.strictEqual(B.importAll(t, { app: 'pots-pro-backup', data: { pots_v109: '{trasig', chop_v1: '{}' } }).ok, false);
  assert.strictEqual(B.importAll(t, { app: 'pots-pro-backup', data: { pots_theme_v1: 'neon_invalid' } }).ok, false);
  assert.strictEqual(B.importAll(t, { app: 'pots-pro-backup', data: { pots_ai_privacy_ack_v1: 'yes' } }).ok, false);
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
test('clearAll rensar all lokal appdata inkl. hemlig Gemini-nyckel, meta, demo och dynamiska rutinnycklar', () => {
  const s = mem({ pots_v109: '{}', adapt_v1: '{}', pots_backup_meta: '{}', pots_gemini_key_v1: 'AIza-secret', chop_timer_v1: '{}', pots_demo_seed_v1: '1', 'chop_routine_player_v1:stretch-1': '{"step":2}', other: 'keep' });
  B.clearAll(s);
  assert.strictEqual(B.hasData(s), false);
  assert.strictEqual(s.getItem('pots_gemini_key_v1'), null);
  assert.strictEqual(s.getItem('pots_backup_meta'), null);
  assert.strictEqual(s.getItem('chop_timer_v1'), null);
  assert.strictEqual(s.getItem('pots_demo_seed_v1'), null);
  assert.strictEqual(s.getItem('chop_routine_player_v1:stretch-1'), null);
  assert.strictEqual(s.getItem('other'), 'keep');
});
setTimeout(() => { console.log(`\n${passed} lyckades, ${failed} misslyckades`); process.exit(failed ? 1 : 0); }, 200);
(function () { const B = require('../js/backup.js'); const t = { getItem(){return null;}, setItem(){}, removeItem(){} }; const r = B.importAll(t, { app: 'pots-pro-backup', data: { chop_v1: '{}' } }); require('assert').strictEqual(r.ok, true); require('assert').strictEqual(B.exportAll(t).app, 'posturepacer-backup'); console.log('legacy backup accepted'); })();
