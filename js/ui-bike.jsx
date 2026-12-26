/*
 * Experimentellt UI för Bluetooth FTMS smart cykel (t.ex. Tunturi Signature E50 m.fl.).
 * Kräver js/bike-ftms.js, js/bike-hr-controller.js, js/ui-shared.jsx och js/ui-hr.jsx före i index.html.
 */
(function () {
  const { useState, useEffect, useCallback } = React;
  const FTMS = window.BikeFTMS;
  const { tr } = window.ChopUI;

  function useBike() {
    const bike = FTMS.getBike();
    const [state, setState] = useState(() => bike.getState());
    useEffect(() => bike.subscribe(setState), [bike]);
    return state;
  }

  function useBikePrefs() {
    const [prefs, setPrefsState] = useState(() => FTMS.getPrefs());
    const [ack, setAckState] = useState(() => FTMS.isAckAccepted());

    const updatePrefs = useCallback((patch) => {
      const next = FTMS.setPrefs(undefined, patch);
      setPrefsState(next);
      return next;
    }, []);

    const acceptAck = useCallback((accepted) => {
      FTMS.setAckAccepted(undefined, !!accepted);
      setAckState(!!accepted);
      if (accepted) {
        setPrefsState(FTMS.setPrefs(undefined, { enabled: true }));
      } else {
        setPrefsState(FTMS.setPrefs(undefined, { enabled: false }));
      }
    }, []);

    return { prefs, ack, updatePrefs, acceptAck };
  }

  function reasonLabel(reason) {
    switch (reason) {
      case 'in_zone': return tr('Håller zon', 'In zone');
      case 'high_hr': return tr('Hög puls — sänkte', 'High HR — lowered');
      case 'fast_high_hr': return tr('Tydligt hög — sänkte snabbt', 'High HR — stepped down');
      case 'low_hr': return tr('Under zon — höjde', 'Below zone — raised');
      case 'confirming_high': return tr('Över zon (väntar…)', 'Above zone (confirming…)');
      case 'confirming_low': return tr('Under zon (väntar…)', 'Below zone (confirming…)');
      case 'warmup': return tr('Uppvärmning (låst)', 'Warm-up (locked)');
      case 'grace': return tr('Segmentstart (väntar)', 'Segment start (grace)');
      case 'recovery_no_increase': return tr('Vila (ökar ej)', 'Recovery (no increase)');
      case 'no_hr': return tr('Väntar på puls', 'Waiting for HR');
      case 'low_cadence': return tr('Låg kadens (ökar ej)', 'Low cadence (no increase)');
      case 'manual_cooldown': return tr('Manuell paus', 'Manual cooldown');
      case 'at_min': return tr('Vid minimigräns', 'At min cap');
      case 'at_max': return tr('Vid maxgräns', 'At max cap');
      case 'inactive': return tr('Pausad', 'Paused');
      case 'no_zone': return tr('Fri zon', 'Unjudged zone');
      default: return tr('Redo', 'Ready');
    }
  }

  function ToggleSwitch({ checked, onChange, label }) {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={onChange}
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
          checked
            ? 'bg-emerald-500/85 border-emerald-300/60'
            : 'bg-white/10 border-white/20'
        }`}
      >
        <span
          className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    );
  }

  function MiniNumberInput({ label, hint, unit, value, min, max, onChange }) {
    return (
      <label className="flex flex-col gap-1">
        <span className="text-[10.5px] font-semibold text-white/75 leading-tight">{label}</span>
        <div className="relative flex items-center">
          <input
            type="number"
            inputMode="numeric"
            min={min}
            max={max}
            value={value}
            onChange={(e) => {
              const v = parseInt(e.target.value, 10);
              if (!isNaN(v)) onChange(v);
            }}
            className={`glass-input w-full rounded-[10px] px-2.5 py-1.5 text-xs font-semibold tabular-nums text-white outline-none focus:border-sky-400/50 ${unit ? 'pr-9' : ''}`}
          />
          {unit && (
            <span className="pointer-events-none absolute right-2.5 text-[10px] font-mono text-white/40">{unit}</span>
          )}
        </div>
        {hint && <span className="text-[10px] text-white/45 leading-snug">{hint}</span>}
      </label>
    );
  }

  function BikeSettingsSection() {
    const bikeState = useBike();
    const bike = FTMS.getBike();
    const { prefs, ack, updatePrefs, acceptAck } = useBikePrefs();
    const [showAckPrompt, setShowAckPrompt] = useState(false);
    const [ackChecked, setAckChecked] = useState(false);
    const [showDiag, setShowDiag] = useState(false);
    const [copied, setCopied] = useState(false);

    const supported = FTMS.isSupported();
    const connected = bikeState.status === 'connected';
    const busy = bikeState.status === 'connecting';

    const isActive = !!(prefs.enabled && ack);

    const toggleEnabled = () => {
      if (isActive) {
        updatePrefs({ enabled: false });
        if (connected) bike.disconnect();
        return;
      }
      if (!ack) {
        setShowAckPrompt(true);
        return;
      }
      updatePrefs({ enabled: true });
    };

    const applyPreset = (presetId) => {
      const p = FTMS.PRESETS[presetId];
      if (!p) return;
      updatePrefs({
        preset: p.id,
        controlMode: p.controlMode,
        resistanceEncoding: p.resistanceEncoding,
        sendStartOnConnect: p.sendStartOnConnect,
        minResistance: p.minResistance,
        maxResistance: p.maxResistance,
        minWatts: p.minWatts,
        maxWatts: p.maxWatts,
        wattStep: p.wattStep
      });
    };

    const activePreset = FTMS.PRESETS[prefs.preset] || FTMS.PRESETS.tunturi_e50;
    const curLevel = bikeState.targetResistance != null
      ? bikeState.targetResistance
      : (bikeState.telemetry.resistance != null ? Math.round(bikeState.telemetry.resistance) : prefs.minResistance);
    const curWatts = bikeState.targetWatts != null
      ? bikeState.targetWatts
      : (bikeState.telemetry.powerW != null ? Math.round(bikeState.telemetry.powerW) : prefs.minWatts);

    const copyReport = async () => {
      const text = bike.formatDiagnosticReport();
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text);
        } else {
          const ta = document.createElement('textarea');
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
        }
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch (e) {}
    };

    return (
      <section className="glass-card p-5 sm:p-6 rounded-[22px] sm:rounded-[24px] flex flex-col gap-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-white/55">
                {tr('Smart cykel (Bluetooth FTMS)', 'Smart bike (Bluetooth FTMS)')}
              </span>
              <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-200">
                {tr('Experimentell', 'Experimental')}
              </span>
            </div>
            <p className="text-[11px] text-white/45 mt-1 leading-snug">
              {tr(
                'Valfri motståndsstyrning för Tunturi Signature E50 (overifierat förval) och andra standard-FTMS-cyklar (0x1826) under konditionsträning.',
                'Optional resistance control for Tunturi Signature E50 (unverified preset) and other standard FTMS bikes (0x1826) during cardio.'
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0 pt-0.5">
            <span className={`text-[10px] font-bold uppercase tracking-wider ${isActive ? 'text-emerald-300' : 'text-white/45'}`}>
              {isActive ? tr('På', 'On') : tr('Av', 'Off')}
            </span>
            <ToggleSwitch
              checked={isActive}
              onChange={toggleEnabled}
              label={tr('Aktivera smart cykel (Bluetooth FTMS)', 'Enable smart bike (Bluetooth FTMS)')}
            />
          </div>
        </div>

        {prefs.enabled && !ack && !showAckPrompt && (
          <div className="text-[11px] text-amber-200/90 bg-amber-500/10 border border-amber-400/25 rounded-[12px] px-3 py-2 leading-snug">
            {tr(
              'Sparade cykelinställningar har återställts. Slå på reglaget ovan för att bekräfta experimentellt läge på den här enheten.',
              'Saved bike settings were restored. Turn on the switch above to confirm experimental mode on this device.'
            )}
          </div>
        )}

        {showAckPrompt && !ack && (
          <div className="rounded-[16px] bg-amber-500/[0.08] border border-amber-400/30 p-3.5 space-y-3">
            <div className="text-[11px] font-bold text-amber-100">
              {tr('Viktig information · Experimentell styrning', 'Important notice · Experimental control')}
            </div>
            <ul className="text-[11px] text-white/75 space-y-1.5 list-disc pl-4 leading-snug">
              <li>{tr('Endast ett allmänt tränings- och bekvämlighetsverktyg (likt Zwift/Kinomap), inte en medicinsk produkt och ger inga medicinska råd.', 'General fitness and convenience tool only (like Zwift/Kinomap), not a medical device and provides no medical advice.')}</li>
              <li>{tr('Inofficiellt och ännu ej verifierat på Tunturi Signature E50. Ingen koppling till eller godkännande från Tunturi eller andra tillverkare.', 'Unofficial and not yet hardware-verified on Tunturi Signature E50. Not affiliated with or endorsed by Tunturi or other manufacturers.')}</li>
              <li>{tr('Du ansvarar alltid för att stanna eller ändra motstånd manuellt på cykeln om något känns fel. Sätt konservativa maxgränser innan du provar.', 'You remain responsible for stopping or adjusting resistance manually on the bike if anything feels off. Set conservative max caps before trying.')}</li>
              <li>{tr('Vid butikstest: fråga personalen innan du parkopplar och testa bara låga motståndsnivåer medan du trampar.', 'When testing in a store: ask staff before pairing and only test gentle low-level steps while pedaling.')}</li>
            </ul>
            <button
              type="button"
              role="checkbox"
              aria-checked={ackChecked}
              onClick={() => setAckChecked(v => !v)}
              className={`w-full flex items-start gap-2.5 p-2.5 rounded-[12px] border text-left transition-colors ${ackChecked ? 'bg-amber-500/15 border-amber-400/40' : 'bg-white/[0.03] border-white/10'}`}
            >
              <span className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 mt-0.5 text-[10px] ${ackChecked ? 'bg-amber-400 border-amber-400 text-black font-bold' : 'border-white/30 text-transparent'}`}>✓</span>
              <span className="text-[11px] text-white/85 leading-snug">
                {tr('Jag förstår att funktionen är experimentell och använder den på eget ansvar.', 'I understand this feature is experimental and use it at my own risk.')}
              </span>
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => { setShowAckPrompt(false); setAckChecked(false); }}
                className="flex-1 py-2 rounded-[12px] text-xs font-semibold bg-white/[0.05] text-white/65 hover:text-white"
              >
                {tr('Avbryt', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={!ackChecked}
                onClick={() => { acceptAck(true); setShowAckPrompt(false); setAckChecked(false); }}
                className="flex-[2] py-2 rounded-[12px] text-xs font-bold bg-amber-500/25 border border-amber-400/40 text-amber-100 disabled:opacity-40"
              >
                {tr('Aktivera experimentellt läge', 'Enable experimental mode')}
              </button>
            </div>
          </div>
        )}

        {prefs.enabled && ack && (
          <div className="space-y-3.5 pt-1 border-t border-white/[0.06]">
            {!supported && (
              <div className="text-[11px] text-amber-200/90 bg-amber-500/10 border border-amber-400/25 rounded-[12px] px-3 py-2">
                {tr('Bluetooth stöds inte i denna webbläsare. Använd Chrome/Edge på Android eller dator, eller PosturePacer Android-appen.', 'Bluetooth is not supported in this browser. Use Chrome/Edge on Android or desktop, or the PosturePacer Android app.')}
              </div>
            )}

            {/* Förval & styrläge */}
            <div className="grid grid-cols-1 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="text-[9.5px] uppercase tracking-wider text-white/45 font-bold">{tr('Cykelprofil', 'Bike profile')}</span>
                <select
                  value={prefs.preset}
                  onChange={(e) => applyPreset(e.target.value)}
                  className="glass-input w-full rounded-[12px] px-3 py-2 text-xs text-white outline-none bg-[#1B1F25]"
                >
                  {Object.keys(FTMS.PRESETS).map((k) => (
                    <option key={k} value={k}>
                      {tr(FTMS.PRESETS[k].labelSv, FTMS.PRESETS[k].labelEn)}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => updatePrefs({ controlMode: 'resistance' })}
                  className={`py-2 px-2.5 rounded-[12px] text-[11px] font-semibold border transition-colors ${
                    prefs.controlMode === 'resistance'
                      ? 'bg-sky-500/20 border-sky-400/40 text-sky-100'
                      : 'bg-white/[0.03] border-white/10 text-white/55'
                  }`}
                >
                  {tr('Motståndsnivå (0x04)', 'Resistance lvl (0x04)')}
                </button>
                <button
                  type="button"
                  onClick={() => updatePrefs({ controlMode: 'power' })}
                  className={`py-2 px-2.5 rounded-[12px] text-[11px] font-semibold border transition-colors ${
                    prefs.controlMode === 'power'
                      ? 'bg-sky-500/20 border-sky-400/40 text-sky-100'
                      : 'bg-white/[0.03] border-white/10 text-white/55'
                  }`}
                >
                  {tr('Effekt / ERG (0x05)', 'Power / ERG (0x05)')}
                </button>
              </div>
            </div>

            {/* Säkerhetsgränser */}
            <div className="rounded-[14px] bg-white/[0.03] border border-white/[0.07] p-3.5 space-y-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-white/55">
                  {tr('Säkerhetsgränser', 'Safety limits')}
                </div>
                <p className="text-[10.5px] text-white/45 mt-0.5 leading-snug">
                  {prefs.controlMode === 'power'
                    ? tr('Auto-styrningen håller sig alltid inom dessa Watt-gränser.', 'Auto-control will always stay within these Watt limits.')
                    : tr('Auto-styrningen går aldrig under lägsta eller över högsta motståndsnivå.', 'Auto-control will never go below min or above max resistance level.')}
                </p>
              </div>

              {prefs.controlMode === 'power' ? (
                <div className="grid grid-cols-3 gap-2">
                  <MiniNumberInput
                    label={tr('Lägsta', 'Min')}
                    unit="W"
                    value={prefs.minWatts}
                    min={0}
                    max={500}
                    onChange={(v) => updatePrefs({ minWatts: v })}
                  />
                  <MiniNumberInput
                    label={tr('Högsta (tak)', 'Max (cap)')}
                    unit="W"
                    value={prefs.maxWatts}
                    min={10}
                    max={600}
                    onChange={(v) => updatePrefs({ maxWatts: v })}
                  />
                  <MiniNumberInput
                    label={tr('Stegstorlek', 'Step size')}
                    unit="W"
                    value={prefs.wattStep}
                    min={1}
                    max={50}
                    onChange={(v) => updatePrefs({ wattStep: v })}
                  />
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  <MiniNumberInput
                    label={tr('Lägsta motståndsnivå', 'Min resistance level')}
                    unit={tr('nivå', 'lvl')}
                    value={prefs.minResistance}
                    min={0}
                    max={activePreset.deviceMaxResistance}
                    onChange={(v) => updatePrefs({ minResistance: v })}
                  />
                  <MiniNumberInput
                    label={tr('Högsta motståndsnivå (tak)', 'Max resistance level (cap)')}
                    unit={tr('nivå', 'lvl')}
                    value={prefs.maxResistance}
                    min={1}
                    max={100}
                    onChange={(v) => updatePrefs({ maxResistance: v })}
                  />
                </div>
              )}

              <div className="pt-2 border-t border-white/[0.06] space-y-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-white/55">
                  {tr('Reaktionstid för Auto HR', 'Auto HR reaction time')}
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <MiniNumberInput
                    label={tr('Vänta innan ökning', 'Wait before step up')}
                    hint={tr('Sekunder under målzon innan motståndet ökar 1 steg.', 'Seconds below target zone before increasing 1 step.')}
                    unit="s"
                    value={prefs.stepUpSec}
                    min={5}
                    max={120}
                    onChange={(v) => updatePrefs({ stepUpSec: v })}
                  />
                  <MiniNumberInput
                    label={tr('Vänta innan sänkning', 'Wait before step down')}
                    hint={tr('Sekunder över målzon innan motståndet sänks.', 'Seconds above target zone before lowering.')}
                    unit="s"
                    value={prefs.stepDownSec}
                    min={3}
                    max={60}
                    onChange={(v) => updatePrefs({ stepDownSec: v })}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-white/80">
                    {tr('Starta med Auto HR påslagen', 'Start cardio with Auto HR on')}
                  </div>
                  <div className="text-[10px] text-white/45 leading-snug">
                    {tr('Annars startar cykeln i manuellt läge tills du slår på Auto HR.', 'Otherwise starts in manual mode until you toggle Auto HR on.')}
                  </div>
                </div>
                <ToggleSwitch
                  checked={prefs.autoDefault}
                  onChange={() => updatePrefs({ autoDefault: !prefs.autoDefault })}
                  label={tr('Starta med Auto HR påslagen', 'Start cardio with Auto HR on')}
                />
              </div>
            </div>

            {/* Anslutning */}
            <div className="space-y-2">
              {connected ? (
                <div className="rounded-[14px] bg-emerald-500/10 border border-emerald-400/30 p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-emerald-200 truncate">
                      {bikeState.deviceName || tr('Smart cykel', 'Smart bike')}
                    </div>
                    <div className="text-[10px] text-white/60">
                      {bikeState.transport === 'android' ? 'Android BLE' : 'Web Bluetooth'} ·{' '}
                      {bikeState.hasFtms ? tr('FTMS 0x1826 hittad', 'FTMS 0x1826 detected') : tr('Ingen FTMS-tjänst (endast diagnostik)', 'No FTMS service (diagnostics only)')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => bike.disconnect()}
                    className="shrink-0 px-3 py-1.5 rounded-full text-[10px] font-bold bg-white/10 hover:bg-white/15 text-white/85"
                  >
                    {tr('Koppla från', 'Disconnect')}
                  </button>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    disabled={!supported || busy}
                    onClick={() => bike.connect({ scanAll: false })}
                    className="flex-1 py-2.5 px-3 rounded-[14px] text-xs font-bold bg-sky-500/20 border border-sky-400/35 text-sky-100 hover:bg-sky-500/30 disabled:opacity-40 transition-colors"
                  >
                    {busy ? tr('Söker…', 'Scanning…') : tr('Anslut FTMS-cykel', 'Connect FTMS bike')}
                  </button>
                  <button
                    type="button"
                    disabled={!supported || busy}
                    onClick={() => { setShowDiag(true); bike.connect({ scanAll: true }); }}
                    className="py-2.5 px-3 rounded-[14px] text-[11px] font-semibold bg-white/[0.05] border border-white/15 text-white/75 hover:text-white disabled:opacity-40 transition-colors"
                  >
                    {tr('Sök alla (butikstest)', 'Scan all (store test)')}
                  </button>
                </div>
              )}
              {bikeState.error && (
                <div className="text-[11px] text-rose-300 bg-rose-500/10 border border-rose-400/25 rounded-[10px] px-3 py-1.5">
                  {bikeState.error}
                </div>
              )}
            </div>

            {/* Butikstest & GATT-diagnostik */}
            <div className="rounded-[14px] bg-black/20 border border-white/[0.07] overflow-hidden">
              <button
                type="button"
                aria-expanded={showDiag}
                onClick={() => setShowDiag(v => !v)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between text-left text-[11px] font-semibold text-white/80 hover:bg-white/[0.03]"
              >
                <span>{tr('Butikstest & GATT-diagnostik', 'Store Test & GATT Diagnostics')}</span>
                <span className="text-[10px] text-white/45">{showDiag ? tr('Dölj ▲', 'Hide ▲') : tr('Visa ▼', 'Show ▼')}</span>
              </button>

              {showDiag && (
                <div className="p-3.5 pt-2 border-t border-white/[0.06] space-y-3 text-[11px]">
                  {/* Live telemetri */}
                  <div className="grid grid-cols-4 gap-1.5 text-center">
                    <div className="rounded-[10px] bg-white/[0.04] p-2">
                      <div className="text-[9px] text-white/40 uppercase">RPM</div>
                      <div className="text-sm font-bold tabular-nums text-white">{bikeState.telemetry.cadenceRpm != null ? Math.round(bikeState.telemetry.cadenceRpm) : '–'}</div>
                    </div>
                    <div className="rounded-[10px] bg-white/[0.04] p-2">
                      <div className="text-[9px] text-white/40 uppercase">W</div>
                      <div className="text-sm font-bold tabular-nums text-white">{bikeState.telemetry.powerW != null ? Math.round(bikeState.telemetry.powerW) : '–'}</div>
                    </div>
                    <div className="rounded-[10px] bg-white/[0.04] p-2">
                      <div className="text-[9px] text-white/40 uppercase">{tr('Nivå', 'Lvl')}</div>
                      <div className="text-sm font-bold tabular-nums text-white">{bikeState.telemetry.resistance != null ? bikeState.telemetry.resistance : '–'}</div>
                    </div>
                    <div className="rounded-[10px] bg-white/[0.04] p-2">
                      <div className="text-[9px] text-white/40 uppercase">km/h</div>
                      <div className="text-sm font-bold tabular-nums text-white">{bikeState.telemetry.speedKmh != null ? bikeState.telemetry.speedKmh.toFixed(1) : '–'}</div>
                    </div>
                  </div>

                  {/* Kapacitet & kodning */}
                  <div className="space-y-1 text-[10.5px] font-mono text-white/65 bg-slate-950/50 rounded-[10px] p-2.5">
                    <div>FTMS 0x1826: <span className={bikeState.hasFtms ? 'text-emerald-300' : 'text-amber-300'}>{bikeState.hasFtms ? 'YES' : 'NO'}</span> · Ctrl: <span className={bikeState.controlGranted ? 'text-emerald-300' : 'text-white/50'}>{bikeState.controlGranted ? 'GRANTED' : '—'}</span></div>
                    <div>2AD6 Res: {bikeState.resistanceRange ? `${bikeState.resistanceRange.min}..${bikeState.resistanceRange.max} (step ${bikeState.resistanceRange.increment}, raw ${bikeState.resistanceRange.rawMax})` : '—'}</div>
                    <div>2AD8 Pwr: {bikeState.powerRange ? `${bikeState.powerRange.min}..${bikeState.powerRange.max} W (step ${bikeState.powerRange.increment})` : '—'}</div>
                    <div>2ACC Feat: {bikeState.features ? `res=${bikeState.features.supportsTargetResistance ? 1 : 0} pwr=${bikeState.features.supportsTargetPower ? 1 : 0} cad=${bikeState.features.supportsCadence ? 1 : 0} hr=${bikeState.features.supportsHeartRate ? 1 : 0}` : '—'}</div>
                    {bikeState.lastResponse && (
                      <div>Last RX: 0x{bikeState.lastResponse.reqOpCode.toString(16)} → <span className={bikeState.lastResponse.ok ? 'text-emerald-300' : 'text-rose-300'}>{bikeState.lastResponse.resultName}</span></div>
                    )}
                  </div>

                  {/* Kodningsväljare för butikstest */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] text-white/55">{tr('0x04-kodning:', '0x04 encoding:')}</span>
                    <select
                      value={prefs.resistanceEncoding}
                      onChange={(e) => updatePrefs({ resistanceEncoding: e.target.value })}
                      className="glass-input rounded-[8px] px-2 py-1 text-[10.5px] font-mono text-white bg-[#1B1F25]"
                    >
                      <option value="auto">Auto ({FTMS.resolveResistanceEncoding('auto', bikeState.resistanceRange)})</option>
                      <option value="uint8_1x">UINT8 ×1 (raw 1..48)</option>
                      <option value="uint8_10x">UINT8 ×10 (spec 0.1)</option>
                      <option value="sint16_10x">SINT16 ×10 (LE)</option>
                    </select>
                  </div>

                  {/* Manuella testknappar */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={!connected || !bikeState.hasFtms}
                      onClick={() => bike.setTargetResistance(curLevel - 1)}
                      className="py-2 rounded-[10px] bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 font-bold text-white disabled:opacity-35"
                    >
                      {tr('Nivå −1', 'Lvl −1')} ({Math.max(prefs.minResistance, curLevel - 1)})
                    </button>
                    <button
                      type="button"
                      disabled={!connected || !bikeState.hasFtms}
                      onClick={() => bike.setTargetResistance(curLevel + 1)}
                      className="py-2 rounded-[10px] bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 font-bold text-white disabled:opacity-35"
                    >
                      {tr('Nivå +1', 'Lvl +1')} ({Math.min(prefs.maxResistance, curLevel + 1)})
                    </button>
                    <button
                      type="button"
                      disabled={!connected || !bikeState.hasFtms}
                      onClick={() => bike.setTargetWatts(curWatts - prefs.wattStep)}
                      className="py-2 rounded-[10px] bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 font-bold text-white disabled:opacity-35"
                    >
                      −{prefs.wattStep} W ({Math.max(prefs.minWatts, curWatts - prefs.wattStep)})
                    </button>
                    <button
                      type="button"
                      disabled={!connected || !bikeState.hasFtms}
                      onClick={() => bike.setTargetWatts(curWatts + prefs.wattStep)}
                      className="py-2 rounded-[10px] bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 font-bold text-white disabled:opacity-35"
                    >
                      +{prefs.wattStep} W ({Math.min(prefs.maxWatts, curWatts + prefs.wattStep)})
                    </button>
                    <button
                      type="button"
                      disabled={!connected || !bikeState.hasFtms}
                      onClick={() => bike.requestControl()}
                      className="py-1.5 rounded-[10px] bg-sky-500/15 border border-sky-400/25 text-[10.5px] font-semibold text-sky-200 disabled:opacity-35"
                    >
                      Request Control (0x00)
                    </button>
                    <button
                      type="button"
                      disabled={!connected || !bikeState.hasFtms}
                      onClick={() => bike.startResume()}
                      className="py-1.5 rounded-[10px] bg-sky-500/15 border border-sky-400/25 text-[10.5px] font-semibold text-sky-200 disabled:opacity-35"
                    >
                      Start/Resume (0x07)
                    </button>
                  </div>

                  {/* Upptäckta tjänster */}
                  {bikeState.services.length > 0 && (
                    <div className="text-[10px] font-mono text-white/55 max-h-24 overflow-y-auto bg-slate-950/50 rounded-[10px] p-2 space-y-0.5">
                      {bikeState.services.map((svc, idx) => (
                        <div key={idx} className="truncate">
                          {FTMS.shortUuid(svc.uuid)}
                          {svc.characteristics && svc.characteristics.length > 0 ? ` [${svc.characteristics.map(FTMS.shortUuid).join(', ')}]` : ''}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Logg + kopiera */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-white/45">
                        {tr(`Logg (${bikeState.diagLog.length})`, `Log (${bikeState.diagLog.length})`)}
                      </span>
                      <div className="flex gap-1.5">
                        <button type="button" onClick={() => bike.clearLog()} className="text-[10px] text-white/45 hover:text-white px-2 py-0.5">
                          {tr('Rensa', 'Clear')}
                        </button>
                        <button
                          type="button"
                          onClick={copyReport}
                          className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-200"
                        >
                          {copied ? tr('Kopierad ✓', 'Copied ✓') : tr('Kopiera rapport', 'Copy report')}
                        </button>
                      </div>
                    </div>
                    <div className="text-[9.5px] font-mono text-white/60 max-h-32 overflow-y-auto bg-slate-950/60 rounded-[10px] p-2 space-y-0.5">
                      {bikeState.diagLog.length === 0 ? (
                        <div className="text-white/30">{tr('Inga händelser ännu.', 'No events yet.')}</div>
                      ) : (
                        bikeState.diagLog.slice(-20).map((entry, idx) => (
                          <div key={idx} className="leading-snug break-all">
                            <span className="text-white/30">{entry.ts}</span>{' '}
                            <span className="text-sky-300">[{entry.tag}]</span> {entry.message}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    );
  }

  function BikeCardioBar({ bikeState, prefs, autoOn, onToggleAuto, onStepDown, onStepUp, statusReason, activity }) {
    const bike = FTMS.getBike();
    const connected = bikeState.status === 'connected';
    const busy = bikeState.status === 'connecting';

    if (!connected && activity !== 'cycling') return null;

    if (!connected) {
      return (
        <div className="mb-3 flex items-center justify-between gap-2 rounded-[14px] px-3 py-2 bg-white/[0.03] border border-white/[0.08]">
          <span className="text-[11px] text-white/60 truncate">
            {tr('Smart cykel (FTMS · experimentell)', 'Smart bike (FTMS · experimental)')}
          </span>
          <button
            type="button"
            disabled={busy || !FTMS.isSupported()}
            onClick={() => bike.connect({ scanAll: false })}
            className="shrink-0 text-[10px] font-bold px-2.5 py-1 rounded-full bg-sky-500/20 border border-sky-400/35 text-sky-100 disabled:opacity-40"
          >
            {busy ? tr('Söker…', 'Scanning…') : tr('Anslut', 'Connect')}
          </button>
        </div>
      );
    }

    const isPower = prefs.controlMode === 'power';
    const curVal = isPower
      ? (bikeState.targetWatts != null ? bikeState.targetWatts : (bikeState.telemetry.powerW != null ? Math.round(bikeState.telemetry.powerW) : prefs.minWatts))
      : (bikeState.targetResistance != null ? bikeState.targetResistance : (bikeState.telemetry.resistance != null ? Math.round(bikeState.telemetry.resistance) : prefs.minResistance));

    return (
      <div className="mb-3 rounded-[16px] p-2.5 bg-sky-500/[0.08] border border-sky-400/25 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 text-[11px]">
            <span className="font-bold text-sky-100 truncate">
              {isPower ? `${curVal} W` : `${tr('Nivå', 'Lvl')} ${curVal}`}
            </span>
            {bikeState.telemetry.cadenceRpm != null && (
              <span className="text-white/55 font-mono tabular-nums">{Math.round(bikeState.telemetry.cadenceRpm)} rpm</span>
            )}
            {!isPower && bikeState.telemetry.powerW != null && (
              <span className="text-white/55 font-mono tabular-nums">{Math.round(bikeState.telemetry.powerW)} W</span>
            )}
          </div>
          <button
            type="button"
            aria-pressed={autoOn}
            onClick={onToggleAuto}
            className={`shrink-0 text-[10px] font-bold px-2.5 py-1 rounded-full border transition-colors ${
              autoOn
                ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                : 'bg-white/[0.05] border-white/15 text-white/60'
            }`}
          >
            {autoOn ? tr('Auto HR: PÅ', 'Auto HR: ON') : tr('Manuell', 'Manual')}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onStepDown}
            disabled={!bikeState.hasFtms}
            className="flex-1 py-1.5 rounded-[10px] bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 text-xs font-bold text-white disabled:opacity-40"
          >
            − {isPower ? `${prefs.wattStep}W` : '1'}
          </button>
          <div className="flex-[1.6] text-center text-[10px] text-white/65 truncate px-1">
            {autoOn ? reasonLabel(statusReason) : tr('Manuell kontroll', 'Manual control')}
          </div>
          <button
            type="button"
            onClick={onStepUp}
            disabled={!bikeState.hasFtms}
            className="flex-1 py-1.5 rounded-[10px] bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 text-xs font-bold text-white disabled:opacity-40"
          >
            + {isPower ? `${prefs.wattStep}W` : '1'}
          </button>
        </div>
      </div>
    );
  }

  window.ChopUI = Object.assign(window.ChopUI || {}, {
    useBike,
    BikeSettingsSection,
    BikeCardioBar
  });
})();
