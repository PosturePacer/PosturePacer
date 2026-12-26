// Körs med: node tests/bike.test.js
const assert = require('assert');
const path = require('path');

const FTMS = require(path.join(__dirname, '..', 'js', 'bike-ftms.js'));
const Ctrl = require(path.join(__dirname, '..', 'js', 'bike-hr-controller.js'));

let passed = 0;
let failed = 0;
const pending = [];

function test(name, fn) {
  const p = Promise.resolve()
    .then(fn)
    .then(
      () => {
        passed++;
        console.log('  ok  ' + name);
      },
      (e) => {
        failed++;
        console.log('FAIL  ' + name + '\n      ' + (e && e.stack ? e.stack : e));
      }
    );
  pending.push(p);
}

function dvOf(bytes) {
  const u8 = new Uint8Array(bytes);
  return new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
}

function memStorage(init) {
  const m = Object.assign({}, init);
  return {
    m,
    getItem: (k) => (k in m ? m[k] : null),
    setItem: (k, v) => { m[k] = String(v); },
    removeItem: (k) => { delete m[k]; }
  };
}

// ---------- Parser-tester ----------

test('parseIndoorBikeData: speed (bit 0 inverted) + cadence + resistance + power + HR', () => {
  // flags: bit0=0 (speed present), bit2=1 (cadence), bit5=1 (resistance), bit6=1 (power), bit9=1 (HR)
  // 0x0004 | 0x0020 | 0x0040 | 0x0200 = 0x0264
  const buf = new ArrayBuffer(11);
  const dv = new DataView(buf);
  dv.setUint16(0, 0x0264, true);
  dv.setUint16(2, 2450, true); // 24.50 km/h
  dv.setUint16(4, 150, true);  // 75.0 rpm
  dv.setInt16(6, 12, true);    // resistance 12
  dv.setInt16(8, 115, true);   // 115 W
  dv.setUint8(10, 128);        // 128 bpm
  const p = FTMS.parseIndoorBikeData(dv);
  assert.strictEqual(p.speedKmh, 24.5);
  assert.strictEqual(p.cadenceRpm, 75);
  assert.strictEqual(p.resistance, 12);
  assert.strictEqual(p.powerW, 115);
  assert.strictEqual(p.heartRate, 128);
});

test('parseIndoorBikeData: skips speed (bit0=1), distance (3B), energy (5B) and reads elapsed time', () => {
  // bit0=1 (no speed), bit4=1 (dist 3B), bit6=1 (power 2B), bit8=1 (energy 5B), bit11=1 (elapsed 2B)
  // 0x0001 | 0x0010 | 0x0040 | 0x0100 | 0x0800 = 0x0951
  const buf = new ArrayBuffer(14);
  const dv = new DataView(buf);
  dv.setUint16(0, 0x0951, true);
  // 3 bytes distance at 2..4
  dv.setUint8(2, 0x10); dv.setUint8(3, 0x27); dv.setUint8(4, 0x00);
  // power at 5..6
  dv.setInt16(5, 85, true);
  // 5 bytes energy at 7..11
  // elapsed at 12..13
  dv.setUint16(12, 342, true);
  const p = FTMS.parseIndoorBikeData(dv);
  assert.strictEqual(p.speedKmh, null);
  assert.strictEqual(p.powerW, 85);
  assert.strictEqual(p.elapsedSec, 342);
});

test('parseIndoorBikeData: handles truncated buffers safely', () => {
  assert.strictEqual(FTMS.parseIndoorBikeData(dvOf([0x00])), null);
  const p = FTMS.parseIndoorBikeData(dvOf([0x00, 0x00])); // speed expected but missing
  assert.strictEqual(p.speedKmh, null);
});

