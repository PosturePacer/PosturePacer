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
      zonesConfigured: false,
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

  // Manuell navigering. Som standard nollställs dagar från målet och framåt.
  // Med opts.keepDone = true behålls befintliga klarmarkeringar (t.ex. omflyttning inom samma vecka).
  function goTo(state, idx, today, opts) {
    today = today || todayStr();
    idx = clampIdx(idx);
    if (opts && opts.keepDone) {
      return Object.assign({}, state, { idx: idx, activeFrom: today });
    }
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

  function completePartAt(state, idx, part, today) {
    today = today || todayStr();
    var day = CHOP.DAYS[idx];
    if (!day || day.parts.indexOf(part) === -1) return state;
    var done = Object.assign({}, state.done);
    done[idx] = Object.assign({}, done[idx]);
    done[idx][part] = today;
    var log = [{ idx: idx, part: part, date: today }].concat(state.log || []).slice(0, 300);
    var s = Object.assign({}, state, { done: done, log: log, lastTrainingDate: today });
    if (idx === state.idx && isDayComplete(s, idx)) {
      var nextIdx = idx + 1;
      while (nextIdx < CHOP.DAYS.length && !CHOP.DAYS[nextIdx].rest && isDayComplete(s, nextIdx)) {
        nextIdx++;
      }
      s.idx = nextIdx;
      s.activeFrom = addDays(today, 1);
    }
    return s;
  }

  function completePart(state, part, today) {
    return completePartAt(state, state.idx, part, today);
  }

  function undoPart(state, idx, part) {
    if (!state.done[idx] || !state.done[idx][part]) return state;
    var done = Object.assign({}, state.done);
    done[idx] = Object.assign({}, done[idx]);
    delete done[idx][part];
    if (!Object.keys(done[idx]).length) delete done[idx];
    return Object.assign({}, state, { done: done });
  }

  // Ångrar senaste passet som loggades idag (och backar tillbaka idx om dagen gick vidare).
  function undoLastToday(state, today) {
    today = today || todayStr();
    var log = state.log || [];
    if (!log.length || log[0].date !== today) return state;
    var entry = log[0];
    var done = Object.assign({}, state.done);
    if (done[entry.idx]) {
      done[entry.idx] = Object.assign({}, done[entry.idx]);
      delete done[entry.idx][entry.part];
      if (!Object.keys(done[entry.idx]).length) delete done[entry.idx];
    }
    var nextLog = log.slice(1);
    var lastTrainingDate = nextLog.length && isDateStr(nextLog[0].date) ? nextLog[0].date : null;
    var s = Object.assign({}, state, { done: done, log: nextLog, lastTrainingDate: lastTrainingDate });
    if (entry.idx < s.idx) {
      s.idx = entry.idx;
      s.activeFrom = today;
    }
    return s;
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
  // daysSinceLast anger verkligt antal dagar sedan senaste träningspass (inkl. vilodagar).
  function missedInfo(state, today) {
    today = today || todayStr();
    if (!state.started || isFinished(state) || !state.activeFrom) return null;
    var d = currentDay(state);
    if (!d || d.rest) return null;
    var gap = diffDays(state.activeFrom, today);
    if (gap <= 2) return null;
    var daysSinceLast = state.lastTrainingDate ? Math.max(gap, diffDays(state.lastTrainingDate, today)) : gap;
    var advice;
    if (gap > 14) advice = 'restart_month';
    else if (gap >= 7) advice = 'back_week';
    else advice = 'repeat_week';
    return { days: gap, daysSinceLast: daysSinceLast, advice: advice };
  }

  // Veckostatus enligt CHOP:s "week-by-week"-riktlinjer (högst 2 vilodagar i rad,
  // 7-dagarsfönster, och minst en dags vila mellan styrkepass).
  function weekStatus(state, today) {
    today = today || todayStr();
    if (!state.started || isFinished(state)) return null;
    var d = currentDay(state);
    if (!d) return null;
    var startIdx = CHOP.weekStartIndex(d.month, d.week);
    var endIdx = Math.min(CHOP.DAYS.length - 1, startIdx + 6);
    var totalTrainingDays = 0, doneTrainingDays = 0;
    var totalCardio = 0, doneCardio = 0;
    var totalStrength = 0, doneStrength = 0;
    var firstDoneDate = null;
    for (var i = startIdx; i <= endIdx; i++) {
      var day = CHOP.DAYS[i];
      if (!day || day.rest) continue;
      totalTrainingDays++;
      if (isDayComplete(state, i)) doneTrainingDays++;
      if (day.cardio) {
        totalCardio++;
        if (isPartDone(state, i, 'cardio')) doneCardio++;
      }
      if (day.strength) {
        totalStrength++;
        if (isPartDone(state, i, 'strength')) doneStrength++;
      }
      var rec = state.done && state.done[i];
      if (rec) {
        ['cardio', 'strength'].forEach(function (p) {
          var dt = rec[p];
          if (isDateStr(dt) && (!firstDoneDate || dt < firstDoneDate)) firstDoneDate = dt;
        });
      }
    }
    var daysOffInRow = state.lastTrainingDate ? Math.max(0, diffDays(state.lastTrainingDate, today) - 1) : 0;
    var weekSpanDays = firstDoneDate ? diffDays(firstDoneDate, today) + 1 : 0;
    var weekStretched = !!(firstDoneDate && weekSpanDays > 7 && doneTrainingDays < totalTrainingDays);
    var yesterday = addDays(today, -1);
    var strengthYesterday = Object.keys(state.done || {}).some(function (k) {
      return !!(state.done[k] && state.done[k].strength === yesterday);
    });
    return {
      totalTrainingDays: totalTrainingDays,
      doneTrainingDays: doneTrainingDays,
      totalCardio: totalCardio,
      doneCardio: doneCardio,
      totalStrength: totalStrength,
      doneStrength: doneStrength,
      daysOffInRow: daysOffInRow,
      firstDoneDate: firstDoneDate,
      weekSpanDays: weekSpanDays,
      weekStretched: weekStretched,
      strengthYesterday: strengthYesterday
    };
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
          base.zonesConfigured = !!saved.zonesConfigured;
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
    restartMonth: restartMonth, completePart: completePart, completePartAt: completePartAt,
    undoPart: undoPart, undoLastToday: undoLastToday, skipRestNow: skipRestNow,
    status: status, missedInfo: missedInfo, weekStatus: weekStatus, dayStatus: dayStatus,
    currentDay: currentDay, isPartDone: isPartDone, isDayComplete: isDayComplete, isFinished: isFinished
  };

  root.ChopEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
