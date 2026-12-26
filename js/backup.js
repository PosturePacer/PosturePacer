// Backup/återställning av all appdata + begäran om beständig lagring. Ren JS, körbar i Node.
(function (root) {
  'use strict';

  // Endast permanent data. Pågående pass (chop_timer_v1, chop_hr_session_v1), AI-samtycke (pots_ai_privacy_ack_v1) och hemlig Gemini-nyckel (pots_gemini_key_v1) tas inte med.
  var KEYS = ['pots_v109', 'chop_v1', 'adapt_v1', 'base_v1', 'hr_log_v1', 'hr_prefs_v1', 'hr_last_device_v1', 'bike_prefs_v1', 'pots_lang_v1', 'pots_theme_v1', 'breathing_v1'];
  var PLAIN_KEYS = {
    pots_lang_v1: function (v) { return v === 'sv' || v === 'en'; },
    pots_theme_v1: function (v) { return v === 'nordic' || v === 'daylight' || v === 'midnight'; }
  };
  var META_KEY = 'pots_backup_meta';
  var APP = 'posturepacer-backup';
  var LEGACY_APP = 'pots-pro-backup'; // äldre filer accepteras vid import
  function isBackupApp(a) { return a === APP || a === LEGACY_APP; }

  function store(s) { return s || root.localStorage; }

  function exportAll(s, nowIso) {
    var data = {};
    KEYS.forEach(function (k) { var v = store(s).getItem(k); if (v != null) data[k] = v; });
    return { app: APP, version: 1, exportedAt: nowIso || new Date().toISOString(), data: data };
  }

  function tr(sv, en) { return (root.I18N && root.I18N.isEn && root.I18N.isEn()) ? en : sv; }

  // Returnerar { ok, error, restored }. Skriver inget om något är ogiltigt.
  function importAll(s, obj) {
    if (!obj || !isBackupApp(obj.app) || !obj.data || typeof obj.data !== 'object') return { ok: false, error: tr('Filen är inte en PosturePacer-backup.', 'This file is not a PosturePacer backup.') };
    var keys = Object.keys(obj.data).filter(function (k) { return KEYS.indexOf(k) !== -1; });
    if (!keys.length) return { ok: false, error: tr('Backupen innehåller ingen data.', 'The backup contains no data.') };
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (PLAIN_KEYS[k]) {
        if (!PLAIN_KEYS[k](obj.data[k])) return { ok: false, error: tr('Skadad data i ' + k + '.', 'Corrupted data in ' + k + '.') };
      } else {
        try { JSON.parse(obj.data[k]); } catch (e) { return { ok: false, error: tr('Skadad data i ' + k + '.', 'Corrupted data in ' + k + '.') }; }
      }
    }
    keys.forEach(function (k) { store(s).setItem(k, obj.data[k]); });
    syncToNative(s);
    return { ok: true, restored: keys };
  }

  function getMeta(s) { try { return JSON.parse(store(s).getItem(META_KEY)) || {}; } catch (e) { return {}; } }
  function markBackedUp(s, nowIso) { store(s).setItem(META_KEY, JSON.stringify({ lastBackupAt: nowIso || new Date().toISOString() })); syncToNative(s); }
  function hasData(s) { return KEYS.some(function (k) { return store(s).getItem(k) != null; }); }

  // Dagar sedan senaste backup; null om aldrig. Utan backup räknas från första gången påminnelsen sågs.
  function daysSinceBackup(s, now) {
    var m = getMeta(s);
    var from = m.lastBackupAt || m.firstSeenAt;
    if (!from) return null;
    return Math.floor(((now || Date.now()) - new Date(from).getTime()) / 86400000);
  }
  function noteFirstSeen(s, nowIso) {
    var m = getMeta(s);
    if (!m.firstSeenAt && !m.lastBackupAt && hasData(s)) { m.firstSeenAt = nowIso || new Date().toISOString(); store(s).setItem(META_KEY, JSON.stringify(m)); }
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
      var hasNonLangData = KEYS.some(function (k) { return k !== 'pots_lang_v1' && st.getItem(k) != null; });
      if (hasNonLangData) { syncToNative(st); return false; }
      var raw = ns.loadSnapshot();
      if (!raw) return false;
      var snap = JSON.parse(raw);
      if (!snap || typeof snap !== 'object') return false;
      var restored = false;
      KEYS.concat([META_KEY]).forEach(function (k) {
        if (typeof snap[k] === 'string' && (k !== 'pots_lang_v1' || st.getItem(k) == null)) { st.setItem(k, snap[k]); restored = true; }
      });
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

  var EXTRA_CLEAR_KEYS = ['pots_gemini_key_v1', 'pots_ai_privacy_ack_v1', 'chop_timer_v1', 'chop_hr_session_v1', 'pots_private_v1', 'pots_android_dismissed_vcode', 'pots_demo_seed_v1'];

  function clearAll(s) {
    var st = store(s);
    KEYS.concat([META_KEY]).concat(EXTRA_CLEAR_KEYS).forEach(function (k) {
      try { st.removeItem(k); } catch (e) {}
    });
    try {
      var dynKeys = [];
      if (st && typeof st.length === 'number' && typeof st.key === 'function') {
        for (var i = 0; i < st.length; i++) {
          var k = st.key(i);
          if (k && k.indexOf('chop_routine_player_v1:') === 0) dynKeys.push(k);
        }
      } else if (st && st.m && typeof st.m === 'object') {
        Object.keys(st.m).forEach(function (k) {
          if (k.indexOf('chop_routine_player_v1:') === 0) dynKeys.push(k);
        });
      }
      dynKeys.forEach(function (k) { try { st.removeItem(k); } catch (e) {} });
    } catch (e) {}
    var ns = nativeStorage();
    if (ns && typeof ns.clearSnapshot === 'function') {
      try { ns.clearSnapshot(); } catch (e) {}
    }
    return true;
  }

  var api = { KEYS: KEYS, exportAll: exportAll, importAll: importAll, clearAll: clearAll, markBackedUp: markBackedUp, daysSinceBackup: daysSinceBackup, noteFirstSeen: noteFirstSeen, needsReminder: needsReminder, hasData: hasData, requestPersist: requestPersist, syncToNative: syncToNative, restoreFromNativeIfEmpty: restoreFromNativeIfEmpty };
  root.POTSBackup = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
