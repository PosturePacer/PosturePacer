/*
 * Dagsgräns: "dygnet" börjar kl. N (standard 3) i stället för 00:00, så att pass efter midnatt
 * räknas till samma dag som kvällens pass (och vilodagar/CHOP-framflyttning byter dag först då).
 * Alla "idag"-beräkningar går via DayBoundary.now()/shift(). Ren JS, körbar i Node.
 * Lagring: 'pots_dayhour_v1' (heltal 0–6 som text). window.DayBoundary.
 */
(function (root) {
  'use strict';

  var KEY = 'pots_dayhour_v1';
  var DEFAULT_HOUR = 3;
  var MAX_HOUR = 6;
  var override = null;

  function clamp(h) {
    h = Math.round(Number(h));
    if (!isFinite(h)) return DEFAULT_HOUR;
    return Math.max(0, Math.min(MAX_HOUR, h));
  }

  function getHour() {
    if (override != null) return override;
    try {
      var raw = root.localStorage && root.localStorage.getItem(KEY);
      if (raw != null && raw !== '') return clamp(raw);
    } catch (e) {}
    return root.localStorage ? DEFAULT_HOUR : 0; // Node/tester utan lagring: ingen förskjutning
  }

  function setHour(h) {
    var v = clamp(h);
    try { if (root.localStorage) root.localStorage.setItem(KEY, String(v)); } catch (e) {}
    return v;
  }

  // Test-hook: tvinga timme utan lagring (null återställer).
  function _setOverride(h) { override = h == null ? null : clamp(h); }

  // Date vars lokala Y/M/D är "effektivt datum" för tidpunkten.
  function shift(date, hour) {
    var d = date instanceof Date ? date : new Date(date);
    if (isNaN(d.getTime())) return d;
    return new Date(d.getTime() - (hour == null ? getHour() : hour) * 3600000);
  }

  function now() { return shift(new Date()); }

  // Millisekunder till nästa dagsgräns.
  function msUntilNextBoundary(from) {
    var h = getHour();
    var f = from instanceof Date ? from : new Date();
    var next = new Date(f.getFullYear(), f.getMonth(), f.getDate(), h, 0, 0, 0);
    if (next <= f) next = new Date(f.getFullYear(), f.getMonth(), f.getDate() + 1, h, 0, 0, 0);
    return Math.max(1000, next - f);
  }

  root.DayBoundary = {
    KEY: KEY, DEFAULT_HOUR: DEFAULT_HOUR, MAX_HOUR: MAX_HOUR,
    getHour: getHour, setHour: setHour, shift: shift, now: now,
    msUntilNextBoundary: msUntilNextBoundary, _setOverride: _setOverride
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.DayBoundary;
})(typeof window !== 'undefined' ? window : globalThis);
