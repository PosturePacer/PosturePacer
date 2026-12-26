/*
 * Pure, Node-testable workout timeline, notification payload, and home-history helpers.
 * Exposes window.WorkoutEngine (and module.exports in Node).
 */
(function (root) {
  'use strict';

  const PHASES = {
    NOT_STARTED: 'NOT_STARTED',
    PREPARE: 'PREPARE',
    WORK: 'WORK',
    REP_REST: 'REP_REST',
    SET_REST: 'SET_REST',
    EX_REST: 'EX_REST',
    FINISHED: 'FINISHED'
  };

  function makeTr(i18n) {
    return function tr(sv, en) {
      return (i18n && typeof i18n.isEn === 'function' && i18n.isEn()) ? en : sv;
    };
  }

  function getRelativeTime(dateString, now, i18n) {
    if (!dateString) return null;
    const tr = makeTr(i18n !== undefined ? i18n : root.I18N);
    const date = new Date(dateString);
    const DB = root.DayBoundary;
    const ref = now !== undefined ? new Date(now) : (DB ? DB.now() : new Date());
    const dShift = (now === undefined && DB) ? DB.shift(date) : date;

    const start = new Date(dShift.getFullYear(), dShift.getMonth(), dShift.getDate());
    const today = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());

    const diffInDays = Math.round((today - start) / (1000 * 60 * 60 * 24));

    if (diffInDays === 0) return tr('Idag', 'Today');
    if (diffInDays === 1) return tr('Igår', 'Yesterday');
    if (diffInDays > 1 && diffInDays <= 14) return tr(`${diffInDays} dagar sen`, `${diffInDays}d ago`);

    return null;
  }

  function getLastDone(names, history, now, i18n) {
    const namesArray = Array.isArray(names) ? names : [names];
    const last = (history || []).find(h => namesArray.includes(h.name));
    return last ? getRelativeTime(last.date, now, i18n) : null;
  }

  function getRecommendedPass(history, now) {
    const lastPass2 = (history || []).find(h => h.name === 'Pass 2: Styrka' || h.name === 'Pass 2-Dagar');
    const lastPass3 = (history || []).find(h => h.name === 'Pass 3: POTS-Cirkel' || h.name === 'Pass 3-Dagar');

    const pass2Date = lastPass2 ? lastPass2.date : '1970-01-01';
    const pass3Date = lastPass3 ? lastPass3.date : '1970-01-01';

    const dates = [
      { name: 'Pass 2: Styrka', date: pass2Date },
      { name: 'Pass 3: POTS-Cirkel', date: pass3Date }
    ];

    const mostRecentDateStr = [...dates].sort((a, b) => new Date(b.date) - new Date(a.date))[0].date;
    if (mostRecentDateStr !== '1970-01-01') {
      const date = new Date(mostRecentDateStr);
      const DB = root.DayBoundary;
      const ref = now !== undefined ? new Date(now) : (DB ? DB.now() : new Date());
      const dShift = (now === undefined && DB) ? DB.shift(date) : date;
      const start = new Date(dShift.getFullYear(), dShift.getMonth(), dShift.getDate());
      const today = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
      const diffInDays = Math.round((today - start) / (1000 * 60 * 60 * 24));

      if (diffInDays === 0) {
        return null;
      }
    }

    dates.sort((a, b) => new Date(a.date) - new Date(b.date));
    return dates[0].name;
  }

  function getDayHistory(targetDate, historyList) {
    const DB = root.DayBoundary;
    return (historyList || [])
      .filter(h => {
        const d = DB ? DB.shift(h.date) : new Date(h.date);
        return d.getFullYear() === targetDate.getFullYear() &&
               d.getMonth() === targetDate.getMonth() &&
               d.getDate() === targetDate.getDate();
      })
      .slice()
      .sort((a, b) => new Date(a.date) - new Date(b.date));
  }

  function getDayClasses(targetDate, history, pots) {
    const POTS = pots || root.POTS;
    const dayHistory = getDayHistory(targetDate, history);

    if (dayHistory.length === 0) return { classes: 'pt-day-empty', roundsText: '' };

    const hasPass2 = dayHistory.some(h => h.name === 'Pass 2: Styrka' || h.name === 'Pass 2-Dagar');
    const pass3Entry = dayHistory.find(h => h.name === 'Pass 3: POTS-Cirkel' || h.name === 'Pass 3-Dagar');
    const hasPassW = dayHistory.some(h => h.name === 'Pass W: Hand/Arm' || h.name === 'Pass W');
    const hasPassBR = dayHistory.some(h => h.name === 'Pass BR: Bröstrygg' || h.name === 'Pass BR');
    const hasCoolDown = dayHistory.some(h => h.name === 'Pass C: Rörlighet' || h.name === 'Cool Down');
    const hasChop = dayHistory.some(h =>
      h.name === 'CHOP: Cykling' ||
      h.name === 'CHOP: Rodd' ||
      h.name === 'CHOP: Crosstrainer' ||
      h.name === 'CHOP: Gång' ||
      (h.name && h.name.startsWith('ADaPT: ')) ||
      (h.activity && h.activity !== 'strength')
    );
    const hasChopStrength = dayHistory.some(h => {
      const p = POTS && typeof POTS.getPassByName === 'function' ? POTS.getPassByName(h.name) : null;
      return !!(p && p.chopStrength);
    });

    const roundsText = pass3Entry && pass3Entry.rounds ? `${pass3Entry.rounds}v` : '';

    if (hasChop && hasChopStrength) return { classes: 'pt-day-both', roundsText: '' };
    if (hasChopStrength && pass3Entry) return { classes: 'pt-day-strength-cardio', roundsText };
    if (hasChopStrength) return { classes: 'pt-day-strength', roundsText: '' };
    if (hasChop && hasPass2) return { classes: 'pt-day-both', roundsText: '' };
    if (hasChop) return { classes: 'pt-day-cardio', roundsText: '' };
    if (hasPass2 && pass3Entry) return { classes: 'pt-day-strength-cardio', roundsText };
    if (pass3Entry) return { classes: 'pt-day-cardio', roundsText };
    if (hasPass2) return { classes: 'pt-day-strength', roundsText: '' };
    if (hasPassW && hasCoolDown) return { classes: 'pt-day-lavender-sage', roundsText: '' };
    if (hasPassW) return { classes: 'pt-day-lavender', roundsText: '' };
    if (hasPassBR) return { classes: 'pt-day-rose', roundsText: '' };
    if (hasCoolDown) return { classes: 'pt-day-sage', roundsText: '' };

    return { classes: 'pt-day-sage', roundsText: '' };
  }

  function buildWorkoutTimeline({
    passIds,
    exercises,
    settings,
    isCardioPass,
    isCoolDown,
    startExIdx,
    startSetIdx,
    startRepIdx,
    startPhase,
    startTimeLeft,
    pots,
    i18n
  }) {
    const POTS = pots || root.POTS;
    const I18N = i18n !== undefined ? i18n : root.I18N;
    const tr = makeTr(I18N);
    const segments = [];
    if (!Array.isArray(passIds) || !passIds.length) {
      return { segments, totalSec: 0, doneCue: isCoolDown ? 'cooldownDone' : 'done' };
    }
    const L = POTS.clampLevel(settings && settings.level);
    const calcDose = (item) => {
      if (!item) return { reps: 1, dur: 5, sets: 1, setRest: 30, exRest: 60, repPause: 0, brakeTime: 0 };
      const reps = (item.fixedDose || isCardioPass || (item.type === 'weighted' && L >= POTS.WEIGHTED_HARD_LEVEL))
        ? (item.baseReps || 1)
        : Math.round((item.baseReps || 1) * (POTS.LEVEL_MULT[L] || 1));
      const dur = (item.fixedDose || item.fixedDuration || isCardioPass || (item.type === 'weighted' && L >= POTS.WEIGHTED_HARD_LEVEL))
        ? (item.baseDuration || 5)
        : ((item.baseReps || 1) > 1 ? (item.baseDuration || 5) : Math.round((item.baseDuration || 5) * (POTS.LEVEL_MULT[L] || 1)));
      const setRest = item.forceRest !== undefined ? item.forceRest : (isCardioPass ? 7 : ((settings && settings.setRest) || 30));
      const exRest = item.forceRest !== undefined ? item.forceRest : (isCardioPass ? 7 : (item.exitRest !== undefined && item.exitRest !== null ? item.exitRest : ((settings && settings.exRest) || 60)));
      return {
        reps: Math.max(1, reps),
        dur: Math.max(1, dur),
        sets: Math.max(1, item.sets || 1),
        setRest: Math.max(1, setRest),
        exRest: Math.max(1, exRest),
        repPause: Math.max(0, item.repPause || 0),
        brakeTime: Math.max(0, item.brakeTime || 0)
      };
    };
    const txName = (item) => {
      if (!item) return '';
      const tx = (I18N && typeof I18N.txExercise === 'function') ? I18N.txExercise(item) : item;
      return tx.name || item.name || '';
    };
    const labelFor = (ph, eI, sI, rI, item, dose) => {
      const totalEx = passIds.length;
      const nextItem = passIds[eI + 1] ? exercises[passIds[eI + 1]] : null;
      const name = txName(item);
      const nextName = txName(nextItem);
      if (ph === PHASES.PREPARE) {
        return {
          phase: tr('Gör dig redo', 'Get ready'),
          target: `${name} · ${tr('Övning', 'Ex')} ${eI + 1}/${totalEx}`,
          badge: tr('REDO', 'READY')
        };
      }
      if (ph === PHASES.WORK) {
        return {
          phase: `${name} · Set ${sI}/${dose.sets}` + (dose.reps > 1 ? ` · Rep ${rI}/${dose.reps}` : ''),
          target: `${tr('Övning', 'Ex')} ${eI + 1}/${totalEx}`,
          badge: tr('ARBETE', 'WORK')
        };
      }
      if (ph === PHASES.REP_REST) {
        return {
          phase: `${tr('Kort paus', 'Short pause')} · ${name}`,
          target: `Set ${sI}/${dose.sets} · Rep ${rI}/${dose.reps}`,
          badge: tr('PAUS', 'PAUSE')
        };
      }
      if (ph === PHASES.SET_REST) {
        return {
          phase: `${tr('Setvila', 'Set rest')} · ${name}`,
          target: `${tr('Nästa', 'Next')}: Set ${Math.min(dose.sets, sI + 1)}/${dose.sets}`,
          badge: tr('VILA', 'REST')
        };
      }
      return {
        phase: nextName ? `${tr('Vila · Nästa:', 'Rest · Next:')} ${nextName}` : tr('Övningsvila', 'Exercise rest'),
        target: `${tr('Övning', 'Ex')} ${Math.min(totalEx, eI + 2)}/${totalEx}`,
        badge: tr('VILA', 'REST')
      };
    };

    let eI = startExIdx;
    let sI = startSetIdx;
    let rI = startRepIdx;
    let ph = startPhase;
    let dur = Math.max(0, Math.round(startTimeLeft));
    let t = 0;
    let pendingCue = '';
    let pendingSpeak = '';
    let pendingAlert = false;

    while (segments.length < 1500 && ph !== PHASES.FINISHED) {
      const curId = passIds[eI];
      const item = exercises[curId];
      if (!item) break;
      const dose = calcDose(item);
      const lbl = labelFor(ph, eI, sI, rI, item, dose);
      const brakeAt = (ph === PHASES.WORK && dose.brakeTime > 0 && dur > dose.brakeTime)
        ? (dur - dose.brakeTime)
        : -1;

      segments.push({
        start: t,
        seconds: dur,
        exIdx: eI,
        setIdx: sI,
        repIdx: rI,
        phase: ph,
        phaseLabel: lbl.phase,
        target: lbl.target,
        badge: lbl.badge,
        cue: pendingCue,
        speak: pendingSpeak,
        alert: pendingAlert,
        brakeAt,
        pushText: (ph === PHASES.WORK && item.pushText) ? item.pushText : '',
        countdown: ph === PHASES.SET_REST || ph === PHASES.EX_REST,
        workId: ph === PHASES.WORK ? curId : null
      });
      t += dur;

      // Nästa tillstånd (exakt spegel av styrkemotorns fasschema)
      pendingCue = '';
      pendingSpeak = '';
      pendingAlert = false;
      if (ph === PHASES.PREPARE) {
        ph = PHASES.WORK;
        dur = dose.dur;
        pendingCue = isCoolDown ? 'cooldownStart' : 'work';
        pendingSpeak = isCoolDown ? '' : tr('Kör!', 'Go!');
      } else if (ph === PHASES.WORK) {
        if (rI < dose.reps) {
          if (dose.repPause > 0) {
            ph = PHASES.REP_REST;
            dur = dose.repPause;
            pendingCue = 'rep_rest';
          } else {
            rI += 1;
            ph = PHASES.WORK;
            dur = dose.dur;
            pendingCue = 'work';
          }
        } else if (sI < dose.sets) {
          ph = PHASES.SET_REST;
          dur = dose.setRest;
          pendingCue = 'set_rest';
          pendingSpeak = tr('Vila', 'Rest');
          pendingAlert = true;
        } else if (eI < passIds.length - 1) {
          const nextItem = exercises[passIds[eI + 1]];
          const nextName = txName(nextItem);
          if (isCoolDown) {
            eI += 1;
            sI = 1;
            rI = 1;
            ph = PHASES.PREPARE;
            dur = 5;
            pendingCue = 'cooldownChange';
            pendingSpeak = nextName;
            pendingAlert = true;
          } else {
            const restTime = (nextItem && nextItem.id === 'cirkel_vila') ? 30 : dose.exRest;
            ph = PHASES.EX_REST;
            dur = restTime;
            pendingCue = 'ex_rest';
            pendingSpeak = nextName ? tr(`Vila. Nästa övning: ${nextName}`, `Rest. Next exercise: ${nextName}`) : tr('Vila', 'Rest');
            pendingAlert = true;
          }
        } else {
          ph = PHASES.FINISHED;
        }
      } else if (ph === PHASES.REP_REST) {
        rI += 1;
        ph = PHASES.WORK;
        dur = dose.dur;
        pendingCue = 'work';
      } else if (ph === PHASES.SET_REST) {
        sI += 1;
        rI = 1;
        ph = PHASES.WORK;
        dur = dose.dur;
        pendingCue = 'work';
        pendingSpeak = tr(`Set ${sI}. Kör!`, `Set ${sI}. Go!`);
        pendingAlert = true;
      } else if (ph === PHASES.EX_REST) {
        const nextItem = exercises[passIds[eI + 1]];
        if (!nextItem) { ph = PHASES.FINISHED; break; }
        const nextDose = calcDose(nextItem);
        eI += 1;
        sI = 1;
        rI = 1;
        ph = PHASES.WORK;
        dur = nextDose.dur;
        pendingCue = 'work';
        pendingSpeak = `${txName(nextItem)}. ${tr('Kör!', 'Go!')}`;
        pendingAlert = true;
      } else {
        break;
      }
    }
    return { segments, totalSec: t, doneCue: isCoolDown ? 'cooldownDone' : 'done' };
  }

  function buildWorkoutNotifPayload({
    displayEx,
    isExRest,
    passIds,
    exIdx,
    phase,
    timeLeft,
    repIdx,
    effReps,
    displaySetIdx,
    passName,
    hr,
    i18n
  }) {
    if (!displayEx) return null;
    const I18N = i18n !== undefined ? i18n : root.I18N;
    const tr = makeTr(I18N);
    const num = isExRest && passIds[exIdx + 1] ? exIdx + 2 : exIdx + 1;
    const totalSets = displayEx.sets || 1;
    const displayPassName = (I18N && typeof I18N.txPassName === 'function') ? I18N.txPassName(passName) : passName;
    const title = isExRest && passIds[exIdx + 1]
      ? tr(`${displayPassName} · Nästa: ${displayEx.name}`, `${displayPassName} · Next: ${displayEx.name}`)
      : `${displayPassName} · ${displayEx.name}`;
    let line1 = '';
    if (phase === PHASES.PREPARE) line1 = tr(`Gör dig redo · ${timeLeft} s · Set ${displaySetIdx}/${totalSets}`, `Get ready · ${timeLeft} s · Set ${displaySetIdx}/${totalSets}`);
    else if (phase === PHASES.WORK) line1 = tr(`Arbete · Set ${displaySetIdx}/${totalSets} · Rep ${repIdx}/${effReps} · ${timeLeft} s kvar`, `Work · Set ${displaySetIdx}/${totalSets} · Rep ${repIdx}/${effReps} · ${timeLeft} s left`);
    else if (phase === PHASES.REP_REST) line1 = tr(`Kort paus · Set ${displaySetIdx}/${totalSets} · ${timeLeft} s kvar`, `Short pause · Set ${displaySetIdx}/${totalSets} · ${timeLeft} s left`);
    else if (phase === PHASES.SET_REST) line1 = tr(`Setvila · ${timeLeft} s kvar (nästa: Set ${Math.min(totalSets, displaySetIdx + 1)}/${totalSets})`, `Set rest · ${timeLeft} s left (next: Set ${Math.min(totalSets, displaySetIdx + 1)}/${totalSets})`);
    else if (phase === PHASES.EX_REST) line1 = tr(`Övningsvila · ${timeLeft} s kvar`, `Exercise rest · ${timeLeft} s left`);
    const connectedBpm = hr && hr.status === 'connected' && hr.bpm ? hr.bpm : null;
    const line2 = tr(`Övning ${num}/${passIds.length}`, `Exercise ${num}/${passIds.length}`) + (connectedBpm ? ` · ♥ ${connectedBpm} bpm` : '');
    return {
      key: `${phase}|${exIdx}|${displaySetIdx}|${repIdx}|${connectedBpm ? 'hr' : 'nohr'}`,
      title,
      body: line1 ? `${line1}\n${line2}` : line2,
      pulse: (connectedBpm && hr.contact !== false) ? connectedBpm : null
    };
  }

  const api = {
    PHASES,
    buildWorkoutTimeline,
    buildWorkoutNotifPayload,
    getRelativeTime,
    getLastDone,
    getRecommendedPass,
    getDayHistory,
    getDayClasses
  };

  root.WorkoutEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
