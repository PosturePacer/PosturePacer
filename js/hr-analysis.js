// Pulsanalys: zonstatus, varningar och inspelning av en pulskurva. Ren JS.
(function (root) {
  'use strict';

  var SAMPLE_SEC = 5;
  var GAP_THRESHOLD_SEC = 30;
  var MIN_AGGREGATE_COVERAGE_PCT = 60;
  // Zoner där pulsen bedöms. Uppvärmning och intervallvila är fria.
  var JUDGED = { base: 1, mss: 1, race: 1, active_rest: 1, cooldown: 1, recovery: 1 };
  // I CHOP-läget bedöms inte nedvarvning och aktiv vila mot pulstak så att pulsen får sjunka naturligt.
  var CHOP_UNJUDGED = { cooldown: 1, active_rest: 1 };

  var ADAPT_ZONE_TOLERANCE = { low: 4, high: 2 };

  // target = {low, high} (null = ingen gräns).
  // tolerance = valfri mjuk marginal (tal eller {low, high}); ger 'near' precis utanför målet.
  // opts = { unjudged } valfri tabell för att undanta zoner (t.ex. CHOP_UNJUDGED).
  // Returnerar below | near | in | above | null.
  function zoneStatus(bpm, zoneKey, target, tolerance, opts) {
    if (!bpm || !target || !JUDGED[zoneKey] || (opts && opts.unjudged && opts.unjudged[zoneKey])) return null;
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

  // Glidande medelvärde över `windowSec` sekunder för lugnare zonbedömning (t.ex. mot andningsvariation).
  function createHrSmoother(opts) {
    opts = opts || {};
    var windowMs = (opts.windowSec == null ? 8 : opts.windowSec) * 1000;
    var samples = [];
    var lastTs = null;

    function prune(nowMs) {
      var cutoff = nowMs - windowMs;
      while (samples.length && samples[0].ts < cutoff) samples.shift();
    }

    function avg() {
      if (!samples.length) return null;
      var sum = 0;
      for (var i = 0; i < samples.length; i++) sum += samples[i].bpm;
      return Math.round(sum / samples.length);
    }

    function computeStats() {
      if (!samples.length) return { mean: null, sd: null, count: 0 };
      var sum = 0;
      for (var i = 0; i < samples.length; i++) sum += samples[i].bpm;
      var mean = sum / samples.length;
      var varSum = 0;
      for (var j = 0; j < samples.length; j++) {
        var d = samples[j].bpm - mean;
        varSum += d * d;
      }
      var sd = samples.length >= 2 ? Math.sqrt(varSum / samples.length) : 0;
      return { mean: mean, sd: sd, count: samples.length };
    }

    return {
      push: function (tsMs, bpm) {
        if (!tsMs || !bpm || bpm < 30 || bpm > 250) return avg();
        if (tsMs !== lastTs) {
          lastTs = tsMs;
          samples.push({ ts: tsMs, bpm: bpm });
        }
        prune(tsMs);
        return avg();
      },
      value: function (nowMs) {
        if (nowMs != null) prune(nowMs);
        return avg();
      },
      stats: function (nowMs) {
        if (nowMs != null) prune(nowMs);
        return computeStats();
      },
      reset: function () {
        samples = [];
        lastTs = null;
      }
    };
  }

  // Varnar först när pulsen legat utanför zonen sammanhängande i `delaySec`, därefter var `repeatSec`.
  // `graceSec` ger pulsen tid att ställa in sig efter segmentbyte.
  function createAlertTracker(opts) {
    opts = opts || {};
    var delay = (opts.delaySec == null ? 15 : opts.delaySec) * 1000;
    var repeat = (opts.repeatSec == null ? 30 : opts.repeatSec) * 1000;
    var grace = (opts.graceSec == null ? 30 : opts.graceSec) * 1000;
    var curSeg = null, segStart = 0, outSince = null, outStatus = null, lastAlert = 0;
    return {
      update: function (nowMs, status, segKey) {
        if (segKey !== curSeg) { curSeg = segKey; segStart = nowMs; outSince = null; outStatus = null; lastAlert = 0; }
        if (status !== 'above' && status !== 'below') { outSince = null; outStatus = null; return null; }
        if (nowMs - segStart < grace) return null;
        if (status !== outStatus) { outStatus = status; outSince = nowMs; return null; }
        if (nowMs - outSince < delay) return null;
        if (lastAlert && nowMs - lastAlert < repeat) return null;
        lastAlert = nowMs;
        return status;
      }
    };
  }

  // Ljudsignal endast vid bekräftad ingång och därefter en varaktig utgång över eller under zonen.
  function createZoneCueTracker(opts) {
    opts = opts || {};
    var enterDelay = (opts.enterDelaySec == null ? 2 : opts.enterDelaySec) * 1000;
    var leaveDelay = (opts.leaveDelaySec == null ? 8 : opts.leaveDelaySec) * 1000;
    var margin = opts.marginBpm == null ? 3 : opts.marginBpm;
    var marginLow = opts.marginLowBpm == null ? margin : opts.marginLowBpm;
    var marginHigh = opts.marginHighBpm == null ? margin : opts.marginHighBpm;
    var currentSegment = null, armed = false, inSince = null, outSince = null, outDir = null;

    function reset(segment) {
      currentSegment = segment;
      armed = false;
      inSince = null;
      outSince = null;
      outDir = null;
    }

    return {
      update: function (nowMs, bpm, segment, target) {
        if (segment !== currentSegment) reset(segment);
        if (!bpm || !target) { inSince = null; outSince = null; outDir = null; return null; }
        var inside = (target.low == null || bpm >= target.low) && (target.high == null || bpm <= target.high);
        if (inside) {
          outSince = null;
          outDir = null;
          if (armed) return null;
          if (inSince == null) inSince = nowMs;
          if (nowMs - inSince < enterDelay) return null;
          armed = true;
          return 'entered';
        }
        inSince = null;
        if (!armed) return null;
        var outsideDir = (target.high != null && bpm >= target.high + marginHigh) ? 'above'
          : (target.low != null && bpm <= target.low - marginLow) ? 'below'
          : null;
        if (!outsideDir) { outSince = null; outDir = null; return null; }
        if (outDir !== outsideDir) { outDir = outsideDir; outSince = nowMs; return null; }
        if (nowMs - outSince < leaveDelay) return null;
        armed = false;
        outSince = null;
        outDir = null;
        return outsideDir;
      }
    };
  }

  // Samlar pulsen i hinkar om SAMPLE_SEC sekunder av passtid (pauser räknas inte).
  function createRecorder(restore) {
    var b = {};
    if (restore && typeof restore === 'object' && !Array.isArray(restore) && restore.buckets && typeof restore.buckets === 'object' && !Array.isArray(restore.buckets)) {
      Object.keys(restore.buckets).forEach(function (k) {
        var kn = Number(k);
        var x = restore.buckets[k];
        if (!Number.isInteger(kn) || kn < 0) return;
        if (!x || typeof x !== 'object' || Array.isArray(x)) return;
        if (!Number.isFinite(x.n) || x.n <= 0 || !Number.isFinite(x.sum) || !Number.isFinite(x.max) || !Number.isFinite(x.min)) return;
        b[kn] = {
          n: x.n,
          sum: x.sum,
          max: x.max,
          min: x.min,
          zone: typeof x.zone === 'string' ? x.zone : null,
          status: typeof x.status === 'string' ? x.status : null,
          label: typeof x.label === 'string' ? x.label.slice(0, 90) : null
        };
      });
    }
    return {
      add: function (elapsedSec, bpm, meta) {
        if (!bpm || bpm < 30 || bpm > 250) return;
        var k = Math.floor(elapsedSec / SAMPLE_SEC);
        var x = b[k] || (b[k] = { n: 0, sum: 0, max: 0, min: 999, zone: null, status: null, label: null });
        x.n++; x.sum += bpm;
        if (bpm > x.max) x.max = bpm;
        if (bpm < x.min) x.min = bpm;
        if (meta) {
          x.zone = meta.zone || null;
          x.status = meta.status || null;
          if (meta.label) x.label = String(meta.label).slice(0, 90);
        }
      },
      count: function () { return Object.keys(b).length; },
      serialize: function () { return { buckets: b }; },
      result: function (totalSec) {
        var keys = Object.keys(b).map(Number).sort(function (p, q) { return p - q; });
        var curve = [], sum = 0, n = 0, max = 0, min = 999, judged = 0, inZone = 0, zones = {};
        var labels = [], labelMap = {};
        keys.forEach(function (k) {
          var x = b[k], avg = x.sum / x.n;
          var lblIdx = null;
          if (x.label) {
            if (labelMap[x.label] === undefined) {
              labelMap[x.label] = labels.length;
              labels.push(x.label);
            }
            lblIdx = labelMap[x.label];
          }
          var pt = [k * SAMPLE_SEC, Math.round(avg), x.zone, x.status];
          if (lblIdx != null) pt.push(lblIdx);
          curve.push(pt);
          sum += avg; n++;
          if (x.max > max) max = x.max;
          if (x.min < min) min = x.min;
          if (x.status) { judged++; if (x.status === 'in' || x.status === 'near') inZone++; }
          if (x.zone) {
            var z = zones[x.zone] || (zones[x.zone] = { n: 0, sum: 0, max: 0, judged: 0, inZone: 0 });
            z.n++; z.sum += avg;
            if (x.max > z.max) z.max = x.max;
            if (x.status) { z.judged++; if (x.status === 'in' || x.status === 'near') z.inZone++; }
          }
        });
        var byZone = {};
        Object.keys(zones).forEach(function (zk) {
          var z = zones[zk];
          byZone[zk] = { avg: Math.round(z.sum / z.n), max: z.max, inZonePct: z.judged ? Math.round(z.inZone / z.judged * 100) : null };
        });
        var hrRecovery = null;
        var cdIdx = -1;
        for (var ci = 0; ci < curve.length; ci++) {
          if (curve[ci][2] === 'cooldown') { cdIdx = ci; break; }
        }
        if (cdIdx >= 0) {
          var cdStartSec = curve[cdIdx][0];
          var startBpm = curve[cdIdx][1];
          if (cdIdx > 0) {
            var prevPt = curve[cdIdx - 1];
            var prevZone = prevPt[2];
            if ((prevZone === 'base' || prevZone === 'mss' || prevZone === 'race') && (cdStartSec - prevPt[0]) <= 15 && prevPt[1] > startBpm) {
              startBpm = prevPt[1];
            }
          }
          var findClosestBpm = function (targetSec) {
            var best = null, bestDiff = 16;
            for (var j = cdIdx; j < curve.length; j++) {
              var diff = Math.abs(curve[j][0] - targetSec);
              if (diff <= 15 && diff < bestDiff) { bestDiff = diff; best = curve[j][1]; }
            }
            return best;
          };
          var bpm60 = findClosestBpm(cdStartSec + 60);
          var bpm120 = findClosestBpm(cdStartSec + 120);
          if (bpm60 != null) {
            hrRecovery = {
              startBpm: startBpm,
              drop1Min: startBpm - bpm60,
              drop2Min: bpm120 != null ? startBpm - bpm120 : null
            };
          }
        }
        var out = {
          samples: n,
          avg: n ? Math.round(sum / n) : null,
          max: n ? max : null,
          min: n ? min : null,
          inZonePct: judged ? Math.round(inZone / judged * 100) : null,
          coveragePct: totalSec ? Math.min(100, Math.round(n * SAMPLE_SEC / totalSec * 100)) : null,
          durationSec: totalSec ? Math.round(totalSec) : null,
          byZone: byZone,
          curve: curve
        };
        if (hrRecovery) out.hrRecovery = hrRecovery;
        if (labels.length) out.labels = labels;
        return out;
      }
    };
  }

  var STANDARD_ZONES = [
    { key: 'z0', label: 'Under Z1', title: 'Vila / mycket lugnt', minPct: 0, maxPct: 50, color: 'slate' },
    { key: 'z1', label: 'Zon 1', title: 'Återhämtning', minPct: 50, maxPct: 60, color: 'sky' },
    { key: 'z2', label: 'Zon 2', title: 'Lätt', minPct: 60, maxPct: 70, color: 'emerald' },
    { key: 'z3', label: 'Zon 3', title: 'Medel', minPct: 70, maxPct: 80, color: 'amber' },
    { key: 'z4', label: 'Zon 4', title: 'Hård', minPct: 80, maxPct: 90, color: 'orange' },
    { key: 'z5', label: 'Zon 5', title: 'Max', minPct: 90, maxPct: 100, color: 'rose' }
  ];

  function resolveMaxHr(prefs, chopZones) {
    var custom = prefs && prefs.maxHr != null ? Number(prefs.maxHr) : NaN;
    if (Number.isFinite(custom) && custom >= 100 && custom <= 230) {
      return { maxHr: Math.round(custom), source: 'custom' };
    }
    var rpHigh = chopZones && chopZones.rpHigh != null ? Number(chopZones.rpHigh) : NaN;
    if (Number.isFinite(rpHigh) && rpHigh >= 110 && rpHigh <= 220) {
      return { maxHr: Math.min(220, Math.max(120, Math.round(rpHigh / 0.925))), source: 'estimated' };
    }
    return { maxHr: 190, source: 'default' };
  }

  function standardZoneBounds(maxHr) {
    var m = Math.round(Number(maxHr) || 190);
    return STANDARD_ZONES.map(function (z) {
      return {
        key: z.key,
        label: z.label,
        title: z.title,
        color: z.color,
        minPct: z.minPct,
        maxPct: z.maxPct,
        minBpm: z.minPct === 0 ? 0 : Math.round(m * z.minPct / 100),
        maxBpm: z.maxPct >= 100 ? m : Math.round(m * z.maxPct / 100)
      };
    });
  }

  function classifyStandardZone(bpm, maxHr) {
    if (bpm == null || !Number.isFinite(Number(bpm)) || !maxHr || maxHr <= 0) return null;
    var pct = (Number(bpm) / Number(maxHr)) * 100;
    var bounds = standardZoneBounds(maxHr);
    var hit = bounds[0];
    for (var i = 1; i < bounds.length; i++) {
      if (pct >= bounds[i].minPct) hit = bounds[i];
    }
    return Object.assign({}, hit, { pctOfMax: Math.round(pct) });
  }

  function standardZoneBreakdown(curve, maxHr) {
    if (!Array.isArray(curve) || !curve.length || !maxHr || maxHr <= 0) return null;
    var m = Math.round(Number(maxHr));
    var bounds = standardZoneBounds(m);
    var counts = {};
    bounds.forEach(function (z) { counts[z.key] = 0; });
    var valid = 0;
    curve.forEach(function (pt) {
      var bpm = Array.isArray(pt) ? Number(pt[1]) : Number(pt);
      if (!Number.isFinite(bpm) || bpm <= 0) return;
      var z = classifyStandardZone(bpm, m);
      if (z) { counts[z.key]++; valid++; }
    });
    if (!valid) return null;
    var totalSeconds = valid * SAMPLE_SEC;
    var zones = bounds.map(function (z) {
      var n = counts[z.key];
      return Object.assign({}, z, {
        samples: n,
        seconds: n * SAMPLE_SEC,
        pct: Math.round((n / valid) * 100)
      });
    });
    return { maxHr: m, totalSeconds: totalSeconds, zones: zones };
  }

  function isReliableCoverage(coveragePct) {
    return coveragePct == null || coveragePct >= MIN_AGGREGATE_COVERAGE_PCT;
  }

  function resolveCurveDurationSec(curve, durationSec, minutes) {
    var lastSec = 0;
    if (Array.isArray(curve) && curve.length) {
      var last = curve[curve.length - 1];
      lastSec = Array.isArray(last) ? (Number(last[0]) || 0) : (Number(last && last.sec) || 0);
    }
    var fromDur = durationSec != null && Number(durationSec) > 0 ? Math.round(Number(durationSec)) : 0;
    var fromMin = !fromDur && minutes != null && Number(minutes) > 0 ? Math.round(Number(minutes) * 60) : 0;
    return Math.max(fromDur, fromMin, lastSec);
  }

  // Analyserar luckor i en tidsstämplad pulskurva. Korta avbrott (< thresholdSec) ignoreras.
  function analyzeCurveGaps(curve, totalSec, opts) {
    var threshold = opts && opts.thresholdSec != null ? Number(opts.thresholdSec) : GAP_THRESHOLD_SEC;
    if (!Array.isArray(curve) || !curve.length) {
      return { spanSec: Math.max(0, Number(totalSec) || 0), gaps: [], segments: [], missingSec: 0, hasSignificantGaps: false };
    }
    var secs = curve.map(function (pt) {
      return Array.isArray(pt) ? (Number(pt[0]) || 0) : (Number(pt && pt.sec) || 0);
    });
    var firstSec = secs[0];
    var lastSec = secs[secs.length - 1];
    var spanSec = Math.max(Number(totalSec) || 0, lastSec);
    var gaps = [];
    var segments = [];
    var curSeg = [0];

    if (firstSec >= threshold) {
      gaps.push({ startSec: 0, endSec: firstSec, durationSec: firstSec, kind: 'start' });
    }
    for (var i = 1; i < secs.length; i++) {
      var dt = secs[i] - secs[i - 1];
      if (dt >= threshold) {
        gaps.push({ startSec: secs[i - 1], endSec: secs[i], durationSec: dt, kind: 'middle' });
        segments.push(curSeg);
        curSeg = [i];
      } else {
        curSeg.push(i);
      }
    }
    segments.push(curSeg);

    if (spanSec - lastSec >= threshold) {
      gaps.push({ startSec: lastSec, endSec: spanSec, durationSec: spanSec - lastSec, kind: 'end' });
    }

    var missingSec = 0;
    for (var g = 0; g < gaps.length; g++) missingSec += gaps[g].durationSec;

    return {
      spanSec: spanSec,
      gaps: gaps,
      segments: segments,
      missingSec: missingSec,
      hasSignificantGaps: gaps.length > 0
    };
  }

  // Tolkar en inspelad styrke-etikett (t.ex. "Knäböj · Set 1/3", "Vila → Utfall") till övningsnamn och fas.
  function parseExerciseLabel(label) {
    if (typeof label !== 'string') return { name: null, isRest: false, phase: null };
    var s = label.trim();
    if (!s) return { name: null, isRest: false, phase: null };
    if (s === 'Vila' || s === 'Rest' || s.indexOf('Vila → ') === 0 || s.indexOf('Rest → ') === 0) {
      return { name: null, isRest: true, phase: 'ex_rest' };
    }
    var sepIdx = s.indexOf(' · ');
    var name = (sepIdx >= 0 ? s.slice(0, sepIdx) : s).trim();
    var detail = sepIdx >= 0 ? s.slice(sepIdx + 3).trim() : '';
    var phase = 'work';
    if (detail.indexOf('Vila efter set') === 0 || detail.indexOf('Rest after set') === 0) phase = 'set_rest';
    else if (detail.indexOf('Redo') === 0 || detail.indexOf('Ready') === 0) phase = 'prepare';
    return { name: name || null, isRest: false, phase: phase };
  }

  // Grupperar en pulskurva med etiketter i kronologiska övningssegment.
  // Bevarar ordningen när användaren hoppar fram och tillbaka mellan övningar:
  // samma övning som återkommer senare får ett eget segment med samma colorIdx och ökat occurrence-nummer.
  function summarizeCurveExercises(curve, labels, opts) {
    if (!Array.isArray(curve) || !curve.length || !Array.isArray(labels) || !labels.length) return [];
    var gapThreshold = opts && opts.gapThresholdSec != null ? Number(opts.gapThresholdSec) : GAP_THRESHOLD_SEC;
    var segments = [];
    var cur = null;
    var nameToColor = {};
    var nextColorIdx = 0;
    var nameCounts = {};

    for (var i = 0; i < curve.length; i++) {
      var pt = curve[i];
      if (!Array.isArray(pt) || pt.length < 2) continue;
      var sec = Number(pt[0]) || 0;
      var bpm = Number(pt[1]) || 0;
      var lblIdx = pt.length >= 5 && pt[4] != null ? pt[4] : null;
      var rawLabel = lblIdx != null && labels[lblIdx] ? labels[lblIdx] : null;
      var parsed = parseExerciseLabel(rawLabel);

      if (!parsed.name) {
        cur = null;
        continue;
      }

      if (cur && cur.name === parsed.name && (sec - cur.endSec) < gapThreshold) {
        cur.endSec = sec;
        cur.endIdx = i;
        cur.samples++;
        cur.sum += bpm;
        if (bpm > cur.max) { cur.max = bpm; cur.peakIdx = i; cur.peakSec = sec; }
        if (bpm < cur.min) cur.min = bpm;
      } else {
        if (nameToColor[parsed.name] === undefined) {
          nameToColor[parsed.name] = nextColorIdx++;
        }
        nameCounts[parsed.name] = (nameCounts[parsed.name] || 0) + 1;
        cur = {
          name: parsed.name,
          colorIdx: nameToColor[parsed.name],
          occurrence: nameCounts[parsed.name],
          startSec: sec,
          endSec: sec,
          startIdx: i,
          endIdx: i,
          peakIdx: i,
          peakSec: sec,
          samples: 1,
          sum: bpm,
          max: bpm,
          min: bpm
        };
        segments.push(cur);
      }
    }

    return segments.map(function (seg) {
      return {
        name: seg.name,
        colorIdx: seg.colorIdx,
        occurrence: seg.occurrence,
        totalOccurrences: nameCounts[seg.name] || 1,
        startSec: seg.startSec,
        endSec: seg.endSec,
        durationSec: Math.max(SAMPLE_SEC, seg.endSec - seg.startSec + SAMPLE_SEC),
        startIdx: seg.startIdx,
        endIdx: seg.endIdx,
        peakIdx: seg.peakIdx,
        peakSec: seg.peakSec,
        samples: seg.samples,
        avg: Math.round(seg.sum / seg.samples),
        max: seg.max,
        min: seg.min
      };
    });
  }

  var api = {
    SAMPLE_SEC: SAMPLE_SEC,
    GAP_THRESHOLD_SEC: GAP_THRESHOLD_SEC,
    MIN_AGGREGATE_COVERAGE_PCT: MIN_AGGREGATE_COVERAGE_PCT,
    STANDARD_ZONES: STANDARD_ZONES,
    ADAPT_ZONE_TOLERANCE: ADAPT_ZONE_TOLERANCE,
    CHOP_UNJUDGED: CHOP_UNJUDGED,
    zoneStatus: zoneStatus,
    createHrSmoother: createHrSmoother,
    createAlertTracker: createAlertTracker,
    createZoneCueTracker: createZoneCueTracker,
    createRecorder: createRecorder,
    resolveMaxHr: resolveMaxHr,
    standardZoneBounds: standardZoneBounds,
    classifyStandardZone: classifyStandardZone,
    standardZoneBreakdown: standardZoneBreakdown,
    isReliableCoverage: isReliableCoverage,
    resolveCurveDurationSec: resolveCurveDurationSec,
    analyzeCurveGaps: analyzeCurveGaps,
    parseExerciseLabel: parseExerciseLabel,
    summarizeCurveExercises: summarizeCurveExercises
  };
  root.HR = Object.assign(root.HR || {}, api);
  if (typeof module !== 'undefined' && module.exports) module.exports = root.HR;
})(typeof window !== 'undefined' ? window : globalThis);
