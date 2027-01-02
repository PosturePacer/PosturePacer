// Pulsband via Web Bluetooth (Polar H10 m.fl.). Ren JS, fungerar även i Node (parsern).
// Standardtjänst Heart Rate (0x180D), karakteristik Heart Rate Measurement (0x2A37).
(function (root) {
  'use strict';

  // Tolkar Heart Rate Measurement enligt Bluetooth SIG. `dv` är en DataView.
  function parseHeartRate(dv) {
    if (!dv || typeof dv.byteLength !== 'number' || dv.byteLength < 2) {
      return { bpm: 0, contact: null, rr: [], rrMs: [], hasRR: false };
    }
    var flags = dv.getUint8(0);
    var is16 = (flags & 0x01) !== 0;
    var contactSupported = (flags & 0x04) !== 0;
    var hasEnergy = (flags & 0x08) !== 0;
    var hasRR = (flags & 0x10) !== 0;
    var contact = contactSupported ? (flags & 0x02) !== 0 : null;
    if (is16 && dv.byteLength < 3) {
      return { bpm: 0, contact: contact, rr: [], rrMs: [], hasRR: false };
    }
    var o = 1;
    var bpm = is16 ? dv.getUint16(o, true) : dv.getUint8(o);
    o += is16 ? 2 : 1;
    if (hasEnergy) o += 2;
    var rr = [];
    var rrMs = [];
    if (hasRR) {
      while (o + 1 < dv.byteLength) {
        var exact = dv.getUint16(o, true) * 1000 / 1024; // 1/1024 s -> ms
        rrMs.push(exact);
        rr.push(Math.round(exact));
        o += 2;
      }
    }
    return { bpm: bpm, contact: contact, rr: rr, rrMs: rrMs, hasRR: hasRR };
  }

  var HR_SERVICE = 'heart_rate';
  var HR_CHAR = 'heart_rate_measurement';
  var LAST_DEV_KEY = 'hr_last_device_v1';

  function nativeBle() {
    return (root && root.AndroidBle) || (typeof window !== 'undefined' && window.AndroidBle) || null;
  }

  function readLastDevice(s) {
    try {
      var st = s || (root && root.localStorage);
      if (!st) return null;
      var raw = st.getItem(LAST_DEV_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
      var id = typeof parsed.id === 'string' ? parsed.id : null;
      var name = typeof parsed.name === 'string' ? parsed.name : null;
      return (id !== null || name !== null) ? { id: id, name: name } : null;
    } catch (e) { return null; }
  }

  function writeLastDevice(s, dev) {
    try {
      var st = s || (root && root.localStorage);
      if (!st) return;
      if (!dev) st.removeItem(LAST_DEV_KEY);
      else st.setItem(LAST_DEV_KEY, JSON.stringify({ id: dev.id || null, name: dev.name || null }));
      if (root && root.POTSBackup && typeof root.POTSBackup.syncToNative === 'function') {
        root.POTSBackup.syncToNative(st);
      }
    } catch (e) {}
  }

  function isSupported() {
    var nb = nativeBle();
    if (nb && typeof nb.isSupported === 'function') {
      try { return !!nb.isSupported(); } catch (e) {}
    }
    return !!(root.navigator && root.navigator.bluetooth);
  }

  // En enda delad monitor. Status: unsupported | idle | connecting | connected | reconnecting | error
  function createMonitor(opts) {
    opts = opts || {};
    var bt = opts.bluetooth || (root.navigator && root.navigator.bluetooth);
    var nb = opts.bluetooth ? null : nativeBle();
    var storage = opts.storage || null;
    var now = opts.now || function () { return Date.now(); };
    var maxRetries = opts.maxRetries == null ? 8 : opts.maxRetries;
    var wait = opts.wait || function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

    var listeners = [];
    var packetSeq = 0;
    var s = {
      status: (bt || nb) ? 'idle' : 'unsupported',
      bpm: null, ts: null, contact: null, rr: [], rrMs: [], hasRR: false, packetSeq: 0,
      rawPacket: null,
      deviceName: null, battery: null, error: null
    };
    var device = null, char = null, manual = false, retryRun = 0, connectGen = 0, boundDevice = null;

    if (nb && typeof window !== 'undefined') {
      window.__onNativeBle = function (msg) {
        if (!msg) return;
        if (manual && (msg.packet || msg.status === 'reconnecting' || msg.status === 'connected')) return;
        if (msg.packet) {
          try {
            var bin = atob(msg.packet);
            var buf = new ArrayBuffer(bin.length);
            var u8 = new Uint8Array(buf);
            for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
            var p = parseHeartRate(new DataView(buf));
            if (p.bpm) emit({ bpm: p.bpm, ts: now(), contact: p.contact, rr: p.rr, rrMs: p.rrMs, hasRR: p.hasRR, rawPacket: msg.packet, packetSeq: ++packetSeq });
          } catch (e) {}
          return;
        }
        emit(msg);
      };
    }

    function emit(extra) {
      if (extra) for (var k in extra) s[k] = extra[k];
      var snap = Object.assign({}, s);
      listeners.slice().forEach(function (l) { try { l(snap); } catch (e) {} });
    }

    function detachChar() {
      try { if (char && typeof char.removeEventListener === 'function') char.removeEventListener('characteristicvaluechanged', onValue); } catch (e) {}
      char = null;
    }

    function unbindDisconnect() {
      try { if (boundDevice && typeof boundDevice.removeEventListener === 'function') boundDevice.removeEventListener('gattserverdisconnected', onDisconnected); } catch (e) {}
      boundDevice = null;
    }

    function onValue(ev) {
      var p = parseHeartRate(ev.target.value);
      if (!p.bpm) return; // 0 = ingen giltig mätning
      emit({ bpm: p.bpm, ts: now(), contact: p.contact, rr: p.rr, rrMs: p.rrMs, hasRR: p.hasRR, rawPacket: null, packetSeq: ++packetSeq });
    }

    function onDisconnected(ev) {
      if (ev && ev.target && device && ev.target !== device) return;
      detachChar();
      if (manual) return;
      emit({ status: 'reconnecting', bpm: null, rr: [], rrMs: [], hasRR: false });
      reconnectLoop();
    }

    function bindDisconnect(dev) {
      if (!dev || boundDevice === dev || typeof dev.addEventListener !== 'function') return;
      if (boundDevice) unbindDisconnect();
      dev.addEventListener('gattserverdisconnected', onDisconnected);
      boundDevice = dev;
    }

    async function attach(target) {
      var dev = target || device;
      var server = await dev.gatt.connect();
      var svc = await server.getPrimaryService(HR_SERVICE);
      detachChar();
      char = await svc.getCharacteristic(HR_CHAR);
      char.addEventListener('characteristicvaluechanged', onValue);
      await char.startNotifications();
      try {
        var bs = await server.getPrimaryService('battery_service');
        var bc = await bs.getCharacteristic('battery_level');
        var v = await bc.readValue();
        emit({ battery: v.getUint8(0) });
      } catch (e) { /* batteri är valfritt */ }
    }

    async function reconnectLoop() {
      var run = ++retryRun;
      for (var i = 0; i < maxRetries; i++) {
        await wait(Math.min(15000, 1000 * Math.pow(2, i)));
        if (manual || run !== retryRun) return;
        try {
          await attach();
          emit({ status: 'connected', error: null });
          return;
        } catch (e) { /* försök igen */ }
      }
      if (!manual && run === retryRun) emit({ status: 'error', error: (root.I18N && root.I18N.isEn && root.I18N.isEn()) ? 'Lost connection to heart rate monitor' : 'Tappade anslutningen till pulsmätaren' });
    }

    // Tyst återanslutning vid appstart till tidigare godkänd enhet (utan väljare eller felmeddelande).
    async function autoConnect() {
      if (manual || s.status !== 'idle') return false;
      if (nb && typeof nb.autoConnectHeartRate === 'function') {
        try { nb.autoConnectHeartRate(); return true; } catch (e) { return false; }
      }
      if (!bt) return false;
      var candidates = [];
      if (device) {
        candidates = [device];
      } else if (typeof bt.getDevices === 'function') {
        try {
          var devs = await bt.getDevices();
          if (Array.isArray(devs) && devs.length) {
            var last = readLastDevice(storage);
            candidates = devs.slice().sort(function (a, b) {
              var aMatch = last && ((last.id && a.id === last.id) || (last.name && a.name === last.name)) ? 1 : 0;
              var bMatch = last && ((last.id && b.id === last.id) || (last.name && b.name === last.name)) ? 1 : 0;
              return bMatch - aMatch;
            });
          }
        } catch (e) { return false; }
      }
      for (var i = 0; i < candidates.length; i++) {
        if (manual || s.status !== 'idle') return false;
        var cand = candidates[i];
        try {
          await attach(cand);
          if (manual) {
            detachChar();
            try { if (cand.gatt && cand.gatt.connected) cand.gatt.disconnect(); } catch (e2) {}
            return false;
          }
          device = cand;
          bindDisconnect(device);
          writeLastDevice(storage, device);
          emit({ status: 'connected', deviceName: device.name || ((root.I18N && root.I18N.isEn && root.I18N.isEn()) ? 'Heart rate monitor' : 'Pulsmätare'), error: null });
          return true;
        } catch (e) { /* tyst fall-back till nästa kandidat eller idle */ }
      }
      return false;
    }

    // Måste anropas från en knapptryckning (krav i webbläsaren).
    async function connect() {
      if (nb && typeof nb.connectHeartRate === 'function') {
        manual = false;
        nb.connectHeartRate();
        return true;
      }
      if (!bt) { emit({ status: 'unsupported' }); return false; }
      manual = false;
      retryRun++;
      var gen = ++connectGen;
      emit({ status: 'connecting', error: null });
      try {
        if (!device) {
          var selected = await bt.requestDevice({
            filters: [{ services: [HR_SERVICE] }],
            optionalServices: ['battery_service']
          });
          if (manual || gen !== connectGen) {
            detachChar();
            try { if (selected && selected.gatt && selected.gatt.connected) selected.gatt.disconnect(); } catch (e2) {}
            return false;
          }
          device = selected;
          bindDisconnect(device);
        }
        await attach();
        if (manual || gen !== connectGen) {
          detachChar();
          try { if (device && device.gatt && device.gatt.connected) device.gatt.disconnect(); } catch (e2) {}
          return false;
        }
        writeLastDevice(storage, device);
        emit({ status: 'connected', deviceName: device.name || ((root.I18N && root.I18N.isEn && root.I18N.isEn()) ? 'Heart rate monitor' : 'Pulsmätare') });
        return true;
      } catch (e) {
        if (manual || gen !== connectGen) return false;
        var cancelled = e && e.name === 'NotFoundError';
        emit({ status: cancelled ? 'idle' : 'error', error: cancelled ? null : (e && e.message) || String(e) });
        return false;
      }
    }

    function disconnect() {
      manual = true;
      retryRun++;
      connectGen++;
      if (nb && typeof nb.disconnectHeartRate === 'function') {
        try { nb.disconnectHeartRate(); } catch (e) {}
        emit({ status: 'idle', bpm: null, ts: null, rr: [], rrMs: [], hasRR: false });
        return;
      }
      detachChar();
      try { if (device && device.gatt && device.gatt.connected) device.gatt.disconnect(); } catch (e) {}
      emit({ status: bt ? 'idle' : 'unsupported', bpm: null, ts: null, rr: [], rrMs: [], hasRR: false });
    }

    // Glöm vald enhet så att väljaren visas igen vid nästa anslutning.
    function forget() {
      var prev = device;
      disconnect();
      unbindDisconnect();
      device = null;
      writeLastDevice(storage, null);
      try { if (prev && typeof prev.forget === 'function') prev.forget(); } catch (e) {}
      emit({ deviceName: null, battery: null });
    }

    function subscribe(fn) {
      listeners.push(fn);
      fn(Object.assign({}, s));
      return function () { listeners = listeners.filter(function (l) { return l !== fn; }); };
    }

    return { connect: connect, autoConnect: autoConnect, disconnect: disconnect, forget: forget, subscribe: subscribe, getState: function () { return Object.assign({}, s); } };
  }

  var shared = null;
  function getMonitor() { return shared || (shared = createMonitor()); }

  var api = { parseHeartRate: parseHeartRate, createMonitor: createMonitor, getMonitor: getMonitor, isSupported: isSupported, readLastDevice: readLastDevice };
  root.HR = Object.assign(root.HR || {}, api);
  if (typeof module !== 'undefined' && module.exports) module.exports = root.HR;
})(typeof window !== 'undefined' ? window : globalThis);
