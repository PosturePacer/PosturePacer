/*
 * Pure, Node-testable breathing formatting, preset selection, curve smoothing,
 * and native BLE packet decoding helpers.
 * Exposes window.BreathingHelpers (and module.exports in Node).
 */
(function (root) {
  'use strict';

  function makeTr(i18n) {
    return function tr(sv, en) {
      return (i18n && typeof i18n.isEn === 'function' && i18n.isEn()) ? en : sv;
    };
  }

  const POSTURE_OPTS = [
    { value: 'supine',   sv: 'Liggande',     en: 'Supine',   hintSv: 'Rekommenderas', hintEn: 'Recommended' },
    { value: 'reclined', sv: 'Halvsittande', en: 'Reclined', hintSv: 'Skonsamt',      hintEn: 'Gentle' },
    { value: 'seated',   sv: 'Sittande',     en: 'Seated',   hintSv: 'Upprätt',       hintEn: 'Upright' },
    { value: 'standing', sv: 'Stående',      en: 'Standing', hintSv: 'Upprätt',       hintEn: 'Upright' }
  ];

  function postureLabel(p, i18n) {
    const tr = makeTr(i18n !== undefined ? i18n : root.I18N);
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
    { id: 'chime',       sv: 'Klang',      en: 'Chime',        descSv: 'Mjuk ton vid vändning',   descEn: 'Soft chime on turns' },
    { id: 'bowl',        sv: 'Klangskål',  en: 'Singing bowl', descSv: 'Djup varm klangskål',     descEn: 'Warm resonant singing bowl' },
    { id: 'breath_tone', sv: 'Klangmatta', en: 'Ambient pad',  descSv: 'Varm cello- & harpaklang', descEn: 'Warm cello & harp pad' },
    { id: 'off',         sv: 'Tyst',       en: 'Silent',       descSv: 'Endast cirkel / haptik',  descEn: 'Visual / haptics only' }
  ];

  function isContinuousAudioMode(mode) {
    return mode === 'breath_tone' || mode === 'human_breath' || mode === 'ocean';
  }

  function audioModeLabel(mode, i18n) {
    const tr = makeTr(i18n !== undefined ? i18n : root.I18N);
    const found = AUDIO_MODES.find(m => m.id === mode);
    return found ? tr(found.sv, found.en) : tr('Klang', 'Chime');
  }

  function nextAudioMode(mode) {
    const idx = AUDIO_MODES.findIndex(m => m.id === mode);
    return AUDIO_MODES[(idx + 1 + AUDIO_MODES.length) % AUDIO_MODES.length].id;
  }

  function formatBreathNotifTime(sec) {
    const s = Math.max(0, Math.ceil(sec || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${r < 10 ? '0' : ''}${r}`;
  }

  function breathNotifPhaseLabel(phase, i18n) {
    const tr = makeTr(i18n !== undefined ? i18n : root.I18N);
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

  function formatPaceRhythmCompact(pace, i18n) {
    if (!pace) return '';
    const tr = makeTr(i18n !== undefined ? i18n : root.I18N);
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

  function presetMinutesFor(preset, st) {
    const m = st && st.prefs && st.prefs.presetMinutes && Number(st.prefs.presetMinutes[preset.id]);
    return m >= 1 && m <= 60 ? m : ((preset && preset.defaultMinutes) || 5);
  }

  function defaultAcutePresetFor(st, bp) {
    const BP = bp || root.BreathingProtocols;
    const presets = (BP && Array.isArray(BP.DOSAGE_PRESETS)) ? BP.DOSAGE_PRESETS : [];
    const wanted = st && st.prefs && st.prefs.defaultAcutePresetId;
    const match = wanted && presets.find(d => d.id === wanted && d.category === 'acute');
    return match || presets.find(d => d.id === 'standing_relief') || presets[0];
  }

  function decodeBase64Bytes(b64) {
    if (typeof atob === 'function') {
      const bin = atob(b64);
      const buf = new ArrayBuffer(bin.length);
      const u8 = new Uint8Array(buf);
      for (let j = 0; j < bin.length; j++) u8[j] = bin.charCodeAt(j);
      return buf;
    }
    if (typeof Buffer !== 'undefined') {
      const b = Buffer.from(b64, 'base64');
      const buf = new ArrayBuffer(b.length);
      new Uint8Array(buf).set(b);
      return buf;
    }
    throw new Error('No base64 decoder available');
  }

  function decodeNativeBlePackets(rawJson, parseHR) {
    if (!rawJson || rawJson === '[]' || typeof parseHR !== 'function') return [];
    let arr;
    try { arr = JSON.parse(rawJson); } catch (e) { return []; }
    if (!Array.isArray(arr) || !arr.length) return [];
    const out = [];
    for (let i = 0; i < arr.length; i++) {
      const item = arr[i];
      if (!Array.isArray(item) || item.length < 2) continue;
      const tsMs = Number(item[0]);
      const b64 = item[1];
      if (!isFinite(tsMs) || typeof b64 !== 'string' || !b64) continue;
      try {
        const buf = decodeBase64Bytes(b64);
        const parsed = parseHR(new DataView(buf));
        if (parsed && parsed.bpm > 0) {
          out.push({ tsMs, b64, parsed });
        }
      } catch (e) {}
    }
    return out;
  }

  // 1-till-1-deduplicering mellan live-strömmen (window.__onNativeBle) och Androids
  // bakgrundsbuffert (drainBlePackets) så samma BLE-paket aldrig dubbelräknas i RR-serien.
  function createBlePacketDeduper(opts) {
    const windowMs = (opts && opts.windowMs > 0) ? opts.windowMs : 5000;
    const maxEntries = (opts && opts.maxEntries > 0) ? opts.maxEntries : 2400;
    let live = [];
    let drained = [];

    function prune(list, nowTs) {
      if (list.length <= maxEntries) return list;
      const keep = [];
      for (let i = Math.max(0, list.length - maxEntries); i < list.length; i++) {
        if (!list[i].used || (nowTs - list[i].ts) <= windowMs) keep.push(list[i]);
      }
      return keep;
    }

    function consumeMatch(list, raw, ts) {
      if (!raw || !isFinite(ts)) return false;
      let bestIdx = -1;
      let bestDiff = Infinity;
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (e.used || e.raw !== raw) continue;
        const diff = Math.abs(e.ts - ts);
        if (diff <= windowMs && diff < bestDiff) {
          bestDiff = diff;
          bestIdx = i;
        }
      }
      if (bestIdx >= 0) {
        list[bestIdx].used = true;
        return true;
      }
      return false;
    }

    return {
      reset() {
        live = [];
        drained = [];
      },
      acceptLive(tsMs, rawB64) {
        if (!rawB64) return true;
        const ts = isFinite(tsMs) ? tsMs : Date.now();
        if (consumeMatch(drained, rawB64, ts)) return false;
        live.push({ ts, raw: rawB64, used: false });
        if (live.length > maxEntries) live = prune(live, ts);
        return true;
      },
      acceptDrained(tsMs, rawB64) {
        if (!rawB64) return true;
        const ts = isFinite(tsMs) ? tsMs : Date.now();
        if (consumeMatch(live, rawB64, ts)) return false;
        drained.push({ ts, raw: rawB64, used: false });
        if (drained.length > maxEntries) drained = prune(drained, ts);
        return true;
      }
    };
  }

  const api = {
    POSTURE_OPTS,
    AUDIO_MODES,
    postureLabel,
    formatPaceShort,
    formatBpmNum,
    isContinuousAudioMode,
    audioModeLabel,
    nextAudioMode,
    formatBreathNotifTime,
    breathNotifPhaseLabel,
    breathNotifPhaseArrow,
    breathWaveDots,
    formatPaceRhythmCompact,
    smoothCurveValues,
    presetMinutesFor,
    defaultAcutePresetFor,
    decodeNativeBlePackets,
    createBlePacketDeduper
  };

  root.BreathingHelpers = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
