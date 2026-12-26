// Säkerhetsfokuserad HR-zonkontroller för experimentell styrning av smart cykel (FTMS).
// Ren JS, deterministisk och testbar i Node.
(function (root) {
  'use strict';

  var STALE_HR_MS = 8000;
  var MIN_ACTIVE_CADENCE_RPM = 25;
  var DEFAULT_MANUAL_COOLDOWN_SEC = 30;
  var DEFAULT_STEP_UP_SEC = 25;
  var DEFAULT_STEP_DOWN_SEC = 10;
  var FAST_STEP_DOWN_SEC = 5;
  var FAST_OVER_BPM = 8;
  var DEFAULT_GRACE_SEC = 25;

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function localZoneStatus(bpm, zoneKey, target, tolerance) {
    if (root && root.HR && typeof root.HR.zoneStatus === 'function') {
      return root.HR.zoneStatus(bpm, zoneKey, target, tolerance);
    }
    var judged = { base: 1, mss: 1, race: 1, active_rest: 1, cooldown: 1, recovery: 1 };
    if (!bpm || !target || !judged[zoneKey]) return null;
    var tolLow = 0, tolHigh = 0;
    if (typeof tolerance === 'number' && tolerance > 0) {
      tolLow = tolerance;
      tolHigh = tolerance;
    } else if (tolerance && typeof tolerance === 'object') {
      if (tolerance.low > 0) tolLow = tolerance.low;
      if (tolerance.high > 0) tolHigh = tolerance.high;
    }
    if (target.high != null && bpm > target.high) {
      return (tolHigh > 0 && bpm <= target.high + tolHigh) ? 'near' : 'above';
    }
    if (target.low != null && bpm < target.low) {
      return (tolLow > 0 && bpm >= target.low - tolLow) ? 'near' : 'below';
    }
    return 'in';
  }

  function createController() {
    var curSegKey = null;
    var segStartMs = 0;
    var outDir = null;
    var outSinceMs = null;
    var lastActionMs = 0;
    var manualPauseUntilMs = 0;

    function resetOut() {
      outDir = null;
      outSinceMs = null;
    }

    return {
      noteManualOverride: function (nowMs, cooldownSec) {
        var cd = cooldownSec == null ? DEFAULT_MANUAL_COOLDOWN_SEC : cooldownSec;
        manualPauseUntilMs = (nowMs || Date.now()) + cd * 1000;
        resetOut();
      },
      reset: function () {
        curSegKey = null;
        segStartMs = 0;
        resetOut();
        lastActionMs = 0;
        manualPauseUntilMs = 0;
      },
      update: function (input) {
        input = input || {};
        var nowMs = input.nowMs != null ? input.nowMs : Date.now();
        var segKey = input.segKey;
        var segZone = input.segZone;

        if (segKey !== curSegKey) {
          curSegKey = segKey;
          segStartMs = nowMs;
          resetOut();
        }

        if (!input.running || input.paused || input.betaBlocker) {
          resetOut();
          return { action: 'hold', reason: 'inactive' };
        }

        if (nowMs < manualPauseUntilMs) {
          return { action: 'hold', reason: 'manual_cooldown', waitSec: Math.ceil((manualPauseUntilMs - nowMs) / 1000) };
        }

        var hrBpm = input.hrBpm;
        var hrTs = input.hrTs;
        if (!hrBpm || hrBpm < 30 || hrBpm > 250 || input.hrContact === false || !hrTs || (nowMs - hrTs) > STALE_HR_MS) {
          resetOut();
          return { action: 'hold', reason: 'no_hr' };
        }

        if (segZone === 'warmup') {
          resetOut();
          return { action: 'hold', reason: 'warmup' };
        }

        var status = localZoneStatus(hrBpm, segZone, input.target, input.tolerance);
        if (status === null) {
          resetOut();
          return { action: 'hold', reason: 'no_zone' };
        }

        if (status === 'in' || status === 'near') {
          resetOut();
          return { action: 'hold', reason: 'in_zone' };
        }

        var mode = input.mode === 'power' ? 'power' : 'resistance';
        var caps = input.caps || {};
        var minCap = caps.min != null ? caps.min : (mode === 'power' ? 20 : 1);
        var maxCap = caps.max != null ? caps.max : (mode === 'power' ? 150 : 24);
        var step = input.minStep != null ? input.minStep : (mode === 'power' ? 5 : 1);
        var current = mode === 'power'
          ? (input.currentWatts != null ? input.currentWatts : minCap)
          : (input.currentLevel != null ? input.currentLevel : minCap);

        var stepDownMs = (input.stepDownSec != null ? input.stepDownSec : DEFAULT_STEP_DOWN_SEC) * 1000;
        var stepUpMs = (input.stepUpSec != null ? input.stepUpSec : DEFAULT_STEP_UP_SEC) * 1000;
        var graceMs = (input.graceSec != null ? input.graceSec : DEFAULT_GRACE_SEC) * 1000;

        // För hög puls: sänk snabbt (även under nedvarvning/vila/återhämtning).
        if (status === 'above') {
          if (outDir !== 'above') {
            outDir = 'above';
            outSinceMs = nowMs;
            return { action: 'hold', reason: 'confirming_high' };
          }
          var fastHigh = input.target && input.target.high != null && hrBpm >= input.target.high + FAST_OVER_BPM;
          var neededDown = fastHigh ? Math.min(stepDownMs, FAST_STEP_DOWN_SEC * 1000) : stepDownMs;
          if (nowMs - outSinceMs < neededDown || (lastActionMs && nowMs - lastActionMs < neededDown)) {
            return { action: 'hold', reason: 'confirming_high' };
          }
          var nextDown = clamp(current - step, minCap, maxCap);
          if (nextDown === current) {
            return { action: 'hold', reason: 'at_min' };
          }
          lastActionMs = nowMs;
          outSinceMs = nowMs;
          return { action: 'down', value: nextDown, mode: mode, reason: fastHigh ? 'fast_high_hr' : 'high_hr' };
        }

        // För låg puls: öka aldrig under cooldown/recovery/active_rest eller vid låg kadens.
        if (segZone === 'cooldown' || segZone === 'recovery' || segZone === 'active_rest') {
          resetOut();
          return { action: 'hold', reason: 'recovery_no_increase' };
        }
        if (input.cadenceRpm != null && input.cadenceRpm < MIN_ACTIVE_CADENCE_RPM) {
          resetOut();
          return { action: 'hold', reason: 'low_cadence' };
        }
        if (nowMs - segStartMs < graceMs) {
          return { action: 'hold', reason: 'grace' };
        }
        if (outDir !== 'below') {
          outDir = 'below';
          outSinceMs = nowMs;
          return { action: 'hold', reason: 'confirming_low' };
        }
        if (nowMs - outSinceMs < stepUpMs || (lastActionMs && nowMs - lastActionMs < stepUpMs)) {
          return { action: 'hold', reason: 'confirming_low' };
        }
        var nextUp = clamp(current + step, minCap, maxCap);
        if (nextUp === current) {
          return { action: 'hold', reason: 'at_max' };
        }
        lastActionMs = nowMs;
        outSinceMs = nowMs;
        return { action: 'up', value: nextUp, mode: mode, reason: 'low_hr' };
      }
    };
  }

  var api = {
    STALE_HR_MS: STALE_HR_MS,
    MIN_ACTIVE_CADENCE_RPM: MIN_ACTIVE_CADENCE_RPM,
    DEFAULT_MANUAL_COOLDOWN_SEC: DEFAULT_MANUAL_COOLDOWN_SEC,
    DEFAULT_STEP_UP_SEC: DEFAULT_STEP_UP_SEC,
    DEFAULT_STEP_DOWN_SEC: DEFAULT_STEP_DOWN_SEC,
    DEFAULT_GRACE_SEC: DEFAULT_GRACE_SEC,
    createController: createController
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BikeHrController = api;
})(typeof window !== 'undefined' ? window : globalThis);
