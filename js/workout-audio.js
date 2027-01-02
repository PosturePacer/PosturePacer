/*
 * Shared Web Audio tone cues and TTS voice helper for workouts and cardio.
 * Exposes window.WorkoutAudio (and module.exports in Node).
 */
(function (root) {
  'use strict';

  let audioCtx = null;

  function ensureAudioCtx() {
    if (typeof window === 'undefined') return null;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) audioCtx = new AC();
    return audioCtx;
  }

  function unlockAudio() {
    try {
      const ctx = ensureAudioCtx();
      if (ctx && ctx.state === 'suspended') {
        const p = ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
    } catch (e) {}
  }

  function playTone(freq, duration = 0.3, vol = 1.0, soft = false, wave = 'sine') {
    try {
      if (typeof window === 'undefined' || !freq || freq <= 0 || !vol || vol <= 0) return;
      const ctx = ensureAudioCtx();
      if (!ctx) return;
      const schedule = () => {
        try {
          const now = ctx.currentTime;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = wave;
          osc.frequency.setValueAtTime(freq, now);
          gain.gain.setValueAtTime(0, now);

          if (soft === 'firm') {
            gain.gain.linearRampToValueAtTime(vol * 2.1, now + 0.015);
            gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
          } else if (soft === 'warm') {
            gain.gain.linearRampToValueAtTime(vol * 1.35, now + 0.03);
            gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
          } else if (soft) {
            gain.gain.linearRampToValueAtTime(vol * 0.5, now + 0.1);
            gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
          } else {
            gain.gain.linearRampToValueAtTime(vol * 2.5, now + 0.05);
            gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
          }

          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.onended = () => { try { osc.disconnect(); gain.disconnect(); } catch (e) {} };
          osc.start(now);
          osc.stop(now + duration);
        } catch (e) {}
      };
      if (ctx.state === 'suspended') {
        const p = ctx.resume();
        if (p && typeof p.then === 'function') p.then(schedule).catch(() => {});
        else schedule();
      } else {
        schedule();
      }
    } catch (e) {}
  }

  function playExerciseCue(cue, timerVol, brakeVol) {
    const tones = {
      work: [[660, 0.4]],
      rest: [[440, 0.4]],
      brake: [[350, 0.15, 0, true]],
      cooldownStart: [[440, 1.5, 0, true]],
      cooldownChange: [[523, 1.0, 0, true], [440, 1.5, 400, true]],
      cooldownDone: [[523, 1.0, 0, true], [440, 1.0, 400, true], [349, 2.5, 800, true]],
      done: [[523, 0.2, 0], [784, 0.2, 400], [1046, 0.6, 600]],
      zoneIn: [[262, 0.22, 0, 'warm', 'triangle'], [330, 0.22, 115, 'warm', 'triangle'], [392, 0.42, 230, 'warm', 'triangle']],
      zoneAbove: [[466, 0.13, 0, 'firm', 'triangle'], [466, 0.13, 135, 'firm', 'triangle'], [349, 0.28, 275, 'warm', 'triangle']],
      zoneBelow: [[262, 0.18, 0, 'warm', 'triangle'], [220, 0.32, 165, 'warm', 'triangle']]
    };
    const pending = [];
    (tones[cue] || []).forEach(([freq, duration, delay = 0, soft = false, wave = 'sine']) => {
      const play = () => playTone(freq, duration, cue === 'brake' ? brakeVol * 2.5 : timerVol, soft, wave);
      if (delay) pending.push(setTimeout(play, delay));
      else play();
    });
    return () => pending.forEach(clearTimeout);
  }

  function speakText(text, vol = 1.0) {
    try {
      if (typeof window === 'undefined' || !text) return;
      const v = Math.min(1.0, Math.max(0, vol));
      const I18N = root.I18N;
      const langTag = I18N && typeof I18N.locale === 'function' ? I18N.locale() : 'sv-SE';
      if (window.AndroidTts) {
        if (v > 0 && typeof window.AndroidTts.speakLang === 'function') {
          window.AndroidTts.speakLang(String(text), v, langTag);
          return;
        }
        if (v > 0 && typeof window.AndroidTts.speak === 'function') {
          window.AndroidTts.speak(String(text), v);
          return;
        }
      }
      if (!window.speechSynthesis) return;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = langTag;
      utterance.rate = 0.95;
      // Max volym är 1.0 fysiskt i webbläsaren.
      utterance.volume = v;
      window.speechSynthesis.speak(utterance);
    } catch (e) {}
  }

  const api = { playTone, playExerciseCue, speakText, unlockAudio };
  root.WorkoutAudio = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
