/*
 * CHOP-programmet: hemmakort, startval, programöversikt, konditionstimer, inställningar och onboarding.
 * Kräver js/ui-shared.jsx, js/ui-hr.jsx och js/ui-routines.jsx före i index.html.
 */
(function () {
  const { useState, useEffect, useRef, useMemo, useCallback } = React;
  const CHOP = window.CHOP;
  const E = window.ChopEngine;
  const HR = window.HR;
  const I18N = window.I18N;
  const {
    COLORS, BTN_PRIMARY, BTN_SECONDARY, BTN_GHOST, HERO_TONES, CARDIO_TIMING_BOUNDS,
    TIMER_KEY, ROUTINE_PLAYER_KEY, HR_SESSION_KEY, STATUS_UI,
    fmt, posLabel, BackIcon, Icon, askConfirm,
    GearButton, StepperRow, QuickSettingsModal,
    FlowHeader, FlowHero, Notice, ChoiceGroup, SourcesDisclosure,
    ExerciseRing, StrengthLevelSlider, useScreenWakeLock,
    useHrMonitor, HrLine, HrConnect, HrSummary, HrHeaderButton,
    useBike, BikeCardioBar,
    PreCardioWarmupSelect, resolvePreCardioWarmup, RoutinePlayer,
    ProgramSwitchPill, StartStageHelper, PostureHrExplainer, AdaptSymptomPicker,
    tr, LangToggle, ThemePicker, AndroidAppCard, ProtocolReferencesCard, RpeInfoModal
  } = window.ChopUI;

  const describeDay = (d) => I18N ? I18N.txDescribeDay(d, CHOP.describeDay(d)) : CHOP.describeDay(d);
  const zoneInfo = (z) => I18N ? I18N.txZoneInfo(z, CHOP.ZONES[z]) : CHOP.ZONES[z];
  const modeInfo = (m) => I18N ? I18N.txModeInfo(m, CHOP.MODE_INFO[m] || {}) : (CHOP.MODE_INFO[m] || {});
  const monthInfo = (m) => I18N ? I18N.txMonthInfo(m, CHOP.MONTH_INFO[m] || {}) : (CHOP.MONTH_INFO[m] || {});
  const transitionGuide = () => I18N ? I18N.txTransitionGuide(CHOP.POSTURE_TRANSITION_GUIDE) : CHOP.POSTURE_TRANSITION_GUIDE;
  const expectationsGuide = () => I18N && I18N.txExpectationsGuide ? I18N.txExpectationsGuide(CHOP.EXPECTATIONS_GUIDE) : CHOP.EXPECTATIONS_GUIDE;
  const zoneTargetText = (z, zones) => {
    const t = CHOP.zoneTarget(z, zones).text;
    if (!(I18N && I18N.isEn())) return t;
    return t.replace(/^upp mot /i, 'Up to ').replace(/^under /i, '<').replace(/^valfri$/i, 'Optional');
  };

  function ExpectationsGuide({ defaultOpen = false, className = '' }) {
    const [open, setOpen] = useState(!!defaultOpen);
    const g = expectationsGuide();
    if (!g || !g.title) return null;
    return (
      <div className={className}>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(v => !v)}
          className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-[14px] bg-white/[0.04] border border-white/10 text-[11px] font-semibold text-white/80 hover:bg-white/[0.08] transition-colors text-left"
        >
          <span>{g.title}</span>
          <span className="text-[10px] text-white/50 shrink-0">{open ? tr('Dölj ▲', 'Hide ▲') : tr('Råd ▼', 'Tips ▼')}</span>
        </button>
        {open && (
          <div className="mt-2 rounded-[16px] bg-white/[0.03] border border-white/10 p-3.5 space-y-2.5 text-left">
            <p className="text-[11px] text-white/70 leading-relaxed">{g.intro}</p>
            <div className="space-y-1.5">
              {(g.points || []).map((pt, idx) => (
                <div key={idx} className="rounded-[10px] bg-slate-950/40 border border-white/[0.06] px-2.5 py-2">
                  <div className="text-[11px] font-bold text-white/90">{pt.title}</div>
                  <p className="text-[10.5px] text-white/60 leading-snug mt-0.5">{pt.text}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  function PostureTransitionGuide({ defaultOpen = false, className = '' }) {
    const [open, setOpen] = useState(!!defaultOpen);
    const g = transitionGuide();
    if (!g || !g.title) return null;
    return (
      <div className={className}>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(v => !v)}
          className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-[14px] bg-sky-500/[0.08] border border-sky-400/20 text-[11px] font-semibold text-sky-100/90 hover:bg-sky-500/[0.14] transition-colors text-left"
        >
          <span>{g.title}</span>
          <span className="text-[10px] text-sky-200/70 shrink-0">{open ? tr('Dölj ▲', 'Hide ▲') : tr('Råd ▼', 'Tips ▼')}</span>
        </button>
        {open && (
          <div className="mt-2 rounded-[16px] bg-white/[0.03] border border-white/10 p-3.5 space-y-3 text-left">
            <p className="text-[11px] text-white/70 leading-relaxed">{g.intro}</p>
            <div className="rounded-[12px] bg-emerald-500/[0.08] border border-emerald-400/20 px-3 py-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-200/90 mb-0.5">{g.readyTitle}</div>
              <p className="text-[11px] text-white/70 leading-snug">{g.ready}</p>
            </div>
            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-white/50">{g.optionsTitle}</div>
              {(g.options || []).map((opt, idx) => (
                <div key={idx} className="rounded-[10px] bg-slate-950/40 border border-white/[0.06] px-2.5 py-2">
                  <div className="text-[11px] font-bold text-white/90">{opt.title}</div>
                  <p className="text-[10.5px] text-white/60 leading-snug mt-0.5">{opt.text}</p>
                </div>
              ))}
            </div>
            {g.pemNote && (
              <p className="text-[10.5px] text-amber-200/85 bg-amber-500/10 border border-amber-400/20 rounded-[12px] px-3 py-2 leading-snug">
                {g.pemNote}
              </p>
            )}
            {g.afterNote && (
              <p className="text-[10px] text-white/55 leading-snug">{g.afterNote}</p>
            )}
          </div>
        )}
      </div>
    );
  }

  function useChop() {
    const [state, setState] = useState(() => E.sync(E.load()));
    const [today, setToday] = useState(E.todayStr());

    useEffect(() => { E.save(state); }, [state]);

    useEffect(() => {
      const refresh = () => { setToday(E.todayStr()); setState(s => E.sync(s)); };
      const onVis = () => { if (document.visibilityState === 'visible') refresh(); };
      document.addEventListener('visibilitychange', onVis);
      const t = setInterval(refresh, 60000);
      return () => { document.removeEventListener('visibilitychange', onVis); clearInterval(t); };
    }, []);

    const actions = useMemo(() => ({
      start: (m, w) => setState(s => E.start(s, m, w)),
      goTo: (i) => setState(s => E.goTo(s, i)),
      selectDay: (i) => setState(s => E.goTo(s, i, undefined, { keepDone: true })),
      step: (d) => setState(s => E.step(s, d)),
      shiftWeek: (d) => setState(s => E.shiftWeek(s, d)),
      restartMonth: () => setState(s => E.restartMonth(s)),
      skipRest: () => setState(s => E.skipRestNow(s)),
      completePart: (p) => setState(s => E.completePart(s, p)),
      completePartAt: (i, p) => setState(s => E.completePartAt(s, i, p)),
      completePartIfPending: (p) => setState(s => {
        const d = E.currentDay(s);
        if (!d || E.status(s) !== 'today' || d.parts.indexOf(p) === -1 || E.isPartDone(s, s.idx, p)) return s;
        return E.completePart(s, p);
      }),
      undoPart: (i, p) => setState(s => E.undoPart(s, i, p)),
      undoLastToday: () => setState(s => E.undoLastToday(s)),
      setZones: (z) => setState(s => ({ ...s, zones: { ...s.zones, ...z }, zonesConfigured: true })),
      resetZones: () => setState(s => ({ ...s, zones: { ...CHOP.DEFAULT_ZONES }, zonesConfigured: true })),
      setBetaBlocker: (v) => setState(s => ({ ...s, betaBlocker: v, zonesConfigured: true })),
      markZonesConfigured: () => setState(s => ({ ...s, zonesConfigured: true })),
      reset: () => setState(s => ({ ...E.defaultState(), zones: s.zones, betaBlocker: s.betaBlocker, zonesConfigured: s.zonesConfigured }))
    }), []);

    return { state: E.sync(state, today), today, actions };
  }

  // ---------- SMÅ KOMPONENTER ----------
  const NORDIC_KIND = {
    rest: 'bg-[#88BC9E]/15 text-[#B8DFC8]',
    recovery: 'bg-[#88BC9E]/15 text-[#B8DFC8]',
    base: 'bg-[#7EB7CE]/15 text-[#C5E3EF]',
    mss: 'bg-[#E2AE72]/20 text-[#F4D6B0]',
    race: 'bg-[#E5807E]/20 text-[#F6C5C4]',
    interval: 'bg-[#E5807E]/20 text-[#F6C5C4]',
    strength: 'bg-[#E2AE72]/20 text-[#F4D6B0]'
  };

  function KindTag({ kind }) {
    const info = CHOP.KIND_INFO[kind];
    const c = COLORS[info.color];
    const cls = NORDIC_KIND[kind] || `${c.soft} ${c.text}`;
    return <span className={`text-[10px] font-bold uppercase tracking-[0.09em] px-2.5 py-0.5 rounded-full ${cls}`}>{I18N ? I18N.txKind(kind, info.title) : info.title}</span>;
  }

  function compactZoneValue(text) {
    return String(text || '')
      .replace(/^upp mot /i, '≤')
      .replace(/^up to /i, '≤')
      .replace(/^under /i, '<')
      .replace(/^över /i, '>')
      .replace(/^above /i, '>');
  }

  const NORDIC_ZONE_DOT = {
    warmup: 'bg-[#8FA9B5]',
    active_rest: 'bg-[#8FA9B5]',
    recovery: 'bg-[#88BC9E]',
    cooldown: 'bg-[#8FA9B5]',
    base: 'bg-[#7EB7CE]',
    mss: 'bg-[#E2AE72]',
    race: 'bg-[#E5807E]'
  };

  function ZoneChips({ day, zones, betaBlocker }) {
    if (!day.cardio) return null;
    const seen = [];
    day.cardio.segments.forEach(s => { if (seen.indexOf(s.zone) === -1 && s.zone !== 'interval_rest') seen.push(s.zone); });
    const primaryZones = { base: 1, mss: 1, race: 1 };
    return (
      <div className="flex flex-wrap gap-1.5">
        {seen.map(z => {
          const zi = zoneInfo(z), c = COLORS[zi.color];
          const isPrimary = !!primaryZones[z];
          const rawVal = betaBlocker ? `RPE ${zi.rpe[0]}–${zi.rpe[1]}` : zoneTargetText(z, zones);
          const value = betaBlocker ? rawVal : compactZoneValue(rawVal);
          const dotCls = NORDIC_ZONE_DOT[z] || c.solid;
          return (
            <span
              key={z}
              className={`inline-flex items-center gap-1.5 text-[10px] px-2.5 py-1 rounded-full font-medium ${
                isPrimary
                  ? 'bg-[#7EB7CE]/15 text-[#DCEFF6]'
                  : 'bg-white/[0.05] text-[#A6A198]'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotCls}`} />
              <span className={isPrimary ? 'font-bold' : 'font-semibold text-[#C8C3B9]'}>{zi.short}</span>
              <span className="font-mono text-[#E8E4DC] tabular-nums">{value}</span>
            </span>
          );
        })}
      </div>
    );
  }

  function SegmentList({ day, zones, betaBlocker }) {
    if (!day.cardio) return null;
    // Slå ihop intervallerna till en rad för läsbarhet.
    const rows = [];
    day.cardio.segments.forEach(s => {
      if (s.zone === 'race' || s.zone === 'interval_rest') {
        let r = rows.find(x => x.interval);
        if (!r) { r = { interval: true, reps: s.reps, minutes: s.minutes, total: 0 }; rows.push(r); }
        r.total += s.seconds;
      } else rows.push(s);
    });
    return (
      <div className="space-y-1">
        {rows.map((r, i) => {
          if (r.interval) {
            const c = COLORS.rose;
            return (
              <div key={i} className="flex items-center gap-2 text-[12px]">
                <span className={`w-2 h-2 rounded-full ${c.solid}`} />
                <span className="text-white/80 flex-1">{r.reps} × {r.minutes} min all out <span className="text-white/40">{tr(`(vila ${r.minutes * CHOP.INTERVAL_REST_FACTOR} min emellan)`, `(rest ${r.minutes * CHOP.INTERVAL_REST_FACTOR} min between)`)}</span></span>
                <span className="font-mono text-white/50 text-[11px]">{betaBlocker ? 'RPE 7–9' : zoneTargetText('race', zones)}</span>
              </div>
            );
          }
          const zi = zoneInfo(r.zone), c = COLORS[zi.color];
          return (
            <div key={i} className="flex items-center gap-2 text-[12px]">
              <span className={`w-2 h-2 rounded-full ${c.solid}`} />
              <span className="text-white/80 flex-1">{r.minutes} min {zi.name}</span>
              <span className="font-mono text-white/50 text-[11px]">{betaBlocker ? `RPE ${zi.rpe[0]}–${zi.rpe[1]}` : zoneTargetText(r.zone, zones)}</span>
            </div>
          );
        })}
      </div>
    );
  }

  // ---------- HEMKORT ----------
  function isDefaultZones(z) {
    if (!z) return true;
    const d = CHOP.DEFAULT_ZONES;
    return z.bpLow === d.bpLow && z.bpHigh === d.bpHigh && z.mssLow === d.mssLow && z.mssHigh === d.mssHigh && z.rpLow === d.rpLow && z.rpHigh === d.rpHigh && z.recMax === d.recMax;
  }

  function ChopHomeCard({ chop, onOpenProgram, onSetup, onStartCardio, onStartStrength, customPasses = [], onStartCustomStrength = null, onCreateCustomPass = null, onOpenStrengthSetup = null, onOpenZones, onChangeLevel, strength, activeProgram = 'chop', onSwitchProgram, adaptState, allowedPostures, dismissedSeatedMilestones, onEnableSeated, onDismissSeatedMilestone, onContinueBase, onOpenCardio, onToggleStandingTrack, showStandingPrompt = false, onDismissStandingPrompt }) {
    const { state, today, actions } = chop;
    const status = E.status(state, today);
    const [showAltStrength, setShowAltStrength] = useState(false);

    useEffect(() => {
      setShowAltStrength(false);
    }, [state.idx]);

    const day = state.started && status !== 'finished' ? E.currentDay(state) : null;
    const seatedMilestone = (day && allowedPostures && allowedPostures.sittande === false)
      ? (day.month >= 4 ? 'm4w1' : (day.month === 3 && day.week >= 3 ? 'm3w3' : (day.month === 3 ? 'm3w1' : null)))
      : null;
    const showSeatedReminder = !!(seatedMilestone && onEnableSeated && !(dismissedSeatedMilestones && dismissedSeatedMilestones[seatedMilestone]));

    // Subtil färgton i hörnet efter dagens typ — helt utan neonkant, styrd av aktivt färgtema.
    const isStrengthOnly = !!(day && day.strength && !day.cardio && status === 'today');
    const isRestOrDone = status === 'done' || !!(day && day.rest);
    const heroToneClass = isRestOrDone
      ? 'pt-hero-rest'
      : isStrengthOnly
        ? 'pt-hero-strength'
        : 'pt-hero-cardio';
    const eyebrowColor = isRestOrDone
      ? 'pt-eyebrow-rest'
      : isStrengthOnly
        ? 'pt-eyebrow-strength'
        : 'pt-eyebrow-cardio';

    const showSwitcher = !!(ProgramSwitchPill && onSwitchProgram && !state.started);
    const shell = (children) => (
      <section className={`nordic-hero ${heroToneClass} mb-3.5 shrink-0 rounded-[24px] p-4 sm:p-5 relative overflow-hidden`}>
        <div className="flex justify-between items-center gap-2 mb-2.5">
          <div className="flex items-center gap-2 min-w-0">
            {showSwitcher && <ProgramSwitchPill activeProgram={activeProgram} onSwitch={onSwitchProgram} />}
            <span className={`text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.1em] truncate ${eyebrowColor} ${showSwitcher ? 'hidden min-[370px]:inline' : ''}`}>
              {state.started ? tr('8-månadersschema · Idag', "8-Month Schedule · Today") : tr('8-månaders', '8-month')}
            </span>
          </div>
          {state.started && (
            <button
              type="button"
              onClick={onOpenProgram}
              className="pt-btn-soft text-[11px] font-semibold px-3 py-1 rounded-full transition-colors shrink-0"
            >
              {tr('Schema ›', 'Schedule ›')}
            </button>
          )}
        </div>
        {children}
      </section>
    );

    if (status === 'not_started') {
      return shell(
        <div>
          <p className="text-[13px] text-[#C8C3B9] leading-relaxed mb-3">{tr('Stegvist träningsprogram inspirerat av CHOP/Modified Dallas: liggande cykel först, sedan gradvis upprätt. Appen håller koll på vilodagar, pass, tider och pulsmål.', 'Gradual training program inspired by the CHOP/Modified Dallas protocol: recumbent bike first, then gradually upright. The app tracks rest days, sessions, timers, and heart rate targets.')}</p>
          {adaptState && adaptState.started && (
            <p className="text-[11px] text-[#A6D3B8] mb-3 leading-snug">
              {tr('✓ Ditt ADaPT-läge sparas orört — du kan byta fram och tillbaka när som helst.', '✓ Your ADaPT progress stays saved — you can switch back and forth anytime.')}
            </p>
          )}
          <button type="button" onClick={onSetup} className="pt-btn-fjord w-full py-3 rounded-[16px] font-bold text-[13px] tracking-wide active:scale-[0.98] transition-all">{tr('Kom igång', 'Get started')}</button>
        </div>
      );
    }

    if (status === 'finished') {
      return shell(
        <div className="space-y-2.5">
          <p className="text-lg font-bold text-[#F4F1EA]">{tr('🎉 Programmet är genomfört!', '🎉 Program completed!')}</p>
          <p className="text-[12px] text-[#C8C3B9] leading-relaxed">
            {tr('Fortsätt träna regelbundet för att behålla det du byggt upp — sikta gärna på 30–60 minuter de flesta dagar i veckan.', 'Keep training regularly to maintain your progress — aim for 30–60 minutes on most days of the week.')}
          </p>
          <ul className="text-[11px] text-[#A6A198] space-y-1 leading-relaxed list-disc pl-4">
            <li>{tr('Välj fritt träningsformer du trivs med, t.ex. vanlig styrketräning, yoga, gruppträning eller idrott. Undvik dock hård träning i värme.', 'Choose activities you enjoy, such as regular strength training, yoga, group classes, or sports. Avoid intense exercise in heat.')}</li>
            <li>{tr('Vid sjukdom, uppehåll eller bakslag är det bara att börja om i lugn takt — gärna liggande eller sittande först — och trappa upp igen.', 'After illness, breaks, or setbacks, simply restart gently — ideally recumbent or seated first — and build back up.')}</li>
          </ul>
          <div className="pt-1 flex flex-wrap gap-2">
            {onContinueBase && (
              <button
                type="button"
                onClick={onContinueBase}
                className="pt-btn-sand px-3.5 py-2 rounded-xl text-[11px] font-bold transition-all active:scale-[0.98]"
              >
                {tr('Fortsätt med Basbyggare (v. 8)', 'Continue with Base Builder (Wk 8)')}
              </button>
            )}
            {onOpenCardio && (
              <button
                type="button"
                onClick={onOpenCardio}
                className="pt-btn-fjord px-3.5 py-2 rounded-xl text-[11px] font-bold transition-all active:scale-[0.98]"
              >
                {tr('Fortsätt med Fri kondition', 'Continue with Open Cardio')}
              </button>
            )}
            <button
              type="button"
              onClick={async () => {
                if (await askConfirm({
                  title: tr('Upprepa månad 8?', 'Repeat month 8?'),
                  message: tr('Du flyttas till första dagen i månad 8 och kan fortsätta använda schemat som underhåll.', 'You will move to the first day of month 8 and can continue using the schedule for maintenance.'),
                  confirmLabel: tr('Starta månad 8', 'Start month 8'),
                  tone: 'info'
                })) {
                  actions.goTo(CHOP.MONTH_START[8]);
                }
              }}
              className="px-3.5 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-[11px] font-semibold text-[#F4F1EA] transition-colors"
            >
              {tr('Upprepa månad 8', 'Repeat month 8')}
            </button>
          </div>
        </div>
      );
    }

    const missed = E.missedInfo(state, today);
    const weekSt = state.started && status !== 'finished' ? E.weekStatus(state, today) : null;
    const canUndoToday = !!(state.log && state.log[0] && state.log[0].date === today);

    if (status === 'done') {
      return shell(
        <div>
          <div className="flex items-center gap-2.5 mb-2">
            <span className="w-6 h-6 rounded-full bg-[#88BC9E]/20 text-[#B8DFC8] flex items-center justify-center text-xs font-bold shrink-0">✓</span>
            <span className="font-bold text-[#DCEFE3] text-[15px]">{tr('Dagens träning är klar', "Today's training is done")}</span>
          </div>
          <p className="text-[12px] text-[#A6A198]">{tr('Nästa', 'Next')}: <span className="text-[#F4F1EA] font-medium">{day.rest ? tr('Vilodag', 'Rest day') : describeDay(day)}</span> <span className="text-[#7E7A72]">({posLabel(day)})</span></p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => actions.goTo(state.idx)} className="text-[11px] font-semibold text-[#A6D3B8] hover:text-[#F4F1EA] transition-colors">{tr('Gör nästa pass redan idag ›', 'Do next session today ›')}</button>
            {canUndoToday && (
              <button
                type="button"
                onClick={async () => {
                  if (await askConfirm({
                    title: tr('Ångra senaste passet?', 'Undo latest session?'),
                    message: tr('Klarmarkeringen för ditt senaste pass idag tas bort.', 'The completion mark for your latest session today will be removed.'),
                    confirmLabel: tr('Ångra', 'Undo'),
                    tone: 'warning'
                  })) actions.undoLastToday();
                }}
                className="text-[11px] font-medium text-[#A6A198] hover:text-[#F4F1EA] transition-colors"
              >
                {tr('Ångra senaste', 'Undo latest')}
              </button>
            )}
          </div>
        </div>
      );
    }

    const c = day.cardio;
    const cardioDone = E.isPartDone(state, state.idx, 'cardio');
    const strengthDone = E.isPartDone(state, state.idx, 'strength');
    const cMode = c ? modeInfo(c.mode) : {};
    const hasBoth = !!(c && day.strength);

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

    const blockBox = (done) => hasBoth
      ? `rounded-[18px] p-3.5 ${done ? 'bg-[#88BC9E]/10' : 'bg-white/[0.04]'}`
      : '';

    return shell(
      <div>
        <div className="text-[11px] font-medium text-[#A6A198] mb-2">{posLabel(day)}</div>
        {missed && (
          <div className="bg-[#29231B] rounded-[16px] p-3 mb-3">
            <p className="text-[11px] text-[#F1DFC2] leading-relaxed">
              {state.lastTrainingDate
                ? tr(`${missed.daysSinceLast} dagar sedan senaste träningen.`, `${missed.daysSinceLast} days since your last workout.`)
                : tr(`Dagens pass har väntat i ${missed.days} dagar.`, `Today's session has been waiting for ${missed.days} days.`)}{' '}
              {missed.advice === 'repeat_week' && tr('Pauser och skov händer alla. Välj om du vill mjukstarta om veckan, eller fortsätta lugnt där du är (gärna tillbakalutad).', 'Breaks and flares happen to everyone. Choose whether to restart this week gently, or continue calmly where you are (recumbent is always fine).')}
              {missed.advice === 'back_week' && tr('Efter omkring en veckas paus brukar en mjuk omstart fungera bäst — backa gärna en vecka eller ta dagens pass lugnare i Läge 1.', 'After about a week off, a gentle restart usually works best — consider stepping back a week or doing today’s session easier in Mode 1.')}
              {missed.advice === 'restart_month' && tr('Efter ett längre uppehåll kan det vara skönt att börja om månaden eller backa några veckor och trappa upp i lugn takt.', 'After a longer break, restarting the month or stepping back a few weeks lets you build back up calmly.')}
            </p>
            <div className="flex gap-2 mt-2">
              {missed.advice === 'repeat_week' && <button type="button" onClick={async () => { if (await askConfirm({ title: tr('Gör om veckan?', 'Repeat week?'), message: tr('Du flyttas tillbaka till första dagen i veckan.', 'You will move back to the first day of this week.'), confirmLabel: tr('Gör om veckan', 'Repeat week'), tone: 'warning' })) actions.shiftWeek(0); }} className="text-[10px] font-bold px-3 py-1.5 rounded-full bg-[#E2AE72]/20 text-[#F4D6B0] hover:bg-[#E2AE72]/30 transition-colors">{tr('Gör om veckan', 'Repeat week')}</button>}
              {missed.advice === 'back_week' && <button type="button" onClick={async () => { if (await askConfirm({ title: tr('Backa en vecka?', 'Go back 1 week?'), message: tr('Du flyttas tillbaka en vecka i programmet.', 'You will move back one week in the program.'), confirmLabel: tr('Backa 1 vecka', 'Back 1 week'), tone: 'warning' })) actions.shiftWeek(-1); }} className="text-[10px] font-bold px-3 py-1.5 rounded-full bg-[#E2AE72]/20 text-[#F4D6B0] hover:bg-[#E2AE72]/30 transition-colors">{tr('Backa 1 vecka', 'Back 1 week')}</button>}
              {missed.advice === 'restart_month' && <button type="button" onClick={async () => { if (await askConfirm({ title: tr('Börja om månaden?', 'Restart month?'), message: tr('Du flyttas tillbaka till första dagen i månaden.', 'You will move back to the first day of this month.'), confirmLabel: tr('Börja om', 'Restart'), tone: 'warning' })) actions.restartMonth(); }} className="text-[10px] font-bold px-3 py-1.5 rounded-full bg-[#E2AE72]/20 text-[#F4D6B0] hover:bg-[#E2AE72]/30 transition-colors">{tr('Börja om månaden', 'Restart month')}</button>}
            </div>
          </div>
        )}
        {!missed && weekSt && !day.rest && weekSt.daysOffInRow >= 3 && (
          <div className="bg-[#29231B] rounded-[16px] p-3 mb-3">
            <p className="text-[11px] text-[#F1DFC2] leading-relaxed">
              {tr(
                `${weekSt.daysOffInRow} vilodagar i rad — CHOP rekommenderar högst 2 vilodagar i rad. Ta gärna dagens pass lugnt idag.`,
                `${weekSt.daysOffInRow} rest days in a row — CHOP recommends no more than 2 rest days in a row. Feel free to take today's session easy.`
              )}
            </p>
          </div>
        )}
        {!missed && weekSt && !day.rest && weekSt.daysOffInRow < 3 && weekSt.weekStretched && (
          <div className="bg-[#29231B] rounded-[16px] p-3 mb-3">
            <p className="text-[11px] text-[#F1DFC2] leading-relaxed">
              {tr(
                `Den här veckan har pågått i ${weekSt.weekSpanDays} dagar (${weekSt.doneTrainingDays}/${weekSt.totalTrainingDays} träningsdagar klara). Vill du göra om veckan enligt CHOP:s 7-dagarsprincip?`,
                `This week has spanned ${weekSt.weekSpanDays} days (${weekSt.doneTrainingDays}/${weekSt.totalTrainingDays} training days done). Want to repeat the week per CHOP's 7-day guideline?`
              )}
            </p>
            <div className="flex gap-2 mt-2">
              <button
                type="button"
                onClick={async () => {
                  if (await askConfirm({
                    title: tr('Gör om veckan?', 'Repeat week?'),
                    message: tr('Du flyttas tillbaka till första dagen i veckan.', 'You will move back to the first day of this week.'),
                    confirmLabel: tr('Gör om veckan', 'Repeat week'),
                    tone: 'warning'
                  })) actions.shiftWeek(0);
                }}
                className="text-[10px] font-bold px-3 py-1.5 rounded-full bg-[#E2AE72]/20 text-[#F4D6B0] hover:bg-[#E2AE72]/30 transition-colors"
              >
                {tr('Gör om veckan', 'Repeat week')}
              </button>
            </div>
          </div>
        )}

        {showSeatedReminder && (
          <div className="mb-3 rounded-[14px] bg-[#7EB7CE]/15 border border-[#7EB7CE]/25 px-3 py-2 flex items-center justify-between gap-2">
            <p className="text-[11px] text-[#DCEFF6] leading-snug">
              {tr(
                'Sittande styrkeövningar är avstängda — vill du slå på dem igen?',
                'Seated strength exercises are currently off — want to turn them back on?'
              )}
            </p>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onEnableSeated}
                className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-[#7EB7CE]/25 text-[#DCEFF6] hover:bg-[#7EB7CE]/35"
              >
                {tr('Slå på', 'Enable')}
              </button>
              {onDismissSeatedMilestone && (
                <button
                  type="button"
                  aria-label={tr('Stäng', 'Dismiss')}
                  onClick={() => onDismissSeatedMilestone(seatedMilestone)}
                  className="w-6 h-6 rounded-full text-white/50 hover:text-white hover:bg-white/10 text-[11px] flex items-center justify-center"
                >✕</button>
              )}
            </div>
          </div>
        )}

        {showStandingPrompt && onToggleStandingTrack && (
          <div className="mb-3 rounded-[14px] bg-amber-400/12 border border-amber-300/30 px-3 py-2.5 space-y-2 text-[11px] text-amber-100 leading-snug">
            <div>
              <strong>{tr('Månad 5+: Prova stående styrka A/B?', 'Month 5+: Try Standing Strength A/B?')}</strong>{' '}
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

        {day.rest ? (
          <div>
            <div className="flex items-center gap-2.5 mb-2">
              <KindTag kind="rest" />
              <span className="text-[16px] font-bold text-[#F4F1EA]">{tr('Återhämtning', 'Recovery')}</span>
            </div>
            <p className="text-[13px] text-[#B8B3A9] leading-relaxed">{tr('Vila och ladda om. Programmet går vidare automatiskt imorgon.', 'Rest and recharge. The program advances automatically tomorrow.')}</p>
            <button type="button" onClick={actions.skipRest} className="mt-3 text-[11px] font-semibold text-[#A6D3B8] hover:text-[#F4F1EA] transition-colors">{tr('Hoppa över vilan ›', 'Skip rest day ›')}</button>
          </div>
        ) : (
          <div className={hasBoth ? 'space-y-3' : 'space-y-2.5'}>
            {c && (
              <div className={blockBox(cardioDone)}>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <KindTag kind={c.kind} />
                    <span className="text-[16px] font-bold text-[#F4F1EA] truncate">{describeDay({ ...day, strength: false })}</span>
                  </div>
                  <span className="text-[12px] font-mono text-[#A6A198] shrink-0 tabular-nums">{c.totalMin} min</span>
                </div>
                <p className="text-[12px] text-[#A6A198] mb-3 leading-snug">{cMode.label}: {cMode.text}</p>
                <ZoneChips day={day} zones={state.zones} betaBlocker={state.betaBlocker} />
                {cardioDone ? (
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <p className="text-[12px] text-[#A6D3B8] font-semibold">{tr('✓ Cardio klar', '✓ Cardio done')}</p>
                    {hasBoth && !strengthDone && (
                      <button type="button" onClick={() => actions.undoPart(state.idx, 'cardio')} className="text-[11px] text-[#A6A198] hover:text-[#F4F1EA] transition-colors">{tr('Ångra', 'Undo')}</button>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={onStartCardio}
                    className="pt-btn-fjord w-full mt-4 py-3 rounded-[16px] font-bold text-[13px] tracking-wide active:scale-[0.98] transition-all"
                  >
                    {c.kind === 'recovery' ? tr('▶ Starta recovery', '▶ Start recovery') : tr('▶ Starta kondition', '▶ Start cardio')}
                  </button>
                )}
              </div>
            )}
            {onOpenZones && !state.zonesConfigured && isDefaultZones(state.zones) && (
              <div className="rounded-[16px] bg-white/[0.045] px-3.5 py-2.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenZones}
                  className="flex-1 text-left min-w-0 active:scale-[0.99] transition-transform"
                >
                  <div className="text-[11px] font-semibold text-[#C8E2ED] leading-snug">
                    {state.betaBlocker
                      ? tr('♥ Styr med puls eller RPE? Ställ in pulszoner eller bekräfta RPE ›', '♥ Pace by HR or RPE? Set HR zones or confirm RPE ›')
                      : tr('♥ Anpassa pulszoner efter ålder eller välj RPE ›', '♥ Customize HR zones by age or choose RPE ›')}
                  </div>
                  <div className="text-[10px] text-[#8E8A82] leading-snug mt-0.5">
                    {state.betaBlocker
                      ? tr('RPE är valt just nu — pulszoner används som standard utan betablockerare.', 'RPE is currently active — HR zones are standard off beta blockers.')
                      : tr('Standardzonerna (125–145) är exempel för ~20 år.', 'Default zones (125–145) are examples for ~20 yrs old.')}
                  </div>
                </button>
                <button
                  type="button"
                  aria-label={state.betaBlocker ? tr('Behåll RPE-läge', 'Keep RPE mode') : tr('Behåll standardzoner', 'Keep default zones')}
                  onClick={actions.markZonesConfigured}
                  className="w-7 h-7 rounded-full hover:bg-white/10 text-[#8E8A82] hover:text-[#F4F1EA] text-xs flex items-center justify-center shrink-0"
                >✕</button>
              </div>
            )}
            {day.strength && (
              <div className={blockBox(strengthDone)}>
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <KindTag kind="strength" />
                    <span className="text-[16px] font-bold text-[#F4F1EA] truncate">
                      {strength ? (I18N ? I18N.txPassName(strength.next.label) : strength.next.label) : 'Pass 2'}
                    </span>
                  </div>
                  <span className="text-[12px] font-mono text-[#A6A198] shrink-0 tabular-nums">
                    {strength ? `~${strength.next.minutes} min` : '20–30 min'}
                  </span>
                </div>
                {strengthDone ? (
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[12px] text-[#A6D3B8] font-semibold">{tr('✓ Styrka klar', '✓ Strength done')}</p>
                    {hasBoth && !cardioDone && (
                      <button type="button" onClick={() => actions.undoPart(state.idx, 'strength')} className="text-[11px] text-[#A6A198] hover:text-[#F4F1EA] transition-colors">{tr('Ångra', 'Undo')}</button>
                    )}
                  </div>
                ) : (
                  <div>
                    {weekSt && weekSt.strengthYesterday && (
                      <p className="text-[10.5px] text-amber-200/85 leading-snug mb-2">
                        {tr('Tips: Du tränade styrka igår — CHOP rekommenderar minst en dags vila mellan styrkepass.', 'Tip: You did strength training yesterday — CHOP recommends at least one rest day between strength sessions.')}
                      </p>
                    )}
                    {StrengthLevelSlider && onChangeLevel && strength && strength.level != null && (
                      <StrengthLevelSlider
                        level={strength.level}
                        onChange={onChangeLevel}
                        nextLabel={strength.next.trackLabel || tr('Helkropp', 'Full body')}
                        className="mb-3.5"
                      />
                    )}
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => onStartStrength(strength ? strength.next.id : 'pass2')}
                        className="pt-btn-sand flex-1 py-3 rounded-[16px] font-bold text-[13px] tracking-wide active:scale-[0.98] transition-all"
                      >
                        {tr('▶ Starta styrka', '▶ Start strength')}
                      </button>
                      <button
                        type="button"
                        onClick={() => actions.completePart('strength')}
                        className="pt-btn-soft px-4 py-3 rounded-[16px] font-semibold text-[12px] active:scale-[0.98] transition-all shrink-0"
                      >
                        {tr('✓ Klar', '✓ Done')}
                      </button>
                    </div>
                    {onToggleStandingTrack && strength && strength.isStandingTrack && (
                      <div className="mt-2.5">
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
                      <div className="mt-2.5">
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
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // ---------- STARTVAL ----------
  function ChopSetupView({ chop, onClose, onDone }) {
    const [month, setMonth] = useState(1);
    const [week, setWeek] = useState(1);
    const weeks = CHOP.weeksInMonth(month);

    return (
      <div className="h-full flex flex-col p-5 sm:p-7 overflow-y-auto scrollbar-hide">
        <header className="flex items-center mb-5 shrink-0">
          <button type="button" aria-label={tr('Tillbaka', 'Back')} onClick={onClose} className="p-2 -ml-2 rounded-full mr-2 hover:bg-white/5"><BackIcon /></button>
          <h1 className="text-sm font-bold uppercase text-white/55 tracking-widest">{tr('Var vill du börja?', 'Where would you like to start?')}</h1>
        </header>
        <p className="text-[12px] text-white/60 leading-relaxed mb-3">{tr('De flesta börjar på månad 1, vecka 1 — välj bara senare om du redan har påbörjat schemat (uppvärmning/nedvarvning kan kortas via ⚙ i passet). Kroppsställningen (liggande, tillbakalutad, upprätt) anpassar du alltid efter vad kroppen tål, inte efter kalendern.', 'Most people start at Month 1, Week 1 — only pick a later week if you have already started the schedule (warm-up/cool-down can be shortened via ⚙ in the timer). Always match body posture (supine, recumbent, upright) to what you tolerate rather than the calendar.')}</p>
        <details className="mb-4 rounded-[14px] bg-white/[0.04] border border-white/10 px-3.5 py-2.5 text-[11px] text-white/65 leading-relaxed">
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
        <div className="space-y-2 mb-5">
          {CHOP.MONTHS.map(m => {
            const mi = monthInfo(m.month);
            return (
              <button key={m.month} type="button" onClick={() => { setMonth(m.month); setWeek(1); }}
                className={`w-full text-left p-3 rounded-[16px] border transition-colors ${month === m.month ? 'border-cyan-400/50 bg-cyan-500/10' : 'border-white/10 bg-white/5 hover:bg-white/10'}`}>
                <div className="flex justify-between items-baseline">
                  <span className="font-bold text-sm text-white">{tr('Månad', 'Month')} {m.month}: {mi.title}</span>
                  <span className="text-[10px] text-white/55">{m.weeks.length} {tr('v', 'wk')}</span>
                </div>
                <p className="text-[11px] text-white/60 mt-0.5">{mi.text}</p>
              </button>
            );
          })}
        </div>
        <div className="mb-5">
          <div className="text-[10px] font-bold uppercase tracking-widest text-white/55 mb-2">{tr('Vecka', 'Week')}</div>
          <div className="flex gap-2">
            {Array.from({ length: weeks }, (_, i) => i + 1).map(w => (
              <button key={w} type="button" aria-pressed={week === w} onClick={() => setWeek(w)} className={`flex-1 py-2.5 rounded-[12px] font-bold text-sm ${week === w ? 'bg-cyan-500 text-slate-950' : 'bg-white/5 text-white/75'}`}>{w}</button>
            ))}
          </div>
        </div>
        <button type="button" onClick={() => { chop.actions.start(month, week); onDone(); }} className="w-full py-4 bg-cyan-500 text-slate-950 rounded-[18px] font-black uppercase text-[12px] tracking-widest shrink-0 mt-auto active:scale-[0.98]">
          {tr(`Starta månad ${month}, vecka ${week}`, `Start Month ${month}, Week ${week}`)}
        </button>
      </div>
    );
  }

  // ---------- PROGRAMVY ----------
  const STATUS_STYLE = {
    done: { icon: '✓', cls: 'text-emerald-300 bg-emerald-500/15' },
    partial: { icon: '½', cls: 'text-amber-300 bg-amber-500/15' },
    skipped: { icon: '–', cls: 'text-white/55 bg-white/5' },
    rest_past: { icon: '·', cls: 'text-white/45 bg-white/5' },
    current: { icon: '●', cls: 'text-cyan-300 bg-cyan-500/20' },
    upcoming: { icon: '', cls: 'text-white/45 bg-white/5' }
  };

  function ChopProgramView({ chop, onClose, onStartCardio, onSetup, adaptState, onSwitchToAdapt }) {
    const { state, today, actions } = chop;
    const cur = E.currentDay(state) || CHOP.DAYS[CHOP.DAYS.length - 1];
    const [view, setView] = useState({ month: cur.month, week: cur.week });
    const [openIdx, setOpenIdx] = useState(null);

    useEffect(() => { setView({ month: cur.month, week: cur.week }); }, [cur.month, cur.week]);

    const weeks = CHOP.weeksInMonth(view.month);
    const start = CHOP.weekStartIndex(view.month, view.week);
    const days = CHOP.DAYS.slice(start, start + 7);

    const moveWeek = (delta) => {
      let { month, week } = view;
      week += delta;
      if (week < 1) { if (month === 1) return; month -= 1; week = CHOP.weeksInMonth(month); }
      if (week > CHOP.weeksInMonth(month)) { if (month === 8) return; month += 1; week = 1; }
      setView({ month, week });
      setOpenIdx(null);
    };

    const btn = 'glass-btn px-2.5 py-2 rounded-[12px] text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-white/80 hover:text-white hover:bg-white/10 active:scale-95 transition-all';
    const resetBtn = 'px-2.5 py-2 rounded-[12px] bg-white/[0.03] border border-white/10 text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-white/60 hover:text-amber-200 hover:border-amber-400/30 hover:bg-amber-500/10 active:scale-95 transition-all';

    return (
      <div className="h-full flex flex-col p-4 sm:p-6 overflow-y-auto scrollbar-hide">
        <header className="flex items-center mb-4 shrink-0">
          <button type="button" aria-label={tr('Tillbaka', 'Back')} onClick={onClose} className="p-2 -ml-2 rounded-full mr-2 hover:bg-white/10 transition-colors"><BackIcon /></button>
          <h1 className="text-sm font-bold uppercase text-white/65 tracking-widest">{tr('Programschema', 'Program Schedule')}</h1>
        </header>

        {/* Aktuell position + snabbnavigering */}
        <section className="glass-card border-cyan-400/25 rounded-[22px] p-4 mb-4 shrink-0">
          <div className="text-[10px] font-bold uppercase tracking-widest text-cyan-300/80 mb-1">{tr('Du är här', 'You are here')}</div>
          <div className="font-bold text-white text-[15px]">{E.isFinished(state) ? tr('Programmet är klart', 'Program completed') : posLabel(cur)}</div>
          <div className="text-[12px] text-white/60 mb-3">{E.isFinished(state) ? '' : describeDay(cur)}</div>
          <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
            <button type="button" className={btn} onClick={() => actions.shiftWeek(-1)}>{tr('« Vecka', '« Week')}</button>
            <button type="button" className={btn} onClick={() => actions.step(-1)}>{tr('‹ Dag', '‹ Day')}</button>
            <button type="button" className={btn} onClick={() => actions.step(1)}>{tr('Dag ›', 'Day ›')}</button>
            <button type="button" className={btn} onClick={() => actions.shiftWeek(1)}>{tr('Vecka »', 'Week »')}</button>
          </div>
          <div className="grid grid-cols-2 gap-1.5 sm:gap-2 mt-2">
            <button type="button" className={resetBtn} onClick={async () => { if (await askConfirm({ title: tr('Gör om veckan?', 'Repeat week?'), message: tr('Du flyttas tillbaka till första dagen i veckan.', 'You will move back to the first day of this week.'), confirmLabel: tr('Gör om veckan', 'Repeat week'), tone: 'warning' })) actions.shiftWeek(0); }}>{tr('Gör om veckan', 'Repeat week')}</button>
            <button type="button" className={resetBtn} onClick={async () => { if (await askConfirm({ title: tr('Börja om månaden?', 'Restart month?'), message: tr('Du flyttas tillbaka till första dagen i månaden.', 'You will move back to the first day of this month.'), confirmLabel: tr('Börja om', 'Restart'), tone: 'warning' })) actions.restartMonth(); }}>{tr('Börja om månaden', 'Restart month')}</button>
          </div>
        </section>

        {/* Månad/vecka-väljare */}
        <div className="grid grid-cols-8 gap-1 mb-3 shrink-0">
          {CHOP.MONTHS.map(m => (
            <button key={m.month} type="button" aria-pressed={view.month === m.month} onClick={() => { setView({ month: m.month, week: 1 }); setOpenIdx(null); }}
              className={`py-2 rounded-[10px] text-[11px] font-bold transition-all active:scale-95 ${view.month === m.month ? 'bg-white text-slate-950 shadow-sm' : m.month === cur.month ? 'bg-cyan-500/20 border border-cyan-400/35 text-cyan-200' : 'glass-btn text-white/60 hover:text-white'}`}>M{m.month}</button>
          ))}
        </div>
        <div className="flex items-center justify-between mb-2.5 shrink-0">
          <button type="button" aria-label={tr('Föregående vecka', 'Previous week')} onClick={() => moveWeek(-1)} className="glass-btn p-2 rounded-full text-white/75 hover:text-white hover:bg-white/10 active:scale-95 transition-all"><BackIcon /></button>
          <div className="text-center">
            <div className="text-sm font-bold text-white">{tr('Månad', 'Month')} {view.month} · {tr('Vecka', 'Week')} {view.week}</div>
            <div className="text-[10px] text-white/55">{monthInfo(view.month).title} · {weeks} {tr('veckor', 'weeks')}</div>
          </div>
          <button type="button" aria-label={tr('Nästa vecka', 'Next week')} onClick={() => moveWeek(1)} className="glass-btn p-2 rounded-full text-white/75 hover:text-white hover:bg-white/10 active:scale-95 transition-all rotate-180"><BackIcon /></button>
        </div>
        {monthInfo(view.month).text && (
          <p className="text-[11px] text-white/55 leading-relaxed text-center px-2 mb-3 shrink-0">{monthInfo(view.month).text}</p>
        )}
        {(view.month === 4 || view.month === 5) && (
          <PostureTransitionGuide key={`guide-m${view.month}`} className="mb-3 shrink-0" />
        )}

        <div className="space-y-2 pb-4">
          {days.map(d => {
            const st = E.dayStatus(state, d.index, today);
            const ss = STATUS_STYLE[st];
            const open = openIdx === d.index;
            const isCur = d.index === state.idx;
            return (
              <div key={d.index} className={`rounded-[16px] border transition-colors ${isCur ? 'border-cyan-400/40 bg-cyan-500/5' : 'border-white/10 bg-white/[0.03]'}`}>
                <button onClick={() => setOpenIdx(open ? null : d.index)} className="w-full flex items-center gap-3 p-3 text-left">
                  <span className={`w-7 h-7 shrink-0 rounded-full flex items-center justify-center text-[12px] font-black ${ss.cls}`}>{ss.icon}</span>
                  <span className="w-8 text-[11px] font-bold uppercase text-white/50">{I18N ? I18N.txDayShort(d.dayShort) : d.dayShort}</span>
                  <span className="flex-1 min-w-0">
                    <span className={`block text-[13px] truncate ${d.rest ? 'text-white/35' : 'text-white/90 font-semibold'}`}>{describeDay(d)}</span>
                    {d.cardio && <span className="block text-[10px] text-white/35">{modeInfo(d.cardio.mode).label}</span>}
                  </span>
                  {d.cardio && <span className="text-[11px] font-mono text-white/45">{d.cardio.totalMin}′</span>}
                  {!d.rest && <KindTag kind={d.kind} />}
                </button>
                {open && (
                  <div className="px-3 pb-3 pt-1 border-t border-white/5 space-y-3">
                    <SegmentList day={d} zones={state.zones} betaBlocker={state.betaBlocker} />
                    {d.strength && <p className="text-[12px] text-violet-300">{tr('+ Styrketräning (ben & bål, 20–30 min)', '+ Strength training (legs & core, 20–30 min)')}</p>}
                    {d.rest && <p className="text-[12px] text-white/50">{tr('Ingen träning. Vila och återhämtning.', 'No workout. Rest and recovery.')}</p>}
                    <div className="flex flex-wrap gap-2">
                      {!isCur && (() => {
                        const sameWeek = d.month === cur.month && d.week === cur.week;
                        return (
                          <button
                            onClick={() => {
                              if (sameWeek) actions.selectDay(d.index);
                              else actions.goTo(d.index);
                              setOpenIdx(null);
                            }}
                            className="flex-1 py-2.5 px-3 rounded-[12px] bg-cyan-500/20 text-cyan-200 text-[10px] font-bold uppercase tracking-widest"
                          >
                            {tr('Gör till dagens', "Set as today's")}
                          </button>
                        );
                      })()}
                      {!isCur && d.month === cur.month && d.week === cur.week && d.strength && !E.isPartDone(state, d.index, 'strength') && (
                        <button
                          type="button"
                          onClick={() => actions.completePartAt(d.index, 'strength')}
                          className="py-2.5 px-3 rounded-[12px] bg-violet-500/20 text-violet-200 text-[10px] font-bold uppercase tracking-widest"
                        >
                          {tr('✓ Styrka klar', '✓ Strength done')}
                        </button>
                      )}
                      {d.cardio && isCur && !E.isPartDone(state, d.index, 'cardio') && (
                        <button onClick={() => { if (E.status(state, today) === 'done') actions.goTo(d.index); onStartCardio(); }} className="flex-1 py-2.5 rounded-[12px] bg-cyan-500 text-slate-950 text-[10px] font-black uppercase tracking-widest">
                          {d.cardio.kind === 'recovery' ? tr('▶ Starta recovery', '▶ Start recovery') : tr('▶ Starta kondition', '▶ Start cardio')}
                        </button>
                      )}
                      {(st === 'done' || st === 'partial') && d.parts.map(p => E.isPartDone(state, d.index, p) && (
                        <span key={p} className="text-[10px] text-white/40 self-center">{p === 'cardio' ? tr('Cardio', 'Cardio') : tr('Styrka', 'Strength')}: {state.done[d.index][p]}</span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {ProtocolReferencesCard && <ProtocolReferencesCard compact highlight="chop" className="mb-2 shrink-0" />}

        {onSwitchToAdapt && (
          <div className="rounded-[16px] bg-white/[0.03] border border-white/10 p-3 mb-2 flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0 text-left">
              <div className="text-[11px] font-bold text-white/85">
                {adaptState && adaptState.started
                  ? tr('Växla till ADaPT (stegvis)', 'Switch to ADaPT (step-based)')
                  : tr('Känns kalendern för brant?', 'Calendar feel too steep?')}
              </div>
              <p className="text-[10.5px] text-white/50 leading-snug mt-0.5">
                {tr('Prova ADaPT (stegvis med vilopuls per ställning) — ditt CHOP-schema sparas orört.', 'Try ADaPT (step-based with resting HR per posture) — your CHOP schedule stays saved.')}
              </p>
            </div>
            <button
              type="button"
              onClick={onSwitchToAdapt}
              className="pt-btn-sage px-3 py-1.5 rounded-full text-[11px] font-bold shrink-0"
            >
              {tr('Byt ›', 'Switch ›')}
            </button>
          </div>
        )}

        <button onClick={async () => { if (await askConfirm({ title: tr('Starta om programmet?', 'Restart program?'), message: tr('Du börjar om från början och all programhistorik nollställs.', 'You will start over from the beginning and all program progress will be reset.'), confirmLabel: tr('Nollställ', 'Reset'), tone: 'danger' })) { actions.reset(); onSetup(); } }}
          className="mt-auto py-3 text-[10px] font-bold uppercase tracking-widest text-rose-300/60 hover:text-rose-300 shrink-0">{tr('Starta om programmet', 'Restart program')}</button>
      </div>
    );
  }


  function RpeScale({ lo, hi, color }) {
    const c = COLORS[color];
    return (
      <div className="flex gap-[3px] items-end h-6">
        {Array.from({ length: 11 }, (_, i) => (
          <div key={i} className={`flex-1 rounded-sm ${i >= lo && i <= hi ? c.solid : 'bg-white/10'}`} style={{ height: `${30 + i * 7}%` }} />
        ))}
      </div>
    );
  }

  function HrZoneGauge({ bpm, stats, target, tolerance, status }) {
    const gradId = useRef('hr-bell-' + Math.random().toString(36).slice(2, 8)).current;
    if (!bpm || !target || target.low == null || target.high == null) return null;
    const tolLow = tolerance && tolerance.low > 0 ? tolerance.low : 0;
    const tolHigh = tolerance && tolerance.high > 0 ? tolerance.high : 0;
    const pad = Math.max(10, Math.round((target.high - target.low) * 0.6));
    const min = target.low - tolLow - pad;
    const max = target.high + tolHigh + pad;
    const span = Math.max(1, max - min);
    const pct = (v) => Math.max(0, Math.min(100, ((v - min) / span) * 100));
    const tolLeft = pct(target.low - tolLow);
    const tolRight = pct(target.high + tolHigh);
    const tolWidth = Math.max(2, tolRight - tolLeft);
    const coreLeft = pct(target.low);
    const coreRight = pct(target.high);
    const coreWidth = Math.max(4, coreRight - coreLeft);
    const markerLeft = pct(bpm);
    const liveStatus = bpm > target.high + tolHigh ? 'above' : bpm < target.low - tolLow ? 'below' : (bpm >= target.low && bpm <= target.high ? 'in' : 'near');
    const dotCls = (liveStatus || status) === 'above' ? 'bg-rose-400' : (liveStatus || status) === 'below' ? 'bg-amber-300' : 'bg-emerald-300';

    // Bell curve over recent rolling window: taller when concentrated (low SD), lower & wider when spread out.
    const mean = stats && stats.mean != null ? stats.mean : bpm;
    const rawSd = stats && stats.count >= 2 && stats.sd != null ? stats.sd : 2.2;
    const minSigma = 1.4;
    const maxSigma = Math.max(4, span * 0.28);
    const sigma = Math.max(minSigma, Math.min(maxSigma, rawSd));
    const peakRatio = Math.max(0.24, Math.min(1, minSigma / sigma));
    const W = 300;
    const H = 30;
    const steps = 64;
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const frac = i / steps;
      const x = frac * W;
      const v = min + frac * span;
      const z = (v - mean) / sigma;
      const g = Math.exp(-0.5 * z * z);
      const y = H - peakRatio * (H - 3) * g;
      pts.push(`${x.toFixed(1)},${y.toFixed(2)}`);
    }
    const lineD = `M ${pts.join(' L ')}`;
    const areaD = `M 0,${H} L ${pts.join(' L ')} L ${W},${H} Z`;
    const coreX1 = (coreLeft / 100) * W;
    const coreX2 = (coreRight / 100) * W;

    return (
      <div className="my-2 px-0.5" aria-hidden="true">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="w-full h-7 block overflow-visible mb-0.5">
          <defs>
            <linearGradient id={`${gradId}-fill`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="rgba(251,191,36,0.30)" />
              <stop offset={`${tolLeft}%`} stopColor="rgba(251,191,36,0.30)" />
              <stop offset={`${tolLeft}%`} stopColor="rgba(52,211,153,0.24)" />
              <stop offset={`${coreLeft}%`} stopColor="rgba(52,211,153,0.24)" />
              <stop offset={`${coreLeft}%`} stopColor="rgba(52,211,153,0.48)" />
              <stop offset={`${coreRight}%`} stopColor="rgba(52,211,153,0.48)" />
              <stop offset={`${coreRight}%`} stopColor="rgba(52,211,153,0.24)" />
              <stop offset={`${tolRight}%`} stopColor="rgba(52,211,153,0.24)" />
              <stop offset={`${tolRight}%`} stopColor="rgba(251,113,133,0.32)" />
              <stop offset="100%" stopColor="rgba(251,113,133,0.32)" />
            </linearGradient>
            <linearGradient id={`${gradId}-stroke`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="rgba(251,191,36,0.80)" />
              <stop offset={`${tolLeft}%`} stopColor="rgba(251,191,36,0.80)" />
              <stop offset={`${tolLeft}%`} stopColor="rgba(110,231,183,0.65)" />
              <stop offset={`${coreLeft}%`} stopColor="rgba(110,231,183,0.65)" />
              <stop offset={`${coreLeft}%`} stopColor="rgba(110,231,183,0.95)" />
              <stop offset={`${coreRight}%`} stopColor="rgba(110,231,183,0.95)" />
              <stop offset={`${coreRight}%`} stopColor="rgba(110,231,183,0.65)" />
              <stop offset={`${tolRight}%`} stopColor="rgba(110,231,183,0.65)" />
              <stop offset={`${tolRight}%`} stopColor="rgba(251,113,133,0.85)" />
              <stop offset="100%" stopColor="rgba(251,113,133,0.85)" />
            </linearGradient>
          </defs>
          <line x1={coreX1} x2={coreX1} y1="2" y2={H} stroke="rgba(52,211,153,0.22)" strokeDasharray="2 2" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          <line x1={coreX2} x2={coreX2} y1="2" y2={H} stroke="rgba(52,211,153,0.22)" strokeDasharray="2 2" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          <path d={areaD} fill={`url(#${gradId}-fill)`} />
          <path d={lineD} fill="none" stroke={`url(#${gradId}-stroke)`} strokeWidth="1.75" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        </svg>
        <div className="relative h-2 rounded-full bg-white/10 overflow-visible">
          {(tolLow > 0 || tolHigh > 0) && (
            <div className="absolute top-0 bottom-0 rounded-full bg-emerald-400/20" style={{ left: `${tolLeft}%`, width: `${tolWidth}%` }} />
          )}
          <div className="absolute top-0 bottom-0 rounded-full bg-emerald-400/55" style={{ left: `${coreLeft}%`, width: `${coreWidth}%` }} />
          <div
            className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full border-2 border-[#16191D] shadow transition-all duration-100 ${dotCls}`}
            style={{ left: `${markerLeft}%` }}
          />
        </div>
      </div>
    );
  }


  function ChopCardioView({ chop, adaptSession = null, openSession = null, adaptActions = null, audio, choice, groinConfig, preCardioWarmup = 'none', personalWarmupId = null, onPreCardioWarmup, stretchAfterCardio = true, customPasses = [], removedPassIds = [], onStartPrepPass, autoReady = false, postures, exercises, cardioTiming, onCardioTiming, onChoice, onClose, onComplete, notificationsEnabled = true, workoutNotificationsEnabled = true, vibrateAlerts = false, onToggleNotificationsSetting }) {
    const { state, actions } = chop;
    const customSession = openSession || adaptSession;
    const isCustom = !!customSession;
    const isOpen = !!openSession;
    const isAdapt = !!adaptSession && !openSession;
    const day = isCustom ? customSession.day : E.currentDay(state);
    const sessionKicker = isCustom ? tr(customSession.kickerSv, customSession.kickerEn) : posLabel(day);
    const warmupMin = isCustom
      ? customSession.warmupMin
      : (cardioTiming && cardioTiming.warmupMin != null
        ? Math.min(CARDIO_TIMING_BOUNDS.warmupMin.max, Math.max(CARDIO_TIMING_BOUNDS.warmupMin.min, Math.round(cardioTiming.warmupMin)))
        : CARDIO_TIMING_BOUNDS.warmupMin.def);
    const cooldownMin = isCustom
      ? customSession.cooldownMin
      : (cardioTiming && cardioTiming.cooldownMin != null
        ? Math.min(CARDIO_TIMING_BOUNDS.cooldownMin.max, Math.max(CARDIO_TIMING_BOUNDS.cooldownMin.min, Math.round(cardioTiming.cooldownMin)))
        : CARDIO_TIMING_BOUNDS.cooldownMin.def);
    const [sessionMod, setSessionMod] = useState({ workScale: 1, asBasePace: false, intervalRestFactor: 1, skipIntervalRecovery: false });
    const [chopRpe, setChopRpe] = useState(null);
    const [chopSymptom, setChopSymptom] = useState(null);
    const [showPartialSave, setShowPartialSave] = useState(false);
    const [showPulseCalc, setShowPulseCalc] = useState(false);
    const [pulseCalc, setPulseCalc] = useState({ running: false, startedAt: null, count: 0, remaining: 15, bpm: null });
    const segs = useMemo(() => {
      if (isCustom) return day.cardio.segments;
      if (CHOP.buildCardioSegments) {
        return CHOP.buildCardioSegments(day, {
          warmupMin: cardioTiming && cardioTiming.warmupMin != null ? warmupMin : undefined,
          cooldownMin: cardioTiming && cardioTiming.cooldownMin != null ? cooldownMin : undefined,
          workScale: sessionMod.workScale,
          asBasePace: sessionMod.asBasePace,
          intervalRestFactor: sessionMod.intervalRestFactor,
          skipIntervalRecovery: sessionMod.skipIntervalRecovery
        });
      }
      return day.cardio.segments.map(s => {
        if (s.zone === 'warmup' && cardioTiming && cardioTiming.warmupMin != null) return { ...s, minutes: warmupMin, seconds: warmupMin * 60 };
        if (s.zone === 'cooldown' && cardioTiming && cardioTiming.cooldownMin != null) return { ...s, minutes: cooldownMin, seconds: cooldownMin * 60 };
        return s;
      });
    }, [isCustom, day, cardioTiming, warmupMin, cooldownMin, sessionMod]);
    const zones = isCustom ? customSession.zones : state.zones;
    const beta = isCustom ? !!customSession.betaBlocker : state.betaBlocker;
    const [showSettings, setShowSettings] = useState(false);
    const [showRpeInfo, setShowRpeInfo] = useState(false);
    const [adaptSymptom, setAdaptSymptom] = useState(null);

    useEffect(() => {
      if (!pulseCalc.running || !pulseCalc.startedAt) return;
      const t = setInterval(() => {
        const rem = Math.max(0, 15 - (Date.now() - pulseCalc.startedAt) / 1000);
        if (rem <= 0) {
          setPulseCalc(p => ({ ...p, running: false, remaining: 0, bpm: p.count * 4 }));
        } else {
          setPulseCalc(p => ({ ...p, remaining: rem }));
        }
      }, 150);
      return () => clearInterval(t);
    }, [pulseCalc.running, pulseCalc.startedAt]);

    const starts = useMemo(() => {
      const a = []; let t = 0;
      segs.forEach(s => { a.push(t); t += s.seconds; });
      return a;
    }, [segs]);
    const total = useMemo(() => segs.reduce((sum, s) => sum + s.seconds, 0), [segs]);
    const totalMin = Math.round(total / 60);

    const defaultActivity = isOpen
      ? (openSession.defaultActivity || choice?.activity || 'cycling')
      : isAdapt
        ? (adaptSession.stageInfo.defaultActivity || 'cycling')
        : (choice?.activity || 'cycling');
    const defaultPosition = isOpen
      ? (openSession.defaultPosition || choice?.position || 'reclined')
      : isAdapt
        ? (adaptSession.stageInfo.defaultPosition || 'reclined')
        : (choice?.position || 'reclined');

    // Återuppta pågående pass efter omladdning (t.ex. om telefonen låste sig).
    const [timer, setTimer] = useState(() => {
      try {
        const saved = JSON.parse(localStorage.getItem(TIMER_KEY) || 'null');
        if (saved && typeof saved === 'object' && !Array.isArray(saved) && saved.idx === day.index && saved.code === day.cardio.code && Number.isFinite(saved.offset) && saved.offset >= 0 && (!saved.running || Number.isFinite(saved.resumedAt))) {
          return {
            id: window.ChopStretch.newSessionId(),
            activity: defaultActivity,
            position: defaultPosition,
            ready: true,
            prepStatus: 'unknown',
            ...saved,
            ...(autoReady ? { ready: true, prepStatus: 'done', prepRoutine: null } : {})
          };
        }
      } catch (e) {}
      return { idx: day.index, code: day.cardio.code, offset: 0, resumedAt: null, running: false, id: window.ChopStretch.newSessionId(), activity: defaultActivity, position: defaultPosition, ready: !!autoReady, prepStatus: autoReady ? 'done' : 'not-offered' };
    });
    useEffect(() => {
      if (!isCustom) return;
      setTimer(t => {
        const nextOffset = Math.min(total, t.offset);
        if (t.code === day.cardio.code && nextOffset === t.offset) return t;
        return { ...t, code: day.cardio.code, offset: nextOffset };
      });
    }, [isCustom, day.cardio.code, total]);
    const [, setTick] = useState(0);
    const [error, setError] = useState('');
    const completeRef = useRef(false);
    const hrSavedRef = useRef(null);
    const runSpansRef = useRef(timer.offset > 0 ? [[0, timer.offset]] : []);
    const mutedRef = useRef({ voice: !!timer.voiceMuted, sounds: !!timer.soundsMuted });
    const [notificationsOn, setNotificationsOn] = useState(false);
    const [notificationBusy, setNotificationBusy] = useState(false);
    const [notificationError, setNotificationError] = useState('');
    const [showAllActivities, setShowAllActivities] = useState(false);
    const notificationMountedRef = useRef(true);
    const notificationRef = useRef(null);
    if (!notificationRef.current) {
      notificationRef.current = window.CardioNotifications.create(window, error => {
        console.error('Kunde inte visa konditionsavisering', error);
        if (notificationMountedRef.current) {
          setNotificationsOn(false);
          setNotificationError(tr('Kunde inte visa eller ta bort aviseringen. Kontrollera webbläsarens aviseringsbehörighet.', 'Could not show or dismiss notification. Check browser notification permission.'));
        }
      });
    }

    const enableNotifications = useCallback(async (silentFail = false) => {
      if (!notificationRef.current.supported()) return false;
      setNotificationBusy(true);
      try {
        await notificationRef.current.enable();
        if (notificationMountedRef.current) {
          setNotificationsOn(true);
          setNotificationError('');
        } else {
          await notificationRef.current.disable();
        }
        return true;
      } catch (e) {
        console.error('Kunde inte aktivera konditionsavisering', e);
        if (notificationMountedRef.current && !silentFail) setNotificationError(e.message);
        return false;
      } finally {
        if (notificationMountedRef.current) setNotificationBusy(false);
      }
    }, []);

    useEffect(() => {
      const nativeBridge = typeof window !== 'undefined' ? window.AndroidCardio : null;
      const nativeGranted = nativeBridge
        ? (typeof nativeBridge.hasNotificationPermission === 'function' ? !!nativeBridge.hasNotificationPermission() : true)
        : false;
      const canAutoEnable = nativeGranted ||
        (window.Notification && window.Notification.permission === 'granted');
      if (notificationsEnabled && !timer.notificationsMuted && notificationRef.current.supported() && canAutoEnable) {
        enableNotifications(true);
      }
      return () => {
        notificationMountedRef.current = false;
        notificationRef.current.disable();
      };
    }, []);

    const toggleNotifications = async () => {
      setNotificationError('');
      if (notificationsOn) {
        setNotificationsOn(false);
        setTimer(t => ({ ...t, notificationsMuted: true }));
        if (onToggleNotificationsSetting) onToggleNotificationsSetting(false);
        await notificationRef.current.disable();
        return;
      }
      setTimer(t => ({ ...t, notificationsMuted: false }));
      const ok = await enableNotifications(false);
      if (ok && onToggleNotificationsSetting) onToggleNotificationsSetting(true);
    };

    const toggleMute = (channel) => {
      const muted = !mutedRef.current[channel];
      mutedRef.current[channel] = muted;
      if (channel === 'voice' && muted && window.speechSynthesis) window.speechSynthesis.cancel();
      setTimer(t => ({ ...t, [channel === 'voice' ? 'voiceMuted' : 'soundsMuted']: muted }));
    };
    const cardioTone = (freq, duration) => { if (!mutedRef.current.sounds) audio.tone(freq, duration); };
    const cardioSpeak = (text) => { if (!mutedRef.current.voice) audio.speak(text); };

    useEffect(() => {
      try { localStorage.setItem(TIMER_KEY, JSON.stringify(timer)); }
      catch (e) { console.error('Kunde inte spara konditionspasset', e); setError(tr('Passet kan inte återupptas efter omladdning: lagringen misslyckades.', 'Workout cannot be resumed after reload: storage failed.')); }
    }, [timer]);
    useEffect(() => {
      if (!timer.running) return;
      const t = setInterval(() => setTick(x => x + 1), 250);
      return () => clearInterval(t);
    }, [timer.running]);

    const elapsedRaw = timer.running ? timer.offset + (Date.now() - timer.resumedAt) / 1000 : timer.offset;
    const elapsed = Math.min(total, elapsedRaw);
    const finished = elapsed >= total;
    let segIdx = 0;
    for (let i = 0; i < starts.length; i++) if (elapsed >= starts[i]) segIdx = i;
    const seg = segs[segIdx];
    const segRemaining = finished ? 0 : starts[segIdx] + seg.seconds - elapsed;
    const segProgress = finished ? 1 : 1 - segRemaining / seg.seconds;
    const zi = zoneInfo(seg.zone), c = COLORS[zi.color];
    const target = CHOP.zoneTarget(seg.zone, zones);
    const targetText = zoneTargetText(seg.zone, zones);
    const next = segs[segIdx + 1];

    // Puls: live-värde, 8 s rullande snitt för lugn zonbedömning, varningar och inspelning.
    const hr = useHrMonitor();
    const [prefs, setPrefs] = useState(() => HR.log.getPrefs());
    const toggleHideLiveHr = () => setPrefs(HR.log.setPrefs(undefined, { hideLiveHr: !prefs.hideLiveHr }));
    const live = hr.bpm && hr.ts && Date.now() - hr.ts < 8000 ? hr.bpm : null;
    const smootherRef = useRef(null);
    if (!smootherRef.current) smootherRef.current = HR.createHrSmoother({ windowSec: 8 });
    const smoothLive = live ? smootherRef.current.push(hr.ts, live) : smootherRef.current.value(Date.now());
    const smoothStats = smootherRef.current.stats ? smootherRef.current.stats() : null;
    const evalBpm = smoothLive != null ? smoothLive : live;
    const zoneTolerance = isAdapt ? HR.ADAPT_ZONE_TOLERANCE : null;
    const zoneOpts = !isCustom && HR.CHOP_UNJUDGED ? { unjudged: HR.CHOP_UNJUDGED } : null;
    const hrStatus = beta ? null : HR.zoneStatus(evalBpm, seg.zone, target, zoneTolerance, zoneOpts);
    const recRef = useRef(null);
    if (!recRef.current) {
      let restore = null;
      try {
        const sv = JSON.parse(localStorage.getItem(HR_SESSION_KEY) || 'null');
        if (sv && typeof sv === 'object' && !Array.isArray(sv) && sv.idx === day.index && sv.code === day.cardio.code) restore = sv.rec;
      } catch (e) {}
      recRef.current = HR.createRecorder(restore);
    }
    const trackerRef = useRef(null);
    if (!trackerRef.current) {
      trackerRef.current = HR.createZoneCueTracker(isAdapt
        ? { enterDelaySec: 2, leaveDelaySec: 8, marginLowBpm: HR.ADAPT_ZONE_TOLERANCE.low + 1, marginHighBpm: HR.ADAPT_ZONE_TOLERANCE.high + 1 }
        : { enterDelaySec: 2, leaveDelaySec: 8, marginBpm: 3 });
    }
    const lastHrSaveRef = useRef(0);

    // Experimentell smart cykel (FTMS): endast aktiv när användaren aktiverat och bekräftat funktionen.
    const bikeFTMS = window.BikeFTMS;
    const bikeEnabled = !!(bikeFTMS && bikeFTMS.isAckAccepted() && bikeFTMS.getPrefs().enabled && useBike && BikeCardioBar);
    const bikePrefs = bikeEnabled ? bikeFTMS.getPrefs() : null;
    const bikeState = (bikeFTMS && useBike) ? useBike() : null;
    const [autoBikeOn, setAutoBikeOn] = useState(() => !!(bikeEnabled && bikePrefs && bikePrefs.autoDefault));
    const [bikeReason, setBikeReason] = useState('inactive');
    const bikeCtrlRef = useRef(null);
    if (!bikeCtrlRef.current && window.BikeHrController) {
      bikeCtrlRef.current = window.BikeHrController.createController();
    }
    const lastBikeEvalRef = useRef(0);

    useScreenWakeLock(timer.running);

    const activityLabel = (act) => I18N ? I18N.txActivity(act, window.ChopStretch.activities[act]) : window.ChopStretch.activities[act];
    const segRpe = (s) => (s && Array.isArray(s.rpe) && s.rpe.length === 2 ? s.rpe : zoneInfo(s.zone).rpe);
    const fmtRpe = (r) => (r[0] === r[1] ? `${r[0]}/10` : `${r[0]}–${r[1]}`);
    const segTitle = (s) => {
      if (s && (s.titleSv || s.titleEn)) return tr(s.titleSv || s.titleEn, s.titleEn || s.titleSv);
      return s.zone === 'race' ? tr(`Intervall ${s.rep} av ${s.reps}`, `Interval ${s.rep} of ${s.reps}`) : zoneInfo(s.zone).name;
    };
    const segInstruction = (s) => {
      if (s && (s.instructionSv || s.instructionEn)) return tr(s.instructionSv || s.instructionEn, s.instructionEn || s.instructionSv);
      return zoneInfo(s.zone).instruction;
    };
    const fmtSegLen = (s) => {
      if (!s) return '';
      if (s.seconds < 60) return `${s.seconds} s`;
      return `${Math.round(s.seconds / 60)} min`;
    };
    const speakSegLen = (s) => {
      if (!s) return '';
      if (s.seconds < 60) return `${s.seconds} ${tr('sekunder', 'seconds')}`;
      const m = Math.round(s.seconds / 60);
      return `${m} ${m === 1 ? tr('minut', 'minute') : tr('minuter', 'minutes')}`;
    };
    const recordRunSpan = (startSec, endSec) => {
      const a = Math.max(0, Math.min(total, startSec));
      const b = Math.max(0, Math.min(total, endSec));
      if (b > a) runSpansRef.current.push([a, b]);
    };
    const computeActualWorkSec = () => {
      const isWorkSeg = (s) => {
        if (!s) return false;
        if (s.zone === 'base' || s.zone === 'mss' || s.zone === 'race') return true;
        if (isAdapt && adaptSession && adaptSession.pacingMode && s.zone === 'recovery') {
          return s.titleSv !== 'Lugn vila' && s.titleSv !== 'Aktiv återhämtning';
        }
        return false;
      };
      const spans = runSpansRef.current.slice();
      if (timer.running && Number.isFinite(timer.resumedAt)) {
        const curEnd = Math.min(total, timer.offset + (Date.now() - timer.resumedAt) / 1000);
        if (curEnd > timer.offset) spans.push([timer.offset, curEnd]);
      }
      // Merge overlapping spans so replaying the same segment does not inflate work minutes.
      spans.sort((x, y) => x[0] - y[0]);
      const merged = [];
      for (let i = 0; i < spans.length; i++) {
        const sp = spans[i];
        if (!merged.length || sp[0] > merged[merged.length - 1][1]) merged.push([sp[0], sp[1]]);
        else if (sp[1] > merged[merged.length - 1][1]) merged[merged.length - 1][1] = sp[1];
      }
      let plannedWorkSec = 0;
      let actualWorkSec = 0;
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (!isWorkSeg(s)) continue;
        const wStart = starts[i];
        const wEnd = wStart + s.seconds;
        plannedWorkSec += s.seconds;
        for (let j = 0; j < merged.length; j++) {
          const lo = Math.max(wStart, merged[j][0]);
          const hi = Math.min(wEnd, merged[j][1]);
          if (hi > lo) actualWorkSec += hi - lo;
        }
      }
      actualWorkSec = Math.min(plannedWorkSec, actualWorkSec);
      return { actualWorkSec, plannedWorkSec };
    };
    const speakSeg = (s) => {
      const rpe2 = segRpe(s);
      const hr2 = CHOP.zoneTarget(s.zone, zones);
      let txt = `${segTitle(s)}. ${speakSegLen(s)}.`;
      if (beta) {
        txt += rpe2[0] === rpe2[1]
          ? tr(` Ansträngning ${rpe2[0]}.`, ` Effort ${rpe2[0]}.`)
          : tr(` Ansträngning ${rpe2[0]} till ${rpe2[1]}.`, ` Effort ${rpe2[0]} to ${rpe2[1]}.`);
      }
      else if (hr2.low && hr2.high) txt += tr(` Puls ${hr2.low} till ${hr2.high}.`, ` Heart rate ${hr2.low} to ${hr2.high}.`);
      else if (s.zone === 'recovery' || s.zone === 'active_rest') txt += tr(` Puls under ${hr2.high}.`, ` Heart rate under ${hr2.high}.`);
      if (s.zone === 'race') txt += tr(' Kör!', ' Go!');
      cardioSpeak(txt);
    };

    // Synka pass-schemat till native Android Foreground Service när timern startas/hoppar/byter läge.
    useEffect(() => {
      if (!notificationsOn || !timer.running || finished) return;
      if (notificationRef.current.syncPlan) {
        notificationRef.current.syncPlan({
          running: true,
          activity: activityLabel(timer.activity),
          lang: (window.I18N && window.I18N.locale) ? window.I18N.locale() : 'sv-SE',
          offset: timer.offset,
          resumedAt: timer.resumedAt,
          totalSec: total,
          pulse: hr.contact === false ? null : live,
          muted: !!(mutedRef.current.sounds || audio.soundsEnabled === false),
          voiceMuted: !!(mutedRef.current.voice || audio.voiceEnabled === false),
          hrAlerts: !!(prefs.alerts && !beta),
          vibrateAlerts: !!vibrateAlerts,
          volume: (audio && typeof audio.volume === 'number') ? audio.volume : 0.85,
          segments: segs.map((s, i) => {
            const sRpe = segRpe(s);
            const zTarget = beta ? null : CHOP.zoneTarget(s.zone, zones);
            const isJudged = !!(zTarget && HR.zoneStatus(100, s.zone, zTarget, zoneTolerance, zoneOpts) !== null);
            return {
              start: starts[i],
              seconds: s.seconds,
              phase: segTitle(s),
              target: beta ? tr(`Ansträngning: RPE ${fmtRpe(sRpe)}`, `Effort: RPE ${fmtRpe(sRpe)}`) : tr(`Pulsmål: ${zoneTargetText(s.zone, zones)} bpm`, `Target HR: ${zoneTargetText(s.zone, zones)} bpm`),
              low: isJudged && zTarget.low != null ? zTarget.low : null,
              high: isJudged && zTarget.high != null ? zTarget.high : null
            };
          })
        });
      }
    }, [notificationsOn, timer.running, timer.offset, timer.resumedAt, timer.activity, timer.soundsMuted, timer.voiceMuted, prefs.alerts, beta, finished, segs, zones, vibrateAlerts, audio.voiceEnabled, audio.soundsEnabled, audio.volume]);

    // Ljud och bakgrundsavisering vid segmentbyte, nedräkning och avslut (körs FÖRE tyst status-update).
    const lastSegRef = useRef(null);
    const lastBeepRef = useRef(null);
    const finishedRef = useRef(finished);
    useEffect(() => {
      if (!timer.running) { lastSegRef.current = segIdx; return; }
      if (finished) {
        if (!finishedRef.current) {
          finishedRef.current = true;
          recordRunSpan(timer.offset, total);
          cardioTone(660, 0.6); setTimeout(() => cardioTone(880, 0.8), 250);
          cardioSpeak(tr('Passet är klart. Bra jobbat!', 'Workout complete. Great job!'));
          if (notificationsOn && document.hidden && notificationRef.current.completed) {
            notificationRef.current.completed(
              activityLabel(timer.activity),
              () => mutedRef.current.sounds || audio.soundsEnabled === false,
              () => document.hidden,
              { vibrate: !!vibrateAlerts }
            );
          }
          setTimer(t => ({ ...t, running: false, offset: total, resumedAt: null }));
        }
        return;
      }
      finishedRef.current = false;
      if (lastSegRef.current !== segIdx) {
        if (lastSegRef.current !== null) {
          cardioTone(660, 0.5);
          if (notificationsOn && document.hidden) {
            const curRpe = segRpe(seg);
            notificationRef.current.segmentChanged({
              activity: activityLabel(timer.activity),
              phase: segTitle(seg),
              remaining: segRemaining,
              target: beta ? tr(`Ansträngning: RPE ${fmtRpe(curRpe)}`, `Effort: RPE ${fmtRpe(curRpe)}`) : tr(`Pulsmål: ${targetText} bpm`, `Target HR: ${targetText} bpm`),
              vibrate: !!vibrateAlerts
            }, () => mutedRef.current.sounds || audio.soundsEnabled === false, () => document.hidden);
          }
        }
        lastSegRef.current = segIdx;
        speakSeg(seg);
      }
      const secLeft = Math.ceil(segRemaining);
      if (secLeft <= 3 && secLeft >= 1) {
        const key = `${segIdx}-${secLeft}`;
        if (lastBeepRef.current !== key) { lastBeepRef.current = key; cardioTone(440, 0.15); }
      }
    });

    useEffect(() => {
      if (!notificationsOn || !timer.running || finished) return;
      notificationRef.current.update({
        activity: activityLabel(timer.activity),
        phase: segTitle(seg),
        segmentIndex: segIdx,
        positionKey: timer.offset,
        elapsed: elapsed,
        remaining: segRemaining,
        pulse: hr.contact === false ? null : live
      });
    });
    useEffect(() => {
      if (!notificationsOn) return;
      if (!timer.running && !finished) notificationRef.current.hide();
      else if (finished && !document.hidden) notificationRef.current.hide();
    }, [notificationsOn, timer.running, finished]);
    useEffect(() => {
      if (!notificationsOn || !finished) return;
      const onVis = () => { if (!document.hidden) notificationRef.current.hide(); };
      document.addEventListener('visibilitychange', onVis);
      return () => document.removeEventListener('visibilitychange', onVis);
    }, [notificationsOn, finished]);

    // Hämta buffrade bakgrundspulsprover från native Android-tjänsten (när WebView pausats med släckt skärm).
    const drainNativeHrSamples = () => {
      const bridge = typeof window !== 'undefined' ? window.AndroidCardio : null;
      if (!bridge || typeof bridge.drainHrSamples !== 'function') return false;
      try {
        const raw = bridge.drainHrSamples();
        if (!raw || raw === '[]') return false;
        const arr = JSON.parse(raw);
        if (!Array.isArray(arr) || !arr.length) return false;
        for (let i = 0; i < arr.length; i++) {
          const item = arr[i];
          if (!Array.isArray(item) || item.length < 2) continue;
          const sec = Number(item[0]);
          const bpm = Number(item[1]);
          if (!isFinite(sec) || !bpm || bpm <= 0) continue;
          let sIdx = 0;
          for (let j = 0; j < starts.length; j++) if (sec >= starts[j]) sIdx = j;
          const sSeg = segs[sIdx];
          if (!sSeg) continue;
          const sTarget = CHOP.zoneTarget(sSeg.zone, zones);
          const sStatus = beta ? null : HR.zoneStatus(bpm, sSeg.zone, sTarget, zoneTolerance, zoneOpts);
          recRef.current.add(sec, bpm, { zone: sSeg.zone, status: sStatus });
        }
        try { localStorage.setItem(HR_SESSION_KEY, JSON.stringify({ idx: day.index, code: day.cardio.code, rec: recRef.current.serialize() })); } catch (e) {}
        return true;
      } catch (e) {
        return false;
      }
    };

    useEffect(() => {
      const onVis = () => {
        if (!document.hidden && drainNativeHrSamples()) {
          setTick(x => x + 1);
        }
      };
      document.addEventListener('visibilitychange', onVis);
      return () => document.removeEventListener('visibilitychange', onVis);
    }, [segs, starts, zones, beta, day.index, day.cardio.code]);

    useEffect(() => {
      if (finished && drainNativeHrSamples()) {
        setTick(x => x + 1);
      }
    }, [finished]);

    const lastRecordedHrRef = useRef({ ts: 0, sec: -1 });
    // Spela in pulsen och varna vid avvikelse (max 1 Hz i stället för varje 250 ms timer-tick).
    useEffect(() => {
      if (!timer.running || finished) return;
      if (!live) return;
      const hrTs = hr.ts || 0;
      const sec = Math.floor(elapsed);
      const prev = lastRecordedHrRef.current;
      const tsChanged = hrTs !== prev.ts;
      const secChanged = sec !== prev.sec;
      if (!tsChanged && !secChanged) return;
      lastRecordedHrRef.current = { ts: hrTs, sec };
      if (tsChanged) {
        recRef.current.add(elapsed, live, { zone: seg.zone, status: hrStatus });
      }
      const nowMs = Date.now();
      if (nowMs - lastHrSaveRef.current > 20000) {
        lastHrSaveRef.current = nowMs;
        try { localStorage.setItem(HR_SESSION_KEY, JSON.stringify({ idx: day.index, code: day.cardio.code, rec: recRef.current.serialize() })); } catch (e) {}
      }
      if (prefs.alerts && !beta) {
        const cue = trackerRef.current.update(nowMs, hrStatus ? evalBpm : null, segIdx, target);
        if (cue && !mutedRef.current.sounds && audio.cue) {
          if (cue === 'entered') audio.cue('zoneIn');
          else if (cue === 'above') audio.cue('zoneAbove');
          else if (cue === 'below') audio.cue('zoneBelow');
        }
      }
    });

    const handleBikeManualStep = (delta) => {
      if (!bikeEnabled || !bikeState || !bikePrefs || !bikeState.hasFtms) return;
      const bike = bikeFTMS.getBike();
      if (bikeCtrlRef.current) bikeCtrlRef.current.noteManualOverride(Date.now(), 30);
      setBikeReason('manual_cooldown');
      if (bikePrefs.controlMode === 'power') {
        const curW = bikeState.targetWatts != null
          ? bikeState.targetWatts
          : (bikeState.telemetry.powerW != null ? Math.round(bikeState.telemetry.powerW) : bikePrefs.minWatts);
        bike.setTargetWatts(curW + delta * bikePrefs.wattStep);
      } else {
        const curL = bikeState.targetResistance != null
          ? bikeState.targetResistance
          : (bikeState.telemetry.resistance != null ? Math.round(bikeState.telemetry.resistance) : bikePrefs.minResistance);
        bike.setTargetResistance(curL + delta);
      }
    };

    // Experimentell automatisk HR-zonstyrning för ansluten FTMS-cykel.
    useEffect(() => {
      if (!bikeEnabled || !bikeState || !bikePrefs || !bikeCtrlRef.current) return;
      if (bikeState.status !== 'connected' || !bikeState.hasFtms || !autoBikeOn) {
        if (bikeReason !== 'inactive') setBikeReason('inactive');
        return;
      }
      if (!timer.running || finished) {
        if (bikeReason !== 'inactive') setBikeReason('inactive');
        return;
      }
      const nowMs = Date.now();
      if (nowMs - lastBikeEvalRef.current < 900) return;
      lastBikeEvalRef.current = nowMs;

      const isPower = bikePrefs.controlMode === 'power';
      const curLevel = bikeState.targetResistance != null
        ? bikeState.targetResistance
        : (bikeState.telemetry.resistance != null ? Math.round(bikeState.telemetry.resistance) : bikePrefs.minResistance);
      const curWatts = bikeState.targetWatts != null
        ? bikeState.targetWatts
        : (bikeState.telemetry.powerW != null ? Math.round(bikeState.telemetry.powerW) : bikePrefs.minWatts);

      const res = bikeCtrlRef.current.update({
        nowMs,
        running: timer.running,
        paused: !timer.running || finished,
        betaBlocker: beta,
        segZone: seg.zone,
        segKey: segIdx,
        target,
        tolerance: zoneTolerance,
        hrBpm: evalBpm,
        hrTs: hr.ts,
        hrContact: hr.contact,
        cadenceRpm: bikeState.telemetry.cadenceRpm,
        currentLevel: curLevel,
        currentWatts: curWatts,
        mode: bikePrefs.controlMode,
        caps: isPower
          ? { min: bikePrefs.minWatts, max: bikePrefs.maxWatts }
          : { min: bikePrefs.minResistance, max: bikePrefs.maxResistance },
        minStep: isPower ? bikePrefs.wattStep : 1,
        stepUpSec: bikePrefs.stepUpSec,
        stepDownSec: bikePrefs.stepDownSec,
        graceSec: bikePrefs.graceSec
      });
      if (res && res.reason && res.reason !== bikeReason) setBikeReason(res.reason);
      if (res && (res.action === 'up' || res.action === 'down')) {
        const bike = bikeFTMS.getBike();
        if (isPower) bike.setTargetWatts(res.value);
        else bike.setTargetResistance(res.value);
      }
    });

    const play = () => {
      audio.unlock();
      if (finished || !timer.ready) return;
      const canAsk = (notificationRef.current.isNative && notificationRef.current.isNative()) ||
        (window.Notification && window.Notification.permission !== 'denied');
      if (notificationsEnabled && !notificationsOn && !timer.notificationsMuted && notificationRef.current.supported() && canAsk) {
        enableNotifications(true);
      }
      if (timer.offset === 0) { lastSegRef.current = null; }
      setTimer(t => ({ ...t, running: true, resumedAt: Date.now() }));
    };
    const pause = () => {
      if (!timer.running || !Number.isFinite(timer.resumedAt)) {
        setTimer(t => ({ ...t, running: false, resumedAt: null }));
        return;
      }
      const spanEnd = Math.min(total, timer.offset + (Date.now() - timer.resumedAt) / 1000);
      recordRunSpan(timer.offset, spanEnd);
      setTimer(t => ({ ...t, running: false, offset: spanEnd, resumedAt: null }));
    };
    const jumpTo = (sec) => {
      if (timer.running && Number.isFinite(timer.resumedAt)) {
        const spanEnd = Math.min(total, timer.offset + (Date.now() - timer.resumedAt) / 1000);
        recordRunSpan(timer.offset, spanEnd);
      }
      lastBeepRef.current = null;
      setTimer(t => ({ ...t, offset: Math.max(0, Math.min(total, sec)), resumedAt: t.running ? Date.now() : null }));
    };
    const prevSeg = () => {
      const into = elapsed - starts[segIdx];
      jumpTo(into > 3 || segIdx === 0 ? starts[segIdx] : starts[segIdx - 1]);
    };
    const nextSeg = () => jumpTo(segIdx < segs.length - 1 ? starts[segIdx + 1] : total);

    const cardioKeyRef = useRef(null);
    cardioKeyRef.current = { active: !!(timer && timer.ready && !finished), running: !!(timer && timer.running), play, pause, prevSeg, nextSeg };
    useEffect(() => {
      const onKey = (e) => {
        const cur = cardioKeyRef.current;
        if (!cur || !cur.active) return;
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        const t = e.target;
        const tag = t && t.tagName ? t.tagName.toUpperCase() : '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (document.querySelector('[role="dialog"]')) return;
        if (e.key === ' ') {
          if (tag === 'BUTTON' || tag === 'A' || (t && t.getAttribute && t.getAttribute('role') === 'button')) return;
          e.preventDefault();
          if (cur.running) cur.pause(); else cur.play();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          cur.prevSeg();
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          cur.nextSeg();
        }
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }, []);

    const clearTimer = () => { try { localStorage.removeItem(TIMER_KEY); localStorage.removeItem(HR_SESSION_KEY); localStorage.removeItem(ROUTINE_PLAYER_KEY + timer.id); } catch (e) {} };
    const close = async () => {
      if (!isCustom && elapsed >= 60 && !finished) {
        if (timer.running) pause();
        setShowPartialSave(true);
        return;
      }
      if (elapsed > 0 && !finished && !(await askConfirm({
        title: tr('Avsluta passet?', 'End workout?'),
        message: tr('Passet avbryts och räknas inte som genomfört.', 'The session will be cancelled and will not count as completed.'),
        confirmLabel: tr('Avsluta', 'End'),
        cancelLabel: tr('Fortsätt passet', 'Continue workout'),
        tone: 'danger'
      }))) return;
      clearTimer(); onClose();
    };
    const finalSummary = finished && recRef.current.count() >= 6 ? recRef.current.result(total) : null;
    const finalCmp = useMemo(() => finalSummary ? HR.log.compare(HR.log.list(), { id: 'new', date: new Date().toISOString(), code: day.cardio.code, kind: day.cardio.kind, activity: timer.activity, position: timer.activity === 'cycling' ? timer.position : null, summary: finalSummary }) : null, [finished]);
    const complete = (overrideOpts = null) => {
      if (completeRef.current) return;
      const isPartial = !!(overrideOpts && overrideOpts.partial);
      const markDone = isPartial ? (overrideOpts.markDone !== false) : true;
      const minutes = Math.round(elapsed / 60);
      const summaryToSave = isPartial ? (recRef.current.count() >= 6 ? recRef.current.result(Math.max(1, elapsed)) : null) : finalSummary;
      let hrInfo = null;
      if (summaryToSave) {
        const entry = hrSavedRef.current || HR.log.save(undefined, { program: isOpen ? ((openSession.day && openSession.day.program) || 'open') : isAdapt ? 'adapt' : 'chop', ...(isAdapt ? { stage: adaptSession.stageInfo.id } : {}), code: day.cardio.code, kind: day.cardio.kind, label: sessionKicker + ' · ' + window.ChopStretch.activities[timer.activity], activity: timer.activity, position: timer.activity === 'cycling' ? timer.position : null, minutes, dayIdx: day.index, device: hr.deviceName || null, zones: zones }, summaryToSave);
        hrSavedRef.current = entry;
        hrInfo = { avgHr: summaryToSave.avg, maxHr: summaryToSave.max, inZonePct: summaryToSave.inZonePct != null ? Math.round(summaryToSave.inZonePct) : null, hrLogId: entry.id };
      }
      const workStats = isAdapt ? computeActualWorkSec() : null;
      const adaptWorkMeta = workStats ? {
        symptom: adaptSymptom,
        actualWorkMinutes: workStats.actualWorkSec > 0 ? Math.max(1, Math.round(workStats.actualWorkSec / 60)) : 0,
        completedWorkRatio: workStats.plannedWorkSec > 0 ? workStats.actualWorkSec / workStats.plannedWorkSec : 1
      } : (!isCustom ? {
        ...(chopRpe != null ? { rpe: chopRpe } : {}),
        ...(chopSymptom ? { symptom: chopSymptom } : {}),
        ...(isPartial ? { partial: true, markDone } : {})
      } : {});
      if (onComplete(minutes, hrInfo, { id: timer.id, activity: timer.activity, position: timer.activity === 'cycling' ? timer.position : null, prepStatus: timer.prepStatus, ...adaptWorkMeta }) !== false) {
        completeRef.current = true; setShowPartialSave(false); clearTimer();
      }
    };

    const finishPrep = (status) => setTimer(t => ({ ...t, prepStatus: status, ready: true, prepRoutine: null }));
    const returnToPrep = () => {
      setTimer(t => ({
        ...t,
        running: false,
        offset: t.running ? Math.min(total, t.offset + (Date.now() - t.resumedAt) / 1000) : t.offset,
        resumedAt: null,
        ready: false,
        prepStatus: 'not-offered'
      }));
    };
    const selectActivity = (patch) => {
      const selected = { activity: timer.activity, position: timer.position, ...patch };
      setTimer(t => ({ ...t, ...selected }));
      onChoice(selected);
    };
    const updateCardioTiming = (patch) => {
      if (!onCardioTiming) return;
      onCardioTiming({ warmupMin, cooldownMin, ...patch });
    };
    const adaptBounds = (window.AdaptEngine && window.AdaptEngine.BOUNDS) || { durMin: 1, durMax: 60, wuMin: 1, wuMax: 20 };
    const resetCardioQuickSettings = () => {
      if (isAdapt && adaptActions) {
        adaptActions.setDuration(adaptSession.stageInfo.defaultDuration);
        adaptActions.setWarmupCooldown(4, 4);
        return;
      }
      if (onCardioTiming) onCardioTiming(null);
      setSessionMod({ workScale: 1, asBasePace: false, intervalRestFactor: 1, skipIntervalRecovery: false });
      actions.resetZones();
    };
    const hasWarmup = day.cardio.segments.some(s => s.zone === 'warmup');
    const hasCooldown = day.cardio.segments.some(s => s.zone === 'cooldown');
    const partialSaveModal = showPartialSave ? (
      <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={tr('Avsluta passet', 'End session')}>
        <div className="w-full max-w-sm rounded-[24px] bg-[#1a1d21] border border-white/10 p-5 space-y-3 text-left shadow-2xl">
          <div className="text-sm font-bold text-white">{tr('Spara delvis genomfört pass?', 'Save partially completed session?')}</div>
          <p className="text-[11.5px] text-white/65 leading-relaxed">
            {tr(
              `Du har kört ${Math.round(elapsed / 60)} min av ${totalMin} min. Välj hur du vill göra — inspelad pulsdata sparas om du väljer något av sparalternativen.`,
              `You completed ${Math.round(elapsed / 60)} min of ${totalMin} min. Choose how to proceed — recorded HR data is kept with either save option.`
            )}
          </p>
          <div className="space-y-2 pt-1">
            <button type="button" onClick={() => complete({ partial: true, markDone: true })} className="pt-btn-fjord w-full py-3 rounded-[14px] text-[12px] font-bold">
              {tr('Spara & markera dagens cardio klar', 'Save & mark today’s cardio done')}
            </button>
            <button type="button" onClick={() => complete({ partial: true, markDone: false })} className="w-full py-2.5 rounded-[14px] bg-white/[0.08] hover:bg-white/[0.14] text-[12px] font-semibold text-white transition-colors">
              {tr('Spara i historik (behåll dagens pass kvar)', 'Save to history (keep today pending)')}
            </button>
            <button type="button" onClick={() => { setShowPartialSave(false); clearTimer(); onClose(); }} className="w-full py-2.5 rounded-[14px] bg-rose-500/15 hover:bg-rose-500/25 text-[12px] font-semibold text-rose-200 transition-colors">
              {tr('Släng passet', 'Discard session')}
            </button>
            <button type="button" onClick={() => setShowPartialSave(false)} className="w-full py-2 text-[11px] font-semibold text-white/55 hover:text-white transition-colors">
              {tr('Fortsätt passet', 'Continue workout')}
            </button>
          </div>
        </div>
      </div>
    ) : null;
    const zoneRow = (title, color, lowKey, highKey) => (
      <div className="grid grid-cols-[1fr_64px_64px] gap-2 items-end">
        <span className={`text-xs font-semibold ${COLORS[color].text} pb-2`}>{title}</span>
        <ZoneInput label={tr('Från', 'From')} value={zones[lowKey]} onChange={v => actions.setZones({ [lowKey]: v })} />
        <ZoneInput label={tr('Till', 'To')} value={zones[highKey]} onChange={v => actions.setZones({ [highKey]: v })} />
      </div>
    );
    const cardioSettingsModal = (
      <QuickSettingsModal
        open={showSettings}
        title={isOpen ? tr('Fri kondition · Inställningar', 'Open Cardio · Settings') : isAdapt ? tr('ADaPT · Passinställningar', 'ADaPT · Session settings') : tr('Konditionsinställningar', 'Cardio settings')}
        onClose={() => setShowSettings(false)}
        onReset={isOpen || (isAdapt && elapsed > 0) ? undefined : resetCardioQuickSettings}
      >
        {isOpen ? (
          <div className="space-y-2 text-[11.5px] text-white/65 leading-relaxed">
            <div className="text-[10px] font-bold uppercase tracking-wider text-white/45">{tr('Passöversikt', 'Session summary')}</div>
            <p>
              {tr(
                `Fristående pass: ${openSession.workMinutes} min` + (warmupMin > 0 ? ` · ${warmupMin} min uppvärmning` : '') + (cooldownMin > 0 ? ` · ${cooldownMin} min nedvarvning` : '') + (openSession.target.useRpe ? ` · RPE ${openSession.target.rpe}/10.` : ` · ${openSession.target.low}–${openSession.target.high} bpm.`),
                `Standalone session: ${openSession.workMinutes} min` + (warmupMin > 0 ? ` · ${warmupMin} min warm-up` : '') + (cooldownMin > 0 ? ` · ${cooldownMin} min cool-down` : '') + (openSession.target.useRpe ? ` · RPE ${openSession.target.rpe}/10.` : ` · ${openSession.target.low}–${openSession.target.high} bpm.`)
              )}
            </p>
            <p className="text-[10.5px] text-white/45">
              {tr('Avsluta passet för att ändra tid eller pulszon. Påverkar inte CHOP eller ADaPT.', 'Exit to adjust duration or HR zone. Does not affect CHOP or ADaPT.')}
            </p>
          </div>
        ) : isAdapt && adaptActions ? (
          <div className="space-y-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-white/45">{tr('Tider i detta pass', 'Session durations')}</div>
            {elapsed > 0 ? (
              <p className="text-[11px] text-white/60 leading-snug rounded-[12px] bg-white/[0.04] border border-white/10 px-3 py-2">
                {tr('Tider låses när passet startat — avsluta för att ändra.', 'Durations lock once started — exit to change.')}
              </p>
            ) : (
              <>
                <StepperRow
                  label={tr('Tid i målzon', 'Time in target zone')}
                  hint={`${adaptBounds.durMin}–${adaptBounds.durMax} min`}
                  value={adaptSession.workMinutes}
                  unit="min"
                  min={adaptBounds.durMin}
                  max={adaptBounds.durMax}
                  step={1}
                  onChange={v => adaptActions.setDuration(v)}
                />
                <StepperRow
                  label={tr('Uppvärmning', 'Warm-up')}
                  hint={`${adaptBounds.wuMin}–${adaptBounds.wuMax} min`}
                  value={warmupMin}
                  unit="min"
                  min={adaptBounds.wuMin}
                  max={adaptBounds.wuMax}
                  step={1}
                  onChange={v => adaptActions.setWarmupCooldown(v, null)}
                />
                <StepperRow
                  label={tr('Nedvarvning', 'Cool-down')}
                  hint={`${adaptBounds.wuMin}–${adaptBounds.wuMax} min`}
                  value={cooldownMin}
                  unit="min"
                  min={adaptBounds.wuMin}
                  max={adaptBounds.wuMax}
                  step={1}
                  onChange={v => adaptActions.setWarmupCooldown(null, v)}
                />
              </>
            )}
            <div className="flex justify-between items-center gap-3 pt-2 border-t border-white/10">
              <div>
                <div className="text-xs text-white/90 font-semibold">{tr('Visa endast RPE', 'Show RPE only')}</div>
                <div className="text-[10px] text-white/50 leading-snug">
                  {adaptSession.target.hasRestingHr
                    ? (adaptSession.target.pacingMode
                        ? tr(`Dölj pulstak (≤${adaptSession.target.high} bpm)`, `Hide HR cap (≤${adaptSession.target.high} bpm)`)
                        : tr(`Dölj pulsmål (${adaptSession.target.low}–${adaptSession.target.high} bpm)`, `Hide HR target (${adaptSession.target.low}–${adaptSession.target.high} bpm)`))
                    : tr('Används automatiskt tills vilopuls är mätt.', 'Used automatically until resting HR is measured.')}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={!!adaptSession.target.explicitRpe}
                onClick={() => adaptActions.setUseRpe(!adaptSession.target.explicitRpe)}
                className={`w-11 h-6 rounded-full relative transition-colors border shrink-0 ${adaptSession.target.explicitRpe ? 'bg-sky-500 border-sky-300/40' : 'bg-white/10 border-white/10'}`}
              >
                <span className={`absolute top-[1px] w-5 h-5 bg-white rounded-full shadow-sm transition-all ${adaptSession.target.explicitRpe ? 'right-[1px]' : 'left-[1px]'}`} />
              </button>
            </div>
          </div>
        ) : (
          <>
            {elapsed === 0 && (
              <div className="space-y-2.5 pb-3 border-b border-white/10">
                <div className="text-[10px] font-bold uppercase tracking-wider text-white/45">{tr('Anpassa dagens pass (tillfälligt)', "Adjust today's session (temporary)")}</div>
                <div className="space-y-1.5">
                  <div className="text-[11px] text-white/75">{tr('Längd på huvudblock', 'Main block length')}</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[1, 0.75, 0.5].map(sc => (
                      <button
                        key={sc}
                        type="button"
                        aria-pressed={sessionMod.workScale === sc}
                        onClick={() => setSessionMod(m => ({ ...m, workScale: sc }))}
                        className={`py-1.5 rounded-[10px] text-[11px] font-bold border transition-colors ${sessionMod.workScale === sc ? 'bg-sky-500/25 border-sky-400/50 text-white' : 'bg-white/[0.04] border-white/10 text-white/60 hover:bg-white/[0.08]'}`}
                      >
                        {Math.round(sc * 100)}%
                      </button>
                    ))}
                  </div>
                </div>
                {(day.cardio.kind === 'mss' || day.cardio.kind === 'interval') && (
                  <div className="flex justify-between items-center gap-3 pt-1">
                    <div>
                      <div className="text-xs text-white/90 font-semibold">{tr('Kör som Base Pace idag', 'Do as Base Pace today')}</div>
                      <div className="text-[10px] text-white/50 leading-snug">{tr('Skonsammare alternativ vid trötthet eller skov.', 'Gentler option on fatigue or flare days.')}</div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={sessionMod.asBasePace}
                      onClick={() => setSessionMod(m => ({ ...m, asBasePace: !m.asBasePace }))}
                      className={`w-11 h-6 rounded-full relative transition-colors border shrink-0 ${sessionMod.asBasePace ? 'bg-emerald-500 border-emerald-300/40' : 'bg-white/10 border-white/10'}`}
                    >
                      <span className={`absolute top-[1px] w-5 h-5 bg-white rounded-full shadow-sm transition-all ${sessionMod.asBasePace ? 'right-[1px]' : 'left-[1px]'}`} />
                    </button>
                  </div>
                )}
                {day.cardio.kind === 'interval' && !sessionMod.asBasePace && (
                  <>
                    <div className="space-y-1.5 pt-1">
                      <div className="text-[11px] text-white/75">{tr('Aktiv vila mellan intervaller', 'Active rest between intervals')}</div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {[1, 1.5, 2].map(f => (
                          <button
                            key={f}
                            type="button"
                            aria-pressed={sessionMod.intervalRestFactor === f}
                            onClick={() => setSessionMod(m => ({ ...m, intervalRestFactor: f }))}
                            className={`py-1.5 rounded-[10px] text-[11px] font-bold border transition-colors ${sessionMod.intervalRestFactor === f ? 'bg-sky-500/25 border-sky-400/50 text-white' : 'bg-white/[0.04] border-white/10 text-white/60 hover:bg-white/[0.08]'}`}
                          >
                            {String(f).replace('.', ',')}×
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex justify-between items-center gap-3 pt-1">
                      <div>
                        <div className="text-xs text-white/90 font-semibold">{tr('Gör 20 min Recovery separat senare', 'Do 20 min Recovery separately later')}</div>
                        <div className="text-[10px] text-white/50 leading-snug">{tr('Delar upp intervallpasset (t.ex. promenad senare).', 'Splits the interval session (e.g. walk later).')}</div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={sessionMod.skipIntervalRecovery}
                        onClick={() => setSessionMod(m => ({ ...m, skipIntervalRecovery: !m.skipIntervalRecovery }))}
                        className={`w-11 h-6 rounded-full relative transition-colors border shrink-0 ${sessionMod.skipIntervalRecovery ? 'bg-sky-500 border-sky-300/40' : 'bg-white/10 border-white/10'}`}
                      >
                        <span className={`absolute top-[1px] w-5 h-5 bg-white rounded-full shadow-sm transition-all ${sessionMod.skipIntervalRecovery ? 'right-[1px]' : 'left-[1px]'}`} />
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
            {(hasWarmup || hasCooldown) && (
              <div className="space-y-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-white/45">{tr('Uppvärmning & nedvarvning', 'Warm-up & cool-down')}</div>
                {hasWarmup && (
                  <StepperRow
                    label={tr('Uppvärmning', 'Warm-up')}
                    hint={`${CARDIO_TIMING_BOUNDS.warmupMin.min}–${CARDIO_TIMING_BOUNDS.warmupMin.max} min`}
                    value={warmupMin}
                    unit="min"
                    min={CARDIO_TIMING_BOUNDS.warmupMin.min}
                    max={CARDIO_TIMING_BOUNDS.warmupMin.max}
                    step={CARDIO_TIMING_BOUNDS.warmupMin.step}
                    onChange={v => updateCardioTiming({ warmupMin: v })}
                  />
                )}
                {hasCooldown && (
                  <StepperRow
                    label={tr('Nedvarvning', 'Cool-down')}
                    hint={`${CARDIO_TIMING_BOUNDS.cooldownMin.min}–${CARDIO_TIMING_BOUNDS.cooldownMin.max} min`}
                    value={cooldownMin}
                    unit="min"
                    min={CARDIO_TIMING_BOUNDS.cooldownMin.min}
                    max={CARDIO_TIMING_BOUNDS.cooldownMin.max}
                    step={CARDIO_TIMING_BOUNDS.cooldownMin.step}
                    onChange={v => updateCardioTiming({ cooldownMin: v })}
                  />
                )}
              </div>
            )}
            <div className={`space-y-2.5 ${(hasWarmup || hasCooldown) ? 'border-t border-white/10 pt-3' : ''}`}>
              <div className="text-[10px] font-bold uppercase tracking-wider text-white/45">{tr('Pulszoner (bpm)', 'Heart rate zones (bpm)')}</div>
              {zoneRow('Base Pace', 'emerald', 'bpLow', 'bpHigh')}
              {zoneRow('MSS', 'amber', 'mssLow', 'mssHigh')}
              {zoneRow('Race Pace', 'rose', 'rpLow', 'rpHigh')}
              <div className="grid grid-cols-[1fr_64px_64px] gap-2 items-end">
                <span className="text-xs font-semibold text-teal-300 pb-2">{tr('Recovery under', 'Recovery below')}</span>
                <ZoneInput label="Max" value={zones.recMax} onChange={v => actions.setZones({ recMax: v })} />
                <span />
              </div>
            </div>
          </>
        )}
        <div className="flex justify-between items-center gap-3 pt-3 border-t border-white/10">
          <div>
            <div className="text-xs text-white/90 font-semibold">{tr('Dölj live-puls under passet', 'Hide live HR during workout')}</div>
            <div className="text-[10px] text-white/50 leading-snug">
              {tr('Pulsen spelas fortfarande in i bakgrunden så du kan se sammanfattningen efteråt.', 'HR is still recorded in the background so you can review the summary afterward.')}
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={!!prefs.hideLiveHr}
            onClick={toggleHideLiveHr}
            className={`w-11 h-6 rounded-full relative transition-colors border shrink-0 ${prefs.hideLiveHr ? 'bg-sky-500 border-sky-300/40' : 'bg-white/10 border-white/10'}`}
          >
            <span className={`absolute top-[1px] w-5 h-5 bg-white rounded-full shadow-sm transition-all ${prefs.hideLiveHr ? 'right-[1px]' : 'left-[1px]'}`} />
          </button>
        </div>
        {!isCustom && elapsed >= 60 && !finished && (
          <div className="border-t border-white/10 pt-3">
            <button
              type="button"
              onClick={() => { setShowSettings(false); if (timer.running) pause(); setShowPartialSave(true); }}
              className="w-full py-2.5 rounded-[12px] bg-amber-500/15 border border-amber-400/30 text-[11px] font-bold uppercase tracking-wider text-amber-200 hover:bg-amber-500/25 active:scale-[0.98] transition-all"
            >
              {tr('Avsluta & spara delvis', 'End & save partial')}
            </button>
          </div>
        )}
        {timer.ready && !finished && (
          <div className="border-t border-white/10 pt-3">
            <button type="button" onClick={() => { setShowSettings(false); returnToPrep(); }} className="glass-btn w-full py-2.5 rounded-[12px] text-[11px] font-bold uppercase tracking-wider text-white/80 hover:text-white hover:bg-white/10 active:scale-[0.98] transition-all">
              {tr('Före passet · ändra aktivitet / förberedelse', 'Pre-workout · change activity / warm-up')}
            </button>
          </div>
        )}
      </QuickSettingsModal>
    );
    if (!timer.ready) {
      if (timer.prepStatus === 'running' && timer.prepRoutine && Array.isArray(timer.prepRoutine.stages)) return <RoutinePlayer sessionId={timer.id} routine={timer.prepRoutine} audio={audio} exercises={exercises} notificationsEnabled={workoutNotificationsEnabled} vibrateAlerts={vibrateAlerts} onDone={finishPrep} onClose={() => setTimer(t => ({ ...t, prepStatus: 'not-offered', prepRoutine: null }))} closeLabel={tr('Tillbaka', 'Back')} />;
      const cycling = timer.activity === 'cycling';
      const modeText = modeInfo(day.cardio.mode).text;
      const stage = CHOP.modeStage ? CHOP.modeStage(day.cardio.mode) : 'recumbent';
      const isTransitionPhase = !isCustom && (stage === 'transition' || stage === 'upright' || day.month === 4 || day.month === 5);
      const isUprightPrep = (isAdapt && adaptSession.stageInfo.id >= 3) || (!isAdapt && (stage === 'upright' || (cycling && timer.position === 'upright') || timer.activity === 'walking' || timer.activity === 'cross' || timer.activity === 'jogging'));
      const isUprightSelected = timer.activity === 'cross' || timer.activity === 'walking' || timer.activity === 'jogging' || (cycling && timer.position === 'upright');
      const showMode1Warning = !isCustom && stage === 'recumbent' && isUprightSelected;
      const showAdaptPostureWarning = isAdapt && adaptSession.stageInfo.id <= 2 && isUprightSelected;
      const allActivityOptions = Object.entries(window.ChopStretch.activities).map(([id, label]) => ({ value: id, label: I18N ? I18N.txActivity(id, label) : label }));
      const adaptPrimaryIds = (isAdapt && adaptSession.stageInfo.id <= 1)
        ? ['cycling', 'swimming', 'rowing']
        : (isAdapt && adaptSession.stageInfo.id === 2)
          ? ['cycling', 'rowing', 'stepper', 'swimming']
          : null;
      const canFilterAdaptActivities = !!adaptPrimaryIds && adaptPrimaryIds.includes(timer.activity);
      const activityOptions = (canFilterAdaptActivities && !showAllActivities)
        ? allActivityOptions.filter(o => adaptPrimaryIds.includes(o.value))
        : allActivityOptions;
      const showMonth2TimingWarning = !isCustom && day.month >= 2 && (hasWarmup || hasCooldown) && (warmupMin < 10 || cooldownMin < 10);
      const heroSubtitle = isCustom
        ? tr(customSession.subtitleSv, customSession.subtitleEn)
        : (modeText ? `${tr('Rekommendation', 'Recommended')}: ${modeText}` : null);
      return <div className="h-full flex flex-col p-4 sm:p-6 overflow-hidden text-left w-full mx-auto">
        {cardioSettingsModal}
        {partialSaveModal}
        <FlowHeader onBack={close} backLabel={tr('Avbryt', 'Cancel')} center={`${totalMin} min`} right={<div className="flex items-center justify-end gap-1.5">{HrHeaderButton && <HrHeaderButton compact />}<GearButton onClick={() => setShowSettings(true)} label={tr('Konditionsinställningar', 'Cardio settings')} /></div>} />
        <div className="flex-1 overflow-y-auto scrollbar-hide space-y-2.5 pb-3">
          <FlowHero compact icon="pulse" tone={isAdapt ? 'emerald' : 'blue'} kicker={sessionKicker} title={tr('Före passet', 'Before workout')} subtitle={heroSubtitle} />
          {isCustom && (
            <div className="flex flex-wrap justify-center gap-1.5 px-0.5">
              <span className={`inline-flex items-center gap-1.5 text-[10.5px] px-3 py-1 rounded-full font-semibold ${isOpen ? 'pt-tint-fjord' : 'pt-tint-sage'}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${isOpen ? 'pt-dot-fjord' : 'pt-dot-sage'}`} />
                <span>
                  {isOpen
                    ? (openSession.target.useRpe
                        ? tr(`Riktmärke: RPE ${openSession.target.rpe}/10`, `Target: RPE ${openSession.target.rpe}/10`)
                        : tr(`Pulszon: ${openSession.target.low}–${openSession.target.high} bpm`, `HR zone: ${openSession.target.low}–${openSession.target.high} bpm`))
                    : beta
                      ? (adaptSession.target.pacingMode
                          ? tr(`Max RPE ${adaptSession.target.rpe}/10`, `Max RPE ${adaptSession.target.rpe}/10`)
                          : tr(`Målzon: RPE ${adaptSession.target.rpe}/10`, `Target: RPE ${adaptSession.target.rpe}/10`))
                      : adaptSession.target.pacingMode
                        ? tr(`Pulstak: ≤${adaptSession.target.high} bpm (max RPE ${adaptSession.target.rpe})`, `HR cap: ≤${adaptSession.target.high} bpm (max RPE ${adaptSession.target.rpe})`)
                        : tr(`Målzon: ${adaptSession.target.low}–${adaptSession.target.high} bpm (RPE ${adaptSession.target.rpe})`, `Target: ${adaptSession.target.low}–${adaptSession.target.high} bpm (RPE ${adaptSession.target.rpe})`)}
                </span>
              </span>
              <span className="inline-flex items-center gap-1 text-[10.5px] px-2.5 py-1 rounded-full bg-white/[0.05] text-white/65 font-mono tabular-nums">
                {isOpen
                  ? tr(`${openSession.workMinutes}′ pass`, `${openSession.workMinutes}′ session`)
                  : adaptSession.sessionMode === 'interval'
                    ? tr('Intervaller', 'Intervals')
                    : adaptSession.splitBlocks > 1
                      ? tr(`${adaptSession.workMinutes}′ (${adaptSession.splitBlocks} block)`, `${adaptSession.workMinutes}′ (${adaptSession.splitBlocks} blocks)`)
                      : tr(`${adaptSession.workMinutes}′ i sträck`, `${adaptSession.workMinutes}′ steady`)}
              </span>
            </div>
          )}
          <div className="space-y-1.5">
            <ChoiceGroup compact label={tr('Aktivitet', 'Activity')} value={timer.activity} onChange={v => selectActivity({ activity: v })} options={activityOptions} />
            {canFilterAdaptActivities && (
              <button
                type="button"
                aria-expanded={showAllActivities}
                onClick={() => setShowAllActivities(v => !v)}
                className="text-[10.5px] font-semibold text-white/50 hover:text-white/80 px-1 transition-colors"
              >
                {showAllActivities
                  ? tr('Visa färre aktiviteter ▴', 'Show fewer activities ▴')
                  : tr('Visa fler aktiviteter (gång, crosstrainer m.m.) ▾', 'Show more activities (walking, elliptical, etc.) ▾')}
              </button>
            )}
          </div>
          {cycling && <ChoiceGroup compact label={tr('Cykelställning', 'Bike position')} value={timer.position} onChange={v => selectActivity({ position: v })}
            options={[
              { value: 'reclined', label: tr('Tillbakalutad', 'Recumbent'), hint: tr('Liggande / med stöd', 'Reclined / supported') },
              { value: 'upright', label: tr('Upprätt', 'Upright'), hint: tr('Sittande på cykeln', 'Seated upright') }
            ]} />}
          {showMode1Warning && (
            <div className="rounded-[14px] bg-amber-500/12 border border-amber-400/30 px-3.5 py-2.5 flex items-start justify-between gap-2 text-[11px] text-amber-100 leading-snug">
              <span>{tr('CHOP rekommenderar liggande/tillbakalutad träning (Läge 1) i månad 1–3 för att undvika onödig yrsel och pulsstegring.', 'CHOP recommends supine/recumbent training (Mode 1) in Months 1–3 to avoid unnecessary dizziness and HR spikes.')}</span>
              <button
                type="button"
                onClick={() => selectActivity({ activity: 'cycling', position: 'reclined' })}
                className="shrink-0 px-2.5 py-1 rounded-full bg-amber-400/20 hover:bg-amber-400/30 text-[10px] font-bold text-amber-100 transition-colors"
              >
                {tr('Byt till Läge 1', 'Use Mode 1')}
              </button>
            </div>
          )}
          {showAdaptPostureWarning && (
            <div className="rounded-[14px] bg-amber-500/12 border border-amber-400/30 px-3.5 py-2.5 flex items-start justify-between gap-2 text-[11px] text-amber-100 leading-snug">
              <span>{tr(`ADaPT ${adaptSession.stageInfo.shortSv} rekommenderar liggande/tillbakalutad träning för att hålla pulsen jämn.`, `ADaPT ${adaptSession.stageInfo.shortEn} recommends supine/recumbent training to keep HR steady.`)}</span>
              <button
                type="button"
                onClick={() => selectActivity({ activity: 'cycling', position: 'reclined' })}
                className="shrink-0 px-2.5 py-1 rounded-full bg-amber-400/20 hover:bg-amber-400/30 text-[10px] font-bold text-amber-100 transition-colors"
              >
                {tr('Byt till tillbakalutad', 'Use recumbent')}
              </button>
            </div>
          )}
          {cycling && isTransitionPhase && timer.position === 'reclined' ? (
            <p className="text-[11px] pt-text-sage px-1 leading-relaxed">
              {tr('Helt okej att stanna tillbakalutad — du får full träningseffekt även när schemat föreslår upprätt. Schemat ändras inte.', 'Staying recumbent is completely fine — you get full training benefit even when the schedule suggests upright. Your schedule stays intact.')}
            </p>
          ) : cycling && timer.position === 'upright' ? (
            <p className="text-[11px] pt-text-fjord px-1 leading-relaxed">
              {tr('Upprätt ställning höjer ofta vilopulsen jämfört med liggande. Börja med lägre motstånd, styr gärna efter RPE/samtalstest och byt tillbaka till tillbakalutad vid yrsel.', 'Sitting upright often raises resting heart rate compared to lying down. Start with lower resistance, pace by RPE/talk test, and switch back to recumbent if dizzy.')}
            </p>
          ) : null}
          {!isCustom && timer.activity === 'rowing' && (
            <p className="text-[11px] pt-text-sage px-1 leading-relaxed">
              {tr('CHOP lyfter särskilt fram roddmaskin som ett starkt alternativ för att bygga hjärtkapacitet — håll jämn, lugn teknik och andas ut i draget.', 'CHOP highlights rowing as a strong option for building cardiac fitness — keep steady, relaxed form and exhale on the drive.')}
            </p>
          )}
          {(!isCustom || isUprightPrep) && (
            <p className="text-[11px] text-white/55 px-1 leading-relaxed">
              {tr(
                'Tips före passet: träna svalt, drick ett stort glas vatten (gärna med elektrolyter) 15–30 min före, och undvik hårda pass direkt efter en stor måltid.',
                'Pre-workout tip: keep the room cool, drink a large glass of water (with electrolytes if helpful) 15–30 min beforehand, and avoid hard workouts right after a heavy meal.'
              )}
            </p>
          )}
          {!isCustom && day.month === 1 && (hasWarmup || hasCooldown) && (warmupMin >= 8 || cooldownMin >= 8) && (
            <button
              type="button"
              onClick={() => setShowSettings(true)}
              className="w-full text-left rounded-[14px] bg-white/[0.04] border border-white/10 px-3.5 py-2.5 text-[11px] text-white/65 hover:bg-white/[0.08] transition-colors leading-snug"
            >
              <span className="pt-text-fjord font-semibold">{tr('För långt i början?', 'Too long at the start?')}</span>{' '}
              {tr('Tryck här (eller på ⚙) för att korta uppvärmning/nedvarvning till t.ex. 5 min.', 'Tap here (or ⚙) to shorten warm-up/cool-down to e.g. 5 min.')}
            </button>
          )}
          {showMonth2TimingWarning && (
            <div className="rounded-[14px] bg-sky-500/10 border border-sky-400/25 px-3.5 py-2.5 flex items-center justify-between gap-2 text-[11px] text-sky-100/90 leading-snug">
              <span>{tr(`Uppvärmning/nedvarvning är satt till ${warmupMin}/${cooldownMin} min. Från månad 2 rekommenderar CHOP 10 min.`, `Warm-up/cool-down is set to ${warmupMin}/${cooldownMin} min. From Month 2, CHOP recommends 10 min.`)}</span>
              <button
                type="button"
                onClick={() => updateCardioTiming({ warmupMin: 10, cooldownMin: 10 })}
                className="shrink-0 px-2.5 py-1 rounded-full bg-sky-400/20 hover:bg-sky-400/30 text-[10px] font-bold text-sky-100 transition-colors"
              >
                {tr('Återställ 10 min', 'Reset to 10 min')}
              </button>
            </div>
          )}
          {!isCustom && day.month <= 2 && <ExpectationsGuide />}
          {isTransitionPhase && <PostureTransitionGuide />}
          {(() => {
            const warmup = resolvePreCardioWarmup(preCardioWarmup, customPasses);
            return (
              <section className="glass-card rounded-[18px] p-3 space-y-2">
                <div className="flex items-center gap-2.5">
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${HERO_TONES.violet}`}><Icon name="bolt" className="w-4 h-4" /></div>
                  <div className="min-w-0">
                    <div className="text-[13px] font-bold text-white/90">{tr('Extra förberedelse', 'Extra preparation')}</div>
                    <div className="text-[10px] font-bold uppercase tracking-widest text-white/40">{tr('Valfri · utöver passets uppvärmning', 'Optional · beyond session warm-up')}</div>
                  </div>
                </div>
                <p className="text-[11px] text-white/55 leading-snug">{tr(`Utöver den inbyggda uppvärmningen i ${cycling ? 'cykelpasset' : 'konditionspasset'} – t.ex. egna rehab- eller aktiveringsövningar.`, `In addition to the built-in warm-up in the ${cycling ? 'cycling' : 'cardio'} session — e.g. personal rehab or activation exercises.`)}</p>
                <PreCardioWarmupSelect
                  value={preCardioWarmup}
                  onChange={onPreCardioWarmup}
                  customPasses={customPasses}
                  personalId={personalWarmupId}
                />
                {warmup.kind === 'groin' && (
                  <button className={BTN_SECONDARY} onClick={() => {
                    try {
                      const routine = window.GroinPrep.routine(groinConfig, postures);
                      setTimer(t => ({ ...t, prepRoutine: routine, prepStatus: 'running' }));
                      audio.unlock();
                    } catch (e) { setError(e.message); }
                  }}>{tr('Starta ljumske-förberedelse', 'Start groin preparation')}</button>
                )}
                {warmup.kind === 'custom' && (
                  <button className={BTN_SECONDARY} onClick={() => {
                    audio.unlock();
                    if (onStartPrepPass) onStartPrepPass(warmup.value);
                  }}>{tr('Starta', 'Start')} {warmup.label}</button>
                )}
              </section>
            );
          })()}
          {error && <p role="alert" className="text-rose-300 text-sm text-center">{error}</p>}
        </div>
        <div className="shrink-0 pt-3">
          <button className={BTN_PRIMARY} onClick={() => finishPrep(cycling ? 'skipped' : 'not-applicable')}>▶ {timer.offset > 0 ? tr('Fortsätt konditionspasset', 'Resume cardio') : cycling ? tr('Gå till cykling', 'Go to cycling') : tr('Gå till konditionspasset', 'Go to cardio')}</button>
        </div>
      </div>;
    }

    const curSegRpe = segRpe(seg);
    const cardioLiveAnnouncement = finished
      ? tr('Passet är klart.', 'Workout complete.')
      : !timer.running
        ? tr('Pausad', 'Paused')
        : `${segTitle(seg)}, ${seg.minutes} min`;

    return (
      <div className="h-full flex flex-col p-4 sm:p-6 overflow-y-auto scrollbar-hide select-none" onPointerDown={audio.unlock}>
        <div className="sr-only" aria-live="polite" aria-atomic="true">{cardioLiveAnnouncement}</div>
        {cardioSettingsModal}
        {partialSaveModal}
        <RpeInfoModal
          open={showRpeInfo}
          onClose={() => setShowRpeInfo(false)}
          lo={curSegRpe[0]}
          hi={curSegRpe[1]}
          color={zi.color}
        />
        {error && <p role="alert" className="text-rose-300 text-xs">{error}</p>}
        <header className="flex items-center justify-between mb-3 shrink-0">
          <button type="button" aria-label={tr('Tillbaka', 'Back')} onClick={close} className="p-2 -ml-2 rounded-full hover:bg-white/10 transition-colors"><BackIcon /></button>
          <div className="text-center flex-1 min-w-0">
            <div className={`text-[10px] font-bold uppercase tracking-widest truncate ${isAdapt ? 'pt-eyebrow-rest' : 'pt-eyebrow-cardio'}`}>{sessionKicker}</div>
            <div className="text-[11px] pt-ink-3 truncate">{activityLabel(timer.activity)}{timer.activity === 'cycling' ? timer.position === 'upright' ? tr(' · upprätt', ' · upright') : tr(' · tillbakalutad med stöd', ' · recumbent') : ''}</div>
          </div>
          <GearButton onClick={() => setShowSettings(true)} label={tr('Konditionsinställningar', 'Cardio settings')} />
        </header>

        <div className="shrink-0 mb-3">
          <div className="flex gap-1.5">
            <div className="flex gap-1.5 flex-[2]" role="group" aria-label={tr('Ljud under konditionspasset', 'Cardio audio controls')}>
              <button type="button" aria-pressed={!timer.voiceMuted} onClick={() => toggleMute('voice')} className={`flex-1 py-1.5 rounded-full border text-[10px] font-bold uppercase tracking-wider transition-colors ${timer.voiceMuted ? 'bg-white/[0.03] border-white/10 text-white/65' : 'pt-tint-fjord'}`}>
                {tr('Röst', 'Voice')} {timer.voiceMuted ? tr('av', 'off') : tr('på', 'on')}
              </button>
              <button type="button" aria-pressed={!timer.soundsMuted} onClick={() => toggleMute('sounds')} className={`flex-1 py-1.5 rounded-full border text-[10px] font-bold uppercase tracking-wider transition-colors ${timer.soundsMuted ? 'bg-white/[0.03] border-white/10 text-white/65' : 'pt-tint-fjord'}`}>
                {tr('Ljud', 'Audio')} {timer.soundsMuted ? tr('av', 'off') : tr('på', 'on')}
              </button>
            </div>
            <button type="button" aria-pressed={notificationsOn} disabled={notificationBusy} onClick={toggleNotifications} aria-label={`${tr('Systemavisering', 'System notification')}: ${notificationsOn ? tr('På', 'On') : tr('Av', 'Off')}`}
              className={`flex-1 py-1.5 rounded-full border text-[10px] font-bold uppercase tracking-wider transition-colors disabled:opacity-50 ${notificationsOn ? 'pt-tint-fjord' : 'bg-white/[0.03] border-white/10 text-white/65'}`}>
              {notificationBusy ? tr('Vänta…', 'Wait…') : `${tr('Avisering', 'Notify')} ${notificationsOn ? tr('på', 'on') : tr('av', 'off')}`}
            </button>
          </div>
          {notificationError && <p role="alert" className="text-xs text-rose-300 mt-1.5 text-center">{notificationError}</p>}
        </div>

        {/* Tidslinje */}
        <div className="shrink-0 mb-1">
          <div className="relative flex h-3 rounded-full overflow-hidden gap-[2px]">
            {segs.map((s, i) => (
              <button key={i} type="button" aria-label={tr(`Hoppa till ${segTitle(s)}, ${speakSegLen(s)}`, `Jump to ${segTitle(s)}, ${speakSegLen(s)}`)} onClick={() => jumpTo(starts[i])} className={`${COLORS[CHOP.ZONES[s.zone].color].solid} ${i < segIdx || finished ? 'opacity-90' : i === segIdx ? 'opacity-70' : 'opacity-25'}`} style={{ flexGrow: s.seconds, flexBasis: 0 }} />
            ))}
            <div className="absolute top-0 bottom-0 w-[3px] pt-playhead rounded-full" style={{ left: `calc(${(elapsed / total) * 100}% - 1px)` }} />
          </div>
          <div className="flex justify-between text-[10px] font-mono text-white/60 mt-1">
            <span>{fmt(elapsed)}</span>
            <span>−{fmt(total - elapsed)} · {totalMin} min</span>
          </div>
        </div>

        {finished ? (
          <div className="flex-1 flex flex-col items-center text-center gap-4 py-4">
            <FlowHero icon="check" tone="emerald" light title={tr('Bra jobbat!', 'Great job!')} subtitle={stretchAfterCardio ? tr('Passet är klart. Spara passet först, sedan kan du välja en anpassad stretch.', 'Workout complete. Save the session first, then you can pick a tailored stretch.') : tr('Passet är klart. Spara passet när du är redo.', 'Workout complete. Save the session when you are ready.')} />
            <HrSummary summary={finalSummary} cmp={finalCmp} chopZones={zones} />
            {!isCustom && day.strength && !E.isPartDone(state, day.index, 'strength') && <div className="text-[10px] font-bold uppercase tracking-widest text-violet-300 bg-violet-500/10 border border-violet-500/20 rounded-full px-3 py-1.5">{tr('Styrketräning återstår också idag', 'Strength training also remains today')}</div>}
            {isAdapt && AdaptSymptomPicker && (
              <div className="w-full max-w-sm glass-card rounded-[18px] p-3.5 text-left space-y-2">
                <div className="text-[11px] font-bold text-white/85">{tr('Hur kändes symtomen?', 'How did symptoms feel?')}</div>
                <AdaptSymptomPicker value={adaptSymptom} onChange={setAdaptSymptom} showHints />
                <p className="text-[10px] text-white/45 leading-snug">
                  {tr('Markera hur det kändes (kan ändras i efterhand vid fördröjda symtom) — pass markerade som Stabilt räknas med i din veckologg.', 'Mark how it felt (editable later for delayed symptoms) — sessions marked Steady count toward your weekly log.')}
                </p>
              </div>
            )}
            {!isCustom && (
              <div className="w-full max-w-sm glass-card rounded-[18px] p-3.5 text-left space-y-3">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-[11px] font-bold text-white/85">{tr('Passets ansträngning (RPE, valfritt)', 'Session effort (RPE, optional)')}</span>
                    {chopRpe != null && <span className="text-[10px] font-mono text-sky-200">{chopRpe}/10</span>}
                  </div>
                  <div className="grid grid-cols-10 gap-1" role="group" aria-label={tr('Välj RPE 1 till 10', 'Select RPE 1 to 10')}>
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={chopRpe === n}
                        onClick={() => setChopRpe(prev => prev === n ? null : n)}
                        className={`py-1.5 rounded-[8px] text-[10.5px] font-bold tabular-nums border transition-colors ${chopRpe === n ? 'bg-sky-500/30 border-sky-400/60 text-white' : 'bg-white/[0.04] border-white/10 text-white/60 hover:bg-white/[0.08]'}`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
                {AdaptSymptomPicker && (
                  <div className="space-y-1.5 pt-1 border-t border-white/10">
                    <div className="text-[11px] font-bold text-white/85">{tr('Hur kändes symtomen? (valfritt)', 'How did symptoms feel? (optional)')}</div>
                    <AdaptSymptomPicker value={chopSymptom} onChange={setChopSymptom} compact />
                    {chopSymptom === 'worse' && (
                      <p className="text-[10.5px] text-amber-200/90 bg-amber-500/10 border border-amber-400/20 rounded-[10px] px-2.5 py-2 leading-snug">
                        {tr('Ökade symtom? Enligt CHOP är det klokt att backa till Läge 1 eller Base Pace nästa pass och testa igen om någon vecka.', 'Increased symptoms? Per CHOP, consider stepping back to Mode 1 or Base Pace next session and retrying in a week or two.')}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
            <div className="w-full max-w-sm mt-auto pt-2 flex gap-2 min-[400px]:gap-3">
              <button onClick={() => jumpTo(starts[segs.length - 1])} aria-label={tr('Tillbaka till sista segmentet', 'Back to last segment')} className="glass-btn p-3 min-[400px]:p-4 sm:p-5 rounded-[16px] sm:rounded-[20px] flex-1 text-white/60 hover:text-white hover:bg-white/10 transition-all active:scale-95 text-center text-lg font-bold">{"<"}</button>
              <button onClick={() => complete()} className={`${BTN_PRIMARY} flex-[3]`}>{tr('✓ Spara som genomfört', '✓ Save as completed')}</button>
            </div>
          </div>
        ) : (
          <>
            {/* Segmentkort */}
            <section className={`nordic-hero pt-cardio-stage ${c.stage || ''} ${c.border} rounded-[28px] p-5 mt-3 shrink-0 relative overflow-hidden`}>
              <div className={`absolute left-0 bottom-0 h-1 ${c.solid} transition-all duration-300`} style={{ width: `${segProgress * 100}%` }} />
              <div className="flex justify-between items-start">
                <div>
                  <div className={`text-[11px] font-black uppercase tracking-widest ${c.text}`}>{segTitle(seg)}</div>
                  <div className="text-[10px] pt-ink-3 mt-0.5">{tr(`Segment ${segIdx + 1} av ${segs.length}`, `Segment ${segIdx + 1} of ${segs.length}`)}</div>
                </div>
                <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full ${c.soft} ${c.text}`}>{fmtSegLen(seg)}</span>
              </div>
              <div className="text-center my-3">
                <div className="text-[72px] sm:text-[84px] leading-none font-extralight tabular-nums pt-ink">{fmt(segRemaining)}</div>
              </div>

              {hr.status === 'connected' ? (
                prefs.hideLiveHr ? (
                  <div className="rounded-[16px] px-3.5 py-2.5 mb-3 pt-surface-soft border border-white/[0.06] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 text-[11px] pt-ink-2">
                      <span className="text-rose-400/80 shrink-0">♥</span>
                      <span className="truncate">
                        {hr.contact === false
                          ? tr('Ingen hudkontakt', 'No skin contact')
                          : tr('Puls spelas in i bakgrunden', 'HR recording in background')}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={toggleHideLiveHr}
                      className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] pt-ink-2 shrink-0 transition-colors"
                    >
                      {tr('Visa', 'Show')}
                    </button>
                  </div>
                ) : (
                  <div className={`rounded-[16px] p-3 mb-3 transition-colors duration-300 ${hrStatus ? STATUS_UI[hrStatus].bg : 'pt-surface-soft'}`}>
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="flex items-baseline gap-1 pt-ink flex-wrap">
                        <span className="text-rose-400">♥</span>
                        <span data-testid="live-bpm" className="text-4xl font-bold tabular-nums">{live || '–'}</span>
                        <span className="text-[10px] pt-ink-3">bpm</span>
                        {live && smoothLive != null && (
                          <span className="text-[10px] pt-ink-3 font-mono tabular-nums ml-1">· {tr(`8s snitt ${smoothLive}`, `8s avg ${smoothLive}`)}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <div className={`text-[11px] font-bold ${hrStatus ? STATUS_UI[hrStatus].cls : 'pt-ink-3'}`}>
                          {hr.contact === false ? tr('Ingen hudkontakt', 'No skin contact') : !live ? tr('Väntar på puls…', 'Waiting for HR…') : beta ? '' : hrStatus ? STATUS_UI[hrStatus].text : ''}
                        </div>
                        <button
                          type="button"
                          onClick={toggleHideLiveHr}
                          title={tr('Dölj live-puls under passet', 'Hide live HR during workout')}
                          className="text-[9.5px] font-semibold px-2 py-0.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] pt-ink-3 hover:pt-ink transition-colors"
                        >
                          {tr('Dölj', 'Hide')}
                        </button>
                      </div>
                    </div>
                    {!beta && hrStatus && target && target.low != null && target.high != null && (
                      <HrZoneGauge bpm={live || evalBpm} stats={smoothStats} target={target} tolerance={zoneTolerance} status={hrStatus} />
                    )}
                    <HrLine values={recRef.current.result(total).curve.slice(-120).map(c => c[1])} band={!beta && target.low != null ? target : null} height={36} />
                  </div>
                )
              ) : null}
              <div className="mb-3 flex items-center gap-2 flex-wrap">
                <div className="flex-1 min-w-0"><HrConnect hr={hr} compact={true} /></div>
                {hr.status !== 'connected' && !beta && (
                  <button
                    type="button"
                    aria-expanded={showPulseCalc}
                    onClick={() => setShowPulseCalc(v => !v)}
                    className="px-2.5 py-1.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-[10px] font-semibold text-white/70 transition-colors shrink-0"
                  >
                    {tr('Räkna puls (15 s)', 'Count pulse (15s)')}
                  </button>
                )}
              </div>
              {showPulseCalc && hr.status !== 'connected' && !beta && (
                <div className="mb-3 rounded-[14px] bg-black/25 border border-white/10 p-3 flex items-center justify-between gap-2.5 text-[11px]">
                  <div className="min-w-0">
                    {pulseCalc.running ? (
                      <div className="text-white/85">
                        {tr('Tryck för varje slag:', 'Tap each beat:')}{' '}
                        <span className="font-mono font-bold text-sky-200">{pulseCalc.count}</span>{' '}
                        <span className="text-white/45 font-mono">({Math.ceil(pulseCalc.remaining)} s)</span>
                      </div>
                    ) : pulseCalc.bpm != null ? (
                      <div className="text-white/85">
                        {tr('Uppskattad puls:', 'Estimated HR:')}{' '}
                        <span className="font-mono font-bold text-emerald-300">{pulseCalc.bpm} bpm</span>{' '}
                        <span className="text-white/45">({pulseCalc.count} × 4)</span>
                      </div>
                    ) : (
                      <div className="text-white/60 leading-snug">{tr('Känn pulsen vid handled eller hals och tryck i 15 s.', 'Feel your pulse at wrist or neck and tap for 15s.')}</div>
                    )}
                  </div>
                  {pulseCalc.running ? (
                    <button
                      type="button"
                      onClick={() => setPulseCalc(p => ({ ...p, count: p.count + 1 }))}
                      className="px-4 py-2 rounded-[12px] bg-rose-500/25 border border-rose-400/40 text-rose-100 font-bold text-[11px] shrink-0 active:scale-95 transition-transform"
                    >
                      ♥ {tr('Slag', 'Beat')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPulseCalc({ running: true, startedAt: Date.now(), count: 1, remaining: 15, bpm: null })}
                      className="px-3 py-1.5 rounded-[12px] bg-sky-500/20 border border-sky-400/35 text-sky-100 font-bold text-[10.5px] shrink-0 active:scale-95 transition-transform"
                    >
                      {pulseCalc.bpm != null ? tr('Igen', 'Again') : tr('Starta 15 s', 'Start 15s')}
                    </button>
                  )}
                </div>
              )}
              {bikeEnabled && bikeState && bikePrefs && (
                <BikeCardioBar
                  bikeState={bikeState}
                  prefs={bikePrefs}
                  autoOn={autoBikeOn}
                  onToggleAuto={() => setAutoBikeOn(v => !v)}
                  onStepDown={() => handleBikeManualStep(-1)}
                  onStepUp={() => handleBikeManualStep(1)}
                  statusReason={bikeReason}
                  activity={timer.activity}
                />
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="pt-surface-soft border border-white/[0.06] rounded-[16px] p-3">
                  <div className="text-[9px] font-bold uppercase tracking-widest pt-ink-3 mb-1">{beta ? tr('Ansträngning', 'Effort') : tr('Pulsmål', 'Target HR')}</div>
                  {beta ? (
                    <div className="text-xl font-bold pt-ink whitespace-nowrap">RPE {fmtRpe(curSegRpe)}</div>
                  ) : (
                    <div className={`${targetText.length > 7 ? 'text-[15px] min-[400px]:text-[16px] sm:text-lg' : 'text-xl'} font-bold pt-ink flex items-baseline gap-1 whitespace-nowrap`}><span className="text-rose-400 text-sm sm:text-base">♥</span><span>{targetText}</span><span className="text-[10px] pt-ink-3 font-normal">bpm</span></div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setShowRpeInfo(true)}
                  aria-haspopup="dialog"
                  aria-label={tr('Visa förklaring av RPE-skalan', 'Show RPE scale explanation')}
                  className="pt-surface-soft border border-white/[0.06] hover:border-white/15 active:scale-[0.98] transition-all rounded-[16px] p-3 text-left cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <div className="text-[9px] font-bold uppercase tracking-widest pt-ink-3">{tr('Grad av utmaning', 'Perceived effort')}</div>
                    <span aria-hidden="true" className="pt-ink-3 opacity-75 shrink-0 inline-flex items-center justify-center">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="10" />
                        <line x1="12" y1="16" x2="12" y2="12" />
                        <line x1="12" y1="8" x2="12.01" y2="8" />
                      </svg>
                    </span>
                  </div>
                  <RpeScale lo={curSegRpe[0]} hi={curSegRpe[1]} color={zi.color} />
                  <div className="text-[10px] pt-ink-2 mt-1 leading-tight">{I18N ? I18N.txRpeText(curSegRpe[0], curSegRpe[1], CHOP.rpeText(curSegRpe[0], curSegRpe[1])) : CHOP.rpeText(curSegRpe[0], curSegRpe[1])} <span className="pt-ink-3">· RPE {fmtRpe(curSegRpe)}</span></div>
                </button>
              </div>
              <p className="text-[12px] pt-ink-2 leading-relaxed mt-3">{segInstruction(seg)}</p>
            </section>

            {/* Nästa */}
            <div className="mt-3 shrink-0 flex items-center gap-2 text-[12px] text-white/60 px-1">
              <span className="text-[9px] font-bold uppercase tracking-widest text-white/55">{tr('Nästa', 'Next')}</span>
              {next ? (
                <>
                  <span className={`w-2 h-2 rounded-full ${COLORS[CHOP.ZONES[next.zone].color].solid}`} />
                  <span className="text-white/70">{segTitle(next)}</span>
                  <span className="font-mono">{next.minutes} min</span>
                  {!beta && <span className="ml-auto font-mono text-white/40">{zoneTargetText(next.zone, zones)}</span>}
                </>
              ) : <span className="text-white/70">{tr('Klart! 🎉', 'Done! 🎉')}</span>}
            </div>

            {!isCustom && !timer.running && elapsed >= 60 && (
              <div className="mt-2.5 flex justify-center shrink-0">
                <button
                  type="button"
                  onClick={() => setShowPartialSave(true)}
                  className="px-3.5 py-1.5 rounded-full bg-amber-500/12 border border-amber-400/25 text-[10.5px] font-semibold text-amber-200 hover:bg-amber-500/20 transition-colors"
                >
                  {tr('Avsluta & spara delvis', 'End & save partial')}
                </button>
              </div>
            )}

            {/* Kontroller */}
            <div className="mt-auto pt-4 flex gap-2 min-[400px]:gap-3 shrink-0">
              <button onClick={prevSeg} aria-label={tr('Föregående segment', 'Previous segment')} className="glass-btn p-3 min-[400px]:p-4 sm:p-5 rounded-[16px] sm:rounded-[20px] flex-1 text-white/60 hover:text-white hover:bg-white/10 transition-all active:scale-95 text-center text-lg font-bold">{"<"}</button>
              {timer.running ? (
                <button onClick={pause} className="glass-btn p-3 min-[400px]:p-4 sm:p-5 rounded-[16px] sm:rounded-[20px] flex-[2] text-white/75 hover:bg-white/10 hover:text-white text-[10px] min-[400px]:text-[11px] sm:text-[12px] font-black uppercase tracking-widest transition-all active:scale-95 text-center">{tr('II Pausa', 'II Pause')}</button>
              ) : (
                <button onClick={play} className="glass-primary p-3 min-[400px]:p-4 sm:p-5 rounded-[16px] sm:rounded-[20px] flex-[2] text-white text-[10px] min-[400px]:text-[11px] sm:text-[12px] font-black uppercase tracking-widest transition-all active:scale-95 text-center">▶ {elapsed > 0 ? tr('Fortsätt', 'Resume') : tr('Starta', 'Start')}</button>
              )}
              <button onClick={nextSeg} aria-label={tr('Nästa segment', 'Next segment')} className="glass-btn p-3 min-[400px]:p-4 sm:p-5 rounded-[16px] sm:rounded-[20px] flex-1 text-white/60 hover:text-white hover:bg-white/10 transition-all active:scale-95 text-center text-lg font-bold">{">"}</button>
            </div>
          </>
        )}
      </div>
    );
  }

  // ---------- INSTÄLLNINGAR ----------
  function ZoneInput({ label, value, onChange }) {
    return (
      <label className="flex flex-col gap-1">
        <span className="text-[9px] uppercase tracking-wider text-white/45 font-bold">{label}</span>
        <input type="number" inputMode="numeric" value={value} onChange={e => { const v = parseInt(e.target.value, 10); if (!isNaN(v)) onChange(v); }}
          className="glass-input w-full rounded-[12px] px-2.5 py-2 text-[13px] font-semibold tabular-nums text-white outline-none focus:border-sky-400/50 transition-colors" />
      </label>
    );
  }

  function ChopSettingsSection({ chop, defaultOpenEstimator = false }) {
    const { state, actions } = chop;
    const z = state.zones;
    const [showEstimator, setShowEstimator] = useState(!!defaultOpenEstimator);
    const [showRpeGuide, setShowRpeGuide] = useState(false);
    const [showRpeInfo, setShowRpeInfo] = useState(false);
    const [ageDraft, setAgeDraft] = useState('');
    const [rhrDraft, setRhrDraft] = useState('');
    useEffect(() => { if (defaultOpenEstimator) setShowEstimator(true); }, [defaultOpenEstimator]);
    const est = useMemo(() => (CHOP.estimateZonesByAge ? CHOP.estimateZonesByAge(ageDraft, rhrDraft) : null), [ageDraft, rhrDraft]);
    const rpeGuide = I18N ? I18N.txRpeGuide(CHOP.RPE_GUIDE || []) : (CHOP.RPE_GUIDE || []);

    const row = (title, color, lowKey, highKey) => (
      <div className="grid grid-cols-[1fr_70px_70px] gap-2 items-end">
        <span className={`text-xs font-semibold ${COLORS[color].text} pb-2`}>{title}</span>
        <ZoneInput label={tr('Från', 'From')} value={z[lowKey]} onChange={v => actions.setZones({ [lowKey]: v })} />
        <ZoneInput label={tr('Till', 'To')} value={z[highKey]} onChange={v => actions.setZones({ [highKey]: v })} />
      </div>
    );
    return (
      <section className="glass-card p-5 sm:p-6 rounded-[22px] sm:rounded-[24px] flex flex-col gap-3">
        <div className="flex justify-between items-center gap-2">
          <div className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-white/55">{tr('Pulszoner (bpm)', 'Heart rate zones (bpm)')}</div>
          <div className="flex items-center gap-1.5">
            <button type="button" aria-expanded={showEstimator} onClick={() => setShowEstimator(v => !v)} className="glass-btn px-2.5 py-1 rounded-lg text-[9px] font-bold uppercase tracking-wider text-sky-200 border border-sky-400/25 hover:bg-sky-500/15 active:scale-95 transition-all">
              {showEstimator ? tr('Dölj förslag', 'Hide estimate') : tr('Beräkna utifrån ålder', 'Estimate by age')}
            </button>
            <button type="button" onClick={actions.resetZones} className="glass-btn px-2.5 py-1 rounded-lg text-[9px] font-bold uppercase tracking-wider text-white/60 hover:text-white active:scale-95 transition-all">{tr('Återställ', 'Reset')}</button>
          </div>
        </div>
        <p className="text-[11px] text-white/45 leading-relaxed -mt-1">
          {tr(
            'Standardvärdena i programmet är exempel för unga vuxna (~20 år). Anpassa efter egna zoner från läkare/fysioterapeut, beräkna ett grovt åldersförslag, eller träna efter RPE nedan — särskilt användbart när du byter från liggande till sittande/upprätt, då pulsen naturligt ligger högre.',
            'Default values in the program are examples for young adults (~20 yrs). Adjust to your own zones from your doctor/PT, calculate a rough age-based estimate, or train by RPE below — especially useful when moving from supine/recumbent to seated/upright, where HR naturally runs higher.'
          )}
        </p>

        {showEstimator && (
          <div className="rounded-[16px] bg-sky-500/10 border border-sky-400/25 p-3.5 space-y-2.5">
            <div className="text-[10px] font-bold uppercase tracking-widest text-sky-200">{tr('Zonförslag (ålder & vilopuls)', 'Zone estimate (age & resting HR)')}</div>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="text-[10px] text-white/65">{tr('Ålder (år)', 'Age (years)')}</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={18}
                  max={90}
                  placeholder={tr('Ange ålder', 'Enter age')}
                  value={ageDraft}
                  onChange={e => setAgeDraft(e.target.value)}
                  className="glass-input w-full rounded-[10px] px-2.5 py-1.5 text-xs font-semibold tabular-nums text-white placeholder:text-white/25 outline-none focus:border-sky-400/50"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[10px] text-white/65">{tr('Liggande vilopuls', 'Supine resting HR')}</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={35}
                  max={120}
                  placeholder={tr('Valfritt (bpm)', 'Optional (bpm)')}
                  value={rhrDraft}
                  onChange={e => setRhrDraft(e.target.value)}
                  className="glass-input w-full rounded-[10px] px-2.5 py-1.5 text-xs font-semibold tabular-nums text-white placeholder:text-white/25 outline-none focus:border-sky-400/50"
                />
              </label>
            </div>
            <p className="text-[10px] text-white/50 leading-snug">
              {I18N && I18N.isEn()
                ? <>Measure resting HR <b className="text-white/75">lying down in the morning</b> before getting up (standing HR can be much higher when posture shifts raise heart rate). If left blank, 75 bpm is assumed.</>
                : <>Mät vilopulsen <b className="text-white/75">liggande på morgonen</b> innan du kliver upp (stående puls kan ligga betydligt högre vid lägesändring). Lämnas fältet tomt antas 75 bpm.</>}
            </p>
            {est && (
              <div className="rounded-[12px] bg-slate-950/50 border border-white/10 p-2.5 text-[11px] text-white/75 space-y-1">
                <div className="flex justify-between"><span className="text-emerald-300">{tr('Base Pace (75–85 % av MSS)', 'Base Pace (75–85% of MSS)')}</span><span className="font-mono">{est.bpLow}–{est.bpHigh} bpm</span></div>
                <div className="flex justify-between"><span className="text-amber-300">{tr('MSS (75 % pulsreserv ±5)', 'MSS (75% HR reserve ±5)')}</span><span className="font-mono">{est.mssLow}–{est.mssHigh} bpm</span></div>
                <div className="flex justify-between"><span className="text-rose-300">{tr('Race Pace (över MSS)', 'Race Pace (above MSS)')}</span><span className="font-mono">{est.rpLow}–{est.rpHigh} bpm</span></div>
                <div className="flex justify-between"><span className="text-teal-300">Recovery</span><span className="font-mono">{tr('under', '<')}{I18N && I18N.isEn() ? '' : ' '}{est.recMax} bpm</span></div>
              </div>
            )}
            <p className="text-[10px] text-white/50 leading-snug">
              {tr(
                `Bygger på CHOP/Modified Dallas-formeln (${est && est.assumedRestingHr ? 'med antagen vilopuls 75 bpm' : 'med din liggande vilopuls'}). Endast en grov uppskattning — stäm alltid av med läkare/fysioterapeut eller använd RPE.`,
                `Based on the CHOP/Modified Dallas formula (${est && est.assumedRestingHr ? 'assuming 75 bpm resting HR' : 'using your supine resting HR'}). Rough estimate only — always verify with your doctor/PT or use RPE.`
              )}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={!est}
                onClick={() => {
                  if (!est) return;
                  actions.setZones({ bpLow: est.bpLow, bpHigh: est.bpHigh, mssLow: est.mssLow, mssHigh: est.mssHigh, rpLow: est.rpLow, rpHigh: est.rpHigh, recMax: est.recMax });
                  if (est.maxHr && HR && HR.log && HR.log.getPrefs && HR.log.setPrefs && HR.log.getPrefs().maxHr == null) {
                    HR.log.setPrefs(undefined, { maxHr: est.maxHr });
                  }
                  setShowEstimator(false);
                }}
                className="glass-primary flex-1 py-2.5 rounded-[12px] text-[10px] font-black uppercase tracking-widest text-white disabled:opacity-40 active:scale-[0.98] transition-all"
              >
                {tr('Använd förslag', 'Apply estimate')}
              </button>
              {!state.zonesConfigured && (
                <button
                  type="button"
                  onClick={() => { actions.markZonesConfigured(); setShowEstimator(false); }}
                  className="glass-btn px-3 py-2.5 rounded-[12px] text-[10px] font-bold uppercase tracking-wider text-white/75 hover:text-white active:scale-[0.98] transition-all shrink-0"
                >
                  {tr('Behåll standard', 'Keep default')}
                </button>
              )}
            </div>
          </div>
        )}

        {row('Base Pace', 'emerald', 'bpLow', 'bpHigh')}
        {row('MSS', 'amber', 'mssLow', 'mssHigh')}
        {row('Race Pace', 'rose', 'rpLow', 'rpHigh')}
        <div className="grid grid-cols-[1fr_70px_70px] gap-2 items-end">
          <span className="text-xs font-semibold text-teal-300 pb-2">{tr('Recovery under', 'Recovery below')}</span>
          <ZoneInput label="Max" value={z.recMax} onChange={v => actions.setZones({ recMax: v })} />
          <span />
        </div>

        <div className="border-t border-white/10 pt-3 mt-1 space-y-2.5">
          <div className="flex justify-between items-center gap-3">
            <div>
              <div className="text-xs sm:text-sm text-white/90 font-semibold">{tr('Visa endast RPE (dölj pulsmål)', 'Show RPE only (hide HR targets)')}</div>
              <div className="text-[10px] text-white/50 leading-snug">{tr('Bra om pulsen påverkas av läkemedel eller om du föredrar att styra efter upplevd ansträngning (RPE).', 'Helpful if medications affect your heart rate or if you prefer pacing by perceived effort (RPE).')}</div>
            </div>
            <button type="button" role="switch" aria-label={tr('Visa endast RPE (dölj pulsmål)', 'Show RPE only (hide HR targets)')} aria-checked={!!state.betaBlocker} onClick={() => actions.setBetaBlocker(!state.betaBlocker)} className={`w-11 h-6 rounded-full relative transition-colors border shrink-0 ${state.betaBlocker ? 'bg-sky-500 border-sky-300/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]' : 'bg-white/10 border-white/10'}`}>
              <span className={`absolute top-[1px] w-5 h-5 bg-white rounded-full shadow-sm transition-all ${state.betaBlocker ? 'right-[1px]' : 'left-[1px]'}`}></span>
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
              <RpeInfoModal open={showRpeInfo} onClose={() => setShowRpeInfo(false)} />
            </>
          )}

          <button
            type="button"
            aria-expanded={showRpeGuide}
            onClick={() => setShowRpeGuide(v => !v)}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-[12px] bg-white/[0.04] border border-white/10 text-[10px] font-bold text-white/70 hover:bg-white/[0.08] transition-colors"
          >
            <span>{tr('Så använder du RPE (0–10) & samtalstestet', 'How to use RPE (0–10) & the talk test')}</span>
            <span className="text-white/45">{showRpeGuide ? tr('Dölj ▲', 'Hide ▲') : tr('Visa ▼', 'Show ▼')}</span>
          </button>

          {showRpeGuide && (
            <div className="rounded-[14px] bg-white/[0.03] border border-white/10 p-3 space-y-2">
              <p className="text-[11px] text-white/60 leading-relaxed">
                {I18N && I18N.isEn()
                  ? <>RPE measures how hard the workout <em>feels</em> in your body and breathing on a 0–10 scale. It often works better than heart rate when posture shifts raise HR — especially when transitioning from lying to seated/upright — as HR varies with posture, heat, daily energy and medication.</>
                  : <>RPE mäter hur ansträngande passet <em>känns</em> i kroppen och andningen på en skala 0–10. Det fungerar ofta bättre än puls när kroppsställningen påverkar pulsen — särskilt vid övergången från liggande till sittande/upprätt — eftersom pulsen varierar med ställning, värme, dagsform och läkemedel.</>}
              </p>
              <div className="space-y-1.5">
                {rpeGuide.map(item => (
                  <div key={item.zone} className="rounded-[10px] bg-slate-950/45 border border-white/[0.06] px-2.5 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-[11px] font-bold ${COLORS[item.color].text}`}>{item.zone} · {item.title}</span>
                      <span className="text-[10px] font-mono font-bold text-white/70">RPE {item.rpe}</span>
                    </div>
                    <p className="text-[10px] text-white/55 leading-snug mt-0.5">{item.text}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
          {PostureHrExplainer && <PostureHrExplainer />}
        </div>
      </section>
    );
  }


  function OnboardingView({ chop, adapt = null, base = null, activeProgram = 'chop', onSelectProgram, strengthMode = 'protocol', onStrengthMode, onLyingOnly, onComplete }) {
    const { actions } = chop;
    const A = typeof window !== 'undefined' ? window.AdaptEngine : null;
    const hasNativeNotif = typeof window !== 'undefined' && !!window.AndroidCardio;
    const hasNativeBle = typeof window !== 'undefined' && !!window.AndroidBle;
    const hasWebNotif = !hasNativeNotif && typeof window !== 'undefined' && typeof window.Notification !== 'undefined';
    const hasWebBle = typeof navigator !== 'undefined' && !!navigator.bluetooth;
    const isIos = typeof navigator !== 'undefined' && (
      /iPhone|iPad|iPod/i.test(navigator.userAgent || '') ||
      (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1)
    );
    const showApkStep = !hasNativeNotif && !isIos && !!AndroidAppCard;
    const stepList = showApkStep ? [0, 1, 2, 3, 4] : [1, 2, 3, 4];

    const [step, setStep] = useState(showApkStep ? 0 : 1);
    const [selectedProgram, setSelectedProgram] = useState(activeProgram === 'adapt' ? 'adapt' : activeProgram === 'base' ? 'base' : 'chop');
    const [mode, setMode] = useState('zones'); // 'zones' | 'rpe'
    const [selectedStrength, setSelectedStrength] = useState(strengthMode || 'protocol');
    const [chopLyingOnly, setChopLyingOnly] = useState(false);
    const [ageDraft, setAgeDraft] = useState('');
    const [rhrDraft, setRhrDraft] = useState('');
    const [adaptStage, setAdaptStage] = useState(1);
    const [adaptRhr, setAdaptRhr] = useState('');
    const [adaptDuration, setAdaptDuration] = useState(null);
    const est = useMemo(() => (CHOP.estimateZonesByAge ? CHOP.estimateZonesByAge(ageDraft, rhrDraft) : null), [ageDraft, rhrDraft]);
    const adaptStageInfo = A ? A.getStage(adaptStage) : null;
    const parsedAdaptRhr = A ? A.sanitizeRhr(adaptRhr) : null;

    const readNotifState = () => {
      if (hasNativeNotif) {
        if (typeof window.AndroidCardio.hasNotificationPermission === 'function') {
          return window.AndroidCardio.hasNotificationPermission() ? 'granted' : 'idle';
        }
        return 'idle';
      }
      if (hasWebNotif) return window.Notification.permission || 'default';
      return 'unsupported';
    };

    const readBleState = () => {
      if (hasNativeBle) {
        if (typeof window.AndroidBle.hasBluetoothPermission === 'function') {
          return window.AndroidBle.hasBluetoothPermission() ? 'granted' : 'idle';
        }
        return 'idle';
      }
      return 'web';
    };

    const [notifStatus, setNotifStatus] = useState(readNotifState);
    const [bleStatus, setBleStatus] = useState(readBleState);

    useEffect(() => {
      const onPermChanged = (ev) => {
        const d = ev && ev.detail ? ev.detail : null;
        if (hasNativeNotif) {
          const granted = d && typeof d.notifications === 'boolean'
            ? d.notifications
            : (typeof window.AndroidCardio.hasNotificationPermission === 'function' && window.AndroidCardio.hasNotificationPermission());
          setNotifStatus(prev => (granted ? 'granted' : (prev === 'asking' ? 'denied' : 'idle')));
        }
        if (hasNativeBle) {
          const granted = d && typeof d.bluetooth === 'boolean'
            ? d.bluetooth
            : (typeof window.AndroidBle.hasBluetoothPermission === 'function' && window.AndroidBle.hasBluetoothPermission());
          setBleStatus(prev => (granted ? 'granted' : (prev === 'asking' ? 'denied' : 'idle')));
        }
      };
      window.addEventListener('pots-permissions-changed', onPermChanged);
      return () => window.removeEventListener('pots-permissions-changed', onPermChanged);
    }, [hasNativeNotif, hasNativeBle]);

    const requestNotifications = async () => {
      if (hasNativeNotif) {
        setNotifStatus('asking');
        try {
          if (typeof window.AndroidCardio.requestPermission === 'function') {
            window.AndroidCardio.requestPermission();
          }
        } catch (e) {
          setNotifStatus('idle');
        }
        return;
      }
      if (hasWebNotif) {
        setNotifStatus('asking');
        try {
          const res = await window.Notification.requestPermission();
          setNotifStatus(res || 'default');
        } catch (e) {
          setNotifStatus(window.Notification.permission || 'default');
        }
      }
    };

    const requestBluetooth = () => {
      if (!hasNativeBle) return;
      setBleStatus('asking');
      try {
        if (typeof window.AndroidBle.requestBluetoothPermission === 'function') {
          window.AndroidBle.requestBluetoothPermission();
        }
      } catch (e) {
        setBleStatus('idle');
      }
    };

    const saveZonesAndNext = () => {
      if (!est) return;
      if (onSelectProgram) onSelectProgram('chop');
      actions.setBetaBlocker(false);
      actions.setZones({
        bpLow: est.bpLow,
        bpHigh: est.bpHigh,
        mssLow: est.mssLow,
        mssHigh: est.mssHigh,
        rpLow: est.rpLow,
        rpHigh: est.rpHigh,
        recMax: est.recMax
      });
      if (est.maxHr && HR && HR.log && HR.log.getPrefs && HR.log.setPrefs && HR.log.getPrefs().maxHr == null) {
        HR.log.setPrefs(undefined, { maxHr: est.maxHr });
      }
      setStep(3);
    };

    const saveRpeAndNext = () => {
      if (onSelectProgram) onSelectProgram('chop');
      actions.setBetaBlocker(true);
      setStep(3);
    };

    const saveAdaptAndNext = () => {
      if (onSelectProgram) onSelectProgram('adapt');
      if (adapt && adapt.actions) {
        adapt.actions.start({
          stage: adaptStage,
          restingHr: mode === 'rpe' ? null : parsedAdaptRhr,
          useRpe: mode === 'rpe',
          progressionMode: 'manual',
          ...(adaptDuration != null ? { durationMin: adaptDuration } : {})
        });
      }
      setStep(3);
    };

    const baseAgeNum = Number(ageDraft);
    const baseZone2 = Number.isFinite(baseAgeNum) && baseAgeNum >= 18 && baseAgeNum <= 90
      ? (() => {
          const maxHr = Math.round(220 - baseAgeNum);
          const low = Math.max(70, Math.min(195, Math.round(maxHr * 0.6)));
          const high = Math.max(low + 5, Math.min(205, Math.round(maxHr * 0.7)));
          return { maxHr, low, high };
        })()
      : null;

    const saveBaseAndNext = () => {
      if (onSelectProgram) onSelectProgram('base');
      if (base && base.actions) {
        const patch = { useRpe: mode === 'rpe' };
        if (mode !== 'rpe' && baseZone2) {
          patch.hrLow = baseZone2.low;
          patch.hrHigh = baseZone2.high;
        }
        base.actions.setConfig(patch);
        base.actions.start(1);
      }
      if (mode !== 'rpe' && baseZone2 && HR && HR.log && HR.log.getPrefs && HR.log.setPrefs && HR.log.getPrefs().maxHr == null) {
        HR.log.setPrefs(undefined, { maxHr: baseZone2.maxHr });
      }
      setStep(3);
    };

    const skipProgramStep = () => {
      if (onSelectProgram) onSelectProgram(selectedProgram);
      setStep(3);
    };

    const saveStrengthAndNext = () => {
      if (onStrengthMode) onStrengthMode(selectedStrength);
      if (onLyingOnly && selectedProgram === 'chop') onLyingOnly(chopLyingOnly);
      setStep(4);
    };

    const finishOnboarding = () => {
      if (onSelectProgram) onSelectProgram(selectedProgram);
      if (onStrengthMode) onStrengthMode(selectedStrength);
      onComplete();
    };

    const strengthOptions = [
      {
        id: 'protocol',
        title: tr('Kroppsvikt (Golv & sittande)', 'Bodyweight (Floor & seated)'),
        badge: tr('Utan redskap', 'No gear'),
        desc: tr(
          'Golv- och sittande övningar inspirerade av CHOP/Dallas-protokollet utan hantlar eller gummiband. Kräver bara matta, kudde och en stadig stol.',
          'Floor and seated exercises inspired by the CHOP/Dallas protocol with no dumbbells or bands. Only needs a mat, pillow, and sturdy chair.'
        )
      },
      {
        id: 'equipment',
        title: tr('Band & hantlar (Hemma)', 'Bands & dumbbells (Home)'),
        badge: tr('Redskap', 'Gear'),
        desc: tr(
          'Hemmaövningar med långt gummiband, loopband och hantlar — inklusive omvänd crunch och sittande rodd.',
          'Home exercises using a long resistance band, loop band, and dumbbells — including reverse crunches and seated rows.'
        )
      },
      {
        id: 'mix',
        title: tr('Mixa båda (Variation)', 'Mix both (Variety)'),
        badge: 'A → B → A → B',
        desc: tr(
          'Växlar automatiskt mellan Kroppsvikt A/B och Band & hantlar A/B för större variation. Samma muskelgrupper i A och B så du enkelt kan byta dag för dag.',
          'Alternates automatically between Bodyweight A/B and Bands & dumbbells A/B for more variety. Matching muscle groups in A and B so you can swap freely.'
        )
      }
    ];

    return (
      <div className="h-full flex flex-col p-4 sm:p-6 overflow-y-auto scrollbar-hide text-left">
        <div className="flex-1 flex flex-col max-w-md mx-auto w-full pt-2 pb-4">
          {/* TOPPRAD: STEG + SPRÅK + TILLBAKA/HOPPA ÖVER */}
          <div className="flex items-center justify-between gap-2 mb-5 shrink-0">
            {step > stepList[0] ? (
              <button
                type="button"
                onClick={() => setStep(s => Math.max(stepList[0], s - 1))}
                className="text-[11px] font-bold pt-ink-2 hover:text-[#F4F1EA] transition-colors py-1"
              >
                {tr('← Tillbaka', '← Back')}
              </button>
            ) : (
              <span className="text-[10px] font-bold uppercase tracking-widest pt-eyebrow-cardio">{tr('Snabbstart', 'Quick start')}</span>
            )}
            <div className="flex items-center gap-1.5" aria-label={tr(`Steg ${stepList.indexOf(step) + 1} av ${stepList.length}`, `Step ${stepList.indexOf(step) + 1} of ${stepList.length}`)}>
              {stepList.map(n => (
                <span key={n} className={`h-1.5 rounded-full transition-all ${step === n ? 'w-5 pt-step-dot-on' : 'w-1.5 pt-step-dot-off'}`} />
              ))}
            </div>
            <div className="flex items-center gap-2">
              {LangToggle && <LangToggle compact />}
              <button
                type="button"
                onClick={finishOnboarding}
                className="text-[11px] font-semibold pt-ink-3 hover:text-[#F4F1EA] transition-colors py-1"
              >
                {tr('Hoppa över', 'Skip')}
              </button>
            </div>
          </div>

          {step === 0 && showApkStep && (
            <div className="flex-1 flex flex-col">
              <div className="mb-4">
                <h1 className="text-xl sm:text-2xl font-bold pt-ink mb-1.5">{tr('Webbapp eller Android-app?', 'Web app or Android app?')}</h1>
                <p className="text-xs sm:text-[13px] pt-ink-2 leading-relaxed">
                  {tr(
                    'Du kan börja direkt här i webbläsaren — eller installera Android-appen först om du tror att du kommer vilja använda den, så slipper du göra inställningarna två gånger ifall du byter senare.',
                    'You can start right here in the browser — or install the Android app first if you think you will want it, so you do not have to repeat the setup if you decide to install the APK later.'
                  )}
                </p>
              </div>

              <div className="mb-4">
                <AndroidAppCard variant="onboarding" onContinueWeb={() => setStep(1)} />
              </div>

              <div className="mt-auto pt-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="glass-primary w-full py-4 rounded-[18px] font-black uppercase text-[11px] tracking-widest active:scale-[0.98] transition-all"
                >
                  {tr('Fortsätt i webbläsaren', 'Continue in browser')}
                </button>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="flex-1 flex flex-col">
              <div className="mb-4">
                <h1 className="text-xl sm:text-2xl font-bold pt-ink mb-1.5">{tr('Välj färgtema', 'Choose your color theme')}</h1>
                <p className="text-xs sm:text-[13px] pt-ink-2 leading-relaxed">
                  {tr(
                    'Välj den känsla som är skönast för dina ögon — hela appen uppdateras direkt när du trycker.',
                    'Pick the mood that feels easiest on your eyes — the entire app updates live as you tap.'
                  )}
                </p>
              </div>

              <div className="mb-4">
                {ThemePicker && <ThemePicker />}
              </div>

              <p className="text-[11px] pt-ink-3 leading-relaxed px-1 mb-4">
                {I18N && I18N.isEn()
                  ? <>You can always switch color theme later right at the top of <span className="pt-ink-2 font-medium">Settings</span>.</>
                  : <>Du kan alltid byta färgtema senare direkt överst i <span className="pt-ink-2 font-medium">Inställningar</span>.</>}
              </p>

              {!showApkStep && (
                <div className="rounded-[14px] bg-white/[0.03] border border-white/10 px-3.5 py-2.5 text-[11px] pt-ink-2 leading-relaxed mb-4">
                  <span className="pt-ink font-semibold">{tr('Privat & lokalt:', 'Private & local:')}</span>{' '}
                  {tr(
                    'All din träningsdata lagras lokalt på din enhet utan konto eller molnlagring (det enda undantaget är om du själv aktiverar valfri AI-import med egen Google Gemini-nyckel).',
                    'All your workout data is stored locally on your device with no account or cloud storage (the only exception is if you actively use optional AI import with your own Google Gemini key).'
                  )}
                </div>
              )}

              <div className="mt-auto pt-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="glass-primary w-full py-4 rounded-[18px] font-black uppercase text-[11px] tracking-widest active:scale-[0.98] transition-all"
                >
                  {tr('Fortsätt', 'Continue')}
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="flex-1 flex flex-col">
              <div className="mb-3.5">
                <h1 className="text-xl sm:text-2xl font-bold text-white mb-1">{tr('Välj program & puls', 'Choose program & heart rate')}</h1>
                <p className="text-xs sm:text-[13px] text-white/65 leading-relaxed">
                  {tr(
                    'Tre valfria konditionsmallar som sparar sitt eget läge — byt fritt när som helst under Inställningar → Program. Allmän styrka, långsam andning och egna pass fungerar alltid oberoende.',
                    'Three optional cardio templates that save their own progress — switch freely anytime under Settings → Program. General strength, slow breathing, and custom workouts are always available independently.'
                  )}
                </p>
              </div>

              {/* PROGRAMVAL: CHOP VS ADAPT VS BASE */}
              {A && adapt && (
                <div className="mb-3 space-y-2">
                  <div className="space-y-2" role="radiogroup" aria-label={tr('Välj program', 'Choose program')}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={selectedProgram === 'chop'}
                      onClick={() => setSelectedProgram('chop')}
                      className={`w-full text-left rounded-[14px] border px-3.5 py-2.5 transition-all ${selectedProgram === 'chop' ? 'bg-sky-500/15 border-sky-400/55 shadow-sm' : 'bg-white/[0.035] border-white/10 hover:border-white/20 hover:bg-white/[0.05]'}`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span aria-hidden="true" className="w-2 h-2 rounded-full bg-sky-400 shrink-0" />
                          <span className="text-xs font-bold text-white truncate">{tr('8-månadersschema', '8-Month Schedule')}</span>
                          <span className="text-[10px] text-white/50 shrink-0">(CHOP/Dallas)</span>
                        </div>
                        <span aria-hidden="true" className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${selectedProgram === 'chop' ? 'border-sky-400 bg-sky-400' : 'border-white/25'}`}>
                          {selectedProgram === 'chop' && <span className="w-1.5 h-1.5 rounded-full bg-slate-950" />}
                        </span>
                      </div>
                      <p className={`text-[11px] leading-relaxed pl-4 ${selectedProgram === 'chop' ? 'text-white/85' : 'text-white/60'}`}>
                        {tr(
                          'Fast positionsbaserad kalender: börjar liggande/sittande och trappar stegvis upp till stående kondition + 2× styrka/v.',
                          'Fixed posture-based calendar: starts reclined/seated and gradually progresses to upright cardio + 2× strength/wk.'
                        )}
                      </p>
                    </button>

                    <button
                      type="button"
                      role="radio"
                      aria-checked={selectedProgram === 'adapt'}
                      onClick={() => setSelectedProgram('adapt')}
                      className={`w-full text-left rounded-[14px] border px-3.5 py-2.5 transition-all ${selectedProgram === 'adapt' ? 'bg-emerald-500/15 border-emerald-400/55 shadow-sm' : 'bg-white/[0.035] border-white/10 hover:border-white/20 hover:bg-white/[0.05]'}`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span aria-hidden="true" className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                          <span className="text-xs font-bold text-white truncate">{tr('Stegplan', 'Posture-Step Plan')}</span>
                          <span className="text-[10px] text-white/50 shrink-0">(Utah ADaPT)</span>
                        </div>
                        <span aria-hidden="true" className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${selectedProgram === 'adapt' ? 'border-emerald-400 bg-emerald-400' : 'border-white/25'}`}>
                          {selectedProgram === 'adapt' && <span className="w-1.5 h-1.5 rounded-full bg-slate-950" />}
                        </span>
                      </div>
                      <p className={`text-[11px] leading-relaxed pl-4 ${selectedProgram === 'adapt' ? 'text-white/85' : 'text-white/60'}`}>
                        {tr(
                          'Egen takt i 5 kroppsställningar (liggande → stående): öka ställning och tid först när du är redo, med vilopulstakt + styrka.',
                          'Self-paced 5-stage posture ladder (supine → upright): advance posture and duration only when ready, with resting-HR pacing + strength.'
                        )}
                      </p>
                    </button>

                    <button
                      type="button"
                      role="radio"
                      aria-checked={selectedProgram === 'base'}
                      onClick={() => setSelectedProgram('base')}
                      className={`w-full text-left rounded-[14px] border px-3.5 py-2.5 transition-all ${selectedProgram === 'base' ? 'bg-amber-400/15 border-amber-300/55 shadow-sm' : 'bg-white/[0.035] border-white/10 hover:border-white/20 hover:bg-white/[0.05]'}`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span aria-hidden="true" className="w-2 h-2 rounded-full bg-amber-300 shrink-0" />
                          <span className="text-xs font-bold text-white truncate">{tr('Basbyggare', 'Base Builder')}</span>
                          <span className="text-[10px] text-white/50 shrink-0">({tr('8 v · allmän', '8 wk · general')})</span>
                        </div>
                        <span aria-hidden="true" className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${selectedProgram === 'base' ? 'border-amber-300 bg-amber-300' : 'border-white/25'}`}>
                          {selectedProgram === 'base' && <span className="w-1.5 h-1.5 rounded-full bg-slate-950" />}
                        </span>
                      </div>
                      <p className={`text-[11px] leading-relaxed pl-4 ${selectedProgram === 'base' ? 'text-white/85' : 'text-white/60'}`}>
                        {tr(
                          'Allmän plan utan ställningskrav: bygger måttlig kondition 30 → 150 min/v i valfri aktivitet + 2× styrka/v.',
                          'General non-postural plan: ramps moderate cardio 30 → 150 min/wk across any activity + 2× strength/wk.'
                        )}
                      </p>
                    </button>
                  </div>
                  <div className="rounded-[14px] bg-white/[0.03] border border-white/10 px-3.5 py-2.5 text-xs leading-relaxed">
                    <p className="text-amber-200/90">
                      <strong>{tr('Stäm av starten med vården:', 'Confirm your start with a clinician:')}</strong>{' '}
                      {tr(
                        'Appen är en digital anpassning — inte en exakt kopia och inte medicinsk rådgivning. Särskilt i starten är det värdefullt att välja program, startställning och dos tillsammans med läkare eller fysioterapeut (framför allt vid mediciner, svimningar eller PEM/ME/CFS).',
                        'This app is a digital adaptation — not an exact copy and not medical advice. Especially at the start, it is valuable to choose your program, starting posture, and dose together with a doctor or physiotherapist (above all with medications, fainting, or PEM/ME/CFS).'
                      )}
                    </p>
                  </div>
                  {ProtocolReferencesCard && selectedProgram !== 'base' && <ProtocolReferencesCard compact highlight={selectedProgram} />}
                </div>
              )}

              {/* VAL: PULS ELLER RPE */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-[16px] bg-white/[0.04] border border-white/10 mb-3.5">
                <button
                  type="button"
                  onClick={() => setMode('zones')}
                  className={`py-2 px-2 rounded-[12px] text-[11px] font-bold transition-all ${mode === 'zones' ? 'pt-pill-fjord' : 'text-white/55 hover:text-white/85'}`}
                >
                  {selectedProgram === 'adapt' ? tr('Vilopuls + 15–20', 'Resting HR + 15–20') : selectedProgram === 'base' ? tr('Pulszon (Zone 2)', 'HR Zone (Zone 2)') : tr('Beräkna pulszoner', 'Calculate HR zones')}
                </button>
                <button
                  type="button"
                  onClick={() => setMode('rpe')}
                  className={`py-2 px-2 rounded-[12px] text-[11px] font-bold transition-all ${mode === 'rpe' ? 'pt-pill-fjord' : 'text-white/55 hover:text-white/85'}`}
                >
                  {tr('Träna efter RPE', 'Train by RPE')}
                </button>
              </div>

              {selectedProgram === 'adapt' && A && adaptStageInfo ? (
                <div className="glass-card rounded-[20px] p-4 space-y-3 mb-4">
                  {StartStageHelper && (
                    <StartStageHelper onApply={(rec) => { setAdaptStage(rec.stage); setAdaptDuration(rec.durationMin); }} />
                  )}
                  <div>
                    <div className="flex items-baseline justify-between gap-2 mb-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-white/55">{tr('Startställning (kan ändras när som helst)', 'Starting posture (adjustable anytime)')}</span>
                      <span className="text-[10px] font-mono text-emerald-200/90 tabular-nums shrink-0">
                        {adaptDuration != null ? adaptDuration : adaptStageInfo.defaultDuration} min
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {A.STAGES.map(st => {
                        const on = adaptStage === st.id;
                        return (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => setAdaptStage(st.id)}
                            className={`px-2.5 py-1.5 rounded-[10px] text-[10.5px] font-bold border transition-all ${on ? 'bg-emerald-500/25 border-emerald-400/50 text-white' : 'bg-white/[0.03] border-white/10 text-white/60 hover:bg-white/[0.08]'}`}
                          >
                            {st.id} · {I18N && I18N.isEn() ? st.shortEn : st.shortSv}
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[10.5px] text-white/55 mt-1.5 leading-snug">
                      {I18N && I18N.isEn() ? adaptStageInfo.examplesEn : adaptStageInfo.examplesSv}
                    </p>
                  </div>

                  {mode === 'zones' ? (
                    <div className="space-y-2 pt-2 border-t border-white/10">
                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] text-white/75 font-medium">
                          {tr(`Vilopuls i ${adaptStageInfo.shortSv.toLowerCase()} (valfritt nu)`, `Resting HR in ${adaptStageInfo.shortEn.toLowerCase()} (optional now)`)}
                        </span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={A.BOUNDS.rhrMin}
                          max={A.BOUNDS.rhrMax}
                          placeholder={tr('Efter 5 min lugn vila (bpm)', 'After 5 min quiet rest (bpm)')}
                          value={adaptRhr}
                          onChange={e => setAdaptRhr(e.target.value)}
                          className="glass-input w-full rounded-[12px] px-3 py-2 text-sm font-semibold tabular-nums text-white placeholder:text-white/25 outline-none focus:border-emerald-400/50"
                        />
                      </label>
                      {parsedAdaptRhr != null ? (
                        <div className="rounded-[12px] bg-emerald-500/[0.12] border border-emerald-400/25 px-3 py-2 flex items-center justify-between text-[11px]">
                          <span className="text-emerald-100/90 font-medium">{tr('Startzon (nivå 1)', 'Starting zone (lvl 1)')}</span>
                          <span className="font-mono font-bold text-emerald-200 tabular-nums">
                            {parsedAdaptRhr + adaptStageInfo.offsetLow}–{parsedAdaptRhr + adaptStageInfo.offsetHigh} bpm · RPE {adaptStageInfo.rpeStart}
                          </span>
                        </div>
                      ) : (
                        <p className="text-[10.5px] text-white/50 leading-snug">
                          {tr('En inbyggd 5-minuters vilopulsmätare (med Bluetooth-stöd) finns direkt på startsidan om du vill mäta senare.', 'A built-in 5-minute resting HR timer (with Bluetooth support) is available right on the home screen if you want to measure later.')}
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-[12px] bg-white/[0.04] border border-white/10 p-3 text-[11px] text-white/65 leading-relaxed">
                      {tr(
                        `Döljer pulsmål och styr efter upplevd ansträngning — praktiskt om läkemedel påverkar pulsen. Startmål i ${adaptStageInfo.shortSv.toLowerCase()}: RPE ${adaptStageInfo.rpeStart}/10.`,
                        `Hides HR targets and paces by perceived effort — helpful if medications affect your heart rate. Starting target in ${adaptStageInfo.shortEn.toLowerCase()}: RPE ${adaptStageInfo.rpeStart}/10.`
                      )}
                    </div>
                  )}

                  <div className="rounded-[12px] bg-white/[0.035] border border-white/10 px-3 py-2.5 text-[10.5px] text-white/60 leading-snug">
                    <strong className="text-white/85">{tr('Lugn inkörningsvecka:', 'Calm calibration week:')}</strong>{' '}
                    {tr(
                      'Första veckan ger en lugn start med en tidig avstämning så du hinner hitta rätt ställning, vilopuls och tid. Du styr alltid själv dina ändringar och väljer om du vill följa ett förslag.',
                      'The first week gives you a calm start with an early check-in so you can settle into your posture, resting HR, and duration. You always stay in manual control and choose whether to apply any suggestion.'
                    )}
                  </div>
                </div>
              ) : selectedProgram === 'base' ? (
                <div className="glass-card rounded-[20px] p-4 space-y-3 mb-4">
                  {mode === 'zones' ? (
                    <>
                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] text-white/75 font-medium">
                          {tr('Ålder (för standard-pulszon 2)', 'Age (for standard HR Zone 2)')}
                        </span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={18}
                          max={90}
                          placeholder={tr('Ange ålder (valfritt)', 'Enter age (optional)')}
                          value={ageDraft}
                          onChange={e => setAgeDraft(e.target.value)}
                          className="glass-input w-full rounded-[12px] px-3 py-2 text-sm font-semibold tabular-nums text-white placeholder:text-white/25 outline-none focus:border-amber-300/50"
                        />
                      </label>
                      {baseZone2 ? (
                        <div className="rounded-[12px] bg-amber-400/[0.12] border border-amber-300/30 px-3 py-2 flex items-center justify-between text-[11px]">
                          <span className="text-amber-100/90 font-medium">
                            {tr('Standard Zon 2 (60–70%)', 'Standard Zone 2 (60–70%)')}
                          </span>
                          <span className="font-mono font-bold text-amber-200 tabular-nums">
                            {baseZone2.low}–{baseZone2.high} bpm
                          </span>
                        </div>
                      ) : (
                        <p className="text-[11px] text-white/55 leading-snug">
                          {tr(
                            'Beräknar standard Zon 2 (60–70% av maxpuls ≈ 220 − ålder). Lämnar du fältet tomt används 110–135 bpm som standard.',
                            'Calculates standard Zone 2 (60–70% of max HR ≈ 220 − age). Leave blank to use the 110–135 bpm default.'
                          )}
                        </p>
                      )}
                    </>
                  ) : (
                    <div className="text-xs font-bold text-white">
                      {tr('Basbyggare med RPE (3–5/10)', 'Base Builder with RPE (3–5/10)')}
                    </div>
                  )}
                  <p className="text-[11px] text-white/60 leading-relaxed">
                    {tr(
                      'Startar på vecka 1 (3×10 min kondition + 2× styrka). Du kan ändra startvecka, favoritaktivitet och exakta bpm-gränser när som helst under Inställningar → Program.',
                      'Starts at week 1 (3×10 min cardio + 2× strength). You can change starting week, default activity, and exact bpm bounds anytime under Settings → Program.'
                    )}
                  </p>
                </div>
              ) : mode === 'zones' ? (
                <div className="glass-card rounded-[20px] p-4 space-y-3 mb-4">
                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] text-white/70 font-medium">{tr('Ålder (år)', 'Age (years)')}</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={18}
                        max={90}
                        placeholder={tr('Ange ålder', 'Enter age')}
                        value={ageDraft}
                        onChange={e => setAgeDraft(e.target.value)}
                        className="glass-input w-full rounded-[12px] px-3 py-2 text-sm font-semibold tabular-nums text-white placeholder:text-white/25 outline-none focus:border-sky-400/50"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] text-white/70 font-medium">{tr('Liggande vilopuls', 'Supine resting HR')}</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={35}
                        max={120}
                        placeholder={tr('Valfritt (bpm)', 'Optional (bpm)')}
                        value={rhrDraft}
                        onChange={e => setRhrDraft(e.target.value)}
                        className="glass-input w-full rounded-[12px] px-3 py-2 text-sm font-semibold tabular-nums text-white placeholder:text-white/25 outline-none focus:border-sky-400/50"
                      />
                    </label>
                  </div>
                  <p className="text-[11px] text-white/50 leading-snug">
                    {I18N && I18N.isEn()
                      ? <>Measure resting HR <b className="text-white/75">lying down in the morning</b> before getting up. If left blank, 75 bpm is assumed.</>
                      : <>Mät vilopulsen <b className="text-white/75">liggande på morgonen</b> innan du kliver upp. Lämnas fältet tomt antas 75 bpm.</>}
                  </p>
                  {est && (
                    <div className="rounded-[14px] bg-slate-950/50 border border-white/10 p-3 text-[11px] text-white/75 space-y-1">
                      <div className="flex justify-between"><span className="text-emerald-300">Base Pace</span><span className="font-mono font-semibold">{est.bpLow}–{est.bpHigh} bpm</span></div>
                      <div className="flex justify-between"><span className="text-amber-300">MSS</span><span className="font-mono font-semibold">{est.mssLow}–{est.mssHigh} bpm</span></div>
                      <div className="flex justify-between"><span className="text-rose-300">Race Pace</span><span className="font-mono font-semibold">{est.rpLow}–{est.rpHigh} bpm</span></div>
                      <div className="flex justify-between"><span className="text-teal-300">Recovery</span><span className="font-mono font-semibold">{tr('under', '<')}{I18N && I18N.isEn() ? '' : ' '}{est.recMax} bpm</span></div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="glass-card rounded-[20px] p-4 space-y-2 mb-4">
                  <div className="text-xs font-bold text-white">{tr('Visa endast RPE (0–10)', 'Show RPE only (0–10)')}</div>
                  <p className="text-xs text-white/65 leading-relaxed">
                    {tr(
                      'Döljer pulsmål och guidar istället efter hur ansträngande passet känns i kroppen och andningen. Praktiskt om läkemedel påverkar pulsen eller om du inte vill träna efter puls.',
                      'Hides heart rate targets and guides you by how hard the workout feels in your body and breathing. Helpful if medications affect your heart rate or if you prefer not to train by HR.'
                    )}
                  </p>
                </div>
              )}

              <div className="mt-auto space-y-2 pt-2">
                {selectedProgram === 'adapt' && A && adapt ? (
                  <button
                    type="button"
                    onClick={saveAdaptAndNext}
                    className="pt-btn-sage w-full py-4 rounded-[18px] font-black uppercase text-[11px] tracking-widest active:scale-[0.98] transition-all"
                  >
                    {tr('Starta med ADaPT & fortsätt', 'Start with ADaPT & continue')}
                  </button>
                ) : selectedProgram === 'base' ? (
                  <button
                    type="button"
                    onClick={saveBaseAndNext}
                    className="pt-btn-sand w-full py-4 rounded-[18px] font-black uppercase text-[11px] tracking-widest active:scale-[0.98] transition-all"
                  >
                    {tr('Starta Basbyggare & fortsätt', 'Start Base Builder & continue')}
                  </button>
                ) : mode === 'zones' ? (
                  <button
                    type="button"
                    disabled={!est}
                    onClick={saveZonesAndNext}
                    className="glass-primary w-full py-4 rounded-[18px] font-black uppercase text-[11px] tracking-widest disabled:opacity-35 active:scale-[0.98] transition-all"
                  >
                    {tr('Spara pulszoner & fortsätt', 'Save HR zones & continue')}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={saveRpeAndNext}
                    className="glass-primary w-full py-4 rounded-[18px] font-black uppercase text-[11px] tracking-widest active:scale-[0.98] transition-all"
                  >
                    {tr('Använd RPE & fortsätt', 'Use RPE & continue')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={skipProgramStep}
                  className="w-full py-3 rounded-[16px] text-[11px] font-semibold text-white/55 hover:text-white/85 transition-colors"
                >
                  {tr('Gör senare (fortsätt)', 'Do later (continue)')}
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="flex-1 flex flex-col">
              <div className="mb-4">
                <h1 className="text-xl sm:text-2xl font-bold text-white mb-1.5">{tr('Välj styrkeupplägg', 'Choose strength setup')}</h1>
                <p className="text-xs sm:text-[13px] text-white/65 leading-relaxed">
                  {I18N && I18N.isEn()
                    ? <>The program includes two weekly strength sessions (A and B). Pick bodyweight-only, home bands & dumbbells, or mix both. You can change this anytime in <span className="text-white/85 font-semibold">Settings → Program</span>.</>
                    : <>Programmet innehåller två styrkepass i veckan (A och B). Välj redskapsfri kroppsvikt, band & hantlar eller mixa båda. Du kan alltid byta under <span className="text-white/85 font-semibold">Inställningar → Program</span>.</>}
                </p>
              </div>

              <div className="space-y-2.5 mb-4" role="radiogroup" aria-label={tr('Välj styrkeupplägg', 'Choose strength setup')}>
                {strengthOptions.map(opt => {
                  const active = selectedStrength === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setSelectedStrength(opt.id)}
                      className={`w-full text-left rounded-[20px] p-4 transition-all active:scale-[0.99] ${
                        active
                          ? 'pt-theme-option-active'
                          : 'nordic-card pt-card-interactive'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-sm font-bold pt-ink">{opt.title}</span>
                        <span className={`text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full shrink-0 ${
                          active ? 'pt-badge-selected' : 'pt-badge-muted'
                        }`}>{opt.badge}</span>
                      </div>
                      <p className="text-[11px] pt-ink-2 leading-relaxed">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>

              {selectedProgram === 'chop' && onLyingOnly && (
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={chopLyingOnly}
                  onClick={() => setChopLyingOnly(v => !v)}
                  className={`w-full text-left rounded-[16px] px-3.5 py-3 mb-3 border transition-colors flex items-start gap-2.5 ${
                    chopLyingOnly
                      ? 'bg-emerald-500/[0.12] border-emerald-400/45'
                      : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.06]'
                  }`}
                >
                  <span className={`mt-0.5 w-4 h-4 rounded-[5px] border flex items-center justify-center text-[10px] font-bold shrink-0 ${
                    chopLyingOnly ? 'bg-emerald-500 border-emerald-400 text-slate-950' : 'border-white/30 text-transparent'
                  }`}>✓</span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white/90">
                      {tr('Börja med bara liggande övningar', 'Start with lying exercises only')}
                    </div>
                    <div className="text-[11px] text-white/55 leading-snug mt-0.5">
                      {tr(
                        'Ersätter sittande övningar med liggande vadträning. Appen visar en valfri påminnelse i månad 3–4 ifall du vill slå på sittande övningar igen.',
                        'Replaces seated moves with supine calf work. The app shows an optional reminder in Month 3–4 in case you want to turn seated exercises back on.'
                      )}
                    </div>
                  </div>
                </button>
              )}

              <div className="rounded-[14px] bg-white/[0.03] border border-white/10 px-3.5 py-2.5 text-[10.5px] text-white/60 leading-relaxed mb-3">
                <strong className="text-white/80">{tr('Råd för styrka:', 'Strength note:')}</strong>{' '}
                {tr(
                  'Börja gärna med kroppsvikt, gummiband eller sittande maskiner innan tyngre fria vikter. Har du överrörliga leder (t.ex. EDS/HSD) bör du stämma av övningar och teknik med fysioterapeut.',
                  'Start with bodyweight, bands, or seated machines before heavier free weights. If you have joint hypermobility (e.g. EDS/HSD), review exercises and technique with a physiotherapist.'
                )}
              </div>

              <p className="text-[11px] text-white/50 leading-snug mb-3 px-0.5">
                {selectedProgram === 'adapt'
                  ? tr(
                      'Styrkan startar på en skonsam nivå (2/8) och anpassas automatiskt efter ditt ADaPT-steg (bara liggande inkl. liggande vadträning i Steg 0–2). Du kan alltid justera nivån direkt på startsidan.',
                      'Strength starts at a gentle level (2/8) and automatically matches your ADaPT stage (lying only incl. supine calf work in Stages 0–2). You can adjust the level anytime on the home screen.'
                    )
                  : tr(
                      'Styrkan startar på en skonsam nivå (2/8) — du kan höja eller sänka (1–8) direkt på startsidan när som helst.',
                      'Strength starts at a gentle level (2/8) — you can raise or lower it (1–8) directly on the home screen anytime.'
                    )}
              </p>

              <div className="mt-auto pt-2">
                <button
                  type="button"
                  onClick={saveStrengthAndNext}
                  className="glass-primary w-full py-4 rounded-[18px] font-black uppercase text-[11px] tracking-widest active:scale-[0.98] transition-all"
                >
                  {tr('Fortsätt', 'Continue')}
                </button>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="flex-1 flex flex-col">
              <div className="mb-4">
                <h1 className="text-xl sm:text-2xl font-bold text-white mb-1.5">{tr('Frivilliga behörigheter', 'Optional permissions')}</h1>
                <p className="text-xs sm:text-[13px] text-white/65 leading-relaxed">
                  {tr('Appen fungerar utmärkt utan dessa. Du väljer själv om du vill slå på dem nu, senare eller inte alls.', 'The app works great without these. You can enable them now, later, or not at all.')}
                </p>
              </div>

              <div className="space-y-3 mb-4">
                {(hasNativeNotif || hasWebNotif) && (
                  <div className="glass-card rounded-[20px] p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white flex items-center gap-1.5">
                        <span>{tr('Aviseringar', 'Notifications')}</span>
                        <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/10 text-white/55">{tr('Frivilligt', 'Optional')}</span>
                      </div>
                      <p className="text-[11px] text-white/60 leading-snug mt-1">
                        {hasNativeNotif
                          ? tr(
                              'Håller konditions-, tränings- och andningstimern igång även med släckt skärm och visar segmentbyten och pulszoner på låsskärmen.',
                              'Keeps cardio, workout, and breathing timers running even with the screen off and shows segment and HR zone changes on the lock screen.'
                            )
                          : tr(
                              'Visar notiser vid segment- och zonbyten medan webbläsaren är aktiv. (För full bakgrundskörning med släckt skärm krävs Android-appen.)',
                              'Shows alerts for segment and zone changes while the browser is active. (Full background execution with the screen off requires the Android app.)'
                            )}
                      </p>
                    </div>
                    <div className="shrink-0">
                      {notifStatus === 'granted' ? (
                        <span className="inline-block px-3 py-1.5 rounded-[12px] pt-pill-sage text-[11px] font-bold">
                          {tr('Tillåten ✓', 'Allowed ✓')}
                        </span>
                      ) : notifStatus === 'denied' ? (
                        <span className="inline-block px-3 py-1.5 rounded-[12px] bg-white/5 border border-white/10 text-[11px] font-semibold text-white/45">
                          {tr('Ej tillåten', 'Denied')}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={requestNotifications}
                          className="pt-pill-fjord px-3.5 py-2 rounded-[12px] text-[11px] font-bold active:scale-95 transition-all"
                        >
                          {tr('Tillåt', 'Allow')}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {hasNativeBle ? (
                  <div className="glass-card rounded-[20px] p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white flex items-center gap-1.5">
                        <span>{tr('Enheter i närheten', 'Nearby devices')}</span>
                        <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/10 text-white/55">{tr('Frivilligt', 'Optional')}</span>
                      </div>
                      <p className="text-[11px] text-white/60 leading-snug mt-1">
                        {tr('Behövs bara om du vill ansluta ett Bluetooth-pulsband eller en pulsklocka under passet.', 'Only needed if you want to connect a Bluetooth heart rate strap or watch during workouts.')}
                      </p>
                    </div>
                    <div className="shrink-0">
                      {bleStatus === 'granted' ? (
                        <span className="inline-block px-3 py-1.5 rounded-[12px] pt-pill-sage text-[11px] font-bold">
                          {tr('Tillåten ✓', 'Allowed ✓')}
                        </span>
                      ) : bleStatus === 'denied' ? (
                        <span className="inline-block px-3 py-1.5 rounded-[12px] bg-white/5 border border-white/10 text-[11px] font-semibold text-white/45">
                          {tr('Ej tillåten', 'Denied')}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={requestBluetooth}
                          className="pt-pill-fjord px-3.5 py-2 rounded-[12px] text-[11px] font-bold active:scale-95 transition-all"
                        >
                          {tr('Tillåt', 'Allow')}
                        </button>
                      )}
                    </div>
                  </div>
                ) : isIos && !hasWebBle ? (
                  <div className="glass-card rounded-[20px] p-4 space-y-2 text-[11px] text-white/65 leading-relaxed">
                    <div className="text-sm font-bold text-white flex items-center gap-1.5">
                      <span>{tr('Tips för iPhone / iPad', 'Tips for iPhone / iPad')}</span>
                    </div>
                    <p>
                      <span className="text-white/85 font-semibold">{tr('Lägg till på hemskärmen:', 'Add to Home Screen:')}</span>{' '}
                      {tr(
                        'Tryck på Dela-knappen i Safari och välj "Lägg till på hemskärmen" så öppnas appen i helskärm.',
                        'Tap the Share button in Safari and choose "Add to Home Screen" for a full-screen app experience.'
                      )}
                    </p>
                    <p>
                      <span className="text-white/85 font-semibold">{tr('Pulsmätare (Bluetooth):', 'Heart rate monitor (Bluetooth):')}</span>{' '}
                      {tr(
                        'Safari på iPhone stöder tyvärr inte Web Bluetooth. Du kan ändå använda hela appen med RPE eller egen klocka — och vill du ansluta ett BLE-pulsband (t.ex. Polar H10) fungerar det om du öppnar sidan i gratiswebbläsaren Bluefy (Web BLE Browser) från App Store.',
                        'Safari on iPhone does not support Web Bluetooth. You can still use the full app with RPE or your own watch — and if you want to connect a BLE heart rate strap (such as Polar H10), open this site in the free Bluefy (Web BLE Browser) app from the App Store.'
                      )}
                    </p>
                  </div>
                ) : (
                  <div className="rounded-[16px] bg-white/[0.03] border border-white/10 px-3.5 py-3 text-[11px] text-white/55 leading-snug">
                    <span className="text-white/80 font-semibold">{tr('Pulsmätare (Bluetooth):', 'Heart rate monitor (Bluetooth):')}</span> {tr('Kan anslutas när du vill via hjärtikonen — webbläsaren frågar först när du väljer att ansluta.', 'Can be connected anytime via the heart icon — the browser only prompts when you choose to connect.')}
                  </div>
                )}
              </div>

              <p className="text-[11px] text-white/45 leading-relaxed px-1 mb-4">
                {I18N && I18N.isEn()
                  ? <>Tip: Under <span className="text-white/70 font-medium">Settings</span> you can always change color theme, HR zones, strength setup, language, or add custom workouts.</>
                  : <>Tips: Under <span className="text-white/70 font-medium">Inställningar</span> kan du alltid ändra färgtema, pulszoner, styrkeupplägg, språk eller lägga till egna pass.</>}
              </p>

              <div className="mt-auto pt-2">
                <button
                  type="button"
                  onClick={finishOnboarding}
                  className="glass-primary w-full py-4 rounded-[18px] font-black uppercase text-[11px] tracking-widest active:scale-[0.98] transition-all"
                >
                  {tr('Kom igång', 'Get started')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  function OpenCardioSetupView({ initialConfig = null, onStart, onClose }) {
    const prefsMaxHr = (() => {
      try {
        const p = HR && HR.log && HR.log.getPrefs ? HR.log.getPrefs() : null;
        return p && Number.isFinite(Number(p.maxHr)) && Number(p.maxHr) >= 120 ? Math.round(Number(p.maxHr)) : null;
      } catch (e) { return null; }
    })();
    const defaultHrLow = prefsMaxHr ? Math.max(70, Math.min(195, Math.round(prefsMaxHr * 0.6))) : 110;
    const defaultHrHigh = prefsMaxHr ? Math.max(defaultHrLow + 5, Math.min(205, Math.round(prefsMaxHr * 0.7))) : 135;

    const [activity, setActivity] = useState((initialConfig && initialConfig.activity) || 'cycling');
    const [position, setPosition] = useState((initialConfig && initialConfig.position) === 'upright' ? 'upright' : 'reclined');
    const [durationMin, setDurationMin] = useState((initialConfig && Number.isFinite(Number(initialConfig.durationMin))) ? Math.min(90, Math.max(5, Math.round(Number(initialConfig.durationMin)))) : 20);
    const [warmupMin, setWarmupMin] = useState((initialConfig && Number.isFinite(Number(initialConfig.warmupMin))) ? Math.min(15, Math.max(0, Math.round(Number(initialConfig.warmupMin)))) : 3);
    const [cooldownMin, setCooldownMin] = useState((initialConfig && Number.isFinite(Number(initialConfig.cooldownMin))) ? Math.min(15, Math.max(0, Math.round(Number(initialConfig.cooldownMin)))) : 3);
    const [useRpe, setUseRpe] = useState(initialConfig && typeof initialConfig.useRpe === 'boolean' ? initialConfig.useRpe : true);
    const [rpe, setRpe] = useState((initialConfig && Number.isFinite(Number(initialConfig.rpe))) ? Math.min(8, Math.max(1, Math.round(Number(initialConfig.rpe)))) : 3);
    const [hrLow, setHrLow] = useState((initialConfig && Number.isFinite(Number(initialConfig.hrLow))) ? Math.min(195, Math.max(70, Math.round(Number(initialConfig.hrLow)))) : defaultHrLow);
    const [hrHigh, setHrHigh] = useState((initialConfig && Number.isFinite(Number(initialConfig.hrHigh))) ? Math.min(205, Math.max(80, Math.round(Number(initialConfig.hrHigh)))) : defaultHrHigh);
    const [showRpeInfo, setShowRpeInfo] = useState(false);

    const safeHigh = Math.max(hrLow + 5, hrHigh);
    const totalMin = durationMin + warmupMin + cooldownMin;

    const handleStart = () => {
      if (!onStart) return;
      onStart({
        activity,
        position,
        durationMin,
        warmupMin,
        cooldownMin,
        useRpe,
        rpe,
        hrLow,
        hrHigh: safeHigh
      });
    };

    const actOptions = [
      { value: 'cycling', label: tr('Cykling', 'Cycling') },
      { value: 'rowing', label: tr('Rodd', 'Rowing') },
      { value: 'cross', label: tr('Crosstrainer', 'Elliptical') },
      { value: 'walking', label: tr('Gång', 'Walking') }
    ];

    return (
      <div className="h-full flex flex-col p-4 sm:p-6 overflow-hidden text-left w-full mx-auto">
        {RpeInfoModal && (
          <RpeInfoModal open={showRpeInfo} onClose={() => setShowRpeInfo(false)} lo={rpe} hi={rpe} color="emerald" />
        )}
        <FlowHeader
          onBack={onClose}
          backLabel={tr('Tillbaka', 'Back')}
          center={tr('Fri kondition', 'Open Cardio')}
        />
        <div className="flex-1 overflow-y-auto scrollbar-hide space-y-3 pb-3">
          <div className="text-center px-2 pt-0.5">
            <div className="text-[10px] font-bold uppercase tracking-widest pt-eyebrow-cardio">
              {tr('Fristående pass', 'Standalone session')}
            </div>
            <p className="text-[11.5px] pt-ink-2 mt-1 leading-snug">
              {tr(
                'Valfri aktivitet, tid och puls/RPE — påverkar inte CHOP eller ADaPT.',
                'Any activity, duration, and HR/RPE — does not affect CHOP or ADaPT.'
              )}
            </p>
          </div>

          <section className="glass-card rounded-[20px] p-3.5 space-y-2.5">
            <ChoiceGroup compact label={tr('Aktivitet', 'Activity')} value={activity} onChange={setActivity} options={actOptions} />
            {activity === 'cycling' && (
              <ChoiceGroup
                compact
                label={tr('Cykelställning', 'Bike position')}
                value={position}
                onChange={setPosition}
                options={[
                  { value: 'reclined', label: tr('Tillbakalutad', 'Recumbent'), hint: tr('Liggande / med stöd', 'Reclined / supported') },
                  { value: 'upright', label: tr('Upprätt', 'Upright'), hint: tr('Sittande på cykeln', 'Seated upright') }
                ]}
              />
            )}
          </section>

          <section className="glass-card rounded-[20px] p-3.5 space-y-3">
            <div className="space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-white/45">{tr('Snabbval huvuddel', 'Main duration presets')}</div>
              <div className="grid grid-cols-5 gap-1.5">
                {[10, 15, 20, 30, 45].map(m => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setDurationMin(m)}
                    className={`py-2 rounded-[12px] text-[11px] font-bold tabular-nums border transition-all active:scale-95 ${
                      durationMin === m ? 'pt-pill-fjord' : 'bg-white/[0.04] border-white/10 text-white/65 hover:bg-white/[0.08]'
                    }`}
                  >
                    {m}m
                  </button>
                ))}
              </div>
            </div>
            <StepperRow label={tr('Huvuddel', 'Main duration')} hint="5–90 min" value={durationMin} unit="min" min={5} max={90} step={1} onChange={setDurationMin} />
            <div className="border-t border-white/[0.07] pt-2.5 space-y-2.5">
              <StepperRow label={tr('Uppvärmning', 'Warm-up')} hint={tr('0 = ingen', '0 = none')} value={warmupMin} unit="min" min={0} max={15} step={1} onChange={setWarmupMin} />
              <StepperRow label={tr('Nedvarvning', 'Cool-down')} hint={tr('0 = ingen', '0 = none')} value={cooldownMin} unit="min" min={0} max={15} step={1} onChange={setCooldownMin} />
            </div>
          </section>

          <section className="glass-card rounded-[20px] p-3.5 space-y-3">
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-[14px] bg-white/[0.04] border border-white/10" role="radiogroup" aria-label={tr('Målstyrning', 'Target mode')}>
              <button
                type="button"
                role="radio"
                aria-checked={useRpe}
                onClick={() => setUseRpe(true)}
                className={`py-2 rounded-[10px] text-[11px] font-bold transition-all ${useRpe ? 'pt-pill-fjord' : 'text-white/55 hover:text-white/85'}`}
              >
                RPE
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={!useRpe}
                onClick={() => setUseRpe(false)}
                className={`py-2 rounded-[10px] text-[11px] font-bold transition-all ${!useRpe ? 'pt-pill-fjord' : 'text-white/55 hover:text-white/85'}`}
              >
                {tr('Pulszon', 'HR Zone')}
              </button>
            </div>

            {useRpe ? (
              <div className="space-y-2">
                <StepperRow label={tr('Riktmärke (RPE)', 'Target effort (RPE)')} hint={tr('Skala 1–8 (3–4 ≈ samtalstempo)', 'Scale 1–8 (3–4 ≈ conversational)')} value={rpe} unit="/10" min={1} max={8} step={1} onChange={setRpe} />
                {RpeInfoModal && (
                  <button
                    type="button"
                    onClick={() => setShowRpeInfo(true)}
                    className="text-[10.5px] font-semibold text-sky-300 hover:text-sky-100 underline underline-offset-2"
                  >
                    {tr('Visa RPE-skalan', 'View RPE scale')}
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                <StepperRow
                  label={tr('Undre gräns', 'Lower bound')}
                  hint="70–195 bpm"
                  value={hrLow}
                  unit="bpm"
                  min={70}
                  max={195}
                  step={1}
                  onChange={v => {
                    setHrLow(v);
                    if (hrHigh < v + 5) setHrHigh(Math.min(205, v + 5));
                  }}
                />
                <StepperRow
                  label={tr('Övre gräns', 'Upper bound')}
                  hint="80–205 bpm"
                  value={safeHigh}
                  unit="bpm"
                  min={Math.min(205, hrLow + 5)}
                  max={205}
                  step={1}
                  onChange={setHrHigh}
                />
                <p className="text-[10.5px] text-white/45 leading-snug">
                  {prefsMaxHr
                    ? tr(`Förvalt ~60–70 % av din angivna maxpuls (${prefsMaxHr} bpm). Fungerar med Bluetooth-pulsmätare.`, `Defaulted to ~60–70% of your saved max HR (${prefsMaxHr} bpm). Works with Bluetooth HR monitors.`)
                    : tr('Fungerar med ansluten Bluetooth-pulsmätare (t.ex. Polar H10). Du kan även ställa in maxpuls under Inställningar → Puls.', 'Works with a connected Bluetooth HR monitor (e.g. Polar H10). You can also set max HR in Settings → Pulse.')}
                </p>
              </div>
            )}
          </section>
        </div>

        <div className="pt-2.5 border-t border-white/[0.07] shrink-0 space-y-2">
          <div className="flex justify-between items-center text-[11.5px] px-1">
            <span className="pt-ink-2">{tr('Total tid', 'Total time')}</span>
            <span className="font-mono font-bold pt-ink tabular-nums">~{totalMin} min</span>
          </div>
          <button
            type="button"
            onClick={handleStart}
            className={`${BTN_PRIMARY} w-full`}
          >
            {tr('Starta pass', 'Start workout')}
          </button>
        </div>
      </div>
    );
  }

  window.ChopUI = Object.assign(window.ChopUI || {}, {
    useChop, ChopHomeCard, ChopSetupView, ChopProgramView,
    ChopCardioView, OpenCardioSetupView, ChopSettingsSection, OnboardingView
  });
})();
