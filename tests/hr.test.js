// Körs med: node tests/hr.test.js
// Testar pulsbandsparser, anslutningslogik (mockad Bluetooth), analys och logg.
const assert = require('assert');
const path = require('path');

const root = path.join(__dirname, '..', 'js');
const HR = require(path.join(root, 'hr-bluetooth.js'));
require(path.join(root, 'hr-analysis.js'));
require(path.join(root, 'hr-log.js'));

let passed = 0;
let failed = 0;
function test(name, fn) {
  Promise.resolve().then(fn).then(
    () => { passed++; console.log('  ok  ' + name); },
    (e) => { failed++; console.log('FAIL  ' + name + '\n      ' + e.message); }
  );
}
const dv = (...bytes) => new DataView(new Uint8Array(bytes).buffer);

console.log('Parser');
test('8-bitars puls utan RR', () => {
  const p = HR.parseHeartRate(dv(0x00, 72));
  assert.strictEqual(p.bpm, 72); assert.deepStrictEqual(p.rr, []); assert.strictEqual(p.contact, null);
});
test('16-bitars puls', () => assert.strictEqual(HR.parseHeartRate(dv(0x01, 0x2c, 0x01)).bpm, 300));
test('RR-intervall omräknas från 1/1024 s till ms', () => {
  const p = HR.parseHeartRate(dv(0x10, 60, 0x00, 0x04, 0x00, 0x02)); // 1024 och 512
  assert.deepStrictEqual(p.rr, [1000, 500]);
});
test('Polar H10-format (flaggor 0x16: kontakt + RR)', () => {
  const p = HR.parseHeartRate(dv(0x16, 80, 0x20, 0x04));
  assert.strictEqual(p.bpm, 80); assert.strictEqual(p.contact, true); assert.strictEqual(p.rr.length, 1);
});
test('energi hoppas över innan RR', () => {
  const p = HR.parseHeartRate(dv(0x18, 90, 0x05, 0x00, 0x00, 0x04));
  assert.strictEqual(p.bpm, 90); assert.deepStrictEqual(p.rr, [1000]);
});
test('kontakt förlorad', () => assert.strictEqual(HR.parseHeartRate(dv(0x04, 0)).contact, false));
test('avklippt DataView hanteras säkert utan krasch', () => {
  assert.strictEqual(HR.parseHeartRate(dv()).bpm, 0);
  assert.strictEqual(HR.parseHeartRate(dv(0x00)).bpm, 0);
  const p16 = HR.parseHeartRate(dv(0x05, 0x2c)); // 16-bit + kontaktstöd men saknar 3:e byte
  assert.strictEqual(p16.bpm, 0);
  assert.strictEqual(p16.contact, false);
});

function mockBluetooth() {
  const listeners = {};
  const chr = {
    addEventListener: (n, f) => { listeners[n] = f; }, removeEventListener: () => { delete listeners.characteristicvaluechanged; },
    startNotifications: async () => {}
  };
  const devL = {};
  let disconnectRemoved = 0;
  const device = {
    name: 'Polar H10 1234',
    addEventListener: (n, f) => { devL[n] = f; },
    removeEventListener: (n, f) => {
      if (devL[n] === f) {
        delete devL[n];
        if (n === 'gattserverdisconnected') disconnectRemoved++;
      }
    },
    gatt: {
      connected: false, connects: 0, failNext: 0,
      connect: async function () {
        if (this.failNext > 0) { this.failNext--; throw new Error('weak'); }
        this.connects++; this.connected = true;
        return {
          getPrimaryService: async (s) => {
            if (s === 'battery_service') return { getCharacteristic: async () => ({ readValue: async () => dv(87) }) };
            return { getCharacteristic: async () => chr };
          }
        };
      },
      disconnect() { this.connected = false; }
    }
  };
  let asked = 0, reject = null;
  return {
    device, push: (...b) => listeners.characteristicvaluechanged({ target: { value: dv(...b) } }),
    drop: () => { device.gatt.connected = false; if (devL.gattserverdisconnected) devL.gattserverdisconnected({ target: device }); },
    get asked() { return asked; },
    get disconnectRemoved() { return disconnectRemoved; },
    rejectWith(e) { reject = e; },
    requestDevice: async () => { asked++; if (reject) throw reject; return device; }
  };
}

