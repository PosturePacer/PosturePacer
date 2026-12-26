/*
 * Basbyggare (8 veckor · allmän kondition + styrka).
 * Allmän, icke-postural konditionsplan inspirerad av WHO/ACSM:
 * 3×10 min/v → 150 min/v i måttligt tempo (Zone 2 / RPE 3–5) + 2× styrka/v.
 * Ren JS utan beroenden, körbar i både webbläsare och Node. Exponerar window.BaseEngine.
 */
(function (root) {
  'use strict';

  var STORAGE_KEY = 'base_v1';
  var DAY_NAMES = ['Måndag', 'Tisdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lördag', 'Söndag'];
  var DAY_SHORT = ['Må', 'Ti', 'On', 'To', 'Fr', 'Lö', 'Sö'];

  var c = function (min, str) { return { cardioMin: min || 0, strength: !!str }; };

  var WEEKS = [
    {
      week: 1, targetMin: 30, rpe: 3, titleSv: 'Mjuk start', titleEn: 'Easy start',
      days: [c(10), c(0, 1), c(10), c(0), c(10), c(0, 1), c(0)]
    },
    {
      week: 2, targetMin: 45, rpe: 3, titleSv: 'Bygg vana', titleEn: 'Build habit',
      days: [c(15), c(0, 1), c(15), c(0), c(15), c(0, 1), c(0)]
    },
    {
      week: 3, targetMin: 60, rpe: 3, titleSv: 'Stabil grund', titleEn: 'Steady base',
      days: [c(20), c(0, 1), c(20), c(0), c(20), c(0, 1), c(0)]
    },
    {
      week: 4, targetMin: 80, rpe: 4, titleSv: 'Fjärde passet', titleEn: 'Fourth session',
      days: [c(20), c(0, 1), c(20), c(20), c(0, 1), c(20), c(0)]
    },
    {
      week: 5, targetMin: 100, rpe: 4, titleSv: 'Längre block', titleEn: 'Longer blocks',
      days: [c(25), c(0, 1), c(25), c(25), c(0, 1), c(25), c(0)]
    },
    {
      week: 6, targetMin: 120, rpe: 4, titleSv: '30-minuterspass', titleEn: '30-minute sessions',
      days: [c(30), c(0, 1), c(30), c(30), c(0, 1), c(30), c(0)]
    },
    {
      week: 7, targetMin: 135, rpe: 4, titleSv: 'Fem konditionspass', titleEn: 'Five cardio sessions',
      days: [c(25), c(25, 1), c(30), c(0), c(25, 1), c(30), c(0)]
    },
    {
      week: 8, targetMin: 150, rpe: 5, titleSv: 'WHO-målet 150 min/v', titleEn: '150 min/wk target',
      days: [c(30), c(30, 1), c(30), c(0), c(30, 1), c(30), c(0)]
    }
  ];

  var DAYS = [];
  var WEEK_START = {};
  WEEKS.forEach(function (wk) {
    WEEK_START[wk.week] = DAYS.length;
    wk.days.forEach(function (spec, di) {
      var parts = [];
      if (spec.cardioMin > 0) parts.push('cardio');
      if (spec.strength) parts.push('strength');
      DAYS.push({
        index: DAYS.length,
        week: wk.week,
        dow: di,
        dayName: DAY_NAMES[di],
        dayShort: DAY_SHORT[di],
        cardioMin: spec.cardioMin,
        strength: spec.strength,
        rest: !spec.cardioMin && !spec.strength,
        rpe: wk.rpe,
        parts: parts
      });
    });
  });

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  function localDateStr(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function todayStr() { return localDateStr((root.DayBoundary ? root.DayBoundary.now() : new Date())); }

  function parseDate(s) {
    var p = String(s || '').split('-').map(Number);
    return new Date(p[0], (p[1] || 1) - 1, p[2] || 1);
  }

  function addDays(s, n) {
    var d = parseDate(s);
    d.setDate(d.getDate() + n);
    return localDateStr(d);
  }

  function diffDays(a, b) {
    return Math.round((parseDate(b) - parseDate(a)) / 86400000);
  }

  function clampInt(val, min, max, fallback) {
    var n = Math.round(Number(val));
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  var VALID_ACTIVITIES = { cycling: 1, rowing: 1, cross: 1, walking: 1 };
  var INTENSITY_MODES = ['z2', 'z3_intervals', 'z3_tempo', 'z3_pyramid'];
  var VALID_INTENSITY = { z2: 1, z3_intervals: 1, z3_tempo: 1, z3_pyramid: 1 };
  var INTENSITY_DOW = 2; // Onsdag i vecka 5–8 (alltid rent konditionspass)

  function defaultState() {
    return {
      started: false,
      idx: 0,
      activeFrom: null,
      done: {},
      completedAt: null,
      warmupMin: 3,
      cooldownMin: 3,
      useRpe: true,
      hrLow: 110,
      hrHigh: 135,
      activity: 'cycling',
      position: 'upright',
      intensityMode: 'z2'
    };
  }

  function store(s) { return s || (root && root.localStorage) || null; }

  function isPlainObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function isDateStr(v) { return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v); }
  var VALID_POSITIONS = { upright: 1, reclined: 1, seated: 1, supine: 1 };

  function load(s) {
    var st = store(s);
    if (!st) return defaultState();
    try {
      var raw = st.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      var parsed = JSON.parse(raw);
      if (!isPlainObj(parsed)) return defaultState();
      var done = {};
      if (isPlainObj(parsed.done)) {
        Object.keys(parsed.done).forEach(function (k) {
          if (isPlainObj(parsed.done[k])) done[k] = Object.assign({}, parsed.done[k]);
        });
      }
      var hrLow = clampInt(parsed.hrLow, 70, 190, 110);
      var hrHigh = Math.max(hrLow + 5, clampInt(parsed.hrHigh, 80, 210, 135));
      return {
        started: !!parsed.started,
        idx: clampInt(parsed.idx, 0, DAYS.length, 0),
        activeFrom: isDateStr(parsed.activeFrom) ? parsed.activeFrom : null,
        done: done,
        completedAt: isDateStr(parsed.completedAt) ? parsed.completedAt : null,
        warmupMin: clampInt(parsed.warmupMin, 0, 15, 3),
        cooldownMin: clampInt(parsed.cooldownMin, 0, 15, 3),
        useRpe: typeof parsed.useRpe === 'boolean' ? parsed.useRpe : true,
        hrLow: hrLow,
        hrHigh: hrHigh,
        activity: VALID_ACTIVITIES[parsed.activity] ? parsed.activity : 'cycling',
        position: VALID_POSITIONS[parsed.position] ? parsed.position : 'upright',
        intensityMode: VALID_INTENSITY[parsed.intensityMode] ? parsed.intensityMode : 'z2'
      };
    } catch (e) {
      return defaultState();
    }
  }

  function save(state, s) {
    var st = store(s);
    if (!st) return state;
    try {
      st.setItem(STORAGE_KEY, JSON.stringify(state));
      if (root && root.POTSBackup && typeof root.POTSBackup.syncToNative === 'function') {
        root.POTSBackup.syncToNative(st);
      }
    } catch (e) {}
    return state;
  }

  function currentDay(state) {
    if (!state || state.completedAt || state.idx < 0 || state.idx >= DAYS.length) return null;
    return DAYS[state.idx];
  }

  function isPartDone(state, idx, part) {
    var row = state && state.done && state.done[idx];
    return !!(row && row[part]);
  }

  function isDayDone(state, idx) {
    var d = DAYS[idx];
    if (!d || d.rest) return false;
    return d.parts.every(function (p) { return isPartDone(state, idx, p); });
  }

  function cloneState(state) {
    var done = {};
    var src = (state && state.done) || {};
    Object.keys(src).forEach(function (k) {
      done[k] = Object.assign({}, src[k]);
    });
    return Object.assign(defaultState(), state || {}, { done: done });
  }

  function skipPassedRest(state, today) {
    var s = state;
    while (!s.completedAt && s.idx < DAYS.length && DAYS[s.idx].rest && s.activeFrom && s.activeFrom < today) {
      var nextIdx = s.idx + 1;
      if (nextIdx >= DAYS.length) {
        s = Object.assign({}, s, { idx: DAYS.length - 1, completedAt: s.activeFrom });
        break;
      }
      s = Object.assign({}, s, { idx: nextIdx, activeFrom: addDays(s.activeFrom, 1) });
    }
    return s;
  }

  function sync(state, today) {
    if (!state || !state.started || state.completedAt) return state || defaultState();
    today = today || todayStr();
    return skipPassedRest(cloneState(state), today);
  }

  function start(state, week, today) {
    today = today || todayStr();
    var wk = clampInt(week, 1, WEEKS.length, 1);
    var idx = WEEK_START[wk] != null ? WEEK_START[wk] : 0;
    while (idx < DAYS.length && DAYS[idx].rest) idx++;
    var base = cloneState(state);
    return Object.assign(base, {
      started: true,
      idx: Math.min(idx, DAYS.length - 1),
      activeFrom: today,
      done: {},
      completedAt: null
    });
  }

  function completePart(state, part, today) {
    if (!state || !state.started || state.completedAt) return state || defaultState();
    today = today || todayStr();
    var s = cloneState(state);
    var d = currentDay(s);
    if (!d || d.parts.indexOf(part) === -1) return s;
    if (!s.done[d.index]) s.done[d.index] = {};
    s.done[d.index][part] = true;
    var allDone = d.parts.every(function (p) { return !!(s.done[d.index] && s.done[d.index][p]); });
    if (allDone) {
      var nextIdx = d.index + 1;
      if (nextIdx >= DAYS.length) {
        s.completedAt = today;
      } else {
        s.idx = nextIdx;
        s.activeFrom = addDays(today, 1);
      }
    }
    return s;
  }

  function completePartIfPending(state, part, today) {
    if (!state || !state.started || state.completedAt) return state || defaultState();
    var d = currentDay(state);
    if (!d || d.parts.indexOf(part) === -1) return state;
    if (isPartDone(state, d.index, part)) return state;
    return completePart(state, part, today);
  }

  function goTo(state, targetIdx, today) {
    today = today || todayStr();
    var idx = clampInt(targetIdx, 0, DAYS.length - 1, 0);
    var s = cloneState(state);
    var nextDone = {};
    Object.keys(s.done).forEach(function (k) {
      if (Number(k) < idx) nextDone[k] = s.done[k];
    });
    s.started = true;
    s.idx = idx;
    s.activeFrom = today;
    s.done = nextDone;
    s.completedAt = null;
    return s;
  }

  function step(state, delta, today) {
    var cur = (state && typeof state.idx === 'number') ? state.idx : 0;
    return goTo(state, cur + (Number(delta) || 0), today);
  }

  function shiftWeek(state, deltaWeeks, today) {
    var d = currentDay(state) || DAYS[0];
    var targetWeek = clampInt(d.week + (Number(deltaWeeks) || 0), 1, WEEKS.length, 1);
    return goTo(state, WEEK_START[targetWeek], today);
  }

  function setConfig(state, patch) {
    patch = patch || {};
    var s = cloneState(state);
    if (patch.warmupMin !== undefined) s.warmupMin = patch.warmupMin === 0 ? 0 : clampInt(patch.warmupMin, 0, 15, s.warmupMin);
    if (patch.cooldownMin !== undefined) s.cooldownMin = patch.cooldownMin === 0 ? 0 : clampInt(patch.cooldownMin, 0, 15, s.cooldownMin);
    if (patch.useRpe !== undefined) s.useRpe = !!patch.useRpe;
    if (patch.hrLow !== undefined) s.hrLow = clampInt(patch.hrLow, 70, 195, s.hrLow);
    if (patch.hrHigh !== undefined) s.hrHigh = clampInt(patch.hrHigh, Math.max(s.hrLow + 5, 80), 205, s.hrHigh);
    else if (s.hrHigh < s.hrLow + 5) s.hrHigh = Math.min(205, s.hrLow + 5);
    if (patch.activity !== undefined && VALID_ACTIVITIES[patch.activity]) s.activity = patch.activity;
    if (patch.position !== undefined) s.position = patch.position === 'reclined' ? 'reclined' : 'upright';
    if (patch.intensityMode !== undefined && VALID_INTENSITY[patch.intensityMode]) s.intensityMode = patch.intensityMode;
    return s;
  }

  function reset(state) {
    var prev = state || defaultState();
    var fresh = defaultState();
    fresh.warmupMin = prev.warmupMin != null ? prev.warmupMin : fresh.warmupMin;
    fresh.cooldownMin = prev.cooldownMin != null ? prev.cooldownMin : fresh.cooldownMin;
    fresh.useRpe = prev.useRpe != null ? !!prev.useRpe : fresh.useRpe;
    fresh.hrLow = prev.hrLow != null ? prev.hrLow : fresh.hrLow;
    fresh.hrHigh = prev.hrHigh != null ? prev.hrHigh : fresh.hrHigh;
    fresh.activity = VALID_ACTIVITIES[prev.activity] ? prev.activity : fresh.activity;
    fresh.position = prev.position === 'reclined' ? 'reclined' : 'upright';
    fresh.intensityMode = VALID_INTENSITY[prev.intensityMode] ? prev.intensityMode : fresh.intensityMode;
    return fresh;
  }

  function status(state, today) {
    if (!state || !state.started) return 'not_started';
    if (state.completedAt) return 'finished';
    today = today || todayStr();
    var d = currentDay(state);
    if (!d) return 'finished';
    if (state.activeFrom && state.activeFrom > today) return 'waiting';
    if (d.rest) return 'rest';
    return 'active';
  }

  function weekInfo(weekNum) {
    var wk = clampInt(weekNum, 1, WEEKS.length, 1);
    return WEEKS[wk - 1];
  }

  function zone3Bounds(state) {
    var s = Object.assign(defaultState(), state || {});
    var hrLow = clampInt(s.hrLow, 70, 195, 110);
    var hrHigh = clampInt(s.hrHigh, Math.max(hrLow + 5, 80), 205, 135);
    var span = Math.max(10, hrHigh - hrLow);
    var low = Math.min(200, hrHigh);
    var high = Math.min(210, Math.max(low + 5, hrHigh + span));
    return { low: low, high: high };
  }

  function isIntensityDay(day, state) {
    if (!day || day.week < 5 || day.dow !== INTENSITY_DOW || !day.cardioMin) return false;
    var mode = state && VALID_INTENSITY[state.intensityMode] ? state.intensityMode : 'z2';
    return mode !== 'z2';
  }

  function buildWorkSegments(d, mode, useRpe, rpe, hrLow, hrHigh, z3) {
    var mins = d.cardioMin;
    var z2TextSv = useRpe
      ? ('Håll ett jämnt, måttligt samtalstempo runt RPE ' + rpe + '/10.')
      : ('Håll ett jämnt tempo inom ' + hrLow + '–' + hrHigh + ' bpm (RPE ' + rpe + '/10).');
    var z2TextEn = useRpe
      ? ('Hold a steady, moderate conversational pace around RPE ' + rpe + '/10.')
      : ('Hold a steady pace within ' + hrLow + '–' + hrHigh + ' bpm (RPE ' + rpe + '/10).');

    if (mode === 'z3_intervals') {
      var workMin = d.week >= 8 ? 4 : 3;
      var recMin = 2;
      var reps = Math.max(2, Math.floor(mins / (workMin + recMin)));
      var out = [];
      for (var i = 0; i < reps; i++) {
        out.push({
          zone: 'mss',
          minutes: workMin,
          seconds: workMin * 60,
          rpe: [6, 7],
          instructionSv: useRpe
            ? ('Intervall ' + (i + 1) + '/' + reps + ': piggt tempo runt RPE 6–7/10 (korta meningar).')
            : ('Intervall ' + (i + 1) + '/' + reps + ': Zon 3 (' + z3.low + '–' + z3.high + ' bpm, RPE 6–7/10).'),
          instructionEn: useRpe
            ? ('Interval ' + (i + 1) + '/' + reps + ': brisk pace around RPE 6–7/10 (short phrases).')
            : ('Interval ' + (i + 1) + '/' + reps + ': Zone 3 (' + z3.low + '–' + z3.high + ' bpm, RPE 6–7/10).')
        });
        out.push({
          zone: 'base',
          minutes: recMin,
          seconds: recMin * 60,
          rpe: [3, 4],
          instructionSv: useRpe
            ? 'Aktiv vila: lugna ner till bekvämt samtalstempo (RPE 3–4/10).'
            : ('Aktiv vila: låt pulsen sjunka till Zon 2 (' + hrLow + '–' + hrHigh + ' bpm).'),
          instructionEn: useRpe
            ? 'Active recovery: ease back to a comfortable conversational pace (RPE 3–4/10).'
            : ('Active recovery: let heart rate settle into Zone 2 (' + hrLow + '–' + hrHigh + ' bpm).')
        });
      }
      var used = reps * (workMin + recMin);
      if (mins > used) {
        out.push({
          zone: 'base',
          minutes: mins - used,
          seconds: (mins - used) * 60,
          rpe: [rpe, rpe],
          instructionSv: z2TextSv,
          instructionEn: z2TextEn
        });
      }
      return out;
    }

    if (mode === 'z3_tempo') {
      return [{
        zone: 'mss',
        minutes: mins,
        seconds: mins * 60,
        rpe: [6, 6],
        instructionSv: useRpe
          ? 'Jämnt tempopass: "bekvämt ansträngande" runt RPE 6/10.'
          : ('Jämnt Zon 3-tempopass inom ' + z3.low + '–' + z3.high + ' bpm (RPE 6/10).'),
        instructionEn: useRpe
          ? 'Steady tempo block: comfortably hard around RPE 6/10.'
          : ('Steady Zone 3 tempo within ' + z3.low + '–' + z3.high + ' bpm (RPE 6/10).')
      }];
    }

    if (mode === 'z3_pyramid') {
      var edge = Math.max(4, Math.round(mins * 0.24));
      var mid = Math.max(6, mins - edge * 2);
      return [
        {
          zone: 'base',
          minutes: edge,
          seconds: edge * 60,
          rpe: [rpe, rpe],
          instructionSv: useRpe
            ? ('Bygg upp lugnt i samtalstempo (RPE ' + rpe + '/10) inför mittblocket.')
            : ('Bygg upp i Zon 2 (' + hrLow + '–' + hrHigh + ' bpm) inför mittblocket.'),
          instructionEn: useRpe
            ? ('Build calmly at conversational pace (RPE ' + rpe + '/10) before the middle block.')
            : ('Build in Zone 2 (' + hrLow + '–' + hrHigh + ' bpm) before the middle block.')
        },
        {
          zone: 'mss',
          minutes: mid,
          seconds: mid * 60,
          rpe: [6, 6],
          instructionSv: useRpe
            ? 'Mittblock i stadigt tempo (RPE 6/10 — korta meningar).'
            : ('Mittblock i Zon 3 (' + z3.low + '–' + z3.high + ' bpm, RPE 6/10).'),
          instructionEn: useRpe
            ? 'Middle block at steady tempo (RPE 6/10 — short phrases).'
            : ('Middle block in Zone 3 (' + z3.low + '–' + z3.high + ' bpm, RPE 6/10).')
        },
        {
          zone: 'base',
          minutes: edge,
          seconds: edge * 60,
          rpe: [rpe, rpe],
          instructionSv: useRpe
            ? ('Avsluta mjukt tillbaka i samtalstempo (RPE ' + rpe + '/10).')
            : ('Avsluta mjukt tillbaka i Zon 2 (' + hrLow + '–' + hrHigh + ' bpm).'),
          instructionEn: useRpe
            ? ('Finish smoothly back at conversational pace (RPE ' + rpe + '/10).')
            : ('Finish smoothly back in Zone 2 (' + hrLow + '–' + hrHigh + ' bpm).')
        }
      ];
    }

    return [{
      zone: 'base',
      minutes: mins,
      seconds: mins * 60,
      rpe: [rpe, rpe],
      instructionSv: z2TextSv,
      instructionEn: z2TextEn
    }];
  }

  function buildCardioSession(state) {
    var s = Object.assign(defaultState(), state || {});
    var d = currentDay(s);
    if (!d || !d.cardioMin) return null;

    var warmupMin = s.warmupMin === 0 ? 0 : clampInt(s.warmupMin, 0, 15, 3);
    var cooldownMin = s.cooldownMin === 0 ? 0 : clampInt(s.cooldownMin, 0, 15, 3);
    var useRpe = s.useRpe !== false;
    var rpe = clampInt(d.rpe, 1, 8, 3);
    var hrLow = clampInt(s.hrLow, 70, 195, 110);
    var hrHigh = clampInt(s.hrHigh, Math.max(hrLow + 5, 80), 205, 135);
    var z3 = zone3Bounds(s);
    var activeMode = isIntensityDay(d, s) ? s.intensityMode : 'z2';
    var activity = VALID_ACTIVITIES[s.activity] ? s.activity : 'cycling';
    var position = s.position === 'reclined' ? 'reclined' : 'upright';

    var segments = [];
    if (warmupMin > 0) {
      segments.push({
        zone: 'warmup',
        minutes: warmupMin,
        seconds: warmupMin * 60,
        rpe: [1, 2],
        instructionSv: 'Börja lugnt och mjukt (RPE 1–2/10) så kroppen hinner komma igång.',
        instructionEn: 'Start gently (RPE 1–2/10) to let your body ease into movement.'
      });
    }
    var workSegs = buildWorkSegments(d, activeMode, useRpe, rpe, hrLow, hrHigh, z3);
    workSegs.forEach(function (seg) { segments.push(seg); });
    if (cooldownMin > 0) {
      segments.push({
        zone: 'cooldown',
        minutes: cooldownMin,
        seconds: cooldownMin * 60,
        rpe: [1, 1],
        instructionSv: 'Sakta ner gradvis och låt pulsen sjunka lugnt (RPE 1/10).',
        instructionEn: 'Slow down gradually and let your heart rate come down calmly (RPE 1/10).'
      });
    }

    var totalSec = segments.reduce(function (sum, seg) { return sum + seg.seconds; }, 0);
    var totalMin = Math.round(totalSec / 60);
    var zones = {
      bpLow: hrLow,
      bpHigh: hrHigh,
      mssLow: z3.low,
      mssHigh: z3.high,
      rpLow: Math.min(212, z3.high + 1),
      rpHigh: Math.min(220, z3.high + 12),
      recMax: hrLow
    };

    var modeTagSv = activeMode === 'z3_intervals' ? 'Zon 3-intervaller'
      : activeMode === 'z3_tempo' ? 'Zon 3-tempo'
      : activeMode === 'z3_pyramid' ? 'Zon 2→3→2'
      : null;
    var modeTagEn = activeMode === 'z3_intervals' ? 'Zone 3 intervals'
      : activeMode === 'z3_tempo' ? 'Zone 3 tempo'
      : activeMode === 'z3_pyramid' ? 'Zone 2→3→2'
      : null;
    var targetSummarySv = activeMode === 'z2'
      ? (useRpe ? ('RPE ' + rpe + '/10') : (hrLow + '–' + hrHigh + ' bpm'))
      : (useRpe ? (modeTagSv + ' · RPE 6–7') : (modeTagSv + ' · ' + z3.low + '–' + z3.high + ' bpm'));
    var targetSummaryEn = activeMode === 'z2'
      ? (useRpe ? ('RPE ' + rpe + '/10') : (hrLow + '–' + hrHigh + ' bpm'))
      : (useRpe ? (modeTagEn + ' · RPE 6–7') : (modeTagEn + ' · ' + z3.low + '–' + z3.high + ' bpm'));

    return {
      isOpen: true,
      intensityMode: activeMode,
      day: {
        index: 'base-' + d.index,
        program: 'base',
        week: d.week,
        month: null,
        rest: false,
        strength: d.strength,
        kind: activeMode === 'z2' ? 'base' : 'mss',
        parts: ['cardio'],
        cardio: {
          code: 'BASE-W' + d.week + 'D' + (d.dow + 1),
          mode: (activity === 'cycling' && position === 'reclined') ? '1' : (activity === 'cycling' ? '2' : '3'),
          kind: activeMode === 'z2' ? 'base' : 'mss',
          segments: segments,
          totalSec: totalSec,
          totalMin: totalMin
        }
      },
      zones: zones,
      betaBlocker: useRpe,
      workMinutes: d.cardioMin,
      warmupMin: warmupMin,
      cooldownMin: cooldownMin,
      target: {
        useRpe: useRpe,
        rpe: activeMode === 'z2' ? rpe : 6,
        low: activeMode === 'z2' ? hrLow : z3.low,
        high: activeMode === 'z2' ? hrHigh : z3.high,
        pacingMode: false,
        hasRestingHr: !useRpe,
        explicitRpe: useRpe
      },
      defaultActivity: activity,
      defaultPosition: position,
      kickerSv: 'Basbyggare · Vecka ' + d.week + '/8',
      kickerEn: 'Base Builder · Week ' + d.week + '/8',
      subtitleSv: targetSummarySv + ' · ' + d.dayName,
      subtitleEn: targetSummaryEn + ' · ' + d.dayName
    };
  }

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    DAY_NAMES: DAY_NAMES,
    DAY_SHORT: DAY_SHORT,
    INTENSITY_MODES: INTENSITY_MODES,
    INTENSITY_DOW: INTENSITY_DOW,
    WEEKS: WEEKS,
    DAYS: DAYS,
    WEEK_START: WEEK_START,
    todayStr: todayStr,
    localDateStr: localDateStr,
    addDays: addDays,
    diffDays: diffDays,
    defaultState: defaultState,
    load: load,
    save: save,
    currentDay: currentDay,
    isPartDone: isPartDone,
    isDayDone: isDayDone,
    sync: sync,
    start: start,
    completePart: completePart,
    completePartIfPending: completePartIfPending,
    goTo: goTo,
    step: step,
    shiftWeek: shiftWeek,
    setConfig: setConfig,
    reset: reset,
    status: status,
    weekInfo: weekInfo,
    zone3Bounds: zone3Bounds,
    isIntensityDay: isIntensityDay,
    buildCardioSession: buildCardioSession
  };

  root.BaseEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