test('parseFeatures: decodes machine and target flags', () => {
  const buf = new ArrayBuffer(8);
  const dv = new DataView(buf);
  dv.setUint32(0, (1 << 1) | (1 << 7) | (1 << 10) | (1 << 14), true);
  dv.setUint32(4, (1 << 2) | (1 << 3), true);
  const f = FTMS.parseFeatures(dv);
  assert.strictEqual(f.supportsCadence, true);
  assert.strictEqual(f.supportsResistance, true);
  assert.strictEqual(f.supportsHeartRate, true);
  assert.strictEqual(f.supportsPower, true);
  assert.strictEqual(f.supportsTargetResistance, true);
  assert.strictEqual(f.supportsTargetPower, true);
  assert.strictEqual(f.supportsSimulation, false);
});

test('parseResistanceRange: tenth-unit spec range vs raw 1..48 range', () => {
  const b1 = new ArrayBuffer(6);
  const d1 = new DataView(b1);
  d1.setInt16(0, 10, true); d1.setInt16(2, 480, true); d1.setUint16(4, 10, true);
  const r1 = FTMS.parseResistanceRange(d1);
  assert.strictEqual(r1.looksLikeTenthUnits, true);
  assert.strictEqual(r1.min, 1);
  assert.strictEqual(r1.max, 48);
  assert.strictEqual(r1.increment, 1);

  const b2 = new ArrayBuffer(6);
  const d2 = new DataView(b2);
  d2.setInt16(0, 1, true); d2.setInt16(2, 48, true); d2.setUint16(4, 1, true);
  const r2 = FTMS.parseResistanceRange(d2);
  assert.strictEqual(r2.looksLikeTenthUnits, false);
  assert.strictEqual(r2.min, 1);
  assert.strictEqual(r2.max, 48);
  assert.strictEqual(FTMS.resolveResistanceEncoding('auto', r2), 'uint8_1x');
  assert.strictEqual(FTMS.resolveResistanceEncoding('auto', r1), 'sint16_10x');
});

test('parsePowerRange & parseControlPointResponse', () => {
  const bp = new ArrayBuffer(6);
  const dp = new DataView(bp);
  dp.setInt16(0, 20, true); dp.setInt16(2, 260, true); dp.setUint16(4, 5, true);
  const pr = FTMS.parsePowerRange(dp);
  assert.deepStrictEqual(pr, { min: 20, max: 260, increment: 5 });

  const ok = FTMS.parseControlPointResponse(dvOf([0x80, 0x05, 0x01]));
  assert.strictEqual(ok.ok, true);
  assert.strictEqual(ok.reqOpCode, 0x05);
  assert.strictEqual(ok.resultName, 'Success');

  const denied = FTMS.parseControlPointResponse(dvOf([0x80, 0x04, 0x05]));
  assert.strictEqual(denied.ok, false);
  assert.strictEqual(denied.resultName, 'Control Not Permitted');
});

// ---------- Kodare-tester ----------

test('encoders: request control, start, stop, target power, target resistance', () => {
  assert.deepStrictEqual(Array.from(FTMS.encodeRequestControl()), [0x00]);
  assert.deepStrictEqual(Array.from(FTMS.encodeStartResume()), [0x07]);
  assert.deepStrictEqual(Array.from(FTMS.encodeStopPause(true)), [0x08, 0x02]);
  assert.deepStrictEqual(Array.from(FTMS.encodeTargetPower(260)), [0x05, 0x04, 0x01]);
  assert.deepStrictEqual(Array.from(FTMS.encodeTargetPower(-10)), [0x05, 0xf6, 0xff]);
  assert.deepStrictEqual(Array.from(FTMS.encodeTargetResistance(12, 'uint8_1x')), [0x04, 12]);
  assert.deepStrictEqual(Array.from(FTMS.encodeTargetResistance(12, 'uint8_10x')), [0x04, 120]);
  assert.deepStrictEqual(Array.from(FTMS.encodeTargetResistance(30, 'sint16_10x')), [0x04, 0x2c, 0x01]);
});

// ---------- Kontroller-tester (Web Bluetooth mock + Android native mock) ----------