console.log('Monitor');
test('ansluter, tar emot puls och batteri', async () => {
  const bt = mockBluetooth();
  const m = HR.createMonitor({ bluetooth: bt });
  assert.ok(await m.connect());
  bt.push(0x10, 123, 0, 4);
  const s = m.getState();
  assert.strictEqual(s.status, 'connected'); assert.strictEqual(s.bpm, 123); assert.strictEqual(s.battery, 87);
  assert.strictEqual(s.deviceName, 'Polar H10 1234');
});
test('bpm 0 ignoreras', async () => {
  const bt = mockBluetooth(); const m = HR.createMonitor({ bluetooth: bt });
  await m.connect(); bt.push(0x00, 100); bt.push(0x00, 0);
  assert.strictEqual(m.getState().bpm, 100);
});
test('återansluter automatiskt utan ny väljare', async () => {
  const bt = mockBluetooth();
  const m = HR.createMonitor({ bluetooth: bt, wait: async () => {} });
  await m.connect();
  bt.device.gatt.failNext = 2; // två misslyckade försök, tredje lyckas
  bt.drop();
  assert.strictEqual(m.getState().status, 'reconnecting');
  await new Promise((r) => setTimeout(r, 20));
  assert.strictEqual(m.getState().status, 'connected'); assert.strictEqual(bt.asked, 1);
});
test('ger upp efter maxRetries', async () => {
  const bt = mockBluetooth();
  const m = HR.createMonitor({ bluetooth: bt, wait: async () => {}, maxRetries: 2 });
  await m.connect(); bt.device.gatt.failNext = 99; bt.drop();
  await new Promise((r) => setTimeout(r, 20));
  assert.strictEqual(m.getState().status, 'error');
});
test('manuell frånkoppling återansluter inte', async () => {
  const bt = mockBluetooth(); const m = HR.createMonitor({ bluetooth: bt, wait: async () => {} });
  await m.connect(); m.disconnect(); bt.drop();
  await new Promise((r) => setTimeout(r, 10));
  assert.strictEqual(m.getState().status, 'idle');
});
test('avbruten väljare ger idle utan fel', async () => {
  const bt = mockBluetooth(); bt.rejectWith(Object.assign(new Error('x'), { name: 'NotFoundError' }));
  const m = HR.createMonitor({ bluetooth: bt });
  assert.strictEqual(await m.connect(), false);
  assert.strictEqual(m.getState().status, 'idle'); assert.strictEqual(m.getState().error, null);
});
test('utan Web Bluetooth: unsupported', async () => {
  const m = HR.createMonitor({ bluetooth: null });
  // Node saknar navigator.bluetooth
  assert.strictEqual(m.getState().status, 'unsupported'); assert.strictEqual(await m.connect(), false);
});
test('autoConnect återansluter tyst via getDevices utan väljare', async () => {
  const bt = mockBluetooth();
  bt.getDevices = async () => [bt.device];
  const m = HR.createMonitor({ bluetooth: bt });
  assert.strictEqual(await m.autoConnect(), true);
  assert.strictEqual(bt.asked, 0);
  assert.strictEqual(m.getState().status, 'connected');
  assert.strictEqual(m.getState().deviceName, 'Polar H10 1234');
  m.disconnect();
  assert.strictEqual(await m.autoConnect(), false, 'återansluter inte efter manuell frånkoppling');
});
test('autoConnect stannar tyst i idle utan fel om ingen enhet svarar', async () => {
  const bt = mockBluetooth();
  bt.device.gatt.failNext = 5;
  bt.getDevices = async () => [bt.device];
  const m = HR.createMonitor({ bluetooth: bt });
  assert.strictEqual(await m.autoConnect(), false);
  assert.strictEqual(m.getState().status, 'idle');
  assert.strictEqual(m.getState().error, null);
});
test('disconnect under pågående connect lämnar monitorn i idle', async () => {
  const bt = mockBluetooth();
  let resolveReq;
  bt.requestDevice = () => new Promise((res) => { resolveReq = res; });
  const m = HR.createMonitor({ bluetooth: bt });
  const p = m.connect();
  m.disconnect();
  resolveReq(bt.device);
  assert.strictEqual(await p, false);
  assert.strictEqual(m.getState().status, 'idle');
});
test('forget tar bort gattserverdisconnected-lyssnaren från gammal enhet', async () => {
  const bt = mockBluetooth();
  const m = HR.createMonitor({ bluetooth: bt });
  await m.connect();
  m.forget();
  assert.strictEqual(bt.disconnectRemoved, 1);
  bt.drop();
  assert.strictEqual(m.getState().status, 'idle');
  assert.strictEqual(m.getState().deviceName, null);
});
test('nativ BLE ignorerar gamla paket och reconnecting efter manuell disconnect', () => {
  const hadWindow = Object.prototype.hasOwnProperty.call(globalThis, 'window');
  const prevWindow = globalThis.window;
  const fakeWindow = {
    AndroidBle: {
      connectHeartRate: () => {},
      disconnectHeartRate: () => {}
    }
  };
  globalThis.window = fakeWindow;
  try {
    const m = HR.createMonitor({ bluetooth: null });
    fakeWindow.__onNativeBle({ status: 'connected', deviceName: 'Polar H10' });
    assert.strictEqual(m.getState().status, 'connected');
    m.disconnect();
    assert.strictEqual(m.getState().status, 'idle');
    fakeWindow.__onNativeBle({ packet: Buffer.from([0x00, 88]).toString('base64') });
    fakeWindow.__onNativeBle({ status: 'reconnecting' });
    fakeWindow.__onNativeBle({ status: 'connected', deviceName: 'Polar H10' });
    assert.strictEqual(m.getState().status, 'idle');
    assert.strictEqual(m.getState().bpm, null);
  } finally {
    if (hadWindow) globalThis.window = prevWindow;
    else delete globalThis.window;
  }
});

