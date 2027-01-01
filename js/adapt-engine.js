/*
 * Stegbaserat POTS-träningsprogram inspirerat av Utah ADaPT
 * (Autonomic Disorder adaptive Physical Therapy, University of Utah / Intermountain Health).
 * Oberoende implementation utan koppling till eller godkännande från University of Utah.
 *
 * Ren JS (inget JSX), körbar både i webbläsaren och i Node (tests/adapt.test.js).
 * Lagring: localStorage ('adapt_v1'). Datum: lokala 'YYYY-MM-DD'-strängar.
 */
(function (root) {
  'use strict';

  var STORAGE_KEY = 'adapt_v1';
  var MAX_LOG = 300;
  var RHR_MIN = 35;
  var RHR_MAX = 150;
  var DUR_MIN = 1;
  var DUR_MAX = 60;
  var WU_MIN = 1;
  var WU_MAX = 20;
  var INTERVAL_WORK_MIN = 2;
  var INTERVAL_WORK_MAX = 5;
  var PERSONAL_GOAL_MAX = 140;
  var MICRO_PRESETS = {
    '30_60': { workSec: 30, restSec: 60 },
    '45_90': { workSec: 45, restSec: 90 },
    '60_120': { workSec: 60, restSec: 120 }
  };
  var REQUIRED_QUALIFYING_DAYS = 3;
  var WEEKLY_CARDIO_GOAL = 3;
  var WEEKLY_STRENGTH_GOAL = 2;
  var WEEKLY_CARDIO_MIN = 2;
  var WEEKLY_CARDIO_MAX = 5;
  var WEEKLY_STRENGTH_MIN = 1;
  var WEEKLY_STRENGTH_MAX = 3;
  var WEEKLY_ACTIVE_MAX = 6;
  var PACING_OFFSET_HIGH = 15;
  var SYMPTOM_EDIT_MAX_DAYS = 3;
  var PACING_SUGGEST_WORSE_21 = 3;
  var SHORT_GAP_DAYS = 4;
  var REENTRY_GAP_DAYS = 10;
  var CALIBRATION_MIN_DAYS = 7;
  var CALIBRATION_MIN_SESSIONS = 2;
  var GENTLE_STRENGTH_FLOOR_FALLBACK = {
    standingOrigA: 'chopOrigA',
    standingOrigB: 'chopOrigB',
    standingA: 'chopA',
    standingB: 'chopB'
  };
  var GENTLE_STRENGTH_SKIP = {
    st_p_plankan: 1,
    st_a_plankan: 1,
    st_p_sidoplanka_v: 1,
    st_p_sidoplanka_h: 1,
    st_p_ryggextension: 1,
    st_b_ryggextension: 1,
    st_p_ligg_skulderdrag: 1
  };

  var STAGES = [
    {
      id: 0,
      key: 'preconditioning',
      posture: 'supine',
      shortSv: 'Förfas',
      shortEn: 'Pre',
      nameSv: 'Förfas · Mycket skonsam',
      nameEn: 'Preconditioning · Very gentle',
      taglineSv: 'Liggande mikrorörelser & andning vid hög symtombörda',
      taglineEn: 'Supine gentle movement & breathing for severe symptoms',
      examplesSv: 'Hälglidningar i säng/på matta, lätta benrörelser, mjuk golvpedal, lugn diafragmaandning.',
      examplesEn: 'Heel slides in bed/on mat, gentle leg movements, easy floor pedals, calm diaphragmatic breathing.',
      strengthHintSv: 'Enbart liggande styrka (stäng gärna av Sittande i Tillåtna positioner).',
      strengthHintEn: 'Supine strength only (disable Seated under Allowed postures if helpful).',
      measureHintSv: 'Ligg helt plant och vila lugnt i 5 minuter innan du läser av vilopulsen.',
      measureHintEn: 'Lie completely flat and rest quietly for 5 minutes before reading resting HR.',
      defaultActivity: 'cycling',
      defaultPosition: 'reclined',
      defaultDuration: 5,
      goalMin: 10,
      offsetLow: 10,
      offsetHigh: 15,
      stepBpm: 5,
      maxStep: 1,
      rpeStart: 1
    },
    {
      id: 1,
      key: 'supine',
      posture: 'supine',
      shortSv: 'Liggande',
      shortEn: 'Supine',
      nameSv: 'Steg 1 · Liggande',
      nameEn: 'Stage 1 · Supine',
      taglineSv: 'Plant ryggläge utan gravitationsstress',
      taglineEn: 'Flat horizontal position without gravity load',
      examplesSv: 'Liggande trampcykel (pedaltränare), simning / benspark med platta, rytmiska häl- och väggglidningar.',
      examplesEn: 'Supine cycling (floor pedals), swimming / kickboard laps, rhythmic heel and wall slides.',
      strengthHintSv: 'Liggande styrka (stäng gärna av Sittande om övergången triggar yrsel).',
      strengthHintEn: 'Supine strength (disable Seated if sitting triggers dizziness).',
      measureHintSv: 'Ligg plant på rygg i 5 minuter i stillhet innan du mäter vilopulsen.',
      measureHintEn: 'Lie flat on your back quietly for 5 minutes before measuring resting HR.',
      defaultActivity: 'cycling',
      defaultPosition: 'reclined',
      defaultDuration: 10,
      goalMin: 20,
      offsetLow: 15,
      offsetHigh: 20,
      stepBpm: 5,
      maxStep: 3,
      rpeStart: 2
    },
    {
      id: 2,
      key: 'recumbent',
      posture: 'recumbent',
      shortSv: 'Halvlutad',
      shortEn: 'Recumbent',
      nameSv: 'Steg 2 · Halvlutad',
      nameEn: 'Stage 2 · Recumbent',
      taglineSv: 'Tillbakalutad med ryggstöd (recumbent)',
      taglineEn: 'Semi-reclined with back support',
      examplesSv: 'Recumbent-cykel (tillbakalutad så höften inte kläms ihop), tillbakalutad stepper, eller lugn rodd (välj hellre cykel om axlarna lätt blir ömma eller instabila).',
      examplesEn: 'Recumbent bike (reclined back so hips aren’t cramped), recumbent stepper, or gentle rowing (prefer cycling if your shoulders easily feel sore or unstable).',
      strengthHintSv: 'Liggande eller halvlutad styrka. Håll pulsen under din konditionszon.',
      strengthHintEn: 'Supine or semi-reclined strength. Keep HR below your cardio target.',
      measureHintSv: 'Sitt tillbakalutad på din recumbent-cykel (eller i samma lutning) i 5 minuter i vila.',
      measureHintEn: 'Sit reclined on your recumbent bike (or at the same angle) quietly for 5 minutes.',
      defaultActivity: 'cycling',
      defaultPosition: 'reclined',
      defaultDuration: 10,
      goalMin: 20,
      offsetLow: 15,
      offsetHigh: 20,
      stepBpm: 5,
      maxStep: 3,
      rpeStart: 2
    },
    {
      id: 3,
      key: 'seated',
      posture: 'seated',
      shortSv: 'Sittande',
      shortEn: 'Seated',
      nameSv: 'Steg 3 · Sittande (upprätt)',
      nameEn: 'Stage 3 · Seated (upright)',
      taglineSv: 'Upprätt sittande — första steget med överkroppen uppe',
      taglineEn: 'Upright seated — first stage with torso upright',
      examplesSv: 'Upprätt motionscykel, sittande stepper, eller roddmaskin (välj hellre cykel om axlarna lätt blir ömma eller instabila).',
      examplesEn: 'Upright stationary bike, upright seated stepper, or rowing machine (prefer cycling if your shoulders easily feel sore or unstable).',
      strengthHintSv: 'Golv + sittande styrka (Styrka A/B). Håll pulsen under din konditionszon.',
      strengthHintEn: 'Floor & seated strength (Strength A/B). Keep HR below your cardio target.',
      measureHintSv: 'Sitt lugnt upprätt på cykeln eller en stol med fötterna i golvet i 5 minuter innan avläsning.',
      measureHintEn: 'Sit quietly upright on the bike or a chair with feet down for 5 minutes before reading.',
      defaultActivity: 'cycling',
      defaultPosition: 'upright',
      defaultDuration: 10,
      goalMin: 20,
      offsetLow: 15,
      offsetHigh: 20,
      stepBpm: 5,
      maxStep: 3,
      rpeStart: 2
    },
    {
      id: 4,
      key: 'standing',
      posture: 'standing',
      shortSv: 'Stående',
      shortEn: 'Standing',
      nameSv: 'Steg 4 · Stående',
      nameEn: 'Stage 4 · Standing',
      taglineSv: 'Full gravitation — börja lugnt, bygg vidare mot rask gång, jogg eller mixa med cykel',
      taglineEn: 'Full gravity — start easy, build toward brisk walking, jogging, or mix with cycling',
      examplesSv: 'Börja lugnt med gång eller crosstrainer (gravitationen ökar belastningen), och trappa sedan upp mot rask gång, lutning, jogg eller intervaller. Fortsätt gärna cykla vid sidan av — eller gå till underhåll från Steg 3.',
      examplesEn: 'Start easy with walking or elliptical (gravity adds load), then build toward brisk walking, incline, jogging, or intervals. Feel free to keep cycling alongside — or stay in maintenance from Stage 3.',
      strengthHintSv: 'Golv + sittande styrka (och ev. lätta stående övningar när kroppen tål det).',
      strengthHintEn: 'Floor & seated strength (plus gentle standing moves once well tolerated).',
      measureHintSv: 'Stå lugnt med lätt stöd mot vägg/handtag (ej låsta knän) i upp till 5 min — avbryt och sitt ner vid yrsel!',
      measureHintEn: 'Stand quietly with light support (soft knees) for up to 5 min — stop and sit down if dizzy!',
      defaultActivity: 'walking',
      defaultPosition: 'upright',
      defaultDuration: 10,
      goalMin: 20,
      offsetLow: 15,
      offsetHigh: 20,
      stepBpm: 5,
      maxStep: 3,
      rpeStart: 2
    }
  ];

  var SYMPTOM_META = {
    ok: {
      id: 'ok',
      labelSv: 'Stabilt',
      labelEn: 'Steady',
      shortHintSv: 'Som vanligt',
      shortHintEn: 'As usual',
      hintSv: 'Inga eller minimala extra symtom',
      hintEn: 'No or minimal extra symptoms'
    },
    mild: {
      id: 'mild',
      labelSv: 'Lätt känning',
      labelEn: 'Mild rise',
      shortHintSv: 'Milt, hanterbart',
      shortHintEn: 'Mild, manageable',
      hintSv: 'Hanterbart — stanna kvar på nivån',
      hintEn: 'Manageable — hold current level'
    },
    worse: {
      id: 'worse',
      labelSv: 'Tydligt sämre',
      labelEn: 'Clearly worse',
      shortHintSv: 'Skov / bakslag',
      shortHintEn: 'Flare / setback',
      hintSv: 'Tydlig försämring — dags att backa',
      hintEn: 'Noticeable flare — time to ease back'
    }
  };

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function toDateStr(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseDate(s) {
    if (!s || typeof s !== 'string') return null;
    var p = s.slice(0, 10).split('-');
    if (p.length !== 3) return null;
    var d = new Date(+p[0], +p[1] - 1, +p[2]);
    return isNaN(d.getTime()) ? null : d;
  }
  function todayStr() { return toDateStr((root.DayBoundary ? root.DayBoundary.now() : new Date())); }
  function addDays(s, n) { var d = parseDate(s) || new Date(); d.setDate(d.getDate() + n); return toDateStr(d); }
  function diffDays(a, b) {
    var da = parseDate(a), db = parseDate(b);
    if (!da || !db) return 0;
    return Math.round((db - da) / 86400000);
  }
  function mondayOfWeek(s) {
    var d = parseDate(s) || new Date();
    var dow = (d.getDay() + 6) % 7;
    return addDays(toDateStr(d), -dow);
  }

  function clampInt(v, lo, hi, fallback) {
    var n = Math.round(Number(v));
    if (!Number.isFinite(n)) return fallback;
    return Math.max(lo, Math.min(hi, n));
  }

  function clampStage(stage) {
    return clampInt(stage, 0, STAGES.length - 1, 1);
  }

  function getStage(stage) {
    return STAGES[clampStage(stage)];
  }

  function sanitizeRhr(v) {
    if (v === undefined || v === null || String(v).trim() === '') return null;
    var n = Math.round(Number(v));
    if (!Number.isFinite(n) || n < RHR_MIN || n > RHR_MAX) return null;
    return n;
  }

  function sanitizeSymptom(v) {
    return (v === 'ok' || v === 'mild' || v === 'worse') ? v : null;
  }

  function sanitizeMicroPreset(v) {
    return (v && Object.prototype.hasOwnProperty.call(MICRO_PRESETS, v)) ? v : null;
  }

  function sanitizePersonalGoal(v, shouldTrim) {
    if (typeof v !== 'string') return '';
    var s = v.replace(/[\r\n]+/g, ' ');
    if (shouldTrim) s = s.trim();
    return s.slice(0, PERSONAL_GOAL_MAX);
  }

  var MAX_RHR_HISTORY = 120;

  function defaultCalibration(status) {
    return {
      status: (status === 'done' || status === 'skipped') ? status : 'pending',
      earlyDone: false,
      earlyChoice: null,
      earlyAt: null,
      completedAt: null
    };
  }

  function sanitizeCalibration(raw, isExistingStarted) {
    if (!raw || typeof raw !== 'object') {
      return defaultCalibration(isExistingStarted ? 'done' : 'pending');
    }
    var st = (raw.status === 'done' || raw.status === 'skipped' || raw.status === 'pending')
      ? raw.status
      : (isExistingStarted ? 'done' : 'pending');
    var ch = (raw.earlyChoice === 'too_hard' || raw.earlyChoice === 'just_right' || raw.earlyChoice === 'easy')
      ? raw.earlyChoice
      : null;
    return {
      status: st,
      earlyDone: !!raw.earlyDone,
      earlyChoice: ch,
      earlyAt: (typeof raw.earlyAt === 'string' && /^\d{4}-\d{2}-\d{2}/.test(raw.earlyAt)) ? raw.earlyAt.slice(0, 10) : null,
      completedAt: (typeof raw.completedAt === 'string' && /^\d{4}-\d{2}-\d{2}/.test(raw.completedAt)) ? raw.completedAt.slice(0, 10) : null
    };
  }

  function defaultState() {
    return {
      version: 1,
      started: false,
      startedAt: null,
      stage: 1,
      step: 0,
      useRpe: false,
      pacingMode: false,         // Försiktigt tempo: pausar upptrappning och behandlar puls som tak (vilopuls + 15 bpm)
      maintenanceMode: false,    // Underhållsläge: stanna i valt steg utan uppgraderingsförslag
      personalGoal: '',          // Valfritt eget vardagsmål (fritext)
      progressionMode: 'manual', // Endast manuellt läge: användaren väljer och godkänner alltid själv alla ändringar
      calibration: defaultCalibration('pending'),
      lastAutoKey: null,
      lastAutoChange: null,
      lastAutoBase: null,
      autoMatchStrengthPostures: true,
      strengthHrAlert: true,
      weeklyCardioGoal: WEEKLY_CARDIO_GOAL,
      weeklyStrengthGoal: WEEKLY_STRENGTH_GOAL,
      durationMin: 10,
      warmupMin: 4,
      cooldownMin: 4,
      splitBlocks: 1,         // 1 = sammanhängande, 2 eller 3 = uppdelat med 2 min aktiv vila
      microPreset: null,      // null | '30_60' | '45_90' | '60_120' (Förfas 1:2 mikroblock)
      intervalWorkMin: 2,     // 2–5 min arbete (1:1 återhämtning)
      sessionMode: 'steady',  // 'steady' | 'interval'
      restingHrByStage: {},   // { '0': 68, '1': 68, '2': 74, '3': 86, '4': 108 }
      measuredAtByStage: {},  // { '1': 'YYYY-MM-DD' }
      restingHrHistory: [],   // [{ date: 'YYYY-MM-DD', stage: 0..4, bpm: 72 }] senaste först
      lastTrainingDate: null,
      log: []                 // [{ id, date, type, stage, step, minutes, continuous, symptom, ... }] senaste först
    };
  }

  function weeklyGoalsFor(state) {
    var s = state || defaultState();
    var cardio = clampInt(s.weeklyCardioGoal != null ? s.weeklyCardioGoal : WEEKLY_CARDIO_GOAL, WEEKLY_CARDIO_MIN, WEEKLY_CARDIO_MAX, WEEKLY_CARDIO_GOAL);
    var strength = clampInt(s.weeklyStrengthGoal != null ? s.weeklyStrengthGoal : WEEKLY_STRENGTH_GOAL, WEEKLY_STRENGTH_MIN, WEEKLY_STRENGTH_MAX, WEEKLY_STRENGTH_GOAL);
    if (cardio + strength > WEEKLY_ACTIVE_MAX) {
      strength = Math.max(WEEKLY_STRENGTH_MIN, WEEKLY_ACTIVE_MAX - cardio);
      if (cardio + strength > WEEKLY_ACTIVE_MAX) {
        cardio = Math.max(WEEKLY_CARDIO_MIN, WEEKLY_ACTIVE_MAX - strength);
      }
    }
    return {
      cardioGoal: cardio,
      strengthGoal: strength,
      activeGoal: cardio + strength
    };
  }

  // Rekommenderade styrkepositioner för respektive ADaPT-steg:
  // Steg 0–2: bara liggande · Steg 3: liggande + sittande · Steg 4: alla.
  function recommendedPosturesForStage(stageId) {
    var id = clampStage(stageId);
    if (id <= 2) return { liggande: true, sittande: false, 'stående': false };
    if (id === 3) return { liggande: true, sittande: true, 'stående': false };
    return { liggande: true, sittande: true, 'stående': true };
  }

  function effectiveStrengthPostures(state, globalPostures) {
    var s = state || defaultState();
    var base = globalPostures || { liggande: true, sittande: true, 'stående': true };
    if (!s.autoMatchStrengthPostures) return base;
    var rec = recommendedPosturesForStage(s.stage);
    var merged = {
      liggande: !!(base.liggande && rec.liggande),
      sittande: !!(base.sittande && rec.sittande),
      'stående': !!(base['stående'] && rec['stående'])
    };
    if (!merged.liggande && !merged.sittande && !merged['stående']) return rec;
    return merged;
  }

  function appendRestingHrHistory(list, stageId, bpm, date) {
    var clean = sanitizeRhr(bpm);
    if (clean == null) return Array.isArray(list) ? list.slice(0, MAX_RHR_HISTORY) : [];
    var st = clampStage(stageId);
    var d = (date && /^\d{4}-\d{2}-\d{2}/.test(String(date))) ? String(date).slice(0, 10) : todayStr();
    var arr = Array.isArray(list) ? list.filter(function (x) {
      return x && !(String(x.date).slice(0, 10) === d && Number(x.stage) === st);
    }) : [];
    return [{ date: d, stage: st, bpm: clean }].concat(arr).slice(0, MAX_RHR_HISTORY);
  }

  function restingHrTrend(state) {
    var s = state || defaultState();
    var raw = Array.isArray(s.restingHrHistory) ? s.restingHrHistory.slice() : [];
    var byStage = {};
    STAGES.forEach(function (st) {
      byStage[String(st.id)] = { stage: st.id, points: [], first: null, latest: null, change: null, count: 0 };
    });

    // Bakåtkompatibilitet: om restingHrHistory saknas men restingHrByStage finns, seeda en punkt per mätt steg.
    if (raw.length === 0 && s.restingHrByStage) {
      var dates = s.measuredAtByStage || {};
      STAGES.forEach(function (st) {
        var key = String(st.id);
        var val = sanitizeRhr(s.restingHrByStage[key] != null ? s.restingHrByStage[key] : s.restingHrByStage[st.id]);
        if (val != null) {
          raw.push({ date: dates[key] || dates[st.id] || s.startedAt || todayStr(), stage: st.id, bpm: val });
        }
      });
    }

    var clean = raw
      .filter(function (x) { return x && sanitizeRhr(x.bpm) != null && x.date; })
      .map(function (x) { return { date: String(x.date).slice(0, 10), stage: clampStage(x.stage), bpm: sanitizeRhr(x.bpm) }; });

    // Kronologisk ordning (äldst först) per steg.
    var chrono = clean.slice().sort(function (a, b) {
      return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0);
    });
    chrono.forEach(function (p) {
      byStage[String(p.stage)].points.push(p);
    });
    STAGES.forEach(function (st) {
      var b = byStage[String(st.id)];
      b.count = b.points.length;
      if (b.count > 0) {
        b.first = b.points[0];
        b.latest = b.points[b.count - 1];
        b.change = b.count >= 2 ? b.latest.bpm - b.first.bpm : null;
      }
    });

    var recent = clean.slice().sort(function (a, b) {
      return a.date > b.date ? -1 : (a.date < b.date ? 1 : b.stage - a.stage);
    });

    return {
      byStage: byStage,
      recent: recent,
      totalMeasurements: recent.length
    };
  }

  function buildGentleOverride(state) {
    var s = state || defaultState();
    var curStage = clampStage(s.stage);
    var gentleStage = curStage > 0 ? curStage - 1 : 0;
    var curDur = clampInt(s.durationMin, DUR_MIN, DUR_MAX, getStage(curStage).defaultDuration);
    var gentleDur = Math.max(DUR_MIN, Math.round(curDur / 2));
    return {
      stage: gentleStage,
      step: 0,
      durationMin: gentleDur,
      warmupMin: Math.min(3, clampInt(s.warmupMin, WU_MIN, WU_MAX, 4)),
      cooldownMin: Math.min(3, clampInt(s.cooldownMin, WU_MIN, WU_MAX, 4)),
      splitBlocks: 1,
      sessionMode: 'steady',
      gentle: true
    };
  }

  function buildIntervalOverride(state, opts) {
    var s = state || defaultState();
    opts = opts || {};
    var curStage = clampStage(opts.stage != null ? opts.stage : s.stage);
    var info = getStage(curStage);
    var step = clampInt(opts.step != null ? opts.step : s.step, 0, info.maxStep, 0);
    var curDur = clampInt(opts.durationMin != null ? opts.durationMin : s.durationMin, DUR_MIN, DUR_MAX, info.defaultDuration);
    var ivWork = clampInt(
      opts.intervalWorkMin != null ? opts.intervalWorkMin : (s.intervalWorkMin != null ? s.intervalWorkMin : 3),
      INTERVAL_WORK_MIN,
      INTERVAL_WORK_MAX,
      3
    );
    return {
      stage: curStage,
      step: step,
      durationMin: Math.max(8, curDur),
      sessionMode: 'interval',
      intervalWorkMin: ivWork,
      oneOffInterval: true
    };
  }

  function gentleStrengthPassId(passId) {
    return GENTLE_STRENGTH_FLOOR_FALLBACK[passId] || passId;
  }

  // Bygger ett skonsamt styrkepass: bara liggande basövningar, 1 set, nivå 1 (inga plankor eller magläge).
  function buildGentleStrengthPlan(passId, exercises, settings, potsApi) {
    var P = potsApi || root.POTS;
    if (!P || !exercises) return null;
    var targetPass = P.getPassById(gentleStrengthPassId(passId));
    if (!targetPass) return null;
    var lyingOnly = { liggande: true, sittande: false, 'stående': false };
    var rawIds = P.passIds(targetPass, Object.assign({}, settings || {}, { allowedPostures: lyingOnly }));
    var skipped = (settings && settings.chopSkipped) || {};
    var lyingIds = rawIds.filter(function (id) {
      var ex = exercises[id];
      if (ex && ex.skipKey && skipped[ex.skipKey]) return false;
      if (ex && ex.posture && ex.posture !== 'liggande') return false;
      return true;
    });
    var ids = lyingIds.filter(function (id) { return !GENTLE_STRENGTH_SKIP[id]; });
    if (!ids.length) ids = lyingIds;
    if (!ids.length) return null;

    var timingOverrides = (settings && settings.exerciseTimingOverrides) || {};
    var chopRest = Object.assign({}, targetPass.rest || {}, (settings && settings.chopRest) || {});
    var resolved = {};
    ids.forEach(function (id) {
      var base = P.resolveExercise(exercises[id], 1, timingOverrides);
      if (!base) return;
      var copy = Object.assign({}, base, { sets: 1 });
      delete copy.progression;
      if (copy.exitRest !== undefined && chopRest.sideRest !== undefined) {
        copy.exitRest = chopRest.sideRest;
      }
      resolved[id] = copy;
    });
    var mergedBank = Object.assign({}, exercises, resolved);
    var minutes = Math.max(1, P.estimateMinutes(ids, mergedBank, {
      level: 1,
      setRest: chopRest.setRest,
      exRest: chopRest.exRest,
      sideRest: chopRest.sideRest,
      timingOverrides: timingOverrides
    }));
    return {
      pass: targetPass,
      passId: targetPass.id,
      ids: ids,
      exercises: resolved,
      minutes: minutes,
      gentle: true
    };
  }

  // Kort testpass i nästa ställning (standard 5 min) utan att ändra ordinarie steg.
  function buildNextStageTrialOverride(state, opts) {
    var s = state || defaultState();
    opts = opts || {};
    var curStage = clampStage(s.stage);
    if (curStage >= STAGES.length - 1) return null;
    var nextStage = curStage + 1;
    var dur = clampInt(opts.durationMin != null ? opts.durationMin : 5, DUR_MIN, 10, 5);
    return {
      stage: nextStage,
      step: 0,
      durationMin: dur,
      warmupMin: Math.min(3, clampInt(s.warmupMin, WU_MIN, WU_MAX, 4)),
      cooldownMin: Math.min(3, clampInt(s.cooldownMin, WU_MIN, WU_MAX, 4)),
      splitBlocks: 1,
      sessionMode: 'steady',
      microPreset: null,
      nextStageTrial: true
    };
  }

  function targetFor(state, stageOverride, stepOverride) {
    var s = state || defaultState();
    var stageId = stageOverride != null ? clampStage(stageOverride) : clampStage(s.stage);
    var info = getStage(stageId);
    var pacing = !!s.pacingMode;
    var step = stepOverride != null
      ? clampInt(stepOverride, 0, info.maxStep, 0)
      : clampInt(s.step, 0, info.maxStep, 0);
    var map = s.restingHrByStage || {};
    var rhr = sanitizeRhr(map[String(stageId)] != null ? map[String(stageId)] : map[stageId]);
    var hasRhr = rhr != null;
    if (pacing) {
      var cap = hasRhr ? rhr + PACING_OFFSET_HIGH : null;
      return {
        stage: stageId,
        step: step,
        maxStep: info.maxStep,
        pacingMode: true,
        restingHr: rhr,
        hasRestingHr: hasRhr,
        offsetLow: 0,
        offsetHigh: PACING_OFFSET_HIGH,
        low: null,
        high: cap,
        strengthMax: cap,
        intervalLow: null,
        intervalHigh: null,
        rpe: info.rpeStart,
        warmupRpe: 1,
        useRpe: !!(s.useRpe || !hasRhr),
        explicitRpe: !!s.useRpe
      };
    }
    var MAX_TARGET_HR = 170;
    var offsetLow = info.offsetLow + step * info.stepBpm;
    var offsetHigh = info.offsetHigh + step * info.stepBpm;
    var rpe = info.rpeStart + step;
    var low = hasRhr ? Math.min(rhr + offsetLow, MAX_TARGET_HR - 5) : null;
    var high = hasRhr ? Math.min(rhr + offsetHigh, MAX_TARGET_HR) : null;
    if (hasRhr && low > high) low = high;
    var intLow = hasRhr ? Math.min(rhr + Math.max(offsetLow, 30), MAX_TARGET_HR - 5) : null;
    var intHigh = hasRhr ? Math.min(rhr + Math.max(offsetHigh, 35), MAX_TARGET_HR) : null;
    if (hasRhr && intLow > intHigh) intLow = intHigh;
    return {
      stage: stageId,
      step: step,
      maxStep: info.maxStep,
      pacingMode: false,
      restingHr: rhr,
      hasRestingHr: hasRhr,
      highRhrWarning: !!(hasRhr && rhr >= 115),
      offsetLow: offsetLow,
      offsetHigh: offsetHigh,
      low: low,
      high: high,
      strengthMax: high,
      intervalLow: intLow,
      intervalHigh: intHigh,
      rpe: rpe,
      warmupRpe: 1,
      useRpe: !!(s.useRpe || !hasRhr),
      explicitRpe: !!s.useRpe
    };
  }

  // Sammanfattar uppmätta vilopulser över kroppsställningar (liggande → stående).
  function orthostaticSummary(state) {
    var s = state || defaultState();
    var map = s.restingHrByStage || {};
    var dates = s.measuredAtByStage || {};
    var read = function (id) {
      var v = map[String(id)] != null ? map[String(id)] : map[id];
      return sanitizeRhr(v);
    };
    var supine = read(1) != null ? read(1) : read(0);
    var recumbent = read(2);
    var seated = read(3);
    var standing = read(4);
    var baseline = supine != null ? supine : recumbent;
    return {
      supine: supine,
      recumbent: recumbent,
      seated: seated,
      standing: standing,
      baseline: baseline,
      baselineSource: supine != null ? 'supine' : (recumbent != null ? 'recumbent' : null),
      deltaRecumbent: (supine != null && recumbent != null) ? recumbent - supine : null,
      deltaSeated: (baseline != null && seated != null) ? seated - baseline : null,
      deltaStanding: (baseline != null && standing != null) ? standing - baseline : null,
      rows: STAGES.map(function (st) {
        return {
          id: st.id,
          shortSv: st.shortSv,
          shortEn: st.shortEn,
          rhr: read(st.id),
          measuredAt: dates[String(st.id)] || dates[st.id] || null
        };
      })
    };
  }

  // Utah ADaPT-säkerhetskoll inför byte till en mer upprätt ställning (särskilt Steg 4 stående):
  // jämför vilopulsen i den nya positionen med övre målzonen i föregående steg.
  function checkTransitionSafety(state, nextStageId, candidateRhr) {
    var s = state || defaultState();
    var nextId = clampStage(nextStageId);
    var rhr = sanitizeRhr(candidateRhr);
    if (rhr == null || nextId <= 0) return null;
    var prevId = Math.max(0, nextId - 1);
    var prevInfo = getStage(prevId);
    var prevStep = prevId === clampStage(s.stage) ? clampInt(s.step, 0, prevInfo.maxStep, prevInfo.maxStep) : prevInfo.maxStep;
    var prevTarget = targetFor(s, prevId, prevStep);
    if (!prevTarget.hasRestingHr || prevTarget.high == null) return null;
    var delta = rhr - prevTarget.high;
    var severity = delta >= 0 ? 'high' : (delta >= -5 ? 'borderline' : 'ok');
    return {
      ready: severity !== 'high',
      severity: severity,
      prevStage: prevId,
      nextStage: nextId,
      prevHigh: prevTarget.high,
      prevRestingHr: prevTarget.restingHr,
      candidateRhr: rhr,
      delta: delta
    };
  }

  // Beräknar median (eller avrundat medelvärde) av uppmätta vilopulsprover under de sista 60 s.
  function computeRestingHrFromSamples(samples) {
    if (!Array.isArray(samples) || !samples.length) return null;
    var clean = samples.map(Number).filter(function (v) { return Number.isFinite(v) && v >= RHR_MIN && v <= RHR_MAX; });
    if (!clean.length) return null;
    clean.sort(function (a, b) { return a - b; });
    var mid = Math.floor(clean.length / 2);
    var med = clean.length % 2 === 1 ? clean[mid] : (clean[mid - 1] + clean[mid]) / 2;
    return Math.round(med);
  }

  // Bygger ett CHOP-kompatibelt konditionspass-objekt så ChopCardioView kan återanvändas rakt av.
  function buildCardioSession(state, opts) {
    var s = state || defaultState();
    opts = opts || {};
    var stageId = clampStage(opts.stage != null ? opts.stage : s.stage);
    var info = getStage(stageId);
    var target = targetFor(s, stageId, opts.step != null ? opts.step : s.step);
    var durationMin = clampInt(opts.durationMin != null ? opts.durationMin : s.durationMin, DUR_MIN, DUR_MAX, info.defaultDuration);
    var warmupMin = clampInt(opts.warmupMin != null ? opts.warmupMin : s.warmupMin, WU_MIN, WU_MAX, 4);
    var cooldownMin = clampInt(opts.cooldownMin != null ? opts.cooldownMin : s.cooldownMin, WU_MIN, WU_MAX, 4);
    var requestedSplit = clampInt(opts.splitBlocks != null ? opts.splitBlocks : s.splitBlocks, 1, 3, 1);
    var pacing = !!target.pacingMode;
    var mode = !pacing && (opts.sessionMode || s.sessionMode) === 'interval' && stageId >= 1 && durationMin >= 8 ? 'interval' : 'steady';

    var segments = [];
    var pushSeg = function (zone, minutes, extra) {
      var m = Math.max(1, Math.round(minutes));
      var seg = { zone: zone, minutes: m, seconds: m * 60 };
      if (extra) {
        for (var k in extra) seg[k] = extra[k];
      }
      segments.push(seg);
    };
    var pushSegSec = function (zone, seconds, extra) {
      var sec = Math.max(10, Math.round(seconds));
      var seg = { zone: zone, minutes: Math.round((sec / 60) * 100) / 100, seconds: sec };
      if (extra) {
        for (var k in extra) seg[k] = extra[k];
      }
      segments.push(seg);
    };

    var bpHigh = target.high != null ? target.high : 95;
    var bpLow = pacing ? bpHigh : (target.low != null ? target.low : 90);
    var mssLow = target.intervalLow != null ? target.intervalLow : bpHigh + 10;
    var mssHigh = target.intervalHigh != null ? target.intervalHigh : mssLow + 5;
    var recMax = pacing ? bpHigh : (target.restingHr != null ? target.restingHr + info.offsetLow : bpLow);

    pushSeg('warmup', warmupMin, {
      rpe: [1, 1],
      instructionSv: pacing
        ? 'Börja mycket lugnt i aktuell kroppsställning (RPE 1/10). Ingen brådska — håll pulsen väl under taket.'
        : 'Börja mycket lugnt i aktuell kroppsställning utan stress (RPE 1/10). Låt pulsen mjukt stiga mot målzonen.',
      instructionEn: pacing
        ? 'Start very gently in your current posture (RPE 1/10). No rush — keep your heart rate comfortably below the cap.'
        : 'Start very gently in your current posture (RPE 1/10). Let your heart rate rise smoothly toward target.'
    });

    var actualBlocks = 1;
    var workCode = '';
    var intervalReps = 0;
    var intervalWorkMin = 0;
    var intervalRestMin = 0;
    var activeMicroKey = (stageId === 0 && mode === 'steady')
      ? sanitizeMicroPreset(opts.microPreset !== undefined ? opts.microPreset : s.microPreset)
      : null;
    var microReps = 0;
    var microWorkSec = 0;
    var microRestSec = 0;

    if (mode === 'interval') {
      // Skonsamma ADaPT-intervaller (1:1): 2–5 min arbete (övre zon +30–35 bpm) + lika lång återhämtning (< vilopuls + 15).
      var ivWork = clampInt(
        opts.intervalWorkMin != null ? opts.intervalWorkMin : (s.intervalWorkMin != null ? s.intervalWorkMin : INTERVAL_WORK_MIN),
        INTERVAL_WORK_MIN,
        INTERVAL_WORK_MAX,
        INTERVAL_WORK_MIN
      );
      var ivRest = ivWork;
      var reps = Math.max(2, Math.min(6, Math.floor(durationMin / (ivWork + ivRest))));
      intervalReps = reps;
      intervalWorkMin = ivWork;
      intervalRestMin = ivRest;
      for (var i = 1; i <= reps; i++) {
        pushSeg('mss', ivWork, {
          rep: i,
          reps: reps,
          rpe: [Math.min(6, info.rpeStart + info.maxStep), Math.min(6, info.rpeStart + info.maxStep)],
          titleSv: 'Arbetsintervall ' + i + ' av ' + reps,
          titleEn: 'Work interval ' + i + ' of ' + reps,
          instructionSv: 'Kontrollerad ökning till övre ADaPT-zon (+30–35 bpm över vilopuls). Sänk direkt vid yrsel.',
          instructionEn: 'Controlled increase to upper ADaPT zone (+30–35 bpm above resting HR). Ease off immediately if dizzy.'
        });
        if (i < reps) {
          pushSeg('recovery', ivRest, {
            rep: i,
            reps: reps,
            rpe: [info.rpeStart, info.rpeStart],
            titleSv: 'Aktiv återhämtning',
            titleEn: 'Active recovery',
            instructionSv: (!target.useRpe && target.hasRestingHr)
              ? 'Lugn aktiv vila — låt pulsen sjunka under ' + recMax + ' bpm, andas mjukt och drick vatten.'
              : 'Lugn aktiv vila — sänk motstånd/takt, andas mjukt och drick vatten, sluta inte röra dig helt.',
            instructionEn: (!target.useRpe && target.hasRestingHr)
              ? 'Gentle active recovery — let heart rate settle below ' + recMax + ' bpm, breathe smoothly, and hydrate.'
              : 'Gentle active recovery — lower resistance/pace, breathe smoothly, hydrate, keep moving softly.'
          });
        }
      }
      workCode = 'INT' + reps + 'x' + ivWork;
    } else if (activeMicroKey) {
      var preset = MICRO_PRESETS[activeMicroKey];
      var mWork = preset.workSec;
      var mRest = preset.restSec;
      var mReps = clampInt(Math.round((durationMin * 60) / mWork), 2, 10, 4);
      var mainZoneMicro = pacing ? 'recovery' : 'base';
      microReps = mReps;
      microWorkSec = mWork;
      microRestSec = mRest;
      for (var m = 1; m <= mReps; m++) {
        pushSegSec(mainZoneMicro, mWork, {
          rep: m,
          reps: mReps,
          rpe: [target.rpe, target.rpe],
          titleSv: 'Lätt rörelse ' + m + '/' + mReps,
          titleEn: 'Gentle movement ' + m + '/' + mReps,
          instructionSv: pacing
            ? (target.useRpe
                ? 'Mycket lätt rörelse (högst RPE ' + target.rpe + '/10). Pausa direkt om symtomen ökar.'
                : 'Mycket lätt rörelse under pulstaket (' + target.high + ' bpm). Pausa direkt om symtomen ökar.')
            : (target.useRpe
                ? 'Kort, lugn rörelse runt RPE ' + target.rpe + '/10. Ingen brådska.'
                : 'Kort, lugn rörelse inom ' + target.low + '–' + target.high + ' bpm (RPE ' + target.rpe + '/10).'),
          instructionEn: pacing
            ? (target.useRpe
                ? 'Very gentle movement (max RPE ' + target.rpe + '/10). Pause right away if symptoms rise.'
                : 'Very gentle movement below HR cap (' + target.high + ' bpm). Pause right away if symptoms rise.')
            : (target.useRpe
                ? 'Brief, calm movement around RPE ' + target.rpe + '/10. No rush.'
                : 'Brief, calm movement within ' + target.low + '–' + target.high + ' bpm (RPE ' + target.rpe + '/10).')
        });
        if (m < mReps) {
          pushSegSec('recovery', mRest, {
            rep: m,
            reps: mReps,
            rpe: [1, 1],
            titleSv: 'Lugn vila',
            titleEn: 'Calm rest',
            instructionSv: 'Vila helt eller andas lugnt i 1:2-tempo. Fortsätt först när det känns stadigt.',
            instructionEn: 'Rest completely or breathe calmly in a 1:2 rhythm. Continue only when steady.'
          });
        }
      }
      workCode = 'MICRO' + mReps + 'x' + mWork + 's';
    } else {
      var maxAllowedBlocks = durationMin >= 9 ? 3 : (durationMin >= 6 ? 2 : 1);
      actualBlocks = Math.min(requestedSplit, maxAllowedBlocks);
      var mainZone = pacing ? 'recovery' : 'base';
      if (actualBlocks === 1) {
        pushSeg(mainZone, durationMin, {
          rpe: [target.rpe, target.rpe],
          titleSv: pacing ? ('Försiktigt tempo · ' + info.shortSv) : ('Målzon · ' + info.shortSv),
          titleEn: pacing ? ('Gentle pacing · ' + info.shortEn) : ('Target zone · ' + info.shortEn),
          instructionSv: pacing
            ? (target.useRpe
                ? 'Håll dig lugnt på högst RPE ' + target.rpe + '/10. Du behöver inte nå upp i puls — pausa eller avsluta direkt vid trötthet eller yrsel.'
                : 'Håll pulsen under taket (' + target.high + ' bpm, högst RPE ' + target.rpe + '/10). Du behöver inte nå upp — sänk eller avsluta direkt vid trötthet.')
            : (target.useRpe
                ? 'Håll en jämn, bekväm ansträngning runt RPE ' + target.rpe + '/10. Sänk tempot eller pausa om symtomen ökar.'
                : 'Håll pulsen lugnt och jämnt inom ' + target.low + '–' + target.high + ' bpm (RPE ' + target.rpe + '/10). Korta/sänk vid symtomökning.'),
          instructionEn: pacing
            ? (target.useRpe
                ? 'Stay gently at RPE ' + target.rpe + '/10 or below. No need to push HR up — pause or stop immediately if fatigued or dizzy.'
                : 'Keep heart rate below the cap (' + target.high + ' bpm, max RPE ' + target.rpe + '/10). No need to push up — ease off or stop right away if fatigued.')
            : (target.useRpe
                ? 'Keep a steady, comfortable effort around RPE ' + target.rpe + '/10. Slow down or pause if symptoms rise.'
                : 'Keep your heart rate steadily within ' + target.low + '–' + target.high + ' bpm (RPE ' + target.rpe + '/10). Ease off if symptoms rise.')
        });
        workCode = (pacing ? 'PACE' : 'SS') + durationMin;
      } else {
        var baseBlock = Math.floor(durationMin / actualBlocks);
        var rem = durationMin - baseBlock * actualBlocks;
        var restMin = 2;
        var parts = [];
        for (var b = 0; b < actualBlocks; b++) {
          var bm = baseBlock + (b < rem ? 1 : 0);
          parts.push((pacing ? 'PACE' : 'SS') + bm);
          pushSeg(mainZone, bm, {
            rpe: [target.rpe, target.rpe],
            titleSv: (pacing ? 'Försiktigt tempo' : 'Målzon') + ' · block ' + (b + 1) + '/' + actualBlocks,
            titleEn: (pacing ? 'Gentle pacing' : 'Target zone') + ' · block ' + (b + 1) + '/' + actualBlocks,
            instructionSv: pacing
              ? (target.useRpe
                  ? 'Lugnt tempo på högst RPE ' + target.rpe + '/10. Avsluta i förtid om kroppen känns trött.'
                  : 'Lugnt tempo under pulstaket (' + target.high + ' bpm). Avsluta i förtid om kroppen känns trött.')
              : (target.useRpe
                  ? 'Jämnt tempo runt RPE ' + target.rpe + '/10. Uppdelade block hjälper dig bygga mot ' + info.goalMin + ' min i sträck.'
                  : 'Jämnt tempo inom ' + target.low + '–' + target.high + ' bpm. Uppdelade block hjälper dig bygga mot ' + info.goalMin + ' min i sträck.'),
            instructionEn: pacing
              ? (target.useRpe
                  ? 'Gentle effort at RPE ' + target.rpe + '/10 or below. Stop early if your body feels tired.'
                  : 'Gentle pace below the HR cap (' + target.high + ' bpm). Stop early if your body feels tired.')
              : (target.useRpe
                  ? 'Steady effort around RPE ' + target.rpe + '/10. Split blocks help you build toward ' + info.goalMin + ' min continuously.'
                  : 'Steady effort within ' + target.low + '–' + target.high + ' bpm. Split blocks help you build toward ' + info.goalMin + ' min continuously.')
          });
          if (b < actualBlocks - 1) {
            parts.push('R' + restMin);
            pushSeg('active_rest', restMin, {
              rpe: [1, 1],
              instructionSv: 'Lugn aktiv vila i 2 min — ta bort motstånd, drick en klunk vatten och andas lugnt.',
              instructionEn: 'Easy active rest for 2 min — remove resistance, take a sip of water, and breathe calmly.'
            });
          }
        }
        workCode = parts.join(' ');
      }
    }

    pushSeg('cooldown', cooldownMin, {
      rpe: [1, 1],
      instructionSv: 'Ta bort allt motstånd och sakta ner lugnt (RPE 1/10). Byt ställning långsamt efter passet.',
      instructionEn: 'Remove all resistance and slow down gently (RPE 1/10). Change posture slowly afterward.'
    });

    var totalSec = segments.reduce(function (sum, seg) { return sum + seg.seconds; }, 0);
    var totalMin = Math.round(totalSec / 60);

    var zones = {
      bpLow: bpLow,
      bpHigh: bpHigh,
      mssLow: mssLow,
      mssHigh: mssHigh,
      rpLow: mssHigh + 1,
      rpHigh: mssHigh + 10,
      recMax: recMax
    };

    var code = 'ADAPT-S' + stageId + (pacing ? 'PACE' : ('P' + target.step)) + ' WU' + warmupMin + ' ' + workCode + ' CD' + cooldownMin;
    var modeKey = stageId <= 2 ? '1' : (stageId === 3 ? '2' : '3');
    var day = {
      index: 'adapt-' + stageId,
      program: 'adapt',
      stage: stageId,
      step: target.step,
      month: null,
      week: null,
      rest: false,
      strength: false,
      kind: mode === 'interval' ? 'mss' : (pacing ? 'recovery' : 'base'),
      parts: ['cardio'],
      cardio: {
        code: code,
        mode: modeKey,
        kind: mode === 'interval' ? 'mss' : (pacing ? 'recovery' : 'base'),
        segments: segments,
        totalSec: totalSec,
        totalMin: totalMin
      }
    };

    return {
      day: day,
      zones: zones,
      betaBlocker: target.useRpe,
      target: target,
      stageInfo: info,
      workMinutes: durationMin,
      warmupMin: warmupMin,
      cooldownMin: cooldownMin,
      splitBlocks: actualBlocks,
      continuous: mode === 'steady' && actualBlocks === 1 && !activeMicroKey,
      sessionMode: mode,
      intervalReps: intervalReps,
      intervalWorkMin: intervalWorkMin,
      intervalRestMin: intervalRestMin,
      microPreset: activeMicroKey,
      microReps: microReps,
      microWorkSec: microWorkSec,
      microRestSec: microRestSec,
      oneOffInterval: !!opts.oneOffInterval,
      nextStageTrial: !!opts.nextStageTrial,
      pacingMode: pacing,
      gentle: !!opts.gentle,
      kickerSv: opts.gentle
        ? 'ADaPT · Skonsamt pass · ' + info.shortSv
        : opts.oneOffInterval
          ? 'ADaPT · Intervallpass · ' + info.shortSv
          : opts.nextStageTrial
            ? 'ADaPT · Prova nästa ställning · ' + info.shortSv
            : pacing
              ? 'ADaPT · Försiktigt tempo · ' + info.shortSv
              : 'ADaPT · ' + info.nameSv + ' · Nivå ' + (target.step + 1) + '/' + (info.maxStep + 1),
      kickerEn: opts.gentle
        ? 'ADaPT · Gentle day · ' + info.shortEn
        : opts.oneOffInterval
          ? 'ADaPT · Interval session · ' + info.shortEn
          : opts.nextStageTrial
            ? 'ADaPT · Try next posture · ' + info.shortEn
            : pacing
              ? 'ADaPT · Gentle pacing · ' + info.shortEn
              : 'ADaPT · ' + info.nameEn + ' · Level ' + (target.step + 1) + '/' + (info.maxStep + 1),
      subtitleSv: opts.gentle
        ? 'Skonsamt dagspass (ändrar inte ditt ordinarie steg eller måltid). ' + info.examplesSv
        : opts.oneOffInterval
          ? 'Enstaka intervallpass (ändrar inte ditt ordinarie tempo). ' + info.examplesSv
          : opts.nextStageTrial
            ? 'Kort testpass i nästa ställning (ändrar inte ditt aktiva steg). ' + info.examplesSv
            : pacing
              ? 'Försiktigt tempo — håll dig under pulstaket utan krav på upptrappning. ' + info.examplesSv
              : info.examplesSv,
      subtitleEn: opts.gentle
        ? 'Gentle day session (does not alter your regular stage or target duration). ' + info.examplesEn
        : opts.oneOffInterval
          ? 'One-off interval session (does not alter your regular steady mode). ' + info.examplesEn
          : opts.nextStageTrial
            ? 'Brief trial in the next posture (does not change your active stage). ' + info.examplesEn
            : pacing
              ? 'Gentle pacing — stay below the HR cap with no escalation. ' + info.examplesEn
              : info.examplesEn
    };
  }

  // Rullande 7-dagarsstatistik (inkl. today).
  function weekStats(state, today) {
    var s = state || defaultState();
    today = today || todayStr();
    var info = getStage(s.stage);
    var curStage = info.id;
    var curStep = clampInt(s.step, 0, info.maxStep, 0);
    var start7 = addDays(today, -6);
    var start14 = addDays(today, -13);
    var start21 = addDays(today, -20);
    var logs = Array.isArray(s.log) ? s.log : [];

    var cardioDaySet = {};
    var strengthDaySet = {};
    var qualDaySet = {};
    var durOkDaySet = {};
    var mildDaySet = {};
    var worse7 = 0;
    var worse14 = 0;
    var worse21 = 0;
    var unratedCardio7 = 0;
    var cardioSessions = 0;
    var strengthSessions = 0;
    var totalCardioMin = 0;
    var latestCardio = null;
    var latestEditable = null;

    logs.forEach(function (entry) {
      if (!entry || !entry.date) return;
      var d = String(entry.date).slice(0, 10);
      if (d > today) return;
      var age = diffDays(d, today);
      if (age <= SYMPTOM_EDIT_MAX_DAYS && !latestEditable) latestEditable = entry;
      if (entry.type === 'cardio' && !latestCardio) latestCardio = entry;
      if (d >= start21 && entry.symptom === 'worse') worse21++;
      if (d >= start14 && entry.symptom === 'worse') worse14++;
      if (d < start7) return;
      if (entry.symptom === 'worse') worse7++;
      if (entry.type === 'cardio') {
        cardioSessions++;
        cardioDaySet[d] = true;
        totalCardioMin += Number(entry.minutes) || 0;
        var sameTier = Number(entry.stage) === curStage && Number(entry.step) === curStep;
        if (sameTier) {
          var mins = Number(entry.workMinutes != null ? entry.workMinutes : entry.minutes) || 0;
          if (entry.symptom === 'ok') {
            if (mins >= s.durationMin) durOkDaySet[d] = true;
            if (mins >= info.goalMin && entry.continuous !== false) qualDaySet[d] = true;
          } else if (entry.symptom === 'mild') {
            mildDaySet[d] = true;
          } else if (entry.symptom == null) {
            unratedCardio7++;
          }
        }
      } else if (entry.type === 'strength') {
        strengthSessions++;
        strengthDaySet[d] = true;
      }
    });

    var lastDate = s.lastTrainingDate || (logs[0] && String(logs[0].date).slice(0, 10)) || null;
    var daysSinceLast = lastDate ? Math.max(0, diffDays(lastDate, today)) : null;
    var goals = weeklyGoalsFor(s);

    return {
      today: today,
      windowStart: start7,
      cardioDays: Object.keys(cardioDaySet).length,
      cardioSessions: cardioSessions,
      cardioGoal: goals.cardioGoal,
      totalCardioMin: Math.round(totalCardioMin),
      strengthDays: Object.keys(strengthDaySet).length,
      strengthSessions: strengthSessions,
      strengthGoal: goals.strengthGoal,
      activeGoal: goals.activeGoal,
      qualifyingDays: Object.keys(qualDaySet).length,
      requiredQualifyingDays: REQUIRED_QUALIFYING_DAYS,
      durationOkDays: Object.keys(durOkDaySet).length,
      mildDays: Object.keys(mildDaySet).length,
      unratedCardio7: unratedCardio7,
      worseCount7: worse7,
      worseCount14: worse14,
      worseCount21: worse21,
      latestCardio: latestCardio,
      latestCardioAge: latestCardio ? diffDays(String(latestCardio.date).slice(0, 10), today) : null,
      latestEditable: latestEditable,
      daysSinceLast: daysSinceLast,
      shortGapSuggested: daysSinceLast != null && daysSinceLast >= SHORT_GAP_DAYS && daysSinceLast < REENTRY_GAP_DAYS,
      reentrySuggested: daysSinceLast != null && daysSinceLast >= REENTRY_GAP_DAYS,
      cardioDoneToday: !!cardioDaySet[today],
      strengthDoneToday: !!strengthDaySet[today]
    };
  }

  // Utvärderar nästa rekommenderade steg enligt ADaPT:s symtomstyrda kriterier (aldrig tvång).
  function evaluateReadiness(state, today) {
    var s = state || defaultState();
    today = today || todayStr();
    var info = getStage(s.stage);
    var target = targetFor(s);
    var stats = weekStats(s, today);

    // 1. Nylig försämring / PEM -> föreslå vila, kortare tid eller steg bakåt.
    var latestWasWorse = stats.latestCardio && stats.latestCardio.symptom === 'worse' && stats.latestCardioAge <= 7;
    if (latestWasWorse || stats.worseCount14 >= 2) {
      return {
        status: 'backoff',
        canStepBack: target.step > 0 || info.id > 0,
        suggestPacing: !s.pacingMode && stats.worseCount21 >= PACING_SUGGEST_WORSE_21,
        stats: stats,
        target: target,
        stageInfo: info
      };
    }

    // 2. Saknar vilopuls i aktuell ställning (om man inte valt RPE-läge).
    if (!s.useRpe && !target.hasRestingHr) {
      return {
        status: 'needs_rhr',
        stats: stats,
        target: target,
        stageInfo: info
      };
    }

    // 2b. Försiktigt tempo (Pacing): ingen upptrappning av tid, intensitet eller kroppsställning.
    if (s.pacingMode) {
      return {
        status: 'pacing',
        stats: stats,
        target: target,
        stageInfo: info
      };
    }

    // 2c. Valt underhållsläge: stanna i nuvarande ställning utan förslag om att trappa upp.
    if (s.maintenanceMode) {
      return {
        status: 'maintenance',
        userMaintenance: true,
        stats: stats,
        target: target,
        stageInfo: info
      };
    }

    // 3. Uppfyller 3 stabila pass à mål-tid (20 min, 10 min i Förfas) på nuvarande nivå.
    if (stats.qualifyingDays >= REQUIRED_QUALIFYING_DAYS && stats.worseCount7 === 0) {
      if (target.step < info.maxStep) {
        return {
          status: 'advance_step',
          nextStep: target.step + 1,
          nextTarget: targetFor(s, info.id, target.step + 1),
          stats: stats,
          target: target,
          stageInfo: info
        };
      }
      if (info.id < STAGES.length - 1) {
        return {
          status: 'advance_stage',
          nextStage: info.id + 1,
          nextStageInfo: getStage(info.id + 1),
          stats: stats,
          target: target,
          stageInfo: info
        };
      }
      return {
        status: 'maintenance',
        stats: stats,
        target: target,
        stageInfo: info
      };
    }

    // 4. Bygger fortfarande upp mot måltiden (t.ex. 5 -> 8 -> 12 -> 15 -> 20 min) eller från uppdelade block.
    if (s.durationMin < info.goalMin && stats.durationOkDays >= 2 && stats.worseCount7 === 0 && stats.mildDays === 0) {
      var bump = s.durationMin < 10 ? 2 : (s.durationMin < 15 ? 3 : 5);
      var nextDur = Math.min(info.goalMin, s.durationMin + bump);
      return {
        status: 'build_duration',
        suggestedDuration: nextDur,
        stats: stats,
        target: target,
        stageInfo: info
      };
    }

    // 5. Om man har delat upp passet (splitBlocks > 1) och nått måltiden stadigt -> föreslå färre block.
    if (s.splitBlocks > 1 && s.durationMin >= info.goalMin && stats.durationOkDays >= 2 && stats.worseCount7 === 0) {
      return {
        status: 'reduce_splits',
        suggestedBlocks: s.splitBlocks - 1,
        stats: stats,
        target: target,
        stageInfo: info
      };
    }

    // 6. Annars fortsätt bygga stabila pass.
    return {
      status: 'keep_building',
      remaining: Math.max(0, REQUIRED_QUALIFYING_DAYS - stats.qualifyingDays),
      stats: stats,
      target: target,
      stageInfo: info
    };
  }

  // Utvärderar inkörningsveckan (första veckans kalibrering av ställning, vilopuls och tid).
  function evaluateCalibration(state, today) {
    var s = state || defaultState();
    today = today || todayStr();
    var cal = sanitizeCalibration(s.calibration, !!s.started);
    var target = targetFor(s);
    var stats = weekStats(s, today);
    var logs = Array.isArray(s.log) ? s.log : [];
    var startedAt = s.startedAt ? String(s.startedAt).slice(0, 10) : today;
    var daysSinceStart = Math.max(0, diffDays(startedAt, today));

    var cardioCount = 0;
    var strengthCount = 0;
    logs.forEach(function (entry) {
      if (!entry || !entry.date) return;
      var d = String(entry.date).slice(0, 10);
      if (d > today) return;
      if (entry.type === 'strength') strengthCount++;
      else cardioCount++;
    });
    var totalSessions = cardioCount + strengthCount;
    var hasBaseline = !!(s.useRpe || target.hasRestingHr);
    var hasRecentWorse = stats.worseCount7 > 0;
    var canRecommendAuto = false;

    if (!s.started || cal.status !== 'pending') {
      return {
        active: false,
        phase: 'done',
        status: cal.status,
        daysSinceStart: daysSinceStart,
        dayNumber: daysSinceStart + 1,
        cardioCount: cardioCount,
        strengthCount: strengthCount,
        totalSessions: totalSessions,
        hasBaseline: hasBaseline,
        hasRecentWorse: hasRecentWorse,
        canRecommendAuto: canRecommendAuto,
        earlyDone: !!cal.earlyDone,
        earlyChoice: cal.earlyChoice
      };
    }

    var weekReady = (daysSinceStart >= CALIBRATION_MIN_DAYS && totalSessions >= CALIBRATION_MIN_SESSIONS) || daysSinceStart >= 10;
    var phase = weekReady
      ? 'week_checkin'
      : (!cal.earlyDone && cardioCount >= 1 ? 'early_checkin' : 'in_progress');

    return {
      active: true,
      phase: phase,
      status: cal.status,
      daysSinceStart: daysSinceStart,
      dayNumber: daysSinceStart + 1,
      cardioCount: cardioCount,
      strengthCount: strengthCount,
      totalSessions: totalSessions,
      hasBaseline: hasBaseline,
      hasRecentWorse: hasRecentWorse,
      canRecommendAuto: canRecommendAuto,
      earlyDone: !!cal.earlyDone,
      earlyChoice: cal.earlyChoice
    };
  }

  // Föreslår dagens pass ('cardio' | 'strength' | 'rest' | 'done') utifrån:
  // rullande 7-dagarsmål (standard 3 kondition + 2 styrka = 5 aktiva dagar, ställbart upp till 6 d),
  // när kondition/styrka senast gjordes (>=48 h vila mellan styrkepass),
  // träningsdagar i rad (inkl. lätta/övriga pass), Förfas-tempo (varannan dag), samt symtom ('worse'/'mild').
  // extraEvents (valfritt): [{ date: 'YYYY-MM-DD', type: 'cardio'|'strength'|'light' }] t.ex. från CHOP/allmän historik.
  function recommendToday(state, today, extraEvents, _internal) {
    var s = state || defaultState();
    today = today || todayStr();
    var info = getStage(s.stage);
    var goals = weeklyGoalsFor(s);
    var cardioGoal = goals.cardioGoal;
    var strengthGoal = goals.strengthGoal;
    var activeGoal = goals.activeGoal;
    var start7 = addDays(today, -6);
    var yesterday = addDays(today, -1);
    var logs = Array.isArray(s.log) ? s.log : [];

    var cardioDaySet = {};
    var strengthDaySet = {};
    var lightDaySet = {};
    var anyDaySet = {};
    var cardio7Set = {};
    var strength7Set = {};
    var light7Set = {};
    var active7Set = {};
    var lastCardioDate = null;
    var lastStrengthDate = null;

    var ingest = function (d, type) {
      if (!d || d > today) return;
      if (type !== 'cardio' && type !== 'strength' && type !== 'light') return;
      anyDaySet[d] = true;
      if (d >= start7) active7Set[d] = true;
      if (type === 'cardio') {
        cardioDaySet[d] = true;
        if (d >= start7) cardio7Set[d] = true;
        if (!lastCardioDate || d > lastCardioDate) lastCardioDate = d;
      } else if (type === 'strength') {
        strengthDaySet[d] = true;
        if (d >= start7) strength7Set[d] = true;
        if (!lastStrengthDate || d > lastStrengthDate) lastStrengthDate = d;
      } else {
        lightDaySet[d] = true;
        if (d >= start7) light7Set[d] = true;
      }
    };

    var latestEntry = null;
    var yesterdayMild = false;
    var recentWorse = false;

    logs.forEach(function (entry) {
      if (!entry || !entry.date) return;
      var d = String(entry.date).slice(0, 10);
      if (d > today) return;
      ingest(d, entry.type === 'strength' ? 'strength' : 'cardio');
      if (!latestEntry || d > String(latestEntry.date).slice(0, 10)) latestEntry = entry;
      if (d === yesterday && entry.symptom === 'mild') yesterdayMild = true;
      var age = diffDays(d, today);
      if (age >= 1 && age <= 2 && entry.symptom === 'worse') recentWorse = true;
    });

    if (Array.isArray(extraEvents)) {
      extraEvents.forEach(function (ev) {
        if (!ev || !ev.date) return;
        var d = String(ev.date).slice(0, 10);
        ingest(d, ev.type);
      });
    }

    // Om användaren redan kört ett stabilt pass ('ok') EFTER ett tidigare 'worse'-pass så gäller inte skov-vilan längre.
    if (latestEntry && latestEntry.symptom === 'ok' && diffDays(String(latestEntry.date).slice(0, 10), today) <= 1) {
      recentWorse = false;
    }

    var todayHasCardio = !!cardioDaySet[today];
    var todayHasStrength = !!strengthDaySet[today];
    var todayHasLight = !!lightDaySet[today];
    var yesterdayHasCardio = !!cardioDaySet[yesterday];
    var yesterdayHasStrength = !!strengthDaySet[yesterday];
    var daysSinceCardio = lastCardioDate ? diffDays(lastCardioDate, today) : null;
    var daysSinceStrength = lastStrengthDate ? diffDays(lastStrengthDate, today) : null;

    var consecutiveDays = 0;
    for (var k = 1; k <= 14; k++) {
      if (anyDaySet[addDays(today, -k)]) consecutiveDays++;
      else break;
    }

    var cardioDays7 = Object.keys(cardio7Set).length;
    var strengthDays7 = Object.keys(strength7Set).length;
    var activeDays7 = Object.keys(active7Set).length;
    var lightOnlyDays7 = Object.keys(light7Set).filter(function (d) { return !cardio7Set[d] && !strength7Set[d]; }).length;
    var needCardio = cardioDays7 < cardioGoal;
    var needStrength = strengthDays7 < strengthGoal;
    var weeklyCapReached = activeDays7 >= activeGoal;
    var strengthRested = daysSinceStrength == null || daysSinceStrength >= 2;

    var ctx = {
      todayHasCardio: todayHasCardio,
      todayHasStrength: todayHasStrength,
      todayHasLight: todayHasLight,
      cardioDays7: cardioDays7,
      strengthDays7: strengthDays7,
      lightDays7: lightOnlyDays7,
      activeDays7: activeDays7,
      cardioGoal: cardioGoal,
      strengthGoal: strengthGoal,
      activeGoal: activeGoal,
      daysSinceCardio: daysSinceCardio,
      daysSinceStrength: daysSinceStrength,
      consecutiveDays: consecutiveDays
    };

    // Hjälpfunktion för att välja nästa träningspass om man vill träna (t.ex. som alternativ på en vilodag).
    var pickWorkout = function () {
      if (yesterdayHasStrength) {
        if (needCardio) {
          return {
            type: 'cardio',
            reason: 'alternate_after_strength',
            reasonSv: 'Styrka igår — idag passar kondition bra medan musklerna återhämtar sig.',
            reasonEn: 'Strength yesterday — cardio fits well today while muscles recover.'
          };
        }
        return {
          type: 'rest',
          reason: 'strength_recovery',
          fallbackWorkout: 'cardio',
          reasonSv: 'Konditionsmålet (' + cardioGoal + '/' + cardioGoal + ') är klart och styrkan gjordes igår — vila idag så musklerna är redo för nästa styrkepass imorgon.',
          reasonEn: 'Cardio goal (' + cardioGoal + '/' + cardioGoal + ') is met and strength was yesterday — rest today so muscles recover for strength tomorrow.'
        };
      }
      if (yesterdayHasCardio) {
        if (needStrength && strengthRested) {
          return {
            type: 'strength',
            reason: 'alternate_after_cardio',
            reasonSv: daysSinceStrength != null
              ? 'Kondition igår · styrka för ' + daysSinceStrength + ' d sen — bra läge att varva med styrka idag.'
              : 'Kondition igår — bra läge att varva med styrka idag.',
            reasonEn: daysSinceStrength != null
              ? 'Cardio yesterday · strength ' + daysSinceStrength + 'd ago — good day to alternate with strength.'
              : 'Cardio yesterday — good day to alternate with strength.'
          };
        }
        if (needCardio) {
          return {
            type: 'cardio',
            reason: 'cardio_goal',
            reasonSv: 'Styrkemålet (' + strengthGoal + '/' + strengthGoal + ') är uppfyllt senaste 7 dagarna — dags för nästa konditionspass.',
            reasonEn: 'Strength goal (' + strengthGoal + '/' + strengthGoal + ') is met for the last 7 days — time for your next cardio session.'
          };
        }
      }
      if (needCardio && !needStrength) {
        return {
          type: 'cardio',
          reason: 'cardio_goal',
          reasonSv: 'Styrkemålet (' + strengthGoal + '/' + strengthGoal + ') är klart — dags för kondition.',
          reasonEn: 'Strength goal (' + strengthGoal + '/' + strengthGoal + ') is met — time for cardio.'
        };
      }
      if (!needCardio && needStrength && strengthRested) {
        return {
          type: 'strength',
          reason: 'strength_goal',
          reasonSv: 'Konditionsmålet (' + cardioGoal + '/' + cardioGoal + ') är klart — idag passar styrka bra.',
          reasonEn: 'Cardio goal (' + cardioGoal + '/' + cardioGoal + ') is met — strength fits well today.'
        };
      }
      if (daysSinceCardio == null && daysSinceStrength == null) {
        return {
          type: 'cardio',
          reason: 'start_cardio',
          reasonSv: 'Börja med kondition idag, så varvar vi med styrka nästa pass.',
          reasonEn: 'Start with cardio today, then alternate with strength next session.'
        };
      }
      if (needStrength && strengthRested && daysSinceCardio != null && (daysSinceStrength == null || daysSinceCardio < daysSinceStrength)) {
        return {
          type: 'strength',
          reason: 'balance_strength',
          reasonSv: daysSinceStrength != null
            ? 'Senaste passet var kondition (styrka för ' + daysSinceStrength + ' d sen) — idag passar styrka bra.'
            : 'Senaste passet var kondition — idag passar styrka bra.',
          reasonEn: daysSinceStrength != null
            ? 'Last session was cardio (strength ' + daysSinceStrength + 'd ago) — strength fits well today.'
            : 'Last session was cardio — strength fits well today.'
        };
      }
      return {
        type: 'cardio',
        reason: 'balance_cardio',
        reasonSv: daysSinceCardio != null
          ? 'Utvilad och redo för kondition (senast för ' + daysSinceCardio + ' d sen).'
          : 'Redo för dagens konditionspass.',
        reasonEn: daysSinceCardio != null
          ? 'Rested and ready for cardio (last done ' + daysSinceCardio + 'd ago).'
          : 'Ready for today’s cardio session.'
      };
    };

    var result;

    // 1. Redan tränat idag -> bra jobbat + visa förslag för imorgon.
    if (todayHasCardio || todayHasStrength || todayHasLight) {
      var doneLabelSv = todayHasCardio && todayHasStrength
        ? 'Kondition och styrka klara idag'
        : todayHasCardio
          ? 'Kondition klar idag'
          : todayHasStrength
            ? 'Styrka klar idag'
            : 'Lättare pass klart idag';
      var doneLabelEn = todayHasCardio && todayHasStrength
        ? 'Cardio and strength done today'
        : todayHasCardio
          ? 'Cardio done today'
          : todayHasStrength
            ? 'Strength done today'
            : 'Lighter session done today';
      var tomorrow = !_internal ? recommendToday(s, addDays(today, 1), extraEvents, true) : null;
      result = {
        type: 'done',
        reason: 'done_today',
        reasonSv: doneLabelSv + ' — fokusera på vila, vätska och återhämtning.',
        reasonEn: doneLabelEn + ' — focus on rest, hydration, and recovery.',
        tomorrowType: tomorrow ? tomorrow.type : null
      };
    } else if (recentWorse) {
      // 2. Nyligt skov / ökade symtom (1–2 d sen) -> vilodag.
      result = {
        type: 'rest',
        reason: 'flare',
        fallbackWorkout: 'cardio',
        reasonSv: 'Återhämtning efter ökade symtom — vila idag, eller välj ett skonsamt pass om du mår lugnt.',
        reasonEn: 'Recovery after increased symptoms — rest today, or pick a gentle session if settled.'
      };
    } else if (!needCardio && !needStrength) {
      // 3a. Veckomål (kondition + styrka senaste 7 d) uppfyllt -> vilodag.
      result = {
        type: 'rest',
        reason: 'weekly_goal',
        fallbackWorkout: 'cardio',
        reasonSv: 'Veckomålet (' + cardioGoal + ' kondition + ' + strengthGoal + ' styrka) är uppfyllt senaste 7 dagarna — njut av en vilodag!',
        reasonEn: 'Weekly goal (' + cardioGoal + ' cardio + ' + strengthGoal + ' strength) met over the last 7 days — enjoy a rest day!'
      };
    } else if (weeklyCapReached) {
      // 3b. Total aktivitetsbudget (inkl. lätta/övriga pass) uppfylld -> vilodag så totalmängden inte smyger upp.
      var fbCap = pickWorkout();
      result = {
        type: 'rest',
        reason: 'weekly_cap',
        fallbackWorkout: fbCap.type === 'strength' ? 'strength' : 'cardio',
        reasonSv: 'Du har varit aktiv ' + activeDays7 + ' av 7 dagar' + (lightOnlyDays7 > 0 ? ' (inkl. ' + lightOnlyDays7 + ' lättare pass)' : '') + ' — ta en vilodag så totalmängden hålls inom veckomålet (' + activeGoal + ' d).',
        reasonEn: 'You have been active ' + activeDays7 + ' of the last 7 days' + (lightOnlyDays7 > 0 ? ' (incl. ' + lightOnlyDays7 + ' lighter ' + (lightOnlyDays7 === 1 ? 'session' : 'sessions') + ')' : '') + ' — take a rest day to stay within your weekly target (' + activeGoal + ' d).'
      };
    } else if (s.pacingMode && consecutiveDays >= 1) {
      // 4a. Försiktigt tempo (Pacing) -> varannan dag vila för återhämtning.
      var fbP = pickWorkout();
      result = {
        type: 'rest',
        reason: 'pacing_rest',
        fallbackWorkout: fbP.type === 'strength' ? 'strength' : 'cardio',
        reasonSv: 'Med Försiktigt tempo rekommenderas minst en vilodag mellan passen så kroppen hinner återhämta sig.',
        reasonEn: 'With Gentle pacing, resting at least one day between sessions helps your body recover.'
      };
    } else if (info.id === 0 && consecutiveDays >= 1) {
      // 4. Förfas (Steg 0) -> varannan dag vila för att undvika symtomskov.
      var fb0 = pickWorkout();
      result = {
        type: 'rest',
        reason: 'stage0_pacing',
        fallbackWorkout: fb0.type === 'strength' ? 'strength' : 'cardio',
        reasonSv: 'I Förfas mår kroppen oftast bäst av varannan dag vila för lugn återhämtning.',
        reasonEn: 'In Preconditioning, resting every other day gives your body calm recovery between sessions.'
      };
    } else if (yesterdayMild && consecutiveDays >= 2) {
      // 5. Lätt symtomökning efter 2+ dagar i rad -> lugn vilodag.
      var fbM = pickWorkout();
      result = {
        type: 'rest',
        reason: 'mild_recovery',
        fallbackWorkout: fbM.type === 'strength' ? 'strength' : 'cardio',
        reasonSv: 'Lätt symtomökning efter ' + consecutiveDays + ' träningsdagar i rad — en vilodag hjälper kroppen i kapp.',
        reasonEn: 'Mild symptoms after ' + consecutiveDays + ' training days in a row — a rest day helps your body catch up.'
      };
    } else if (consecutiveDays >= 3) {
      // 6. 3+ träningsdagar i rad -> vilodag för autonoma nervsystemet.
      var fbS = pickWorkout();
      result = {
        type: 'rest',
        reason: 'recovery_streak',
        fallbackWorkout: fbS.type === 'strength' ? 'strength' : 'cardio',
        reasonSv: 'Du har tränat ' + consecutiveDays + ' dagar i rad — en vilodag ger kroppen chans att återhämta sig.',
        reasonEn: 'You have trained ' + consecutiveDays + ' days in a row — a rest day gives your body time to recover.'
      };
    } else {
      result = pickWorkout();
    }

    return Object.assign(result, ctx);
  }

  // Simulerar kommande dagar (standard 7 d: idag + 6 dagar framåt) utifrån nuvarande logg,
  // förutsatt att användaren följer appens dagliga rekommendationer och mår stabilt ('ok').
  // Muterar aldrig inskickat state.
  function forecastWeek(state, today, extraEvents, numDays) {
    var s = state || defaultState();
    today = today || todayStr();
    var count = clampInt(numDays != null ? numDays : 7, 1, 14, 7);
    var stageId = clampStage(s.stage);
    var info = getStage(stageId);
    var step = clampInt(s.step, 0, info.maxStep, 0);
    var durationMin = clampInt(s.durationMin, DUR_MIN, DUR_MAX, info.defaultDuration);
    var goals = weeklyGoalsFor(s);
    var simLog = Array.isArray(s.log) ? s.log.slice() : [];
    var simState = Object.assign({}, s, { log: simLog });

    var days = [];
    var summary = { cardio: 0, strength: 0, rest: 0, active: 0, doneToday: false };

    for (var offset = 0; offset < count; offset++) {
      var date = addDays(today, offset);
      var rec = recommendToday(simState, date, extraEvents, true);
      var entry = {
        date: date,
        offset: offset,
        type: rec.type,
        reason: rec.reason,
        reasonSv: rec.reasonSv,
        reasonEn: rec.reasonEn,
        todayHasCardio: !!rec.todayHasCardio,
        todayHasStrength: !!rec.todayHasStrength,
        todayHasLight: !!rec.todayHasLight,
        stage: stageId,
        step: step,
        durationMin: durationMin,
        sessionMode: s.sessionMode || 'steady',
        splitBlocks: s.splitBlocks || 1,
        microPreset: s.microPreset || null,
        cardioDays7: rec.cardioDays7,
        strengthDays7: rec.strengthDays7,
        lightDays7: rec.lightDays7,
        activeDays7: rec.activeDays7,
        consecutiveDays: rec.consecutiveDays
      };
      days.push(entry);

      if (rec.type === 'done') {
        if (offset === 0) summary.doneToday = true;
        summary.active++;
        if (rec.todayHasCardio) summary.cardio++;
        if (rec.todayHasStrength) summary.strength++;
      } else if (rec.type === 'cardio') {
        summary.cardio++;
        summary.active++;
        simLog = [{
          id: 'sim-' + date + '-cardio',
          date: date,
          type: 'cardio',
          stage: stageId,
          step: step,
          minutes: durationMin,
          workMinutes: durationMin,
          continuous: s.splitBlocks === 1 && s.sessionMode === 'steady',
          symptom: 'ok'
        }].concat(simLog);
        simState = Object.assign({}, simState, { log: simLog });
      } else if (rec.type === 'strength') {
        summary.strength++;
        summary.active++;
        simLog = [{
          id: 'sim-' + date + '-strength',
          date: date,
          type: 'strength',
          stage: stageId,
          step: step,
          minutes: 20,
          symptom: 'ok'
        }].concat(simLog);
        simState = Object.assign({}, simState, { log: simLog });
      } else {
        summary.rest++;
      }
    }

    return {
      days: days,
      summary: summary,
      goals: goals,
      stage: stageId,
      stageInfo: info,
      durationMin: durationMin,
      pacingMode: !!s.pacingMode
    };
  }

  // Bygger ett mån–sön-kalenderschema (standard 3 veckor: föregående + nuvarande + nästa)
  // som kombinerar faktiska loggade pass med kommande prognos samt rullande 7-dagarsfönster per dag.
  // Muterar aldrig inskickat state.
  function buildScheduleWindow(state, today, extraEvents, opts) {
    var s = state || defaultState();
    today = today || todayStr();
    opts = opts || {};
    var weeksCount = clampInt(opts.weeks != null ? opts.weeks : 3, 1, 6, 3);
    var weekOffset = clampInt(opts.weekOffset != null ? opts.weekOffset : 0, -52, 0, 0);
    var curMonday = mondayOfWeek(today);
    var startDate = weeksCount >= 3
      ? addDays(curMonday, (weekOffset - 1) * 7)
      : addDays(curMonday, weekOffset * 7);
    var totalDays = weeksCount * 7;
    var endDate = addDays(startDate, totalDays - 1);

    var forecast14 = forecastWeek(s, today, extraEvents, 14);
    var goals = forecast14.goals;
    var forecastByDate = {};
    for (var fi = 0; fi < forecast14.days.length; fi++) {
      forecastByDate[forecast14.days[fi].date] = forecast14.days[fi];
    }

    var next7Summary = { cardio: 0, strength: 0, rest: 0, active: 0, doneToday: false };
    var next7 = forecast14.days.slice(0, 7);
    for (var n7 = 0; n7 < next7.length; n7++) {
      var nd = next7[n7];
      if (nd.type === 'done') {
        if (n7 === 0) next7Summary.doneToday = true;
        next7Summary.active++;
        if (nd.todayHasCardio) next7Summary.cardio++;
        if (nd.todayHasStrength) next7Summary.strength++;
      } else if (nd.type === 'cardio') {
        next7Summary.cardio++;
        next7Summary.active++;
      } else if (nd.type === 'strength') {
        next7Summary.strength++;
        next7Summary.active++;
      } else {
        next7Summary.rest++;
      }
    }

    var SYMPTOM_RANK = { worse: 3, mild: 2, ok: 1 };
    var loggedByDate = {};
    var ensureLogged = function (d) {
      if (!loggedByDate[d]) {
        loggedByDate[d] = { hasCardio: false, hasStrength: false, hasLight: false, worstSymptom: null, sessions: [] };
      }
      return loggedByDate[d];
    };

    var logs = Array.isArray(s.log) ? s.log : [];
    for (var li = 0; li < logs.length; li++) {
      var entry = logs[li];
      if (!entry || !entry.date) continue;
      var ld = String(entry.date).slice(0, 10);
      if (ld > today) continue;
      var bucket = ensureLogged(ld);
      var lType = entry.type === 'strength' ? 'strength' : 'cardio';
      if (lType === 'cardio') bucket.hasCardio = true;
      else bucket.hasStrength = true;
      var sym = sanitizeSymptom(entry.symptom);
      if (sym && (!bucket.worstSymptom || (SYMPTOM_RANK[sym] || 0) > (SYMPTOM_RANK[bucket.worstSymptom] || 0))) {
        bucket.worstSymptom = sym;
      }
      bucket.sessions.push({
        id: entry.id || null,
        type: lType,
        source: 'adapt',
        minutes: entry.workMinutes != null ? entry.workMinutes : (entry.minutes != null ? entry.minutes : null),
        stage: entry.stage != null ? clampStage(entry.stage) : null,
        symptom: sym,
        gentle: !!entry.gentle,
        sessionMode: entry.sessionMode || 'steady',
        passName: entry.passName || null
      });
    }

    if (Array.isArray(extraEvents)) {
      for (var ei = 0; ei < extraEvents.length; ei++) {
        var ev = extraEvents[ei];
        if (!ev || !ev.date) continue;
        var ed = String(ev.date).slice(0, 10);
        if (ed > today) continue;
        if (ev.type !== 'cardio' && ev.type !== 'strength' && ev.type !== 'light') continue;
        var eb = ensureLogged(ed);
        if (ev.type === 'cardio') eb.hasCardio = true;
        else if (ev.type === 'strength') eb.hasStrength = true;
        else eb.hasLight = true;

        var evId = ev.id || null;
        var evName = ev.name || null;
        var dup = null;
        if (evId) {
          for (var siId = 0; siId < eb.sessions.length; siId++) {
            if (eb.sessions[siId].id === evId) {
              dup = eb.sessions[siId];
              break;
            }
          }
        }
        if (!dup && (ev.type === 'cardio' || ev.type === 'strength')) {
          for (var si = 0; si < eb.sessions.length; si++) {
            var exs = eb.sessions[si];
            if (exs.source === 'adapt' && exs.type === ev.type) {
              dup = exs;
              break;
            }
          }
        }
        if (dup) {
          if (!dup.passName && evName) dup.passName = evName;
        } else {
          eb.sessions.push({
            id: evId,
            type: ev.type,
            source: 'history',
            minutes: ev.minutes != null && Number.isFinite(Number(ev.minutes)) ? Math.round(Number(ev.minutes)) : null,
            stage: null,
            symptom: null,
            gentle: !!ev.gentle,
            sessionMode: null,
            passName: evName
          });
        }
      }
    }

    var computeWindow7 = function (targetDate) {
      var winStart = addDays(targetDate, -6);
      var winEnd = targetDate;
      var cardio = 0;
      var strength = 0;
      var light = 0;
      var active = 0;
      var includesPlanned = targetDate > today;
      for (var k = -6; k <= 0; k++) {
        var cur = addDays(targetDate, k);
        var c = false;
        var st = false;
        var lg = false;
        if (cur < today) {
          var lbPast = loggedByDate[cur];
          if (lbPast) {
            c = !!lbPast.hasCardio;
            st = !!lbPast.hasStrength;
            lg = !!lbPast.hasLight;
          }
        } else if (cur === today) {
          var lbToday = loggedByDate[today];
          if (lbToday) {
            c = !!lbToday.hasCardio;
            st = !!lbToday.hasStrength;
            lg = !!lbToday.hasLight;
          }
          if (includesPlanned && forecastByDate[today]) {
            var ft = forecastByDate[today];
            if (ft.type === 'cardio') c = true;
            else if (ft.type === 'strength') st = true;
          }
        } else {
          var fCur = forecastByDate[cur];
          if (fCur) {
            if (fCur.type === 'cardio') c = true;
            else if (fCur.type === 'strength') st = true;
          }
        }
        if (c) cardio++;
        if (st) strength++;
        if (lg && !c && !st) light++;
        if (c || st || lg) active++;
      }
      return {
        start: winStart,
        end: winEnd,
        cardio: cardio,
        strength: strength,
        light: light,
        active: active,
        cardioGoal: goals.cardioGoal,
        strengthGoal: goals.strengthGoal,
        activeGoal: goals.activeGoal,
        includesPlanned: includesPlanned
      };
    };

    var days = [];
    var weeks = [];
    var visibleLoggedSummary = { cardio: 0, strength: 0, light: 0, active: 0 };

    for (var i = 0; i < totalDays; i++) {
      var date = addDays(startDate, i);
      var offset = diffDays(today, date);
      var isPast = date < today;
      var isToday = date === today;
      var isFuture = date > today;
      var logged = loggedByDate[date] || null;
      var fc = forecastByDate[date] || null;
      var hasLogged = !!(logged && (logged.hasCardio || logged.hasStrength || logged.hasLight));
      var isPlanned = isFuture || (isToday && !hasLogged);

      var displayKind;
      if (!isPlanned) {
        if (!hasLogged) displayKind = 'rest';
        else if (logged.hasCardio && logged.hasStrength) displayKind = 'both';
        else if (logged.hasCardio) displayKind = 'cardio';
        else if (logged.hasStrength) displayKind = 'strength';
        else if (logged.hasLight) displayKind = 'light';
        else displayKind = 'rest';
      } else {
        displayKind = fc && (fc.type === 'cardio' || fc.type === 'strength') ? fc.type : 'rest';
      }

      if (hasLogged) {
        visibleLoggedSummary.active++;
        if (logged.hasCardio) visibleLoggedSummary.cardio++;
        if (logged.hasStrength) visibleLoggedSummary.strength++;
        if (logged.hasLight && !logged.hasCardio && !logged.hasStrength) visibleLoggedSummary.light++;
      }

      days.push({
        date: date,
        offset: offset,
        isPast: isPast,
        isToday: isToday,
        isFuture: isFuture,
        isPlanned: isPlanned,
        displayKind: displayKind,
        type: fc ? fc.type : (hasLogged ? 'done' : 'rest'),
        hasCardio: !!(logged && logged.hasCardio),
        hasStrength: !!(logged && logged.hasStrength),
        hasLight: !!(logged && logged.hasLight),
        sessions: logged ? logged.sessions.slice() : [],
        worstSymptom: logged ? logged.worstSymptom : null,
        reason: fc ? fc.reason : null,
        reasonSv: fc ? fc.reasonSv : null,
        reasonEn: fc ? fc.reasonEn : null,
        durationMin: fc ? fc.durationMin : forecast14.durationMin,
        window7: computeWindow7(date)
      });
    }

    for (var w = 0; w < weeksCount; w++) {
      var slice = days.slice(w * 7, w * 7 + 7);
      weeks.push({
        startDate: slice[0].date,
        endDate: slice[slice.length - 1].date,
        days: slice
      });
    }

    return {
      days: days,
      weeks: weeks,
      startDate: startDate,
      endDate: endDate,
      weekOffset: weekOffset,
      today: today,
      next7Summary: next7Summary,
      visibleLoggedSummary: visibleLoggedSummary,
      goals: goals,
      stage: forecast14.stage,
      stageInfo: forecast14.stageInfo,
      durationMin: forecast14.durationMin,
      pacingMode: forecast14.pacingMode
    };
  }

  // ---------- RENA ACTIONS (state in -> nytt state ut) ----------

  function start(state, opts, today) {
    today = today || todayStr();
    opts = opts || {};
    var base = Object.assign({}, defaultState(), state || {});
    var stageId = clampStage(opts.stage != null ? opts.stage : base.stage);
    var info = getStage(stageId);
    var rhrMap = Object.assign({}, base.restingHrByStage || {});
    var dateMap = Object.assign({}, base.measuredAtByStage || {});
    var rhrHist = Array.isArray(base.restingHrHistory) ? base.restingHrHistory.slice() : [];
    var rhr = sanitizeRhr(opts.restingHr);
    if (rhr != null) {
      rhrMap[String(stageId)] = rhr;
      dateMap[String(stageId)] = today;
      rhrHist = appendRestingHrHistory(rhrHist, stageId, rhr, today);
    }
    var dur = clampInt(opts.durationMin != null ? opts.durationMin : info.defaultDuration, DUR_MIN, DUR_MAX, info.defaultDuration);
    var wu = clampInt(opts.warmupMin != null ? opts.warmupMin : base.warmupMin, WU_MIN, WU_MAX, 4);
    var cd = clampInt(opts.cooldownMin != null ? opts.cooldownMin : base.cooldownMin, WU_MIN, WU_MAX, 4);
    var isFreshStart = !base.started;
    var nextCalibration = opts.skipCalibration
      ? defaultCalibration('skipped')
      : (isFreshStart ? defaultCalibration('pending') : sanitizeCalibration(base.calibration, true));
    return Object.assign({}, base, {
      started: true,
      startedAt: base.startedAt || today,
      stage: stageId,
      step: clampInt(opts.step != null ? opts.step : 0, 0, info.maxStep, 0),
      useRpe: opts.useRpe != null ? !!opts.useRpe : !!base.useRpe,
      pacingMode: opts.pacingMode != null ? !!opts.pacingMode : !!base.pacingMode,
      maintenanceMode: opts.maintenanceMode != null ? !!opts.maintenanceMode : !!base.maintenanceMode,
      personalGoal: opts.personalGoal !== undefined ? sanitizePersonalGoal(opts.personalGoal) : sanitizePersonalGoal(base.personalGoal),
      progressionMode: 'manual',
      calibration: nextCalibration,
      durationMin: dur,
      warmupMin: wu,
      cooldownMin: cd,
      splitBlocks: clampInt(opts.splitBlocks != null ? opts.splitBlocks : 1, 1, 3, 1),
      microPreset: opts.microPreset !== undefined ? sanitizeMicroPreset(opts.microPreset) : sanitizeMicroPreset(base.microPreset),
      intervalWorkMin: clampInt(opts.intervalWorkMin != null ? opts.intervalWorkMin : base.intervalWorkMin, INTERVAL_WORK_MIN, INTERVAL_WORK_MAX, INTERVAL_WORK_MIN),
      sessionMode: 'steady',
      lastAutoBase: null,
      restingHrByStage: rhrMap,
      measuredAtByStage: dateMap,
      restingHrHistory: rhrHist
    });
  }

  function recordEarlyCheckIn(state, choice, today) {
    today = today || todayStr();
    var s = Object.assign({}, defaultState(), state || {});
    var clean = (choice === 'too_hard' || choice === 'just_right' || choice === 'easy') ? choice : 'just_right';
    var prev = sanitizeCalibration(s.calibration, !!s.started);
    return Object.assign({}, s, {
      calibration: Object.assign({}, prev, {
        earlyDone: true,
        earlyChoice: clean,
        earlyAt: today
      })
    });
  }

  function completeWeekCheckIn(state, opts, today) {
    today = today || todayStr();
    opts = opts || {};
    var s = Object.assign({}, defaultState(), state || {});
    var prev = sanitizeCalibration(s.calibration, !!s.started);
    var patch = {
      progressionMode: 'manual',
      calibration: Object.assign({}, prev, {
        status: 'done',
        earlyDone: true,
        completedAt: today
      })
    };
    return Object.assign({}, s, patch);
  }

  function skipCalibration(state, today) {
    today = today || todayStr();
    var s = Object.assign({}, defaultState(), state || {});
    var prev = sanitizeCalibration(s.calibration, !!s.started);
    return Object.assign({}, s, {
      calibration: Object.assign({}, prev, {
        status: 'skipped',
        completedAt: today
      })
    });
  }

  function setStage(state, stageId, opts, today) {
    today = today || todayStr();
    opts = opts || {};
    var s = Object.assign({}, defaultState(), state || {});
    var nextId = clampStage(stageId);
    var info = getStage(nextId);
    var rhrMap = Object.assign({}, s.restingHrByStage || {});
    var dateMap = Object.assign({}, s.measuredAtByStage || {});
    var rhrHist = Array.isArray(s.restingHrHistory) ? s.restingHrHistory.slice() : [];
    var rhr = sanitizeRhr(opts.restingHr);
    if (rhr != null) {
      rhrMap[String(nextId)] = rhr;
      dateMap[String(nextId)] = today;
      rhrHist = appendRestingHrHistory(rhrHist, nextId, rhr, today);
    }
    var resetStep = opts.resetStep !== false;
    var nextStep = resetStep
      ? (opts.step != null ? clampInt(opts.step, 0, info.maxStep, 0) : 0)
      : clampInt(s.step, 0, info.maxStep, 0);
    var nextDur = opts.durationMin != null
      ? clampInt(opts.durationMin, DUR_MIN, DUR_MAX, info.defaultDuration)
      : (nextId > s.stage ? Math.min(s.durationMin || info.defaultDuration, info.goalMin) : clampInt(s.durationMin, DUR_MIN, DUR_MAX, info.defaultDuration));
    return Object.assign({}, s, {
      started: true,
      startedAt: s.startedAt || today,
      stage: nextId,
      step: nextStep,
      durationMin: nextDur,
      sessionMode: 'steady',
      lastAutoBase: null,
      restingHrByStage: rhrMap,
      measuredAtByStage: dateMap,
      restingHrHistory: rhrHist
    });
  }

  function setRestingHr(state, stageId, bpm, today) {
    today = today || todayStr();
    var s = Object.assign({}, defaultState(), state || {});
    var numId = clampStage(stageId != null ? stageId : s.stage);
    var id = String(numId);
    var rhrMap = Object.assign({}, s.restingHrByStage || {});
    var dateMap = Object.assign({}, s.measuredAtByStage || {});
    var rhrHist = Array.isArray(s.restingHrHistory) ? s.restingHrHistory.slice() : [];
    var clean = sanitizeRhr(bpm);
    if (clean == null) {
      delete rhrMap[id];
      delete dateMap[id];
    } else {
      rhrMap[id] = clean;
      dateMap[id] = today;
      rhrHist = appendRestingHrHistory(rhrHist, numId, clean, today);
    }
    return Object.assign({}, s, { restingHrByStage: rhrMap, measuredAtByStage: dateMap, restingHrHistory: rhrHist });
  }

  function setStep(state, step) {
    var s = Object.assign({}, defaultState(), state || {});
    var info = getStage(s.stage);
    return Object.assign({}, s, { step: clampInt(step, 0, info.maxStep, 0), lastAutoBase: null });
  }

  function advanceStep(state) {
    var s = Object.assign({}, defaultState(), state || {});
    var info = getStage(s.stage);
    if (s.step >= info.maxStep) return s;
    return Object.assign({}, s, { step: s.step + 1, lastAutoBase: null });
  }

  function stepBack(state, today) {
    var s = Object.assign({}, defaultState(), state || {});
    if (s.step > 0) {
      return Object.assign({}, s, { step: s.step - 1, sessionMode: 'steady', lastAutoBase: null });
    }
    if (s.stage > 0) {
      var prevInfo = getStage(s.stage - 1);
      return setStage(s, s.stage - 1, { step: Math.min(1, prevInfo.maxStep), durationMin: Math.min(s.durationMin, prevInfo.goalMin) }, today);
    }
    // Redan på Steg 0 nivå 0 -> korta tiden försiktigt ned till DUR_MIN.
    if (s.durationMin > DUR_MIN) {
      var dec = s.durationMin > 5 ? 2 : 1;
      return Object.assign({}, s, { durationMin: Math.max(DUR_MIN, s.durationMin - dec), lastAutoBase: null });
    }
    return s;
  }

  function setDuration(state, minutes) {
    var s = Object.assign({}, defaultState(), state || {});
    return Object.assign({}, s, { durationMin: clampInt(minutes, DUR_MIN, DUR_MAX, s.durationMin || 10), lastAutoBase: null });
  }

  function setWarmupCooldown(state, warmupMin, cooldownMin) {
    var s = Object.assign({}, defaultState(), state || {});
    return Object.assign({}, s, {
      warmupMin: warmupMin != null ? clampInt(warmupMin, WU_MIN, WU_MAX, s.warmupMin || 4) : s.warmupMin,
      cooldownMin: cooldownMin != null ? clampInt(cooldownMin, WU_MIN, WU_MAX, s.cooldownMin || 4) : s.cooldownMin
    });
  }

  function setSplitBlocks(state, blocks) {
    var s = Object.assign({}, defaultState(), state || {});
    return Object.assign({}, s, { splitBlocks: clampInt(blocks, 1, 3, 1), lastAutoBase: null });
  }

  function setMicroPreset(state, preset) {
    var s = Object.assign({}, defaultState(), state || {});
    return Object.assign({}, s, { microPreset: sanitizeMicroPreset(preset), lastAutoBase: null });
  }

  function setIntervalWorkMin(state, minutes) {
    var s = Object.assign({}, defaultState(), state || {});
    return Object.assign({}, s, {
      intervalWorkMin: clampInt(minutes, INTERVAL_WORK_MIN, INTERVAL_WORK_MAX, INTERVAL_WORK_MIN),
      lastAutoBase: null
    });
  }

  function setSessionMode(state, mode) {
    var s = Object.assign({}, defaultState(), state || {});
    return Object.assign({}, s, { sessionMode: mode === 'interval' ? 'interval' : 'steady', lastAutoBase: null });
  }

  function setUseRpe(state, flag) {
    var s = Object.assign({}, defaultState(), state || {});
    return Object.assign({}, s, { useRpe: !!flag });
  }

  function setPacingMode(state, flag) {
    var s = Object.assign({}, defaultState(), state || {});
    return Object.assign({}, s, {
      pacingMode: !!flag,
      sessionMode: flag ? 'steady' : s.sessionMode
    });
  }

  function setMaintenanceMode(state, flag) {
    var s = Object.assign({}, defaultState(), state || {});
    return Object.assign({}, s, { maintenanceMode: !!flag });
  }

  function setPersonalGoal(state, text) {
    var s = Object.assign({}, defaultState(), state || {});
    return Object.assign({}, s, { personalGoal: sanitizePersonalGoal(text, false) });
  }

  function setProgressionMode(state) {
    var s = Object.assign({}, defaultState(), state || {});
    return Object.assign({}, s, { progressionMode: 'manual' });
  }

  // Automatisk upptrappning/nedtrappning är avstängd; användaren godkänner alltid själv förslag manuellt.
  function autoProgress(state) {
    return state || defaultState();
  }

  function setAutoMatchStrengthPostures(state, flag) {
    var s = Object.assign({}, defaultState(), state || {});
    return Object.assign({}, s, { autoMatchStrengthPostures: !!flag });
  }

  function setStrengthHrAlert(state, flag) {
    var s = Object.assign({}, defaultState(), state || {});
    return Object.assign({}, s, { strengthHrAlert: !!flag });
  }

  function setWeeklyGoals(state, cardioGoal, strengthGoal) {
    var s = Object.assign({}, defaultState(), state || {});
    var goals = weeklyGoalsFor({
      weeklyCardioGoal: cardioGoal != null ? cardioGoal : s.weeklyCardioGoal,
      weeklyStrengthGoal: strengthGoal != null ? strengthGoal : s.weeklyStrengthGoal
    });
    return Object.assign({}, s, {
      weeklyCardioGoal: goals.cardioGoal,
      weeklyStrengthGoal: goals.strengthGoal
    });
  }

  function recordSession(state, entry, today) {
    today = today || todayStr();
    var s = Object.assign({}, defaultState(), state || {});
    var target = targetFor(s);
    var rec = {
      id: (entry && entry.id) || (today + '#' + Math.random().toString(36).slice(2, 9)),
      date: (entry && entry.date && /^\d{4}-\d{2}-\d{2}/.test(String(entry.date))) ? String(entry.date).slice(0, 10) : today,
      type: entry && entry.type === 'strength' ? 'strength' : 'cardio',
      stage: entry && entry.stage != null ? clampStage(entry.stage) : target.stage,
      step: entry && entry.step != null ? clampInt(entry.step, 0, getStage(entry.stage != null ? entry.stage : target.stage).maxStep, 0) : target.step,
      minutes: entry && entry.minutes != null ? Math.max(1, Math.round(Number(entry.minutes) || 0)) : s.durationMin,
      workMinutes: entry && entry.workMinutes != null ? Math.max(1, Math.round(Number(entry.workMinutes) || 0)) : (entry && entry.type === 'strength' ? null : s.durationMin),
      continuous: entry && entry.continuous !== undefined ? !!entry.continuous : (s.splitBlocks === 1 && s.sessionMode === 'steady'),
      sessionMode: (entry && entry.sessionMode) || s.sessionMode || 'steady',
      gentle: !!(entry && entry.gentle),
      symptom: sanitizeSymptom(entry && entry.symptom),
      rhr: entry && entry.rhr != null ? sanitizeRhr(entry.rhr) : target.restingHr,
      targetLow: entry && entry.targetLow != null ? entry.targetLow : target.low,
      targetHigh: entry && entry.targetHigh != null ? entry.targetHigh : target.high,
      rpe: entry && entry.rpe != null ? entry.rpe : target.rpe,
      activity: (entry && entry.activity) || null,
      position: (entry && entry.position) || null,
      avgHr: entry && entry.avgHr != null ? Math.round(Number(entry.avgHr)) : null,
      maxHr: entry && entry.maxHr != null ? Math.round(Number(entry.maxHr)) : null,
      inZonePct: (entry && entry.inZonePct != null && Number.isFinite(Number(entry.inZonePct))) ? clampInt(entry.inZonePct, 0, 100, null) : null,
      passName: (entry && entry.passName) || null
    };
    var prevLog = Array.isArray(s.log) ? s.log.filter(function (x) { return x && x.id !== rec.id; }) : [];
    var nextLog = [rec].concat(prevLog).slice(0, MAX_LOG);
    return Object.assign({}, s, {
      started: true,
      startedAt: s.startedAt || today,
      lastTrainingDate: (!s.lastTrainingDate || rec.date >= s.lastTrainingDate) ? rec.date : s.lastTrainingDate,
      log: nextLog
    });
  }

  function updateSessionSymptom(state, id, symptom) {
    var s = Object.assign({}, defaultState(), state || {});
    if (!id || !Array.isArray(s.log)) return s;
    var clean = sanitizeSymptom(symptom);
    var changed = false;
    var nextLog = s.log.map(function (item) {
      if (item && item.id === id) {
        changed = true;
        return Object.assign({}, item, { symptom: clean });
      }
      return item;
    });
    return changed ? Object.assign({}, s, { log: nextLog }) : s;
  }

  function removeSession(state, id) {
    var s = Object.assign({}, defaultState(), state || {});
    if (!id || !Array.isArray(s.log)) return s;
    var nextLog = s.log.filter(function (item) { return !item || item.id !== id; });
    if (nextLog.length === s.log.length) return s;
    var latestDate = null;
    for (var i = 0; i < nextLog.length; i++) {
      var d = nextLog[i] && nextLog[i].date ? String(nextLog[i].date).slice(0, 10) : null;
      if (d && (!latestDate || d > latestDate)) latestDate = d;
    }
    var patch = { log: nextLog, lastTrainingDate: latestDate };
    if (s.lastAutoBase && s.lastAutoBase.sessionId === String(id)) {
      patch.stage = s.lastAutoBase.stage;
      patch.step = s.lastAutoBase.step;
      patch.durationMin = s.lastAutoBase.durationMin;
      patch.splitBlocks = s.lastAutoBase.splitBlocks;
      patch.sessionMode = s.lastAutoBase.sessionMode;
      patch.lastAutoKey = null;
      patch.lastAutoChange = s.lastAutoBase.prevAutoChange || null;
      patch.lastAutoBase = null;
    } else if (s.lastAutoKey && s.lastAutoKey.indexOf(String(id) + ':') === 0) {
      patch.lastAutoKey = null;
    }
    return Object.assign({}, s, patch);
  }

  function reset(state) {
    var s = state || {};
    var fresh = defaultState();
    fresh.useRpe = !!s.useRpe;
    fresh.pacingMode = !!s.pacingMode;
    fresh.progressionMode = 'manual';
    return fresh;
  }

  // Hjälper nya användare hitta rätt startsteg & starttid utifrån 3 enkla frågor:
  // tolerance: 'very_low' | 'supine' | 'recumbent' | 'seated' | 'standing'
  // fitness:   'new' | 'some' | 'regular'
  // aftermath: 'normal' | 'sensitive' (valfritt; trötthet/bakslag dagen efter ansträngning)
  function recommendStart(opts) {
    opts = opts || {};
    var tol = opts.tolerance || 'supine';
    var fit = opts.fitness || 'new';
    var sensitive = opts.aftermath === 'sensitive';
    var stageMap = { very_low: 0, supine: 1, recumbent: 2, seated: 3, standing: 4 };
    var stage = stageMap[tol] != null ? stageMap[tol] : 1;

    if (sensitive && stage >= 2) {
      stage = stage - 1;
    }

    var durationMin;
    if (stage === 0) {
      durationMin = (!sensitive && fit === 'regular') ? 8 : 5;
    } else if (sensitive) {
      durationMin = fit === 'regular' ? 8 : 5;
    } else if (fit === 'new') {
      durationMin = 5;
    } else if (fit === 'some') {
      durationMin = 10;
    } else {
      durationMin = 15;
    }

    var info = getStage(stage);
    var reasonSv = stage === 0
      ? 'Utifrån dina val föreslås en lugn start i Förfas (' + durationMin + ' min) som du kan justera fritt när som helst.'
      : sensitive
        ? 'Utifrån dina val föreslås ett kortare startläge (' + durationMin + ' min i ' + info.shortSv.toLowerCase() + ') som du kan justera fritt.'
        : fit === 'new'
          ? 'Utifrån dina val föreslås en kort starttid (' + durationMin + ' min i ' + info.shortSv.toLowerCase() + ') så du kan känna in tempot i lugn takt.'
          : 'Utifrån dina val föreslås start på ' + durationMin + ' min i ' + info.shortSv.toLowerCase() + ' (mål ' + info.goalMin + ' min) — justera fritt efter behov.';
    var reasonEn = stage === 0
      ? 'Based on your selections, a gentle starting preset is Preconditioning (' + durationMin + ' min), which you can adjust freely anytime.'
      : sensitive
        ? 'Based on your selections, a shorter starting preset (' + durationMin + ' min in ' + info.shortEn.toLowerCase() + ') is suggested, which you can adjust freely.'
        : fit === 'new'
          ? 'Based on your selections, a short starting duration (' + durationMin + ' min in ' + info.shortEn.toLowerCase() + ') lets you ease into the pace.'
          : 'Based on your selections, a starting preset of ' + durationMin + ' min in ' + info.shortEn.toLowerCase() + ' (target ' + info.goalMin + ' min) is suggested — adjust freely anytime.';

    return {
      stage: stage,
      durationMin: durationMin,
      stageInfo: info,
      reasonSv: reasonSv,
      reasonEn: reasonEn
    };
  }

  // ---------- FÖRSLAG VID BYTE MELLAN CHOP OCH ADAPT ----------

  function suggestStageFromChop(chopState, chopDays) {
    if (!chopState || !chopState.started) return { stage: 2, durationMin: 10, reasonKey: 'default' };
    var days = chopDays || (root.CHOP && root.CHOP.DAYS) || [];
    var cur = days[chopState.idx] || days[days.length - 1];
    if (!cur) return { stage: 2, durationMin: 10, reasonKey: 'default' };
    if (cur.month === 1) return { stage: 2, durationMin: 10, reasonKey: 'm1' };
    if (cur.month === 2) return { stage: 2, durationMin: 15, reasonKey: 'm2' };
    if (cur.month === 3) return { stage: 2, durationMin: 20, reasonKey: 'm3' };
    if (cur.month === 4) return { stage: 3, durationMin: 12, reasonKey: 'm4' };
    return { stage: 4, durationMin: 15, reasonKey: 'm5plus' };
  }

  function suggestChopFromAdapt(adaptState) {
    if (!adaptState || !adaptState.started) return { month: 1, week: 1 };
    var st = clampStage(adaptState.stage);
    var dur = Number(adaptState.durationMin) || 10;
    if (st <= 1) return { month: 1, week: 1 };
    if (st === 2) {
      if (dur < 12) return { month: 1, week: 2 };
      if (dur < 20) return { month: 2, week: 1 };
      return adaptState.step >= 2 ? { month: 3, week: 1 } : { month: 2, week: 5 };
    }
    if (st === 3) return { month: 4, week: 1 };
    return { month: 5, week: 1 };
  }

  // ---------- LAGRING ----------

  function load(storage) {
    var base = defaultState();
    try {
      var st = storage || root.localStorage;
      var raw = st && st.getItem(STORAGE_KEY);
      if (raw) {
        var saved = JSON.parse(raw);
        if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
          base = Object.assign(base, saved);
          base.stage = clampStage(base.stage);
          var info = getStage(base.stage);
          base.step = clampInt(base.step, 0, info.maxStep, 0);
          base.durationMin = clampInt(base.durationMin, DUR_MIN, DUR_MAX, info.defaultDuration);
          base.warmupMin = clampInt(base.warmupMin, WU_MIN, WU_MAX, 4);
          base.cooldownMin = clampInt(base.cooldownMin, WU_MIN, WU_MAX, 4);
          base.splitBlocks = clampInt(base.splitBlocks, 1, 3, 1);
          base.microPreset = sanitizeMicroPreset(saved.microPreset);
          base.intervalWorkMin = clampInt(saved.intervalWorkMin, INTERVAL_WORK_MIN, INTERVAL_WORK_MAX, INTERVAL_WORK_MIN);
          base.pacingMode = !!saved.pacingMode;
          base.maintenanceMode = !!saved.maintenanceMode;
          base.personalGoal = sanitizePersonalGoal(saved.personalGoal, true);
          base.sessionMode = !base.pacingMode && base.sessionMode === 'interval' ? 'interval' : 'steady';
          base.progressionMode = 'manual';
          base.calibration = sanitizeCalibration(saved.calibration, !!saved.started);
          base.lastAutoKey = null;
          base.lastAutoChange = null;
          base.lastAutoBase = null;
          base.autoMatchStrengthPostures = saved.autoMatchStrengthPostures !== false;
          base.strengthHrAlert = saved.strengthHrAlert !== false;
          var isDateStr = function (v) { return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v); };
          base.startedAt = isDateStr(saved.startedAt) ? saved.startedAt : null;
          base.stageEnteredAt = isDateStr(saved.stageEnteredAt) ? saved.stageEnteredAt : null;
          base.lastSessionDate = isDateStr(saved.lastSessionDate) ? saved.lastSessionDate : null;
          base.lastTrainingDate = isDateStr(saved.lastTrainingDate) ? saved.lastTrainingDate : null;
          var loadedGoals = weeklyGoalsFor({
            weeklyCardioGoal: saved.weeklyCardioGoal,
            weeklyStrengthGoal: saved.weeklyStrengthGoal
          });
          base.weeklyCardioGoal = loadedGoals.cardioGoal;
          base.weeklyStrengthGoal = loadedGoals.strengthGoal;
          var rhrMap = {};
          if (saved.restingHrByStage && typeof saved.restingHrByStage === 'object' && !Array.isArray(saved.restingHrByStage)) {
            ['0', '1', '2', '3', '4'].forEach(function (sk) {
              var cleanRhr = sanitizeRhr(saved.restingHrByStage[sk]);
              if (cleanRhr != null) rhrMap[sk] = cleanRhr;
            });
          }
          base.restingHrByStage = rhrMap;
          var measMap = {};
          if (saved.measuredAtByStage && typeof saved.measuredAtByStage === 'object' && !Array.isArray(saved.measuredAtByStage)) {
            Object.keys(saved.measuredAtByStage).forEach(function (sk) {
              if (typeof saved.measuredAtByStage[sk] === 'string') measMap[sk] = saved.measuredAtByStage[sk];
            });
          }
          base.measuredAtByStage = measMap;
          base.restingHrHistory = Array.isArray(saved.restingHrHistory)
            ? saved.restingHrHistory
              .filter(function (x) { return x && sanitizeRhr(x.bpm) != null && x.date; })
              .map(function (x) { return { date: String(x.date).slice(0, 10), stage: clampStage(x.stage), bpm: sanitizeRhr(x.bpm) }; })
              .slice(0, MAX_RHR_HISTORY)
            : [];
          base.log = Array.isArray(saved.log)
            ? saved.log.filter(function (x) { return x && typeof x === 'object' && !Array.isArray(x); }).slice(0, MAX_LOG)
            : [];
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
    STAGES: STAGES,
    SYMPTOM_META: SYMPTOM_META,
    BOUNDS: {
      rhrMin: RHR_MIN, rhrMax: RHR_MAX,
      durMin: DUR_MIN, durMax: DUR_MAX,
      wuMin: WU_MIN, wuMax: WU_MAX,
      intervalWorkMin: INTERVAL_WORK_MIN, intervalWorkMax: INTERVAL_WORK_MAX,
      personalGoalMax: PERSONAL_GOAL_MAX
    },
    MICRO_PRESETS: MICRO_PRESETS,
    REQUIRED_QUALIFYING_DAYS: REQUIRED_QUALIFYING_DAYS,
    WEEKLY_CARDIO_GOAL: WEEKLY_CARDIO_GOAL,
    WEEKLY_STRENGTH_GOAL: WEEKLY_STRENGTH_GOAL,
    WEEKLY_ACTIVE_MAX: WEEKLY_ACTIVE_MAX,
    PACING_OFFSET_HIGH: PACING_OFFSET_HIGH,
    SYMPTOM_EDIT_MAX_DAYS: SYMPTOM_EDIT_MAX_DAYS,
    PACING_SUGGEST_WORSE_21: PACING_SUGGEST_WORSE_21,
    SHORT_GAP_DAYS: SHORT_GAP_DAYS,
    REENTRY_GAP_DAYS: REENTRY_GAP_DAYS,
    GENTLE_STRENGTH_SKIP: GENTLE_STRENGTH_SKIP,
    CALIBRATION_MIN_DAYS: CALIBRATION_MIN_DAYS,
    CALIBRATION_MIN_SESSIONS: CALIBRATION_MIN_SESSIONS,
    todayStr: todayStr,
    addDays: addDays,
    diffDays: diffDays,
    getStage: getStage,
    clampStage: clampStage,
    sanitizeRhr: sanitizeRhr,
    defaultState: defaultState,
    weeklyGoalsFor: weeklyGoalsFor,
    recommendedPosturesForStage: recommendedPosturesForStage,
    effectiveStrengthPostures: effectiveStrengthPostures,
    restingHrTrend: restingHrTrend,
    buildGentleOverride: buildGentleOverride,
    buildIntervalOverride: buildIntervalOverride,
    gentleStrengthPassId: gentleStrengthPassId,
    buildGentleStrengthPlan: buildGentleStrengthPlan,
    buildNextStageTrialOverride: buildNextStageTrialOverride,
    targetFor: targetFor,
    orthostaticSummary: orthostaticSummary,
    checkTransitionSafety: checkTransitionSafety,
    computeRestingHrFromSamples: computeRestingHrFromSamples,
    buildCardioSession: buildCardioSession,
    weekStats: weekStats,
    evaluateReadiness: evaluateReadiness,
    evaluateCalibration: evaluateCalibration,
    recommendToday: recommendToday,
    forecastWeek: forecastWeek,
    buildScheduleWindow: buildScheduleWindow,
    start: start,
    recordEarlyCheckIn: recordEarlyCheckIn,
    completeWeekCheckIn: completeWeekCheckIn,
    skipCalibration: skipCalibration,
    setStage: setStage,
    setRestingHr: setRestingHr,
    setStep: setStep,
    advanceStep: advanceStep,
    stepBack: stepBack,
    setDuration: setDuration,
    setWarmupCooldown: setWarmupCooldown,
    setSplitBlocks: setSplitBlocks,
    setMicroPreset: setMicroPreset,
    setIntervalWorkMin: setIntervalWorkMin,
    setSessionMode: setSessionMode,
    setUseRpe: setUseRpe,
    setPacingMode: setPacingMode,
    setMaintenanceMode: setMaintenanceMode,
    setPersonalGoal: setPersonalGoal,
    setProgressionMode: setProgressionMode,
    autoProgress: autoProgress,
    setAutoMatchStrengthPostures: setAutoMatchStrengthPostures,
    setStrengthHrAlert: setStrengthHrAlert,
    setWeeklyGoals: setWeeklyGoals,
    recordSession: recordSession,
    updateSessionSymptom: updateSessionSymptom,
    removeSession: removeSession,
    reset: reset,
    recommendStart: recommendStart,
    suggestStageFromChop: suggestStageFromChop,
    suggestChopFromAdapt: suggestChopFromAdapt,
    load: load,
    save: save
  };

  root.AdaptEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
