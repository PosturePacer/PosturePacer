(function (root) {
  'use strict';
  var activities = { cycling: 'Cykling', rowing: 'Rodd', swimming: 'Simning', stepper: 'Sittande stepper', cross: 'Crosstrainer', walking: 'Gång', jogging: 'Jogg' };
  var catalog = {
    ham: { name: 'Baksida lår', posture: 'liggande', bilateral: true, gif: 'assets/exercises/str_ham_{side}.gif', instruction: 'Ligg på rygg med andra benet böjt. Stöd bakom låret och lyft benet varsamt med mjukt knä. Bara lätt, smärtfri sträckning.' },
    quad: { name: 'Framsida lår', posture: 'liggande', bilateral: true, gif: 'assets/exercises/str_quad_{side}.gif', instruction: 'Ligg på sidan med stöd under huvudet. För övre hälen varsamt mot sätet utan att vrida knät. Hoppa över vid obehag.' },
    glute: { name: 'Säte', posture: 'liggande', bilateral: true, gif: 'assets/exercises/str_glute_{side}.gif', instruction: 'Ligg på rygg med böjda knän. Lägg fotleden över motsatt lår (figur 4) och dra varsamt det undre låret mot dig, eller låt foten stå kvar i golvet. Justera vinkeln så att det känns i sätet utan nyp i ljumsken.' },
    calf: { name: 'Vad', posture: 'sittande', bilateral: true, gif: 'assets/exercises/str_calf_{side}.gif', instruction: 'Sitt med ryggstöd och mjukt knä. Lägg en handduk runt framfoten och för foten varsamt mot dig. Undvik kraftig sträckning.' },
    chest: { name: 'Bröst och axlar', posture: 'liggande', gif: 'assets/exercises/str_chest.gif', instruction: 'Ligg på rygg med böjda knän. Vila armarna snett ut på kuddar i bekväm höjd. Pressa inte axlarna mot golvet.' },
    back: { name: 'Övre rygg', posture: 'sittande', bilateral: true, gif: 'assets/exercises/str_back_{side}.gif', instruction: 'Sitt stadigt med korsade armar. Vrid överkroppen lugnt utan att flytta höfterna. Håll 5 s, vila 2 s. Inga ytterlägen.' }
  };
  var mapping = {
    st_a_bro: ['glute'], st_a_benpress: ['quad', 'glute'], st_a_brostpress: ['chest'], st_a_sidolyft: ['glute'], st_a_benspark_band: ['quad'], st_a_vadpress: ['calf'],
    st_b_raka_ben: ['quad'], st_b_mussla: ['glute'], st_b_hamstringcurl: ['ham'], st_b_rodd: ['back'], st_b_vadpress: ['calf'],
    st_p_bro: ['glute'], st_p_knapress: ['glute', 'quad'], st_p_sidolyft: ['glute'], st_p_benspark: ['quad'], st_p_vadpress_a: ['calf'],
    st_p_raka_ben: ['quad'], st_p_halglidning: ['ham', 'glute'], st_p_mussla: ['glute'], st_p_skulderdrag: ['back'], st_p_marsch: ['quad'], st_p_vadpress_b: ['calf'],
    st_p_knastrack_ligg: ['quad'], st_p_ligg_skulderdrag: ['back'], st_eq_band_pull: ['back'], st_p_vadpump: ['calf'], st_eq_vadpress_ligg: ['calf'],
    st_sp_knaboj: ['quad', 'glute'], st_sp_armhavning: ['chest'], st_sp_hoftfallning: ['ham', 'glute'], st_sp_vadpress: ['calf'],
    st_sp_utfall: ['quad', 'glute'], st_sp_skulderdrag: ['back'], st_sp_sidosteg: ['glute'], st_sp_vadpress_b: ['calf'],
    st_se_knaboj: ['quad', 'glute'], st_se_brostpress: ['chest'], st_se_rdl: ['ham', 'glute'], st_se_vadpress: ['calf'],
    st_se_utfall: ['quad', 'glute'], st_se_rodd: ['back'], st_se_sidosteg: ['glute'], st_se_vadpress_b: ['calf'],
    vadpress: ['calf'], benpress_hsr: ['quad', 'glute'], sidolyft_v_fri: ['glute'], sidolyft_h_fri: ['glute'], hoftlyft_sma: ['glute', 'ham']
  };
  function build(context, postures) {
    var targets = {};
    function include(key, sides) {
      if (!targets[key]) targets[key] = [];
      (sides || ['left', 'right']).forEach(function (side) { if (targets[key].indexOf(side) < 0) targets[key].push(side); });
    }
    if (context.activity) {
      if (!activities[context.activity]) throw new Error('Okänd träningsaktivitet.');
      var keys = context.activity === 'rowing'
        ? ['ham', 'glute', 'back']
        : context.activity === 'swimming'
          ? ['ham', 'quad', 'chest']
          : context.activity === 'stepper'
            ? ['quad', 'glute', 'calf']
            : context.activity === 'jogging'
              ? ['calf', 'ham', 'quad']
              : (context.activity === 'cross' || context.activity === 'walking')
                ? ['calf', 'quad', 'glute']
                : context.position === 'upright'
                  ? ['quad', 'calf', 'glute']
                  : ['ham', 'quad', 'glute'];
      keys.forEach(function (key) { include(key); });
    } else {
      (context.performedIds || []).forEach(function (id) {
        var base = id.replace(/_[vh]$/, '');
        var keys = mapping[id] || mapping[base] || [];
        var side = /_v(_fri)?$/.test(id) ? ['left'] : /_h(_fri)?$/.test(id) ? ['right'] : undefined;
        keys.forEach(function (key) { include(key, side); });
      });
    }
    var stages = [], excluded = [];
    // Högst fyra relevanta områden.
    Object.keys(targets).slice(0, 4).sort(function (a, b) { return catalog[a].posture === catalog[b].posture ? 0 : catalog[a].posture === 'liggande' ? -1 : 1; }).forEach(function (key) {
      var ex = catalog[key];
      if (postures && postures[ex.posture] !== true) { excluded.push(ex.name); return; }
      var sides = ex.bilateral ? targets[key] : ['both', 'both'];
      sides.forEach(function (side, i) {
        var suffix = side === 'left' ? ' – vänster' : side === 'right' ? ' – höger' : ' · ' + (i + 1) + '/2';
        if (key === 'back') {
          stages.push({ name: 'Gör dig redo: ' + ex.name + suffix, instruction: ex.instruction, seconds: 5, posture: ex.posture, source: ex.source, stretchKey: key, side: side });
          for (var rep = 0; rep < 5; rep++) {
            stages.push({ name: ex.name + suffix + ' · ' + (rep + 1) + '/5', instruction: ex.instruction, seconds: 5, posture: ex.posture, source: ex.source, stretchKey: key, side: side });
            stages.push({ name: 'Släpp sträckningen', instruction: 'Återgå lugnt till mitten och slappna av.', seconds: 2, posture: ex.posture, stretchKey: key, side: side });
          }
          return;
        }
        stages.push({ name: 'Gör dig redo: ' + ex.name + suffix, instruction: ex.instruction, seconds: 10, posture: ex.posture, source: ex.source, stretchKey: key, side: side });
        stages.push({ name: ex.name + suffix, instruction: ex.instruction, seconds: 20, posture: ex.posture, source: ex.source, stretchKey: key, side: side });
        stages.push({ name: 'Släpp sträckningen', instruction: 'Slappna av helt. Andas normalt och byt ställning lugnt.', seconds: 10, posture: ex.posture, stretchKey: key, side: side });
      });
    });
    if (stages.length) stages.push({ name: 'Avsluta lugnt', instruction: 'Vila bekvämt med stöd. Res dig stegvis och långsamt när du känner dig redo. Avbryt och ta hjälp vid yrsel eller smärta.', seconds: 30 });
    return compactTransitions({ version: 1, title: 'Stretch efter ' + context.label, stages: stages, excluded: excluded });
  }
  function compactTransitions(routine) {
    var stages = [];
    routine.stages.forEach(function (stage, index, original) {
      var previous = original[index - 1], next = original[index + 1];
      if (stage.name === 'Släpp sträckningen' && next &&
          (next.name.indexOf('Gör dig redo: ') === 0 || next.name === 'Avsluta lugnt')) return;
      if (stage.name.indexOf('Gör dig redo: ') === 0 && previous && previous.name === 'Släpp sträckningen') {
        stages.push(Object.assign({}, stage, {
          seconds: stage.posture === previous.posture ? 5 : 10,
          transition: true,
          instruction: 'Släpp sträckningen lugnt och byt till nästa position. ' + stage.instruction
        }));
      } else stages.push(stage);
    });
    return Object.assign({}, routine, { stages: stages });
  }
  function seconds(routine) { return routine.stages.reduce(function (sum, s) { return sum + s.seconds; }, 0); }
  // Namnbaserad läsning behåller stöd för redan sparade rutinsnapshots.
  function playerStep(routine, index) {
    var stages = routine.stages;
    function kind(s) {
      if (s.kind) return s.kind;
      if (s.name.indexOf('Gör dig redo: ') === 0) return 'prepare';
      return s.name === 'Släpp sträckningen' || s.name === 'Avsluta lugnt' ? 'rest' : 'work';
    }
    function title(s) { return s.name.replace(/^Gör dig redo: /, '').split(' · ')[0]; }
    var starts = [];
    stages.forEach(function (s, i) {
      if (kind(s) === 'prepare' || i === 0 || s.name === 'Avsluta lugnt') starts.push(i);
    });
    var group = starts.filter(function (i) { return i <= index; }).length - 1;
    var start = starts[group], end = starts[group + 1] === undefined ? stages.length : starts[group + 1];
    var stage = stages[index], repetition = '';
    for (var i = start; i <= index; i++) {
      var match = stages[i].name.match(/ · (\d+\/\d+)$/);
      if (match) repetition = 'Rep ' + match[1].replace('/', ' / ');
    }
    var phase = kind(stage);
    var direction = stage.name.indexOf(' · glid ut · ') >= 0 ? 'GLID UT' : stage.name.indexOf(' · dra in · ') >= 0 ? 'DRA IN' : '';
    return {
      name: title(stages[start]), exerciseIndex: group, exerciseCount: starts.length,
      phase: phase, label: stage.transition ? 'SLÄPP OCH BYT' : phase === 'prepare' ? 'GÖR DIG REDO' : phase === 'rest' ? 'VILA' : direction || 'HÅLL',
      repetition: repetition, start: start, end: end
    };
  }
  function playerMove(routine, index, direction) {
    if (!routine || !routine.stages.length || index < 0) return null;
    var step = playerStep(routine, index);
    if (direction < 0) {
      if (step.exerciseIndex <= 0) return null;
      return playerStep(routine, step.start - 1).start;
    }
    return step.end < routine.stages.length ? step.end : null;
  }
  function playerAdvance(routine, index, deadlineMs, nowMs) {
    if (!routine || index < 0) return { index: index, startedAt: nowMs, remaining: 0 };
    var next = index, end = deadlineMs;
    while (next < routine.stages.length && nowMs >= end) {
      next++;
      if (next < routine.stages.length) end += routine.stages[next].seconds * 1000;
    }
    if (next >= routine.stages.length) return { index: next, startedAt: nowMs, remaining: 0 };
    var startedAt = end - routine.stages[next].seconds * 1000;
    return { index: next, startedAt: startedAt, remaining: Math.max(0, (end - nowMs) / 1000) };
  }
  function playerRestore(routine, snapshot, nowMs) {
    if (!routine || !snapshot || snapshot.version !== 1 || snapshot.stageCount !== routine.stages.length) return null;
    if (!Number.isInteger(snapshot.index) || snapshot.index < -1 || snapshot.index > routine.stages.length) return null;
    var running = !!snapshot.running;
    if (snapshot.index < 0) return { index: -1, running: false, remaining: 0, deadlineMs: 0, skipped: !!snapshot.skipped };
    if (snapshot.index >= routine.stages.length) return { index: routine.stages.length, running: false, remaining: 0, deadlineMs: 0, skipped: !!snapshot.skipped };
    if (running) {
      if (!Number.isFinite(snapshot.deadlineMs)) return null;
      var advanced = playerAdvance(routine, snapshot.index, snapshot.deadlineMs, nowMs);
      if (advanced.index >= routine.stages.length) return { index: routine.stages.length, running: false, remaining: 0, deadlineMs: 0, skipped: !!snapshot.skipped };
      return {
        index: advanced.index, running: true, remaining: advanced.remaining,
        deadlineMs: advanced.startedAt + routine.stages[advanced.index].seconds * 1000,
        skipped: !!snapshot.skipped
      };
    }
    var remaining = Number.isFinite(snapshot.remaining) ? Math.max(0, snapshot.remaining) : 0;
    return {
      index: snapshot.index, running: false, remaining: remaining,
      deadlineMs: nowMs + remaining * 1000, skipped: !!snapshot.skipped
    };
  }
  function enqueue(pending, session) { return [session]; }
  function playerCue(routine, index, stretching) {
    if (index >= routine.stages.length) return stretching ? 'cooldownDone' : 'done';
    var step = playerStep(routine, index);
    if (stretching) {
      if (step.phase === 'prepare') return routine.stages[index].transition ? 'cooldownChange' : null;
      return step.phase === 'work' ? 'cooldownStart' : 'cooldownChange';
    }
    if (step.phase === 'prepare') return null;
    if (step.label === 'DRA IN') return 'brake';
    return step.phase === 'work' ? 'work' : 'rest';
  }
  function current(pending, history, now) {
    var today = now === undefined ? new Date() : new Date(now);
    var start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    var end = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1).getTime();
    var latest = null, latestTime = -Infinity;
    (pending || []).forEach(function (session) {
      var time = new Date(session.date).getTime();
      if (time >= start && time < end && time >= latestTime) { latest = session; latestTime = time; }
    });
    var lastEntry = null, lastEntryTime = -Infinity;
    (history || []).forEach(function (entry) {
      var time = new Date(entry.date).getTime();
      if (time > lastEntryTime) { lastEntry = entry; lastEntryTime = time; }
    });
    if (latest && (lastEntryTime > latestTime || (lastEntryTime === latestTime && lastEntry.id && lastEntry.id !== latest.id))) latest = null;
    return latest ? [latest] : [];
  }
  function remove(pending, id) { return (pending || []).filter(function (s) { return s.id !== id; }); }
  function recordWork(ids, id) { return ids.indexOf(id) < 0 ? ids.concat([id]) : ids; }
  function newSessionId() { return new Date().toISOString() + '#' + Math.random().toString(36).slice(2); }
  function stageGif(stage, exerciseBank) {
    if (!stage || stage.name === 'Avsluta lugnt') return '';
    if (stage.gif) return stage.gif;
    if (stage.exerciseId) {
      var bank = exerciseBank || (root.POTS && root.POTS.EXERCISE_BANK) || {};
      return (bank[stage.exerciseId] && bank[stage.exerciseId].gif) || '';
    }
    var key = stage.stretchKey;
    var cleanName = (stage.name || '').replace(/^Gör dig redo: /, '');
    if (!key) {
      Object.keys(catalog).forEach(function (k) {
        if (!key && cleanName.indexOf(catalog[k].name) === 0) key = k;
      });
    }
    if (!key || !catalog[key] || !catalog[key].gif) return '';
    var side = stage.side === 'left' ? 'v' : stage.side === 'right' ? 'h'
      : cleanName.indexOf('– vänster') >= 0 ? 'v'
      : cleanName.indexOf('– höger') >= 0 ? 'h' : '';
    return catalog[key].gif.replace('{side}', side || 'v');
  }
  var TIMING_DEFAULTS = { holdSec: 20, transitionSec: 10 };
  var TIMING_BOUNDS = {
    holdSec: { min: 10, max: 60, step: 5 },
    transitionSec: { min: 5, max: 30, step: 5 },
    sets: { min: 1, max: 3, step: 1 }
  };
  function clampVal(v, b) {
    var n = Math.round(Number(v));
    if (!Number.isFinite(n)) return null;
    return Math.min(b.max, Math.max(b.min, n));
  }
  function clampTiming(timing) {
    if (!timing) return null;
    var out = {};
    if (timing.holdSec != null) {
      var h = clampVal(timing.holdSec, TIMING_BOUNDS.holdSec);
      if (h != null) out.holdSec = h;
    }
    if (timing.transitionSec != null) {
      var t = clampVal(timing.transitionSec, TIMING_BOUNDS.transitionSec);
      if (t != null) out.transitionSec = t;
    }
    if (timing.sets != null) {
      var s = clampVal(timing.sets, TIMING_BOUNDS.sets);
      if (s != null) out.sets = s;
    }
    return Object.keys(out).length ? out : null;
  }
  function applyTiming(routine, timing) {
    var cfg = clampTiming(timing);
    if (!routine || !routine.stages || !cfg) return routine;
    var stages = [];
    routine.stages.forEach(function (stage) {
      if (stage.name.indexOf('Gör dig redo: ') === 0) {
        stages.push(cfg.transitionSec != null ? Object.assign({}, stage, { seconds: cfg.transitionSec }) : stage);
        return;
      }
      if (stage.name === 'Släpp sträckningen' || stage.name === 'Avsluta lugnt') {
        stages.push(stage);
        return;
      }
      if (stage.stretchKey === 'back' || stage.name.indexOf('Övre rygg') === 0) {
        stages.push(stage);
        return;
      }
      var workStage = cfg.holdSec != null ? Object.assign({}, stage, { seconds: cfg.holdSec }) : stage;
      var sets = cfg.sets && cfg.sets > 1 ? cfg.sets : 1;
      for (var rep = 1; rep <= sets; rep++) {
        stages.push(sets > 1 ? Object.assign({}, workStage, { name: workStage.name + ' · ' + rep + '/' + sets }) : workStage);
        if (rep < sets) {
          stages.push({
            name: 'Släpp sträckningen',
            instruction: 'Slappna av kort och andas lugnt före nästa set.',
            seconds: 5,
            posture: workStage.posture,
            stretchKey: workStage.stretchKey,
            side: workStage.side
          });
        }
      }
    });
    return Object.assign({}, routine, { stages: stages });
  }
  root.ChopStretch = { activities: activities, catalog: catalog, TIMING_DEFAULTS: TIMING_DEFAULTS, TIMING_BOUNDS: TIMING_BOUNDS, clampTiming: clampTiming, applyTiming: applyTiming, build: build, compactTransitions: compactTransitions, seconds: seconds, playerStep: playerStep, playerMove: playerMove, playerAdvance: playerAdvance, playerRestore: playerRestore, playerCue: playerCue, stageGif: stageGif, enqueue: enqueue, current: current, remove: remove, recordWork: recordWork, newSessionId: newSessionId };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.ChopStretch;
})(typeof window !== 'undefined' ? window : globalThis);