console.log('Analys');
test('zonstatus', () => {
  const t = { low: 125, high: 145 };
  assert.strictEqual(HR.zoneStatus(130, 'base', t), 'in');
  assert.strictEqual(HR.zoneStatus(150, 'base', t), 'above');
  assert.strictEqual(HR.zoneStatus(110, 'base', t), 'below');
  assert.strictEqual(HR.zoneStatus(110, 'warmup', { low: null, high: 125 }), null);
  assert.strictEqual(HR.zoneStatus(150, 'cooldown', { low: null, high: 125 }, null, { unjudged: HR.CHOP_UNJUDGED }), null);
  assert.strictEqual(HR.zoneStatus(150, 'active_rest', { low: null, high: 125 }, null, { unjudged: HR.CHOP_UNJUDGED }), null);
  assert.strictEqual(HR.zoneStatus(130, 'recovery', { low: null, high: 125 }), 'above');
  assert.strictEqual(HR.zoneStatus(null, 'base', t), null);
});
test('hrRecovery beräknar pulsfall efter 1 och 2 min i nedvarvning', () => {
  const rec = HR.createRecorder();
  rec.add(595, 162, { zone: 'mss', status: 'in' });
  rec.add(600, 158, { zone: 'cooldown', status: null });
  rec.add(660, 138, { zone: 'cooldown', status: null });
  rec.add(720, 122, { zone: 'cooldown', status: null });
  const res = rec.result(780);
  assert.deepStrictEqual(res.hrRecovery, { startBpm: 162, drop1Min: 24, drop2Min: 40 });
});
test('varning kräver fördröjning och respekterar graceperiod', () => {
  const a = HR.createAlertTracker({ delaySec: 15, repeatSec: 30, graceSec: 30 });
  let t = 0; const at = (s) => a.update(t = s * 1000, 'above', 'seg1');
  assert.strictEqual(at(0), null);
  assert.strictEqual(at(20), null); // fortfarande grace
  assert.strictEqual(at(40), null); // utanför sedan nu
  assert.strictEqual(at(56), 'above');
  assert.strictEqual(at(60), null); // repeat-spärr
  assert.strictEqual(at(90), 'above');
});
test('varning nollställs när pulsen är inom zonen eller segmentet byts', () => {
  const a = HR.createAlertTracker({ delaySec: 10, repeatSec: 30, graceSec: 0 });
  a.update(0, 'above', 's1'); a.update(5000, 'in', 's1');
  assert.strictEqual(a.update(12000, 'above', 's1'), null);
  assert.strictEqual(a.update(23000, 'above', 's1'), 'above');
  assert.strictEqual(a.update(24000, 'above', 's2'), null);
});
test('zonljud kräver bekräftad ingång och tystar korta zonavvikelser', () => {
  const a = HR.createZoneCueTracker({ enterDelaySec: 2, leaveDelaySec: 8, marginBpm: 3 });
  const target = { low: 125, high: 145 };
  assert.strictEqual(a.update(0, 120, 'base', target), null);
  assert.strictEqual(a.update(10000, 123, 'base', target), null, 'aldrig nådd zon ger inget ljud');
  assert.strictEqual(a.update(11000, 130, 'base', target), null);
  assert.strictEqual(a.update(13000, 130, 'base', target), 'entered');
  assert.strictEqual(a.update(14000, 123, 'base', target), null);
  assert.strictEqual(a.update(30000, 123, 'base', target), null, 'hysteresen avbryter utgången');
  assert.strictEqual(a.update(31000, 122, 'base', target), null);
  assert.strictEqual(a.update(39000, 122, 'base', target), 'below');
});
test('zonljud skiljer på över och under, återarmas vid ny ingång och nollställs per segment', () => {
  const a = HR.createZoneCueTracker({ enterDelaySec: 1, leaveDelaySec: 3, marginBpm: 3 });
  const target = { low: 125, high: 145 };
  assert.strictEqual(a.update(0, 130, 's1', target), null);
  assert.strictEqual(a.update(1000, 130, 's1', target), 'entered');
  assert.strictEqual(a.update(2000, 122, 's1', target), null);
  assert.strictEqual(a.update(5000, 122, 's1', target), 'below');
  assert.strictEqual(a.update(6000, 130, 's1', target), null);
  assert.strictEqual(a.update(7000, 130, 's1', target), 'entered');
  assert.strictEqual(a.update(8000, 148, 's1', target), null);
  assert.strictEqual(a.update(11000, 148, 's1', target), 'above');
  assert.strictEqual(a.update(12000, 130, 's2', target), null, 'nytt segment kräver ny ingång');
  assert.strictEqual(a.update(13000, 148, 's2', target), null, 'nytt segment är inte armerat');
});
test('zonstatus med mjuk ADaPT-tolerans (-4 / +2 bpm) ger near', () => {
  const t = { low: 94, high: 99 };
  const tol = HR.ADAPT_ZONE_TOLERANCE;
  assert.deepStrictEqual(tol, { low: 4, high: 2 });
  assert.strictEqual(HR.zoneStatus(94, 'base', t, tol), 'in');
  assert.strictEqual(HR.zoneStatus(99, 'base', t, tol), 'in');
  assert.strictEqual(HR.zoneStatus(92, 'base', t, tol), 'near');
  assert.strictEqual(HR.zoneStatus(90, 'base', t, tol), 'near');
  assert.strictEqual(HR.zoneStatus(89, 'base', t, tol), 'below');
  assert.strictEqual(HR.zoneStatus(100, 'base', t, tol), 'near');
  assert.strictEqual(HR.zoneStatus(101, 'base', t, tol), 'near');
  assert.strictEqual(HR.zoneStatus(102, 'base', t, tol), 'above');
  assert.strictEqual(HR.zoneStatus(96, 'cooldown', { low: null, high: 94 }, tol), 'near');
  assert.strictEqual(HR.zoneStatus(97, 'cooldown', { low: null, high: 94 }, tol), 'above');
});
test('createHrSmoother beräknar glidande snitt, deduperar och rensar gamla prover', () => {
  const sm = HR.createHrSmoother({ windowSec: 8 });
  assert.strictEqual(sm.value(1000), null);
  assert.strictEqual(sm.push(1000, 90), 90);
  assert.strictEqual(sm.push(1000, 110), 90, 'samma tidsstämpel ignoreras');
  assert.strictEqual(sm.push(3000, 96), 93);
  assert.strictEqual(sm.push(5000, 99), 95);
  // Vid 10000 ms faller provet vid 1000 ms (90) ur 8 s-fönstret → snitt av 96, 99, 99 = 98
  assert.strictEqual(sm.push(10000, 99), 98);
  assert.strictEqual(sm.value(25000), null, 'alla prover utanför fönstret rensas');
  sm.push(26000, 94);
  const st1 = sm.stats();
  assert.strictEqual(st1.count, 1);
  assert.strictEqual(st1.mean, 94);
  assert.strictEqual(st1.sd, 0);
  sm.push(27000, 98);
  const st2 = sm.stats();
  assert.strictEqual(st2.count, 2);
  assert.strictEqual(st2.mean, 96);
  assert.strictEqual(st2.sd, 2);
  sm.reset();
  assert.strictEqual(sm.value(26500), null);
  assert.deepStrictEqual(sm.stats(), { mean: null, sd: null, count: 0 });
});
test('zonljud stödjer asymmetrisk marginal (marginLowBpm / marginHighBpm)', () => {
  const a = HR.createZoneCueTracker({ enterDelaySec: 1, leaveDelaySec: 2, marginLowBpm: 5, marginHighBpm: 3 });
  const target = { low: 94, high: 99 };
  a.update(0, 96, 's1', target);
  assert.strictEqual(a.update(1000, 96, 's1', target), 'entered');
  assert.strictEqual(a.update(2000, 90, 's1', target), null);
  assert.strictEqual(a.update(5000, 90, 's1', target), null, '90 ligger inom låg marginal (94-5=89)');
  assert.strictEqual(a.update(6000, 89, 's1', target), null);
  assert.strictEqual(a.update(8000, 89, 's1', target), 'below');
  a.update(9000, 96, 's1', target);
  assert.strictEqual(a.update(10000, 96, 's1', target), 'entered');
  assert.strictEqual(a.update(11000, 101, 's1', target), null);
  assert.strictEqual(a.update(14000, 101, 's1', target), null, '101 ligger inom hög marginal (99+3=102)');
  assert.strictEqual(a.update(15000, 102, 's1', target), null);
  assert.strictEqual(a.update(17000, 102, 's1', target), 'above');
});
test('inspelning räknar near som inom mål i inZonePct', () => {
  const r = HR.createRecorder();
  r.add(0, 95, { zone: 'base', status: 'in' });
  r.add(5, 92, { zone: 'base', status: 'near' });
  r.add(10, 88, { zone: 'base', status: 'below' });
  r.add(15, 100, { zone: 'base', status: 'near' });
  const res = r.result(20);
  assert.strictEqual(res.inZonePct, 75);
  assert.strictEqual(res.byZone.base.inZonePct, 75);
});
test('inspelning: hinkar, snitt, max, tid i zon, per zon, täckning', () => {
  const r = HR.createRecorder();
  for (let s = 0; s < 20; s += 1) r.add(s, 100 + s, { zone: 'warmup', status: null });
  for (let s = 20; s < 40; s += 1) r.add(s, s < 30 ? 130 : 150, { zone: 'base', status: s < 30 ? 'in' : 'above' });
  r.add(41, 5, { zone: 'base' }); // ogiltigt ignoreras
  const x = r.result(60);
  assert.strictEqual(x.samples, 8);
  assert.strictEqual(x.max, 150); assert.strictEqual(x.min, 100);
  assert.strictEqual(x.inZonePct, 50);
  assert.strictEqual(x.byZone.base.inZonePct, 50); assert.strictEqual(x.byZone.warmup.inZonePct, null);
  assert.strictEqual(x.coveragePct, 67);
  assert.strictEqual(x.curve[0][0], 0);
});
test('inspelning kan serialiseras och återupptas', () => {
  const r = HR.createRecorder(); r.add(0, 100, { zone: 'base', status: 'in' });
  const r2 = HR.createRecorder(JSON.parse(JSON.stringify(r.serialize())));
  r2.add(10, 120, { zone: 'base', status: 'in' });
  assert.strictEqual(r2.result(20).samples, 2);
});
test('vanliga pulszoner (Z1-Z5) beräknas från maxpuls och fördelar kurvan korrekt', () => {
  assert.deepStrictEqual(HR.resolveMaxHr({ maxHr: 185 }, { rpHigh: 195 }), { maxHr: 185, source: 'custom' });
  assert.deepStrictEqual(HR.resolveMaxHr({ maxHr: null }, { rpHigh: 185 }), { maxHr: 200, source: 'estimated' });
  assert.deepStrictEqual(HR.resolveMaxHr({}, null), { maxHr: 190, source: 'default' });
  assert.strictEqual(HR.classifyStandardZone(90, 200).key, 'z0');
  assert.strictEqual(HR.classifyStandardZone(110, 200).key, 'z1');
  assert.strictEqual(HR.classifyStandardZone(130, 200).key, 'z2');
  assert.strictEqual(HR.classifyStandardZone(150, 200).key, 'z3');
  assert.strictEqual(HR.classifyStandardZone(170, 200).key, 'z4');
  assert.strictEqual(HR.classifyStandardZone(185, 200).key, 'z5');
  const bd = HR.standardZoneBreakdown([[0, 92], [5, 110], [10, 130], [15, 152]], 200);
  assert.strictEqual(bd.totalSeconds, 20);
  assert.strictEqual(bd.zones.find(z => z.key === 'z0').pct, 25);
  assert.strictEqual(bd.zones.find(z => z.key === 'z1').pct, 25);
  assert.strictEqual(bd.zones.find(z => z.key === 'z2').pct, 25);
  assert.strictEqual(bd.zones.find(z => z.key === 'z3').pct, 25);
  assert.strictEqual(bd.zones.find(z => z.key === 'z4').pct, 0);
});
test('inspelning sparar övnings- och setetiketter kompakt via labels-tabell', () => {
  const r = HR.createRecorder();
  r.add(0, 95, { zone: 'strength', status: null, label: 'Höftlyft · Set 1/3' });
  r.add(5, 102, { zone: 'strength', status: null, label: 'Höftlyft · Set 1/3' });
  r.add(10, 118, { zone: 'strength', status: null, label: 'Höftlyft · Set 2/3' });
  const r2 = HR.createRecorder(JSON.parse(JSON.stringify(r.serialize())));
  const res = r2.result(15);
  assert.deepStrictEqual(res.labels, ['Höftlyft · Set 1/3', 'Höftlyft · Set 2/3']);
  assert.strictEqual(res.curve[0][4], 0);
  assert.strictEqual(res.curve[1][4], 0);
  assert.strictEqual(res.curve[2][4], 1);
});

