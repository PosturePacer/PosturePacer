/*
 * Breathing pacer session and 5-minute breathing mechanics guide views.
 * Exports BreathingPacerView and BreathingMechanicsView onto window.ChopUI._breathing.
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
    createBreathAudio, createVoiceGuide, vibratePhase,
    isNativeBgHandlingAudio, isNativeBleBuffering, createBlePacketDeduper, setNativeBreathingSessionDuck,
    clearNativeBlePackets, drainNativeBlePackets, startDualTicker
  } = window.BreathingAudio;
  const {
    AudioModePicker, useBreathingNotifications, SparklineSvg, MetricsGuideBox,
    LiveWaveSvg, BreathOrb, SensorStatusPill, GentlePauseCard, BreathingGuideScene,
    BreathingSessionDetails
  } = window.ChopUI._breathing;

  // ---------- AKTIV ANDNINGSSPELARE (DAGLIGT, AKUT DOS, RAMP, EGET TEMPO + AUTO-RESONANS) ----------
  function BreathingPacerView({
    title, subtitle, mode, preset, initialPace, initialMinutes, initialPosture,
    autoStart = false, prefs, recentSessions = [], onUpdatePrefs, onApplyActivePace, onEditPace = null, volume, breathingVolume = 1, onChangeBreathingVolume = null, masterVolume = 1.0, onComplete, onBack,
    notificationsEnabled = true, vibrateAlerts = false, mechanicsDone = true, onOpenMechanics = null
  }) {
    const hr = useHrMonitor();
    const breathNotif = useBreathingNotifications(notificationsEnabled);
    const basePace = useMemo(() => initialPace || BP.paceFromBpm(6.0, prefs.ieStyle), [initialPace, prefs.ieStyle]);
    const supportsAutoResonance = !preset || !!preset.usesPersonalRf;
    const isRamp = !!(preset && Array.isArray(preset.rampStages) && preset.rampStages.length);

    const [pace, setPace] = useState(() => basePace);
    const [altRatioOn, setAltRatioOn] = useState(false);
    const [autoResOn, setAutoResOn] = useState(() => supportsAutoResonance && !!(prefs && prefs.autoResonance));
    const [autoState, setAutoState] = useState(null);
    const [appliedNewPace, setAppliedNewPace] = useState(false);
    const [minutes, setMinutes] = useState(initialMinutes || (preset && preset.defaultMinutes) || 5);
    const [posture, setPosture] = useState(initialPosture || (preset && preset.defaultPosture) || prefs.defaultPosture || 'supine');
    const [zenMode, setZenMode] = useState(!!prefs.zenMode);
    const [audioMode, setAudioMode] = useState(prefs.audioMode || 'chime');
    const [duckOtherAudio, setDuckOtherAudio] = useState(prefs.duckOtherAudio !== false);
    const [haptics, setHaptics] = useState(prefs.haptics !== false);

    const isStandardPreset = !!preset;
    const allowsBaseline = !isStandardPreset || !!(preset && preset.usesHrv);
    const [stage, setStage] = useState('ready'); // 'ready' | 'baseline' | 'running' | 'paused' | 'done'
    const BASELINE_SEC = 60;
    const [baselineOn, setBaselineOn] = useState(() => (allowsBaseline ? (prefs.baselineBeforeSession !== false) : false));
    const [baselineElapsed, setBaselineElapsed] = useState(0);
    const [elapsedSec, setElapsedSec] = useState(0);
    const [breathNum, setBreathNum] = useState(1);
    const [evalState, setEvalState] = useState(() => BP.evaluateBreathPhase(0, basePace));
    const [liveMetrics, setLiveMetrics] = useState({ ready: false, coherencePct: null, rsaAmp: null, sdnnMs: null, rmssdMs: null, hrvScore: null, sparkline: [] });
    const [showMetricsHelp, setShowMetricsHelp] = useState(false);
    const [summary, setSummary] = useState(null);
    const prevSessionSnapshotRef = useRef(null);
    const avgHrvScoreSnapshotRef = useRef(null);

    const totalSec = minutes * 60;
    const audioRef = useRef(null);
    const rafRef = useRef(null);
    const startTsRef = useRef(0);
    const pausedAccumRef = useRef(0);
    const pauseStartedRef = useRef(0);
    const lastPhaseRef = useRef(null);
    const lastPacketSeqRef = useRef(hr.packetSeq || 0);
    const rrBufRef = useRef([]);
    const bpmBufRef = useRef([]);
    const contactTotalRef = useRef(0);
    const contactLostRef = useRef(0);
    const baselineRrRef = useRef([]);
    const baselineBpmRef = useRef([]);
    const baselineContactTotalRef = useRef(0);
    const baselineContactLostRef = useRef(0);
    const baselineStartRef = useRef(0);
    const baselineResultRef = useRef(null);
    const liveWaveTrackerRef = useRef(null);
    const coherenceSamplesRef = useRef([]);
    const rsaSamplesRef = useRef([]);
    const sdnnSamplesRef = useRef([]);
    const rmssdSamplesRef = useRef([]);
    const detectedTierRef = useRef('none');
    const liveEvalTimerRef = useRef(0);
    const activePaceRef = useRef(pace);

    // Sömlös andetagskontinuitet så att Auto-Resonans bara byter tempo exakt vid nästa inandning
    const cycleOriginSecRef = useRef(0);
    const breathCountRef = useRef(0);
    const pendingAutoBpmRef = useRef(null);
    const autoCtrlRef = useRef(null);
    const autoResOnRef = useRef(autoResOn);
    const segRrIdxRef = useRef(0);
    const segBpmIdxRef = useRef(0);
    const baselineHrRef = useRef(null);

    autoResOnRef.current = autoResOn;
    useScreenWakeLock(stage === 'running' || stage === 'baseline');

    // Beräkna aktuellt tempo vid flerstegs-ramp eller alt-rytm; annars styrs `pace` (inkl. Auto-Resonans).
    const effectivePace = useMemo(() => {
      if (isRamp) {
        const frac = totalSec > 0 ? Math.min(0.999, elapsedSec / totalSec) : 0;
        let acc = 0;
        for (let i = 0; i < preset.rampStages.length; i++) {
          acc += preset.rampStages[i].frac;
          if (frac <= acc || i === preset.rampStages.length - 1) {
            return BP.paceFromBpm(preset.rampStages[i].bpm, prefs.ieStyle || '40:60');
          }
        }
      }
      if (preset && preset.altPace && altRatioOn) return preset.altPace;
      return pace;
    }, [isRamp, preset, totalSec, elapsedSec, altRatioOn, pace, prefs.ieStyle]);

    activePaceRef.current = effectivePace;

    useEffect(() => {
      audioRef.current = createBreathAudio();
      return () => {
        if (audioRef.current) audioRef.current.dispose();
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
      };
    }, []);

    const ingestHrSample = useCallback((nowRelSec, pkt) => {
      if (!pkt) return;
      contactTotalRef.current++;
      if (pkt.contact === false) contactLostRef.current++;
      if (pkt.bpm > 0) {
        bpmBufRef.current.push({ tSec: nowRelSec, bpm: pkt.bpm });
        if (baselineHrRef.current == null && bpmBufRef.current.length >= 10) {
          const first10 = bpmBufRef.current.slice(0, 10);
          baselineHrRef.current = first10.reduce((a, b) => a + b.bpm, 0) / first10.length;
        }
      }
      if (pkt.hasRR && Array.isArray(pkt.rrMs) && pkt.rrMs.length) {
        detectedTierRef.current = 'rr';
        for (let i = 0; i < pkt.rrMs.length; i++) {
          const v = pkt.rrMs[i];
          if (v >= DSP.MIN_RR_MS && v <= DSP.MAX_RR_MS) {
            rrBufRef.current.push(v);
          }
        }
      } else if (detectedTierRef.current !== 'rr' && pkt.bpm > 0) {
        detectedTierRef.current = 'bpm';
      }
      if (!liveWaveTrackerRef.current && DSP.createLiveWaveTracker) {
        liveWaveTrackerRef.current = DSP.createLiveWaveTracker();
      }
      if (liveWaveTrackerRef.current) {
        liveWaveTrackerRef.current.ingest(nowRelSec, pkt);
      }
    }, []);

    const bleDeduperRef = useRef(null);
    if (!bleDeduperRef.current) bleDeduperRef.current = createBlePacketDeduper();

    const drainBackgroundBle = useCallback(() => {
      if (!startTsRef.current) return;
      drainNativeBlePackets((tsMs, parsed, rawB64) => {
        if (bleDeduperRef.current && !bleDeduperRef.current.acceptDrained(tsMs, rawB64)) return;
        const relSec = Math.max(0, (tsMs - startTsRef.current - pausedAccumRef.current) / 1000);
        ingestHrSample(relSec, parsed);
      });
    }, [ingestHrSample]);

    // Samla BLE-paket deduplicerade med packetSeq under pågående pass och ev. basmätning.
    useEffect(() => {
      if (stage !== 'running' && stage !== 'baseline') {
        lastPacketSeqRef.current = hr.packetSeq || 0;
        return;
      }
      if (!hr || hr.status !== 'connected') return;
      if (hr.packetSeq && hr.packetSeq !== lastPacketSeqRef.current) {
        lastPacketSeqRef.current = hr.packetSeq;
        if (stage === 'baseline') {
          if (isNativeBleBuffering()) return;
          if (bleDeduperRef.current && !bleDeduperRef.current.acceptLive(hr.ts, hr.rawPacket)) return;
          baselineContactTotalRef.current++;
          if (hr.contact === false) baselineContactLostRef.current++;
          if (hr.bpm && hr.bpm >= 30 && hr.bpm <= 230) baselineBpmRef.current.push(hr.bpm);
          if (hr.hasRR && Array.isArray(hr.rrMs) && hr.rrMs.length) {
            for (let i = 0; i < hr.rrMs.length; i++) {
              const v = hr.rrMs[i];
              if (v >= DSP.MIN_RR_MS && v <= DSP.MAX_RR_MS) baselineRrRef.current.push(v);
            }
          }
        } else {
          if (isNativeBleBuffering()) return;
          if (bleDeduperRef.current && !bleDeduperRef.current.acceptLive(hr.ts, hr.rawPacket)) return;
          const nowRelSec = Math.max(0, (Date.now() - startTsRef.current - pausedAccumRef.current) / 1000);
          ingestHrSample(nowRelSec, { bpm: hr.bpm, hasRR: hr.hasRR, rrMs: hr.rrMs, contact: hr.contact });
        }
      }
    }, [stage, hr.status, hr.packetSeq, hr.ts, hr.rawPacket, hr.bpm, hr.hasRR, hr.rrMs, hr.contact, ingestHrSample]);

    const hrPulseRef = useRef(null);
    hrPulseRef.current = (hr && hr.status === 'connected' && hr.contact !== false && hr.bpm) ? hr.bpm : null;

    // Synka aktivt andningspass (inkl. 60 s baslinje + efterföljande andningsfas) till Android Foreground Service & webbnotiser.
    const pushNativeBreathing = useCallback((overridePace) => {
      const nowMs = Date.now();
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
      const buildRampSegments = (baseOffsetSec) => {
        let accSec = 0;
        return preset.rampStages.map((st, idx) => {
          const stDur = Math.round(totalSec * st.frac);
          const stPace = BP.paceFromBpm(st.bpm, (prefs && prefs.ieStyle) || '40:60');
          const segStart = baseOffsetSec + accSec;
          const segObj = {
            start: segStart,
            seconds: idx === preset.rampStages.length - 1 ? Math.max(1, totalSec - accSec) : stDur,
            phase: `${formatBpmNum(st.bpm)} /min`,
            target: formatPaceRhythmCompact(stPace) || postureLabel(posture),
            pace: buildPacePayload(stPace, segStart)
          };
          accSec += stDur;
          return segObj;
        });
      };
      if (stage === 'baseline') {
        const baseEl = Math.max(0, (nowMs - baselineStartRef.current) / 1000);
        const p = overridePace || activePaceRef.current;
        const baseSeg = {
          start: 0,
          seconds: BASELINE_SEC,
          phase: tr('Baslinje', 'Baseline'),
          target: tr('Andas naturligt', 'Breathe naturally'),
          pace: null
        };
        const followSegs = (isRamp && preset && Array.isArray(preset.rampStages))
          ? buildRampSegments(BASELINE_SEC)
          : [{
              start: BASELINE_SEC,
              seconds: totalSec,
              phase: title || tr('Andning', 'Breathing'),
              target: formatPaceRhythmCompact(p) || postureLabel(posture),
              pace: buildPacePayload(p, BASELINE_SEC)
            }];
        breathNotif.syncPlan({
          running: true,
          mode: 'breathing',
          activity: title || tr('Andning', 'Breathing'),
          lang,
          offset: baseEl,
          resumedAt: nowMs,
          totalSec: BASELINE_SEC + totalSec,
          pulse: hrPulseRef.current,
          muted: audioMode === 'off' || volume <= 0.005,
          voiceMuted: true,
          hrAlerts: false,
          audioMode,
          duckOtherAudio,
          volume,
          haptics,
          vibrateAlerts: !!vibrateAlerts,
          rhythmLabel: formatPaceRhythmCompact(p),
          posture: postureLabel(posture),
          breathOffset: 0,
          pace: null,
          segments: [baseSeg].concat(followSegs)
        });
        return;
      }
      const curElapsed = Math.max(0, (nowMs - startTsRef.current - pausedAccumRef.current) / 1000);
      const p = overridePace || activePaceRef.current;
      const segs = (isRamp && preset && Array.isArray(preset.rampStages))
        ? buildRampSegments(0)
        : [];
      breathNotif.syncPlan({
        running: true,
        mode: 'breathing',
        activity: title || tr('Andning', 'Breathing'),
        lang,
        offset: curElapsed,
        resumedAt: nowMs,
        totalSec,
        pulse: hrPulseRef.current,
        muted: audioMode === 'off' || volume <= 0.005,
        voiceMuted: true,
        hrAlerts: false,
        audioMode,
        duckOtherAudio,
        volume,
        haptics,
        vibrateAlerts: !!vibrateAlerts,
        rhythmLabel: formatPaceRhythmCompact(p),
        posture: postureLabel(posture),
        breathOffset: isRamp ? 0 : breathCountRef.current,
        pace: buildPacePayload(p, isRamp ? 0 : cycleOriginSecRef.current),
        segments: segs
      });
    }, [stage, isRamp, preset, totalSec, prefs, title, posture, audioMode, duckOtherAudio, volume, haptics, vibrateAlerts, breathNotif.syncPlan]);

    useEffect(() => {
      const shouldDuck = stage === 'running' && duckOtherAudio && audioMode !== 'off' && volume > 0.005;
      setNativeBreathingSessionDuck(shouldDuck);
      return () => setNativeBreathingSessionDuck(false);
    }, [stage, duckOtherAudio, audioMode, volume]);

    useEffect(() => {
      if (stage === 'running' || stage === 'baseline') {
        pushNativeBreathing();
      } else {
        breathNotif.stop();
      }
    }, [stage, pace, altRatioOn, audioMode, duckOtherAudio, haptics, volume, vibrateAlerts, pushNativeBreathing, breathNotif.stop]);

    useEffect(() => {
      if (stage !== 'done') return;
      const onVis = () => { if (typeof document !== 'undefined' && !document.hidden) breathNotif.stop(); };
      document.addEventListener('visibilitychange', onVis);
      return () => document.removeEventListener('visibilitychange', onVis);
    }, [stage, breathNotif.stop]);

    const finishSession = useCallback((actualDurationSec, naturalEnd = false) => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (audioRef.current) {
        audioRef.current.stopTone(!!naturalEnd);
        if (naturalEnd && audioMode !== 'off' && volume > 0.005 && !isNativeBgHandlingAudio(breathNotif.isNativeActiveRef.current)) {
          audioRef.current.playCompleteChord(volume);
        }
      }
      drainBackgroundBle();
      if (typeof document !== 'undefined' && document.hidden) {
        breathNotif.completed(title || tr('Andning', 'Breathing'), audioMode === 'off' || volume <= 0.005, { vibrate: !!vibrateAlerts });
      } else {
        breathNotif.stop();
      }

      const bpms = bpmBufRef.current;
      const tier = detectedTierRef.current;
      const contactLostPct = contactTotalRef.current ? (contactLostRef.current / contactTotalRef.current) * 100 : 0;
      const baseRes = baselineResultRef.current;
      const baseHr = baseRes && baseRes.hr != null ? baseRes.hr : null;

      // Korrekt hel-pass-analys på hela rena RR-/BPM-serien (inkl. paket som samlats i bakgrunden).
      const full = DSP.analyzeSession ? DSP.analyzeSession({
        rateBpm: activePaceRef.current.bpm,
        rrMs: rrBufRef.current,
        bpmSamples: bpms,
        wallMs: actualDurationSec * 1000,
        sensorTier: tier,
        baselineHr: baseHr,
        contactLostPct,
        trimSec: actualDurationSec >= 60 ? 20 : 0
      }) : null;

      // Fallback till rullande snitt endast om passet avbröts extremt tidigt innan full analys gav data.
      const fallAvg = (arr, decimals = 0) => {
        if (!arr || !arr.length) return null;
        const m = arr.reduce((a, b) => a + b, 0) / arr.length;
        const f = Math.pow(10, decimals);
        return Math.round(m * f) / f;
      };

      const meanHr = (full && full.meanHr != null) ? full.meanHr : (bpms.length >= 4 ? Math.round(bpms.reduce((a, b) => a + b.bpm, 0) / bpms.length) : null);
      const hrDelta = (full && full.hrDelta != null) ? full.hrDelta : null;
      const hrDeltaSource = (full && full.hrDeltaSource) ? full.hrDeltaSource : null;
      const avgCoherencePct = (full && full.avgCoherencePct != null) ? full.avgCoherencePct : fallAvg(coherenceSamplesRef.current, 0);
      const rsaAmp = (full && full.rsaAmp != null) ? full.rsaAmp : fallAvg(rsaSamplesRef.current, 1);
      const sdnnMs = (full && full.sdnnMs != null) ? full.sdnnMs : fallAvg(sdnnSamplesRef.current, 1);
      const rmssdMs = (full && full.rmssdMs != null) ? full.rmssdMs : fallAvg(rmssdSamplesRef.current, 1);
      const hrvScore = (full && full.hrvScore != null) ? full.hrvScore : (rmssdMs != null && DSP.computeHrvScore ? DSP.computeHrvScore(rmssdMs) : null);

      // Snapshot av förra passet och snitt-HRV innan nytt pass sparas
      const histList = Array.isArray(recentSessions) && recentSessions.length ? recentSessions : (BP.load().sessions || []);
      const prevWithHrv = histList.find(s => s && (s.hrvScore != null || s.rmssdMs != null)) || histList[0] || null;
      const scores = histList
        .map(s => (s && s.hrvScore != null) ? s.hrvScore : (s && s.rmssdMs != null && DSP.computeHrvScore ? DSP.computeHrvScore(s.rmssdMs) : null))
        .filter(v => typeof v === 'number' && isFinite(v));
      prevSessionSnapshotRef.current = prevWithHrv;
      avgHrvScoreSnapshotRef.current = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;

      const autoSnap = autoCtrlRef.current ? autoCtrlRef.current.getState() : null;
      const sum = {
        mode: mode || 'daily',
        presetId: preset ? preset.id : null,
        usesHrv: preset ? preset.usesHrv !== false : true,
        bpm: activePaceRef.current.bpm,
        inhaleSec: activePaceRef.current.inhaleSec,
        exhaleSec: activePaceRef.current.exhaleSec,
        startBpm: basePace.bpm,
        autoResUsed: !!(supportsAutoResonance && autoResOnRef.current && autoSnap && tier !== 'none'),
        autoBestBpm: autoSnap ? autoSnap.bestBpm : null,
        autoStatus: autoSnap ? autoSnap.status : null,
        autoDeltaPct: autoSnap ? autoSnap.deltaPct : 0,
        durationSec: Math.round(actualDurationSec),
        posture,
        sensorTier: tier,
        meanHr,
        minHr: full ? full.minHr : null,
        maxHr: full ? full.maxHr : null,
        hrDelta,
        hrDeltaSource,
        avgCoherencePct,
        rsaAmp,
        plv: full ? full.plv : null,
        peakFreqBpm: full ? full.peakFreqBpm : null,
        adherenceOk: full ? full.adherenceOk : null,
        sdnnMs,
        rmssdMs,
        lnRmssd: full ? full.lnRmssd : (rmssdMs > 0 ? Math.round(Math.log(rmssdMs) * 100) / 100 : null),
        hrvScore,
        peakRmssdMs: full ? full.peakRmssdMs : null,
        peakHrvScore: full ? full.peakHrvScore : null,
        pnn50Pct: full ? full.pnn50Pct : null,
        meanRrMs: full ? full.meanRrMs : null,
        lfPowerMs2: full ? full.lfPowerMs2 : null,
        hfPowerMs2: full ? full.hfPowerMs2 : null,
        totalPowerMs2: full ? full.totalPowerMs2 : null,
        lfHfRatio: full ? full.lfHfRatio : null,
        baselineHr: baseHr,
        baselineMinHr: baseRes && baseRes.minHr != null ? baseRes.minHr : null,
        baselineMaxHr: baseRes && baseRes.maxHr != null ? baseRes.maxHr : null,
        baselineRmssdMs: baseRes && baseRes.rmssdMs != null ? baseRes.rmssdMs : null,
        baselineSdnnMs: baseRes && baseRes.sdnnMs != null ? baseRes.sdnnMs : null,
        baselineLnRmssd: baseRes && baseRes.lnRmssd != null ? baseRes.lnRmssd : null,
        baselineHrvScore: baseRes && baseRes.hrvScore != null ? baseRes.hrvScore : null,
        baselineHrCurve: baseRes && Array.isArray(baseRes.hrCurve) ? baseRes.hrCurve : null,
        signalQuality: full ? full.signalQuality : null,
        hrCurve: full && Array.isArray(full.hrCurve) ? full.hrCurve : null
      };
      setSummary(sum);
      setStage('done');
      if (onComplete && actualDurationSec >= 20) onComplete(sum);
    }, [mode, preset, posture, basePace.bpm, supportsAutoResonance, recentSessions, onComplete, drainBackgroundBle, title, audioMode, volume, vibrateAlerts, breathNotif.completed, breathNotif.stop]);

    // 60 fps mjuk pacer-loop i förgrund + 120 ms bakgrunds-ticker med sömlösa andetagsskarvar för Auto-Resonans
    useEffect(() => {
      if (stage !== 'running') {
        if (audioRef.current) audioRef.current.stopTone();
        return;
      }
      let lastNotifKey = '';
      const tick = () => {
        const nowMs = Date.now();
        const el = (nowMs - startTsRef.current - pausedAccumRef.current) / 1000;
        if (el >= totalSec) {
          setElapsedSec(totalSec);
          finishSession(totalSec, true);
          return false;
        }
        if (liveWaveTrackerRef.current) {
          liveWaveTrackerRef.current.advance(el);
        }
        setElapsedSec(el);

        let curPace = activePaceRef.current;
        let ev;
        if (isRamp) {
          ev = BP.evaluateBreathPhase(el, curPace);
          setBreathNum(ev.cycleIndex + 1);
        } else {
          let localSec = el - cycleOriginSecRef.current;
          while (localSec >= curPace.cycleSec && curPace.cycleSec > 0) {
            cycleOriginSecRef.current += curPace.cycleSec;
            breathCountRef.current += 1;
            localSec = el - cycleOriginSecRef.current;
            // Applicera köat Auto-Resonans-tempo exakt vid ny inandning (helt ryckfritt!)
            if (pendingAutoBpmRef.current != null) {
              const nextBpm = pendingAutoBpmRef.current;
              pendingAutoBpmRef.current = null;
              const style = curPace.ieStyle || (prefs && prefs.ieStyle) || '40:60';
              const nextPace = BP.paceFromBpm(nextBpm, style);
              curPace = nextPace;
              activePaceRef.current = nextPace;
              setPace(nextPace);
              segRrIdxRef.current = rrBufRef.current.length;
              segBpmIdxRef.current = bpmBufRef.current.length;
              if (autoCtrlRef.current && autoCtrlRef.current.markSegmentStarted) {
                autoCtrlRef.current.markSegmentStarted(el);
              }
            }
          }
          setBreathNum(breathCountRef.current + 1);
          ev = BP.evaluateBreathPhase(Math.max(0, localSec), curPace);
        }
        setEvalState(ev);

        const remSec = Math.max(0, totalSec - el);
        const endFade = remSec < 4.5 ? Math.max(0.06, 0.5 - 0.5 * Math.cos(Math.PI * remSec / 4.5)) : 1.0;
        const nativeBgAudio = isNativeBgHandlingAudio(breathNotif.isNativeActiveRef.current);
        if (ev.phase !== lastPhaseRef.current) {
          lastPhaseRef.current = ev.phase;
          if (!nativeBgAudio && remSec >= 1.8) {
            if (audioRef.current) {
              audioRef.current.playPhaseCue(audioMode, ev.phase, volume * endFade);
            }
            vibratePhase(ev.phase, haptics);
          }
        }
        if (!nativeBgAudio && isContinuousAudioMode(audioMode) && audioRef.current) {
          audioRef.current.updateContinuous(audioMode, ev.phase, ev.orbScale, ev.phaseProgress, volume * endFade);
        } else if (audioRef.current) {
          audioRef.current.stopTone();
        }
        const pulseVal = hrPulseRef.current;
        const phaseSecLeft = Math.max(1, Math.ceil(ev.phaseRemainingSec || 0));
        const notifKey = `${ev.phase}|${phaseSecLeft}|${Math.ceil(remSec)}|${pulseVal ?? 'none'}`;
        if (notifKey !== lastNotifKey) {
          lastNotifKey = notifKey;
          const curBpmPace = activePaceRef.current && activePaceRef.current.bpm ? `${formatBpmNum(activePaceRef.current.bpm)} /min` : '';
          const curBreathIdx = isRamp ? (ev.cycleIndex + 1) : (breathCountRef.current + 1);
          const phaseArrow = breathNotifPhaseArrow(ev.phase);
          const waveDots = breathWaveDots(ev.orbScale);
          breathNotif.update({
            key: notifKey,
            title: `${phaseArrow} ${breathNotifPhaseLabel(ev.phase)} (${phaseSecLeft}s) · ${title || tr('Andning', 'Breathing')}`,
            body: `${waveDots} · ${curBpmPace ? curBpmPace + ' · ' : ''}${formatBreathNotifTime(remSec)} ${tr('kvar', 'left')}\n${tr('Andetag', 'Breath')} #${curBreathIdx}` + (pulseVal ? ` · ♥ ${pulseVal} bpm` : ''),
            pulse: pulseVal
          });
        }

        // Räkna tidsbaserad live-biofeedback + Auto-Resonans varje 1.0 s (själva vågen rullar i 60 fps)
        if (nowMs - liveEvalTimerRef.current >= 1000) {
          liveEvalTimerRef.current = nowMs;
          const tier = detectedTierRef.current;
          if (tier === 'rr' && rrBufRef.current.length >= 16) {
            const winCohRR = DSP.sliceRecentRRBySec ? DSP.sliceRecentRRBySec(rrBufRef.current, 45, 16, 120) : rrBufRef.current.slice(-60);
            const winHrvRR = DSP.sliceRecentRRBySec ? DSP.sliceRecentRRBySec(rrBufRef.current, 30, 14, 90) : rrBufRef.current.slice(-42);
            const m = DSP.computeLiveMetrics({ rateBpm: activePaceRef.current.bpm, rrMs: winCohRR, sensorTier: 'rr' });
            const hrvLive = (DSP.computeHrvMetrics && winHrvRR.length >= 14)
              ? DSP.computeHrvMetrics(winHrvRR, { curvePoints: 0 })
              : null;
            const merged = Object.assign({}, m, hrvLive && hrvLive.valid ? {
              sdnnMs: hrvLive.sdnnMs,
              rmssdMs: hrvLive.rmssdMs,
              lnRmssd: hrvLive.lnRmssd,
              hrvScore: hrvLive.hrvScore
            } : {});
            setLiveMetrics(merged);
            if (merged.ready && merged.coherencePct != null) {
              coherenceSamplesRef.current.push(merged.coherencePct);
              if (merged.rsaAmp != null) rsaSamplesRef.current.push(merged.rsaAmp);
              if (merged.sdnnMs != null) sdnnSamplesRef.current.push(merged.sdnnMs);
              if (merged.rmssdMs != null) rmssdSamplesRef.current.push(merged.rmssdMs);
            }
          } else if (tier === 'bpm' && bpmBufRef.current.length >= 16) {
            const cutoff = Math.max(0, el - 45);
            const winBpm = bpmBufRef.current.filter(s => s && s.tSec >= cutoff);
            const m = DSP.computeLiveMetrics({ rateBpm: activePaceRef.current.bpm, bpmSamples: winBpm.length >= 12 ? winBpm : bpmBufRef.current.slice(-45), sensorTier: 'bpm' });
            setLiveMetrics(m);
            if (m.ready && m.coherencePct != null) {
              coherenceSamplesRef.current.push(m.coherencePct);
              if (m.rsaAmp != null) rsaSamplesRef.current.push(m.rsaAmp);
            }
          }

          // Adaptiv frekvenslåsning (Auto-Resonans): vänta om ett tempobyte redan är köat till nästa inandning
          if (supportsAutoResonance && autoResOnRef.current && autoCtrlRef.current && tier !== 'none' && pendingAutoBpmRef.current == null) {
            const segRR = rrBufRef.current.slice(segRrIdxRef.current);
            const segBpm = bpmBufRef.current.slice(segBpmIdxRef.current);
            const res = autoCtrlRef.current.evaluate({
              elapsedSec: el,
              rrMs: segRR,
              bpmSamples: segBpm,
              sensorTier: tier,
              baselineHr: baselineHrRef.current
            });
            setAutoState(res);
            if (res.changed && res.targetBpm) {
              pendingAutoBpmRef.current = res.targetBpm;
            } else if (res.evaluated) {
              // Nollställ segmentbufferten även i locked-läge eller kasserat segment (annars falsk dubblett-RR!)
              segRrIdxRef.current = rrBufRef.current.length;
              segBpmIdxRef.current = bpmBufRef.current.length;
            }
          }
        }
        return true;
      };

      const onVisibilityHide = () => {
        if (breathNotif.isNativeActiveRef.current && audioRef.current) {
          audioRef.current.stopTone();
        }
      };

      const onVisibilityResume = () => {
        drainBackgroundBle();
        // Synka aktuell fas utan att dubbelspela klangen när vi kommer tillbaka mitt i ett andetag
        const el = Math.max(0, (Date.now() - startTsRef.current - pausedAccumRef.current) / 1000);
        if (el < totalSec) {
          const curPace = activePaceRef.current;
          const evNow = isRamp
            ? BP.evaluateBreathPhase(el, curPace)
            : BP.evaluateBreathPhase(Math.max(0, el - cycleOriginSecRef.current), curPace);
          if (breathNotif.isNativeActiveRef.current) lastPhaseRef.current = evNow.phase;
        }
      };

      return startDualTicker(tick, onVisibilityResume, 120, onVisibilityHide);
    }, [stage, totalSec, isRamp, supportsAutoResonance, prefs, audioMode, haptics, volume, finishSession, drainBackgroundBle]);

    const beginPacing = useCallback((baseResult, startedAtMs = null, initialPackets = null) => {
      if (!initialPackets) clearNativeBlePackets();
      if (bleDeduperRef.current) bleDeduperRef.current.reset();
      baselineResultRef.current = baseResult || null;
      setPace(basePace);
      activePaceRef.current = basePace;
      setAppliedNewPace(false);
      rrBufRef.current = [];
      bpmBufRef.current = [];
      contactTotalRef.current = 0;
      contactLostRef.current = 0;
      liveWaveTrackerRef.current = DSP.createLiveWaveTracker ? DSP.createLiveWaveTracker() : null;
      coherenceSamplesRef.current = [];
      rsaSamplesRef.current = [];
      sdnnSamplesRef.current = [];
      rmssdSamplesRef.current = [];
      baselineHrRef.current = (baseResult && baseResult.hr != null) ? baseResult.hr : null;
      segRrIdxRef.current = 0;
      segBpmIdxRef.current = 0;
      cycleOriginSecRef.current = 0;
      breathCountRef.current = 0;
      pendingAutoBpmRef.current = null;
      setBreathNum(1);

      if (supportsAutoResonance && DSP.createAutoResonanceController) {
        autoCtrlRef.current = DSP.createAutoResonanceController({ startBpm: basePace.bpm });
        setAutoState(autoCtrlRef.current.getState());
      } else {
        autoCtrlRef.current = null;
        setAutoState(null);
      }

      detectedTierRef.current = (hr.status === 'connected' ? (hr.hasRR ? 'rr' : 'bpm') : 'none');
      lastPacketSeqRef.current = hr.packetSeq || 0;
      const startMs = (typeof startedAtMs === 'number' && startedAtMs > 0) ? startedAtMs : Date.now();
      const initialEl = Math.max(0, (Date.now() - startMs) / 1000);
      if (initialEl > 0.5 && initialEl < totalSec && breathNotif.isNativeActiveRef.current) {
        const evNow = BP.evaluateBreathPhase(initialEl, basePace);
        lastPhaseRef.current = evNow.phase;
      } else {
        lastPhaseRef.current = null;
      }
      pausedAccumRef.current = 0;
      startTsRef.current = startMs;
      liveEvalTimerRef.current = 0;
      setElapsedSec(initialEl);
      if (Array.isArray(initialPackets) && initialPackets.length) {
        for (let i = 0; i < initialPackets.length; i++) {
          const item = initialPackets[i];
          if (item && item.parsed) {
            if (bleDeduperRef.current && !bleDeduperRef.current.acceptDrained(item.tsMs, item.rawB64)) continue;
            ingestHrSample(Math.max(0, (item.tsMs - startMs) / 1000), item.parsed);
          }
        }
      }
      if (audioRef.current) audioRef.current.stopPreview();
      setLiveMetrics({ ready: false, coherencePct: null, rsaAmp: null, sdnnMs: null, rmssdMs: null, hrvScore: null, sparkline: [] });
      setStage('running');
    }, [basePace, totalSec, supportsAutoResonance, hr.status, hr.hasRR, hr.packetSeq, ingestHrSample, breathNotif.isNativeActiveRef]);

    const finishBaseline = useCallback((skipped = false) => {
      if (skipped) {
        beginPacing(null);
        return;
      }
      const nowMs = Date.now();
      const baselineEndMs = baselineStartRef.current ? (baselineStartRef.current + BASELINE_SEC * 1000) : nowMs;
      const postBaselinePackets = [];
      drainNativeBlePackets((tsMs, parsed, rawB64) => {
        if (tsMs < baselineEndMs) {
          if (bleDeduperRef.current && !bleDeduperRef.current.acceptDrained(tsMs, rawB64)) return;
          baselineContactTotalRef.current++;
          if (parsed.contact === false) baselineContactLostRef.current++;
          if (parsed.bpm && parsed.bpm >= 30 && parsed.bpm <= 230) baselineBpmRef.current.push(parsed.bpm);
          if (parsed.hasRR && Array.isArray(parsed.rrMs) && parsed.rrMs.length) {
            for (let i = 0; i < parsed.rrMs.length; i++) baselineRrRef.current.push(parsed.rrMs[i]);
          }
        } else {
          postBaselinePackets.push({ tsMs, parsed, rawB64 });
        }
      });
      const bpms = baselineBpmRef.current;
      const rrs = baselineRrRef.current;
      const contactLostPct = baselineContactTotalRef.current
        ? (baselineContactLostRef.current / baselineContactTotalRef.current) * 100
        : 0;
      let baseRes = null;
      if (rrs.length >= 12 && DSP.computeHrvMetrics) {
        const hrv = DSP.computeHrvMetrics(rrs, { wallMs: BASELINE_SEC * 1000, contactLostPct, curvePoints: 32 });
        if (hrv && hrv.valid) {
          baseRes = {
            hr: hrv.meanHr != null ? Math.round(hrv.meanHr) : (bpms.length >= 3 ? Math.round(bpms.reduce((a, b) => a + b, 0) / bpms.length) : null),
            minHr: hrv.minHr,
            maxHr: hrv.maxHr,
            rmssdMs: hrv.rmssdMs,
            sdnnMs: hrv.sdnnMs,
            lnRmssd: hrv.lnRmssd,
            hrvScore: hrv.hrvScore,
            hrCurve: hrv.hrCurve,
            signalQuality: hrv.quality
          };
        }
      }
      if (!baseRes && bpms.length >= 3) {
        const avgB = Math.round(bpms.reduce((a, b) => a + b, 0) / bpms.length);
        baseRes = {
          hr: avgB,
          minHr: Math.round(Math.min(...bpms)),
          maxHr: Math.round(Math.max(...bpms)),
          rmssdMs: null,
          sdnnMs: null,
          lnRmssd: null,
          hrvScore: null,
          hrCurve: bpms.length >= 4 ? bpms.slice(0, 32) : [],
          signalQuality: null
        };
      }
      const resumedLate = (nowMs - baselineEndMs) > 1500;
      if (audioRef.current && audioMode !== 'off' && !resumedLate && !isNativeBgHandlingAudio(breathNotif.isNativeActiveRef.current)) {
        audioRef.current.playPhaseCue(audioMode, 'inhale', volume);
      }
      beginPacing(baseRes, Math.min(nowMs, baselineEndMs), postBaselinePackets);
    }, [beginPacing, audioMode, volume, breathNotif.isNativeActiveRef]);

    const finishBaselineRef = useRef(finishBaseline);
    finishBaselineRef.current = finishBaseline;

    // 60 s nedräkning för valfri vilobasmätning före andningspasset
    useEffect(() => {
      if (stage !== 'baseline') return;
      let done = false;
      const tickBaseline = () => {
        if (done) return;
        const el = (Date.now() - baselineStartRef.current) / 1000;
        if (el >= BASELINE_SEC) {
          done = true;
          clearInterval(id);
          setBaselineElapsed(BASELINE_SEC);
          finishBaselineRef.current(false);
        } else {
          setBaselineElapsed(el);
          const rem = Math.max(0, BASELINE_SEC - el);
          const pulseVal = hrPulseRef.current;
          breathNotif.update({
            key: `baseline|${Math.ceil(rem)}|${pulseVal ? 'hr' : 'nohr'}`,
            title: `${tr('Baslinje', 'Baseline')} · ${title || tr('Andning', 'Breathing')}`,
            body: `${tr('Andas naturligt', 'Breathe naturally')} · ${formatBreathNotifTime(rem)} ${tr('kvar', 'left')}` + (pulseVal ? `\n♥ ${pulseVal} bpm` : ''),
            pulse: pulseVal
          });
        }
      };
      const id = setInterval(tickBaseline, 250);
      const onVis = () => { if (typeof document !== 'undefined' && !document.hidden) tickBaseline(); };
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVis);
      return () => {
        done = true;
        clearInterval(id);
        if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVis);
      };
    }, [stage, title, breathNotif.update]);

    const startSession = () => {
      breathNotif.ensureEnabled();
      if (baselineOn && hr.status === 'connected') {
        clearNativeBlePackets();
        if (bleDeduperRef.current) bleDeduperRef.current.reset();
        baselineRrRef.current = [];
        baselineBpmRef.current = [];
        baselineContactTotalRef.current = 0;
        baselineContactLostRef.current = 0;
        baselineResultRef.current = null;
        baselineStartRef.current = Date.now();
        lastPacketSeqRef.current = hr.packetSeq || 0;
        setBaselineElapsed(0);
        if (audioRef.current) audioRef.current.stopPreview();
        setStage('baseline');
        return;
      }
      beginPacing(null);
    };

    const toggleBaseline = () => {
      const next = !baselineOn;
      setBaselineOn(next);
      if (onUpdatePrefs && allowsBaseline) onUpdatePrefs({ baselineBeforeSession: next });
    };

    const autoStartedRef = useRef(false);
    useEffect(() => {
      if (autoStart && !autoStartedRef.current) {
        autoStartedRef.current = true;
        beginPacing(null);
      }
    }, [autoStart, beginPacing]);

    const togglePause = () => {
      if (stage === 'running') {
        pauseStartedRef.current = Date.now();
        setStage('paused');
      } else if (stage === 'paused') {
        breathNotif.ensureEnabled();
        pausedAccumRef.current += (Date.now() - pauseStartedRef.current);
        setStage('running');
      }
    };

    const selectAudioMode = (next) => {
      setAudioMode(next);
      if (onUpdatePrefs) onUpdatePrefs({ audioMode: next });
      if (audioRef.current) {
        if (stage === 'running') {
          audioRef.current.stopPreview();
          if (!isContinuousAudioMode(next)) audioRef.current.stopTone();
        } else {
          audioRef.current.previewMode(next, volume);
        }
      }
    };

    const toggleDuckOtherAudio = (next) => {
      const val = typeof next === 'boolean' ? next : !duckOtherAudio;
      setDuckOtherAudio(val);
      if (onUpdatePrefs) onUpdatePrefs({ duckOtherAudio: val });
    };

    const cycleAudioMode = () => selectAudioMode(nextAudioMode(audioMode));

    const toggleZen = () => {
      const next = !zenMode;
      setZenMode(next);
      if (onUpdatePrefs) onUpdatePrefs({ zenMode: next });
    };

    const toggleHaptics = () => {
      const next = !haptics;
      setHaptics(next);
      if (onUpdatePrefs) onUpdatePrefs({ haptics: next });
    };

    const toggleAutoRes = () => {
      const next = !autoResOn;
      setAutoResOn(next);
      if (onUpdatePrefs) onUpdatePrefs({ autoResonance: next });
      if (next && stage === 'running' && !autoCtrlRef.current && DSP.createAutoResonanceController) {
        autoCtrlRef.current = DSP.createAutoResonanceController({ startBpm: activePaceRef.current.bpm });
        segRrIdxRef.current = rrBufRef.current.length;
        segBpmIdxRef.current = bpmBufRef.current.length;
        setAutoState(autoCtrlRef.current.getState());
      }
    };

    const audioLabel = audioModeLabel(audioMode);

    const durationChoices = (preset && preset.durationOptions) || [2, 3, 5, 10, 15, 20];

    const autoStatusLabel = useMemo(() => {
      if (!autoResOn || !autoState || hr.status !== 'connected') return null;
      if (autoState.status === 'paused_smoothed') {
        return { text: tr('Auto pausad (klockan jämnar ut för hårt)', 'Auto paused (watch over-smoothing)'), cls: 'bg-amber-500/15 border-amber-400/30 text-amber-200' };
      }
      if (autoState.status === 'locked') {
        const gain = autoState.deltaPct > 2 ? ` (+${autoState.deltaPct}%)` : '';
        return { text: tr(`Auto-låst · ${formatBpmNum(autoState.bestBpm)} /min${gain}`, `Auto-locked · ${formatBpmNum(autoState.bestBpm)} /min${gain}`), cls: 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200' };
      }
      if (autoState.status === 'probing') {
        return { text: tr(`Auto provar ${formatBpmNum(autoState.targetBpm)} /min…`, `Auto probing ${formatBpmNum(autoState.targetBpm)} /min…`), cls: 'bg-sky-500/15 border-sky-400/35 text-sky-200' };
      }
      return { text: tr(`Auto stabiliserar (${formatBpmNum(autoState.anchorBpm)} /min)…`, `Auto settling (${formatBpmNum(autoState.anchorBpm)} /min)…`), cls: 'bg-teal-500/15 border-teal-400/30 text-teal-200' };
    }, [autoResOn, autoState, hr.status]);

    return (
      <div className="h-full flex flex-col p-4 sm:p-6 overflow-hidden text-left w-full mx-auto">
        <FlowHeader
          onBack={() => {
            if (audioRef.current) audioRef.current.stopTone();
            onBack();
          }}
          center={title || tr('Andningspass', 'Breathing session')}
          right={
            <div className="flex items-center justify-end gap-1.5">
              {HrHeaderButton && <HrHeaderButton compact />}
              <span className="tabular-nums">{stage === 'running' || stage === 'paused' ? fmt(Math.max(0, totalSec - elapsedSec)) : `${minutes} min`}</span>
            </div>
          }
        />

        {stage === 'ready' && !autoStart && (
          <div className="flex-1 overflow-y-auto scrollbar-hide space-y-3 pb-3">
            {!mechanicsDone && onOpenMechanics && (
              <div className="rounded-[20px] bg-sky-500/10 border border-sky-400/25 p-3.5 flex items-center justify-between gap-3">
                <div className="text-[11px] text-sky-100 leading-relaxed">
                  <strong className="block text-xs text-white">{tr('Rekommenderas första gången', 'Recommended first time')}</strong>
                  {tr('Gör gärna den 5-minuters guidade andningsträningen först för att hitta lätta, bekväma andetag.', 'Try the 5-min guided Breathing Lesson first to settle into light, comfortable breaths.')}
                </div>
                <button type="button" onClick={onOpenMechanics} className="shrink-0 px-3 py-2 rounded-xl bg-sky-500/25 border border-sky-400/40 text-[11px] font-bold text-white active:scale-95 transition-all">
                  {tr('Starta 5 min', 'Start 5 min')}
                </button>
              </div>
            )}
            {/* Lugn inforuta överst (ersätter gul varningstriangel) */}
            <div className="rounded-[18px] bg-sky-500/[0.08] border border-sky-400/20 px-3.5 py-2.5 flex items-start gap-2.5 text-[11px] text-white/75 leading-relaxed">
              <svg className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <div>
                <strong className="text-white/90">{tr('Andas lätt & tyst:', 'Breathe lightly & quietly:')}</strong>{' '}
                {preset && preset.safetySv
                  ? tr(preset.safetySv, preset.safetyEn)
                  : tr('Ta mjuka näsandetag (~70 % volym) utan att kippa eller hålla andan med tryck. Avbryt direkt vid yrsel, stickningar eller lufthunger.', 'Take soft nasal breaths (~70% volume) without gasping or holding breath with strain. Stop immediately if dizzy, tingling, or air-hungry.')}
              </div>
            </div>

            <div className="nordic-card rounded-[22px] p-3.5 sm:p-4 space-y-3.5">
              {/* Kompakt topp: Tempo */}
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-white/45">{tr('Tempo', 'Pace')}</div>
                  <div className="text-base font-bold text-white tabular-nums leading-tight mt-0.5 truncate">{formatPaceShort(effectivePace)}</div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {preset && preset.altPace && (
                    <button
                      type="button"
                      onClick={() => setAltRatioOn(v => !v)}
                      className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-[10.5px] font-bold text-sky-200 transition-colors"
                    >
                      {altRatioOn ? '4s / 6s' : '5s / 5s'}
                    </button>
                  )}
                  {onEditPace && (
                    <button
                      type="button"
                      onClick={onEditPace}
                      className="pt-btn-soft px-3 py-1.5 rounded-xl text-[11px] font-semibold transition-colors active:scale-[0.98]"
                    >
                      {tr('Ändra tempo ›', 'Change pace ›')}
                    </button>
                  )}
                </div>
              </div>

              {/* Samlad kompakt lista: Auto-resonans & 60 s basvärde */}
              <div className="rounded-2xl bg-white/[0.03] border border-white/[0.07] divide-y divide-white/[0.06] overflow-hidden">
                {supportsAutoResonance && (
                  <button
                    type="button"
                    onClick={toggleAutoRes}
                    className="w-full px-3 py-2.5 text-left flex items-center justify-between gap-2.5 hover:bg-white/[0.03] transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">{tr('Auto-resonans', 'Auto-Resonance')}</div>
                      <div className="text-[10px] text-white/50 truncate">
                        {hr.status === 'connected'
                          ? tr('Finjusterar ±0,25/min efter din puls', 'Fine-tunes ±0.25/min from your HR')
                          : tr('Kräver pulsmätare (t.ex. Polar H10)', 'Requires HR monitor (e.g. Polar H10)')}
                      </div>
                    </div>
                    <div className={`w-10 h-6 rounded-full p-0.5 transition-colors shrink-0 ${autoResOn ? 'bg-teal-400' : 'bg-white/15'}`}>
                      <div className={`w-5 h-5 rounded-full bg-white transition-transform ${autoResOn ? 'translate-x-4' : 'translate-x-0'}`} />
                    </div>
                  </button>
                )}

                {allowsBaseline && (
                  <button
                    type="button"
                    onClick={toggleBaseline}
                    className="w-full px-3 py-2.5 text-left flex items-center justify-between gap-2.5 hover:bg-white/[0.03] transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-white truncate">{tr('Basvärde före passet', 'Pre-session baseline')}</span>
                        <span className="px-1.5 py-0.5 rounded bg-sky-400/15 text-sky-200 text-[9px] font-bold">60 s</span>
                      </div>
                      <div className="text-[10px] text-white/50 truncate">
                        {hr.status === 'connected'
                          ? tr('Mäter vilopuls & HRV före andningen', 'Measures resting HR & HRV first')
                          : tr('Hoppas över utan pulsmätare', 'Skipped without HR monitor')}
                      </div>
                    </div>
                    <div className={`w-10 h-6 rounded-full p-0.5 transition-colors shrink-0 ${baselineOn ? 'bg-sky-400' : 'bg-white/15'}`}>
                      <div className={`w-5 h-5 rounded-full bg-white transition-transform ${baselineOn ? 'translate-x-4' : 'translate-x-0'}`} />
                    </div>
                  </button>
                )}
              </div>

              {/* Ögon-stängt andningsljud med direkt förhandsvisning */}
              <AudioModePicker
                value={audioMode}
                onChange={selectAudioMode}
                breathingVolume={breathingVolume}
                onChangeVolume={onChangeBreathingVolume}
                duckOtherAudio={duckOtherAudio}
                onChangeDuckOtherAudio={toggleDuckOtherAudio}
                onPreviewVolume={(nextVol) => {
                  if (audioRef.current && audioMode !== 'off' && nextVol > 0) {
                    audioRef.current.previewMode(audioMode, nextVol * masterVolume);
                  }
                }}
              />

              {/* Haptik & Zen */}
              <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                <button type="button" onClick={toggleHaptics} className={`py-2 px-2 rounded-xl border text-[11px] font-bold ${haptics ? 'bg-teal-500/15 border-teal-400/35 text-teal-200' : 'bg-white/[0.04] border-white/10 text-white/45'}`}>
                  {tr('Haptik', 'Haptics')}: {haptics ? tr('På', 'On') : tr('Av', 'Off')}
                </button>
                <button type="button" onClick={toggleZen} className={`py-2 px-2 rounded-xl border text-[11px] font-bold ${zenMode ? 'bg-violet-500/20 border-violet-400/40 text-violet-200' : 'bg-white/[0.04] border-white/10 text-white/55'}`}>
                  {zenMode ? tr('Zen (dölj puls)', 'Zen (hide HR)') : tr('Visa puls', 'Show HR')}
                </button>
              </div>
            </div>

            {preset && preset.evidenceSv && (
              <div className="rounded-[18px] bg-white/[0.03] border border-white/10 p-3.5 text-[11px] text-white/65 leading-relaxed space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-widest text-emerald-300/85">{tr('Bakgrund & tips', 'Background & tip')}</div>
                <p>{tr(preset.evidenceSv, preset.evidenceEn)}</p>
              </div>
            )}
          </div>
        )}

        {stage === 'baseline' && (() => {
          const rem = Math.max(0, Math.ceil(BASELINE_SEC - baselineElapsed));
          const pct = Math.min(100, (baselineElapsed / BASELINE_SEC) * 100);
          return (
            <div className="flex-1 flex flex-col justify-between py-4 text-center">
              <div className="flex items-center justify-between">
                <SensorStatusPill hr={hr} tier={hr.hasRR ? 'rr' : 'bpm'} zenMode={zenMode} />
                <span className="text-[11px] font-semibold text-white/50">{postureLabel(posture)}</span>
              </div>

              <div className="my-auto space-y-4">
                <div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-sky-300">
                  {tr('Basvärde · Vila', 'Baseline · Rest')}
                </div>
                <div className="relative w-40 h-40 mx-auto flex items-center justify-center">
                  <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
                    <circle cx="60" cy="60" r="52" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="6" />
                    <circle
                      cx="60" cy="60" r="52" fill="none" stroke="#7EB7CE" strokeWidth="6"
                      strokeLinecap="round"
                      strokeDasharray={326.7}
                      strokeDashoffset={326.7 * (1 - pct / 100)}
                      style={{ transition: 'stroke-dashoffset 0.25s linear' }}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <div className="text-4xl font-bold tabular-nums text-white">{rem}s</div>
                    {!zenMode && hr.status === 'connected' && hr.bpm ? (
                      <div className="text-xs font-mono text-sky-200/85 mt-1 tabular-nums">{hr.bpm} bpm</div>
                    ) : null}
                  </div>
                </div>
                <div className="space-y-1 max-w-xs mx-auto">
                  <div className="text-sm font-semibold text-white">
                    {tr('Andas helt naturligt', 'Breathe naturally')}
                  </div>
                  <p className="text-xs text-white/55 leading-relaxed">
                    {tr(
                      'Slappna av och andas som vanligt. Vi mäter din vilopuls och HRV i 60 sekunder innan andningspasset startar.',
                      'Relax and breathe normally. We measure your resting HR and HRV for 60 seconds before the breathing session starts.'
                    )}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => finishBaseline(true)}
                className="pt-btn-soft w-full py-3 rounded-2xl text-xs font-semibold active:scale-[0.98] transition-all"
              >
                {tr('Hoppa över basmätning →', 'Skip baseline →')}
              </button>
            </div>
          );
        })()}

        {(stage === 'running' || stage === 'paused') && (
          <div className="flex-1 flex flex-col justify-between overflow-y-auto scrollbar-hide pb-2">
            {/* Kort säkerhetspåminnelse synlig även vid snabbstart (autoStart) */}
            <div className="text-[10px] text-white/45 text-center mb-1.5">
              {tr('Andas lätt & tyst — avbryt direkt vid yrsel eller obehag.', 'Breathe lightly & quietly — stop immediately if dizzy or uncomfortable.')}
            </div>
            {/* Övre verktygsrad */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SensorStatusPill hr={hr} tier={detectedTierRef.current} zenMode={zenMode} />
              <div className="flex items-center gap-1.5">
                {supportsAutoResonance && hr.status === 'connected' && (
                  <button type="button" onClick={toggleAutoRes} className={`px-2.5 py-1 rounded-full border text-[10px] font-bold ${autoResOn ? 'bg-teal-500/20 border-teal-400/40 text-teal-200' : 'bg-white/[0.07] border-white/10 text-white/55'}`}>
                    {autoResOn ? tr('Auto på', 'Auto on') : tr('Auto av', 'Auto off')}
                  </button>
                )}
                <AudioModePicker
                  variant="pill"
                  value={audioMode}
                  onChange={selectAudioMode}
                  breathingVolume={breathingVolume}
                  onChangeVolume={onChangeBreathingVolume}
                  duckOtherAudio={duckOtherAudio}
                  onChangeDuckOtherAudio={toggleDuckOtherAudio}
                  onPreviewVolume={(nextVol) => {
                    if (stage !== 'running' && audioRef.current && audioMode !== 'off' && nextVol > 0) {
                      audioRef.current.previewMode(audioMode, nextVol * masterVolume);
                    }
                  }}
                />
                <button type="button" onClick={toggleZen} className={`px-2.5 py-1 rounded-full border text-[10px] font-bold ${zenMode ? 'bg-violet-500/20 border-violet-400/40 text-violet-200' : 'bg-white/[0.07] border-white/10 text-white/70'}`}>
                  {zenMode ? 'Zen' : tr('Live-puls', 'Live HR')}
                </button>
              </div>
            </div>

            {/* Pacer Orb */}
            <BreathOrb
              evalState={evalState}
              pace={effectivePace}
              paused={stage === 'paused'}
              phaseSubtext={
                evalState.phase === 'inhale'
                  ? tr('Tyst genom näsan · lätt volym', 'Quiet nasal · light volume')
                  : evalState.phase === 'inhale2'
                    ? tr('Mjuk extra inandning', 'Soft top-up sip')
                    : evalState.phase === 'exhale'
                      ? tr('Släpp axlarna · mjuk utandning', 'Drop shoulders · passive release')
                      : null
              }
            />

            {/* Förloppsindikator */}
            <div className="space-y-1">
              <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div className="h-full bg-sky-400 transition-all duration-300" style={{ width: `${Math.min(100, (elapsedSec / totalSec) * 100)}%` }} />
              </div>
              <div className="flex justify-between text-[10px] font-mono text-white/40 tabular-nums">
                <span>{fmt(elapsedSec)} · {tr(`Andetag ${breathNum}`, `Breath ${breathNum}`)}</span>
                <span>{isStandardPreset ? fmt(Math.max(0, totalSec - elapsedSec)) : `${postureLabel(posture)} · ${fmt(Math.max(0, totalSec - elapsedSec))}`}</span>
              </div>
            </div>

            {/* Live biofeedback (döljs i Zen-läge för att motverka pulsstress vid POTS) */}
            {!zenMode && hr.status === 'connected' && (
              <div className="glass-card rounded-[20px] p-3 mt-2 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-bold text-white/60 truncate">
                      {detectedTierRef.current === 'rr'
                        ? tr('Live resonans / koherens', 'Live resonance / coherence')
                        : tr('Live pulsvåg (uppskattad)', 'Live HR wave (estimated)')}
                    </span>
                    <button
                      type="button"
                      aria-expanded={showMetricsHelp}
                      aria-label={tr('Vad betyder siffrorna?', 'What do these metrics mean?')}
                      onClick={() => setShowMetricsHelp(v => !v)}
                      className="w-4 h-4 rounded-full bg-white/10 hover:bg-white/20 text-[10px] font-bold text-white/65 hover:text-white flex items-center justify-center shrink-0 transition-colors"
                    >?</button>
                  </div>
                  <div className="flex items-center gap-1.5 font-mono tabular-nums shrink-0">
                    {liveMetrics.ready && liveMetrics.rsaAmp != null && (
                      <span className="text-sky-300" title={tr('Pulssvängning per andetag', 'Heart-rate swing per breath')}>
                        Δ {liveMetrics.rsaAmp} <span className="text-[9px] opacity-75">bpm</span>
                      </span>
                    )}
                    {liveMetrics.ready && liveMetrics.coherencePct != null && (
                      <span
                        title={tr('Andningskoherens', 'Breathing coherence')}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          liveMetrics.coherencePct >= 55 ? 'bg-emerald-500/20 text-emerald-200' : 'bg-white/10 text-white/75'
                        }`}
                      >
                        {liveMetrics.coherencePct}%
                      </span>
                    )}
                  </div>
                </div>
                {detectedTierRef.current === 'rr' && liveMetrics.ready && (liveMetrics.hrvScore != null || liveMetrics.sdnnMs != null || liveMetrics.rmssdMs != null) && (
                  <div className="flex items-center justify-between text-[10px] text-white/55 font-mono tabular-nums">
                    <div className="flex items-center gap-1.5">
                      <span className="font-sans uppercase tracking-wider text-[9px] font-semibold text-white/40">HRV</span>
                      {liveMetrics.hrvScore != null && (
                        <span className="px-1.5 py-0.5 rounded bg-[#88BC9E]/20 text-[#B8DFC8] font-bold">
                          {liveMetrics.hrvScore}
                        </span>
                      )}
                      {liveMetrics.hrvScore != null && baselineResultRef.current && baselineResultRef.current.hrvScore != null && (() => {
                        const diff = liveMetrics.hrvScore - baselineResultRef.current.hrvScore;
                        return (
                          <span className={diff >= 0 ? 'text-emerald-300 font-semibold' : 'text-amber-300 font-semibold'}>
                            {diff >= 0 ? '+' : ''}{diff}
                          </span>
                        );
                      })()}
                    </div>
                    <div className="flex items-center gap-2.5">
                      {liveMetrics.sdnnMs != null && (
                        <span>SDNN <b className="text-white/80">{Math.round(liveMetrics.sdnnMs)} ms</b></span>
                      )}
                      {liveMetrics.rmssdMs != null && (
                        <span>RMSSD <b className="text-white/80">{Math.round(liveMetrics.rmssdMs)} ms</b></span>
                      )}
                    </div>
                  </div>
                )}
                {showMetricsHelp && (
                  <MetricsGuideBox hasRR={detectedTierRef.current === 'rr'} />
                )}
                {autoStatusLabel && (
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${autoStatusLabel.cls}`}>
                      <span className="w-1.5 h-1.5 rounded-full bg-current" />
                      <span>{autoStatusLabel.text}</span>
                    </div>
                    {autoResOn && autoState && autoState.status !== 'paused_smoothed' && autoCtrlRef.current && autoCtrlRef.current.setMinFloor && activePaceRef.current.bpm < autoState.corridor[1] && (
                      <button
                        type="button"
                        onClick={() => {
                          const nextFloor = Math.min(autoState.corridor[1], Math.round((activePaceRef.current.bpm + 0.25) * 4) / 4);
                          const nextSt = autoCtrlRef.current.setMinFloor(nextFloor);
                          setAutoState(nextSt);
                          if (nextSt.changed) pendingAutoBpmRef.current = nextSt.targetBpm;
                        }}
                        className="px-2 py-0.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-[9.5px] font-semibold text-white/75 transition-colors"
                      >
                        {tr('För långsamt? +0,25', 'Too slow? +0.25')}
                      </button>
                    )}
                  </div>
                )}
                {(() => {
                  const waveState = liveWaveTrackerRef.current
                    ? liveWaveTrackerRef.current.getState(elapsedSec)
                    : { points: [], tip: null };
                  return (
                    <LiveWaveSvg
                      points={waveState.points}
                      tip={waveState.tip}
                      nowSec={elapsedSec}
                      color={detectedTierRef.current === 'rr' ? '#34d399' : '#38bdf8'}
                      height={56}
                      paused={stage === 'paused'}
                    />
                  );
                })()}
              </div>
            )}

            {zenMode && (
              <div className="rounded-2xl bg-violet-500/10 border border-violet-400/20 px-3 py-2 text-center text-[11px] text-violet-200/80 mt-2">
                {autoResOn && hr.status === 'connected'
                  ? tr('Zen-läge + Auto-resonans: pulssiffror döljs medan appen mjukt anpassar tempot i bakgrunden.', 'Zen mode + Auto-Resonance: HR numbers hidden while pace adapts quietly in the background.')
                  : tr('Zen-läge: pulssiffror döljs så du kan slappna av eller blunda. Mätningen sparas i bakgrunden.', 'Zen mode: HR numbers hidden so you can relax or close your eyes. Sensor data still logs quietly.')}
              </div>
            )}
          </div>
        )}

        {stage === 'done' && summary && (
          <div className="flex-1 overflow-y-auto scrollbar-hide space-y-3 pb-4">
            <div className="glass-card rounded-[26px] p-4 sm:p-5 text-center space-y-3.5">
              <div className="flex flex-col items-center gap-1.5">
                <div className="w-11 h-11 rounded-full bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 flex items-center justify-center text-lg font-bold">✓</div>
                <h2 className="text-lg font-bold text-white leading-tight">{tr('Andningspass klart', 'Breathing session complete')}</h2>
                <p className="text-xs text-white/55 tabular-nums">
                  {title} · {fmt(summary.durationSec)} · {formatBpmNum(summary.bpm)}/min{!isStandardPreset ? ` · ${postureLabel(summary.posture)}` : ''}
                </p>
              </div>

              <BreathingSessionDetails
                session={summary}
                prevSession={prevSessionSnapshotRef.current}
                avgHrvScore={avgHrvScoreSnapshotRef.current}
              />

              {summary.autoResUsed && summary.autoBestBpm && Math.abs(summary.autoBestBpm - summary.startBpm) >= 0.1 && (
                <div className="rounded-2xl bg-teal-500/10 border border-teal-400/25 p-3 text-left space-y-2 mt-1">
                  <div className="text-[11px] text-teal-100 leading-relaxed">
                    {tr(
                      `Auto-resonans fann dagens topp vid ${formatBpmNum(summary.autoBestBpm)} /min (startade på ${formatBpmNum(summary.startBpm)} /min${summary.autoDeltaPct > 2 ? `, +${summary.autoDeltaPct}%` : ''}).`,
                      `Auto-Resonance locked onto ${formatBpmNum(summary.autoBestBpm)} /min today (started at ${formatBpmNum(summary.startBpm)} /min${summary.autoDeltaPct > 2 ? `, +${summary.autoDeltaPct}%` : ''}).`
                    )}
                  </div>
                  {onApplyActivePace && !appliedNewPace && (
                    <button
                      type="button"
                      onClick={() => {
                        onApplyActivePace(BP.paceFromBpm(summary.autoBestBpm, (prefs && prefs.ieStyle) || '40:60'));
                        setAppliedNewPace(true);
                      }}
                      className="w-full py-2 rounded-xl bg-teal-500/20 border border-teal-400/40 text-[11px] font-bold text-teal-100"
                    >
                      {tr(`Uppdatera mitt standardtempo till ${formatBpmNum(summary.autoBestBpm)} /min`, `Update my default pace to ${formatBpmNum(summary.autoBestBpm)} /min`)}
                    </button>
                  )}
                  {appliedNewPace && (
                    <div className="text-[11px] font-bold text-emerald-300 text-center">
                      ✓ {tr('Standardtempo uppdaterat!', 'Default pace updated!')}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Nedre åtgärdsknappar */}
        <div className={`shrink-0 pt-2 ${stage === 'ready' && !autoStart ? 'pb-4' : 'flex gap-2'}`}>
          {stage === 'ready' && !autoStart && (
            <div className="space-y-3.5 pt-3 border-t border-white/[0.07]">
              {/* Pulsmätare — tydlig, lättåtkomlig knapp precis ovanför Position */}
              {hr.status === 'connected' ? (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-emerald-500/10 border border-emerald-400/25">
                  <SensorStatusPill hr={hr} tier={hr.hasRR ? 'rr' : 'bpm'} zenMode={false} />
                  <span className="text-[11px] font-semibold text-emerald-200/80">{tr('Ansluten', 'Connected')}</span>
                </div>
              ) : (
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      const m = window.HR && window.HR.getMonitor ? window.HR.getMonitor() : null;
                      if (m && m.connect) m.connect();
                    }}
                    disabled={hr && (hr.status === 'connecting' || hr.status === 'reconnecting')}
                    className="w-full py-2.5 px-3.5 rounded-2xl bg-rose-500/12 hover:bg-rose-500/18 border border-rose-400/30 text-rose-100 text-xs font-bold flex items-center justify-center gap-2 active:scale-[0.98] transition-all disabled:opacity-60"
                  >
                    <span className="text-rose-300">♥</span>
                    <span>
                      {hr && hr.status === 'connecting'
                        ? tr('Ansluter pulsmätare…', 'Connecting HR monitor…')
                        : hr && hr.status === 'reconnecting'
                        ? tr('Återansluter pulsmätare…', 'Reconnecting HR monitor…')
                        : tr('Anslut pulsmätare', 'Connect HR monitor')}
                    </span>
                  </button>
                  {hr && hr.error && <div className="text-[10px] text-[#D9A773] text-center">{hr.error}</div>}
                </div>
              )}

              {/* Position — egen tydlig sektion */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-white/55 px-0.5">{tr('Position', 'Posture')}</div>
                <div role="group" aria-label={tr('Position', 'Posture')} className="grid grid-cols-4 gap-1.5">
                  {POSTURE_OPTS.map(o => (
                    <button
                      key={o.value}
                      type="button"
                      aria-pressed={posture === o.value}
                      onClick={() => setPosture(o.value)}
                      className={`py-2.5 px-1 rounded-xl text-[11.5px] font-semibold border transition-all active:scale-[0.98] ${
                        posture === o.value
                          ? 'bg-[#88BC9E]/20 border-[#88BC9E]/45 text-[#E8F5ED]'
                          : 'bg-white/[0.04] border-white/10 text-white/65 hover:bg-white/10'
                      }`}
                    >{tr(o.sv, o.en)}</button>
                  ))}
                </div>
              </div>

              {/* Längd (min) — egen tydlig sektion precis ovanför Start */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-white/55 px-0.5">{tr('Längd', 'Duration')}</div>
                <div role="group" aria-label={tr('Längd', 'Duration')} className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${Math.min(durationChoices.length, 6)}, minmax(0, 1fr))` }}>
                  {durationChoices.map(m => (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={minutes === m}
                      onClick={() => setMinutes(m)}
                      className={`py-2.5 rounded-xl text-xs font-bold tabular-nums border transition-all active:scale-[0.98] ${
                        minutes === m
                          ? 'bg-sky-500/25 border-sky-400/55 text-white'
                          : 'bg-white/[0.04] border-white/10 text-white/65 hover:bg-white/10'
                      }`}
                    >{m}m</button>
                  ))}
                </div>
              </div>

              <div className="pt-2">
                <button type="button" onClick={startSession} className={`${BTN_PRIMARY} w-full py-5 text-[13px]`}>
                  {tr('Starta andningspass', 'Start breathing session')}
                </button>
              </div>
            </div>
          )}
          <div className="sr-only" aria-live="polite" aria-atomic="true">
            {stage === 'running'
              ? tr('Andningspass pågår', 'Breathing session running')
              : stage === 'paused'
                ? tr('Andningspass pausat', 'Breathing session paused')
                : stage === 'done'
                  ? tr('Andningspass klart', 'Breathing session complete')
                  : ''}
          </div>
          {(stage === 'running' || stage === 'paused') && (
            <>
              <button type="button" onClick={togglePause} className={`${BTN_SECONDARY} flex-1`}>
                {stage === 'running' ? tr('Pausa', 'Pause') : tr('Fortsätt', 'Resume')}
              </button>
              <button
                type="button"
                onClick={() => finishSession(elapsedSec)}
                className="flex-1 py-4 rounded-[18px] bg-white/[0.06] border border-white/15 text-xs font-black uppercase tracking-widest text-white/75 hover:bg-white/10 active:scale-[0.98]"
              >
                {tr('Avsluta', 'Finish')}
              </button>
            </>
          )}
          {stage === 'done' && (
            <>
              <button type="button" onClick={startSession} className={`${BTN_SECONDARY} flex-1`}>
                {tr('Kör igen', 'Repeat')}
              </button>
              <button type="button" onClick={onBack} className={`${BTN_PRIMARY} flex-[2]`}>
                {tr('Klar', 'Done')}
              </button>
            </>
          )}
        </div>
      </div>
    );
  }


  // ---------- 5-MINUTERS FLÖDANDE MEKANIKGUIDE MED LUGN RÖST ----------
  function BreathingMechanicsView({
    prefs, onUpdatePrefs, volume = 0.85, breathingVolume = 1, onChangeBreathingVolume = null, masterVolume = 1.0, lastGentlePauseSec = null,
    onDone, onStartRfa, onStartBeginnerRamp, onBack, notificationsEnabled = true, vibrateAlerts = false
  }) {
    const breathNotif = useBreathingNotifications(notificationsEnabled);
    const steps = BP.MECHANICS_STEPS;
    const timeline = useMemo(() => {
      let acc = 0;
      const items = steps.map((s) => {
        const start = acc;
        acc += s.durationSec;
        return Object.assign({}, s, { startSec: start, endSec: acc, pace: s.bpm ? BP.paceFromBpm(s.bpm, '40:60') : null });
      });
      return { items, totalSec: acc };
    }, [steps]);

    const [stage, setStage] = useState('ready'); // 'ready' | 'running' | 'paused' | 'done'
    const [elapsedSec, setElapsedSec] = useState(0);
    const [voiceOn, setVoiceOn] = useState(prefs && prefs.voiceGuide !== undefined ? !!prefs.voiceGuide : true);
    const [audioMode, setAudioMode] = useState((prefs && prefs.audioMode) || 'chime');
    const [duckOtherAudio, setDuckOtherAudio] = useState(!(prefs && prefs.duckOtherAudio === false));
    const [haptics, setHaptics] = useState(!(prefs && prefs.haptics === false));
    const [voiceSpeaking, setVoiceSpeaking] = useState(false);
    const [symptomCheck, setSymptomCheck] = useState(null); // null | 'ok' | 'symptoms'
    const [gpSec, setGpSec] = useState(lastGentlePauseSec);

    const audioRef = useRef(null);
    const voiceRef = useRef(null);
    const rafRef = useRef(null);
    const startTsRef = useRef(0);
    const pausedAccumRef = useRef(0);
    const pauseStartedRef = useRef(0);
    const lastSpokenStepRef = useRef(-1);
    const lastBreathPhaseRef = useRef(null);
    const speakingRef = useRef(false);
    const completedSavedRef = useRef(false);

    useScreenWakeLock(stage === 'running');

    const langCode = (window.I18N && window.I18N.getLang && window.I18N.getLang() === 'en') ? 'en' : 'sv';
    const langTag = langCode === 'en' ? 'en-US' : 'sv-SE';
    // Lugn guide-röst följer masterVolume (inte robot-röstens separata inställning) så att den hörs varmt och tydligt.
    const guideVoiceVol = masterVolume > 0 ? Math.min(1, Math.max(0.55, masterVolume)) : 0.85;

    useEffect(() => {
      audioRef.current = createBreathAudio();
      voiceRef.current = createVoiceGuide();
      return () => {
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
        if (audioRef.current) audioRef.current.dispose();
        if (voiceRef.current) voiceRef.current.stop();
      };
    }, []);

    const activeMeta = useMemo(() => {
      const t = Math.min(timeline.totalSec, Math.max(0, elapsedSec));
      for (let i = 0; i < timeline.items.length; i++) {
        const it = timeline.items[i];
        if (t < it.endSec || i === timeline.items.length - 1) {
          return { step: it, stepIdx: i, localSec: Math.max(0, t - it.startSec) };
        }
      }
      const first = timeline.items[0];
      return { step: first, stepIdx: 0, localSec: 0 };
    }, [timeline, elapsedSec]);

    const playStepVoice = useCallback((idx) => {
      const item = timeline.items[idx];
      if (!item || !voiceRef.current) return;
      if (!voiceOn) {
        voiceRef.current.stop();
        return;
      }
      const url = BP.getMechanicsAudioUrl(item.audioId, langCode);
      const fallbackText = langCode === 'en' ? item.scriptEn : item.scriptSv;
      voiceRef.current.playClip(url, fallbackText, langTag, guideVoiceVol, (sp) => {
        speakingRef.current = sp;
        setVoiceSpeaking(sp);
      });
    }, [timeline, voiceOn, langCode, langTag, guideVoiceVol]);

    const finishFlow = useCallback(() => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (audioRef.current) {
        audioRef.current.stopTone(true);
        if (audioMode !== 'off' && volume > 0.005 && !isNativeBgHandlingAudio(breathNotif.isNativeActiveRef.current)) {
          audioRef.current.playCompleteChord(volume);
        }
      }
      if (voiceRef.current) voiceRef.current.stop();
      if (typeof document !== 'undefined' && document.hidden) {
        breathNotif.completed(tr('Andningsmekanik', 'Breathing mechanics'), audioMode === 'off' || volume <= 0.005, { vibrate: !!vibrateAlerts });
      } else {
        breathNotif.stop();
      }
      setStage('done');
      if (!completedSavedRef.current) {
        completedSavedRef.current = true;
        if (onDone) onDone(gpSec);
      }
    }, [volume, onDone, gpSec, audioMode, vibrateAlerts, breathNotif.completed, breathNotif.stop]);

    useEffect(() => {
      if (stage !== 'done') return;
      const onVis = () => { if (typeof document !== 'undefined' && !document.hidden) breathNotif.stop(); };
      document.addEventListener('visibilitychange', onVis);
      return () => document.removeEventListener('visibilitychange', onVis);
    }, [stage, breathNotif.stop]);

    // Synka 5-minuters mekanikguide till Android Foreground Service & webbnotiser.
    useEffect(() => {
      if (stage !== 'running') {
        breathNotif.stop();
        return;
      }
      const nowMs = Date.now();
      const curElapsed = Math.max(0, (nowMs - startTsRef.current - pausedAccumRef.current) / 1000);
      const segs = timeline.items.map(it => ({
        start: it.startSec,
        seconds: it.durationSec,
        phase: tr(it.titleSv, it.titleEn),
        target: it.pace ? `${formatBpmNum(it.pace.bpm)} /min · ${formatPaceRhythmCompact(it.pace)}` : tr(it.shortSv, it.shortEn),
        pace: it.pace ? {
          pattern: it.pace.pattern || 'standard',
          inhaleSec: it.pace.inhaleSec,
          inhale2Sec: it.pace.inhale2Sec || 0,
          holdInSec: it.pace.holdInSec || 0,
          exhaleSec: it.pace.exhaleSec,
          holdOutSec: it.pace.holdOutSec || 0,
          bpm: it.pace.bpm,
          cycleOriginSec: it.startSec
        } : null
      }));
      breathNotif.syncPlan({
        running: true,
        mode: 'breathing',
        activity: tr('Andningsmekanik', 'Breathing mechanics'),
        lang: langTag,
        offset: curElapsed,
        resumedAt: nowMs,
        totalSec: timeline.totalSec,
        muted: audioMode === 'off' || volume <= 0.005,
        voiceMuted: true,
        hrAlerts: false,
        audioMode,
        duckOtherAudio,
        volume,
        haptics,
        vibrateAlerts: !!vibrateAlerts,
        pace: null,
        segments: segs
      });
    }, [stage, timeline, audioMode, duckOtherAudio, haptics, volume, vibrateAlerts, langTag, breathNotif.syncPlan, breathNotif.stop]);

    useEffect(() => {
      const shouldDuck = stage === 'running' && duckOtherAudio && ((audioMode !== 'off' && volume > 0.005) || voiceOn);
      setNativeBreathingSessionDuck(shouldDuck);
      return () => setNativeBreathingSessionDuck(false);
    }, [stage, duckOtherAudio, audioMode, volume, voiceOn]);

    // Sömlös 60 fps loop i förgrund + 120 ms bakgrunds-ticker som flyter genom alla 7 faser.
    useEffect(() => {
      if (stage !== 'running') {
        if (audioRef.current) audioRef.current.stopTone();
        return;
      }
      let lastNotifKey = '';
      const tick = () => {
        const el = (Date.now() - startTsRef.current - pausedAccumRef.current) / 1000;
        if (el >= timeline.totalSec) {
          setElapsedSec(timeline.totalSec);
          finishFlow();
          return false;
        }
        setElapsedSec(el);

        // Hitta aktiv fas
        let curIdx = 0;
        let curItem = timeline.items[0];
        for (let i = 0; i < timeline.items.length; i++) {
          if (el < timeline.items[i].endSec || i === timeline.items.length - 1) {
            curIdx = i;
            curItem = timeline.items[i];
            break;
          }
        }

        const nativeBgAudio = isNativeBgHandlingAudio(breathNotif.isNativeActiveRef.current);
        // Automatisk mjuk övergång när ny fas börjar
        if (curIdx !== lastSpokenStepRef.current) {
          lastSpokenStepRef.current = curIdx;
          lastBreathPhaseRef.current = null;
          if (curIdx > 0 && audioRef.current) {
            audioRef.current.stopTone();
            if (!nativeBgAudio) audioRef.current.playTransitionChime(volume);
          }
          playStepVoice(curIdx);
        }

        // Andningsljud under de guidade nedtrappningsfaserna (10 -> 8 -> 6/min), mjukt duckade medan rösten talar
        const remSec = Math.max(0, timeline.totalSec - el);
        const endFade = remSec < 4.5 ? Math.max(0.06, 0.5 - 0.5 * Math.cos(Math.PI * remSec / 4.5)) : 1.0;
        let curBreathPhase = null;
        let curEv = null;
        if (curItem && curItem.pace) {
          const local = Math.max(0, el - curItem.startSec);
          const ev = BP.evaluateBreathPhase(local, curItem.pace);
          curBreathPhase = ev.phase;
          curEv = ev;
          const duck = (speakingRef.current ? 0.32 : 1.0) * endFade;
          if (ev.phase !== lastBreathPhaseRef.current) {
            lastBreathPhaseRef.current = ev.phase;
            if (!nativeBgAudio && remSec >= 1.8) {
              if (audioRef.current) {
                audioRef.current.playPhaseCue(audioMode, ev.phase, volume * duck);
              }
              vibratePhase(ev.phase, haptics);
            }
          }
          if (!nativeBgAudio && isContinuousAudioMode(audioMode) && audioRef.current) {
            audioRef.current.updateContinuous(audioMode, ev.phase, ev.orbScale, ev.phaseProgress, volume * duck);
          } else if (audioRef.current) {
            audioRef.current.stopTone();
          }
        } else if (audioRef.current) {
          audioRef.current.stopTone();
        }
        const phaseSecLeft = curEv ? Math.max(1, Math.ceil(curEv.phaseRemainingSec || 0)) : null;
        const notifKey = `${curIdx}|${curBreathPhase || 'guide'}|${phaseSecLeft || 0}|${Math.ceil(remSec)}`;
        if (notifKey !== lastNotifKey) {
          lastNotifKey = notifKey;
          const stepTitle = curItem ? tr(curItem.titleSv, curItem.titleEn) : tr('Andningsmekanik', 'Breathing mechanics');
          breathNotif.update({
            key: notifKey,
            title: curBreathPhase
              ? `${breathNotifPhaseArrow(curBreathPhase)} ${breathNotifPhaseLabel(curBreathPhase)} (${phaseSecLeft}s) · ${tr('Andningsmekanik', 'Breathing mechanics')}`
              : `${tr('Andningsmekanik', 'Breathing mechanics')} · ${stepTitle}`,
            body: curEv
              ? `${breathWaveDots(curEv.orbScale)} · ${stepTitle} · ${formatBreathNotifTime(remSec)} ${tr('kvar', 'left')}`
              : `${stepTitle} · ${formatBreathNotifTime(remSec)} ${tr('kvar', 'left')}`
          });
        }
        return true;
      };

      const onVisibilityHide = () => {
        if (breathNotif.isNativeActiveRef.current && audioRef.current) {
          audioRef.current.stopTone();
        }
      };

      const onVisibilityResume = () => {
        if (!breathNotif.isNativeActiveRef.current) return;
        const el = Math.max(0, (Date.now() - startTsRef.current - pausedAccumRef.current) / 1000);
        for (let i = 0; i < timeline.items.length; i++) {
          const it = timeline.items[i];
          if (el < it.endSec || i === timeline.items.length - 1) {
            lastSpokenStepRef.current = i;
            if (it.pace) {
              lastBreathPhaseRef.current = BP.evaluateBreathPhase(Math.max(0, el - it.startSec), it.pace).phase;
            }
            break;
          }
        }
      };

      return startDualTicker(tick, onVisibilityResume, 120, onVisibilityHide);
    }, [stage, timeline, audioMode, haptics, volume, playStepVoice, finishFlow]);

    const startFlow = () => {
      breathNotif.ensureEnabled();
      completedSavedRef.current = false;
      setSymptomCheck(null);
      setElapsedSec(0);
      pausedAccumRef.current = 0;
      startTsRef.current = Date.now();
      lastBreathPhaseRef.current = null;
      lastSpokenStepRef.current = 0;
      // Spela första klippet direkt i klick-händelsen så att HTMLAudioElement låses upp för hela 5-minutersflödet.
      if (voiceOn) {
        playStepVoice(0);
      } else if (voiceRef.current) {
        voiceRef.current.unlock(BP.getMechanicsAudioUrl(timeline.items[0].audioId, langCode));
      }
      setStage('running');
    };

    const jumpToStep = (targetIdx) => {
      const idx = Math.max(0, Math.min(timeline.items.length - 1, targetIdx));
      const item = timeline.items[idx];
      if (!item) return;
      pausedAccumRef.current = 0;
      startTsRef.current = Date.now() - item.startSec * 1000;
      lastBreathPhaseRef.current = null;
      lastSpokenStepRef.current = idx;
      setElapsedSec(item.startSec);
      if (stage === 'running') {
        if (audioRef.current) audioRef.current.stopTone();
        playStepVoice(idx);
      } else if (stage === 'paused') {
        pauseStartedRef.current = Date.now();
        if (voiceRef.current) voiceRef.current.stop();
      }
    };

    const togglePause = () => {
      if (stage === 'running') {
        pauseStartedRef.current = Date.now();
        if (voiceRef.current) voiceRef.current.pause();
        if (audioRef.current) audioRef.current.stopTone();
        setStage('paused');
      } else if (stage === 'paused') {
        breathNotif.ensureEnabled();
        pausedAccumRef.current += (Date.now() - pauseStartedRef.current);
        if (voiceOn && voiceRef.current) voiceRef.current.resume(guideVoiceVol);
        setStage('running');
      }
    };

    const toggleVoice = () => {
      const next = !voiceOn;
      setVoiceOn(next);
      if (onUpdatePrefs) onUpdatePrefs({ voiceGuide: next });
      if (!next) {
        if (voiceRef.current) voiceRef.current.stop();
      } else if (stage === 'running') {
        const item = activeMeta.step;
        if (item && voiceRef.current) {
          const url = BP.getMechanicsAudioUrl(item.audioId, langCode);
          voiceRef.current.playClip(url, langCode === 'en' ? item.scriptEn : item.scriptSv, langTag, guideVoiceVol, (sp) => {
            speakingRef.current = sp;
            setVoiceSpeaking(sp);
          });
        }
      }
    };

    const selectAudioMode = (next) => {
      setAudioMode(next);
      if (onUpdatePrefs) onUpdatePrefs({ audioMode: next });
      if (audioRef.current) {
        if (stage === 'running') {
          audioRef.current.stopPreview();
          if (!isContinuousAudioMode(next)) audioRef.current.stopTone();
        } else {
          audioRef.current.previewMode(next, volume);
        }
      }
    };

    const toggleDuckOtherAudio = (next) => {
      const val = typeof next === 'boolean' ? next : !duckOtherAudio;
      setDuckOtherAudio(val);
      if (onUpdatePrefs) onUpdatePrefs({ duckOtherAudio: val });
    };

    const cycleAudioMode = () => selectAudioMode(nextAudioMode(audioMode));

    const toggleHaptics = () => {
      const next = !haptics;
      setHaptics(next);
      if (onUpdatePrefs) onUpdatePrefs({ haptics: next });
    };

    const audioLabel = audioModeLabel(audioMode);

    const curStep = activeMeta.step;
    const pacedEval = curStep && curStep.pace ? BP.evaluateBreathPhase(activeMeta.localSec, curStep.pace) : null;
    // Lugn, fri 9-sekunders ljus-aura under de icke-tempo-styrda faserna (tvingar inte en andningsrytm).
    const ambientPulse = 0.5 - 0.5 * Math.cos(2 * Math.PI * (elapsedSec / 9.0));

    return (
      <div className="h-full flex flex-col p-4 sm:p-6 overflow-hidden text-left w-full mx-auto">
        <FlowHeader
          onBack={() => {
            if (audioRef.current) audioRef.current.stopTone();
            if (voiceRef.current) voiceRef.current.stop();
            onBack();
          }}
          center={tr('5-minuters andningsguide', '5-Min Guided Mechanics')}
          right={
            <div className="flex items-center justify-end gap-1.5">
              {HrHeaderButton && <HrHeaderButton compact />}
              <span className="tabular-nums">
                {stage === 'running' || stage === 'paused'
                  ? fmt(Math.max(0, timeline.totalSec - elapsedSec))
                  : fmt(timeline.totalSec)}
              </span>
            </div>
          }
        />

        {/* READY-VY */}
        {stage === 'ready' && (
          <div className="flex-1 overflow-y-auto scrollbar-hide space-y-3.5 pb-4">
            <div className="glass-card rounded-[24px] p-4 sm:p-5 space-y-3.5">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-teal-300">
                  {tr('Sammanhängande ljudguide · ca 5 min', 'Continuous Audio Guide · ~5 min')}
                </div>
                <h2 className="text-lg font-bold text-white mt-0.5">
                  {tr('Lär dig andas lugnt utan överandning', 'Learn calm breathing without over-breathing')}
                </h2>
                <p className="text-xs text-white/60 mt-1 leading-relaxed">
                  {tr(
                    'Lägg dig bekvämt, blunda gärna och tryck Start. En lugn röst guidar dig sömlöst genom hela övningen utan att du behöver klicka dig vidare.',
                    'Lie down comfortably, close your eyes if you like, and tap Start. A calm voice guides you smoothly through every phase hands-free.'
                  )}
                </p>
              </div>

              {/* 2.5D förhandsvisning av liggande position */}
              <BreathingGuideScene stepId="posture" breathVal={0.45} phase="inhale" compact />

              {/* Visuell flödesöversikt */}
              <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3 space-y-2">
                <div className="text-[10px] font-bold uppercase tracking-widest text-white/40">
                  {tr('Flödet (flyter automatiskt)', 'Flow (auto-transitions)')}
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[11px] text-white/75">
                  <div><span className="text-sky-300 font-mono mr-1">1.</span>{tr('Landning & position', 'Posture & grounding')}</div>
                  <div><span className="text-sky-300 font-mono mr-1">2.</span>{tr('Hand på bröst & mage', 'Chest & belly check')}</div>
                  <div><span className="text-sky-300 font-mono mr-1">3.</span>{tr('Lätt & tyst volym (~70%)', 'Light & quiet volume (~70%)')}</div>
                  <div><span className="text-emerald-300 font-mono mr-1">4–6.</span>{tr('Mjuk rytm 10 → 8 → 6/m', 'Step-down 10 → 8 → 6/m')}</div>
                </div>
              </div>

              {/* Rytmljud under nedtrappningen */}
              <AudioModePicker
                value={audioMode}
                onChange={selectAudioMode}
                breathingVolume={breathingVolume}
                onChangeVolume={onChangeBreathingVolume}
                duckOtherAudio={duckOtherAudio}
                onChangeDuckOtherAudio={toggleDuckOtherAudio}
                onPreviewVolume={(nextVol) => {
                  if (audioRef.current && audioMode !== 'off' && nextVol > 0) {
                    audioRef.current.previewMode(audioMode, nextVol * masterVolume);
                  }
                }}
              />

              {/* Snabbreglage för röst & haptik */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={toggleVoice}
                  className={`py-2.5 px-2 rounded-xl border text-[11px] font-bold transition-all ${
                    voiceOn ? 'bg-teal-500/20 border-teal-400/40 text-teal-100' : 'bg-white/[0.04] border-white/10 text-white/45'
                  }`}
                >
                  {tr('Lugn röst:', 'Voice:')} {voiceOn ? tr('På', 'On') : tr('Av', 'Off')}
                </button>
                <button
                  type="button"
                  onClick={toggleHaptics}
                  className={`py-2.5 px-2 rounded-xl border text-[11px] font-bold ${
                    haptics ? 'bg-sky-500/15 border-sky-400/35 text-sky-200' : 'bg-white/[0.04] border-white/10 text-white/45'
                  }`}
                >
                  {tr('Haptik:', 'Haptics:')} {haptics ? tr('På', 'On') : tr('Av', 'Off')}
                </button>
              </div>
            </div>

            <GentlePauseCard gpSec={gpSec} onMeasured={(v) => { setGpSec(v); if (onDone) onDone(v); }} />

            <Notice tone="amber">
              <strong className="text-amber-100">{tr('Säkerhet:', 'Safety:')}</strong>{' '}
              {tr(
                'Avbryt direkt och andas normalt vid yrsel, stickningar i händer/läppar, bröstsmärta eller tilltagande lufthunger.',
                'Stop immediately and breathe normally if you feel dizzy, tingling in hands/lips, chest pain, or worsening air hunger.'
              )}
            </Notice>
          </div>
        )}

        {/* FLÖDANDE GUIDAT LÄGE */}
        {(stage === 'running' || stage === 'paused') && curStep && (
          <div className="flex-1 flex flex-col justify-between overflow-y-auto scrollbar-hide pb-2">
            {/* Segmenterad tidslinje – klickbar för att hoppa mjukt */}
            <div className="space-y-1.5 shrink-0">
              <div className="flex gap-1">
                {timeline.items.map((it, i) => {
                  const fill = i < activeMeta.stepIdx
                    ? 100
                    : i === activeMeta.stepIdx
                      ? Math.min(100, (activeMeta.localSec / it.durationSec) * 100)
                      : 0;
                  return (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => jumpToStep(i)}
                      style={{ flexGrow: it.durationSec, flexBasis: 0 }}
                      aria-label={tr(it.titleSv, it.titleEn)}
                      className="h-2 rounded-full bg-white/10 overflow-hidden cursor-pointer"
                    >
                      <div
                        className={`h-full transition-all duration-200 ${it.bpm ? 'bg-emerald-400' : 'bg-sky-400'}`}
                        style={{ width: `${fill}%` }}
                      />
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center justify-between text-[10px] text-white/50">
                <span className="font-bold uppercase tracking-wider text-sky-200 truncate">
                  {activeMeta.stepIdx + 1}/{timeline.items.length} · {tr(curStep.titleSv, curStep.titleEn)}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={toggleVoice}
                    className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                      voiceOn ? 'bg-teal-500/20 border-teal-400/35 text-teal-200' : 'bg-white/[0.06] border-white/10 text-white/45'
                    }`}
                  >
                    {voiceOn ? tr('Röst på', 'Voice on') : tr('Röst av', 'Voice off')}
                  </button>
                  <AudioModePicker
                    variant="pill"
                    pillClassName="px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/10 hover:bg-white/[0.11] text-[10px] font-bold text-white/70 inline-flex items-center gap-1 transition-colors"
                    value={audioMode}
                    onChange={selectAudioMode}
                    breathingVolume={breathingVolume}
                    onChangeVolume={onChangeBreathingVolume}
                    duckOtherAudio={duckOtherAudio}
                    onChangeDuckOtherAudio={toggleDuckOtherAudio}
                    onPreviewVolume={(nextVol) => {
                      if (stage !== 'running' && audioRef.current && audioMode !== 'off' && nextVol > 0) {
                        audioRef.current.previewMode(audioMode, nextVol * masterVolume);
                      }
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Centrerad 2.5D realtidsanimerad scen synkad med varje fas och andningsrytm */}
            <div className="my-auto shrink-0 flex flex-col items-center justify-center text-center py-2 space-y-3">
              {/* Fas-badge */}
              <div className="flex items-center justify-center gap-2">
                <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-bold ${
                  curStep.pace
                    ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200'
                    : 'bg-sky-500/15 border-sky-400/30 text-sky-200'
                }`}>
                  {tr(curStep.titleSv, curStep.titleEn)}
                  {voiceSpeaking && stage === 'running' && (
                    <span className="w-1.5 h-1.5 rounded-full bg-teal-300 animate-pulse" />
                  )}
                </span>
              </div>

              {/* 2.5D realtidsanimerad kropp + diafragma + händer + näsluft + 70%-mätare */}
              <BreathingGuideScene
                stepId={curStep.id}
                breathVal={curStep.pace && pacedEval ? pacedEval.orbScale : ambientPulse}
                phase={
                  curStep.pace && pacedEval
                    ? pacedEval.phase
                    : (Math.sin(2 * Math.PI * (elapsedSec / 9.0)) >= 0 ? 'inhale' : 'exhale')
                }
                isPaced={!!curStep.pace}
                paused={stage === 'paused'}
                elapsedSec={elapsedSec}
              />

              {/* Live rytm- & fasindikator under scenen */}
              {curStep.pace && pacedEval ? (
                <div className="w-full max-w-[400px] rounded-2xl bg-white/[0.04] border border-white/10 px-4 py-2.5 flex items-center justify-between gap-3">
                  <div className="text-left">
                    <div className={`text-xs font-black uppercase tracking-wider ${
                      stage === 'paused'
                        ? 'text-white/50'
                        : pacedEval.phase === 'inhale' || pacedEval.phase === 'inhale2'
                          ? 'text-sky-300'
                          : 'text-emerald-300'
                    }`}>
                      {stage === 'paused'
                        ? tr('Pausad', 'Paused')
                        : pacedEval.phase === 'inhale'
                          ? tr('Andas in mjukt', 'Inhale softly')
                          : tr('Andas ut lugnt', 'Exhale passively')}
                    </div>
                    <div className="text-[11px] text-white/55 font-mono tabular-nums mt-0.5">
                      {formatPaceShort(curStep.pace)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-2xl font-extralight font-mono tabular-nums text-white leading-none">
                      {stage === 'paused' ? '–' : `${Math.max(0.1, pacedEval.secondsLeftInPhase).toFixed(1)}s`}
                    </div>
                    <div className="text-[10px] text-white/40 font-mono tabular-nums mt-0.5">
                      {tr('Fas kvar', 'Phase left')} {fmt(Math.max(0, curStep.durationSec - activeMeta.localSec))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="w-full max-w-[400px] space-y-1.5 px-1">
                  <div className="flex items-center justify-center gap-2 text-[10px] font-bold uppercase tracking-widest text-teal-200/80">
                    <span>
                      {stage === 'paused'
                        ? tr('Pausad', 'Paused')
                        : voiceSpeaking
                          ? tr('Lugn röst guidar…', 'Calm voice guiding…')
                          : tr('Vila & känn efter', 'Rest & notice')}
                    </span>
                    <span className="text-white/30">·</span>
                    <span className="font-mono text-white/55 tabular-nums">
                      {fmt(Math.max(0, curStep.durationSec - activeMeta.localSec))}
                    </span>
                  </div>
                  <p className="text-xs sm:text-[13px] text-white/75 leading-relaxed">
                    {tr(curStep.cueSv, curStep.cueEn)}
                  </p>
                </div>
              )}

              {/* Valfri textvy för den som vill läsa med */}
              <details className="w-full max-w-[400px] rounded-2xl bg-white/[0.03] border border-white/10 px-3.5 py-2 text-left">
                <summary className="cursor-pointer list-none flex items-center justify-between text-[10px] font-bold uppercase tracking-widest text-white/40">
                  <span>{tr('Visa talad text', 'Show spoken text')}</span>
                  <span>▾</span>
                </summary>
                <p className="mt-2 text-[11px] text-white/70 leading-relaxed">
                  {tr(curStep.scriptSv, curStep.scriptEn)}
                </p>
              </details>
            </div>

            <div className="flex justify-between text-[10px] font-mono text-white/40 tabular-nums px-1">
              <span>{fmt(elapsedSec)}</span>
              <span>{tr('Totalt', 'Total')} {fmt(timeline.totalSec)}</span>
            </div>
          </div>
        )}

        {/* DONE-VY + SYMTOMKOLL */}
        {stage === 'done' && (
          <div className="flex-1 overflow-y-auto scrollbar-hide space-y-3.5 pb-4">
            <div className="glass-card rounded-[24px] p-5 text-center space-y-2.5">
              <div className="w-12 h-12 rounded-full bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 flex items-center justify-center mx-auto text-xl font-bold">✓</div>
              <h2 className="text-lg font-bold text-white">{tr('Bra jobbat – 5 min klart', 'Well done — 5 min complete')}</h2>
              <p className="text-xs text-white/60 leading-relaxed">
                {tr(
                  'Din grundteknik är nu genomförd. Känn efter en stund innan du reser dig upp.',
                  'Your mechanics session is complete. Rest a moment before sitting or standing up.'
                )}
              </p>
            </div>

            <div className="glass-card rounded-[22px] p-4 space-y-2.5">
              <div className="text-xs font-bold text-white">
                {tr('Hur kändes det? Kände du yrsel, stickningar eller lufthunger?', 'How did that feel? Any lightheadedness, tingling, or air hunger?')}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSymptomCheck('ok')}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition-all ${
                    symptomCheck === 'ok'
                      ? 'bg-emerald-500/25 border-emerald-400/50 text-emerald-100'
                      : 'bg-white/[0.04] border-white/10 text-white/75 hover:bg-white/10'
                  }`}
                >
                  {tr('Lugnt & bekvämt', 'Calm & comfortable')}
                </button>
                <button
                  type="button"
                  onClick={() => setSymptomCheck('symptoms')}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition-all ${
                    symptomCheck === 'symptoms'
                      ? 'bg-amber-500/25 border-amber-400/50 text-amber-100'
                      : 'bg-white/[0.04] border-white/10 text-white/75 hover:bg-white/10'
                  }`}
                >
                  {tr('Lite yr / lufthunger', 'Slightly dizzy / hungry')}
                </button>
              </div>

              {symptomCheck === 'symptoms' && (
                <div className="rounded-xl bg-amber-500/10 border border-amber-400/25 p-3 text-xs text-amber-100 space-y-2 leading-relaxed">
                  <p>
                    {tr(
                      'Avbryt och vila bekvämt i liggande eller sittande. Sök vård om yrsel, stickningar eller andnöd kvarstår eller återkommer. När du mår helt bra igen kan ett lugnare, bekvämare tempo som Nybörjar-rampen eller 12/min-reset kännas lättare.',
                      'Stop and rest comfortably while lying or sitting down. Seek medical advice if dizziness, tingling, or shortness of breath persists or recurs. When you feel completely well again, a gentler pace like the Beginner Ramp or 12/min Reset may feel more comfortable.'
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={onStartBeginnerRamp}
                    className="w-full py-2.5 rounded-xl bg-amber-400/20 border border-amber-300/40 text-xs font-bold text-amber-100"
                  >
                    {tr('Öppna Nybörjar-ramp (10 → 8 → 6/min)', 'Open Beginner Ramp (10 → 8 → 6/min)')}
                  </button>
                </div>
              )}

              {symptomCheck === 'ok' && (
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/25 p-3 text-xs text-emerald-100 space-y-2 leading-relaxed">
                  <p>
                    {tr(
                      'Härligt! Nu är du redo att testa ditt personliga resonanstempo med din pulsmätare (eller i komfortläge).',
                      'Great! You are ready to find your personal resonance pace with your HR sensor (or in comfort mode).'
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={onStartRfa}
                    className="w-full py-2.5 rounded-xl bg-emerald-500 text-slate-950 text-xs font-black uppercase tracking-wider"
                  >
                    {tr('Hitta mitt idealiska tempo (RFA) →', 'Find My Ideal Pace (RFA) →')}
                  </button>
                </div>
              )}
            </div>

            <GentlePauseCard gpSec={gpSec} onMeasured={(v) => { setGpSec(v); if (onDone) onDone(v); }} />
          </div>
        )}

        {/* Nedre kontroller */}
        <div className="shrink-0 pt-2 flex gap-2">
          {stage === 'ready' && (
            <button type="button" onClick={startFlow} className={`${BTN_PRIMARY} w-full`}>
              {tr('Starta 5-minutersguiden', 'Start 5-min guided session')}
            </button>
          )}
          {(stage === 'running' || stage === 'paused') && (
            <>
              <button
                type="button"
                disabled={activeMeta.stepIdx <= 0}
                onClick={() => jumpToStep(activeMeta.stepIdx - 1)}
                aria-label={tr('Föregående fas', 'Previous phase')}
                className="w-12 py-3.5 rounded-[18px] bg-white/[0.06] border border-white/15 text-base font-bold text-white/75 disabled:opacity-25 hover:bg-white/10"
              >‹</button>
              <button type="button" onClick={togglePause} className={`${BTN_PRIMARY} flex-[2]`}>
                {stage === 'running' ? tr('Pausa', 'Pause') : tr('Fortsätt', 'Resume')}
              </button>
              <button
                type="button"
                disabled={activeMeta.stepIdx >= timeline.items.length - 1}
                onClick={() => jumpToStep(activeMeta.stepIdx + 1)}
                aria-label={tr('Nästa fas', 'Next phase')}
                className="w-12 py-3.5 rounded-[18px] bg-white/[0.06] border border-white/15 text-base font-bold text-white/75 disabled:opacity-25 hover:bg-white/10"
              >›</button>
              <button
                type="button"
                onClick={finishFlow}
                className="px-3.5 py-3.5 rounded-[18px] bg-white/[0.06] border border-white/15 text-[11px] font-bold text-white/70 hover:bg-white/10"
              >{tr('Klar', 'Done')}</button>
            </>
          )}
          {stage === 'done' && (
            <>
              <button type="button" onClick={startFlow} className={`${BTN_SECONDARY} flex-1`}>
                {tr('Kör igen', 'Replay')}
              </button>
              <button type="button" onClick={onStartRfa} className={`${BTN_PRIMARY} flex-[2]`}>
                {tr('Resonanstest →', 'Resonance Test →')}
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  window.ChopUI._breathing = Object.assign(window.ChopUI._breathing || {}, {
    BreathingPacerView,
    BreathingMechanicsView
  });
})();
