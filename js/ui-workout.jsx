/*
 * Workout engine hook, pass card, and active strength workout view.
 * Requires js/workout-engine.js, js/workout-audio.js, js/ui-shared.jsx, js/ui-hr.jsx, js/ui-adapt.jsx before in index.html.
 */
(function () {
  const { useState, useEffect, useRef, useCallback, useMemo } = React;
  const POTS = window.POTS;
  const I18N = window.I18N;
  const { PHASES, buildWorkoutTimeline, buildWorkoutNotifPayload } = window.WorkoutEngine;
  const { playTone, playExerciseCue, speakText, unlockAudio } = window.WorkoutAudio;
  const {
    tr, useScreenWakeLock, useHrMonitor,
    ExerciseRing, HrHeaderButton, HrSummary, HrConnect,
    AdaptSymptomPicker, QuickSettingsModal, LoadLogModal, StepperRow, GearButton
  } = window.ChopUI;

        // --- CUSTOM HOOK: WORKOUT ENGINE ---
        function useWorkoutEngine(passIds, passName, exercises, settings, nativeNotifActiveRef = null) {
          const [exIdx, setExIdxRaw] = useState(0);
          const [setIdx, setSetIdxRaw] = useState(1);
          const [repIdx, setRepIdxRaw] = useState(1);
          const [phase, setPhaseRaw] = useState(PHASES.NOT_STARTED);
          const [timeLeft, setTimeLeftRaw] = useState(5);
          const [paused, setPausedRaw] = useState(false);
          const [syncGen, setSyncGen] = useState(0);
          const [syncPlan, setSyncPlan] = useState(null);

          const timerRef = useRef(null);
          const performedRef = useRef([]);
          const stateRef = useRef({ exIdx: 0, setIdx: 1, repIdx: 1, phase: PHASES.NOT_STARTED, timeLeft: 5, paused: false });
          stateRef.current = { exIdx, setIdx, repIdx, phase, timeLeft, paused };
          const lastSpokenPrepareKeyRef = useRef(null);

          const bumpSync = useCallback(() => setSyncGen(g => g + 1), []);
          const setExIdx = useCallback((v) => { setExIdxRaw(v); bumpSync(); }, [bumpSync]);
          const setSetIdx = useCallback((v) => { setSetIdxRaw(v); bumpSync(); }, [bumpSync]);
          const setRepIdx = useCallback((v) => { setRepIdxRaw(v); bumpSync(); }, [bumpSync]);
          const setPhase = useCallback((v) => { setPhaseRaw(v); bumpSync(); }, [bumpSync]);
          const setTimeLeft = useCallback((v) => { setTimeLeftRaw(v); bumpSync(); }, [bumpSync]);
          const setPaused = useCallback((v) => { setPausedRaw(v); bumpSync(); }, [bumpSync]);

          const currentId = passIds[exIdx] || passIds[0];
          const ex = exercises[currentId];
          const isCoolDown = passIds.length > 0 ? String(passIds[0]).startsWith('c') : false;

          // Separerade volymer som multipliceras med Mastervolymen
          const masterVol = settings?.masterVolume ?? 1.0;
          const timerVol = (settings?.timerVolume ?? 1.0) * masterVol;
          const voiceVol = (settings?.voiceVolume ?? 1.0) * masterVol;
          const brakeVol = (settings?.brakeVolume ?? 1.0) * masterVol;

          const isCardioPass = passName === "Pass 3: POTS-Cirkel";

          const effReps = useMemo(() => {
            if (!ex) return 1;
            if (ex.fixedDose || isCardioPass) return ex.baseReps || 1;
            const L = POTS.clampLevel(settings?.level);
            if (ex.type === 'weighted' && L >= POTS.WEIGHTED_HARD_LEVEL) return ex.baseReps || 1;
            return Math.round((ex.baseReps || 1) * (POTS.LEVEL_MULT[L] || 1));
          }, [ex, settings?.level, isCardioPass]);

          const effDur = useMemo(() => {
            if (!ex) return 5;
            if (ex.fixedDose || ex.fixedDuration || isCardioPass) return ex.baseDuration || 5;
            const L = POTS.clampLevel(settings?.level);
            if (ex.type === 'weighted' && L >= POTS.WEIGHTED_HARD_LEVEL) return ex.baseDuration || 5;
            return (ex.baseReps || 1) > 1 ? (ex.baseDuration || 5) : Math.round((ex.baseDuration || 5) * (POTS.LEVEL_MULT[L] || 1));
          }, [ex, settings?.level, isCardioPass]);

          const audioOptsRef = useRef({ timerVol, voiceVol, brakeVol, voiceEnabled: !!settings?.voiceEnabled });
          audioOptsRef.current = { timerVol, voiceVol, brakeVol, voiceEnabled: !!settings?.voiceEnabled };

          const playWorkoutLocalCue = useCallback((cue) => {
            const { timerVol: tv, brakeVol: bv } = audioOptsRef.current;
            if (!cue) return;
            if (cue === 'work') playTone(660, 0.4, tv);
            else if (cue === 'rep_rest') playTone(440, 0.4, tv);
            else if (cue === 'set_rest') { playTone(523, 0.2, tv); setTimeout(() => playTone(392, 0.4, tv), 200); }
            else if (cue === 'ex_rest') { playTone(523, 0.2, tv); setTimeout(() => playTone(659, 0.2, tv), 200); setTimeout(() => playTone(784, 0.4, tv), 400); }
            else if (cue === 'done') { playTone(523, 0.2, tv); setTimeout(() => playTone(784, 0.2, tv), 400); setTimeout(() => playTone(1046, 0.6, tv), 600); }
            else if (cue === 'cooldownStart' || cue === 'cooldownChange' || cue === 'cooldownDone' || cue === 'brake') {
              playExerciseCue(cue, tv, bv);
            }
          }, []);

          // Väggklockestyrd tidslinje som håller exakt takt även vid appbyte/låst skärm och synkar till AndroidCardio
          useEffect(() => {
            const snap = stateRef.current;
            if (snap.paused || snap.phase === PHASES.NOT_STARTED || snap.phase === PHASES.FINISHED) {
              setSyncPlan(null);
              return;
            }
            const tl = buildWorkoutTimeline({
              passIds,
              exercises,
              settings,
              isCardioPass,
              isCoolDown,
              startExIdx: snap.exIdx,
              startSetIdx: snap.setIdx,
              startRepIdx: snap.repIdx,
              startPhase: snap.phase,
              startTimeLeft: snap.timeLeft
            });
            if (!tl.segments.length) return;

            const startedAtMs = Date.now();
            setSyncPlan({
              startedAtMs,
              segments: tl.segments,
              totalSec: tl.totalSec,
              doneCue: tl.doneCue,
              syncKey: `${syncGen}-${startedAtMs}`
            });

            let cursorIdx = 0;
            let lastDisplayedSec = snap.timeLeft;
            let lastBrakeSegIdx = -1;
            let lastBeepKey = '';
            let finishedFired = false;
            const hasNative = () => !!(
              (!nativeNotifActiveRef || nativeNotifActiveRef.current) &&
              typeof window !== 'undefined' &&
              window.AndroidCardio &&
              typeof window.AndroidCardio.syncWorkout === 'function'
            );

            const tick = () => {
              if (finishedFired) return;
              const el = (Date.now() - startedAtMs) / 1000;
              const suppressBgAudio = !!(typeof document !== 'undefined' && document.hidden && hasNative());

              if (el >= tl.totalSec) {
                finishedFired = true;
                for (let i = cursorIdx; i < tl.segments.length; i++) {
                  if (tl.segments[i].workId) {
                    performedRef.current = window.ChopStretch.recordWork(performedRef.current, tl.segments[i].workId);
                  }
                }
                const lagSec = el - tl.totalSec;
                if (!suppressBgAudio && !(hasNative() && lagSec > 1.5)) {
                  playWorkoutLocalCue(tl.doneCue);
                  if (audioOptsRef.current.voiceEnabled) {
                    speakText(tr('Passet är klart. Bra jobbat!', 'Workout complete. Great job!'), audioOptsRef.current.voiceVol);
                  }
                }
                setTimeLeftRaw(0);
                setPhaseRaw(PHASES.FINISHED);
                return;
              }

              let segIdx = cursorIdx;
              while (segIdx + 1 < tl.segments.length && el >= tl.segments[segIdx + 1].start) {
                segIdx++;
              }
              const seg = tl.segments[segIdx];
              const remSec = Math.max(1, Math.ceil(seg.start + seg.seconds - el));
              const inSeg = Math.max(0, el - seg.start);

              if (segIdx !== cursorIdx) {
                for (let i = cursorIdx; i < segIdx; i++) {
                  if (tl.segments[i].workId) {
                    performedRef.current = window.ChopStretch.recordWork(performedRef.current, tl.segments[i].workId);
                  }
                }
                if (seg.workId && inSeg >= 0.8) {
                  performedRef.current = window.ChopStretch.recordWork(performedRef.current, seg.workId);
                }
                const jumped = (segIdx - cursorIdx > 1) || (hasNative() && inSeg > 1.5);
                cursorIdx = segIdx;
                lastBrakeSegIdx = -1;
                lastBeepKey = '';
                if (!suppressBgAudio && !jumped) {
                  if (seg.cue) playWorkoutLocalCue(seg.cue);
                  if (seg.speak && audioOptsRef.current.voiceEnabled) {
                    if (seg.phase === PHASES.PREPARE) {
                      lastSpokenPrepareKeyRef.current = `${seg.exIdx}-${seg.setIdx}`;
                    }
                    speakText(seg.speak, audioOptsRef.current.voiceVol);
                  }
                } else if (seg.phase === PHASES.PREPARE) {
                  lastSpokenPrepareKeyRef.current = `${seg.exIdx}-${seg.setIdx}`;
                }
                lastDisplayedSec = remSec;
                setExIdxRaw(seg.exIdx);
                setSetIdxRaw(seg.setIdx);
                setRepIdxRaw(seg.repIdx);
                setPhaseRaw(seg.phase);
                setTimeLeftRaw(remSec);
                return;
              }

              if (seg.workId && inSeg >= 0.9) {
                performedRef.current = window.ChopStretch.recordWork(performedRef.current, seg.workId);
              }

              if (seg.brakeAt >= 0 && inSeg >= seg.brakeAt && lastBrakeSegIdx !== segIdx) {
                lastBrakeSegIdx = segIdx;
                if (!suppressBgAudio && audioOptsRef.current.brakeVol > 0 && !(hasNative() && (inSeg - seg.brakeAt) > 1.5)) {
                  playWorkoutLocalCue('brake');
                }
              }

              if (seg.countdown && remSec <= 3 && remSec >= 1) {
                const key = `${segIdx}-${remSec}`;
                if (key !== lastBeepKey) {
                  lastBeepKey = key;
                  if (!suppressBgAudio) {
                    playTone(880, 0.15, audioOptsRef.current.timerVol, 'firm');
                  }
                }
              }

              if (remSec !== lastDisplayedSec) {
                lastDisplayedSec = remSec;
                setTimeLeftRaw(remSec);
              }
            };

            if (snap.timeLeft <= 0) tick();
            timerRef.current = setInterval(tick, 200);
            const onVis = () => { if (!document.hidden) tick(); };
            document.addEventListener('visibilitychange', onVis);
            return () => {
              clearInterval(timerRef.current);
              document.removeEventListener('visibilitychange', onVis);
            };
          }, [syncGen, passIds, exercises, settings?.level, settings?.setRest, settings?.exRest, isCardioPass, isCoolDown, playWorkoutLocalCue]);

          useEffect(() => {
            if (phase === PHASES.PREPARE && setIdx === 1 && settings?.voiceEnabled && ex) {
              const key = `${exIdx}-${setIdx}`;
              if (lastSpokenPrepareKeyRef.current === key) return;
              lastSpokenPrepareKeyRef.current = key;
              const txEx = I18N ? I18N.txExercise(ex) : ex;
              speakText(txEx.name || ex.name, voiceVol);
            } else if (phase !== PHASES.PREPARE) {
              lastSpokenPrepareKeyRef.current = null;
            }
          }, [exIdx, phase, setIdx, settings?.voiceEnabled, ex, voiceVol]);

          return {
            state: { exIdx, setIdx, repIdx, phase, timeLeft, paused, effReps, effDur, isCardioPass, syncPlan },
            controls: { setPhase, setTimeLeft, setPaused, setExIdx, setSetIdx, setRepIdx, performedIds: () => performedRef.current.slice() }
          };
        }

        // --- UI-KOMPONENTER ---
        const NORDIC_PASS_ACCENT = {
          pass2:     { dot: 'pt-dot-sand',     pill: 'pt-pill-sand' },
          pass3:     { dot: 'pt-dot-fjord',    pill: 'pt-pill-fjord' },
          passW:     { dot: 'pt-dot-lavender', pill: 'pt-pill-lavender' },
          passC:     { dot: 'pt-dot-sage',     pill: 'pt-pill-sage' },
          passBR:    { dot: 'pt-dot-rose',     pill: 'pt-pill-rose' },
          passLJ:    { dot: 'pt-dot-coral',    pill: 'pt-pill-coral' },
          chopOrigA: { dot: 'pt-dot-sand',     pill: 'pt-pill-sand' },
          chopOrigB: { dot: 'pt-dot-sand',     pill: 'pt-pill-sand' },
          chopA:     { dot: 'pt-dot-sand',     pill: 'pt-pill-sand' },
          chopB:     { dot: 'pt-dot-sand',     pill: 'pt-pill-sand' },
          custom:    { dot: 'pt-dot-sage',     pill: 'pt-pill-sage' }
        };

        function WorkoutCard({ title, subtitle, duration, tagText, tagColorClass, dotClass = null, onClick, isRecommended, className = '' }) {
          return (
            <button type="button" className={`nordic-card pt-card-interactive w-full text-left flex flex-col justify-between group p-3.5 sm:p-4 rounded-[22px] cursor-pointer transition-all active:scale-[0.98] min-h-[104px] ${isRecommended ? 'ring-1 ring-[#E2AE72]/50' : ''} ${className}`} onClick={onClick}>
              <div className="min-w-0">
                <h3 className="text-[14px] sm:text-[15px] font-semibold pt-ink leading-snug">{title}</h3>
                <p className="pt-ink-2 text-[11px] mt-1 leading-snug line-clamp-2">{subtitle}</p>
              </div>
              <div className="mt-3 pt-2.5 border-t border-white/[0.05] flex justify-between items-center gap-2">
                <span className="text-[10px] font-medium pt-ink-3 uppercase tracking-wider tabular-nums">{duration}</span>
                <div className={`inline-flex items-center gap-1.5 px-2.5 h-5 rounded-full text-[9px] font-bold uppercase tracking-wider shrink-0 ${tagColorClass}`}>
                  {dotClass && <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClass}`} />}
                  <span>{tagText}</span>
                </div>
              </div>
            </button>
          );
        }

        function WorkoutView({ passIds, passName, exercises, settings, exerciseLoads, isAdaptStrength = false, strengthHrCap = null, strengthHrAlert = true, onToggleStrengthHrAlert = null, onRecordLoad, onClose, onComplete, onRoundsChange, onUpdateSetting, onUpdateRest }) {
          const nativeNotifActiveRef = useRef(false);
          const { state, controls } = useWorkoutEngine(passIds, passName, exercises, settings, nativeNotifActiveRef);
          const hr = useHrMonitor();
          const hrRecRef = useRef(null);
          if (!hrRecRef.current && window.HR && window.HR.createRecorder) hrRecRef.current = window.HR.createRecorder();
          const hrSavedRef = useRef(null);
          const [adaptSymptom, setAdaptSymptom] = useState(null);
          const [hrCapAlertMuted, setHrCapAlertMuted] = useState(false);
          const hrCapAlertActive = !!strengthHrAlert && !hrCapAlertMuted;
          const overCapSinceRef = useRef(null);
          const lastCapAlertRef = useRef(0);
          const prevPhaseForCapRef = useRef(null);
          const capGraceUntilRef = useRef(0);
          const [showDetails, setShowDetails] = useState(false); 
          const [showQuickSettings, setShowQuickSettings] = useState(false);
          const [showLoadModal, setShowLoadModal] = useState(false);
          useScreenWakeLock(!state.paused && state.phase !== PHASES.NOT_STARTED && state.phase !== PHASES.FINISHED);

          // Diskret ljudsignal om pulsen ligger över ADaPT styrke-pulstaket i >=5 s (max 1 gång / 20 s),
          // med 8 s inmjukningstid efter setvila/övningsvila/förberedelse så att positionsbytes-spikar hinner lägga sig.
          // REP_REST (kort paus mellan reps i samma set) nollställer inte mätaren.
          useEffect(() => {
            const prevPhase = prevPhaseForCapRef.current;
            if (state.phase !== prevPhase) {
              prevPhaseForCapRef.current = state.phase;
              if (
                state.phase === PHASES.WORK &&
                (prevPhase === PHASES.SET_REST || prevPhase === PHASES.EX_REST || prevPhase === PHASES.PREPARE)
              ) {
                capGraceUntilRef.current = Date.now() + 8000;
              }
            }
            const inActiveSet = state.phase === PHASES.WORK || state.phase === PHASES.REP_REST;
            if (strengthHrCap == null || !hrCapAlertActive || hr.status !== 'connected' || state.paused || !inActiveSet) {
              overCapSinceRef.current = null;
              return;
            }
            const now = Date.now();
            if (now < capGraceUntilRef.current) {
              overCapSinceRef.current = null;
              return;
            }
            const liveBpm = hr.bpm && hr.ts && now - hr.ts < 8000 ? hr.bpm : null;
            if (liveBpm == null || liveBpm <= strengthHrCap) {
              overCapSinceRef.current = null;
              return;
            }
            if (!overCapSinceRef.current) { overCapSinceRef.current = now; return; }
            if (now - overCapSinceRef.current >= 5000 && now - lastCapAlertRef.current >= 20000) {
              lastCapAlertRef.current = now;
              const master = settings?.masterVolume ?? 1;
              const tv = (settings?.timerVolume ?? 1) * master;
              if (tv > 0) playExerciseCue('zoneAbove', tv, (settings?.brakeVolume ?? 1) * master);
            }
          }, [hr.bpm, hr.ts, hr.status, strengthHrCap, hrCapAlertActive, state.paused, state.phase, settings?.masterVolume, settings?.timerVolume, settings?.brakeVolume]);
          
          const timerUiRef = useRef(null);
          const detailsUiRef = useRef(null);
          const holdTimeoutRef = useRef(null);
          const [isHolding, setIsHolding] = useState(false);
          const [animateSet, setAnimateSet] = useState(false);
          const prevSetRef = useRef(1);
          const prevExRef = useRef(0);
          const startedAtRef = useRef(null);
          const finishedAtRef = useRef(null);

          const workoutNotifPref = settings?.notifications?.workout !== undefined
            ? settings.notifications.workout !== false
            : settings?.workoutNotifications !== false;
          const [notificationsOn, setNotificationsOn] = useState(false);
          const [notificationBusy, setNotificationBusy] = useState(false);
          const [notificationError, setNotificationError] = useState(null);
          const notificationRef = useRef(null);
          if (!notificationRef.current && window.CardioNotifications) {
            notificationRef.current = window.CardioNotifications.create(window, err => {
              setNotificationsOn(false);
              setNotificationError((err && err.message) || tr('Kunde inte visa systemavisering.', 'Could not show system notification.'));
            }, { tag: 'pots-workout-status' });
          }
          nativeNotifActiveRef.current = !!(notificationsOn && notificationRef.current && notificationRef.current.isNative && notificationRef.current.isNative());
          const notifMountedRef = useRef(true);
          const prevNotifExKeyRef = useRef(null);
          const notifFinishedRef = useRef(false);

          const enableWorkoutNotifications = useCallback(async () => {
            if (!notificationRef.current || !notificationRef.current.supported()) return false;
            setNotificationBusy(true);
            setNotificationError(null);
            try {
              await notificationRef.current.enable();
              if (notifMountedRef.current) setNotificationsOn(true);
              else await notificationRef.current.disable();
              return true;
            } catch (err) {
              if (notifMountedRef.current) {
                setNotificationsOn(false);
                setNotificationError((err && err.message) || tr('Kunde inte starta aviseringar.', 'Could not start notifications.'));
              }
              return false;
            } finally {
              if (notifMountedRef.current) setNotificationBusy(false);
            }
          }, []);

          const persistWorkoutNotifPref = useCallback((val) => {
            if (!onUpdateSetting) return;
            const cur = settings?.notifications || { cardio: true, workout: true, breathing: true };
            onUpdateSetting('notifications', { ...cur, workout: !!val });
            onUpdateSetting('workoutNotifications', !!val);
          }, [onUpdateSetting, settings?.notifications]);

          const toggleWorkoutNotifications = useCallback(async () => {
            if (!notificationRef.current) return;
            if (notificationsOn) {
              setNotificationsOn(false);
              setNotificationError(null);
              persistWorkoutNotifPref(false);
              await notificationRef.current.disable();
              return;
            }
            const ok = await enableWorkoutNotifications();
            if (ok) persistWorkoutNotifPref(true);
          }, [notificationsOn, enableWorkoutNotifications, persistWorkoutNotifPref]);

          useEffect(() => {
            notifMountedRef.current = true;
            const nativeBridge = typeof window !== 'undefined' ? window.AndroidCardio : null;
            const nativeGranted = nativeBridge
              ? (typeof nativeBridge.hasNotificationPermission === 'function' ? !!nativeBridge.hasNotificationPermission() : true)
              : false;
            const canAuto = nativeGranted || (typeof Notification !== 'undefined' && Notification.permission === 'granted');
            if (workoutNotifPref && notificationRef.current && notificationRef.current.supported() && canAuto) {
              enableWorkoutNotifications();
            }
            return () => {
              notifMountedRef.current = false;
              if (notificationRef.current) notificationRef.current.disable();
            };
          }, []);

          const formatStrengthHrLabel = useCallback((phase, curEx, nxtEx, setIdx) => {
            if (phase === PHASES.EX_REST) {
              return nxtEx ? `Vila → ${nxtEx.name}` : 'Vila';
            }
            if (!curEx) return null;
            const totSets = curEx.sets || 1;
            if (phase === PHASES.SET_REST) return `${curEx.name} · Vila efter set ${setIdx}/${totSets}`;
            if (phase === PHASES.PREPARE) return `${curEx.name} · Redo (Set ${setIdx}/${totSets})`;
            return `${curEx.name} · Set ${setIdx}/${totSets}`;
          }, []);

          const lastSyncPlanRef = useRef(null);
          if (state.syncPlan) lastSyncPlanRef.current = state.syncPlan;

          // Hämta buffrade bakgrundspulsprover från Android-tjänsten (när appen varit i bakgrunden).
          const drainNativeWorkoutHr = useCallback(() => {
            const bridge = typeof window !== 'undefined' ? window.AndroidCardio : null;
            if (!bridge || typeof bridge.drainHrSamples !== 'function' || !hrRecRef.current) return;
            try {
              const raw = bridge.drainHrSamples();
              if (!raw || raw === '[]') return;
              const arr = JSON.parse(raw);
              if (!Array.isArray(arr) || !arr.length) return;
              const plan = state.syncPlan || lastSyncPlanRef.current;
              const baseOffset = (startedAtRef.current && plan)
                ? Math.max(0, Math.round((plan.startedAtMs - startedAtRef.current) / 1000))
                : 0;
              const planSegs = plan && Array.isArray(plan.segments) ? plan.segments : null;
              const findPlanSeg = (relSec) => {
                if (!planSegs || !planSegs.length) return null;
                for (let j = 0; j < planSegs.length; j++) {
                  const s = planSegs[j];
                  if (relSec >= s.start && relSec < s.start + s.seconds) return s;
                }
                return planSegs[planSegs.length - 1];
              };
              for (let i = 0; i < arr.length; i++) {
                const item = arr[i];
                if (!Array.isArray(item) || item.length < 2) continue;
                const sec = Number(item[0]);
                const bpm = Number(item[1]);
                if (!isFinite(sec) || !bpm || bpm <= 0) continue;
                const seg = findPlanSeg(sec);
                const hrLabel = seg
                  ? formatStrengthHrLabel(seg.phase, exercises[passIds[seg.exIdx]], exercises[passIds[seg.exIdx + 1]], seg.setIdx)
                  : null;
                hrRecRef.current.add(baseOffset + sec, bpm, { zone: 'strength', status: null, ...(hrLabel ? { label: hrLabel } : {}) });
              }
            } catch (e) {}
          }, [state.syncPlan, exercises, passIds, formatStrengthHrLabel]);

          useEffect(() => {
            const onVis = () => { if (!document.hidden) drainNativeWorkoutHr(); };
            document.addEventListener('visibilitychange', onVis);
            return () => document.removeEventListener('visibilitychange', onVis);
          }, [drainNativeWorkoutHr]);

          useEffect(() => {
            if (state.phase === PHASES.FINISHED) drainNativeWorkoutHr();
          }, [state.phase, drainNativeWorkoutHr]);

          useEffect(() => {
            if (!hrRecRef.current || !hr.bpm || hr.status !== 'connected') return;
            if (state.phase === PHASES.NOT_STARTED || state.phase === PHASES.FINISHED || state.paused) return;
            const elapsedSec = startedAtRef.current ? Math.max(0, Math.round((Date.now() - startedAtRef.current) / 1000)) : 0;
            const curEx = exercises[passIds[state.exIdx]];
            const nxtEx = exercises[passIds[state.exIdx + 1]];
            const hrLabel = formatStrengthHrLabel(state.phase, curEx, nxtEx, state.setIdx);
            hrRecRef.current.add(elapsedSec, hr.bpm, { zone: 'strength', status: null, label: hrLabel });
          }, [hr.bpm, hr.ts, hr.status, state.phase, state.paused, state.exIdx, state.setIdx, passIds, exercises, formatStrengthHrLabel]);

          const currentId = passIds[state.exIdx];
          const ex = exercises[currentId];
          
          const isExRest = state.phase === PHASES.EX_REST;
          const nextId = passIds[state.exIdx + 1];
          const nextEx = isExRest && nextId ? exercises[nextId] : ex;
          const rawDisplayEx = nextEx || ex;
          const displayEx = rawDisplayEx && I18N ? I18N.txExercise(rawDisplayEx) : rawDisplayEx;
          const displaySetIdx = isExRest ? 1 : state.setIdx;

          const workoutNotifPayload = useMemo(() => buildWorkoutNotifPayload({
            displayEx,
            isExRest,
            passIds,
            exIdx: state.exIdx,
            phase: state.phase,
            timeLeft: state.timeLeft,
            repIdx: state.repIdx,
            effReps: state.effReps,
            displaySetIdx,
            passName,
            hr,
            i18n: I18N
          }), [displayEx, isExRest, passIds, state.exIdx, state.phase, state.timeLeft, state.repIdx, state.effReps, displaySetIdx, passName, hr.status, hr.bpm, hr.contact]);
          const isNotifMuted = useCallback(() => {
            const master = settings?.masterVolume ?? 1;
            const timerV = settings?.timerVolume ?? 1;
            return master * timerV <= 0;
          }, [settings?.masterVolume, settings?.timerVolume]);

          const hrPulseRef = useRef(null);
          hrPulseRef.current = (hr.status === 'connected' && hr.contact !== false && hr.bpm) ? hr.bpm : null;

          // Synka hela styrkepassets återstående tidslinje till Android Foreground Service vid start/återupptagning/hopp.
          useEffect(() => {
            if (!notificationsOn || !notificationRef.current || !notificationRef.current.syncPlan) return;
            const active = !state.paused && state.phase !== PHASES.NOT_STARTED && state.phase !== PHASES.FINISHED;
            if (!active || !state.syncPlan) return;
            const masterV = settings?.masterVolume ?? 1;
            const timerV = (settings?.timerVolume ?? 1) * masterV;
            const voiceV = (settings?.voiceVolume ?? 1) * masterV;
            const brakeV = (settings?.brakeVolume ?? 1) * masterV;
            const lang = I18N ? I18N.locale() : 'sv-SE';
            const vibrateAlerts = settings?.notifications?.vibrate === true;
            notificationRef.current.syncPlan({
              running: true,
              mode: 'workout',
              activity: passName,
              lang,
              offset: 0,
              resumedAt: state.syncPlan.startedAtMs,
              totalSec: state.syncPlan.totalSec,
              pulse: hrPulseRef.current,
              muted: timerV <= 0,
              voiceMuted: !settings?.voiceEnabled || voiceV <= 0,
              hrAlerts: false,
              vibrateAlerts,
              volume: timerV,
              brakeVolume: brakeV,
              doneCue: state.syncPlan.doneCue,
              segments: state.syncPlan.segments.map(s => ({
                start: s.start,
                seconds: s.seconds,
                phase: s.phaseLabel,
                target: s.target,
                badge: s.badge,
                cue: s.cue,
                speak: s.speak,
                alert: !!s.alert && vibrateAlerts,
                brakeAt: s.brakeAt,
                pushText: s.pushText || '',
                countdown: !!s.countdown,
                low: null,
                high: null
              }))
            });
          }, [
            notificationsOn,
            state.paused,
            state.phase === PHASES.NOT_STARTED || state.phase === PHASES.FINISHED,
            state.syncPlan,
            passName,
            settings?.masterVolume,
            settings?.timerVolume,
            settings?.voiceVolume,
            settings?.brakeVolume,
            settings?.voiceEnabled,
            settings?.notifications?.vibrate
          ]);

          useEffect(() => {
            if (!notificationsOn || !notificationRef.current) return;
            const active = !state.paused && state.phase !== PHASES.NOT_STARTED && state.phase !== PHASES.FINISHED;
            if (!active) {
              if (state.phase === PHASES.FINISHED) {
                if (!notifFinishedRef.current) {
                  notifFinishedRef.current = true;
                  if (document.hidden) notificationRef.current.completed(passName, isNotifMuted, () => document.hidden, { vibrate: settings?.notifications?.vibrate === true });
                  else notificationRef.current.hide();
                }
              } else {
                notifFinishedRef.current = false;
                notificationRef.current.hide();
              }
              return;
            }
            notifFinishedRef.current = false;
            if (!workoutNotifPayload) return;
            const isAlertPhase = state.phase === PHASES.WORK || state.phase === PHASES.SET_REST || state.phase === PHASES.EX_REST;
            const phaseChangeKey = `${state.exIdx}|${state.setIdx}|${state.phase}`;
            const prevKey = prevNotifExKeyRef.current;
            prevNotifExKeyRef.current = phaseChangeKey;
            if (prevKey && prevKey !== phaseChangeKey && isAlertPhase && document.hidden) {
              notificationRef.current.alertCustom({ ...workoutNotifPayload, vibrate: settings?.notifications?.vibrate === true }, isNotifMuted, () => document.hidden);
              return;
            }
            notificationRef.current.updateCustom(workoutNotifPayload);
          }, [notificationsOn, state.paused, state.phase, state.exIdx, state.setIdx, isExRest, workoutNotifPayload, passName, isNotifMuted, settings?.notifications?.vibrate]);

          useEffect(() => {
            if (!notificationsOn || state.phase !== PHASES.FINISHED || !notificationRef.current) return;
            const onVis = () => { if (!document.hidden) notificationRef.current.hide(); };
            document.addEventListener('visibilitychange', onVis);
            return () => document.removeEventListener('visibilitychange', onVis);
          }, [notificationsOn, state.phase]);

          const passEquipment = useMemo(() => POTS.collectPassEquipment(passIds, exercises), [passIds, exercises]);
          const requiresEquipment = displayEx?.type === 'weighted' && POTS.clampLevel(settings?.level) >= POTS.WEIGHTED_HARD_LEVEL;
          const displayLoadMode = !state.isCardioPass ? POTS.loadModeFor(displayEx) : null;
          const displayLoadKey = displayLoadMode ? POTS.loadKeyFor(displayEx) : null;
          const displayLoadRecord = displayLoadKey && exerciseLoads ? exerciseLoads[displayLoadKey] : null;
          const displayLatestLoad = displayLoadRecord && displayLoadRecord.latest ? displayLoadRecord.latest : null;
          const displayLoadBand = displayLatestLoad && displayLatestLoad.kind === 'band' ? POTS.findBandColor(displayLatestLoad.band) : null;
          const displayLoadLoggedToday = (() => {
            if (!displayLatestLoad || !displayLatestLoad.date) return false;
            const d = new Date(displayLatestLoad.date), now = new Date();
            return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
          })();
          const passHasLoadSlot = useMemo(() => (
            !state.isCardioPass && passIds.some(id => {
              const item = exercises[id];
              return (onRecordLoad && POTS.loadModeFor(item)) || (item?.type === 'weighted' && !item?.equipment && POTS.clampLevel(settings?.level) >= POTS.WEIGHTED_HARD_LEVEL);
            })
          ), [passIds, exercises, state.isCardioPass, settings?.level, onRecordLoad]);
          const canExpandCard = Boolean(displayEx?.details) || (displayEx?.instruction?.length || 0) > 110;
          
          // --- LOGIK FÖR PRESSA / BROMSA VISUALISERING ---
          const isBrakePhase = state.phase === PHASES.WORK && displayEx?.brakeTime && state.timeLeft <= displayEx.brakeTime;
          
          let workText = tr("AKTIV", "ACTIVE");
          if (state.phase === PHASES.WORK) {
              if (displayEx?.brakeTime) {
                  workText = isBrakePhase ? tr("BROMSA", "LOWER") : (displayEx.pushText || tr("PRESSA", "PUSH"));
              }
          } else if (state.phase === PHASES.PREPARE) {
              workText = tr("GÖR DIG REDO", "GET READY");
          } else {
              workText = tr("VILA", "REST");
          }

          let ringTone = 'rest';
          if (state.phase === PHASES.NOT_STARTED) {
              ringTone = 'idle';
          } else if (state.paused) {
              ringTone = 'paused';
          } else if (state.phase === PHASES.WORK) {
              ringTone = isBrakePhase ? 'brake' : 'push';
          }

          useEffect(() => {
            if (state.exIdx === prevExRef.current && state.setIdx > prevSetRef.current) {
              setAnimateSet(true);
              const timer = setTimeout(() => setAnimateSet(false), 700);
              prevSetRef.current = state.setIdx;
              return () => clearTimeout(timer);
            }
            prevSetRef.current = state.setIdx;
            prevExRef.current = state.exIdx;
          }, [state.setIdx, state.exIdx]);

          useEffect(() => {
            if (showDetails && detailsUiRef.current) {
              detailsUiRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
            } else if (!showDetails && timerUiRef.current && state.phase !== PHASES.FINISHED) {
              timerUiRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
          }, [showDetails, state.phase]);

          useEffect(() => { setShowDetails(false); }, [state.exIdx]);

          useEffect(() => {
            if (state.phase !== PHASES.NOT_STARTED && !startedAtRef.current) startedAtRef.current = Date.now();
            if (state.phase === PHASES.FINISHED) {
              if (!finishedAtRef.current) finishedAtRef.current = Date.now();
            } else {
              finishedAtRef.current = null;
            }
            return () => { if (holdTimeoutRef.current) clearTimeout(holdTimeoutRef.current); };
          }, [state.phase, state.paused]);

          const handleSkipSet = () => {
            if (state.setIdx < (ex?.sets || 1)) { 
              controls.setSetIdx(s => s + 1); controls.setRepIdx(1); controls.setPhase(PHASES.WORK); controls.setTimeLeft(state.effDur); 
            } else if (state.exIdx < passIds.length - 1) { 
              controls.setExIdx(e => e + 1); controls.setSetIdx(1); controls.setRepIdx(1); controls.setPhase(PHASES.PREPARE); controls.setTimeLeft(5); setShowDetails(false); 
            } else controls.setPhase(PHASES.FINISHED);
          };

          const handlePrev = () => {
            if (state.phase === PHASES.FINISHED) {
              controls.setPhase(PHASES.PREPARE);
              controls.setSetIdx(1);
              controls.setRepIdx(1);
              controls.setTimeLeft(5);
              setShowDetails(false);
            } else if (state.exIdx > 0) { 
              controls.setExIdx(e => e - 1); 
              controls.setSetIdx(1); 
              controls.setRepIdx(1); 
              controls.setPhase(PHASES.PREPARE); 
              controls.setTimeLeft(5); 
              setShowDetails(false); 
            }
          };

          const handleCenterClick = () => { 
            if (state.phase === PHASES.NOT_STARTED) { 
              unlockAudio();
              if (workoutNotifPref && !notificationsOn && notificationRef.current && notificationRef.current.supported()) {
                const canAsk = (notificationRef.current.isNative && notificationRef.current.isNative()) ||
                  (typeof Notification !== 'undefined' && Notification.permission !== 'denied');
                if (canAsk) enableWorkoutNotifications();
              }
              controls.setPhase(PHASES.PREPARE); 
              return; 
            } 
            if (state.paused) return; 
            if ((state.phase === PHASES.SET_REST || state.phase === PHASES.EX_REST) && state.timeLeft > 3) controls.setTimeLeft(3); 
            else if (state.timeLeft > 0) controls.setTimeLeft(0); 
          };

          const handlePointerDown = (e) => {
            if (state.phase === PHASES.NOT_STARTED) return;
            setIsHolding(false);
            holdTimeoutRef.current = setTimeout(() => {
              setIsHolding(true);
              handleSkipSet();
              if (navigator.vibrate) navigator.vibrate(50);
            }, 600);
          };

          const handlePointerUp = (e) => {
            if (holdTimeoutRef.current) { clearTimeout(holdTimeoutRef.current); holdTimeoutRef.current = null; }
            if (!isHolding) { handleCenterClick(); }
            setIsHolding(false);
          };

          const handlePointerLeave = () => {
            if (holdTimeoutRef.current) { clearTimeout(holdTimeoutRef.current); holdTimeoutRef.current = null; }
            setIsHolding(false);
          };

          const handleNextExercise = () => {
            if (state.exIdx < passIds.length - 1) {
              controls.setExIdx(e => e + 1);
              controls.setSetIdx(1);
              controls.setRepIdx(1);
              controls.setPhase(PHASES.PREPARE);
              controls.setTimeLeft(5);
              setShowDetails(false);
            } else {
              controls.setPhase(PHASES.FINISHED);
            }
          };

          const workoutKeyRef = useRef(null);
          workoutKeyRef.current = {
            finished: state.phase === PHASES.FINISHED,
            notStarted: state.phase === PHASES.NOT_STARTED,
            paused: !!state.paused,
            start: handleCenterClick,
            togglePause: () => controls.setPaused(p => !p),
            prev: handlePrev,
            next: handleNextExercise
          };
          useEffect(() => {
            const onKey = (e) => {
              const cur = workoutKeyRef.current;
              if (!cur || cur.finished) return;
              if (e.altKey || e.ctrlKey || e.metaKey) return;
              const t = e.target;
              const tag = t && t.tagName ? t.tagName.toUpperCase() : '';
              if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
              if (document.querySelector('[role="dialog"]')) return;
              if (e.key === ' ') {
                if (tag === 'BUTTON' || tag === 'A' || (t && t.getAttribute && t.getAttribute('role') === 'button')) return;
                e.preventDefault();
                if (cur.notStarted) cur.start();
                else cur.togglePause();
              } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                cur.prev();
              } else if (e.key === 'ArrowRight') {
                e.preventDefault();
                cur.next();
              }
            };
            window.addEventListener('keydown', onKey);
            return () => window.removeEventListener('keydown', onKey);
          }, []);

          const safeGif = displayEx?.gif ? POTS.sanitizeMediaUrl(displayEx.gif, { allowHttps: true }) : '';
          const workoutLiveAnnouncement = state.phase === PHASES.FINISHED
            ? tr('Passet är genomfört.', 'Workout complete.')
            : state.phase === PHASES.NOT_STARTED
              ? `${displayEx?.name || ''}. ${tr('Redo att starta.', 'Ready to start.')}`
              : state.paused
                ? tr('Pausad', 'Paused')
                : `${isExRest ? tr('Nästa', 'Next') + ': ' : ''}${displayEx?.name || ''}, Set ${displaySetIdx} / ${displayEx?.sets || 1}. ${workText}`;

          if (state.phase === PHASES.FINISHED) {
            const elapsedSec = startedAtRef.current ? Math.max(1, Math.round(((finishedAtRef.current || Date.now()) - startedAtRef.current) / 1000)) : 0;
            const finalHrSummary = hrRecRef.current && hrRecRef.current.count() >= 6 ? hrRecRef.current.result(elapsedSec) : null;
            return (
              <div className="h-full flex flex-col p-4 sm:p-6 overflow-hidden relative text-left w-full mx-auto">
                <div className="sr-only" aria-live="polite" aria-atomic="true">{workoutLiveAnnouncement}</div>
                <header className="flex justify-between items-center mb-3 sm:mb-4 shrink-0">
                  <button type="button" onClick={onClose} className="text-[9px] sm:text-[10px] uppercase font-black text-white/65 hover:text-white transition-colors p-2 -ml-2">{tr('Avbryt', 'Cancel')}</button>
                  <div className="text-center font-mono text-[10px] sm:text-[11px] text-white/60 tracking-widest">{passIds.length} / {passIds.length}</div>
                  <div className="flex items-center gap-1.5 sm:gap-2"><div className="w-12 sm:w-16 h-1.5 opacity-0"></div></div>
                </header>

                <div className="flex-1 flex flex-col items-center justify-center pb-2 text-center w-full gap-4 overflow-y-auto scrollbar-hide">
                  <div className="flex flex-col items-center">
                    <div className="w-24 h-24 sm:w-28 sm:h-28 bg-emerald-500/20 rounded-full flex items-center justify-center mb-5 sm:mb-6"><svg aria-hidden="true" className="w-12 h-12 sm:w-14 sm:h-14 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7"/></svg></div>
                    <h1 className="text-3xl sm:text-4xl font-light italic mb-1.5">{tr('Bra jobbat!', 'Great job!')}</h1>
                    <p className="text-white/65 text-[12px] sm:text-sm">{tr('Passet är genomfört.', 'Workout complete.')}</p>
                  </div>
                  {finalHrSummary && <HrSummary summary={finalHrSummary} />}
                  {isAdaptStrength && AdaptSymptomPicker && (
                    <div className="w-full max-w-sm glass-card rounded-[18px] p-3.5 text-left space-y-2">
                      <div className="text-[11px] font-bold text-white/85">{tr('Hur kändes symtomen?', 'How did symptoms feel?')}</div>
                      <AdaptSymptomPicker value={adaptSymptom} onChange={setAdaptSymptom} showHints />
                      <p className="text-[10px] text-white/55 leading-snug">
                        {tr('Markera hur det kändes (kan ändras i efterhand vid fördröjda symtom) — pass markerade som Stabilt räknas med i din veckologg.', 'Mark how it felt (editable later for delayed symptoms) — sessions marked Steady count toward your weekly log.')}
                      </p>
                    </div>
                  )}
                </div>

                <div className="w-full shrink-0 mt-auto">
                  <div className="flex gap-2 min-[400px]:gap-3 mb-3 sm:mb-4">
                    <button type="button" aria-label={tr('Föregående övning', 'Previous exercise')} onClick={handlePrev} className="glass-btn p-3 min-[400px]:p-4 sm:p-5 rounded-[16px] sm:rounded-[20px] flex-1 text-white/75 hover:text-white hover:bg-white/10 transition-all active:scale-95 text-center text-lg font-bold">{"<"}</button>
                    
                    <button type="button" onClick={() => {
                      const minutes = startedAtRef.current ? Math.max(1, Math.round(((finishedAtRef.current || Date.now()) - startedAtRef.current) / 60000)) : null;
                      let hrLogId = null, avgHr = null, maxHr = null;
                      if (finalHrSummary && window.HR && window.HR.log) {
                        const saved = hrSavedRef.current || window.HR.log.save(undefined, {
                          code: 'STRENGTH',
                          kind: 'strength',
                          label: passName || 'Styrka',
                          activity: 'strength',
                          minutes: minutes || 1,
                          device: hr.deviceName || null
                        }, finalHrSummary);
                        hrSavedRef.current = saved;
                        hrLogId = saved && saved.id ? saved.id : null;
                        avgHr = finalHrSummary.avg != null ? finalHrSummary.avg : null;
                        maxHr = finalHrSummary.max != null ? finalHrSummary.max : null;
                      }
                      onComplete(controls.performedIds(), { minutes, hrLogId, avgHr, maxHr, ...(isAdaptStrength ? { symptom: adaptSymptom } : {}) });
                    }} className="glass-primary p-3 min-[400px]:p-4 sm:p-5 rounded-[16px] sm:rounded-[20px] flex-[3] text-[11px] sm:text-[12px] font-black uppercase tracking-widest transition-all active:scale-95 text-center text-white">
                      {tr('Klar', 'Done')}
                    </button>
                  </div>
                </div>
              </div>
            );
          }

          if (!displayEx) return <div className="h-full flex items-center justify-center text-white/60">{tr('Laddar pass...', 'Loading workout...')}</div>;

          const ringAriaLabel = state.phase === PHASES.NOT_STARTED
            ? tr('Starta passet', 'Start workout')
            : state.paused
              ? tr('Pausad. Tryck Fortsätt för att återuppta.', 'Paused. Press Resume to continue.')
              : state.phase === PHASES.PREPARE
                ? tr('Starta övningen direkt (Enter). Skift+Enter hoppar över set.', 'Start exercise now (Enter). Shift+Enter skips set.')
                : (state.phase === PHASES.SET_REST || state.phase === PHASES.EX_REST) && state.timeLeft > 3
                  ? tr('Hoppa till nedräkning (Enter). Skift+Enter hoppar över set.', 'Skip to countdown (Enter). Shift+Enter skips set.')
                  : tr('Hoppa över steg (Enter). Skift+Enter hoppar över set.', 'Skip step (Enter). Shift+Enter skips set.');

          const masterVolVal = settings?.masterVolume ?? 1;
          const cirkelVal = settings?.cirkelRounds || 5;

          return (
            <div className="h-full flex flex-col p-4 sm:p-6 overflow-hidden relative text-left w-full mx-auto">
              <div className="sr-only" aria-live="polite" aria-atomic="true">{workoutLiveAnnouncement}</div>
              <LoadLogModal
                open={showLoadModal}
                exercise={displayEx}
                record={displayLoadRecord}
                onSave={(entry) => { if (onRecordLoad && displayLoadKey) onRecordLoad(displayLoadKey, entry); }}
                onClose={() => setShowLoadModal(false)}
              />
              <QuickSettingsModal open={showQuickSettings} title={tr('Passinställningar', 'Workout settings')} onClose={() => setShowQuickSettings(false)}>
                {!state.isCardioPass && onUpdateRest && (
                  <div className="space-y-2.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-white/55">{tr('Vilotider', 'Rest times')}</div>
                    <StepperRow
                      label={tr('Vila mellan set', 'Rest between sets')}
                      hint="5–120 s"
                      value={settings?.setRest ?? 30}
                      unit="s"
                      min={5}
                      max={120}
                      step={5}
                      onChange={v => onUpdateRest('setRest', v)}
                    />
                    <StepperRow
                      label={tr('Vila mellan övningar', 'Rest between exercises')}
                      hint="5–180 s"
                      value={settings?.exRest ?? 60}
                      unit="s"
                      min={5}
                      max={180}
                      step={5}
                      onChange={v => onUpdateRest('exRest', v)}
                    />
                    {passIds.some(id => exercises[id]?.exitRest !== undefined) && (
                      <StepperRow
                        label={tr("Sidbyte (vänster/höger)", "Side switch (left/right)")}
                        hint="5–120 s"
                        value={settings?.sideRest ?? exercises[passIds.find(id => exercises[id]?.exitRest !== undefined)]?.exitRest ?? settings?.setRest ?? 30}
                        unit="s"
                        min={5}
                        max={120}
                        step={5}
                        onChange={v => onUpdateRest('sideRest', v)}
                      />
                    )}
                  </div>
                )}
                {onUpdateSetting && (
                  <div className={`flex items-center justify-between gap-3 ${!state.isCardioPass && onUpdateRest ? 'border-t border-white/10 pt-3' : ''}`}>
                    <div>
                      <div className="text-xs font-bold text-white/90">{tr('Röstguide', 'Voice guide')}</div>
                      <div className="text-[10px] text-white/55">{tr('Läser upp övning och byte', 'Reads exercises and transitions aloud')}</div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-label={tr('Röstguide', 'Voice guide')}
                      aria-checked={!!settings?.voiceEnabled}
                      onClick={() => onUpdateSetting('voiceEnabled', !settings?.voiceEnabled)}
                      className={`w-11 h-6 rounded-full relative transition-colors border shrink-0 ${settings?.voiceEnabled ? 'bg-sky-500 border-sky-300/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]' : 'bg-white/10 border-white/10'}`}
                    >
                      <span className={`absolute top-[1px] w-5 h-5 bg-white rounded-full shadow-sm transition-all ${settings?.voiceEnabled ? 'right-[1px]' : 'left-[1px]'}`}></span>
                    </button>
                  </div>
                )}
                {notificationRef.current && notificationRef.current.supported() && (
                  <div className="border-t border-white/10 pt-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="text-xs font-bold text-white/90">{tr('Systemavisering', 'System notification')}</div>
                        <div className="text-[10px] text-white/55">{tr('Visar aktuell övning och byte utanför appen', 'Shows current exercise and transitions outside the app')}</div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-label={tr('Systemavisering', 'System notification')}
                        aria-checked={notificationsOn}
                        disabled={notificationBusy}
                        onClick={toggleWorkoutNotifications}
                        className={`w-11 h-6 rounded-full relative transition-colors border shrink-0 disabled:opacity-50 ${notificationsOn ? 'bg-sky-500 border-sky-300/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]' : 'bg-white/10 border-white/10'}`}
                      >
                        <span className={`absolute top-[1px] w-5 h-5 bg-white rounded-full shadow-sm transition-all ${notificationsOn ? 'right-[1px]' : 'left-[1px]'}`}></span>
                      </button>
                    </div>
                    {notificationError && <div role="alert" className="text-[10px] text-amber-300/90 leading-snug">{notificationError}</div>}
                  </div>
                )}
                {strengthHrCap != null && strengthHrAlert && (
                  <div className="border-t border-white/10 pt-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold text-white/90">{tr('Pulsvarning (detta pass)', 'HR cap alert (this session)')}</div>
                      <div className="text-[10px] text-white/55">
                        {hrCapAlertMuted
                          ? tr('Tystad i detta pass · på igen nästa pass', 'Muted for this session · back on next session')
                          : tr(`Diskret ton om pulsen når ${strengthHrCap} bpm`, `Gentle cue if HR reaches ${strengthHrCap} bpm`)}
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-label={tr('Pulsvarning (detta pass)', 'HR cap alert (this session)')}
                      aria-checked={!hrCapAlertMuted}
                      onClick={() => setHrCapAlertMuted(m => !m)}
                      className={`w-11 h-6 rounded-full relative transition-colors border shrink-0 ${!hrCapAlertMuted ? 'bg-sky-500 border-sky-300/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]' : 'bg-white/10 border-white/10'}`}
                    >
                      <span className={`absolute top-[1px] w-5 h-5 bg-white rounded-full shadow-sm transition-all ${!hrCapAlertMuted ? 'right-[1px]' : 'left-[1px]'}`}></span>
                    </button>
                  </div>
                )}
                {hr.status !== 'unsupported' && (
                  <div className="border-t border-white/10 pt-3 space-y-2">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-white/55">{tr('Pulsmätare', 'Heart rate monitor')}</div>
                    <HrConnect hr={hr} />
                  </div>
                )}
              </QuickSettingsModal>

              <header className="relative flex justify-between items-center mb-3 sm:mb-4 shrink-0">
                <div className="flex items-center gap-1.5">
                  <button type="button" onClick={onClose} className="text-[9px] sm:text-[10px] uppercase font-black text-white/65 hover:text-white transition-colors p-2 -ml-2">{tr('Avbryt', 'Cancel')}</button>
                  {!(strengthHrCap != null && hr.status === 'connected') && <HrHeaderButton compact />}
                </div>
                <div className="pointer-events-none absolute left-1/2 -translate-x-1/2 text-center font-mono text-[10px] sm:text-[11px] text-white/60 tracking-widest">{(isExRest && passIds[state.exIdx+1] ? state.exIdx + 2 : state.exIdx + 1)} / {passIds.length}</div>
                
                {/* --- MASTER VOLYM SLIDER + SNABBINSTÄLLNINGAR --- */}
                <div className="flex items-center gap-1.5 sm:gap-2">
                  <svg aria-hidden="true" className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white/55" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072M18.364 5.636a9 9 0 010 12.728M11 5L6 9H2v6h4l5 4V5z" /></svg>
                  <input 
                    type="range" min="0" max="1" step="0.05"
                    aria-label={tr('Huvudvolym', 'Master volume')}
                    aria-valuetext={`${Math.round(masterVolVal * 100)}%`}
                    value={masterVolVal} 
                    onChange={(e) => { 
                      const val = parseFloat(e.target.value); 
                      if (onUpdateSetting) onUpdateSetting('masterVolume', val);
                      if (val > 0) playTone(440, 0.05, (settings?.timerVolume ?? 1) * val); 
                    }} 
                    className="slider-thin w-14 sm:w-20 rounded-lg appearance-none cursor-pointer" 
                  />
                  <GearButton onClick={() => setShowQuickSettings(true)} label={tr("Passinställningar", "Workout settings")} />
                </div>

              </header>
              
              <div className="flex-1 flex flex-col items-center justify-between pb-2 overflow-y-auto scrollbar-hide text-center w-full">
                
                <div className="w-full flex flex-col items-center shrink-0">
                  {state.isCardioPass && (
                    <div className="w-full max-w-[420px] mb-2 px-3 py-1 rounded-full border border-rose-500/30 bg-rose-500/10 text-rose-300 text-[10px] font-bold uppercase tracking-widest text-center animate-pulse">
                        {tr('Z-Cirkel: 7s bytestid', 'Z-Circuit: 7s switch')}
                    </div>
                  )}
                  {strengthHrCap != null && hr.status === 'connected' && (() => {
                    const liveBpm = hr.bpm && hr.ts && Date.now() - hr.ts < 8000 ? hr.bpm : null;
                    const overCap = liveBpm != null && liveBpm >= strengthHrCap;
                    return (
                      <div className={`mb-2 pl-3 ${strengthHrAlert ? 'pr-1.5' : 'pr-3'} py-1 rounded-full border text-[10.5px] font-semibold inline-flex items-center gap-1.5 tabular-nums transition-colors ${overCap ? 'border-amber-400/45 bg-amber-500/15 text-amber-200' : 'border-emerald-400/25 bg-emerald-500/10 text-emerald-100'}`}>
                        <span aria-hidden="true" className={overCap ? 'text-amber-300' : 'text-rose-400'}>♥</span>
                        <span className="font-mono font-bold">{liveBpm != null ? liveBpm : '–'}</span>
                        <span className="opacity-65">/</span>
                        <span className="font-mono">&lt;{strengthHrCap} bpm</span>
                        <span className="text-[9.5px] uppercase tracking-wider opacity-75">
                          · {overCap ? tr('Vila lite', 'Ease up') : tr('ADaPT pulstak', 'ADaPT cap')}
                        </span>
                        {strengthHrAlert && (
                          <button
                            type="button"
                            onClick={() => setHrCapAlertMuted(m => !m)}
                            aria-pressed={hrCapAlertMuted}
                            aria-label={hrCapAlertMuted ? tr('Slå på pulsvarningsljud igen', 'Unmute HR warning sound') : tr('Tysta pulsvarningsljud i detta pass', 'Mute HR warning sound for this session')}
                            title={hrCapAlertMuted ? tr('Tystad i detta pass – tryck för att slå på', 'Muted this session – tap to unmute') : tr('Tysta pulsvarningsljud i detta pass', 'Mute HR warning sound for this session')}
                            className={`ml-0.5 px-1.5 py-0.5 rounded-full inline-flex items-center gap-1 text-[9.5px] font-bold transition-colors ${hrCapAlertMuted ? 'bg-white/15 text-white/75' : 'bg-white/10 text-current hover:bg-white/20'}`}
                          >
                            {hrCapAlertMuted ? (
                              <svg aria-hidden="true" className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" /></svg>
                            ) : (
                              <svg aria-hidden="true" className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072M11 5L6 9H2v6h4l5 4V5z" /></svg>
                            )}
                          </button>
                        )}
                      </div>
                    );
                  })()}
                  <div className={`glass-media w-full max-w-[420px] aspect-[21/9] bg-white/5 rounded-[20px] min-[400px]:rounded-[24px] overflow-hidden mb-3 sm:mb-4 flex items-center justify-center transition-all ${state.phase.includes('REST') || state.phase === PHASES.NOT_STARTED ? 'opacity-55 grayscale-[45%]' : ''}`}>
                    {safeGif ? <img src={safeGif} alt={displayEx?.name || ''} className="w-full h-full object-cover" onError={(e) => { e.target.onerror = null; e.target.src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 600 400'%3E%3Crect width='600' height='400' fill='%231e293b'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%2364748b' font-family='sans-serif' font-size='22'%3EMedia unavailable%3C/text%3E%3C/svg%3E"; }} /> : <div className="text-[9px] sm:text-[10px] font-bold tracking-widest uppercase text-white/45">{tr('Bildfält', 'No image')}</div>}
                  </div>
                  <h2 className={`text-[15px] min-[400px]:text-[17px] sm:text-xl font-bold uppercase tracking-wide leading-snug [text-wrap:balance] mb-1 sm:mb-1.5 ${isExRest ? 'text-sky-300' : 'text-white/95'}`}>{isExRest && passIds[state.exIdx + 1] ? `${tr('NÄSTA', 'NEXT')}: ${displayEx?.name}` : displayEx?.name}</h2>
                  <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[10px] sm:text-[11px] uppercase tracking-[0.14em] mb-1">
                    <span className={`font-black text-sky-300 relative overflow-hidden ${animateSet ? 'animate-shimmer' : ''}`}>Set {displaySetIdx} / {displayEx?.sets || 1}</span>
                    {displayEx?.posture && <>
                      <span className="text-white/35" aria-hidden="true">·</span>
                      <span className="font-semibold text-white/60">{displayEx.posture}</span>
                    </>}
                    {displayEx?.equipment && <>
                      <span className="text-white/35" aria-hidden="true">·</span>
                      <span className={`font-semibold ${displayEx.equipment.color === 'blue' ? 'text-sky-300/85' : 'text-emerald-300/85'}`}>{displayEx.equipment.name}</span>
                    </>}
                  </div>
                  {passHasLoadSlot && (
                    <div className="h-8 mt-0.5 flex items-center justify-center gap-2">
                      {requiresEquipment && !displayEx?.equipment && (
                        <div className="bg-amber-500/10 border border-amber-500/20 px-3 py-1 rounded-full flex items-center gap-1.5"><svg aria-hidden="true" className="w-3 h-3 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 10V3L4 14h7v7l9-11h-7z" /></svg><span className="text-[9px] font-bold uppercase text-amber-300/90 tracking-wider">{tr('Yttre vikt / tungt band', 'External weight / heavy band')}</span></div>
                      )}
                      {displayLoadMode && onRecordLoad && (
                        <button
                          type="button"
                          onClick={() => {
                            if (state.phase === PHASES.WORK && !state.paused) controls.setPaused(true);
                            setShowLoadModal(true);
                          }}
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[10px] font-bold transition-all active:scale-95 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] ${displayLoadLoggedToday ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200 hover:bg-emerald-500/20' : displayLatestLoad ? 'bg-sky-500/12 border-sky-400/30 text-sky-200 hover:bg-sky-500/20' : 'bg-white/[0.06] border-white/12 text-white/65 hover:bg-white/10 hover:text-white/90'}`}
                        >
                          {displayLoadBand && <span aria-hidden="true" className={`w-2.5 h-2.5 rounded-full ring-1 ring-white/30 ${displayLoadBand.dot}`} />}
                          {displayLatestLoad ? (
                            <span>{displayLoadLoggedToday ? tr('Idag', 'Today') : tr('Senast', 'Last')}: {POTS.formatLoad(displayLatestLoad)}</span>
                          ) : (
                            <span>+ {tr('Logga', 'Log')} {displayLoadMode === 'band' ? tr('träningsband', 'band') : displayLoadMode === 'both' ? tr('vikt / band', 'weight / band') : tr('vikt', 'weight')}</span>
                          )}
                          {displayLatestLoad && <span className="text-white/55 text-[9px] uppercase tracking-wider">{displayLoadLoggedToday ? '✓' : `· ${tr('Ändra', 'Edit')}`}</span>}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div ref={timerUiRef} className="flex flex-col items-center justify-center shrink-0 my-2 sm:my-6 flex-1 w-full">
                  <ExerciseRing
                    role="button"
                    tabIndex={0}
                    aria-label={ringAriaLabel}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (e.shiftKey && e.key === 'Enter' && state.phase !== PHASES.NOT_STARTED && !state.paused) {
                          handleSkipSet();
                        } else {
                          handleCenterClick();
                        }
                      }
                    }}
                    onPointerDown={handlePointerDown}
                    onPointerUp={handlePointerUp}
                    onPointerLeave={handlePointerLeave}
                    style={{ touchAction: 'none' }}
                    tone={ringTone}
                    idle={state.phase === PHASES.NOT_STARTED}
                    label={state.paused ? tr("PAUSAD", "PAUSED") : workText}
                    value={state.timeLeft}
                    footer={state.paused ? <span className="text-[min(3vw,0.75rem)] font-bold text-white/60 uppercase tracking-widest">{state.phase === PHASES.WORK && displayEx?.baseReps > 1 ? `Rep ${state.repIdx} / ${state.effReps}` : tr("Tryck Fortsätt", "Tap Resume")}</span> : state.phase === PHASES.WORK ? <span className="text-[min(3vw,0.8rem)] font-bold text-white/65 uppercase tracking-widest">{displayEx?.baseReps > 1 ? `Rep ${state.repIdx} / ${state.effReps}` : tr("Håll ut", "Hold")}</span> : <span className="text-[min(2.5vw,0.7rem)] text-white/65 animate-pulse font-bold uppercase tracking-wider">{state.phase === PHASES.PREPARE ? tr("Starta direkt", "Start now") : (state.phase === PHASES.SET_REST || state.phase === PHASES.EX_REST) && state.timeLeft > 3 ? tr("Hoppa till nedräkning", "Skip to countdown") : tr("Hoppa över vila", "Skip rest")}</span>}
                  />

                  {state.phase === PHASES.NOT_STARTED && (
                    <div className="glass-card w-full max-w-[320px] mt-3.5 px-3.5 py-2.5 rounded-[18px] text-left">
                      <div className="text-[9px] font-bold uppercase tracking-widest text-white/55 mb-1.5">
                        {tr('Redskap för passet', 'Equipment needed')}
                      </div>
                      {passEquipment.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {passEquipment.map(eq => (
                            <span
                              key={eq.name}
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                                eq.color === 'blue'
                                  ? 'bg-sky-500/15 border-sky-400/30 text-sky-200'
                                  : 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200'
                              }`}
                            >
                              {I18N ? I18N.txEquipment(eq.name) : eq.name}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <div className="text-[11px] text-white/60">{tr('Inga redskap behövs', 'No equipment needed')}</div>
                      )}
                    </div>
                  )}

                  {state.phase === PHASES.NOT_STARTED && hr.status !== 'unsupported' && (
                    <div className="w-full max-w-[260px] mt-3">
                      <HrConnect hr={hr} />
                    </div>
                  )}
                  
                  {/* SLIDER FÖR ANTAL VARV BARA INNAN START */}
                  {state.isCardioPass && state.phase === PHASES.NOT_STARTED && (
                    <div className="glass-card w-full max-w-[260px] mt-6 p-4 rounded-[20px] transition-opacity duration-300">
                      <div className="flex justify-between items-center mb-3">
                          <span className="text-[10px] uppercase font-bold text-white/60 tracking-widest">{tr('Antal Varv', 'Rounds')}</span>
                          <span className="text-[14px] font-black text-blue-400">{cirkelVal}</span>
                      </div>
                      <input
                          type="range"
                          aria-label={tr('Antal varv', 'Number of rounds')}
                          min="3"
                          max="6"
                          step="1"
                          value={cirkelVal}
                          onChange={(e) => {
                              if(navigator.vibrate) navigator.vibrate(10);
                              onRoundsChange(parseInt(e.target.value));
                          }}
                          className="w-full bg-white/10 rounded-lg appearance-none cursor-pointer h-1.5 accent-blue-500"
                      />
                      <div className="flex justify-between text-[9px] text-white/55 uppercase font-bold mt-2 px-1" aria-hidden="true">
                          <span>3</span><span>4</span><span>5</span><span>6</span>
                      </div>
                    </div>
                  )}

                </div>

                <div ref={detailsUiRef} className="w-full shrink-0 mt-auto">
                  <div className="flex gap-2 min-[400px]:gap-3 mb-3 sm:mb-4">
                    <button type="button" aria-label={tr('Föregående övning', 'Previous exercise')} onClick={handlePrev} className="glass-btn p-3 min-[400px]:p-4 sm:p-5 rounded-[16px] sm:rounded-[20px] flex-1 text-white/75 hover:text-white hover:bg-white/10 transition-all active:scale-95 text-center text-lg font-bold">{"<"}</button>
                    {state.phase !== PHASES.NOT_STARTED && (
                      <button type="button" onClick={() => controls.setPaused(!state.paused)} className={`p-3 min-[400px]:p-4 sm:p-5 rounded-[16px] sm:rounded-[20px] flex-[2] text-[10px] min-[400px]:text-[11px] sm:text-[12px] font-black uppercase tracking-widest transition-all active:scale-95 text-center ${state.paused ? 'bg-blue-500 text-white border border-blue-300/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_10px_24px_-8px_rgba(59,130,246,0.55)]' : 'glass-btn text-white/80 hover:bg-white/10 hover:text-white'}`}>
                        {state.paused ? tr("▶ Fortsätt", "▶ Resume") : tr("II Pausa", "II Pause")}
                      </button>
                    )}
                    <button type="button" aria-label={tr('Nästa övning', 'Next exercise')} onClick={handleNextExercise} className="glass-btn p-3 min-[400px]:p-4 sm:p-5 rounded-[16px] sm:rounded-[20px] flex-1 text-white/75 hover:text-white hover:bg-white/10 transition-all active:scale-95 text-center text-lg font-bold">{">"}</button>
                  </div>

                  <div
                    role={canExpandCard ? 'button' : undefined}
                    tabIndex={canExpandCard ? 0 : undefined}
                    aria-expanded={canExpandCard ? showDetails : undefined}
                    aria-label={canExpandCard ? tr('Visa eller dölj övningsdetaljer', 'Show or hide exercise details') : undefined}
                    className={`glass-card relative px-4 pt-3.5 sm:px-6 sm:pt-4 rounded-[22px] sm:rounded-[26px] text-left transition-colors ${showDetails ? 'pb-3 sm:pb-4' : 'h-[96px] sm:h-[110px] pb-5 sm:pb-6'} ${canExpandCard ? 'cursor-pointer hover:bg-white/10 active:scale-[0.98]' : ''}`}
                    onClick={() => canExpandCard && setShowDetails(!showDetails)}
                    onKeyDown={(e) => {
                      if (canExpandCard && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        setShowDetails(v => !v);
                      }
                    }}
                  >
                    <p className={`text-[13px] min-[400px]:text-[14px] sm:text-base text-white/85 leading-[1.45] font-medium ${showDetails ? '' : 'line-clamp-3'}`}>{displayEx?.instruction}</p>
                    {displayEx?.details && showDetails && <div className="mt-2.5 sm:mt-3 pt-2.5 sm:pt-3 border-t border-white/10 text-[11px] sm:text-[14px] text-white/65 whitespace-pre-wrap leading-relaxed">{displayEx.details}</div>}
                    {canExpandCard && (
                      <div className={`flex justify-center w-full pointer-events-none ${showDetails ? 'mt-2' : 'absolute bottom-1.5 left-0 right-0'}`}>
                        <svg aria-hidden="true" className={`w-4 h-4 text-white/55 transition-transform duration-300 ${showDetails ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M19 9l-7 7-7-7" /></svg>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        }

  window.ChopUI = Object.assign(window.ChopUI || {}, {
    useWorkoutEngine, NORDIC_PASS_ACCENT, WorkoutCard, WorkoutView
  });
})();
