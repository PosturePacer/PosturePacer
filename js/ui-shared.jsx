/*
 * Delade UI-primitiver, konstanter, modaler och backup för PosturePacer.
 * Laddas först av UI-filerna (type="text/babel") och exporterar till window.ChopUI.
 */
(function () {
  const { useState, useEffect, useRef, useMemo, useCallback } = React;
  const CHOP = window.CHOP;
  const E = window.ChopEngine;
  const I18N = window.I18N;
  const tr = (sv, en) => (I18N ? I18N.t(sv, en) : sv);

  function useLang() {
    const [lang, setLangState] = useState(() => (I18N ? I18N.getLang() : 'sv'));
    useEffect(() => {
      const onChange = (ev) => setLangState((ev && ev.detail) || (I18N ? I18N.getLang() : 'sv'));
      window.addEventListener('pots-lang-changed', onChange);
      return () => window.removeEventListener('pots-lang-changed', onChange);
    }, []);
    const setLang = useCallback((next) => {
      if (I18N) I18N.setLang(next);
      setLangState(next === 'en' ? 'en' : 'sv');
    }, []);
    return [lang, setLang];
  }

  function LangToggle({ compact = false, className = '' }) {
    const [lang, setLang] = useLang();
    const langs = (I18N && I18N.PUBLIC_LANGS) || [];
    if (langs.length <= 1) return null;
    return (
      <div
        role="group"
        aria-label={tr('Språk', 'Language')}
        className={`inline-flex items-center p-0.5 rounded-[12px] bg-white/[0.06] border border-white/10 ${className}`}
      >
        {langs.map((item) => (
          <button
            key={item.code}
            type="button"
            aria-pressed={lang === item.code}
            onClick={() => setLang(item.code)}
            className={`${compact ? 'px-2.5 py-1 text-[10px]' : 'px-3.5 py-1.5 text-[11px]'} rounded-[9px] font-bold transition-all ${
              lang === item.code
                ? 'bg-sky-500/30 text-white border border-sky-400/40 shadow-sm'
                : 'text-white/50 hover:text-white/85 border border-transparent'
            }`}
          >
            {compact ? item.short : item.label}
          </button>
        ))}
      </div>
    );
  }

  const THEME_KEY = 'pots_theme_v1';
  const THEMES = [
    {
      id: 'nordic',
      metaColor: '#111214',
      titleSv: 'Varm Skandinavisk',
      titleEn: 'Warm Nordic',
      badgeSv: 'Rekommenderad',
      badgeEn: 'Recommended',
      descSv: 'Lugn mörk kol, varm benvit text och mjuka accenter i salvia, sand och fjordblå.',
      descEn: 'Calm warm charcoal, soft ivory ink, and natural sage, sand, and fjord accents.',
      swatch: {
        bg: '#131416',
        card: '#1D1E21',
        border: 'rgba(255,248,238,0.10)',
        title: '#F4F1EA',
        sub: '#9A958C',
        btn: '#88BC9E',
        btnInk: '#0F1B14',
        dots: ['#7EB7CE', '#E2AE72', '#88BC9E']
      }
    },
    {
      id: 'daylight',
      metaColor: '#F6F3EC',
      titleSv: 'Ljust & Luftigt',
      titleEn: 'Daylight Wellness',
      badgeSv: 'Ljust läge',
      badgeEn: 'Light mode',
      descSv: 'Varm linnebakgrund, vita kort och pigga kontraster i havsblå, salvia och bärnsten.',
      descEn: 'Warm linen canvas, crisp white cards, and uplifting ocean blue, sage, and amber.',
      swatch: {
        bg: '#EFEBE2',
        card: '#FFFFFF',
        border: 'rgba(34,30,24,0.10)',
        title: '#1F1D19',
        sub: '#6B665D',
        btn: '#2E7D5C',
        btnInk: '#FFFFFF',
        dots: ['#216E8C', '#C5782C', '#2E7D5C']
      }
    },
    {
      id: 'midnight',
      metaColor: '#0D1219',
      titleSv: 'Mjuk Midnatt',
      titleEn: 'Soft Midnight',
      badgeSv: 'Klassisk mörk',
      badgeEn: 'Classic dark',
      descSv: 'Neutral mörk skiffer utan neonramar — lugn, modern och nära den klassiska känslan.',
      descEn: 'Neutral dark slate without neon outlines — calm, modern, and close to the classic feel.',
      swatch: {
        bg: '#0E151F',
        card: '#192332',
        border: 'rgba(226,236,250,0.12)',
        title: '#EEF3F8',
        sub: '#90A0B5',
        btn: '#5BBBA7',
        btnInk: '#081A16',
        dots: ['#62B4E0', '#7EA5E8', '#5BBBA7']
      }
    }
  ];

  function normalizeTheme(id) {
    return id === 'daylight' || id === 'midnight' ? id : 'nordic';
  }

  function getTheme() {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved) return normalizeTheme(saved);
    } catch (e) {}
    try {
      const attr = document.documentElement.getAttribute('data-theme');
      if (attr) return normalizeTheme(attr);
    } catch (e) {}
    return 'nordic';
  }

  function applyThemeToDom(id) {
    const clean = normalizeTheme(id);
    try {
      document.documentElement.setAttribute('data-theme', clean);
      const def = THEMES.find(t => t.id === clean) || THEMES[0];
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', def.metaColor);
      if (window.AndroidStorage && typeof window.AndroidStorage.setTheme === 'function') {
        window.AndroidStorage.setTheme(clean);
      }
    } catch (e) {}
    return clean;
  }

  function setTheme(id) {
    const clean = applyThemeToDom(id);
    try { localStorage.setItem(THEME_KEY, clean); } catch (e) {}
    try {
      if (window.POTSBackup && typeof window.POTSBackup.syncToNative === 'function') {
        window.POTSBackup.syncToNative();
      }
    } catch (e) {}
    try {
      window.dispatchEvent(new CustomEvent('pots-theme-changed', { detail: clean }));
    } catch (e) {}
    return clean;
  }

  function useTheme() {
    const [theme, setThemeState] = useState(() => applyThemeToDom(getTheme()));
    useEffect(() => {
      const onChange = (ev) => setThemeState(normalizeTheme((ev && ev.detail) || getTheme()));
      window.addEventListener('pots-theme-changed', onChange);
      return () => window.removeEventListener('pots-theme-changed', onChange);
    }, []);
    const update = useCallback((next) => {
      setThemeState(setTheme(next));
    }, []);
    return [theme, update];
  }

  function ThemePicker({ compact = false, value = null, onChange = null }) {
    const [activeTheme, setActiveTheme] = useTheme();
    const current = value ? normalizeTheme(value) : activeTheme;
    const pick = (id) => {
      setActiveTheme(id);
      if (onChange) onChange(id);
    };

    return (
      <div
        role="radiogroup"
        aria-label={tr('Välj färgtema', 'Choose color theme')}
        className={compact ? 'space-y-2' : 'space-y-3'}
      >
        {THEMES.map(item => {
          const active = current === item.id;
          const sw = item.swatch;
          return (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => pick(item.id)}
              className={`pt-theme-option w-full text-left rounded-[22px] ${compact ? 'p-3' : 'p-3.5 sm:p-4'} flex items-center gap-3.5 transition-all active:scale-[0.99] focus-visible:ring-2 focus-visible:ring-[var(--pt-fjord)] ${
                active ? 'pt-theme-option-active' : 'nordic-card hover:opacity-95'
              }`}
            >
              {/* Isolerad mini-förhandsvisning som alltid visar temats riktiga färger */}
              <div
                data-theme-preview="true"
                aria-hidden="true"
                className="pt-swatch shrink-0 rounded-[14px] p-1.5 flex flex-col justify-between overflow-hidden"
                style={{
                  width: compact ? 64 : 74,
                  height: compact ? 52 : 60,
                  backgroundColor: sw.bg,
                  border: `1px solid ${sw.border}`
                }}
              >
                <div
                  className="rounded-[9px] p-1.5 flex flex-col gap-1"
                  style={{ backgroundColor: sw.card, border: `1px solid ${sw.border}` }}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="block h-1.5 w-7 rounded-full" style={{ backgroundColor: sw.title, opacity: 0.9 }} />
                    <span className="flex items-center gap-0.5">
                      {sw.dots.map((hex, i) => (
                        <span key={i} className="block w-1.5 h-1.5 rounded-full" style={{ backgroundColor: hex }} />
                      ))}
                    </span>
                  </div>
                  <span className="block h-1 w-9 rounded-full" style={{ backgroundColor: sw.sub, opacity: 0.55 }} />
                </div>
                <div
                  className="h-2.5 rounded-full w-full"
                  style={{ backgroundColor: sw.btn }}
                />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[13.5px] font-bold pt-ink leading-tight">
                    {tr(item.titleSv, item.titleEn)}
                  </span>
                  <span className={`text-[9.5px] font-semibold px-2 py-0.5 rounded-full ${active ? 'pt-badge-selected' : 'pt-badge-muted'}`}>
                    {active ? tr('Aktivt', 'Active') : tr(item.badgeSv, item.badgeEn)}
                  </span>
                </div>
                <p className="text-[11px] pt-ink-2 mt-1 leading-snug">
                  {tr(item.descSv, item.descEn)}
                </p>
              </div>

              <span
                aria-hidden="true"
                className={`w-5 h-5 rounded-full shrink-0 flex items-center justify-center text-[10px] font-bold transition-all ${
                  active ? 'pt-radio-on' : 'pt-radio-off'
                }`}
              >
                {active ? '✓' : ''}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  // Hela klassnamn (inte sammansatta) så att Tailwind hittar dem.
  const COLORS = {
    sky:     { soft: 'pt-zone-fjord-soft',    border: 'pt-zone-fjord-border',    text: 'pt-text-fjord',    solid: 'pt-dot-fjord',    stage: 'pt-stage-fjord' },
    emerald: { soft: 'pt-zone-sage-soft',     border: 'pt-zone-sage-border',     text: 'pt-text-sage',     solid: 'pt-dot-sage',     stage: 'pt-stage-sage' },
    slate:   { soft: 'pt-surface-soft',       border: 'border-white/10',         text: 'pt-ink-2',         solid: 'pt-dot-muted',    stage: 'pt-stage-muted' },
    amber:   { soft: 'pt-zone-sand-soft',     border: 'pt-zone-sand-border',     text: 'pt-text-sand',     solid: 'pt-dot-sand',     stage: 'pt-stage-sand' },
    rose:    { soft: 'pt-zone-coral-soft',    border: 'pt-zone-coral-border',    text: 'pt-text-coral',    solid: 'pt-dot-coral',    stage: 'pt-stage-coral' },
    indigo:  { soft: 'pt-zone-lavender-soft', border: 'pt-zone-lavender-border', text: 'pt-text-lavender', solid: 'pt-dot-lavender', stage: 'pt-stage-lavender' },
    teal:    { soft: 'pt-zone-sage-soft',     border: 'pt-zone-sage-border',     text: 'pt-text-sage',     solid: 'pt-dot-sage',     stage: 'pt-stage-sage' },
    violet:  { soft: 'pt-zone-lavender-soft', border: 'pt-zone-lavender-border', text: 'pt-text-lavender', solid: 'pt-dot-lavender', stage: 'pt-stage-lavender' }
  };

  const fmt = (sec) => {
    sec = Math.max(0, Math.round(sec));
    const m = Math.floor(sec / 60), s = sec % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const posLabel = (d) => tr(
    `Månad ${d.month} · Vecka ${d.week} · ${d.dayName}`,
    `Month ${d.month} · Week ${d.week} · ${I18N ? I18N.txDayName(d.dayName) : d.dayName}`
  );

  const BackIcon = () => (
    <svg aria-hidden="true" className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
  );

  // ---------- MODAL FOCUS TRAP & ESCAPE ----------
  const DIALOG_FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

  function useDialogA11y(open, onClose, containerRef, initialFocusRef) {
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;

    useEffect(() => {
      if (!open) return;
      const prevFocused = document.activeElement;
      const focusTarget = (initialFocusRef && initialFocusRef.current) || null;
      const container = (containerRef && containerRef.current) || null;
      const getFocusable = () => {
        const el = containerRef && containerRef.current;
        if (!el) return [];
        return Array.from(el.querySelectorAll(DIALOG_FOCUSABLE)).filter(node => (
          node.offsetParent !== null || node.getClientRects().length > 0
        ));
      };
      if (focusTarget && typeof focusTarget.focus === 'function') {
        focusTarget.focus();
      } else if (container) {
        const list = getFocusable();
        if (list.length) list[0].focus();
        else if (typeof container.focus === 'function') container.focus();
      }

      const onKey = (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          if (onCloseRef.current) onCloseRef.current();
          return;
        }
        if (e.key !== 'Tab') return;
        const list = getFocusable();
        if (!list.length) {
          e.preventDefault();
          if (containerRef && containerRef.current) containerRef.current.focus();
          return;
        }
        const first = list[0];
        const last = list[list.length - 1];
        const activeEl = document.activeElement;
        const inside = containerRef && containerRef.current && containerRef.current.contains(activeEl);
        if (e.shiftKey) {
          if (!inside || activeEl === first) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (!inside || activeEl === last) {
            e.preventDefault();
            first.focus();
          }
        }
      };
      window.addEventListener('keydown', onKey, true);
      return () => {
        window.removeEventListener('keydown', onKey, true);
        if (prevFocused && prevFocused.isConnected && typeof prevFocused.focus === 'function') {
          try { prevFocused.focus(); } catch (err) {}
        }
      };
    }, [open, containerRef, initialFocusRef]);
  }

  // ---------- INTERN BEKRÄFTELSEDIALOG ----------
  const CONFIRM_TONES = {
    danger: 'pt-btn-coral',
    warning: 'pt-btn-sand',
    info: 'pt-btn-fjord',
    primary: 'pt-btn-fjord'
  };

  let confirmEnqueue = null;

  function askConfirm(opts) {
    const cfg = typeof opts === 'string' ? { title: opts } : (opts || {});
    if (!confirmEnqueue) return Promise.resolve(false);
    return new Promise((resolve) => {
      confirmEnqueue({
        title: cfg.title || tr('Bekräfta', 'Confirm'),
        message: cfg.message || '',
        confirmLabel: cfg.confirmLabel || 'OK',
        cancelLabel: cfg.cancelLabel || tr('Avbryt', 'Cancel'),
        tone: cfg.tone || 'primary',
        resolve
      });
    });
  }

  function ConfirmHost() {
    const [queue, setQueue] = useState([]);
    const dialogRef = useRef(null);
    const cancelBtnRef = useRef(null);
    const active = queue[0] || null;
    const activeRef = useRef(null);
    activeRef.current = active;

    useEffect(() => {
      confirmEnqueue = (item) => setQueue(q => [...q, item]);
      return () => { confirmEnqueue = null; };
    }, []);

    const closeWith = useCallback((result) => {
      const cur = activeRef.current;
      if (!cur) return;
      activeRef.current = null;
      setQueue(q => q.slice(1));
      cur.resolve(result);
    }, []);

    useDialogA11y(!!active, () => closeWith(false), dialogRef, cancelBtnRef);

    if (!active) return null;
    const confirmCls = CONFIRM_TONES[active.tone] || CONFIRM_TONES.primary;

    return (
      <div
        className="pt-modal-scrim fixed inset-0 z-[100] flex items-center justify-center p-5 backdrop-blur-sm"
        onClick={() => closeWith(false)}
      >
        <div
          ref={dialogRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby="pots-confirm-title"
          aria-describedby={active.message ? 'pots-confirm-msg' : undefined}
          onClick={(e) => e.stopPropagation()}
          className="nordic-hero w-full max-w-sm rounded-[24px] shadow-2xl p-6 text-left outline-none"
        >
          <h2 id="pots-confirm-title" className="text-base font-bold pt-ink leading-snug">
            {active.title}
          </h2>
          {active.message && (
            <p id="pots-confirm-msg" className="mt-2 text-sm pt-ink-2 leading-relaxed">
              {active.message}
            </p>
          )}
          <div className="mt-6 flex gap-2.5">
            <button
              ref={cancelBtnRef}
              type="button"
              onClick={() => closeWith(false)}
              className="pt-btn-soft flex-1 py-3.5 px-4 rounded-[15px] text-[12px] font-semibold transition-all active:scale-[0.98]"
            >
              {active.cancelLabel}
            </button>
            <button
              type="button"
              onClick={() => closeWith(true)}
              className={`flex-1 py-3.5 px-4 rounded-[15px] text-[12px] font-bold transition-all active:scale-[0.98] ${confirmCls}`}
            >
              {active.confirmLabel}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ---------- SNABBINSTÄLLNINGAR I PASS ----------
  const CARDIO_TIMING_BOUNDS = {
    warmupMin: { min: 3, max: 20, step: 1, def: 10 },
    cooldownMin: { min: 3, max: 20, step: 1, def: 10 }
  };

  function GearButton({ onClick, label, className = '' }) {
    const aria = label || tr('Inställningar', 'Settings');
    return (
      <button
        type="button"
        aria-label={aria}
        onClick={onClick}
        className={`p-2 rounded-full bg-white/5 hover:bg-white/15 border border-white/10 text-white/60 hover:text-white transition-colors active:scale-95 shrink-0 ${className}`}
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6V4m0 2a2 2 0 110 4m0-4a2 2 0 110-4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
        </svg>
      </button>
    );
  }

  function StepperRow({ label, hint, value, unit, min, max, step = 1, onChange }) {
    const dec = () => onChange(Math.max(min, value - step));
    const inc = () => onChange(Math.min(max, value + step));
    return (
      <div className="flex items-center justify-between gap-3 py-1">
        <div className="min-w-0">
          <div className="text-xs font-bold text-white/90">{label}</div>
          {hint && <div className="text-[10px] text-white/55 leading-snug">{hint}</div>}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            aria-label={tr(`Minska ${label}`, `Decrease ${label}`)}
            disabled={value <= min}
            onClick={dec}
            className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-white font-bold flex items-center justify-center disabled:opacity-25 active:scale-95 transition-all"
          >−</button>
          <span className="w-14 text-center text-xs font-mono font-bold text-white tabular-nums">{value} {unit}</span>
          <button
            type="button"
            aria-label={tr(`Öka ${label}`, `Increase ${label}`)}
            disabled={value >= max}
            onClick={inc}
            className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-white font-bold flex items-center justify-center disabled:opacity-25 active:scale-95 transition-all"
          >+</button>
        </div>
      </div>
    );
  }

  function QuickSettingsModal({ open, title, onClose, onReset, children }) {
    const dialogRef = useRef(null);
    useDialogA11y(open, onClose, dialogRef);

    if (!open) return null;
    return (
      <div
        className="pt-modal-scrim fixed inset-0 z-[90] flex items-center justify-center p-4 backdrop-blur-sm"
        onClick={onClose}
      >
        <div
          ref={dialogRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label={title}
          onClick={(e) => e.stopPropagation()}
          className="nordic-hero w-full max-w-sm max-h-[85vh] rounded-[24px] shadow-2xl flex flex-col overflow-hidden text-left outline-none"
        >
          <div className="flex items-center justify-between gap-2 px-5 pt-5 pb-3 border-b border-white/10 shrink-0">
            <h2 className="text-sm font-bold uppercase tracking-wider text-white/90">{title}</h2>
            <div className="flex items-center gap-2">
              {onReset && (
                <button type="button" onClick={onReset} className="text-[10px] font-bold uppercase tracking-wider text-white/65 hover:text-white transition-colors">
                  {tr('Återställ', 'Reset')}
                </button>
              )}
              <button
                type="button"
                aria-label={tr('Stäng', 'Close')}
                onClick={onClose}
                className="w-7 h-7 rounded-full bg-white/5 hover:bg-white/15 text-white/65 hover:text-white flex items-center justify-center text-xs transition-colors"
              >✕</button>
            </div>
          </div>
          <div className="p-5 overflow-y-auto scrollbar-hide space-y-4">
            {children}
          </div>
          <div className="px-5 pb-5 pt-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="w-full py-3 rounded-[14px] bg-blue-500 text-white text-[11px] font-black uppercase tracking-widest shadow-lg shadow-blue-500/20 active:scale-[0.98] transition-all"
            >{tr('Klar', 'Done')}</button>
          </div>
        </div>
      </div>
    );
  }

  function formatShortDate(iso) {
    if (!iso) return '';
    const DB = window.DayBoundary;
    let d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    if (DB) d = DB.shift(d);
    const now = DB ? DB.now() : new Date();
    if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()) return tr('Idag', 'Today');
    return d.toLocaleDateString(I18N ? I18N.locale() : 'sv-SE', { day: 'numeric', month: 'short' });
  }

  function LoadLogModal({ open, exercise, record, onSave, onClose }) {
    const POTS = window.POTS;
    const mode = POTS.loadModeFor(exercise);
    const latest = record && record.latest ? record.latest : null;
    const history = record && Array.isArray(record.history) ? record.history : [];
    const sideUnit = (exercise && exercise.loadSideUnit) || 'hantel';
    const isAnkle = sideUnit === 'ben';

    const defaultTab = () => {
      if (mode === 'weight') return 'weight';
      if (mode === 'band') return 'band';
      if (latest && (latest.kind === 'weight' || latest.kind === 'band')) return latest.kind;
      const eq = exercise && exercise.equipment && exercise.equipment.name ? exercise.equipment.name : '';
      return /band/i.test(eq) ? 'band' : 'weight';
    };

    const [tab, setTab] = useState(defaultTab);
    const [kgStr, setKgStr] = useState(() => (latest && latest.kind === 'weight' ? String(latest.kg).replace('.', ',') : isAnkle ? '1' : '3'));
    const [perSide, setPerSide] = useState(() => (latest && latest.kind === 'weight' ? !!latest.perSide : exercise?.loadPerSide !== false));
    const [band, setBand] = useState(() => (latest && latest.kind === 'band' ? latest.band : 'gron'));
    const [note, setNote] = useState(() => (latest && latest.note ? latest.note : ''));

    useEffect(() => {
      if (!open || !exercise) return;
      const m = POTS.loadModeFor(exercise);
      const l = record && record.latest ? record.latest : null;
      const su = exercise.loadSideUnit || 'hantel';
      const nextTab = m === 'weight' ? 'weight' : m === 'band' ? 'band' : (l ? l.kind : (/band/i.test(exercise.equipment?.name || '') ? 'band' : 'weight'));
      setTab(nextTab);
      setKgStr(l && l.kind === 'weight' ? String(l.kg).replace('.', ',') : su === 'ben' ? '1' : '3');
      setPerSide(l && l.kind === 'weight' ? !!l.perSide : exercise.loadPerSide !== false);
      setBand(l && l.kind === 'band' ? l.band : 'gron');
      setNote(l && l.note ? l.note : '');
    }, [open, exercise && exercise.id]);

    const dialogRef = useRef(null);
    useDialogA11y(open, onClose, dialogRef);

    if (!open || !exercise || !mode) return null;

    const parsedKg = (() => {
      const n = parseFloat(String(kgStr).replace(',', '.'));
      return Number.isFinite(n) && n > 0 ? Math.round(n * 10) / 10 : null;
    })();

    const bumpKg = (delta) => {
      const base = parsedKg != null ? parsedKg : 0;
      const next = Math.min(200, Math.max(0.5, Math.round((base + delta) * 10) / 10));
      setKgStr(String(next).replace('.', ','));
    };

    const submit = () => {
      if (tab === 'weight') {
        if (parsedKg == null) return;
        onSave({ kind: 'weight', kg: parsedKg, perSide, sideUnit, note });
      } else {
        if (!band) return;
        onSave({ kind: 'band', band, note });
      }
      onClose();
    };

    const repeatLatest = () => {
      if (!latest) return;
      onSave({ ...latest });
      onClose();
    };

    const canSave = tab === 'weight' ? parsedKg != null : !!band;
    const txEx = I18N ? I18N.txExercise(exercise) : exercise;
    const cleanTitle = (txEx.name || '').replace(/\s*–\s*(vänster|höger|left|right)$/i, '');
    const latestIsToday = latest && (formatShortDate(latest.date) === 'Idag' || formatShortDate(latest.date) === 'Today');
    const sideUnitLabel = isAnkle ? tr('ben', 'leg') : tr('hantel', 'dumbbell');

    return (
      <div className="pt-modal-scrim fixed inset-0 z-[95] flex items-center justify-center p-4 backdrop-blur-sm" onClick={onClose}>
        <div
          ref={dialogRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label={tr(`Logga motstånd för ${cleanTitle}`, `Log resistance for ${cleanTitle}`)}
          onClick={(e) => e.stopPropagation()}
          className="nordic-hero w-full max-w-sm max-h-[88vh] rounded-[24px] shadow-2xl flex flex-col overflow-hidden text-left outline-none"
        >
          <div className="flex items-center justify-between gap-2 px-5 pt-5 pb-3 border-b border-white/10 shrink-0">
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-widest text-cyan-300/75">{tr('Logga vikt / motstånd', 'Log weight / resistance')}</div>
              <h2 className="text-sm font-bold text-white truncate">{cleanTitle}</h2>
            </div>
            <button type="button" aria-label={tr('Stäng', 'Close')} onClick={onClose} className="w-7 h-7 rounded-full bg-white/5 hover:bg-white/15 text-white/65 hover:text-white flex items-center justify-center text-xs transition-colors shrink-0">✕</button>
          </div>

          <div className="p-5 overflow-y-auto scrollbar-hide space-y-4">
            {latest && (
              <div className="rounded-[16px] bg-white/5 border border-white/10 p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-white/55">{tr('Senast', 'Last')} ({formatShortDate(latest.date)})</div>
                  <div className="text-sm font-bold text-white truncate">{POTS.formatLoad(latest, { includeNote: true })}</div>
                </div>
                {!latestIsToday && (
                  <button
                    type="button"
                    onClick={repeatLatest}
                    className="px-3 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-200 text-[10px] font-black uppercase tracking-wider shrink-0 active:scale-95 transition-all"
                  >{tr('Samma idag', 'Same today')}</button>
                )}
              </div>
            )}

            {mode === 'both' && (
              <div role="group" aria-label={tr('Typ av motstånd', 'Resistance type')} className="grid grid-cols-2 gap-1.5 p-1 rounded-[14px] bg-white/5 border border-white/10">
                <button type="button" aria-pressed={tab === 'weight'} onClick={() => setTab('weight')} className={`py-2 rounded-[10px] text-[11px] font-bold uppercase tracking-wider transition-colors ${tab === 'weight' ? 'bg-blue-500 text-white' : 'text-white/65 hover:text-white'}`}>{tr('Vikt (kg)', 'Weight (kg)')}</button>
                <button type="button" aria-pressed={tab === 'band'} onClick={() => setTab('band')} className={`py-2 rounded-[10px] text-[11px] font-bold uppercase tracking-wider transition-colors ${tab === 'band' ? 'bg-blue-500 text-white' : 'text-white/65 hover:text-white'}`}>{tr('Gummiband', 'Band')}</button>
              </div>
            )}

            {tab === 'weight' ? (
              <div className="space-y-3">
                <div className="flex items-center gap-1.5">
                  <button type="button" onClick={() => bumpKg(-1)} className="px-2.5 h-11 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white active:scale-95">−1</button>
                  <button type="button" onClick={() => bumpKg(-0.5)} className="px-2.5 h-11 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white active:scale-95">−0.5</button>
                  <div className="flex-1 relative">
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={tr('Vikt i kg', 'Weight in kg')}
                      value={kgStr}
                      onChange={e => setKgStr(e.target.value.replace(/[^0-9.,]/g, ''))}
                      className="w-full h-11 bg-white/5 border border-white/15 rounded-xl px-3 pr-9 text-center text-base font-bold text-white outline-none focus:border-cyan-400/60"
                    />
                    <span aria-hidden="true" className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-white/55 font-bold pointer-events-none">kg</span>
                  </div>
                  <button type="button" onClick={() => bumpKg(0.5)} className="px-2.5 h-11 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white active:scale-95">+0.5</button>
                  <button type="button" onClick={() => bumpKg(1)} className="px-2.5 h-11 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white active:scale-95">+1</button>
                </div>

                {isAnkle && (
                  <div className="grid grid-cols-4 gap-1.5">
                    {[0.5, 1, 1.5, 2].map(v => {
                      const active = parsedKg === v;
                      return (
                        <button
                          key={v}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setKgStr(String(v).replace('.', ','))}
                          className={`py-2 rounded-xl border text-xs font-bold transition-colors ${active ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200' : 'bg-white/5 border-white/10 text-white/65 hover:bg-white/10'}`}
                        >{String(v).replace('.', ',')} kg</button>
                      );
                    })}
                  </div>
                )}

                <div role="group" aria-label={tr('Viktangivelse', 'Weight basis')} className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={perSide}
                    onClick={() => setPerSide(true)}
                    className={`py-2.5 rounded-xl border text-[11px] font-bold transition-colors ${perSide ? 'bg-blue-500/20 border-blue-400/40 text-blue-200' : 'bg-white/5 border-white/10 text-white/65'}`}
                  >Per {sideUnitLabel}</button>
                  <button
                    type="button"
                    aria-pressed={!perSide}
                    onClick={() => setPerSide(false)}
                    className={`py-2.5 rounded-xl border text-[11px] font-bold transition-colors ${!perSide ? 'bg-blue-500/20 border-blue-400/40 text-blue-200' : 'bg-white/5 border-white/10 text-white/65'}`}
                  >{tr('Totalt', 'Total')}</button>
                </div>
              </div>
            ) : (
              <div role="group" aria-label={tr('Välj gummiband', 'Choose resistance band')} className="grid grid-cols-2 gap-2">
                {POTS.THERABAND_COLORS.map(c => {
                  const selected = band === c.id;
                  const bandText = I18N ? I18N.txBandColor(c) : c.label;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setBand(c.id)}
                      className={`flex items-center gap-2.5 px-3 py-2.5 rounded-[14px] border text-left transition-all active:scale-[0.98] ${selected ? 'bg-cyan-500/20 border-cyan-400/60 text-white' : 'bg-white/5 border-white/10 text-white/75 hover:bg-white/10'}`}
                    >
                      <span aria-hidden="true" className={`w-3.5 h-3.5 rounded-full shrink-0 ring-1 ring-white/25 ${c.dot}`} />
                      <span className="min-w-0">
                        <span className="block text-xs font-bold leading-tight">{bandText}</span>
                        {!(I18N && I18N.isEn()) && <span className="block text-[10px] text-white/55 leading-tight">{c.hint}</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <div>
              <label htmlFor="load-log-note" className="block text-[10px] font-bold uppercase tracking-wider text-white/55 mb-1">{tr('Anteckning (valfri)', 'Note (optional)')}</label>
              <input
                id="load-log-note"
                type="text"
                maxLength={60}
                placeholder={tab === 'band' ? tr('t.ex. dubbelt band, kort grepp…', 'e.g. doubled band, short grip…') : isAnkle ? tr('t.ex. ankelvikter…', 'e.g. ankle weights…') : tr('t.ex. kändes lätt…', 'e.g. felt easy…')}
                value={note}
                onChange={e => setNote(e.target.value)}
                className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2.5 text-xs text-white placeholder-white/35 outline-none focus:border-cyan-400/50"
              />
            </div>

            {history.length > 0 && (
              <div className="border-t border-white/10 pt-3">
                <div className="text-[10px] font-bold uppercase tracking-wider text-white/55 mb-1.5">{tr('Tidigare loggar', 'Previous logs')}</div>
                <div className="space-y-1">
                  {history.slice(0, 4).map((h, i) => (
                    <div key={i} className="flex justify-between items-center text-[11px] text-white/65">
                      <span className="truncate">{POTS.formatLoad(h, { includeNote: true })}</span>
                      <span className="text-[10px] font-mono text-white/55 shrink-0 ml-2">{formatShortDate(h.date)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="px-5 pb-5 pt-2 flex gap-2 shrink-0">
            <button type="button" onClick={onClose} className="flex-1 py-3 rounded-[14px] bg-white/10 text-white/75 text-[11px] font-bold uppercase tracking-widest active:scale-[0.98] transition-all">{tr('Avbryt', 'Cancel')}</button>
            <button type="button" disabled={!canSave} onClick={submit} className="flex-[2] py-3 rounded-[14px] bg-cyan-500 text-slate-950 disabled:opacity-35 text-[11px] font-black uppercase tracking-widest shadow-lg shadow-cyan-500/20 active:scale-[0.98] transition-all">{tr('Spara', 'Save')}</button>
          </div>
        </div>
      </div>
    );
  }

  // ---------- GEMENSAMMA ÖVERGÅNGSVYER ----------
  // Samma formspråk som WorkoutView: mörka glaskort, blå primärknapp, diskreta sekundärknappar.
  const BTN_PRIMARY = 'glass-primary w-full p-4 sm:p-5 rounded-[16px] sm:rounded-[20px] text-white text-[11px] sm:text-[12px] font-black uppercase tracking-widest transition-all active:scale-[0.98] text-center';
  const BTN_SECONDARY = 'glass-btn w-full p-3.5 sm:p-4 rounded-[16px] sm:rounded-[20px] text-white/80 hover:bg-white/10 hover:text-white text-[11px] sm:text-[12px] font-black uppercase tracking-widest transition-all active:scale-[0.98] text-center';
  const BTN_GHOST = 'w-full py-3 text-[10px] font-black uppercase tracking-widest text-white/65 hover:text-white transition-colors text-center';
  const ICONS = {
    check: 'M5 13l4 4L19 7',
    bolt: 'M13 10V3L4 14h7v7l9-11h-7z',
    pulse: 'M22 12h-4l-3 9L9 3l-3 9H2',
    wind: 'M3 8h11a3 3 0 1 0-3-3M3 16h15a3 3 0 1 1-3 3M3 12h18',
    clock: 'M12 8v4l3 3m6-3a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
    alert: 'M12 9v3m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z'
  };
  const Icon = ({ name, className = 'w-4 h-4' }) => (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={ICONS[name]} /></svg>
  );
  const HERO_TONES = {
    blue: 'pt-tint-fjord',
    emerald: 'pt-tint-sage',
    violet: 'pt-zone-lavender-soft pt-text-lavender pt-zone-lavender-border border'
  };

  function FlowHeader({ onBack, backLabel, center, right }) {
    const label = backLabel || tr('Tillbaka', 'Back');
    return (
      <header className="flex justify-between items-center mb-3 sm:mb-4 shrink-0 gap-2">
        <div className="flex-1 min-w-0 flex items-center justify-start gap-1.5">
          {onBack && <button type="button" onClick={onBack} className="text-[9px] sm:text-[10px] uppercase font-black text-white/65 hover:text-white transition-colors p-2 -ml-2 truncate">{label}</button>}
        </div>
        <div className="text-center font-mono text-[10px] sm:text-[11px] text-white/60 tracking-widest truncate shrink-0 max-w-[45%]">{center}</div>
        <div className="flex-1 min-w-0 flex items-center justify-end gap-1.5 text-[9px] sm:text-[10px] uppercase font-bold text-white/60 tracking-wider text-right">{right}</div>
      </header>
    );
  }

  function FlowHero({ icon, tone = 'blue', kicker, title, subtitle, light = false, compact = false }) {
    if (compact) return (
      <div className="flex flex-col items-center text-center">
        {kicker && <div className="text-[10px] font-bold uppercase tracking-widest text-white/55 mb-0.5">{kicker}</div>}
        <h1 className="text-lg font-bold uppercase tracking-widest text-white/95">{title}</h1>
        {subtitle && <p className="text-white/60 text-[11px] leading-snug max-w-xs mt-0.5">{subtitle}</p>}
      </div>
    );
    return (
      <div className="flex flex-col items-center text-center pt-2 sm:pt-4">
        <div className={`w-16 h-16 sm:w-20 sm:h-20 rounded-full flex items-center justify-center mb-4 sm:mb-5 ${HERO_TONES[tone]}`}>
          <Icon name={icon} className="w-8 h-8 sm:w-9 sm:h-9" />
        </div>
        {kicker && <div className="text-[10px] font-bold uppercase tracking-widest text-white/55 mb-1.5">{kicker}</div>}
        <h1 className={light ? 'text-3xl sm:text-4xl font-light italic text-white mb-1' : 'text-xl min-[400px]:text-2xl font-bold uppercase tracking-widest text-white/95 mb-1'}>{title}</h1>
        {subtitle && <p className="text-white/60 text-[12px] sm:text-sm max-w-xs">{subtitle}</p>}
      </div>
    );
  }

  function Notice({ children, role, tone = 'amber' }) {
    const cls = tone === 'amber'
      ? 'pt-tint-sand'
      : 'bg-white/[0.03] border-white/5 text-white/60';
    return (
      <div role={role} className={`flex gap-2.5 items-start border rounded-[16px] px-3.5 py-3 text-[11px] sm:text-[12px] leading-relaxed ${cls}`}>
        {tone === 'amber' && <Icon name="alert" className="w-4 h-4 shrink-0 mt-px pt-text-sand" />}
        <div className="min-w-0">{children}</div>
      </div>
    );
  }

  function ChoiceGroup({ label, value, options, onChange, compact = false }) {
    const isWrap = options.length > 4;
    return (
      <div>
        <div className={`text-[10px] font-bold uppercase tracking-widest text-white/55 ${compact ? 'mb-1' : 'mb-2'} px-1`}>{label}</div>
        <div
          role="radiogroup"
          aria-label={label}
          className={isWrap ? 'flex flex-wrap gap-1.5' : 'grid gap-2'}
          style={isWrap ? undefined : { gridTemplateColumns: `repeat(${options.length === 4 ? 2 : options.length}, minmax(0, 1fr))` }}
        >
          {options.map(o => {
            const on = o.value === value;
            return (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onChange(o.value)}
                className={`${isWrap ? 'rounded-[14px] px-3 whitespace-nowrap' : 'rounded-[16px] px-2'} border ${compact ? 'py-2' : 'py-3'} text-center transition-all active:scale-[0.98] ${on ? 'pt-tint-fjord' : 'bg-white/[0.03] border-white/10 text-white/65 hover:bg-white/10'}`}
              >
                <div className={`text-[12px] sm:text-[13px] font-bold ${on ? 'pt-ink' : ''}`}>{o.label}</div>
                {o.hint && <div className={`text-[10px] mt-0.5 leading-snug ${on ? 'pt-text-fjord opacity-85' : 'text-white/50'}`}>{o.hint}</div>}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  function SourcesDisclosure() {
    return (
      <details className="group bg-white/[0.03] border border-white/5 rounded-[16px] px-3.5 py-3 text-[11px] text-white/60">
        <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden flex justify-between items-center font-bold uppercase tracking-widest text-[10px] text-white/60">
          {tr('Källor och begränsningar', 'Sources & limitations')}
          <svg aria-hidden="true" className="w-3.5 h-3.5 transition-transform group-open:rotate-180" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" /></svg>
        </summary>
        <div className="mt-2.5 space-y-1.5 leading-relaxed">
          <p>{tr('Urval och stödda anpassningar är appens förslag, inte ett kliniskt validerat stretchprogram.', 'Selection and supported adaptations are app suggestions, not a clinically validated stretching protocol.')}</p>
          <a className="underline block" href="https://www.nhs.uk/live-well/exercise/how-to-stretch-after-exercising/" target="_blank" rel="noopener noreferrer">{tr('NHS: stretch', 'NHS: stretching')}</a>
          <a className="underline block" href="https://www.potsuk.org/managingpots/pots-and-exercise/" target="_blank" rel="noopener noreferrer">{tr('PoTS UK: träning och återhämtning', 'PoTS UK: exercise & recovery')}</a>
          <a className="underline block" href="https://www.cochrane.org/evidence/CD004577_stretching-prevent-or-reduce-muscle-soreness-after-exercise" target="_blank" rel="noopener noreferrer">{tr('Cochrane: träningsvärk', 'Cochrane: muscle soreness')}</a>
          <a className="underline block" href="https://doi.org/10.1136/bjsports-2013-092538" target="_blank" rel="noopener noreferrer">{tr('Systematisk översikt: skadeprevention', 'Systematic review: injury prevention')}</a>
        </div>
      </details>
    );
  }


  const TIMER_KEY = 'chop_timer_v1';
  const ROUTINE_PLAYER_KEY = 'chop_routine_player_v1:';

  function useScreenWakeLock(active) {
    useEffect(() => {
      if (!active || !('wakeLock' in navigator)) return;
      let lock = null, cancelled = false;
      const req = async () => {
        try {
          const next = await navigator.wakeLock.request('screen');
          if (cancelled) {
            next.release().catch(() => {});
            return;
          }
          if (lock && lock !== next) {
            lock.release().catch(() => {});
          }
          lock = next;
        } catch (e) {}
      };
      const onVis = () => { if (document.visibilityState === 'visible' && !cancelled) req(); };
      req();
      document.addEventListener('visibilitychange', onVis);
      return () => { cancelled = true; document.removeEventListener('visibilitychange', onVis); if (lock) lock.release().catch(() => {}); };
    }, [active]);
  }


  function downloadText(name, text, type) {
    const isAndroidNative = !!(window.AndroidStorage && typeof window.AndroidStorage.saveFileToDownloads === 'function');
    if (isAndroidNative) {
      try {
        return !!window.AndroidStorage.saveFileToDownloads(name, text, type);
      } catch (e) {
        return false;
      }
    }
    try {
      const url = URL.createObjectURL(new Blob([text], { type }));
      const a = document.createElement('a');
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return true;
    } catch (e) {
      return false;
    }
  }

  const fmtDate = (iso) => {
    const loc = I18N ? I18N.locale() : 'sv-SE';
    try { return new Date(iso).toLocaleDateString(loc, { day: 'numeric', month: 'short' }) + ' ' + new Date(iso).toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' }); }
    catch (e) { return iso; }
  };

  const PB = window.POTSBackup;

  function summarizeBackupContents() {
    const exp = PB.exportAll();
    const d = exp && exp.data ? exp.data : {};
    const parts = [];
    if (d.pots_v109) {
      try {
        const p = JSON.parse(d.pots_v109);
        const w = (p && p.settings && Array.isArray(p.settings.workoutHistory)) ? p.settings.workoutHistory.length : 0;
        const cp = (p && p.settings && Array.isArray(p.settings.customPasses)) ? p.settings.customPasses.length : 0;
        parts.push(tr(`Pass (${w}${cp ? `, ${cp} egna` : ''})`, `Workouts (${w}${cp ? `, ${cp} custom` : ''})`));
      } catch (e) { parts.push(tr('Pass & inställningar', 'Workouts & settings')); }
    }
    if (d.chop_v1) parts.push('CHOP');
    if (d.adapt_v1) parts.push('ADaPT');
    if (d.base_v1) parts.push(tr('Basbyggare', 'Base Builder'));
    if (d.hr_log_v1) {
      try {
        const h = JSON.parse(d.hr_log_v1);
        parts.push(tr(`Pulsloggar (${Array.isArray(h) ? h.length : 0})`, `HR logs (${Array.isArray(h) ? h.length : 0})`));
      } catch (e) { parts.push(tr('Pulsloggar', 'HR logs')); }
    }
    if (d.breathing_v1) {
      try {
        const b = JSON.parse(d.breathing_v1);
        if (b && typeof b === 'object' && !Array.isArray(b)) {
          const tests = Array.isArray(b.rfHistory) ? b.rfHistory.length : (b.rfResult ? 1 : 0);
          const sess = Array.isArray(b.sessions) ? b.sessions.length : 0;
          parts.push(tr(`Andning & HRV (${tests} test, ${sess} pass)`, `Breathing & HRV (${tests} tests, ${sess} sessions)`));
        } else {
          parts.push(tr('Andning & HRV', 'Breathing & HRV'));
        }
      } catch (e) { parts.push(tr('Andning & HRV', 'Breathing & HRV')); }
    }
    if (d.pots_theme_v1 || d.pots_lang_v1) parts.push(tr('Tema & språk', 'Theme & language'));
    if (d.hr_last_device_v1 || d.hr_prefs_v1) parts.push(tr('Pulsmätare', 'HR monitor'));
    if (d.bike_prefs_v1) parts.push(tr('Smart cykel', 'Smart bike'));
    return parts;
  }

  function doBackup() {
    const now = new Date();
    const d = now.toISOString();
    const pad = (n) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
    const filename = `posturepacer-backup-${stamp}.json`;
    const payload = PB.exportAll(undefined, d);
    const ok = downloadText(filename, JSON.stringify(payload), 'application/json');
    if (ok) PB.markBackedUp(undefined, d);
    return { ok, filename, keys: Object.keys(payload.data || {}) };
  }

  function BackupReminder() {
    const [hidden, setHidden] = useState(false);
    useEffect(() => { PB.noteFirstSeen(); }, []);
    if (hidden || !PB.needsReminder(undefined, 14)) return null;
    return (
      <div className="mb-3.5 px-3.5 py-3 rounded-[20px] bg-[#24211C] border border-[#E2AE72]/20 flex items-center gap-3">
        <div className="text-[11px] text-[#EFE3CE] leading-snug flex-1">{tr('Det var länge sedan du säkerhetskopierade. Datan finns bara i den här webbläsaren.', 'It has been a while since your last backup. Data is stored only on this device.')}</div>
        <button type="button" onClick={() => { if (doBackup().ok) setHidden(true); }} className="px-3 py-2 rounded-xl bg-[#E2AE72] hover:bg-[#EBC08A] text-[#171410] text-[10px] font-bold tracking-wide shrink-0 transition-colors">{tr('Spara', 'Save')}</button>
        <button type="button" onClick={() => setHidden(true)} className="text-[11px] text-[#B8B0A4] hover:text-[#F4F1EA] shrink-0 transition-colors">{tr('Senare', 'Later')}</button>
      </div>
    );
  }

  function BackupSettingsSection() {
    const [persist, setPersist] = useState(null);
    const [msg, setMsg] = useState('');
    const [, bump] = useState(0);
    useEffect(() => { PB.requestPersist().then(setPersist); }, []);
    const days = PB.daysSinceBackup();
    const last = (() => { try { return JSON.parse(localStorage.getItem('pots_backup_meta') || '{}').lastBackupAt; } catch (e) { return null; } })();
    const hasGeminiKey = (() => { try { return !!localStorage.getItem('pots_gemini_key_v1'); } catch (e) { return false; } })();
    const hasAiConsent = (() => { try { return localStorage.getItem('pots_ai_privacy_ack_v1') === '1'; } catch (e) { return false; } })();
    const included = summarizeBackupContents();
    const MAX_FILE_BYTES = 10 * 1024 * 1024;
    const onFile = (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!f) return;
      if (f.size > MAX_FILE_BYTES) {
        setMsg(tr('Backupfilen är för stor (max 10 MB).', 'The backup file is too large (max 10 MB).'));
        return;
      }
      const r = new FileReader();
      r.onerror = () => {
        setMsg(tr('Kunde inte läsa backupfilen. Försök igen.', 'Could not read the backup file. Please try again.'));
      };
      r.onload = async () => {
        let obj = null;
        try { obj = JSON.parse(r.result); } catch (err) {}
        if (!obj || !(obj.app === 'posturepacer-backup' || obj.app === 'pots-pro-backup')) { setMsg(tr('Filen är inte en PosturePacer-backup.', 'This file is not a valid PosturePacer backup.')); return; }
        if (!(await askConfirm({
          title: tr('Återställ från backup?', 'Restore from backup?'),
          message: tr('Nuvarande data på den här enheten ersätts med innehållet i backupfilen.', 'Current data on this device will be replaced with the contents of the backup file.'),
          confirmLabel: tr('Ersätt data', 'Replace data'),
          tone: 'danger'
        }))) return;
        const res = PB.importAll(undefined, obj);
        if (!res.ok) { setMsg(res.error); return; }
        location.reload();
      };
      r.readAsText(f);
    };
    return (
      <section className="glass-card p-5 sm:p-6 rounded-[22px] sm:rounded-[24px] flex flex-col gap-3">
        <div className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-white/60">{tr('Säkerhetskopia', 'Backup & Restore')}</div>
        <p className="text-[11px] text-white/60 leading-snug">{tr('All data sparas bara lokalt på enheten. Rensas webbplatsdata eller byter du telefon försvinner den – spara en backupfil (t.ex. i Drive) så kan du återställa. (Hemlig Gemini API-nyckel inkluderas medvetet inte i backupfilen.)', 'All data is stored locally on your device only. If site data is cleared or you switch phones it will be lost — save a backup file (e.g. to Drive) so you can restore anytime. (Your private Gemini API key is intentionally excluded from backup files.)')}</p>
        {included.length > 0 && (
          <div className="text-[11px] text-white/70 leading-snug">
            <span className="text-white/55">{tr('Ingår i backupen:', 'Included in backup:')}</span> {included.join(' · ')}
          </div>
        )}
        <div className="text-[11px] text-white/70">
          {tr('Lagringsskydd:', 'Storage persistence:')} {persist === null ? '…' : !persist.supported ? tr('stöds ej', 'not supported') : persist.persisted ? <span className="text-emerald-300">{tr('aktivt (skyddar mot automatisk rensning)', 'active (protects against automatic clearing)')}</span> : <span className="text-amber-300">{tr('ej beviljat – installera appen på hemskärmen och använd den regelbundet', 'not granted — add the app to your home screen and use it regularly')}</span>}
        </div>
        <div className="text-[11px] text-white/70">{tr('Senaste backup:', 'Last backup:')} {last ? `${new Date(last).toLocaleDateString(I18N ? I18N.locale() : 'sv-SE')} (${days} ${tr('dagar sedan', 'days ago')})` : tr('aldrig', 'never')}</div>
        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              const r = doBackup();
              bump(x => x + 1);
              setMsg(r.ok
                ? tr(`Backup sparad (${r.filename}).`, `Backup saved (${r.filename}).`)
                : tr('Kunde inte spara backupfilen. Uppdatera appen och försök igen.', 'Could not save the backup file. Update the app and try again.'));
            }}
            className="glass-primary flex-1 py-3 rounded-[14px] text-white text-[11px] font-black uppercase tracking-widest active:scale-[0.98] transition-all"
          >
            {tr('⬇ Spara backup', '⬇ Save backup')}
          </button>
          <label className="glass-btn flex-1 py-3 rounded-[14px] text-white/85 hover:text-white hover:bg-white/10 text-[11px] font-bold uppercase tracking-widest text-center cursor-pointer active:scale-[0.98] transition-all focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--pt-fjord)]">
            {tr('⬆ Återställ', '⬆ Restore')}
            <input type="file" accept="application/json,.json" onChange={onFile} className="sr-only" />
          </label>
        </div>
        {msg && <div role="status" className="text-[11px] text-white/75">{msg}</div>}
        {(hasGeminiKey || hasAiConsent) && (
          <div className="pt-2.5 mt-1 border-t border-white/10 flex items-center justify-between gap-3">
            <div className="text-[11px] text-white/65 leading-snug">
              <div className="font-semibold text-white/85">{tr('AI-integritet', 'AI privacy')}</div>
              <div>
                {hasGeminiKey && hasAiConsent
                  ? tr('Lokal Gemini-nyckel och AI-samtycke sparade.', 'Local Gemini key and AI consent stored.')
                  : hasGeminiKey
                    ? tr('Lokal Gemini-nyckel sparad.', 'Local Gemini key stored.')
                    : tr('AI-samtycke sparat.', 'AI consent stored.')}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                try {
                  localStorage.removeItem('pots_gemini_key_v1');
                  localStorage.removeItem('pots_ai_privacy_ack_v1');
                } catch (err) {}
                bump(x => x + 1);
                setMsg(tr('Gemini-nyckel och AI-samtycke rensades.', 'Gemini key and AI consent cleared.'));
              }}
              className="glass-btn px-3 py-2 rounded-[12px] text-[10px] font-bold uppercase tracking-wider pt-text-coral shrink-0 active:scale-95 transition-all"
            >
              {tr('Rensa AI-data', 'Clear AI data')}
            </button>
          </div>
        )}
        <div className="pt-2 mt-1 border-t border-white/10">
          <button
            type="button"
            onClick={async () => {
              if (!(await askConfirm({
                title: tr('Radera all lokal data?', 'Delete all local data?'),
                message: tr(
                  'All träningshistorik, programstatus, pulsloggar, andningspass, egna pass, inställningar och eventuell sparad Gemini-nyckel raderas permanent från den här enheten. Spara gärna en backup först.',
                  'All workout history, program progress, heart-rate logs, breathing sessions, custom workouts, settings, and any saved Gemini API key will be permanently erased from this device. Save a backup first if you want to keep a copy.'
                ),
                confirmLabel: tr('Radera allt', 'Delete everything'),
                tone: 'danger'
              }))) return;
              if (PB && typeof PB.clearAll === 'function') PB.clearAll();
              location.reload();
            }}
            className="w-full py-2.5 rounded-[14px] bg-rose-500/12 border border-rose-400/25 text-rose-300 hover:bg-rose-500/20 text-[11px] font-bold uppercase tracking-widest active:scale-[0.98] transition-all"
          >
            {tr('Radera all lokal data', 'Delete all local data')}
          </button>
        </div>
      </section>
    );
  }

  const RING_TONES = {
    push: {
      ring: 'exercise-ring-push text-sky-300',
      pill: 'bg-sky-400/20 border-sky-300/45 text-sky-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]',
      value: 'text-white'
    },
    brake: {
      ring: 'exercise-ring-brake text-amber-300',
      pill: 'bg-orange-400/25 border-orange-300/55 text-orange-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]',
      value: 'text-white'
    },
    rest: {
      ring: 'exercise-ring-rest text-emerald-300',
      pill: 'bg-emerald-400/15 border-emerald-300/35 text-emerald-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]',
      value: 'text-white'
    },
    idle: {
      ring: 'exercise-ring-idle text-amber-300',
      pill: 'bg-amber-400/15 border-amber-300/40 text-amber-100',
      value: 'text-white'
    },
    paused: {
      ring: 'exercise-ring-paused text-slate-300',
      pill: 'bg-white/10 border-white/25 text-slate-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]',
      value: 'text-white/75'
    }
  };

  function ExerciseRing({ className = '', tone = null, idle = false, label, value, footer, ...props }) {
    const t = tone && RING_TONES[tone];
    return (
      <div className="relative flex items-center justify-center w-[50%] min-w-[180px] max-w-[300px] aspect-square">
        <div {...props} className={`exercise-ring w-full h-full rounded-full flex flex-col items-center justify-center relative cursor-pointer active:scale-95 select-none ${t ? t.ring : className}`}>
          {idle ? <span className="text-[min(8vw,2.5rem)] font-black tracking-widest uppercase">START</span> : <>
            <span className={`absolute top-[13%] px-3 py-0.5 rounded-full border text-[min(3vw,0.72rem)] font-black uppercase tracking-[0.16em] transition-all duration-200 ${t ? t.pill : 'border-transparent opacity-60'}`}>{label}</span>
            <span className={`text-[min(18vw,6rem)] font-extralight tabular-nums leading-none transition-colors duration-200 ${t ? t.value : 'text-white'}`}>{value}</span>
            <div className="absolute bottom-[14%] px-5 h-4 flex items-center justify-center text-center leading-tight">{footer}</div>
          </>}
        </div>
      </div>
    );
  }

  function StrengthLevelSlider({ level, onChange, nextLabel, nextMinutes, className = '' }) {
    const POTS = window.POTS;
    const maxLevel = POTS ? POTS.MAX_LEVEL : 8;
    const hardLevel = POTS ? POTS.WEIGHTED_HARD_LEVEL : 5;
    const trackRef = useRef(null);
    const draggingRef = useRef(false);

    const setFromEvent = (e) => {
      if (!trackRef.current || !onChange) return;
      const rect = trackRef.current.getBoundingClientRect();
      let clientX = e.clientX;
      if (e.touches && e.touches.length > 0) clientX = e.touches[0].clientX;
      else if (e.changedTouches && e.changedTouches.length > 0) clientX = e.changedTouches[0].clientX;
      const x = Math.max(0, Math.min(clientX - rect.left, rect.width));
      const next = Math.round((x / rect.width) * (maxLevel - 1)) + 1;
      onChange(next);
    };

    const pct = ((level - 1) / (maxLevel - 1)) * 100;
    const levelName = I18N && I18N.txLevelLabel ? I18N.txLevelLabel(level) : (POTS && POTS.LEVEL_LABELS ? POTS.LEVEL_LABELS[level] : '');

    return (
      <div className={`flex items-stretch gap-1.5 ${className}`}>
        <button
          type="button"
          aria-label={tr('Sänk träningsnivå', 'Decrease strength level')}
          disabled={level <= 1}
          onClick={() => onChange && onChange(level - 1)}
          className="pt-btn-soft w-9 shrink-0 rounded-[14px] text-base font-semibold disabled:opacity-25 active:scale-95 transition-all flex items-center justify-center focus-visible:ring-2"
        >−</button>
        <div
          ref={trackRef}
          role="slider"
          tabIndex={0}
          aria-label={tr('Nivå styrka', 'Strength level')}
          aria-valuemin={1}
          aria-valuemax={maxLevel}
          aria-valuenow={level}
          aria-valuetext={`${level} / ${maxLevel}${levelName ? ` — ${levelName}` : ''}`}
          onKeyDown={(e) => {
            if (!onChange) return;
            if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
              e.preventDefault();
              if (level > 1) onChange(level - 1);
            } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
              e.preventDefault();
              if (level < maxLevel) onChange(level + 1);
            } else if (e.key === 'Home') {
              e.preventDefault();
              onChange(1);
            } else if (e.key === 'End') {
              e.preventDefault();
              onChange(maxLevel);
            }
          }}
          onPointerDown={(e) => { draggingRef.current = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) {} setFromEvent(e); }}
          onPointerMove={(e) => { if (draggingRef.current) setFromEvent(e); }}
          onPointerUp={(e) => { draggingRef.current = false; try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (err) {} }}
          onPointerCancel={(e) => { draggingRef.current = false; try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (err) {} }}
          className="pt-slider-well relative flex-1 min-w-0 h-[54px] rounded-[14px] overflow-hidden cursor-pointer touch-none select-none focus-visible:ring-2"
        >
          <div
            className="pt-slider-fill absolute left-0 top-0 h-full transition-all duration-150 ease-out"
            style={{ width: `${Math.max(4, pct)}%` }}
          />
          <div className="absolute inset-0 px-2.5 sm:px-3 py-1.5 flex flex-col justify-between pointer-events-none">
            <div className="flex justify-between items-baseline gap-1.5 z-10 min-w-0">
              <span className="pt-slider-label text-[9px] sm:text-[9.5px] font-semibold uppercase tracking-[0.07em] sm:tracking-[0.12em] truncate min-w-0">
                {tr('Nivå styrka', 'Strength level')}
              </span>
              <div className="flex items-baseline gap-1 shrink-0">
                <span className="pt-slider-accent text-[9.5px] font-semibold whitespace-nowrap">{levelName}</span>
                <span className="pt-slider-num text-[13px] sm:text-[14px] font-extrabold tabular-nums leading-none whitespace-nowrap">
                  {level}<span className="pt-slider-muted text-[9.5px] font-semibold">/{maxLevel}</span>
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between px-0.5 z-10">
              {Array.from({ length: maxLevel }, (_, i) => {
                const stepNum = i + 1;
                const active = stepNum <= level;
                const current = stepNum === level;
                return (
                  <span
                    key={stepNum}
                    className={`rounded-full transition-all ${
                      current
                        ? 'pt-slider-dot-cur w-2 h-2'
                        : active
                          ? 'pt-slider-dot-on w-1.5 h-1.5'
                          : 'pt-slider-dot-off w-1.5 h-1.5'
                    }`}
                  />
                );
              })}
            </div>

            <div className="flex justify-between items-center text-[9.5px] leading-none font-medium z-10">
              <span className="pt-slider-sub truncate">{nextLabel ? `${nextLabel}${nextMinutes ? ` ~${nextMinutes} min` : ''}` : tr(`Nivå ${level} av ${maxLevel}`, `Level ${level} of ${maxLevel}`)}</span>
              <span className="pt-slider-accent shrink-0 ml-2">
                {level >= hardLevel ? tr('Svårare variant', 'Harder variant') : tr('Grundvariant', 'Base variant')}
              </span>
            </div>
          </div>
        </div>
        <button
          type="button"
          aria-label={tr('Höj träningsnivå', 'Increase strength level')}
          disabled={level >= maxLevel}
          onClick={() => onChange && onChange(level + 1)}
          className="pt-btn-soft w-9 shrink-0 rounded-[14px] text-base font-semibold disabled:opacity-25 active:scale-95 transition-all flex items-center justify-center focus-visible:ring-2"
        >+</button>
      </div>
    );
  }

  // ---------- ANDROID-UPPDATERINGSBANNER & ÄNDRINGSLOGG ----------
  const ANDROID_VERSION_URL = 'android-version.json';
  const CHANGELOG_URL = 'changelog.json';
  const ANDROID_APK_URL = 'https://posturepacer.vercel.app/downloads/posturepacer.apk';
  const DISMISSED_VCODE_KEY = 'pots_android_dismissed_vcode';

  let cachedChangelogPromise = null;
  function loadChangelog() {
    if (!cachedChangelogPromise) {
      cachedChangelogPromise = fetch(`${CHANGELOG_URL}?t=${Date.now()}`, { cache: 'no-store' })
        .then(r => (r.ok ? r.json() : null))
        .catch(() => null);
    }
    return cachedChangelogPromise;
  }

  function ChangelogAccordion({ excludeVersion = null }) {
    const [data, setData] = useState(null);
    const [activeTab, setActiveTab] = useState('apk');
    const [openKeys, setOpenKeys] = useState({});

    useEffect(() => {
      let alive = true;
      loadChangelog().then(json => {
        if (alive && json) setData(json);
      });
      return () => { alive = false; };
    }, []);

    if (!data) return null;

    const apkList = Array.isArray(data.apk)
      ? data.apk.filter(item => item && (!excludeVersion || String(item.version) !== String(excludeVersion)))
      : [];
    const webList = Array.isArray(data.web) ? data.web.filter(Boolean) : [];

    if (apkList.length === 0 && webList.length === 0) return null;

    const tab = activeTab === 'web' && webList.length > 0
      ? 'web'
      : (apkList.length > 0 ? 'apk' : 'web');

    const toggleKey = (key, e) => {
      if (e) e.stopPropagation();
      setOpenKeys(prev => ({ ...prev, [key]: !prev[key] }));
    };

    return (
      <div className="space-y-2.5 pt-1" onClick={e => e.stopPropagation()}>
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/5 border border-white/10">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setActiveTab('apk'); }}
            className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-all ${
              tab === 'apk' ? 'pt-btn-fjord shadow-sm' : 'pt-ink-3 hover:pt-ink'
            }`}
          >
            {tr('APK-patchar', 'APK patches')}
          </button>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setActiveTab('web'); }}
            className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-all ${
              tab === 'web' ? 'pt-btn-fjord shadow-sm' : 'pt-ink-3 hover:pt-ink'
            }`}
          >
            {tr('Webbändringar', 'Web updates')}
          </button>
        </div>

        {tab === 'apk' && (
          <div className="space-y-1">
            {apkList.length === 0 ? (
              <div className="text-[11px] pt-ink-3 px-1 py-1">
                {tr('Inga tidigare APK-patchar.', 'No previous APK patches.')}
              </div>
            ) : apkList.map((entry, idx) => {
              const key = `apk-${entry.version || idx}`;
              const isOpen = !!openKeys[key];
              const items = (entry.notes || entry.en || entry.sv || []).filter(Boolean);
              return (
                <div key={key} className="rounded-xl bg-white/5 border border-white/10 overflow-hidden">
                  <button
                    type="button"
                    onClick={(e) => toggleKey(key, e)}
                    aria-expanded={isOpen}
                    className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-white/5 transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[11px] font-semibold pt-ink">v{entry.version}</span>
                      {entry.date && <span className="text-[10px] pt-ink-3">{entry.date}</span>}
                    </div>
                    <span className="text-[10px] pt-ink-3 shrink-0">{isOpen ? '▴' : '▾'}</span>
                  </button>
                  {isOpen && items.length > 0 && (
                    <ul className="px-3 pb-2.5 pt-0.5 space-y-1 text-[11px] pt-ink-2 leading-snug list-disc pl-7 border-t border-white/5">
                      {items.map((line, i) => <li key={i}>{line}</li>)}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {tab === 'web' && (
          <div className="space-y-1">
            {webList.length === 0 ? (
              <div className="text-[11px] pt-ink-3 px-1 py-1">
                {tr('Inga webbändringar loggade än.', 'No web updates logged yet.')}
              </div>
            ) : webList.map((entry, idx) => {
              const key = `web-${idx}`;
              const isOpen = !!openKeys[key];
              const title = entry.title
                ? (typeof entry.title === 'string' ? entry.title : (entry.title.en || entry.title.sv))
                : tr('Webbuppdatering', 'Web update');
              const items = (entry.notes || entry.en || entry.sv || []).filter(Boolean);
              return (
                <div key={key} className="rounded-xl bg-white/5 border border-white/10 overflow-hidden">
                  <button
                    type="button"
                    onClick={(e) => toggleKey(key, e)}
                    aria-expanded={isOpen}
                    className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-white/5 transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[11px] font-semibold pt-ink truncate">{title}</span>
                      {entry.date && <span className="text-[10px] pt-ink-3 shrink-0">{entry.date}</span>}
                    </div>
                    <span className="text-[10px] pt-ink-3 shrink-0">{isOpen ? '▴' : '▾'}</span>
                  </button>
                  {isOpen && items.length > 0 && (
                    <ul className="px-3 pb-2.5 pt-0.5 space-y-1 text-[11px] pt-ink-2 leading-snug list-disc pl-7 border-t border-white/5">
                      {items.map((line, i) => <li key={i}>{line}</li>)}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  function AppUpdateBanner() {
    const [updateInfo, setUpdateInfo] = useState(null);
    const [showNotes, setShowNotes] = useState(false);
    const lastCheckRef = useRef(0);

    const checkUpdate = useCallback(() => {
      const isAndroidApp = typeof window !== 'undefined' && (window.AndroidStorage || window.AndroidCardio);
      if (!isAndroidApp) return;
      const now = Date.now();
      if (now - lastCheckRef.current < 2 * 60 * 1000) return;
      lastCheckRef.current = now;

      let localCode = 0;
      try {
        if (window.AndroidStorage && typeof window.AndroidStorage.getAppVersionCode === 'function') {
          localCode = Number(window.AndroidStorage.getAppVersionCode()) || 0;
        }
      } catch (e) {}

      let dismissedCode = 0;
      try { dismissedCode = Number(localStorage.getItem(DISMISSED_VCODE_KEY) || 0) || 0; } catch (e) {}

      fetch(`${ANDROID_VERSION_URL}?t=${now}`, { cache: 'no-store' })
        .then(r => (r.ok ? r.json() : null))
        .then(json => {
          if (!json) return;
          const remoteCode = Number(json.versionCode) || 0;
          if (!remoteCode || remoteCode <= localCode || remoteCode <= dismissedCode) {
            setUpdateInfo(null);
            return;
          }
          const version = json.versionName ? String(json.versionName) : String(remoteCode);
          const apkUrl = json.apkUrl || ANDROID_APK_URL;
          const notes = json.notes || null;
          setUpdateInfo({ code: remoteCode, version, apkUrl, notes });
        })
        .catch(() => {});
    }, []);

    useEffect(() => {
      checkUpdate();
      const onVis = () => {
        if (document.visibilityState === 'visible') checkUpdate();
      };
      document.addEventListener('visibilitychange', onVis);
      return () => document.removeEventListener('visibilitychange', onVis);
    }, [checkUpdate]);

    if (!updateInfo) return null;

    const lang = tr('sv', 'en');
    let noteItems = [];
    if (Array.isArray(updateInfo.notes)) {
      noteItems = updateInfo.notes.filter(Boolean);
    } else if (updateInfo.notes && typeof updateInfo.notes === 'object') {
      const localized = updateInfo.notes[lang] || updateInfo.notes.sv || updateInfo.notes.en;
      if (Array.isArray(localized)) noteItems = localized.filter(Boolean);
    } else if (typeof updateInfo.notes === 'string' && updateInfo.notes.trim()) {
      noteItems = [updateInfo.notes.trim()];
    }

    const triggerUpdate = (e) => {
      if (e) e.stopPropagation();
      try {
        if (window.AndroidStorage && typeof window.AndroidStorage.startAppUpdate === 'function') {
          window.AndroidStorage.startAppUpdate();
          return;
        }
      } catch (err) {}
      try { localStorage.setItem(DISMISSED_VCODE_KEY, String(updateInfo.code)); } catch (err) {}
      setUpdateInfo(null);
      window.open(ANDROID_APK_URL, '_blank', 'noopener,noreferrer');
    };

    const dismiss = (e) => {
      if (e) e.stopPropagation();
      try { localStorage.setItem(DISMISSED_VCODE_KEY, String(updateInfo.code)); } catch (err) {}
      setUpdateInfo(null);
    };

    const toggleNotes = () => setShowNotes(v => !v);

    return (
      <section
        className="nordic-card mb-3.5 px-4 py-3 rounded-[20px] shrink-0 cursor-pointer"
        onClick={toggleNotes}
        role="button"
        tabIndex={0}
        aria-expanded={showNotes}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleNotes(); } }}
      >
        <div className="flex items-center justify-between gap-2.5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full pt-dot-fjord shrink-0" />
              <span className="font-semibold text-[13px] pt-ink truncate">
                {tr(`Ny app-uppdatering (v${updateInfo.version})`, `New app update (v${updateInfo.version})`)}
              </span>
            </div>
            <div className="text-[11px] pt-ink-2 mt-0.5 pl-4 truncate">
              {tr(
                showNotes ? 'Dölj nyheter & ändringslogg ▴' : 'Tryck för att se nyheter & ändringslogg ▾',
                showNotes ? 'Hide patch notes & changelog ▴' : 'Tap to view patch notes & changelog ▾'
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={triggerUpdate}
              className="pt-btn-fjord px-3 py-1.5 rounded-full text-[11px] font-bold active:scale-95 transition-all"
            >
              {tr('Uppdatera', 'Update')}
            </button>
            <button
              type="button"
              aria-label={tr('Dölj uppdatering', 'Dismiss update')}
              onClick={dismiss}
              className="w-7 h-7 rounded-full hover:bg-white/10 pt-ink-3 text-xs flex items-center justify-center transition-colors"
            >✕</button>
          </div>
        </div>
        {showNotes && (
          <div className="mt-2.5 pt-2.5 border-t border-white/10 pl-4 space-y-2.5" onClick={e => e.stopPropagation()}>
            {noteItems.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider pt-ink-3">
                  {tr(`Nyheter i v${updateInfo.version}`, `What’s new in v${updateInfo.version}`)}
                </div>
                <ul className="space-y-1 text-[12px] pt-ink-2 leading-snug list-disc pl-4">
                  {noteItems.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="text-[11px] pt-ink-3">
              {tr('Din data behålls vid uppdatering.', 'Your data is kept when updating.')}
            </div>
            <ChangelogAccordion excludeVersion={noteItems.length > 0 ? updateInfo.version : null} />
          </div>
        )}
      </section>
    );
  }

  // ---------- ANDROID-APP (APK) KORT FÖR ONBOARDING & INSTÄLLNINGAR ----------
  function AndroidAppCard({ variant = 'settings', onContinueWeb }) {
    const [showGuide, setShowGuide] = useState(false);
    const [showChangelog, setShowChangelog] = useState(false);
    const guideDialogRef = useRef(null);
    useDialogA11y(showGuide, () => setShowGuide(false), guideDialogRef);
    const isAndroidApp = typeof window !== 'undefined' && !!(window.AndroidStorage || window.AndroidCardio);
    const isOnboarding = variant === 'onboarding';

    if (isOnboarding && isAndroidApp) return null;

    if (!isOnboarding && isAndroidApp) {
      let localCode = 0;
      try {
        if (window.AndroidStorage && typeof window.AndroidStorage.getAppVersionCode === 'function') {
          localCode = Number(window.AndroidStorage.getAppVersionCode()) || 0;
        }
      } catch (e) {}
      return (
        <section className="nordic-card rounded-[22px] p-4 sm:p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
              <div className="text-xs sm:text-sm font-semibold pt-ink">
                {tr('Android-app (APK) aktiv', 'Android app (APK) active')}
              </div>
            </div>
            {localCode > 0 && (
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full pt-pill-sage shrink-0">
                {`build ${localCode}`}
              </span>
            )}
          </div>
          <p className="text-[11px] pt-ink-2 leading-relaxed">
            {tr(
              'Du använder Android-appen med stöd för bakgrundstimer, släckt skärm, native Bluetooth och automatisk spegling av din data till telefonens interna lagring.',
              'You are using the Android app with background timer, screen-off support, native Bluetooth, and automatic mirroring of your data to device storage.'
            )}
          </p>
          <p className="text-[11px] pt-ink-3 leading-relaxed">
            {tr(
              'Tänk på att Android-appen och webbläsaren lagrar data separat. Om du någon gång vill flytta data mellan dem använder du säkerhetskopieringen ovan.',
              'Note that the Android app and your web browser store data separately. If you ever want to move data between them, use the backup export/import above.'
            )}
          </p>
          <div className="pt-1 border-t border-white/10">
            <button
              type="button"
              onClick={() => setShowChangelog(v => !v)}
              aria-expanded={showChangelog}
              className="w-full py-1.5 flex items-center justify-between text-[11px] font-semibold pt-ink-2 hover:pt-ink transition-colors"
            >
              <span>{tr('Ändringslogg (APK & webb)', 'Changelog (APK & web)')}</span>
              <span>{showChangelog ? '▴' : '▾'}</span>
            </button>
            {showChangelog && <ChangelogAccordion />}
          </div>
        </section>
      );
    }

    const wrapperCls = isOnboarding
      ? 'glass-card rounded-[20px] p-4 space-y-3'
      : 'nordic-card rounded-[22px] p-4 sm:p-5 space-y-3';
    const titleCls = isOnboarding ? 'text-sm font-bold text-white' : 'text-xs sm:text-sm font-semibold pt-ink';
    const bodyCls = isOnboarding ? 'text-[11px] text-white/70 leading-relaxed' : 'text-[11px] pt-ink-2 leading-relaxed';
    const mutedCls = isOnboarding ? 'text-[11px] text-white/60 leading-relaxed' : 'text-[11px] pt-ink-3 leading-relaxed';
    const strongCls = isOnboarding ? 'text-white/90 font-semibold' : 'pt-ink font-semibold';

    return (
      <>
        <section className={wrapperCls}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className={`${titleCls} flex items-center gap-1.5 flex-wrap`}>
                <span>{tr('Android-app (APK)', 'Android app (APK)')}</span>
                <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/10 pt-ink-2">
                  {tr('Valfritt', 'Optional')}
                </span>
              </div>
              <p className={`${bodyCls} mt-1`}>
                {isOnboarding
                  ? tr(
                      'Webbappen fungerar direkt som den är. Du kan prova här först och installera Android-appen när som helst senare under Inställningar → Data.',
                      'The web app works right away. You can try it here first and install the Android app anytime later under Settings → Data.'
                    )
                  : tr(
                      'Installera Android-appen (APK) direkt på din Android-telefon om du vill ha fullt bakgrundsstöd under passen.',
                      'Install the Android app (APK) directly on your Android phone for full background support during workouts.'
                    )}
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-[0.12em] pt-ink-3">
              {tr('APK-fördelar', 'APK benefits')}
            </div>
            <ul className={`space-y-1.5 ${bodyCls} pl-0.5`}>
              <li className="flex items-start gap-2">
                <span className="text-emerald-400 font-bold shrink-0">✓</span>
                <span>
                  <span className={strongCls}>{tr('Släckt skärm & bakgrund:', 'Screen-off & background:')}</span>{' '}
                  {tr(
                    'timers, ljud, röstcoach och pulszonvarningar fortsätter köra även när skärmen är låst eller du byter app.',
                    'timers, audio, voice coach, and HR zone alerts keep running even when the screen is locked or you switch apps.'
                  )}
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-emerald-400 font-bold shrink-0">✓</span>
                <span>
                  <span className={strongCls}>{tr('Stabilare Bluetooth-puls:', 'More reliable Bluetooth HR:')}</span>{' '}
                  {tr(
                    'direkt BLE-anslutning till pulsband/klocka med bakgrundsinspelning av puls och HRV.',
                    'native BLE connection to your HR strap/watch with background recording of pulse and HRV.'
                  )}
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-emerald-400 font-bold shrink-0">✓</span>
                <span>
                  <span className={strongCls}>{tr('Extra dataskydd:', 'Extra data safety:')}</span>{' '}
                  {tr(
                    'din träningsdata speglas automatiskt till telefonens interna lagring.',
                    'your workout data is automatically mirrored to device storage.'
                  )}
                </span>
              </li>
            </ul>
          </div>

          <div className="rounded-[14px] pt-pill-sand px-3 py-2.5 text-[11px] leading-relaxed">
            <span className="font-semibold">
              {tr('Bra att veta om din data:', 'Good to know about your data:')}
            </span>{' '}
            {tr(
              'All data lagras lokalt på din enhet utan konto eller moln (det enda undantaget är om du själv aktiverar valfri AI-import med egen Google Gemini-nyckel).',
              'All data is stored locally on your device with no account or cloud (the only exception is if you actively use optional AI import with your own Google Gemini key).'
            )}{' '}
            {isOnboarding
              ? tr(
                  'Webbläsaren och Android-appen lagrar data separat. Om du testar i webbläsaren först och byter till Android-appen senare: spara en säkerhetskopia under Inställningar → Data och importera den i Android-appen så följer all historik med.',
                  'Your browser and the Android app store data separately. If you try the browser first and switch to the Android app later: export a backup under Settings → Data and import it inside the Android app to bring all your history with you.'
                )
              : tr(
                  'Webbläsaren och Android-appen lagrar data separat. För att ta med din nuvarande data: tryck på Exportera säkerhetskopia ovanför, installera APK:n och välj Importera säkerhetskopia inne i Android-appen.',
                  'Your browser and the Android app store data separately. To keep your current data: tap Export backup above, install the APK, and choose Import backup inside the Android app.'
                )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => setShowGuide(true)}
              className="pt-btn-fjord inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[12px] text-[11px] font-bold active:scale-95 transition-all"
            >
              <span>{tr('Installera Android-app (.apk)', 'Install Android app (.apk)')}</span>
            </button>
            <span className={mutedCls}>
              {tr('Endast för Android · helt gratis', 'Android only · free')}
            </span>
          </div>
          {!isOnboarding && (
            <div className="pt-1 border-t border-white/10">
              <button
                type="button"
                onClick={() => setShowChangelog(v => !v)}
                aria-expanded={showChangelog}
                className="w-full py-1.5 flex items-center justify-between text-[11px] font-semibold pt-ink-2 hover:pt-ink transition-colors"
              >
                <span>{tr('Ändringslogg (APK & webb)', 'Changelog (APK & web)')}</span>
                <span>{showChangelog ? '▴' : '▾'}</span>
              </button>
              {showChangelog && <ChangelogAccordion />}
            </div>
          )}
        </section>

        {showGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
            onClick={() => setShowGuide(false)}
          >
            <div
              ref={guideDialogRef}
              tabIndex={-1}
              role="dialog"
              aria-modal="true"
              aria-labelledby="android-guide-title"
              className="nordic-card w-full max-w-md rounded-[24px] p-5 space-y-4 max-h-[88vh] overflow-y-auto scrollbar-hide text-left shadow-2xl border border-white/10 outline-none"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-[0.12em] pt-eyebrow-cardio">
                    {tr('Installationsguide · Android', 'Install guide · Android')}
                  </div>
                  <h2 id="android-guide-title" className="text-base font-bold pt-ink mt-0.5">
                    {tr('Så installerar du APK-appen', 'How to install the APK app')}
                  </h2>
                </div>
                <button
                  type="button"
                  aria-label={tr('Stäng', 'Close')}
                  onClick={() => setShowGuide(false)}
                  className="w-8 h-8 rounded-full hover:bg-white/10 pt-ink-3 text-sm flex items-center justify-center shrink-0 transition-colors"
                >✕</button>
              </div>

              <div className="space-y-2 text-[11.5px] pt-ink-2 leading-relaxed">
                <p>
                  {tr(
                    'PosturePacer är ett oberoende projekt och distribueras direkt härifrån istället för via Google Play. Därför visar Android alltid sina standardfrågor vid installation av fristående APK-filer — det betyder inte att något är fel med filen.',
                    'PosturePacer is an independent project distributed directly from here rather than through Google Play. Because of that, Android always shows its standard prompts for standalone APK files — this is normal and does not mean anything is wrong with the file.'
                  )}
                </p>
                <div className="rounded-[12px] bg-white/[0.04] border border-white/10 px-3 py-2 text-[11px] pt-ink-2 leading-relaxed">
                  <span className="pt-ink font-semibold">{tr('Vad APK:n gör:', 'What the APK does:')}</span>{' '}
                  {tr(
                    'Det är en liten app (~0,2 MB) som enbart laddar den här webbappen och lägger till bakgrundstimer och Bluetooth-puls. Inga annonser, ingen spårning och ingen molnsynk — den ber bara om notiser och Bluetooth om du själv väljer det.',
                    'It is a lightweight app (~0.2 MB) that simply loads this web app and adds background timers and Bluetooth HR. No ads, no tracking, and no cloud sync — it only asks for notifications and Bluetooth if you choose to use them.'
                  )}
                </div>
              </div>

              <ol className="space-y-2.5 text-[11.5px] pt-ink-2 leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full pt-pill-fjord text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">1</span>
                  <span>
                    <span className="pt-ink font-semibold">{tr('Ladda ner filen:', 'Download the file:')}</span>{' '}
                    {tr(
                      'Tryck på knappen nedan. Webbläsare visar normalt en generell kontrollfråga för alla .apk-filer — bekräfta nedladdningen om den dyker upp.',
                      'Tap the button below. Browsers normally show a generic confirmation for any .apk file — confirm the download if prompted.'
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full pt-pill-fjord text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">2</span>
                  <span>
                    <span className="pt-ink font-semibold">{tr('Godkänn installation från webbläsaren:', 'Allow installation from your browser:')}</span>{' '}
                    {tr(
                      'Öppna posturepacer.apk. Första gången ber Android dig tillåta din webbläsare att installera appar ("Tillåt från denna källa" / "Installera okända appar", exakta ord skiljer sig mellan Samsung, Pixel m.fl.). Du kan stänga av den behörigheten igen efteråt om du vill.',
                      'Open posturepacer.apk. The first time, Android asks you to let your browser install apps ("Allow from this source" / "Install unknown apps", exact wording varies between Samsung, Pixel, etc.). You can turn that permission off again afterwards if you prefer.'
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full pt-pill-fjord text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">3</span>
                  <span>
                    <span className="pt-ink font-semibold">{tr('Installera & öppna:', 'Install & open:')}</span>{' '}
                    {tr(
                      'Tryck på "Installera" (Play Protect kan fråga extra första gången eftersom appen inte ligger på Google Play). Öppna sedan PosturePacer från hemskärmen.',
                      'Tap "Install" (Play Protect may ask for confirmation the first time since the app is not on Google Play). Then open PosturePacer from your home screen.'
                    )}
                  </span>
                </li>
              </ol>

              <p className="text-[11px] pt-ink-3 leading-relaxed">
                {tr(
                  'Känner du dig tveksam? Det går precis lika bra att avbryta och använda webbappen direkt i webbläsaren.',
                  'Not sure? You are always welcome to cancel and use the web app right in your browser instead.'
                )}
              </p>

              <div className="space-y-2 pt-1">
                <a
                  href={ANDROID_APK_URL}
                  download="posturepacer.apk"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="pt-btn-fjord w-full py-3 rounded-[14px] text-xs font-bold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all"
                >
                  <span>⬇</span>
                  <span>{tr('Ladda ner posturepacer.apk', 'Download posturepacer.apk')}</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setShowGuide(false);
                    if (isOnboarding && onContinueWeb) onContinueWeb();
                  }}
                  className="pt-btn-soft w-full py-2.5 rounded-[14px] text-[11px] font-semibold active:scale-[0.98] transition-all"
                >
                  {isOnboarding && onContinueWeb
                    ? tr('Avbryt · fortsätt i webbläsaren', 'Cancel · continue in browser')
                    : tr('Avbryt', 'Cancel')}
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  // ---------- ORIGINALPROTOKOLL & KÄLLOR (FÖR ANVÄNDARE & VÅRDPERSONAL) ----------
  const PROTOCOL_LINKS = {
    adapt: {
      url: 'https://medicine.utah.edu/neurology/research/autonomic/projects/adapt',
      titleSv: 'Utah ADaPT Program (University of Utah Health)',
      titleEn: 'Utah ADaPT Program (University of Utah Health)',
      descSv: 'Officiell projektsida med aktuell Provider Manual för läkare och fysioterapeuter.',
      descEn: 'Official project page with the latest Provider Manual for physicians and physiotherapists.'
    },
    chop: {
      url: 'https://www.dysautonomiainternational.org/pdf/CHOP_Modified_Dallas_POTS_Exercise_Program.pdf',
      titleSv: 'CHOP Modified Dallas POTS Exercise Program (PDF)',
      titleEn: 'CHOP Modified Dallas POTS Exercise Program (PDF)',
      descSv: 'Offentligt publicerat 8-månadersschema (via Dysautonomia International).',
      descEn: 'Publicly published 8-month schedule (via Dysautonomia International).'
    }
  };

  function ProtocolReferencesCard({ compact = false, defaultOpen = false, highlight = null, className = '' }) {
    const [open, setOpen] = useState(!compact || !!defaultOpen);
    const items = highlight === 'chop'
      ? [PROTOCOL_LINKS.chop, PROTOCOL_LINKS.adapt]
      : [PROTOCOL_LINKS.adapt, PROTOCOL_LINKS.chop];

    const body = (
      <div className={compact ? 'mt-2 rounded-[14px] bg-white/[0.03] border border-white/10 p-3 space-y-2.5 text-[11px] text-white/65 leading-relaxed text-left' : 'space-y-2.5 text-[11.5px] text-white/65 leading-relaxed text-left'}>
        <p>
          <strong className="text-white/90">{tr('Digital anpassning — inte en exakt kopia.', 'Digital adaptation — not an exact copy.')}</strong>{' '}
          {tr(
            'PosturePacer är ett oberoende friskvårds- och timerverktyg för positionsanpassad träning med valfria mallar inspirerade av CHOP och Utah ADaPT, utan koppling till eller godkännande från Children\'s Hospital of Philadelphia, University of Utah eller Intermountain Health. Appen lägger bland annat till inbyggd vilopulstimer, valfria loggbaserade påminnelser, Pacing-läge och styrkepass — visa gärna originalprotokollen nedan för din läkare eller fysioterapeut.',
            'PosturePacer is an independent low-gravity, posture-paced workout and timer tool offering optional templates inspired by CHOP and Utah ADaPT, with no affiliation with or endorsement from Children\'s Hospital of Philadelphia, University of Utah, or Intermountain Health. The app adds a built-in resting HR timer, optional log-based reminders, Pacing mode, and strength workouts — feel free to share the original protocols below with your doctor or physiotherapist.'
          )}
        </p>
        <div className="space-y-1.5">
          {items.map((item) => (
            <a
              key={item.url}
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="block rounded-[12px] bg-slate-950/45 border border-white/10 hover:border-sky-400/40 hover:bg-white/[0.06] px-3 py-2 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-sky-200 leading-snug">
                  {tr(item.titleSv, item.titleEn)}
                </span>
                <span className="text-[10px] text-sky-300/80 shrink-0" aria-hidden="true">↗</span>
              </div>
              <div className="text-[10px] text-white/50 mt-0.5 leading-snug">
                {tr(item.descSv, item.descEn)}
              </div>
            </a>
          ))}
        </div>
      </div>
    );

    if (compact) {
      return (
        <div className={className}>
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(v => !v)}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-[12px] bg-white/[0.04] border border-white/10 text-[10.5px] font-bold text-white/75 hover:bg-white/[0.08] transition-colors text-left"
          >
            <span>{tr('Originalprotokoll & källor (visa för vårdpersonal)', 'Original protocols & sources (share with clinicians)')}</span>
            <span className="text-white/45 shrink-0">{open ? tr('Dölj ▲', 'Hide ▲') : tr('Visa ▼', 'Show ▼')}</span>
          </button>
          {open && body}
        </div>
      );
    }

    return (
      <section className={`glass-card p-5 sm:p-6 rounded-[22px] sm:rounded-[24px] space-y-2.5 ${className}`}>
        <div className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-white/55">
          {tr('Originalprotokoll & källor (för dig & vårdpersonal)', 'Original protocols & sources (for you & clinicians)')}
        </div>
        {body}
      </section>
    );
  }

  const RPE_INFO_LEVELS = [
    {
      min: 0, max: 0, range: '0', dot: 'bg-slate-400',
      svTitle: 'Vila',
      svDesc: 'Som att ligga eller sitta helt stilla. Ingen ansträngning alls.',
      enTitle: 'Rest',
      enDesc: 'Like lying or sitting completely still. No effort at all.'
    },
    {
      min: 1, max: 2, range: '1–2', dot: 'bg-teal-400',
      svTitle: 'Mycket lätt',
      svDesc: 'Lugn rörelse och helt normal andning. Du kan prata helt obehindrat eller sjunga.',
      enTitle: 'Very light',
      enDesc: 'Gentle movement and normal breathing. You can talk effortlessly or sing.'
    },
    {
      min: 3, max: 4, range: '3–4', dot: 'bg-emerald-400',
      svTitle: 'Lätt till måttligt',
      svDesc: 'Du känner att du rör på dig och andas lite djupare, men kan prata i hela meningar utan att flåsa.',
      enTitle: 'Light to moderate',
      enDesc: 'You feel yourself working and breathing slightly deeper, yet can speak in full sentences comfortably.'
    },
    {
      min: 5, max: 6, range: '5–6', dot: 'bg-amber-400',
      svTitle: 'Lite hårt',
      svDesc: 'Tydligt märkbar ansträngning och djupare andning. Du kan säga korta meningar, men vill helst inte småprata.',
      enTitle: 'Somewhat hard',
      enDesc: 'Noticeably challenging with deeper breathing. You can speak in short sentences, though chatting feels harder.'
    },
    {
      min: 7, max: 8, range: '7–8', dot: 'bg-orange-400',
      svTitle: 'Mycket hårt',
      svDesc: 'Tung och flåsig ansträngning. Du orkar bara säga enstaka ord mellan andetagen.',
      enTitle: 'Very hard',
      enDesc: 'Heavy effort and brisk breathing. You can only say a few words at a time between breaths.'
    },
    {
      min: 9, max: 10, range: '9–10', dot: 'bg-rose-400',
      svTitle: 'Nära max / maximalt',
      svDesc: 'Hårdast tänkbara ansträngning — går bara att hålla en kort stund, inget utrymme att prata.',
      enTitle: 'Near-max / maximal',
      enDesc: 'Hardest effort imaginable — only sustainable briefly, no ability to talk.'
    }
  ];

  function RpeInfoModal({ open, onClose, lo = null, hi = null, color = 'emerald' }) {
    const dialogRef = useRef(null);
    useDialogA11y(open, onClose, dialogRef);

    if (!open) return null;
    const isEn = !!(window.I18N && window.I18N.isEn());
    const hasTarget = lo != null && hi != null;
    const targetLabel = hasTarget ? (lo === hi ? `${lo}/10` : `${lo}–${hi}/10`) : null;
    const c = (color && COLORS[color]) || COLORS.emerald;

    return (
      <div
        className="pt-modal-scrim fixed inset-0 z-[95] flex items-center justify-center p-4 backdrop-blur-sm"
        onClick={onClose}
      >
        <div
          ref={dialogRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label={tr('Vad betyder RPE (0–10)?', 'What does RPE (0–10) mean?')}
          onClick={(e) => e.stopPropagation()}
          className="nordic-hero w-full max-w-sm max-h-[86vh] rounded-[24px] shadow-2xl flex flex-col overflow-hidden text-left outline-none"
        >
          <div className="flex items-start justify-between gap-2 px-5 pt-5 pb-3 border-b border-white/10 shrink-0">
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-widest pt-ink-3">{tr('Grad av utmaning', 'Perceived effort')}</div>
              <h2 className="text-sm font-bold pt-ink mt-0.5">{tr('Vad betyder RPE (0–10)?', 'What does RPE (0–10) mean?')}</h2>
            </div>
            <button
              type="button"
              aria-label={tr('Stäng', 'Close')}
              onClick={onClose}
              className="w-7 h-7 rounded-full bg-white/5 hover:bg-white/15 pt-ink-2 hover:pt-ink flex items-center justify-center text-xs transition-colors shrink-0"
            >✕</button>
          </div>

          <div className="p-5 overflow-y-auto scrollbar-hide space-y-3">
            <p className="text-[11.5px] pt-ink-2 leading-relaxed">
              {tr(
                'RPE (Rating of Perceived Exertion) är en enkel 0–10-skala för hur ansträngande aktiviteten känns i kroppen och andningen just nu — från vila (0) till max (10).',
                'RPE (Rating of Perceived Exertion) is a simple 0–10 scale for how hard an activity feels in your body and breathing right now — from rest (0) to max (10).'
              )}
            </p>

            {targetLabel && (
              <div className={`rounded-[12px] px-3 py-2 border flex items-center justify-between gap-2 ${c.bg} ${c.border}`}>
                <span className="text-[10.5px] font-semibold pt-ink-2">{tr('Riktvärde just nu', 'Current target')}</span>
                <span className={`text-[11px] font-mono font-bold ${c.text}`}>RPE {targetLabel}</span>
              </div>
            )}

            <div className="space-y-1.5">
              {RPE_INFO_LEVELS.map((lvl) => {
                const isActive = hasTarget && hi >= lvl.min && lo <= lvl.max;
                return (
                  <div
                    key={lvl.range}
                    className={`rounded-[12px] px-3 py-2 border transition-colors ${isActive ? `${c.bg} ${c.border}` : 'pt-surface-soft border-white/[0.06]'}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${lvl.dot}`} aria-hidden="true" />
                        <span className="text-[11.5px] font-bold pt-ink truncate">{isEn ? lvl.enTitle : lvl.svTitle}</span>
                      </div>
                      <span className={`text-[10.5px] font-mono font-bold shrink-0 ${isActive ? c.text : 'pt-ink-2'}`}>{lvl.range}</span>
                    </div>
                    <p className="text-[10.5px] pt-ink-2 leading-snug mt-1">{isEn ? lvl.enDesc : lvl.svDesc}</p>
                  </div>
                );
              })}
            </div>

            <p className="text-[10px] pt-ink-3 leading-relaxed pt-1">
              {tr(
                'RPE är en personlig och ungefärlig uppskattning för allmänt välbefinnande — inte medicinsk rådgivning. Anpassa alltid tempot efter dagsform och hur kroppen känns, och sänk eller avbryt om något känns obehagligt.',
                'RPE is a personal, approximate guide for general wellness — not medical advice. Always adjust your pace to how you feel today, and ease off or stop if anything feels uncomfortable.'
              )}
            </p>
          </div>

          <div className="px-5 pb-5 pt-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 rounded-[14px] glass-primary text-white text-[11px] font-black uppercase tracking-widest active:scale-[0.98] transition-all"
            >{tr('Förstått', 'Got it')}</button>
          </div>
        </div>
      </div>
    );
  }

  window.ChopUI = Object.assign(window.ChopUI || {}, {
    useLang, tr, LangToggle,
    THEMES, getTheme, setTheme, useTheme, ThemePicker,
    COLORS, BTN_PRIMARY, BTN_SECONDARY, BTN_GHOST, ICONS, HERO_TONES,
    CARDIO_TIMING_BOUNDS, RING_TONES, TIMER_KEY, ROUTINE_PLAYER_KEY,
    fmt, fmtDate, posLabel, BackIcon, Icon, formatShortDate, downloadText, useScreenWakeLock,
    useDialogA11y, askConfirm, ConfirmHost, GearButton, StepperRow, QuickSettingsModal, LoadLogModal,
    FlowHeader, FlowHero, Notice, ChoiceGroup, SourcesDisclosure, ExerciseRing,
    StrengthLevelSlider, BackupReminder, BackupSettingsSection, AppUpdateBanner, AndroidAppCard,
    PROTOCOL_LINKS, ProtocolReferencesCard, RPE_INFO_LEVELS, RpeInfoModal
  });
})();