console.log('Logg');
function memStore() { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = v; } }; }
const L = HR.log;
const summ = (avg, max, inZ) => ({ avg, max, min: 90, inZonePct: inZ, coveragePct: 100, byZone: { base: { avg, max, inZonePct: inZ } }, curve: [[0, avg, 'base', 'in']] });
test('spara, lista och ta bort', () => {
  const s = memStore();
  const e = L.save(s, { code: 'M1|X', kind: 'base', label: 'Dag 1', minutes: 30 }, summ(130, 140, 90), '2026-01-01T10:00:00Z');
  assert.strictEqual(L.list(s).length, 1);
  L.remove(s, e.id); assert.strictEqual(L.list(s).length, 0);
});
test('begränsas till max antal pass och komprimerar äldre kurvor', () => {
  const s = memStore();
  const seed = Array.from({ length: L.MAX_ENTRIES - 5 }, (_, i) => ({
    id: `seed-${i}`,
    date: new Date(2026, 0, L.MAX_ENTRIES - i).toISOString(),
    code: 'c',
    summary: summ(100, 120, 50)
  }));
  s.setItem(L.KEY, JSON.stringify(seed));
  for (let i = 0; i < 10; i++) L.save(s, { code: 'c' }, summ(100, 120, 50), new Date(2027, 0, 1 + i).toISOString());
  const all = L.list(s);
  assert.strictEqual(all.length, L.MAX_ENTRIES);
  assert.ok(Array.isArray(all[0].summary.curve) && all[0].summary.curve.length === 1);
  assert.ok(Array.isArray(all[L.MAX_CURVES - 1].summary.curve));
  assert.strictEqual(all[L.MAX_CURVES].summary.curve, undefined);
  assert.strictEqual(all[L.MAX_CURVES].summary.avg, 100);
  assert.strictEqual(all[L.MAX_CURVES].summary.byZone.base.avg, 100);
});
test('rensar äldre kurvor före hela pass vid fullt lager', () => {
  const m = {};
  const bigCurve = Array.from({ length: 120 }, (_, i) => [i * 5, 130, 'base', 'in']);
  const s = {
    getItem: (k) => (k in m ? m[k] : null),
    setItem: (k, v) => { if (v.length > 4000) throw new Error('QuotaExceededError'); m[k] = v; }
  };
  L.save(s, { code: 'A' }, { ...summ(130, 145, 80), curve: bigCurve }, '2026-01-01T10:00:00Z');
  L.save(s, { code: 'B' }, { ...summ(128, 140, 85), curve: bigCurve }, '2026-01-02T10:00:00Z');
  const all = L.list(s);
  assert.strictEqual(all.length, 2);
  assert.ok(Array.isArray(all[0].summary.curve));
  assert.strictEqual(all[1].summary.curve, undefined);
  assert.strictEqual(all[1].summary.avg, 130);
});
test('jämförelse föredrar samma pass, annars samma typ', () => {
  const s = memStore();
  L.save(s, { code: 'A', kind: 'base' }, summ(140, 150, 70), '2026-01-01T10:00:00Z');
  L.save(s, { code: 'B', kind: 'base' }, summ(135, 150, 70), '2026-01-02T10:00:00Z');
  const cur = L.save(s, { code: 'A', kind: 'base' }, summ(132, 148, 85), '2026-01-03T10:00:00Z');
  const c = L.compare(L.list(s), cur);
  assert.strictEqual(c.basis, 'code'); assert.strictEqual(c.dAvg, -8); assert.strictEqual(c.dInZone, 15);
  const other = L.save(s, { code: 'Z', kind: 'base' }, summ(130, 148, 85), '2026-01-04T10:00:00Z');
  assert.strictEqual(L.compare(L.list(s), other).basis, 'kind');
  assert.strictEqual(L.compare(L.list(memStore()), cur), null);
  assert.strictEqual(L.compareZones(cur, c.prev).base.d, -8);
});
test('CSV-export med citat och kurvrader', () => {
  const s = memStore();
  L.save(s, { code: 'A', kind: 'base', label: 'Dag "1", test', minutes: 30 }, summ(130, 140, 90), '2026-01-01T10:00:00Z');
  const e = L.list(s);
  assert.ok(L.summaryCsv(e).includes('"Dag ""1"", test"'));
  assert.strictEqual(L.curveCsv(e).trim().split('\n').length, 2);
  assert.strictEqual(JSON.parse(L.jsonExport(e)).entries.length, 1);
});
test('CSV-export neutraliserar formler men inte tal', () => {
  const s = memStore();
  L.save(s, { code: '-A', kind: 'base', label: '+Pass', minutes: 30, device: '=HYPERLINK("https://x","y")' }, summ(130, 140, 90), '2026-01-01T10:00:00Z');
  const out = L.summaryCsv(L.list(s));
  assert.ok(out.includes(`"'=HYPERLINK(""https://x"",""y"")"`));
  assert.ok(out.includes(",'+Pass,'-A,30,"));
  assert.ok(!/(^|,)[=+\-@]/m.test(out));
});
test('CSV-export neutraliserar inledande blanksteg före formel, ensamt CR och NaN/Infinity', () => {
  const s = memStore();
  L.save(s, { code: '  =CMD|x', kind: 'base', label: 'A\rB', minutes: NaN, device: '\t@evil' }, { avg: Infinity, max: 140, min: 90, inZonePct: 80, coveragePct: 100 }, '2026-01-01T10:00:00Z');
  const out = L.summaryCsv(L.list(s));
  assert.ok(out.includes("'  =CMD|x"), 'leading whitespace formula must be prefixed');
  assert.ok(out.includes('"A\rB"'), 'lone CR must be quoted');
  assert.ok(out.includes("'\t@evil"), 'tab-prefixed formula must be neutralized');
  assert.ok(!out.includes('NaN') && !out.includes('Infinity'), 'non-finite numbers must become empty cells');
});
test('jämförelser blandar inte aktivitet eller känd cykelställning', () => {
  const s = memStore();
  L.save(s, { code: 'A', kind: 'base', activity: 'cycling', position: 'reclined' }, summ(130, 140, 80), '2026-01-01T10:00:00Z');
  L.save(s, { code: 'A', kind: 'base', activity: 'rowing' }, summ(150, 160, 80), '2026-01-02T10:00:00Z');
  const next = { id: 'new', date: '2026-01-03T10:00:00Z', code: 'A', kind: 'base', activity: 'cycling', position: 'reclined', summary: summ(128, 138, 82) };
  assert.strictEqual(L.compare(L.list(s), next).dAvg, -2);
  assert.strictEqual(L.compare(L.list(s), { ...next, position: 'upright' }), null);
  assert.strictEqual(L.compare(L.list(s), { ...next, activity: 'cross', position: null }), null);
});
test('inställningar har standardvärden och kan ändras', () => {
  const s = memStore();
  assert.strictEqual(L.getPrefs(s).alerts, true);
  L.setPrefs(s, { alerts: false }); assert.strictEqual(L.getPrefs(s).alerts, false);
});
test('luckanalys: ignorerar korta avbrott (<30s) men markerar start-, mitt- och slutluckor', () => {
  // Kort 15s-avbrott i mitten ska inte splittra kurvan
  const minor = HR.analyzeCurveGaps([[0, 110], [5, 115], [20, 120], [25, 122]], 40);
  assert.strictEqual(minor.hasSignificantGaps, false);
  assert.strictEqual(minor.segments.length, 1);

  // Inspelning som startar halvvägs, tappar mitt i och slutar tidigt
  const gapped = HR.analyzeCurveGaps([
    [900, 142], [905, 144],
    [1200, 138], [1205, 136]
  ], 1800);
  assert.strictEqual(gapped.spanSec, 1800);
  assert.strictEqual(gapped.hasSignificantGaps, true);
  assert.strictEqual(gapped.gaps.length, 3);
  assert.deepStrictEqual(gapped.gaps.map(g => g.kind), ['start', 'middle', 'end']);
  assert.strictEqual(gapped.gaps[0].startSec, 0);
  assert.strictEqual(gapped.gaps[0].endSec, 900);
  assert.strictEqual(gapped.gaps[1].startSec, 905);
  assert.strictEqual(gapped.gaps[1].endSec, 1200);
  assert.strictEqual(gapped.gaps[2].startSec, 1205);
  assert.strictEqual(gapped.gaps[2].endSec, 1800);
  assert.deepStrictEqual(gapped.segments, [[0, 1], [2, 3]]);

  // Fallback till minuter för äldre pass utan durationSec
  assert.strictEqual(HR.resolveCurveDurationSec([[900, 140], [1795, 130]], null, 30), 1800);
  assert.strictEqual(HR.resolveCurveDurationSec([[0, 110], [150, 120]], 200, 30), 200);
});
test('jämförelser hoppar över ofullständiga pulsinspelningar (<60% täckning)', () => {
  const s = memStore();
  L.save(s, { code: 'A', kind: 'base' }, { ...summ(130, 145, 85), coveragePct: 95 }, '2026-01-01T10:00:00Z');
  L.save(s, { code: 'A', kind: 'base' }, { ...summ(155, 168, 40), coveragePct: 45 }, '2026-01-02T10:00:00Z');
  const fullCur = L.save(s, { code: 'A', kind: 'base' }, { ...summ(128, 142, 88), coveragePct: 92 }, '2026-01-03T10:00:00Z');
  // Ska jämföra mot 2026-01-01 (130 bpm), inte det ofullständiga 2026-01-02 (155 bpm)
  const cmp = L.compare(L.list(s), fullCur);
  assert.strictEqual(cmp.dAvg, -2);
  // Ett ofullständigt pass självt jämförs inte
  const partialCur = { id: 'p', date: '2026-01-04T10:00:00Z', code: 'A', kind: 'base', summary: { ...summ(150, 165, 50), coveragePct: 48 } };
  assert.strictEqual(L.compare(L.list(s), partialCur), null);
});

