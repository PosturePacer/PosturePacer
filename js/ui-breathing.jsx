/*
 * Breathing & HRV hub view and home card.
 * Requires js/breathing-helpers.js, js/breathing-audio.js, js/ui-breathing-shared.jsx,
 * js/ui-breathing-pacer.jsx, and js/ui-breathing-lab.jsx before in index.html.
 */
(function () {
  const { useState, useEffect, useRef, useMemo, useCallback } = React;
  const DSP = window.BreathingDSP;
  const BP = window.BreathingProtocols;
  const {
    COLORS, BTN_PRIMARY, BTN_SECONDARY, BTN_GHOST,
    BackIcon, FlowHeader, Notice,
    fmt, fmtDate, tr, useHrMonitor, useHrStatus, HrConnect, HrHeaderButton, useDialogA11y, askConfirm
  } = window.ChopUI;
  const {
    POSTURE_OPTS, AUDIO_MODES, postureLabel, formatPaceShort, formatBpmNum,
    audioModeLabel, nextAudioMode, presetMinutesFor, defaultAcutePresetFor
  } = window.BreathingHelpers;
  const {
    AudioModePicker, MetricsGuideBox, HrvTrendsSection, BreathingSessionDetailModal,
    BreathingPacerView, BreathingMechanicsView,
    BreathingRfaView, BreathingCustomView, BreathingLabView
  } = window.ChopUI._breathing;

  function BreathingHubView({ initialAction = 'hub', volume = 0.8, breathingVolume = 1, onChangeBreathingVolume = null, masterVolume = 1.0, notificationsEnabled = true, vibrateAlerts = false, onClose }) {
    const hr = useHrStatus ? useHrStatus() : useHrMonitor();
    const [bState, setBState] = useState(() => BP.load());
    const [selectedSession, setSelectedSession] = useState(null);
    const [screen, setScreen] = useState(() => {
      if (initialAction === 'rfa' || initialAction === 'mechanics' || initialAction === 'custom') return initialAction;
      if (initialAction === 'daily' || initialAction === 'post_workout' || initialAction === 'standing_relief') return 'pacer';
      return 'hub';
    });
    const [rfaInitMode, setRfaInitMode] = useState(null);
    const [rfaInitPosture, setRfaInitPosture] = useState(null);
    const [infoPreset, setInfoPreset] = useState(null);
    const presetDialogRef = useRef(null);
    useDialogA11y(!!infoPreset, () => setInfoPreset(null), presetDialogRef);
    const [pacerConfig, setPacerConfig] = useState(() => {
      const st = BP.load();
      if (initialAction === 'post_workout') {
        const pr = BP.DOSAGE_PRESETS.find(d => d.id === 'post_workout');
        return { title: tr(pr.titleSv, pr.titleEn), subtitle: tr(pr.subtitleSv, pr.subtitleEn), mode: 'recovery', preset: pr, pace: BP.resolvePresetPace(pr, st), minutes: presetMinutesFor(pr, st), posture: pr.defaultPosture, autoStart: true, returnToHome: true };
      }
      if (initialAction === 'standing_relief') {
        const pr = defaultAcutePresetFor(st);
        return { title: tr(pr.titleSv, pr.titleEn), subtitle: tr(pr.subtitleSv, pr.subtitleEn), mode: 'acute', preset: pr, pace: BP.resolvePresetPace(pr, st), minutes: presetMinutesFor(pr, st), posture: pr.defaultPosture, autoStart: true, returnToHome: true };
      }
      return {
        title: tr('Daglig resonansandning', 'Daily resonance breathing'),
        subtitle: tr('Liggande eller halvsittande lugn näsandning i ditt sparade tempo.', 'Supine or reclined light nasal breathing at your active pace.'),
        mode: 'daily',
        preset: null,
        pace: st.activePace,
        minutes: 10,
        posture: (st.prefs && st.prefs.defaultPosture) || 'supine',
        returnToHome: initialAction === 'daily'
      };
    });

    const refresh = () => setBState(BP.load());

    const openPacerWithPreset = (preset) => {
      const latest = BP.load();
      setBState(latest);
      setPacerConfig({
        title: tr(preset.titleSv, preset.titleEn),
        subtitle: tr(preset.subtitleSv, preset.subtitleEn),
        mode: preset.category || 'acute',
        preset,
        pace: BP.resolvePresetPace(preset, latest),
        minutes: presetMinutesFor(preset, latest),
        posture: preset.defaultPosture || 'supine',
        autoStart: true
      });
      setScreen('pacer');
    };

    const openDailyPacer = () => {
      const latest = BP.load();
      setBState(latest);
      setPacerConfig({
        title: tr('Daglig resonansandning', 'Daily resonance breathing'),
        subtitle: latest.rfResult
          ? tr(`Ditt personliga resonanstempo (${formatBpmNum(latest.activePace.bpm)} /min).`, `Your personal resonance pace (${formatBpmNum(latest.activePace.bpm)} /min).`)
          : tr('6.0 /min standardtempo – kör resonanstestet för att hitta ditt eget.', '6.0 /min default pace — run the resonance test to personalize.'),
        mode: 'daily',
        preset: null,
        pace: latest.activePace,
        minutes: 10,
        posture: (latest.prefs && latest.prefs.defaultPosture) || 'supine'
      });
      setScreen('pacer');
    };

    const openCustomPacer = (paceObj, label) => {
      setPacerConfig({
        title: label || tr('Eget andningstempo', 'Custom breathing pace'),
        subtitle: tr('Anpassat andningspass med mjuka näsandetag.', 'Custom paced session with light nasal breathing.'),
        mode: 'custom',
        preset: null,
        pace: paceObj,
        minutes: 10,
        posture: (bState.prefs && bState.prefs.defaultPosture) || 'supine'
      });
      setScreen('pacer');
    };

    if (screen === 'pacer') {
      return (
        <BreathingPacerView
          title={pacerConfig.title}
          subtitle={pacerConfig.subtitle}
          mode={pacerConfig.mode}
          preset={pacerConfig.preset}
          initialPace={pacerConfig.pace}
          initialMinutes={pacerConfig.minutes}
          initialPosture={pacerConfig.posture}
          autoStart={!!pacerConfig.autoStart}
          prefs={bState.prefs}
          volume={volume}
          breathingVolume={breathingVolume}
          onChangeBreathingVolume={onChangeBreathingVolume}
          masterVolume={masterVolume}
          notificationsEnabled={notificationsEnabled}
          vibrateAlerts={vibrateAlerts}
          mechanicsDone={!!bState.mechanicsDoneAt}
          onOpenMechanics={() => setScreen('mechanics')}
          onUpdatePrefs={(part) => setBState(BP.updatePrefs(null, part))}
          onApplyActivePace={(p) => setBState(BP.setActivePace(null, p, { source: 'rf', label: formatPaceShort(p) }))}
          onEditPace={() => setScreen('custom')}
          onComplete={(sum) => setBState(BP.logSession(null, sum))}
          onBack={() => { refresh(); if (pacerConfig.returnToHome && onClose) onClose(); else setScreen('hub'); }}
        />
      );
    }

    if (screen === 'mechanics') {
      return (
        <BreathingMechanicsView
          prefs={bState.prefs}
          onUpdatePrefs={(part) => setBState(BP.updatePrefs(null, part))}
          volume={volume}
          breathingVolume={breathingVolume}
          onChangeBreathingVolume={onChangeBreathingVolume}
          masterVolume={masterVolume}
          notificationsEnabled={notificationsEnabled}
          vibrateAlerts={vibrateAlerts}
          lastGentlePauseSec={bState.lastGentlePauseSec}
          onDone={(gpSec) => setBState(BP.markMechanicsDone(null, gpSec))}
          onStartRfa={() => { setRfaInitMode('full'); setScreen('rfa'); }}
          onStartBeginnerRamp={() => {
            const pr = BP.DOSAGE_PRESETS.find(d => d.id === 'beginner_ramp');
            if (pr) openPacerWithPreset(pr);
          }}
          onBack={() => { refresh(); setScreen('hub'); }}
        />
      );
    }

    if (screen === 'rfa') {
      return (
        <BreathingRfaView
          state={bState}
          initialMode={rfaInitMode}
          initialPosture={rfaInitPosture}
          volume={volume}
          notificationsEnabled={notificationsEnabled}
          vibrateAlerts={vibrateAlerts}
          onSaveResult={(res) => setBState(BP.recordRfaResult(null, res, true))}
          onOpenMechanics={() => setScreen('mechanics')}
          onBack={() => { setRfaInitPosture(null); refresh(); setScreen('hub'); }}
        />
      );
    }

    if (screen === 'lab') {
      return (
        <BreathingLabView
          state={bState}
          volume={volume}
          notificationsEnabled={notificationsEnabled}
          vibrateAlerts={vibrateAlerts}
          onSaveRhythm={(res) => setBState(BP.recordRhythmLabResult(null, res, true))}
          onStartPostureCheck={(pos) => {
            setRfaInitMode('quick');
            setRfaInitPosture(pos);
            setScreen('rfa');
          }}
          onBack={() => { refresh(); setScreen('hub'); }}
        />
      );
    }

    if (screen === 'custom') {
      return (
        <BreathingCustomView
          state={bState}
          onSetActive={(p) => setBState(BP.setActivePace(null, p, { source: 'custom', label: formatPaceShort(p) }))}
          onSavePreset={(name, p) => setBState(BP.saveCustomPreset(null, name, p))}
          onDeletePreset={(id) => setBState(BP.deleteCustomPreset(null, id))}
          onStartPace={openCustomPacer}
          onBack={() => { refresh(); setScreen('hub'); }}
        />
      );
    }

    // HUB-VY
    const rf = bState.rfResult;
    const toneDot = {
      sky: 'bg-[#7EB7CE]',
      teal: 'bg-[#88BC9E]',
      violet: 'bg-[#A89EC4]',
      emerald: 'bg-[#88BC9E]',
      amber: 'bg-[#E2AE72]'
    };

    return (
      <div className="h-full flex flex-col p-4 sm:p-6 overflow-hidden text-left w-full mx-auto">
        <header className="flex items-center justify-between gap-2 mb-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button type="button" aria-label={tr('Till startsidan', 'Back to home')} onClick={onClose} className="p-2 -ml-2 rounded-full text-[#C8C3B9] hover:text-[#F4F1EA] hover:bg-white/[0.08] transition-colors">
              <BackIcon />
            </button>
            <h1 className="text-base sm:text-lg font-bold text-[#F4F1EA] truncate">{tr('Andning & HRV', 'Breathing & HRV')}</h1>
          </div>
          <HrHeaderButton compact />
        </header>

        <div className="flex-1 overflow-y-auto scrollbar-hide space-y-4 pb-6">
          {/* 1. Personligt resonanstempo / daglig träning */}
          <section className="nordic-hero pt-hero-rest rounded-[24px] p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#A2CEB4]">
                  {rf ? tr('Ditt personliga tempo', 'Your personal pace') : tr('Hitta ditt idealiska tempo', 'Find your ideal pace')}
                </div>
                <div className="text-3xl font-extrabold text-[#F4F1EA] tabular-nums mt-1 leading-none">
                  {formatBpmNum(bState.activePace.bpm)} <span className="text-sm font-normal text-[#9A958C]">{tr('andetag/min', 'breaths/min')}</span>
                </div>
                <div className="text-xs text-[#9A958C] mt-1 tabular-nums">
                  {`${bState.activePace.inhaleSec}s ${tr('in', 'in')} · ${bState.activePace.exhaleSec}s ${tr('ut', 'out')}`}
                  {rf && ` · ${postureLabel(rf.posture)}`}
                </div>
              </div>
              <div className="flex flex-col items-end gap-1 shrink-0">
                {rf && (
                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                    rf.sensorTier === 'rr' ? 'bg-[#88BC9E]/15 text-[#B8DFC8]' : 'bg-white/[0.07] text-[#C8C3B9]'
                  }`}>
                    {rf.sensorTier === 'rr' ? 'HRV RR' : rf.sensorTier === 'bpm' ? tr('Pulsvåg', 'HR-Wave') : tr('Komfort', 'Comfort')}
                  </span>
                )}
                {hr.status === 'connected' && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.06] text-[9.5px] font-medium text-[#C8C3B9]">
                    <span className={`w-1.5 h-1.5 rounded-full ${hr.hasRR ? 'bg-[#88BC9E]' : 'bg-[#E2AE72]'}`} />
                    {hr.hasRR ? tr('RR live', 'RR live') : tr('Puls live', 'HR live')}
                  </span>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={openDailyPacer}
                className="pt-btn-sage w-full py-2.5 px-4 rounded-[16px] text-[13px] font-bold active:scale-[0.98] transition-all"
              >
                {tr('▶ Starta 10 min resonansandning', '▶ Start 10 min resonance practice')}
              </button>
              <div className={`grid gap-1.5 ${rf ? 'grid-cols-3' : 'grid-cols-2'}`}>
                <button
                  type="button"
                  onClick={() => { setRfaInitMode('full'); setScreen('rfa'); }}
                  className="pt-btn-soft py-2 px-2 rounded-[13px] text-[11.5px] font-semibold active:scale-[0.98] transition-all truncate"
                >
                  {rf ? tr('Fullt test', 'Full test') : tr('Hitta mitt tempo', 'Find my pace')}
                </button>
                {rf && (
                  <button
                    type="button"
                    onClick={() => { setRfaInitMode('quick'); setScreen('rfa'); }}
                    className="pt-btn-soft py-2 px-2 rounded-[13px] text-[11.5px] font-semibold active:scale-[0.98] transition-all truncate"
                  >
                    {tr('5-min koll', '5-min check')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setScreen('custom')}
                  className="pt-btn-soft py-2 px-2 rounded-[13px] text-[11.5px] font-semibold active:scale-[0.98] transition-all truncate"
                >
                  {tr('Eget tempo', 'Custom pace')}
                </button>
              </div>
            </div>
          </section>

          {/* 2. Tillfällig lindring & POTS-doser i en samlad, lugn lista */}
          <section className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#9A958C]">
                {tr('Snabba andningsövningar', 'Quick Breathing Exercises')}
              </h2>
              <span className="text-[10px] text-[#78746C]">{tr('Startar direkt', 'Starts immediately')}</span>
            </div>
            <div className="nordic-card rounded-[22px] divide-y divide-white/[0.06] overflow-hidden">
              {BP.DOSAGE_PRESETS.map(preset => {
                const cur = presetMinutesFor(preset, bState);
                const setMin = (v) => {
                  const n = Math.max(1, Math.min(30, v));
                  const map = Object.assign({}, (bState.prefs && bState.prefs.presetMinutes) || {}, { [preset.id]: n });
                  setBState(BP.updatePrefs(null, { presetMinutes: map }));
                };
                return (
                  <div key={preset.id} className="px-4 py-3 hover:bg-white/[0.03] transition-colors">
                    <div className="flex items-start justify-between gap-2.5">
                      <button
                        type="button"
                        onClick={() => openPacerWithPreset(preset)}
                        className="flex-1 text-left flex items-start gap-2.5 min-w-0 active:opacity-80"
                      >
                        <span className={`w-2 h-2 rounded-full shrink-0 mt-1.5 ${toneDot[preset.tone] || 'bg-[#7EB7CE]'}`} />
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-[#F4F1EA] leading-snug">
                            {tr(preset.titleSv, preset.titleEn)}
                          </div>
                          <p className="text-[11px] text-[#8E8A82] mt-0.5 leading-snug">
                            {tr(preset.subtitleSv, preset.subtitleEn)}
                          </p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setInfoPreset(preset)}
                        aria-label={tr(`Information om ${preset.titleSv}`, `Info about ${preset.titleEn}`)}
                        title={tr('Mer information', 'More info')}
                        className="w-7 h-7 rounded-full bg-white/[0.05] hover:bg-white/[0.12] border border-white/10 text-[#9A958C] hover:text-[#F4F1EA] flex items-center justify-center shrink-0 transition-colors"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                      </button>
                    </div>
                    <div className="mt-2 pl-4 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="inline-flex items-center gap-1 rounded-full bg-white/[0.04] border border-white/[0.08] p-0.5">
                          <button
                            type="button"
                            onClick={() => setMin(cur - 1)}
                            aria-label={tr('Minska tid', 'Decrease duration')}
                            className="w-6 h-6 rounded-full hover:bg-white/10 active:scale-95 text-[#D6D2C9] text-sm font-bold flex items-center justify-center transition-all"
                          >−</button>
                          <span className="min-w-[44px] text-center text-[11px] font-mono tabular-nums text-[#D6D2C9]">
                            {cur} min
                          </span>
                          <button
                            type="button"
                            onClick={() => setMin(cur + 1)}
                            aria-label={tr('Öka tid', 'Increase duration')}
                            className="w-6 h-6 rounded-full hover:bg-white/10 active:scale-95 text-[#D6D2C9] text-sm font-bold flex items-center justify-center transition-all"
                          >+</button>
                        </div>
                        {cur !== (preset.defaultMinutes || 5) && (
                          <button
                            type="button"
                            onClick={() => setMin(preset.defaultMinutes || 5)}
                            title={tr('Återställ till rekommenderad tid', 'Reset to recommended duration')}
                            className="text-[10px] text-[#8E8A82] hover:text-[#F4F1EA] underline underline-offset-2 transition-colors"
                          >
                            {tr(`Standard ${preset.defaultMinutes || 5} min`, `Default ${preset.defaultMinutes || 5} min`)}
                          </button>
                        )}
                        {preset.category === 'acute' && (() => {
                          const isDefaultAcute = defaultAcutePresetFor(bState).id === preset.id;
                          return (
                            <button
                              type="button"
                              role="radio"
                              aria-checked={isDefaultAcute}
                              onClick={() => setBState(BP.updatePrefs(null, { defaultAcutePresetId: preset.id }))}
                              title={tr('Välj vilken övning som startas av knappen Lugn andning på startsidan', 'Choose which exercise starts from the Quick calm button on Home')}
                              className={`px-2.5 py-1 rounded-full border text-[10.5px] font-semibold transition-all active:scale-[0.98] ${
                                isDefaultAcute
                                  ? 'bg-amber-400/15 border-amber-300/35 text-amber-200'
                                  : 'bg-white/[0.03] border-white/[0.08] text-[#8E8A82] hover:text-[#D6D2C9] hover:bg-white/[0.07]'
                              }`}
                            >
                              {isDefaultAcute ? '★ ' : '☆ '}
                              {tr('Snabbknapp', 'Quick button')}
                            </button>
                          );
                        })()}
                      </div>
                      <button
                        type="button"
                        onClick={() => openPacerWithPreset(preset)}
                        className="px-2.5 py-1 rounded-full bg-[#88BC9E]/15 hover:bg-[#88BC9E]/25 border border-[#88BC9E]/30 text-[11px] font-semibold text-[#A7D5BA] active:scale-[0.98] transition-all"
                      >
                        ▶ {tr('Starta', 'Start')}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 3. Verktyg: Resonanslabb & Teknikträning (kompakt samlad lista) */}
          <section className="space-y-2">
            <h2 className="px-1 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#9A958C]">
              {tr('Fördjupning & teknik', 'Tools & technique')}
            </h2>
            <div className="nordic-card rounded-[20px] divide-y divide-white/[0.06] overflow-hidden">
              <button
                type="button"
                onClick={() => setScreen('lab')}
                className="w-full text-left px-4 py-2.5 hover:bg-white/[0.04] active:bg-white/[0.06] transition-colors flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-[12.5px] font-semibold text-[#F4F1EA] leading-snug">
                    {tr('Resonanslabb', 'Resonance Lab')}
                  </div>
                  <div className="text-[11px] text-[#8E8A82] truncate">
                    {tr('Testa I:E-rytm & se trender', 'Test I:E rhythm & view trends')}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="px-2 py-0.5 rounded-full bg-[#88BC9E]/15 text-[#B8DFC8] text-[9.5px] font-semibold">
                    {bState.rhythmLabResult ? bState.rhythmLabResult.winningStyle : 'I:E'}
                  </span>
                  <span className="text-[#837F77] text-sm">›</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setScreen('mechanics')}
                className="w-full text-left px-4 py-2.5 hover:bg-white/[0.04] active:bg-white/[0.06] transition-colors flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-[12.5px] font-semibold text-[#F4F1EA] leading-snug">
                    {tr('Teknikträning', 'Mechanics Guide')}
                  </div>
                  <div className="text-[11px] text-[#8E8A82] truncate">
                    {tr('5 min lugn röstguide för näs- & magandning', '5 min calm voice guide for nasal & abdominal breathing')}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {bState.mechanicsDoneAt ? (
                    <span className="px-2 py-0.5 rounded-full bg-[#88BC9E]/15 text-[#B8DFC8] text-[9.5px] font-semibold">{tr('Klar', 'Done')}</span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-[#E2AE72]/15 text-[#F4D6B0] text-[9.5px] font-semibold">{tr('Ny', 'New')}</span>
                  )}
                  <span className="text-[#837F77] text-sm">›</span>
                </div>
              </button>
            </div>
          </section>

          {/* Info-modal för vald POTS-dos */}
          {infoPreset && (() => {
            const p = infoPreset;
            const resolvedPace = BP.resolvePresetPace(p, bState);
            const curMin = presetMinutesFor(p, bState);
            const defMin = p.defaultMinutes || 5;
            const paceSummary = Array.isArray(p.rampStages) && p.rampStages.length
              ? p.rampStages.map(st => `${formatBpmNum(st.bpm)}`).join(' → ') + ' /min'
              : formatPaceShort(resolvedPace);
            return (
              <div
                className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-4"
                onClick={() => setInfoPreset(null)}
              >
                <div
                  ref={presetDialogRef}
                  tabIndex={-1}
                  role="dialog"
                  aria-modal="true"
                  aria-label={tr(p.titleSv, p.titleEn)}
                  className="nordic-card w-full max-w-md rounded-[26px] border border-white/15 p-5 space-y-3.5 max-h-[85vh] overflow-y-auto shadow-2xl outline-none"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 mt-1.5 ${toneDot[p.tone] || 'bg-[#7EB7CE]'}`} />
                      <div className="min-w-0">
                        <h3 className="text-[15px] font-bold text-[#F4F1EA] leading-snug">
                          {tr(p.titleSv, p.titleEn)}
                        </h3>
                        <div className="text-[11px] font-mono text-[#9A958C] mt-0.5 tabular-nums">
                          {paceSummary} · {tr(`Standard: ${defMin} min`, `Default: ${defMin} min`)}
                          {curMin !== defMin ? ` (${tr(`vald: ${curMin} min`, `selected: ${curMin} min`)})` : ''}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setInfoPreset(null)}
                      aria-label={tr('Stäng', 'Close')}
                      className="w-7 h-7 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-[#D6D2C9] text-xs font-bold flex items-center justify-center shrink-0"
                    >✕</button>
                  </div>

                  {p.howSv && (
                    <div className="rounded-2xl bg-white/[0.03] border border-white/[0.07] p-3 space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-sky-300/90">
                        {tr('Vad den gör & hur', 'What it does & how')}
                      </div>
                      <p className="text-[12px] text-[#D6D2C9] leading-relaxed">
                        {tr(p.howSv, p.howEn)}
                      </p>
                    </div>
                  )}

                  {p.whySv && (
                    <div className="rounded-2xl bg-white/[0.03] border border-white/[0.07] p-3 space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-teal-300/90">
                        {tr('Om denna övning', 'About this preset')}
                      </div>
                      <p className="text-[12px] text-[#D6D2C9] leading-relaxed">
                        {tr(p.whySv, p.whyEn)}
                      </p>
                    </div>
                  )}

                  {p.evidenceSv && (
                    <div className="rounded-2xl bg-white/[0.03] border border-white/[0.07] p-3 space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300/90">
                        {tr('Bakgrund & tips', 'Background & tips')}
                      </div>
                      <p className="text-[11.5px] text-[#B8B3AA] leading-relaxed">
                        {tr(p.evidenceSv, p.evidenceEn)}
                      </p>
                    </div>
                  )}

                  {p.safetySv && (
                    <div className="rounded-2xl bg-amber-500/[0.07] border border-amber-400/20 p-3 space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-amber-200/90">
                        {tr('Tänk på', 'Good to know')}
                      </div>
                      <p className="text-[11.5px] text-amber-100/85 leading-relaxed">
                        {tr(p.safetySv, p.safetyEn)}
                      </p>
                    </div>
                  )}

                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setInfoPreset(null)}
                      className="pt-btn-soft flex-1 py-2.5 rounded-[15px] text-xs font-semibold"
                    >
                      {tr('Stäng', 'Close')}
                    </button>
                    <button
                      type="button"
                      onClick={() => { setInfoPreset(null); openPacerWithPreset(p); }}
                      className="pt-btn-sage flex-1 py-2.5 rounded-[15px] text-xs font-bold"
                    >
                      ▶ {tr(`Starta (${curMin} min)`, `Start (${curMin} min)`)}
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* 4. HRV & trender med positionsfilter och jämförelse */}
          <HrvTrendsSection bState={bState} />

          {/* 5. Historik & sensorinfo i ett samlat kort */}
          <section className="space-y-2">
            <div className="px-1">
              <h2 className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#9A958C]">
                {tr('Historik & info', 'History & info')}
              </h2>
            </div>
            <div className="nordic-card rounded-[22px] divide-y divide-white/[0.06] overflow-hidden text-xs">
              {bState.rfHistory && bState.rfHistory.length > 0 && (
                <details className="px-4 py-3.5">
                  <summary className="cursor-pointer list-none flex items-center justify-between font-semibold text-[#D6D2C9]">
                    <span>{tr(`Tidigare resonanstest (${bState.rfHistory.length})`, `Resonance test history (${bState.rfHistory.length})`)}</span>
                    <span className="text-[#837F77]">▾</span>
                  </summary>
                  <div className="mt-3 space-y-2">
                    {bState.rfHistory.slice(0, 8).map(item => (
                      <div key={item.id} className="rounded-xl bg-white/[0.04] p-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#F4F1EA] tabular-nums">
                            {formatBpmNum(item.bpm)} /min · <span className="font-normal text-[#A6A198]">{postureLabel(item.posture)}</span>
                          </div>
                          <div className="text-[10.5px] text-[#8E8A82] truncate">
                            {fmtDate(item.testedAt)} · {item.sensorTier === 'rr' ? 'HRV RR' : item.sensorTier === 'bpm' ? tr('Pulsvåg', 'HR-Wave') : tr('Komfort', 'Comfort')}
                            {item.baselineHr != null ? ` · ${tr('Vila', 'Rest')} ${Math.round(item.baselineHr)} bpm` : ''}
                            {item.medicationNote ? ` · ${item.medicationNote}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setBState(BP.setActivePace(null, BP.paceFromBpm(item.bpm, item.ieStyle), { source: 'rf', label: `${formatBpmNum(item.bpm)} /min` }))}
                          className="shrink-0 px-3 py-1 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-[10px] font-semibold text-[#E8E4DC] transition-colors"
                        >
                          {tr('Använd', 'Use')}
                        </button>
                      </div>
                    ))}
                  </div>
                </details>
              )}

              {bState.sessions && bState.sessions.length > 0 && (
                <details className="px-4 py-3.5">
                  <summary className="cursor-pointer list-none flex items-center justify-between font-semibold text-[#D6D2C9]">
                    <span>{tr(`Senaste andningspass (${bState.sessions.length})`, `Recent breathing sessions (${bState.sessions.length})`)}</span>
                    <span className="text-[#837F77]">▾</span>
                  </summary>
                  <div className="mt-3 divide-y divide-white/[0.05]">
                    {bState.sessions.slice(0, 12).map((sess, sIdx) => {
                      const sScore = (typeof sess.hrvScore === 'number' && isFinite(sess.hrvScore))
                        ? Math.round(sess.hrvScore)
                        : (sess.rmssdMs != null && DSP.computeHrvScore ? DSP.computeHrvScore(sess.rmssdMs) : null);
                      return (
                        <button
                          key={sess.id}
                          type="button"
                          onClick={() => setSelectedSession({ session: sess, prevSession: bState.sessions[sIdx + 1] || null })}
                          className="w-full text-left flex items-center justify-between gap-2 text-[11px] text-[#B8B3A9] py-2 hover:bg-white/[0.04] rounded-lg px-1 -mx-1 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 truncate">
                              {sScore != null && (
                                <span className="px-1.5 py-0.5 rounded bg-[#88BC9E]/15 text-[#B8DFC8] font-mono text-[9.5px] font-bold tabular-nums shrink-0">
                                  HRV {sScore}
                                </span>
                              )}
                              <span className="truncate text-[#E8E4DC]">
                                {fmtDate(sess.date)} · {formatBpmNum(sess.bpm)}/min · {fmt(sess.durationSec)}
                              </span>
                            </div>
                            <div className="text-[10px] text-[#837F77] truncate mt-0.5">
                              {postureLabel(sess.posture)}
                              {sess.rmssdMs != null ? ` · RMSSD ${Math.round(sess.rmssdMs)} ms` : ''}
                              {sess.sdnnMs != null ? ` · SDNN ${Math.round(sess.sdnnMs)} ms` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="font-mono text-[#8E8A82] text-right tabular-nums">
                              {sess.meanHr != null ? `${sess.meanHr} bpm` : ''}
                              {sess.avgCoherencePct != null ? ` · ${sess.avgCoherencePct}%` : ''}
                            </span>
                            <span className="text-[#837F77] text-sm">›</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </details>
              )}

              <details className="px-4 py-3.5">
                <summary className="cursor-pointer list-none flex items-center justify-between font-semibold text-[#D6D2C9]">
                  <span>{tr('Vilka pulsmätare fungerar?', 'Which HR monitors work?')}</span>
                  <span className="text-[#837F77]">▾</span>
                </summary>
                <div className="mt-3 space-y-2 text-[11.5px] text-[#9A958C] leading-relaxed">
                  <p>
                    <strong className="text-[#B8DFC8]">{tr('Bäst (Full HRV):', 'Best (Full HRV):')}</strong>{' '}
                    {tr(
                      'Bröstband med RR-intervall (Polar H10/H9/H7, Garmin HRM-Dual/Pro, Wahoo TICKR, Coospo H6). Ger stabil puls- och RR-signal även vid kalla händer.',
                      'Chest straps with BLE RR intervals (Polar H10/H9/H7, Garmin HRM-Dual/Pro, Wahoo TICKR, Coospo H6). Reliable heart-rate and RR signal even with cold hands.'
                    )}
                  </p>
                  <p>
                    <strong className="text-[#F4D6B0]">{tr('Smartklockor (Pulsvågsläge):', 'Smartwatches (HR-Wave Mode):')}</strong>{' '}
                    {tr(
                      'Garmin-, Polar-, COROS- och Suunto-klockor i sändningsläge skickar bara 1 Hz heltalspuls (utan RR). Appen kan ofta se större andningsvågor men varnar automatiskt om klockan jämnar ut signalen för hårt.',
                      'Garmin, Polar, COROS, and Suunto watches in HR broadcast mode stream 1 Hz integer BPM only (no RR). The app can still detect broad HR waves and honestly warns if watch smoothing hides resonance.'
                    )}
                  </p>
                  <p>
                    <strong className="text-[#E8E4DC]">{tr('Apple Watch / Ingen sensor:', 'Apple Watch / No sensor:')}</strong>{' '}
                    {tr(
                      'Apple Watch sänder inte standard-BLE-puls. Du kan ändå få stor nytta av teknikträning, snabba andningsövningar och 6/min (eller längduppskattat) tempo i komfortläge.',
                      'Apple Watch does not broadcast standard BLE HR. You still get full benefit from mechanics training, quick paced-breathing exercises, and height-/comfort-guided pacing around ~6/min.'
                    )}
                  </p>
                </div>
              </details>
            </div>
          </section>

          {selectedSession && (() => {
            const scores = (bState.sessions || [])
              .map(s => (typeof s.hrvScore === 'number' && isFinite(s.hrvScore)) ? s.hrvScore : (s.rmssdMs != null && DSP.computeHrvScore ? DSP.computeHrvScore(s.rmssdMs) : null))
              .filter(v => typeof v === 'number' && isFinite(v));
            const avgScore = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
            return (
              <BreathingSessionDetailModal
                session={selectedSession.session}
                prevSession={selectedSession.prevSession}
                avgHrvScore={avgScore}
                onClose={() => setSelectedSession(null)}
              />
            );
          })()}
        </div>
      </div>
    );
  }

  // ---------- KOMPAKT STARTSIDEKORT ----------
  function BreathingHomeCard({ onOpen }) {
    const [bState, setBState] = useState(() => BP.load());
    useEffect(() => {
      const onFocus = () => setBState(BP.load());
      window.addEventListener('focus', onFocus);
      return () => window.removeEventListener('focus', onFocus);
    }, []);

    const rf = bState.rfResult;
    const pace = bState.activePace;
    const activeBpm = pace ? pace.bpm : 6.0;
    const fmtSec1 = (v) => `${Math.round(Number(v || 0) * 10) / 10}s`;
    const rhythmHint = pace && pace.inhaleSec && pace.exhaleSec
      ? tr(`${fmtSec1(pace.inhaleSec)} in · ${fmtSec1(pace.exhaleSec)} ut`, `${fmtSec1(pace.inhaleSec)} in · ${fmtSec1(pace.exhaleSec)} out`)
      : null;

    return (
      <section className="nordic-card pt-breath-card rounded-[24px] p-3.5 sm:p-4 mb-3 shrink-0">
        <div
          role="button"
          tabIndex={0}
          onClick={() => onOpen('hub')}
          onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen('hub'); } }}
          className="cursor-pointer group"
        >
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-[10px] font-semibold uppercase tracking-[0.12em] pt-eyebrow-rest flex items-center gap-1.5">
              <span>〰</span>
              <span>{tr('Andning & HRV', 'Breathing & HRV')}</span>
            </span>
            <span className="text-[11px] font-medium text-[#A6A198] group-hover:text-[#F4F1EA] transition-colors shrink-0">
              {rf ? tr('Labb & test ›', 'Lab & test ›') : tr('Öppna ›', 'Open ›')}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <div className="text-[15.5px] font-bold text-[#F4F1EA] truncate">
              {rf
                ? tr(`Resonans ${formatBpmNum(activeBpm)} /min`, `Resonance ${formatBpmNum(activeBpm)} /min`)
                : tr('Hitta ditt resonanstempo', 'Find your resonance pace')}
            </div>
            {bState.sessions && bState.sessions[0] && (
              <span className="text-[10px] text-[#837F77] shrink-0 tabular-nums">{fmtDate(bState.sessions[0].date)}</span>
            )}
          </div>
          <div className="text-[11px] text-[#A6A198] mt-0.5 leading-snug">
            {rf
              ? `${rhythmHint ? `${rhythmHint} · ` : ''}${postureLabel(rf.posture)}`
              : tr('HRV-test med pulsband/klocka, teknik & lugn andning', 'HRV test with strap/watch, technique & quick calm')}
          </div>
        </div>

        <div className="flex gap-2 mt-2.5">
          {rf ? (
            <button
              type="button"
              onClick={() => onOpen('daily')}
              className="pt-btn-sage flex-1 py-2.5 px-3.5 rounded-[15px] text-[13px] font-bold active:scale-[0.98] transition-all truncate"
            >
              {tr('▶ Andas', '▶ Breathe')}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpen('rfa')}
              className="pt-btn-sage flex-1 py-2.5 px-3.5 rounded-[15px] text-[13px] font-bold active:scale-[0.98] transition-all truncate"
            >
              {tr('Hitta mitt tempo', 'Find my pace')}
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpen('standing_relief')}
            className="pt-btn-soft shrink-0 py-2.5 px-3.5 rounded-[15px] text-[12px] font-semibold active:scale-[0.98] transition-all whitespace-nowrap"
          >
            {tr('Lugn andning', 'Quick calm')}
          </button>
        </div>
      </section>
    );
  }

  window.ChopUI = Object.assign(window.ChopUI || {}, {
    BreathingHomeCard,
    BreathingHubView
  });
})();
