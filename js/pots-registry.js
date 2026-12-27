/*
 * PosturePacer – register för övningar och pass (window.POTS). Ren JS utan beroenden, körs även i Node (tests).
 *
 *   POTS.registerExercises({ id: {...} })   lägger till övningar (kastar vid dubblett-id)
 *   POTS.registerPass({ id, name, ids, ... }) lägger till ett pass i startsidans lista
 *   POTS.resolveExercise(ex, level)          tillämpar ex.progression för vald Träningsnivå
 *   POTS.estimateSeconds(ids, exercises, o)  beräknar passets längd (speglar motorn i index.html)
 */
(function (root) {
  'use strict';

  var POTS = (root.POTS = root.POTS || {});
  var EXERCISE_BANK = {};
  var PASSES = [];
  var MAX_LEVEL = 8;
  var DEFAULT_LEVEL = 4;
  var LEVEL_SCALE_VERSION = 3;
  var LEVEL_MULT = { 1: 0.7, 2: 0.8, 3: 0.9, 4: 1.0, 5: 1.15, 6: 1.3, 7: 1.45, 8: 1.6 };
  var LEVEL_LABELS = {
    1: 'Lätt',
    2: 'Skonsam',
    3: 'Måttlig',
    4: 'Standard',
    5: 'Utmanande',
    6: 'Tung',
    7: 'Mycket tung',
    8: 'Max'
  };
  var LEGACY_LEVEL_MAP = { 1: 1, 2: 2, 3: 4, 4: 5, 5: 7 };
  var WEIGHTED_HARD_LEVEL = 5;

  var THERABAND_COLORS = [
    { id: 'gul', label: 'Gul', hint: 'Lätt', dot: 'bg-yellow-300' },
    { id: 'rod', label: 'Röd', hint: 'Medel', dot: 'bg-red-500' },
    { id: 'gron', label: 'Grön', hint: 'Tung', dot: 'bg-emerald-500' },
    { id: 'bla', label: 'Blå', hint: 'Extra tung', dot: 'bg-blue-500' },
    { id: 'svart', label: 'Svart', hint: 'Special tung', dot: 'bg-slate-600' },
    { id: 'silver', label: 'Silver', hint: 'Super tung', dot: 'bg-slate-300' },
    { id: 'guld', label: 'Guld', hint: 'Max', dot: 'bg-amber-400' }
  ];

  var MAX_WORKOUT_HISTORY = 500;

  POTS.EXERCISE_BANK = EXERCISE_BANK;
  POTS.PASSES = PASSES;
  POTS.MAX_LEVEL = MAX_LEVEL;
  POTS.MAX_WORKOUT_HISTORY = MAX_WORKOUT_HISTORY;
  POTS.DEFAULT_LEVEL = DEFAULT_LEVEL;
  POTS.LEVEL_SCALE_VERSION = LEVEL_SCALE_VERSION;
  POTS.LEVEL_MULT = LEVEL_MULT;
  POTS.LEVEL_LABELS = LEVEL_LABELS;
  POTS.WEIGHTED_HARD_LEVEL = WEIGHTED_HARD_LEVEL;
  POTS.THERABAND_COLORS = THERABAND_COLORS;

  POTS.clampLevel = function (level) {
    var n = Math.round(Number(level));
    if (!Number.isFinite(n)) return DEFAULT_LEVEL;
    return Math.min(MAX_LEVEL, Math.max(1, n));
  };

  POTS.migrateLevel = function (level, scaleVersion) {
    if (scaleVersion >= LEVEL_SCALE_VERSION) return POTS.clampLevel(level);
    var old = Math.round(Number(level));
    if (scaleVersion === 2 && Number.isFinite(old)) return POTS.clampLevel(old - 1);
    if (LEGACY_LEVEL_MAP[old]) return LEGACY_LEVEL_MAP[old];
    return DEFAULT_LEVEL;
  };

  POTS.registerExercises = function (map) {
    Object.keys(map).forEach(function (id) {
      if (EXERCISE_BANK[id]) throw new Error('POTS: övnings-id finns redan: ' + id);
      if (map[id].id !== id) throw new Error('POTS: nyckel och id skiljer sig: ' + id);
      EXERCISE_BANK[id] = map[id];
    });
  };

  POTS.registerPass = function (def) {
    if (PASSES.some(function (p) { return p.id === def.id || p.name === def.name; })) {
      throw new Error('POTS: pass finns redan: ' + def.id);
    }
    PASSES.push(def);
  };

  POTS.getPassById = function (id) {
    return PASSES.find(function (p) { return p.id === id; });
  };

  // Matchar både passets nuvarande namn och äldre namn som finns sparade i historiken.
  POTS.getPassByName = function (name) {
    return PASSES.find(function (p) {
      return p.name === name || (p.aliases || []).indexOf(name) !== -1;
    });
  };

  POTS.passIds = function (pass, settings) {
    var raw = typeof pass.ids === 'function' ? pass.ids(settings || {}) : pass.ids;
    if (!Array.isArray(raw)) return raw;
    var postures = settings && settings.allowedPostures;
    var noSeated = !!(postures && postures.sittande === false);
    if (noSeated && Array.isArray(pass.supineInserts) && pass.supineInserts.length) {
      var out = raw.slice();
      pass.supineInserts.forEach(function (ins) {
        if (!ins || !ins.id || out.indexOf(ins.id) !== -1) return;
        var idx = ins.after ? out.indexOf(ins.after) : -1;
        if (idx >= 0) out.splice(idx + 1, 0, ins.id);
        else out.push(ins.id);
      });
      return out;
    }
    if (noSeated && pass.supineCalfId && raw.indexOf(pass.supineCalfId) === -1) {
      return raw.concat([pass.supineCalfId]);
    }
    return raw;
  };

  POTS.isPassRemovable = function (pass) {
    return !!(pass && !pass.chopStrength);
  };

  POTS.isPassRemoved = function (pass, settings) {
    if (!POTS.isPassRemovable(pass)) return false;
    var removed = settings && settings.removedPassIds;
    return Array.isArray(removed) && removed.indexOf(pass.id) !== -1;
  };

  var PRIVATE_STORAGE_KEY = 'pots_private_v1';

  // Privat läge låser upp personliga rehabpass (privateOnly: true).
  // Kräver BÅDE svenskt läge (?lang=sv) OCH ?private=1 (sparas i localStorage). I Node-tester alltid aktivt.
  POTS.isPrivateMode = function () {
    if (typeof document === 'undefined') return true;
    var hasPrivateFlag = false;
    try {
      if (typeof window !== 'undefined' && window.location && window.location.search) {
        var params = new URLSearchParams(window.location.search);
        var p = params.get('private');
        if (p === '1' || p === 'true') {
          try { if (root.localStorage) root.localStorage.setItem(PRIVATE_STORAGE_KEY, '1'); } catch (e) {}
          hasPrivateFlag = true;
        } else if (p === '0' || p === 'false') {
          try { if (root.localStorage) root.localStorage.removeItem(PRIVATE_STORAGE_KEY); } catch (e) {}
          return false;
        }
      }
    } catch (e) {}
    if (!hasPrivateFlag) {
      try {
        hasPrivateFlag = !!(root.localStorage && root.localStorage.getItem(PRIVATE_STORAGE_KEY) === '1');
      } catch (e) {}
    }
    var isSv = !!(root.I18N && typeof root.I18N.getLang === 'function' && root.I18N.getLang() === 'sv');
    return hasPrivateFlag && isSv;
  };

  POTS.setPrivateMode = function (enabled) {
    try {
      if (root.localStorage) {
        if (enabled) root.localStorage.setItem(PRIVATE_STORAGE_KEY, '1');
        else root.localStorage.removeItem(PRIVATE_STORAGE_KEY);
      }
    } catch (e) {}
    return POTS.isPrivateMode();
  };

  POTS.isPassAvailable = function (pass) {
    if (!pass) return false;
    return !pass.privateOnly || POTS.isPrivateMode();
  };

  POTS.isPassVisibleOnHome = function (pass, settings) {
    if (!POTS.isPassAvailable(pass)) return false;
    if (POTS.isPassRemoved(pass, settings)) return false;
    var visibility = settings && settings.homePassVisibility;
    return visibility && typeof visibility[pass.id] === 'boolean'
      ? visibility[pass.id]
      : pass.showOnHome !== false;
  };

  POTS.allExerciseIds = function () {
    var set = {};
    PASSES.forEach(function (p) {
      var ids = typeof p.allIds === 'function' ? p.allIds() : POTS.passIds(p, {});
      ids.forEach(function (id) { set[id] = true; });
    });
    return Object.keys(set);
  };

  POTS.availableExerciseIds = function () {
    var set = {};
    PASSES.forEach(function (p) {
      if (!POTS.isPassAvailable(p)) return;
      var ids = typeof p.allIds === 'function' ? p.allIds() : POTS.passIds(p, {});
      ids.forEach(function (id) { set[id] = true; });
    });
    return Object.keys(set);
  };

  function pickAt(arr, idx) {
    return arr[Math.min(arr.length - 1, Math.max(0, idx))];
  }

  function clampTimingInt(val, min, max, fallback) {
    var n = Math.round(Number(val));
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  // Normaliserar användarens tidsjustering för en övning: { baseDuration, brakeTime, repPause }.
  POTS.normalizeTimingOverride = function (raw) {
    if (!raw || typeof raw !== 'object') return null;
    var hasDur = raw.baseDuration !== undefined && raw.baseDuration !== null && raw.baseDuration !== '';
    var hasBrake = raw.brakeTime !== undefined && raw.brakeTime !== null && raw.brakeTime !== '';
    var hasPause = raw.repPause !== undefined && raw.repPause !== null && raw.repPause !== '';
    if (!hasDur && !hasBrake && !hasPause) return null;
    var out = {};
    if (hasDur) out.baseDuration = clampTimingInt(raw.baseDuration, 1, 300, 5);
    if (hasBrake) {
      var maxBrake = hasDur ? Math.max(0, out.baseDuration - 1) : 299;
      out.brakeTime = clampTimingInt(raw.brakeTime, 0, maxBrake, 0);
    }
    if (hasPause) out.repPause = clampTimingInt(raw.repPause, 0, 60, 0);
    return out;
  };

  POTS.applyTimingOverride = function (ex, override) {
    if (!ex || !override) return ex;
    var norm = POTS.normalizeTimingOverride(override);
    if (!norm) return ex;
    var out = Object.assign({}, ex);
    var baseDur = norm.baseDuration !== undefined ? norm.baseDuration : (ex.baseDuration || 5);
    out.baseDuration = baseDur;
    out.fixedDuration = true;
    if (norm.brakeTime !== undefined) {
      out.brakeTime = Math.min(norm.brakeTime, Math.max(0, baseDur - 1));
    } else if (out.brakeTime !== undefined && out.brakeTime >= baseDur) {
      out.brakeTime = Math.max(0, baseDur - 1);
    }
    if (norm.repPause !== undefined) out.repPause = norm.repPause;
    return out;
  };

  POTS.applyTimingOverrides = function (exercises, overrides) {
    if (!exercises || !overrides || typeof overrides !== 'object') return exercises;
    var keys = Object.keys(overrides);
    if (!keys.length) return exercises;
    var out = Object.assign({}, exercises);
    keys.forEach(function (id) {
      if (out[id] && overrides[id]) out[id] = POTS.applyTimingOverride(out[id], overrides[id]);
    });
    return out;
  };

  // Grupperar unika övningar i ett pass för tidsjustering (CHOP vänster/höger-par delas via skipKey).
  POTS.groupPassExercisesForTiming = function (pass, exercises, settings) {
    if (!pass) return [];
    var bank = exercises || EXERCISE_BANK;
    var ids = typeof pass.allIds === 'function' ? pass.allIds() : POTS.passIds(pass, settings || {});
    var groups = [];
    var byKey = {};
    (ids || []).forEach(function (id) {
      var ex = bank[id];
      if (!ex) return;
      var key = (pass.chopStrength && ex.skipKey) ? ex.skipKey : id;
      if (!byKey[key]) {
        var g = { key: key, ids: [id], primaryId: id, isPair: false };
        byKey[key] = g;
        groups.push(g);
      } else if (byKey[key].ids.indexOf(id) === -1) {
        byKey[key].ids.push(id);
        byKey[key].isPair = byKey[key].ids.length > 1;
      }
    });
    return groups;
  };

  POTS.hasPassTimingOverride = function (pass, exercises, settings) {
    if (!pass || !settings) return false;
    if (pass.id === 'passLJ' && root.GroinPrep && settings.groinPrep) {
      var defs = root.GroinPrep.defaults;
      return Object.keys(defs).some(function (k) { return settings.groinPrep[k] !== defs[k]; });
    }
    var overrides = settings.exerciseTimingOverrides;
    if (!overrides || typeof overrides !== 'object') return false;
    var ids = typeof pass.allIds === 'function' ? pass.allIds() : POTS.passIds(pass, settings);
    return (ids || []).some(function (id) { return !!overrides[id]; });
  };

  // progression: { sets:[8], reps:[8], dur:[8], hard:{ minLevel, patch } } (index 0 = nivå 1)
  POTS.resolveExercise = function (ex, level, timingOverrides) {
    if (!ex) return ex;
    var out = ex;
    if (ex.progression) {
      var L = POTS.clampLevel(level);
      var p = ex.progression;
      out = Object.assign({}, ex);
      if (p.sets) out.sets = pickAt(p.sets, L - 1);
      if (p.reps) {
        var r = pickAt(p.reps, L - 1);
        out.reps = r;
        out.baseReps = r;
      }
      if (p.dur) out.baseDuration = pickAt(p.dur, L - 1);
      if (p.hard && L >= p.hard.minLevel) Object.assign(out, p.hard.patch);
    }
    if (timingOverrides && timingOverrides[ex.id]) {
      out = POTS.applyTimingOverride(out, timingOverrides[ex.id]);
    }
    return out;
  };

  POTS.resolveExercises = function (exercises, ids, level, timingOverrides) {
    var out = {};
    ids.forEach(function (id) { out[id] = POTS.resolveExercise(exercises[id], level, timingOverrides); });
    return out;
  };

  // --- VIKT- OCH THERABAND-LOGGNING ---
  POTS.loadKeyFor = function (ex) {
    if (!ex) return null;
    return ex.loadKey || ex.skipKey || ex.id || null;
  };

  POTS.loadModeFor = function (ex) {
    if (!ex) return null;
    if (ex.loadMode === 'weight' || ex.loadMode === 'band' || ex.loadMode === 'both') return ex.loadMode;
    if (ex.type === 'weighted') {
      var eqName = ex.equipment && ex.equipment.name ? String(ex.equipment.name) : '';
      if (/hantel|hantlar|vikt/i.test(eqName) && !/band/i.test(eqName)) return 'weight';
      if (/band|snodd/i.test(eqName)) return 'band';
      return 'weight';
    }
    return null;
  };

  POTS.findBandColor = function (bandIdOrLabel) {
    if (!bandIdOrLabel) return null;
    var needle = String(bandIdOrLabel).trim().toLowerCase();
    return THERABAND_COLORS.find(function (c) {
      return c.id === needle || c.label.toLowerCase() === needle;
    }) || null;
  };

  POTS.formatLoad = function (entry, opts) {
    if (!entry) return '';
    var includeNote = !!(opts && opts.includeNote);
    var note = includeNote && entry.note ? ' · ' + entry.note : '';
    if (entry.kind === 'weight') {
      var kg = Number(entry.kg);
      if (!Number.isFinite(kg) || kg <= 0) return '';
      var kgText = String(kg).replace('.', ',') + ' kg';
      var sideUnit = entry.sideUnit || 'hantel';
      return kgText + (entry.perSide ? ' / ' + sideUnit : '') + note;
    }
    if (entry.kind === 'band') {
      var c = POTS.findBandColor(entry.band);
      var label = c ? c.label + 't band' : String(entry.band || '').trim();
      if (c && c.id === 'bla') label = 'Blått band';
      if (c && c.id === 'rod') label = 'Rött band';
      if (c && c.id === 'svart') label = 'Svart band';
      if (c && c.id === 'silver') label = 'Silverband';
      if (c && c.id === 'guld') label = 'Guldband';
      return label ? label + note : '';
    }
    return '';
  };

  function localDayKey(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    if (root.DayBoundary) d = root.DayBoundary.shift(d);
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }

  POTS.recordLoad = function (loadsMap, key, entry, nowIso) {
    if (!key || !entry) return loadsMap || {};
    var date = nowIso || new Date().toISOString();
    var note = entry.note ? String(entry.note).trim().slice(0, 60) : '';
    var clean = null;
    if (entry.kind === 'weight') {
      var kg = Math.round(Number(entry.kg) * 10) / 10;
      if (!Number.isFinite(kg) || kg <= 0 || kg > 200) return loadsMap || {};
      clean = { kind: 'weight', kg: kg, perSide: !!entry.perSide, date: date };
      if (entry.perSide && entry.sideUnit && entry.sideUnit !== 'hantel') clean.sideUnit = String(entry.sideUnit).slice(0, 16);
      if (note) clean.note = note;
    } else if (entry.kind === 'band') {
      var band = String(entry.band || '').trim().slice(0, 40);
      if (!band) return loadsMap || {};
      var match = POTS.findBandColor(band);
      clean = { kind: 'band', band: match ? match.id : band, date: date };
      if (note) clean.note = note;
    } else {
      return loadsMap || {};
    }
    var base = loadsMap && typeof loadsMap === 'object' ? loadsMap : {};
    var prev = base[key] || { latest: null, history: [] };
    var prevHist = Array.isArray(prev.history) ? prev.history.slice() : [];
    var todayKey = localDayKey(date);
    if (prevHist.length && localDayKey(prevHist[0].date) === todayKey) {
      prevHist[0] = clean;
    } else {
      prevHist.unshift(clean);
    }
    var next = Object.assign({}, base);
    next[key] = { latest: clean, history: prevHist.slice(0, 10) };
    return next;
  };

  function isStrengthHrLog(l) {
    if (!l) return false;
    if (l.kind === 'strength' || l.code === 'strength') return true;
    if (!l.activity && l.summary && l.summary.byZone && l.summary.byZone.strength && Object.keys(l.summary.byZone).length === 1) return true;
    return false;
  }

  // --- DAGSSAMMANFATTNING (7-DAGARSVYN) ---
  POTS.matchHrLog = function (entry, hrLogs, claimedIds) {
    if (!entry || !Array.isArray(hrLogs) || !hrLogs.length) return null;
    if (entry.hrLogId) {
      var exact = hrLogs.find(function (l) { return l && l.id === entry.hrLogId; });
      if (exact) return exact;
    }
    var isCardio = !!(entry.activity || (entry.name && (entry.name.indexOf('CHOP:') === 0 || entry.name.indexOf('ADaPT:') === 0)));
    if (!isCardio || !entry.date) return null;
    var entryDay = localDayKey(entry.date);
    var entryMs = new Date(entry.date).getTime();
    if (!entryDay || isNaN(entryMs)) return null;
    var sameDay = hrLogs.filter(function (l) {
      if (!l || !l.date || localDayKey(l.date) !== entryDay) return false;
      if (claimedIds && l.id && claimedIds[l.id]) return false;
      if (isStrengthHrLog(l)) return false;
      return true;
    });
    if (!sameDay.length) return null;
    var best = null, bestDiff = Infinity;
    sameDay.forEach(function (l) {
      var diff = Math.abs(new Date(l.date).getTime() - entryMs);
      if (diff <= 15 * 60 * 1000 && diff < bestDiff) { best = l; bestDiff = diff; }
    });
    if (best) return best;
    var act = entry.activity || (entry.name.indexOf('Rodd') >= 0 ? 'rowing' : entry.name.indexOf('Crosstrainer') >= 0 ? 'cross' : entry.name.indexOf('Gång') >= 0 ? 'walking' : 'cycling');
    var byAct = sameDay.filter(function (l) { return (l.activity || 'cycling') === act; });
    return byAct.length === 1 ? byAct[0] : (sameDay.length === 1 ? sameDay[0] : null);
  };

  POTS.entryDurationInfo = function (entry, hrLog, exercises) {
    if (!entry) return null;
    if (entry.minutes != null && Number.isFinite(Number(entry.minutes)) && Number(entry.minutes) > 0) {
      return { minutes: Math.round(Number(entry.minutes)), estimated: false };
    }
    if (hrLog && hrLog.minutes != null && Number.isFinite(Number(hrLog.minutes)) && Number(hrLog.minutes) > 0) {
      return { minutes: Math.round(Number(hrLog.minutes)), estimated: false };
    }
    var pass = entry.name ? POTS.getPassByName(entry.name) : null;
    if (Array.isArray(entry.performedIds) && entry.performedIds.length > 0 && exercises) {
      var lvl = entry.level != null ? POTS.migrateLevel(entry.level, entry.levelMax ? LEVEL_SCALE_VERSION : 1) : DEFAULT_LEVEL;
      var opts = Object.assign({ level: lvl, isCardio: !!(pass && pass.cardio), isCoolDown: !!(pass && pass.id === 'passC') }, pass && pass.rest ? pass.rest : null);
      var mins = POTS.estimateMinutes(entry.performedIds, exercises, opts);
      if (mins > 0) return { minutes: mins, estimated: true };
    }
    if (pass && pass.duration) {
      var m = /(\d+)/.exec(String(pass.duration));
      if (m) return { minutes: parseInt(m[1], 10), estimated: true };
    }
    return null;
  };

  function cleanExerciseTitle(name) {
    return String(name || '')
      .replace(/\s*[–-]\s*(vänster|höger)$/i, '')
      .replace(/\s+(vänster|höger)(\s*\([^)]+\))?$/i, '$2')
      .trim();
  }

  POTS.loadsForDate = function (exerciseLoads, isoDate, exercises) {
    if (!exerciseLoads || !isoDate) return [];
    var dayKey = localDayKey(isoDate);
    if (!dayKey) return [];
    var bank = exercises || EXERCISE_BANK;
    var out = [];
    Object.keys(exerciseLoads).forEach(function (key) {
      var rec = exerciseLoads[key];
      if (!rec) return;
      var hist = Array.isArray(rec.history) ? rec.history : (rec.latest ? [rec.latest] : []);
      var match = hist.find(function (h) { return h && h.date && localDayKey(h.date) === dayKey; });
      if (!match) return;
      var ex = bank[key] || bank[key + '_v'] || Object.keys(bank).map(function (id) { return bank[id]; }).find(function (e) { return e && (e.loadKey === key || e.skipKey === key); });
      var label = ex ? cleanExerciseTitle(ex.name) : key;
      out.push({ key: key, label: label, entry: match });
    });
    return out;
  };

  POTS.summarizePerformedExercises = function (performedIds, exercises) {
    if (!Array.isArray(performedIds) || !performedIds.length) return [];
    var bank = exercises || EXERCISE_BANK;
    var groups = [], byKey = {};
    performedIds.forEach(function (id) {
      var ex = bank[id];
      if (!ex) return;
      var key = ex.skipKey || id.replace(/_[vh](_fri)?$/, '');
      var side = /_v(_fri)?$/.test(id) || /vänster/i.test(ex.name) ? 'V' : (/_h(_fri)?$/.test(id) || /höger/i.test(ex.name) ? 'H' : null);
      if (!byKey[key]) {
        var g = { key: key, name: cleanExerciseTitle(ex.name), sides: [] };
        byKey[key] = g;
        groups.push(g);
      }
      if (side && byKey[key].sides.indexOf(side) === -1) byKey[key].sides.push(side);
    });
    return groups.map(function (g) {
      return g.sides.length ? g.name + ' (' + g.sides.join('+') + ')' : g.name;
    });
  };

  // --- TRÄNINGSHISTORIK, PERIODER & TRENDER ---
  var MONTHS_SHORT = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
  var MONTHS_FULL = ['Januari', 'Februari', 'Mars', 'April', 'Maj', 'Juni', 'Juli', 'Augusti', 'September', 'Oktober', 'November', 'December'];
  var KIND_LABELS = { base: 'Base Pace', mss: 'MSS', interval: 'Intervaller', recovery: 'Återhämtning', strength: 'Styrka' };
  var CATEGORY_LABELS = { cardio: 'Kondition', strength: 'Styrka', rehab: 'Rehab' };

  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  function ymdKey(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }

  POTS.isoWeekInfo = function (dateInput) {
    var src = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (isNaN(src.getTime())) return null;
    var d = new Date(src.getFullYear(), src.getMonth(), src.getDate());
    var dow = (d.getDay() + 6) % 7;
    var mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - dow);
    var sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
    var thu = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 3);
    var isoYear = thu.getFullYear();
    var jan4 = new Date(isoYear, 0, 4);
    var week1Mon = new Date(isoYear, 0, 4 - ((jan4.getDay() + 6) % 7));
    var weekNum = 1 + Math.round((mon - week1Mon) / (7 * 86400000));
    var days = [];
    for (var i = 0; i < 7; i++) {
      days.push(ymdKey(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i)));
    }
    var rangeText = mon.getMonth() === sun.getMonth()
      ? mon.getDate() + '–' + sun.getDate() + ' ' + MONTHS_SHORT[sun.getMonth()]
      : mon.getDate() + ' ' + MONTHS_SHORT[mon.getMonth()] + '–' + sun.getDate() + ' ' + MONTHS_SHORT[sun.getMonth()];
    return {
      key: isoYear + '-W' + pad2(weekNum),
      year: isoYear,
      week: weekNum,
      monday: mon,
      sunday: sun,
      startKey: days[0],
      endKey: days[6],
      days: days,
      shortLabel: 'v.' + weekNum,
      label: 'Vecka ' + weekNum + ' · ' + rangeText
    };
  };

  POTS.monthInfo = function (dateInput) {
    var src = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (isNaN(src.getTime())) return null;
    var y = src.getFullYear(), m = src.getMonth();
    return {
      key: y + '-' + pad2(m + 1),
      year: y,
      monthIndex: m,
      shortLabel: MONTHS_SHORT[m],
      label: MONTHS_FULL[m] + ' ' + y
    };
  };

  POTS.classifySession = function (entry, hrLog) {
    var name = (entry && entry.name) || (hrLog && hrLog.label) || '';
    var pass = name ? POTS.getPassByName(name) : null;
    var isOpenCardio = !!((entry && entry.program === 'open') || (name && (name.indexOf('Fri kondition:') === 0 || name.indexOf('Open Cardio:') === 0)) || (hrLog && hrLog.program === 'open'));
    var isBaseCardio = !!((entry && entry.program === 'base') || (name && (name.indexOf('Basbyggare:') === 0 || name.indexOf('Base Builder:') === 0)) || (hrLog && hrLog.program === 'base'));
    var isChopCardio = !!(
      (entry && (entry.activity && entry.activity !== 'strength')) ||
      (name && (name.indexOf('CHOP:') === 0 || name.indexOf('ADaPT:') === 0)) ||
      (!entry && hrLog && hrLog.kind !== 'strength' && hrLog.activity !== 'strength')
    );
    if (isChopCardio || isOpenCardio || isBaseCardio) {
      var isAdapt = !isOpenCardio && !isBaseCardio && !!((entry && entry.program === 'adapt') || (name && name.indexOf('ADaPT:') === 0) || (hrLog && hrLog.program === 'adapt'));
      var act = (entry && entry.activity) || (hrLog && hrLog.activity) || (name.indexOf('Rodd') >= 0 ? 'rowing' : name.indexOf('Crosstrainer') >= 0 ? 'cross' : name.indexOf('Gång') >= 0 ? 'walking' : 'cycling');
      var actWord = act === 'rowing' ? 'Rodd' : act === 'cross' ? 'Crosstrainer' : act === 'walking' ? 'Gång' : 'Cykling';
      var actLabel = isBaseCardio ? ('Bas ' + actWord) : (isOpenCardio ? ('Fri ' + actWord) : ((isAdapt ? 'ADaPT ' : 'CHOP ') + actWord));
      var prefix = isBaseCardio ? 'base_' : (isOpenCardio ? 'open_' : (isAdapt ? 'adapt_' : 'chop_'));
      return { category: 'cardio', categoryLabel: CATEGORY_LABELS.cardio, passType: prefix + act, passTypeLabel: actLabel };
    }
    if (pass && pass.cardio) {
      return { category: 'cardio', categoryLabel: CATEGORY_LABELS.cardio, passType: pass.id, passTypeLabel: pass.name };
    }
    if ((pass && pass.countsAsChopStrength) || (entry && entry.activity === 'strength') || (hrLog && (hrLog.kind === 'strength' || hrLog.activity === 'strength'))) {
      return {
        category: 'strength',
        categoryLabel: CATEGORY_LABELS.strength,
        passType: pass ? pass.id : 'strength',
        passTypeLabel: pass ? pass.name : (name || 'Styrka')
      };
    }
    return {
      category: 'rehab',
      categoryLabel: CATEGORY_LABELS.rehab,
      passType: pass ? pass.id : ('other_' + name),
      passTypeLabel: pass ? pass.name : (name || 'Övrigt pass')
    };
  };

  POTS.buildTrainingHistory = function (workoutHistory, hrLogs, exercises, exerciseLoads, chopDays) {
    var logs = Array.isArray(hrLogs) ? hrLogs : [];
    var workouts = Array.isArray(workoutHistory) ? workoutHistory : [];
    var bank = exercises || EXERCISE_BANK;
    var usedHrIds = {};
    var sessions = [];

    function buildRecord(entry, hrLog, source) {
      var date = (entry && entry.date) || (hrLog && hrLog.date) || null;
      if (!date) return null;
      var dObj = new Date(date);
      if (isNaN(dObj.getTime())) return null;
      var cls = POTS.classifySession(entry, hrLog);
      var dur = entry ? POTS.entryDurationInfo(entry, hrLog, bank) : (hrLog && hrLog.minutes ? { minutes: Math.round(Number(hrLog.minutes)), estimated: false } : null);
      var summary = hrLog && hrLog.summary && (hrLog.summary.samples || hrLog.summary.avg != null) ? hrLog.summary : null;
      var hrAvg = summary && summary.avg != null ? summary.avg : (entry && entry.avgHr != null ? entry.avgHr : null);
      var hrMax = summary && summary.max != null ? summary.max : (entry && entry.maxHr != null ? entry.maxHr : null);
      var hrMin = summary && summary.min != null ? summary.min : null;
      var hrInZone = summary && summary.inZonePct != null ? summary.inZonePct : null;
      var hasHr = hrAvg != null || hrMax != null;

      var level = null, levelLabel = null;
      if (entry && entry.level != null && cls.category !== 'cardio') {
        level = POTS.migrateLevel(entry.level, entry.levelMax ? LEVEL_SCALE_VERSION : 1);
        levelLabel = 'Nivå ' + level + '/' + MAX_LEVEL + (LEVEL_LABELS[level] ? ' · ' + LEVEL_LABELS[level] : '');
      }
      var kind = (entry && entry.kind) || (hrLog && hrLog.kind) || null;
      var code = (entry && entry.code) || (hrLog && hrLog.code) || null;
      var position = (entry && entry.position) || (hrLog && hrLog.position) || null;
      var dayIdx = entry && entry.dayIdx != null ? entry.dayIdx : (hrLog && hrLog.dayIdx != null ? hrLog.dayIdx : null);
      var month = entry && entry.month != null ? entry.month : (dayIdx != null && Array.isArray(chopDays) && chopDays[dayIdx] ? chopDays[dayIdx].month : null);

      var difficulty = [];
      if (levelLabel) difficulty.push(levelLabel);
      if (entry && entry.rounds) difficulty.push(entry.rounds + ' varv');
      if (cls.category === 'cardio') {
        if (entry && entry.program === 'adapt' && entry.stage != null) {
          difficulty.push(entry.stage === 0 ? 'ADaPT Förfas' : 'ADaPT Steg ' + entry.stage);
        } else if (kind && KIND_LABELS[kind]) {
          difficulty.push(KIND_LABELS[kind]);
        }
        if (position === 'reclined') difficulty.push('Tillbakalutad');
        else if (position === 'upright') difficulty.push('Upprätt');
        if (month != null) difficulty.push('Månad ' + month);
      }

      var performed = entry && Array.isArray(entry.performedIds) ? POTS.summarizePerformedExercises(entry.performedIds, bank) : [];
      var loads = [];
      if (entry && exerciseLoads) {
        var dayLoads = POTS.loadsForDate(exerciseLoads, date, bank);
        var passDef = entry.name ? POTS.getPassByName(entry.name) : null;
        var ids = entry.performedIds && entry.performedIds.length ? entry.performedIds : (passDef && Array.isArray(passDef.ids) ? passDef.ids : []);
        var keys = {};
        ids.forEach(function (id) { var k = POTS.loadKeyFor(bank[id]); if (k) keys[k] = true; });
        var hasKeys = Object.keys(keys).length > 0;
        loads = hasKeys ? dayLoads.filter(function (l) { return !!keys[l.key]; }) : [];
      }

      var displayName = (entry && entry.name) || (hrLog && hrLog.label) || cls.passTypeLabel;
      var id = (entry && entry.id) || (hrLog && ('hr:' + hrLog.id)) || (date + '#' + displayName);

      return {
        id: id,
        date: date,
        ts: dObj.getTime(),
        dayKey: ymdKey(root.DayBoundary ? root.DayBoundary.shift(dObj) : dObj),
        name: displayName,
        category: cls.category,
        categoryLabel: cls.categoryLabel,
        passType: cls.passType,
        passTypeLabel: cls.passTypeLabel,
        minutes: dur ? dur.minutes : null,
        estimated: dur ? !!dur.estimated : false,
        level: level,
        levelLabel: levelLabel,
        rounds: entry && entry.rounds ? entry.rounds : null,
        kind: kind,
        code: code,
        position: position,
        month: month,
        difficulty: difficulty,
        performed: performed,
        loads: loads,
        source: source,
        hr: hasHr ? {
          avg: hrAvg,
          max: hrMax,
          min: hrMin,
          inZonePct: hrInZone,
          coveragePct: summary ? summary.coveragePct : null,
          durationSec: summary && summary.durationSec != null ? summary.durationSec : null,
          curve: summary && Array.isArray(summary.curve) ? summary.curve : null,
          labels: summary && Array.isArray(summary.labels) ? summary.labels : null,
          byZone: summary && summary.byZone ? summary.byZone : null,
          device: hrLog ? hrLog.device : null,
          logId: hrLog ? hrLog.id : null,
          hrLog: hrLog || null
        } : null
      };
    }

    var claimedHrIds = {};
    workouts.forEach(function (entry) {
      if (entry && entry.hrLogId) claimedHrIds[entry.hrLogId] = true;
    });

    workouts.forEach(function (entry) {
      var hrLog = POTS.matchHrLog(entry, logs, claimedHrIds);
      if (hrLog && hrLog.id) {
        usedHrIds[hrLog.id] = true;
        claimedHrIds[hrLog.id] = true;
      }
      var rec = buildRecord(entry, hrLog, 'workout');
      if (rec) sessions.push(rec);
    });

    logs.forEach(function (hrLog) {
      if (!hrLog || (hrLog.id && usedHrIds[hrLog.id])) return;
      var rec = buildRecord(null, hrLog, 'hr_only');
      if (rec) sessions.push(rec);
    });

    sessions.sort(function (a, b) { return b.ts - a.ts; });
    return sessions;
  };

  function avgOf(nums) {
    if (!nums.length) return null;
    var s = 0;
    for (var i = 0; i < nums.length; i++) s += nums[i];
    return Math.round(s / nums.length);
  }

  function avgFloat(nums) {
    if (!nums.length) return null;
    var s = 0;
    for (var i = 0; i < nums.length; i++) s += nums[i];
    return Math.round((s / nums.length) * 10) / 10;
  }

  POTS.groupTrainingPeriods = function (sessions, mode) {
    var list = Array.isArray(sessions) ? sessions : [];
    var isMonth = mode === 'month';
    var map = {}, order = [];
    list.forEach(function (s) {
      var info = isMonth ? POTS.monthInfo(s.date) : POTS.isoWeekInfo(s.date);
      if (!info) return;
      if (!map[info.key]) {
        map[info.key] = Object.assign({}, info, { sessions: [] });
        order.push(info.key);
      }
      map[info.key].sessions.push(s);
    });
    order.sort(function (a, b) { return a < b ? 1 : (a > b ? -1 : 0); });
    return order.map(function (k) {
      var p = map[k];
      var totalMinutes = 0, anyEstimated = false;
      var cardioCount = 0, strengthCount = 0, rehabCount = 0;
      var hrs = [], baseHrs = [], inZones = [], levels = [];
      p.sessions.forEach(function (s) {
        if (s.minutes != null) { totalMinutes += s.minutes; if (s.estimated) anyEstimated = true; }
        if (s.category === 'cardio') cardioCount++;
        else if (s.category === 'strength') strengthCount++;
        else rehabCount++;
        var reliableHr = !!(s.hr && (s.hr.coveragePct == null || s.hr.coveragePct >= 60));
        if (reliableHr && s.hr.avg != null) hrs.push(s.hr.avg);
        if (reliableHr && s.hr.byZone && s.hr.byZone.base && s.hr.byZone.base.avg != null) baseHrs.push(s.hr.byZone.base.avg);
        if (reliableHr && s.hr.inZonePct != null) inZones.push(s.hr.inZonePct);
        if (s.level != null) levels.push(s.level);
      });
      return Object.assign(p, {
        count: p.sessions.length,
        cardioCount: cardioCount,
        strengthCount: strengthCount,
        rehabCount: rehabCount,
        totalMinutes: totalMinutes,
        anyEstimated: anyEstimated,
        avgHr: avgOf(hrs),
        basePaceAvgHr: avgOf(baseHrs),
        avgInZonePct: avgOf(inZones),
        avgLevel: avgFloat(levels)
      });
    });
  };

  POTS.buildTrendSeries = function (sessions, mode, metric, limit, nowDate) {
    var list = Array.isArray(sessions) ? sessions : [];
    var isMonth = mode === 'month';
    var fullSpan = limit === 'all' || limit === 0;
    var grouped = POTS.groupTrainingPeriods(list, mode);
    var byKey = {};
    grouped.forEach(function (p) { byKey[p.key] = p; });

    if (metric === 'minutes' || metric === 'count') {
      var anchor = nowDate ? new Date(nowDate) : (list.length ? new Date(Math.max(Date.now(), list[0].ts)) : new Date());
      var n = fullSpan ? (isMonth ? 6 : 8) : (limit || (isMonth ? 6 : 8));
      if (fullSpan && list.length) {
        var oldest = new Date(list[list.length - 1].ts);
        if (isMonth) {
          var diffM = (anchor.getFullYear() - oldest.getFullYear()) * 12 + (anchor.getMonth() - oldest.getMonth()) + 1;
          n = Math.min(36, Math.max(6, diffM));
        } else {
          var anchorW = POTS.isoWeekInfo(anchor);
          var oldestW = POTS.isoWeekInfo(oldest);
          var diffW = anchorW && oldestW ? Math.round((anchorW.monday - oldestW.monday) / (7 * 86400000)) + 1 : 8;
          n = Math.min(104, Math.max(8, diffW));
        }
      }
      var points = [];
      for (var i = n - 1; i >= 0; i--) {
        var d = isMonth
          ? new Date(anchor.getFullYear(), anchor.getMonth() - i, 1)
          : new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - i * 7);
        var info = isMonth ? POTS.monthInfo(d) : POTS.isoWeekInfo(d);
        var p = byKey[info.key];
        points.push({
          key: info.key,
          year: info.year,
          label: info.label,
          shortLabel: info.shortLabel,
          value: p ? (metric === 'minutes' ? p.totalMinutes : p.count) : 0,
          count: p ? p.count : 0,
          minutes: p ? p.totalMinutes : 0
        });
      }
      return points;
    }

    var chrono = grouped.slice().reverse();
    var cap = fullSpan ? chrono.length : (limit || 12);
    if (metric === 'baseHr') {
      return chrono
        .filter(function (p) { return p.basePaceAvgHr != null; })
        .slice(-cap)
        .map(function (p) { return { key: p.key, year: p.year, label: p.label, shortLabel: p.shortLabel, value: p.basePaceAvgHr }; });
    }
    if (metric === 'avgHr') {
      return chrono
        .filter(function (p) { return p.avgHr != null; })
        .slice(-cap)
        .map(function (p) { return { key: p.key, year: p.year, label: p.label, shortLabel: p.shortLabel, value: p.avgHr }; });
    }
    if (metric === 'level') {
      return chrono
        .filter(function (p) { return p.avgLevel != null; })
        .slice(-cap)
        .map(function (p) { return { key: p.key, year: p.year, label: p.label, shortLabel: p.shortLabel, value: p.avgLevel }; });
    }
    return [];
  };

  // Samma regler som useWorkoutEngine i index.html (reps/tid, vilor, 5 s förberedelse).
  function effReps(ex, level, isCardio) {
    if (ex.fixedDose || isCardio) return ex.baseReps || 1;
    var L = POTS.clampLevel(level);
    if (ex.type === 'weighted' && L >= WEIGHTED_HARD_LEVEL) return ex.baseReps || 1;
    return Math.round((ex.baseReps || 1) * (LEVEL_MULT[L] || 1));
  }
  function effDur(ex, level, isCardio) {
    if (ex.fixedDose || ex.fixedDuration || isCardio) return ex.baseDuration || 5;
    var L = POTS.clampLevel(level);
    if (ex.type === 'weighted' && L >= WEIGHTED_HARD_LEVEL) return ex.baseDuration || 5;
    return (ex.baseReps || 1) > 1 ? (ex.baseDuration || 5) : Math.round((ex.baseDuration || 5) * (LEVEL_MULT[L] || 1));
  }
  POTS.effReps = effReps;
  POTS.effDur = effDur;

  // o: { level, setRest, exRest, sideRest, isCardio, isCoolDown, timingOverrides }
  POTS.estimateSeconds = function (ids, exercises, o) {
    o = o || {};
    var level = POTS.clampLevel(o.level);
    var total = 5;
    ids.forEach(function (id, i) {
      var ex = POTS.resolveExercise(exercises[id], level, o.timingOverrides);
      if (!ex) return;
      var reps = effReps(ex, level, o.isCardio);
      var dur = effDur(ex, level, o.isCardio);
      var sets = ex.sets || 1;
      var work = reps * dur + (reps - 1) * (ex.repPause || 0);
      var setRest = ex.forceRest !== undefined ? ex.forceRest : (o.isCardio ? 7 : (o.setRest !== undefined ? o.setRest : 30));
      total += sets * work + (sets - 1) * setRest;
      if (i < ids.length - 1) {
        var next = exercises[ids[i + 1]];
        if (o.isCoolDown) total += 5;
        else if (next && next.id === 'cirkel_vila') total += 30;
        else {
          var exRest = o.exRest !== undefined ? o.exRest : 60;
          total += ex.forceRest !== undefined ? ex.forceRest : (o.isCardio ? 7 : (ex.exitRest !== undefined ? (o.sideRest !== undefined ? o.sideRest : ex.exitRest) : exRest));
        }
      }
    });
    return total;
  };

  POTS.estimateMinutes = function (ids, exercises, o) {
    return Math.round(POTS.estimateSeconds(ids, exercises, o) / 60);
  };

  // Samlar unika redskap i passets ordning från övningarna (efter eventuell nivåupplösning).
  POTS.collectPassEquipment = function (ids, exercises) {
    var bank = exercises || EXERCISE_BANK;
    var seen = {};
    var out = [];
    (ids || []).forEach(function (id) {
      var ex = bank[id];
      if (!ex || !ex.equipment) return;
      var rawName = typeof ex.equipment === 'string' ? ex.equipment : ex.equipment.name;
      var name = String(rawName || '').trim();
      if (!name) return;
      var key = name.toLowerCase();
      if (seen[key]) return;
      seen[key] = true;
      out.push({ name: name, color: (typeof ex.equipment === 'object' && ex.equipment.color) || 'green' });
    });
    return out;
  };

  // --- Säkerhets-/saneringshjälpare för SVG och media-URL:er ---
  function sanitizeSvgStyleText(cssText) {
    return String(cssText || '')
      .replace(/@import[^;]*;?/gi, '')
      .replace(/expression\s*\([^)]*\)/gi, 'none')
      .replace(/behavior\s*:[^;"]*;?/gi, '')
      .replace(/-moz-binding\s*:[^;"]*;?/gi, '')
      .replace(/javascript:/gi, '')
      .replace(/vbscript:/gi, '')
      .replace(/url\s*\(\s*['"]?\s*(?:https?:|\/\/|data:|javascript:|vbscript:)[^)]*\)/gi, 'none');
  }

  function sanitizeSvgMarkup(rawSvg) {
    var s = String(rawSvg || '').trim();
    var fence = /```(?:svg|xml|html)?\s*([\s\S]*?)```/i.exec(s);
    if (fence && fence[1]) s = fence[1].trim();
    var start = s.indexOf('<svg');
    var end = s.lastIndexOf('</svg>');
    if (start === -1 || end === -1 || end <= start) return '';
    var svg = s.slice(start, end + 6);
    if (!/<svg\b[^>]*\bxmlns\s*=/i.test(svg)) {
      svg = svg.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
    }

    var ALLOWED_TAGS = {
      svg: 1, g: 1, path: 1, circle: 1, ellipse: 1, rect: 1,
      line: 1, polyline: 1, polygon: 1, defs: 1,
      lineargradient: 1, radialgradient: 1, stop: 1, title: 1, style: 1
    };

    function cleanElementAttrs(el) {
      var attrs = Array.prototype.slice.call(el.attributes || []);
      for (var i = 0; i < attrs.length; i++) {
        var attr = attrs[i];
        var an = String(attr.name || '').toLowerCase();
        var av = String(attr.value || '');
        if (
          an.indexOf('on') === 0 ||
          an === 'href' || an === 'xlink:href' ||
          an === 'src' || an === 'formaction' || an === 'action' ||
          /javascript:|vbscript:|data:|https?:|@import|expression\s*\(/i.test(av)
        ) {
          el.removeAttribute(attr.name);
        }
      }
    }

    if (typeof DOMParser !== 'undefined' && typeof XMLSerializer !== 'undefined') {
      try {
        var doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
        var rootEl = doc && doc.documentElement;
        if (rootEl && rootEl.tagName && rootEl.tagName.toLowerCase() === 'svg' && !doc.getElementsByTagName('parsererror').length) {
          cleanElementAttrs(rootEl);
          var walk = function (node) {
            var children = Array.prototype.slice.call(node.childNodes || []);
            for (var i = 0; i < children.length; i++) {
              var ch = children[i];
              if (ch.nodeType === 1) {
                var tag = String(ch.tagName || '').toLowerCase();
                if (!ALLOWED_TAGS[tag]) {
                  node.removeChild(ch);
                  continue;
                }
                cleanElementAttrs(ch);
                if (tag === 'style') {
                  var cssText = sanitizeSvgStyleText(ch.textContent || '');
                  while (ch.firstChild) ch.removeChild(ch.firstChild);
                  ch.textContent = cssText;
                  continue;
                }
                walk(ch);
              }
            }
          };
          walk(rootEl);
          return new XMLSerializer().serializeToString(rootEl);
        }
      } catch (e) {}
    }

    // Regex-fallback (Node eller vid DOMParser-fel).
    svg = svg
      .replace(/<script[\s\S]*?<\/script\s*>/gi, '')
      .replace(/<foreignObject[\s\S]*?<\/foreignObject\s*>/gi, '')
      .replace(/<a\b[\s\S]*?<\/a\s*>/gi, '')
      .replace(/<animate\b[\s\S]*?(?:\/>|<\/animate\s*>)/gi, '')
      .replace(/<set\b[\s\S]*?(?:\/>|<\/set\s*>)/gi, '')
      .replace(/<feImage\b[\s\S]*?(?:\/>|<\/feImage\s*>)/gi, '')
      .replace(/<handler\b[\s\S]*?(?:\/>|<\/handler\s*>)/gi, '')
      .replace(/<(?:image|iframe|object|embed|use|a|animate|set|feImage|handler)\b[^>]*\/?>/gi, '')
      .replace(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi, function (_m, css) {
        return '<style>' + sanitizeSvgStyleText(css) + '</style>';
      })
      .replace(/\s+(?:on[a-z]+|href|xlink:href|src|formaction|action)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/javascript:/gi, '')
      .replace(/vbscript:/gi, '')
      .replace(/@import[^;]*;?/gi, '')
      .replace(/expression\s*\([^)]*\)/gi, 'none')
      .replace(/url\s*\(\s*['"]?\s*(?:https?:|\/\/|data:|javascript:|vbscript:)[^)]*\)/gi, 'none');

    if (svg.indexOf('<svg') === -1 || svg.indexOf('</svg>') === -1) return '';
    return svg;
  }

  function decodeBase64Utf8(b64) {
    if (typeof atob === 'function') {
      var bin = atob(b64);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      if (typeof TextDecoder === 'function') return new TextDecoder('utf-8').decode(bytes);
      return bin;
    }
    if (typeof Buffer === 'function') {
      return Buffer.from(b64, 'base64').toString('utf8');
    }
    return '';
  }

  function sanitizeMediaUrl(raw, opts) {
    if (typeof raw !== 'string') return '';
    var allowHttps = !!(opts && opts.allowHttps === true);
    var maxDataUrlLen = (opts && typeof opts.maxDataUrlLen === 'number') ? opts.maxDataUrlLen : (2 * 1024 * 1024);
    var clean = raw.trim();
    if (!clean) return '';
    if (/[\u0000-\u001F\u007F]/.test(clean)) return '';

    // Lokala assets-sökvägar (ingen path traversal)
    if (/^assets\/[A-Za-z0-9._\/-]+$/.test(clean) && clean.indexOf('..') === -1) {
      return clean;
    }

    // Raster data-URL:er
    if (/^data:image\/(?:png|jpeg|jpg|gif|webp|avif);base64,[A-Za-z0-9+\/=]+$/i.test(clean)) {
      return clean.length <= maxDataUrlLen ? clean : '';
    }

    // SVG data-URL:er — avkoda och sanera alltid
    if (/^data:image\/svg\+xml/i.test(clean)) {
      if (clean.length > maxDataUrlLen) return '';
      var commaIdx = clean.indexOf(',');
      if (commaIdx === -1) return '';
      var header = clean.slice(0, commaIdx);
      var body = clean.slice(commaIdx + 1);
      var decoded = '';
      try {
        if (/;base64$/i.test(header)) {
          decoded = decodeBase64Utf8(body);
        } else {
          decoded = decodeURIComponent(body);
        }
      } catch (e) {
        return '';
      }
      var safeSvg = sanitizeSvgMarkup(decoded);
      if (!safeSvg) return '';
      return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(safeSvg);
    }

    // Externa https-URL:er (endast när uttryckligen tillåtet för användarens manuella fält)
    if (allowHttps && /^https:\/\//i.test(clean)) {
      try {
        var u = new URL(clean);
        if (u.protocol !== 'https:') return '';
        if (u.username || u.password) return '';
        if (!u.hostname || u.hostname.indexOf('.') === -1 && u.hostname !== 'localhost') return '';
        return u.href;
      } catch (e) {
        return '';
      }
    }

    return '';
  }

  POTS.sanitizeSvgMarkup = sanitizeSvgMarkup;
  POTS.sanitizeMediaUrl = sanitizeMediaUrl;

  if (typeof module !== 'undefined' && module.exports) module.exports = POTS;
})(typeof window !== 'undefined' ? window : globalThis);
