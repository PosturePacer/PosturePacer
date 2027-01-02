/*
 * Förberedelse-, ljumske- och stretchspelare samt uppvärmningsväljare före konditionspass.
 * Kräver js/ui-shared.jsx före i index.html.
 */
(function () {
  const { useState, useEffect, useRef, useMemo, useCallback } = React;
  const I18N = window.I18N;
  const {
    COLORS, BTN_PRIMARY, BTN_SECONDARY, BTN_GHOST, ROUTINE_PLAYER_KEY,
    fmt, Icon, FlowHeader, FlowHero, Notice, ChoiceGroup, SourcesDisclosure,
    GearButton, StepperRow, QuickSettingsModal, ExerciseRing, useScreenWakeLock, tr,
    useHrMonitor, HrConnect, HrHeaderButton
  } = window.ChopUI;

  function isRemovedPassId(id, removedPassIds) {
    if (!id || !removedPassIds) return false;
    if (Array.isArray(removedPassIds)) return removedPassIds.includes(id);
    return !!removedPassIds[id];
  }

  function resolvePreCardioWarmup(value, customPasses) {
    const raw = typeof value === 'string' && value ? value : 'none';
    if (raw === 'none') return { kind: 'none', value: 'none', label: tr('Ingen förberedelse', 'No warm-up') };
    if (raw === 'groin') return { kind: 'groin', value: 'groin', label: tr('Ljumske-förberedelse', 'Groin preparation') };
    if (raw.startsWith('custom:')) {
      const id = raw.slice(7);
      const cp = (customPasses || []).find(p => p && p.id === id);
      if (cp) return { kind: 'custom', value: raw, id, pass: cp, label: cp.name };
    }
    return { kind: 'none', value: 'none', label: tr('Ingen förberedelse', 'No warm-up') };
  }

  // Individuell uppvärmning före kondition: ingen, eget (t.ex. enligt fysioterapeut) eller – för
  // befintliga/privata användare – den inbyggda ljumskerutinen. Inga CHOP-/inbyggda pass eller konditionstimers.
  function PreCardioWarmupSelect({ value, onChange, customPasses = [], personalId = null, onCreate = null, onEdit = null }) {
    const resolved = resolvePreCardioWarmup(value, customPasses);
    const isPrivate = !!(window.POTS && window.POTS.isPrivateMode && window.POTS.isPrivateMode());
    const showGroin = isPrivate || resolved.kind === 'groin';
    const personal = (value && String(value).startsWith('custom:'))
      ? customPasses.find(p => p && p.id === String(value).slice(7))
      : null;
    const pickPersonal = () => {
      const target = personal || customPasses.find(p => p && p.id === personalId) || null;
      if (target) onChange && onChange(`custom:${target.id}`);
      else if (onCreate) onCreate();
    };
    const opts = [
      { key: 'none', active: resolved.kind === 'none', label: tr('Ingen', 'None'), onClick: () => onChange && onChange('none') },
      { key: 'mine', active: resolved.kind === 'custom', label: tr('Min uppvärmning', 'My warm-up'), onClick: pickPersonal }
    ];
    if (showGroin) opts.push({ key: 'groin', active: resolved.kind === 'groin', label: tr('Ljumske', 'Groin'), onClick: () => onChange && onChange('groin') });
    const hasSaved = customPasses.some(p => p && p.id === personalId);
    return (
      <div className="space-y-2">
        <div role="radiogroup" aria-label={tr('Uppvärmning före kondition', 'Pre-cardio warm-up')} className="flex gap-1.5">
          {opts.map(o => (
            <button key={o.key} type="button" role="radio" aria-checked={o.active} onClick={o.onClick}
              className={`flex-1 px-3 py-2 rounded-[14px] border text-xs font-semibold transition-all active:scale-[0.98] ${o.active ? 'pt-tint-fjord pt-ink' : 'bg-white/[0.04] border-white/10 text-white/80 hover:bg-white/[0.08]'}`}
            >{o.label}</button>
          ))}
        </div>
        {resolved.kind === 'custom' && personal && (
          <div className="flex items-center justify-between gap-2 text-[11px] text-white/60">
            <span className="truncate">{personal.name} · {tr(`${(personal.exercises || []).length} övningar`, `${(personal.exercises || []).length} exercises`)}</span>
            {onEdit && <button type="button" className="pt-text-fjord font-semibold shrink-0" onClick={() => onEdit(personal)}>{tr('Redigera', 'Edit')}</button>}
          </div>
        )}
        {!hasSaved && !personal && (
          <p className="text-[11px] text-white/50 leading-snug">
            {onCreate
              ? tr('Skapa din egen uppvärmning, t.ex. övningar från din fysioterapeut. Tryck på "Min uppvärmning".', 'Create your own warm-up, e.g. exercises from your physiotherapist. Tap "My warm-up".')
              : tr('Skapa din uppvärmning under Inställningar → Träning.', 'Create your warm-up under Settings → Training.')}
          </p>
        )}
      </div>
    );
  }

  function RoutinePlayer({ sessionId, routine: sourceRoutine, audio, exercises, onDone, onClose, closeLabel, stretching = false, stretchTiming = null, onStretchTiming, notificationsEnabled = true, vibrateAlerts = false }) {
    const hr = useHrMonitor ? useHrMonitor() : { status: 'unsupported' };
    const effectiveCloseLabel = closeLabel || tr('Inte nu', 'Not now');
    const routine = useMemo(() => {
      if (!stretching) return sourceRoutine;
      const compacted = window.ChopStretch.compactTransitions(sourceRoutine);
      return window.ChopStretch.applyTiming ? window.ChopStretch.applyTiming(compacted, stretchTiming) : compacted;
    }, [sourceRoutine, stretching, stretchTiming]);
    const restored = useMemo(() => {
      if (!sessionId) return null;
      try {
        const snapshot = JSON.parse(localStorage.getItem(ROUTINE_PLAYER_KEY + sessionId) || 'null');
        return window.ChopStretch.playerRestore(routine, snapshot, Date.now());
      } catch (e) {
        console.error('Kunde inte återställa ruttimern', e);
        return null;
      }
    }, [routine, sessionId]);
    const [index, setIndex] = useState(restored ? restored.index : -1);
    const [remaining, setRemaining] = useState(restored ? restored.remaining : 0);
    const [running, setRunning] = useState(restored ? restored.running : false);
    const [storageError, setStorageError] = useState('');
    const [showDetails, setShowDetails] = useState(false);
    const [showSettings, setShowSettings] = useState(false);
    const skipped = useRef(restored ? restored.skipped : false);
    const deadline = useRef(restored ? restored.deadlineMs : 0);
    const cancelCue = useRef(null);
    const lastBeepKeyRef = useRef('');
    const stopCue = () => { if (cancelCue.current) cancelCue.current(); cancelCue.current = null; };
    const stageHasCountdown = (idx) => {
      if (stretching) return false;
      const s = routine.stages[idx];
      const next = routine.stages[idx + 1];
      if (!s || !next) return false;
      return (s.kind === 'rest' || s.kind === 'prepare') && next.kind === 'work' && s.seconds >= 4;
    };
    const stage = routine.stages[index];
    const displayStage = stage && I18N ? I18N.txStage(stage) : stage;
    const step = useMemo(() => stage ? window.ChopStretch.playerStep(routine, index) : null, [routine, index]);
    const displayStepName = step && displayStage
      ? (displayStage.name || step.name).replace(/^Get ready: |^Gör dig redo: /, '').split(' · ')[0]
      : (step ? step.name : '');
    const gifUrl = useMemo(() => stage ? window.ChopStretch.stageGif(stage, exercises) : '', [stage, exercises]);
    const overview = [...new Set(routine.stages
      .filter(s => s.kind ? s.kind === 'work' : !s.name.startsWith('Gör dig redo') && s.name !== 'Släpp sträckningen')
      .map(s => (I18N ? I18N.txStage(s).name : s.name).split(' · ')[0]))];
    useScreenWakeLock(running);
    const enter = (next, startedAt = Date.now(), remainingOverride = null) => {
      stopCue();
      lastBeepKeyRef.current = '';
      const isNative = !!(routineNotifRef.current && routineNotifRef.current.isNative && routineNotifRef.current.isNative());
      const lagSec = Math.max(0, (Date.now() - startedAt) / 1000);
      const skipAudio = (isNative && document.hidden) || (isNative && lagSec > 1.5);
      const cue = window.ChopStretch.playerCue(routine, next, stretching);
      if (cue && !skipAudio) cancelCue.current = audio.cue(cue);
      if (next >= routine.stages.length) {
        if (!skipAudio) {
          audio.speak(tr('Passet är klart. Bra jobbat!', 'Workout complete. Great job!'));
        }
        setRunning(false);
        setIndex(next);
        return;
      }
      const s = routine.stages[next];
      deadline.current = startedAt + s.seconds * 1000;
      setIndex(next); setRemaining(remainingOverride == null ? s.seconds : remainingOverride); setRunning(true);
      const nextStep = window.ChopStretch.playerStep(routine, next);
      if (!step || nextStep.start !== step.start) {
        setShowDetails(false);
        if (!skipAudio) {
          const ds = I18N ? I18N.txStage(s) : s;
          const spokenName = (ds.name || nextStep.name).replace(/^Get ready: |^Gör dig redo: /, '').split(' · ')[0];
          audio.speak(s.transition ? tr('Släpp lugnt. Nästa: ', 'Release gently. Next: ') + spokenName : spokenName);
        }
      }
    };
    useEffect(() => {
      if (!running) return;
      const tick = () => {
        const advanced = window.ChopStretch.playerAdvance(routine, index, deadline.current, Date.now());
        setRemaining(advanced.remaining);
        if (advanced.index !== index) {
          enter(advanced.index, advanced.startedAt, advanced.remaining);
          return;
        }
        const remSec = Math.ceil(advanced.remaining);
        if (stageHasCountdown(index) && remSec >= 1 && remSec <= 3) {
          const key = `${index}-${remSec}`;
          if (key !== lastBeepKeyRef.current) {
            lastBeepKeyRef.current = key;
            const nativeBg = !!(routineNotifRef.current && routineNotifRef.current.isNative && routineNotifRef.current.isNative() && document.hidden);
            if (!nativeBg && audio && audio.soundsEnabled !== false && typeof audio.tone === 'function') {
              audio.tone(880, 0.15, 'firm');
            }
          }
        }
      };
      const timer = setInterval(tick, 100);
      const onVis = () => { if (!document.hidden) tick(); };
      document.addEventListener('visibilitychange', onVis);
      return () => {
        clearInterval(timer);
        document.removeEventListener('visibilitychange', onVis);
      };
    }, [running, index]);
    const routineTitle = (I18N && routine && routine.title) ? I18N.txRoutineTitle(routine.title) : ((routine && routine.title) || tr('Stretch', 'Stretch'));
    const [routineNotifOn, setRoutineNotifOn] = useState(false);
    const routineNotifRef = useRef(null);
    const routineNotifMountedRef = useRef(true);
    const prevRoutineIdxRef = useRef(-1);
    if (!routineNotifRef.current && window.CardioNotifications) {
      routineNotifRef.current = window.CardioNotifications.create(window, () => {
        if (routineNotifMountedRef.current) setRoutineNotifOn(false);
      }, { tag: 'pots-routine-status' });
    }
    const ensureRoutineNotif = useCallback(async () => {
      if (!notificationsEnabled || !routineNotifRef.current || !routineNotifRef.current.supported()) return false;
      const canAsk = (routineNotifRef.current.isNative && routineNotifRef.current.isNative()) ||
        (typeof Notification !== 'undefined' && Notification.permission !== 'denied');
      if (!canAsk) return false;
      try {
        await routineNotifRef.current.enable();
        if (routineNotifMountedRef.current) { setRoutineNotifOn(true); return true; }
        await routineNotifRef.current.disable();
        return false;
      } catch (e) {
        if (routineNotifMountedRef.current) setRoutineNotifOn(false);
        return false;
      }
    }, [notificationsEnabled]);
    useEffect(() => {
      routineNotifMountedRef.current = true;
      return () => {
        routineNotifMountedRef.current = false;
        if (routineNotifRef.current) routineNotifRef.current.disable();
      };
    }, []);
    useEffect(() => {
      if (!notificationsEnabled) {
        if (routineNotifOn) setRoutineNotifOn(false);
        if (routineNotifRef.current) routineNotifRef.current.disable();
        return;
      }
      if (running && !routineNotifOn && index >= 0 && index < routine.stages.length) {
        ensureRoutineNotif();
      }
    }, [notificationsEnabled, running, routineNotifOn, index, routine.stages.length, ensureRoutineNotif]);
    // Synka stretch-/förberedelserutin till Android Foreground Service & webbnotiser.
    useEffect(() => {
      if (!routineNotifRef.current || !routineNotifOn) return;
      if (!notificationsEnabled) {
        routineNotifRef.current.disable();
        return;
      }
      if (!running || index < 0 || index >= routine.stages.length) {
        prevRoutineIdxRef.current = -1;
        if (index >= routine.stages.length && document.hidden) {
          routineNotifRef.current.completed(routineTitle, () => audio && audio.soundsEnabled === false, () => document.hidden, { vibrate: !!vibrateAlerts });
        } else {
          routineNotifRef.current.hide();
        }
        return;
      }
      const nowMs = Date.now();
      const firstRem = Math.max(0.2, (deadline.current - nowMs) / 1000);
      let acc = 0;
      const segs = [];
      let prevStepStart = window.ChopStretch.playerStep(routine, index).start;
      for (let i = index; i < routine.stages.length; i++) {
        const s = routine.stages[i];
        const ds = I18N ? I18N.txStage(s) : s;
        const sec = i === index ? firstRem : s.seconds;
        const curStep = window.ChopStretch.playerStep(routine, i);
        const stepChanged = i > index && curStep.start !== prevStepStart;
        prevStepStart = curStep.start;
        const spokenName = (ds.name || curStep.name).replace(/^Get ready: |^Gör dig redo: /, '').split(' · ')[0];
        const rawCue = i > index ? window.ChopStretch.playerCue(routine, i, stretching) : '';
        const nativeCue = rawCue === 'rest' ? 'rep_rest' : (rawCue || '');
        segs.push({
          start: acc,
          seconds: sec,
          phase: ds.name || s.name || tr('Rutin', 'Routine'),
          target: `${tr('Steg', 'Step')} ${curStep.exerciseIndex + 1}/${curStep.exerciseCount}`,
          badge: s.kind === 'work' ? tr('HÅLL', 'HOLD') : tr('BYT', 'SWITCH'),
          cue: nativeCue,
          speak: stepChanged ? (s.transition ? tr('Släpp lugnt. Nästa: ', 'Release gently. Next: ') + spokenName : spokenName) : '',
          alert: false,
          brakeAt: -1,
          countdown: stageHasCountdown(i),
          low: null,
          high: null
        });
        acc += sec;
      }
      routineNotifRef.current.syncPlan({
        running: true,
        mode: 'workout',
        activity: routineTitle,
        lang: I18N ? I18N.locale() : 'sv-SE',
        offset: 0,
        resumedAt: nowMs,
        totalSec: acc,
        muted: audio && audio.soundsEnabled === false,
        voiceMuted: !!(audio && audio.voiceEnabled === false),
        hrAlerts: false,
        vibrateAlerts: !!vibrateAlerts,
        volume: (audio && typeof audio.volume === 'number') ? audio.volume : 0.85,
        brakeVolume: 0,
        doneCue: stretching ? 'cooldownDone' : 'done',
        segments: segs
      });
    }, [routineNotifOn, notificationsEnabled, running, index, routine, stretching, routineTitle, vibrateAlerts, audio]);
    useEffect(() => {
      if (!routineNotifRef.current || !routineNotifOn || !notificationsEnabled) return;
      if (!running || index < 0 || index >= routine.stages.length || !stage) return;
      const curStep = step || window.ChopStretch.playerStep(routine, index);
      const name = (displayStage && displayStage.name) || stage.name || routineTitle;
      const payload = {
        key: String(index),
        title: `${routineTitle} · ${name}`,
        body: `${Math.ceil(remaining)} s ${tr('kvar', 'left')}\n${tr('Steg', 'Step')} ${curStep.exerciseIndex + 1}/${curStep.exerciseCount}`
      };
      const changed = prevRoutineIdxRef.current !== -1 && prevRoutineIdxRef.current !== index;
      prevRoutineIdxRef.current = index;
      if (changed && document.hidden) {
        routineNotifRef.current.alertCustom({ ...payload, vibrate: !!vibrateAlerts }, () => audio && audio.soundsEnabled === false, () => document.hidden);
      } else {
        routineNotifRef.current.updateCustom(payload);
      }
    }, [routineNotifOn, notificationsEnabled, running, index, remaining, stage, displayStage, step, routine, routineTitle, vibrateAlerts]);
    useEffect(() => {
      if (!routineNotifOn || index < routine.stages.length || !routineNotifRef.current) return;
      const onVis = () => { if (!document.hidden && routineNotifRef.current) routineNotifRef.current.hide(); };
      document.addEventListener('visibilitychange', onVis);
      return () => document.removeEventListener('visibilitychange', onVis);
    }, [routineNotifOn, index, routine.stages.length]);
    useEffect(() => {
      if (!sessionId || index === -1) return;
      try {
        localStorage.setItem(ROUTINE_PLAYER_KEY + sessionId, JSON.stringify({
          version: 1, stageCount: routine.stages.length, index, deadlineMs: deadline.current,
          remaining, running, skipped: skipped.current
        }));
        setStorageError('');
      } catch (e) {
        console.error('Kunde inte spara ruttimern', e);
        setStorageError(tr('Rutinen kan inte återupptas efter att vyn lämnas.', 'The routine cannot be resumed after leaving this view.'));
      }
    }, [sessionId, routine, index, running]);
    useEffect(() => () => {
      stopCue();
      if (window.speechSynthesis) window.speechSynthesis.cancel();
      if (routineNotifRef.current) routineNotifRef.current.disable();
    }, []);
    const close = () => {
      stopCue();
      if (window.speechSynthesis) window.speechSynthesis.cancel();
      if (routineNotifRef.current) routineNotifRef.current.disable();
      setRunning(false); onClose();
    };
    const finish = () => {
      if (sessionId) {
        try { localStorage.removeItem(ROUTINE_PLAYER_KEY + sessionId); }
        catch (e) { console.error('Kunde inte rensa ruttimern', e); }
      }
      onDone(skipped.current ? 'partial' : 'done');
    };
    const done = index >= routine.stages.length && index !== -1;
    const isRoutineActive = index !== -1 && !done;
    const prevMoveTarget = isRoutineActive ? window.ChopStretch.playerMove(routine, index, -1) : null;
    useEffect(() => {
      if (!isRoutineActive) return;
      const onKey = (e) => {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        const t = e.target;
        const tag = t && t.tagName ? t.tagName.toUpperCase() : '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (document.querySelector('[role="dialog"]')) return;
        if (e.key === ' ') {
          if (tag === 'BUTTON' || tag === 'A' || (t && t.getAttribute && t.getAttribute('role') === 'button')) return;
          e.preventDefault();
          audio.unlock();
          if (running) { stopCue(); setRemaining(Math.max(0, (deadline.current - Date.now()) / 1000)); setRunning(false); }
          else { deadline.current = Date.now() + remaining * 1000; setRunning(true); }
        } else if (e.key === 'ArrowLeft') {
          if (prevMoveTarget != null) { e.preventDefault(); enter(prevMoveTarget); }
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          skipped.current = skipped.current || index < step.end;
          enter(step.end);
        }
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    });
    const timingDefs = window.ChopStretch.TIMING_DEFAULTS || { holdSec: 20, transitionSec: 10 };
    const timingBounds = window.ChopStretch.TIMING_BOUNDS || {
      holdSec: { min: 10, max: 60, step: 5 },
      transitionSec: { min: 5, max: 30, step: 5 }
    };
    const holdSec = stretchTiming && stretchTiming.holdSec != null ? stretchTiming.holdSec : timingDefs.holdSec;
    const transitionSec = stretchTiming && stretchTiming.transitionSec != null ? stretchTiming.transitionSec : timingDefs.transitionSec;
    const updateStretchTiming = (patch) => {
      if (!onStretchTiming) return;
      onStretchTiming({ holdSec, transitionSec, ...patch });
    };
    const stretchSettingsModal = stretching && onStretchTiming ? (
      <QuickSettingsModal open={showSettings} title={tr('Stretchinställningar', 'Stretch settings')} onClose={() => setShowSettings(false)} onReset={() => onStretchTiming(null)}>
        <StepperRow
          label={tr('Tid per stretch', 'Time per stretch')}
          hint={tr(`Hålltid (${timingBounds.holdSec.min}–${timingBounds.holdSec.max} s)`, `Hold time (${timingBounds.holdSec.min}–${timingBounds.holdSec.max} s)`)}
          value={holdSec}
          unit="s"
          min={timingBounds.holdSec.min}
          max={timingBounds.holdSec.max}
          step={timingBounds.holdSec.step}
          onChange={v => updateStretchTiming({ holdSec: v })}
        />
        <StepperRow
          label={tr('Tid att byta stretch', 'Transition time')}
          hint={tr(`Ställningsbyte (${timingBounds.transitionSec.min}–${timingBounds.transitionSec.max} s)`, `Position change (${timingBounds.transitionSec.min}–${timingBounds.transitionSec.max} s)`)}
          value={transitionSec}
          unit="s"
          min={timingBounds.transitionSec.min}
          max={timingBounds.transitionSec.max}
          step={timingBounds.transitionSec.step}
          onChange={v => updateStretchTiming({ transitionSec: v })}
        />
        <p className="text-[11px] text-white/55 leading-relaxed">
          {tr(
            'Öka bytestiden om du behöver mer tid för att lugnt byta position eller sida. Ändringar gäller direkt för kommande steg.',
            'Increase transition time if you need more time to calmly change position or side. Changes apply immediately to upcoming steps.'
          )}
        </p>
      </QuickSettingsModal>
    ) : null;

    if (index !== -1 && !done) {
      const showMedia = stage.name !== 'Avsluta lugnt';
      const stepLabel = I18N ? I18N.txStepLabel(step.label) : step.label;
      const liveAnnouncement = !running
        ? tr('Pausad', 'Paused')
        : `${stage.transition ? tr('Nästa', 'Next') + ': ' : ''}${displayStepName}. ${stepLabel}`;
      return (
        <div className="h-full flex flex-col p-4 sm:p-6 overflow-hidden relative text-left w-full mx-auto">
          <div className="sr-only" aria-live="polite" aria-atomic="true">{liveAnnouncement}</div>
          {stretchSettingsModal}
          <header className="relative flex justify-between items-center mb-3 sm:mb-4 shrink-0">
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={close} className="text-[9px] sm:text-[10px] uppercase font-black text-white/65 hover:text-white transition-colors p-2 -ml-2">
                {stretching ? tr('Tillbaka', 'Back') : tr('Hoppa över', 'Skip')}
              </button>
              {HrHeaderButton && <HrHeaderButton compact />}
            </div>
            <div className="pointer-events-none absolute left-1/2 -translate-x-1/2 text-center font-mono text-[10px] sm:text-[11px] text-white/60 tracking-widest">
              {step.exerciseIndex + 1} / {step.exerciseCount}
            </div>
            <div className="flex items-center justify-end gap-2">
              <span className="text-[9px] sm:text-[10px] uppercase font-bold text-white/55 tracking-wider truncate max-w-[110px] text-right">
                {stretching ? tr('Stretch', 'Stretch') : tr('Förberedelse', 'Preparation')}
              </span>
              {stretching && onStretchTiming && <GearButton onClick={() => setShowSettings(true)} label={tr('Stretchinställningar', 'Stretch settings')} />}
            </div>
          </header>
          {storageError && <p role="alert" className="text-xs text-rose-300 mb-2 shrink-0 text-center">{storageError}</p>}

          <div className="flex-1 flex flex-col items-center justify-between pb-2 overflow-y-auto scrollbar-hide text-center w-full">
            <div className="w-full flex flex-col items-center shrink-0">
              {showMedia && (
                <div className={`glass-media w-full max-w-[420px] aspect-[21/9] bg-white/5 rounded-[20px] min-[400px]:rounded-[24px] overflow-hidden mb-3 sm:mb-4 flex items-center justify-center transition-all ${step.phase !== 'work' || !running ? 'opacity-55 grayscale-[45%]' : ''}`}>
                  {gifUrl
                    ? <img src={gifUrl} alt={displayStepName} className="w-full h-full object-cover" onError={(e) => { e.target.onerror = null; e.target.src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 600 400'%3E%3Crect width='600' height='400' fill='%231e293b'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%2364748b' font-family='sans-serif' font-size='22'%3EMedia unavailable%3C/text%3E%3C/svg%3E"; }} />
                    : <div className="text-[9px] sm:text-[10px] font-bold tracking-widest uppercase text-white/45">{tr('Bildfält', 'Media')}</div>}
                </div>
              )}
              <h2 className={`text-[15px] min-[400px]:text-[17px] sm:text-xl font-bold uppercase tracking-wide leading-snug [text-wrap:balance] mb-1 sm:mb-1.5 ${stage.transition ? 'text-sky-300' : 'text-white/95'}`}>
                {stage.transition ? `${tr('NÄSTA', 'NEXT')}: ${displayStepName}` : displayStepName}
              </h2>
              <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[10px] sm:text-[11px] uppercase tracking-[0.14em] mb-1">
                {step.repetition && <>
                  <span className="font-black text-sky-300">{step.repetition}</span>
                  <span className="text-white/35" aria-hidden="true">·</span>
                </>}
                {displayStage.posture && <>
                  <span className="font-semibold text-white/60">{displayStage.posture}</span>
                  <span className="text-white/35" aria-hidden="true">·</span>
                </>}
                <span className={`font-semibold ${stretching ? 'text-emerald-300/85' : 'text-violet-300/85'}`}>{stretching ? tr('Stretch', 'Stretch') : (routine.title && routine.title.startsWith('Ljumske') ? tr('Ljumske', 'Groin') : tr('Uppvärmning', 'Warm-up'))}</span>
              </div>
            </div>

            <div className="flex flex-col items-center justify-center shrink-0 my-2 sm:my-6 flex-1 w-full">
              <ExerciseRing
                role="button" tabIndex={0} aria-label={tr('Hoppa över steg', 'Skip step')}
                onClick={() => { skipped.current = true; enter(index + 1); }}
                onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); skipped.current = true; enter(index + 1); } }}
                tone={!running ? 'paused' : step.phase !== 'work' ? 'rest' : step.label === 'DRA IN' ? 'brake' : 'push'}
                label={!running ? tr('PAUSAD', 'PAUSED') : stepLabel} value={Math.ceil(remaining)}
                footer={<span className="text-[min(3vw,0.8rem)] font-bold text-white/65 uppercase tracking-widest">{step.repetition || (step.phase === 'work' ? tr('Håll ut', 'Hold steady') : step.phase === 'prepare' ? tr('Starta direkt', 'Start now') : stage.name === 'Avsluta lugnt' ? tr('Avsluta', 'Finish') : tr('Hoppa över vila', 'Skip rest'))}</span>}
              />
            </div>

            <div className="w-full shrink-0 mt-auto">
              <div className="flex gap-2 min-[400px]:gap-3 mb-3 sm:mb-4">
                <button
                  type="button"
                  aria-label={tr('Föregående övning', 'Previous exercise')}
                  disabled={prevMoveTarget == null}
                  className="glass-btn p-3 min-[400px]:p-4 sm:p-5 rounded-[16px] sm:rounded-[20px] flex-1 text-white/75 hover:text-white hover:bg-white/10 transition-all active:scale-95 text-center text-lg font-bold disabled:opacity-20"
                  onClick={() => {
                    if (prevMoveTarget != null) enter(prevMoveTarget);
                  }}
                >{"<"}</button>
                <button
                  type="button"
                  className={`p-3 min-[400px]:p-4 sm:p-5 rounded-[16px] sm:rounded-[20px] flex-[2] text-[10px] min-[400px]:text-[11px] sm:text-[12px] font-black uppercase tracking-widest transition-all active:scale-95 text-center ${!running ? 'glass-primary text-white' : 'glass-btn text-white/80 hover:bg-white/10 hover:text-white'}`}
                  onClick={() => {
                    audio.unlock();
                    if (running) { stopCue(); setRemaining(Math.max(0, (deadline.current - Date.now()) / 1000)); setRunning(false); }
                    else { deadline.current = Date.now() + remaining * 1000; setRunning(true); }
                  }}
                >{running ? tr('II Pausa', 'II Pause') : tr('▶ Fortsätt', '▶ Resume')}</button>
                <button
                  type="button"
                  aria-label={tr('Nästa övning', 'Next exercise')}
                  className="glass-btn p-3 min-[400px]:p-4 sm:p-5 rounded-[16px] sm:rounded-[20px] flex-1 text-white/75 hover:text-white hover:bg-white/10 transition-all active:scale-95 text-center text-lg font-bold"
                  onClick={() => {
                    skipped.current = skipped.current || index < step.end;
                    enter(step.end);
                  }}
                >{">"}</button>
              </div>

              <div
                role="button"
                tabIndex={0}
                aria-expanded={showDetails}
                aria-label={tr('Visa eller dölj instruktionsdetaljer', 'Show or hide instruction details')}
                className={`glass-card relative px-4 pt-3.5 sm:px-6 sm:pt-4 rounded-[22px] sm:rounded-[26px] text-left cursor-pointer hover:bg-white/10 active:scale-[0.98] transition-colors ${showDetails ? 'pb-3 sm:pb-4' : 'h-[96px] sm:h-[110px] pb-5 sm:pb-6'}`}
                onClick={() => setShowDetails(v => !v)}
                onKeyDown={e => {
                  if (e.target && e.target.closest && e.target.closest('a')) return;
                  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setShowDetails(v => !v); }
                }}
              >
                <p className={`text-[13px] min-[400px]:text-[14px] sm:text-base text-white/85 leading-[1.45] font-medium ${showDetails ? '' : 'line-clamp-3'}`}>{displayStage.instruction}</p>
                {showDetails && (
                  <div className="mt-2.5 sm:mt-3 pt-2.5 sm:pt-3 border-t border-white/10 text-[11px] sm:text-[13px] space-y-2 leading-relaxed">
                    <p className="text-amber-200">{tr('Avbryt vid smärta eller yrsel. Andas normalt och undvik ytterlägen.', 'Stop if you feel pain or dizziness. Breathe normally and avoid end-range.')}</p>
                    {stage.source && <p className="text-white/55">{tr('Underlag', 'Source')}: {stage.source}</p>}
                    {stretching && (
                      <div className="text-white/60 space-y-1 pt-1" onClick={e => e.stopPropagation()}>
                        <p>{tr('Urval och stödda anpassningar är appens förslag, inte ett kliniskt validerat stretchprogram.', 'Selection and supported adaptations are app suggestions, not a clinically validated stretch program.')}</p>
                        <a className="underline block" href="https://www.nhs.uk/live-well/exercise/how-to-stretch-after-exercising/" target="_blank" rel="noopener noreferrer">{tr('NHS: stretch', 'NHS: stretching')}</a>
                        <a className="underline block" href="https://www.potsuk.org/managingpots/pots-and-exercise/" target="_blank" rel="noopener noreferrer">{tr('PoTS UK: träning och återhämtning', 'PoTS UK: exercise & recovery')}</a>
                      </div>
                    )}
                  </div>
                )}
                <div className={`flex justify-center w-full pointer-events-none ${showDetails ? 'mt-2' : 'absolute bottom-1.5 left-0 right-0'}`}>
                  <svg aria-hidden="true" className={`w-4 h-4 text-white/55 transition-transform duration-300 ${showDetails ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M19 9l-7 7-7-7" />
                  </svg>
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    }

    const typeLabel = stretching ? tr('Stretch', 'Stretch') : tr('Förberedelse', 'Preparation');
    const totalSeconds = window.ChopStretch.seconds(routine);
    const routineEquipment = (window.POTS && window.POTS.collectPassEquipment && routine && Array.isArray(routine.stages))
      ? window.POTS.collectPassEquipment(routine.stages.map(s => s && s.exerciseId).filter(Boolean), exercises)
      : [];
    const safety = <div className="space-y-2">
      <Notice>
        {stretching
          ? tr('Avbryt vid smärta eller yrsel, andas normalt och res dig långsamt. Valfri rörlighet – ersätter inte nedvarvningen.', 'Stop if you feel pain or dizziness, breathe normally and stand up slowly. Optional mobility – does not replace cool-down.')
          : tr('Avbryt vid smärta eller yrsel, andas normalt och res dig långsamt. Dosen kan anpassas i Inställningar.', 'Stop if you feel pain or dizziness, breathe normally and stand up slowly. The dose can be adjusted in Settings.')}
      </Notice>
      {!!(routine.excluded && routine.excluded.length) && <Notice role="status">{tr('Bortvalt av positionsfilter', 'Excluded by position filter')}: {routine.excluded.join(', ')}.</Notice>}
    </div>;
    return (
      <div className="h-full flex flex-col p-4 sm:p-6 overflow-hidden text-left w-full mx-auto">
        {stretchSettingsModal}
        <FlowHeader
          onBack={index === -1 ? close : null}
          backLabel={tr('Tillbaka', 'Back')}
          center={index === -1 ? tr(`${overview.length} övningar`, `${overview.length} exercises`) : tr('Klart', 'Done')}
          right={
            <div className="flex items-center justify-end gap-1.5">
              {HrHeaderButton && <HrHeaderButton compact />}
              {stretching && onStretchTiming && index === -1
                ? <GearButton onClick={() => setShowSettings(true)} label={tr('Stretchinställningar', 'Stretch settings')} />
                : (!HrHeaderButton || hr.status === 'unsupported') ? typeLabel : null}
            </div>
          }
        />
        {storageError && <p role="alert" className="text-xs text-rose-300 mb-2 shrink-0 text-center">{storageError}</p>}
        <div className={`flex-1 overflow-y-auto scrollbar-hide pb-3 ${index === -1 ? 'space-y-4' : 'flex flex-col items-center justify-center space-y-4'}`}>
          {index === -1 ? <>
            <FlowHero icon={stretching ? 'wind' : 'bolt'} tone={stretching ? 'emerald' : 'violet'} kicker={stretching ? tr('Efter passet', 'After workout') : null} title={I18N ? I18N.txRoutineTitle(routine.title) : routine.title} />
            {HrConnect && hr.status !== 'unsupported' && (
              <HrConnect hr={hr} />
            )}
            {routineEquipment.length > 0 && (
              <section className="glass-card rounded-[20px] px-4 py-3">
                <div className="text-[10px] font-bold uppercase tracking-widest text-white/45 mb-2">{tr('Redskap för passet', 'Equipment needed')}</div>
                <div className="flex flex-wrap gap-1.5">
                  {routineEquipment.map(eq => (
                    <span
                      key={eq.name}
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                        eq.color === 'blue'
                          ? 'pt-tint-fjord'
                          : 'pt-tint-sage'
                      }`}
                    >
                      {I18N ? I18N.txEquipment(eq.name) : eq.name}
                    </span>
                  ))}
                </div>
              </section>
            )}
            {!routine.stages.length
              ? <Notice tone="muted">{tr('Inga relevanta övningar kan visas med valda positioner.', 'No relevant exercises can be shown with the selected positions.')}</Notice>
              : <section className="glass-card rounded-[22px] p-2.5">
                <div className="flex justify-between items-center px-2 pt-1 pb-2">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-white/45">{tr('Övningar', 'Exercises')}</span>
                  <span className="flex items-center gap-1 text-[10px] font-mono pt-tint-fjord rounded-md px-2 py-0.5"><Icon name="clock" className="w-3 h-3" />≈ {fmt(totalSeconds)}</span>
                </div>
                <ol>
                  {overview.map((name, i) => (
                    <li key={name} className="flex items-center gap-3 px-2.5 py-2 rounded-[14px] odd:bg-white/[0.03]">
                      <span className="w-6 h-6 rounded-full bg-white/5 text-[10px] font-mono text-white/45 flex items-center justify-center shrink-0">{i + 1}</span>
                      <span className="text-[13px] text-white/85 font-medium">{name}</span>
                    </li>
                  ))}
                </ol>
              </section>}
            {safety}
          </> : <>
            <FlowHero icon="check" tone="emerald" light
              title={skipped.current ? tr('Rutinen avslutad', 'Routine finished') : tr('Bra jobbat!', 'Great job!')}
              subtitle={skipped.current ? tr('Med överhoppade steg.', 'With skipped steps.') : stretching ? tr('Stretchen är genomförd.', 'Stretching complete.') : tr('Förberedelsen är klar – redo för cykling.', 'Preparation complete – ready for cardio.')} />
            {skipped.current && stretching && <p className="text-[12px] text-white/50 text-center max-w-xs mx-auto">{tr('Behåll som väntande om du vill återkomma, eller avsluta rutinen uttryckligen.', 'Keep as pending if you want to return, or finish the routine explicitly.')}</p>}
          </>}
          {stretching && index === -1 && <SourcesDisclosure />}
        </div>
        <div className="shrink-0 pt-2">
          {index === -1
            ? (!!routine.stages.length && <button className={BTN_PRIMARY} onClick={() => { audio.unlock(); enter(0); }}>▶ {stretching ? tr('Starta stretch', 'Start stretch') : tr('Starta förberedelse', 'Start preparation')}</button>)
            : <div className="flex gap-2 min-[400px]:gap-3">
              <button aria-label={tr('Bakåt', 'Back')} className="glass-btn p-3 min-[400px]:p-4 sm:p-5 rounded-[16px] sm:rounded-[20px] flex-1 text-white/60 hover:text-white hover:bg-white/10 transition-all active:scale-95 text-center text-lg font-bold" onClick={() => enter(window.ChopStretch.playerStep(routine, routine.stages.length - 1).start)}>{"<"}</button>
              <button className={`${BTN_PRIMARY} flex-[3]`} onClick={finish}>{stretching ? tr('Avsluta rutinen', 'Finish routine') : tr('Fortsätt till cykling', 'Continue to cardio')}</button>
            </div>}
          {(index === -1 || stretching) && (
            <button className={BTN_GHOST} onClick={close}>{index === -1 ? effectiveCloseLabel : tr('Till startsidan – behåll som väntande', 'Back to home – keep as pending')}</button>
          )}
        </div>
      </div>
    );
  }

  function GroinSettings({ value, onSave }) {
    const [draft, setDraft] = useState(() => Object.assign({}, window.GroinPrep.defaults, value));
    const [message, setMessage] = useState('');
    return <section className="glass-card p-5 sm:p-6 rounded-[22px] sm:rounded-[24px] space-y-3.5">
      <h2 className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-white/55">{tr('Ljumske-förberedelse', 'Groin preparation')}</h2>
      <p className="text-[11px] text-white/50 leading-relaxed">{tr('Konfigurerbar förberedelse med fast dos (skalas inte av träningsnivån). Sidoglidning samt ankelpress med raka knän och block mellan anklarna.', 'Configurable preparation with a fixed dose (not scaled by training level). Side slides plus straight-knee ankle presses with a block between the ankles.')}</p>
      <div className="space-y-1.5">
        <div className="text-[11px] text-white/65">{tr('Glidben', 'Sliding leg')}</div>
        <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label={tr('Glidben', 'Sliding leg')}>
          {[
            { value: 'both', label: tr('Båda', 'Both') },
            { value: 'left', label: tr('Vänster', 'Left') },
            { value: 'right', label: tr('Höger', 'Right') }
          ].map(opt => {
            const active = draft.sides === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setDraft({ ...draft, sides: opt.value })}
                className={`py-2 rounded-[12px] text-xs font-semibold border transition-all active:scale-[0.98] ${
                  active
                    ? 'pt-tint-fjord'
                    : 'bg-white/[0.04] border-white/10 text-white/65 hover:bg-white/[0.08]'
                }`}
              >{opt.label}</button>
            );
          })}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">{Object.entries(window.GroinPrep.labels).map(([key, label]) => <label className="text-[11px] text-white/65" key={key}>{I18N ? I18N.txGroinLabel(key, label) : label}<input className="glass-input w-full text-white text-xs font-semibold tabular-nums rounded-[12px] px-3 py-2 mt-1 outline-none focus:border-sky-400/50 transition-colors" type="number" step={key.endsWith('Reps') ? '1' : 'any'} value={draft[key]} onChange={e => setDraft({ ...draft, [key]: e.target.value })} /></label>)}</div>
      <button className="glass-primary w-full py-3 rounded-[14px] text-white text-[11px] font-black uppercase tracking-widest active:scale-[0.98] transition-all" onClick={() => {
        try {
          const parsed = { ...draft };
          Object.keys(window.GroinPrep.labels).forEach(key => { parsed[key] = draft[key] === '' ? NaN : Number(draft[key]); });
          const valid = window.GroinPrep.validate(parsed);
          if (onSave(valid)) { setDraft(valid); setMessage(tr('Dosen sparad. Gäller nästa start.', 'Dose saved. Applies on next start.')); }
          else setMessage(tr('Kunde inte spara dosen.', 'Could not save dose.'));
        } catch (e) { setMessage(e.message); }
      }}>{tr('Spara dos', 'Save dose')}</button>
      {message && <p role="status" className="text-xs text-amber-200">{message}</p>}
    </section>;
  }

  function PostCardioStretchPrompt({ onChoose, onStartBreathing }) {
    return (
      <div className="h-full flex flex-col p-4 sm:p-6 overflow-hidden text-left w-full mx-auto">
        <FlowHeader
          center={tr('Efter passet', 'After workout')}
          right={tr('Valfritt', 'Optional')}
        />
        <div className="flex-1 overflow-y-auto scrollbar-hide pb-4 space-y-4">
          <FlowHero
            icon="wind"
            tone="sky"
            kicker={tr('Första gången', 'First time')}
            title={tr('Vill du ha anpassad stretch efter dina pass?', 'Want tailored stretching after your workouts?')}
            subtitle={tr('Välj det som passar dig bäst. Båda alternativen är lika bra – du kan alltid ändra dig senare under Inställningar → Rutiner & positioner.', 'Pick what suits you best. Both choices are equally good — you can change this anytime under Settings → Routines & postures.')}
          />

          <section className="glass-card rounded-[22px] p-4 sm:p-5 space-y-3">
            <div className="text-[10px] font-bold uppercase tracking-widest pt-eyebrow-cardio">
              {tr('Vad säger forskningen?', 'What does the research say?')}
            </div>
            <ul className="space-y-2.5 text-[12px] sm:text-[13px] text-white/75 leading-relaxed">
              <li className="flex gap-2.5">
                <span className="pt-text-sage shrink-0 mt-0.5">•</span>
                <span>
                  <strong className="text-white/95">{tr('Rörlighet & skön känsla:', 'Flexibility & comfort:')}</strong>{' '}
                  {tr('Lugn stretch kan minska upplevd stelhet i arbetade muskler och förbättra rörligheten över tid.', 'Gentle stretching can ease perceived stiffness in worked muscles and improve flexibility over time.')}
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="pt-text-fjord shrink-0 mt-0.5">•</span>
                <span>
                  <strong className="text-white/95">{tr('Träningsvärk & skador:', 'Soreness & injury:')}</strong>{' '}
                  {tr('Forskning visar att stretch efter passet inte förebygger träningsvärk eller skador i någon nämnvärd grad. Att varva ner lugnt är det som betyder mest för återhämtningen.', 'Research shows post-workout stretching does not meaningfully prevent muscle soreness or injury. Cooling down calmly matters most for recovery.')}
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="pt-text-lavender shrink-0 mt-0.5">•</span>
                <span>
                  <strong className="text-white/95">{tr('I programmen:', 'In the programs:')}</strong>{' '}
                  {tr('Inget av programmen kräver stretch efter kondition eller styrka. Vill du stretcha är liggande eller sittande stretch skonsamt, men att hoppa över och vila direkt är helt okej.', 'None of the programs require stretching after cardio or strength. If you like stretching, lying or seated stretches are gentle — skipping it and resting is completely fine.')}
                </span>
              </li>
            </ul>
          </section>

          <p className="text-[11px] text-white/45 text-center px-2">
            {tr('Inställningen sparas och kan ändras när som helst under Inställningar → Rutiner & positioner.', 'Your choice is saved and can be changed anytime under Settings → Routines & postures.')}
          </p>
        </div>

        <div className="shrink-0 pt-2 grid grid-cols-1 gap-2.5">
          <button
            type="button"
            onClick={() => onChoose(true)}
            className="w-full py-3.5 px-4 rounded-[18px] pt-tint-sage hover:opacity-95 active:scale-[0.98] transition-all text-left flex items-center justify-between gap-3"
          >
            <div>
              <div className="text-xs font-black uppercase tracking-wider pt-ink">{tr('Ja, visa anpassad stretch', 'Yes, show tailored stretch')}</div>
              <div className="text-[11px] pt-text-sage opacity-80 mt-0.5">{tr('Starta dagens stretch nu och erbjud efter avslutade pass', 'Start today’s stretch now and offer after completed workouts')}</div>
            </div>
            <span className="text-base pt-text-sage shrink-0">→</span>
          </button>

          {onStartBreathing && (
            <button
              type="button"
              onClick={onStartBreathing}
              className="w-full py-3 px-4 rounded-[18px] pt-tint-fjord hover:opacity-95 active:scale-[0.98] transition-all text-left flex items-center justify-between gap-3"
            >
              <div>
                <div className="text-xs font-black uppercase tracking-wider pt-ink">{tr('5 min nedvarvningsandning', '5 min recovery breathing')}</div>
                <div className="text-[11px] pt-text-fjord opacity-80 mt-0.5">{tr('Liggande näsandning i ditt resonanstempo för lugn nedvarvning', 'Supine nasal breathing at your resonance pace to help HR recover')}</div>
              </div>
              <span className="text-base pt-text-fjord shrink-0">→</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onChoose(false)}
            className="w-full py-3.5 px-4 rounded-[18px] bg-white/[0.06] border border-white/15 text-white/90 hover:bg-white/[0.1] active:scale-[0.98] transition-all text-left flex items-center justify-between gap-3"
          >
            <div>
              <div className="text-xs font-black uppercase tracking-wider">{tr('Nej, hoppa över stretch', 'No, skip stretching')}</div>
              <div className="text-[11px] text-white/55 mt-0.5">{tr('Gå direkt till startsidan efter avslutade pass', 'Go straight to home after completed workouts')}</div>
            </div>
            <span className="text-base text-white/50 shrink-0">→</span>
          </button>
        </div>
      </div>
    );
  }

  window.ChopUI = Object.assign(window.ChopUI || {}, {
    isRemovedPassId, resolvePreCardioWarmup, PreCardioWarmupSelect,
    RoutinePlayer, GroinSettings, PostCardioStretchPrompt
  });
})();