test('lagring & återställning sanerar korrupt JSON i logg, prefs, senaste enhet och buckets', () => {
  const s = memStore();
  s.setItem('hr_log_v1', JSON.stringify([null, 'bad', [], { id: 'ok1', date: '2026-01-01T10:00:00Z' }]));
  const items = L.list(s);
  assert.strictEqual(items.length, 1);
  assert.strictEqual(items[0].id, 'ok1');

  s.setItem('hr_prefs_v1', '{trasig');
  assert.strictEqual(L.getPrefs(s).alerts, true);
  assert.strictEqual(L.getPrefs(s).alertDelaySec, 15);
  s.setItem('hr_prefs_v1', '[]');
  assert.strictEqual(L.getPrefs(s).hideLiveHr, false);
  s.setItem('hr_prefs_v1', JSON.stringify({ alerts: 'yes', alertDelaySec: -5, maxHr: 999, hideLiveHr: 1 }));
  const prefs = L.getPrefs(s);
  assert.strictEqual(prefs.alerts, true);
  assert.strictEqual(prefs.alertDelaySec, 15);
  assert.strictEqual(prefs.maxHr, null);
  assert.strictEqual(prefs.hideLiveHr, false);

  s.setItem('hr_last_device_v1', '123');
  assert.strictEqual(HR.readLastDevice(s), null);
  s.setItem('hr_last_device_v1', '[]');
  assert.strictEqual(HR.readLastDevice(s), null);
  s.setItem('hr_last_device_v1', JSON.stringify({ id: 'h10', name: 42 }));
  assert.deepStrictEqual(HR.readLastDevice(s), { id: 'h10', name: null });

  const rec = HR.createRecorder({
    buckets: {
      '-1': { n: 1, sum: 70, max: 70, min: 70 },
      bad: { n: 1, sum: 70, max: 70, min: 70 },
      '0': { n: 0, sum: 70, max: 70, min: 70 },
      '1': null,
      '2': { n: 2, sum: 240, max: 125, min: 115, zone: 'base', status: 'in' }
    }
  });
  assert.strictEqual(rec.count(), 1);
  assert.strictEqual(rec.result(60).avg, 120);
});