test('createBikeController: Web Bluetooth connect, read ranges, request control, set resistance/power', async () => {
  const writes = [];
  const listeners = {};
  const makeChar = (uuid, readBytes) => ({
    uuid,
    addEventListener: (evt, fn) => { listeners[uuid] = fn; },
    removeEventListener: () => { delete listeners[uuid]; },
    startNotifications: async () => {},
    readValue: async () => dvOf(readBytes),
    writeValueWithResponse: async (payload) => {
      const u8 = new Uint8Array(payload);
      writes.push(Array.from(u8));
      // Simulera FTMS-svar 0x80 <reqOp> 0x01 (Success)
      if (listeners[FTMS.FTMS_CONTROL_POINT_UUID]) {
        listeners[FTMS.FTMS_CONTROL_POINT_UUID]({ target: { value: dvOf([0x80, u8[0], 0x01]) } });
      }
    }
  });

  const rrBytes = [1, 0, 48, 0, 1, 0]; // 1..48 raw
  const prBytes = [20, 0, 4, 1, 5, 0]; // 20..260 W step 5
  const featBytes = [0x82, 0x44, 0, 0, 0x0c, 0, 0, 0];
  const chars = {
    [FTMS.FTMS_FEATURE_UUID]: makeChar(FTMS.FTMS_FEATURE_UUID, featBytes),
    [FTMS.FTMS_RESISTANCE_RANGE_UUID]: makeChar(FTMS.FTMS_RESISTANCE_RANGE_UUID, rrBytes),
    [FTMS.FTMS_POWER_RANGE_UUID]: makeChar(FTMS.FTMS_POWER_RANGE_UUID, prBytes),
    [FTMS.FTMS_INDOOR_BIKE_DATA_UUID]: makeChar(FTMS.FTMS_INDOOR_BIKE_DATA_UUID, [0, 0]),
    [FTMS.FTMS_CONTROL_POINT_UUID]: makeChar(FTMS.FTMS_CONTROL_POINT_UUID, [0])
  };
  const ftmsService = {
    uuid: FTMS.FTMS_SERVICE_UUID,
    getCharacteristics: async () => Object.values(chars),
    getCharacteristic: async (u) => chars[u]
  };
  const mockBt = {
    requestDevice: async () => ({
      name: 'Tunturi E50 Mock',
      addEventListener: () => {},
      gatt: {
        connected: true,
        connect: async () => ({
          getPrimaryServices: async () => [ftmsService],
          getPrimaryService: async () => ftmsService
        }),
        disconnect: () => {}
      }
    })
  };

  const st = memStorage();
  FTMS.setPrefs(st, { maxResistance: 20, minResistance: 1, minWatts: 25, maxWatts: 150, sendStartOnConnect: true });
  const bike = FTMS.createBikeController({ bluetooth: mockBt, storage: st, controlTimeoutMs: 50 });

  const ok = await bike.connect({ scanAll: false });
  assert.strictEqual(ok, true);
  assert.strictEqual(bike.getState().status, 'connected');
  assert.strictEqual(bike.getState().hasFtms, true);
  assert.strictEqual(bike.getState().controlGranted, true);
  assert.deepStrictEqual(writes[0], [0x00]); // Request Control
  assert.deepStrictEqual(writes[1], [0x07]); // Start/Resume

  // Kläms till maxResistance = 20 och kodas som uint8_1x (p.g.a. 1..48 raw range)
  await bike.setTargetResistance(40);
  assert.deepStrictEqual(writes[2], [0x04, 20]);
  assert.strictEqual(bike.getState().targetResistance, 20);

  // Kläms till maxWatts = 150
  await bike.setTargetWatts(200);
  assert.deepStrictEqual(writes[3], [0x05, 150, 0]);
  assert.strictEqual(bike.getState().targetWatts, 150);

  const report = bike.formatDiagnosticReport();
  assert.ok(report.includes('Tunturi E50 Mock'));
  assert.ok(report.includes('Has FTMS (0x1826): yes'));

  bike.disconnect();
  assert.strictEqual(bike.getState().status, 'idle');
});

