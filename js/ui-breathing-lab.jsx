/*
 * Breathing RFA test, custom pace editor, and resonance lab views.
 * Exports BreathingRfaView, BreathingCustomView, and BreathingLabView onto window.ChopUI._breathing.
 */
(function () {
  const { useState, useEffect, useRef, useMemo, useCallback } = React;
  const DSP = window.BreathingDSP;
  const BP = window.BreathingProtocols;
  const {
    COLORS, BTN_PRIMARY, BTN_SECONDARY, BTN_GHOST,
    BackIcon, FlowHeader, Notice,
    fmt, fmtDate, tr, useScreenWakeLock, useHrMonitor, HrConnect, HrHeaderButton, useDialogA11y, askConfirm
  } = window.ChopUI;
  const {
    POSTURE_OPTS, AUDIO_MODES, postureLabel, formatPaceShort, formatBpmNum,
    isContinuousAudioMode, audioModeLabel, nextAudioMode,
    formatBreathNotifTime, breathNotifPhaseLabel, breathNotifPhaseArrow,
    breathWaveDots, formatPaceRhythmCompact, smoothCurveValues
  } = window.BreathingHelpers;
  const {
    createBreathAudio, vibratePhase,
    isNativeBgHandlingAudio, isNativeBleBuffering, createBlePacketDeduper, setNativeBreathingSessionDuck,
    clearNativeBlePackets, drainNativeBlePackets, startDualTicker
  } = window.BreathingAudio;
  const {
    AudioModePicker, useBreathingNotifications, SparklineSvg, MetricsGuideBox,
    LiveWaveSvg, BreathOrb, SensorStatusPill, TrendChartSvg
  } = window.ChopUI._breathing;

  // ---------- GUIDAT RESONANSFREKVENSTEST (RFA) ----------
  function BreathingRfaView({
    state, initialMode, initialPosture, volume, onSaveResult, onOpenMechanics, onBack, notificationsEnabled = true, vibrateAlerts = false
  }) {
    const hr = useHrMonitor();
    const breathNotif = useBreathingNotifications(notificationsEnabled);
    const [rfaMode, setRfaMode] = useState(initialMode || (state.rfResult ? 'quick' : 'full'));
    const [posture, setPosture] = useState(initialPosture || (state.prefs && state.prefs.defaultPosture) || 'supine');
    const [ieStyle, setIeStyle] = useState((state.prefs && state.prefs.ieStyle) || '40:60');
    const [heightCm, setHeightCm] = useState('');
    const [sex, setSex] = useState('skip');
    const [medNote, setMedNote] = useState('');
    const [audioMode, setAudioMode] = useState((state.prefs && state.prefs.audioMode) || 'chime');
    const [haptics, setHaptics] = useState(!(state.prefs && state.prefs.haptics === false));
    const [zenMode, setZenMode] = useState(!!(state.prefs && state.prefs.zenMode));

    // Körningstillstånd: 'setup' | 'warmup' | 'step' | 'pause' | 'post_coarse' | 'results'
    const [phaseView, setPhaseView] = useState('setup');
    const [steps, setSteps] = useState([]);
    const [stepIdx, setStepIdx] = useState(0);
    const [warmupSec, setWarmupSec] = useState(60);
    const [elapsedSec, setElapsedSec] = useState(0);
    const [evalState, setEvalState] = useState(null);
    const [baselineHr, setBaselineHr] = useState(null);
    const [lockedTier, setLockedTier] = useState('none');
    const [epochs, setEpochs] = useState([]);
    const [pendingEpochRaw, setPendingEpochRaw] = useState(null);
    const [selectedComfort, setSelectedComfort] = useState(null);
    const [hasExtended45, setHasExtended45] = useState(false);
    const [hasRefined, setHasRefined] = useState(false);
    const [chosenRateBpm, setChosenRateBpm] = useState(null);

    const audioRef = useRef(null);
    const rafRef = useRef(null);
    const startTsRef = useRef(0);
    const lastPhaseRef = useRef(null);
    const lastPacketSeqRef = useRef(hr.packetSeq || 0);
    const stepPacketsRef = useRef([]);
    const stepRrRef = useRef([]);
    const stepBpmRef = useRef([]);
    const stepContactTotalRef = useRef(0);
    const stepContactLostRef = useRef(0);

    useScreenWakeLock(phaseView === 'warmup' || phaseView === 'step' || phaseView === 'pause');

    useEffect(() => {
      audioRef.current = createBreathAudio();
      return () => {
        if (audioRef.current) audioRef.current.dispose();
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
      };
    }, []);

    const hasuoEst = useMemo(() => {
      const h = Number(heightCm);
      if (!isFinite(h) || h < 120 || h > 220) return null;
      return DSP.estimateRfByHeight(h, sex === 'skip' ? null : sex);
    }, [heightCm, sex]);

    const previewPlan = useMemo(() => BP.buildRfaPlan({
      mode: rfaMode,
      ieStyle,
      centerBpm: rfaMode === 'full' ? hasuoEst : null,
      savedRfBpm: state.rfResult ? state.rfResult.bpm : 6.0
    }), [rfaMode, ieStyle, hasuoEst, state.rfResult]);

    const ranked = useMemo(() => DSP.rankCandidates(epochs), [epochs]);

    const ingestRfaPacket = useCallback((relSec, pkt) => {
      if (!pkt) return;
      stepPacketsRef.current.push({
        bpm: pkt.bpm,
        hasRR: pkt.hasRR,
        rrMs: pkt.rrMs,
        rr: pkt.rr,
        contact: pkt.contact,
        tSec: relSec
      });
      stepContactTotalRef.current++;
      if (pkt.contact === false) stepContactLostRef.current++;
      if (pkt.bpm > 0) stepBpmRef.current.push({ tSec: relSec, bpm: pkt.bpm });
      if (pkt.hasRR && Array.isArray(pkt.rrMs) && pkt.rrMs.length) {
        for (let i = 0; i < pkt.rrMs.length; i++) stepRrRef.current.push(pkt.rrMs[i]);
      }
    }, []);

    const bleDeduperRef = useRef(null);
    if (!bleDeduperRef.current) bleDeduperRef.current = createBlePacketDeduper();

    const drainRfaBackgroundBle = useCallback(() => {
      if (!startTsRef.current) return;
      drainNativeBlePackets((tsMs, parsed, rawB64) => {
        if (bleDeduperRef.current && !bleDeduperRef.current.acceptDrained(tsMs, rawB64)) return;
        const relSec = Math.max(0, (tsMs - startTsRef.current) / 1000);
        ingestRfaPacket(relSec, parsed);
      });
    }, [ingestRfaPacket]);

    // Samla BLE-paket under warmup och aktiva RFA-steg
    useEffect(() => {
      if (phaseView !== 'warmup' && phaseView !== 'step') {
        lastPacketSeqRef.current = hr.packetSeq || 0;
        return;
      }
      if (!hr || hr.status !== 'connected') return;
      if (hr.packetSeq && hr.packetSeq !== lastPacketSeqRef.current) {
        lastPacketSeqRef.current = hr.packetSeq;
        if (isNativeBleBuffering()) return;
        if (bleDeduperRef.current && !bleDeduperRef.current.acceptLive(hr.ts, hr.rawPacket)) return;
        const relSec = Math.max(0, (Date.now() - startTsRef.current) / 1000);
        ingestRfaPacket(relSec, {
          bpm: hr.bpm,
          hasRR: hr.hasRR,
          rrMs: hr.rrMs,
          rr: hr.rr,
          contact: hr.contact
        });
      }
    }, [phaseView, hr.status, hr.packetSeq, hr.ts, hr.rawPacket, hr.bpm, hr.hasRR, hr.rrMs, hr.rr, hr.contact, ingestRfaPacket]);

    const resetCollectors = useCallback(() => {
      clearNativeBlePackets();
      if (bleDeduperRef.current) bleDeduperRef.current.reset();
      stepPacketsRef.current = [];
      stepRrRef.current = [];
      stepBpmRef.current = [];
      stepContactTotalRef.current = 0;
      stepContactLostRef.current = 0;
      lastPacketSeqRef.current = hr.packetSeq || 0;
      lastPhaseRef.current = null;
    }, [hr.packetSeq]);

    const beginStep = useCallback((idx, stepsArr) => {
      resetCollectors();
      setStepIdx(idx);
      setElapsedSec(0);
      setSelectedComfort(null);
      setPendingEpochRaw(null);
      startTsRef.current = Date.now();
      const targetStep = (stepsArr || steps)[idx];
      if (targetStep) setEvalState(BP.evaluateBreathPhase(0, targetStep.pace));
      setPhaseView('step');
    }, [resetCollectors, steps]);

    const finishWarmup = useCallback(() => {
      drainRfaBackgroundBle();
      const probe = DSP.detectSensorTier(stepPacketsRef.current);
      setLockedTier(probe.tier);
      const bpms = stepBpmRef.current.map(b => b.bpm);
      setBaselineHr(bpms.length >= 3 ? Math.round((bpms.reduce((a, b) => a + b, 0) / bpms.length) * 10) / 10 : null);
      beginStep(0, steps);
    }, [beginStep, steps, drainRfaBackgroundBle]);

    const completeActiveStep = useCallback(() => {
      if (audioRef.current) audioRef.current.stopTone();
      drainRfaBackgroundBle();
      const curStep = steps[stepIdx];
      const wallMs = Date.now() - startTsRef.current;
      const probe = DSP.detectSensorTier(stepPacketsRef.current);
      const tier = probe.tier !== 'none' ? probe.tier : lockedTier;
      if (tier !== 'none' && lockedTier === 'none') setLockedTier(tier);
      const contactLostPct = stepContactTotalRef.current
        ? (stepContactLostRef.current / stepContactTotalRef.current) * 100
        : 0;

      setPendingEpochRaw({
        rateBpm: curStep.rateBpm,
        pacerCycleSec: curStep.pace.cycleSec,
        trimSec: curStep.trimSec,
        rrMs: stepRrRef.current.slice(),
        bpmSamples: stepBpmRef.current.slice(),
        wallMs,
        baselineHr,
        sensorTier: tier,
        contactLostPct
      });
      setSelectedComfort(null);
      setElapsedSec(0);
      startTsRef.current = Date.now();
      setPhaseView('pause');
    }, [steps, stepIdx, lockedTier, baselineHr, drainRfaBackgroundBle]);

    const rfaPulseRef = useRef(null);
    rfaPulseRef.current = (hr && hr.status === 'connected' && hr.contact !== false && hr.bpm) ? hr.bpm : null;

    const duckOtherAudio = !(state.prefs && state.prefs.duckOtherAudio === false);

    // Synka aktivt RFA-steg eller uppvärmning till Android Foreground Service & webbnotiser
    useEffect(() => {
      const shouldDuck = phaseView === 'step' && duckOtherAudio && audioMode !== 'off' && volume > 0.005;
      setNativeBreathingSessionDuck(shouldDuck);
      return () => setNativeBreathingSessionDuck(false);
    }, [phaseView, duckOtherAudio, audioMode, volume]);

    useEffect(() => {
      if (phaseView !== 'warmup' && phaseView !== 'step' && phaseView !== 'pause') {
        breathNotif.stop();
        return;
      }
      const curStep = steps[stepIdx];
      const nowMs = Date.now();
      const curElapsed = Math.max(0, (nowMs - startTsRef.current) / 1000);
      const lang = (window.I18N && window.I18N.locale) ? window.I18N.locale() : 'sv-SE';
      const buildPacePayload = (bp, originSec) => (bp ? {
        pattern: bp.pattern || 'standard',
        inhaleSec: bp.inhaleSec,
        inhale2Sec: bp.inhale2Sec || 0,
        holdInSec: bp.holdInSec || 0,
        exhaleSec: bp.exhaleSec,
        holdOutSec: bp.holdOutSec || 0,
        bpm: bp.bpm,
        cycleOriginSec: originSec
      } : null);
      const segs = [];
      let acc = 0;
      const startStepIdx = phaseView === 'warmup' ? 0 : (phaseView === 'pause' ? stepIdx + 1 : stepIdx);
      if (phaseView === 'warmup') {
        segs.push({
          start: 0,
          seconds: warmupSec,
          phase: tr('Baslinje', 'Baseline'),
          target: tr('Andas naturligt', 'Breathe naturally'),
          pace: null
        });
        acc += warmupSec;
      } else if (phaseView === 'pause' && curStep) {
        const pDur = curStep.pauseSec || 15;
        segs.push({
          start: 0,
          seconds: pDur,
          phase: tr('Kort paus', 'Short pause'),
          target: tr('Andas naturligt', 'Breathe naturally'),
          pace: null
        });
        acc += pDur;
      }
      for (let i = startStepIdx; i < steps.length; i++) {
        const st = steps[i];
        if (!st || !st.pace) continue;
        segs.push({
          start: acc,
          seconds: st.durationSec,
          phase: `${formatBpmNum(st.pace.bpm)} /min (${i + 1}/${steps.length})`,
          target: formatPaceRhythmCompact(st.pace),
          pace: buildPacePayload(st.pace, acc)
        });
        acc += st.durationSec;
        if (i < steps.length - 1 && st.pauseSec > 0) {
          segs.push({
            start: acc,
            seconds: st.pauseSec,
            phase: tr('Kort paus', 'Short pause'),
            target: tr('Andas naturligt', 'Breathe naturally'),
            pace: null
          });
          acc += st.pauseSec;
        }
      }
      if (!segs.length) return;
      breathNotif.syncPlan({
        running: true,
        mode: 'breathing',
        activity: tr('Resonanstest', 'Resonance test'),
        lang,
        offset: curElapsed,
        resumedAt: nowMs,
        totalSec: acc,
        pulse: rfaPulseRef.current,
        muted: audioMode === 'off' || volume <= 0.005,
        voiceMuted: true,
        hrAlerts: false,
        audioMode,
        duckOtherAudio,
        volume,
        haptics,
        vibrateAlerts: !!vibrateAlerts,
        rhythmLabel: (curStep && curStep.pace) ? formatPaceRhythmCompact(curStep.pace) : '',
        pace: null,
        segments: segs
      });
    }, [phaseView, steps, stepIdx, warmupSec, audioMode, duckOtherAudio, haptics, volume, vibrateAlerts, breathNotif.syncPlan, breathNotif.stop]);

    // Timer-loop för warmup, aktivt steg och 15s paus (60 fps i förgrund + 120 ms bakgrunds-ticker)
    useEffect(() => {
      if (phaseView !== 'warmup' && phaseView !== 'step' && phaseView !== 'pause') {
        if (audioRef.current) audioRef.current.stopTone();
        return;
      }
      const curStep = steps[stepIdx];
      const targetDur = phaseView === 'warmup'
        ? warmupSec
        : phaseView === 'step'
          ? (curStep ? curStep.durationSec : 105)
          : (curStep ? curStep.pauseSec : 15);

      let lastNotifKey = '';
      const tick = () => {
        const el = (Date.now() - startTsRef.current) / 1000;
        const pulseVal = rfaPulseRef.current;
        if (phaseView === 'warmup') {
          if (el >= targetDur) {
            finishWarmup();
            return false;
          }
          setElapsedSec(el);
          const remSec = Math.max(0, targetDur - el);
          const notifKey = `rfa-warmup|${Math.ceil(remSec)}|${pulseVal ?? 'none'}`;
          if (notifKey !== lastNotifKey) {
            lastNotifKey = notifKey;
            breathNotif.update({
              key: notifKey,
              title: tr('Resonanstest · Baslinje', 'Resonance test · Baseline'),
              body: `${tr('Andas naturligt', 'Breathe naturally')} · ${formatBreathNotifTime(remSec)} ${tr('kvar', 'left')}` + (pulseVal ? `\n♥ ${pulseVal} bpm` : ''),
              pulse: pulseVal
            });
          }
        } else if (phaseView === 'step' && curStep) {
          if (el >= targetDur) {
            completeActiveStep();
            return false;
          }
          setElapsedSec(el);
          const ev = BP.evaluateBreathPhase(el, curStep.pace);
          setEvalState(ev);
          const nativeBgAudio = isNativeBgHandlingAudio(breathNotif.isNativeActiveRef.current);
          if (ev.phase !== lastPhaseRef.current) {
            lastPhaseRef.current = ev.phase;
            if (!nativeBgAudio) {
              if (audioRef.current) audioRef.current.playPhaseCue(audioMode, ev.phase, volume);
              vibratePhase(ev.phase, haptics);
            }
          }
          if (!nativeBgAudio && isContinuousAudioMode(audioMode) && audioRef.current) {
            audioRef.current.updateContinuous(audioMode, ev.phase, ev.orbScale, ev.phaseProgress, volume);
          } else if (audioRef.current) {
            audioRef.current.stopTone();
          }
          const remSec = Math.max(0, targetDur - el);
          const phaseSecLeft = Math.max(1, Math.ceil(ev.phaseRemainingSec || 0));
          const notifKey = `rfa-${stepIdx}|${ev.phase}|${phaseSecLeft}|${Math.ceil(remSec)}|${pulseVal ?? 'none'}`;
          if (notifKey !== lastNotifKey) {
            lastNotifKey = notifKey;
            breathNotif.update({
              key: notifKey,
              title: `${breathNotifPhaseArrow(ev.phase)} ${breathNotifPhaseLabel(ev.phase)} (${phaseSecLeft}s) · ${tr(`Test ${stepIdx + 1}/${steps.length}`, `Test ${stepIdx + 1}/${steps.length}`)}`,
              body: `${breathWaveDots(ev.orbScale)} · ${formatBpmNum(curStep.pace.bpm)} /min · ${formatBreathNotifTime(remSec)} ${tr('kvar', 'left')}` + (pulseVal ? `\n♥ ${pulseVal} bpm` : ''),
              pulse: pulseVal
            });
          }
        } else if (phaseView === 'pause') {
          setElapsedSec(Math.min(targetDur, el));
        }
        return true;
      };

      const onVisibilityHide = () => {
        if (breathNotif.isNativeActiveRef.current && audioRef.current) {
          audioRef.current.stopTone();
        }
      };

      const onVisibilityResume = () => {
        drainRfaBackgroundBle();
        if (phaseView === 'step' && curStep && breathNotif.isNativeActiveRef.current) {
          const el = Math.max(0, (Date.now() - startTsRef.current) / 1000);
          if (el < targetDur) {
            lastPhaseRef.current = BP.evaluateBreathPhase(el, curStep.pace).phase;
          }
        }
      };

      return startDualTicker(tick, onVisibilityResume, 120, onVisibilityHide);
    }, [phaseView, steps, stepIdx, warmupSec, audioMode, haptics, volume, finishWarmup, completeActiveStep, drainRfaBackgroundBle]);

    const startRfa = () => {
      breathNotif.ensureEnabled();
      const plan = BP.buildRfaPlan({
        mode: rfaMode,
        ieStyle,
        centerBpm: rfaMode === 'full' ? hasuoEst : null,
        savedRfBpm: state.rfResult ? state.rfResult.bpm : 6.0
      });
      setSteps(plan.steps);
      setWarmupSec(plan.warmupSec);
      setEpochs([]);
      setHasExtended45(false);
      setHasRefined(false);
      setChosenRateBpm(null);
      resetCollectors();
      setElapsedSec(0);
      startTsRef.current = Date.now();
      setPhaseView('warmup');
    };

    const commitComfortAndAdvance = (comfortVal, finishEarly = false) => {
      const raw = pendingEpochRaw;
      let nextEpochs = epochs;
      if (raw) {
        const analyzed = DSP.analyzeEpoch(Object.assign({}, raw, { comfort: comfortVal }));
        // Ersätt ev. tidigare analys av samma frekvens eller lägg till ny
        nextEpochs = epochs.filter(e => e.rateBpm !== analyzed.rateBpm).concat([analyzed]);
        setEpochs(nextEpochs);
      }
      setPendingEpochRaw(null);

      if (finishEarly || stepIdx >= steps.length - 1) {
        const preliminary = DSP.rankCandidates(nextEpochs);
        if (preliminary.winner) setChosenRateBpm(preliminary.winner.rateBpm);
        // Erbjud valfri 4.5-koll eller finjustering (+/- 0.25) om fullt läge och inte redan finjusterat
        if (!finishEarly && rfaMode === 'full' && !hasRefined && preliminary.winner && preliminary.sensorTier !== 'none') {
          setPhaseView('post_coarse');
        } else {
          setPhaseView('results');
        }
      } else {
        beginStep(stepIdx + 1, steps);
      }
    };

    const runExtra45 = () => {
      const extra = { rateBpm: 4.5, pace: BP.paceFromBpm(4.5, ieStyle), durationSec: 105, trimSec: 25, pauseSec: 15 };
      const nextSteps = steps.concat([extra]);
      setSteps(nextSteps);
      setHasExtended45(true);
      beginStep(nextSteps.length - 1, nextSteps);
    };

    const runFineTune = () => {
      const w = ranked.winner ? ranked.winner.rateBpm : 6.0;
      const fine = BP.buildRefineSteps(w, ieStyle).filter(s => !epochs.some(e => e.rateBpm === s.rateBpm));
      if (!fine.length) {
        setPhaseView('results');
        return;
      }
      const startAt = steps.length;
      const nextSteps = steps.concat(fine);
      setSteps(nextSteps);
      setHasRefined(true);
      beginStep(startAt, nextSteps);
    };

    const saveChosenResult = () => {
      const rate = chosenRateBpm || (ranked.winner && ranked.winner.rateBpm) || 6.0;
      const isWinner = ranked.winner && ranked.winner.rateBpm === rate;
      if (onSaveResult) {
        onSaveResult({
          mode: rfaMode,
          bpm: rate,
          ieStyle,
          posture,
          sensorTier: ranked.sensorTier,
          sensorName: hr.deviceName || null,
          confidence: ranked.confidence,
          watchOverSmoothed: ranked.watchOverSmoothed,
          baselineHr,
          medicationNote: medNote,
          chosenRole: isWinner ? 'winner' : 'custom_choice',
          candidates: ranked.ranked
        });
      }
      onBack();
    };

    const curStep = steps[stepIdx];

    return (
      <div className="h-full flex flex-col p-4 sm:p-6 overflow-hidden text-left w-full mx-auto">
        <FlowHeader
          onBack={async () => {
            if (phaseView === 'step' || phaseView === 'warmup' || phaseView === 'pause') {
              const ok = await askConfirm({
                title: tr('Avbryta resonanstestet?', 'Cancel resonance test?'),
                message: tr('Pågående testdata sparas inte.', 'Current test progress will not be saved.'),
                confirmLabel: tr('Avbryt test', 'Cancel test'),
                tone: 'danger'
              });
              if (!ok) return;
            }
            if (audioRef.current) audioRef.current.stopTone();
            onBack();
          }}
          center={tr('Hitta ditt lugna tempo', 'Find Your Pace')}
          right={
            phaseView === 'step'
              ? `${stepIdx + 1} / ${steps.length}`
              : phaseView === 'warmup'
                ? tr('Baslinje', 'Baseline')
                : `~${previewPlan.estMinutes} min`
          }
        />

        {/* STAGE A: SETUP */}
        {phaseView === 'setup' && (
          <div className="flex-1 overflow-y-auto scrollbar-hide space-y-3.5 pb-4">
            {/* Sensorstatus */}
            <div className="glass-card rounded-[22px] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[10px] font-bold uppercase tracking-widest text-sky-300">
                  {tr('Pulssensor', 'Heart-Rate Sensor')}
                </div>
                {hr.status !== 'connected' && <HrConnect hr={hr} compact />}
              </div>
              <SensorStatusPill hr={hr} tier={hr.hasRR ? 'rr' : (hr.status === 'connected' ? 'bpm' : 'none')} zenMode={false} connectable={false} />
              <p className="text-[11px] text-white/55 leading-relaxed">
                {hr.status === 'connected' && hr.hasRR
                  ? tr('bröstband med RR-intervall upptäckt (t.ex. Polar H10). Ger högst noggrannhet i resonanstestet.', 'chest strap with RR intervals detected (e.g. Polar H10). Provides the highest accuracy for the pace check.')
                  : hr.status === 'connected'
                    ? tr('Sensorn skickar 1 Hz puls utan RR-intervall (vanligt för smartklockor). Appen kör uppskattat pulsvågsläge och varnar ärligt om klockan jämnar ut för hårt.', 'Sensor streams 1 Hz BPM without RR intervals (typical for smartwatches). App runs Estimated HR-Wave Mode and warns honestly if watch smoothing is too heavy.')
                    : tr('Koppla gärna ditt Polar H10 / pulsband för rytmspårning med pulssensor. Utan sensor kan du ändå köra testet med komfort- och längduppskattning.', 'Connect your Polar H10 / chest strap for sensor rhythm tracking. Without a sensor you can still run a height- & comfort-guided pace check.')}
              </p>
            </div>

            {/* Mjuk påminnelse om mekanikträning */}
            {!state.mechanicsDoneAt && (
              <div className="rounded-[20px] bg-sky-500/10 border border-sky-400/25 p-3.5 flex items-center justify-between gap-3">
                <div className="text-[11px] text-sky-100 leading-relaxed">
                  <strong className="block text-xs text-white">{tr('Rekommenderas första gången', 'Recommended first time')}</strong>
                  {tr('Gör gärna den 5-minuters guidade andningsträningen först för att hitta lätta, bekväma andetag innan du testar tempo.', 'Try the 5-min guided Breathing Lesson first to settle into light, comfortable breaths before finding your pace.')}
                </div>
                <button type="button" onClick={onOpenMechanics} className="shrink-0 px-3 py-2 rounded-xl bg-sky-500/25 border border-sky-400/40 text-[11px] font-bold text-white active:scale-95 transition-all">
                  {tr('Starta 5 min', 'Start 5 min')}
                </button>
              </div>
            )}

            {/* Testläge */}
            <div className="glass-card rounded-[22px] p-4 space-y-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-white/40 mb-1.5">{tr('Testtyp', 'Test mode')}</div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRfaMode('full')}
                    className={`p-3 rounded-2xl border text-left transition-all ${rfaMode === 'full' ? 'bg-sky-500/20 border-sky-400/45 text-white' : 'bg-white/[0.03] border-white/10 text-white/55'}`}
                  >
                    <div className="text-xs font-bold">{tr('Fullständigt test', 'Full guided test')}</div>
                    <div className="text-[10px] opacity-70 mt-0.5">{tr('5 tempon · ~10–12 min', '5 paces · ~10–12 min')}</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRfaMode('quick')}
                    className={`p-3 rounded-2xl border text-left transition-all ${rfaMode === 'quick' ? 'bg-sky-500/20 border-sky-400/45 text-white' : 'bg-white/[0.03] border-white/10 text-white/55'}`}
                  >
                    <div className="text-xs font-bold">{tr('Snabb återkoll', 'Quick re-check')}</div>
                    <div className="text-[10px] opacity-70 mt-0.5">{tr('3 tempon · ~5 min', '3 paces · ~5 min')}</div>
                  </button>
                </div>
              </div>

              {/* Position */}
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-white/40 mb-1.5">{tr('Position (sparas med resultatet)', 'Posture (saved with result)')}</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {POSTURE_OPTS.slice(0, 3).map(o => (
                    <button
                      key={o.value}
                      type="button"
                      onClick={() => setPosture(o.value)}
                      className={`py-2 px-2 rounded-xl border text-[11px] font-bold ${posture === o.value ? 'bg-sky-500/20 border-sky-400/45 text-white' : 'bg-white/[0.03] border-white/10 text-white/55'}`}
                    >
                      <div>{tr(o.sv, o.en)}</div>
                      <div className="text-[9px] opacity-60 font-normal">{tr(o.hintSv, o.hintEn)}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* I:E-stil */}
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-white/40 mb-1.5">{tr('In-/utandningsförhållande', 'Inhale / exhale ratio')}</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {['40:60', '45:55', '50:50'].map(k => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setIeStyle(k)}
                      className={`py-2 px-2 rounded-xl border text-[11px] font-bold ${ieStyle === k ? 'bg-sky-500/20 border-sky-400/45 text-white' : 'bg-white/[0.03] border-white/10 text-white/55'}`}
                    >{k}</button>
                  ))}
                </div>
              </div>

              {/* Valfri längduppskattning (Hasuo 2023) & medicinnotering */}
              <details className="rounded-2xl bg-white/[0.03] border border-white/10 px-3 py-2.5 text-xs">
                <summary className="cursor-pointer font-bold text-white/65 list-none flex justify-between items-center">
                  <span>{tr('Valfritt: längd (startgissning) & anteckning', 'Optional: height (smart center) & session note')}</span>
                  <span className="text-white/40">▾</span>
                </summary>
                <div className="mt-3 space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] text-white/45 mb-1">{tr('Längd (cm)', 'Height (cm)')}</label>
                      <input
                        type="number"
                        min="120"
                        max="220"
                        placeholder={tr('Valfritt (cm)', 'Optional (cm)')}
                        value={heightCm}
                        onChange={e => setHeightCm(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-black/30 border border-white/15 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-white/45 mb-1">{tr('Biologiskt kön (Hasuo)', 'Sex (Hasuo formula)')}</label>
                      <select
                        value={sex}
                        onChange={e => setSex(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-xl bg-slate-900 border border-white/15 text-xs text-white"
                      >
                        <option value="skip">{tr('Hoppa över', 'Skip')}</option>
                        <option value="female">{tr('Kvinna', 'Female')}</option>
                        <option value="male">{tr('Man', 'Male')}</option>
                      </select>
                    </div>
                  </div>
                  {hasuoEst != null && (
                    <div className="text-[11px] text-sky-300">
                      {tr(`Uppskattad startpunkt: ~${hasuoEst.toFixed(1)} /min (testet centreras runt detta)`, `Estimated center: ~${hasuoEst.toFixed(1)} /min (scan centered here)`)}
                    </div>
                  )}
                  <div>
                    <label className="block text-[10px] text-white/45 mb-1">{tr('Kontextnotering (valfri etikett)', 'Context note (optional)')}</label>
                    <input
                      type="text"
                      maxLength={80}
                      placeholder={tr('t.ex. morgon, vilodag, efter promenad', 'e.g. morning, rest day, after a walk')}
                      value={medNote}
                      onChange={e => setMedNote(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-black/30 border border-white/15 text-xs text-white"
                    />
                  </div>
                </div>
              </details>

              <div className="text-[11px] text-white/50">
                {tr('Tempon som testas:', 'Paces to test:')}{' '}
                <span className="font-mono text-white/80">{previewPlan.steps.map(s => s.rateBpm.toFixed(1)).join(' → ')} /min</span>
              </div>
            </div>

            <Notice tone="amber">
              {tr(
                'Andas lätt och tyst genom näsan under hela testet. Känns ett långsammare tempo jobbigt eller ger yrsel – tryck "För långsamt – avsluta" så räknar vi på de tempon du redan testat.',
                'Breathe lightly and quietly through your nose throughout. If a slower pace feels air-hungry or dizzy, tap "Too slow — finish now" to score the paces already completed.'
              )}
            </Notice>
          </div>
        )}

        {/* STAGE B: WARM-UP BASELINE */}
        {phaseView === 'warmup' && (
          <div className="flex-1 flex flex-col items-center justify-center text-center space-y-5 px-2">
            <SensorStatusPill hr={hr} tier={DSP.detectSensorTier(stepPacketsRef.current).tier} zenMode={zenMode} />
            <div className="w-40 h-40 rounded-full bg-sky-500/10 border border-sky-400/35 flex flex-col items-center justify-center">
              <div className="text-[10px] font-bold uppercase tracking-widest text-sky-300">{tr('Baslinje', 'Baseline')}</div>
              <div className="text-4xl font-extralight font-mono tabular-nums text-white mt-1">
                {fmt(Math.max(0, warmupSec - elapsedSec))}
              </div>
            </div>
            <div className="max-w-xs space-y-1.5">
              <h2 className="text-base font-bold text-white">{tr('Andas helt naturligt', 'Breathe completely naturally')}</h2>
              <p className="text-xs text-white/55 leading-relaxed">
                {tr(
                  'Vi mäter din vilopuls och kontrollerar sensorkvalitet innan första tempot börjar. Ligg stilla med avslappnade axlar.',
                  'Measuring your resting baseline and verifying sensor signal quality before the first pace begins. Rest quietly with relaxed shoulders.'
                )}
              </p>
            </div>
            {elapsedSec >= 15 && (
              <button type="button" onClick={finishWarmup} className="px-4 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-bold text-white/75 hover:bg-white/15">
                {tr('Hoppa vidare till steg 1 →', 'Start pace 1 now →')}
              </button>
            )}
          </div>
        )}

        {/* STAGE C: ACTIVE RATE STEP */}
        {phaseView === 'step' && curStep && (
          <div className="flex-1 flex flex-col justify-between overflow-y-auto scrollbar-hide pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SensorStatusPill hr={hr} tier={lockedTier} zenMode={zenMode} />
              <button type="button" onClick={() => setZenMode(v => !v)} className={`px-2.5 py-1 rounded-full border text-[10px] font-bold ${zenMode ? 'bg-violet-500/20 border-violet-400/40 text-violet-200' : 'bg-white/[0.07] border-white/10 text-white/70'}`}>
                {zenMode ? 'Zen' : tr('Dölj puls', 'Hide HR')}
              </button>
            </div>

            <div className="text-center mt-1">
              <div className="text-[11px] font-black uppercase tracking-widest text-sky-300">
                {tr(`Tempo ${stepIdx + 1} av ${steps.length} · ${formatBpmNum(curStep.rateBpm)} /min`, `Pace ${stepIdx + 1} of ${steps.length} · ${formatBpmNum(curStep.rateBpm)} /min`)}
              </div>
              <div className="text-[11px] text-white/50 mt-0.5">
                {elapsedSec < curStep.trimSec
                  ? tr('Stabiliserar rytmen…', 'Settling into rhythm…')
                  : tr('Mäter resonansvåg… andas lätt & tyst', 'Measuring resonance wave… keep breaths light & quiet')}
              </div>
            </div>

            <BreathOrb evalState={evalState} pace={curStep.pace} />

            <div className="space-y-1.5">
              <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${elapsedSec < curStep.trimSec ? 'bg-amber-400/80' : 'bg-emerald-400'}`}
                  style={{ width: `${Math.min(100, (elapsedSec / curStep.durationSec) * 100)}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] font-mono text-white/45 tabular-nums">
                <span>{fmt(elapsedSec)}</span>
                <span>{tr('Kvar:', 'Left:')} {fmt(Math.max(0, curStep.durationSec - elapsedSec))}</span>
              </div>
            </div>
          </div>
        )}

        {/* STAGE D: 15s NATURAL PAUSE + COMFORT TAG */}
        {phaseView === 'pause' && curStep && (
          <div className="flex-1 flex flex-col justify-center space-y-4 pb-4">
            <div className="glass-card rounded-[24px] p-5 text-center space-y-3">
              <div className="text-[10px] font-bold uppercase tracking-widest text-emerald-300">
                {tr(`Tempo ${formatBpmNum(curStep.rateBpm)} /min klart · naturlig vila`, `Pace ${formatBpmNum(curStep.rateBpm)} /min done · natural rest`)}
              </div>
              <div className="text-3xl font-extralight font-mono tabular-nums text-white">
                {fmt(Math.max(0, (curStep.pauseSec || 15) - elapsedSec))}
              </div>
              <p className="text-xs text-white/60">
                {tr('Andas helt naturligt i några sekunder. Hur kändes det här tempot?', 'Breathe naturally for a few seconds. How did that pace feel?')}
              </p>

              <div className="grid grid-cols-1 gap-2 pt-2 text-left">
                {[
                  { val: 'comfortable', sv: 'Bekvämt & avslappnat', en: 'Comfortable & relaxed', cls: 'bg-emerald-500/15 border-emerald-400/40 text-emerald-100' },
                  { val: 'effortful',   sv: 'Lite ansträngande men okej', en: 'Slightly effortful but okay', cls: 'bg-amber-500/15 border-amber-400/40 text-amber-100' },
                  { val: 'uncomfortable', sv: 'Lufthunger / yr / obehagligt (uteslut)', en: 'Air-hungry / dizzy / uncomfortable (exclude)', cls: 'bg-rose-500/15 border-rose-400/40 text-rose-100' }
                ].map(opt => (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() => setSelectedComfort(opt.val)}
                    className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between transition-all ${
                      selectedComfort === opt.val ? `${opt.cls} ring-2 ring-white/40` : 'bg-white/[0.04] border-white/10 text-white/75 hover:bg-white/10'
                    }`}
                  >
                    <span>{tr(opt.sv, opt.en)}</span>
                    <span>{selectedComfort === opt.val ? '✓' : ''}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* STAGE E: OPTIONAL 4.5 BOUNDARY OR +/-0.25 FINE-TUNE */}
        {phaseView === 'post_coarse' && ranked.winner && (
          <div className="flex-1 overflow-y-auto scrollbar-hide flex flex-col justify-center space-y-4 pb-4">
            <div className="glass-card rounded-[24px] p-5 space-y-3 text-center">
              <div className="text-[10px] font-bold uppercase tracking-widest text-sky-300">
                {tr('Grovsökning klar', 'Coarse scan complete')}
              </div>
              <div className="text-3xl font-black text-white tabular-nums">
                {formatBpmNum(ranked.winner.rateBpm)} <span className="text-base font-normal text-white/55">/min</span>
              </div>
              <p className="text-xs text-white/60 leading-relaxed">
                {tr(
                  'Ditt bästa tempo hittills är klart. Vill du gå direkt till resultatet eller lägga till en valfri finjustering?',
                  'Your top candidate is ready. View your full results now, or run an optional precision check?'
                )}
              </p>

              <div className="space-y-2 pt-2 text-left">
                {ranked.winner.rateBpm === 5.0 && ranked.winner.comfort === 'comfortable' && !hasExtended45 && (
                  <button type="button" onClick={runExtra45} className="w-full p-3.5 rounded-2xl bg-sky-500/15 border border-sky-400/35 text-xs font-bold text-sky-100 flex justify-between items-center">
                    <span>{tr('Testa även 4.5 /min (+2 min)', 'Also test 4.5 /min (+2 min)')}</span>
                    <span>→</span>
                  </button>
                )}
                <button type="button" onClick={runFineTune} className="w-full p-3.5 rounded-2xl bg-violet-500/15 border border-violet-400/35 text-xs font-bold text-violet-100 flex justify-between items-center">
                  <span>
                    {tr(
                      `Finjustera ±0.25 /min (${formatBpmNum(ranked.winner.rateBpm + 0.25)} & ${formatBpmNum(ranked.winner.rateBpm - 0.25)}, ~3 min)`,
                      `Fine-tune ±0.25 /min (${formatBpmNum(ranked.winner.rateBpm + 0.25)} & ${formatBpmNum(ranked.winner.rateBpm - 0.25)}, ~3 min)`
                    )}
                  </span>
                  <span>→</span>
                </button>
                <button type="button" onClick={() => setPhaseView('results')} className={`${BTN_PRIMARY} w-full`}>
                  {tr('Visa mitt resultat nu', 'View my results now')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* STAGE F: TRANSPARENT RESULTS */}
        {phaseView === 'results' && (
          <div className="flex-1 overflow-y-auto scrollbar-hide space-y-3.5 pb-4">
            {/* Varningar för smartklocka, dubblett-RR eller obehag */}
            {ranked.watchOverSmoothed && (
              <Notice tone="amber">
                <strong className="text-amber-100">{tr('Klockan jämnar ut pulsen för hårt:', 'Watch over-smoothing detected:')}</strong>{' '}
                {tr(
                  'Pulssvängningen var under 2,5 slag/min i alla tempon. Många smartklockor filtrerar bort långsamma andningsvågor. Välj det tempo som kändes bäst nedan, eller upprepa testet med ett bröstband (t.ex. Polar H10).',
                  'Heart-rate oscillation stayed below 2.5 bpm across all paces. Many smartwatches smooth out slow breathing waves. Choose whichever pace felt most comfortable below, or retest with a chest strap (e.g. Polar H10).'
                )}
              </Notice>
            )}

            {ranked.ranked.some(e => e.duplicateRrSuspected) && (
              <Notice tone="amber">
                {tr(
                  'Sensorn skickade fler RR-intervall än faktisk tid (känt firmware-fenomen på vissa band). Kontrollera resultatet visuellt eller testa igen.',
                  'Sensor reported more RR intervals than elapsed wall-clock time (known firmware glitch on some straps). Verify visually or retest.'
                )}
              </Notice>
            )}

            {ranked.allUncomfortable ? (
              <div className="glass-card rounded-[24px] p-5 space-y-3">
                <h2 className="text-base font-bold text-amber-200">{tr('Alla testade tempon kändes ansträngande', 'All tested paces felt uncomfortable')}</h2>
                <p className="text-xs text-white/70 leading-relaxed">
                  {tr(
                    'Det är helt normalt i början – pressa inte ner andningen till 5–6/min än. Öva gärna med Andningsteknik (lättare/mindre andetag) och 12/min-reset eller Nybörjar-rampen i 1–2 veckor, och prova igen senare.',
                    'This is very common at first — do not force 5–6/min yet. Practice the Mechanics Lesson (smaller, quieter breaths) plus the 12/min Reset or Beginner Ramp for 1–2 weeks, then try again later.'
                  )}
                </p>
                <button type="button" onClick={onOpenMechanics} className={`${BTN_PRIMARY} w-full`}>
                  {tr('Öppna andningsteknik', 'Open Mechanics Lesson')}
                </button>
              </div>
            ) : (
              <>
                {/* Vinnarkort */}
                <div className="glass-card rounded-[24px] p-5 space-y-2.5">
                  <div className="text-[10px] text-white/45 leading-snug">
                    {tr('Endast informativt friskvårds- och avslappningsmått — ingen medicinsk mätning.', 'Informational wellness & relaxation guide only — not a medical measurement.')}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-300">
                      {tr('Föreslaget lugnt tempo', 'Suggested comfortable pace')}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      ranked.confidence === 'high'
                        ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                        : ranked.confidence === 'medium'
                          ? 'bg-sky-500/15 border-sky-400/35 text-sky-200'
                          : 'bg-amber-500/15 border-amber-400/35 text-amber-200'
                    }`}>
                      {ranked.confidence === 'high'
                        ? tr('Tydlig matchning', 'Clear match')
                        : ranked.confidence === 'medium'
                          ? tr('God matchning', 'Good match')
                          : ranked.confidence === 'comfort_only'
                            ? tr('Komfortbaserat', 'Comfort-based')
                            : tr('Svag matchning', 'Weak match')}
                    </span>
                  </div>

                  <div className="flex items-baseline gap-2">
                    <span className="text-4xl font-black text-white tabular-nums">
                      {formatBpmNum(chosenRateBpm || (ranked.winner && ranked.winner.rateBpm) || 6.0)}
                    </span>
                    <span className="text-sm text-white/55">{tr('andetag / min', 'breaths / min')}</span>
                  </div>
                  <div className="text-xs text-white/60">
                    {formatPaceShort(BP.paceFromBpm(chosenRateBpm || (ranked.winner && ranked.winner.rateBpm) || 6.0, ieStyle))} · {postureLabel(posture)}
                    {baselineHr != null ? ` · ${tr('Baslinje', 'Baseline')} ${Math.round(baselineHr)} bpm` : ''}
                  </div>
                  <p className="text-[11px] text-white/50 leading-relaxed pt-1">
                    {tr(
                      'Du kan välja det högst rankade tempot eller klicka på något annat testat tempo nedan om ett näraliggande tempo kändes skönare. Du kan göra om kollen när som helst.',
                      'Save the top score or tap any other tested pace below if a close runner-up felt more comfortable. You can re-run this pace check anytime.'
                    )}
                  </p>
                </div>

                {/* Detaljerad jämförelse av varje testat tempo */}
                <div className="space-y-2">
                  <div className="text-[10px] font-bold uppercase tracking-widest text-white/40 px-1">
                    {tr('Jämförelse av testade tempon (tryck för att välja)', 'Tested paces comparison (tap to select)')}
                  </div>
                  {ranked.ranked.map((ep, idx) => {
                    const selected = chosenRateBpm === ep.rateBpm;
                    const pct = Math.round((ep.score || 0) * 100);
                    return (
                      <button
                        key={ep.rateBpm}
                        type="button"
                        onClick={() => !ep.disqualified && setChosenRateBpm(ep.rateBpm)}
                        className={`w-full text-left rounded-[20px] p-3.5 border transition-all space-y-2 ${
                          ep.disqualified
                            ? 'bg-rose-500/5 border-rose-500/20 opacity-60 cursor-not-allowed'
                            : selected
                              ? 'bg-emerald-500/15 border-emerald-400/50 ring-1 ring-emerald-400/30'
                              : 'bg-white/[0.04] border-white/10 hover:bg-white/[0.07]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-black text-white tabular-nums">{formatBpmNum(ep.rateBpm)} /min</span>
                            {idx === 0 && !ep.disqualified && (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-500/25 text-emerald-200 text-[9px] font-black uppercase">
                                {tr('Bäst', 'Best')}
                              </span>
                            )}
                            {ep.disqualified && (
                              <span className="px-2 py-0.5 rounded-full bg-rose-500/25 text-rose-200 text-[9px] font-bold">
                                {tr('Utesluten (obehag)', 'Excluded (uncomfortable)')}
                              </span>
                            )}
                          </div>
                          <span className="text-xs font-mono text-white/75 tabular-nums">
                            {ranked.sensorTier !== 'none' ? `${pct} p` : ''} {selected ? '✓' : ''}
                          </span>
                        </div>

                        {ranked.sensorTier !== 'none' && (
                          <>
                            <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                              <div className={`h-full rounded-full ${idx === 0 && !ep.disqualified ? 'bg-emerald-400' : 'bg-sky-400/75'}`} style={{ width: `${Math.max(4, pct)}%` }} />
                            </div>
                            <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] font-mono text-white/60 tabular-nums">
                              <span>{tr('Svängning', 'HR swing')}: <b className="text-white">{ep.rsaAmp} bpm</b></span>
                              <span>{tr('Koherens', 'Coherence')}: <b className="text-white">{Math.round((ep.coherence || 0) * 100)}%</b></span>
                              {ep.meanHr != null && <span>{tr('Snitt', 'Avg')}: <b className="text-white">{Math.round(ep.meanHr)}</b></span>}
                              {ep.artifactPct > 10 && <span className="text-amber-300">{tr('Artefakter', 'Artifacts')} {ep.artifactPct}%</span>}
                            </div>
                            {ep.sparkline && ep.sparkline.length > 4 && (
                              <SparklineSvg values={ep.sparkline} color={selected ? '#34d399' : '#38bdf8'} height={32} />
                            )}
                          </>
                        )}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}

        {/* Nedre knappar per fas */}
        <div className="shrink-0 pt-2 flex gap-2">
          {phaseView === 'setup' && (
            <button type="button" onClick={startRfa} className={`${BTN_PRIMARY} w-full`}>
              {tr('Starta resonanstest', 'Start resonance test')}
            </button>
          )}
          {phaseView === 'step' && (
            <button
              type="button"
              onClick={() => {
                if (epochs.length > 0) {
                  if (audioRef.current) audioRef.current.stopTone();
                  const prem = DSP.rankCandidates(epochs);
                  if (prem.winner) setChosenRateBpm(prem.winner.rateBpm);
                  setPhaseView('results');
                } else {
                  completeActiveStep();
                }
              }}
              className="w-full py-3.5 rounded-[18px] bg-amber-500/15 border border-amber-400/35 text-xs font-bold text-amber-100 hover:bg-amber-500/20"
            >
              {epochs.length > 0
                ? tr('För långsamt – avsluta & räkna på klara tempon', 'Too slow — finish & score completed paces')
                : tr('Hoppa vidare / betygsätt detta tempo', 'Finish & rate this pace')}
            </button>
          )}
          {phaseView === 'pause' && (
            <>
              {stepIdx > 0 && (
                <button
                  type="button"
                  disabled={!selectedComfort}
                  onClick={() => commitComfortAndAdvance(selectedComfort, true)}
                  className="flex-1 py-3.5 rounded-[18px] bg-white/[0.06] border border-white/15 text-[11px] font-bold text-white/75 disabled:opacity-35"
                >
                  {tr('Avsluta här', 'Finish here')}
                </button>
              )}
              <button
                type="button"
                disabled={!selectedComfort}
                onClick={() => commitComfortAndAdvance(selectedComfort, false)}
                className={`${BTN_PRIMARY} flex-[2] disabled:opacity-35`}
              >
                {stepIdx >= steps.length - 1
                  ? tr('Beräkna resultat →', 'Calculate results →')
                  : tr('Nästa tempo →', 'Next pace →')}
              </button>
            </>
          )}
          {phaseView === 'results' && !ranked.allUncomfortable && (
            <button type="button" onClick={saveChosenResult} className={`${BTN_PRIMARY} w-full`}>
              {tr(
                `Spara ${formatBpmNum(chosenRateBpm || (ranked.winner && ranked.winner.rateBpm) || 6.0)} /min som mitt tempo`,
                `Save ${formatBpmNum(chosenRateBpm || (ranked.winner && ranked.winner.rateBpm) || 6.0)} /min as my pace`
              )}
            </button>
          )}
        </div>
      </div>
    );
  }

  // ---------- EGET TEMPO-EDITOR & SPARADE PRESETS ----------
  function BreathingCustomView({ state, onSetActive, onSavePreset, onDeletePreset, onStartPace, onBack }) {
    const [tab, setTab] = useState('rate'); // 'rate' | 'phases'
    const [rateBpm, setRateBpm] = useState(state.activePace ? state.activePace.bpm : 6.0);
    const [ieStyle, setIeStyle] = useState((state.prefs && state.prefs.ieStyle) || '40:60');

    const [inhaleSec, setInhaleSec] = useState(state.activePace ? state.activePace.inhaleSec : 4.0);
    const [holdInSec, setHoldInSec] = useState(state.activePace ? (state.activePace.holdInSec || 0) : 0);
    const [exhaleSec, setExhaleSec] = useState(state.activePace ? state.activePace.exhaleSec : 6.0);
    const [holdOutSec, setHoldOutSec] = useState(state.activePace ? (state.activePace.holdOutSec || 0) : 0);
    const [presetName, setPresetName] = useState('');
    const [savedMsg, setSavedMsg] = useState('');

    const currentPace = useMemo(() => {
      if (tab === 'rate') return BP.paceFromBpm(rateBpm, ieStyle);
      return BP.paceFromPhases({ inhaleSec, holdInSec, exhaleSec, holdOutSec });
    }, [tab, rateBpm, ieStyle, inhaleSec, holdInSec, exhaleSec, holdOutSec]);

    const applyQuick = (bpm, style) => {
      const p = BP.paceFromBpm(bpm, style || ieStyle);
      setRateBpm(p.bpm);
      setInhaleSec(p.inhaleSec);
      setHoldInSec(p.holdInSec);
      setExhaleSec(p.exhaleSec);
      setHoldOutSec(p.holdOutSec);
    };

    const stepVal = (setter, cur, delta, min, max) => {
      const next = Math.round(Math.min(max, Math.max(min, cur + delta)) * 10) / 10;
      setter(next);
    };

    return (
      <div className="h-full flex flex-col p-4 sm:p-6 overflow-hidden text-left w-full mx-auto">
        <FlowHeader onBack={onBack} center={tr('Eget tempo', 'Custom pace')} right={`${formatBpmNum(currentPace.bpm)} /min`} />

        <div className="flex-1 overflow-y-auto scrollbar-hide space-y-4 pb-4">
          {/* Lägesväljare */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-white/[0.05] border border-white/10">
            <button type="button" onClick={() => setTab('rate')} className={`py-2 rounded-xl text-xs font-bold ${tab === 'rate' ? 'bg-sky-500/25 text-white' : 'text-white/55'}`}>
              {tr('Andetag / min', 'Breaths / min')}
            </button>
            <button type="button" onClick={() => {
              setInhaleSec(currentPace.inhaleSec);
              setHoldInSec(currentPace.holdInSec || 0);
              setExhaleSec(currentPace.exhaleSec);
              setHoldOutSec(currentPace.holdOutSec || 0);
              setTab('phases');
            }} className={`py-2 rounded-xl text-xs font-bold ${tab === 'phases' ? 'bg-sky-500/25 text-white' : 'text-white/55'}`}>
              {tr('Exakta sekunder', 'Exact seconds')}
            </button>
          </div>

          <div className="glass-card rounded-[24px] p-4 sm:p-5 space-y-4">
            <div className="text-center">
              <div className="text-3xl font-black text-white tabular-nums">{formatBpmNum(currentPace.bpm)} <span className="text-sm font-normal text-white/50">/min</span></div>
              <div className="text-xs font-mono text-sky-300 mt-0.5">{formatPaceShort(currentPace)}</div>
            </div>

            {tab === 'rate' ? (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <button type="button" onClick={() => setRateBpm(r => Math.max(4.0, Math.round((r - 0.25) * 4) / 4))} className="w-11 h-11 rounded-xl bg-white/10 text-lg font-bold">−</button>
                  <input
                    type="range"
                    min="4"
                    max="15"
                    step="0.25"
                    value={rateBpm}
                    onChange={e => setRateBpm(Number(e.target.value))}
                    className="flex-1"
                  />
                  <button type="button" onClick={() => setRateBpm(r => Math.min(15.0, Math.round((r + 0.25) * 4) / 4))} className="w-11 h-11 rounded-xl bg-white/10 text-lg font-bold">+</button>
                </div>

                <div>
                  <div className="text-[10px] font-bold uppercase tracking-widest text-white/40 mb-1.5">{tr('Rytm (In / Ut)', 'Rhythm (In / Out)')}</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {Object.keys(BP.IE_STYLES).map(k => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setIeStyle(k)}
                        className={`p-2.5 rounded-xl border text-left text-[11px] font-bold ${ieStyle === k ? 'bg-sky-500/20 border-sky-400/45 text-white' : 'bg-white/[0.03] border-white/10 text-white/55'}`}
                      >
                        {tr(BP.IE_STYLES[k].sv, BP.IE_STYLES[k].en)}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Snabbval */}
                <div className="flex flex-wrap gap-1.5">
                  {state.rfResult && (
                    <button type="button" onClick={() => applyQuick(state.rfResult.bpm, state.rfResult.ieStyle)} className="px-3 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-[11px] font-bold text-emerald-200">
                      {tr('Mitt RF', 'My RF')} ({formatBpmNum(state.rfResult.bpm)})
                    </button>
                  )}
                  {[5.5, 6.0, 6.5, 8.0, 12.0].map(r => (
                    <button key={r} type="button" onClick={() => applyQuick(r)} className="px-3 py-1.5 rounded-full bg-white/[0.06] border border-white/10 text-[11px] font-bold text-white/75">
                      {r.toFixed(1)} /min
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {[
                  { label: tr('Inandning', 'Inhale'), val: inhaleSec, set: setInhaleSec, min: 1.0, max: 10.0 },
                  { label: tr('Håll efter in (valfri)', 'Inhale hold (optional)'), val: holdInSec, set: setHoldInSec, min: 0, max: 6.0 },
                  { label: tr('Utandning', 'Exhale'), val: exhaleSec, set: setExhaleSec, min: 1.0, max: 12.0 },
                  { label: tr('Paus efter ut (valfri)', 'Exhale pause (optional)'), val: holdOutSec, set: setHoldOutSec, min: 0, max: 6.0 }
                ].map(row => (
                  <div key={row.label} className="flex items-center justify-between rounded-2xl bg-white/[0.04] border border-white/10 px-3 py-2.5">
                    <span className="text-xs font-bold text-white/80">{row.label}</span>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => stepVal(row.set, row.val, -0.5, row.min, row.max)} className="w-8 h-8 rounded-lg bg-white/10 font-bold">−</button>
                      <span className="w-12 text-center font-mono text-sm font-bold text-white tabular-nums">{row.val.toFixed(1)}s</span>
                      <button type="button" onClick={() => stepVal(row.set, row.val, 0.5, row.min, row.max)} className="w-8 h-8 rounded-lg bg-white/10 font-bold">+</button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {currentPace.holdWarning && (
              <Notice tone="amber">
                {tr(
                  'Lång andningshållning efter inandning (>2 s) kan ge obehag eller yrsel. En kort, mjuk paus efter UTandning upplevs oftast skonsammare.',
                  'Holding after inhale (>2s) can feel uncomfortable or cause lightheadedness. A soft pause after EXHALE is usually gentler.'
                )}
              </Notice>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  onSetActive(currentPace);
                  setSavedMsg(tr('Sparat som aktivt standardtempo!', 'Saved as your active pace!'));
                }}
                className="flex-1 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-xs font-bold text-emerald-200"
              >
                {tr('Sätt som mitt tempo', 'Set as active pace')}
              </button>
            </div>
            {savedMsg && <div className="text-[11px] text-emerald-300 text-center">{savedMsg}</div>}
          </div>

          {/* Spara som namngivet eget preset */}
          <div className="glass-card rounded-[22px] p-4 space-y-2.5">
            <div className="text-[10px] font-bold uppercase tracking-widest text-white/40">{tr('Spara som eget förval', 'Save as custom preset')}</div>
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={32}
                placeholder={tr('Namn, t.ex. Kvällslugn', 'Name, e.g. Bedtime calm')}
                value={presetName}
                onChange={e => setPresetName(e.target.value)}
                className="flex-1 px-3 py-2 rounded-xl bg-black/30 border border-white/15 text-xs text-white"
              />
              <button
                type="button"
                onClick={() => {
                  onSavePreset(presetName || `${formatBpmNum(currentPace.bpm)} /min`, currentPace);
                  setPresetName('');
                  setSavedMsg(tr('Förval sparat!', 'Preset saved!'));
                }}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white"
              >
                {tr('Spara', 'Save')}
              </button>
            </div>

            {state.customPresets && state.customPresets.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {state.customPresets.map(cp => (
                  <div key={cp.id} className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2">
                    <button type="button" onClick={() => onStartPace(cp, cp.name)} className="text-left flex-1 min-w-0">
                      <div className="text-xs font-bold text-white truncate">{cp.name}</div>
                      <div className="text-[10px] font-mono text-white/50">{formatPaceShort(cp)}</div>
                    </button>
                    <button type="button" onClick={() => onDeletePreset(cp.id)} className="text-[10px] text-rose-300/75 hover:text-rose-200 px-2 py-1">
                      {tr('Ta bort', 'Delete')}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="shrink-0 pt-2">
          <button type="button" onClick={() => onStartPace(currentPace, tr('Eget andningstempo', 'Custom breathing pace'))} className={`${BTN_PRIMARY} w-full`}>
            {tr('Starta med detta tempo', 'Start with this pace')}
          </button>
        </div>
      </div>
    );
  }


  // ---------- RESONANSLABB: I:E RYTM-OPTIMERING, FRAMSTEG & POSITIONSPROGRESSION ----------
  function BreathingLabView({ state, volume, onSaveRhythm, onStartPostureCheck, onBack, notificationsEnabled = true, vibrateAlerts = false }) {
    const hr = useHrMonitor();
    const breathNotif = useBreathingNotifications(notificationsEnabled);
    const baseBpm = (state.rfResult && state.rfResult.bpm) || (state.activePace && state.activePace.bpm) || 6.0;
    const progress = useMemo(() => BP.summarizeProgress(state), [state]);

    const [tab, setTab] = useState('rhythm'); // 'rhythm' | 'progress'
    const [posture, setPosture] = useState((state.rfResult && state.rfResult.posture) || (state.prefs && state.prefs.defaultPosture) || 'supine');
    const [audioMode, setAudioMode] = useState((state.prefs && state.prefs.audioMode) || 'chime');
    const [haptics, setHaptics] = useState(!(state.prefs && state.prefs.haptics === false));
    const [zenMode, setZenMode] = useState(!!(state.prefs && state.prefs.zenMode));

    // A/B-test körning: 'setup' | 'step' | 'pause' | 'results'
    const [phaseView, setPhaseView] = useState('setup');
    const [plan, setPlan] = useState(() => BP.buildRhythmLabPlan({ bpm: baseBpm }));
    const [stepIdx, setStepIdx] = useState(0);
    const [elapsedSec, setElapsedSec] = useState(0);
    const [evalState, setEvalState] = useState(null);
    const [epochs, setEpochs] = useState([]);
    const [pendingRaw, setPendingRaw] = useState(null);
    const [selectedComfort, setSelectedComfort] = useState(null);
    const [chosenStyle, setChosenStyle] = useState(null);

    const audioRef = useRef(null);
    const rafRef = useRef(null);
    const startTsRef = useRef(0);
    const lastPhaseRef = useRef(null);
    const lastPacketSeqRef = useRef(hr.packetSeq || 0);
    const stepPacketsRef = useRef([]);
    const stepRrRef = useRef([]);
    const stepBpmRef = useRef([]);
    const contactTotalRef = useRef(0);
    const contactLostRef = useRef(0);

    useScreenWakeLock(phaseView === 'step' || phaseView === 'pause');

    useEffect(() => {
      audioRef.current = createBreathAudio();
      return () => {
        if (audioRef.current) audioRef.current.dispose();
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
      };
    }, []);

    const ranked = useMemo(() => DSP.rankCandidates(epochs), [epochs]);

    const ingestLabPacket = useCallback((relSec, pkt) => {
      if (!pkt) return;
      stepPacketsRef.current.push({ bpm: pkt.bpm, hasRR: pkt.hasRR, rrMs: pkt.rrMs, rr: pkt.rr, contact: pkt.contact, tSec: relSec });
      contactTotalRef.current++;
      if (pkt.contact === false) contactLostRef.current++;
      if (pkt.bpm > 0) stepBpmRef.current.push({ tSec: relSec, bpm: pkt.bpm });
      if (pkt.hasRR && Array.isArray(pkt.rrMs) && pkt.rrMs.length) {
        for (let i = 0; i < pkt.rrMs.length; i++) stepRrRef.current.push(pkt.rrMs[i]);
      }
    }, []);

    const bleDeduperRef = useRef(null);
    if (!bleDeduperRef.current) bleDeduperRef.current = createBlePacketDeduper();

    const drainLabBackgroundBle = useCallback(() => {
      if (!startTsRef.current) return;
      drainNativeBlePackets((tsMs, parsed, rawB64) => {
        if (bleDeduperRef.current && !bleDeduperRef.current.acceptDrained(tsMs, rawB64)) return;
        const relSec = Math.max(0, (tsMs - startTsRef.current) / 1000);
        ingestLabPacket(relSec, parsed);
      });
    }, [ingestLabPacket]);

    // Samla BLE-paket under aktivt rytmsteg
    useEffect(() => {
      if (phaseView !== 'step') {
        lastPacketSeqRef.current = hr.packetSeq || 0;
        return;
      }
      if (!hr || hr.status !== 'connected') return;
      if (hr.packetSeq && hr.packetSeq !== lastPacketSeqRef.current) {
        lastPacketSeqRef.current = hr.packetSeq;
        if (isNativeBleBuffering()) return;
        if (bleDeduperRef.current && !bleDeduperRef.current.acceptLive(hr.ts, hr.rawPacket)) return;
        const relSec = Math.max(0, (Date.now() - startTsRef.current) / 1000);
        ingestLabPacket(relSec, { bpm: hr.bpm, hasRR: hr.hasRR, rrMs: hr.rrMs, rr: hr.rr, contact: hr.contact });
      }
    }, [phaseView, hr.status, hr.packetSeq, hr.ts, hr.rawPacket, hr.bpm, hr.hasRR, hr.rrMs, hr.rr, hr.contact, ingestLabPacket]);

    const beginStep = useCallback((idx, activePlan) => {
      const p = activePlan || plan;
      clearNativeBlePackets();
      if (bleDeduperRef.current) bleDeduperRef.current.reset();
      stepPacketsRef.current = [];
      stepRrRef.current = [];
      stepBpmRef.current = [];
      contactTotalRef.current = 0;
      contactLostRef.current = 0;
      lastPacketSeqRef.current = hr.packetSeq || 0;
      lastPhaseRef.current = null;
      setStepIdx(idx);
      setElapsedSec(0);
      setSelectedComfort(null);
      setPendingRaw(null);
      startTsRef.current = Date.now();
      if (p.steps[idx]) setEvalState(BP.evaluateBreathPhase(0, p.steps[idx].pace));
      setPhaseView('step');
    }, [plan, hr.packetSeq]);

    const completeActiveStep = useCallback(() => {
      if (audioRef.current) audioRef.current.stopTone();
      drainLabBackgroundBle();
      const curStep = plan.steps[stepIdx];
      const wallMs = Date.now() - startTsRef.current;
      const probe = DSP.detectSensorTier(stepPacketsRef.current);
      const contactLostPct = contactTotalRef.current ? (contactLostRef.current / contactTotalRef.current) * 100 : 0;
      setPendingRaw({
        rateBpm: curStep.rateBpm,
        ieStyle: curStep.ieStyle,
        label: curStep.ieStyle,
        pacerCycleSec: curStep.pace.cycleSec,
        trimSec: curStep.trimSec,
        rrMs: stepRrRef.current.slice(),
        bpmSamples: stepBpmRef.current.slice(),
        wallMs,
        sensorTier: probe.tier,
        contactLostPct
      });
      setSelectedComfort(null);
      setElapsedSec(0);
      startTsRef.current = Date.now();
      setPhaseView('pause');
    }, [plan, stepIdx, drainLabBackgroundBle]);

    const labPulseRef = useRef(null);
    labPulseRef.current = (hr && hr.status === 'connected' && hr.contact !== false && hr.bpm) ? hr.bpm : null;

    const duckOtherAudio = !(state.prefs && state.prefs.duckOtherAudio === false);

    useEffect(() => {
      const shouldDuck = phaseView === 'step' && duckOtherAudio && audioMode !== 'off' && volume > 0.005;
      setNativeBreathingSessionDuck(shouldDuck);
      return () => setNativeBreathingSessionDuck(false);
    }, [phaseView, duckOtherAudio, audioMode, volume]);

    // Synka aktivt rytmsteg i Resonanslabb till Android Foreground Service & webbnotiser
    useEffect(() => {
      if (phaseView !== 'step') {
        breathNotif.stop();
        return;
      }
      const curStep = plan.steps[stepIdx];
      if (!curStep || !curStep.pace) return;
      const nowMs = Date.now();
      const curElapsed = Math.max(0, (nowMs - startTsRef.current) / 1000);
      const lang = (window.I18N && window.I18N.locale) ? window.I18N.locale() : 'sv-SE';
      breathNotif.syncPlan({
        running: true,
        mode: 'breathing',
        activity: tr(`Resonanslabb ${stepIdx + 1}/${plan.steps.length} · ${curStep.ieStyle}`, `Resonance Lab ${stepIdx + 1}/${plan.steps.length} · ${curStep.ieStyle}`),
        lang,
        offset: curElapsed,
        resumedAt: nowMs,
        totalSec: curStep.durationSec,
        pulse: labPulseRef.current,
        muted: audioMode === 'off' || volume <= 0.005,
        voiceMuted: true,
        hrAlerts: false,
        audioMode,
        duckOtherAudio,
        volume,
        haptics,
        vibrateAlerts: !!vibrateAlerts,
        rhythmLabel: formatPaceRhythmCompact(curStep.pace),
        pace: {
          pattern: curStep.pace.pattern || 'standard',
          inhaleSec: curStep.pace.inhaleSec,
          inhale2Sec: curStep.pace.inhale2Sec || 0,
          holdInSec: curStep.pace.holdInSec || 0,
          exhaleSec: curStep.pace.exhaleSec,
          holdOutSec: curStep.pace.holdOutSec || 0,
          bpm: curStep.pace.bpm,
          cycleOriginSec: 0
        },
        segments: []
      });
    }, [phaseView, plan, stepIdx, audioMode, duckOtherAudio, haptics, volume, vibrateAlerts, breathNotif.syncPlan, breathNotif.stop]);

    useEffect(() => {
      if (phaseView !== 'step' && phaseView !== 'pause') {
        if (audioRef.current) audioRef.current.stopTone();
        return;
      }
      const curStep = plan.steps[stepIdx];
      const targetDur = phaseView === 'step' ? (curStep ? curStep.durationSec : 85) : (curStep ? curStep.pauseSec : 12);

      let lastNotifKey = '';
      const tick = () => {
        const el = (Date.now() - startTsRef.current) / 1000;
        const pulseVal = labPulseRef.current;
        if (phaseView === 'step' && curStep) {
          if (el >= targetDur) {
            completeActiveStep();
            return false;
          }
          setElapsedSec(el);
          const ev = BP.evaluateBreathPhase(el, curStep.pace);
          setEvalState(ev);
          const nativeBgAudio = isNativeBgHandlingAudio(breathNotif.isNativeActiveRef.current);
          if (ev.phase !== lastPhaseRef.current) {
            lastPhaseRef.current = ev.phase;
            if (!nativeBgAudio) {
              if (audioRef.current) audioRef.current.playPhaseCue(audioMode, ev.phase, volume);
              vibratePhase(ev.phase, haptics);
            }
          }
          if (!nativeBgAudio && isContinuousAudioMode(audioMode) && audioRef.current) {
            audioRef.current.updateContinuous(audioMode, ev.phase, ev.orbScale, ev.phaseProgress, volume);
          } else if (audioRef.current) {
            audioRef.current.stopTone();
          }
          const remSec = Math.max(0, targetDur - el);
          const phaseSecLeft = Math.max(1, Math.ceil(ev.phaseRemainingSec || 0));
          const notifKey = `lab-${stepIdx}|${ev.phase}|${phaseSecLeft}|${Math.ceil(remSec)}|${pulseVal ?? 'none'}`;
          if (notifKey !== lastNotifKey) {
            lastNotifKey = notifKey;
            breathNotif.update({
              key: notifKey,
              title: `${breathNotifPhaseArrow(ev.phase)} ${breathNotifPhaseLabel(ev.phase)} (${phaseSecLeft}s) · ${curStep.ieStyle}`,
              body: `${breathWaveDots(ev.orbScale)} · ${formatBpmNum(curStep.pace.bpm)} /min · ${formatBreathNotifTime(remSec)} ${tr('kvar', 'left')}` + (pulseVal ? `\n♥ ${pulseVal} bpm` : ''),
              pulse: pulseVal
            });
          }
        } else if (phaseView === 'pause') {
          setElapsedSec(Math.min(targetDur, el));
        }
        return true;
      };

      const onVisibilityHide = () => {
        if (breathNotif.isNativeActiveRef.current && audioRef.current) {
          audioRef.current.stopTone();
        }
      };

      const onVisibilityResume = () => {
        drainLabBackgroundBle();
        if (phaseView === 'step' && curStep && breathNotif.isNativeActiveRef.current) {
          const el = Math.max(0, (Date.now() - startTsRef.current) / 1000);
          if (el < targetDur) {
            lastPhaseRef.current = BP.evaluateBreathPhase(el, curStep.pace).phase;
          }
        }
      };

      return startDualTicker(tick, onVisibilityResume, 120, onVisibilityHide);
    }, [phaseView, plan, stepIdx, audioMode, haptics, volume, completeActiveStep, drainLabBackgroundBle]);

    const startRhythmTest = () => {
      breathNotif.ensureEnabled();
      const nextPlan = BP.buildRhythmLabPlan({ bpm: baseBpm });
      setPlan(nextPlan);
      setEpochs([]);
      setChosenStyle(null);
      beginStep(0, nextPlan);
    };

    const commitComfort = (comfortVal) => {
      let nextEpochs = epochs;
      if (pendingRaw) {
        const analyzed = DSP.analyzeEpoch(Object.assign({}, pendingRaw, { comfort: comfortVal }));
        nextEpochs = epochs.filter(e => e.ieStyle !== analyzed.ieStyle).concat([analyzed]);
        setEpochs(nextEpochs);
      }
      setPendingRaw(null);
      if (stepIdx >= plan.steps.length - 1) {
        const res = DSP.rankCandidates(nextEpochs);
        if (res.winner && res.winner.ieStyle) setChosenStyle(res.winner.ieStyle);
        setPhaseView('results');
      } else {
        beginStep(stepIdx + 1, plan);
      }
    };

    const saveWinningRhythm = () => {
      const style = chosenStyle || (ranked.winner && ranked.winner.ieStyle) || '40:60';
      if (onSaveRhythm) {
        onSaveRhythm({
          bpm: plan.bpm,
          winningStyle: style,
          posture,
          sensorTier: ranked.sensorTier,
          confidence: ranked.confidence,
          candidates: ranked.ranked
        });
      }
      onBack();
    };

    const curStep = plan.steps[stepIdx];
    const inActiveTest = tab === 'rhythm' && phaseView !== 'setup';

    return (
      <div className="h-full flex flex-col p-4 sm:p-6 overflow-hidden text-left w-full mx-auto">
        <FlowHeader
          onBack={async () => {
            if (phaseView === 'step' || phaseView === 'pause') {
              const ok = await askConfirm({
                title: tr('Avbryta rytmtestet?', 'Cancel rhythm test?'),
                message: tr('Pågående jämförelse sparas inte.', 'Current comparison will not be saved.'),
                confirmLabel: tr('Avbryt test', 'Cancel test'),
                tone: 'danger'
              });
              if (!ok) return;
            }
            if (audioRef.current) audioRef.current.stopTone();
            onBack();
          }}
          center={tr('Resonanslabb', 'Resonance Lab')}
          right={
            phaseView === 'step'
              ? `${stepIdx + 1} / ${plan.steps.length}`
              : `${formatBpmNum(baseBpm)} /min`
          }
        />

        {/* Flikar (döljs under aktivt test) */}
        {!inActiveTest && (
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-white/[0.05] border border-white/10 mb-3 shrink-0">
            <button
              type="button"
              onClick={() => setTab('rhythm')}
              className={`py-2 rounded-xl text-xs font-bold transition-all ${tab === 'rhythm' ? 'bg-teal-500/25 text-white' : 'text-white/55'}`}
            >
              {tr('Rytm-optimering (I:E)', 'Rhythm Optimizer (I:E)')}
            </button>
            <button
              type="button"
              onClick={() => setTab('progress')}
              className={`py-2 rounded-xl text-xs font-bold transition-all ${tab === 'progress' ? 'bg-sky-500/25 text-white' : 'text-white/55'}`}
            >
              {tr('Framsteg & Positioner', 'Progress & Postures')}
            </button>
          </div>
        )}

        {/* FLIK 1: RYTM-OPTIMERING */}
        {tab === 'rhythm' && phaseView === 'setup' && (
          <div className="flex-1 overflow-y-auto scrollbar-hide space-y-3.5 pb-4">
            <div className="glass-card rounded-[24px] p-4 sm:p-5 space-y-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-teal-300">
                  {tr(`Finjustera vid ${formatBpmNum(baseBpm)} /min · ~${plan.estMinutes} min`, `Fine-tune at ${formatBpmNum(baseBpm)} /min · ~${plan.estMinutes} min`)}
                </div>
                <h2 className="text-base sm:text-lg font-bold text-white mt-0.5">
                  {tr('Hitta din bästa in-/utandningsrytm', 'Find your best inhale/exhale rhythm')}
                </h2>
                <p className="text-xs text-white/60 mt-1 leading-relaxed">
                  {tr(
                    `Nu när du känner till din resonans (${formatBpmNum(baseBpm)} /min) jämför vi 3 rytmer med samma cykeltid och mäter vilken som ger högst koherens, störst Δ bpm och bäst känsla.`,
                    `Keeping your resonance fixed at ${formatBpmNum(baseBpm)} /min, this A/B test compares 3 breath shapes to find which maximizes coherence, Δ bpm, and comfort.`
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <SensorStatusPill hr={hr} tier={hr.hasRR ? 'rr' : (hr.status === 'connected' ? 'bpm' : 'none')} zenMode={false} connectable={false} />
                {hr.status !== 'connected' && <HrConnect hr={hr} compact />}
              </div>

              {/* De 3 rytmerna som jämförs */}
              <div className="space-y-1.5">
                {plan.steps.map((st, idx) => (
                  <div key={st.ieStyle} className="rounded-2xl bg-white/[0.04] border border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white">
                        {idx + 1}. {tr(st.labelSv, st.labelEn)}
                      </div>
                      <div className="text-[11px] font-mono text-sky-300/90 mt-0.5">{formatPaceShort(st.pace)}</div>
                    </div>
                    <span className="text-[10px] font-mono text-white/40 shrink-0">{st.durationSec}s</span>
                  </div>
                ))}
              </div>

              {/* Position */}
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-white/40 mb-1.5">{tr('Position', 'Posture')}</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {POSTURE_OPTS.slice(0, 3).map(o => (
                    <button
                      key={o.value}
                      type="button"
                      onClick={() => setPosture(o.value)}
                      className={`py-2 px-2 rounded-xl border text-[11px] font-bold ${posture === o.value ? 'bg-teal-500/20 border-teal-400/45 text-white' : 'bg-white/[0.03] border-white/10 text-white/55'}`}
                    >{tr(o.sv, o.en)}</button>
                  ))}
                </div>
              </div>

              {state.rhythmLabResult && (
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/25 px-3 py-2 text-[11px] text-emerald-100">
                  {tr(
                    `Senaste rytmtest (${fmtDate(state.rhythmLabResult.testedAt)}): bäst var ${state.rhythmLabResult.winningStyle} vid ${formatBpmNum(state.rhythmLabResult.bpm)} /min.`,
                    `Last rhythm test (${fmtDate(state.rhythmLabResult.testedAt)}): best was ${state.rhythmLabResult.winningStyle} at ${formatBpmNum(state.rhythmLabResult.bpm)} /min.`
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'rhythm' && phaseView === 'step' && curStep && (
          <div className="flex-1 flex flex-col justify-between overflow-y-auto scrollbar-hide pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SensorStatusPill hr={hr} tier={hr.hasRR ? 'rr' : (hr.status === 'connected' ? 'bpm' : 'none')} zenMode={zenMode} />
              <button type="button" onClick={() => setZenMode(v => !v)} className={`px-2.5 py-1 rounded-full border text-[10px] font-bold ${zenMode ? 'bg-violet-500/20 border-violet-400/40 text-violet-200' : 'bg-white/[0.07] border-white/10 text-white/70'}`}>
                {zenMode ? 'Zen' : tr('Dölj puls', 'Hide HR')}
              </button>
            </div>

            <div className="text-center mt-1">
              <div className="text-[11px] font-black uppercase tracking-widest text-teal-300">
                {tr(`Rytm ${stepIdx + 1} av ${plan.steps.length} · ${curStep.ieStyle}`, `Rhythm ${stepIdx + 1} of ${plan.steps.length} · ${curStep.ieStyle}`)}
              </div>
              <div className="text-[11px] text-white/55 mt-0.5">
                {elapsedSec < curStep.trimSec
                  ? tr('Hittar in i rytmen…', 'Settling into rhythm…')
                  : tr('Mäter koherens & Δ bpm… andas lätt och tyst', 'Measuring coherence & Δ bpm… light quiet breaths')}
              </div>
            </div>

            <BreathOrb evalState={evalState} pace={curStep.pace} />

            <div className="space-y-1.5">
              <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${elapsedSec < curStep.trimSec ? 'bg-amber-400/80' : 'bg-teal-400'}`}
                  style={{ width: `${Math.min(100, (elapsedSec / curStep.durationSec) * 100)}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] font-mono text-white/45 tabular-nums">
                <span>{fmt(elapsedSec)}</span>
                <span>{tr('Kvar:', 'Left:')} {fmt(Math.max(0, curStep.durationSec - elapsedSec))}</span>
              </div>
            </div>
          </div>
        )}

        {tab === 'rhythm' && phaseView === 'pause' && curStep && (
          <div className="flex-1 flex flex-col justify-center space-y-4 pb-4">
            <div className="glass-card rounded-[24px] p-5 text-center space-y-3">
              <div className="text-[10px] font-bold uppercase tracking-widest text-teal-300">
                {tr(`Rytm ${curStep.ieStyle} klar · kort vila`, `Rhythm ${curStep.ieStyle} done · brief rest`)}
              </div>
              <div className="text-3xl font-extralight font-mono tabular-nums text-white">
                {fmt(Math.max(0, (curStep.pauseSec || 12) - elapsedSec))}
              </div>
              <p className="text-xs text-white/60">
                {tr('Hur kändes denna in-/utandningsrytm?', 'How did this inhale/exhale rhythm feel?')}
              </p>
              <div className="grid grid-cols-1 gap-2 pt-1 text-left">
                {[
                  { val: 'comfortable', sv: 'Naturligt & avslappnat', en: 'Natural & relaxed', cls: 'bg-emerald-500/15 border-emerald-400/40 text-emerald-100' },
                  { val: 'effortful',   sv: 'Okej men lite ovant', en: 'Okay, slightly unfamiliar', cls: 'bg-amber-500/15 border-amber-400/40 text-amber-100' },
                  { val: 'uncomfortable', sv: 'Ansträngande / lufthunger', en: 'Strained / air-hungry', cls: 'bg-rose-500/15 border-rose-400/40 text-rose-100' }
                ].map(opt => (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() => setSelectedComfort(opt.val)}
                    className={`p-3 rounded-2xl border text-xs font-bold flex items-center justify-between ${
                      selectedComfort === opt.val ? `${opt.cls} ring-2 ring-white/40` : 'bg-white/[0.04] border-white/10 text-white/75'
                    }`}
                  >
                    <span>{tr(opt.sv, opt.en)}</span>
                    <span>{selectedComfort === opt.val ? '✓' : ''}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'rhythm' && phaseView === 'results' && (
          <div className="flex-1 overflow-y-auto scrollbar-hide space-y-3 pb-4">
            <div className="glass-card rounded-[24px] p-4 space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-widest text-emerald-300">
                {tr(`Bästa rytm vid ${formatBpmNum(plan.bpm)} /min`, `Best rhythm at ${formatBpmNum(plan.bpm)} /min`)}
              </div>
              <div className="text-2xl font-black text-white">
                {chosenStyle || (ranked.winner && ranked.winner.ieStyle) || '40:60'}
              </div>
              <div className="text-xs font-mono text-sky-300">
                {formatPaceShort(BP.paceFromBpm(plan.bpm, chosenStyle || (ranked.winner && ranked.winner.ieStyle) || '40:60'))}
              </div>
            </div>

            <div className="space-y-2">
              {ranked.ranked.map((ep, idx) => {
                const st = BP.IE_STYLES[ep.ieStyle] || { sv: ep.ieStyle, en: ep.ieStyle };
                const sel = chosenStyle === ep.ieStyle;
                const pct = Math.round((ep.score || 0) * 100);
                return (
                  <button
                    key={ep.ieStyle || idx}
                    type="button"
                    onClick={() => !ep.disqualified && setChosenStyle(ep.ieStyle)}
                    className={`w-full text-left rounded-[20px] p-3.5 border space-y-2 transition-all ${
                      ep.disqualified
                        ? 'bg-rose-500/5 border-rose-500/20 opacity-60'
                        : sel
                          ? 'bg-emerald-500/15 border-emerald-400/50 ring-1 ring-emerald-400/30'
                          : 'bg-white/[0.04] border-white/10 hover:bg-white/[0.07]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">{tr(st.sv, st.en)}</span>
                      <span className="text-xs font-mono text-white/75">{ranked.sensorTier !== 'none' ? `${pct} p` : ''} {sel ? '✓' : ''}</span>
                    </div>
                    {ranked.sensorTier !== 'none' && (
                      <>
                        <div className="flex flex-wrap gap-x-3 text-[10px] font-mono text-white/60 tabular-nums">
                          <span>{tr('Svängning', 'HR swing')}: <b className="text-white">{ep.rsaAmp} bpm</b></span>
                          <span>{tr('Koherens', 'Coherence')}: <b className="text-white">{Math.round((ep.coherence || 0) * 100)}%</b></span>
                          {ep.meanHr != null && <span>{tr('Snitt', 'Avg')}: <b className="text-white">{Math.round(ep.meanHr)}</b></span>}
                        </div>
                        {ep.sparkline && ep.sparkline.length > 4 && (
                          <SparklineSvg values={ep.sparkline} color={sel ? '#34d399' : '#38bdf8'} height={30} />
                        )}
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* FLIK 2: FRAMSTEG & POSITIONSPROGRESSION */}
        {tab === 'progress' && (
          <div className="flex-1 overflow-y-auto scrollbar-hide space-y-4 pb-4">
            {/* 7-dagars sammanfattning */}
            <div className="grid grid-cols-3 gap-2">
              <div className="glass-card rounded-2xl p-3 text-center">
                <div className="text-[9px] uppercase font-bold text-white/45">{tr('7 dagar', 'Last 7d')}</div>
                <div className="text-lg font-black text-white tabular-nums mt-0.5">{progress.sessionsLast7d}</div>
                <div className="text-[10px] text-white/50">{progress.minutesLast7d} min</div>
              </div>
              <div className="glass-card rounded-2xl p-3 text-center">
                <div className="text-[9px] uppercase font-bold text-white/45">{tr('Snittkoherens', 'Avg coherence')}</div>
                <div className="text-lg font-black text-emerald-300 tabular-nums mt-0.5">
                  {progress.avgCoherencePct != null ? `${progress.avgCoherencePct}%` : '–'}
                </div>
                <div className="text-[10px] text-white/50">{tr('Alla pass', 'All sessions')}</div>
              </div>
              <div className="glass-card rounded-2xl p-3 text-center">
                <div className="text-[9px] uppercase font-bold text-white/45">{tr('Bästa Δ bpm', 'Best Δ bpm')}</div>
                <div className="text-lg font-black text-sky-300 tabular-nums mt-0.5">
                  {progress.bestRsaAmp != null ? `${progress.bestRsaAmp}` : '–'}
                </div>
                <div className="text-[10px] text-white/50">
                  {progress.avgHrDelta != null ? `${progress.avgHrDelta > 0 ? '+' : ''}${progress.avgHrDelta} bpm` : tr('Pulssväng', 'HR swing')}
                </div>
              </div>
            </div>

            {/* Koherens-trend */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-widest text-emerald-300/90 px-1">
                {tr('Koherens över tid (%)', 'Coherence over time (%)')}
              </div>
              <TrendChartSvg series={progress.coherenceSeries} color="#34d399" unit="%" />
            </div>

            {/* RSA-amplitud trend */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-widest text-sky-300/90 px-1">
                {tr('Pulssvängning per andetag (Δ bpm)', 'Heart-Rate Swing per Breath (Δ bpm)')}
              </div>
              <TrendChartSvg
                series={progress.rsaSeries}
                color="#38bdf8"
                unit=" bpm"
                emptyText={tr('När du loggar 2+ pass med pulsmätare ser du hur din pulssvängning ser ut över tid.', 'Log 2+ sessions with an HR sensor to track your heart-rate swing over time.')}
              />
            </div>

            {/* Positionsprogression */}
            <section className="glass-card rounded-[22px] p-4 space-y-2.5">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-violet-300">
                  {tr('Kroppsställningar', 'Posture Check-ins')}
                </div>
                <p className="text-[11px] text-white/55 mt-0.5 leading-relaxed">
                  {tr(
                    'Vilopuls och upplevt tempo kan skilja sig mellan liggande och sittande. Du kan köra en 5-minuters tempokoll i halvsittande eller sittande när det känns bekvämt.',
                    'Resting HR and comfortable pace can differ between lying and sitting. Run a 5-min quick pace check reclined or seated whenever it feels comfortable.'
                  )}
                </p>
              </div>
              <div className="space-y-2">
                {POSTURE_OPTS.slice(0, 3).map(o => {
                  const rec = progress.rfByPosture[o.value];
                  return (
                    <div key={o.value} className="rounded-2xl bg-white/[0.04] border border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white">{tr(o.sv, o.en)}</div>
                        <div className="text-[10px] text-white/50 truncate">
                          {rec
                            ? `${formatBpmNum(rec.bpm)} /min (${rec.ieStyle}) · ${fmtDate(rec.testedAt)}`
                            : tr('Ej testad ännu', 'Not tested yet')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onStartPostureCheck(o.value)}
                        className="shrink-0 px-3 py-1.5 rounded-xl bg-sky-500/20 border border-sky-400/35 text-[11px] font-bold text-sky-100 hover:bg-sky-500/30"
                      >
                        {rec ? tr('Kolla igen', 'Re-check') : tr('5-min test', '5-min check')}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* Nedre knappar för Rytm-fliken */}
        {tab === 'rhythm' && (
          <div className="shrink-0 pt-2 flex gap-2">
            {phaseView === 'setup' && (
              <button type="button" onClick={startRhythmTest} className={`${BTN_PRIMARY} w-full`}>
                {tr(`Starta rytmtest (~${plan.estMinutes} min)`, `Start rhythm test (~${plan.estMinutes} min)`)}
              </button>
            )}
            {phaseView === 'step' && (
              <button type="button" onClick={completeActiveStep} className="w-full py-3.5 rounded-[18px] bg-white/[0.06] border border-white/15 text-xs font-bold text-white/75">
                {tr('Hoppa till komfortbetyg →', 'Finish & rate this rhythm →')}
              </button>
            )}
            {phaseView === 'pause' && (
              <button
                type="button"
                disabled={!selectedComfort}
                onClick={() => commitComfort(selectedComfort)}
                className={`${BTN_PRIMARY} w-full disabled:opacity-35`}
              >
                {stepIdx >= plan.steps.length - 1 ? tr('Visa resultat →', 'View results →') : tr('Nästa rytm →', 'Next rhythm →')}
              </button>
            )}
            {phaseView === 'results' && (
              <button type="button" onClick={saveWinningRhythm} className={`${BTN_PRIMARY} w-full`}>
                {tr(
                  `Spara ${chosenStyle || (ranked.winner && ranked.winner.ieStyle) || '40:60'} vid ${formatBpmNum(plan.bpm)} /min`,
                  `Save ${chosenStyle || (ranked.winner && ranked.winner.ieStyle) || '40:60'} at ${formatBpmNum(plan.bpm)} /min`
                )}
              </button>
            )}
          </div>
        )}
      </div>
    );
  }


  window.ChopUI._breathing = Object.assign(window.ChopUI._breathing || {}, {
    BreathingRfaView,
    BreathingCustomView,
    BreathingLabView
  });
})();