test('parseExerciseLabel tolkar övning, setvila, redo och övningsvila', () => {
  assert.deepStrictEqual(HR.parseExerciseLabel('Knäböj · Set 1/3'), { name: 'Knäböj', isRest: false, phase: 'work' });
  assert.deepStrictEqual(HR.parseExerciseLabel('Knäböj · Redo (Set 1/3)'), { name: 'Knäböj', isRest: false, phase: 'prepare' });
  assert.deepStrictEqual(HR.parseExerciseLabel('Knäböj · Vila efter set 1/3'), { name: 'Knäböj', isRest: false, phase: 'set_rest' });
  assert.deepStrictEqual(HR.parseExerciseLabel('Vila → Utfall'), { name: null, isRest: true, phase: 'ex_rest' });
  assert.deepStrictEqual(HR.parseExerciseLabel('Vila'), { name: null, isRest: true, phase: 'ex_rest' });
  assert.deepStrictEqual(HR.parseExerciseLabel('Plankan'), { name: 'Plankan', isRest: false, phase: 'work' });
  assert.deepStrictEqual(HR.parseExerciseLabel(null), { name: null, isRest: false, phase: null });
});

test('summarizeCurveExercises hanterar hopp fram och tillbaka i kronologisk ordning', () => {
  const rec = HR.createRecorder();
  // Övning A: 0–15 s (inkl. setvila som slås ihop till samma övningssegment)
  rec.add(0, 96, { zone: 'strength', label: 'Bäckenlyft · Redo (Set 1/2)' });
  rec.add(5, 112, { zone: 'strength', label: 'Bäckenlyft · Set 1/2' });
  rec.add(10, 108, { zone: 'strength', label: 'Bäckenlyft · Vila efter set 1/2' });
  rec.add(15, 120, { zone: 'strength', label: 'Bäckenlyft · Set 2/2' });
  // Övningsvila
  rec.add(20, 100, { zone: 'strength', label: 'Vila → Knäböj' });
  // Övning B: 25–30 s
  rec.add(25, 130, { zone: 'strength', label: 'Knäböj · Set 1/2' });
  rec.add(30, 140, { zone: 'strength', label: 'Knäböj · Set 2/2' });
  // Hopp tillbaka till Övning A: 35–40 s
  rec.add(35, 118, { zone: 'strength', label: 'Bäckenlyft · Set 1/2' });
  rec.add(40, 124, { zone: 'strength', label: 'Bäckenlyft · Set 2/2' });
  // Hopp fram till Övning C: 45 s
  rec.add(45, 105, { zone: 'strength', label: 'Plankan · Set 1/1' });

  const res = rec.result(50);
  const segs = HR.summarizeCurveExercises(res.curve, res.labels);
  assert.strictEqual(segs.length, 4);

  assert.strictEqual(segs[0].name, 'Bäckenlyft');
  assert.strictEqual(segs[0].colorIdx, 0);
  assert.strictEqual(segs[0].occurrence, 1);
  assert.strictEqual(segs[0].totalOccurrences, 2);
  assert.strictEqual(segs[0].startSec, 0);
  assert.strictEqual(segs[0].endSec, 15);
  assert.strictEqual(segs[0].avg, 109);
  assert.strictEqual(segs[0].max, 120);
  assert.strictEqual(segs[0].peakSec, 15);

  assert.strictEqual(segs[1].name, 'Knäböj');
  assert.strictEqual(segs[1].colorIdx, 1);
  assert.strictEqual(segs[1].occurrence, 1);
  assert.strictEqual(segs[1].totalOccurrences, 1);
  assert.strictEqual(segs[1].avg, 135);
  assert.strictEqual(segs[1].max, 140);

  // Återkomst till Bäckenlyft får samma färgindex men separat kronologiskt segment (#2)
  assert.strictEqual(segs[2].name, 'Bäckenlyft');
  assert.strictEqual(segs[2].colorIdx, 0);
  assert.strictEqual(segs[2].occurrence, 2);
  assert.strictEqual(segs[2].totalOccurrences, 2);
  assert.strictEqual(segs[2].startSec, 35);
  assert.strictEqual(segs[2].endSec, 40);
  assert.strictEqual(segs[2].avg, 121);
  assert.strictEqual(segs[2].max, 124);

  assert.strictEqual(segs[3].name, 'Plankan');
  assert.strictEqual(segs[3].colorIdx, 2);
  assert.strictEqual(segs[3].occurrence, 1);
  assert.strictEqual(segs[3].totalOccurrences, 1);
});

test('summarizeCurveExercises delar upp vid lång paus (>= 30 s) och returnerar [] utan etiketter', () => {
  assert.deepStrictEqual(HR.summarizeCurveExercises([[0, 100, 'strength', null]], null), []);
  const rec = HR.createRecorder();
  rec.add(0, 110, { zone: 'strength', label: 'Utfall · Set 1/2' });
  rec.add(45, 122, { zone: 'strength', label: 'Utfall · Set 2/2' });
  const res = rec.result(50);
  const segs = HR.summarizeCurveExercises(res.curve, res.labels);
  assert.strictEqual(segs.length, 2);
  assert.strictEqual(segs[0].occurrence, 1);
  assert.strictEqual(segs[1].occurrence, 2);
  assert.strictEqual(segs[0].colorIdx, segs[1].colorIdx);
});

setTimeout(() => { console.log(`\n${passed} lyckades, ${failed} misslyckades`); process.exit(failed ? 1 : 0); }, 300);
