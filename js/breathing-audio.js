/*
 * Breathing Web Audio synthesizer, recorded voice guide, haptics, native BLE drain,
 * and foreground/background dual ticker.
 * Exposes window.BreathingAudio (and module.exports in Node).
 */
(function (root) {
  "use strict";

  function decodeBle(rawJson, parseHR) {
    if (root.BreathingHelpers && typeof root.BreathingHelpers.decodeNativeBlePackets === "function") {
      return root.BreathingHelpers.decodeNativeBlePackets(rawJson, parseHR);
    }
    return [];
  }

  function isContinuousAudioMode(mode) {
    if (root.BreathingHelpers && typeof root.BreathingHelpers.isContinuousAudioMode === "function") {
      return root.BreathingHelpers.isContinuousAudioMode(mode);
    }
    return mode === 'breath_tone' || mode === 'human_breath' || mode === 'ocean';
  }

  function getBreathingFocusBridge() {
    if (typeof window === 'undefined' || !window.AndroidCardio) return null;
    return window.AndroidCardio;
  }

  function requestNativeBreathingDuck(durationMs) {
    const bridge = getBreathingFocusBridge();
    if (!bridge || typeof bridge.requestBreathingDuck !== 'function') return;
    const ms = Math.round(durationMs);
    if (!isFinite(ms) || ms <= 0) return;
    try { bridge.requestBreathingDuck(ms); } catch (e) {}
  }

  function setNativeBreathingContinuousFocus(active) {
    const bridge = getBreathingFocusBridge();
    if (!bridge || typeof bridge.setBreathingContinuousFocus !== 'function') return;
    try { bridge.setBreathingContinuousFocus(!!active); } catch (e) {}
  }

  function setNativeBreathingVoiceFocus(active) {
    const bridge = getBreathingFocusBridge();
    if (!bridge || typeof bridge.setBreathingVoiceFocus !== 'function') return;
    try { bridge.setBreathingVoiceFocus(!!active); } catch (e) {}
  }

  // ---------- MJUK WEB AUDIO-SYNTH FÖR ÖGON-STÄNGD ANDNING ----------
  function createBreathAudio() {
    let ctx = null;
    let activeContMode = null;
    let fgContinuousFocus = false;

    function setFgContinuousFocus(active) {
      const next = !!active;
      if (fgContinuousFocus === next) return;
      fgContinuousFocus = next;
      setNativeBreathingContinuousFocus(next);
    }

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
      setFgContinuousFocus(false);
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
      if (notes.length > 0) requestNativeBreathingDuck(1150);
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
      if (partials.length > 0) requestNativeBreathingDuck(phase === 'inhale2' ? 1200 : 2100);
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
      setFgContinuousFocus(true);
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
      requestNativeBreathingDuck(1650);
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
      requestNativeBreathingDuck(2500);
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
            requestNativeBreathingDuck(2000);
            playSampleBuffer(prefix + '_inhale', vol, 0.12, true);
            previewTimer = setTimeout(() => {
              if (sampleCache[prefix + '_exhale']) {
                requestNativeBreathingDuck(2400);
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
      setFgContinuousFocus(false);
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
    let fgVoiceFocus = false;
    let stateCb = null;
    let playRunId = 0;

    function notify(next) {
      speaking = !!next;
      if (fgVoiceFocus !== speaking) {
        fgVoiceFocus = speaking;
        setNativeBreathingVoiceFocus(speaking);
      }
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

  function clearNativeBlePackets() {
    const bridge = getNativeCardioBridge();
    if (!bridge || typeof bridge.drainBlePackets !== 'function') return;
    try { bridge.drainBlePackets(); } catch (e) {}
  }

  function drainNativeBlePackets(onPacket) {
    const bridge = getNativeCardioBridge();
    if (!bridge || typeof bridge.drainBlePackets !== "function") return 0;
    const parseHR = root.HR && root.HR.parseHeartRate;
    if (!parseHR) return 0;
    try {
      const items = decodeBle(bridge.drainBlePackets(), parseHR);
      for (let i = 0; i < items.length; i++) {
        onPacket(items[i].tsMs, items[i].parsed);
      }
      return items.length;
    } catch (e) {
      return 0;
    }
  }

  // Kör 60 fps requestAnimationFrame i förgrund och växlar automatiskt till setInterval när appen/fliken är i bakgrunden.
  // Inkluderar felisolering, focus/pageshow-återhämtning och en lätt watchdog om Android WebView pausar rAF i förgrund.
  function startDualTicker(onTick, onVisibilityResume, bgIntervalMs = 120, onVisibilityHide = null) {
    let alive = true;
    let rafId = null;
    let bgId = null;
    let watchdogId = null;
    let lastTickMs = Date.now();
    let wasHidden = typeof document !== 'undefined' ? !!document.hidden : false;

    const clearDrivers = () => {
      if (rafId != null) { cancelAnimationFrame(rafId); rafId = null; }
      if (bgId != null) { clearInterval(bgId); bgId = null; }
    };

    const safeTick = () => {
      lastTickMs = Date.now();
      try {
        return onTick();
      } catch (e) {
        return true;
      }
    };

    const runRaf = () => {
      rafId = null;
      if (!alive) return;
      if (typeof document !== 'undefined' && document.hidden) {
        startAppropriate();
        return;
      }
      const keep = safeTick();
      if (keep === false || !alive) {
        alive = false;
        clearDrivers();
        if (watchdogId != null) { clearInterval(watchdogId); watchdogId = null; }
        return;
      }
      rafId = requestAnimationFrame(runRaf);
    };

    const startAppropriate = () => {
      clearDrivers();
      if (!alive) return;
      if (typeof document !== 'undefined' && document.hidden) {
        bgId = setInterval(() => {
          if (!alive) return;
          if (safeTick() === false) {
            alive = false;
            clearDrivers();
            if (watchdogId != null) { clearInterval(watchdogId); watchdogId = null; }
          }
        }, bgIntervalMs);
      } else {
        rafId = requestAnimationFrame(runRaf);
      }
    };

    const handleResume = () => {
      if (!alive) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      if (wasHidden) {
        wasHidden = false;
        if (onVisibilityResume) {
          try { onVisibilityResume(); } catch (e) {}
        }
      }
      if (rafId == null) startAppropriate();
    };

    const onVis = () => {
      if (!alive) return;
      if (typeof document !== 'undefined') {
        if (document.hidden) {
          wasHidden = true;
          if (onVisibilityHide) {
            try { onVisibilityHide(); } catch (e) {}
          }
        } else {
          wasHidden = false;
          if (onVisibilityResume) {
            try { onVisibilityResume(); } catch (e) {}
          }
        }
      }
      startAppropriate();
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVis);
    }
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('focus', handleResume);
      window.addEventListener('pageshow', handleResume);
    }
    // Watchdog: om Android WebView tappar/stryper requestAnimationFrame i förgrund, väck loopen igen.
    watchdogId = setInterval(() => {
      if (!alive) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      if (Date.now() - lastTickMs > 600) {
        if (safeTick() === false) {
          alive = false;
          clearDrivers();
          if (watchdogId != null) { clearInterval(watchdogId); watchdogId = null; }
          return;
        }
        startAppropriate();
      }
    }, 700);

    startAppropriate();

    return () => {
      alive = false;
      clearDrivers();
      if (watchdogId != null) { clearInterval(watchdogId); watchdogId = null; }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVis);
      }
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('focus', handleResume);
        window.removeEventListener('pageshow', handleResume);
      }
    };
  }

  const api = {
    createBreathAudio,
    createVoiceGuide,
    vibratePhase,
    getNativeCardioBridge,
    isNativeBgHandlingAudio,
    requestNativeBreathingDuck,
    setNativeBreathingContinuousFocus,
    setNativeBreathingVoiceFocus,
    clearNativeBlePackets,
    drainNativeBlePackets,
    startDualTicker
  };

  root.BreathingAudio = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
