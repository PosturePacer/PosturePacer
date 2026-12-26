/*
 * CHOP-progression: var i programmet användaren är, auto-framflyttning och manuell navigering.
 * Rena funktioner (state in -> nytt state ut) + load/save mot localStorage ('chop_v1').
 * Datum hanteras som lokala 'YYYY-MM-DD'-strängar.
 */
(function (root) {
  'use strict';

  var CHOP = root.CHOP || (typeof require !== 'undefined' ? require('./chop-program.js') : null);
  var STORAGE_KEY = 'chop_v1';

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function toDateStr(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseDate(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function todayStr() { return toDateStr((root.DayBoundary ? root.DayBoundary.now() : new Date())); }
  function addDays(s, n) { var d = parseDate(s); d.setDate(d.getDate() + n); return toDateStr(d); }
  function diffDays(a, b) { return Math.round((parseDate(b) - parseDate(a)) / 86400000); }

  function defaultState() {
    return {
      version: 1,
      started: false,
      idx: 0,
      activeFrom: null,       // datum då aktuell programdag blir "dagens"
      done: {},               // { [idx]: { cardio: 'YYYY-MM-DD', strength: 'YYYY-MM-DD' } }
      lastTrainingDate: null,
      log: [],                // [{ idx, part, date }] senaste först
      zones: Object.assign({}, CHOP.DEFAULT_ZONES),
      betaBlocker: true
    };
  }

  function clampIdx(i) { return Math.max(0, Math.min(CHOP.DAYS.length - 1, i)); }

  function isFinished(state) { return state.started && state.idx >= CHOP.DAYS.length; }

  function currentDay(state) { return CHOP.DAYS[state.idx] || null; }

  function isPartDone(state, idx, part) { return !!(state.done[idx] && state.done[idx][part]); }

  function isDayComplete(state, idx) {
    var d = CHOP.DAYS[idx];
    if (!d) return false;
    return d.parts.length > 0 && d.parts.every(function (p) { return isPartDone(state, idx, p); });
  }

  // Flyttar förbi vilodagar vars datum har passerat. Träningsdagar väntar alltid på användaren.
  function sync(state, today) {
    today = today || todayStr();
    if (!state.started || isFinished(state)) return state;
    var s = state, changed = false;
    if (!s.activeFrom) { s = Object.assign({}, s, { activeFrom: today }); changed = true; }
    while (s.idx < CHOP.DAYS.length && CHOP.DAYS[s.idx].rest && s.activeFrom < today) {
      if (!changed) { s = Object.assign({}, s); changed = true; }
      s.idx += 1;
      s.activeFrom = addDays(s.activeFrom, 1);
    }
    return s;
  }

  // Hoppar över inledande vilodagar så att man kan börja träna direkt.
  function skipLeadingRest(idx) {
    while (idx < CHOP.DAYS.length - 1 && CHOP.DAYS[idx].rest) idx++;
    return idx;
  }

  function start(state, month, week, today) {
    today = today || todayStr();
    var idx = CHOP.weekStartIndex(month, week);
    if (idx == null) idx = 0;
    return Object.assign({}, state, {
      started: true,
      idx: skipLeadingRest(idx),
      activeFrom: today,
      done: {},
      lastTrainingDate: null,
      startedAt: today
    });
  }

  // Manuell navigering. Dagar från målet och framåt nollställs så att de kan göras om.
  function goTo(state, idx, today) {
    today = today || todayStr();
    idx = clampIdx(idx);
    var done = {};
    Object.keys(state.done).forEach(function (k) { if (+k < idx) done[k] = state.done[k]; });
    return Object.assign({}, state, { idx: idx, activeFrom: today, done: done });
  }

  function step(state, delta, today) { return goTo(state, state.idx + delta, today); }

  function goToWeek(state, month, week, today) {
    var idx = CHOP.weekStartIndex(month, week);
    if (idx == null) return state;
    return goTo(state, idx, today);
  }

  function shiftWeek(state, delta, today) {
    var d = currentDay(state) || CHOP.DAYS[CHOP.DAYS.length - 1];
    var weekStart = CHOP.weekStartIndex(d.month, d.week);
    return goTo(state, weekStart + delta * 7, today);
  }

  function restartMonth(state, today) {
    var d = currentDay(state);
    if (!d) return state;
    return goTo(state, CHOP.MONTH_START[d.month], today);
  }

  function completePart(state, part, today) {
    today = today || todayStr();
    var idx = state.idx;
    var day = CHOP.DAYS[idx];
    if (!day || day.parts.indexOf(part) === -1) return state;
    var done = Object.assign({}, state.done);
    done[idx] = Object.assign({}, done[idx]);
    done[idx][part] = today;
    var log = [{ idx: idx, part: part, date: today }].concat(state.log || []).slice(0, 300);
    var s = Object.assign({}, state, { done: done, log: log, lastTrainingDate: today });
    if (isDayComplete(s, idx)) {
      s.idx = idx + 1;
      s.activeFrom = addDays(today, 1);
    }
    return s;
  }

  function undoPart(state, idx, part) {
    if (!state.done[idx] || !state.done[idx][part]) return state;
    var done = Object.assign({}, state.done);
    done[idx] = Object.assign({}, done[idx]);
    delete done[idx][part];
    return Object.assign({}, state, { done: done });
  }

  // Hoppar över vilodagen direkt (t.ex. för att träna ändå).
  function skipRestNow(state, today) {
    var d = currentDay(state);
    if (!d || !d.rest) return state;
    return Object.assign({}, state, { idx: state.idx + 1, activeFrom: today || todayStr() });
  }

  // 'today' = dagens pass, 'done' = klart idag och nästa väntar imorgon.
  function status(state, today) {
    today = today || todayStr();
    if (!state.started) return 'not_started';
    if (isFinished(state)) return 'finished';
    return state.activeFrom && state.activeFrom > today ? 'done' : 'today';
  }

  // Tips enligt PDF:ens regler om missade pass. Räknar dagar som dagens träningspass har väntat
  // (schemalagda vilodagar går vidare automatiskt och räknas därför inte som missade).
  function missedInfo(state, today) {
    today = today || todayStr();
    if (!state.started || isFinished(state) || !state.activeFrom) return null;
    var d = currentDay(state);
    if (!d || d.rest) return null;
    var gap = diffDays(state.activeFrom, today);
    if (gap <= 2) return null;
    var advice;
    if (gap > 14) advice = 'restart_month';
    else if (gap >= 7) advice = 'back_week';
    else advice = 'repeat_week';
    return { days: gap, advice: advice };
  }

  function dayStatus(state, idx, today) {
    var d = CHOP.DAYS[idx];
    if (!state.started) return 'upcoming';
    if (idx < state.idx) {
      if (d.rest) return 'rest_past';
      if (isDayComplete(state, idx)) return 'done';
      return d.parts.some(function (p) { return isPartDone(state, idx, p); }) ? 'partial' : 'skipped';
    }
    if (idx === state.idx) return status(state, today) === 'done' ? 'upcoming' : 'current';
    return 'upcoming';
  }

  function isPlainObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function isDateStr(v) { return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v); }

  function load(storage) {
    var base = defaultState();
    try {
      var st = storage || root.localStorage;
      var raw = st && st.getItem(STORAGE_KEY);
      if (raw) {
        var saved = JSON.parse(raw);
        if (isPlainObj(saved)) {
          base.version = 1;
          base.started = !!saved.started;
          var idxNum = Number(saved.idx);
          base.idx = Number.isInteger(idxNum) && idxNum >= 0 && idxNum <= CHOP.DAYS.length ? idxNum : 0;
          base.activeFrom = isDateStr(saved.activeFrom) ? saved.activeFrom : null;
          base.lastTrainingDate = isDateStr(saved.lastTrainingDate) ? saved.lastTrainingDate : null;
          if (isDateStr(saved.startedAt)) base.startedAt = saved.startedAt;
          base.betaBlocker = typeof saved.betaBlocker === 'boolean' ? saved.betaBlocker : base.betaBlocker;
          var done = {};
          if (isPlainObj(saved.done)) {
            Object.keys(saved.done).forEach(function (k) {
              if (isPlainObj(saved.done[k])) done[k] = Object.assign({}, saved.done[k]);
            });
          }
          base.done = done;
          base.log = Array.isArray(saved.log) ? saved.log.filter(isPlainObj).slice(0, 300) : [];
          var zones = Object.assign({}, CHOP.DEFAULT_ZONES);
          if (isPlainObj(saved.zones)) {
            Object.keys(CHOP.DEFAULT_ZONES).forEach(function (zk) {
              var zv = Number(saved.zones[zk]);
              if (Number.isFinite(zv) && zv > 0) zones[zk] = zv;
            });
          }
          base.zones = zones;
        }
      }
    } catch (e) {}
    return base;
  }

  function save(state, storage) {
    try {
      var st = storage || root.localStorage;
      if (st) {
        st.setItem(STORAGE_KEY, JSON.stringify(state));
        if (!storage && root.POTSBackup && root.POTSBackup.syncToNative) root.POTSBackup.syncToNative(st);
      }
    } catch (e) {}
  }

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    todayStr: todayStr, addDays: addDays, diffDays: diffDays,
    defaultState: defaultState, load: load, save: save,
    sync: sync, start: start, goTo: goTo, step: step, goToWeek: goToWeek, shiftWeek: shiftWeek,
    restartMonth: restartMonth, completePart: completePart, undoPart: undoPart, skipRestNow: skipRestNow,
    status: status, missedInfo: missedInfo, dayStatus: dayStatus,
    currentDay: currentDay, isPartDone: isPartDone, isDayComplete: isDayComplete, isFinished: isFinished
  };

  root.ChopEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