test('createBikeController: native AndroidBle bridge forwards events and writes base64', async () => {
  const prevWin = global.window;
  global.window = {};
  try {
    const calls = [];
    const mockNative = {
      connectBike: (scanAll) => calls.push(['connect', scanAll]),
      disconnectBike: () => calls.push(['disconnect']),
      writeBikeControlPoint: (b64) => calls.push(['write', Buffer.from(b64, 'base64').toJSON().data])
    };
    const st = memStorage();
    FTMS.setPrefs(st, { sendStartOnConnect: false });
    const bike = FTMS.createBikeController({ nativeBle: mockNative, storage: st, controlTimeoutMs: 20 });

    await bike.connect({ scanAll: true });
    assert.deepStrictEqual(calls[0], ['connect', true]);

    window.__onNativeBikeBle({ status: 'connected', deviceName: 'Android E50' });
    window.__onNativeBikeBle({ event: 'services', services: [{ uuid: FTMS.FTMS_SERVICE_UUID, characteristics: [] }] });
    await new Promise((r) => setTimeout(r, 40));

    assert.strictEqual(bike.getState().hasFtms, true);
    assert.deepStrictEqual(calls[1], ['write', [0x00]]);

    const bikeDataB64 = Buffer.from([0x44, 0x00, 0x00, 0x0a, 140, 0, 90, 0]).toString('base64');
    window.__onNativeBikeBle({ event: 'bike_data', packet: bikeDataB64 });
    assert.strictEqual(bike.getState().telemetry.cadenceRpm, 70);
    assert.strictEqual(bike.getState().telemetry.powerW, 90);

    bike.disconnect();
    assert.deepStrictEqual(calls[calls.length - 1], ['disconnect']);
  } finally {
    if (prevWin === undefined) delete global.window;
    else global.window = prevWin;
  }
});

// ---------- BikeHrController säkerhets- och styrlogik ----------

test('BikeHrController: deadband hold, asymmetric step-down (fast) vs step-up (slow after grace)', () => {
  const c = Ctrl.createController();
  const base = {
    running: true, paused: false, betaBlocker: false,
    segZone: 'base', segKey: 1,
    target: { low: 120, high: 130 },
    hrContact: true, cadenceRpm: 75,
    mode: 'resistance', caps: { min: 1, max: 12 }, minStep: 1,
    stepUpSec: 25, stepDownSec: 10, graceSec: 25
  };

  // Start i zon -> håll
  assert.strictEqual(c.update(Object.assign({}, base, { nowMs: 1000, hrBpm: 125, hrTs: 1000, currentLevel: 6 })).action, 'hold');

  // Låg puls under grace (25 s) -> öka INTE
  assert.strictEqual(c.update(Object.assign({}, base, { nowMs: 10000, hrBpm: 110, hrTs: 10000, currentLevel: 6 })).reason, 'grace');

  // Efter grace startar bekräftelse för låg puls (25 s till)
  assert.strictEqual(c.update(Object.assign({}, base, { nowMs: 26000, hrBpm: 110, hrTs: 26000, currentLevel: 6 })).reason, 'confirming_low');
  assert.strictEqual(c.update(Object.assign({}, base, { nowMs: 45000, hrBpm: 110, hrTs: 45000, currentLevel: 6 })).reason, 'confirming_low');
  const up = c.update(Object.assign({}, base, { nowMs: 52000, hrBpm: 110, hrTs: 52000, currentLevel: 6 }));
  assert.strictEqual(up.action, 'up');
  assert.strictEqual(up.value, 7);

  // Hög puls (+10 över max = fast high >= +8) -> sänk efter 5 s!
  assert.strictEqual(c.update(Object.assign({}, base, { nowMs: 60000, hrBpm: 140, hrTs: 60000, currentLevel: 7 })).reason, 'confirming_high');
  const dn = c.update(Object.assign({}, base, { nowMs: 66000, hrBpm: 140, hrTs: 66000, currentLevel: 7 }));
  assert.strictEqual(dn.action, 'down');
  assert.strictEqual(dn.value, 6);
  assert.strictEqual(dn.reason, 'fast_high_hr');
});

