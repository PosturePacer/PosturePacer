/*
 * Stegbaserat POTS-program (inspirerat av Utah ADaPT):
 * Hemkort, startval, stegöversikt, inbyggd 5-minuters vilopulsmätare,
 * programväxlare (CHOP <-> ADaPT) och förklaring av liggande/sittande/stående puls.
 * Kräver js/adapt-engine.js, js/ui-shared.jsx och js/ui-hr.jsx före i index.html.
 */
(function () {
  const { useState, useEffect, useRef, useMemo, useCallback } = React;
  const A = window.AdaptEngine;
  const CHOP = window.CHOP;
  const I18N = window.I18N;
  const {
    BTN_PRIMARY, BTN_SECONDARY,
    fmt, BackIcon, askConfirm, StepperRow, StrengthLevelSlider,
    useScreenWakeLock, useHrMonitor, HrConnect, tr, ProtocolReferencesCard, RpeInfoModal
  } = window.ChopUI;

  const isEn = () => !!(I18N && I18N.isEn());
  const stageName = (st) => isEn() ? st.nameEn : st.nameSv;
  const stageShort = (st) => isEn() ? st.shortEn : st.shortSv;
  const stageTagline = (st) => isEn() ? st.taglineEn : st.taglineSv;
  const stageExamples = (st) => isEn() ? st.examplesEn : st.examplesSv;
  const stageStrengthHint = (st) => isEn() ? st.strengthHintEn : st.strengthHintSv;
  const stageMeasureHint = (st) => isEn() ? st.measureHintEn : st.measureHintSv;
  const fmtTarget = (t, withUnit = true) => {
    if (!t) return '';
    if (t.pacingMode) {
      return t.useRpe
        ? `RPE ≤${t.rpe}/10`
        : (withUnit ? `≤${t.high} bpm` : `≤${t.high}`);
    }
    return t.useRpe
      ? `RPE ${t.rpe}/10`
      : (withUnit ? `${t.low}–${t.high} bpm` : `${t.low}–${t.high}`);
  };

  function useAdapt() {
    const [state, setState] = useState(() => A.load());
    const [today, setToday] = useState(() => A.todayStr());

    useEffect(() => { A.save(state); }, [state]);

    useEffect(() => {
      const refresh = () => setToday(A.todayStr());
      const onVis = () => { if (document.visibilityState === 'visible') refresh(); };
      document.addEventListener('visibilitychange', onVis);
      const t = setInterval(refresh, 60000);
      return () => { document.removeEventListener('visibilitychange', onVis); clearInterval(t); };
    }, []);

    const actions = useMemo(() => ({
      start: (opts) => setState(s => A.start(s, opts)),
      recordEarlyCheckIn: (choice) => setState(s => A.recordEarlyCheckIn(s, choice)),
      completeWeekCheckIn: (opts) => setState(s => A.completeWeekCheckIn(s, opts)),
      skipCalibration: () => setState(s => A.skipCalibration(s)),
      setStage: (stageId, opts) => setState(s => A.setStage(s, stageId, opts)),
      setRestingHr: (stageId, bpm) => setState(s => A.setRestingHr(s, stageId, bpm)),
      setStep: (step) => setState(s => A.setStep(s, step)),
      advanceStep: () => setState(s => A.advanceStep(s)),
      stepBack: () => setState(s => A.stepBack(s)),
      setDuration: (min) => setState(s => A.setDuration(s, min)),
      setWarmupCooldown: (wu, cd) => setState(s => A.setWarmupCooldown(s, wu, cd)),
      setSplitBlocks: (blocks) => setState(s => A.setSplitBlocks(s, blocks)),
      setMicroPreset: (preset) => setState(s => A.setMicroPreset(s, preset)),
      setIntervalWorkMin: (min) => setState(s => A.setIntervalWorkMin(s, min)),
      setSessionMode: (mode) => setState(s => A.setSessionMode(s, mode)),
      setUseRpe: (flag) => setState(s => A.setUseRpe(s, flag)),
      setPacingMode: (flag) => setState(s => A.setPacingMode(s, flag)),
      setMaintenanceMode: (flag) => setState(s => A.setMaintenanceMode(s, flag)),
      setPersonalGoal: (text) => setState(s => A.setPersonalGoal(s, text)),
      setAutoMatchStrengthPostures: (flag) => setState(s => A.setAutoMatchStrengthPostures(s, flag)),
      setStrengthHrAlert: (flag) => setState(s => A.setStrengthHrAlert(s, flag)),
      setWeeklyGoals: (cardioGoal, strengthGoal) => setState(s => A.setWeeklyGoals(s, cardioGoal, strengthGoal)),
      setProgressionMode: (mode) => setState(s => A.setProgressionMode(s, mode)),
      recordSession: (entry) => setState(s => A.recordSession(s, entry)),
      updateSessionSymptom: (id, symptom) => setState(s => A.updateSessionSymptom(s, id, symptom)),
      removeSession: (id) => setState(s => A.removeSession(s, id)),
      reset: () => setState(s => A.reset(s))
    }), []);

    return { state, today, actions };
  }


  // ---------- VAL: VECKOMÅL (AKTIVA DAGAR PER 7 DAGAR) ----------
  function WeeklyGoalPicker({ state, onChange, compact = false }) {
    const goals = A.weeklyGoalsFor ? A.weeklyGoalsFor(state) : { cardioGoal: 3, strengthGoal: 2, activeGoal: 5 };
    const presets = [
      { cardio: 2, strength: 2, label: tr('4 d', '4 d'), sub: tr('2 kond + 2 styrka', '2 cardio + 2 str') },
      { cardio: 3, strength: 2, label: tr('5 d', '5 d'), sub: tr('3 kond + 2 styrka', '3 cardio + 2 str'), def: true },
      { cardio: 4, strength: 2, label: tr('6 d', '6 d'), sub: tr('4 kond + 2 styrka', '4 cardio + 2 str') },
      { cardio: 3, strength: 3, label: tr('6 d', '6 d'), sub: tr('3 kond + 3 styrka', '3 cardio + 3 str') }
    ];
    return (
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <div className="text-xs font-semibold text-white/90">{tr('Veckomål (aktiva dagar / 7 d)', 'Weekly target (active days / 7 d)')}</div>
          <span className="text-[10px] font-mono text-white/55 tabular-nums">{goals.activeGoal}/7 d</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {presets.map(p => {
            const on = goals.cardioGoal === p.cardio && goals.strengthGoal === p.strength;
            return (
              <button
                key={`${p.cardio}-${p.strength}`}
                type="button"
                onClick={() => onChange(p.cardio, p.strength)}
                className={`py-2 px-2 rounded-[10px] text-center border transition-colors ${
                  on
                    ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-100'
                    : 'bg-white/[0.03] border-white/10 text-white/60 hover:bg-white/[0.08]'
                }`}
              >
                <div className="text-[11px] font-bold leading-tight">
                  {p.label}{p.def ? ` · ${tr('Std', 'Def')}` : ''}
                </div>
                <div className="text-[9.5px] opacity-80 leading-tight mt-0.5">{p.sub}</div>
              </button>
            );
          })}
        </div>
        <p className="text-[10px] text-white/45 leading-snug">
          {compact
            ? tr(
                'Standard: 3 kondition + 2 styrka. Lättare pass räknas in i dagstaket.',
                'Default: 3 cardio + 2 strength. Lighter sessions count toward the cap.'
              )
            : tr(
                'ADaPT utgår från 4–5 dagar/v (standard 3 kondition + 2 styrka) och kan ökas till 6 dagar längre fram. Lättare och övriga pass räknas in i dagstaket så totalmängden inte smyger upp.',
                'ADaPT starts around 4–5 days/wk (default 3 cardio + 2 strength) and can be raised to 6 days later. Lighter and other sessions count toward the active-day cap so total load does not creep up.'
              )}
        </p>
      </div>
    );
  }

  // ---------- 3-FRÅGORS STARTGUIDE (VILKET STEG SKA JAG BÖRJA PÅ?) ----------
  function StartStageHelper({ onApply }) {
    const [open, setOpen] = useState(false);
    const [tolerance, setTolerance] = useState(null);
    const [fitness, setFitness] = useState(null);
    const [aftermath, setAftermath] = useState(null);

    const rec = useMemo(() => {
      if (!tolerance || !fitness || !aftermath || !A.recommendStart) return null;
      return A.recommendStart({ tolerance, fitness, aftermath });
    }, [tolerance, fitness, aftermath]);

    const tolOpts = [
      { id: 'very_low', label: tr('Bara korta, mycket lätta rörelser liggande', 'Only brief, very gentle movement lying down') },
      { id: 'supine', label: tr('Liggande på rygg (t.ex. trampa liggande eller simma)', 'Lying flat on my back (e.g. supine cycling or swimming)') },
      { id: 'recumbent', label: tr('Tillbakalutad / halvlutad (t.ex. liggcykel eller lutad mot kudde)', 'Semi-reclined (e.g. recumbent bike or propped on cushions)') },
      { id: 'seated', label: tr('Sittande upprätt (t.ex. vanlig motionscykel)', 'Seated upright (e.g. regular exercise bike)') },
      { id: 'standing', label: tr('Stående & gående (klarar 10–20 min promenad)', 'Standing & walking (can handle 10–20 min walks)') }
    ];
    const fitOpts = [
      { id: 'new', label: tr('Ny / långt uppehåll', 'New / long break') },
      { id: 'some', label: tr('1–2 pass/vecka', '1–2× / week') },
      { id: 'regular', label: tr('3+ pass/vecka', '3+× / week') }
    ];
    const aftermathOpts = [
      { id: 'normal', label: tr('Okej / återhämtar mig som vanligt', 'Okay / recover normally') },
      { id: 'sensitive', label: tr('Blir lätt trött eller sämre dagen efter', 'Easily fatigued or worse the next day') }
    ];

    return (
      <div className="rounded-[14px] bg-white/[0.04] border border-white/10 px-3 py-2.5">
        <button
          type="button"
          onClick={() => setOpen(v => !v)}
          aria-expanded={open}
          className="w-full flex items-center justify-between gap-2 text-left text-[11px] font-semibold text-emerald-200 hover:text-white transition-colors"
        >
          <span>{tr('Osäker var du ska börja? Få förslag (3 frågor)', 'Unsure where to start? Get a suggestion (3 questions)')}</span>
          <span className="text-[10px] opacity-80 shrink-0">{open ? '▴' : '▾'}</span>
        </button>

        {open && (
          <div className="mt-2.5 pt-2.5 border-t border-white/10 space-y-3">
            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-white/55">
                {tr('1. Vilken ställning klarar du lätt träning i utan att symtomen tydligt ökar?', '1. Which position feels manageable for light exercise without symptoms clearly flaring?')}
              </div>
              <div className="space-y-1">
                {tolOpts.map(o => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => setTolerance(o.id)}
                    className={`w-full text-left px-2.5 py-1.5 rounded-[10px] text-[10.5px] border transition-colors ${
                      tolerance === o.id
                        ? 'bg-emerald-500/20 border-emerald-400/50 text-white font-semibold'
                        : 'bg-white/[0.03] border-white/10 text-white/65 hover:bg-white/[0.08]'
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-white/55">
                {tr('2. Hur van är du vid kondition just nu?', '2. How used to cardio are you right now?')}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {fitOpts.map(o => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => setFitness(o.id)}
                    className={`py-1.5 px-2 rounded-[10px] text-[10px] font-bold border transition-colors ${
                      fitness === o.id
                        ? 'bg-emerald-500/20 border-emerald-400/50 text-white'
                        : 'bg-white/[0.03] border-white/10 text-white/65 hover:bg-white/[0.08]'
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-white/55">
                {tr('3. Hur brukar du må dagen efter fysisk aktivitet eller träning?', '3. How do you usually feel the day after physical activity or exercise?')}
              </div>
              <div className="space-y-1">
                {aftermathOpts.map(o => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => setAftermath(o.id)}
                    className={`w-full text-left px-2.5 py-1.5 rounded-[10px] text-[10.5px] border transition-colors ${
                      aftermath === o.id
                        ? 'bg-emerald-500/20 border-emerald-400/50 text-white font-semibold'
                        : 'bg-white/[0.03] border-white/10 text-white/65 hover:bg-white/[0.08]'
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>

            {rec && (
              <div className="rounded-[12px] bg-emerald-500/[0.12] border border-emerald-400/30 p-2.5 space-y-2">
                <div className="text-xs font-bold text-emerald-100">
                  {tr('Förslag:', 'Suggestion:')} {stageName(rec.stageInfo)} · {rec.durationMin} min
                </div>
                <p className="text-xs text-white/75 leading-relaxed">
                  {isEn() ? rec.reasonEn : rec.reasonSv}
                </p>
                <p className="text-xs text-amber-200/90 leading-relaxed">
                  <strong>{tr('Ej medicinsk rådgivning.', 'Not medical advice.')}</strong>{' '}
                  {tr('Detta är endast en grov uppskattning — stäm alltid av startnivå och upplägg med läkare eller fysioterapeut innan du börjar.', 'This is only a rough estimate — always confirm your starting level and plan with a doctor or physiotherapist before starting.')}
                </p>
                <button
                  type="button"
                  onClick={() => { onApply(rec); setOpen(false); }}
                  className="pt-btn-sage w-full py-2 rounded-[10px] text-[10.5px] font-bold active:scale-[0.98] transition-all"
                >
                  {tr(`Använd ${stageShort(rec.stageInfo)} · ${rec.durationMin} min`, `Use ${stageShort(rec.stageInfo)} · ${rec.durationMin} min`)}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // ---------- KOMPAKT PROGRAMVÄXLARE (HEMKORT) ----------
  function ProgramSwitchPill({ activeProgram = 'chop', onSwitch }) {
    if (!onSwitch) return null;
    return (
      <div
        role="group"
        aria-label={tr('Välj träningsprogram', 'Choose training program')}
        className="inline-flex items-center p-0.5 rounded-full bg-white/[0.06] border border-white/10 shrink-0"
      >
        <button
          type="button"
          aria-pressed={activeProgram === 'chop'}
          onClick={() => onSwitch('chop')}
          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-[0.08em] transition-all ${
            activeProgram === 'chop'
              ? 'pt-pill-fjord shadow-sm'
              : 'text-[#A6A198] hover:text-[#F4F1EA]'
          }`}
        >
          {tr('8-mån', '8-Mo')}
        </button>
        <button
          type="button"
          aria-pressed={activeProgram === 'adapt'}
          onClick={() => onSwitch('adapt')}
          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-[0.08em] transition-all ${
            activeProgram === 'adapt'
              ? 'pt-pill-sage shadow-sm'
              : 'text-[#A6A198] hover:text-[#F4F1EA]'
          }`}
        >
          {tr('Stegplan', 'Steps')}
        </button>
        <button
          type="button"
          aria-pressed={activeProgram === 'base'}
          onClick={() => onSwitch('base')}
          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-[0.08em] transition-all ${
            activeProgram === 'base'
              ? 'pt-pill-sand shadow-sm'
              : 'text-[#A6A198] hover:text-[#F4F1EA]'
          }`}
        >
          {tr('Bas', 'Base')}
        </button>
      </div>
    );
  }

  // ---------- FÖRKLARING: LIGGANDE, SITTANDE & STÅENDE PULS ----------
  function PostureHrExplainer({ defaultOpen = false, className = '' }) {
    const [open, setOpen] = useState(!!defaultOpen);
    return (
      <div className={className}>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(v => !v)}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-[12px] bg-white/[0.04] border border-white/10 text-[10.5px] font-bold text-white/75 hover:bg-white/[0.08] transition-colors text-left"
        >
          <span>{tr('Liggande, sittande & stående puls — varför skiljer det?', 'Lying, seated & standing HR — why does it differ?')}</span>
          <span className="text-white/45 shrink-0">{open ? tr('Dölj ▲', 'Hide ▲') : tr('Visa ▼', 'Show ▼')}</span>
        </button>
        {open && (
          <div className="mt-2 rounded-[14px] bg-white/[0.03] border border-white/10 p-3 space-y-2.5 text-[11px] text-white/65 leading-relaxed text-left">
            <p>
              {tr(
                'För många stiger vilopulsen märkbart i sittande (+10–25 bpm) och stående (+30–60 bpm) eftersom gravitationen påverkar hur blodet fördelas. Samma siffra på pulsmätaren betyder därför olika ansträngning beroende på kroppsställning.',
                'For many people, resting heart rate rises noticeably when seated (+10–25 bpm) and standing (+30–60 bpm) as gravity shifts blood downward. The same bpm therefore feels very different across postures.'
              )}
            </p>
            <div className="space-y-1.5">
              <div className="rounded-[10px] bg-slate-950/40 border border-white/[0.06] px-2.5 py-2">
                <div className="text-[10.5px] font-bold text-sky-200">{tr('CHOP (en gemensam zon)', 'CHOP (one shared zone)')}</div>
                <p className="text-[10px] text-white/55 leading-snug mt-0.5">
                  {tr(
                    'Använder samma pulszon (från ålder + liggande vilopuls) i alla ställningar. Kan kännas tungt att nå upp i liggande, och lätt att slå i taket direkt när du sitter/står upp — komplettera gärna med RPE.',
                    'Uses one set of HR zones (from age + supine resting HR) across all postures. Can feel hard to reach lying down and easy to overshoot when upright — pair it with RPE.'
                  )}
                </p>
              </div>
              <div className="rounded-[10px] bg-slate-950/40 border border-white/[0.06] px-2.5 py-2">
                <div className="text-[10.5px] font-bold text-emerald-200">{tr('ADaPT (ny zon per kroppsställning)', 'ADaPT (new zone per body position)')}</div>
                <p className="text-[10px] text-white/55 leading-snug mt-0.5">
                  {tr(
                    'Mäter vilopulsen efter 5 min lugn vila i just den ställning du tränar i. Startzon = vilopuls + 15–20 bpm (eller RPE 2/10). Höjs +5 bpm i 3 steg innan du provar nästa ställning. Vid styrka hålls pulsen under konditionszonen.',
                    'Measures resting HR after 5 min quiet rest in the position you train in. Starting zone = resting HR + 15–20 bpm (or RPE 2/10). Increases +5 bpm in 3 steps before advancing posture. Strength HR stays below the cardio ceiling.'
                  )}
                </p>
              </div>
              <div className="rounded-[10px] bg-slate-950/40 border border-white/[0.06] px-2.5 py-2">
                <div className="text-[10.5px] font-bold text-amber-200">{tr('Jämföra sittande & stående vilopuls', 'Comparing seated & standing resting HR')}</div>
                <p className="text-[10px] text-white/55 leading-snug mt-0.5">
                  {tr(
                    'Om den uppmätta stående vilopulsen redan ligger på eller över din övre pulszon i sittande brukar många välja att ligga kvar i sittande ett tag till eller styra efter RPE. Avbryt stående mätning och sitt ner vid yrsel.',
                    'If your measured standing resting HR is already at or above your seated upper target zone, many people choose to stay in seated longer or pace by RPE instead. Stop standing measurement and sit down if dizzy.'
                  )}
                </p>
              </div>
            </div>
            <p className="text-[10px] text-white/45 leading-snug">
              {tr(
                'Tips: Stående minus liggande vilopuls (Δ-puls) är också ett bra långsiktigt mått att följa månad för månad. Om läkemedel påverkar din puls fungerar RPE bäst.',
                'Tip: Standing minus supine resting HR (Δ HR) is also a great long-term metric to track month by month. If medications affect your heart rate, RPE works best.'
              )}
            </p>
          </div>
        )}
      </div>
    );
  }

  // ---------- SYMPTOM-PILLER (STABILT / LÄTT / ÖKADE) ----------
  const SYMPTOM_STYLE = {
    ok: {
      active: 'bg-emerald-500/25 border-emerald-400/50 text-emerald-100',
      idle: 'bg-white/[0.04] border-white/10 text-white/60 hover:bg-white/[0.08]'
    },
    mild: {
      active: 'bg-amber-500/25 border-amber-400/50 text-amber-100',
      idle: 'bg-white/[0.04] border-white/10 text-white/60 hover:bg-white/[0.08]'
    },
    worse: {
      active: 'bg-rose-500/25 border-rose-400/50 text-rose-100',
      idle: 'bg-white/[0.04] border-white/10 text-white/60 hover:bg-white/[0.08]'
    }
  };

  function AdaptSymptomPicker({ value, onChange, compact = false, showHints = false }) {
    const keys = ['ok', 'mild', 'worse'];
    return (
      <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={tr('Symtom efter passet', 'Post-workout symptoms')}>
        {keys.map(k => {
          const meta = A.SYMPTOM_META[k];
          const active = value === k;
          const st = SYMPTOM_STYLE[k];
          const sub = showHints
            ? (isEn() ? meta.hintEn : meta.hintSv)
            : (isEn() ? meta.shortHintEn : meta.shortHintSv);
          return (
            <button
              key={k}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(active ? null : k)}
              className={`rounded-[12px] border transition-all active:scale-[0.97] text-center flex flex-col items-center justify-center ${compact ? 'px-1.5 py-1.5' : 'px-2 py-2'} ${active ? st.active : st.idle}`}
            >
              <div className={`${compact ? 'text-[10px]' : 'text-[11px]'} font-bold leading-tight`}>
                {k === 'ok' ? '✓ ' : k === 'mild' ? '• ' : '! '}
                {isEn() ? meta.labelEn : meta.labelSv}
              </div>
              {sub && (
                <div className={`${compact ? 'text-[8.5px]' : 'text-[9px]'} opacity-70 mt-0.5 leading-tight`}>
                  {sub}
                </div>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  // ---------- INBYGGD VILOPULSMÄTARE (5 MIN / 1 MIN + MANUELL) ----------
  function RestingHrMeasurer({ stageId, initialValue, state, onSave, onCancel, inline = false, showSaveButton = true, onDraftChange }) {
    const info = A.getStage(stageId);
    const [draft, setDraft] = useState(initialValue != null ? String(initialValue) : '');
    const [modeMin, setModeMin] = useState(5); // 5 (standard ADaPT) | 1 (snabbkoll)
    const [running, setRunning] = useState(false);
    const [startedAt, setStartedAt] = useState(null);
    const [elapsedSec, setElapsedSec] = useState(0);
    const [doneResult, setDoneResult] = useState(null);
    const samplesRef = useRef([]);
    const hr = useHrMonitor ? useHrMonitor() : { status: 'idle', bpm: null, ts: null };
    const live = hr.bpm && hr.ts && Date.now() - hr.ts < 8000 ? hr.bpm : null;

    useScreenWakeLock(running);

    useEffect(() => {
      if (initialValue != null && !running && !draft) {
        setDraft(String(initialValue));
      }
    }, [stageId]);

    const totalSec = modeMin * 60;
    const sampleWindowSec = modeMin === 5 ? 60 : 30;

    useEffect(() => {
      if (!running || !startedAt) return;
      const t = setInterval(() => {
        const el = Math.min(totalSec, (Date.now() - startedAt) / 1000);
        setElapsedSec(el);
        if (el >= totalSec) {
          setRunning(false);
          const med = A.computeRestingHrFromSamples(samplesRef.current);
          setDoneResult({ median: med, count: samplesRef.current.length });
          if (med != null) {
            setDraft(String(med));
            if (onDraftChange) onDraftChange(med);
          }
        }
      }, 500);
      return () => clearInterval(t);
    }, [running, startedAt, totalSec]);

    const lastSampleTsRef = useRef(0);
    useEffect(() => {
      if (!running || !live || hr.contact === false) return;
      if (!hr.ts || hr.ts === lastSampleTsRef.current) return;
      if (elapsedSec >= totalSec - sampleWindowSec) {
        lastSampleTsRef.current = hr.ts;
        samplesRef.current.push(live);
      }
    }, [running, live, hr.ts, hr.contact, elapsedSec, totalSec, sampleWindowSec]);

    const startTimer = () => {
      samplesRef.current = [];
      lastSampleTsRef.current = 0;
      setDoneResult(null);
      setElapsedSec(0);
      setStartedAt(Date.now());
      setRunning(true);
    };

    const stopTimer = () => {
      setRunning(false);
      setStartedAt(null);
    };

    const parsed = A.sanitizeRhr(draft);
    const isPacing = !!(state && state.pacingMode);
    const previewTarget = parsed != null ? {
      low: isPacing ? null : parsed + info.offsetLow,
      high: isPacing ? parsed + A.PACING_OFFSET_HIGH : parsed + info.offsetHigh
    } : null;
    const safety = parsed != null && state ? A.checkTransitionSafety(state, info.id, parsed) : null;
    const remaining = Math.max(0, totalSec - elapsedSec);
    const pct = totalSec > 0 ? Math.min(100, (elapsedSec / totalSec) * 100) : 0;

    return (
      <div className={inline ? 'space-y-2.5' : 'rounded-[16px] bg-sky-500/[0.08] border border-sky-400/25 p-3.5 space-y-2.5'}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-widest text-sky-200">
              {tr(`Vilopuls · ${stageShort(info)}`, `Resting HR · ${stageShort(info)}`)}
            </div>
            <p className="text-[10.5px] text-white/60 leading-snug mt-0.5">{stageMeasureHint(info)}</p>
            <p className="text-[10px] text-white/45 leading-snug mt-1">
              {tr('Mät helst vid ungefär samma tid på dagen som du brukar träna (gärna före kaffe/stor måltid, men med dina vanliga mediciner).', 'Best measured around the same time of day you usually train (ideally before coffee/large meal, with your normal medications).')}
            </p>
            {info.id <= 1 && (
              <p className="text-[10px] text-amber-200/80 leading-snug mt-1">
                {tr('Tar du läkemedel som påverkar blodtryck eller puls? Följ alltid din läkares råd kring kroppsställning och ansträngning.', 'Taking medications that affect blood pressure or heart rate? Always follow your clinician’s guidance on posture and effort.')}
              </p>
            )}
          </div>
          {onCancel && (
            <button type="button" onClick={onCancel} aria-label={tr('Stäng', 'Close')} className="w-6 h-6 rounded-full hover:bg-white/10 text-white/50 text-xs flex items-center justify-center shrink-0">✕</button>
          )}
        </div>

        {/* Manuell inmatning */}
        <div className="flex items-end gap-2">
          <label className="flex-1 flex flex-col gap-1">
            <span className="text-[10px] text-white/60 font-medium">{tr('Uppmätt vilopuls (bpm)', 'Measured resting HR (bpm)')}</span>
            <input
              type="number"
              inputMode="numeric"
              min={A.BOUNDS.rhrMin}
              max={A.BOUNDS.rhrMax}
              placeholder={tr('t.ex. 72', 'e.g. 72')}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                if (onDraftChange) onDraftChange(A.sanitizeRhr(e.target.value));
              }}
              className="glass-input w-full rounded-[12px] px-3 py-2 text-sm font-semibold tabular-nums text-white placeholder:text-white/25 outline-none focus:border-sky-400/50"
            />
          </label>
          {showSaveButton && onSave && (
            <button
              type="button"
              disabled={parsed == null}
              onClick={() => onSave(parsed)}
              className="pt-btn-fjord px-4 py-2.5 rounded-[12px] text-[11px] font-bold disabled:opacity-35 active:scale-95 transition-all shrink-0"
            >
              {tr('Spara', 'Save')}
            </button>
          )}
        </div>

        {/* Förhandsvisning av zon */}
        {previewTarget && (
          <div className="rounded-[12px] bg-slate-950/45 border border-white/10 px-3 py-2 flex items-center justify-between text-[11px]">
            <span className="text-emerald-300 font-medium">
              {isPacing
                ? tr(`Pulstak (+${A.PACING_OFFSET_HIGH})`, `HR cap (+${A.PACING_OFFSET_HIGH})`)
                : tr(`Startzon (+${info.offsetLow}–${info.offsetHigh})`, `Start zone (+${info.offsetLow}–${info.offsetHigh})`)}
            </span>
            <span className="font-mono font-bold text-white tabular-nums">
              {isPacing ? `≤${previewTarget.high} bpm` : `${previewTarget.low}–${previewTarget.high} bpm`}
            </span>
          </div>
        )}

        {/* Jämförelse vid byte till mer upprätt ställning (t.ex. Steg 4 stående) */}
        {safety && safety.severity === 'high' && (
          <div className="rounded-[12px] bg-amber-500/15 border border-amber-400/30 px-3 py-2 text-[10.5px] text-amber-100 leading-snug">
            <strong>{tr('Loggad jämförelse:', 'Logged comparison:')}</strong>{' '}
            {tr(
              `Uppmätt vilopuls här (${safety.candidateRhr} bpm) ligger på eller över övre målzonen i föregående steg (${safety.prevHigh} bpm). Du kan välja att stanna kvar i ${stageShort(A.getStage(safety.prevStage)).toLowerCase()}, köra korta pass efter RPE eller stämma av med läkare/fysioterapeut.`,
              `Measured resting HR here (${safety.candidateRhr} bpm) is at or above your previous stage’s upper target (${safety.prevHigh} bpm). Options include staying in ${stageShort(A.getStage(safety.prevStage)).toLowerCase()}, using brief RPE-paced sessions, or checking in with a clinician.`
            )}
          </div>
        )}
        {safety && safety.severity === 'borderline' && (
          <div className="rounded-[12px] bg-sky-500/10 border border-sky-400/25 px-3 py-2 text-[10.5px] text-sky-100 leading-snug">
            {tr(
              `Uppmätt vilopuls (${safety.candidateRhr} bpm) ligger nära föregående stegs övre mål (${safety.prevHigh} bpm). Du kan alltid börja med kortare tid eller RPE.`,
              `Measured resting HR (${safety.candidateRhr} bpm) is close to your previous stage’s upper target (${safety.prevHigh} bpm). You can always start with shorter duration or RPE.`
            )}
          </div>
        )}

        {/* Guidad 5-minuters vilopulstimer */}
        <div className="rounded-[12px] bg-white/[0.03] border border-white/[0.08] p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-white/55">
              {tr('Guidad vilotimer', 'Guided rest timer')}
            </span>
            {!running && (
              <div className="inline-flex rounded-lg bg-white/[0.05] p-0.5 text-[9.5px] font-bold shrink-0">
                {[5, 1].map(m => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => { setModeMin(m); setElapsedSec(0); setDoneResult(null); }}
                    className={`px-2 py-0.5 rounded-md whitespace-nowrap transition-colors ${modeMin === m ? 'pt-pill-fjord' : 'text-white/45 hover:text-white/80'}`}
                  >
                    {m === 5 ? tr('5 min', '5 min') : tr('1 min', '1 min')}
                  </button>
                ))}
              </div>
            )}
          </div>

          {running ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-2xl font-light font-mono tabular-nums text-white">{fmt(remaining)}</span>
                <div className="text-right">
                  {live ? (
                    <div className="text-sm font-bold text-white tabular-nums"><span className="text-rose-400">♥</span> {live} bpm</div>
                  ) : (
                    <div className="text-[10px] text-white/45">{tr('Inget pulsband anslutet', 'No HR strap connected')}</div>
                  )}
                  <div className="text-[9.5px] text-white/45">
                    {elapsedSec >= totalSec - sampleWindowSec
                      ? tr('Läser av stabil vilopuls…', 'Sampling steady resting HR…')
                      : tr('Vila lugnt, andas mjukt…', 'Rest quietly, breathe calmly…')}
                  </div>
                </div>
              </div>
              <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div className="h-full bg-sky-400 transition-all duration-500" style={{ width: `${pct}%` }} />
              </div>
              <div className="flex gap-2">
                {live && (
                  <button
                    type="button"
                    onClick={() => {
                      stopTimer();
                      setDraft(String(live));
                      if (onDraftChange) onDraftChange(live);
                    }}
                    className="flex-1 py-1.5 rounded-[10px] bg-emerald-500/20 text-emerald-200 text-[10px] font-bold"
                  >
                    {tr(`Använd ${live} bpm nu`, `Use ${live} bpm now`)}
                  </button>
                )}
                <button type="button" onClick={stopTimer} className="px-3 py-1.5 rounded-[10px] bg-white/10 text-white/70 text-[10px] font-bold">
                  {tr('Avbryt', 'Stop')}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {doneResult && (
                <p className="text-[10.5px] text-emerald-200 leading-snug">
                  {doneResult.median != null
                    ? tr(`✓ Klar! Uppmätt medianpuls: ${doneResult.median} bpm (${doneResult.count} mätpunkter). Fyllt i ovan.`, `✓ Done! Measured median HR: ${doneResult.median} bpm (${doneResult.count} samples). Filled in above.`)
                    : tr('✓ Tiden är klar! Läs av pulsen på din klocka eller handled och skriv in ovan.', '✓ Timer finished! Read your HR from your watch or pulse and enter it above.')}
                </p>
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={startTimer}
                  className="glass-btn flex-1 py-2 rounded-[10px] text-[10.5px] font-bold text-sky-100 hover:bg-white/10 active:scale-[0.98] transition-all"
                >
                  ▶ {tr(`Starta ${modeMin} min vilotimer`, `Start ${modeMin} min rest timer`)}
                </button>
                {live && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraft(String(live));
                      if (onDraftChange) onDraftChange(live);
                    }}
                    className="glass-btn px-2.5 py-2 rounded-[10px] text-[10px] font-bold text-rose-200 tabular-nums shrink-0"
                    title={tr('Fyll i aktuell puls', 'Fill in live HR')}
                  >
                    ♥ {live}
                  </button>
                )}
              </div>
              {HrConnect && hr.status !== 'connected' && <HrConnect hr={hr} compact={true} />}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ---------- SCHEMA & PROGNOS (3 VECKOR MÅN–SÖN) ----------
  const WEEKDAYS_FULL_SV = ['Söndag', 'Måndag', 'Tisdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lördag'];
  const WEEKDAYS_FULL_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const WEEKDAYS_MON_SHORT_SV = ['Mån', 'Tis', 'Ons', 'Tor', 'Fre', 'Lör', 'Sön'];
  const WEEKDAYS_MON_SHORT_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const MONTHS_SHORT_SV = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
  const MONTHS_SHORT_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function parseLocalDateStr(dateStr) {
    const p = String(dateStr || '').slice(0, 10).split('-');
    if (p.length !== 3) return new Date();
    return new Date(+p[0], +p[1] - 1, +p[2]);
  }

  function formatShortDayMonth(dateStr) {
    const dt = parseLocalDateStr(dateStr);
    const mon = isEn() ? MONTHS_SHORT_EN[dt.getMonth()] : MONTHS_SHORT_SV[dt.getMonth()];
    const dayNum = dt.getDate();
    return isEn() ? `${mon} ${dayNum}` : `${dayNum} ${mon}`;
  }

  function AdaptWeekForecast({ state, today, recentHistory = null, strength = null }) {
    const [weekOffset, setWeekOffset] = useState(0);
    const [selectedDate, setSelectedDate] = useState(today);

    useEffect(() => {
      setSelectedDate(today);
    }, [today]);

    const schedule = useMemo(
      () => (A.buildScheduleWindow ? A.buildScheduleWindow(state, today, recentHistory, { weekOffset, weeks: 3 }) : null),
      [state, today, recentHistory, weekOffset]
    );

    const firstStrengthName = strength && strength.next
      ? (I18N ? I18N.txPassName(strength.next.label) : strength.next.label)
      : null;
    const otherStrengthObj = strength && (strength.otherSlot || strength.other);
    const secondStrengthName = otherStrengthObj
      ? (I18N ? I18N.txPassName(otherStrengthObj.label) : otherStrengthObj.label)
      : firstStrengthName;

    const strengthNameByDate = useMemo(() => {
      const map = {};
      if (!A.forecastWeek) return map;
      const fc14 = A.forecastWeek(state, today, recentHistory, 14);
      let seen = 0;
      (fc14.days || []).forEach((d) => {
        if (d.type === 'strength') {
          map[d.date] = (seen % 2 === 0) ? firstStrengthName : secondStrengthName;
          seen++;
        }
      });
      return map;
    }, [state, today, recentHistory, firstStrengthName, secondStrengthName]);

    if (!schedule || !schedule.days || !schedule.days.length) return null;

    const activeDay = schedule.days.find(d => d.date === selectedDate)
      || schedule.days.find(d => d.isToday)
      || schedule.days[schedule.days.length - 1];

    const win = activeDay.window7;
    const winStart = win.start;
    const winEnd = win.end;

    const shiftWeek = (delta) => {
      const nextOffset = Math.max(-26, Math.min(0, weekOffset + delta));
      if (nextOffset === weekOffset) return;
      setWeekOffset(nextOffset);
      if (A.addDays) {
        const shifted = A.addDays(activeDay.date, (nextOffset - weekOffset) * 7);
        const newEnd = A.addDays(schedule.endDate, (nextOffset - weekOffset) * 7);
        const newStart = A.addDays(schedule.startDate, (nextOffset - weekOffset) * 7);
        if (shifted < newStart) setSelectedDate(newStart);
        else if (shifted > newEnd) setSelectedDate(newEnd);
        else setSelectedDate(shifted);
      }
    };

    const goToday = () => {
      setWeekOffset(0);
      setSelectedDate(today);
    };

    const rangeLabel = `${formatShortDayMonth(schedule.startDate)} – ${formatShortDayMonth(schedule.endDate)}`;
    const wdHeaders = isEn() ? WEEKDAYS_MON_SHORT_EN : WEEKDAYS_MON_SHORT_SV;

    const summaryText = weekOffset === 0
      ? tr(
          `${schedule.next7Summary.cardio} kond · ${schedule.next7Summary.strength} styrka · ${schedule.next7Summary.rest} vila`,
          `${schedule.next7Summary.cardio} cardio · ${schedule.next7Summary.strength} str · ${schedule.next7Summary.rest} rest`
        )
      : tr(
          `${schedule.visibleLoggedSummary.cardio} kond · ${schedule.visibleLoggedSummary.strength} styrka${schedule.visibleLoggedSummary.light > 0 ? ` · ${schedule.visibleLoggedSummary.light} lätt` : ''}`,
          `${schedule.visibleLoggedSummary.cardio} cardio · ${schedule.visibleLoggedSummary.strength} str${schedule.visibleLoggedSummary.light > 0 ? ` · ${schedule.visibleLoggedSummary.light} light` : ''}`
        );

    const dayTileClass = (d) => {
      if (!d.isPlanned) {
        if (d.displayKind === 'both') return 'pt-day-both border border-transparent';
        if (d.displayKind === 'cardio') return 'pt-day-cardio border border-transparent';
        if (d.displayKind === 'strength') return 'pt-day-strength border border-transparent';
        if (d.displayKind === 'light') return 'pt-day-sage border border-transparent';
        return 'pt-day-empty opacity-70 border border-transparent';
      }
      if (d.displayKind === 'cardio') return 'bg-[#7EB7CE]/15 border border-dashed border-[#7EB7CE]/45 text-[#DCEFF6]';
      if (d.displayKind === 'strength') return 'bg-[#E2AE72]/15 border border-dashed border-[#E2AE72]/45 text-[#F4D6B0]';
      return 'bg-white/[0.025] border border-dashed border-white/10 text-white/40';
    };

    const dayCode = (d) => {
      if (d.displayKind === 'both') return tr('K+S', 'C+S');
      if (d.displayKind === 'cardio') return tr('K', 'C');
      if (d.displayKind === 'strength') return 'S';
      if (d.displayKind === 'light') return 'L';
      return d.reason === 'flare' ? '!' : '–';
    };

    const activeDt = parseLocalDateStr(activeDay.date);
    const activeWd = isEn() ? WEEKDAYS_FULL_EN[activeDt.getDay()] : WEEKDAYS_FULL_SV[activeDt.getDay()];
    const activeDateShort = formatShortDayMonth(activeDay.date);
    const activeHeading = activeDay.offset === 0
      ? tr(`Idag · ${activeWd} ${activeDateShort}`, `Today · ${activeWd} ${activeDateShort}`)
      : activeDay.offset === 1
        ? tr(`Imorgon · ${activeWd} ${activeDateShort}`, `Tomorrow · ${activeWd} ${activeDateShort}`)
        : activeDay.offset === -1
          ? tr(`Igår · ${activeWd} ${activeDateShort}`, `Yesterday · ${activeWd} ${activeDateShort}`)
          : `${activeWd} ${activeDateShort}`;

    const activePill = (() => {
      if (!activeDay.isPlanned) {
        if (activeDay.displayKind === 'both') {
          return { text: `✓ ${tr('Kondition + styrka', 'Cardio + strength')}`, cls: 'bg-[#88BC9E]/20 border-[#88BC9E]/40 text-[#DCEFE3]' };
        }
        if (activeDay.displayKind === 'cardio') {
          return { text: `✓ ${tr('Kondition klar', 'Cardio done')}`, cls: 'bg-[#7EB7CE]/15 border-[#7EB7CE]/35 text-[#DCEFF6]' };
        }
        if (activeDay.displayKind === 'strength') {
          return { text: `✓ ${tr('Styrka klar', 'Strength done')}`, cls: 'bg-[#E2AE72]/15 border-[#E2AE72]/35 text-[#F4D6B0]' };
        }
        if (activeDay.displayKind === 'light') {
          return { text: `✓ ${tr('Lättare pass klart', 'Lighter session done')}`, cls: 'bg-[#88BC9E]/20 border-[#88BC9E]/40 text-[#DCEFE3]' };
        }
        return { text: tr('Vilodag', 'Rest day'), cls: 'bg-white/[0.04] border-white/[0.08] text-white/60' };
      }
      if (activeDay.displayKind === 'cardio') {
        return {
          text: `${tr('Kondition', 'Cardio')} · ${activeDay.durationMin} min · ${stageShort(schedule.stageInfo)}`,
          cls: 'bg-[#7EB7CE]/15 border-[#7EB7CE]/35 text-[#DCEFF6]'
        };
      }
      if (activeDay.displayKind === 'strength') {
        const stName = strengthNameByDate[activeDay.date] || tr('Styrkepass', 'Strength session');
        return {
          text: `${tr('Styrka', 'Strength')} · ${stName}`,
          cls: 'bg-[#E2AE72]/15 border-[#E2AE72]/35 text-[#F4D6B0]'
        };
      }
      return {
        text: `${tr('Vilodag', 'Rest day')} · ${activeDay.reason === 'flare' ? tr('Återhämtning', 'Recovery') : tr('Vila & laddning', 'Rest & recharge')}`,
        cls: 'bg-white/[0.04] border-white/[0.08] text-white/60'
      };
    })();

    const symBadge = (sym) => {
      if (sym === 'ok') return { text: tr('Stabilt', 'Steady'), cls: 'bg-[#88BC9E]/15 text-[#DCEFE3]' };
      if (sym === 'mild') return { text: tr('Lätt', 'Mild'), cls: 'bg-[#E2AE72]/20 text-[#F4D6B0]' };
      if (sym === 'worse') return { text: tr('Sämre', 'Worse'), cls: 'bg-rose-500/20 text-rose-200' };
      return { text: tr('Oskattat', 'Unrated'), cls: 'bg-white/[0.07] text-white/55' };
    };

    const sessionLabel = (sess) => {
      if (sess.passName) return I18N ? I18N.txPassName(sess.passName) : sess.passName;
      if (sess.type === 'cardio') {
        const stInfo = sess.stage != null ? A.getStage(sess.stage) : null;
        return stInfo
          ? `${tr('Kondition', 'Cardio')} · ${stageShort(stInfo)}`
          : tr('Kondition', 'Cardio');
      }
      if (sess.type === 'strength') return tr('Styrka', 'Strength');
      return tr('Lättare pass', 'Lighter session');
    };

    const activeReason = isEn() ? activeDay.reasonEn : activeDay.reasonSv;
    const winLabel = activeDay.isFuture
      ? tr('7d-prognos', '7d forecast')
      : activeDay.isPlanned
        ? tr('7d hittills', '7d so far')
        : tr('7d-fönster', '7d window');
    const winRangeText = `${formatShortDayMonth(winStart)} – ${formatShortDayMonth(winEnd)}`;

    return (
      <section className="glass-card rounded-[22px] p-3.5 sm:p-4 mb-3 shrink-0 space-y-2.5">
        {/* Rubrik + veckonavigering */}
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-widest text-white/50 truncate">
              {tr('Schema & prognos', 'Schedule & forecast')}
            </div>
            <div className="text-[10.5px] font-mono text-white/60 tabular-nums">{rangeLabel}</div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              aria-label={tr('Föregående vecka', 'Previous week')}
              onClick={() => shiftWeek(-1)}
              className="glass-btn w-7 h-7 rounded-full flex items-center justify-center text-sm font-bold text-white/80 hover:bg-white/10 active:scale-95 transition-all"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={goToday}
              className={`px-2.5 h-7 rounded-full text-[10px] font-bold border transition-all active:scale-95 ${
                weekOffset === 0 && activeDay.isToday
                  ? 'bg-[#88BC9E]/20 border-[#88BC9E]/40 text-[#DCEFE3]'
                  : 'glass-btn text-white/80 hover:bg-white/10'
              }`}
            >
              {tr('Idag', 'Today')}
            </button>
            <button
              type="button"
              aria-label={tr('Nästa vecka', 'Next week')}
              disabled={weekOffset >= 0}
              onClick={() => shiftWeek(1)}
              className="glass-btn w-7 h-7 rounded-full flex items-center justify-center text-sm font-bold text-white/80 hover:bg-white/10 disabled:opacity-30 active:scale-95 transition-all"
            >
              ›
            </button>
          </div>
        </div>

        {/* Kompakt sammanfattningsrad */}
        <div className="flex items-baseline justify-between gap-2 px-0.5 text-[10px]">
          <span className="text-white/50 font-semibold">
            {weekOffset === 0 ? tr('Kommande 7d', 'Next 7d') : tr('Loggat i perioden', 'Logged in view')}
          </span>
          <span className="font-mono text-white/70 tabular-nums">{summaryText}</span>
        </div>

        {/* 3-veckors mån–sön-rutnät */}
        <div className="space-y-1">
          <div className="grid grid-cols-7 gap-1 px-0.5">
            {wdHeaders.map((wd) => (
              <div key={wd} className="text-center text-[9px] font-bold uppercase tracking-wider text-white/40">
                {wd}
              </div>
            ))}
          </div>
          {schedule.weeks.map((wk) => (
            <div key={wk.startDate} className="grid grid-cols-7 gap-1">
              {wk.days.map((d) => {
                const dt = parseLocalDateStr(d.date);
                const dayNum = dt.getDate();
                const monNum = dt.getMonth() + 1;
                const dateText = dayNum === 1 ? `${dayNum}/${monNum}` : `${dayNum}`;
                const isSelected = d.date === activeDay.date;
                const inWindow7 = d.date >= winStart && d.date <= winEnd;
                const showSymDot = !d.isPlanned && (d.worstSymptom === 'worse' || d.worstSymptom === 'mild');
                return (
                  <button
                    key={d.date}
                    type="button"
                    aria-pressed={isSelected}
                    aria-label={`${formatShortDayMonth(d.date)} · ${d.isPlanned ? tr('Prognos', 'Forecast') : tr('Loggat', 'Logged')}`}
                    onClick={() => setSelectedDate(d.date)}
                    className={`min-w-0 rounded-[11px] py-1.5 px-0.5 flex flex-col items-center justify-center gap-0.5 relative transition-all active:scale-95 ${dayTileClass(d)} ${
                      isSelected ? 'pt-day-selected z-10' : d.isToday ? 'pt-day-today' : ''
                    }`}
                  >
                    {showSymDot && (
                      <span
                        aria-hidden="true"
                        className={`w-1.5 h-1.5 rounded-full absolute top-1 right-1 ${
                          d.worstSymptom === 'worse' ? 'bg-rose-400' : 'bg-amber-300'
                        }`}
                      />
                    )}
                    <span className={`text-[9.5px] font-mono leading-none tabular-nums ${d.isToday ? 'font-black' : 'opacity-80'}`}>
                      {dateText}
                    </span>
                    <span className="text-[10.5px] font-extrabold leading-tight">
                      {dayCode(d)}
                    </span>
                    <span
                      aria-hidden="true"
                      className={`w-4 h-[2.5px] rounded-full mt-0.5 ${inWindow7 ? 'bg-[#88BC9E]' : 'bg-transparent'}`}
                    />
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        {/* Kompakt förklaring */}
        <div className="flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1 px-0.5 text-[9.5px] text-white/50">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-[3px] pt-day-cardio inline-block" />
              {tr('Kond', 'Cardio')}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-[3px] pt-day-strength inline-block" />
              {tr('Styrka', 'Str')}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-[3px] pt-day-sage inline-block" />
              {tr('Lätt', 'Light')}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-[3px] border border-dashed border-current opacity-75 inline-block" />
              {tr('Prognos', 'Forecast')}
            </span>
          </div>
          <span className="inline-flex items-center gap-1">
            <span className="w-3.5 h-[2.5px] rounded-full bg-[#88BC9E] inline-block" />
            {tr('7d-fönster', '7d window')}
          </span>
        </div>

        {/* Vald dag: detaljkort + 7-dagarsfönster */}
        <div className="rounded-[14px] bg-white/[0.04] border border-white/10 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[11.5px] font-bold text-white/95">{activeHeading}</span>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${activePill.cls}`}>
              {activePill.text}
            </span>
          </div>

          {activeDay.sessions.length > 0 && (
            <div className="space-y-1">
              {activeDay.sessions.map((sess, idx) => {
                const sb = sess.source === 'adapt' ? symBadge(sess.symptom) : null;
                return (
                  <div key={sess.id || `${activeDay.date}-${idx}`} className="flex items-center justify-between gap-2 text-[10.5px]">
                    <span className="text-white/80 truncate">
                      {sessionLabel(sess)}
                      {sess.minutes != null ? <span className="text-white/50 font-mono"> · {sess.minutes} min</span> : null}
                      {sess.gentle ? <span className="text-white/45"> · {tr('skonsamt', 'gentle')}</span> : null}
                    </span>
                    {sb ? (
                      <span className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${sb.cls}`}>
                        {sb.text}
                      </span>
                    ) : (
                      <span className="text-[9.5px] text-white/45 shrink-0">{tr('Loggat', 'Logged')}</span>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {activeReason && (
            <p className="text-[10.5px] text-white/60 leading-snug">{activeReason}</p>
          )}
          {!activeReason && activeDay.isPast && activeDay.sessions.length === 0 && (
            <p className="text-[10.5px] text-white/50 leading-snug">
              {tr('Vilodag — inget pass loggat.', 'Rest day — no session logged.')}
            </p>
          )}

          <div className="pt-2 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[10px]">
            <span className="inline-flex items-center gap-1.5 text-white/65">
              <span className="w-3 h-[2.5px] rounded-full bg-[#88BC9E] inline-block shrink-0" />
              <span className="font-semibold">{winLabel}</span>
              <span className="text-white/45 font-mono tabular-nums">({winRangeText})</span>
            </span>
            <span className="font-mono text-white/80 tabular-nums">
              {tr(
                `${win.cardio}/${win.cardioGoal} kond · ${win.strength}/${win.strengthGoal} styrka${win.light > 0 ? ` · +${win.light} lätt` : ''} · ${win.active}/${win.activeGoal} d`,
                `${win.cardio}/${win.cardioGoal} cardio · ${win.strength}/${win.strengthGoal} str${win.light > 0 ? ` · +${win.light} light` : ''} · ${win.active}/${win.activeGoal} d`
              )}
            </span>
          </div>
        </div>
      </section>
    );
  }

  // ---------- ADAPT HEMKORT (ZON 2) ----------
  function AdaptHomeCard({ adapt, chopState, recentHistory = null, activeProgram, onSwitchProgram, onSetup, onOpenProgram, onStartCardio, onStartGentleCardio, onStartIntervalCardio = null, onStartTrialCardio = null, onRemoveSession = null, onStartStrength, onStartGentleStrength = null, customPasses = [], onStartCustomStrength = null, onCreateCustomPass = null, onOpenStrengthSetup = null, onChangeLevel, strength, onContinueBase, onOpenCardio, onToggleStandingTrack, showStandingPrompt = false, onDismissStandingPrompt }) {
    const { state, today, actions } = adapt;
    const removeSession = onRemoveSession || actions.removeSession;
    const [showAltStrength, setShowAltStrength] = useState(false);
    const [showQuickRhr, setShowQuickRhr] = useState(false);
    const [showAltPanel, setShowAltPanel] = useState(false);
    const [showMoreMenu, setShowMoreMenu] = useState(false);
    const [showSymptomEdit, setShowSymptomEdit] = useState(false);
    const [earlyFeedback, setEarlyFeedback] = useState(null); // 'too_hard' | 'just_right' | 'easy' | null
    const latestEditRef = useRef(null);

    const info = A.getStage(state.stage);
    const target = A.targetFor(state);
    const readiness = useMemo(() => A.evaluateReadiness(state, today), [state, today]);
    const calibration = useMemo(() => (A.evaluateCalibration ? A.evaluateCalibration(state, today) : { active: false, phase: 'done' }), [state, today]);
    const stats = readiness.stats;
    const rec = useMemo(() => A.recommendToday(state, today, recentHistory), [state, today, recentHistory]);
    const sessionPreview = useMemo(() => A.buildCardioSession(state), [state]);
    const gentleOverride = useMemo(() => A.buildGentleOverride(state), [state]);
    const nextStageTrialOverride = useMemo(() => (A.buildNextStageTrialOverride ? A.buildNextStageTrialOverride(state) : null), [state]);
    const recPostureLabel = state.stage <= 2
      ? tr('bara liggande', 'lying only')
      : state.stage === 3
        ? tr('liggande + sittande', 'lying + seated')
        : tr('alla positioner', 'all postures');

    useEffect(() => {
      setShowAltStrength(false);
      setShowQuickRhr(false);
      setShowAltPanel(false);
      setShowMoreMenu(false);
      setShowSymptomEdit(false);
    }, [state.stage, rec.type]);

    const isRestOrDone = !!(state.started && (rec.type === 'rest' || rec.type === 'done'));
    const isStrengthPrimary = !!(state.started && rec.type === 'strength');

    const heroToneClass = isRestOrDone
      ? 'pt-hero-rest'
      : isStrengthPrimary
        ? 'pt-hero-strength'
        : 'pt-hero-cardio';

    const eyebrowColor = isRestOrDone
      ? 'pt-eyebrow-rest'
      : isStrengthPrimary
        ? 'pt-eyebrow-strength'
        : 'pt-eyebrow-cardio';

    const shell = (children) => (
      <section className={`nordic-hero ${heroToneClass} mb-2.5 shrink-0 rounded-[24px] p-3.5 sm:p-4 relative overflow-hidden`}>
        <div className="flex justify-between items-center gap-2 mb-2">
          {!state.started ? (
            <ProgramSwitchPill activeProgram={activeProgram} onSwitch={onSwitchProgram} />
          ) : (
            <span className={`text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.1em] truncate ${eyebrowColor}`}>
              {tr('Stegplan · Idag', "Posture-Step Plan · Today")}
            </span>
          )}
          {state.started && (
            <button
              type="button"
              onClick={onOpenProgram}
              className="pt-btn-soft text-[11px] font-semibold px-3 py-1 rounded-full transition-colors shrink-0"
            >
              {tr('Steg ›', 'Stages ›')}
            </button>
          )}
        </div>
        {children}
      </section>
    );

    if (!state.started) {
      return shell(
        <div className="space-y-3">
          <div>
            <h2 className="text-[16px] font-bold text-[#F4F1EA] mb-1">
              {tr('Stegbaserat program (ADaPT)', 'Step-based program (ADaPT)')}
            </h2>
            <p className="text-[12.5px] text-[#C8C3B9] leading-relaxed">
              {tr(
                'Skonsamt, symtomstyrt alternativ inspirerat av Utah ADaPT — utan fast kalender. Skiljer på liggande, halvlutad, sittande och stående, med ny pulszon efter din vilopuls i varje ställning (+15–20 bpm) eller RPE.',
                'Gentle, symptom-guided alternative inspired by Utah ADaPT — no rigid calendar. Separates supine, recumbent, seated, and standing stages, with a target zone based on your resting HR in each posture (+15–20 bpm) or RPE.'
              )}
            </p>
          </div>
          <p className="text-[11px] text-amber-200/90 bg-amber-500/10 border border-amber-400/25 rounded-[12px] px-3 py-2 leading-snug">
            <strong>{tr('Tips inför start:', 'Before starting:')}</strong>{' '}
            {tr(
              'Bestäm helst startställning och första dos tillsammans med läkare eller fysioterapeut. Appen är en digital anpassning och börjar med en lugn inkörningsvecka.',
              'Ideally decide your starting posture and initial dose together with a doctor or physiotherapist. The app is a digital adaptation and begins with a calm calibration week.'
            )}
          </p>
          {chopState && chopState.started && (
            <p className="text-[11px] text-[#A6D3B8] leading-snug">
              {tr('✓ Din CHOP-position sparas orörd — du kan byta fram och tillbaka när som helst.', '✓ Your CHOP progress stays saved — you can switch back and forth anytime.')}
            </p>
          )}
          <button
            type="button"
            onClick={onSetup}
            className="pt-btn-sage w-full py-3 rounded-[16px] font-bold text-[13px] tracking-wide active:scale-[0.98] transition-all"
          >
            {tr('Kom igång med ADaPT', 'Get started with ADaPT')}
          </button>
          {ProtocolReferencesCard && <ProtocolReferencesCard compact highlight="adapt" />}
        </div>
      );
    }

    const altStrengthItems = [];
    if (strength) {
      if (strength.sameSlot) {
        altStrengthItems.push({
          id: strength.sameSlot.id,
          label: tr(`${strength.sameSlot.label} i stället`, `${I18N ? I18N.txPassName(strength.sameSlot.label) : strength.sameSlot.label} instead`)
        });
      }
      const alt = strength.otherSlot || strength.other;
      if (alt) {
        altStrengthItems.push({
          id: alt.id,
          label: tr(`Kör ${alt.label}`, `Do ${I18N ? I18N.txPassName(alt.label) : alt.label}`)
        });
      }
      if (strength.showPass2 !== false) {
        altStrengthItems.push({ id: 'pass2', label: 'Pass 2' });
      }
    }
    const extraCustomPasses = (customPasses || []).filter(cp => cp && (!strength || cp.id !== strength.next.id) && !altStrengthItems.some(item => item.id === cp.id));

    const cardioCount7 = Math.max(stats.cardioDays, rec.cardioDays7 || 0);
    const strengthCount7 = Math.max(stats.strengthDays, rec.strengthDays7 || 0);
    const cardioPct = Math.min(100, Math.round((cardioCount7 / stats.cardioGoal) * 100));
    const strengthPct = Math.min(100, Math.round((strengthCount7 / stats.strengthGoal) * 100));
    const intervalOverride = useMemo(() => (A.buildIntervalOverride ? A.buildIntervalOverride(state) : null), [state]);
    const intervalPreview = useMemo(() => (intervalOverride && state.stage >= 1 && !state.pacingMode ? A.buildCardioSession(state, intervalOverride) : null), [state, intervalOverride]);
    const splitLabel = sessionPreview.sessionMode === 'interval'
      ? tr('Intervaller', 'Intervals')
      : sessionPreview.microPreset
        ? tr('Mikroblock', 'Micro-bouts')
        : `${state.durationMin} min`;
    const splitDetail = sessionPreview.sessionMode === 'interval'
      ? tr(`${sessionPreview.intervalReps}×${sessionPreview.intervalWorkMin} min + vila`, `${sessionPreview.intervalReps}×${sessionPreview.intervalWorkMin} min + rest`)
      : sessionPreview.microPreset
        ? tr(`${sessionPreview.microReps}×${sessionPreview.microWorkSec} s + ${sessionPreview.microRestSec} s vila`, `${sessionPreview.microReps}×${sessionPreview.microWorkSec} s + ${sessionPreview.microRestSec} s rest`)
        : sessionPreview.splitBlocks > 1
          ? tr(`${sessionPreview.splitBlocks} block`, `${sessionPreview.splitBlocks} blocks`)
          : tr('I sträck', 'Steady');
    const strengthLabel = strength ? (I18N ? I18N.txPassName(strength.next.label) : strength.next.label) : 'Pass 2';
    const strengthMinutes = strength ? strength.next.minutes : 25;
    const recReason = isEn() ? rec.reasonEn : rec.reasonSv;
    const tomorrowLabel = rec.tomorrowType === 'strength'
      ? tr('Styrka', 'Strength')
      : rec.tomorrowType === 'cardio'
        ? tr('Kondition', 'Cardio')
        : rec.tomorrowType === 'rest'
          ? tr('Vilodag', 'Rest day')
          : null;

    const latestEdit = stats.latestEditable;
    const todayLogs = (state.log || []).filter(item => item && String(item.date).slice(0, 10) === today);
    const todayStrengthLog = todayLogs.find(item => item.type === 'strength') || null;
    const latestEditAge = latestEdit ? A.diffDays(latestEdit.date, today) : null;
    const latestAgeText = latestEditAge == null
      ? ''
      : (latestEditAge === 0 ? tr('idag', 'today') : latestEditAge === 1 ? tr('igår', 'yesterday') : tr(`för ${latestEditAge} d sen`, `${latestEditAge}d ago`));

    const gentleStageShort = gentleOverride.stage < state.stage ? stageShort(A.getStage(gentleOverride.stage)) : null;
    const renderCardioBlock = (isPrimary) => (
      <div className={isPrimary ? 'pt-3 border-t border-white/[0.08]' : `rounded-[18px] p-3.5 ${stats.cardioDoneToday ? 'bg-[#88BC9E]/10' : 'bg-white/[0.04]'}`}>
        <div className="flex items-center justify-between gap-2 mb-1">
          <div className="flex items-center gap-2 min-w-0">
            <span className={`text-[10px] font-bold uppercase tracking-[0.08em] px-2.5 py-0.5 rounded-full shrink-0 ${isPrimary ? 'pt-pill-fjord' : 'bg-[#7EB7CE]/15 text-[#C5E3EF]'}`}>
              {isPrimary ? `★ ${tr('Kondition idag', 'Cardio today')}` : tr('Kondition', 'Cardio')}
            </span>
            <span className="text-[14px] font-bold text-[#F4F1EA] truncate">{splitLabel}</span>
          </div>
          <span className="text-[11px] font-mono text-[#A6A198] shrink-0 tabular-nums">~{sessionPreview.day.cardio.totalMin} min</span>
        </div>
        {isPrimary && recReason && (
          <p className="text-[11.5px] text-[#C8C3B9] leading-snug mb-1">{recReason}</p>
        )}
        <p className="text-[10.5px] text-[#A6A198] leading-snug mb-3">
          {splitDetail} · {tr(`Uppvärmning ${state.warmupMin} min · Nedvarvning ${state.cooldownMin} min`, `Warm-up ${state.warmupMin} min · Cool-down ${state.cooldownMin} min`)}
          {stats.cardioDoneToday ? ` · ${tr('✓ Klart idag', '✓ Done today')}` : ''}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onStartCardio}
            className="pt-btn-fjord flex-1 py-3 px-3 rounded-[16px] font-bold text-[12.5px] sm:text-[13px] tracking-wide active:scale-[0.98] transition-all whitespace-nowrap"
          >
            {stats.cardioDoneToday ? tr('▶ Extra pass', '▶ Extra cardio') : tr('▶ Starta kondition', '▶ Start cardio')}
          </button>
          {isPrimary ? (
            <button
              type="button"
              aria-expanded={showMoreMenu}
              onClick={() => setShowMoreMenu(v => !v)}
              className="pt-btn-soft px-3.5 py-3 rounded-[16px] font-semibold text-[12px] active:scale-[0.98] transition-all shrink-0"
            >
              {showMoreMenu ? tr('Fler ▴', 'More ▴') : tr('Fler ▾', 'More ▾')}
            </button>
          ) : (
            <div className="inline-flex items-center rounded-[14px] bg-white/[0.06] border border-white/10 shrink-0">
              <button
                type="button"
                aria-label={tr('Minska tid', 'Decrease time')}
                disabled={state.durationMin <= A.BOUNDS.durMin}
                onClick={() => actions.setDuration(state.durationMin - (state.durationMin > 10 ? 2 : 1))}
                className="w-8 h-11 text-sm font-bold text-white/70 hover:text-white disabled:opacity-25"
              >−</button>
              <span className="text-[10.5px] font-mono font-bold text-white/85 px-1 text-center tabular-nums whitespace-nowrap">{state.durationMin} min</span>
              <button
                type="button"
                aria-label={tr('Öka tid', 'Increase time')}
                disabled={state.durationMin >= A.BOUNDS.durMax}
                onClick={() => actions.setDuration(state.durationMin + (state.durationMin >= 10 ? 2 : 1))}
                className="w-8 h-11 text-sm font-bold text-white/70 hover:text-white disabled:opacity-25"
              >+</button>
            </div>
          )}
        </div>

        {isPrimary && showMoreMenu && (
          <div className="mt-2.5 rounded-[16px] bg-slate-950/60 border border-white/12 p-2 space-y-1">
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[11px] bg-white/[0.03]">
              <span className="text-[11px] font-medium text-[#C8C3B9]">{tr('Tid i målzon', 'Time in zone')}</span>
              <div className="inline-flex items-center rounded-[10px] bg-white/[0.06] border border-white/10 shrink-0">
                <button
                  type="button"
                  aria-label={tr('Minska tid', 'Decrease time')}
                  disabled={state.durationMin <= A.BOUNDS.durMin}
                  onClick={() => actions.setDuration(state.durationMin - (state.durationMin > 10 ? 2 : 1))}
                  className="w-7 h-7 text-xs font-bold text-white/75 hover:text-white disabled:opacity-25"
                >−</button>
                <span className="text-[10.5px] font-mono font-bold text-white/90 px-1.5 tabular-nums whitespace-nowrap">{state.durationMin} min</span>
                <button
                  type="button"
                  aria-label={tr('Öka tid', 'Increase time')}
                  disabled={state.durationMin >= A.BOUNDS.durMax}
                  onClick={() => actions.setDuration(state.durationMin + (state.durationMin >= 10 ? 2 : 1))}
                  className="w-7 h-7 text-xs font-bold text-white/75 hover:text-white disabled:opacity-25"
                >+</button>
              </div>
            </div>

            {!stats.cardioDoneToday && (
              <button
                type="button"
                onClick={() => {
                  actions.recordSession({
                    type: 'cardio',
                    minutes: sessionPreview.day.cardio.totalMin,
                    workMinutes: state.durationMin,
                    continuous: state.splitBlocks === 1 && state.sessionMode === 'steady',
                    symptom: 'ok'
                  });
                  setShowMoreMenu(false);
                }}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[11px] hover:bg-white/[0.08] text-[11.5px] text-[#DCEFE3] font-semibold transition-colors text-left"
              >
                <span>✓ {tr('Klarmarkera konditionspasset', 'Mark cardio done')}</span>
                <span className="text-[10px] text-white/45 font-normal shrink-0">{state.durationMin} min</span>
              </button>
            )}

            {onStartGentleCardio && (state.stage > 0 || state.durationMin > 4) && (
              <button
                type="button"
                onClick={() => { setShowMoreMenu(false); onStartGentleCardio(gentleOverride); }}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[11px] hover:bg-white/[0.08] text-[11.5px] text-[#E8E4DC] transition-colors text-left"
              >
                <span>
                  {tr('Skonsamt pass', 'Gentle session')} · <span className="text-[#C8C3B9]">{gentleOverride.durationMin} min{gentleStageShort ? ` · ${gentleStageShort}` : ''}</span>
                </span>
                <span className="text-[10px] font-bold text-[#B8DFC8] shrink-0">{tr('Tung dag ›', 'Rough day ›')}</span>
              </button>
            )}

            {onStartIntervalCardio && intervalPreview && state.stage >= 1 && !state.pacingMode && state.sessionMode !== 'interval' && state.durationMin >= 8 && target.step >= info.maxStep && (
              <button
                type="button"
                onClick={() => { setShowMoreMenu(false); onStartIntervalCardio(intervalOverride); }}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[11px] hover:bg-amber-500/[0.12] text-[11.5px] text-amber-100 transition-colors text-left"
              >
                <span>
                  {tr('Enstaka intervallpass', 'One-off intervals')} · <span className="font-mono">{intervalPreview.intervalReps}×{intervalPreview.intervalWorkMin} min</span>
                </span>
                <span className="text-[10px] font-bold text-amber-200 shrink-0">{tr('Starta ›', 'Start ›')}</span>
              </button>
            )}

            {onStartTrialCardio && nextStageTrialOverride && !state.pacingMode && !state.maintenanceMode && target.step >= Math.max(1, info.maxStep - 1) && (
              <button
                type="button"
                onClick={() => { setShowMoreMenu(false); onStartTrialCardio(nextStageTrialOverride); }}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[11px] hover:bg-[#7EB7CE]/[0.12] text-[11.5px] text-[#DCEFF6] transition-colors text-left"
              >
                <span>
                  {tr('Prova nästa ställning', 'Try next posture')} · <span className="text-white/80">{nextStageTrialOverride.durationMin} min · {stageShort(A.getStage(nextStageTrialOverride.stage))}</span>
                </span>
                <span className="text-[10px] font-bold text-[#BFE2EE] shrink-0">{tr('Testa ›', 'Try ›')}</span>
              </button>
            )}

            <div className="pt-1 mt-1 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() => { setShowAltPanel(true); setShowMoreMenu(false); }}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[11px] hover:bg-white/[0.08] text-[11.5px] text-[#F4D6B0] font-semibold transition-colors text-left"
              >
                <span className="truncate">{tr(`Styrka i stället · ${strengthLabel}`, `Strength instead · ${strengthLabel}`)}</span>
                <span className="text-[10px] shrink-0">›</span>
              </button>
            </div>
          </div>
        )}

        {!isPrimary && (
          <>
            {onStartIntervalCardio && intervalPreview && state.stage >= 1 && !state.pacingMode && state.sessionMode !== 'interval' && state.durationMin >= 8 && target.step >= info.maxStep && (
              <button
                type="button"
                onClick={() => onStartIntervalCardio(intervalOverride)}
                className="mt-2 w-full flex items-center justify-between gap-2 px-3 py-2 rounded-[12px] bg-amber-500/[0.08] border border-amber-400/20 hover:bg-amber-500/[0.15] text-[10.5px] text-amber-100/90 transition-colors text-left"
              >
                <span>
                  {tr('Enstaka intervallpass', 'One-off intervals')}: <strong className="text-amber-50 font-semibold">{intervalPreview.intervalReps}×{intervalPreview.intervalWorkMin} min</strong>
                </span>
                <span className="text-[10px] font-bold text-amber-200 shrink-0">{tr('Starta ›', 'Start ›')}</span>
              </button>
            )}
            {onStartTrialCardio && nextStageTrialOverride && !state.pacingMode && !state.maintenanceMode && target.step >= Math.max(1, info.maxStep - 1) && (
              <button
                type="button"
                onClick={() => onStartTrialCardio(nextStageTrialOverride)}
                className="mt-2 w-full flex items-center justify-between gap-2 px-3 py-2 rounded-[12px] bg-[#7EB7CE]/[0.08] border border-[#7EB7CE]/20 hover:bg-[#7EB7CE]/[0.15] text-[10.5px] text-[#DCEFF6] transition-colors text-left"
              >
                <span>
                  {tr('Prova nästa ställning', 'Try next posture')}: <strong className="text-white font-semibold">{nextStageTrialOverride.durationMin} min · {stageShort(A.getStage(nextStageTrialOverride.stage))}</strong>
                </span>
                <span className="text-[10px] font-bold text-[#BFE2EE] shrink-0">{tr('Testa ›', 'Try ›')}</span>
              </button>
            )}
            {onStartGentleCardio && (state.stage > 0 || state.durationMin > 4) && (
              <button
                type="button"
                onClick={() => onStartGentleCardio(gentleOverride)}
                className="mt-2.5 w-full flex items-center justify-between gap-2 px-3 py-2 rounded-[12px] bg-white/[0.04] border border-white/[0.08] hover:bg-white/[0.08] text-[10.5px] text-[#C8C3B9] transition-colors text-left"
              >
                <span>
                  {tr('Skonsamt pass', 'Gentle session')}: <strong className="text-[#F4F1EA] font-semibold">{gentleOverride.durationMin} min{gentleStageShort ? ` · ${gentleStageShort}` : ''}</strong>
                </span>
                <span className="text-[10px] font-bold text-[#B8DFC8] shrink-0">{tr('Tung dag ›', 'Rough day ›')}</span>
              </button>
            )}
          </>
        )}
      </div>
    );

    const renderStrengthBlock = (isPrimary) => (
      <div className={isPrimary ? 'pt-3 border-t border-white/[0.08]' : `rounded-[18px] p-3.5 ${stats.strengthDoneToday ? 'bg-[#88BC9E]/10' : 'bg-white/[0.04]'}`}>
        <div className="flex items-center justify-between gap-2 mb-1">
          <div className="flex items-center gap-2 min-w-0">
            <span className={`text-[10px] font-bold uppercase tracking-[0.08em] px-2.5 py-0.5 rounded-full shrink-0 ${isPrimary ? 'pt-pill-sand' : 'bg-[#E2AE72]/20 text-[#F4D6B0]'}`}>
              {isPrimary ? `★ ${tr('Styrka idag', 'Strength today')}` : tr('Styrka', 'Strength')}
            </span>
            <span className="text-[14px] font-bold text-[#F4F1EA] truncate">{strengthLabel}</span>
          </div>
          <span className="text-[11px] font-mono text-[#A6A198] shrink-0 tabular-nums">~{strengthMinutes} min</span>
        </div>
        {isPrimary && recReason && (
          <p className="text-[11.5px] text-[#C8C3B9] leading-snug mb-1.5">{recReason}</p>
        )}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 mb-2.5">
          {target.strengthMax && !target.useRpe && (
            <span className="text-[10.5px] text-[#A6A198] leading-snug">
              {tr(`Pulstak <${target.strengthMax} bpm`, `HR cap <${target.strengthMax} bpm`)}
            </span>
          )}
          {state.stage <= 3 && (
            <button
              type="button"
              role="switch"
              aria-checked={!!state.autoMatchStrengthPostures}
              onClick={() => actions.setAutoMatchStrengthPostures(!state.autoMatchStrengthPostures)}
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border transition-colors ${
                state.autoMatchStrengthPostures
                  ? 'bg-[#88BC9E]/15 border-[#88BC9E]/35 text-[#B8DFC8]'
                  : 'bg-white/[0.04] border-white/10 text-[#A6A198] hover:text-[#F4F1EA]'
              }`}
            >
              <span>{state.autoMatchStrengthPostures ? '✓' : '○'}</span>
              <span>
                {state.autoMatchStrengthPostures
                  ? tr(`Positioner: ${recPostureLabel}`, `Postures: ${recPostureLabel}`)
                  : tr(`Matcha positioner (${recPostureLabel})`, `Match postures (${recPostureLabel})`)}
              </span>
            </button>
          )}
        </div>
        {StrengthLevelSlider && onChangeLevel && strength && strength.level != null && !stats.strengthDoneToday && (
          <StrengthLevelSlider
            level={strength.level}
            onChange={onChangeLevel}
            nextLabel={strength.next.trackLabel || tr('Helkropp', 'Full body')}
            className="mb-3"
          />
        )}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => onStartStrength(strength ? strength.next.id : 'pass2')}
            className={`pt-btn-sand flex-1 ${isPrimary ? 'py-3 text-[13px]' : 'py-2.5 text-[12.5px]'} rounded-[16px] font-bold tracking-wide active:scale-[0.98] transition-all`}
          >
            {stats.strengthDoneToday ? tr('✓ Klar idag · Kör igen', '✓ Done today · Do again') : tr('▶ Starta styrka', '▶ Start strength')}
          </button>
          {isPrimary ? (
            <button
              type="button"
              aria-expanded={showMoreMenu}
              onClick={() => setShowMoreMenu(v => !v)}
              className="pt-btn-soft px-3.5 py-3 rounded-[16px] font-semibold text-[12px] active:scale-[0.98] transition-all shrink-0"
            >
              {showMoreMenu ? tr('Fler ▴', 'More ▴') : tr('Fler ▾', 'More ▾')}
            </button>
          ) : !stats.strengthDoneToday ? (
            <button
              type="button"
              onClick={() => actions.recordSession({ type: 'strength', minutes: strengthMinutes, passName: strength ? strength.next.label : 'Styrka', symptom: 'ok' })}
              className="pt-btn-soft px-3.5 py-2.5 rounded-[16px] font-semibold text-[12px] active:scale-[0.98] transition-all shrink-0"
            >
              {tr('✓ Klar', '✓ Done')}
            </button>
          ) : todayStrengthLog ? (
            <button
              type="button"
              onClick={() => removeSession(todayStrengthLog.id)}
              className="pt-btn-soft px-3.5 py-2.5 rounded-[16px] font-semibold text-[12px] active:scale-[0.98] transition-all shrink-0"
            >
              {tr('↩ Ångra', '↩ Undo')}
            </button>
          ) : null}
        </div>

        {isPrimary && showMoreMenu && (
          <div className="mt-2.5 rounded-[16px] bg-slate-950/60 border border-white/12 p-2 space-y-1">
            {!stats.strengthDoneToday && (
              <button
                type="button"
                onClick={() => {
                  actions.recordSession({ type: 'strength', minutes: strengthMinutes, passName: strength ? strength.next.label : 'Styrka', symptom: 'ok' });
                  setShowMoreMenu(false);
                }}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[11px] hover:bg-white/[0.08] text-[11.5px] text-[#DCEFE3] font-semibold transition-colors text-left"
              >
                <span>✓ {tr('Klarmarkera passet', 'Mark workout done')}</span>
                <span className="text-[10px] text-white/45 font-normal shrink-0">{strengthLabel}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => { setShowAltPanel(true); setShowMoreMenu(false); }}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[11px] hover:bg-white/[0.08] text-[11.5px] text-[#C5E3EF] font-semibold transition-colors text-left"
            >
              <span className="truncate">{tr(`Kondition i stället · ${state.durationMin} min`, `Cardio instead · ${state.durationMin} min`)}</span>
              <span className="text-[10px] shrink-0">›</span>
            </button>

            {onStartGentleStrength && (
              <button
                type="button"
                onClick={() => { setShowMoreMenu(false); onStartGentleStrength(strength ? strength.next.id : 'chopOrigA'); }}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[11px] hover:bg-white/[0.08] text-[11.5px] text-[#E8E4DC] transition-colors text-left"
              >
                <span>
                  {tr('Skonsam styrka', 'Gentle strength')} · <span className="text-[#C8C3B9]">{strength && strength.gentleMinutes ? `~${strength.gentleMinutes} min · ` : ''}{tr('Liggande · 1 set', 'Lying · 1 set')}</span>
                </span>
                <span className="text-[10px] font-bold text-[#F4D6B0] shrink-0">{tr('Tung dag ›', 'Rough day ›')}</span>
              </button>
            )}

            {(altStrengthItems.length > 0 || (onStartCustomStrength && extraCustomPasses.length > 0) || onCreateCustomPass || onOpenStrengthSetup || (onToggleStandingTrack && strength && strength.isStandingTrack)) && (
              <div className="pt-1.5 mt-1 border-t border-white/[0.08] px-1.5 pb-0.5 space-y-1.5">
                <div className="text-[9.5px] font-bold uppercase tracking-wider text-white/45 px-1">
                  {tr('Annat styrkepass', 'Other strength workout')}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {altStrengthItems.map(item => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => { setShowMoreMenu(false); onStartStrength(item.id); }}
                      className="pt-btn-soft px-3 py-1.5 rounded-full text-[11px] font-semibold transition-colors"
                    >
                      {item.label} ›
                    </button>
                  ))}
                  {onStartCustomStrength && extraCustomPasses.map(cp => (
                    <button
                      key={cp.id}
                      type="button"
                      onClick={() => { setShowMoreMenu(false); onStartCustomStrength(cp); }}
                      className="pt-btn-soft px-3 py-1.5 rounded-full text-[11px] font-semibold text-[#E8C08E] border border-[#E2AE72]/25 transition-colors"
                    >
                      {cp.name} ›
                    </button>
                  ))}
                  {onCreateCustomPass && (
                    <button
                      type="button"
                      onClick={() => { setShowMoreMenu(false); onCreateCustomPass(); }}
                      className="px-3 py-1.5 rounded-full text-[11px] font-semibold bg-white/[0.04] border border-dashed border-white/20 text-white/75 hover:bg-white/[0.08] transition-colors"
                    >
                      {tr('+ Skapa eget pass', '+ Create own workout')}
                    </button>
                  )}
                  {onOpenStrengthSetup && (
                    <button
                      type="button"
                      onClick={() => { setShowMoreMenu(false); onOpenStrengthSetup(); }}
                      className="px-3 py-1.5 rounded-full text-[11px] font-semibold bg-white/[0.04] border border-white/15 text-[#C8C3B9] hover:text-[#F4F1EA] hover:bg-white/[0.08] transition-colors"
                    >
                      {tr('⚙ Styrkeupplägg ›', '⚙ Strength setup ›')}
                    </button>
                  )}
                  {onToggleStandingTrack && strength && strength.isStandingTrack && (
                    <button
                      type="button"
                      onClick={() => { setShowMoreMenu(false); onToggleStandingTrack(); }}
                      className="px-3 py-1.5 rounded-full text-[10.5px] font-semibold bg-amber-400/15 border border-amber-300/35 text-amber-100 hover:bg-amber-400/25 transition-colors"
                    >
                      {tr('⇄ Golv & sittande', '⇄ Floor & seated')}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {!isPrimary && (
          <>
            {onStartGentleStrength && (
              <button
                type="button"
                onClick={() => onStartGentleStrength(strength ? strength.next.id : 'chopOrigA')}
                className="mt-2.5 w-full flex items-center justify-between gap-2 px-3 py-2 rounded-[12px] bg-white/[0.04] border border-white/[0.08] hover:bg-white/[0.08] text-[10.5px] text-[#C8C3B9] transition-colors text-left"
              >
                <span>
                  {tr('Skonsam styrka', 'Gentle strength')}: <strong className="text-[#F4F1EA] font-semibold">{strength && strength.gentleMinutes ? `~${strength.gentleMinutes} min · ` : ''}{tr('Liggande · 1 set', 'Lying · 1 set')}</strong>
                </span>
                <span className="text-[10px] font-bold text-[#F4D6B0] shrink-0">
                  {(state.stage === 0 || state.pacingMode) ? tr('Förfas / tung dag ›', 'Pre / rough day ›') : tr('Tung dag ›', 'Rough day ›')}
                </span>
              </button>
            )}
            {onToggleStandingTrack && strength && strength.isStandingTrack && (
              <div className="mt-2">
                <button
                  type="button"
                  onClick={onToggleStandingTrack}
                  className="px-3 py-1 rounded-full text-[10.5px] font-semibold bg-amber-400/15 border border-amber-300/35 text-amber-100 hover:bg-amber-400/25 transition-colors"
                >
                  {tr('⇄ Byt tillbaka till golv & sittande', '⇄ Switch back to Floor & seated')}
                </button>
              </div>
            )}
            {(altStrengthItems.length > 0 || (onStartCustomStrength && extraCustomPasses.length > 0) || onCreateCustomPass || onOpenStrengthSetup) && (
              <div className="mt-2">
                <button
                  type="button"
                  aria-expanded={showAltStrength}
                  onClick={() => setShowAltStrength(v => !v)}
                  className="text-[11px] font-medium text-[#A6A198] hover:text-[#F4F1EA] transition-colors"
                >
                  {showAltStrength ? tr('Dölj alternativ ▴', 'Hide alternatives ▴') : tr('Byt styrkepass ▾', 'Switch strength workout ▾')}
                </button>
                {showAltStrength && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {altStrengthItems.map(item => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onStartStrength(item.id)}
                        className="pt-btn-soft px-3 py-1.5 rounded-full text-[11px] font-semibold transition-colors"
                      >
                        {item.label} ›
                      </button>
                    ))}
                    {onStartCustomStrength && extraCustomPasses.map(cp => (
                      <button
                        key={cp.id}
                        type="button"
                        onClick={() => onStartCustomStrength(cp)}
                        className="pt-btn-soft px-3 py-1.5 rounded-full text-[11px] font-semibold text-[#E8C08E] border border-[#E2AE72]/25 transition-colors"
                      >
                        {cp.name} ›
                      </button>
                    ))}
                    {onCreateCustomPass && (
                      <button
                        type="button"
                        onClick={onCreateCustomPass}
                        className="px-3 py-1.5 rounded-full text-[11px] font-semibold bg-white/[0.04] border border-dashed border-white/20 text-white/75 hover:bg-white/[0.08] transition-colors"
                      >
                        {tr('+ Skapa eget pass', '+ Create own workout')}
                      </button>
                    )}
                    {onOpenStrengthSetup && (
                      <button
                        type="button"
                        onClick={onOpenStrengthSetup}
                        className="px-3 py-1.5 rounded-full text-[11px] font-semibold bg-white/[0.04] border border-white/15 text-[#C8C3B9] hover:text-[#F4F1EA] hover:bg-white/[0.08] transition-colors"
                      >
                        {tr('⚙ Styrkeupplägg ›', '⚙ Strength setup ›')}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    );

    return shell(
      <div className="space-y-2">
        {/* Stegrubrik + nivåprickar + mål-chips på en ren, kompakt yta */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[16px] font-bold text-[#F4F1EA] leading-tight truncate">{stageName(info)}</div>
            <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
              <span className="inline-flex items-center gap-1.5 text-[10px] px-2.5 py-0.5 rounded-full font-medium bg-[#7EB7CE]/15 text-[#DCEFF6]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#7EB7CE]" />
                <span className="font-mono font-semibold text-[#E8E4DC] tabular-nums">
                  {fmtTarget(target)}
                </span>
              </span>
              {!state.useRpe && (target.hasRestingHr || readiness.status !== 'needs_rhr' || showQuickRhr) && (
                <button
                  type="button"
                  onClick={() => setShowQuickRhr(v => !v)}
                  className={`inline-flex items-center gap-1 text-[10px] px-2.5 py-0.5 rounded-full font-medium transition-colors ${
                    target.hasRestingHr
                      ? 'bg-white/[0.06] text-[#C8C3B9] hover:bg-white/[0.12]'
                      : 'bg-[#E2AE72]/20 text-[#F4D6B0] hover:bg-[#E2AE72]/30'
                  }`}
                >
                  <span>♥</span>
                  <span>
                    {target.hasRestingHr
                      ? tr(`Vilopuls ${target.restingHr}`, `Rest HR ${target.restingHr}`)
                      : tr('Mät vilopuls ›', 'Measure rest HR ›')}
                  </span>
                </button>
              )}
            </div>
          </div>
          {state.pacingMode ? (
            <div className="flex flex-col items-end shrink-0 pt-0.5">
              <span className="pt-pill-sage text-[9.5px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full">
                {tr('Pacing', 'Pacing')}
              </span>
              <span className="text-[9.5px] text-[#A6A198] mt-1">
                {tr('Upptrappning pausad', 'Escalation paused')}
              </span>
            </div>
          ) : state.maintenanceMode ? (
            <div className="flex flex-col items-end shrink-0 pt-0.5">
              <span className="pt-pill-sage text-[9.5px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full">
                {tr('Underhåll', 'Maintenance')}
              </span>
              <span className="text-[9.5px] text-[#A6A198] mt-1">
                {tr(`Steg ${state.stage}`, `Stage ${state.stage}`)}
              </span>
            </div>
          ) : (
            <div className="flex flex-col items-end shrink-0 pt-0.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#B8DFC8]">
                {tr(`Nivå ${target.step + 1}/${target.maxStep + 1}`, `Lvl ${target.step + 1}/${target.maxStep + 1}`)}
              </span>
              <div className="flex gap-1 mt-1" aria-hidden="true">
                {Array.from({ length: target.maxStep + 1 }, (_, i) => (
                  <span key={i} className={`h-1.5 rounded-full transition-all ${i <= target.step ? 'w-3 bg-[#88BC9E]' : 'w-1.5 bg-white/15'}`} />
                ))}
              </div>
              <span className="text-[9.5px] font-mono text-[#A6A198] mt-1 tabular-nums">
                {stats.qualifyingDays}/{stats.requiredQualifyingDays} · {info.goalMin} min
              </span>
            </div>
          )}
        </div>

        {showQuickRhr && (
          <RestingHrMeasurer
            stageId={state.stage}
            initialValue={target.restingHr}
            state={state}
            onSave={(bpm) => { actions.setRestingHr(state.stage, bpm); setShowQuickRhr(false); }}
            onCancel={() => setShowQuickRhr(false)}
          />
        )}

        {/* 7-dagars progress */}
        {(() => {
          const bars = (
            <>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-[12px] bg-white/[0.04] px-2.5 py-1.5">
                  <div className="flex justify-between items-baseline text-[10px] mb-1">
                    <span className="text-[#A6A198] font-semibold">{tr('Kondition · 7d', 'Cardio · 7d')}</span>
                    <span className="font-mono font-bold text-[#C5E3EF] tabular-nums">{cardioCount7}/{stats.cardioGoal}</span>
                  </div>
                  <div className="h-1 rounded-full bg-white/10 overflow-hidden">
                    <div className="h-full bg-[#7EB7CE] rounded-full transition-all" style={{ width: `${cardioPct}%` }} />
                  </div>
                </div>
                <div className="rounded-[12px] bg-white/[0.04] px-2.5 py-1.5">
                  <div className="flex justify-between items-baseline text-[10px] mb-1">
                    <span className="text-[#A6A198] font-semibold">{tr('Styrka · 7d', 'Strength · 7d')}</span>
                    <span className="font-mono font-bold text-[#F4D6B0] tabular-nums">{strengthCount7}/{stats.strengthGoal}</span>
                  </div>
                  <div className="h-1 rounded-full bg-white/10 overflow-hidden">
                    <div className="h-full bg-[#E2AE72] rounded-full transition-all" style={{ width: `${strengthPct}%` }} />
                  </div>
                </div>
              </div>
              {(rec.lightDays7 || 0) > 0 && (
                <div className="flex items-center justify-between text-[10px] text-[#A6A198] px-1 mt-1">
                  <span>
                    {tr(
                      `+ ${rec.lightDays7} lättare pass räknas in i veckans belastning`,
                      `+ ${rec.lightDays7} lighter ${rec.lightDays7 === 1 ? 'session' : 'sessions'} counted in weekly load`
                    )}
                  </span>
                  <span className="font-mono font-semibold text-[#D6D1C8] tabular-nums">
                    {rec.activeDays7}/{rec.activeGoal || stats.activeGoal || 5} {tr('d', 'd')}
                  </span>
                </div>
              )}
            </>
          );
          if (!onOpenProgram) return bars;
          return (
            <button
              type="button"
              onClick={() => onOpenProgram('forecast')}
              aria-label={tr('Visa schema och 7-dagarsfönster', 'View schedule and 7-day window')}
              className="w-full text-left rounded-[14px] transition-opacity hover:opacity-90 active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#88BC9E]/60"
            >
              {bars}
            </button>
          );
        })()}

        {/* Inkörningsvecka & tidiga check-ins */}
        {(calibration.active || earlyFeedback) && (() => {
          const prevStageInfo = state.stage > 0 ? A.getStage(state.stage - 1) : null;
          const shorterMin = Math.max(A.BOUNDS.durMin, Math.min(state.durationMin - 2, Math.round(state.durationMin * 0.6)));
          const showEarly = earlyFeedback != null || calibration.phase === 'early_checkin';
          const showWeek = !earlyFeedback && calibration.phase === 'week_checkin';
          if (showEarly) {
            return (
              <div className="rounded-[14px] bg-[#7EB7CE]/12 border border-[#7EB7CE]/30 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#C5E3EF]">
                    {tr('Inkörningsvecka · Tidig avstämning', 'Calibration week · Early check-in')}
                  </span>
                  {!earlyFeedback && (
                    <button
                      type="button"
                      onClick={() => actions.skipCalibration()}
                      className="text-[9.5px] text-white/45 hover:text-white/80"
                    >
                      {tr('Hoppa över', 'Skip')}
                    </button>
                  )}
                </div>
                {!earlyFeedback ? (
                  <>
                    <p className="text-[11px] text-[#E8E4DC] leading-snug">
                      {tr(
                        'Hur kändes startnivån efter ditt senaste pass? Det är helt normalt att behöva finjustera första veckan.',
                        'How did your starting level feel after your recent session? Fine-tuning during the first week is completely normal.'
                      )}
                    </p>
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => { actions.recordEarlyCheckIn('too_hard'); setEarlyFeedback('too_hard'); }}
                        className="py-2 px-1.5 rounded-[10px] bg-amber-500/20 border border-amber-400/35 text-amber-100 text-[10.5px] font-bold active:scale-[0.97] transition-all"
                      >
                        {tr('För tufft', 'Too tough')}
                      </button>
                      <button
                        type="button"
                        onClick={() => { actions.recordEarlyCheckIn('just_right'); setEarlyFeedback('just_right'); }}
                        className="py-2 px-1.5 rounded-[10px] bg-emerald-500/20 border border-emerald-400/35 text-emerald-100 text-[10.5px] font-bold active:scale-[0.97] transition-all"
                      >
                        {tr('Lagom', 'Just right')}
                      </button>
                      <button
                        type="button"
                        onClick={() => { actions.recordEarlyCheckIn('easy'); setEarlyFeedback('easy'); }}
                        className="py-2 px-1.5 rounded-[10px] bg-sky-500/20 border border-sky-400/35 text-sky-100 text-[10.5px] font-bold active:scale-[0.97] transition-all"
                      >
                        {tr('Kändes lätt', 'Felt easy')}
                      </button>
                    </div>
                  </>
                ) : earlyFeedback === 'too_hard' ? (
                  <div className="space-y-2">
                    <p className="text-[11px] text-[#F4E6D1] leading-snug">
                      {tr(
                        'Bra att du fångade det tidigt! Välj gärna en skonsammare justering direkt (eller stäm av med vårdgivare):',
                        'Great catch! Pick an easier adjustment right away (or check in with your clinician):'
                      )}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {state.durationMin > A.BOUNDS.durMin && (
                        <button
                          type="button"
                          onClick={() => { actions.setDuration(shorterMin); setEarlyFeedback(null); }}
                          className="text-[10px] font-bold px-2.5 py-1.5 rounded-full bg-[#E2AE72]/25 text-[#F4D6B0] hover:bg-[#E2AE72]/35"
                        >
                          {tr(`Korta till ${shorterMin} min`, `Shorten to ${shorterMin} min`)}
                        </button>
                      )}
                      {state.splitBlocks === 1 && state.durationMin >= 6 && (
                        <button
                          type="button"
                          onClick={() => { actions.setSplitBlocks(2); setEarlyFeedback(null); }}
                          className="text-[10px] font-bold px-2.5 py-1.5 rounded-full bg-white/[0.08] text-[#F4F1EA] hover:bg-white/[0.14]"
                        >
                          {tr('Dela i 2 block', 'Split into 2 blocks')}
                        </button>
                      )}
                      {prevStageInfo && (
                        <button
                          type="button"
                          onClick={() => { actions.setStage(prevStageInfo.id, { resetStep: true }); setEarlyFeedback(null); }}
                          className="text-[10px] font-bold px-2.5 py-1.5 rounded-full bg-white/[0.08] text-[#F4F1EA] hover:bg-white/[0.14]"
                        >
                          {tr(`Sänk till ${stageShort(prevStageInfo)}`, `Drop to ${stageShort(prevStageInfo)}`)}
                        </button>
                      )}
                      {!state.pacingMode && (
                        <button
                          type="button"
                          onClick={() => { actions.setPacingMode(true); setEarlyFeedback(null); }}
                          className="text-[10px] font-bold px-2.5 py-1.5 rounded-full bg-[#88BC9E]/20 text-[#DCEFE3] hover:bg-[#88BC9E]/30"
                        >
                          {tr('Slå på Pacing', 'Enable Pacing')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setEarlyFeedback(null)}
                        className="text-[10px] font-semibold px-2.5 py-1.5 rounded-full bg-white/[0.05] text-white/60 hover:text-white"
                      >
                        {tr('Klar', 'Done')}
                      </button>
                    </div>
                  </div>
                ) : earlyFeedback === 'just_right' ? (
                  <div className="space-y-1.5">
                    <p className="text-[11px] text-[#DCEFE3] leading-snug">
                      {tr(
                        'Skönt! Fortsätt i samma lugna takt första veckan — och mät gärna 5-minuters vilopuls om du inte gjort det ännu.',
                        'Good to hear! Keep this steady pace for the first week — and measure a 5-minute resting HR if you haven’t yet.'
                      )}
                    </p>
                    <button type="button" onClick={() => setEarlyFeedback(null)} className="text-[10px] font-bold text-[#B8DFC8] hover:text-white">
                      {tr('Stäng ✓', 'Close ✓')}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <p className="text-[11px] text-[#DCEFF6] leading-snug">
                      {tr(
                        'Lätt är faktiskt precis målet första veckan — fördröjd trötthet (PEM) kan märkas först efter 3–4 pass. Stanna gärna kvar veckan ut, eller justera tiden manuellt om din fysioterapeut rekommenderat det.',
                        'Easy is actually the goal during week one — delayed fatigue (PEM) can show up after 3–4 sessions. Consider staying here for the week, or adjust duration manually if your PT advised it.'
                      )}
                    </p>
                    <button type="button" onClick={() => setEarlyFeedback(null)} className="text-[10px] font-bold text-[#C5E3EF] hover:text-white">
                      {tr('Stäng ✓', 'Close ✓')}
                    </button>
                  </div>
                )}
              </div>
            );
          }
          if (showWeek) {
            return (
              <div className="rounded-[14px] bg-[#88BC9E]/15 border border-[#88BC9E]/35 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#B8DFC8]">
                    {tr('Avstämning efter första veckan', 'First-week check-in')}
                  </span>
                  <span className="text-[10px] font-mono text-white/50 tabular-nums">
                    {tr(`${calibration.totalSessions} pass`, `${calibration.totalSessions} sessions`)}
                  </span>
                </div>
                <p className="text-[11px] text-[#E8E4DC] leading-snug">
                  {!calibration.hasBaseline
                    ? tr(
                        'Första veckan är avklarad! Mät gärna din 5-minuters vilopuls (eller välj RPE-läge) så du har en tydlig referens framöver.',
                        'First week complete! Feel free to measure your 5-minute resting HR (or choose RPE mode) so you have a clear reference going forward.'
                      )
                    : tr(
                        `Du har nu kört din första vecka i ${stageShort(info).toLowerCase()}${target.hasRestingHr && !state.useRpe ? ` (vilopuls ${target.restingHr} bpm)` : ' (RPE)'}. Fortsätt justera tid, ställning och intensitet i din egen takt — appen visar förslag som du själv väljer om du vill använda.`,
                        `You’ve completed your first week in ${stageShort(info).toLowerCase()}${target.hasRestingHr && !state.useRpe ? ` (resting HR ${target.restingHr} bpm)` : ' (RPE)'}. Keep adjusting duration, posture, and intensity at your own pace — the app shows suggestions that you choose whether to apply.`
                      )}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {!calibration.hasBaseline && !state.useRpe && (
                    <button
                      type="button"
                      onClick={() => setShowQuickRhr(true)}
                      className="text-[10.5px] font-bold px-3 py-1.5 rounded-full bg-[#7EB7CE]/25 text-[#DCEFF6] hover:bg-[#7EB7CE]/35"
                    >
                      {tr('♥ Mät vilopuls', '♥ Measure resting HR')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => actions.completeWeekCheckIn({ enableAuto: false })}
                    className="pt-btn-sage text-[10.5px] font-bold px-3.5 py-1.5 rounded-full active:scale-95 transition-all"
                  >
                    {tr('Fortsätt', 'Continue')}
                  </button>
                </div>
              </div>
            );
          }
          return (
            <div className="rounded-[12px] bg-white/[0.035] border border-white/[0.08] px-3 py-2 flex items-center justify-between gap-2 text-[10.5px] text-[#C8C3B9]">
              <span className="leading-snug">
                <strong className="text-[#F4F1EA]">{tr(`Inkörningsvecka · dag ${calibration.dayNumber}`, `Calibration week · day ${calibration.dayNumber}`)}</strong>
                {' · '}
                {tr('Hitta rätt ställning, vilopuls och tid i lugn takt — du styr alltid alla justeringar själv.', 'Find your posture, resting HR, and duration calmly — you always control all adjustments yourself.')}
              </span>
              <button
                type="button"
                onClick={() => actions.skipCalibration()}
                className="text-[9.5px] text-white/40 hover:text-white/80 shrink-0"
              >
                {tr('Stäng', 'Dismiss')}
              </button>
            </div>
          );
        })()}

        {/* Loggbaserade genvägar (bara när något är aktuellt) */}
        {readiness.status === 'backoff' && (
          <div className="rounded-[14px] bg-[#E2AE72]/15 border border-[#E2AE72]/25 p-3 space-y-2">
            <p className="text-[11px] text-[#F4F1EA] leading-relaxed">
              {tr(
                'Du har loggat ökade symtom nyligen. Här finns genvägar om du vill stanna kvar, korta tiden eller backa ett steg i din plan:',
                'You logged increased symptoms recently. Here are shortcuts if you want to hold here, shorten the session, or step down in your plan:'
              )}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {readiness.canStepBack && (
                <button
                  type="button"
                  onClick={() => actions.stepBack()}
                  className="text-[10px] font-bold px-3 py-1.5 rounded-full bg-[#E2AE72]/20 text-[#F4D6B0] hover:bg-[#E2AE72]/30 transition-colors"
                >
                  {target.step > 0 ? tr('Backa −5 bpm / −1 RPE', 'Step back −5 bpm / −1 RPE') : tr('Backa till föregående ställning', 'Drop to previous posture')}
                </button>
              )}
              {state.durationMin > 5 && (
                <button
                  type="button"
                  onClick={() => actions.setDuration(Math.max(5, state.durationMin - 5))}
                  className="text-[10px] font-bold px-3 py-1.5 rounded-full bg-white/[0.08] text-[#F4F1EA] hover:bg-white/[0.14] transition-colors"
                >
                  {tr(`Korta till ${Math.max(5, state.durationMin - 5)} min`, `Shorten to ${Math.max(5, state.durationMin - 5)} min`)}
                </button>
              )}
            </div>
            {readiness.suggestPacing && (
              <div className="pt-2 border-t border-white/10 space-y-1.5">
                <p className="text-[10.5px] text-[#F4E6D1] leading-snug">
                  {tr(
                    'Flera pass de senaste veckorna har gett ökade symtom. Det kan bero på många saker (tempo, sömn, vätska eller fördröjd trötthet). Vill du pausa upptrappningen ett tag och stämma av med läkare eller fysioterapeut?',
                    'Several sessions over the last few weeks led to increased symptoms. That can have many causes (pace, sleep, hydration, or delayed fatigue). Want to pause progression for a while and check in with a doctor or physiotherapist?'
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => actions.setPacingMode(true)}
                  className="pt-btn-sage text-[10px] font-bold px-3 py-1.5 rounded-full active:scale-95 transition-all"
                >
                  {tr('Slå på Försiktigt tempo (Pacing)', 'Enable Gentle pacing mode')}
                </button>
              </div>
            )}
          </div>
        )}

        {stats.reentrySuggested && !stats.cardioDoneToday && !stats.strengthDoneToday && readiness.status !== 'backoff' && (
          <div className="rounded-[14px] bg-[#7EB7CE]/12 border border-[#7EB7CE]/25 p-3 space-y-2">
            <p className="text-[11px] text-[#DCEFF6] leading-snug">
              {tr(
                `Välkommen tillbaka (${stats.daysSinceLast} dagar sedan senaste loggade passet). Vill du börja med ett kortare pass eller uppdatera din vilopuls?`,
                `Welcome back (${stats.daysSinceLast} days since your last logged session). Want to start with a shorter session or update your resting HR?`
              )}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {onStartGentleCardio && (state.stage > 0 || state.durationMin > 4) && (
                <button
                  type="button"
                  onClick={() => onStartGentleCardio(gentleOverride)}
                  className="text-[10px] font-bold px-3 py-1.5 rounded-full bg-[#7EB7CE]/25 text-[#DCEFF6] hover:bg-[#7EB7CE]/35 transition-colors"
                >
                  {tr(`Skonsamt pass (${gentleOverride.durationMin} min)`, `Gentle session (${gentleOverride.durationMin} min)`)}
                </button>
              )}
              {!state.useRpe && (
                <button
                  type="button"
                  onClick={() => setShowQuickRhr(true)}
                  className="text-[10px] font-semibold px-3 py-1.5 rounded-full bg-white/[0.07] text-[#C8C3B9] hover:text-white transition-colors"
                >
                  {tr('Mät vilopuls', 'Check resting HR')}
                </button>
              )}
            </div>
          </div>
        )}

        {stats.shortGapSuggested && !stats.cardioDoneToday && !stats.strengthDoneToday && readiness.status !== 'backoff' && (
          <div className="rounded-[12px] bg-[#7EB7CE]/[0.08] border border-[#7EB7CE]/20 px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-[10.5px] text-[#CFE6EE] leading-snug">
              {tr(
                `${stats.daysSinceLast} dagar sedan sist — Skonsamt pass finns här om du vill mjukstarta.`,
                `${stats.daysSinceLast} days since last — Gentle session is here if you want to ease back in.`
              )}
            </span>
            {onStartGentleCardio && (state.stage > 0 || state.durationMin > 4) && (
              <button
                type="button"
                onClick={() => onStartGentleCardio(gentleOverride)}
                className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-[#7EB7CE]/20 text-[#DCEFF6] hover:bg-[#7EB7CE]/30 transition-colors shrink-0"
              >
                {tr('Skonsamt pass', 'Gentle session')}
              </button>
            )}
          </div>
        )}

        {readiness.status === 'needs_rhr' && !showQuickRhr && (
          <div className="rounded-[14px] bg-white/[0.045] px-3 py-2 flex items-center justify-between gap-2">
            <button type="button" onClick={() => setShowQuickRhr(true)} className="text-left min-w-0 flex-1">
              <div className="text-[11px] font-semibold text-[#C8E2ED] leading-snug">
                {tr(`♥ Ange vilopuls för ${stageShort(info).toLowerCase()} ›`, `♥ Set resting HR for ${stageShort(info).toLowerCase()} ›`)}
              </div>
              <div className="text-[10px] text-[#8E8A82] leading-snug mt-0.5">
                {tr(`Tills dess guidar timern efter RPE ${target.rpe}/10.`, `Until then the timer guides you by RPE ${target.rpe}/10.`)}
              </div>
            </button>
            <button
              type="button"
              onClick={() => actions.setUseRpe(true)}
              className="text-[10px] font-semibold px-2.5 py-1 rounded-full bg-white/[0.06] text-[#C8C3B9] hover:text-white shrink-0"
            >
              {tr('Kör RPE', 'Use RPE')}
            </button>
          </div>
        )}

        {readiness.status === 'pacing' && (
          <p className="text-[10.5px] text-[#A6D3B8] leading-snug">
            {tr(
              target.useRpe
                ? `Försiktigt tempo aktivt — upptrappning är pausad. Håll dig lugnt på högst RPE ${target.rpe}/10 och prioritera vila.`
                : `Försiktigt tempo aktivt — upptrappning är pausad. Håll pulsen under taket (≤${target.high} bpm) och prioritera vila.`,
              target.useRpe
                ? `Gentle pacing active — progression is paused. Stay comfortably at RPE ${target.rpe}/10 or below and prioritize rest.`
                : `Gentle pacing active — progression is paused. Stay below the HR cap (≤${target.high} bpm) and prioritize rest.`
            )}
          </p>
        )}

        {readiness.status === 'advance_step' && (
          <div className="rounded-[14px] bg-[#88BC9E]/15 border border-[#88BC9E]/30 p-3 space-y-2">
            <p className="text-[11px] text-[#DCEFE3] leading-relaxed">
              <strong>{tr('Loggad milstolpe:', 'Logged milestone:')}</strong>{' '}
              {tr(
                `Du har loggat ${stats.qualifyingDays} pass på ${info.goalMin}+ min de senaste 7 dagarna. Vill du justera målzonen i din plan?`,
                `You’ve logged ${stats.qualifyingDays} sessions of ${info.goalMin}+ min in the last 7 days. Want to adjust the target in your plan?`
              )}
            </p>
            <button
              type="button"
              onClick={() => actions.advanceStep()}
              className="pt-btn-sage text-[10.5px] font-bold px-3.5 py-1.5 rounded-full active:scale-95 transition-all"
            >
              {target.useRpe
                ? tr(`Höj till RPE ${readiness.nextTarget.rpe}/10`, `Step up to RPE ${readiness.nextTarget.rpe}/10`)
                : tr(`Höj +5 bpm (${readiness.nextTarget.low}–${readiness.nextTarget.high})`, `Raise +5 bpm (${readiness.nextTarget.low}–${readiness.nextTarget.high})`)}
            </button>
          </div>
        )}

        {readiness.status === 'advance_stage' && (
          <div className="rounded-[14px] bg-[#88BC9E]/15 border border-[#88BC9E]/30 p-3 space-y-2">
            <p className="text-[11px] text-[#DCEFE3] leading-relaxed">
              <strong>{tr('Alla delsteg loggade:', 'All levels logged:')}</strong>{' '}
              {tr(
                `Du har loggat alla delsteg i ${stageShort(info).toLowerCase()}. Du väljer själv om och när du vill byta till ${stageName(readiness.nextStageInfo)} i planen.`,
                `You’ve logged all levels in ${stageShort(info).toLowerCase()}. You choose if and when to switch to ${stageName(readiness.nextStageInfo)} in your plan.`
              )}
            </p>
            <button
              type="button"
              onClick={onOpenProgram}
              className="pt-btn-sage text-[10.5px] font-bold px-3.5 py-1.5 rounded-full active:scale-95 transition-all"
            >
              {tr(`Öppna ${stageShort(readiness.nextStageInfo)} ›`, `Explore ${stageShort(readiness.nextStageInfo)} ›`)}
            </button>
          </div>
        )}

        {readiness.status === 'build_duration' && (
          <div className="rounded-[14px] bg-[#7EB7CE]/15 border border-[#7EB7CE]/25 px-3 py-2 flex items-center justify-between gap-2">
            <p className="text-[10.5px] text-[#DCEFF6] leading-snug">
              {tr(`2+ pass loggade på ${state.durationMin} min. Vill du ändra målet till ${readiness.suggestedDuration} min?`, `2+ sessions logged at ${state.durationMin} min. Want to set target to ${readiness.suggestedDuration} min?`)}
            </p>
            <button
              type="button"
              onClick={() => actions.setDuration(readiness.suggestedDuration)}
              className="text-[10px] font-bold px-3 py-1 rounded-full bg-[#7EB7CE]/25 text-[#DCEFF6] hover:bg-[#7EB7CE]/35 shrink-0"
            >
              {tr(`Sätt ${readiness.suggestedDuration} min`, `Set ${readiness.suggestedDuration} min`)}
            </button>
          </div>
        )}

        {readiness.status === 'reduce_splits' && (
          <div className="rounded-[14px] bg-[#7EB7CE]/15 border border-[#7EB7CE]/25 px-3 py-2 flex items-center justify-between gap-2">
            <p className="text-[10.5px] text-[#DCEFF6] leading-snug">
              {readiness.suggestedBlocks === 1
                ? tr('Flera delade pass loggade — vill du prova sammanhängande?', 'Several split sessions logged — try continuous?')
                : tr(`Vill du prova färre pauser (${readiness.suggestedBlocks} block)?`, `Try fewer breaks (${readiness.suggestedBlocks} blocks)?`)}
            </p>
            <button
              type="button"
              onClick={() => actions.setSplitBlocks(readiness.suggestedBlocks)}
              className="text-[10px] font-bold px-3 py-1 rounded-full bg-[#7EB7CE]/25 text-[#DCEFF6] hover:bg-[#7EB7CE]/35 shrink-0"
            >
              {readiness.suggestedBlocks === 1 ? tr('1 block', '1 block') : `${readiness.suggestedBlocks} ${tr('block', 'blocks')}`}
            </button>
          </div>
        )}

        {readiness.status === 'maintenance' && (
          readiness.userMaintenance ? (
            <div className="rounded-[14px] bg-[#88BC9E]/12 border border-[#88BC9E]/25 px-3 py-2.5 flex items-center justify-between gap-2 text-[11px] text-[#DCEFE3] leading-snug">
              <span>
                {tr('Underhållsläge aktivt — du tränar vidare i din egen takt utan förslag om att byta ställning.', 'Maintenance mode active — keep training at your own pace with no prompts to advance posture.')}
              </span>
              {onOpenProgram && (
                <button
                  type="button"
                  onClick={onOpenProgram}
                  className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-white/[0.08] text-[#DCEFE3] hover:bg-white/[0.14] shrink-0"
                >
                  {tr('Steg ›', 'Stages ›')}
                </button>
              )}
            </div>
          ) : (
            <div className="rounded-[14px] bg-[#88BC9E]/15 border border-[#88BC9E]/25 px-3 py-2.5 space-y-2 text-[11px] text-[#DCEFE3] leading-snug">
              <div>
                🎉 {tr('Alla delsteg i planen loggade! Fortsätt i den frekvens och takt som passar dig.', 'All plan levels logged! Keep going at whatever frequency and pace suits you.')}
              </div>
              {(onContinueBase || onOpenCardio) && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {onContinueBase && (
                    <button
                      type="button"
                      onClick={onContinueBase}
                      className="pt-btn-sand px-3 py-1.5 rounded-xl text-[10.5px] font-bold transition-all active:scale-[0.98]"
                    >
                      {tr('Fortsätt med Basbyggare (v. 6)', 'Continue with Base Builder (Wk 6)')}
                    </button>
                  )}
                  {onOpenCardio && (
                    <button
                      type="button"
                      onClick={onOpenCardio}
                      className="pt-btn-fjord px-3 py-1.5 rounded-xl text-[10.5px] font-bold transition-all active:scale-[0.98]"
                    >
                      {tr('Fortsätt med Fri kondition', 'Continue with Open Cardio')}
                    </button>
                  )}
                </div>
              )}
            </div>
          )
        )}

        {readiness.status === 'keep_building' && (
          <div className="space-y-1">
            <p className="text-[10.5px] text-[#A6A198] leading-snug">
              {state.durationMin < info.goalMin
                ? tr(`Tidsmål: ${state.durationMin} → ${info.goalMin} min · justera fritt när som helst.`, `Duration goal: ${state.durationMin} → ${info.goalMin} min · adjust freely anytime.`)
                : tr(`Loggat denna vecka: ${stats.qualifyingDays}/${stats.requiredQualifyingDays} pass på ${info.goalMin} min.`, `Logged this week: ${stats.qualifyingDays}/${stats.requiredQualifyingDays} sessions at ${info.goalMin} min.`)}
            </p>
            {stats.unratedCardio7 > 0 && (
              <div className="flex items-center justify-between gap-2 rounded-[10px] bg-sky-500/[0.08] border border-sky-400/20 px-2.5 py-1.5">
                <span className="text-[10px] text-[#C5E3EF] leading-snug">
                  {tr(
                    `${stats.unratedCardio7} ${stats.unratedCardio7 === 1 ? 'oskattat pass' : 'oskattade pass'} denna vecka — markera hur det kändes för att räkna med det.`,
                    `${stats.unratedCardio7} unrated ${stats.unratedCardio7 === 1 ? 'session' : 'sessions'} this week — rate how it felt to count it.`
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (latestEdit && latestEdit.symptom == null && stats.unratedCardio7 === 1 && latestEditRef.current) {
                      latestEditRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    } else if (onOpenProgram) {
                      onOpenProgram('logs');
                    }
                  }}
                  className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-sky-400/20 text-[#DCEFF6] hover:bg-sky-400/30 transition-colors shrink-0"
                >
                  {tr('Skatta nu ›', 'Rate now ›')}
                </button>
              </div>
            )}
          </div>
        )}

        {showStandingPrompt && onToggleStandingTrack && (
          <div className="rounded-[14px] bg-amber-400/12 border border-amber-300/30 px-3 py-2.5 space-y-2 text-[11px] text-amber-100 leading-snug">
            <div>
              <strong>{tr('Steg 4: Prova stående styrka A/B?', 'Stage 4: Try Standing Strength A/B?')}</strong>{' '}
              {tr('Frivilligt — alla stående övningar kommer först och bål avslutar på golvet. Du kan byta tillbaka när som helst.', 'Optional — all standing moves run first and core finishes on the floor. Switch back anytime.')}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={onToggleStandingTrack}
                className="pt-btn-sand px-3 py-1.5 rounded-xl text-[10.5px] font-bold transition-all active:scale-[0.98]"
              >
                {tr('Prova stående', 'Try Standing')}
              </button>
              {onDismissStandingPrompt && (
                <button
                  type="button"
                  onClick={onDismissStandingPrompt}
                  className="pt-btn-soft px-3 py-1.5 rounded-xl text-[10.5px] font-semibold"
                >
                  {tr('Behåll golv & sittande', 'Keep Floor & seated')}
                </button>
              )}
            </div>
          </div>
        )}

        {/* PRIMÄRT REKOMMENDERAT BLOCK IDAG (direkt i hjältekortet utan dubbel inramning) */}
        {rec.type === 'cardio' && (
          <>
            {renderCardioBlock(true)}
            {showAltPanel && (
              <div className="space-y-1.5">
                <div className="flex justify-end px-1">
                  <button
                    type="button"
                    onClick={() => setShowAltPanel(false)}
                    className="text-[10.5px] font-medium text-[#A6A198] hover:text-[#F4F1EA] transition-colors"
                  >
                    {tr('Dölj styrka ✕', 'Hide strength ✕')}
                  </button>
                </div>
                {renderStrengthBlock(false)}
              </div>
            )}
          </>
        )}

        {rec.type === 'strength' && (
          <>
            {renderStrengthBlock(true)}
            {showAltPanel && (
              <div className="space-y-1.5">
                <div className="flex justify-end px-1">
                  <button
                    type="button"
                    onClick={() => setShowAltPanel(false)}
                    className="text-[10.5px] font-medium text-[#A6A198] hover:text-[#F4F1EA] transition-colors"
                  >
                    {tr('Dölj kondition ✕', 'Hide cardio ✕')}
                  </button>
                </div>
                {renderCardioBlock(false)}
              </div>
            )}
          </>
        )}

        {rec.type === 'rest' && (
          <>
            <div className="pt-3 border-t border-white/[0.08] space-y-2">
              <div className="flex items-center gap-2">
                <span className="pt-pill-sage text-[10px] font-bold uppercase tracking-[0.08em] px-2.5 py-0.5 rounded-full">
                  ★ {tr('Vilodag idag', 'Rest day today')}
                </span>
                <span className="text-[14px] font-bold text-[#F4F1EA]">
                  {rec.reason === 'flare' ? tr('Återhämtning', 'Recovery') : tr('Vila & ladda om', 'Rest & recharge')}
                </span>
              </div>
              <p className="text-[11.5px] text-[#C8C3B9] leading-relaxed">{recReason}</p>
              {onStartGentleCardio && (state.stage > 0 || state.durationMin > 4) && (
                <button
                  type="button"
                  onClick={() => onStartGentleCardio(gentleOverride)}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-[12px] bg-white/[0.04] border border-white/10 hover:bg-white/[0.08] text-[10.5px] text-[#C8C3B9] transition-colors text-left"
                >
                  <span>
                    {tr('Lätt rörelse ändå?', 'Light movement?')} <strong className="text-[#F4F1EA] font-semibold">{gentleOverride.durationMin} min{gentleStageShort ? ` · ${gentleStageShort}` : ''}</strong>
                  </span>
                  <span className="text-[10px] font-bold text-[#B8DFC8] shrink-0">{tr('Starta ›', 'Start ›')}</span>
                </button>
              )}
            </div>
            <button
              type="button"
              aria-expanded={showAltPanel}
              onClick={() => setShowAltPanel(v => !v)}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-[12px] bg-white/[0.03] border border-white/[0.08] hover:bg-white/[0.07] text-[11px] text-[#C8C3B9] transition-colors text-left"
            >
              <span>{tr('Träna ändå · visa kondition & styrka', 'Train anyway · show cardio & strength')}</span>
              <span className="text-[10px] text-[#A6A198] shrink-0">{showAltPanel ? tr('Dölj ▴', 'Hide ▴') : tr('Visa ▾', 'Show ▾')}</span>
            </button>
            {showAltPanel && (
              <div className="space-y-2.5">
                {rec.fallbackWorkout === 'strength' ? (
                  <>
                    {renderStrengthBlock(false)}
                    {renderCardioBlock(false)}
                  </>
                ) : (
                  <>
                    {renderCardioBlock(false)}
                    {renderStrengthBlock(false)}
                  </>
                )}
              </div>
            )}
          </>
        )}

        {rec.type === 'done' && (
          <>
            <div className="pt-3 border-t border-white/[0.08] space-y-1.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[14px] font-bold text-[#F4F1EA]">✓ {tr('Dagens pass klart!', "Today's workout complete!")}</span>
                {tomorrowLabel && (
                  <span className="pt-pill-sage text-[10px] font-semibold px-2.5 py-0.5 rounded-full shrink-0">
                    {tr(`Imorgon: ${tomorrowLabel}`, `Tomorrow: ${tomorrowLabel}`)}
                  </span>
                )}
              </div>
              <p className="text-[11.5px] text-[#C8C3B9] leading-relaxed">{recReason}</p>
              {todayLogs.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {todayLogs.map(item => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => removeSession(item.id)}
                      className="text-[10.5px] font-medium px-2.5 py-1 rounded-full bg-white/[0.05] border border-white/[0.09] text-[#C8C3B9] hover:text-[#F4F1EA] hover:bg-white/[0.1] transition-colors"
                    >
                      {item.type === 'strength'
                        ? tr('↩ Ångra styrka', '↩ Undo strength')
                        : tr('↩ Ångra kondition', '↩ Undo cardio')}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button
              type="button"
              aria-expanded={showAltPanel}
              onClick={() => setShowAltPanel(v => !v)}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-[12px] bg-white/[0.03] border border-white/[0.08] hover:bg-white/[0.07] text-[11px] text-[#C8C3B9] transition-colors text-left"
            >
              <span>{tr('Lägg till ett till pass idag', 'Add another session today')}</span>
              <span className="text-[10px] text-[#A6A198] shrink-0">{showAltPanel ? tr('Dölj ▴', 'Hide ▴') : tr('Visa ▾', 'Show ▾')}</span>
            </button>
            {showAltPanel && (
              <div className="space-y-2.5">
                {stats.cardioDoneToday ? (
                  <>
                    {renderStrengthBlock(false)}
                    {renderCardioBlock(false)}
                  </>
                ) : (
                  <>
                    {renderCardioBlock(false)}
                    {renderStrengthBlock(false)}
                  </>
                )}
              </div>
            )}
          </>
        )}

        {/* Fördröjd symtomcheck (PEM-vänlig, senaste 72 h) */}
        {latestEdit && (() => {
          const isUnrated = latestEdit.symptom == null;
          const meta = !isUnrated ? A.SYMPTOM_META[latestEdit.symptom] : null;
          const symStyle = !isUnrated ? SYMPTOM_STYLE[latestEdit.symptom] : null;
          if (!isUnrated && !showSymptomEdit && meta && symStyle) {
            return (
              <button
                ref={latestEditRef}
                type="button"
                aria-expanded={false}
                onClick={() => setShowSymptomEdit(true)}
                className="w-full flex items-center justify-between gap-2 rounded-[12px] border border-white/[0.06] bg-white/[0.03] hover:bg-white/[0.06] px-2.5 py-1.5 text-[10px] transition-colors"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[#A6A198] truncate">
                    {tr(`Symtom (${latestAgeText}):`, `Symptoms (${latestAgeText}):`)}
                  </span>
                  <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold leading-none shrink-0 ${symStyle.active}`}>
                    {latestEdit.symptom === 'ok' ? '✓ ' : latestEdit.symptom === 'mild' ? '• ' : '! '}
                    {isEn() ? meta.labelEn : meta.labelSv}
                  </span>
                </div>
                <span className="text-[10px] font-medium text-white/45 shrink-0">
                  {tr('Ändra ▾', 'Edit ▾')}
                </span>
              </button>
            );
          }
          return (
            <div ref={latestEditRef} className={`rounded-[14px] border p-2.5 space-y-1.5 ${isUnrated ? 'bg-sky-500/[0.08] border-sky-400/25' : 'bg-white/[0.03] border-white/[0.06]'}`}>
              <div className="flex items-center justify-between gap-2 text-[10px] px-0.5">
                <span className={isUnrated ? 'text-[#C5E3EF] font-semibold' : 'text-[#A6A198]'}>
                  {!isUnrated
                    ? tr(`Symtom efter passet (${latestAgeText})?`, `Symptoms after workout (${latestAgeText})?`)
                    : tr(`Oskattat pass (${latestAgeText}) — markera för att räkna med`, `Unrated session (${latestAgeText}) — rate to include`)}
                </span>
                {!isUnrated ? (
                  <button
                    type="button"
                    onClick={() => setShowSymptomEdit(false)}
                    className="text-[9.5px] text-white/45 hover:text-white/80 shrink-0"
                  >
                    {tr('Stäng ▴', 'Close ▴')}
                  </button>
                ) : (
                  <span className="text-[9.5px] text-white/35 shrink-0">{tr('Ändra vid fördröjda symtom', 'Editable for delayed symptoms')}</span>
                )}
              </div>
              <AdaptSymptomPicker
                compact
                value={latestEdit.symptom}
                onChange={(sym) => {
                  actions.updateSessionSymptom(latestEdit.id, sym);
                  if (sym != null) setShowSymptomEdit(false);
                }}
              />
            </div>
          );
        })()}
      </div>
    );
  }

  // ---------- ADAPT STARTVAL ----------
  function AdaptSetupView({ adapt, chopState, onClose, onDone }) {
    const suggestion = useMemo(() => A.suggestStageFromChop(chopState, CHOP && CHOP.DAYS), [chopState]);
    const [stage, setStage] = useState(() => (adapt.state.started ? adapt.state.stage : (chopState && chopState.started ? suggestion.stage : 1)));
    const [useRpe, setUseRpe] = useState(!!adapt.state.useRpe);
    const [rhr, setRhr] = useState(() => {
      const m = adapt.state.restingHrByStage || {};
      return m[String(stage)] != null ? m[String(stage)] : null;
    });
    const [duration, setDuration] = useState(() => (adapt.state.started ? adapt.state.durationMin : (chopState && chopState.started ? suggestion.durationMin : A.getStage(stage).defaultDuration)));
    const [warmupMin, setWarmupMin] = useState(adapt.state.warmupMin || 4);

    const pickStage = (id) => {
      setStage(id);
      const st = A.getStage(id);
      const m = adapt.state.restingHrByStage || {};
      setRhr(m[String(id)] != null ? m[String(id)] : null);
      if (id === 0 && duration > 10) setDuration(5);
      else if (id >= 1 && duration < 5) setDuration(st.defaultDuration);
    };

    const selectedInfo = A.getStage(stage);
    const durPresets = stage === 0 ? [1, 2, 5, 10] : [5, 10, 15, 20];

    return (
      <div className="h-full flex flex-col p-5 sm:p-7 overflow-y-auto scrollbar-hide text-left">
        <header className="flex items-center mb-4 shrink-0">
          <button type="button" aria-label={tr('Tillbaka', 'Back')} onClick={onClose} className="p-2 -ml-2 rounded-full mr-2 hover:bg-white/5"><BackIcon /></button>
          <div>
            <h1 className="text-sm font-bold uppercase text-white/60 tracking-widest">{tr('Starta Stegplan (kroppsställning)', 'Start Posture-Step Plan')}</h1>
            <p className="text-[10px] text-white/40">{tr('Valfri stegmall inspirerad av Utah ADaPT · ej exakt kopia', 'Optional step template inspired by Utah ADaPT · not an exact copy')}</p>
          </div>
        </header>

        <div className="rounded-[14px] bg-amber-500/10 border border-amber-400/25 px-3.5 py-2.5 text-[11px] text-amber-100/90 leading-relaxed mb-3 space-y-1">
          <div className="font-bold text-amber-200">{tr('Bestäm gärna starten tillsammans med vården', 'Ideally set your starting point with your clinician')}</div>
          <p>
            {tr(
              'Utah ADaPT är ursprungligen ett klinikprogram där läkare eller fysioterapeut hjälper till att välja startställning, vilopuls och första dosen — särskilt viktigt vid medicinering, svimningar eller PEM/ME/CFS. Följ alltid din läkares eller fysioterapeuts råd framför denna app.',
              'Utah ADaPT was originally designed as a clinic protocol where a doctor or physiotherapist helps set your starting posture, resting HR, and initial dose — especially important with medications, fainting, or PEM/ME/CFS. Always follow your clinician’s guidance rather than this app.'
            )}
          </p>
        </div>

        {ProtocolReferencesCard && <ProtocolReferencesCard compact highlight="adapt" className="mb-3" />}

        <p className="text-[12px] text-white/65 leading-relaxed mb-3">
          {tr(
            'Första veckan är en lugn inställningsvecka för att välja kroppsställning, vilopuls och tid. Är du osäker — börja hellre ett steg lägre och justera fritt i egen takt.',
            'Your first week is a calm setup week to pick a comfortable posture, resting HR, and duration. When unsure, start one stage lower and adjust freely at your own pace.'
          )}
        </p>

        <details className="mb-3 rounded-[14px] bg-white/[0.04] border border-white/10 px-3.5 py-2.5 text-[11px] text-white/65 leading-relaxed">
          <summary className="cursor-pointer font-semibold text-white/80 select-none">
            {tr('Tips: Alternativ för liggande/halvliggande träning', 'Tip: Options for supine or recumbent cardio')}
          </summary>
          <p className="mt-2">
            {tr(
              'Har du ingen liggcykel kan en kompakt golv-/sängpedaltränare (under-desk pedal exerciser), en roddmaskin eller simning fungera bra för låg tyngdpunkt. Använd alltid utrustning på ett stabilt underlag enligt tillverkarens anvisningar.',
              'If you do not have a recumbent bike, a compact floor/under-desk pedal exerciser, a rowing machine, or swimming can be practical low-posture alternatives. Always use exercise equipment on a stable surface as intended by its manufacturer.'
            )}
          </p>
        </details>

        {chopState && chopState.started && (
          <div className="rounded-[14px] bg-emerald-500/10 border border-emerald-400/25 px-3.5 py-2.5 text-[11px] text-emerald-100 leading-snug mb-3">
            {tr(
              `Tips utifrån ditt 8-månadersschema: ${stageShort(A.getStage(suggestion.stage))} (~${suggestion.durationMin} min). Din position sparas orörd.`,
              `Suggested from your 8-month schedule: ${stageShort(A.getStage(suggestion.stage))} (~${suggestion.durationMin} min). Your schedule progress stays saved.`
            )}
          </div>
        )}

        <div className="mb-3">
          <StartStageHelper onApply={(rec) => { pickStage(rec.stage); setDuration(rec.durationMin); }} />
        </div>

        {/* Stegväljare 0–4 */}
        <div className="space-y-2 mb-4">
          {A.STAGES.map(st => {
            const on = stage === st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => pickStage(st.id)}
                className={`w-full text-left p-3 rounded-[16px] border transition-colors ${on ? 'border-emerald-400/50 bg-emerald-500/[0.12]' : 'border-white/10 bg-white/[0.04] hover:bg-white/[0.08]'}`}
              >
                <div className="flex justify-between items-baseline gap-2">
                  <span className="font-bold text-[13px] text-white">{stageName(st)}</span>
                  <span className="text-[10px] text-white/45 shrink-0">{tr(`Mål ${st.goalMin} min`, `Goal ${st.goalMin} min`)}</span>
                </div>
                <p className="text-[11px] text-white/55 mt-0.5 leading-snug">{stageExamples(st)}</p>
              </button>
            );
          })}
          {stage <= 1 && (
            <p className="text-[10.5px] text-amber-200/80 leading-snug px-1">
              {tr(
                'Tar du läkemedel som påverkar blodtryck eller puls? Följ alltid din läkares råd kring kroppsställning och ansträngning.',
                'Taking medications that affect blood pressure or heart rate? Always follow your clinician’s guidance on posture and effort.'
              )}
            </p>
          )}
        </div>

        {/* Styrning: Vilopuls eller RPE */}
        <div className="mb-4 space-y-2.5">
          <div className="text-[10px] font-bold uppercase tracking-widest text-white/50">{tr('Hur vill du styra intensiteten?', 'How do you want to pace effort?')}</div>
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-[14px] bg-white/[0.04] border border-white/10">
            <button
              type="button"
              onClick={() => setUseRpe(false)}
              className={`py-2 px-2 rounded-[10px] text-[11px] font-bold transition-all ${!useRpe ? 'pt-pill-fjord' : 'text-white/55 hover:text-white/85'}`}
            >
              {tr('Vilopuls + 15–20', 'Resting HR + 15–20')}
            </button>
            <button
              type="button"
              onClick={() => setUseRpe(true)}
              className={`py-2 px-2 rounded-[10px] text-[11px] font-bold transition-all ${useRpe ? 'pt-pill-fjord' : 'text-white/55 hover:text-white/85'}`}
            >
              {tr('Endast RPE (0–10)', 'RPE only (0–10)')}
            </button>
          </div>
          {useRpe ? (
            <div className="rounded-[14px] bg-white/[0.04] border border-white/10 p-3 text-[11px] text-white/65 leading-relaxed">
              {tr(
                `Praktiskt om läkemedel påverkar pulsen eller om du hellre tränar efter känsla. Startmål i ${stageShort(selectedInfo).toLowerCase()}: RPE ${selectedInfo.rpeStart}/10 ("jag kan prata helt obehindrat").`,
                `Helpful if medications affect your heart rate or if you prefer pacing by feel. Starting target in ${stageShort(selectedInfo).toLowerCase()}: RPE ${selectedInfo.rpeStart}/10 ("easy all-day pace").`
              )}
            </div>
          ) : (
            <RestingHrMeasurer
              key={`setup-rhr-${stage}`}
              stageId={stage}
              initialValue={rhr}
              state={adapt.state}
              showSaveButton={false}
              onDraftChange={(val) => setRhr(val)}
            />
          )}
        </div>

        {/* Starttid */}
        <div className="mb-4 space-y-2">
          <div className="flex justify-between items-baseline">
            <span className="text-[10px] font-bold uppercase tracking-widest text-white/50">{tr('Starttid i målzon', 'Starting target time')}</span>
            <span className="text-[10px] text-white/45">{tr(`+ ${warmupMin} min uppv. & ${warmupMin} min nedv.`, `+ ${warmupMin} min warm-up & ${warmupMin} min cool-down`)}</span>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {durPresets.map(m => (
              <button
                key={m}
                type="button"
                onClick={() => setDuration(m)}
                className={`py-2.5 rounded-[12px] font-bold text-xs font-mono ${duration === m ? 'pt-pill-sage' : 'bg-white/5 text-white/70 hover:bg-white/10'}`}
              >
                {m} min
              </button>
            ))}
          </div>
          <StepperRow
            label={tr('Uppvärmning & nedvarvning', 'Warm-up & cool-down')}
            hint={tr('ADaPT: 3–5 min rekommenderas', 'ADaPT: 3–5 min recommended')}
            value={warmupMin}
            unit="min"
            min={A.BOUNDS.wuMin}
            max={15}
            step={1}
            onChange={setWarmupMin}
          />
        </div>

        {/* Inkörningsvecka / egen styrning */}
        <div className="mb-5 rounded-[14px] bg-white/[0.04] border border-white/10 px-3.5 py-2.5 text-[11px] text-white/65 leading-relaxed">
          <strong className="text-white/90">{tr('Du styr alltid själv:', 'You are always in control:')}</strong>{' '}
          {tr(
            'Appen ändrar aldrig tid, intensitet eller ställning automatiskt. Du kan justera fritt när som helst och välja själv om du vill använda appens förslag.',
            'The app never changes your duration, intensity, or posture automatically. You can adjust freely anytime and decide for yourself whether to apply any suggestions.'
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            adapt.actions.start({
              progressionMode: adapt.state.started ? adapt.state.progressionMode : 'manual',
              stage,
              restingHr: useRpe ? null : rhr,
              useRpe,
              durationMin: duration,
              warmupMin,
              cooldownMin: warmupMin
            });
            onDone();
          }}
          className="pt-btn-sage w-full py-4 rounded-[18px] font-black uppercase text-[12px] tracking-widest shrink-0 mt-auto active:scale-[0.98] transition-all"
        >
          {tr(`Starta ${stageShort(selectedInfo)} · ${duration} min`, `Start ${stageShort(selectedInfo)} · ${duration} min`)}
        </button>
        {!useRpe && rhr == null && (
          <p className="text-[10px] text-white/40 text-center mt-2">
            {tr('Vilopuls kan även fyllas i senare — appen visar RPE tills dess.', 'You can also enter resting HR later — the app uses RPE until then.')}
          </p>
        )}
      </div>
    );
  }

  // ---------- ADAPT STEGÖVERSIKT ----------
  // Förklarar progressionen i klartext: tid först, sedan intensitet. Appen föreslår, användaren trycker själv.
  function ProgressionGuide({ state, target, info, stats }) {
    const [showTerms, setShowTerms] = useState(false);
    const [showRpeInfo, setShowRpeInfo] = useState(false);
    const timeDone = state.durationMin >= info.goalMin;
    const stableDone = stats.qualifyingDays >= stats.requiredQualifyingDays;
    const lastStage = info.id >= A.STAGES.length - 1;
    const hasNextLevel = target.step < info.maxStep;
    const nextT = hasNextLevel ? A.targetFor(state, info.id, target.step + 1) : null;
    const nextStageInfo = !hasNextLevel && !lastStage ? A.getStage(info.id + 1) : null;

    const step3 = hasNextLevel
      ? (target.useRpe
          ? tr(`Höj intensiteten: RPE ${target.rpe} → ${nextT.rpe}`, `Raise intensity: RPE ${target.rpe} → ${nextT.rpe}`)
          : tr(`Höj intensiteten: +5 bpm (${nextT.low}–${nextT.high} bpm)`, `Raise intensity: +5 bpm (${nextT.low}–${nextT.high} bpm)`))
      : nextStageInfo
        ? tr(`Prova nästa ställning: ${stageName(nextStageInfo)}`, `Try the next posture: ${stageName(nextStageInfo)}`)
        : tr('Underhåll: fortsätt i din takt', 'Maintenance: keep going at your pace');

    const rows = [
      {
        done: timeDone,
        title: tr('1. Bygg tid', '1. Build time'),
        text: timeDone
          ? tr(`Klart — du ligger på ${state.durationMin} min (mål ${info.goalMin} min).`, `Done — you're at ${state.durationMin} min (goal ${info.goalMin} min).`)
          : tr(`Nu ${state.durationMin} min → mål ${info.goalMin} min i sträck. Efter 2 loggade pass utan ökade symtom visas en genväg för +2 till +5 min.`, `Now ${state.durationMin} min → goal ${info.goalMin} min continuous. After 2 logged sessions without increased symptoms, a shortcut appears for +2 to +5 min.`)
      },
      {
        done: stableDone,
        title: tr('2. Upprepa stabilt', '2. Repeat steadily'),
        text: tr(
          `${stats.qualifyingDays}/${stats.requiredQualifyingDays} stabila pass på ${info.goalMin}+ min de senaste 7 dagarna (utan ökade symtom).`,
          `${stats.qualifyingDays}/${stats.requiredQualifyingDays} steady ${info.goalMin}+ min sessions in the last 7 days (no symptom increase).`
        )
      },
      {
        done: false,
        title: tr('3. Höj intensiteten', '3. Raise intensity'),
        text: step3
      }
    ];

    return (
      <section className="glass-card rounded-[22px] p-4 mb-4 shrink-0 space-y-2.5">
        <div className="text-[10px] font-bold uppercase tracking-widest text-white/50">{tr('Så fungerar stegen i planen', 'How the plan steps work')}</div>
        <p className="text-[11px] text-white/60 leading-snug">
          {tr('Mallprincip: tid först, därefter intensitet (aldrig båda samtidigt). Appen visar bara loggbaserade genvägar — inget ändras automatiskt.', 'Template rule: duration first, then intensity (never both together). The app only shows log-based shortcuts — nothing changes automatically.')}
        </p>
        <div className="space-y-1.5">
          {rows.map((r, i) => (
            <div key={i} className="flex items-start gap-2.5 text-[11px] leading-snug">
              <span className={`mt-0.5 w-4 h-4 shrink-0 rounded-full flex items-center justify-center text-[9px] font-bold ${r.done ? 'bg-emerald-500/30 text-emerald-200' : 'bg-white/10 text-white/50'}`}>{r.done ? '✓' : i + 1}</span>
              <div className="min-w-0">
                <div className="font-semibold text-white/85">{r.title}</div>
                <div className="text-white/60">{r.text}</div>
              </div>
            </div>
          ))}
        </div>
        <button type="button" onClick={() => setShowTerms(v => !v)} aria-expanded={showTerms} className="text-[10.5px] font-semibold text-[#A6D3B8] hover:text-white transition-colors">
          {showTerms ? tr('Dölj förklaringar ▴', 'Hide explanations ▴') : tr('Vad betyder RPE, uppvärmning m.m.? ▾', 'What do RPE, warm-up etc. mean? ▾')}
        </button>
        {showTerms && (
          <ul className="text-[10.5px] text-white/60 leading-snug space-y-1.5 list-disc pl-4">
            <li>
              <strong className="text-white/80">RPE</strong> {tr('= upplevd ansträngning 0–10 (0 = vila, 2 = mycket lätt och du kan prata obehindrat, 5–6 = lite hårt).', '= perceived exertion 0–10 (0 = rest, 2 = very light and you can talk freely, 5–6 = somewhat hard).')}{' '}
              {RpeInfoModal && (
                <button type="button" onClick={() => setShowRpeInfo(true)} className="text-[#A6D3B8] hover:text-white underline underline-offset-2 font-semibold">
                  {tr('Visa hela skalan', 'View full scale')}
                </button>
              )}
            </li>
            <li><strong className="text-white/80">{tr('Tid i målzon', 'Time in target zone')}</strong> {tr('= själva huvuddelen av passet. Uppvärmning och nedvarvning kommer utöver, räknas inte in i måltiden och ändras aldrig automatiskt.', '= the main part of the session. Warm-up and cool-down come on top, do not count toward the goal and never change automatically.')}</li>
            <li><strong className="text-white/80">{tr('Stabilt pass', 'Steady session')}</strong> {tr('= minst måltiden i sträck och du mådde okej efteråt.', '= at least the goal time continuous and you felt okay afterward.')}</li>
            <li><strong className="text-white/80">{tr('Ny ställning (t.ex. Steg 4)', 'New posture (e.g. Stage 4)')}</strong> {tr('= gravitationen gör jobbet tyngre för hjärtat, så du börjar om lugnare i det nya steget och bygger upp igen (t.ex. från lugn gång mot rask gång, jogg eller intervaller). Du behöver aldrig sluta cykla — du kan mixa eller stanna på cykel som underhåll.', '= gravity makes your heart work harder, so you start easier in the new posture and build back up (e.g. from easy walking to brisk walking, jogging, or intervals). You never have to quit cycling — you can mix both or stay with cycling for maintenance.')}</li>
          </ul>
        )}
        {RpeInfoModal && <RpeInfoModal open={showRpeInfo} onClose={() => setShowRpeInfo(false)} lo={target && target.rpe} hi={target && target.rpe} />}
      </section>
    );
  }

  function AdaptProgramView({ adapt, chopState, recentHistory = null, strength = null, onSwitchToChop, onClose, onStartCardio, onStartIntervalCardio = null, onStartTrialCardio = null, onRemoveSession = null, focusSection = null }) {
    const { state, today, actions } = adapt;
    const removeSession = onRemoveSession || actions.removeSession;
    const [editStageRhr, setEditStageRhr] = useState(null);
    const [showRhrHistory, setShowRhrHistory] = useState(false);
    const [showGuide, setShowGuide] = useState(false);
    const [showPersonalGoal, setShowPersonalGoal] = useState(!!(state.personalGoal && state.personalGoal.trim()));
    const [activeTab, setActiveTab] = useState(focusSection === 'logs' ? 'logs' : focusSection === 'stages' ? 'stages' : 'settings');
    const recentLogsRef = useRef(null);
    const info = A.getStage(state.stage);
    const target = A.targetFor(state);
    const stats = useMemo(() => A.weekStats(state, today), [state, today]);
    const ortho = useMemo(() => A.orthostaticSummary(state), [state]);
    const rhrTrend = useMemo(() => A.restingHrTrend(state), [state]);
    const chopSug = useMemo(() => A.suggestChopFromAdapt(state), [state]);
    const ivOverride = useMemo(() => (A.buildIntervalOverride ? A.buildIntervalOverride(state) : null), [state]);
    const ivPreview = useMemo(() => (ivOverride && info.id >= 1 && !state.pacingMode ? A.buildCardioSession(state, ivOverride) : null), [state, ivOverride, info.id]);
    const nextStageTrialOverride = useMemo(() => (A.buildNextStageTrialOverride ? A.buildNextStageTrialOverride(state) : null), [state]);
    const recentLogs = (state.log || []).slice(0, 10);
    const trainingMode = state.pacingMode ? 'pacing' : state.maintenanceMode ? 'maintenance' : 'normal';

    useEffect(() => {
      if (focusSection === 'logs') {
        setActiveTab('logs');
      } else if (focusSection === 'stages') {
        setActiveTab('stages');
      } else if (focusSection === 'forecast') {
        setActiveTab('settings');
      }
    }, [focusSection]);

    const hasOrthoDelta = ortho.deltaSeated != null || ortho.deltaStanding != null || ortho.deltaRecumbent != null;

    return (
      <div className="h-full flex flex-col p-4 sm:p-6 overflow-y-auto scrollbar-hide text-left">
        <header className="flex items-center justify-between mb-3 shrink-0">
          <div className="flex items-center min-w-0">
            <button type="button" aria-label={tr('Tillbaka', 'Back')} onClick={onClose} className="p-2 -ml-2 rounded-full mr-2 hover:bg-white/10 transition-colors"><BackIcon /></button>
            <h1 className="text-sm font-bold uppercase text-white/60 tracking-widest truncate">{tr('ADaPT · Steg & puls', 'ADaPT · Stages & HR')}</h1>
          </div>
          {onStartCardio && (
            <button type="button" onClick={onStartCardio} className="pt-btn-fjord px-3 py-1.5 rounded-full text-[10.5px] font-bold shrink-0">
              ▶ {tr('Starta', 'Start')}
            </button>
          )}
        </header>

        {/* Flikrad för snabb översikt */}
        <div role="tablist" aria-label={tr('ADaPT-sektioner', 'ADaPT sections')} className="grid grid-cols-3 gap-1 p-1 rounded-[16px] bg-white/[0.04] border border-white/10 mb-4 shrink-0">
          {[
            { id: 'settings', label: tr('Pass & mål', 'Plan & goals') },
            { id: 'stages', label: tr('Steg & puls', 'Stages & HR') },
            { id: 'logs', label: tr('Logg', 'Log'), badge: stats.unratedCardio7 > 0 ? stats.unratedCardio7 : null }
          ].map(tab => {
            const on = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setActiveTab(tab.id)}
                className={`py-2 px-2 rounded-[12px] text-[11px] font-bold transition-all flex items-center justify-center gap-1.5 ${
                  on
                    ? 'bg-emerald-500/20 text-emerald-100 border border-emerald-400/35 shadow-sm'
                    : 'text-white/55 hover:text-white/85 border border-transparent'
                }`}
              >
                <span className="truncate">{tab.label}</span>
                {tab.badge != null && (
                  <span className="px-1.5 py-0.5 rounded-full bg-sky-400/25 text-[#DCEFF6] text-[9.5px] font-mono leading-none">
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {activeTab === 'stages' && (
          <>
        {/* Samlad 5-stegs positionstrappa där aktivt steg fälls ut */}
        <section className="space-y-2 mb-3 shrink-0">
          <div className="flex items-center justify-between px-1">
            <span className="text-[10px] font-bold uppercase tracking-widest text-white/50">{tr('Positionstrappa & vilopuls', 'Posture ladder & resting HR')}</span>
            <span className="text-[10px] text-white/35">{tr('5 min vila per läge', '5 min rest per posture')}</span>
          </div>

          {hasOrthoDelta && (
            <div className="rounded-[14px] bg-white/[0.04] border border-white/10 px-3 py-2 flex flex-wrap gap-x-4 gap-y-1 text-[10.5px] text-white/75">
              {ortho.deltaRecumbent != null && (
                <span>{tr('Liggande → Halvlutad', 'Supine → Recumbent')}: <strong className="font-mono text-sky-200">{ortho.deltaRecumbent >= 0 ? `+${ortho.deltaRecumbent}` : ortho.deltaRecumbent}</strong></span>
              )}
              {ortho.deltaSeated != null && (
                <span>{tr('Δ Sittande', 'Δ Seated')}: <strong className="font-mono text-white/85">{ortho.deltaSeated >= 0 ? `+${ortho.deltaSeated}` : ortho.deltaSeated} bpm</strong></span>
              )}
              {ortho.deltaStanding != null && (
                <span>{tr('Δ Stående', 'Δ Standing')}: <strong className="font-mono text-white/85">{ortho.deltaStanding >= 0 ? `+${ortho.deltaStanding}` : ortho.deltaStanding} bpm</strong></span>
              )}
            </div>
          )}

          {A.STAGES.map(st => {
            const isCur = st.id === state.stage;
            const isPast = st.id < state.stage;
            const isNext = st.id === state.stage + 1;
            const row = ortho.rows[st.id];
            const stTrend = rhrTrend.byStage[String(st.id)];
            const stTarget = A.targetFor(state, st.id, isCur ? state.step : 0);
            const editing = editStageRhr === st.id;
            const trendBadge = stTrend && stTrend.count >= 2 && stTrend.change != null ? (
              <span className={`text-[9.5px] font-mono font-bold px-1.5 py-0.5 rounded-full shrink-0 tabular-nums ${
                stTrend.change < 0
                  ? 'bg-emerald-500/20 text-emerald-200'
                  : stTrend.change > 0
                    ? 'bg-amber-500/20 text-amber-200'
                    : 'bg-white/10 text-white/65'
              }`}>
                {stTrend.first.bpm}→{stTrend.latest.bpm} ({stTrend.change > 0 ? `+${stTrend.change}` : stTrend.change})
              </span>
            ) : null;

            if (isCur) {
              return (
                <div key={st.id} className="glass-card border-emerald-400/40 bg-emerald-500/[0.06] rounded-[20px] p-3.5 sm:p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-black shrink-0 mt-0.5 bg-emerald-500/25 text-emerald-200">
                        {st.id}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                          <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-300/85">{tr('Aktiv position', 'Current stage')}</span>
                          {trendBadge}
                        </div>
                        <div className="font-bold text-white text-[15px] leading-snug">{stageName(st)}</div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-[10px] text-white/45">{state.pacingMode ? tr('Pulstak', 'HR cap') : tr('Målzon', 'Target')}</div>
                      <div className="text-sm font-mono font-bold text-emerald-200 tabular-nums">
                        {fmtTarget(target, false)}
                      </div>
                      {!target.useRpe && <div className="text-[9.5px] text-white/40">{state.pacingMode ? `bpm · max RPE ${target.rpe}` : `bpm · RPE ${target.rpe}`}</div>}
                    </div>
                  </div>

                  <div className="text-[11px] text-white/55 leading-snug">{stageExamples(st)}</div>
                  {state.personalGoal && state.personalGoal.trim() && (
                    <div className="text-[10.5px] text-emerald-200/85">
                      {tr('Mål:', 'Goal:')} {state.personalGoal.trim()}
                    </div>
                  )}

                  <div className="rounded-[12px] bg-white/[0.04] border border-white/10 px-3 py-2 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-white/80 font-medium truncate">
                      ♥ {row.rhr != null
                        ? tr(`Vilopuls ${row.rhr} bpm`, `Resting HR ${row.rhr} bpm`)
                        : tr('Ingen vilopuls sparad', 'No resting HR saved')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditStageRhr(editing ? null : st.id)}
                      className="px-2.5 py-1 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-[10px] font-semibold text-sky-200 transition-colors shrink-0"
                    >
                      {row.rhr != null ? tr('Ändra puls', 'Edit HR') : tr('Mät puls', 'Set HR')}
                    </button>
                  </div>

                  {editing && (
                    <RestingHrMeasurer
                      stageId={st.id}
                      initialValue={row.rhr}
                      state={state}
                      inline
                      onSave={(bpm) => { actions.setRestingHr(st.id, bpm); setEditStageRhr(null); }}
                      onCancel={() => setEditStageRhr(null)}
                    />
                  )}

                  {state.pacingMode ? (
                    <div className="rounded-[12px] bg-emerald-500/10 border border-emerald-400/25 px-3 py-2 text-[10.5px] text-emerald-100 leading-snug">
                      {tr(
                        'Försiktigt tempo (Pacing) är på — intensitet och tid trappas inte upp, och pulsen visas som ett tak (vilopuls + 15 bpm).',
                        'Gentle pacing mode is on — intensity and duration do not escalate, and HR is treated as a cap (resting HR + 15 bpm).'
                      )}
                    </div>
                  ) : (
                    <>
                      <div>
                        <div className="flex justify-between text-[10px] text-white/45 mb-1.5">
                          <span>{target.useRpe ? tr('Intensitet i detta steg (+1 RPE per nivå)', 'Intensity in this stage (+1 RPE per level)') : tr('Intensitet i detta steg (+5 bpm per nivå)', 'Intensity in this stage (+5 bpm per level)')}</span>
                          <span className="font-mono">{stats.qualifyingDays}/{stats.requiredQualifyingDays} {tr('stabila (7d)', 'steady (7d)')}</span>
                        </div>
                        <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${info.maxStep + 1}, minmax(0, 1fr))` }}>
                          {Array.from({ length: info.maxStep + 1 }, (_, i) => {
                            const t = A.targetFor(state, info.id, i);
                            const on = target.step === i;
                            return (
                              <button
                                key={i}
                                type="button"
                                onClick={() => actions.setStep(i)}
                                className={`py-2 px-1.5 rounded-[12px] border text-center transition-all active:scale-95 ${
                                  on ? 'bg-emerald-500/25 border-emerald-400/50 text-white' : 'bg-white/[0.03] border-white/10 text-white/50 hover:bg-white/[0.08]'
                                }`}
                              >
                                <div className="text-[10px] font-bold">
                                  {t.useRpe ? `RPE ${t.rpe}` : `${t.low}–${t.high}`}
                                </div>
                                <div className="text-[9px] opacity-70 font-mono">+{t.offsetLow}–{t.offsetHigh}</div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => actions.stepBack()}
                          disabled={state.stage === 0 && state.step === 0 && state.durationMin <= A.BOUNDS.durMin}
                          className="glass-btn flex-1 py-2 rounded-[12px] text-[10.5px] font-bold text-white/75 hover:text-white disabled:opacity-30"
                        >
                          ‹ {tr('Backa ett steg', 'Step back')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (target.step < info.maxStep) actions.advanceStep();
                            else if (info.id < A.STAGES.length - 1) {
                              actions.setStage(info.id + 1, { resetStep: true });
                              setEditStageRhr(info.id + 1);
                            }
                          }}
                          disabled={info.id === A.STAGES.length - 1 && target.step >= info.maxStep}
                          className="glass-btn flex-1 py-2 rounded-[12px] text-[10.5px] font-bold text-emerald-200 border-emerald-400/25 hover:bg-emerald-500/15 disabled:opacity-30"
                        >
                          {target.step < info.maxStep
                            ? tr('Öka ett steg ›', 'Step up ›')
                            : tr('Nästa ställning ›', 'Next posture ›')}
                        </button>
                      </div>
                      {st.id === 1 && (
                        <p className="text-[10.5px] text-white/55 leading-snug">
                          {tr(
                            'Svårt att nå pulsmålet liggande? Du kan alltid växla till Halvlutad (Steg 2) eller styra efter RPE när 20 min känns bekvämt.',
                            'Hard to reach the HR target while lying flat? You can always switch to Recumbent (Stage 2) or pace by RPE once 20 minutes feel comfortable.'
                          )}
                        </p>
                      )}
                    </>
                  )}
                </div>
              );
            }

            return (
              <div key={st.id} className="rounded-[15px] border border-white/10 bg-white/[0.03] px-3 py-2.5 space-y-2">
                <div className="flex items-center gap-2.5">
                  <span className={`w-6 h-6 rounded-full flex items-center justify-center text-[10.5px] font-black shrink-0 ${
                    isPast ? 'bg-emerald-500/15 text-emerald-300/80' : 'bg-white/5 text-white/40'
                  }`}>
                    {isPast ? '✓' : st.id}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[12.5px] font-bold text-white/90 leading-snug truncate">{stageName(st)}</span>
                      {trendBadge}
                    </div>
                    <div className="text-[10px] text-white/45 truncate">
                      {row.rhr != null
                        ? (state.pacingMode
                            ? tr(`Vila ${row.rhr} · ≤${stTarget.high} bpm`, `Rest ${row.rhr} · ≤${stTarget.high} bpm`)
                            : tr(`Vila ${row.rhr} · ${stTarget.low}–${stTarget.high} bpm`, `Rest ${row.rhr} · ${stTarget.low}–${stTarget.high} bpm`))
                        : tr(`Ingen vilopuls · RPE ${st.rpeStart}/10`, `No resting HR · RPE ${st.rpeStart}/10`)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditStageRhr(editing ? null : st.id)}
                      className="px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-[10px] font-semibold text-sky-200 transition-colors"
                    >
                      {row.rhr != null ? tr('Ändra puls', 'Edit HR') : tr('Mät puls', 'Set HR')}
                    </button>
                    <button
                      type="button"
                      onClick={() => actions.setStage(st.id, { resetStep: true })}
                      className="px-2.5 py-1 rounded-full bg-emerald-500/20 hover:bg-emerald-500/30 text-[10px] font-bold text-emerald-200 transition-colors"
                    >
                      {tr('Välj', 'Select')}
                    </button>
                  </div>
                </div>
                {isNext && !state.pacingMode && nextStageTrialOverride && onStartTrialCardio && (
                  <button
                    type="button"
                    onClick={() => onStartTrialCardio(nextStageTrialOverride)}
                    className="w-full py-1.5 px-3 rounded-[10px] bg-[#7EB7CE]/[0.08] border border-[#7EB7CE]/20 hover:bg-[#7EB7CE]/[0.15] text-[10.5px] font-semibold text-[#DCEFF6] transition-colors text-left"
                  >
                    ▶ {tr(
                      `Prova ${nextStageTrialOverride.durationMin} min i ${stageShort(st)} (ändrar inte ditt steg)`,
                      `Try ${nextStageTrialOverride.durationMin} min in ${stageShort(st)} (keeps your stage)`
                    )}
                  </button>
                )}
                {editing && (
                  <RestingHrMeasurer
                    stageId={st.id}
                    initialValue={row.rhr}
                    state={state}
                    inline
                    onSave={(bpm) => { actions.setRestingHr(st.id, bpm); setEditStageRhr(null); }}
                    onCancel={() => setEditStageRhr(null)}
                  />
                )}
              </div>
            );
          })}

          {rhrTrend.totalMeasurements >= 2 && (
            <div className="pt-1">
              <button
                type="button"
                aria-expanded={showRhrHistory}
                onClick={() => setShowRhrHistory(v => !v)}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-[12px] bg-white/[0.03] border border-white/10 text-[10.5px] font-semibold text-white/70 hover:bg-white/[0.07] transition-colors"
              >
                <span>{tr(`Vilopulshistorik (${rhrTrend.totalMeasurements} mätningar)`, `Resting HR history (${rhrTrend.totalMeasurements} measurements)`)}</span>
                <span className="text-white/45 shrink-0">{showRhrHistory ? tr('Dölj ▲', 'Hide ▲') : tr('Visa ▼', 'Show ▼')}</span>
              </button>
              {showRhrHistory && (
                <div className="mt-1.5 rounded-[14px] bg-white/[0.03] border border-white/10 divide-y divide-white/[0.06] overflow-hidden">
                  {rhrTrend.recent.slice(0, 15).map((m, idx) => {
                    const stInfo = A.getStage(m.stage);
                    return (
                      <div key={`${m.date}-${m.stage}-${idx}`} className="flex items-center justify-between gap-2 px-3 py-2 text-[11px]">
                        <span className="text-white/75 truncate">{stageShort(stInfo)}</span>
                        <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
                          <span className="font-bold text-emerald-200">♥ {m.bpm} bpm</span>
                          <span className="text-[10px] text-white/40">{m.date}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>


        {!state.pacingMode && !state.maintenanceMode && (
          <div className="mb-3 shrink-0">
            <button
              type="button"
              aria-expanded={showGuide}
              onClick={() => setShowGuide(v => !v)}
              className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-[12px] bg-white/[0.03] border border-white/10 text-[10.5px] font-semibold text-white/75 hover:bg-white/[0.07] transition-colors"
            >
              <span>{tr('Så fungerar stegen i planen', 'How the plan steps work')}</span>
              <span className="text-white/45 shrink-0">{showGuide ? tr('Dölj ▲', 'Hide ▲') : tr('Visa ▼', 'Show ▼')}</span>
            </button>
            {showGuide && (
              <div className="mt-2">
                <ProgressionGuide state={state} target={target} info={info} stats={stats} />
              </div>
            )}
          </div>
        )}

        <PostureHrExplainer className="mb-3 shrink-0" />
        {ProtocolReferencesCard && <ProtocolReferencesCard compact highlight="adapt" className="mb-4 shrink-0" />}

          </>
        )}

        {activeTab === 'settings' && (
          <>
        {/* Kommande 7 dagar (prognos) */}
        <AdaptWeekForecast
          state={state}
          today={today}
          recentHistory={recentHistory}
          strength={strength}
        />

        {/* Kort 1: Konditionspass */}
        <section className="glass-card rounded-[22px] p-4 mb-3 shrink-0 space-y-3">
          <div className="text-[10px] font-bold uppercase tracking-widest text-white/50">{tr('Konditionspass', 'Cardio session')}</div>
          <StepperRow
            label={state.pacingMode ? tr('Tid per pass', 'Session duration') : tr('Tid i målzon', 'Time in target zone')}
            hint={state.pacingMode
              ? tr('Utan uppvärmning och nedvarvning.', 'Excl. warm-up and cool-down.')
              : tr(`Mål: ${info.goalMin} min i sträck.`, `Goal: ${info.goalMin} min continuous.`)}
            value={state.durationMin}
            unit="min"
            min={A.BOUNDS.durMin}
            max={A.BOUNDS.durMax}
            step={1}
            onChange={(v) => actions.setDuration(v)}
          />

          <div className="space-y-1.5 pt-2 border-t border-white/10">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-[14px] bg-white/[0.03] border border-white/10 p-2.5 space-y-1.5">
                <div className="text-[10.5px] font-semibold text-white/80">{tr('Uppvärmning', 'Warm-up')}</div>
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    aria-label={tr('Minska uppvärmning', 'Decrease warm-up')}
                    disabled={state.warmupMin <= A.BOUNDS.wuMin}
                    onClick={() => actions.setWarmupCooldown(Math.max(A.BOUNDS.wuMin, state.warmupMin - 1), null)}
                    className="w-8 h-8 rounded-[10px] bg-white/[0.06] border border-white/10 text-sm font-bold text-white/80 hover:bg-white/[0.12] disabled:opacity-30"
                  >−</button>
                  <span className="text-xs font-mono font-bold text-white tabular-nums">{state.warmupMin} min</span>
                  <button
                    type="button"
                    aria-label={tr('Öka uppvärmning', 'Increase warm-up')}
                    disabled={state.warmupMin >= A.BOUNDS.wuMax}
                    onClick={() => actions.setWarmupCooldown(Math.min(A.BOUNDS.wuMax, state.warmupMin + 1), null)}
                    className="w-8 h-8 rounded-[10px] bg-white/[0.06] border border-white/10 text-sm font-bold text-white/80 hover:bg-white/[0.12] disabled:opacity-30"
                  >+</button>
                </div>
              </div>
              <div className="rounded-[14px] bg-white/[0.03] border border-white/10 p-2.5 space-y-1.5">
                <div className="text-[10.5px] font-semibold text-white/80">{tr('Nedvarvning', 'Cool-down')}</div>
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    aria-label={tr('Minska nedvarvning', 'Decrease cool-down')}
                    disabled={state.cooldownMin <= A.BOUNDS.wuMin}
                    onClick={() => actions.setWarmupCooldown(null, Math.max(A.BOUNDS.wuMin, state.cooldownMin - 1))}
                    className="w-8 h-8 rounded-[10px] bg-white/[0.06] border border-white/10 text-sm font-bold text-white/80 hover:bg-white/[0.12] disabled:opacity-30"
                  >−</button>
                  <span className="text-xs font-mono font-bold text-white tabular-nums">{state.cooldownMin} min</span>
                  <button
                    type="button"
                    aria-label={tr('Öka nedvarvning', 'Increase cool-down')}
                    disabled={state.cooldownMin >= A.BOUNDS.wuMax}
                    onClick={() => actions.setWarmupCooldown(null, Math.min(A.BOUNDS.wuMax, state.cooldownMin + 1))}
                    className="w-8 h-8 rounded-[10px] bg-white/[0.06] border border-white/10 text-sm font-bold text-white/80 hover:bg-white/[0.12] disabled:opacity-30"
                  >+</button>
                </div>
              </div>
            </div>
            <p className="text-[10px] text-white/45 px-0.5">{tr('Rekommenderat: 3–5 min vardera.', 'Recommended: 3–5 min each.')}</p>
          </div>

          {info.id === 0 && (
            <div className="space-y-1.5 pt-2 border-t border-white/10">
              <div className="text-[10px] text-white/50">
                {tr('Mikroblock 1:2 i Förfas (korta rörelser med dubbel vila)', 'Preconditioning 1:2 micro-bouts (short moves with double rest)')}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {[
                  { key: null, label: tr('Av', 'Off') },
                  { key: '30_60', label: '30 s / 60 s' },
                  { key: '45_90', label: '45 s / 90 s' },
                  { key: '60_120', label: '60 s / 120 s' }
                ].map(opt => {
                  const on = (state.microPreset || null) === opt.key;
                  return (
                    <button
                      key={opt.key || 'off'}
                      type="button"
                      onClick={() => actions.setMicroPreset(opt.key)}
                      className={`py-2 px-1.5 rounded-[10px] text-[10.5px] font-bold border transition-colors ${
                        on ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-100' : 'bg-white/[0.03] border-white/10 text-white/55 hover:bg-white/[0.08]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {state.sessionMode === 'steady' && !(info.id === 0 && state.microPreset) && (
            <div className="pt-2 border-t border-white/10">
              <div className="text-[10px] text-white/50 mb-1.5">{tr('Uppdelning (2 min aktiv vila emellan)', 'Split blocks (2 min active rest between)')}</div>
              <div className="grid grid-cols-3 gap-1.5">
                {[1, 2, 3].map(n => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => actions.setSplitBlocks(n)}
                    className={`py-2 rounded-[10px] text-[10.5px] font-bold border transition-colors ${
                      state.splitBlocks === n ? 'bg-sky-500/20 border-sky-400/45 text-white' : 'bg-white/[0.03] border-white/10 text-white/55 hover:bg-white/[0.08]'
                    }`}
                  >
                    {n === 1 ? tr('1 block (i sträck)', '1 block (steady)') : `${n} ${tr('block', 'blocks')}`}
                  </button>
                ))}
              </div>
            </div>
          )}

          {!state.pacingMode && info.id >= 1 && (
            <div className="space-y-2.5 pt-2 border-t border-white/10">
              <div>
                <div className="text-[10px] text-white/50 mb-1.5">{tr('Passtyp', 'Session type')}</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => actions.setSessionMode('steady')}
                    className={`py-2 rounded-[10px] text-[10.5px] font-bold border transition-colors ${
                      state.sessionMode !== 'interval' ? 'bg-sky-500/20 border-sky-400/45 text-white' : 'bg-white/[0.03] border-white/10 text-white/55 hover:bg-white/[0.08]'
                    }`}
                  >
                    {tr('Jämnt tempo', 'Steady state')}
                  </button>
                  <button
                    type="button"
                    onClick={() => actions.setSessionMode('interval')}
                    className={`py-2 rounded-[10px] text-[10.5px] font-bold border transition-colors ${
                      state.sessionMode === 'interval' ? 'bg-amber-500/20 border-amber-400/45 text-amber-100' : 'bg-white/[0.03] border-white/10 text-white/55 hover:bg-white/[0.08]'
                    }`}
                  >
                    {tr('Intervaller (+30–35)', 'Intervals (+30–35)')}
                  </button>
                </div>
              </div>
              {state.sessionMode === 'interval' && (
                <div>
                  <div className="text-[10px] text-white/50 mb-1.5">{tr('Intervallängd (1:1 arbete/vila)', 'Interval length (1:1 work/rest)')}</div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[2, 3, 4, 5].map(m => {
                      const on = (state.intervalWorkMin || 2) === m;
                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() => actions.setIntervalWorkMin(m)}
                          className={`py-1.5 rounded-[10px] text-[10.5px] font-bold font-mono border transition-colors ${
                            on ? 'bg-amber-500/20 border-amber-400/45 text-amber-100' : 'bg-white/[0.03] border-white/10 text-white/55 hover:bg-white/[0.08]'
                          }`}
                        >
                          {m} min
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[10px] text-white/45 mt-1 leading-snug">
                    {tr(
                      'Återhämtning under vilopuls + 15 bpm (valfritt 1–2×/v).',
                      'Recover below resting HR + 15 bpm (optional 1–2×/wk).'
                    )}
                  </p>
                </div>
              )}
              {state.sessionMode !== 'interval' && state.durationMin >= 8 && onStartIntervalCardio && ivPreview && (
                <button
                  type="button"
                  onClick={() => onStartIntervalCardio(ivOverride)}
                  className="w-full py-2 px-3 rounded-[12px] bg-amber-500/15 border border-amber-400/30 text-amber-100 text-[10.5px] font-bold hover:bg-amber-500/25 active:scale-[0.98] transition-all"
                >
                  {tr(`▶ Kör ett enstaka intervallpass (${ivPreview.intervalReps}×${ivPreview.intervalWorkMin} min)`, `▶ Run a one-off interval session (${ivPreview.intervalReps}×${ivPreview.intervalWorkMin} min)`)}
                </button>
              )}
              {state.sessionMode === 'interval' && target.step < info.maxStep && (
                <p className="text-[10px] text-amber-200/80 leading-snug">
                  {tr('I ADaPT-mallen läggs intervaller (1–2 ggr/v) vanligtvis till först efter +35 bpm / nivå 4.', 'In the ADaPT template, intervals (1–2×/wk) are typically added only after +35 bpm / level 4.')}
                </p>
              )}
            </div>
          )}
        </section>

        {/* Kort 2: Veckorytm & läge */}
        <section className="glass-card rounded-[22px] p-4 mb-3 shrink-0 space-y-3.5">
          <div className="text-[10px] font-bold uppercase tracking-widest text-white/50">{tr('Veckorytm & läge', 'Weekly rhythm & mode')}</div>
          <WeeklyGoalPicker compact state={state} onChange={(c, st) => actions.setWeeklyGoals(c, st)} />

          <div className="pt-3 border-t border-white/10 space-y-2">
            <div className="text-xs font-semibold text-white/90">{tr('Träningsläge', 'Training mode')}</div>
            <div role="radiogroup" aria-label={tr('Träningsläge', 'Training mode')} className="grid grid-cols-3 gap-1 p-1 rounded-[12px] bg-white/[0.04] border border-white/10">
              {[
                { id: 'normal', label: tr('Normalt', 'Normal'), onClick: () => { actions.setPacingMode(false); actions.setMaintenanceMode(false); } },
                { id: 'maintenance', label: tr('Underhåll', 'Maintenance'), onClick: () => { actions.setPacingMode(false); actions.setMaintenanceMode(true); } },
                { id: 'pacing', label: tr('Pacing', 'Pacing'), onClick: () => { actions.setPacingMode(true); actions.setMaintenanceMode(false); } }
              ].map(m => {
                const on = trainingMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={m.onClick}
                    className={`py-2 px-1.5 rounded-[9px] text-[10.5px] font-bold transition-all ${
                      on
                        ? 'bg-emerald-500/20 text-emerald-100 border border-emerald-400/40 shadow-sm'
                        : 'text-white/55 hover:text-white/85 border border-transparent'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[10px] text-white/45 leading-snug">
              {trainingMode === 'pacing'
                ? tr('Pausar all upptrappning och använder pulsen som ett tak (vilopuls + 15 bpm).', 'Pauses all progression and treats HR as an upper cap (resting HR + 15 bpm).')
                : trainingMode === 'maintenance'
                  ? tr('Stannar på detta steg utan förslag om att gå upp — bra om du trivs här eller nått ditt mål.', 'Stays on this stage without prompts to move up — handy if you feel settled here.')
                  : tr('Visar frivilliga förslag att öka tid, intensitet eller ställning när loggen är stabil.', 'Shows optional prompts to raise duration, intensity, or posture when your log is steady.')}
            </p>
          </div>

          <div className="pt-3 border-t border-white/10">
            {!showPersonalGoal && !(state.personalGoal && state.personalGoal.trim()) ? (
              <button
                type="button"
                onClick={() => setShowPersonalGoal(true)}
                className="text-[11px] font-semibold text-emerald-200/85 hover:text-emerald-100 transition-colors"
              >
                + {tr('Lägg till eget vardagsmål (valfri påminnelse)', 'Add personal everyday goal (optional reminder)')}
              </button>
            ) : (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="adapt-personal-goal" className="text-xs font-semibold text-white/90">
                    {tr('Mitt vardagsmål', 'My everyday goal')}
                  </label>
                  {state.personalGoal && state.personalGoal.trim() ? (
                    <button
                      type="button"
                      onClick={() => { actions.setPersonalGoal(''); setShowPersonalGoal(false); }}
                      className="text-[10px] font-semibold text-white/45 hover:text-white/80 transition-colors"
                    >
                      {tr('Rensa', 'Clear')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowPersonalGoal(false)}
                      className="text-[10px] font-semibold text-white/45 hover:text-white/80 transition-colors"
                    >
                      {tr('Dölj', 'Hide')}
                    </button>
                  )}
                </div>
                <p className="text-[10px] text-white/45 leading-snug">
                  {tr('Valfri påminnelse som visas överst under Steg & puls — påverkar inte träningsplanen.', 'Optional reminder shown at the top of Stages & HR — does not affect your training plan.')}
                </p>
                <input
                  id="adapt-personal-goal"
                  type="text"
                  maxLength={140}
                  value={state.personalGoal || ''}
                  onChange={(e) => actions.setPersonalGoal(e.target.value)}
                  onBlur={(e) => actions.setPersonalGoal(e.target.value.trim())}
                  placeholder={tr('t.ex. promenera 20 min, laga mat stående', 'e.g. walk 20 min, cook dinner standing')}
                  className="glass-input w-full rounded-[12px] px-3 py-2 text-xs text-white placeholder:text-white/30 outline-none focus:border-emerald-400/50"
                />
              </div>
            )}
          </div>
        </section>

        {/* Kort 3: Puls & styrka */}
        <section className="glass-card rounded-[22px] p-4 mb-4 shrink-0 space-y-3">
          <div className="text-[10px] font-bold uppercase tracking-widest text-white/50">{tr('Puls & styrka', 'Heart rate & strength')}</div>

          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-white/90">{tr('Visa endast RPE', 'Show RPE only')}</div>
              <div className="text-[10px] text-white/45">{tr('Döljer pulsmål (t.ex. vid pulsreglerande läkemedel).', 'Hides HR targets (e.g. if medications affect HR).')}</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={!!state.useRpe}
              onClick={() => actions.setUseRpe(!state.useRpe)}
              className={`w-11 h-6 rounded-full relative transition-colors border shrink-0 ${state.useRpe ? 'bg-sky-500 border-sky-300/40' : 'bg-white/10 border-white/10'}`}
            >
              <span className={`absolute top-[1px] w-5 h-5 bg-white rounded-full shadow-sm transition-all ${state.useRpe ? 'right-[1px]' : 'left-[1px]'}`} />
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/10">
            <div>
              <div className="text-xs font-semibold text-white/90">{tr('Matcha styrkepositioner efter steg', 'Match strength postures to stage')}</div>
              <div className="text-[10px] text-white/45">{tr('Steg 0–2 liggande · Steg 3 +sittande · Steg 4 alla. Påverkar inte CHOP.', 'Stages 0–2 lying · Stage 3 +seated · Stage 4 all. Does not affect CHOP.')}</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={!!state.autoMatchStrengthPostures}
              onClick={() => actions.setAutoMatchStrengthPostures(!state.autoMatchStrengthPostures)}
              className={`w-11 h-6 rounded-full relative transition-colors border shrink-0 ${state.autoMatchStrengthPostures ? 'bg-emerald-500 border-emerald-300/40' : 'bg-white/10 border-white/10'}`}
            >
              <span className={`absolute top-[1px] w-5 h-5 bg-white rounded-full shadow-sm transition-all ${state.autoMatchStrengthPostures ? 'right-[1px]' : 'left-[1px]'}`} />
            </button>
          </div>

          {!state.useRpe && (
            <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/10">
              <div>
                <div className="text-xs font-semibold text-white/90">{tr('Ljudsignal vid styrke-pulstak', 'Audio alert at strength HR cap')}</div>
                <div className="text-[10px] text-white/45">{tr('Diskret signal i styrkepass om pulsen går över taket.', 'Gentle cue during strength workouts if HR stays above the cap.')}</div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={state.strengthHrAlert !== false}
                onClick={() => actions.setStrengthHrAlert(state.strengthHrAlert === false)}
                className={`w-11 h-6 rounded-full relative transition-colors border shrink-0 ${state.strengthHrAlert !== false ? 'bg-sky-500 border-sky-300/40' : 'bg-white/10 border-white/10'}`}
              >
                <span className={`absolute top-[1px] w-5 h-5 bg-white rounded-full shadow-sm transition-all ${state.strengthHrAlert !== false ? 'right-[1px]' : 'left-[1px]'}`} />
              </button>
            </div>
          )}
        </section>

        {/* Byt till CHOP */}
        {onSwitchToChop && (
          <section className="rounded-[18px] bg-white/[0.03] border border-white/10 p-3.5 mb-3 shrink-0 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-bold text-white/90">{tr('Vill du byta till CHOP?', 'Switch to CHOP schedule?')}</div>
              <p className="text-[10.5px] text-white/50 leading-snug mt-0.5">
                {chopState && chopState.started
                  ? tr('Ditt CHOP-schema ligger kvar där du slutade. ADaPT sparas också.', 'Your CHOP progress is waiting where you left off. ADaPT stays saved too.')
                  : tr(`Ungefär motsvarande start: Månad ${chopSug.month}, vecka ${chopSug.week}. ADaPT sparas.`, `Rough equivalent start: Month ${chopSug.month}, Week ${chopSug.week}. ADaPT stays saved.`)}
              </p>
            </div>
            <button
              type="button"
              onClick={onSwitchToChop}
              className="pt-btn-soft px-3 py-2 rounded-[12px] text-[10.5px] font-bold shrink-0"
            >
              {tr('Byt ›', 'Switch ›')}
            </button>
          </section>
        )}

        <button
          type="button"
          onClick={async () => {
            if (await askConfirm({
              title: tr('Nollställ ADaPT?', 'Reset ADaPT?'),
              message: tr('Alla sparade ADaPT-steg, vilopulser och symtomloggar rensas. Din allmänna träningshistorik och CHOP påverkas inte.', 'All saved ADaPT stages, resting HRs, and symptom logs will be cleared. Your general workout history and CHOP are unaffected.'),
              confirmLabel: tr('Nollställ', 'Reset'),
              tone: 'danger'
            })) {
              actions.reset();
              onClose();
            }
          }}
          className="mt-auto py-3 text-[10px] font-bold uppercase tracking-widest text-rose-300/60 hover:text-rose-300 shrink-0"
        >
          {tr('Nollställ ADaPT-programmet', 'Reset ADaPT program')}
        </button>
          </>
        )}

        {/* Senaste ADaPT-pass (redigerbara symtom för PEM) */}
        {activeTab === 'logs' && (
          recentLogs.length > 0 ? (
          <section ref={recentLogsRef} className="space-y-2 mb-4 shrink-0">
            <div className="flex justify-between items-baseline px-1">
              <span className="text-[10px] font-bold uppercase tracking-widest text-white/50">{tr('Senaste loggade pass', 'Recent logged sessions')}</span>
              <span className="text-[9.5px] text-white/35">{tr('Tryck för att ändra symtom', 'Tap to update symptoms')}</span>
            </div>
            {recentLogs.map(item => {
              const stInfo = A.getStage(item.stage);
              return (
                <div key={item.id} className={`rounded-[14px] border p-2.5 space-y-1.5 ${item.symptom == null ? 'bg-sky-500/[0.08] border-sky-400/25' : 'bg-white/[0.03] border-white/[0.08]'}`}>
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <div className="font-semibold text-white/85 truncate">
                      {item.type === 'strength'
                        ? tr('Styrka', 'Strength') + (item.passName ? ` · ${I18N ? I18N.txPassName(item.passName) : item.passName}` : '')
                        : `${stageShort(stInfo)} · ${item.workMinutes || item.minutes} min`}
                      {item.avgHr ? <span className="font-mono text-white/45 font-normal"> · ♥ {item.avgHr}</span> : null}
                      {item.inZonePct != null ? <span className="font-mono text-emerald-300/75 font-normal"> · {item.inZonePct}% {tr('i zon', 'in zone')}</span> : null}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[10px] font-mono text-white/40">{item.date}</span>
                      <button
                        type="button"
                        onClick={() => removeSession(item.id)}
                        title={tr('Ta bort loggat pass', 'Remove logged session')}
                        aria-label={tr('Ta bort loggat pass', 'Remove logged session')}
                        className="text-[10px] text-white/35 hover:text-rose-300 px-1.5 py-0.5 rounded-md hover:bg-white/[0.06] transition-colors"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                  <AdaptSymptomPicker
                    compact
                    value={item.symptom}
                    onChange={(sym) => actions.updateSessionSymptom(item.id, sym)}
                  />
                </div>
              );
            })}
          </section>
          ) : (
          <div className="rounded-[18px] bg-white/[0.03] border border-white/10 p-5 text-center text-[12px] text-white/50 shrink-0">
            {tr('Inga loggade ADaPT-pass ännu.', 'No logged ADaPT sessions yet.')}
          </div>
          )
        )}
      </div>
    );
  }

  // ---------- PROGRAMVÄXLARKORT (INSTÄLLNINGAR -> PROGRAM) ----------
  function ProgramSwitcherCard({ activeProgram, onSwitch, chopState, adaptState, baseState, onOpenChopProgram, onOpenAdaptProgram, onOpenBaseProgram }) {
    const chopDay = chopState && chopState.started && window.ChopEngine ? window.ChopEngine.currentDay(chopState) : null;
    const chopSub = chopDay
      ? tr(`Sparad: Månad ${chopDay.month}, vecka ${chopDay.week}`, `Saved: Month ${chopDay.month}, week ${chopDay.week}`)
      : tr('Ej startad ännu', 'Not started yet');
    const adaptInfo = adaptState && adaptState.started ? A.getStage(adaptState.stage) : null;
    const adaptSub = adaptInfo
      ? tr(`Sparad: ${stageShort(adaptInfo)} · nivå ${adaptState.step + 1}/${adaptInfo.maxStep + 1}`, `Saved: ${stageShort(adaptInfo)} · lvl ${adaptState.step + 1}/${adaptInfo.maxStep + 1}`)
      : tr('Ej startad ännu', 'Not started yet');
    const baseDay = baseState && baseState.started && window.BaseEngine ? window.BaseEngine.currentDay(baseState) : null;
    const baseSub = baseDay
      ? tr(`Sparad: Vecka ${baseDay.week}/8`, `Saved: Week ${baseDay.week}/8`)
      : (baseState && baseState.completedAt ? tr('Genomförd (8/8 veckor)', 'Completed (8/8 weeks)') : tr('Ej startad ännu', 'Not started yet'));

    const opts = [
      {
        id: 'chop',
        title: tr('8-månadersschema (CHOP-inspirerat)', '8-Month Schedule (CHOP-inspired)'),
        badge: tr('Kalender', 'Calendar'),
        desc: tr('Färdigt dag-för-dag-schema inspirerat av Modified Dallas med Base Pace, MSS och intervaller.', 'Ready day-by-day schedule inspired by Modified Dallas with Base Pace, MSS, and intervals.'),
        sub: chopSub,
        onOpen: chopState && chopState.started ? onOpenChopProgram : null,
        openLabel: tr('Öppna schema ›', 'Open schedule ›')
      },
      {
        id: 'adapt',
        title: tr('Stegplan (ADaPT-inspirerad)', 'Posture-Step Plan (ADaPT-inspired)'),
        badge: tr('Skonsam', 'Gentle'),
        desc: tr('Inspirerad av Utah ADaPT. 5 kroppsställningar, vilopuls + 15–20 bpm per läge och valfri egen progression.', 'Inspired by Utah ADaPT. 5 body positions, resting HR + 15–20 bpm per posture, and self-paced steps.'),
        sub: adaptSub,
        onOpen: adaptState && adaptState.started ? onOpenAdaptProgram : null,
        openLabel: tr('Öppna steg ›', 'Open stages ›')
      },
      {
        id: 'base',
        title: tr('Basbyggare (8 veckor · allmän)', 'Base Builder (8 Weeks · general)'),
        badge: tr('Allmän', 'General'),
        desc: tr('Allmän 8-veckors konditionsplan (3×10 min → 150 min/v) i Zone 2 / RPE 3–5 + 2× styrka/v. Valfri konditionsform.', 'General 8-week aerobic ramp (3×10 min → 150 min/wk) at Zone 2 / RPE 3–5 + 2× strength/wk. Any cardio activity.'),
        sub: baseSub,
        onOpen: baseState && baseState.started ? onOpenBaseProgram : null,
        openLabel: tr('Öppna schema ›', 'Open schedule ›')
      }
    ];

    return (
      <section className="glass-card p-5 sm:p-6 rounded-[22px] sm:rounded-[24px] space-y-3">
        <div>
          <div className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-white/55">
            {tr('Valfri konditionsmall', 'Optional cardio template')}
          </div>
          <p className="text-[11px] text-white/45 leading-snug mt-0.5">
            {tr(
              'Båda mallarna sparar sitt eget läge — byt fritt när som helst. Allmän styrka, långsam andning och egna pass kan alltid användas oberoende. Stäm alltid av programval med läkare eller fysioterapeut.',
              'Both templates save their own progress — switch freely anytime. General strength, slow breathing, and custom workouts can always be used independently. Always confirm your program choice with a doctor or physiotherapist.'
            )}
          </p>
        </div>
        <div className="space-y-2" role="radiogroup" aria-label={tr('Aktivt träningsprogram', 'Active training program')}>
          {opts.map(opt => {
            const active = activeProgram === opt.id;
            return (
              <div
                key={opt.id}
                className={`rounded-[16px] p-3.5 transition-all border ${
                  active ? 'pt-theme-option-active' : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.06]'
                }`}
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onSwitch(opt.id)}
                  className="w-full text-left"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-[13px] font-bold pt-ink">{opt.title}</span>
                    <span className={`text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full shrink-0 ${
                      active ? 'pt-badge-selected' : 'pt-badge-muted'
                    }`}>{active ? tr('Aktivt', 'Active') : opt.badge}</span>
                  </div>
                  <p className="text-[11px] pt-ink-2 leading-snug">{opt.desc}</p>
                  <div className="text-[10px] pt-ink-3 mt-1.5 font-medium">{opt.sub}</div>
                </button>
                {opt.onOpen && (
                  <button
                    type="button"
                    onClick={opt.onOpen}
                    className="mt-2 text-[10.5px] font-bold text-sky-300 hover:text-sky-100 transition-colors"
                  >
                    {opt.openLabel}
                  </button>
                )}
              </div>
            );
          })}
        </div>
        {ProtocolReferencesCard && <ProtocolReferencesCard compact highlight={activeProgram} />}
      </section>
    );
  }

  // ---------- ADAPT INSTÄLLNINGSKORT (INSTÄLLNINGAR -> PROGRAM) ----------
  function AdaptSettingsSection({ adapt, onOpenProgram }) {
    const { state, today, actions } = adapt;
    const info = A.getStage(state.stage);
    const target = A.targetFor(state);
    const calibration = useMemo(() => (A.evaluateCalibration ? A.evaluateCalibration(state, today) : { active: false }), [state, today]);
    const [showMeasure, setShowMeasure] = useState(false);
    const [showRpeInfo, setShowRpeInfo] = useState(false);

    return (
      <section className="glass-card p-5 sm:p-6 rounded-[22px] sm:rounded-[24px] flex flex-col gap-3">
        <div className="flex justify-between items-center gap-2">
          <div className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-white/55">
            {tr('Stegplan (ADaPT-mall) · Puls & steg', 'Posture-Step Plan (ADaPT template) · HR & stages')}
          </div>
          {onOpenProgram && (
            <button
              type="button"
              onClick={onOpenProgram}
              className="glass-btn px-2.5 py-1 rounded-lg text-[9px] font-bold uppercase tracking-wider text-emerald-200 border border-emerald-400/25 hover:bg-emerald-500/15 active:scale-95 transition-all"
            >
              {tr('Alla steg ›', 'All stages ›')}
            </button>
          )}
        </div>
        <p className="text-[11px] text-white/50 leading-relaxed -mt-1">
          {state.started
            ? tr(
                `Aktivt: ${stageName(info)} · ${state.pacingMode ? 'Pulstak' : 'Målzon'} ${target.useRpe ? fmtTarget(target) : `${fmtTarget(target)} (vila ${target.restingHr})`}.`,
                `Active: ${stageName(info)} · ${state.pacingMode ? 'HR cap' : 'Target'} ${target.useRpe ? fmtTarget(target) : `${fmtTarget(target)} (rest ${target.restingHr})`}.`
              )
            : tr(
                'Mät vilopuls i varje ny kroppsställning (5 min lugn vila) för personlig startzon (+15–20 bpm), eller styr efter RPE.',
                'Measure resting HR in each new body position (5 min quiet rest) for a personal start zone (+15–20 bpm), or pace by RPE.'
              )}
        </p>

        {!state.useRpe && (
          <div>
            <button
              type="button"
              onClick={() => setShowMeasure(v => !v)}
              className="glass-btn w-full py-2.5 rounded-[12px] text-[11px] font-bold text-sky-200 hover:bg-white/10"
            >
              {showMeasure
                ? tr('Dölj vilopulsmätare ▲', 'Hide resting HR tool ▲')
                : tr(`♥ Mät / ändra vilopuls (${stageShort(info)})`, `♥ Measure / edit resting HR (${stageShort(info)})`)}
            </button>
            {showMeasure && (
              <div className="mt-2.5">
                <RestingHrMeasurer
                  stageId={state.stage}
                  initialValue={target.restingHr}
                  state={state}
                  onSave={(bpm) => { actions.setRestingHr(state.stage, bpm); setShowMeasure(false); }}
                  onCancel={() => setShowMeasure(false)}
                />
              </div>
            )}
          </div>
        )}

        <div className="pt-2 border-t border-white/10">
          <WeeklyGoalPicker state={state} onChange={(c, st) => actions.setWeeklyGoals(c, st)} />
        </div>

        <div className="flex justify-between items-center gap-3 pt-2 border-t border-white/10">
          <div>
            <div className="text-xs sm:text-sm text-white/90 font-semibold">{tr('Försiktigt tempo (Pacing)', 'Gentle pacing mode')}</div>
            <div className="text-[10px] text-white/50 leading-snug">{tr('Pausar all upptrappning och använder pulsen som ett tak (vilopuls + 15 bpm) i stället för ett mål att nå.', 'Pauses all progression and treats HR as a cap (resting HR + 15 bpm) instead of a target to reach.')}</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={!!state.pacingMode}
            onClick={() => actions.setPacingMode(!state.pacingMode)}
            className={`w-11 h-6 rounded-full relative transition-colors border shrink-0 ${state.pacingMode ? 'bg-emerald-500 border-emerald-300/40' : 'bg-white/10 border-white/10'}`}
          >
            <span className={`absolute top-[1px] w-5 h-5 bg-white rounded-full shadow-sm transition-all ${state.pacingMode ? 'right-[1px]' : 'left-[1px]'}`} />
          </button>
        </div>

        <div className="flex justify-between items-center gap-3 pt-2 border-t border-white/10">
          <div>
            <div className="text-xs sm:text-sm text-white/90 font-semibold">{tr('Visa endast RPE (dölj pulsmål)', 'Show RPE only (hide HR targets)')}</div>
            <div className="text-[10px] text-white/50 leading-snug">{tr('Rekommenderas om läkemedel påverkar pulsen eller om du hellre styr på känsla.', 'Recommended if medications affect your heart rate or if you prefer pacing by feel.')}</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={!!state.useRpe}
            onClick={() => actions.setUseRpe(!state.useRpe)}
            className={`w-11 h-6 rounded-full relative transition-colors border shrink-0 ${state.useRpe ? 'bg-sky-500 border-sky-300/40' : 'bg-white/10 border-white/10'}`}
          >
            <span className={`absolute top-[1px] w-5 h-5 bg-white rounded-full shadow-sm transition-all ${state.useRpe ? 'right-[1px]' : 'left-[1px]'}`} />
          </button>
        </div>

        {RpeInfoModal && (
          <>
            <button
              type="button"
              onClick={() => setShowRpeInfo(true)}
              aria-haspopup="dialog"
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-[12px] bg-white/[0.04] border border-white/10 text-[10.5px] font-bold text-white/75 hover:bg-white/[0.08] transition-colors"
            >
              <span className="flex items-center gap-2">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="opacity-75 shrink-0">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="16" x2="12" y2="12" />
                  <line x1="12" y1="8" x2="12.01" y2="8" />
                </svg>
                {tr('Vad betyder RPE (0–10)?', 'What does RPE (0–10) mean?')}
              </span>
              <span className="text-white/45 shrink-0">{tr('Visa ›', 'Show ›')}</span>
            </button>
            <RpeInfoModal open={showRpeInfo} onClose={() => setShowRpeInfo(false)} lo={target && target.rpe} hi={target && target.rpe} />
          </>
        )}

        <div className="flex justify-between items-center gap-3 pt-2 border-t border-white/10">
          <div>
            <div className="text-xs sm:text-sm text-white/90 font-semibold">{tr('Matcha styrkepositioner efter steg', 'Match strength postures to stage')}</div>
            <div className="text-[10px] text-white/50 leading-snug">{tr('Filtrerar styrkepass automatiskt efter ditt ADaPT-steg (t.ex. bara liggande i Steg 0–2).', 'Automatically filters strength workouts to your ADaPT stage (e.g. lying only in Stages 0–2).')}</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={!!state.autoMatchStrengthPostures}
            onClick={() => actions.setAutoMatchStrengthPostures(!state.autoMatchStrengthPostures)}
            className={`w-11 h-6 rounded-full relative transition-colors border shrink-0 ${state.autoMatchStrengthPostures ? 'bg-emerald-500 border-emerald-300/40' : 'bg-white/10 border-white/10'}`}
          >
            <span className={`absolute top-[1px] w-5 h-5 bg-white rounded-full shadow-sm transition-all ${state.autoMatchStrengthPostures ? 'right-[1px]' : 'left-[1px]'}`} />
          </button>
        </div>

        {!state.useRpe && (
          <div className="flex justify-between items-center gap-3 pt-2 border-t border-white/10">
            <div>
              <div className="text-xs sm:text-sm text-white/90 font-semibold">{tr('Ljudsignal vid styrke-pulstak', 'Audio alert at strength HR cap')}</div>
              <div className="text-[10px] text-white/50 leading-snug">{tr('Ger en diskret ton om pulsen ligger över ADaPT-taket under styrkepass.', 'Plays a gentle cue if HR stays above the ADaPT cap during strength workouts.')}</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={state.strengthHrAlert !== false}
              onClick={() => actions.setStrengthHrAlert(state.strengthHrAlert === false)}
              className={`w-11 h-6 rounded-full relative transition-colors border shrink-0 ${state.strengthHrAlert !== false ? 'bg-sky-500 border-sky-300/40' : 'bg-white/10 border-white/10'}`}
            >
              <span className={`absolute top-[1px] w-5 h-5 bg-white rounded-full shadow-sm transition-all ${state.strengthHrAlert !== false ? 'right-[1px]' : 'left-[1px]'}`} />
            </button>
          </div>
        )}

        <PostureHrExplainer />
      </section>
    );
  }

  window.ChopUI = Object.assign(window.ChopUI || {}, {
    useAdapt,
    ProgramSwitchPill,
    StartStageHelper,
    PostureHrExplainer,
    AdaptSymptomPicker,
    RestingHrMeasurer,
    AdaptWeekForecast,
    AdaptHomeCard,
    AdaptSetupView,
    AdaptProgramView,
    ProgramSwitcherCard,
    AdaptSettingsSection
  });
})();
