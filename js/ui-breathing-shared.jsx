/*
 * Internal shared breathing UI primitives & notification hook.
 * Exports onto window.ChopUI._breathing.
 * Requires js/breathing-dsp.js, js/breathing-protocols.js, js/breathing-helpers.js,
 * js/breathing-audio.js, js/ui-shared.jsx, and js/ui-hr.jsx before in index.html.
 */
(function () {
  const { useState, useEffect, useRef, useMemo, useCallback } = React;
  const DSP = window.BreathingDSP;
  const BP = window.BreathingProtocols;
  const {
    COLORS, BTN_PRIMARY, BTN_SECONDARY, BTN_GHOST,
    BackIcon, FlowHeader, Notice,
    fmt, fmtDate, tr, useScreenWakeLock, useHrMonitor, useHrStatus, HrConnect, HrHeaderButton, useDialogA11y, askConfirm
  } = window.ChopUI;
  const {
    POSTURE_OPTS, AUDIO_MODES, postureLabel, formatPaceShort, formatBpmNum,
    isContinuousAudioMode, audioModeLabel, nextAudioMode,
    formatBreathNotifTime, breathNotifPhaseLabel, breathNotifPhaseArrow,
    breathWaveDots, formatPaceRhythmCompact, smoothCurveValues,
    presetMinutesFor, defaultAcutePresetFor
  } = window.BreathingHelpers;
  const {
    createBreathAudio, createVoiceGuide, vibratePhase,
    getNativeCardioBridge, isNativeBgHandlingAudio,
    clearNativeBlePackets, drainNativeBlePackets, startDualTicker
  } = window.BreathingAudio;

  function AudioModePicker({
    value, onChange, breathingVolume, onChangeVolume, onPreviewVolume,
    duckOtherAudio = true, onChangeDuckOtherAudio = null,
    variant = 'card', pillClassName = ''
  }) {
    const [open, setOpen] = useState(false);
    const audioDialogRef = useRef(null);
    useDialogA11y(open, () => setOpen(false), audioDialogRef);
    const activeMode = AUDIO_MODES.find(m => m.id === value) || AUDIO_MODES[0];
    const hasVol = typeof onChangeVolume === 'function';
    const hasDuck = typeof onChangeDuckOtherAudio === 'function';
    const volVal = typeof breathingVolume === 'number' && isFinite(breathingVolume) ? breathingVolume : 1;
    const volPct = Math.round(volVal * 100);
    const isMuted = value === 'off' || (hasVol && volVal <= 0.005);

    return (
      <>
        {variant === 'pill' ? (
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label={tr('Andningsljud och volym', 'Breathing sound and volume')}
            className={pillClassName || 'px-2.5 py-1 rounded-full bg-white/[0.07] border border-white/10 hover:bg-white/[0.11] text-[10px] font-bold text-white/75 inline-flex items-center gap-1 transition-colors'}
          >
            <svg className="w-3 h-3 opacity-70 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              {isMuted ? (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072M11 5L6 9H2v6h4l5 4V5z" />
              )}
            </svg>
            <span>{tr(activeMode.sv, activeMode.en)}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="w-full py-2.5 px-3.5 rounded-xl bg-white/[0.05] border border-white/10 hover:bg-white/[0.09] transition-all flex items-center justify-between gap-2 text-left"
          >
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-widest text-white/40">
                {tr('Andningsljud', 'Breathing sound')}
              </div>
              <div className="text-xs font-bold text-white truncate mt-0.5">
                {tr(activeMode.sv, activeMode.en)}
                {hasVol && value !== 'off' && (
                  <span className="font-mono font-normal text-white/55 ml-1.5">· {volPct}%</span>
                )}
                <span className="font-normal text-white/45 ml-1.5">· {tr(activeMode.descSv, activeMode.descEn)}</span>
              </div>
            </div>
            <span className="text-white/45 text-sm font-bold shrink-0">›</span>
          </button>
        )}

        {open && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-4"
            onClick={() => setOpen(false)}
          >
            <div
              ref={audioDialogRef}
              tabIndex={-1}
              role="dialog"
              aria-modal="true"
              aria-label={tr('Andningsljud & volym', 'Breathing sound & volume')}
              className="w-full max-w-sm rounded-[24px] bg-[#16181c] border border-white/10 p-4 sm:p-5 space-y-3.5 shadow-2xl outline-none"
              onClick={e => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-white">{tr('Andningsljud & volym', 'Breathing sound & volume')}</h3>
                  <p className="text-[11px] text-white/55 mt-0.5">
                    {tr('Tryck på ett ljud för att provlyssna.', 'Tap a sound to preview.')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="px-2.5 py-1 rounded-lg bg-white/[0.06] border border-white/10 text-[11px] font-bold text-white/75 hover:text-white"
                >
                  {tr('Klar', 'Done')}
                </button>
              </div>

              {hasVol && (
                <div className="rounded-xl bg-white/[0.04] border border-white/10 px-3.5 py-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-white/85">
                      <svg aria-hidden="true" className="w-3.5 h-3.5 text-sky-300/80" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072M18.364 5.636a9 9 0 010 12.728M11 5L6 9H2v6h4l5 4V5z" />
                      </svg>
                      <span>{tr('Volym', 'Volume')}</span>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-sky-300 font-bold">{volPct}%</span>
                  </div>
                  <input
                    type="range"
                    aria-label={tr('Andningsvolym', 'Breathing volume')}
                    aria-valuetext={`${volPct}%`}
                    min="0"
                    max="5"
                    step="0.1"
                    value={volVal}
                    onChange={(e) => {
                      const nextVol = parseFloat(e.target.value);
                      onChangeVolume(nextVol);
                      if (onPreviewVolume) onPreviewVolume(nextVol);
                    }}
                    className="slider-thin w-full rounded-lg appearance-none cursor-pointer"
                  />
                  <div className="flex items-center justify-between text-[10px] text-white/35 font-mono">
                    <span>0%</span>
                    <span>100%</span>
                    <span>500%</span>
                  </div>
                </div>
              )}

              {hasDuck && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={!!duckOtherAudio}
                  onClick={() => onChangeDuckOtherAudio(!duckOtherAudio)}
                  className="w-full rounded-xl bg-white/[0.04] border border-white/10 hover:bg-white/[0.07] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white/90 leading-snug">
                      {tr('Dämpa annat ljud (YouTube/musik)', 'Duck other audio (YouTube/music)')}
                    </div>
                    <div className="text-[11px] text-white/50 leading-snug mt-0.5">
                      {tr('Sänker annat ljud jämnt under hela passet utan att pausa.', 'Gently lowers other audio steadily for the whole session without pausing.')}
                    </div>
                  </div>
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border transition-colors ${
                      duckOtherAudio
                        ? 'bg-sky-500/80 border-sky-300/60'
                        : 'bg-white/10 border-white/15'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform mt-[1px] ${
                        duckOtherAudio ? 'translate-x-[17px]' : 'translate-x-[1px]'
                      }`}
                    />
                  </span>
                </button>
              )}

              <div className="space-y-1.5">
                {AUDIO_MODES.map(m => {
                  const active = value === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onChange(m.id)}
                      className={`w-full py-2.5 px-3.5 rounded-xl border transition-all flex items-center justify-between gap-3 text-left ${
                        active
                          ? 'bg-sky-500/20 border-sky-400/50 text-white'
                          : 'bg-white/[0.04] border-white/10 text-white/75 hover:bg-white/[0.08]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold leading-snug">{tr(m.sv, m.en)}</div>
                        <div className="text-[11px] text-white/50 leading-snug">{tr(m.descSv, m.descEn)}</div>
                      </div>
                      <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                        active ? 'bg-sky-400 text-[#0c1117]' : 'border border-white/15 text-transparent'
                      }`}>✓</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </>
    );
  }


  function useBreathingNotifications(enabledPref = true) {
    const [active, setActive] = useState(false);
    const notifRef = useRef(null);
    const mountedRef = useRef(true);
    const activeRef = useRef(false);
    const isNativeActiveRef = useRef(false);
    const hasSyncedRef = useRef(false);
    const enablingRef = useRef(null);
    const pendingPlanRef = useRef(null);
    const enabledPrefRef = useRef(enabledPref !== false);
    enabledPrefRef.current = enabledPref !== false;

    if (!notifRef.current && typeof window !== 'undefined' && window.CardioNotifications) {
      notifRef.current = window.CardioNotifications.create(window, () => {
        activeRef.current = false;
        isNativeActiveRef.current = false;
        if (mountedRef.current) setActive(false);
      }, { tag: 'pots-breathing-status' });
    }

    const syncNativeFlag = () => {
      const n = notifRef.current;
      isNativeActiveRef.current = !!(activeRef.current && n && n.isNative && n.isNative());
    };

    const ensureEnabled = useCallback(async () => {
      if (!enabledPrefRef.current) return false;
      const n = notifRef.current;
      if (!n || !n.supported()) return false;
      if (activeRef.current) {
        syncNativeFlag();
        return true;
      }
      const canAsk = (n.isNative && n.isNative()) ||
        (typeof Notification !== 'undefined' && Notification.permission !== 'denied');
      if (!canAsk) return false;
      if (enablingRef.current) return enablingRef.current;
      enablingRef.current = (async () => {
        try {
          await n.enable();
          if (mountedRef.current && enabledPrefRef.current) {
            activeRef.current = true;
            syncNativeFlag();
            setActive(true);
            if (pendingPlanRef.current && n.syncPlan) {
              hasSyncedRef.current = true;
              n.syncPlan(pendingPlanRef.current);
              pendingPlanRef.current = null;
            }
            return true;
          }
          await n.disable();
          return false;
        } catch (e) {
          activeRef.current = false;
          isNativeActiveRef.current = false;
          if (mountedRef.current) setActive(false);
          return false;
        } finally {
          enablingRef.current = null;
        }
      })();
      return enablingRef.current;
    }, []);

    const syncPlan = useCallback((plan) => {
      if (!enabledPrefRef.current || !notifRef.current) return;
      hasSyncedRef.current = true;
      if (activeRef.current) {
        if (notifRef.current.syncPlan) notifRef.current.syncPlan(plan);
      } else {
        pendingPlanRef.current = plan;
        ensureEnabled();
      }
    }, [ensureEnabled]);

    const update = useCallback((payload) => {
      if (!enabledPrefRef.current || !notifRef.current || !activeRef.current) return;
      if (notifRef.current.updateCustom) notifRef.current.updateCustom(payload);
    }, []);

    const completed = useCallback((activity, isMuted, opts) => {
      if (!enabledPrefRef.current || !notifRef.current || !activeRef.current) return;
      hasSyncedRef.current = false;
      if (notifRef.current.completed) {
        notifRef.current.completed(activity, () => !!isMuted, () => typeof document !== 'undefined' && document.hidden, opts);
      }
    }, []);

    const stop = useCallback(() => {
      pendingPlanRef.current = null;
      if (!hasSyncedRef.current) return;
      hasSyncedRef.current = false;
      if (notifRef.current) notifRef.current.hide();
    }, []);

    // Föraktivera tyst vid mount om behörighet redan finns (samma mönster som kondis & styrka),
    // så att första syncPlan går igenom direkt utan async-fördröjning och utan falsk nativeBgAudio.
    useEffect(() => {
      if (!enabledPrefRef.current) return;
      const n = notifRef.current;
      if (!n || !n.supported()) return;
      const bridge = getNativeCardioBridge();
      const nativeGranted = bridge
        ? (typeof bridge.hasNotificationPermission === 'function' ? !!bridge.hasNotificationPermission() : true)
        : false;
      const webGranted = typeof Notification !== 'undefined' && Notification.permission === 'granted';
      if (nativeGranted || webGranted) {
        ensureEnabled();
      }
    }, [enabledPref, ensureEnabled]);

    useEffect(() => {
      if (enabledPref === false) {
        pendingPlanRef.current = null;
        activeRef.current = false;
        isNativeActiveRef.current = false;
        hasSyncedRef.current = false;
        setActive(false);
        if (notifRef.current) notifRef.current.disable();
      }
    }, [enabledPref]);

    useEffect(() => {
      mountedRef.current = true;
      return () => {
        mountedRef.current = false;
        activeRef.current = false;
        isNativeActiveRef.current = false;
        pendingPlanRef.current = null;
        const shouldClose = hasSyncedRef.current;
        hasSyncedRef.current = false;
        if (notifRef.current && shouldClose) notifRef.current.disable();
      };
    }, []);

    const isNativeActive = !!(active && notifRef.current && notifRef.current.isNative && notifRef.current.isNative());
    return { active, isNativeActive, isNativeActiveRef, ensureEnabled, syncPlan, update, completed, stop };
  }

  // ---------- MINI-PULSKURVA (SVG) ----------
  function SparklineSvg({ values = [], color = '#38bdf8', height = 44, showRange = false, showDelta = true, rightLabel = null }) {
    if (!values || values.length < 2) {
      return (
        <div style={{ height }} className="w-full rounded-xl bg-white/[0.03] border border-white/5 flex items-center justify-center text-[10px] text-white/30">
          {tr('Samlar kurva…', 'Collecting wave…')}
        </div>
      );
    }
    const rawMinV = Math.min(...values);
    const rawMaxV = Math.max(...values);
    const smoothed = smoothCurveValues(values, 1);
    const minV = Math.min(...smoothed);
    const maxV = Math.max(...smoothed);
    const span = Math.max(1.5, maxV - minV);
    const pad = 2.5;
    const w = 220;
    const h = height;
    const pts = smoothed.map((v, i) => {
      const x = (i / (smoothed.length - 1)) * w;
      const y = pad + (1 - (v - minV) / span) * (h - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');

    return (
      <div className="relative w-full">
        <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ height }} className="w-full overflow-visible">
          <polyline fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" points={pts} />
        </svg>
        {showRange && (
          <div className="flex justify-between text-[9px] font-mono text-white/35 mt-0.5 tabular-nums">
            <span>{Math.round(rawMinV)}–{Math.round(rawMaxV)} bpm</span>
            {rightLabel ? (
              <span className="font-sans">{rightLabel}</span>
            ) : showDelta ? (
              <span>Δ {Math.round((rawMaxV - rawMinV) * 10) / 10} bpm</span>
            ) : null}
          </div>
        )}
      </div>
    );
  }

  // ---------- KORT FÖRKLARING AV KOHERENS, SVÄNGNING & HRV ----------
  function MetricsGuideBox({ hasRR = true }) {
    return (
      <div className="rounded-[14px] bg-white/[0.04] border border-white/10 p-3 text-left text-[11px] text-white/70 space-y-1.5 leading-snug">
        <div>
          <span className="font-bold text-emerald-300">{tr('Koherens (%)', 'Coherence (%)')}:</span>{' '}
          {tr(
            'Hur stor del av pulsvariationen som följer exakt din andningsrytm. ~50 %+ innebär en jämn, synkroniserad resonansvåg.',
            'How much of your heart-rate variation follows your exact breathing rhythm. ~50%+ means a smooth, synchronized resonance wave.'
          )}
        </div>
        <div>
          <span className="font-bold text-sky-300">{tr('Svängning (Δ bpm/andetag)', 'Swing (Δ bpm/breath)')}:</span>{' '}
          {tr(
            'Hur många slag/min pulsen i snitt stiger vid inandning och sjunker vid utandning under lugn andning.',
            'Average heart-rate rise on inhale and drop on exhale per breath during calm paced breathing.'
          )}
        </div>
        {hasRR && (
          <>
            <div>
              <span className="font-bold text-amber-300">{tr('HRV-index (0–100)', 'HRV Index (0–100)')}:</span>{' '}
              {tr(
                'PosturePacers öppna logaritmiska skala av RMSSD (ln(RMSSD) 1,5–5,5 → 0–100) så förändringar dag till dag blir linjära och lättlästa.',
                'PosturePacer’s open log scale of RMSSD (ln(RMSSD) 1.5–5.5 → 0–100) so day-to-day changes read linearly.'
              )}
            </div>
            <div>
              <span className="font-bold text-amber-300">{tr('SDNN & RMSSD (ms)', 'SDNN & RMSSD (ms)')}:</span>{' '}
              {tr(
                'SDNN visar total pulsvariation och RMSSD visar snabba slag-till-slag-svängningar. Endast informativa friskvårdsmått.',
                'SDNN shows total heart-rate variation and RMSSD shows beat-to-beat variation. Informational wellness metrics only.'
              )}
            </div>
            <div>
              <span className="font-bold text-violet-300">{tr('LF/HF vid andning', 'LF/HF while breathing')}:</span>{' '}
              {tr(
                'Under långsam andning (~5–6/min) hamnar andningsvågen i LF-bandet (0,04–0,15 Hz), så hög LF-effekt och LF/HF-kvot visar stark resonans — inte stress.',
                'During slow breathing (~5–6/min), the breathing wave sits inside the LF band (0.04–0.15 Hz), so high LF power and LF/HF reflect strong resonance — not stress.'
              )}
            </div>
            <div>
              <span className="font-bold text-teal-300">{tr('Signalkvalitet', 'Signal quality')}:</span>{' '}
              {tr(
                'Andel automatiskt rensade artefakter (missade, extra eller ektopiska slag). Under 5 % räknas som bra kvalitet.',
                'Share of automatically cleaned artifacts (missed, extra, or ectopic beats). Under 5% is rated good quality.'
              )}
            </div>
            <div>
              <span className="font-bold text-sky-300">{tr('Rullande basläge (7 d / 60 d)', 'Rolling baseline (7 d / 60 d)')}:</span>{' '}
              {tr(
                'Snittet av dina 60 s vilomätningar före passen, per dag. Normalzonen är ditt 60-dagarssnitt ± 0,75 standardavvikelse (i ln-skalan) och byggs efter 4 mätdagar. Jämför helst inom samma kroppsläge.',
                'The average of your 60 s pre-session rest readings, per day. The normal zone is your 60-day mean ± 0.75 SD (on the ln scale) and appears after 4 measurement days. Compare within the same posture.'
              )}
            </div>
            <div>
              <span className="font-bold text-teal-300">{tr('Andningslyft (Δ)', 'Breathing lift (Δ)')}:</span>{' '}
              {tr(
                'HRV under andning minus ditt basvärde före samma pass. Positivt lyft = andningen höjde din HRV; 7-dagarssnittet visar hur väl den fungerar över tid.',
                'HRV while breathing minus your baseline from the same session. A positive lift means the breathing raised your HRV; the 7-day average shows how well it works over time.'
              )}
            </div>
          </>
        )}
      </div>
    );
  }

  // ---------- REALTIDSRULLANDE LIVE-PULSVÅG (60 FPS BIOFEEDBACK) ----------
  let liveWaveUidCounter = 0;

  function LiveWaveSvg({ points = [], tip = null, nowSec = 0, color = '#34d399', height = 48, paused = false, windowSec = 24 }) {
    const uidRef = useRef(null);
    if (!uidRef.current) uidRef.current = `lwave-${++liveWaveUidCounter}`;
    const uid = uidRef.current;

    const scaleRef = useRef({ min: null, max: null });

    const viewEnd = (isFinite(nowSec) && nowSec > 0)
      ? nowSec
      : (tip && isFinite(tip.tSec) ? tip.tSec : (points.length ? points[points.length - 1].tSec : 0));
    const viewStart = viewEnd - windowSec;

    // Behåll en extra punkt precis utanför vänsterkanten så kurvan glider in mjukt
    const visible = [];
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      if (p.tSec >= viewStart - 1.5 && p.tSec < viewEnd - 0.02) {
        visible.push(p);
      }
    }
    if (tip && isFinite(tip.bpm)) {
      visible.push({ tSec: viewEnd, bpm: tip.bpm });
    }

    if (visible.length < 2) {
      return (
        <div style={{ height }} className="w-full rounded-xl bg-white/[0.03] border border-white/5 flex items-center justify-center text-[10px] text-white/30">
          {tr('Samlar live-våg…', 'Collecting live wave…')}
        </div>
      );
    }

    const smoothedBpm = smoothCurveValues(visible.map(p => p.bpm), 2);
    const smoothedVisible = visible.map((p, i) => ({ tSec: p.tSec, bpm: smoothedBpm[i] }));

    // Mjuk Y-skalning över synligt fönster med tajt min/max så vågen blir tydlig och spetsig
    let rawMin = Infinity;
    let rawMax = -Infinity;
    let plotMin = Infinity;
    let plotMax = -Infinity;
    for (let i = 0; i < visible.length; i++) {
      if (visible[i].tSec >= viewStart) {
        const rb = visible[i].bpm;
        if (rb < rawMin) rawMin = rb;
        if (rb > rawMax) rawMax = rb;
        const sb = smoothedVisible[i].bpm;
        if (sb < plotMin) plotMin = sb;
        if (sb > plotMax) plotMax = sb;
      }
    }
    if (!isFinite(rawMin)) {
      rawMin = Math.min(...visible.map(p => p.bpm));
      rawMax = Math.max(...visible.map(p => p.bpm));
    }
    if (!isFinite(plotMin)) {
      plotMin = Math.min(...smoothedBpm);
      plotMax = Math.max(...smoothedBpm);
    }
    const rawSpan = rawMax - rawMin;
    const plotSpan = plotMax - plotMin;
    const minSpan = 3.5;
    const mid = (plotMin + plotMax) / 2;
    const targetMin = plotSpan < minSpan ? mid - minSpan / 2 : plotMin - 0.25;
    const targetMax = plotSpan < minSpan ? mid + minSpan / 2 : plotMax + 0.25;

    if (scaleRef.current.min == null || !isFinite(scaleRef.current.min)) {
      scaleRef.current.min = targetMin;
      scaleRef.current.max = targetMax;
    } else if (!paused) {
      scaleRef.current.min += (targetMin - scaleRef.current.min) * 0.1;
      scaleRef.current.max += (targetMax - scaleRef.current.max) * 0.1;
    }
    const dispMin = scaleRef.current.min;
    const dispMax = Math.max(dispMin + 1.5, scaleRef.current.max);
    const dispSpan = dispMax - dispMin;

    const w = 260;
    const h = height;
    const padY = 3;
    const padRight = 8;
    const plotW = w - padRight;

    const coords = smoothedVisible.map((p) => {
      const x = ((p.tSec - viewStart) / windowSec) * plotW;
      const yNorm = (p.bpm - dispMin) / dispSpan;
      const y = Math.max(padY, Math.min(h - padY, padY + (1 - yNorm) * (h - padY * 2)));
      return { x, y };
    });

    // Monoton kubisk Hermite (Fritsch-Carlson) -> Bezier: helt fri från bakåtloopar och överslängar
    const n = coords.length;
    const dx = new Array(n - 1);
    const slopes = new Array(n - 1);
    for (let i = 0; i < n - 1; i++) {
      const hSeg = Math.max(1e-4, coords[i + 1].x - coords[i].x);
      dx[i] = hSeg;
      slopes[i] = (coords[i + 1].y - coords[i].y) / hSeg;
    }
    const tangents = new Array(n);
    tangents[0] = slopes[0];
    tangents[n - 1] = slopes[n - 2];
    for (let i = 1; i < n - 1; i++) {
      if (slopes[i - 1] * slopes[i] <= 0) {
        tangents[i] = 0;
      } else {
        const w1 = 2 * dx[i] + dx[i - 1];
        const w2 = dx[i] + 2 * dx[i - 1];
        tangents[i] = (w1 + w2) / (w1 / slopes[i - 1] + w2 / slopes[i]);
      }
    }

    let lineD = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
    for (let i = 0; i < n - 1; i++) {
      const p1 = coords[i];
      const p2 = coords[i + 1];
      const hSeg = dx[i];
      const cp1x = p1.x + hSeg / 3;
      const cp1y = Math.max(padY, Math.min(h - padY, p1.y + (tangents[i] * hSeg) / 3));
      const cp2x = p2.x - hSeg / 3;
      const cp2y = Math.max(padY, Math.min(h - padY, p2.y - (tangents[i + 1] * hSeg) / 3));
      lineD += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    const tipCoord = coords[n - 1];
    const areaD = `${lineD} L ${tipCoord.x.toFixed(1)} ${h} L ${coords[0].x.toFixed(1)} ${h} Z`;
    const tipLeftPct = Math.max(0, Math.min(100, (tipCoord.x / w) * 100));
    const tipTopPct = Math.max(0, Math.min(100, (tipCoord.y / h) * 100));

    return (
      <div className="relative w-full">
        <div className="relative w-full overflow-hidden" style={{ height }}>
          <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="w-full h-full block">
            <defs>
              <linearGradient id={`${uid}-fill`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity="0.24" />
                <stop offset="100%" stopColor={color} stopOpacity="0" />
              </linearGradient>
              <clipPath id={`${uid}-clip`}>
                <rect x="0" y="0" width={w} height={h} />
              </clipPath>
            </defs>
            <g clipPath={`url(#${uid}-clip)`}>
              <line x1="0" y1={h / 2} x2={w} y2={h / 2} stroke="rgba(255,255,255,0.06)" strokeWidth="1" strokeDasharray="3 4" />
              <path d={areaD} fill={`url(#${uid}-fill)`} />
              <path d={lineD} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </g>
          </svg>
          {/* Perfekt rund lysande live-punkt längst fram på vågen */}
          <span
            style={{
              left: `${tipLeftPct.toFixed(2)}%`,
              top: `${tipTopPct.toFixed(2)}%`,
              backgroundColor: color,
              boxShadow: paused ? 'none' : `0 0 10px ${color}, 0 0 4px rgba(255,255,255,0.7)`
            }}
            className="absolute w-2 h-2 rounded-full -translate-x-1/2 -translate-y-1/2 ring-2 ring-white/40 pointer-events-none"
          />
        </div>
        <div className="flex justify-between text-[9px] font-mono text-white/35 mt-0.5 tabular-nums">
          <span>{Math.round(rawMin)}–{Math.round(rawMax)} bpm</span>
          <span>Δ {Math.round(rawSpan * 10) / 10} bpm</span>
        </div>
      </div>
    );
  }


  // ---------- LUGN, AVSKALAD SINUSFORMAD ANDNINGS-ORB ----------
  let breathOrbUidCounter = 0;

  function BreathOrb({ evalState, pace, phaseSubtext, paused = false }) {
    const phase = evalState ? evalState.phase : 'inhale';
    const rawScale = evalState ? evalState.orbScale : 0;
    const scale = Math.max(0, Math.min(1, isFinite(rawScale) ? rawScale : 0));
    const leftSec = evalState ? evalState.secondsLeftInPhase : 0;

    const uidRef = useRef(null);
    if (!uidRef.current) uidRef.current = `borb-${++breathOrbUidCounter}`;
    const uid = uidRef.current;

    const phaseMeta = {
      inhale:   { label: tr('Andas in mjukt', 'Inhale softly'),    stroke: '#38bdf8', tone: 'inhale', text: 'text-sky-200' },
      inhale2:  { label: tr('Liten topp-in', 'Gentle top-up'),     stroke: '#22d3ee', tone: 'inhale', text: 'text-cyan-100' },
      hold_in:  { label: tr('Mjuk paus', 'Gentle hold'),           stroke: '#a78bfa', tone: 'hold',   text: 'text-violet-200' },
      exhale:   { label: tr('Andas ut lugnt', 'Exhale passively'), stroke: '#34d399', tone: 'exhale', text: 'text-emerald-200' },
      hold_out: { label: tr('Naturlig vila', 'Natural pause'),     stroke: '#2dd4bf', tone: 'exhale', text: 'text-teal-200' }
    }[phase] || { label: '', stroke: '#38bdf8', tone: 'inhale', text: 'text-sky-200' };

    // Gemensamt koordinatsystem så kärnan når exakt ut till yttercirkeln (0 px glapp)
    const CX = 120;
    const CY = 120;
    const R_MIN = 54;
    const R_OUTER = 98;
    const rMain = R_MIN + scale * (R_OUTER - R_MIN);

    // Subtil värme i yttercirkeln precis när andetaget möter kanten
    const peakRaw = Math.max(0, Math.min(1, (scale - 0.85) / 0.15));
    const peakEase = peakRaw * peakRaw * (3 - 2 * peakRaw);

    const haloR = rMain + 18;
    const toneIn = phaseMeta.tone === 'inhale' ? 1 : 0;
    const toneHold = phaseMeta.tone === 'hold' ? 1 : 0;
    const toneOut = phaseMeta.tone === 'exhale' ? 1 : 0;
    const fadeStyle = { transition: 'opacity 800ms ease' };
    const strokeTransition = { transition: 'stroke 800ms ease' };

    return (
      <div className="flex flex-col items-center justify-center my-2 select-none">
        <div className="relative w-52 h-52 sm:w-60 sm:h-60 flex items-center justify-center">
          <svg
            viewBox="0 0 240 240"
            className="w-full h-full overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <radialGradient id={`${uid}-halo-in`} cx="50%" cy="50%" r="50%">
                <stop offset="55%" stopColor="#38bdf8" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#06b6d4" stopOpacity="0" />
              </radialGradient>
              <radialGradient id={`${uid}-halo-hold`} cx="50%" cy="50%" r="50%">
                <stop offset="55%" stopColor="#a78bfa" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#6366f1" stopOpacity="0" />
              </radialGradient>
              <radialGradient id={`${uid}-halo-out`} cx="50%" cy="50%" r="50%">
                <stop offset="55%" stopColor="#34d399" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#14b8a6" stopOpacity="0" />
              </radialGradient>

              <radialGradient id={`${uid}-core-in`} cx="38%" cy="32%" r="72%">
                <stop offset="0%" stopColor="#7dd3fc" stopOpacity="0.30" />
                <stop offset="60%" stopColor="#0ea5e9" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#0284c7" stopOpacity="0.26" />
              </radialGradient>
              <radialGradient id={`${uid}-core-hold`} cx="38%" cy="32%" r="72%">
                <stop offset="0%" stopColor="#ddd6fe" stopOpacity="0.26" />
                <stop offset="60%" stopColor="#8b5cf6" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#6366f1" stopOpacity="0.24" />
              </radialGradient>
              <radialGradient id={`${uid}-core-out`} cx="38%" cy="32%" r="72%">
                <stop offset="0%" stopColor="#a7f3d0" stopOpacity="0.25" />
                <stop offset="60%" stopColor="#10b981" stopOpacity="0.15" />
                <stop offset="100%" stopColor="#0d9488" stopOpacity="0.22" />
              </radialGradient>
            </defs>

            {/* Stilla, mjuk gloria bakom kärnan */}
            {!paused && (
              <g>
                <circle cx={CX} cy={CY} r={haloR} fill={`url(#${uid}-halo-in)`} opacity={toneIn} style={fadeStyle} />
                <circle cx={CX} cy={CY} r={haloR} fill={`url(#${uid}-halo-hold)`} opacity={toneHold} style={fadeStyle} />
                <circle cx={CX} cy={CY} r={haloR} fill={`url(#${uid}-halo-out)`} opacity={toneOut} style={fadeStyle} />
              </g>
            )}

            {/* Yttre referenscirkel */}
            <circle
              cx={CX}
              cy={CY}
              r={R_OUTER}
              fill="none"
              stroke={phaseMeta.stroke}
              strokeWidth="1.25"
              opacity={paused ? 0.22 : (0.24 + peakEase * 0.34)}
              style={strokeTransition}
            />

            {/* Mjukt växande/krympande kärna — möter yttercirkeln exakt */}
            <g>
              <circle cx={CX} cy={CY} r={rMain} fill={`url(#${uid}-core-in)`} opacity={toneIn} style={fadeStyle} />
              <circle cx={CX} cy={CY} r={rMain} fill={`url(#${uid}-core-hold)`} opacity={toneHold} style={fadeStyle} />
              <circle cx={CX} cy={CY} r={rMain} fill={`url(#${uid}-core-out)`} opacity={toneOut} style={fadeStyle} />
            </g>

            {/* Kärnans mjuka kontur */}
            <circle
              cx={CX}
              cy={CY}
              r={rMain}
              fill="none"
              stroke={phaseMeta.stroke}
              strokeWidth="1.4"
              opacity={paused ? 0.42 : (0.62 + peakEase * 0.26)}
              style={strokeTransition}
            />
          </svg>

          {/* Centrerad fas-text (oförändrad skala för bekväm läsbarhet) */}
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 pointer-events-none">
            <div className={`text-sm sm:text-base font-black uppercase tracking-wider transition-colors duration-700 ${phaseMeta.text}`}>
              {paused ? tr('Pausad', 'Paused') : phaseMeta.label}
            </div>
            <div className="text-3xl sm:text-4xl font-extralight tabular-nums text-white mt-1">
              {paused ? '–' : `${Math.max(0.1, leftSec).toFixed(1)}s`}
            </div>
            {phaseSubtext && (
              <div className="text-[10px] text-white/50 mt-1.5 max-w-[155px] leading-tight">{phaseSubtext}</div>
            )}
          </div>
        </div>
        {pace && (
          <div className="text-[11px] font-mono text-white/45 mt-1 tabular-nums">
            {formatPaceShort(pace)}
          </div>
        )}
      </div>
    );
  }

  // ---------- SENSOR-TIER-INDIKATOR ----------
  function SensorStatusPill({ hr, tier, zenMode, connectable = true }) {
    if (!hr || hr.status !== 'connected') {
      const canConnect = connectable && hr && hr.status !== 'unsupported' && window.HR && window.HR.getMonitor;
      const busy = hr && (hr.status === 'connecting' || hr.status === 'reconnecting');
      if (canConnect) {
        return (
          <button
            type="button"
            disabled={busy}
            onClick={() => window.HR.getMonitor().connect()}
            aria-label={busy ? tr('Ansluter pulsmätare', 'Connecting HR monitor') : tr('Anslut pulsmätare', 'Connect HR monitor')}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-[10.5px] font-medium text-[#D6D2C9] hover:text-white active:scale-95 transition-all disabled:opacity-60"
          >
            <span className={`text-[10px] ${busy ? 'text-rose-400 animate-pulse' : 'text-rose-300/85'}`}>♥</span>
            <span>{busy ? tr('Ansluter…', 'Connecting…') : tr('Anslut puls', 'Connect HR')}</span>
          </button>
        );
      }
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.06] text-[10.5px] font-medium text-[#A6A198]">
          <span className="w-1.5 h-1.5 rounded-full bg-[#78746C]" />
          {tr('Ingen sensor · Komfortläge', 'No sensor · Comfort mode')}
        </span>
      );
    }
    const isRR = tier === 'rr' || hr.hasRR;
    const dryContact = hr.contact === false;
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10.5px] font-semibold ${
          isRR
            ? 'bg-[#88BC9E]/15 text-[#B8DFC8]'
            : 'bg-[#E2AE72]/15 text-[#F4D6B0]'
        }`}>
          <span className={`w-1.5 h-1.5 rounded-full ${isRR ? 'bg-[#88BC9E] animate-pulse' : 'bg-[#E2AE72]'}`} />
          <span>{hr.deviceName || tr('Pulsmätare', 'HR sensor')}</span>
          <span className="opacity-55">·</span>
          <span>{isRR ? tr('Full HRV (RR)', 'Full HRV (RR)') : tr('Pulsvåg (utan RR)', 'HR-Wave (no RR)')}</span>
          {!zenMode && hr.bpm != null && <span className="font-mono text-[#F4F1EA] ml-1">{hr.bpm} bpm</span>}
        </span>
        {dryContact && (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#E5807E]/20 text-[10px] font-semibold text-[#F6C8C7]">
            {tr('Fukta bandets elektroder', 'Moisten strap electrodes')}
          </span>
        )}
      </div>
    );
  }

  // ---------- VALFRI KOMFORTKOLL: MJUK PAUS (REILLY 2020) ----------
  function GentlePauseCard({ gpSec, onMeasured }) {
    const [running, setRunning] = useState(false);
    const [val, setVal] = useState(gpSec);
    const startRef = useRef(0);

    useEffect(() => {
      if (!running) return;
      const id = setInterval(() => {
        setVal(Math.round(((performance.now() - startRef.current) / 1000) * 10) / 10);
      }, 100);
      return () => clearInterval(id);
    }, [running]);

    const stop = () => {
      const measured = Math.round(((performance.now() - startRef.current) / 1000) * 10) / 10;
      setRunning(false);
      setVal(measured);
      if (onMeasured) onMeasured(measured);
    };

    return (
      <details className="rounded-[20px] bg-white/[0.03] border border-white/10 px-4 py-3 text-xs">
        <summary className="cursor-pointer list-none flex items-center justify-between font-bold text-white/75">
          <span>
            {tr('Valfri extra koll: Mjuk paus (CO₂-komfort)', 'Optional extra check: Gentle Pause (CO₂ comfort)')}
            {val != null && !running && <span className="ml-2 text-sky-300 font-mono">{val.toFixed(1)}s</span>}
          </span>
          <span className="text-white/40">▾</span>
        </summary>
        <div className="mt-3 space-y-2.5 text-[11px] text-white/65 leading-relaxed">
          <p>
            {tr(
              'Ta ett vanligt litet andetag in, släpp ut det naturligt och tryck Start. Tryck Stopp vid allra första milda impulsen att andas in – detta är INTE ett maxtest.',
              'Take one normal small breath in, exhale naturally, and tap Start. Tap Stop at the very first gentle urge to breathe — this is NOT a maximum hold.'
            )}
          </p>
          <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3 flex items-center justify-between gap-3">
            <div className="text-2xl font-extralight font-mono tabular-nums text-white">
              {val != null ? `${val.toFixed(1)}s` : '0.0s'}
            </div>
            {!running ? (
              <button
                type="button"
                onClick={() => { startRef.current = performance.now(); setVal(0); setRunning(true); }}
                className="px-4 py-2 rounded-xl bg-sky-500/20 border border-sky-400/40 text-xs font-bold text-sky-100"
              >
                {val != null ? tr('Mät igen', 'Measure again') : tr('Starta efter utandning', 'Start after exhale')}
              </button>
            ) : (
              <button
                type="button"
                onClick={stop}
                className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 text-xs font-black uppercase tracking-wider"
              >
                {tr('Stopp (första impulsen)', 'Stop (first urge)')}
              </button>
            )}
          </div>
          {val != null && !running && (
            <div className={`rounded-xl p-2.5 border ${val < 12 ? 'bg-amber-500/10 border-amber-400/25 text-amber-100' : 'bg-emerald-500/10 border-emerald-400/25 text-emerald-100'}`}>
              {val < 12
                ? tr(
                  `${val.toFixed(1)} s (< 12 s): Långsamma tempon kan kännas ovana i början – börja gärna med 12/min-reset eller Nybörjar-rampen innan långsammare andning.`,
                  `${val.toFixed(1)}s (< 12s): Slower paces can feel unfamiliar at first — starting with the 12/min Reset or Beginner Ramp often feels gentler.`
                )
                : tr(
                  `${val.toFixed(1)} s: Fin grundkomfort! Du kan lugnt gå vidare mot resonanstestet.`,
                  `${val.toFixed(1)}s: Good baseline comfort! You are ready to explore the Resonance Test.`
                )}
            </div>
          )}
        </div>
      </details>
    );
  }

  // ---------- STUDIO 2.5D REAL-TIME ANIMERAD ANDNINGSILLUSTRATION ----------
  function BreathingGuideScene({
    stepId, breathVal = 0.35, phase = 'inhale', isPaced = false,
    paused = false, elapsedSec = 0, compact = false
  }) {
    const b = Math.max(0, Math.min(1, breathVal));
    const bellyLift = b * 12.5;
    const chestLift = b * 1.4;
    const diaphX = 175 + b * 11; // Diafragman plattas ut nedåt mot magen vid inandning
    const isInhale = phase === 'inhale' || phase === 'inhale2';
    const showHands = stepId === 'hand_check';
    const showPostureCues = stepId === 'posture';
    const showVolumeGauge = stepId === 'light_volume';
    const showAirflow = stepId === 'light_volume' || isPaced;
    const showAnatomy = stepId === 'light_volume' || isPaced || stepId === 'hand_check';

    // Mjuk animerad flödesoffset för näsluften (in mot näsan på inandning, ut på utandning)
    const flowOffset = isInhale ? -(elapsedSec * 28) % 24 : (elapsedSec * 22) % 24;
    const airOpacity = paused ? 0.18 : (0.28 + 0.55 * Math.sin(Math.PI * Math.max(0.08, Math.min(0.92, b))));
    const haloColor = isInhale ? '#38bdf8' : '#34d399';
    const volFillPct = Math.round(12 + b * 58); // Stannar i den trygga ~70 %-zonen

    return (
      <div className={`relative w-full ${compact ? 'max-w-[340px]' : 'max-w-[400px]'} mx-auto rounded-[24px] overflow-hidden border border-white/10 bg-[#050c1d] shadow-[0_18px_40px_-18px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.12)]`}>
        <svg
          viewBox="0 0 420 232"
          className="w-full h-auto block select-none"
          role="img"
          aria-label={tr('Animerad illustration av lugn liggande diafragmaandning', 'Animated illustration of calm supine diaphragmatic breathing')}
        >
          <defs>
            {/* Studio-bakgrund & mjuk ljuskägla */}
            <radialGradient id="bgStudioGlow" cx="46%" cy="56%" r="60%">
              <stop offset="0%" stopColor={haloColor} stopOpacity={0.14 + b * 0.12} />
              <stop offset="55%" stopColor="#0b1730" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#040a18" stopOpacity="1" />
            </radialGradient>

            {/* 3D-skuggad matta */}
            <linearGradient id="bgMatTop" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#26344d" />
              <stop offset="45%" stopColor="#162033" />
              <stop offset="100%" stopColor="#0c1322" />
            </linearGradient>

            {/* Ergonomisk nackkudde */}
            <linearGradient id="bgPillow" x1="20%" y1="0%" x2="80%" y2="100%">
              <stop offset="0%" stopColor="#475b78" />
              <stop offset="55%" stopColor="#27364e" />
              <stop offset="100%" stopColor="#141e30" />
            </linearGradient>

            {/* 2.5D skulpterad kropp – främre lager */}
            <linearGradient id="bgBodyNear" x1="15%" y1="0%" x2="45%" y2="100%">
              <stop offset="0%" stopColor="#7a93b8" />
              <stop offset="32%" stopColor="#475e80" />
              <stop offset="72%" stopColor="#273852" />
              <stop offset="100%" stopColor="#162236" />
            </linearGradient>

            {/* 2.5D skulpterad kropp – bakre lager (djup) */}
            <linearGradient id="bgBodyFar" x1="15%" y1="0%" x2="55%" y2="100%">
              <stop offset="0%" stopColor="#3c4f6e" />
              <stop offset="55%" stopColor="#223149" />
              <stop offset="100%" stopColor="#121c2e" />
            </linearGradient>

            {/* Mjuk mage med inre andningsglöd */}
            <linearGradient id="bgTorsoGlow" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={isInhale ? '#7dd3fc' : '#6ee7b7'} stopOpacity={0.22 + b * 0.25} />
              <stop offset="45%" stopColor="#3d5478" stopOpacity="0.92" />
              <stop offset="100%" stopColor="#172338" stopOpacity="0.98" />
            </linearGradient>

            {/* Translucent lung- & diafragmaglöd */}
            <linearGradient id="bgLungFill" x1="0%" y1="100%" x2="0%" y2="0%">
              <stop offset="0%" stopColor="#2dd4bf" stopOpacity={0.22 + b * 0.35} />
              <stop offset="70%" stopColor="#38bdf8" stopOpacity={0.14 + b * 0.26} />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.02" />
            </linearGradient>

            {/* Händer med varm 3D-volym */}
            <linearGradient id="bgHandGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#94b0d6" />
              <stop offset="55%" stopColor="#587196" />
              <stop offset="100%" stopColor="#2d405e" />
            </linearGradient>

            {/* 70 % volymmätare */}
            <linearGradient id="bgGaugeFill" x1="0%" y1="100%" x2="0%" y2="0%">
              <stop offset="0%" stopColor="#2dd4bf" />
              <stop offset="100%" stopColor="#38bdf8" />
            </linearGradient>

            {/* Mjuk oskärpa för glöd & kontakt-skugga */}
            <filter id="bgGlowBlur" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="5" />
            </filter>
            <filter id="bgSoftBlur" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="2.5" />
            </filter>
          </defs>

          {/* Studio-bakgrund */}
          <rect x="0" y="0" width="420" height="232" fill="url(#bgStudioGlow)" />

          {/* Subtil andnings-aura bakom bröstkorg/mage */}
          <ellipse
            cx="196"
            cy={150 - bellyLift * 0.4}
            rx={68 + b * 18}
            ry={34 + b * 12}
            fill={haloColor}
            opacity={paused ? 0.06 : 0.11 + b * 0.10}
            filter="url(#bgGlowBlur)"
          />

          {/* Rehab-matta med 3D-kant & golvskugga */}
          <ellipse cx="210" cy="209" rx="184" ry="8" fill="#000000" opacity="0.55" filter="url(#bgSoftBlur)" />
          <rect x="26" y="194" width="368" height="12" rx="6" fill="url(#bgMatTop)" stroke="rgba(148,163,184,0.18)" strokeWidth="1" />
          <line x1="34" y1="195" x2="386" y2="195" stroke="rgba(186,230,253,0.18)" strokeWidth="1" />

          {/* Kontaktskugga under kropp & fötter */}
          <ellipse cx="195" cy="195" rx="142" ry="4.5" fill="#020617" opacity="0.72" filter="url(#bgSoftBlur)" />

          {/* Ergonomisk nackkudde */}
          <path
            d="M 48 194 C 46 177, 62 169, 82 170 C 101 171, 114 179, 115 194 Z"
            fill="url(#bgPillow)"
            stroke="rgba(148,163,184,0.28)"
            strokeWidth="1"
          />
          <path
            d="M 55 178 C 68 171, 93 171, 108 179"
            fill="none"
            stroke="rgba(186,230,253,0.28)"
            strokeWidth="1.2"
            strokeLinecap="round"
          />

          {/* BAKRE BEN (2.5D-djup) */}
          <path
            d="M 244 176 L 288 112 C 294 103, 308 104, 314 115 L 352 187 L 368 189 C 373 190, 374 194, 369 195 L 341 195 C 336 195, 333 192, 331 188 L 298 128 L 263 189 Z"
            fill="url(#bgBodyFar)"
            opacity="0.92"
          />

          {/* BAKRE HAND PÅ BRÖSTKORG (synlig i Handkoll-fasen – ligger stilla) */}
          {showHands && (
            <g transform={`translate(0, ${(-chestLift).toFixed(2)})`}>
              <path
                d="M 136 154 C 138 144, 152 140, 165 142 C 171 143, 173 148, 167 151 C 157 154, 146 156, 136 154 Z"
                fill="url(#bgHandGrad)"
                stroke="rgba(186,230,253,0.45)"
                strokeWidth="1"
              />
            </g>
          )}

          {/* HUVUD & NACKE (skulpterad profil i vila på kudden) */}
          <g>
            <path
              d="M 116 167
                 C 108 166, 102 162, 100 156
                 C 103 151, 105 146, 102 142
                 C 104 139, 103 136, 101 134
                 C 104 131, 107 127, 103 124
                 C 99 124, 96 127, 94 130
                 C 89 128, 82 129, 75 133
                 C 64 139, 60 151, 64 162
                 C 68 171, 78 175, 89 175
                 C 97 175, 104 179, 114 185 Z"
              fill="url(#bgBodyNear)"
              stroke="rgba(186,230,253,0.28)"
              strokeWidth="1"
            />
            {/* Topp-kantljus (Fresnel rim light) över panna & näsrygg */}
            <path
              d="M 67 144 C 73 134, 86 129, 94 130 C 97 126, 100 124, 103 125"
              fill="none"
              stroke="rgba(186,230,253,0.52)"
              strokeWidth="1.3"
              strokeLinecap="round"
            />
            {/* Slutet, avslappnat öga & mjuk öronlinje */}
            <path d="M 88 138 Q 92 140 95 137" fill="none" stroke="rgba(15,23,42,0.75)" strokeWidth="1.4" strokeLinecap="round" />
            <path d="M 80 153 C 77 156, 78 162, 82 162" fill="none" stroke="rgba(15,23,42,0.45)" strokeWidth="1.2" strokeLinecap="round" />
          </g>

          {/* ÖVERKROPP: STILLA BRÖSTKORG + MJUKT RÖRLIG MAGE */}
          <path
            d={`M 114 185
                L 116 166
                C 128 ${155 - chestLift}, 148 ${146 - chestLift}, 168 ${145 - chestLift}
                C 188 ${144 - bellyLift * 0.72}, 212 ${143 - bellyLift}, 234 ${152 - bellyLift * 0.42}
                C 245 ${157 - bellyLift * 0.18}, 254 164, 258 176
                L 252 193
                C 210 194, 152 193, 114 185 Z`}
            fill="url(#bgTorsoGlow)"
            stroke="rgba(186,230,253,0.26)"
            strokeWidth="1"
          />

          {/* Mjukt toppljus (3D rim highlight) längs bröst & mage */}
          <path
            d={`M 122 ${162 - chestLift}
                C 138 ${150 - chestLift}, 154 ${146 - chestLift}, 169 ${145 - chestLift}
                C 189 ${144 - bellyLift * 0.72}, 212 ${143 - bellyLift}, 233 ${152 - bellyLift * 0.42}`}
            fill="none"
            stroke={isInhale ? 'rgba(125,211,252,0.65)' : 'rgba(110,231,183,0.58)'}
            strokeWidth="1.7"
            strokeLinecap="round"
          />

          {/* ANATOMISK GENOMSKÄRNING: LUNGOR & RÖRLIG DIAFRAGMAKUPOL */}
          {showAnatomy && (
            <g opacity={stepId === 'hand_check' ? 0.55 : 0.92}>
              {/* Translucent lunga */}
              <path
                d={`M 136 ${168 - chestLift * 0.5}
                    C 142 ${154 - chestLift}, 162 ${149 - chestLift}, 178 ${152 - bellyLift * 0.25}
                    Q ${diaphX - 6} 168, 179 182
                    C 162 184, 144 182, 136 ${168 - chestLift * 0.5} Z`}
                fill="url(#bgLungFill)"
                stroke="rgba(125,211,252,0.32)"
                strokeWidth="1"
              />
              {/* Subtila revbensbågar */}
              <path d={`M 145 ${156 - chestLift} Q 152 167 148 180`} fill="none" stroke="rgba(226,232,240,0.16)" strokeWidth="1" />
              <path d={`M 157 ${152 - chestLift} Q 163 166 159 181`} fill="none" stroke="rgba(226,232,240,0.16)" strokeWidth="1" />
              <path d={`M 168 ${152 - chestLift} Q 173 166 170 181`} fill="none" stroke="rgba(226,232,240,0.16)" strokeWidth="1" />

              {/* Glödande diafragmakupol som rör sig nedåt vid inandning */}
              <path
                d={`M 180 ${151 - bellyLift * 0.25} Q ${diaphX} 168 181 184`}
                fill="none"
                stroke="#34d399"
                strokeWidth="5"
                strokeLinecap="round"
                opacity={0.28 + b * 0.25}
                filter="url(#bgSoftBlur)"
              />
              <path
                d={`M 180 ${151 - bellyLift * 0.25} Q ${diaphX} 168 181 184`}
                fill="none"
                stroke="#6ee7b7"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </g>
          )}

          {/* FRÄMRE BEN (böjt knä, fot stadigt på mattan) */}
          <g>
            <path
              d="M 234 166
                 C 242 158, 250 156, 257 151
                 L 285 107
                 C 292 97, 307 98, 314 110
                 L 344 185
                 L 366 187
                 C 372 188, 373 194, 367 195
                 L 335 195
                 C 330 195, 326 192, 324 187
                 L 297 125
                 L 264 186
                 C 259 193, 248 194, 236 193 Z"
              fill="url(#bgBodyNear)"
              stroke="rgba(186,230,253,0.28)"
              strokeWidth="1"
            />
            {/* Toppljus längs lår, knä & smalben */}
            <path
              d="M 250 156 L 285 108 C 292 99, 304 99, 311 109 L 339 178"
              fill="none"
              stroke="rgba(186,230,253,0.48)"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </g>

          {/* FRÄMRE ARM & HAND: antingen vilande längs sidan eller mjukt på magen i Handkoll */}
          {showHands ? (
            <g>
              {/* Överarm vilande på mattan + underarm upp mot magen */}
              <path
                d={`M 134 174
                    C 146 185, 162 190, 174 186
                    L 196 ${152 - bellyLift * 0.92}
                    C 202 ${143 - bellyLift}, 214 ${141 - bellyLift}, 220 ${146 - bellyLift * 0.88}
                    C 223 ${149 - bellyLift * 0.85}, 218 ${155 - bellyLift * 0.82}, 209 ${155 - bellyLift * 0.85}
                    L 182 190
                    C 168 196, 144 193, 128 182 Z`}
                fill="url(#bgHandGrad)"
                stroke="rgba(186,230,253,0.42)"
                strokeWidth="1"
              />
              {/* Mjuk rörelsepil över maghanden */}
              <g transform={`translate(210, ${(123 - bellyLift).toFixed(2)})`}>
                <line x1="0" y1="-7" x2="0" y2="7" stroke="#34d399" strokeWidth="1.5" strokeLinecap="round" opacity="0.85" />
                <path d="M -3.5 -3.5 L 0 -7.5 L 3.5 -3.5" fill="none" stroke="#34d399" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M -3.5 3.5 L 0 7.5 L 3.5 3.5" fill="none" stroke="#34d399" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </g>
            </g>
          ) : (
            <path
              d="M 134 174 C 154 185, 184 187, 214 186 C 221 186, 224 192, 216 193 C 184 195, 152 194, 128 184 Z"
              fill="url(#bgHandGrad)"
              opacity="0.82"
              stroke="rgba(186,230,253,0.22)"
              strokeWidth="0.9"
            />
          )}

          {/* NÄSLUFTFLÖDE (tyst, mjukt genom näsan – stängd mun) */}
          {showAirflow && (
            <g opacity={airOpacity.toFixed(2)}>
              <path
                d="M 105 123 C 118 112, 122 96, 134 83"
                fill="none"
                stroke={isInhale ? '#7dd3fc' : '#6ee7b7'}
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeDasharray="6 6"
                strokeDashoffset={flowOffset.toFixed(1)}
              />
              <path
                d="M 103 119 C 110 106, 112 91, 120 77"
                fill="none"
                stroke={isInhale ? '#38bdf8' : '#34d399'}
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeDasharray="4 8"
                strokeDashoffset={(flowOffset * 1.15).toFixed(1)}
                opacity="0.75"
              />
              {/* Liten mjuk glödpunkt vid näsborren */}
              <circle cx="104" cy="124" r={3 + b * 2.5} fill={isInhale ? '#7dd3fc' : '#6ee7b7'} opacity="0.45" filter="url(#bgSoftBlur)" />
            </g>
          )}

          {/* FAS 1 (LANDNING): Diskreta ergonomiska markeringar */}
          {showPostureCues && (
            <g fontSize="9.5" fontWeight="700" fontFamily="ui-sans-serif, system-ui, sans-serif">
              {/* Nackstöd */}
              <path d="M 54 198 Q 82 204 110 198" fill="none" stroke="#38bdf8" strokeWidth="1.6" strokeLinecap="round" opacity="0.7" />
              <rect x="44" y="90" width="76" height="20" rx="10" fill="rgba(15,23,42,0.82)" stroke="rgba(56,189,248,0.4)" strokeWidth="1" />
              <text x="82" y="103" textAnchor="middle" fill="#bae6fd">{tr('Mjukt stöd', 'Neck support')}</text>
              <line x1="82" y1="110" x2="82" y2="124" stroke="rgba(56,189,248,0.45)" strokeWidth="1" strokeDasharray="2 2" />

              {/* Böjda knän */}
              <rect x="262" y="58" width="84" height="20" rx="10" fill="rgba(15,23,42,0.82)" stroke="rgba(52,211,153,0.4)" strokeWidth="1" />
              <text x="304" y="71" textAnchor="middle" fill="#a7f3d0">{tr('Böjda knän', 'Knees bent')}</text>
              <line x1="300" y1="78" x2="298" y2="95" stroke="rgba(52,211,153,0.45)" strokeWidth="1" strokeDasharray="2 2" />
            </g>
          )}

          {/* FAS 2 (HANDKOLL): Stilla bröst vs. mjuk magrörelse */}
          {showHands && (
            <g fontSize="9.5" fontWeight="700" fontFamily="ui-sans-serif, system-ui, sans-serif">
              {/* Stilla bröstkorg */}
              <rect x="108" y="84" width="74" height="21" rx="10.5" fill="rgba(15,23,42,0.86)" stroke="rgba(148,163,184,0.4)" strokeWidth="1" />
              <circle cx="120" cy="94.5" r="3" fill="#94a3b8" />
              <text x="150" y="97.5" textAnchor="middle" fill="#e2e8f0">{tr('Stilla', 'Quiet')}</text>
              <line x1="150" y1="105" x2="152" y2="136" stroke="rgba(148,163,184,0.4)" strokeWidth="1" strokeDasharray="2 2" />

              {/* Mjuk magrörelse */}
              <rect x="190" y="66" width="96" height="21" rx="10.5" fill="rgba(6,78,59,0.72)" stroke="rgba(52,211,153,0.55)" strokeWidth="1" />
              <circle cx="202" cy="76.5" r="3" fill="#34d399" />
              <text x="242" y="79.5" textAnchor="middle" fill="#a7f3d0">{tr('Mjuk rörelse', 'Soft rise')}</text>
              <line x1="218" y1="87" x2="212" y2={112 - bellyLift} stroke="rgba(52,211,153,0.5)" strokeWidth="1" strokeDasharray="2 2" />
            </g>
          )}

          {/* FAS 3 (LÄTT VOLYM ~70 %): Visuell volymmätare som hindrar överandning */}
          {showVolumeGauge && (
            <g fontFamily="ui-sans-serif, system-ui, sans-serif">
              {/* Bakgrundskapsel */}
              <rect x="372" y="40" width="22" height="124" rx="11" fill="rgba(15,23,42,0.86)" stroke="rgba(255,255,255,0.16)" strokeWidth="1" />
              {/* Överandningszon (topp 30 %) */}
              <rect x="374" y="42" width="18" height="36" rx="9" fill="rgba(245,158,11,0.18)" />
              <line x1="368" y1="78" x2="398" y2="78" stroke="#34d399" strokeWidth="1.5" strokeDasharray="3 2" />
              {/* Dynamisk fyllnad som stannar vid ~70 % */}
              <rect
                x="375"
                y={(162 - (volFillPct / 100) * 120).toFixed(1)}
                width="16"
                height={((volFillPct / 100) * 120).toFixed(1)}
                rx="8"
                fill="url(#bgGaugeFill)"
                opacity="0.9"
              />
              <text x="364" y="54" textAnchor="end" fontSize="8.5" fontWeight="700" fill="#fcd34d">{tr('För djupt', 'Too deep')}</text>
              <text x="364" y="81" textAnchor="end" fontSize="9.5" fontWeight="800" fill="#6ee7b7">~70%</text>
              <text x="383" y="177" textAnchor="middle" fontSize="8" fontWeight="700" fill="rgba(255,255,255,0.5)">{tr('VOLYM', 'VOL')}</text>

              {/* Tyst näsandning-etikett */}
              <rect x="134" y="56" width="96" height="20" rx="10" fill="rgba(15,23,42,0.84)" stroke="rgba(56,189,248,0.45)" strokeWidth="1" />
              <text x="182" y="69" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#bae6fd">{tr('Tyst näsflöde', 'Silent nasal')}</text>
            </g>
          )}

          {/* FAS 4–6 (10 -> 8 -> 6/MIN): Tydlig diafragmaetikett */}
          {isPaced && (
            <g fontSize="9" fontWeight="700" fontFamily="ui-sans-serif, system-ui, sans-serif" opacity="0.9">
              <rect x="116" y="42" width="160" height="21" rx="10.5" fill="rgba(15,23,42,0.82)" stroke={isInhale ? 'rgba(56,189,248,0.45)' : 'rgba(52,211,153,0.45)'} strokeWidth="1" />
              <circle cx="128" cy="52.5" r="3" fill={isInhale ? '#38bdf8' : '#34d399'} />
              <text x="200" y="55.5" textAnchor="middle" fill={isInhale ? '#bae6fd' : '#a7f3d0'}>
                {isInhale ? tr('Diafragma ner · mage upp', 'Diaphragm down · belly up') : tr('Passiv utandning', 'Passive release')}
              </text>
            </g>
          )}
        </svg>
      </div>
    );
  }


  // ---------- TRENDGRAF FÖR KOHERENS & PULSSVÄNGNING ÖVER TID ----------
  function TrendChartSvg({ series = [], color = '#34d399', unit = '%', emptyText }) {
    if (!series || series.length < 2) {
      return (
        <div className="h-24 rounded-2xl bg-white/[0.03] border border-white/10 flex items-center justify-center text-center px-4 text-[11px] text-white/45">
          {emptyText || tr('Logga minst 2 andningspass med pulsmätare för att se din utvecklingskurva.', 'Log at least 2 sessions with an HR monitor to see your trend curve.')}
        </div>
      );
    }
    const vals = series.map(s => s.value);
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const padSpan = Math.max(4, (maxV - minV) * 0.25);
    const lo = Math.max(0, minV - padSpan * 0.5);
    const hi = maxV + padSpan * 0.5;
    const span = Math.max(1, hi - lo);
    const w = 280;
    const h = 84;
    const padX = 8;
    const padY = 10;

    const coords = series.map((pt, i) => {
      const x = padX + (i / (series.length - 1)) * (w - padX * 2);
      const y = padY + (1 - (pt.value - lo) / span) * (h - padY * 2);
      return { x, y, val: pt.value, date: pt.date };
    });
    const linePts = coords.map(c => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
    const areaPts = `${padX},${h - padY} ${linePts} ${(w - padX).toFixed(1)},${h - padY}`;
    const first = series[0];
    const last = series[series.length - 1];
    const diff = Math.round((last.value - first.value) * 10) / 10;

    return (
      <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-3 space-y-1.5">
        <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
          <span className="text-white/45">{fmtDate(first.date)} → {fmtDate(last.date)}</span>
          <span className={diff >= 0 ? 'text-emerald-300 font-bold' : 'text-amber-300 font-bold'}>
            {last.value}{unit} ({diff >= 0 ? '+' : ''}{diff}{unit})
          </span>
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="w-full h-20 overflow-visible">
          <polygon points={areaPts} fill={color} opacity="0.12" />
          <polyline fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" points={linePts} />
          {coords.map((c, idx) => (
            <circle key={idx} cx={c.x} cy={c.y} r={idx === coords.length - 1 ? 3.5 : 2} fill={color} />
          ))}
        </svg>
      </div>
    );
  }


  // ---------- HRV & ANDNING: TRENDGRAF & DATAÖVERSIKT ----------
  function HrvTrendChartSvg({ series = [], color = '#88BC9E', unit = 'ms', band = null, allowNegative = false }) {
    if (!series || series.length < 2) return null;
    const W = 320;
    const H = 104;
    const padL = 32;
    const padR = 10;
    const padT = 12;
    const padB = 22;
    const hasRolling = series.some(p => typeof p.rolling7d === 'number');
    const hasBand = !!(band && typeof band.low === 'number' && typeof band.high === 'number');
    const vals = series.map(p => p.value);
    series.forEach(p => { if (typeof p.rolling7d === 'number') vals.push(p.rolling7d); });
    if (hasBand) { vals.push(band.low, band.high); }
    if (allowNegative) vals.push(0);
    const rawMin = Math.min(...vals);
    const rawMax = Math.max(...vals);
    const span = Math.max(rawMax - rawMin, unit === '%' ? 10 : 6);
    const yMin = allowNegative ? rawMin - span * 0.16 : Math.max(0, rawMin - span * 0.16);
    const yMax = rawMax + span * 0.16;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const yOf = (v) => padT + (1 - (v - yMin) / Math.max(0.001, yMax - yMin)) * plotH;
    const pts = series.map((p, idx) => {
      const x = padL + (series.length === 1 ? plotW / 2 : (idx / (series.length - 1)) * plotW);
      return { x, y: yOf(p.value), value: p.value, date: p.date, r: typeof p.rolling7d === 'number' ? yOf(p.rolling7d) : null };
    });
    const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const areaD = `${lineD} L${pts[pts.length - 1].x.toFixed(1)},${(padT + plotH).toFixed(1)} L${pts[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} Z`;
    const rollPts = pts.filter(p => p.r != null);
    const rollD = rollPts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.r.toFixed(1)}`).join(' ');
    const gradId = `hrvGrad_${color.replace(/[^a-zA-Z0-9]/g, '')}`;
    const fmtShort = (iso) => {
      try {
        const d = new Date(iso);
        return d.toLocaleDateString(I18N && I18N.getLang() === 'en' ? 'en-US' : 'sv-SE', { day: 'numeric', month: 'short' });
      } catch (e) { return ''; }
    };
    const lastPt = pts[pts.length - 1];
    const bandTop = hasBand ? Math.max(padT, yOf(band.high)) : 0;
    const bandBot = hasBand ? Math.min(padT + plotH, yOf(band.low)) : 0;
    return (
      <div>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-28 overflow-visible" aria-hidden="true">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.28" />
              <stop offset="100%" stopColor={color} stopOpacity="0.01" />
            </linearGradient>
          </defs>
          {[0, 0.5, 1].map((f, idx) => {
            const gy = padT + f * plotH;
            const gv = yMax - f * (yMax - yMin);
            return (
              <g key={idx}>
                <line x1={padL} y1={gy} x2={W - padR} y2={gy} stroke="rgba(255,248,238,0.08)" strokeDasharray="2 3" strokeWidth="1" />
                <text x={padL - 5} y={gy + 3} textAnchor="end" fontSize="9" fill="#837F77" fontFamily="monospace">
                  {Math.round(gv)}
                </text>
              </g>
            );
          })}
          {hasBand && bandBot > bandTop && (
            <g>
              <rect x={padL} y={bandTop} width={plotW} height={bandBot - bandTop} fill={color} fillOpacity="0.10" />
              {typeof band.mean === 'number' && (
                <line x1={padL} y1={yOf(band.mean)} x2={W - padR} y2={yOf(band.mean)} stroke={color} strokeOpacity="0.45" strokeDasharray="4 3" strokeWidth="1" />
              )}
            </g>
          )}
          {allowNegative && yMin < 0 && yMax > 0 && (
            <line x1={padL} y1={yOf(0)} x2={W - padR} y2={yOf(0)} stroke="rgba(255,248,238,0.3)" strokeWidth="1" />
          )}
          {!hasRolling && <path d={areaD} fill={`url(#${gradId})`} />}
          <path d={lineD} fill="none" stroke={color} strokeOpacity={hasRolling ? 0.4 : 1} strokeWidth={hasRolling ? 1.4 : 2.2} strokeLinecap="round" strokeLinejoin="round" />
          {pts.map((p, idx) => (
            <circle
              key={idx}
              cx={p.x}
              cy={p.y}
              r={hasRolling ? 2 : (idx === pts.length - 1 ? 3.8 : 2.3)}
              fill={!hasRolling && idx === pts.length - 1 ? color : '#1C1D20'}
              stroke={color}
              strokeOpacity={hasRolling ? 0.55 : 1}
              strokeWidth={hasRolling ? 1.2 : (idx === pts.length - 1 ? 2 : 1.5)}
            />
          ))}
          {hasRolling && rollPts.length > 0 && (
            <g>
              {rollPts.length > 1 && <path d={rollD} fill="none" stroke={color} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />}
              <circle cx={rollPts[rollPts.length - 1].x} cy={rollPts[rollPts.length - 1].r} r="7" fill={color} fillOpacity="0.18" />
              <circle cx={rollPts[rollPts.length - 1].x} cy={rollPts[rollPts.length - 1].r} r="3.8" fill={color} stroke="#1C1D20" strokeWidth="1" />
            </g>
          )}
          {!hasRolling && <circle cx={lastPt.x} cy={lastPt.y} r="7" fill={color} fillOpacity="0.18" />}
          <text x={padL} y={H - 4} textAnchor="start" fontSize="9" fill="#837F77">
            {fmtShort(series[0].date)}
          </text>
          <text x={W - padR} y={H - 4} textAnchor="end" fontSize="9" fill="#A6A198">
            {fmtShort(series[series.length - 1].date)}
          </text>
        </svg>
        {(hasRolling || hasBand) && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1 text-[10px] text-[#837F77]">
            {hasRolling && <span className="inline-flex items-center gap-1"><span className="inline-block w-3 h-[3px] rounded" style={{ background: color }} />{tr('7 d snitt', '7-day avg')}</span>}
            {hasRolling && <span className="inline-flex items-center gap-1"><span className="inline-block w-2 h-2 rounded-full border" style={{ borderColor: color, opacity: 0.6 }} />{tr('Enskilda pass', 'Sessions')}</span>}
            {hasBand && <span className="inline-flex items-center gap-1"><span className="inline-block w-3 h-2 rounded-sm" style={{ background: color, opacity: 0.2 }} />{tr('Din normalzon', 'Your normal zone')}</span>}
          </div>
        )}
      </div>
    );
  }

  // ---------- PULSGRAF FÖR HELA ANDNINGSPASSET / BASLINJEN ----------
  let sessionChartUidCounter = 0;

  function SessionHrChartSvg({ values = [], durationSec = null, minHr = null, maxHr = null, meanHr = null, color = '#88BC9E', title = null, height = 84 }) {
    const uidRef = useRef(null);
    if (!uidRef.current) uidRef.current = `schart-${++sessionChartUidCounter}`;
    const uid = uidRef.current;

    const hasCurve = Array.isArray(values) && values.length >= 4;
    const effMin = minHr != null ? Math.round(minHr) : (hasCurve ? Math.round(Math.min(...values)) : null);
    const effMax = maxHr != null ? Math.round(maxHr) : (hasCurve ? Math.round(Math.max(...values)) : null);
    const effMean = meanHr != null ? Math.round(meanHr) : (hasCurve ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null);

    if (!hasCurve && effMin == null && effMax == null && effMean == null) return null;

    let chartSvg = null;
    if (hasCurve) {
      const smoothed = smoothCurveValues(values, 1);
      const rawLo = Math.min(...smoothed);
      const rawHi = Math.max(...smoothed);
      const span = Math.max(4, rawHi - rawLo);
      const yMin = Math.max(30, rawLo - span * 0.14);
      const yMax = rawHi + span * 0.14;
      const W = 300;
      const H = height;
      const padL = 4;
      const padR = 28;
      const padT = 6;
      const padB = durationSec ? 16 : 6;
      const plotW = W - padL - padR;
      const plotH = H - padT - padB;

      const pts = smoothed.map((v, i) => {
        const x = padL + (i / (smoothed.length - 1)) * plotW;
        const y = padT + (1 - (v - yMin) / Math.max(1, yMax - yMin)) * plotH;
        return { x, y };
      });
      const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
      const areaD = `${lineD} L${pts[pts.length - 1].x.toFixed(1)},${(padT + plotH).toFixed(1)} L${pts[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} Z`;

      chartSvg = (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full block overflow-visible" style={{ height }} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-fill`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.28" />
              <stop offset="100%" stopColor={color} stopOpacity="0.01" />
            </linearGradient>
          </defs>
          {[0, 0.5, 1].map((f, idx) => {
            const gy = padT + f * plotH;
            const gv = Math.round(yMax - f * (yMax - yMin));
            return (
              <g key={idx}>
                <line x1={padL} y1={gy} x2={padL + plotW} y2={gy} stroke="rgba(255,248,238,0.08)" strokeDasharray="2 3" strokeWidth="1" />
                <text x={W - 2} y={gy + 3} textAnchor="end" fontSize="8.5" fill="#8E8A82" fontFamily="monospace">
                  {gv}
                </text>
              </g>
            );
          })}
          <path d={areaD} fill={`url(#${uid}-fill)`} />
          <path d={lineD} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          {durationSec != null && durationSec > 0 && (
            <>
              <text x={padL} y={H - 2} textAnchor="start" fontSize="8.5" fill="#837F77" fontFamily="monospace">0:00</text>
              <text x={padL + plotW / 2} y={H - 2} textAnchor="middle" fontSize="8.5" fill="#837F77" fontFamily="monospace">{fmt(Math.round(durationSec / 2))}</text>
              <text x={padL + plotW} y={H - 2} textAnchor="end" fontSize="8.5" fill="#A6A198" fontFamily="monospace">{fmt(Math.round(durationSec))}</text>
            </>
          )}
        </svg>
      );
    }

    return (
      <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] p-3 space-y-2 text-left">
        {title && (
          <div className="text-[10px] font-bold uppercase tracking-wider text-white/50">{title}</div>
        )}
        {chartSvg}
        <div className="grid grid-cols-3 gap-2 pt-0.5 text-center border-t border-white/[0.06]">
          <div className="pt-1.5">
            <div className="text-[15px] font-bold text-white tabular-nums leading-none">{effMin != null ? effMin : '–'}</div>
            <div className="text-[9px] uppercase tracking-wider text-white/40 mt-1">{tr('Min HR', 'Min HR')}</div>
          </div>
          <div className="pt-1.5">
            <div className="text-[15px] font-bold text-white tabular-nums leading-none">{effMean != null ? effMean : '–'}</div>
            <div className="text-[9px] uppercase tracking-wider text-white/40 mt-1">{tr('Snitt HR', 'Avg HR')}</div>
          </div>
          <div className="pt-1.5">
            <div className="text-[15px] font-bold text-white tabular-nums leading-none">{effMax != null ? effMax : '–'}</div>
            <div className="text-[9px] uppercase tracking-wider text-white/40 mt-1">{tr('Max HR', 'Max HR')}</div>
          </div>
        </div>
      </div>
    );
  }

  // ---------- DETALJVYSINNEHÅLL FÖR ETT ANDNINGSPASS (EFTER PASS + HISTORIKMODAL) ----------
  function BreathingSessionDetails({ session, prevSession = null, avgHrvScore = null, defaultExpanded = false }) {
    const [showAll, setShowAll] = useState(!!defaultExpanded);
    if (!session) return null;

    const hrvScore = (typeof session.hrvScore === 'number' && isFinite(session.hrvScore))
      ? Math.round(session.hrvScore)
      : (session.rmssdMs != null && DSP.computeHrvScore ? DSP.computeHrvScore(session.rmssdMs) : null);
    const peakHrvScore = (typeof session.peakHrvScore === 'number' && isFinite(session.peakHrvScore))
      ? Math.round(session.peakHrvScore)
      : (session.peakRmssdMs != null && DSP.computeHrvScore ? DSP.computeHrvScore(session.peakRmssdMs) : null);
    const baseHrvScore = (typeof session.baselineHrvScore === 'number' && isFinite(session.baselineHrvScore))
      ? Math.round(session.baselineHrvScore)
      : (session.baselineRmssdMs != null && DSP.computeHrvScore ? DSP.computeHrvScore(session.baselineRmssdMs) : null);

    const hasRR = hrvScore != null || session.rmssdMs != null || session.sdnnMs != null;
    const hasBaseline = session.baselineHr != null || session.baselineRmssdMs != null || baseHrvScore != null;
    const q = session.signalQuality;

    // Jämförelsetext mot förra passet (eller 7d-/historiskt snitt)
    let cmpText = null;
    if (hrvScore != null) {
      const prevScore = prevSession
        ? ((typeof prevSession.hrvScore === 'number' && isFinite(prevSession.hrvScore))
          ? Math.round(prevSession.hrvScore)
          : (prevSession.rmssdMs != null && DSP.computeHrvScore ? DSP.computeHrvScore(prevSession.rmssdMs) : null))
        : null;
      if (prevScore != null) {
        const diff = hrvScore - prevScore;
        if (Math.abs(diff) <= 1) cmpText = tr('Samma HRV-nivå som ditt förra pass.', 'Same HRV level as your last session.');
        else if (diff > 0) cmpText = tr(`↑ +${diff} högre HRV-index än ditt förra pass (${prevScore}).`, `↑ +${diff} higher HRV Index than your last session (${prevScore}).`);
        else cmpText = tr(`↓ ${diff} lägre HRV-index än ditt förra pass (${prevScore}).`, `↓ ${diff} lower HRV Index than your last session (${prevScore}).`);
      } else if (avgHrvScore != null) {
        const diff = hrvScore - Math.round(avgHrvScore);
        if (Math.abs(diff) <= 1) cmpText = tr('I linje med ditt genomsnitt.', 'In line with your average.');
        else if (diff > 0) cmpText = tr(`↑ +${diff} över ditt genomsnitt (${Math.round(avgHrvScore)}).`, `↑ +${diff} above your average (${Math.round(avgHrvScore)}).`);
        else cmpText = tr(`↓ ${diff} under ditt genomsnitt (${Math.round(avgHrvScore)}).`, `↓ ${diff} below your average (${Math.round(avgHrvScore)}).`);
      }
    }

    const qualityMeta = q ? (
      q.rating === 'good'
        ? { label: tr('Bra', 'Good'), cls: 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200', dot: 'bg-emerald-400' }
        : q.rating === 'fair'
          ? { label: tr('Måttlig', 'Fair'), cls: 'bg-amber-500/15 border-amber-400/30 text-amber-200', dot: 'bg-amber-400' }
          : { label: tr('Osäker', 'Poor'), cls: 'bg-rose-500/15 border-rose-400/30 text-rose-200', dot: 'bg-rose-400' }
    ) : null;

    const hrDeltaLabel = session.hrDelta != null
      ? (session.hrDeltaSource === 'baseline' ? tr('vs vila', 'vs rest') : tr('start → slut', 'start → end'))
      : null;

    const hasFreq = session.totalPowerMs2 != null || session.lfPowerMs2 != null || session.hfPowerMs2 != null;
    const hasExtraData = hasRR || hasFreq || session.plv != null || session.peakFreqBpm != null || session.avgCoherencePct != null;

    const barMax = Math.max(100, hrvScore || 0, baseHrvScore || 0);

    return (
      <div className="space-y-3 text-left">
        {/* 1. Huvudsiffror */}
        {hasRR ? (
          <div className="rounded-[22px] bg-white/[0.04] border border-white/10 p-4 space-y-2.5">
            <div className="grid grid-cols-3 gap-2 items-end">
              <div className="text-center">
                <div className="text-3xl font-extrabold text-[#B8DFC8] tabular-nums leading-none">
                  {hrvScore != null ? hrvScore : '–'}
                </div>
                <div className="text-[9.5px] font-bold uppercase tracking-wider text-white/45 mt-1">{tr('Snitt HRV', 'Avg HRV')}</div>
                {session.rmssdMs != null && (
                  <div className="text-[10px] font-mono text-white/55 tabular-nums mt-0.5">{Math.round(session.rmssdMs * 10) / 10} ms</div>
                )}
              </div>
              <div className="text-center border-x border-white/[0.07] px-1">
                <div className="text-3xl font-extrabold text-white tabular-nums leading-none">
                  {peakHrvScore != null ? peakHrvScore : '–'}
                </div>
                <div className="text-[9.5px] font-bold uppercase tracking-wider text-white/45 mt-1">{tr('Topp HRV', 'Peak HRV')}</div>
                {session.peakRmssdMs != null && (
                  <div className="text-[10px] font-mono text-white/55 tabular-nums mt-0.5">{Math.round(session.peakRmssdMs)} ms</div>
                )}
              </div>
              <div className="text-center">
                <div className="text-2xl font-extrabold text-[#F4D6B0] tabular-nums leading-none">
                  {session.avgCoherencePct != null ? `${session.avgCoherencePct}%` : '–'}
                </div>
                <div className="text-[9.5px] font-bold uppercase tracking-wider text-white/45 mt-1">{tr('Koherens', 'Coherence')}</div>
                {session.rsaAmp != null && (
                  <div className="text-[10px] font-mono text-white/55 tabular-nums mt-0.5">Δ {session.rsaAmp} bpm</div>
                )}
              </div>
            </div>
            {cmpText && (
              <div className="text-[11px] text-white/65 text-center pt-2 border-t border-white/[0.06] leading-snug">
                {cmpText}
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-2.5 text-center">
              <div className="text-[9px] uppercase font-bold text-white/40">{tr('Tempo', 'Pace')}</div>
              <div className="text-sm font-bold text-white mt-0.5 tabular-nums">{formatBpmNum(session.bpm)}/min</div>
            </div>
            <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-2.5 text-center">
              <div className="text-[9px] uppercase font-bold text-white/40">{tr('Snittpuls', 'Avg HR')}</div>
              <div className="text-sm font-bold text-white mt-0.5 tabular-nums">
                {session.meanHr != null ? `${session.meanHr} bpm` : '–'}
              </div>
              {session.hrDelta != null && (
                <div className={`text-[10px] font-bold ${session.hrDelta <= 0 ? 'text-emerald-300' : 'text-amber-300'}`}>
                  {session.hrDelta > 0 ? '+' : ''}{session.hrDelta} {hrDeltaLabel}
                </div>
              )}
            </div>
            <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-2.5 text-center">
              <div className="text-[9px] uppercase font-bold text-white/40">{tr('Koherens', 'Coherence')}</div>
              <div className="text-sm font-bold text-emerald-300 mt-0.5 tabular-nums">
                {session.avgCoherencePct != null ? `${session.avgCoherencePct}%` : '–'}
              </div>
              {session.rsaAmp != null && (
                <div className="text-[10px] text-white/45">Δ {session.rsaAmp} bpm</div>
              )}
            </div>
          </div>
        )}

        {/* 2. Före → Under passet (Baslinje-jämförelse) */}
        {hasBaseline && (
          <div className="rounded-2xl bg-sky-500/[0.08] border border-sky-400/20 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-sky-200">
                {tr('Före passet → Under passet', 'Pre-session → This session')}
              </div>
              {baseHrvScore != null && hrvScore != null && (
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                  hrvScore >= baseHrvScore ? 'bg-emerald-500/20 text-emerald-200' : 'bg-amber-500/20 text-amber-200'
                }`}>
                  {hrvScore >= baseHrvScore ? '+' : ''}{hrvScore - baseHrvScore} HRV
                </span>
              )}
            </div>

            {baseHrvScore != null && hrvScore != null && (
              <div className="space-y-2">
                <div className="space-y-1">
                  <div className="flex justify-between text-[10px] text-white/70 tabular-nums">
                    <span>{tr('Under andning', 'During breathing')}</span>
                    <span className="font-mono font-bold text-emerald-200">
                      {hrvScore}{session.rmssdMs != null ? ` (${Math.round(session.rmssdMs)} ms)` : ''}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-white/[0.08] overflow-hidden">
                    <div className="h-full rounded-full bg-[#88BC9E]" style={{ width: `${Math.max(4, Math.min(100, (hrvScore / barMax) * 100))}%` }} />
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[10px] text-white/55 tabular-nums">
                    <span>{tr('Före passet · 60 s vila', 'Pre-session · 60 s rest')}</span>
                    <span className="font-mono text-white/75">
                      {baseHrvScore}{session.baselineRmssdMs != null ? ` (${Math.round(session.baselineRmssdMs)} ms)` : ''}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
                    <div className="h-full rounded-full bg-sky-300/65" style={{ width: `${Math.max(4, Math.min(100, (baseHrvScore / barMax) * 100))}%` }} />
                  </div>
                </div>
              </div>
            )}

            {session.baselineHr != null && (
              <div className="flex items-center justify-between text-[11px] tabular-nums pt-1 border-t border-white/[0.06]">
                <span className="text-white/60">{tr('Puls (vila → pass)', 'HR (rest → session)')}</span>
                <span className="text-white/90 font-mono">
                  <b>{Math.round(session.baselineHr)}</b>
                  {session.meanHr != null && (
                    <>
                      {' → '}<b>{Math.round(session.meanHr)} bpm</b>{' '}
                      <span className={session.meanHr <= session.baselineHr ? 'text-emerald-300 font-bold' : 'text-amber-300 font-bold'}>
                        ({session.meanHr > session.baselineHr ? '+' : ''}{Math.round(session.meanHr - session.baselineHr)})
                      </span>
                    </>
                  )}
                </span>
              </div>
            )}
          </div>
        )}

        {/* 3. Pulsgraf(er) */}
        {(session.meanHr != null || (Array.isArray(session.hrCurve) && session.hrCurve.length >= 4)) && (
          <SessionHrChartSvg
            values={session.hrCurve || []}
            durationSec={session.durationSec}
            minHr={session.minHr}
            maxHr={session.maxHr}
            meanHr={session.meanHr}
            color="#88BC9E"
            title={tr('Pulskurva · Andningspass', 'Heart Rate Chart · Session')}
            height={88}
          />
        )}

        {Array.isArray(session.baselineHrCurve) && session.baselineHrCurve.length >= 4 && (
          <SessionHrChartSvg
            values={session.baselineHrCurve}
            durationSec={60}
            minHr={session.baselineMinHr}
            maxHr={session.baselineMaxHr}
            meanHr={session.baselineHr}
            color="#7EB7CE"
            title={tr('Vilobaslinje · 60 s före passet', 'Pre-session Baseline · 60 s')}
            height={64}
          />
        )}

        {/* 4. Signalkvalitet */}
        {q && qualityMeta && (
          <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] px-3.5 py-2.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <span className={`w-2 h-2 rounded-full ${qualityMeta.dot}`} />
                <span>{tr('Signalkvalitet:', 'Signal quality:')} {qualityMeta.label}</span>
              </div>
              <div className="text-[10.5px] text-white/55 mt-0.5 tabular-nums">
                {tr(
                  `${q.artifactCount} artefakter rensade (${q.artifactPct}% av ${q.beatCount} slag)`,
                  `${q.artifactCount} artifacts cleaned (${q.artifactPct}% of ${q.beatCount} beats)`
                )}
              </div>
              {(q.duplicateRrSuspected || q.dropoutSuspected) && (
                <div className="text-[10.5px] text-amber-300 mt-1 leading-snug">
                  {q.duplicateRrSuspected
                    ? tr('Varning: misstänkta dubblett-RR från sensorn.', 'Warning: suspected duplicate RR intervals from sensor.')
                    : tr('Varning: kortare signaltapp under mätningen.', 'Warning: signal dropouts detected during recording.')}
                </div>
              )}
            </div>
            <span className={`shrink-0 px-2.5 py-1 rounded-full border text-[10px] font-bold ${qualityMeta.cls}`}>
              {q.artifactPct}%
            </span>
          </div>
        )}

        {/* 5. Expanderbar "Visa all data" */}
        {hasExtraData && (
          <div className="rounded-2xl bg-white/[0.03] border border-white/[0.08] overflow-hidden">
            <button
              type="button"
              aria-expanded={showAll}
              onClick={() => setShowAll(v => !v)}
              className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-[#D6D2C9] hover:bg-white/[0.04] transition-colors"
            >
              <span>{showAll ? tr('Dölj detaljerad data', 'Hide detailed data') : tr('Visa all data (tids- & frekvensdomän)', 'View all data (time & frequency domain)')}</span>
              <span className="text-[#837F77]">{showAll ? '▴' : '▾'}</span>
            </button>
            {showAll && (
              <div className="px-3.5 pb-3.5 pt-1 space-y-3 border-t border-white/[0.06]">
                {hasRR && (
                  <div className="space-y-1.5">
                    <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#A2CEB4]">
                      {tr('Tidsdomän (RR-intervall)', 'Time domain (RR intervals)')}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <div className="rounded-xl bg-white/[0.04] p-2.5">
                        <div className="text-[14px] font-bold text-white font-mono tabular-nums">{session.rmssdMs != null ? `${session.rmssdMs} ms` : '–'}</div>
                        <div className="text-[9px] uppercase text-white/45 mt-0.5">RMSSD</div>
                      </div>
                      <div className="rounded-xl bg-white/[0.04] p-2.5">
                        <div className="text-[14px] font-bold text-white font-mono tabular-nums">{session.sdnnMs != null ? `${session.sdnnMs} ms` : '–'}</div>
                        <div className="text-[9px] uppercase text-white/45 mt-0.5">SDNN</div>
                      </div>
                      <div className="rounded-xl bg-white/[0.04] p-2.5">
                        <div className="text-[14px] font-bold text-white font-mono tabular-nums">{session.lnRmssd != null ? session.lnRmssd.toFixed(2) : '–'}</div>
                        <div className="text-[9px] uppercase text-white/45 mt-0.5">ln(RMSSD)</div>
                      </div>
                      <div className="rounded-xl bg-white/[0.04] p-2.5">
                        <div className="text-[14px] font-bold text-white font-mono tabular-nums">{session.pnn50Pct != null ? `${session.pnn50Pct}%` : '–'}</div>
                        <div className="text-[9px] uppercase text-white/45 mt-0.5">pNN50</div>
                      </div>
                      <div className="rounded-xl bg-white/[0.04] p-2.5">
                        <div className="text-[14px] font-bold text-white font-mono tabular-nums">{session.meanRrMs != null ? `${session.meanRrMs} ms` : '–'}</div>
                        <div className="text-[9px] uppercase text-white/45 mt-0.5">{tr('Snitt-RR', 'Mean RR')}</div>
                      </div>
                      <div className="rounded-xl bg-white/[0.04] p-2.5">
                        <div className="text-[14px] font-bold text-white font-mono tabular-nums">{session.peakRmssdMs != null ? `${session.peakRmssdMs} ms` : '–'}</div>
                        <div className="text-[9px] uppercase text-white/45 mt-0.5">{tr('Topp-RMSSD (20s)', 'Peak RMSSD (20s)')}</div>
                      </div>
                    </div>
                  </div>
                )}

                {hasFreq && (
                  <div className="space-y-1.5">
                    <div className="text-[9.5px] font-bold uppercase tracking-wider text-violet-300/90">
                      {tr('Frekvensdomän (ms²)', 'Frequency domain (ms²)')}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <div className="rounded-xl bg-white/[0.04] p-2.5">
                        <div className="text-[14px] font-bold text-white font-mono tabular-nums">{session.totalPowerMs2 != null ? `${Math.round(session.totalPowerMs2)} ms²` : '–'}</div>
                        <div className="text-[9px] uppercase text-white/45 mt-0.5">{tr('Total effekt (LF+HF)', 'Total power (LF+HF)')}</div>
                      </div>
                      <div className="rounded-xl bg-white/[0.04] p-2.5">
                        <div className="text-[14px] font-bold text-white font-mono tabular-nums">{session.lfHfRatio != null ? session.lfHfRatio.toFixed(2) : '–'}</div>
                        <div className="text-[9px] uppercase text-white/45 mt-0.5">{tr('LF/HF-kvot', 'LF/HF ratio')}</div>
                      </div>
                      <div className="rounded-xl bg-white/[0.04] p-2.5">
                        <div className="text-[14px] font-bold text-white font-mono tabular-nums">{session.lfPowerMs2 != null ? `${Math.round(session.lfPowerMs2)} ms²` : '–'}</div>
                        <div className="text-[9px] uppercase text-white/45 mt-0.5">{tr('LF-effekt (resonans)', 'LF power (resonance)')}</div>
                      </div>
                      <div className="rounded-xl bg-white/[0.04] p-2.5">
                        <div className="text-[14px] font-bold text-white font-mono tabular-nums">{session.hfPowerMs2 != null ? `${Math.round(session.hfPowerMs2)} ms²` : '–'}</div>
                        <div className="text-[9px] uppercase text-white/45 mt-0.5">{tr('HF-effekt', 'HF power')}</div>
                      </div>
                    </div>
                    <p className="text-[10px] text-white/45 leading-snug">
                      {tr(
                        'Vid långsam andning (~5–6/min) ligger andningsvågen i LF-bandet (0,04–0,15 Hz), så hög LF och LF/HF speglar stark resonans.',
                        'At slow breathing (~5–6/min), the breath wave sits in the LF band (0.04–0.15 Hz), so high LF and LF/HF reflect strong resonance.'
                      )}
                    </p>
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="text-[9.5px] font-bold uppercase tracking-wider text-sky-300/90">
                    {tr('Resonans & Andningstempo', 'Resonance & Pace')}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="rounded-xl bg-white/[0.04] p-2.5">
                      <div className="text-[13px] font-bold text-white font-mono tabular-nums">
                        {session.bpm != null ? `${formatBpmNum(session.bpm)} /min` : '–'}
                      </div>
                      <div className="text-[9px] uppercase text-white/45 mt-0.5">
                        {session.inhaleSec != null && session.exhaleSec != null
                          ? `${session.inhaleSec}s ${tr('in', 'in')} · ${session.exhaleSec}s ${tr('ut', 'out')}`
                          : tr('Tempo', 'Pace')}
                      </div>
                    </div>
                    <div className="rounded-xl bg-white/[0.04] p-2.5">
                      <div className="text-[13px] font-bold text-white tabular-nums">{postureLabel(session.posture || 'supine')}</div>
                      <div className="text-[9px] uppercase text-white/45 mt-0.5">{tr('Kroppsläge', 'Posture')}</div>
                    </div>
                    {session.peakFreqBpm != null && (
                      <div className="rounded-xl bg-white/[0.04] p-2.5">
                        <div className="text-[13px] font-bold text-white font-mono tabular-nums">{formatBpmNum(session.peakFreqBpm)} /min</div>
                        <div className="text-[9px] uppercase text-white/45 mt-0.5">{tr('Toppfrekvens', 'Peak freq')}</div>
                      </div>
                    )}
                    {session.plv != null && (
                      <div className="rounded-xl bg-white/[0.04] p-2.5">
                        <div className="text-[13px] font-bold text-white font-mono tabular-nums">{Math.round(session.plv * 100)}%</div>
                        <div className="text-[9px] uppercase text-white/45 mt-0.5">{tr('Faslåsning (PLV)', 'Phase lock (PLV)')}</div>
                      </div>
                    )}
                  </div>
                </div>

                <p className="text-[9.5px] text-white/40 leading-snug pt-1 border-t border-white/[0.06]">
                  {tr(
                    'HRV-index (0–100) = (ln(RMSSD) − 1,5) / 4,0 × 100. Endast informativa friskvårds- och avslappningsmått — ingen medicinsk mätning.',
                    'HRV Index (0–100) = (ln(RMSSD) − 1.5) / 4.0 × 100. Informational wellness & relaxation metrics only — not a medical measurement.'
                  )}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // ---------- MODAL FÖR KLICKBAR ANDNINGSHISTORIK ----------
  function BreathingSessionDetailModal({ session, prevSession = null, avgHrvScore = null, onClose }) {
    const dialogRef = useRef(null);
    useDialogA11y(!!session, onClose, dialogRef);
    if (!session) return null;

    const modeTitle = session.mode === 'recovery'
      ? tr('Nedvarvning efter träning', 'Post-workout cool-down')
      : session.mode === 'acute'
        ? tr('Lugn andning', 'Calm breathing')
        : session.mode === 'custom'
          ? tr('Eget tempo', 'Custom pace')
          : session.mode === 'training'
            ? tr('Nybörjar-ramp', 'Beginner ramp')
            : tr('Daglig resonansandning', 'Daily resonance breathing');

    return (
      <div
        className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-4"
        onClick={onClose}
      >
        <div
          ref={dialogRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label={modeTitle}
          className="nordic-card w-full max-w-md rounded-[26px] border border-white/15 p-4 sm:p-5 space-y-3.5 max-h-[88vh] overflow-y-auto shadow-2xl outline-none"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-[15px] font-bold text-[#F4F1EA] leading-snug truncate">{modeTitle}</h3>
              <div className="text-[11px] text-[#9A958C] mt-0.5 tabular-nums">
                {fmtDate(session.date)} · {fmt(session.durationSec)} · {postureLabel(session.posture || 'supine')}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={tr('Stäng', 'Close')}
              className="w-7 h-7 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-[#D6D2C9] text-xs font-bold flex items-center justify-center shrink-0"
            >✕</button>
          </div>

          <BreathingSessionDetails
            session={session}
            prevSession={prevSession}
            avgHrvScore={avgHrvScore}
            defaultExpanded={true}
          />

          <button
            type="button"
            onClick={onClose}
            className="pt-btn-soft w-full py-2.5 rounded-[15px] text-xs font-semibold"
          >
            {tr('Stäng', 'Close')}
          </button>
        </div>
      </div>
    );
  }

  function HrvTrendsSection({ bState }) {
    const [postureFilter, setPostureFilter] = useState('all');
    const [context, setContext] = useState('breathing'); // 'breathing' | 'baseline'
    const [showGuide, setShowGuide] = useState(false);

    const summary = useMemo(
      () => BP.summarizeProgress(bState, Date.now(), { posture: postureFilter }),
      [bState, postureFilter]
    );
    const rb = summary.rollingBaseline || { days7d: 0, days60d: 0, status: 'collecting', normalZone: null, minZoneDays: 4 };
    const rr = summary.rollingResponse || { days7d: 0, days60d: 0, normalZone: null };
    const rl = rr.lift || null;

    const hasBaselineData = (
      (summary.baselineHrvScoreSeries && summary.baselineHrvScoreSeries.length > 0) ||
      (summary.baselineHrSeries && summary.baselineHrSeries.length > 0)
    );
    const hasScore = (summary.hrvScoreSeries && summary.hrvScoreSeries.length > 0);
    const hasCoh = (summary.coherenceSeries && summary.coherenceSeries.length > 0);

    const [metric, setMetric] = useState(() => (hasScore ? 'hrvScore' : (hasCoh ? 'coherence' : 'hrvScore')));
    const [baseMetric, setBaseMetric] = useState('baseHrvScore');

    const BREATHING_METRICS = [
      {
        id: 'hrvScore',
        label: 'HRV',
        unit: '',
        color: '#88BC9E',
        series: summary.hrvScoreSeries || [],
        latest: summary.latestHrvScore,
        avg: summary.avgHrvScore,
        best: summary.bestHrvScore,
        delta: summary.hrvScoreTrendDelta,
        hintSv: 'Koppla ett bröstband med RR-intervall (t.ex. Polar H10) under andningspass för att se ditt HRV-index (0–100) över tid.',
        hintEn: 'Connect a chest strap with RR intervals (e.g. Polar H10) during breathing sessions to track your HRV Index (0–100) over time.'
      },
      {
        id: 'rmssd',
        label: 'RMSSD',
        unit: 'ms',
        color: '#A2CEB4',
        series: summary.rmssdSeries || [],
        latest: summary.latestRmssdMs,
        avg: summary.avgRmssdMs,
        best: summary.bestRmssdMs,
        delta: summary.rmssdTrendDelta,
        hintSv: 'Koppla ett bröstband med RR-intervall (t.ex. Polar H10) under andningspass för att se din RMSSD-trend över tid.',
        hintEn: 'Connect a chest strap with RR intervals (e.g. Polar H10) during breathing sessions to view your RMSSD trend over time.'
      },
      {
        id: 'sdnn',
        label: 'SDNN',
        unit: 'ms',
        color: '#7EB7CE',
        series: summary.sdnnSeries || [],
        latest: summary.latestSdnnMs,
        avg: summary.avgSdnnMs,
        best: summary.bestSdnnMs,
        delta: summary.sdnnTrendDelta,
        hintSv: 'SDNN mäter total pulsvariation i millisekunder och kräver RR-pulsmätare (bröstband).',
        hintEn: 'SDNN measures total HRV variation in milliseconds and requires an RR heart rate monitor (chest strap).'
      },
      {
        id: 'coherence',
        label: tr('Koherens', 'Coherence'),
        unit: '%',
        color: '#E4C08E',
        series: summary.coherenceSeries || [],
        latest: summary.latestCoherencePct,
        avg: summary.avgCoherencePct,
        best: summary.coherenceSeries && summary.coherenceSeries.length ? Math.round(Math.max(...summary.coherenceSeries.map(p => p.value))) : null,
        delta: summary.coherenceTrendDelta,
        hintSv: 'Kör ett resonanspass med pulsmätare för att se hur väl puls och andning synkar över tid.',
        hintEn: 'Complete a resonance session with a heart rate monitor to see heart-breath synchronization over time.'
      },
      {
        id: 'rsa',
        label: tr('Sväng', 'Swing'),
        unit: 'bpm',
        color: '#E3927E',
        series: summary.rsaSeries || [],
        latest: summary.latestRsaAmp,
        avg: summary.avgRsaAmp,
        best: summary.bestRsaAmp,
        delta: summary.rsaTrendDelta,
        hintSv: 'Pulssvängning (RSA) visar hur många slag/min pulsen mjukt stiger och sjunker med varje andetag.',
        hintEn: 'HR Swing (RSA) shows how many bpm your heart rate smoothly rises and falls with each breath.'
      }
    ];
    if (rl && rl.pairedSessions > 0) {
      BREATHING_METRICS.push({
        id: 'lift',
        label: tr('Lyft', 'Lift'),
        unit: 'p',
        color: '#A9DCD0',
        allowNegative: true,
        series: summary.liftHrvScoreSeries || [],
        latest: rl.latestScore,
        avg: rl.avg60dScore,
        best: summary.liftHrvScoreSeries && summary.liftHrvScoreSeries.length ? Math.max(...summary.liftHrvScoreSeries.map(p => p.value)) : null,
        delta: rl.trendDeltaScore,
        hintSv: 'Lyft = HRV under andning minus ditt basvärde före passet. Kräver bröstband och påslaget basvärde (60 s).',
        hintEn: 'Lift = HRV while breathing minus your pre-session baseline. Requires a chest strap and the 60 s baseline enabled.'
      });
    }
    const bandOf = (z) => (z ? { low: z.low, high: z.high, mean: z.mean } : null);
    const BANDS = {
      hrvScore: rr.normalZone ? bandOf(rr.normalZone.score) : null,
      rmssd: rr.normalZone ? bandOf(rr.normalZone.rmssdMs) : null,
      baseHrvScore: rb.normalZone ? bandOf(rb.normalZone.score) : null,
      baseRmssd: rb.normalZone ? bandOf(rb.normalZone.rmssdMs) : null
    };

    const BASELINE_METRICS = [
      {
        id: 'baseHrvScore',
        label: 'HRV',
        unit: '',
        color: '#7EB7CE',
        series: summary.baselineHrvScoreSeries || [],
        latest: summary.latestBaselineHrvScore,
        avg: summary.avgBaselineHrvScore,
        best: summary.bestBaselineHrvScore,
        delta: summary.baselineHrvScoreTrendDelta,
        hintSv: 'Behåll "Basvärde före passet (60 s)" påslagen med bröstband för att följa din vilo-HRV.',
        hintEn: 'Keep "Pre-session baseline (60 s)" enabled with a chest strap to track resting HRV.'
      },
      {
        id: 'baseRmssd',
        label: 'RMSSD',
        unit: 'ms',
        color: '#88BC9E',
        series: summary.baselineRmssdSeries || [],
        latest: summary.latestBaselineRmssdMs,
        avg: summary.avgBaselineRmssdMs,
        best: summary.bestBaselineRmssdMs,
        delta: summary.baselineRmssdTrendDelta,
        hintSv: 'Visar din vilo-RMSSD mätt under 60 s naturlig andning före passet.',
        hintEn: 'Shows resting RMSSD measured during 60 s natural breathing before the session.'
      },
      {
        id: 'baseSdnn',
        label: 'SDNN',
        unit: 'ms',
        color: '#A89EC4',
        series: summary.baselineSdnnSeries || [],
        latest: summary.latestBaselineSdnnMs,
        avg: summary.avgBaselineSdnnMs,
        best: summary.bestBaselineSdnnMs,
        delta: summary.baselineSdnnTrendDelta,
        hintSv: 'Visar din vilo-SDNN mätt under 60 s naturlig andning före passet.',
        hintEn: 'Shows resting SDNN measured during 60 s natural breathing before the session.'
      },
      {
        id: 'baseHr',
        label: tr('Vilopuls', 'Rest HR'),
        unit: 'bpm',
        color: '#E3927E',
        series: summary.baselineHrSeries || [],
        latest: summary.latestBaselineHr,
        avg: summary.avgBaselineHr,
        best: summary.baselineHrSeries && summary.baselineHrSeries.length ? Math.round(Math.min(...summary.baselineHrSeries.map(p => p.value))) : null,
        delta: summary.baselineHrTrendDelta,
        hintSv: 'Visar din vilopuls mätt under 60 s naturlig andning före passet.',
        hintEn: 'Shows resting heart rate measured during 60 s natural breathing before the session.'
      }
    ];

    const METRICS = (context === 'baseline' && hasBaselineData) ? BASELINE_METRICS : BREATHING_METRICS;
    const activeId = (context === 'baseline' && hasBaselineData) ? baseMetric : metric;
    const setActiveId = (context === 'baseline' && hasBaselineData) ? setBaseMetric : setMetric;
    const active = METRICS.find(m => m.id === activeId) || METRICS[0];

    const fmtVal = (v) => {
      if (v == null) return '–';
      if (active.id === 'rsa') return `Δ ${Number(v).toFixed(1)} bpm`;
      if (active.id === 'lift') {
        const r = Math.round(v);
        return `${r > 0 ? '+' : ''}${r} ${active.unit}`;
      }
      return active.unit ? `${Math.round(v)} ${active.unit}` : `${Math.round(v)}`;
    };
    const fmtDelta = (d) => {
      if (d == null) return null;
      const rounded = active.id === 'rsa' ? Number(d).toFixed(1) : Math.round(d);
      if (Math.abs(d) < (active.id === 'rsa' ? 0.3 : 1)) return { text: tr('→ Stabil', '→ Steady'), cls: 'bg-white/[0.07] text-[#C8C3B9]' };
      if (active.id === 'baseHr') {
        if (d < 0) return { text: `↘ ${rounded} bpm`, cls: 'bg-[#88BC9E]/15 text-[#B8DFC8]' };
        return { text: `↗ +${rounded} bpm`, cls: 'bg-[#E3927E]/15 text-[#F2B7A8]' };
      }
      if (d > 0) return { text: `↗ +${rounded}${active.unit ? ' ' + active.unit : ''}`, cls: 'bg-[#88BC9E]/15 text-[#B8DFC8]' };
      return { text: `↘ ${rounded}${active.unit ? ' ' + active.unit : ''}`, cls: 'bg-[#E3927E]/15 text-[#F2B7A8]' };
    };
    const deltaBadge = fmtDelta(active.delta);

    const postureCounts = {
      all: summary.allSessionsCount || 0,
      supine: (summary.byPosture && summary.byPosture.supine && summary.byPosture.supine.sessions) || 0,
      reclined: (summary.byPosture && summary.byPosture.reclined && summary.byPosture.reclined.sessions) || 0,
      seated: (summary.byPosture && summary.byPosture.seated && summary.byPosture.seated.sessions) || 0,
      standing: (summary.byPosture && summary.byPosture.standing && summary.byPosture.standing.sessions) || 0
    };
    const postureRows = ['supine', 'reclined', 'seated', 'standing']
      .map(key => ({ key, ...(summary.byPosture ? summary.byPosture[key] : { sessions: 0 }) }))
      .filter(row => row.sessions > 0 || row.rf);

    return (
      <section className="space-y-2">
        <div className="px-1 flex items-center justify-between gap-2">
          <h2 className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#9A958C]">
            {tr('HRV & trender', 'HRV & trends')}
          </h2>
          <div className="flex items-center gap-2">
            <span className="text-[10.5px] text-[#8E8A82] tabular-nums">
              {tr(`${summary.sessionsLast7d} pass · ${summary.minutesLast7d} min (7d)`, `${summary.sessionsLast7d} sess · ${summary.minutesLast7d} min (7d)`)}
            </span>
            <button
              type="button"
              onClick={() => setShowGuide(v => !v)}
              aria-label={tr('Förklaring av HRV-mått', 'HRV metrics guide')}
              className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center transition-colors ${
                showGuide ? 'bg-[#7EB7CE]/25 text-[#BCE0EE]' : 'bg-white/[0.08] text-[#A6A198] hover:bg-white/[0.14]'
              }`}
            >
              ?
            </button>
          </div>
        </div>

        <div className="nordic-card rounded-[22px] p-4 space-y-3.5">
          {showGuide && (
            <MetricsGuideBox hasRR={true} />
          )}

          {/* Kontextväljare: Under andning vs Vilobaslinje */}
          {hasBaselineData && (
            <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-black/25 border border-white/[0.06]">
              <button
                type="button"
                onClick={() => setContext('breathing')}
                className={`py-1.5 px-2 rounded-xl text-[11px] font-semibold transition-all ${
                  context === 'breathing' ? 'bg-[#88BC9E]/20 text-[#E8F5ED] shadow-sm' : 'text-[#8E8A82] hover:text-[#C8C3B9]'
                }`}
              >
                {tr('Under andning', 'While breathing')}
              </button>
              <button
                type="button"
                onClick={() => setContext('baseline')}
                className={`py-1.5 px-2 rounded-xl text-[11px] font-semibold transition-all ${
                  context === 'baseline' ? 'bg-sky-500/20 text-sky-100 shadow-sm' : 'text-[#8E8A82] hover:text-[#C8C3B9]'
                }`}
              >
                {tr('Före passet (Vila)', 'Pre-session (Rest)')}
              </button>
            </div>
          )}

          {/* Positionsfilter (äpplen mot äpplen vid POTS) */}
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide pb-0.5">
            {[
              { id: 'all', label: tr('Alla lägen', 'All postures') },
              { id: 'supine', label: tr('Liggande', 'Supine') },
              { id: 'reclined', label: tr('Halvliggande', 'Reclined') },
              { id: 'seated', label: tr('Sittande', 'Seated') },
              { id: 'standing', label: tr('Stående', 'Standing') }
            ].map(p => {
              const isActive = postureFilter === p.id;
              const cnt = postureCounts[p.id];
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPostureFilter(p.id)}
                  className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all tabular-nums ${
                    isActive
                      ? 'bg-[#E4C08E]/20 text-[#F4D6B0] ring-1 ring-[#E4C08E]/35'
                      : 'bg-white/[0.05] text-[#9A958C] hover:bg-white/[0.09]'
                  }`}
                >
                  {p.label}{cnt > 0 ? ` (${cnt})` : ''}
                </button>
              );
            })}
          </div>

          {/* Rullande översikt: vilo-HRV (7 d + normalzon) och andningssvar (lyft) */}
          {(rb.days60d > 0 || (rl && rl.pairedSessions > 0)) && (
            <div className="space-y-1.5">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => { if (rb.days60d > 0) { setContext('baseline'); setBaseMetric('baseHrvScore'); } }}
                  className={`text-left rounded-2xl p-2.5 border transition-colors ${
                    context === 'baseline' ? 'bg-sky-500/10 border-sky-400/25' : 'bg-white/[0.03] border-white/[0.06] hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="text-[10px] uppercase tracking-wider text-[#8E8A82]">{tr('Rullande vilo-HRV', 'Rolling rest HRV')}</div>
                  {rb.days7d > 0 ? (
                    <div className="text-lg font-bold tabular-nums leading-tight text-[#BCE0EE] mt-0.5">
                      {Math.round(rb.avg7dScore)}<span className="text-[11px] font-medium text-[#9A958C]"> · {Math.round(rb.avg7dRmssdMs)} ms</span>
                    </div>
                  ) : (
                    <div className="text-[11px] text-[#9A958C] mt-1">{tr('Inga vilomätningar senaste 7 d', 'No rest readings in the last 7 d')}</div>
                  )}
                  <div className="mt-1">
                    <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                      rb.status === 'normal' ? 'bg-[#88BC9E]/15 text-[#B8DFC8]'
                        : rb.status === 'above' ? 'bg-[#7EB7CE]/15 text-[#BCE0EE]'
                        : rb.status === 'below' ? 'bg-[#E3927E]/15 text-[#F2B7A8]'
                        : 'bg-white/[0.07] text-[#C8C3B9]'
                    }`}>
                      {rb.status === 'normal' ? tr('Inom din normalzon', 'Within your normal')
                        : rb.status === 'above' ? tr('Över din normalzon', 'Above your normal')
                        : rb.status === 'below' ? tr('Under din normalzon', 'Below your normal')
                        : tr(`Bygger bas ${rb.days60d}/${rb.minZoneDays} d`, `Building baseline ${rb.days60d}/${rb.minZoneDays} d`)}
                    </span>
                  </div>
                  {rb.normalZone && (
                    <div className="text-[10px] text-[#837F77] mt-1 tabular-nums">
                      {tr('Normal', 'Normal')} {Math.round(rb.normalZone.score.low)}–{Math.round(rb.normalZone.score.high)} · {Math.round(rb.normalZone.rmssdMs.low)}–{Math.round(rb.normalZone.rmssdMs.high)} ms
                      {rb.normalZone.confidence === 'building' ? ` · ${tr('preliminär', 'preliminary')}` : ''}
                    </div>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setContext('breathing');
                    setMetric(rl && rl.pairedSessions > 0 ? 'lift' : 'hrvScore');
                  }}
                  className={`text-left rounded-2xl p-2.5 border transition-colors ${
                    context === 'breathing' ? 'bg-[#88BC9E]/10 border-[#88BC9E]/25' : 'bg-white/[0.03] border-white/[0.06] hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="text-[10px] uppercase tracking-wider text-[#8E8A82]">{tr('Andningssvar (7 d)', 'Breathing response (7 d)')}</div>
                  {rl && rl.avg7dScore != null ? (
                    <div className="text-lg font-bold tabular-nums leading-tight text-[#A9DCD0] mt-0.5">
                      {rl.avg7dScore > 0 ? '+' : ''}{Math.round(rl.avg7dScore)} {tr('p', 'pts')}
                      <span className="text-[11px] font-medium text-[#9A958C]"> · {rl.avg7dRmssdMs > 0 ? '+' : ''}{Math.round(rl.avg7dRmssdMs)} ms</span>
                    </div>
                  ) : (
                    <div className="text-[11px] text-[#9A958C] mt-1">{tr('Inga par (bas + pass) senaste 7 d', 'No baseline+session pairs in the last 7 d')}</div>
                  )}
                  {rr.days7d > 0 && (
                    <div className="text-[10px] text-[#837F77] mt-1 tabular-nums">
                      {tr('HRV under andning', 'HRV while breathing')} {Math.round(rr.avg7dScore)} · {Math.round(rr.avg7dRmssdMs)} ms
                    </div>
                  )}
                  {rl && rl.trendDeltaScore != null && Math.abs(rl.trendDeltaScore) >= 1 && (
                    <div className="mt-1">
                      <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        rl.trendDeltaScore > 0 ? 'bg-[#88BC9E]/15 text-[#B8DFC8]' : 'bg-[#E3927E]/15 text-[#F2B7A8]'
                      }`}>
                        {rl.trendDeltaScore > 0 ? '↗ +' : '↘ '}{Math.round(rl.trendDeltaScore)} {tr('p mot tidigare', 'pts vs earlier')}
                      </span>
                    </div>
                  )}
                </button>
              </div>
              {rb.postureMixed && (
                <div className="text-[10.5px] text-[#B8A277] leading-snug px-1">
                  {tr('Flera kroppslägen blandas — välj ett läge ovan för en rättvis normalzon.', 'Several postures are mixed — pick one posture above for a fair normal zone.')}
                </div>
              )}
              {rb.excludedPoorCount > 0 && (
                <div className="text-[10.5px] text-[#837F77] leading-snug px-1">
                  {tr(`${rb.excludedPoorCount} pass med dålig signal räknas inte med.`, `${rb.excludedPoorCount} poor-signal session(s) are excluded.`)}
                </div>
              )}
            </div>
          )}

          <div className={`grid gap-1 p-1 rounded-2xl bg-black/20 border border-white/[0.05] ${METRICS.length === 6 ? 'grid-cols-3 sm:grid-cols-6' : (METRICS.length === 5 ? 'grid-cols-5' : 'grid-cols-4')}`}>
            {METRICS.map(m => {
              const sel = active.id === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setActiveId(m.id)}
                  className={`py-1.5 px-1 rounded-xl text-[10.5px] font-semibold transition-all truncate ${
                    sel ? 'bg-white/[0.11] text-[#F4F1EA] shadow-sm' : 'text-[#8E8A82] hover:text-[#C8C3B9]'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          {/* KPI-rad + Trendpill */}
          <div className="flex items-end justify-between gap-2">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#8E8A82]">
                {active.series.length > 0 ? tr('Senaste', 'Latest') : active.label}
              </div>
              <div className="text-2xl font-bold tabular-nums leading-tight mt-0.5" style={{ color: active.series.length > 0 ? active.color : '#837F77' }}>
                {fmtVal(active.latest)}
              </div>
              {active.series.length > 0 && (
                <div className="text-[11px] text-[#9A958C] mt-0.5 tabular-nums">
                  {tr('Snitt', 'Avg')} <span className="text-[#E8E4DC] font-semibold">{fmtVal(active.avg)}</span>
                  {active.best != null && (
                    <> · {active.id === 'baseHr' ? tr('Lägsta', 'Lowest') : tr('Bästa', 'Best')} <span className="text-[#E8E4DC] font-semibold">{fmtVal(active.best)}</span></>
                  )}
                </div>
              )}
            </div>
            {deltaBadge && (
              <span className={`px-2.5 py-1 rounded-full text-[11px] font-semibold tabular-nums shrink-0 ${deltaBadge.cls}`}>
                {deltaBadge.text}
              </span>
            )}
          </div>

          {/* Trendgraf eller tydligt tomt/1-punkts-läge */}
          {active.series.length >= 2 ? (
            <div className="pt-1">
              <HrvTrendChartSvg series={active.series} color={active.color} unit={active.unit} band={BANDS[active.id] || null} allowNegative={!!active.allowNegative} />
            </div>
          ) : (
            <div className="rounded-2xl bg-white/[0.03] border border-white/[0.05] px-3.5 py-3 text-[11.5px] text-[#9A958C] leading-relaxed">
              {active.series.length === 1
                ? tr(
                    '1 mätning loggad i detta läge — kör ett pass till för att se trendkurvan.',
                    '1 measurement logged in this posture — complete one more session to see the trend line.'
                  )
                : tr(active.hintSv, active.hintEn)}
            </div>
          )}

          {/* Jämförelse per kroppsläge */}
          {postureRows.length > 0 && (
            <div className="pt-2 border-t border-white/[0.06] space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8E8A82]">
                {tr('Per kroppsläge', 'By posture')}
              </div>
              <div className="space-y-1">
                {postureRows.map(row => (
                  <button
                    key={row.key}
                    type="button"
                    onClick={() => setPostureFilter(postureFilter === row.key ? 'all' : row.key)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left transition-colors ${
                      postureFilter === row.key ? 'bg-white/[0.09]' : 'bg-white/[0.03] hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="text-[11.5px] font-semibold text-[#E8E4DC]">{postureLabel(row.key)}</span>
                      <span className="text-[10.5px] text-[#837F77] ml-1.5 tabular-nums">
                        {row.sessions > 0 ? tr(`${row.sessions} pass`, `${row.sessions} sess`) : tr('Endast RF-test', 'RF test only')}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[10.5px] font-mono tabular-nums shrink-0">
                      {row.avgHrvScore != null && (
                        <span className="px-1.5 py-0.5 rounded bg-[#88BC9E]/15 text-[#B8DFC8] font-bold">HRV {row.avgHrvScore}</span>
                      )}
                      {row.avgRmssdMs != null && (
                        <span className="text-[#9A958C]">{row.avgRmssdMs} ms</span>
                      )}
                      {row.avgRmssdMs == null && row.avgCoherencePct != null && (
                        <span className="text-[#F4D6B0]">{row.avgCoherencePct}%</span>
                      )}
                      {row.avgMeanHr != null && (
                        <span className="text-[#9A958C]">{row.avgMeanHr} bpm</span>
                      )}
                      {row.rf && (
                        <span className="px-1.5 py-0.5 rounded bg-white/[0.07] text-[#C8C3B9]">{formatBpmNum(row.rf.bpm)}/m</span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    );
  }

  window.ChopUI = window.ChopUI || {};
  window.ChopUI._breathing = Object.assign(window.ChopUI._breathing || {}, {
    AudioModePicker,
    useBreathingNotifications,
    SparklineSvg,
    MetricsGuideBox,
    LiveWaveSvg,
    BreathOrb,
    SensorStatusPill,
    GentlePauseCard,
    BreathingGuideScene,
    TrendChartSvg,
    HrvTrendChartSvg,
    SessionHrChartSvg,
    BreathingSessionDetails,
    BreathingSessionDetailModal,
    HrvTrendsSection
  });
})();