test('BikeHrController: safety gates (warmup, recovery, stale HR, beta-blocker, low cadence, caps, manual cooldown)', () => {
  const c = Ctrl.createController();
  const base = {
    running: true, paused: false, betaBlocker: false,
    segZone: 'base', segKey: 1,
    target: { low: 120, high: 130 },
    hrContact: true, cadenceRpm: 70,
    mode: 'resistance', caps: { min: 2, max: 5 }, minStep: 1,
    stepUpSec: 5, stepDownSec: 5, graceSec: 0
  };

  // Beta-blocker -> alltid håll
  assert.strictEqual(c.update(Object.assign({}, base, { nowMs: 1000, betaBlocker: true, hrBpm: 150, hrTs: 1000, currentLevel: 4 })).reason, 'inactive');
  // Stale HR (>8 s)
  assert.strictEqual(c.update(Object.assign({}, base, { nowMs: 15000, hrBpm: 150, hrTs: 5000, currentLevel: 4 })).reason, 'no_hr');
  // Lost skin contact
  assert.strictEqual(c.update(Object.assign({}, base, { nowMs: 16000, hrBpm: 150, hrTs: 16000, hrContact: false, currentLevel: 4 })).reason, 'no_hr');
  // Warmup -> aldrig öka
  assert.strictEqual(c.update(Object.assign({}, base, { nowMs: 17000, segZone: 'warmup', segKey: 0, hrBpm: 90, hrTs: 17000, currentLevel: 2 })).reason, 'warmup');
  // Cooldown/recovery -> ökar ej vid låg puls, men sänker vid hög puls
  assert.strictEqual(c.update(Object.assign({}, base, { nowMs: 18000, segZone: 'cooldown', segKey: 2, hrBpm: 95, hrTs: 18000, currentLevel: 3 })).reason, 'recovery_no_increase');
  c.update(Object.assign({}, base, { nowMs: 19000, segZone: 'cooldown', segKey: 2, hrBpm: 135, hrTs: 19000, currentLevel: 3 }));
  assert.strictEqual(c.update(Object.assign({}, base, { nowMs: 25000, segZone: 'cooldown', segKey: 2, hrBpm: 135, hrTs: 25000, currentLevel: 3 })).action, 'down');
  // Low cadence -> ökar ej
  assert.strictEqual(c.update(Object.assign({}, base, { nowMs: 26000, segZone: 'base', segKey: 3, cadenceRpm: 10, hrBpm: 100, hrTs: 26000, currentLevel: 3 })).reason, 'low_cadence');
  // At max cap
  c.update(Object.assign({}, base, { nowMs: 30000, segZone: 'base', segKey: 4, hrBpm: 100, hrTs: 30000, currentLevel: 5 }));
  assert.strictEqual(c.update(Object.assign({}, base, { nowMs: 40000, segZone: 'base', segKey: 4, hrBpm: 100, hrTs: 40000, currentLevel: 5 })).reason, 'at_max');
  // Manual override cooldown
  c.noteManualOverride(41000, 30);
  assert.strictEqual(c.update(Object.assign({}, base, { nowMs: 50000, segZone: 'base', segKey: 4, hrBpm: 150, hrTs: 50000, currentLevel: 5 })).reason, 'manual_cooldown');
});

test('BikeFTMS.getPrefs() återgår till standardvärden vid korrupt JSON eller array-rot', () => {
  const m = {};
  const st = { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; } };
  for (const bad of ['{trasig', '[]', 'null', '123']) {
    st.setItem(FTMS.PREFS_KEY, bad);
    assert.deepStrictEqual(FTMS.getPrefs(st), FTMS.DEFAULT_PREFS);
  }
});

Promise.all(pending).then(() => {
  console.log(`\n${passed} lyckades, ${failed} misslyckades`);
  process.exit(failed ? 1 : 0);
});
