// Backup/återställning av all appdata + begäran om beständig lagring. Ren JS, körbar i Node.
(function (root) {
  'use strict';

  // Endast permanent data. Pågående pass (chop_timer_v1, chop_hr_session_v1), lokala samtycken (pots_ai_privacy_ack_v1, bike_exp_ack_v1) och hemlig Gemini-nyckel (pots_gemini_key_v1) tas inte med.
  var KEYS = ['pots_v109', 'chop_v1', 'adapt_v1', 'base_v1', 'hr_log_v1', 'hr_prefs_v1', 'hr_last_device_v1', 'bike_prefs_v1', 'pots_lang_v1', 'pots_theme_v1', 'breathing_v1'];
  var PLAIN_KEYS = {
    pots_lang_v1: function (v) { return v === 'sv' || v === 'en'; },
    pots_theme_v1: function (v) { return v === 'nordic' || v === 'daylight' || v === 'midnight'; }
  };
  var JSON_ARRAY_KEYS = { hr_log_v1: true };
  var PREF_KEYS = { pots_lang_v1: true, pots_theme_v1: true };
  var EPHEMERAL_SESSION_KEYS = ['chop_timer_v1', 'chop_hr_session_v1'];
  var ROUTINE_PREFIX = 'chop_routine_player_v1:';
  var META_KEY = 'pots_backup_meta';
  var APP = 'posturepacer-backup';
  var LEGACY_APP = 'pots-pro-backup'; // äldre filer accepteras vid import
  function isBackupApp(a) { return a === APP || a === LEGACY_APP; }
  function isPlainObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function safeParse(v) { try { return JSON.parse(v); } catch (e) { return undefined; } }

  function validateKeyValue(k, v) {
    if (typeof v !== 'string') return false;
    if (PLAIN_KEYS[k]) return !!PLAIN_KEYS[k](v);
    var parsed;
    try { parsed = JSON.parse(v); } catch (e) { return false; }
    if (JSON_ARRAY_KEYS[k]) return Array.isArray(parsed);
    return isPlainObject(parsed);
  }

  function listRoutineKeys(st) {
    var dynKeys = [];
    if (!st) return dynKeys;
    try {
      if (typeof st.length === 'number' && typeof st.key === 'function') {
        for (var i = 0; i < st.length; i++) {
          var k = st.key(i);
          if (k && k.indexOf(ROUTINE_PREFIX) === 0) dynKeys.push(k);
        }
      } else if (st.m && typeof st.m === 'object') {
        Object.keys(st.m).forEach(function (k) {
          if (k.indexOf(ROUTINE_PREFIX) === 0) dynKeys.push(k);
        });
      }
    } catch (e) {}
    return dynKeys;
  }

  function store(s) { return s || root.localStorage; }

  function exportAll(s, nowIso) {
    var st = store(s), data = {};
    KEYS.forEach(function (k) {
      var v = null;
      try { v = st.getItem(k); } catch (e) { return; }
      if (v != null && validateKeyValue(k, v)) data[k] = v;
    });
    return { app: APP, version: 1, exportedAt: nowIso || new Date().toISOString(), data: data };
  }

  function tr(sv, en) { return (root.I18N && root.I18N.isEn && root.I18N.isEn()) ? en : sv; }

  // Returnerar { ok, error, restored }. Skriver inget om något är ogiltigt.
  function importAll(s, obj) {
    if (!obj || !isBackupApp(obj.app) || !isPlainObject(obj.data)) return { ok: false, error: tr('Filen är inte en PosturePacer-backup.', 'This file is not a PosturePacer backup.') };
    var keys = Object.keys(obj.data).filter(function (k) { return KEYS.indexOf(k) !== -1; });
    if (!keys.length) return { ok: false, error: tr('Backupen innehåller ingen data.', 'The backup contains no data.') };
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (!validateKeyValue(k, obj.data[k])) return { ok: false, error: tr('Skadad data i ' + k + '.', 'Corrupted data in ' + k + '.') };
    }
    var st = store(s);
    var routineKeys = listRoutineKeys(st);
    var snapshot = {};
    KEYS.concat(EPHEMERAL_SESSION_KEYS).concat(routineKeys).forEach(function (rk) {
      try { snapshot[rk] = st.getItem(rk); } catch (e) { snapshot[rk] = null; }
    });
    var keySet = {};
    keys.forEach(function (k) { keySet[k] = true; });
    EPHEMERAL_SESSION_KEYS.concat(routineKeys).forEach(function (ek) {
      try { st.removeItem(ek); } catch (e) {}
    });
    KEYS.forEach(function (rk) {
      if (!keySet[rk] && !PREF_KEYS[rk]) {
        try { st.removeItem(rk); } catch (e) {}
      }
    });
    try {
      keys.forEach(function (k) { st.setItem(k, obj.data[k]); });
    } catch (e) {
      KEYS.concat(EPHEMERAL_SESSION_KEYS).forEach(function (rk) {
        try { st.removeItem(rk); } catch (err) {}
      });
      Object.keys(snapshot).forEach(function (rk) {
        if (snapshot[rk] != null) {
          try { st.setItem(rk, snapshot[rk]); } catch (err) {}
        }
      });
      return { ok: false, error: tr('Lagringsutrymmet räcker inte för att återställa backupen. Frigör utrymme och försök igen.', 'Not enough storage space to restore the backup. Free up space and try again.') };
    }
    syncToNative(st);
    if (keySet.pots_theme_v1) {
      var ns = nativeStorage();
      if (ns && typeof ns.setTheme === 'function') {
        try { ns.setTheme(obj.data.pots_theme_v1); } catch (e) {}
      }
    }
    return { ok: true, restored: keys };
  }

  function getMeta(s) {
    try {
      var parsed = JSON.parse(store(s).getItem(META_KEY));
      return isPlainObject(parsed) ? parsed : {};
    } catch (e) { return {}; }
  }
  function markBackedUp(s, nowIso) {
    var st = store(s);
    try { st.setItem(META_KEY, JSON.stringify({ lastBackupAt: nowIso || new Date().toISOString() })); } catch (e) {}
    syncToNative(st);
  }
  function hasData(s) {
    var st = store(s);
    return KEYS.some(function (k) {
      if (PREF_KEYS[k]) return false;
      try { return st.getItem(k) != null; } catch (e) { return false; }
    });
  }

  // Dagar sedan senaste backup; null om aldrig. Utan backup räknas från första gången påminnelsen sågs.
  function daysSinceBackup(s, now) {
    var m = getMeta(s);
    var from = m.lastBackupAt || m.firstSeenAt;
    if (!from) return null;
    var ts = new Date(from).getTime();
    if (!Number.isFinite(ts)) return null;
    return Math.floor(((now || Date.now()) - ts) / 86400000);
  }
  function noteFirstSeen(s, nowIso) {
    var m = getMeta(s);
    if (!m.firstSeenAt && !m.lastBackupAt && hasData(s)) {
      m.firstSeenAt = nowIso || new Date().toISOString();
      try { store(s).setItem(META_KEY, JSON.stringify(m)); } catch (e) {}
    }
  }
  function needsReminder(s, days, now) {
    if (!hasData(s)) return false;
    var d = daysSinceBackup(s, now);
    return d != null && d >= (days == null ? 14 : days);
  }

  function nativeStorage() {
    return (root && root.AndroidStorage) || (typeof window !== 'undefined' && window.AndroidStorage) || null;
  }

  function syncToNative(s) {
    var ns = nativeStorage();
    if (!ns || typeof ns.saveSnapshot !== 'function') return;
    try {
      var st = store(s), snap = {};
      KEYS.concat([META_KEY]).forEach(function (k) {
        var v = st.getItem(k);
        if (v != null) snap[k] = v;
      });
      if (Object.keys(snap).length) ns.saveSnapshot(JSON.stringify(snap));
    } catch (e) {}
  }

  function restoreFromNativeIfEmpty(s) {
    var ns = nativeStorage();
    if (!ns || typeof ns.loadSnapshot !== 'function') return false;
    try {
      var st = store(s);
      var hasNonPrefData = KEYS.some(function (k) { return !PREF_KEYS[k] && st.getItem(k) != null; });
      if (hasNonPrefData) { syncToNative(st); return false; }
      var raw = ns.loadSnapshot();
      if (!raw) return false;
      var snap = JSON.parse(raw);
      if (!isPlainObject(snap)) return false;
      var restored = false, restoredTheme = null;
      KEYS.concat([META_KEY]).forEach(function (k) {
        var valid = k === META_KEY
          ? (typeof snap[k] === 'string' && isPlainObject(safeParse(snap[k])))
          : validateKeyValue(k, snap[k]);
        if (valid && (k !== 'pots_lang_v1' || st.getItem(k) == null)) {
          st.setItem(k, snap[k]);
          restored = true;
          if (k === 'pots_theme_v1') restoredTheme = snap[k];
        }
      });
      if (restoredTheme && typeof ns.setTheme === 'function') {
        try { ns.setTheme(restoredTheme); } catch (e) {}
      }
      return restored;
    } catch (e) { return false; }
  }

  // Auto-återställ från native Android-lagring vid sidladdning om WebView-lagringen skulle vara tom
  if (typeof window !== 'undefined' && window.localStorage) {
    restoreFromNativeIfEmpty(window.localStorage);
  }

  // Ber webbläsaren markera lagringen som beständig (skyddar mot automatisk rensning).
  async function requestPersist() {
    syncToNative();
    var st = root.navigator && root.navigator.storage;
    if (!st || !st.persist) return { supported: false, persisted: false };
    try {
      var already = st.persisted ? await st.persisted() : false;
      return { supported: true, persisted: already || (await st.persist()) };
    } catch (e) { return { supported: true, persisted: false }; }
  }

  var EXTRA_CLEAR_KEYS = ['pots_gemini_key_v1', 'pots_ai_privacy_ack_v1', 'bike_exp_ack_v1', 'chop_timer_v1', 'chop_hr_session_v1', 'pots_private_v1', 'pots_android_dismissed_vcode', 'pots_demo_seed_v1'];

  function pruneRoutineSnapshots(s, keepIds) {
    var st = store(s), keepSet = {}, pruned = 0;
    if (Array.isArray(keepIds)) {
      keepIds.forEach(function (id) { if (id) keepSet[String(id)] = true; });
    } else if (isPlainObject(keepIds)) {
      Object.keys(keepIds).forEach(function (id) { if (keepIds[id]) keepSet[id] = true; });
    }
    listRoutineKeys(st).forEach(function (k) {
      var sid = k.slice(ROUTINE_PREFIX.length);
      if (!keepSet[sid]) {
        try { st.removeItem(k); pruned++; } catch (e) {}
      }
    });
    return pruned;
  }

  function clearAll(s) {
    var st = store(s);
    KEYS.concat([META_KEY]).concat(EXTRA_CLEAR_KEYS).forEach(function (k) {
      try { st.removeItem(k); } catch (e) {}
    });
    listRoutineKeys(st).forEach(function (k) { try { st.removeItem(k); } catch (e) {} });
    var ns = nativeStorage();
    if (ns && typeof ns.clearSnapshot === 'function') {
      try { ns.clearSnapshot(); } catch (e) {}
    }
    return true;
  }

  var api = { KEYS: KEYS, EXTRA_CLEAR_KEYS: EXTRA_CLEAR_KEYS, exportAll: exportAll, importAll: importAll, clearAll: clearAll, pruneRoutineSnapshots: pruneRoutineSnapshots, markBackedUp: markBackedUp, daysSinceBackup: daysSinceBackup, noteFirstSeen: noteFirstSeen, needsReminder: needsReminder, hasData: hasData, requestPersist: requestPersist, syncToNative: syncToNative, restoreFromNativeIfEmpty: restoreFromNativeIfEmpty };
  root.POTSBackup = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
