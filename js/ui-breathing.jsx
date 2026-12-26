/*
 * Andnings- & HRV-biofeedback-UI: resonanstest (RFA), mekanikträning, akuta POTS-doser,
 * eget tempo, mjuk sinuspacer med ögon-stängda ljud/haptik samt Zen-/biofeedbackläge.
 * Kräver js/breathing-dsp.js, js/breathing-protocols.js, js/ui-shared.jsx och js/ui-hr.jsx före i index.html.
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

  const POSTURE_OPTS = [
    { value: 'supine',   sv: 'Liggande',    en: 'Supine',       hintSv: 'Rekommenderas', hintEn: 'Recommended' },
    { value: 'reclined', sv: 'Halvsittande', en: 'Reclined',     hintSv: 'Skonsamt',      hintEn: 'Gentle' },
    { value: 'seated',   sv: 'Sittande',    en: 'Seated',       hintSv: 'Upprätt',       hintEn: 'Upright' },
    { value: 'standing', sv: 'Stående',     en: 'Standing',     hintSv: 'Upprätt',       hintEn: 'Upright' }
  ];

  function postureLabel(p) {
    const found = POSTURE_OPTS.find(o => o.value === p);
    return found ? tr(found.sv, found.en) : p;
  }

  function formatPaceShort(pace) {
    if (!pace) return '6.0 /min';
    if (pace.pattern === 'cyclic_sigh') {
      return `${pace.inhaleSec}+${pace.inhale2Sec}s / ${pace.exhaleSec}s`;
    }
    const parts = [`${pace.inhaleSec}s`];
    if (pace.holdInSec > 0) parts.push(`${pace.holdInSec}s`);
    parts.push(`${pace.exhaleSec}s`);
    if (pace.holdOutSec > 0) parts.push(`${pace.holdOutSec}s`);
    return `${Number(pace.bpm).toFixed(pace.bpm % 1 === 0 ? 1 : (Math.round(pace.bpm * 4) % 2 === 1 ? 2 : 1))} /min (${parts.join(' · ')})`;
  }

  function formatBpmNum(val) {
    const n = Number(val);
    if (!isFinite(n)) return '6.0';
    const q = Math.round(n * 4);
    if (q % 4 === 0) return n.toFixed(1);
    if (q % 2 === 0) return n.toFixed(1);
    return n.toFixed(2);
  }

  const AUDIO_MODES = [
    { id: 'chime',        sv: 'Klang',      en: 'Chime',        descSv: 'Mjuk ton vid vändning',   descEn: 'Soft chime on turns' },
    { id: 'bowl',         sv: 'Klangskål',  en: 'Singing bowl', descSv: 'Djup varm klangskål',     descEn: 'Warm resonant singing bowl' },
    { id: 'breath_tone',  sv: 'Klangmatta', en: 'Ambient pad',  descSv: 'Varm cello- & harpaklang', descEn: 'Warm cello & harp pad' },
    { id: 'off',          sv: 'Tyst',       en: 'Silent',       descSv: 'Endast cirkel / haptik',  descEn: 'Visual / haptics only' }
  ];

  function isContinuousAudioMode(mode) {
    return mode === 'breath_tone' || mode === 'human_breath' || mode === 'ocean';
  }

  function audioModeLabel(mode) {
    const found = AUDIO_MODES.find(m => m.id === mode);
    return found ? tr(found.sv, found.en) : tr('Klang', 'Chime');
  }

  function nextAudioMode(mode) {
    const idx = AUDIO_MODES.findIndex(m => m.id === mode);
    return AUDIO_MODES[(idx + 1 + AUDIO_MODES.length) % AUDIO_MODES.length].id;
  }

  function AudioModePicker({ value, onChange, breathingVolume, onChangeVolume, onPreviewVolume, variant = 'card', pillClassName = '' }) {
    const [open, setOpen] = useState(false);
    const audioDialogRef = useRef(null);
    useDialogA11y(open, () => setOpen(false), audioDialogRef);
    const activeMode = AUDIO_MODES.find(m => m.id === value) || AUDIO_MODES[0];
    const hasVol = typeof onChangeVolume === 'function';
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

  // ---------- MJUK WEB AUDIO-SYNTH FÖR ÖGON-STÄNGD ANDNING ----------
  function createBreathAudio() {
    let ctx = null;
    let activeContMode = null;

    // Andningston (sinus)
    let toneOsc = null;
    let toneGain = null;

    // Delad sömlös rosa-brusbuffer (4 s) för mänsklig andning & havsvåg
    let pinkBuffer = null;

    // Mänsklig andning (3 parallella vokaltrakt-formanter + varmt lågpassfilter)
    let hbSrc = null;
    let hbF1 = null;
    let hbF2 = null;
    let hbF3 = null;
    let hbG1 = null;
    let hbG2 = null;
    let hbG3 = null;
    let hbLow = null;
    let hbMaster = null;

    // Havsvåg (3-lagers stereo: djup underdyning + rullande vågkropp + mjukt strandskum vid krönet)
    let ocSrc = null;
    let ocDeep = null;
    let ocDeepGain = null;
    let ocLp = null;
    let ocLpGain = null;
    let ocFoam = null;
    let ocFoamGain = null;
    let ocWarm = null;
    let ocMaster = null;

    let limiter = null;
    const stopTimers = new Set();

    function scheduleStop(fn, ms) {
      const id = setTimeout(() => {
        stopTimers.delete(id);
        try { fn(); } catch (e) {}
      }, ms);
      stopTimers.add(id);
      return id;
    }

    function getCtx() {
      if (typeof window === 'undefined') return null;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!ctx) ctx = new AC();
      if (ctx.state === 'suspended') {
        try { ctx.resume(); } catch (e) {}
      }
      return ctx;
    }

    function getOutputNode(c) {
      if (limiter && limiter.context === c) return limiter;
      try {
        const comp = c.createDynamicsCompressor();
        comp.threshold.setValueAtTime(-2.0, c.currentTime);
        comp.knee.setValueAtTime(6, c.currentTime);
        comp.ratio.setValueAtTime(6, c.currentTime);
        comp.attack.setValueAtTime(0.005, c.currentTime);
        comp.release.setValueAtTime(0.12, c.currentTime);
        comp.connect(c.destination);
        limiter = comp;
        return comp;
      } catch (e) {
        return c.destination;
      }
    }

    function boostVol(vol) {
      if (vol <= 0.005) return 0;
      if (vol <= 1) return vol;
      return Math.pow(vol, 1.45);
    }

    // ElevenLabs SFX v3 ljudklipp för Klangmatta (chime & bowl är ren Web Audio-synth)
    const SAMPLE_BASE = 'assets/audio/breathing/cues/';
    const SAMPLE_URLS = {
      pad_inhale: SAMPLE_BASE + 'pad_inhale.mp3',
      pad_exhale: SAMPLE_BASE + 'pad_exhale.mp3'
    };
    const MODE_SAMPLE_KEYS = {
      breath_tone: ['pad_inhale', 'pad_exhale']
    };
    const sampleCache = {};
    const samplePromises = {};
    let contSampleSrc = null;
    let contSampleGain = null;
    let contSamplePhaseKey = null;

    function loadSampleKey(key) {
      if (sampleCache[key]) return Promise.resolve(sampleCache[key]);
      if (samplePromises[key]) return samplePromises[key];
      const url = SAMPLE_URLS[key];
      const c = getCtx();
      if (!url || !c || typeof fetch !== 'function') return Promise.resolve(null);
      samplePromises[key] = fetch(url)
        .then(r => (r.ok ? r.arrayBuffer() : null))
        .then(ab => (ab ? c.decodeAudioData(ab.slice(0)) : null))
        .then(buf => {
          if (buf) sampleCache[key] = buf;
          return buf;
        })
        .catch(() => null);
      return samplePromises[key];
    }

    function ensureModeSamples(mode) {
      const keys = MODE_SAMPLE_KEYS[mode];
      if (!keys) return Promise.resolve();
      return Promise.all(keys.map(loadSampleKey));
    }

    function stopContSample(fadeSec = 0.28, resetPhase = true) {
      try {
        if (contSampleGain && ctx) {
          const t = ctx.currentTime;
          if (typeof contSampleGain.gain.cancelAndHoldAtTime === 'function') {
            contSampleGain.gain.cancelAndHoldAtTime(t);
          } else {
            contSampleGain.gain.cancelScheduledValues(t);
          }
          contSampleGain.gain.setTargetAtTime(0.0001, t, Math.max(0.04, fadeSec / 4));
        }
        if (contSampleSrc && ctx) {
          const oldSrc = contSampleSrc;
          try { oldSrc.stop(ctx.currentTime + fadeSec + 0.15); } catch (e) {}
        }
      } catch (e) {}
      contSampleSrc = null;
      contSampleGain = null;
      if (resetPhase) contSamplePhaseKey = null;
    }

    function sampleGainFor(vol) {
      if (vol <= 0.005) return 0;
      if (vol <= 1) return Math.max(0.01, vol * 0.65);
      return Math.min(1.2, 0.65 + ((vol - 1) / 4.0) * 0.55);
    }

    function playSampleBuffer(key, vol, fadeInSec = 0.25, asContinuous = false) {
      const buf = sampleCache[key];
      if (!buf || vol <= 0.005) return false;
      const c = getCtx();
      if (!c) return false;
      try {
        if (asContinuous) stopContSample(0.28, false);
        const src = c.createBufferSource();
        src.buffer = buf;
        const gain = c.createGain();
        const t = c.currentTime;
        const targetGain = sampleGainFor(vol);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.setTargetAtTime(targetGain, t, Math.max(0.04, fadeInSec / 3));
        src.connect(gain);
        gain.connect(getOutputNode(c));
        src.onended = () => {
          try { src.disconnect(); gain.disconnect(); } catch (e) {}
          if (asContinuous && contSampleSrc === src) {
            contSampleSrc = null;
            contSampleGain = null;
          }
        };
        if (asContinuous) {
          contSampleSrc = src;
          contSampleGain = gain;
        }
        src.start(t);
        return true;
      } catch (e) {
        return false;
      }
    }

    function getPinkBuffer(c) {
      if (pinkBuffer && pinkBuffer.sampleRate === c.sampleRate) return pinkBuffer;
      const sr = c.sampleRate;
      const len = Math.floor(sr * 9.0);
      const buf = c.createBuffer(2, len, sr);
      const fade = Math.min(Math.floor(sr * 0.25), Math.floor(len / 8));
      // Oberoende stereo-kanaler med Paul Kellets 7-poliga rosa-brusfilter för naturlig rymd
      for (let ch = 0; ch < 2; ch++) {
        const data = buf.getChannelData(ch);
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.96900 * b2 + white * 0.1538520;
          b3 = 0.86650 * b3 + white * 0.3104856;
          b4 = 0.55000 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.0168980;
          const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
          b6 = white * 0.115926;
          data[i] = Math.max(-0.98, Math.min(0.98, pink));
        }
        for (let i = 0; i < fade; i++) {
          const w = i / fade;
          const tailIdx = len - fade + i;
          data[tailIdx] = data[tailIdx] * (1 - w) + data[i] * w;
        }
      }
      pinkBuffer = buf;
      return buf;
    }

    function stopSineTone() {
      try {
        const oldGain = toneGain;
        const oldOsc = toneOsc;
        if (oldGain && ctx) {
          const t = ctx.currentTime;
          oldGain.gain.cancelScheduledValues(t);
          oldGain.gain.setTargetAtTime(0.0001, t, 0.06);
        }
        if (oldOsc || oldGain) {
          scheduleStop(() => {
            try { if (oldOsc) { oldOsc.stop(); oldOsc.disconnect(); } } catch (e) {}
            try { if (oldGain) oldGain.disconnect(); } catch (e) {}
          }, 220);
        }
      } catch (e) {}
      toneOsc = null;
      toneGain = null;
    }

    function stopHumanBreath() {
      try {
        const oldMaster = hbMaster;
        const oldSrc = hbSrc;
        if (oldMaster && ctx) {
          const t = ctx.currentTime;
          oldMaster.gain.cancelScheduledValues(t);
          oldMaster.gain.setTargetAtTime(0.0001, t, 0.07);
        }
        if (oldSrc || oldMaster) {
          scheduleStop(() => {
            try { if (oldSrc) { oldSrc.stop(); oldSrc.disconnect(); } } catch (e) {}
            try { if (oldMaster) oldMaster.disconnect(); } catch (e) {}
          }, 260);
        }
      } catch (e) {}
      hbSrc = null; hbF1 = null; hbF2 = null; hbF3 = null;
      hbG1 = null; hbG2 = null; hbG3 = null; hbLow = null; hbMaster = null;
    }

    function stopOcean() {
      try {
        const oldMaster = ocMaster;
        const oldSrc = ocSrc;
        if (oldMaster && ctx) {
          const t = ctx.currentTime;
          oldMaster.gain.cancelScheduledValues(t);
          oldMaster.gain.setTargetAtTime(0.0001, t, 0.12);
        }
        if (oldSrc || oldMaster) {
          scheduleStop(() => {
            try { if (oldSrc) { oldSrc.stop(); oldSrc.disconnect(); } } catch (e) {}
            try { if (oldMaster) oldMaster.disconnect(); } catch (e) {}
          }, 340);
        }
      } catch (e) {}
      ocSrc = null; ocDeep = null; ocDeepGain = null;
      ocLp = null; ocLpGain = null; ocFoam = null; ocFoamGain = null; ocWarm = null; ocMaster = null;
    }

    function stopTone() {
      if (!activeContMode && !contSampleSrc && !toneOsc && !hbSrc && !ocSrc) return;
      stopContSample(0.20, true);
      stopSineTone();
      stopHumanBreath();
      stopOcean();
      activeContMode = null;
    }

    function playChime(phase, vol) {
      if (vol <= 0.005) return;
      const c = getCtx();
      if (!c) return;
      const v = Math.min(1.6, Math.max(0.02, vol * 0.45));
      const out = getOutputNode(c);
      const now = c.currentTime;
      // Varmt, mjukt lågregister (max ~294 Hz) med balanserad styrka så inandning känns lika lugn som utandning.
      const notes = phase === 'inhale'
        ? [[220.0, 0, 0.58, 0.88], [261.6, 0.16, 0.78, 0.72]]
        : phase === 'inhale2'
          ? [[293.7, 0, 0.45, 0.65]]
          : phase === 'exhale'
            ? [[261.6, 0, 0.52, 0.85], [196.0, 0.17, 0.85, 0.92]]
            : [];
      notes.forEach(([freq, delay, dur, ampMul = 1]) => {
        try {
          const osc = c.createOscillator();
          const gain = c.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + delay);
          gain.gain.setValueAtTime(0.0001, now + delay);
          gain.gain.linearRampToValueAtTime(v * ampMul, now + delay + 0.09);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
          osc.connect(gain);
          gain.connect(out);
          osc.onended = () => { try { osc.disconnect(); gain.disconnect(); } catch (e) {} };
          osc.start(now + delay);
          osc.stop(now + delay + dur + 0.04);
        } catch (e) {}
      });
    }

    // Djup varm klangskål stämd i ren kvint (G3 -> C3) med mjuka oktav-/kvintövertoner (helt utan tritonus).
    function playBowl(phase, vol) {
      if (vol <= 0.005) return;
      const c = getCtx();
      if (!c) return;
      const v = Math.min(1.5, Math.max(0.02, vol * 0.44));
      const out = getOutputNode(c);
      const now = c.currentTime;
      const partials = phase === 'inhale'
        ? [
            [196.0, 0, 3.4, 0.60, 0.14],    // G3 grundton
            [196.9, 0, 3.4, 0.42, 0.16],    // mjuk 0.9 Hz svävning
            [392.0, 0.01, 2.4, 0.18, 0.10], // G4 ren oktav (2×)
            [587.3, 0.02, 1.5, 0.06, 0.08]  // D5 ren kvint (3×)
          ]
        : phase === 'inhale2'
          ? [
              [293.7, 0, 1.5, 0.42, 0.08],  // D4 ren kvint över G3
              [294.6, 0, 1.5, 0.28, 0.09]
            ]
          : phase === 'exhale'
            ? [
                [130.8, 0, 3.9, 0.66, 0.16],    // C3 jordande grundton (G3 -> C3)
                [131.6, 0, 3.9, 0.46, 0.18],    // mjuk 0.8 Hz svävning
                [261.6, 0.01, 2.6, 0.18, 0.10], // C4 ren oktav (2×)
                [392.0, 0.02, 1.8, 0.07, 0.09]  // G4 delad kvint (3×)
              ]
            : [];
      partials.forEach(([freq, delay, dur, ampMul, attack]) => {
        try {
          const osc = c.createOscillator();
          const gain = c.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + delay);
          gain.gain.setValueAtTime(0.0001, now + delay);
          gain.gain.linearRampToValueAtTime(v * ampMul, now + delay + attack);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
          osc.connect(gain);
          gain.connect(out);
          osc.onended = () => { try { osc.disconnect(); gain.disconnect(); } catch (e) {} };
          osc.start(now + delay);
          osc.stop(now + delay + dur + 0.06);
        } catch (e) {}
      });
    }

    function playPhaseCue(mode, phase, vol) {
      if (mode === 'chime') playChime(phase, vol);
      else if (mode === 'bowl') playBowl(phase, vol);
    }

    function ensureHumanBreathGraph(c) {
      if (hbSrc && hbMaster) return true;
      try {
        const src = c.createBufferSource();
        src.buffer = getPinkBuffer(c);
        src.loop = true;

        const f1 = c.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 300; f1.Q.value = 1.5;
        const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 760; f2.Q.value = 1.8;
        const f3 = c.createBiquadFilter(); f3.type = 'lowpass';  f3.frequency.value = 950; f3.Q.value = 0.6;

        const g1 = c.createGain(); g1.gain.value = 0.72;
        const g2 = c.createGain(); g2.gain.value = 0.28;
        const g3 = c.createGain(); g3.gain.value = 0.0;

        const low = c.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 900; low.Q.value = 0.55;
        const master = c.createGain(); master.gain.setValueAtTime(0.0001, c.currentTime);

        src.connect(f1); f1.connect(g1); g1.connect(f3);
        src.connect(f2); f2.connect(g2); g2.connect(f3);
        f3.connect(low);
        low.connect(master);
        master.connect(getOutputNode(c));
        src.start();

        hbSrc = src; hbF1 = f1; hbF2 = f2; hbF3 = f3;
        hbG1 = g1; hbG2 = g2; hbG3 = g3; hbLow = low; hbMaster = master;
        return true;
      } catch (e) {
        stopHumanBreath();
        return false;
      }
    }

    function ensureOceanGraph(c) {
      if (ocSrc && ocMaster) return true;
      try {
        const src = c.createBufferSource();
        src.buffer = getPinkBuffer(c);
        src.loop = true;

        // Lager 1: Djup stilla underdyning (60–150 Hz) som ligger lugnt i botten hela tiden
        const deep = c.createBiquadFilter(); deep.type = 'lowpass'; deep.frequency.value = 135; deep.Q.value = 0.6;
        const deepGain = c.createGain(); deepGain.gain.value = 0.42;

        // Lager 2: Själva vågkroppen (150–490 Hz) som rullar in vid inandning och tillbaka vid utandning
        const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 210; lp.Q.value = 0.72;
        const lpGain = c.createGain(); lpGain.gain.value = 0.65;

        // Lager 3: Mjukt strandskum (950–1550 Hz) som blommar ut vid krönet och glider tillbaka på sanden
        const foam = c.createBiquadFilter(); foam.type = 'bandpass'; foam.frequency.value = 1250; foam.Q.value = 0.85;
        const foamGain = c.createGain(); foamGain.gain.value = 0.02;

        // Varm avrundning överst så havet aldrig blir vasst/brusigt
        const warm = c.createBiquadFilter(); warm.type = 'lowpass'; warm.frequency.value = 2100; warm.Q.value = 0.55;
        const master = c.createGain(); master.gain.setValueAtTime(0.0001, c.currentTime);

        src.connect(deep); deep.connect(deepGain); deepGain.connect(warm);
        src.connect(lp); lp.connect(lpGain); lpGain.connect(warm);
        src.connect(foam); foam.connect(foamGain); foamGain.connect(warm);
        warm.connect(master);
        master.connect(getOutputNode(c));
        src.start();

        ocSrc = src; ocDeep = deep; ocDeepGain = deepGain;
        ocLp = lp; ocLpGain = lpGain; ocFoam = foam; ocFoamGain = foamGain;
        ocWarm = warm; ocMaster = master;
        return true;
      } catch (e) {
        stopOcean();
        return false;
      }
    }

    function updateContinuous(mode, phase, orbScale, phaseProgress, vol) {
      if (activeContMode && activeContMode !== mode) {
        stopTone();
      }
      if (!isContinuousAudioMode(mode) || vol <= 0.005) {
        stopTone();
        return;
      }
      const c = getCtx();
      if (!c) return;
      activeContMode = mode;
      const t = c.currentTime;
      const u = Math.max(0, Math.min(1, isFinite(phaseProgress) ? phaseProgress : 0));

      // Använd ElevenLabs SFX v3-klipp för Mänsklig andning, Havsvåg & Klangmatta
      ensureModeSamples(mode);
      const prefix = mode === 'human_breath' ? 'breath' : mode === 'ocean' ? 'ocean' : mode === 'breath_tone' ? 'pad' : null;
      if (prefix && (sampleCache[prefix + '_inhale'] || sampleCache[prefix + '_exhale'])) {
        stopSineTone();
        stopHumanBreath();
        stopOcean();
        if (phase === 'hold_in' || phase === 'hold_out') {
          if (contSampleGain) {
            try { contSampleGain.gain.setTargetAtTime(0.0001, t, 0.14); } catch (e) {}
          }
          contSamplePhaseKey = `${mode}:${phase}`;
          return;
        }
        const sampleKey = (phase === 'inhale' || phase === 'inhale2') ? `${prefix}_inhale` : phase === 'exhale' ? `${prefix}_exhale` : null;
        if (sampleKey && sampleCache[sampleKey]) {
          const phaseSig = `${mode}:${phase}`;
          if (contSamplePhaseKey !== phaseSig) {
            contSamplePhaseKey = phaseSig;
            playSampleBuffer(sampleKey, vol, 0.35, true);
          } else if (contSampleGain) {
            try {
              contSampleGain.gain.setTargetAtTime(sampleGainFor(vol), t, 0.08);
            } catch (e) {}
          }
          return;
        }
      }

      if (mode === 'breath_tone') {
        if (phase === 'hold_out') {
          if (toneGain) {
            try { toneGain.gain.setTargetAtTime(0.0001, t, 0.14); } catch (e) {}
          }
          return;
        }
        if (!toneOsc || !toneGain) {
          try {
            const osc1 = c.createOscillator();
            const osc2 = c.createOscillator();
            const lp = c.createBiquadFilter();
            const gain = c.createGain();
            osc1.type = 'triangle';
            osc2.type = 'sine';
            osc1.frequency.setValueAtTime(130.81, t); // C3 varm grundton
            osc2.frequency.setValueAtTime(196.00, t); // G3 ren kvint
            lp.type = 'lowpass';
            lp.frequency.setValueAtTime(240, t);
            lp.Q.setValueAtTime(0.7, t);
            gain.gain.setValueAtTime(0.0001, t);
            osc1.connect(lp);
            osc2.connect(lp);
            lp.connect(gain);
            gain.connect(getOutputNode(c));
            osc1.start();
            osc2.start();
            toneOsc = {
              stop: () => { try { osc1.stop(); } catch (e) {} try { osc2.stop(); } catch (e) {} },
              disconnect: () => { try { osc1.disconnect(); osc2.disconnect(); lp.disconnect(); } catch (e) {} },
              _lp: lp
            };
            toneGain = gain;
          } catch (e) {
            toneOsc = null;
            toneGain = null;
            return;
          }
        }
        try {
          const cutoff = 210 + orbScale * 340; // mjuk filterandning utan sirenljud
          const targetAmp = Math.min(0.65, Math.max(0.015, vol * 0.32)) * (phase === 'hold_in' ? 0.65 : (0.28 + 0.72 * orbScale));
          if (toneOsc._lp) toneOsc._lp.frequency.setTargetAtTime(cutoff, t, 0.14);
          toneGain.gain.setTargetAtTime(targetAmp, t, 0.12);
        } catch (e) {}
        return;
      }

      if (mode === 'human_breath') {
        if (!ensureHumanBreathGraph(c)) return;
        try {
          // Varm och rofylld andning utan vasst white-noise-väs
          const baseGain = Math.min(5.5, Math.max(0.025, boostVol(vol) * 0.95));
          let vel = 0;
          let f1 = 280, f2 = 720, lowCut = 920;
          let g1 = 0.72, g2 = 0.28;

          if (phase === 'inhale') {
            vel = Math.pow(Math.sin(Math.PI * u), 1.45);
            f1 = 270 + u * 85;       // 270 -> 355 Hz (varm, mjuk näsresonans)
            f2 = 700 + u * 210;      // 700 -> 910 Hz (lätt luftflöde, inget vasst brus)
            lowCut = 1020;
            g1 = 0.70; g2 = 0.30;
          } else if (phase === 'inhale2') {
            vel = Math.pow(Math.sin(Math.PI * u), 1.3) * 0.75;
            f1 = 340 + u * 50;
            f2 = 860 + u * 120;
            lowCut = 1050;
            g1 = 0.66; g2 = 0.28;
          } else if (phase === 'exhale') {
            // Helt passiv, varm utandning utan plötsligt blås i början
            vel = Math.pow(Math.sin(Math.PI * u), 1.35) * (0.98 - 0.14 * u);
            f1 = 260 - u * 75;       // 260 -> 185 Hz (lugnt, varmt släpp)
            f2 = 620 - u * 190;      // 620 -> 430 Hz (mjuk, dov utandning)
            lowCut = 740;
            g1 = 0.80; g2 = 0.22;
          } else {
            vel = 0;
          }

          hbF1.frequency.setTargetAtTime(f1, t, 0.09);
          hbF2.frequency.setTargetAtTime(f2, t, 0.09);
          hbF3.frequency.setTargetAtTime(lowCut * 1.08, t, 0.09);
          hbG1.gain.setTargetAtTime(g1, t, 0.09);
          hbG2.gain.setTargetAtTime(g2, t, 0.09);
          hbLow.frequency.setTargetAtTime(lowCut, t, 0.10);
          hbMaster.gain.setTargetAtTime(Math.max(0.0001, vel * baseGain), t, 0.08);
        } catch (e) {}
        return;
      }

      if (mode === 'ocean') {
        if (!ensureOceanGraph(c)) return;
        try {
          const baseGain = Math.min(5.5, Math.max(0.035, boostVol(vol) * 1.10));
          let deepAmt = 0.36;
          let bodyCut = 175;
          let bodyAmt = 0.30;
          let foamFreq = 1100;
          let foamAmt = 0.012;
          let amp = 0.24;

          if (phase === 'inhale' || phase === 'inhale2') {
            // Vågen bygger upp sin djupa dyning lugnt in mot stranden
            const swell = Math.pow(orbScale, 0.9);
            deepAmt = 0.42 + swell * 0.34;
            bodyCut = 165 + swell * 335;       // 165 -> 500 Hz (varm, rund vattenkropp)
            bodyAmt = 0.32 + swell * 0.56;
            // Strandskummet vaknar mjukt först när vågen närmar sig krönet
            foamFreq = 1050 + swell * 480;
            foamAmt = 0.015 + Math.pow(orbScale, 2.6) * 0.13;
            amp = 0.32 + 0.68 * Math.sin(Math.PI * (0.14 + 0.72 * u));
          } else if (phase === 'hold_in') {
            deepAmt = 0.62;
            bodyCut = 420;
            bodyAmt = 0.65;
            foamFreq = 1420;
            foamAmt = 0.11;
            amp = 0.72;
          } else if (phase === 'exhale') {
            // Krönet bryter mjukt i början av utandningen och drar sig sedan silkeslent tillbaka över sanden
            const crestWash = Math.sin(Math.PI * Math.min(1, u * 1.35)) * Math.pow(Math.max(0, 1 - u), 0.75);
            deepAmt = 0.34 + orbScale * 0.32;
            bodyCut = 150 + Math.pow(orbScale, 0.85) * 330;
            bodyAmt = 0.22 + Math.pow(orbScale, 0.8) * 0.58;
            foamFreq = 980 + orbScale * 520;
            foamAmt = 0.012 + Math.max(0, crestWash) * 0.15;
            amp = 0.26 + 0.64 * Math.pow(orbScale, 0.7);
          } else {
            // Stilla horisontdyning under naturlig vila
            deepAmt = 0.38;
            bodyCut = 150;
            bodyAmt = 0.22;
            foamFreq = 980;
            foamAmt = 0.010;
            amp = 0.25;
          }

          ocDeepGain.gain.setTargetAtTime(deepAmt, t, 0.18);
          ocLp.frequency.setTargetAtTime(bodyCut, t, 0.16);
          ocLpGain.gain.setTargetAtTime(bodyAmt, t, 0.16);
          ocFoam.frequency.setTargetAtTime(foamFreq, t, 0.18);
          ocFoamGain.gain.setTargetAtTime(foamAmt, t, 0.15);
          ocMaster.gain.setTargetAtTime(Math.max(0.0001, amp * baseGain), t, 0.16);
        } catch (e) {}
      }
    }

    function playTransitionChime(vol) {
      if (vol <= 0.005) return;
      const c = getCtx();
      if (!c) return;
      const v = Math.min(2.2, Math.max(0.02, boostVol(vol) * 0.42));
      const out = getOutputNode(c);
      const now = c.currentTime;
      [[293.66, 0, 1.3], [440.0, 0.08, 1.5]].forEach(([freq, delay, dur]) => {
        try {
          const osc = c.createOscillator();
          const gain = c.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + delay);
          gain.gain.setValueAtTime(0.0001, now + delay);
          gain.gain.linearRampToValueAtTime(v, now + delay + 0.08);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
          osc.connect(gain);
          gain.connect(out);
          osc.onended = () => { try { osc.disconnect(); gain.disconnect(); } catch (e) {} };
          osc.start(now + delay);
          osc.stop(now + delay + dur + 0.04);
        } catch (e) {}
      });
    }

    function playCompleteChord(vol) {
      if (vol <= 0.005) return;
      const c = getCtx();
      if (!c) return;
      const v = Math.min(2.0, Math.max(0.02, boostVol(vol) * 0.38));
      const out = getOutputNode(c);
      const now = c.currentTime;
      [[261.63, 0, 1.8], [329.63, 0.14, 1.9], [392.0, 0.28, 2.2]].forEach(([freq, delay, dur]) => {
        try {
          const osc = c.createOscillator();
          const gain = c.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + delay);
          gain.gain.setValueAtTime(0.0001, now + delay);
          gain.gain.linearRampToValueAtTime(v, now + delay + 0.1);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
          osc.connect(gain);
          gain.connect(out);
          osc.onended = () => { try { osc.disconnect(); gain.disconnect(); } catch (e) {} };
          osc.start(now + delay);
          osc.stop(now + delay + dur + 0.05);
        } catch (e) {}
      });
    }

    let previewTimer = null;
    let previewRaf = null;
    let previewOsc = null;
    let previewGain = null;

    function stopPreview() {
      if (previewTimer) {
        clearTimeout(previewTimer);
        previewTimer = null;
      }
      if (previewRaf) {
        cancelAnimationFrame(previewRaf);
        previewRaf = null;
      }
      try {
        const oldGain = previewGain;
        const oldOsc = previewOsc;
        if (oldGain && ctx) {
          const t = ctx.currentTime;
          oldGain.gain.cancelScheduledValues(t);
          oldGain.gain.setTargetAtTime(0.0001, t, 0.04);
        }
        if (oldOsc || oldGain) {
          scheduleStop(() => {
            try { if (oldOsc) { oldOsc.stop(); oldOsc.disconnect(); } } catch (e) {}
            try { if (oldGain) oldGain.disconnect(); } catch (e) {}
          }, 160);
        }
      } catch (e) {}
      previewOsc = null;
      previewGain = null;
      stopTone();
    }

    function previewMode(mode, vol) {
      stopPreview();
      if (mode === 'off' || vol <= 0.005) return;
      if (mode === 'chime') {
        playChime('inhale', vol);
        previewTimer = setTimeout(() => {
          previewTimer = null;
          playChime('exhale', vol);
        }, 1050);
        return;
      }
      if (mode === 'bowl') {
        playBowl('inhale', vol);
        previewTimer = setTimeout(() => {
          previewTimer = null;
          playBowl('exhale', vol);
        }, 1350);
        return;
      }
      if (mode === 'koshi' || mode === 'tibetan_bowl') {
        ensureModeSamples(mode).then(() => {
          playPhaseCue(mode, 'inhale', vol);
          previewTimer = setTimeout(() => {
            previewTimer = null;
            playPhaseCue(mode, 'exhale', vol);
          }, mode === 'koshi' ? 1200 : 1600);
        });
        return;
      }
      if (mode === 'human_breath' || mode === 'ocean' || mode === 'breath_tone') {
        const prefix = mode === 'human_breath' ? 'breath' : mode === 'ocean' ? 'ocean' : 'pad';
        ensureModeSamples(mode).then(() => {
          if (sampleCache[prefix + '_inhale']) {
            playSampleBuffer(prefix + '_inhale', vol, 0.12, true);
            previewTimer = setTimeout(() => {
              if (sampleCache[prefix + '_exhale']) {
                playSampleBuffer(prefix + '_exhale', vol, 0.14, true);
                previewTimer = setTimeout(() => {
                  previewTimer = null;
                  stopContSample(0.35, true);
                }, 2200);
              } else {
                previewTimer = null;
                stopContSample(0.25, true);
              }
            }, 1900);
          } else {
            updateContinuous(mode, 'inhale', 0.6, 0.5, vol);
            previewTimer = setTimeout(() => {
              previewTimer = null;
              stopTone();
            }, 1600);
          }
        });
        return;
      }
    }

    function dispose() {
      const hadActive = !!(activeContMode || contSampleSrc || toneOsc || hbSrc || ocSrc || previewOsc);
      stopPreview();
      stopTone();
      stopTimers.forEach(id => clearTimeout(id));
      stopTimers.clear();
      pinkBuffer = null;
      limiter = null;
      const c = ctx;
      ctx = null;
      if (c && c.state !== 'closed' && typeof c.close === 'function') {
        setTimeout(() => { try { c.close(); } catch (e) {} }, hadActive ? 380 : 0);
      }
    }

    return { playChime, playBowl, playPhaseCue, playTransitionChime, playCompleteChord, updateContinuous, previewMode, stopPreview, stopTone, dispose };
  }

  // ---------- LUGN INSPELAD RÖSTGUIDE (NEURAL MP3 MED MJUK RESERVRÖST) ----------
  function createVoiceGuide() {
    let el = null;
    let speaking = false;
    let stateCb = null;
    let playRunId = 0;

    function notify(next) {
      speaking = !!next;
      if (stateCb) {
        try { stateCb(speaking); } catch (e) {}
      }
    }

    function ensureEl() {
      if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
      if (!el) {
        el = new Audio();
        el.preload = 'auto';
        el.playsInline = true;
        el.onended = () => notify(false);
        el.onpause = () => { if (el && el.ended) notify(false); };
      }
      return el;
    }

    // Låser upp ett delat HTMLAudioElement i klick-händelsen så efterföljande faser flyter utan autoplay-blockering.
    function unlock(firstUrl) {
      const a = ensureEl();
      if (!a) return;
      try {
        if (firstUrl) a.src = firstUrl;
        a.muted = true;
        const p = a.play();
        if (p && typeof p.then === 'function') {
          p.then(() => { a.pause(); a.currentTime = 0; a.muted = false; }).catch(() => { a.muted = false; });
        } else {
          a.pause(); a.currentTime = 0; a.muted = false;
        }
      } catch (e) {
        try { a.muted = false; } catch (e2) {}
      }
    }

    function speakFallback(text, langTag, vol) {
      if (!text || typeof window === 'undefined' || !window.speechSynthesis) {
        notify(false);
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = langTag || 'sv-SE';
        u.rate = 0.85;
        u.pitch = 0.94;
        u.volume = Math.min(1, Math.max(0.05, vol));
        const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
        const prefix = (langTag || 'sv').slice(0, 2).toLowerCase();
        const best = voices.find(v => v.lang && v.lang.toLowerCase().startsWith(prefix) && /neural|natural|sofie|alva|klara|ava|samantha/i.test(v.name))
          || voices.find(v => v.lang && v.lang.toLowerCase().startsWith(prefix));
        if (best) u.voice = best;
        u.onstart = () => notify(true);
        u.onend = () => notify(false);
        u.onerror = () => notify(false);
        window.speechSynthesis.speak(u);
      } catch (e) {
        notify(false);
      }
    }

    function playClip(url, fallbackText, langTag, vol, onState) {
      stateCb = onState || null;
      const run = ++playRunId;
      const v = Math.min(1, Math.max(0, vol == null ? 0.9 : vol));
      if (v <= 0.005) {
        stop();
        return;
      }
      const a = ensureEl();
      if (!a || !url) {
        speakFallback(fallbackText, langTag, v);
        return;
      }
      try {
        if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel();
        a.pause();
        a.muted = false;
        a.volume = v;
        a.onerror = () => {
          if (run !== playRunId) return;
          speakFallback(fallbackText, langTag, v);
        };
        a.onended = () => {
          if (run !== playRunId) return;
          notify(false);
        };
        a.src = url;
        a.currentTime = 0;
        notify(true);
        const pr = a.play();
        if (pr && typeof pr.catch === 'function') {
          pr.catch(() => {
            if (run !== playRunId) return;
            speakFallback(fallbackText, langTag, v);
          });
        }
      } catch (e) {
        if (run === playRunId) speakFallback(fallbackText, langTag, v);
      }
    }

    function pause() {
      try { if (el && !el.paused) el.pause(); } catch (e) {}
      try { if (typeof window !== 'undefined' && window.speechSynthesis && window.speechSynthesis.speaking) window.speechSynthesis.pause(); } catch (e) {}
      notify(false);
    }

    function resume(vol) {
      try {
        if (el && el.src && !el.ended && el.currentTime > 0 && el.currentTime < (el.duration || 999)) {
          if (vol != null) el.volume = Math.min(1, Math.max(0, vol));
          const pr = el.play();
          notify(true);
          if (pr && typeof pr.catch === 'function') pr.catch(() => notify(false));
          return;
        }
      } catch (e) {}
      try {
        if (typeof window !== 'undefined' && window.speechSynthesis && window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
          notify(true);
        }
      } catch (e) {}
    }

    function setVolume(vol) {
      try { if (el) el.volume = Math.min(1, Math.max(0, vol)); } catch (e) {}
    }

    function stop() {
      playRunId++;
      try {
        if (el) {
          el.pause();
          el.currentTime = 0;
        }
      } catch (e) {}
      try { if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) {}
      notify(false);
    }

    return { unlock, playClip, pause, resume, setVolume, stop, isSpeaking: () => speaking };
  }

  function vibratePhase(phase, enabled) {
    if (!enabled || typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    try {
      if (phase === 'inhale') navigator.vibrate(25);
      else if (phase === 'inhale2') navigator.vibrate(15);
      else if (phase === 'exhale') navigator.vibrate([18, 45, 18]);
    } catch (e) {}
  }

  // ---------- BAKGRUNDSSTÖD (DUBBEL TICKER + NATIVE ANDROID FOREGROUND SERVICE + WEBBNOTISER) ----------
  function getNativeCardioBridge() {
    return (typeof window !== 'undefined' && window.AndroidCardio && typeof window.AndroidCardio.syncWorkout === 'function')
      ? window.AndroidCardio
      : null;
  }

  function isNativeBgHandlingAudio(nativeNotifActive) {
    if (nativeNotifActive === false) return false;
    return !!(typeof document !== 'undefined' && document.hidden && getNativeCardioBridge());
  }

  function formatBreathNotifTime(sec) {
    const s = Math.max(0, Math.ceil(sec || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${r < 10 ? '0' : ''}${r}`;
  }

  function breathNotifPhaseLabel(phase) {
    if (phase === 'inhale') return tr('Andas in', 'Inhale');
    if (phase === 'inhale2') return tr('Topp-in', 'Top-up inhale');
    if (phase === 'hold_in') return tr('Paus', 'Hold');
    if (phase === 'exhale') return tr('Andas ut', 'Exhale');
    if (phase === 'hold_out') return tr('Vila', 'Rest');
    return tr('Andning', 'Breathing');
  }

  function breathNotifPhaseArrow(phase) {
    if (phase === 'inhale' || phase === 'inhale2') return '↑';
    if (phase === 'exhale') return '↓';
    if (phase === 'hold_in') return '•';
    if (phase === 'hold_out') return '·';
    return '〰';
  }

  function breathWaveDots(orbScale) {
    const clamped = Math.max(0, Math.min(1, isFinite(orbScale) ? orbScale : 0));
    const filled = Math.max(0, Math.min(5, Math.round(clamped * 5)));
    return '●'.repeat(filled) + '○'.repeat(5 - filled);
  }

  function formatPaceRhythmCompact(pace) {
    if (!pace) return '';
    const f = (v) => `${Math.round(Number(v || 0) * 10) / 10}s`;
    if (pace.pattern === 'cyclic_sigh') {
      return `${f(pace.inhaleSec)}+${f(pace.inhale2Sec)} ${tr('in', 'in')} · ${f(pace.exhaleSec)} ${tr('ut', 'out')}`;
    }
    const parts = [`${f(pace.inhaleSec)} ${tr('in', 'in')}`];
    if (pace.holdInSec > 0) parts.push(`${f(pace.holdInSec)} ${tr('paus', 'hold')}`);
    parts.push(`${f(pace.exhaleSec)} ${tr('ut', 'out')}`);
    if (pace.holdOutSec > 0) parts.push(`${f(pace.holdOutSec)} ${tr('vila', 'rest')}`);
    return parts.join(' · ');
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

  function clearNativeBlePackets() {
    const bridge = getNativeCardioBridge();
    if (!bridge || typeof bridge.drainBlePackets !== 'function') return;
    try { bridge.drainBlePackets(); } catch (e) {}
  }

  function drainNativeBlePackets(onPacket) {
    const bridge = getNativeCardioBridge();
    if (!bridge || typeof bridge.drainBlePackets !== 'function') return 0;
    const parseHR = typeof window !== 'undefined' && window.HR && window.HR.parseHeartRate;
    if (!parseHR) return 0;
    try {
      const raw = bridge.drainBlePackets();
      if (!raw || raw === '[]') return 0;
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr) || !arr.length) return 0;
      let count = 0;
      for (let i = 0; i < arr.length; i++) {
        const item = arr[i];
        if (!Array.isArray(item) || item.length < 2) continue;
        const tsMs = Number(item[0]);
        const b64 = item[1];
        if (!isFinite(tsMs) || typeof b64 !== 'string' || !b64) continue;
        const bin = atob(b64);
        const buf = new ArrayBuffer(bin.length);
        const u8 = new Uint8Array(buf);
        for (let j = 0; j < bin.length; j++) u8[j] = bin.charCodeAt(j);
        const parsed = parseHR(new DataView(buf));
        if (parsed && parsed.bpm > 0) {
          onPacket(tsMs, parsed);
          count++;
        }
      }
      return count;
    } catch (e) {
      return 0;
    }
  }

  // Kör 60 fps requestAnimationFrame i förgrund och växlar automatiskt till setInterval när appen/fliken är i bakgrunden.
  function startDualTicker(onTick, onVisibilityResume, bgIntervalMs = 120, onVisibilityHide = null) {
    let alive = true;
    let rafId = null;
    let bgId = null;

    const clearDrivers = () => {
      if (rafId != null) { cancelAnimationFrame(rafId); rafId = null; }
      if (bgId != null) { clearInterval(bgId); bgId = null; }
    };

    const runRaf = () => {
      if (!alive || (typeof document !== 'undefined' && document.hidden)) return;
      const keep = onTick();
      if (keep === false || !alive) return;
      rafId = requestAnimationFrame(runRaf);
    };

    const startAppropriate = () => {
      clearDrivers();
      if (!alive) return;
      if (typeof document !== 'undefined' && document.hidden) {
        bgId = setInterval(() => {
          if (!alive) return;
          if (onTick() === false) clearDrivers();
        }, bgIntervalMs);
      } else {
        rafId = requestAnimationFrame(runRaf);
      }
    };

    const onVis = () => {
      if (!alive) return;
      if (typeof document !== 'undefined') {
        if (document.hidden) {
          if (onVisibilityHide) {
            try { onVisibilityHide(); } catch (e) {}
          }
        } else if (onVisibilityResume) {
          try { onVisibilityResume(); } catch (e) {}
        }
      }
      startAppropriate();
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVis);
    }
    startAppropriate();

    return () => {
      alive = false;
      clearDrivers();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVis);
      }
    };
  }


  // Mjukar ut små slag-till-slag-bucklor med viktat glidande medelvärde [0.25, 0.5, 0.25]
  function smoothCurveValues(vals, passes = 2) {
    if (!vals || vals.length < 3) return vals || [];
    let cur = vals.slice();
    for (let p = 0; p < passes; p++) {
      const next = new Array(cur.length);
      next[0] = cur[0] * 0.75 + cur[1] * 0.25;
      for (let i = 1; i < cur.length - 1; i++) {
        next[i] = cur[i - 1] * 0.25 + cur[i] * 0.5 + cur[i + 1] * 0.25;
      }
      next[cur.length - 1] = cur[cur.length - 2] * 0.25 + cur[cur.length - 1] * 0.75;
      cur = next;
    }
    return cur;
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
          <div>
            <span className="font-bold text-amber-300">{tr('HRV (SDNN & RMSSD ms)', 'HRV (SDNN & RMSSD ms)')}:</span>{' '}
            {tr(
              'SDNN visar total pulsvariation och RMSSD visar snabba slag-till-slag-svängningar (samma mått som sportklockor/Oura visar i vila). Endast informativa friskvårdsmått.',
              'SDNN shows total heart-rate variation and RMSSD shows beat-to-beat variation (the same general wellness metrics shown on sports watches/Oura).'
            )}
          </div>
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

  // ---------- AKTIV ANDNINGSSPELARE (DAGLIGT, AKUT DOS, RAMP, EGET TEMPO + AUTO-RESONANS) ----------
  function BreathingPacerView({
    title, subtitle, mode, preset, initialPace, initialMinutes, initialPosture,
    autoStart = false, prefs, onUpdatePrefs, onApplyActivePace, onEditPace = null, volume, breathingVolume = 1, onChangeBreathingVolume = null, masterVolume = 1.0, onComplete, onBack,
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
    const [haptics, setHaptics] = useState(prefs.haptics !== false);

    const isStandardPreset = !!preset;
    const [stage, setStage] = useState('ready'); // 'ready' | 'baseline' | 'running' | 'paused' | 'done'
    const BASELINE_SEC = 60;
    const [baselineOn, setBaselineOn] = useState(() => ((isStandardPreset || mode === 'acute') ? false : !!prefs.baselineBeforeSession));
    const [baselineElapsed, setBaselineElapsed] = useState(0);
    const [elapsedSec, setElapsedSec] = useState(0);
    const [breathNum, setBreathNum] = useState(1);
    const [evalState, setEvalState] = useState(() => BP.evaluateBreathPhase(0, basePace));
    const [liveMetrics, setLiveMetrics] = useState({ ready: false, coherencePct: null, rsaAmp: null, sdnnMs: null, rmssdMs: null, sparkline: [] });
    const [showMetricsHelp, setShowMetricsHelp] = useState(false);
    const [summary, setSummary] = useState(null);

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
    const baselineRrRef = useRef([]);
    const baselineBpmRef = useRef([]);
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

    const drainBackgroundBle = useCallback(() => {
      if (!startTsRef.current) return;
      drainNativeBlePackets((tsMs, parsed) => {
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
          if (hr.bpm && hr.bpm >= 30 && hr.bpm <= 230) baselineBpmRef.current.push(hr.bpm);
          if (hr.hasRR && Array.isArray(hr.rrMs) && hr.rrMs.length) {
            for (let i = 0; i < hr.rrMs.length; i++) {
              const v = hr.rrMs[i];
              if (v >= 250 && v <= 2200) baselineRrRef.current.push(v);
            }
          }
        } else {
          const nowRelSec = Math.max(0, (Date.now() - startTsRef.current - pausedAccumRef.current) / 1000);
          ingestHrSample(nowRelSec, { bpm: hr.bpm, hasRR: hr.hasRR, rrMs: hr.rrMs });
        }
      }
    }, [stage, hr.status, hr.packetSeq, hr.bpm, hr.hasRR, hr.rrMs, ingestHrSample]);

    const hrPulseRef = useRef(null);
    hrPulseRef.current = (hr && hr.status === 'connected' && hr.contact !== false && hr.bpm) ? hr.bpm : null;

    // Synka aktivt andningspass (inkl. 60 s baslinje) till Android Foreground Service & webbnotiser.
    const pushNativeBreathing = useCallback((overridePace) => {
      const nowMs = Date.now();
      const lang = (window.I18N && window.I18N.locale) ? window.I18N.locale() : 'sv-SE';
      if (stage === 'baseline') {
        const baseEl = Math.max(0, (nowMs - baselineStartRef.current) / 1000);
        breathNotif.syncPlan({
          running: true,
          mode: 'breathing',
          activity: title || tr('Andning', 'Breathing'),
          lang,
          offset: baseEl,
          resumedAt: nowMs,
          totalSec: BASELINE_SEC,
          pulse: hrPulseRef.current,
          muted: true,
          voiceMuted: true,
          hrAlerts: false,
          audioMode: 'off',
          volume,
          haptics: false,
          vibrateAlerts: !!vibrateAlerts,
          pace: null,
          segments: [{
            start: 0,
            seconds: BASELINE_SEC,
            phase: tr('Baslinje', 'Baseline'),
            target: tr('Andas naturligt', 'Breathe naturally'),
            pace: null
          }]
        });
        return;
      }
      const curElapsed = Math.max(0, (nowMs - startTsRef.current - pausedAccumRef.current) / 1000);
      const p = overridePace || activePaceRef.current;
      let segs = [];
      if (isRamp && preset && Array.isArray(preset.rampStages)) {
        let accSec = 0;
        segs = preset.rampStages.map((st, idx) => {
          const stDur = Math.round(totalSec * st.frac);
          const stPace = BP.paceFromBpm(st.bpm, (prefs && prefs.ieStyle) || '40:60');
          const segObj = {
            start: accSec,
            seconds: idx === preset.rampStages.length - 1 ? Math.max(1, totalSec - accSec) : stDur,
            phase: `${formatBpmNum(st.bpm)} /min`,
            target: formatPaceRhythmCompact(stPace) || postureLabel(posture),
            pace: {
              pattern: stPace.pattern || 'standard',
              inhaleSec: stPace.inhaleSec,
              inhale2Sec: stPace.inhale2Sec || 0,
              holdInSec: stPace.holdInSec || 0,
              exhaleSec: stPace.exhaleSec,
              holdOutSec: stPace.holdOutSec || 0,
              bpm: stPace.bpm,
              cycleOriginSec: accSec
            }
          };
          accSec += stDur;
          return segObj;
        });
      }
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
        volume,
        haptics,
        vibrateAlerts: !!vibrateAlerts,
        rhythmLabel: formatPaceRhythmCompact(p),
        posture: postureLabel(posture),
        breathOffset: isRamp ? 0 : breathCountRef.current,
        pace: p ? {
          pattern: p.pattern || 'standard',
          inhaleSec: p.inhaleSec,
          inhale2Sec: p.inhale2Sec || 0,
          holdInSec: p.holdInSec || 0,
          exhaleSec: p.exhaleSec,
          holdOutSec: p.holdOutSec || 0,
          bpm: p.bpm,
          cycleOriginSec: isRamp ? 0 : cycleOriginSecRef.current
        } : null,
        segments: segs
      });
    }, [stage, isRamp, preset, totalSec, prefs, title, posture, audioMode, volume, haptics, vibrateAlerts, breathNotif.syncPlan]);

    useEffect(() => {
      if (stage === 'running' || stage === 'baseline') {
        pushNativeBreathing();
      } else {
        breathNotif.stop();
      }
    }, [stage, pace, altRatioOn, audioMode, haptics, volume, vibrateAlerts, pushNativeBreathing, breathNotif.stop]);

    useEffect(() => {
      if (stage !== 'done') return;
      const onVis = () => { if (typeof document !== 'undefined' && !document.hidden) breathNotif.stop(); };
      document.addEventListener('visibilitychange', onVis);
      return () => document.removeEventListener('visibilitychange', onVis);
    }, [stage, breathNotif.stop]);

    const finishSession = useCallback((actualDurationSec) => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (audioRef.current) audioRef.current.stopTone();
      drainBackgroundBle();
      if (typeof document !== 'undefined' && document.hidden) {
        breathNotif.completed(title || tr('Andning', 'Breathing'), audioMode === 'off' || volume <= 0.005, { vibrate: !!vibrateAlerts });
      } else {
        breathNotif.stop();
      }
      const bpms = bpmBufRef.current;
      const tier = detectedTierRef.current;
      let meanHr = null;
      let hrDelta = null;
      if (bpms.length >= 4) {
        meanHr = Math.round(bpms.reduce((a, b) => a + b.bpm, 0) / bpms.length);
        const firstSlice = bpms.slice(0, Math.min(10, Math.ceil(bpms.length / 3)));
        const lastSlice = bpms.slice(-Math.min(10, Math.ceil(bpms.length / 3)));
        const firstAvg = firstSlice.reduce((a, b) => a + b.bpm, 0) / firstSlice.length;
        const lastAvg = lastSlice.reduce((a, b) => a + b.bpm, 0) / lastSlice.length;
        hrDelta = Math.round((lastAvg - firstAvg) * 10) / 10;
      }
      const avgCoherencePct = coherenceSamplesRef.current.length
        ? Math.round(coherenceSamplesRef.current.reduce((a, b) => a + b, 0) / coherenceSamplesRef.current.length)
        : null;
      const rsaAmp = rsaSamplesRef.current.length
        ? Math.round((rsaSamplesRef.current.reduce((a, b) => a + b, 0) / rsaSamplesRef.current.length) * 10) / 10
        : null;
      const sdnnMs = sdnnSamplesRef.current.length
        ? Math.round((sdnnSamplesRef.current.reduce((a, b) => a + b, 0) / sdnnSamplesRef.current.length) * 10) / 10
        : null;
      const rmssdMs = rmssdSamplesRef.current.length
        ? Math.round((rmssdSamplesRef.current.reduce((a, b) => a + b, 0) / rmssdSamplesRef.current.length) * 10) / 10
        : null;

      const autoSnap = autoCtrlRef.current ? autoCtrlRef.current.getState() : null;
      const baseRes = baselineResultRef.current;
      const sum = {
        mode: mode || 'daily',
        presetId: preset ? preset.id : null,
        bpm: activePaceRef.current.bpm,
        startBpm: basePace.bpm,
        autoResUsed: !!(supportsAutoResonance && autoResOnRef.current && autoSnap && tier !== 'none'),
        autoBestBpm: autoSnap ? autoSnap.bestBpm : null,
        autoStatus: autoSnap ? autoSnap.status : null,
        autoDeltaPct: autoSnap ? autoSnap.deltaPct : 0,
        durationSec: Math.round(actualDurationSec),
        posture,
        sensorTier: tier,
        meanHr,
        hrDelta,
        avgCoherencePct,
        rsaAmp,
        sdnnMs,
        rmssdMs,
        baselineHr: baseRes && baseRes.hr != null ? baseRes.hr : null,
        baselineRmssdMs: baseRes && baseRes.rmssdMs != null ? baseRes.rmssdMs : null,
        baselineSdnnMs: baseRes && baseRes.sdnnMs != null ? baseRes.sdnnMs : null
      };
      setSummary(sum);
      setStage('done');
      if (onComplete && actualDurationSec >= 20) onComplete(sum);
    }, [mode, preset, posture, basePace.bpm, supportsAutoResonance, onComplete, drainBackgroundBle]);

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
          finishSession(totalSec);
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
            }
          }
          setBreathNum(breathCountRef.current + 1);
          ev = BP.evaluateBreathPhase(Math.max(0, localSec), curPace);
        }
        setEvalState(ev);

        const nativeBgAudio = isNativeBgHandlingAudio(breathNotif.isNativeActiveRef.current);
        if (ev.phase !== lastPhaseRef.current) {
          lastPhaseRef.current = ev.phase;
          if (!nativeBgAudio) {
            if (audioRef.current) {
              audioRef.current.playPhaseCue(audioMode, ev.phase, volume);
            }
            vibratePhase(ev.phase, haptics);
          }
        }
        if (!nativeBgAudio && isContinuousAudioMode(audioMode) && audioRef.current) {
          audioRef.current.updateContinuous(audioMode, ev.phase, ev.orbScale, ev.phaseProgress, volume);
        } else if (audioRef.current) {
          audioRef.current.stopTone();
        }
        const remSec = Math.max(0, totalSec - el);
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

        // Räkna live-biofeedback + Auto-Resonans varje 1.0 s (själva vågen rullar i 60 fps)
        if (nowMs - liveEvalTimerRef.current >= 1000) {
          liveEvalTimerRef.current = nowMs;
          const tier = detectedTierRef.current;
          if (tier === 'rr' && rrBufRef.current.length >= 16) {
            const winRR = rrBufRef.current.slice(-42);
            const m = DSP.computeLiveMetrics({ rateBpm: activePaceRef.current.bpm, rrMs: winRR, sensorTier: 'rr' });
            setLiveMetrics(m);
            if (m.ready && m.coherencePct != null) {
              coherenceSamplesRef.current.push(m.coherencePct);
              if (m.rsaAmp != null) rsaSamplesRef.current.push(m.rsaAmp);
              if (m.sdnnMs != null) sdnnSamplesRef.current.push(m.sdnnMs);
              if (m.rmssdMs != null) rmssdSamplesRef.current.push(m.rmssdMs);
            }
          } else if (tier === 'bpm' && bpmBufRef.current.length >= 16) {
            const winBpm = bpmBufRef.current.slice(-36);
            const m = DSP.computeLiveMetrics({ rateBpm: activePaceRef.current.bpm, bpmSamples: winBpm, sensorTier: 'bpm' });
            setLiveMetrics(m);
            if (m.ready && m.coherencePct != null) {
              coherenceSamplesRef.current.push(m.coherencePct);
              if (m.rsaAmp != null) rsaSamplesRef.current.push(m.rsaAmp);
            }
          }

          // Adaptiv frekvenslåsning (Auto-Resonans)
          if (supportsAutoResonance && autoResOnRef.current && autoCtrlRef.current && tier !== 'none') {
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

    const beginPacing = useCallback((baseResult) => {
      clearNativeBlePackets();
      baselineResultRef.current = baseResult || null;
      setPace(basePace);
      activePaceRef.current = basePace;
      setAppliedNewPace(false);
      rrBufRef.current = [];
      bpmBufRef.current = [];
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
      lastPhaseRef.current = null;
      pausedAccumRef.current = 0;
      startTsRef.current = Date.now();
      liveEvalTimerRef.current = 0;
      setElapsedSec(0);
      if (audioRef.current) audioRef.current.stopPreview();
      setLiveMetrics({ ready: false, coherencePct: null, rsaAmp: null, sdnnMs: null, rmssdMs: null, sparkline: [] });
      setStage('running');
    }, [basePace, supportsAutoResonance, hr.status, hr.hasRR, hr.packetSeq]);

    const finishBaseline = useCallback((skipped = false) => {
      if (skipped) {
        beginPacing(null);
        return;
      }
      const bpms = baselineBpmRef.current;
      const rrs = baselineRrRef.current;
      let baseHr = null;
      if (bpms.length >= 3) {
        baseHr = Math.round(bpms.reduce((a, b) => a + b, 0) / bpms.length);
      }
      let rmssdMs = null;
      let sdnnMs = null;
      if (rrs.length >= 12) {
        const cl = DSP.cleanRR ? DSP.cleanRR(rrs) : null;
        const cleaned = (cl && Array.isArray(cl.cleaned)) ? cl.cleaned : rrs;
        if (cleaned.length >= 10) {
          const meanRr = cleaned.reduce((a, b) => a + b, 0) / cleaned.length;
          if (baseHr == null && meanRr > 0) baseHr = Math.round(60000 / meanRr);
          let sumSq = 0;
          let sumDiffSq = 0;
          for (let i = 0; i < cleaned.length; i++) {
            const d = cleaned[i] - meanRr;
            sumSq += d * d;
            if (i > 0) {
              const dd = cleaned[i] - cleaned[i - 1];
              sumDiffSq += dd * dd;
            }
          }
          sdnnMs = Math.round(Math.sqrt(sumSq / Math.max(1, cleaned.length - 1)) * 10) / 10;
          rmssdMs = Math.round(Math.sqrt(sumDiffSq / Math.max(1, cleaned.length - 1)) * 10) / 10;
        }
      }
      if (audioRef.current && audioMode !== 'off' && !isNativeBgHandlingAudio(breathNotif.isNativeActiveRef.current)) {
        audioRef.current.playPhaseCue(audioMode, 'inhale', volume);
      }
      beginPacing({ hr: baseHr, rmssdMs, sdnnMs });
    }, [beginPacing, audioMode, volume]);

    const finishBaselineRef = useRef(finishBaseline);
    finishBaselineRef.current = finishBaseline;

    // 60 s nedräkning för valfri vilobasmätning före andningspasset
    useEffect(() => {
      if (stage !== 'baseline') return;
      const id = setInterval(() => {
        const el = (Date.now() - baselineStartRef.current) / 1000;
        if (el >= BASELINE_SEC) {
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
      }, 250);
      return () => clearInterval(id);
    }, [stage, title, breathNotif.update]);

    const startSession = () => {
      breathNotif.ensureEnabled();
      if (baselineOn && hr.status === 'connected') {
        baselineRrRef.current = [];
        baselineBpmRef.current = [];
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
      if (onUpdatePrefs && mode !== 'acute') onUpdatePrefs({ baselineBeforeSession: next });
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
                        ? tr('Mäter vilopuls & RMSSD före andningen', 'Measures resting HR & RMSSD first')
                        : tr('Hoppas över utan pulsmätare', 'Skipped without HR monitor')}
                    </div>
                  </div>
                  <div className={`w-10 h-6 rounded-full p-0.5 transition-colors shrink-0 ${baselineOn ? 'bg-sky-400' : 'bg-white/15'}`}>
                    <div className={`w-5 h-5 rounded-full bg-white transition-transform ${baselineOn ? 'translate-x-4' : 'translate-x-0'}`} />
                  </div>
                </button>
              </div>

              {/* Ögon-stängt andningsljud med direkt förhandsvisning */}
              <AudioModePicker
                value={audioMode}
                onChange={selectAudioMode}
                breathingVolume={breathingVolume}
                onChangeVolume={onChangeBreathingVolume}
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
                {detectedTierRef.current === 'rr' && liveMetrics.ready && (liveMetrics.sdnnMs != null || liveMetrics.rmssdMs != null) && (
                  <div className="flex items-center justify-between text-[10px] text-white/50 font-mono tabular-nums">
                    <span className="font-sans uppercase tracking-wider text-[9px] font-semibold text-white/40">HRV</span>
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
                  <div className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${autoStatusLabel.cls}`}>
                    <span className="w-1.5 h-1.5 rounded-full bg-current" />
                    <span>{autoStatusLabel.text}</span>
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
          <div className="flex-1 overflow-y-auto scrollbar-hide space-y-4 pb-4 flex flex-col justify-center">
            <div className="glass-card rounded-[26px] p-5 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 flex items-center justify-center mx-auto text-xl font-bold">✓</div>
              <div>
                <h2 className="text-lg font-bold text-white">{tr('Andningspass klart', 'Breathing session complete')}</h2>
                <p className="text-xs text-white/55 mt-0.5">{title} · {fmt(summary.durationSec)}{!isStandardPreset ? ` · ${postureLabel(summary.posture)}` : ''}</p>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-2">
                <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-2.5">
                  <div className="text-[9px] uppercase font-bold text-white/40">{tr('Tempo', 'Pace')}</div>
                  <div className="text-sm font-bold text-white mt-0.5 tabular-nums">{formatBpmNum(summary.bpm)}/min</div>
                </div>
                <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-2.5">
                  <div className="text-[9px] uppercase font-bold text-white/40">{tr('Snittpuls', 'Avg HR')}</div>
                  <div className="text-sm font-bold text-white mt-0.5 tabular-nums">
                    {summary.meanHr != null ? `${summary.meanHr} bpm` : '–'}
                  </div>
                  {summary.hrDelta != null && (
                    <div className={`text-[10px] font-bold ${summary.hrDelta <= 0 ? 'text-emerald-300' : 'text-amber-300'}`}>
                      {summary.hrDelta > 0 ? '+' : ''}{summary.hrDelta} bpm
                    </div>
                  )}
                </div>
                <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-2.5">
                  <div className="text-[9px] uppercase font-bold text-white/40">{tr('Koherens', 'Coherence')}</div>
                  <div className="text-sm font-bold text-emerald-300 mt-0.5 tabular-nums">
                    {summary.avgCoherencePct != null ? `${summary.avgCoherencePct}%` : '–'}
                  </div>
                  {summary.rsaAmp != null && (
                    <div className="text-[10px] text-white/45">Δ {summary.rsaAmp} bpm</div>
                  )}
                </div>
              </div>

              {(summary.baselineHr != null || summary.baselineRmssdMs != null) && (
                <div className="rounded-2xl bg-sky-500/10 border border-sky-400/25 p-3 text-left space-y-1.5">
                  <div className="text-[9.5px] font-bold uppercase tracking-wider text-sky-200">
                    {tr('Basvärde (60 s vila) → Under passet', 'Baseline (60 s rest) → During session')}
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums">
                    {summary.baselineHr != null && (
                      <span className="text-white/80">
                        {tr('Puls', 'HR')}: <b>{summary.baselineHr}</b>
                        {summary.meanHr != null && (
                          <>
                            {' → '}<b>{summary.meanHr} bpm</b>{' '}
                            <span className={summary.meanHr <= summary.baselineHr ? 'text-emerald-300 font-semibold' : 'text-amber-300 font-semibold'}>
                              ({summary.meanHr > summary.baselineHr ? '+' : ''}{summary.meanHr - summary.baselineHr})
                            </span>
                          </>
                        )}
                      </span>
                    )}
                    {summary.baselineRmssdMs != null && (
                      <span className="text-white/80">
                        RMSSD: <b>{Math.round(summary.baselineRmssdMs)}</b>
                        {summary.rmssdMs != null && (
                          <>
                            {' → '}<b>{Math.round(summary.rmssdMs)} ms</b>{' '}
                            <span className={summary.rmssdMs >= summary.baselineRmssdMs ? 'text-emerald-300 font-semibold' : 'text-amber-300 font-semibold'}>
                              ({summary.rmssdMs >= summary.baselineRmssdMs ? '+' : ''}{Math.round(summary.rmssdMs - summary.baselineRmssdMs)})
                            </span>
                          </>
                        )}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {(summary.sdnnMs != null || summary.rmssdMs != null) && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-2.5">
                    <div className="text-[9px] uppercase font-bold text-white/40">{tr('HRV · SDNN', 'HRV · SDNN')}</div>
                    <div className="text-sm font-bold text-white mt-0.5 tabular-nums">
                      {summary.sdnnMs != null ? `${Math.round(summary.sdnnMs)} ms` : '–'}
                    </div>
                    <div className="text-[9.5px] text-white/45">{tr('Total andnings-HRV', 'Total breathing HRV')}</div>
                  </div>
                  <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-2.5">
                    <div className="text-[9px] uppercase font-bold text-white/40">{tr('HRV · RMSSD', 'HRV · RMSSD')}</div>
                    <div className="text-sm font-bold text-white mt-0.5 tabular-nums">
                      {summary.rmssdMs != null ? `${Math.round(summary.rmssdMs)} ms` : '–'}
                    </div>
                    <div className="text-[9.5px] text-white/45">{tr('Slag-till-slag', 'Beat-to-beat')}</div>
                  </div>
                </div>
              )}

              {(summary.avgCoherencePct != null || summary.sdnnMs != null) && (
                <div>
                  <button
                    type="button"
                    aria-expanded={showMetricsHelp}
                    onClick={() => setShowMetricsHelp(v => !v)}
                    className="text-[11px] font-semibold text-white/50 hover:text-white/85 transition-colors"
                  >
                    {showMetricsHelp ? tr('Dölj förklaring ▴', 'Hide explanation ▴') : tr('? Vad betyder siffrorna?', '? What do these metrics mean?')}
                  </button>
                  {showMetricsHelp && (
                    <div className="mt-2">
                      <MetricsGuideBox hasRR={summary.sensorTier === 'rr' || summary.sdnnMs != null || summary.rmssdMs != null} />
                    </div>
                  )}
                </div>
              )}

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
        audioRef.current.stopTone();
        if (!isNativeBgHandlingAudio(breathNotif.isNativeActiveRef.current)) audioRef.current.playCompleteChord(volume);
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
        volume,
        haptics,
        vibrateAlerts: !!vibrateAlerts,
        pace: null,
        segments: segs
      });
    }, [stage, timeline, audioMode, haptics, volume, vibrateAlerts, langTag, breathNotif.syncPlan, breathNotif.stop]);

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
        let curBreathPhase = null;
        let curEv = null;
        if (curItem && curItem.pace) {
          const local = Math.max(0, el - curItem.startSec);
          const ev = BP.evaluateBreathPhase(local, curItem.pace);
          curBreathPhase = ev.phase;
          curEv = ev;
          const duck = speakingRef.current ? 0.32 : 1.0;
          if (ev.phase !== lastBreathPhaseRef.current) {
            lastBreathPhaseRef.current = ev.phase;
            if (!nativeBgAudio) {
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
        const remSec = Math.max(0, timeline.totalSec - el);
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

    const drainRfaBackgroundBle = useCallback(() => {
      if (!startTsRef.current) return;
      drainNativeBlePackets((tsMs, parsed) => {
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
        const relSec = Math.max(0, (Date.now() - startTsRef.current) / 1000);
        ingestRfaPacket(relSec, {
          bpm: hr.bpm,
          hasRR: hr.hasRR,
          rrMs: hr.rrMs,
          rr: hr.rr,
          contact: hr.contact
        });
      }
    }, [phaseView, hr.status, hr.packetSeq, hr.bpm, hr.hasRR, hr.rrMs, hr.rr, hr.contact, ingestRfaPacket]);

    const resetCollectors = useCallback(() => {
      clearNativeBlePackets();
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

    // Synka aktivt RFA-steg eller uppvärmning till Android Foreground Service & webbnotiser
    useEffect(() => {
      if (phaseView !== 'warmup' && phaseView !== 'step') {
        breathNotif.stop();
        return;
      }
      const curStep = steps[stepIdx];
      const nowMs = Date.now();
      const curElapsed = Math.max(0, (nowMs - startTsRef.current) / 1000);
      const lang = (window.I18N && window.I18N.locale) ? window.I18N.locale() : 'sv-SE';
      if (phaseView === 'warmup') {
        breathNotif.syncPlan({
          running: true,
          mode: 'breathing',
          activity: tr('Resonanstest · Vila', 'Resonance test · Baseline'),
          lang,
          offset: curElapsed,
          resumedAt: nowMs,
          totalSec: warmupSec,
          pulse: rfaPulseRef.current,
          muted: true,
          voiceMuted: true,
          hrAlerts: false,
          audioMode: 'off',
          volume,
          haptics: false,
          vibrateAlerts: !!vibrateAlerts,
          pace: null,
          segments: [{ start: 0, seconds: warmupSec, phase: tr('Baslinje', 'Baseline'), target: tr('Andas naturligt', 'Breathe naturally'), pace: null }]
        });
      } else if (curStep && curStep.pace) {
        breathNotif.syncPlan({
          running: true,
          mode: 'breathing',
          activity: tr(`Resonanstest ${stepIdx + 1}/${steps.length}`, `Resonance test ${stepIdx + 1}/${steps.length}`),
          lang,
          offset: curElapsed,
          resumedAt: nowMs,
          totalSec: curStep.durationSec,
          pulse: rfaPulseRef.current,
          muted: audioMode === 'off' || volume <= 0.005,
          voiceMuted: true,
          hrAlerts: false,
          audioMode,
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
      }
    }, [phaseView, steps, stepIdx, warmupSec, audioMode, haptics, volume, vibrateAlerts, breathNotif.syncPlan, breathNotif.stop]);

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

    const drainLabBackgroundBle = useCallback(() => {
      if (!startTsRef.current) return;
      drainNativeBlePackets((tsMs, parsed) => {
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
        const relSec = Math.max(0, (Date.now() - startTsRef.current) / 1000);
        ingestLabPacket(relSec, { bpm: hr.bpm, hasRR: hr.hasRR, rrMs: hr.rrMs, rr: hr.rr, contact: hr.contact });
      }
    }, [phaseView, hr.status, hr.packetSeq, hr.bpm, hr.hasRR, hr.rrMs, hr.rr, hr.contact, ingestLabPacket]);

    const beginStep = useCallback((idx, activePlan) => {
      const p = activePlan || plan;
      clearNativeBlePackets();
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
    }, [phaseView, plan, stepIdx, audioMode, haptics, volume, vibrateAlerts, breathNotif.syncPlan, breathNotif.stop]);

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

  // ---------- HRV & ANDNING: TRENDGRAF & DATAÖVERSIKT ----------
  function HrvTrendChartSvg({ series = [], color = '#88BC9E', unit = 'ms' }) {
    if (!series || series.length < 2) return null;
    const W = 320;
    const H = 104;
    const padL = 32;
    const padR = 10;
    const padT = 12;
    const padB = 22;
    const vals = series.map(p => p.value);
    const rawMin = Math.min(...vals);
    const rawMax = Math.max(...vals);
    const span = Math.max(rawMax - rawMin, unit === '%' ? 10 : 6);
    const yMin = Math.max(0, rawMin - span * 0.16);
    const yMax = rawMax + span * 0.16;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const pts = series.map((p, idx) => {
      const x = padL + (series.length === 1 ? plotW / 2 : (idx / (series.length - 1)) * plotW);
      const y = padT + (1 - (p.value - yMin) / Math.max(0.001, yMax - yMin)) * plotH;
      return { x, y, value: p.value, date: p.date };
    });
    const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const areaD = `${lineD} L${pts[pts.length - 1].x.toFixed(1)},${(padT + plotH).toFixed(1)} L${pts[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} Z`;
    const gradId = `hrvGrad_${color.replace(/[^a-zA-Z0-9]/g, '')}`;
    const fmtShort = (iso) => {
      try {
        const d = new Date(iso);
        return d.toLocaleDateString(I18N && I18N.getLang() === 'en' ? 'en-US' : 'sv-SE', { day: 'numeric', month: 'short' });
      } catch (e) { return ''; }
    };
    const lastPt = pts[pts.length - 1];
    return (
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
        <path d={areaD} fill={`url(#${gradId})`} />
        <path d={lineD} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        {pts.map((p, idx) => (
          <circle
            key={idx}
            cx={p.x}
            cy={p.y}
            r={idx === pts.length - 1 ? 3.8 : 2.3}
            fill={idx === pts.length - 1 ? color : '#1C1D20'}
            stroke={color}
            strokeWidth={idx === pts.length - 1 ? 2 : 1.5}
          />
        ))}
        <circle cx={lastPt.x} cy={lastPt.y} r="7" fill={color} fillOpacity="0.18" />
        <text x={padL} y={H - 4} textAnchor="start" fontSize="9" fill="#837F77">
          {fmtShort(series[0].date)}
        </text>
        <text x={W - padR} y={H - 4} textAnchor="end" fontSize="9" fill="#A6A198">
          {fmtShort(series[series.length - 1].date)}
        </text>
      </svg>
    );
  }

  function HrvTrendsSection({ bState }) {
    const [postureFilter, setPostureFilter] = useState('all');
    const [showGuide, setShowGuide] = useState(false);

    const summary = useMemo(
      () => BP.summarizeProgress(bState, Date.now(), { posture: postureFilter }),
      [bState, postureFilter]
    );

    const hasRmssd = (summary.rmssdSeries && summary.rmssdSeries.length > 0);
    const hasCoh = (summary.coherenceSeries && summary.coherenceSeries.length > 0);
    const [metric, setMetric] = useState(() => (hasRmssd ? 'rmssd' : (hasCoh ? 'coherence' : 'rmssd')));

    const METRICS = [
      {
        id: 'rmssd',
        label: 'RMSSD',
        unit: 'ms',
        color: '#88BC9E',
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
        hintSv: 'Kör ett andningspass med pulsmätare för att se hur väl puls och andning synkar över tid.',
        hintEn: 'Complete a breathing session with a heart rate monitor to see heart-breath synchronization over time.'
      },
      {
        id: 'rsa',
        label: tr('Pulssväng', 'HR Swing'),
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

    const active = METRICS.find(m => m.id === metric) || METRICS[0];
    const fmtVal = (v) => {
      if (v == null) return '–';
      if (active.id === 'rsa') return `Δ ${Number(v).toFixed(1)} bpm`;
      return `${Math.round(v)} ${active.unit}`;
    };
    const fmtDelta = (d) => {
      if (d == null) return null;
      const rounded = active.id === 'rsa' ? Number(d).toFixed(1) : Math.round(d);
      if (Math.abs(d) < (active.id === 'rsa' ? 0.3 : 1)) return { text: tr('→ Stabil', '→ Steady'), cls: 'bg-white/[0.07] text-[#C8C3B9]' };
      if (d > 0) return { text: `↗ +${rounded} ${active.unit}`, cls: 'bg-[#88BC9E]/15 text-[#B8DFC8]' };
      return { text: `↘ ${rounded} ${active.unit}`, cls: 'bg-[#E3927E]/15 text-[#F2B7A8]' };
    };
    const deltaBadge = fmtDelta(active.delta);

    const postureCounts = {
      all: summary.allSessionsCount || 0,
      supine: (summary.byPosture && summary.byPosture.supine && summary.byPosture.supine.sessions) || 0,
      reclined: (summary.byPosture && summary.byPosture.reclined && summary.byPosture.reclined.sessions) || 0,
      seated: (summary.byPosture && summary.byPosture.seated && summary.byPosture.seated.sessions) || 0
    };
    const postureRows = ['supine', 'reclined', 'seated']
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

          {/* Positionsfilter (äpplen mot äpplen vid POTS) */}
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide pb-0.5">
            {[
              { id: 'all', label: tr('Alla lägen', 'All postures') },
              { id: 'supine', label: tr('Liggande', 'Supine') },
              { id: 'reclined', label: tr('Halvliggande', 'Reclined') },
              { id: 'seated', label: tr('Sittande', 'Seated') }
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

          {/* Måttväljare */}
          <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-black/20 border border-white/[0.05]">
            {METRICS.map(m => {
              const sel = active.id === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMetric(m.id)}
                  className={`py-1.5 px-1 rounded-xl text-[11px] font-semibold transition-all ${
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
                    <> · {tr('Bästa', 'Best')} <span className="text-[#E8E4DC] font-semibold">{fmtVal(active.best)}</span></>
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
              <HrvTrendChartSvg series={active.series} color={active.color} unit={active.unit} />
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
                      {row.avgRmssdMs != null && (
                        <span className="text-[#B8DFC8]">RMSSD {row.avgRmssdMs}</span>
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

  // ---------- HUVUDVY: BREATHING HUB ----------
  function presetMinutesFor(preset, st) {
    const m = st && st.prefs && st.prefs.presetMinutes && Number(st.prefs.presetMinutes[preset.id]);
    return m >= 1 && m <= 60 ? m : (preset.defaultMinutes || 5);
  }

  function defaultAcutePresetFor(st) {
    const wanted = st && st.prefs && st.prefs.defaultAcutePresetId;
    const match = wanted && BP.DOSAGE_PRESETS.find(d => d.id === wanted && d.category === 'acute');
    return match || BP.DOSAGE_PRESETS.find(d => d.id === 'standing_relief') || BP.DOSAGE_PRESETS[0];
  }

  function BreathingHubView({ initialAction = 'hub', volume = 0.8, breathingVolume = 1, onChangeBreathingVolume = null, masterVolume = 1.0, notificationsEnabled = true, vibrateAlerts = false, onClose }) {
    const hr = useHrStatus ? useHrStatus() : useHrMonitor();
    const [bState, setBState] = useState(() => BP.load());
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
                  <div className="mt-3 space-y-1.5">
                    {bState.sessions.slice(0, 10).map(sess => (
                      <div key={sess.id} className="flex items-center justify-between gap-2 text-[11px] text-[#B8B3A9] py-1.5 border-b border-white/[0.05] last:border-b-0">
                        <div className="min-w-0">
                          <div className="truncate">
                            {fmtDate(sess.date)} · {formatBpmNum(sess.bpm)}/min · {fmt(sess.durationSec)}
                          </div>
                          <div className="text-[10px] text-[#837F77] truncate">
                            {postureLabel(sess.posture)}
                            {sess.rmssdMs != null ? ` · RMSSD ${Math.round(sess.rmssdMs)} ms` : ''}
                            {sess.sdnnMs != null ? ` · SDNN ${Math.round(sess.sdnnMs)} ms` : ''}
                          </div>
                        </div>
                        <span className="font-mono text-[#8E8A82] shrink-0 text-right tabular-nums">
                          {sess.meanHr != null ? `${sess.meanHr} bpm` : ''}
                          {sess.avgCoherencePct != null ? ` · ${sess.avgCoherencePct}%` : ''}
                        </span>
                      </div>
                    ))}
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
      <section className="nordic-card pt-breath-card rounded-[24px] p-4 sm:p-5 mb-3.5 shrink-0">
        <div
          role="button"
          tabIndex={0}
          onClick={() => onOpen('hub')}
          onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen('hub'); } }}
          className="cursor-pointer group"
        >
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-[0.12em] pt-eyebrow-rest flex items-center gap-1.5">
              <span>〰</span>
              <span>{tr('Andning & HRV', 'Breathing & HRV')}</span>
            </span>
            <span className="text-[11px] font-medium text-[#A6A198] group-hover:text-[#F4F1EA] transition-colors shrink-0">
              {rf ? tr('Labb & test ›', 'Lab & test ›') : tr('Öppna ›', 'Open ›')}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <div className="text-[16px] font-bold text-[#F4F1EA] truncate">
              {rf
                ? tr(`Resonans ${formatBpmNum(activeBpm)} /min`, `Resonance ${formatBpmNum(activeBpm)} /min`)
                : tr('Hitta ditt resonanstempo', 'Find your resonance pace')}
            </div>
            {bState.sessions && bState.sessions[0] && (
              <span className="text-[10px] text-[#837F77] shrink-0 tabular-nums">{fmtDate(bState.sessions[0].date)}</span>
            )}
          </div>
          <div className="text-[11.5px] text-[#A6A198] mt-0.5 leading-snug">
            {rf
              ? `${rhythmHint ? `${rhythmHint} · ` : ''}${postureLabel(rf.posture)}`
              : tr('HRV-test med pulsband/klocka, teknik & lugn andning', 'HRV test with strap/watch, technique & quick calm')}
          </div>
        </div>

        <div className="flex gap-2 mt-3.5">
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
