// Experimentell Bluetooth FTMS-cykelstyrning (t.ex. Tunturi Signature E50 m.fl. 0x1826-kompatibla cyklar).
// Ren JS (parser + kodare + kontroller), körbar även i Node.
(function (root) {
  'use strict';

  var FTMS_SERVICE_UUID = '00001826-0000-1000-8000-00805f9b34fb';
  var FTMS_FEATURE_UUID = '00002acc-0000-1000-8000-00805f9b34fb';
  var FTMS_INDOOR_BIKE_DATA_UUID = '00002ad2-0000-1000-8000-00805f9b34fb';
  var FTMS_RESISTANCE_RANGE_UUID = '00002ad6-0000-1000-8000-00805f9b34fb';
  var FTMS_POWER_RANGE_UUID = '00002ad8-0000-1000-8000-00805f9b34fb';
  var FTMS_CONTROL_POINT_UUID = '00002ad9-0000-1000-8000-00805f9b34fb';
  var FFF0_SERVICE_UUID = '0000fff0-0000-1000-8000-00805f9b34fb';

  var PREFS_KEY = 'bike_prefs_v1';
  var ACK_KEY = 'bike_exp_ack_v1';
  var MAX_DIAG_LOG = 80;
  var CONTROL_TIMEOUT_MS = 1500;

  var RESULT_NAMES = {
    0x01: 'Success',
    0x02: 'Op Code not supported',
    0x03: 'Invalid Parameter',
    0x04: 'Operation Failed',
    0x05: 'Control Not Permitted'
  };

  // Officiellt/inofficiellt förval: Tunturi Signature E50 är overifierat och markeras som experimentellt.
  var PRESETS = {
    tunturi_e50: {
      id: 'tunturi_e50',
      labelSv: 'Tunturi Signature E50 (inofficiell, 48 nivåer · 20–260 W)',
      labelEn: 'Tunturi Signature E50 (unofficial, 48 levels · 20–260 W)',
      controlMode: 'resistance',
      resistanceEncoding: 'auto',
      sendStartOnConnect: true,
      minResistance: 1,
      maxResistance: 24,
      deviceMinResistance: 1,
      deviceMaxResistance: 48,
      minWatts: 25,
      maxWatts: 150,
      deviceMinWatts: 20,
      deviceMaxWatts: 260,
      wattStep: 5
    },
    generic_ftms: {
      id: 'generic_ftms',
      labelSv: 'Standard FTMS-cykel / Smart Trainer (0x1826)',
      labelEn: 'Standard FTMS Bike / Smart Trainer (0x1826)',
      controlMode: 'power',
      resistanceEncoding: 'auto',
      sendStartOnConnect: true,
      minResistance: 1,
      maxResistance: 20,
      deviceMinResistance: 1,
      deviceMaxResistance: 32,
      minWatts: 25,
      maxWatts: 150,
      deviceMinWatts: 20,
      deviceMaxWatts: 250,
      wattStep: 5
    }
  };

  var DEFAULT_PREFS = {
    enabled: false,
    preset: 'tunturi_e50',
    controlMode: 'resistance', // 'resistance' | 'power'
    resistanceEncoding: 'auto', // 'auto' | 'uint8_1x' | 'uint8_10x' | 'sint16_10x'
    sendStartOnConnect: true,
    autoDefault: false,
    minResistance: 1,
    maxResistance: 24,
    minWatts: 25,
    maxWatts: 150,
    wattStep: 5,
    stepUpSec: 25,
    stepDownSec: 10,
    graceSec: 25
  };

  function isEn() {
    return !!(root && root.I18N && root.I18N.isEn && root.I18N.isEn());
  }

  function tr(sv, en) {
    return isEn() ? en : sv;
  }

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function toDataView(input) {
    if (!input) return null;
    if (input instanceof DataView) return input;
    if (input instanceof Uint8Array) return new DataView(input.buffer, input.byteOffset, input.byteLength);
    if (input instanceof ArrayBuffer) return new DataView(input);
    return null;
  }

  function bytesToHex(bytes) {
    if (!bytes) return '';
    var u8 = bytes instanceof Uint8Array ? bytes
      : bytes instanceof DataView ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      : bytes instanceof ArrayBuffer ? new Uint8Array(bytes)
      : null;
    if (!u8) return '';
    var out = [];
    for (var i = 0; i < u8.length; i++) {
      var h = u8[i].toString(16);
      out.push(h.length === 1 ? '0' + h : h);
    }
    return out.join(' ');
  }

  function uint8ToBase64(u8) {
    var bin = '';
    for (var i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
    if (typeof btoa === 'function') return btoa(bin);
    if (typeof Buffer !== 'undefined') return Buffer.from(u8).toString('base64');
    return '';
  }

  function base64ToDataView(b64) {
    if (typeof b64 !== 'string' || !b64) return null;
    try {
      if (typeof atob === 'function') {
        var bin = atob(b64);
        var u8 = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        return new DataView(u8.buffer);
      }
      if (typeof Buffer !== 'undefined') {
        var buf = Buffer.from(b64, 'base64');
        var copy = new Uint8Array(buf.length);
        for (var j = 0; j < buf.length; j++) copy[j] = buf[j];
        return new DataView(copy.buffer);
      }
    } catch (e) {}
    return null;
  }

  function shortUuid(uuid) {
    if (!uuid) return '';
    var s = String(uuid).toLowerCase();
    var m = s.match(/^0000([0-9a-f]{4})-0000-1000-8000-00805f9b34fb$/);
    return m ? '0x' + m[1].toUpperCase() : s;
  }

  // ---------- FTMS-PARSER (rena funktioner) ----------

  // 0x2ACC Fitness Machine Feature (8 byte: 4 byte machine features + 4 byte target setting features)
  function parseFeatures(input) {
    var dv = toDataView(input);
    if (!dv || dv.byteLength < 8) return null;
    var machineFlags = dv.getUint32(0, true);
    var targetFlags = dv.getUint32(4, true);
    return {
      machineFlags: machineFlags,
      targetFlags: targetFlags,
      supportsCadence: (machineFlags & (1 << 1)) !== 0,
      supportsResistance: (machineFlags & (1 << 7)) !== 0,
      supportsHeartRate: (machineFlags & (1 << 10)) !== 0,
      supportsPower: (machineFlags & (1 << 14)) !== 0,
      supportsTargetResistance: (targetFlags & (1 << 2)) !== 0,
      supportsTargetPower: (targetFlags & (1 << 3)) !== 0,
      supportsSimulation: (targetFlags & (1 << 13)) !== 0
    };
  }

  // 0x2AD6 Supported Resistance Level Range (6 byte: sint16 min, sint16 max, uint16 increment, enhet 0.1 enligt spec)
  function parseResistanceRange(input) {
    var dv = toDataView(input);
    if (!dv || dv.byteLength < 6) return null;
    var rawMin = dv.getInt16(0, true);
    var rawMax = dv.getInt16(2, true);
    var rawInc = dv.getUint16(4, true);
    var looksLikeTenthUnits = (rawMax >= 100 && (rawInc % 10 === 0 || rawInc === 0)) || rawMax > 60;
    var scale = looksLikeTenthUnits ? 10 : 1;
    return {
      rawMin: rawMin,
      rawMax: rawMax,
      rawIncrement: rawInc,
      min: rawMin / scale,
      max: rawMax / scale,
      increment: rawInc > 0 ? (rawInc / scale) : 1,
      looksLikeTenthUnits: looksLikeTenthUnits
    };
  }

  // 0x2AD8 Supported Power Range (6 byte: sint16 min, sint16 max, uint16 increment, watt)
  function parsePowerRange(input) {
    var dv = toDataView(input);
    if (!dv || dv.byteLength < 6) return null;
    var min = dv.getInt16(0, true);
    var max = dv.getInt16(2, true);
    var inc = dv.getUint16(4, true);
    return { min: min, max: max, increment: inc > 0 ? inc : 1 };
  }

  // 0x2AD2 Indoor Bike Data enligt Bluetooth SIG FTMS v1.0.
  // OBS: bit 0 (More Data) är INVERS för Instantaneous Speed — speed finns när (flags & 0x0001) === 0!
  function parseIndoorBikeData(input) {
    var dv = toDataView(input);
    if (!dv || dv.byteLength < 2) return null;
    var flags = dv.getUint16(0, true);
    var o = 2;
    var speedKmh = null;
    var cadenceRpm = null;
    var resistance = null;
    var powerW = null;
    var heartRate = null;
    var elapsedSec = null;

    // Bit 0 === 0 => Instantaneous Speed (uint16, 0.01 km/h)
    if ((flags & 0x0001) === 0) {
      if (o + 2 <= dv.byteLength) speedKmh = dv.getUint16(o, true) / 100;
      o += 2;
    }
    // Bit 1 => Average Speed (uint16)
    if ((flags & 0x0002) !== 0) o += 2;
    // Bit 2 => Instantaneous Cadence (uint16, 0.5 rpm)
    if ((flags & 0x0004) !== 0) {
      if (o + 2 <= dv.byteLength) cadenceRpm = dv.getUint16(o, true) * 0.5;
      o += 2;
    }
    // Bit 3 => Average Cadence (uint16)
    if ((flags & 0x0008) !== 0) o += 2;
    // Bit 4 => Total Distance (uint24 = 3 byte!)
    if ((flags & 0x0010) !== 0) o += 3;
    // Bit 5 => Resistance Level (sint16)
    if ((flags & 0x0020) !== 0) {
      if (o + 2 <= dv.byteLength) resistance = dv.getInt16(o, true);
      o += 2;
    }
    // Bit 6 => Instantaneous Power (sint16, W)
    if ((flags & 0x0040) !== 0) {
      if (o + 2 <= dv.byteLength) powerW = dv.getInt16(o, true);
      o += 2;
    }
    // Bit 7 => Average Power (sint16)
    if ((flags & 0x0080) !== 0) o += 2;
    // Bit 8 => Expended Energy (uint16 total + uint16/h + uint8/min = 5 byte!)
    if ((flags & 0x0100) !== 0) o += 5;
    // Bit 9 => Heart Rate (uint8, bpm)
    if ((flags & 0x0200) !== 0) {
      if (o + 1 <= dv.byteLength) heartRate = dv.getUint8(o);
      o += 1;
    }
    // Bit 10 => Metabolic Equivalent (uint8)
    if ((flags & 0x0400) !== 0) o += 1;
    // Bit 11 => Elapsed Time (uint16, s)
    if ((flags & 0x0800) !== 0) {
      if (o + 2 <= dv.byteLength) elapsedSec = dv.getUint16(o, true);
      o += 2;
    }

    return {
      flags: flags,
      speedKmh: speedKmh,
      cadenceRpm: cadenceRpm,
      resistance: resistance,
      powerW: powerW,
      heartRate: heartRate,
      elapsedSec: elapsedSec
    };
  }

  // 0x2AD9 Fitness Machine Control Point indication response (0x80, reqOpCode, resultCode)
  function parseControlPointResponse(input) {
    var dv = toDataView(input);
    if (!dv || dv.byteLength < 3) return null;
    var opCode = dv.getUint8(0);
    var reqOpCode = dv.getUint8(1);
    var resultCode = dv.getUint8(2);
    return {
      opCode: opCode,
      reqOpCode: reqOpCode,
      resultCode: resultCode,
      ok: opCode === 0x80 && resultCode === 0x01,
      resultName: RESULT_NAMES[resultCode] || ('Code 0x' + resultCode.toString(16))
    };
  }

  // ---------- FTMS-KODARE (rena funktioner) ----------

  function encodeRequestControl() {
    return new Uint8Array([0x00]);
  }

  function encodeStartResume() {
    return new Uint8Array([0x07]);
  }

  function encodeStopPause(pause) {
    return new Uint8Array([0x08, pause ? 0x02 : 0x01]);
  }

  function encodeTargetPower(watts) {
    var w = Math.round(Number(watts) || 0);
    w = clamp(w, -32768, 32767);
    var buf = new ArrayBuffer(3);
    var dv = new DataView(buf);
    dv.setUint8(0, 0x05);
    dv.setInt16(1, w, true);
    return new Uint8Array(buf);
  }

  function resolveResistanceEncoding(prefEncoding, range) {
    if (prefEncoding === 'uint8_1x' || prefEncoding === 'uint8_10x' || prefEncoding === 'sint16_10x') {
      return prefEncoding;
    }
    if (range && range.rawMax > 25 && range.rawMax <= 60 && range.rawIncrement === 1) {
      return 'uint8_1x';
    }
    if (range && range.rawMax > 255) {
      return 'sint16_10x';
    }
    return 'uint8_10x';
  }

  function encodeTargetResistance(level, encoding) {
    var enc = encoding || 'uint8_10x';
    var lvl = Number(level);
    if (!isFinite(lvl)) lvl = 1;
    if (enc === 'uint8_1x') {
      return new Uint8Array([0x04, clamp(Math.round(lvl), 0, 255)]);
    }
    if (enc === 'sint16_10x') {
      var val16 = clamp(Math.round(lvl * 10), -32768, 32767);
      var buf = new ArrayBuffer(3);
      var dv = new DataView(buf);
      dv.setUint8(0, 0x04);
      dv.setInt16(1, val16, true);
      return new Uint8Array(buf);
    }
    // default: uint8_10x (Bluetooth SIG FTMS v1.0 0.1-enheter i 1 byte)
    return new Uint8Array([0x04, clamp(Math.round(lvl * 10), 0, 255)]);
  }

  // ---------- Inställningar & experimentellt samtycke ----------

  function getStorage(s) {
    if (s) return s;
    try { return root && root.localStorage; } catch (e) { return null; }
  }

  function sanitizePrefs(raw) {
    var base = Object.assign({}, DEFAULT_PREFS);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
    if (typeof raw.enabled === 'boolean') base.enabled = raw.enabled;
    if (raw.preset && PRESETS[raw.preset]) base.preset = raw.preset;
    if (raw.controlMode === 'resistance' || raw.controlMode === 'power') base.controlMode = raw.controlMode;
    if (['auto', 'uint8_1x', 'uint8_10x', 'sint16_10x'].indexOf(raw.resistanceEncoding) !== -1) {
      base.resistanceEncoding = raw.resistanceEncoding;
    }
    if (typeof raw.sendStartOnConnect === 'boolean') base.sendStartOnConnect = raw.sendStartOnConnect;
    if (typeof raw.autoDefault === 'boolean') base.autoDefault = raw.autoDefault;
    var numKeys = ['minResistance', 'maxResistance', 'minWatts', 'maxWatts', 'wattStep', 'stepUpSec', 'stepDownSec', 'graceSec'];
    numKeys.forEach(function (k) {
      var v = Number(raw[k]);
      if (isFinite(v) && v >= 0) base[k] = Math.round(v);
    });
    base.minResistance = clamp(base.minResistance, 0, 100);
    base.maxResistance = clamp(base.maxResistance, Math.max(1, base.minResistance), 100);
    base.minWatts = clamp(base.minWatts, 0, 600);
    base.maxWatts = clamp(base.maxWatts, Math.max(10, base.minWatts), 600);
    base.wattStep = clamp(base.wattStep || 5, 1, 50);
    base.stepUpSec = clamp(base.stepUpSec || 25, 5, 120);
    base.stepDownSec = clamp(base.stepDownSec || 10, 3, 60);
    base.graceSec = clamp(base.graceSec || 25, 0, 120);
    return base;
  }

  function getPrefs(s) {
    var st = getStorage(s);
    if (!st) return Object.assign({}, DEFAULT_PREFS);
    try {
      var raw = st.getItem(PREFS_KEY);
      return sanitizePrefs(raw ? JSON.parse(raw) : null);
    } catch (e) {
      return Object.assign({}, DEFAULT_PREFS);
    }
  }

  function setPrefs(s, patch) {
    var st = getStorage(s);
    var cur = getPrefs(st);
    var next = sanitizePrefs(Object.assign({}, cur, patch || {}));
    if (st) {
      try {
        st.setItem(PREFS_KEY, JSON.stringify(next));
        if (root && root.POTSBackup && typeof root.POTSBackup.syncToNative === 'function') {
          root.POTSBackup.syncToNative(st);
        }
      } catch (e) {}
    }
    return next;
  }

  function isAckAccepted(s) {
    var st = getStorage(s);
    if (!st) return false;
    try { return st.getItem(ACK_KEY) === '1'; } catch (e) { return false; }
  }

  function setAckAccepted(s, accepted) {
    var st = getStorage(s);
    if (!st) return;
    try {
      if (accepted) st.setItem(ACK_KEY, '1');
      else st.removeItem(ACK_KEY);
    } catch (e) {}
  }

  function nativeBikeBle() {
    var nb = (root && root.AndroidBle) || (typeof window !== 'undefined' && window.AndroidBle) || null;
    if (nb && typeof nb.connectBike === 'function') return nb;
    return null;
  }

  function isSupported() {
    if (nativeBikeBle()) return true;
    return !!(root && root.navigator && root.navigator.bluetooth);
  }

  // ---------- Delad cykelkontroller (Web Bluetooth + Android native BLE) ----------

  function createBikeController(opts) {
    opts = opts || {};
    var bt = opts.bluetooth || (root && root.navigator && root.navigator.bluetooth) || null;
    var nb = opts.bluetooth ? null : (opts.nativeBle || nativeBikeBle());
    var storage = opts.storage || null;
    var now = opts.now || function () { return Date.now(); };
    var timeoutMs = opts.controlTimeoutMs == null ? CONTROL_TIMEOUT_MS : opts.controlTimeoutMs;

    var listeners = [];
    var device = null;
    var server = null;
    var controlChar = null;
    var bikeDataChar = null;
    var manualDisconnect = false;
    var boundDevice = null;

    var queue = [];
    var queueRunning = false;
    var pendingResponseResolve = null;
    var pendingTimer = null;

    var s = {
      status: (bt || nb) ? 'idle' : 'unsupported', // unsupported | idle | connecting | connected | error
      transport: nb ? 'android' : (bt ? 'web' : 'none'),
      deviceName: null,
      hasFtms: false,
      services: [],
      features: null,
      resistanceRange: null,
      powerRange: null,
      telemetry: { speedKmh: null, cadenceRpm: null, resistance: null, powerW: null, heartRate: null, elapsedSec: null, ts: null },
      controlGranted: false,
      targetResistance: null,
      targetWatts: null,
      lastResponse: null,
      error: null,
      diagLog: []
    };

    function addLog(tag, message) {
      var ts = new Date(now()).toISOString().slice(11, 23);
      var next = s.diagLog.concat([{ ts: ts, tag: tag, message: String(message) }]);
      if (next.length > MAX_DIAG_LOG) next = next.slice(next.length - MAX_DIAG_LOG);
      s.diagLog = next;
    }

    function emit(extra) {
      if (extra) for (var k in extra) s[k] = extra[k];
      var snap = Object.assign({}, s, {
        telemetry: Object.assign({}, s.telemetry),
        services: s.services.slice(),
        diagLog: s.diagLog.slice()
      });
      listeners.slice().forEach(function (l) { try { l(snap); } catch (e) {} });
    }

    function clearPendingResponse(result) {
      if (pendingTimer) { clearTimeout(pendingTimer); pendingTimer = null; }
      if (pendingResponseResolve) {
        var r = pendingResponseResolve;
        pendingResponseResolve = null;
        r(result || null);
      }
    }

    function handleControlResponse(dv) {
      var parsed = parseControlPointResponse(dv);
      addLog('RX 2AD9', bytesToHex(dv) + (parsed ? (' (' + parsed.resultName + ' for 0x' + parsed.reqOpCode.toString(16) + ')') : ''));
      if (parsed) {
        var extra = { lastResponse: parsed };
        if (parsed.reqOpCode === 0x00 && parsed.ok) extra.controlGranted = true;
        emit(extra);
      }
      clearPendingResponse(parsed);
    }

    function handleBikeData(dv) {
      var p = parseIndoorBikeData(dv);
      if (!p) return;
      emit({
        telemetry: {
          speedKmh: p.speedKmh != null ? p.speedKmh : s.telemetry.speedKmh,
          cadenceRpm: p.cadenceRpm != null ? p.cadenceRpm : s.telemetry.cadenceRpm,
          resistance: p.resistance != null ? p.resistance : s.telemetry.resistance,
          powerW: p.powerW != null ? p.powerW : s.telemetry.powerW,
          heartRate: p.heartRate != null ? p.heartRate : s.telemetry.heartRate,
          elapsedSec: p.elapsedSec != null ? p.elapsedSec : s.telemetry.elapsedSec,
          ts: now()
        }
      });
    }

    function handleFeatures(dv) {
      var f = parseFeatures(dv);
      addLog('RD 2ACC', bytesToHex(dv) + (f ? (' -> res=' + f.supportsTargetResistance + ' pwr=' + f.supportsTargetPower) : ''));
      if (f) emit({ features: f });
    }

    function handleResistanceRange(dv) {
      var r = parseResistanceRange(dv);
      addLog('RD 2AD6', bytesToHex(dv) + (r ? (' -> ' + r.min + '..' + r.max + ' step ' + r.increment + ' (raw ' + r.rawMin + '..' + r.rawMax + '/' + r.rawIncrement + ')') : ''));
      if (r) emit({ resistanceRange: r });
    }

    function handlePowerRange(dv) {
      var r = parsePowerRange(dv);
      addLog('RD 2AD8', bytesToHex(dv) + (r ? (' -> ' + r.min + '..' + r.max + 'W step ' + r.increment) : ''));
      if (r) emit({ powerRange: r });
    }

    function processQueue() {
      if (queueRunning || !queue.length) return;
      queueRunning = true;
      var item = queue.shift();
      var payload = item.payload;
      var label = item.label || 'CMD';
      var waitResp = item.waitResponse !== false;

      var done = function (res) {
        queueRunning = false;
        item.resolve(res);
        if (queue.length) processQueue();
      };

      var writePromise;
      try {
        addLog('TX 2AD9', bytesToHex(payload) + ' (' + label + ')');
        if (nb && typeof nb.writeBikeControlPoint === 'function') {
          nb.writeBikeControlPoint(uint8ToBase64(payload));
          writePromise = Promise.resolve();
        } else if (controlChar) {
          if (typeof controlChar.writeValueWithResponse === 'function') {
            writePromise = controlChar.writeValueWithResponse(payload);
          } else {
            writePromise = controlChar.writeValue(payload);
          }
        } else {
          done({ ok: false, error: 'no_control_point' });
          return;
        }
      } catch (e) {
        addLog('ERR TX', (e && e.message) || String(e));
        done({ ok: false, error: (e && e.message) || String(e) });
        return;
      }

      writePromise.then(function () {
        if (!waitResp) {
          done({ ok: true });
          return;
        }
        new Promise(function (resolve) {
          pendingResponseResolve = resolve;
          pendingTimer = setTimeout(function () {
            pendingTimer = null;
            pendingResponseResolve = null;
            resolve({ ok: true, timedOut: true });
          }, timeoutMs);
        }).then(function (resp) {
          done(resp || { ok: true, timedOut: true });
        });
      }, function (err) {
        addLog('ERR TX', (err && err.message) || String(err));
        done({ ok: false, error: (err && err.message) || String(err) });
      });
    }

    function sendControl(payload, label) {
      return new Promise(function (resolve) {
        queue.push({ payload: payload, label: label, resolve: resolve });
        processQueue();
      });
    }

    function initControlSequence() {
      var prefs = getPrefs(storage);
      return sendControl(encodeRequestControl(), 'RequestControl').then(function (res) {
        if (res && res.ok) emit({ controlGranted: true });
        if (prefs.sendStartOnConnect) {
          return sendControl(encodeStartResume(), 'StartResume').then(function () { return res; });
        }
        return res;
      });
    }

    // Native Android callback listener
    function bindNativeListener() {
      if (!nb || typeof window === 'undefined') return;
      window.__onNativeBikeBle = function (msg) {
        if (!msg) return;
        if (msg.event === 'bike_data' && msg.packet) {
          var dv = base64ToDataView(msg.packet);
          if (dv) handleBikeData(dv);
          return;
        }
        if (msg.event === 'control_response' && msg.packet) {
          var cr = base64ToDataView(msg.packet);
          if (cr) handleControlResponse(cr);
          return;
        }
        if (msg.event === 'feature' && msg.packet) {
          var fd = base64ToDataView(msg.packet);
          if (fd) handleFeatures(fd);
          return;
        }
        if (msg.event === 'resistance_range' && msg.packet) {
          var rd = base64ToDataView(msg.packet);
          if (rd) handleResistanceRange(rd);
          return;
        }
        if (msg.event === 'power_range' && msg.packet) {
          var pd = base64ToDataView(msg.packet);
          if (pd) handlePowerRange(pd);
          return;
        }
        if (msg.event === 'services' && Array.isArray(msg.services)) {
          var hasFtms = msg.services.some(function (svc) {
            return String(svc.uuid || '').toLowerCase() === FTMS_SERVICE_UUID;
          });
          addLog('GATT', 'Discovered ' + msg.services.length + ' service(s), FTMS=' + hasFtms);
          emit({ services: msg.services, hasFtms: hasFtms });
          if (hasFtms) initControlSequence();
          return;
        }
        if (msg.status) {
          addLog('STATE', msg.status + (msg.deviceName ? ' · ' + msg.deviceName : '') + (msg.error ? ' · ' + msg.error : ''));
          var patch = { status: msg.status };
          if (msg.deviceName !== undefined) patch.deviceName = msg.deviceName;
          if (msg.error !== undefined) patch.error = msg.error;
          if (msg.status === 'idle' || msg.status === 'error') {
            patch.controlGranted = false;
            patch.hasFtms = false;
            patch.services = [];
          }
          emit(patch);
        }
      };
    }
    bindNativeListener();

    function onWebDisconnected() {
      controlChar = null;
      bikeDataChar = null;
      clearPendingResponse(null);
      queue = [];
      queueRunning = false;
      addLog('STATE', 'disconnected');
      if (manualDisconnect) {
        emit({ status: 'idle', controlGranted: false, error: null });
        return;
      }
      emit({ status: 'idle', controlGranted: false, error: tr('Cykeln kopplades från', 'Bike disconnected') });
    }

    function onBikeDataEvent(ev) {
      if (ev && ev.target && ev.target.value) handleBikeData(ev.target.value);
    }

    function onControlEvent(ev) {
      if (ev && ev.target && ev.target.value) handleControlResponse(ev.target.value);
    }

    async function discoverWebServices(gattServer) {
      var discovered = [];
      var ftmsSvc = null;
      try {
        if (typeof gattServer.getPrimaryServices === 'function') {
          var allSvcs = await gattServer.getPrimaryServices();
          for (var i = 0; i < allSvcs.length; i++) {
            var sv = allSvcs[i];
            var chars = [];
            try {
              var chList = await sv.getCharacteristics();
              for (var j = 0; j < chList.length; j++) chars.push(String(chList[j].uuid).toLowerCase());
            } catch (e) {}
            discovered.push({ uuid: String(sv.uuid).toLowerCase(), characteristics: chars });
            if (String(sv.uuid).toLowerCase() === FTMS_SERVICE_UUID) ftmsSvc = sv;
          }
        }
      } catch (e) {
        addLog('GATT', 'getPrimaryServices fallback: ' + ((e && e.message) || String(e)));
      }

      if (!ftmsSvc) {
        try {
          ftmsSvc = await gattServer.getPrimaryService(FTMS_SERVICE_UUID);
          if (!discovered.some(function (x) { return x.uuid === FTMS_SERVICE_UUID; })) {
            discovered.push({ uuid: FTMS_SERVICE_UUID, characteristics: [] });
          }
        } catch (e) {
          ftmsSvc = null;
        }
      }

      var hasFtms = !!ftmsSvc;
      addLog('GATT', 'Services=' + discovered.length + ', FTMS=' + hasFtms);
      emit({ services: discovered, hasFtms: hasFtms });
      if (!ftmsSvc) return false;

      try {
        var featChar = await ftmsSvc.getCharacteristic(FTMS_FEATURE_UUID);
        var fv = await featChar.readValue();
        handleFeatures(fv);
      } catch (e) { addLog('GATT', '2ACC read skipped'); }

      try {
        var rrChar = await ftmsSvc.getCharacteristic(FTMS_RESISTANCE_RANGE_UUID);
        var rv = await rrChar.readValue();
        handleResistanceRange(rv);
      } catch (e) { addLog('GATT', '2AD6 read skipped'); }

      try {
        var prChar = await ftmsSvc.getCharacteristic(FTMS_POWER_RANGE_UUID);
        var pv = await prChar.readValue();
        handlePowerRange(pv);
      } catch (e) { addLog('GATT', '2AD8 read skipped'); }

      try {
        bikeDataChar = await ftmsSvc.getCharacteristic(FTMS_INDOOR_BIKE_DATA_UUID);
        bikeDataChar.addEventListener('characteristicvaluechanged', onBikeDataEvent);
        await bikeDataChar.startNotifications();
        addLog('GATT', 'Subscribed 2AD2 notifications');
      } catch (e) { addLog('ERR GATT', '2AD2 subscribe failed: ' + ((e && e.message) || String(e))); }

      try {
        controlChar = await ftmsSvc.getCharacteristic(FTMS_CONTROL_POINT_UUID);
        controlChar.addEventListener('characteristicvaluechanged', onControlEvent);
        await controlChar.startNotifications();
        addLog('GATT', 'Subscribed 2AD9 indications');
      } catch (e) { addLog('ERR GATT', '2AD9 subscribe failed: ' + ((e && e.message) || String(e))); }

      return true;
    }

    async function connect(connectOpts) {
      connectOpts = connectOpts || {};
      var scanAll = !!connectOpts.scanAll;
      manualDisconnect = false;

      if (nb && typeof nb.connectBike === 'function') {
        bindNativeListener();
        addLog('SCAN', 'Android BLE connectBike(scanAll=' + scanAll + ')');
        emit({ status: 'connecting', transport: 'android', error: null, hasFtms: false, controlGranted: false, services: [], features: null, resistanceRange: null, powerRange: null });
        try { nb.connectBike(scanAll); return true; }
        catch (e) { emit({ status: 'error', error: (e && e.message) || String(e) }); return false; }
      }

      if (!bt) {
        emit({ status: 'unsupported', transport: 'none' });
        return false;
      }

      emit({ status: 'connecting', transport: 'web', error: null, hasFtms: false, controlGranted: false, services: [], features: null, resistanceRange: null, powerRange: null });
      addLog('SCAN', 'Web Bluetooth requestDevice(scanAll=' + scanAll + ')');

      try {
        var reqOpts = scanAll
          ? { acceptAllDevices: true, optionalServices: [FTMS_SERVICE_UUID, 'heart_rate', 'device_information', FFF0_SERVICE_UUID] }
          : { filters: [{ services: [FTMS_SERVICE_UUID] }], optionalServices: ['heart_rate', 'device_information', FFF0_SERVICE_UUID] };
        device = await bt.requestDevice(reqOpts);
        if (device !== boundDevice && typeof device.addEventListener === 'function') {
          device.addEventListener('gattserverdisconnected', onWebDisconnected);
          boundDevice = device;
        }
        server = await device.gatt.connect();
        var devName = device.name || tr('Smart cykel', 'Smart bike');
        addLog('STATE', 'connected · ' + devName);
        emit({ status: 'connected', deviceName: devName, error: null });
        var foundFtms = await discoverWebServices(server);
        if (foundFtms && controlChar) {
          await initControlSequence();
        }
        return true;
      } catch (e) {
        var cancelled = e && e.name === 'NotFoundError';
        addLog(cancelled ? 'SCAN' : 'ERR SCAN', cancelled ? 'Cancelled' : ((e && e.message) || String(e)));
        emit({ status: cancelled ? 'idle' : 'error', error: cancelled ? null : ((e && e.message) || String(e)) });
        return false;
      }
    }

    function disconnect() {
      manualDisconnect = true;
      clearPendingResponse(null);
      queue = [];
      queueRunning = false;
      if (nb && typeof nb.disconnectBike === 'function') {
        try { nb.disconnectBike(); } catch (e) {}
        emit({ status: 'idle', controlGranted: false, hasFtms: false, services: [], error: null });
        return;
      }
      try { if (bikeDataChar) bikeDataChar.removeEventListener('characteristicvaluechanged', onBikeDataEvent); } catch (e) {}
      try { if (controlChar) controlChar.removeEventListener('characteristicvaluechanged', onControlEvent); } catch (e) {}
      try { if (device && device.gatt && device.gatt.connected) device.gatt.disconnect(); } catch (e) {}
      bikeDataChar = null;
      controlChar = null;
      server = null;
      emit({ status: bt ? 'idle' : 'unsupported', controlGranted: false, hasFtms: false, services: [], error: null });
    }

    async function requestControl() {
      var res = await sendControl(encodeRequestControl(), 'RequestControl');
      if (res && res.ok) emit({ controlGranted: true });
      return res;
    }

    async function startResume() {
      return sendControl(encodeStartResume(), 'StartResume');
    }

    async function setTargetResistance(level, encodingOverride) {
      var prefs = getPrefs(storage);
      var enc = resolveResistanceEncoding(encodingOverride || prefs.resistanceEncoding, s.resistanceRange);
      var safeMax = prefs.maxResistance || 48;
      var safeMin = prefs.minResistance != null ? prefs.minResistance : 1;
      var target = clamp(Math.round(Number(level) || safeMin), safeMin, safeMax);
      if (s.status === 'connected' && s.hasFtms && !s.controlGranted) {
        await requestControl();
      }
      emit({ targetResistance: target });
      return sendControl(encodeTargetResistance(target, enc), 'Resistance=' + target + ' (' + enc + ')');
    }

    async function setTargetWatts(watts) {
      var prefs = getPrefs(storage);
      var safeMax = prefs.maxWatts || 260;
      var safeMin = prefs.minWatts != null ? prefs.minWatts : 20;
      var target = clamp(Math.round(Number(watts) || safeMin), safeMin, safeMax);
      if (s.status === 'connected' && s.hasFtms && !s.controlGranted) {
        await requestControl();
      }
      emit({ targetWatts: target });
      return sendControl(encodeTargetPower(target), 'Power=' + target + 'W');
    }

    function clearLog() {
      emit({ diagLog: [] });
    }

    function formatDiagnosticReport() {
      var prefs = getPrefs(storage);
      var lines = [
        'PosturePacer FTMS Diagnostics',
        'Time: ' + new Date(now()).toISOString(),
        'Transport: ' + s.transport,
        'Status: ' + s.status,
        'Device: ' + (s.deviceName || '—'),
        'Has FTMS (0x1826): ' + (s.hasFtms ? 'yes' : 'no'),
        'Control Granted: ' + (s.controlGranted ? 'yes' : 'no'),
        'Preset: ' + prefs.preset + ' | Mode: ' + prefs.controlMode + ' | Encoding: ' + prefs.resistanceEncoding + ' (resolved: ' + resolveResistanceEncoding(prefs.resistanceEncoding, s.resistanceRange) + ')',
        'Caps: Res ' + prefs.minResistance + '–' + prefs.maxResistance + ' | Watts ' + prefs.minWatts + '–' + prefs.maxWatts + 'W',
        'Resistance Range (2AD6): ' + (s.resistanceRange ? JSON.stringify(s.resistanceRange) : '—'),
        'Power Range (2AD8): ' + (s.powerRange ? JSON.stringify(s.powerRange) : '—'),
        'Features (2ACC): ' + (s.features ? JSON.stringify(s.features) : '—'),
        'Telemetry: ' + JSON.stringify(s.telemetry),
        'Services (' + s.services.length + '):'
      ];
      s.services.forEach(function (svc) {
        lines.push('  - ' + shortUuid(svc.uuid) + ' (' + svc.uuid + ')' + (svc.characteristics && svc.characteristics.length ? ' [' + svc.characteristics.map(shortUuid).join(', ') + ']' : ''));
      });
      lines.push('Log:');
      s.diagLog.forEach(function (entry) {
        lines.push('  ' + entry.ts + ' [' + entry.tag + '] ' + entry.message);
      });
      return lines.join('\n');
    }

    return {
      connect: connect,
      disconnect: disconnect,
      requestControl: requestControl,
      startResume: startResume,
      setTargetResistance: setTargetResistance,
      setTargetWatts: setTargetWatts,
      clearLog: clearLog,
      formatDiagnosticReport: formatDiagnosticReport,
      getState: function () { return Object.assign({}, s, { telemetry: Object.assign({}, s.telemetry), services: s.services.slice(), diagLog: s.diagLog.slice() }); },
      subscribe: function (fn) {
        listeners.push(fn);
        return function () { listeners = listeners.filter(function (x) { return x !== fn; }); };
      }
    };
  }

  var singleton = null;
  function getBike() {
    if (!singleton) singleton = createBikeController();
    return singleton;
  }

  var api = {
    FTMS_SERVICE_UUID: FTMS_SERVICE_UUID,
    FTMS_FEATURE_UUID: FTMS_FEATURE_UUID,
    FTMS_INDOOR_BIKE_DATA_UUID: FTMS_INDOOR_BIKE_DATA_UUID,
    FTMS_RESISTANCE_RANGE_UUID: FTMS_RESISTANCE_RANGE_UUID,
    FTMS_POWER_RANGE_UUID: FTMS_POWER_RANGE_UUID,
    FTMS_CONTROL_POINT_UUID: FTMS_CONTROL_POINT_UUID,
    PREFS_KEY: PREFS_KEY,
    ACK_KEY: ACK_KEY,
    PRESETS: PRESETS,
    DEFAULT_PREFS: DEFAULT_PREFS,
    shortUuid: shortUuid,
    bytesToHex: bytesToHex,
    parseFeatures: parseFeatures,
    parseResistanceRange: parseResistanceRange,
    parsePowerRange: parsePowerRange,
    parseIndoorBikeData: parseIndoorBikeData,
    parseControlPointResponse: parseControlPointResponse,
    encodeRequestControl: encodeRequestControl,
    encodeStartResume: encodeStartResume,
    encodeStopPause: encodeStopPause,
    encodeTargetPower: encodeTargetPower,
    encodeTargetResistance: encodeTargetResistance,
    resolveResistanceEncoding: resolveResistanceEncoding,
    getPrefs: getPrefs,
    setPrefs: setPrefs,
    isAckAccepted: isAckAccepted,
    setAckAccepted: setAckAccepted,
    isSupported: isSupported,
    createBikeController: createBikeController,
    getBike: getBike
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BikeFTMS = api;
})(typeof window !== 'undefined' ? window : globalThis);
