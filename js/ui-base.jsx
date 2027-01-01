/*
 * Basbyggare (8 veckor · allmän kondition + styrka):
 * Hemkort, startval, 8-veckorsöversikt och inställningskort.
 * Kräver js/base-engine.js, js/ui-shared.jsx och js/ui-adapt.jsx före i index.html.
 */
(function () {
  const { useState, useEffect, useMemo, useCallback } = React;
  const B = window.BaseEngine;
  const HR = window.HR;
  const I18N = window.I18N;
  const {
    BTN_PRIMARY, BTN_SECONDARY,
    BackIcon, Icon, askConfirm,
    FlowHeader, ChoiceGroup, StepperRow,
    StrengthLevelSlider, ProgramSwitchPill, RpeInfoModal, tr
  } = window.ChopUI;

  const isEn = () => !!(I18N && I18N.isEn && I18N.isEn());

  const DAY_SHORT_EN = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
  const DAY_NAMES_EN = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const dayLabel = (d) => d ? (isEn() ? DAY_NAMES_EN[d.dow] : d.dayName) : '';
  const dayShortLabel = (dow) => isEn() ? DAY_SHORT_EN[dow] : B.DAY_SHORT[dow];
  const weekTitle = (w) => isEn() ? w.titleEn : w.titleSv;

  function defaultHrBounds() {
    let maxHr = null;
    try {
      const p = HR && HR.log && HR.log.getPrefs ? HR.log.getPrefs() : null;
      if (p && Number.isFinite(Number(p.maxHr)) && Number(p.maxHr) >= 120) {
        maxHr = Math.round(Number(p.maxHr));
      }
    } catch (e) {}
    const low = maxHr ? Math.max(70, Math.min(195, Math.round(maxHr * 0.6))) : 110;
    const high = maxHr ? Math.max(low + 5, Math.min(205, Math.round(maxHr * 0.7))) : 135;
    return { low, high, maxHr };
  }

  const intensityModeLabel = (mode) => {
    if (mode === 'z3_intervals') return tr('Zon 3-intervaller', 'Zone 3 intervals');
    if (mode === 'z3_tempo') return tr('Zon 3-tempo', 'Zone 3 tempo');
    if (mode === 'z3_pyramid') return tr('Zon 2→3→2', 'Zone 2→3→2');
    return tr('Zon 2 lugnt', 'Zone 2 steady');
  };

  function BaseIntensityPicker({ state, onChange, compact = false }) {
    const active = state.intensityMode || 'z2';
    const z3 = B.zone3Bounds(state);
    const z3Text = state.useRpe ? 'RPE 6–7/10' : `${z3.low}–${z3.high} bpm`;
    const opts = [
      {
        id: 'z2',
        short: tr('Zon 2', 'Zone 2'),
        desc: tr(
          'Alla pass stannar i stadigt samtalstempo (Zon 2).',
          'All sessions stay at a steady conversational pace (Zone 2).'
        )
      },
      {
        id: 'z3_intervals',
        short: tr('Z3 Intervall', 'Z3 Intervals'),
        desc: tr(
          `Onsdag blir intervaller (3–4 min i Zon 3 · ${z3Text} + 2 min Zon 2-vila).`,
          `Wednesday becomes intervals (3–4 min in Zone 3 · ${z3Text} + 2 min Zone 2 recovery).`
        )
      },
      {
        id: 'z3_tempo',
        short: tr('Z3 Tempo', 'Z3 Tempo'),
        desc: tr(
          `Onsdag blir ett jämnt tempopass i Zon 3 (${z3Text}); övriga dagar Zon 2.`,
          `Wednesday becomes a steady Zone 3 tempo block (${z3Text}); other days stay Zone 2.`
        )
      },
      {
        id: 'z3_pyramid',
        short: 'Z2→Z3→Z2',
        desc: tr(
          `Onsdag växlar mjukt upp till Zon 3 (${z3Text}) i mitten och ner till Zon 2 igen.`,
          `Wednesday ramps smoothly into Zone 3 (${z3Text}) in the middle and back to Zone 2.`
        )
      }
    ];
    const current = opts.find(o => o.id === active) || opts[0];
    return (
      <div className={compact ? 'rounded-[14px] bg-white/[0.04] border border-white/10 p-3 space-y-2' : 'space-y-2'}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#E8C08E]">
            {tr('Vecka 5–8 · Intensitetsval (onsdag)', 'Weeks 5–8 · Intensity option (Wed)')}
          </span>
          {!state.useRpe && active !== 'z2' && (
            <span className="text-[10px] font-mono text-white/60 tabular-nums shrink-0">
              Z3: {z3.low}–{z3.high} bpm
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-[12px] bg-white/[0.04] border border-white/10" role="radiogroup">
          {opts.map(o => {
            const on = active === o.id;
            return (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onChange(o.id)}
                className={`py-1.5 px-1.5 rounded-[9px] text-[10.5px] font-bold transition-all truncate ${
                  on ? 'pt-pill-sand shadow-sm' : 'text-white/60 hover:text-white/90'
                }`}
              >
                {o.short}
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-white/60 leading-snug">{current.desc}</p>
      </div>
    );
  }

  function useBase() {
    const [state, setState] = useState(() => {
      const loaded = B.load();
      const synced = B.sync(loaded);
      if (synced !== loaded) B.save(synced);
      return synced;
    });

    const commit = useCallback((updater) => {
      setState(prev => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        B.save(next);
        return next;
      });
    }, []);

    useEffect(() => {
      const resync = () => commit(s => B.sync(s));
      const onVis = () => { if (!document.hidden) resync(); };
      document.addEventListener('visibilitychange', onVis);
      window.addEventListener('focus', resync);
      return () => {
        document.removeEventListener('visibilitychange', onVis);
        window.removeEventListener('focus', resync);
      };
    }, [commit]);

    const actions = useMemo(() => ({
      start: (week = 1) => commit(s => B.start(s, week)),
      completePart: (part) => commit(s => B.completePart(s, part)),
      completePartIfPending: (part) => commit(s => B.completePartIfPending(s, part)),
      goTo: (idx) => commit(s => B.goTo(s, idx)),
      step: (delta) => commit(s => B.step(s, delta)),
      shiftWeek: (delta) => commit(s => B.shiftWeek(s, delta)),
      setConfig: (patch) => commit(s => B.setConfig(s, patch)),
      reset: () => commit(s => B.reset(s))
    }), [commit]);

    const day = useMemo(() => B.currentDay(state), [state]);
    const status = useMemo(() => B.status(state), [state]);

    return { state, day, status, actions };
  }

  function BaseHomeCard({
    base, activeProgram = 'base', onSwitchProgram,
    onSetup, onOpenProgram, onStartCardio, onStartStrength,
    customPasses = [], onStartCustomPass, onCreateCustomPass, onOpenStrengthSetup = null,
    onChangeLevel, strength, onToggleStandingTrack
  }) {
    const { state, day, status, actions } = base;
    const [showAltStrength, setShowAltStrength] = useState(false);
    const wk = day ? B.weekInfo(day.week) : B.WEEKS[B.WEEKS.length - 1];
    const progressPct = state.completedAt
      ? 100
      : Math.round((Math.min(state.idx, B.DAYS.length) / B.DAYS.length) * 100);
    const strengthNext = strength || null;

    const shell = (body) => (
      <section className="nordic-hero rounded-[24px] p-4 sm:p-5 mb-4 shrink-0 text-left space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] pt-eyebrow-strength truncate">
            {tr('Basbyggare · 8 veckor', 'Base Builder · 8 weeks')}
          </div>
          {ProgramSwitchPill && onSwitchProgram && (
            <ProgramSwitchPill activeProgram={activeProgram} onSwitch={onSwitchProgram} />
          )}
        </div>
        {body}
        {onChangeLevel && strengthNext && strengthNext.next && (
          <StrengthLevelSlider
            level={strengthNext.level}
            onChange={onChangeLevel}
            nextLabel={strengthNext.next.trackLabel || strengthNext.next.label}
            nextMinutes={strengthNext.next.minutes}
            className="pt-1"
          />
        )}
      </section>
    );

    if (!state.started) {
      return shell(
        <div className="space-y-3">
          <div>
            <h2 className="text-lg font-bold pt-ink leading-snug">
              {tr('Allmän kondition & styrka', 'General cardio & strength')}
            </h2>
            <p className="text-[12px] pt-ink-2 leading-relaxed mt-1">
              {tr(
                'Ett fristående 8-veckorsschema inspirerat av WHO:s allmänna rörelseråd: ökar mjukt från 3×10 min till 150 min/vecka (Zone 2 / RPE 3–5) plus 2× styrka/vecka. Valfri konditionsform.',
                'A general 8-week schedule inspired by WHO activity guidelines: ramps gradually from 3×10 min to 150 min/week (Zone 2 / RPE 3–5) plus 2× strength/week. Any cardio activity.'
              )}
            </p>
          </div>
          <button type="button" onClick={onSetup} className={`${BTN_PRIMARY} w-full`}>
            {tr('Starta Basbyggare', 'Start Base Builder')}
          </button>
        </div>
      );
    }

    if (status === 'finished') {
      return shell(
        <div className="space-y-3">
          <div className="rounded-[16px] bg-[#88BC9E]/15 border border-[#88BC9E]/30 p-3.5 text-[12px] text-[#DCEFE3] leading-relaxed">
            🎉 <strong>{tr('8 veckor genomförda!', '8 weeks completed!')}</strong>{' '}
            {tr(
              'Alla dagar i Basbyggaren är avklarade. Du kan fortsätta med Fri kondition, starta om eller byta mall när du vill.',
              'Every day in Base Builder is complete. Continue with Open Cardio, restart, or switch templates anytime.'
            )}
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={onOpenProgram} className="glass-btn flex-1 py-2.5 rounded-[14px] text-[11px] font-bold pt-ink">
              {tr('Översikt', 'Overview')}
            </button>
            <button type="button" onClick={() => actions.start(1)} className="pt-btn-sand flex-1 py-2.5 rounded-[14px] text-[11px] font-bold">
              {tr('Starta om', 'Restart')}
            </button>
          </div>
        </div>
      );
    }

    const cardioDone = day && B.isPartDone(state, day.index, 'cardio');
    const strengthDone = day && B.isPartDone(state, day.index, 'strength');
    const isZ3Day = !!(day && B.isIntensityDay(day, state));
    const z3 = B.zone3Bounds(state);
    const targetText = isZ3Day
      ? (state.useRpe
          ? `${intensityModeLabel(state.intensityMode)} · RPE 6–7`
          : `${intensityModeLabel(state.intensityMode)} · ${z3.low}–${z3.high} bpm`)
      : (state.useRpe
          ? `RPE ${day ? day.rpe : wk.rpe}/10`
          : `${state.hrLow}–${state.hrHigh} bpm`);

    return shell(
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[15px] font-bold pt-ink leading-snug">
              {tr(`Vecka ${day.week}/8`, `Week ${day.week}/8`)} · {dayLabel(day)}
            </div>
            <div className="text-[11px] pt-ink-2 mt-0.5">
              {weekTitle(wk)} · {wk.targetMin} {tr('min/v', 'min/wk')} · {targetText}
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenProgram}
            className="pt-btn-soft px-2.5 py-1 rounded-full text-[10.5px] font-semibold shrink-0"
          >
            {tr('Schema ›', 'Schedule ›')}
          </button>
        </div>

        <div className="h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
          <div
            className="h-full rounded-full bg-[#E2AE72] transition-all duration-300"
            style={{ width: `${Math.max(2, progressPct)}%` }}
          />
        </div>

        {day && day.week >= 5 && (
          <BaseIntensityPicker
            compact
            state={state}
            onChange={(m) => actions.setConfig({ intensityMode: m })}
          />
        )}

        {status === 'waiting' && (
          <div className="rounded-[16px] bg-white/[0.04] border border-white/[0.08] p-3 space-y-2">
            <p className="text-[11.5px] pt-ink-2 leading-snug">
              {tr(
                `Dagens pass är klart! Nästa dag: ${dayLabel(day)} (${day.rest ? 'vilodag' : [day.cardioMin ? `${day.cardioMin} min kondition` : null, day.strength ? 'styrka' : null].filter(Boolean).join(' + ')}).`,
                `Today’s workout is done! Next up: ${dayLabel(day)} (${day.rest ? 'rest day' : [day.cardioMin ? `${day.cardioMin} min cardio` : null, day.strength ? 'strength' : null].filter(Boolean).join(' + ')}).`
              )}
            </p>
            <button
              type="button"
              onClick={() => actions.goTo(state.idx)}
              className="text-[10.5px] font-bold text-[#E8C08E] hover:text-white transition-colors"
            >
              {tr('Starta nästa dag i förväg ›', 'Start next day early ›')}
            </button>
          </div>
        )}

        {status === 'rest' && (
          <div className="rounded-[16px] bg-white/[0.04] border border-white/[0.08] p-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[12.5px] font-semibold pt-ink">{tr('Vilodag', 'Rest day')}</div>
              <div className="text-[11px] pt-ink-2 mt-0.5 leading-snug">
                {tr('Återhämtning — passeras automatiskt imorgon.', 'Recovery — advances automatically tomorrow.')}
              </div>
            </div>
            <button
              type="button"
              onClick={() => actions.step(1)}
              className="pt-btn-soft px-3 py-1.5 rounded-full text-[10.5px] font-semibold shrink-0"
            >
              {tr('Nästa ›', 'Next ›')}
            </button>
          </div>
        )}

        {status === 'active' && (
          <div className="space-y-2">
            {day.cardioMin > 0 && (
              <button
                type="button"
                onClick={onStartCardio}
                className={`w-full rounded-[16px] px-4 py-3 flex items-center justify-between gap-3 text-left transition-all active:scale-[0.98] ${
                  cardioDone
                    ? 'bg-[#88BC9E]/12 border border-[#88BC9E]/25 text-[#DCEFE3]'
                    : 'pt-btn-sand shadow-sm'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-[13px] font-bold leading-snug">
                    {cardioDone ? '✓ ' : '▶ '}{tr('Kondition', 'Cardio')} · {day.cardioMin} min{isZ3Day ? ' · ⚡' : ''}
                  </div>
                  <div className={`text-[10.5px] mt-0.5 ${cardioDone ? 'text-[#BFE2CD]' : 'opacity-80'}`}>
                    {targetText} · {state.warmupMin > 0 || state.cooldownMin > 0 ? tr(`+${state.warmupMin}/${state.cooldownMin}m uppv/nedv`, `+${state.warmupMin}/${state.cooldownMin}m wu/cd`) : tr('ingen uppv/nedv', 'no wu/cd')}
                  </div>
                </div>
                <span className="text-xs font-bold shrink-0">{cardioDone ? tr('Klar', 'Done') : tr('Starta', 'Start')}</span>
              </button>
            )}

            {day.strength && strengthNext && strengthNext.next && (
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => onStartStrength && onStartStrength(strengthNext.next.id)}
                  className={`w-full rounded-[16px] px-4 py-3 flex items-center justify-between gap-3 text-left transition-all active:scale-[0.98] border ${
                    strengthDone
                      ? 'bg-[#88BC9E]/12 border-[#88BC9E]/25 text-[#DCEFE3]'
                      : 'bg-white/[0.05] border-white/10 hover:bg-white/[0.09] pt-ink'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[13px] font-bold leading-snug truncate">
                      {strengthDone ? '✓ ' : '▶ '}{strengthNext.next.label}
                    </div>
                    <div className="text-[10.5px] pt-ink-2 mt-0.5">
                      {tr('Styrka', 'Strength')} · ~{strengthNext.next.minutes} min
                    </div>
                  </div>
                  <span className="text-xs font-bold shrink-0">{strengthDone ? tr('Klar', 'Done') : tr('Starta', 'Start')}</span>
                </button>

                <div className="flex items-center justify-between gap-2 px-1">
                  <button
                    type="button"
                    onClick={() => setShowAltStrength(v => !v)}
                    className="text-[10.5px] font-semibold pt-ink-2 hover:text-white transition-colors"
                  >
                    {showAltStrength ? tr('Dölj alternativ ▴', 'Hide alternatives ▴') : tr('Byt styrkepass ▾', 'Switch strength workout ▾')}
                  </button>
                  {!strengthDone && (
                    <button
                      type="button"
                      onClick={() => actions.completePart('strength')}
                      className="text-[10.5px] font-semibold text-[#88BC9E] hover:text-[#BFE2CD] transition-colors"
                    >
                      {tr('✓ Logga egen styrka', '✓ Mark own strength done')}
                    </button>
                  )}
                </div>

                {showAltStrength && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5 px-0.5">
                    {onToggleStandingTrack && strengthNext.canStand && (
                      <button
                        type="button"
                        onClick={onToggleStandingTrack}
                        className="px-3 py-1.5 rounded-full text-[11px] font-semibold bg-amber-400/15 border border-amber-300/35 text-amber-100 hover:bg-amber-400/25 transition-colors"
                      >
                        {strengthNext.isStandingTrack
                          ? tr('⇄ Byt till golv & sittande', '⇄ Switch to Floor & seated')
                          : tr('⇄ Byt till stående styrka', '⇄ Switch to Standing strength')}
                      </button>
                    )}
                    {[strengthNext.sameSlot, strengthNext.otherSlot]
                      .filter((item, idx, arr) => item && item.id && item.id !== strengthNext.next.id && arr.findIndex(x => x && x.id === item.id) === idx)
                      .map(item => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onStartStrength && onStartStrength(item.id)}
                          className="pt-btn-soft px-3 py-1.5 rounded-full text-[11px] font-semibold transition-colors"
                        >
                          {item.label} ›
                        </button>
                      ))}
                    {onStartCustomPass && (customPasses || []).filter(cp => cp && cp.id !== strengthNext.next.id && (!strengthNext.otherSlot || cp.id !== strengthNext.otherSlot.id)).map(cp => (
                      <button
                        key={cp.id}
                        type="button"
                        onClick={() => onStartCustomPass(cp)}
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
    );
  }

  function BaseSetupView({ base, onClose, onDone }) {
    const { state, actions } = base;
    const hrDef = defaultHrBounds();
    const [week, setWeek] = useState(1);
    const [activity, setActivity] = useState(state.activity || 'cycling');
    const [position, setPosition] = useState(state.position || 'upright');
    const [useRpe, setUseRpe] = useState(state.useRpe !== false);
    const [hrLow, setHrLow] = useState(state.hrLow || hrDef.low);
    const [hrHigh, setHrHigh] = useState(state.hrHigh || hrDef.high);
    const [warmupMin, setWarmupMin] = useState(state.warmupMin != null ? state.warmupMin : 3);
    const [cooldownMin, setCooldownMin] = useState(state.cooldownMin != null ? state.cooldownMin : 3);
    const safeHigh = Math.max(hrLow + 5, hrHigh);

    const handleStart = () => {
      actions.setConfig({ activity, position, useRpe, hrLow, hrHigh: safeHigh, warmupMin, cooldownMin });
      actions.start(week);
      if (onDone) onDone();
    };

    return (
      <div className="h-full flex flex-col p-4 sm:p-6 overflow-hidden text-left w-full mx-auto">
        <FlowHeader onBack={onClose} backLabel={tr('Tillbaka', 'Back')} center={tr('Starta Basbyggare', 'Start Base Builder')} />
        <div className="flex-1 overflow-y-auto scrollbar-hide space-y-3 pb-3">
          <p className="text-[12px] pt-ink-2 leading-relaxed px-1">
            {tr(
              'Allmän 8-veckorsplan inspirerad av WHO:s rörelseråd: ökar lugnt från 30 till 150 min kondition/vecka i måttligt tempo plus 2× styrka/vecka. Välj startvecka och favoritaktivitet.',
              'General 8-week schedule inspired by WHO activity guidelines: ramps gently from 30 to 150 min cardio/week at a moderate pace plus 2× strength/week. Pick your starting week and activity.'
            )}
          </p>

          <section className="glass-card rounded-[20px] p-3.5 space-y-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-white/45">{tr('Startvecka', 'Starting week')}</div>
            <div className="grid grid-cols-2 gap-1.5">
              {B.WEEKS.map(w => (
                <button
                  key={w.week}
                  type="button"
                  onClick={() => setWeek(w.week)}
                  className={`p-2.5 rounded-[12px] border text-left transition-all ${
                    week === w.week ? 'pt-tint-sand' : 'bg-white/[0.03] border-white/10 text-white/65 hover:bg-white/[0.07]'
                  }`}
                >
                  <div className="text-[11.5px] font-bold">{tr(`Vecka ${w.week}`, `Week ${w.week}`)} · {w.targetMin}m</div>
                  <div className="text-[10px] opacity-80 truncate">{weekTitle(w)} · RPE {w.rpe}</div>
                </button>
              ))}
            </div>
          </section>

          <section className="glass-card rounded-[20px] p-3.5 space-y-2.5">
            <ChoiceGroup
              compact
              label={tr('Standardaktivitet', 'Default activity')}
              value={activity}
              onChange={setActivity}
              options={[
                { value: 'cycling', label: tr('Cykling', 'Cycling') },
                { value: 'walking', label: tr('Gång', 'Walking') },
                { value: 'rowing', label: tr('Rodd', 'Rowing') },
                { value: 'cross', label: tr('Crosstrainer', 'Elliptical') }
              ]}
            />
            {activity === 'cycling' && (
              <ChoiceGroup
                compact
                label={tr('Cykelställning', 'Bike position')}
                value={position}
                onChange={setPosition}
                options={[
                  { value: 'upright', label: tr('Upprätt', 'Upright') },
                  { value: 'reclined', label: tr('Tillbakalutad', 'Recumbent') }
                ]}
              />
            )}
          </section>

          <section className="glass-card rounded-[20px] p-3.5 space-y-3">
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-[14px] bg-white/[0.04] border border-white/10" role="radiogroup">
              <button
                type="button"
                role="radio"
                aria-checked={useRpe}
                onClick={() => setUseRpe(true)}
                className={`py-2 rounded-[10px] text-[11px] font-bold transition-all ${useRpe ? 'pt-pill-sand' : 'text-white/55 hover:text-white/85'}`}
              >
                RPE
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={!useRpe}
                onClick={() => setUseRpe(false)}
                className={`py-2 rounded-[10px] text-[11px] font-bold transition-all ${!useRpe ? 'pt-pill-sand' : 'text-white/55 hover:text-white/85'}`}
              >
                {tr('Pulszon (Zone 2)', 'HR Zone (Zone 2)')}
              </button>
            </div>
            {!useRpe ? (
              <div className="space-y-2.5">
                <StepperRow
                  label={tr('Undre gräns', 'Lower bound')}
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
                  value={safeHigh}
                  unit="bpm"
                  min={Math.min(205, hrLow + 5)}
                  max={205}
                  step={1}
                  onChange={setHrHigh}
                />
              </div>
            ) : (
              <p className="text-[10.5px] text-white/50 leading-snug">
                {tr('Vecka 1–3: RPE 3 (lätt samtalstempo), vecka 4–7: RPE 4, vecka 8: RPE 5.', 'Weeks 1–3: RPE 3 (easy conversational), weeks 4–7: RPE 4, week 8: RPE 5.')}
              </p>
            )}
            <div className="border-t border-white/[0.07] pt-2.5 space-y-2.5">
              <StepperRow label={tr('Uppvärmning', 'Warm-up')} hint={tr('0 = ingen', '0 = none')} value={warmupMin} unit="min" min={0} max={15} step={1} onChange={setWarmupMin} />
              <StepperRow label={tr('Nedvarvning', 'Cool-down')} hint={tr('0 = ingen', '0 = none')} value={cooldownMin} unit="min" min={0} max={15} step={1} onChange={setCooldownMin} />
            </div>
          </section>
        </div>

        <div className="pt-2.5 border-t border-white/[0.07] shrink-0">
          <button type="button" onClick={handleStart} className={`${BTN_PRIMARY} w-full`}>
            {tr(`Starta på vecka ${week}`, `Start at week ${week}`)}
          </button>
        </div>
      </div>
    );
  }

  function BaseProgramView({ base, onClose, onStartCardio }) {
    const { state, actions } = base;
    const [showRpeInfo, setShowRpeInfo] = useState(false);

    const handleJump = async (d) => {
      if (d.index === state.idx && !state.completedAt) return;
      const ok = await askConfirm({
        title: tr(`Hoppa till v.${d.week} ${dayLabel(d)}?`, `Jump to wk ${d.week} ${dayLabel(d)}?`),
        message: tr('Klarmarkeringar från denna dag och framåt nollställs.', 'Checkmarks from this day onward will be cleared.'),
        confirmLabel: tr('Hoppa hit', 'Jump here'),
        tone: 'warning'
      });
      if (ok) actions.goTo(d.index);
    };

    const handleReset = async () => {
      const ok = await askConfirm({
        title: tr('Återställa Basbyggaren?', 'Reset Base Builder?'),
        message: tr('Framsteg i 8-veckorsplanen nollställs. Din träningshistorik finns kvar.', 'Progress in the 8-week schedule resets. Your workout history is preserved.'),
        confirmLabel: tr('Återställ', 'Reset'),
        tone: 'danger'
      });
      if (ok) { actions.reset(); onClose(); }
    };

    return (
      <div className="h-full flex flex-col p-4 sm:p-6 overflow-hidden text-left w-full mx-auto">
        {RpeInfoModal && (
          <RpeInfoModal open={showRpeInfo} onClose={() => setShowRpeInfo(false)} lo={3} hi={5} color="amber" />
        )}
        <FlowHeader onBack={onClose} backLabel={tr('Tillbaka', 'Back')} center={tr('Basbyggare · 8 veckor', 'Base Builder · 8 weeks')} />
        <div className="flex-1 overflow-y-auto scrollbar-hide space-y-3 pb-4">
          <div className="flex items-center justify-between gap-2 px-1">
            <span className="text-[11px] pt-ink-2">
              {tr('Tryck på valfri dag för att hoppa dit.', 'Tap any day to jump to it.')}
            </span>
            {RpeInfoModal && (
              <button type="button" onClick={() => setShowRpeInfo(true)} className="text-[10.5px] font-semibold text-[#E8C08E] underline underline-offset-2 shrink-0">
                {tr('RPE-skala', 'RPE scale')}
              </button>
            )}
          </div>

          {B.WEEKS.map(wk => {
            const startIdx = B.WEEK_START[wk.week];
            const weekDays = B.DAYS.slice(startIdx, startIdx + 7);
            const isCurrentWeek = state.started && !state.completedAt && state.idx >= startIdx && state.idx < startIdx + 7;
            return (
              <React.Fragment key={wk.week}>
                {wk.week === 5 && (
                  <div className="glass-card rounded-[20px] p-3.5 border-[#E2AE72]/25">
                    <BaseIntensityPicker
                      state={state}
                      onChange={(m) => actions.setConfig({ intensityMode: m })}
                    />
                  </div>
                )}
                <section className={`glass-card rounded-[20px] p-3.5 space-y-2.5 ${isCurrentWeek ? 'border-[#E2AE72]/40' : ''}`}>
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="text-[12.5px] font-bold pt-ink">
                      {tr(`Vecka ${wk.week}`, `Week ${wk.week}`)} · {weekTitle(wk)}
                    </div>
                    <div className="text-[10.5px] font-mono text-[#E8C08E] shrink-0">
                      {wk.targetMin} min · RPE {wk.rpe}
                    </div>
                  </div>
                  <div className="grid grid-cols-7 gap-1">
                    {weekDays.map(d => {
                      const isCur = state.started && !state.completedAt && d.index === state.idx;
                      const done = !d.rest && B.isDayDone(state, d.index);
                      const z3Mark = B.isIntensityDay(d, state);
                      const lbl = d.rest
                        ? '–'
                        : d.cardioMin && d.strength
                          ? `${d.cardioMin}+S`
                          : d.cardioMin
                            ? `${d.cardioMin}${z3Mark ? '⚡' : ''}`
                            : 'S';
                      return (
                        <button
                          key={d.index}
                          type="button"
                          onClick={() => handleJump(d)}
                          className={`rounded-[10px] py-2 px-0.5 flex flex-col items-center justify-center gap-0.5 border text-center transition-all active:scale-95 ${
                            isCur
                              ? 'pt-tint-sand font-bold'
                              : done
                                ? 'bg-[#88BC9E]/15 border-[#88BC9E]/30 text-[#DCEFE3]'
                                : d.rest
                                  ? 'bg-white/[0.02] border-white/[0.05] text-white/30'
                                  : z3Mark
                                    ? 'bg-amber-400/12 border-amber-300/35 text-amber-200 hover:bg-amber-400/20'
                                    : 'bg-white/[0.04] border-white/10 text-white/75 hover:bg-white/[0.08]'
                          }`}
                        >
                          <span className="text-[9px] uppercase tracking-wider opacity-75">{dayShortLabel(d.dow)}</span>
                          <span className="text-[10px] font-mono leading-tight">{done ? '✓' : lbl}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              </React.Fragment>
            );
          })}

          <div className="pt-2 flex gap-2">
            {onStartCardio && B.currentDay(state) && B.currentDay(state).cardioMin > 0 && (
              <button type="button" onClick={onStartCardio} className={`${BTN_PRIMARY} flex-1`}>
                {tr('Starta dagens kondition', 'Start today’s cardio')}
              </button>
            )}
            <button type="button" onClick={handleReset} className="glass-btn px-4 py-3 rounded-[16px] text-[11px] font-bold text-rose-300 hover:bg-rose-500/15">
              {tr('Återställ', 'Reset')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  function BaseSettingsSection({ base, onOpenProgram }) {
    const { state, day, actions } = base;
    const safeHigh = Math.max(state.hrLow + 5, state.hrHigh);
    return (
      <section className="glass-card p-5 sm:p-6 rounded-[22px] sm:rounded-[24px] flex flex-col gap-3">
        <div className="flex justify-between items-center gap-2">
          <div className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-white/55">
            {tr('Basbyggare · 8 veckor', 'Base Builder · 8 weeks')}
          </div>
          {onOpenProgram && (
            <button
              type="button"
              onClick={onOpenProgram}
              className="glass-btn px-2.5 py-1 rounded-lg text-[9px] font-bold uppercase tracking-wider text-[#E8C08E] border border-[#E2AE72]/25 hover:bg-[#E2AE72]/15 active:scale-95 transition-all"
            >
              {state.started ? tr('Översikt ›', 'Overview ›') : tr('Starta ›', 'Start ›')}
            </button>
          )}
        </div>
        <p className="text-[11px] text-white/50 leading-relaxed -mt-1">
          {state.started && day
            ? tr(`Aktivt: Vecka ${day.week}/8 (${dayLabel(day)}) · ${state.useRpe ? `RPE ${day.rpe}/10` : `${state.hrLow}–${safeHigh} bpm`}.`, `Active: Week ${day.week}/8 (${dayLabel(day)}) · ${state.useRpe ? `RPE ${day.rpe}/10` : `${state.hrLow}–${safeHigh} bpm`}.`)
            : tr('Allmän 8-veckorsplan (30 → 150 min/v + 2× styrka/v).', 'General 8-week schedule (30 → 150 min/wk + 2× strength/wk).')}
        </p>

        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-[14px] bg-white/[0.04] border border-white/10" role="radiogroup">
          <button
            type="button"
            role="radio"
            aria-checked={!!state.useRpe}
            onClick={() => actions.setConfig({ useRpe: true })}
            className={`py-2 rounded-[10px] text-[11px] font-bold transition-all ${state.useRpe ? 'pt-pill-sand' : 'text-white/55 hover:text-white/85'}`}
          >
            RPE
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={!state.useRpe}
            onClick={() => actions.setConfig({ useRpe: false })}
            className={`py-2 rounded-[10px] text-[11px] font-bold transition-all ${!state.useRpe ? 'pt-pill-sand' : 'text-white/55 hover:text-white/85'}`}
          >
            {tr('Pulszon (Zone 2)', 'HR Zone (Zone 2)')}
          </button>
        </div>

        {!state.useRpe && (
          <div className="space-y-2.5">
            <StepperRow
              label={tr('Undre gräns', 'Lower bound')}
              value={state.hrLow}
              unit="bpm"
              min={70}
              max={195}
              step={1}
              onChange={v => actions.setConfig({ hrLow: v, hrHigh: Math.max(safeHigh, Math.min(205, v + 5)) })}
            />
            <StepperRow
              label={tr('Övre gräns', 'Upper bound')}
              value={safeHigh}
              unit="bpm"
              min={Math.min(205, state.hrLow + 5)}
              max={205}
              step={1}
              onChange={v => actions.setConfig({ hrHigh: v })}
            />
          </div>
        )}

        <div className="border-t border-white/10 pt-2.5">
          <BaseIntensityPicker
            state={state}
            onChange={(m) => actions.setConfig({ intensityMode: m })}
          />
        </div>

        <div className="border-t border-white/10 pt-2.5 space-y-2.5">
          <StepperRow label={tr('Uppvärmning', 'Warm-up')} hint={tr('0 = ingen', '0 = none')} value={state.warmupMin} unit="min" min={0} max={15} step={1} onChange={v => actions.setConfig({ warmupMin: v })} />
          <StepperRow label={tr('Nedvarvning', 'Cool-down')} hint={tr('0 = ingen', '0 = none')} value={state.cooldownMin} unit="min" min={0} max={15} step={1} onChange={v => actions.setConfig({ cooldownMin: v })} />
        </div>
      </section>
    );
  }

  window.ChopUI = Object.assign(window.ChopUI || {}, {
    useBase, BaseHomeCard, BaseSetupView, BaseProgramView, BaseSettingsSection
  });
})();
