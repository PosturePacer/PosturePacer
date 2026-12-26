// Pulslogg: lagring, jämförelse mot tidigare pass och export. Ren JS.
(function (root) {
  'use strict';

  var KEY = 'hr_log_v1';
  var PREFS_KEY = 'hr_prefs_v1';
  var MAX_ENTRIES = 500;
  var MAX_CURVES = 60;
  var DEFAULT_PREFS = { alerts: true, alertDelaySec: 15, maxHr: null, hideLiveHr: false };

  function store(s) { return s || (root.localStorage || null); }

  function readJSON(s, key, fallback) {
    try { var v = JSON.parse(store(s).getItem(key)); return v == null ? fallback : v; } catch (e) { return fallback; }
  }

  function isPlainObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

  function list(s) {
    var l = readJSON(s, KEY, []);
    return Array.isArray(l) ? l.filter(isPlainObj) : [];
  }

  function stripCurve(entry) {
    if (!entry || !entry.summary || !entry.summary.curve || !entry.summary.curve.length) return entry;
    var s2 = Object.assign({}, entry.summary);
    delete s2.curve;
    delete s2.labels;
    return Object.assign({}, entry, { summary: s2 });
  }

  function write(s, entries) {
    var list2 = entries.slice(0, MAX_ENTRIES).map(function (e, i) { return i < MAX_CURVES ? e : stripCurve(e); });
    var st = store(s);
    if (!st) return list2;
    // Vid fullt lager: rensa först äldsta kvarvarande kurvor innan hela pass tas bort.
    for (;;) {
      try {
        st.setItem(KEY, JSON.stringify(list2));
        if (root.POTSBackup && root.POTSBackup.syncToNative) root.POTSBackup.syncToNative(st);
        return list2;
      } catch (e) {
        var stripped = false;
        for (var i = list2.length - 1; i >= 0; i--) {
          if (list2[i] && list2[i].summary && list2[i].summary.curve && list2[i].summary.curve.length) {
            list2[i] = stripCurve(list2[i]);
            stripped = true;
            break;
          }
        }
        if (stripped) continue;
        if (list2.length <= 1) return list2;
        list2 = list2.slice(0, list2.length - 1);
      }
    }
  }

  // Sparar ett pass (senaste först). `info` = {code, kind, label, minutes, dayIdx, device, zones}.
  function save(s, info, summary, nowIso) {
    var date = nowIso || new Date().toISOString();
    var entry = Object.assign({ id: date + '#' + Math.random().toString(36).slice(2, 7), date: date }, info, { summary: summary });
    write(s, [entry].concat(list(s)));
    return entry;
  }

  function remove(s, id) { write(s, list(s).filter(function (e) { return e.id !== id; })); }

  function hasReliableCoverage(summary) {
    if (!summary || summary.coveragePct == null) return true;
    var minPct = (root.HR && root.HR.MIN_AGGREGATE_COVERAGE_PCT) || 60;
    return summary.coveragePct >= minPct;
  }

  function compare(entries, entry) {
    if (!entry || !entry.summary || !hasReliableCoverage(entry.summary)) return null;
    var older = entries.filter(function (e) {
      return e.id !== entry.id && e.date < entry.date && e.summary && e.summary.avg != null &&
        hasReliableCoverage(e.summary) &&
        (e.activity || 'cycling') === (entry.activity || 'cycling') &&
        (e.position || null) === (entry.position || null);
    });
    var prev = older.filter(function (e) { return entry.code && e.code === entry.code; })[0];
    var basis = 'code';
    if (!prev) { prev = older.filter(function (e) { return entry.kind && e.kind === entry.kind; })[0]; basis = 'kind'; }
    if (!prev) return null;
    var a = entry.summary, b = prev.summary;
    function d(x, y) { return x == null || y == null ? null : x - y; }
    return { prev: prev, basis: basis, dAvg: d(a.avg, b.avg), dMax: d(a.max, b.max), dInZone: d(a.inZonePct, b.inZonePct) };
  }

  // Jämför pulsen per zon mellan två pass, t.ex. Base Pace-snitt. Lägre puls vid samma ansträngning = bättre kondition.
  function compareZones(entry, prev) {
    var out = {};
    var a = (entry.summary && entry.summary.byZone) || {}, b = (prev.summary && prev.summary.byZone) || {};
    Object.keys(a).forEach(function (z) { if (b[z]) out[z] = { avg: a[z].avg, prevAvg: b[z].avg, d: a[z].avg - b[z].avg }; });
    return out;
  }

  function csvCell(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
    var t = v == null ? '' : String(v).replace(/\u0000/g, '');
    // Hindrar att kalkylprogram tolkar text (t.ex. Bluetooth-namn) som formel, även efter inledande blanksteg.
    if (/^[\s\u0000]*[=+\-@]|^[\t\r]/.test(t)) t = "'" + t;
    return /[",\r\n;]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
  }
  function csv(rows) { return rows.map(function (r) { return r.map(csvCell).join(','); }).join('\n') + '\n'; }

  function summaryCsv(entries) {
    var rows = [['datum', 'pass', 'kod', 'minuter', 'snitt_bpm', 'max_bpm', 'min_bpm', 'procent_i_zon', 'tackning_procent', 'enhet']];
    entries.forEach(function (e) {
      var s = e.summary || {};
      rows.push([e.date, e.label, e.code, e.minutes, s.avg, s.max, s.min, s.inZonePct, s.coveragePct, e.device]);
    });
    return csv(rows);
  }

  function curveCsv(entries) {
    var rows = [['datum', 'kod', 'sekund', 'bpm', 'zon', 'status', 'ovning_set']];
    entries.forEach(function (e) {
      var labels = e.summary && Array.isArray(e.summary.labels) ? e.summary.labels : null;
      ((e.summary && e.summary.curve) || []).forEach(function (c) {
        var lbl = labels && c.length >= 5 && c[4] != null ? (labels[c[4]] || '') : '';
        rows.push([e.date, e.code, c[0], c[1], c[2], c[3], lbl]);
      });
    });
    return csv(rows);
  }

  function jsonExport(entries) { return JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), entries: entries }, null, 1); }

  function getPrefs(s) {
    var raw = readJSON(s, PREFS_KEY, {});
    var src = isPlainObj(raw) ? raw : {};
    var delay = Number(src.alertDelaySec);
    var maxHr = src.maxHr == null || src.maxHr === '' ? NaN : Number(src.maxHr);
    return {
      alerts: typeof src.alerts === 'boolean' ? src.alerts : DEFAULT_PREFS.alerts,
      alertDelaySec: Number.isFinite(delay) && delay >= 1 ? Math.round(delay) : DEFAULT_PREFS.alertDelaySec,
      maxHr: Number.isFinite(maxHr) && maxHr >= 100 && maxHr <= 230 ? Math.round(maxHr) : null,
      hideLiveHr: typeof src.hideLiveHr === 'boolean' ? src.hideLiveHr : DEFAULT_PREFS.hideLiveHr
    };
  }
  function setPrefs(s, patch) {
    var p = Object.assign(getPrefs(s), patch);
    try {
      var st = store(s);
      if (st) {
        st.setItem(PREFS_KEY, JSON.stringify(p));
        if (root.POTSBackup && root.POTSBackup.syncToNative) root.POTSBackup.syncToNative(st);
      }
    } catch (e) {}
    return p;
  }

  var api = {
    log: { KEY: KEY, MAX_ENTRIES: MAX_ENTRIES, MAX_CURVES: MAX_CURVES, list: list, save: save, remove: remove, compare: compare, compareZones: compareZones, summaryCsv: summaryCsv, curveCsv: curveCsv, jsonExport: jsonExport, getPrefs: getPrefs, setPrefs: setPrefs }
  };
  root.HR = Object.assign(root.HR || {}, api);
  if (typeof module !== 'undefined' && module.exports) module.exports = root.HR;
})(typeof window !== 'undefined' ? window : globalThis);
