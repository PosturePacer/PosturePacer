// Signalbehandling och resonansfrekvensanalys (RFA) för andningsträning.
// Ren JS utan beroenden, körbar i både webbläsare och Node. Exponerar window.BreathingDSP.
(function (root) {
  'use strict';

  var MIN_RR_MS = 300;  // 200 bpm
  var MAX_RR_MS = 2000; // 30 bpm
  var LF_LOW_HZ = 0.04;
  var HF_HIGH_HZ = 0.40;
  var TARGET_HALF_BAND_HZ = 0.015; // 0.030 Hz bredd (HeartMath / smalbandsresonans)

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function mean(arr) {
    if (!arr || !arr.length) return 0;
    var s = 0;
    for (var i = 0; i < arr.length; i++) s += arr[i];
    return s / arr.length;
  }

  function median(arr) {
    if (!arr || !arr.length) return 0;
    var a = arr.slice().sort(function (x, y) { return x - y; });
    var m = Math.floor(a.length / 2);
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }

  function quantile(sorted, q) {
    if (!sorted.length) return 0;
    var pos = (sorted.length - 1) * q;
    var lo = Math.floor(pos);
    var hi = Math.ceil(pos);
    if (lo === hi) return sorted[lo];
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
  }

  function stdDev(arr) {
    if (!arr || arr.length < 2) return 0;
    var m = mean(arr);
    var s = 0;
    for (var i = 0; i < arr.length; i++) {
      var d = arr[i] - m;
      s += d * d;
    }
    return Math.sqrt(s / (arr.length - 1));
  }

  // Upptäcker sensornivå från inkommande BLE 0x2A37-paket (deduplicerade via packetSeq).
  function detectSensorTier(packets) {
    if (!Array.isArray(packets) || !packets.length) {
      return { tier: 'none', hasRR: false, validRrCount: 0, packetCount: 0, contactOk: true };
    }
    var validRr = 0;
    var sawHasRR = false;
    var validBpm = 0;
    var contactBad = 0;
    for (var i = 0; i < packets.length; i++) {
      var p = packets[i];
      if (!p) continue;
      if (p.bpm > 0) validBpm++;
      if (p.contact === false) contactBad++;
      if (p.hasRR) sawHasRR = true;
      var rrArr = Array.isArray(p.rrMs) && p.rrMs.length ? p.rrMs : (Array.isArray(p.rr) ? p.rr : []);
      for (var j = 0; j < rrArr.length; j++) {
        var v = rrArr[j];
        if (typeof v === 'number' && isFinite(v) && v >= MIN_RR_MS && v <= MAX_RR_MS) validRr++;
      }
    }
    var contactOk = packets.length ? (contactBad / packets.length) < 0.35 : true;
    if ((sawHasRR || validRr > 0) && validRr >= Math.min(3, Math.max(1, validBpm))) {
      return { tier: 'rr', hasRR: true, validRrCount: validRr, packetCount: packets.length, contactOk: contactOk };
    }
    if (validBpm > 0) {
      return { tier: 'bpm', hasRR: false, validRrCount: validRr, packetCount: packets.length, contactOk: contactOk };
    }
    return { tier: 'none', hasRR: false, validRrCount: 0, packetCount: packets.length, contactOk: contactOk };
  }

  // Validerar RR-intervall och gör väggklockskontroll (fångar t.ex. Garmin HRM 600 dubblett-RR och bortfall).
  function sanitizeRR(rrMs, wallMs) {
    var valid = [];
    var droppedZero = 0;
    var droppedOutOfRange = 0;
    var sumMs = 0;
    var arr = Array.isArray(rrMs) ? rrMs : [];
    for (var i = 0; i < arr.length; i++) {
      var v = arr[i];
      if (v === 0) { droppedZero++; continue; }
      if (typeof v !== 'number' || !isFinite(v) || v < MIN_RR_MS || v > MAX_RR_MS) {
        droppedOutOfRange++;
        continue;
      }
      valid.push(v);
      sumMs += v;
    }
    var wallClockRatio = (wallMs && wallMs > 0) ? sumMs / wallMs : 1;
    var wallClockDriftPct = (wallMs && wallMs > 0) ? Math.round(Math.abs(sumMs - wallMs) / wallMs * 1000) / 10 : 0;
    var duplicateRrSuspected = !!(wallMs && wallMs >= 10000 && valid.length >= 5 && wallClockRatio > 1.15);
    var dropoutSuspected = !!(wallMs && wallMs >= 10000 && valid.length >= 5 && wallClockRatio < 0.70);
    return {
      rr: valid,
      sumMs: sumMs,
      totalRaw: arr.length,
      droppedZero: droppedZero,
      droppedOutOfRange: droppedOutOfRange,
      wallClockRatio: Math.round(wallClockRatio * 1000) / 1000,
      wallClockDriftPct: wallClockDriftPct,
      duplicateRrSuspected: duplicateRrSuspected,
      dropoutSuspected: dropoutSuspected,
      wallClockAnomaly: duplicateRrSuspected || dropoutSuspected
    };
  }

  // Adaptiv artefaktfiltrering inspirerad av Lipponen & Tarvainen (2019).
  // Skyddar äkta långsamma RSA-svängningar (200–400 ms) men rensar missade/extra/ektopiska slag.
  function cleanRR(rrMs) {
    var raw = Array.isArray(rrMs) ? rrMs.slice() : [];
    if (raw.length < 5) {
      return { cleaned: raw, artifactCount: 0, artifactPct: 0, missedCount: 0, extraCount: 0, ectopicCount: 0 };
    }

    // Steg 1: Strukturell kontroll för missade slag (~2x lokal median) och extra slag (summa ~ lokal median).
    var pass1 = [];
    var missedCount = 0;
    var extraCount = 0;
    var winHalf = 5;
    for (var i = 0; i < raw.length; i++) {
      var lo = Math.max(0, i - winHalf);
      var hi = Math.min(raw.length, i + winHalf + 1);
      var localMed = median(raw.slice(lo, hi));
      var cur = raw[i];

      if (cur > localMed * 1.72 && Math.abs(cur / 2 - localMed) <= localMed * 0.28) {
        pass1.push(cur / 2, cur / 2);
        missedCount++;
      } else if (cur < localMed * 0.65 && i + 1 < raw.length && Math.abs((cur + raw[i + 1]) - localMed) <= localMed * 0.28) {
        pass1.push(cur + raw[i + 1]);
        extraCount++;
        i++; // konsumera nästa delslag
      } else {
        pass1.push(cur);
      }
    }

    // Steg 2: Adaptiv dRR-tröskel (5.2 * lokal kvartilavvikelse, min 95 ms) för ektopiska spikar/PVC-par.
    var n = pass1.length;
    var dRR = new Array(n);
    dRR[0] = 0;
    for (var k = 1; k < n; k++) dRR[k] = pass1[k] - pass1[k - 1];

    var absDRR = dRR.map(function (v) { return Math.abs(v); });
    var flagged = new Array(n);
    for (var idx = 0; idx < n; idx++) flagged[idx] = false;

    var qHalf = 10;
    for (var j = 1; j < n - 1; j++) {
      var qLo = Math.max(1, j - qHalf);
      var qHi = Math.min(n, j + qHalf + 1);
      var seg = absDRR.slice(qLo, qHi).sort(function (a, b) { return a - b; });
      var qd = (quantile(seg, 0.75) - quantile(seg, 0.25)) / 2;
      var medAbs = quantile(seg, 0.5);
      // Använd både QD och robust median-skala så att helt rena sinuskurvor aldrig klipper äkta RSA.
      var th = Math.max(5.2 * qd, 3.5 * medAbs, 95);

      var mLo = Math.max(0, j - 5);
      var mHi = Math.min(n, j + 6);
      var locMed = median(pass1.slice(mLo, mHi));

      var dIn = pass1[j] - pass1[j - 1];
      var dOut = pass1[j + 1] - pass1[j];

      // Fall A: Isolerad spik/dipp med teckenomkastning
      if (Math.abs(dIn) > th && Math.abs(dOut) > th && (dIn * dOut < 0)) {
        flagged[j] = true;
        continue;
      }
      // Fall B: PVC + kompensatorisk paus (kort slag följt av långt slag där medel ~ lokal median)
      if (dIn < -th && j + 2 < n && dOut > th * 1.35) {
        var pairAvg = (pass1[j] + pass1[j + 1]) / 2;
        if (Math.abs(pairAvg - locMed) <= locMed * 0.22 && Math.abs(pass1[j + 2] - pass1[j + 1]) > th * 0.7) {
          flagged[j] = true;
          flagged[j + 1] = true;
          j++;
          continue;
        }
      }
      // Fall C: Extrem avvikelse från lokal median utan mjuk ramp
      if (Math.abs(pass1[j] - locMed) > Math.max(th * 1.4, 240) && (Math.abs(dIn) > th || Math.abs(dOut) > th)) {
        flagged[j] = true;
      }
    }

    // Interpolera flaggade slag linjärt mellan närmaste friska grannar.
    var cleaned = pass1.slice();
    var ectopicCount = 0;
    for (var p = 0; p < n; p++) {
      if (!flagged[p]) continue;
      ectopicCount++;
      var prev = p - 1;
      while (prev >= 0 && flagged[prev]) prev--;
      var next = p + 1;
      while (next < n && flagged[next]) next++;
      if (prev >= 0 && next < n) {
        var frac = (p - prev) / (next - prev);
        cleaned[p] = pass1[prev] + (pass1[next] - pass1[prev]) * frac;
      } else if (prev >= 0) {
        cleaned[p] = pass1[prev];
      } else if (next < n) {
        cleaned[p] = pass1[next];
      }
    }

    var artifactCount = missedCount + extraCount + ectopicCount;
    var artifactPct = raw.length ? Math.round((artifactCount / raw.length) * 1000) / 10 : 0;
    return {
      cleaned: cleaned,
      artifactCount: artifactCount,
      artifactPct: artifactPct,
      missedCount: missedCount,
      extraCount: extraCount,
      ectopicCount: ectopicCount
    };
  }

  // Monoton Piecewise Cubic Hermite Interpolation (PCHIP) till jämn samplingsfrekvens (4 Hz).
  function resamplePchip(tSec, values, fs, startSec, endSec) {
    fs = fs || 4;
    if (!tSec || !values || tSec.length < 2 || tSec.length !== values.length) {
      return { t: [], y: [], fs: fs };
    }
    // Säkerställ strikt växande tidpunkter.
    var tx = [tSec[0]];
    var yx = [values[0]];
    for (var i = 1; i < tSec.length; i++) {
      if (tSec[i] > tx[tx.length - 1] + 1e-6) {
        tx.push(tSec[i]);
        yx.push(values[i]);
      }
    }
    var n = tx.length;
    if (n < 2) return { t: [], y: [], fs: fs };

    var h = new Array(n - 1);
    var d = new Array(n - 1);
    for (var k = 0; k < n - 1; k++) {
      h[k] = tx[k + 1] - tx[k];
      d[k] = (yx[k + 1] - yx[k]) / h[k];
    }

    var m = new Array(n);
    if (n === 2) {
      m[0] = d[0];
      m[1] = d[0];
    } else {
      for (var j = 1; j < n - 1; j++) {
        if (d[j - 1] * d[j] <= 0) {
          m[j] = 0;
        } else {
          var w1 = 2 * h[j] + h[j - 1];
          var w2 = h[j] + 2 * h[j - 1];
          m[j] = (w1 + w2) / (w1 / d[j - 1] + w2 / d[j]);
        }
      }
      // Ändpunktsderivator (Fritsch-Carlson / MATLAB pchip)
      m[0] = ((2 * h[0] + h[1]) * d[0] - h[0] * d[1]) / (h[0] + h[1]);
      if (m[0] * d[0] <= 0) m[0] = 0;
      else if (d[0] * d[1] <= 0 && Math.abs(m[0]) > Math.abs(3 * d[0])) m[0] = 3 * d[0];

      m[n - 1] = ((2 * h[n - 2] + h[n - 3]) * d[n - 2] - h[n - 2] * d[n - 3]) / (h[n - 2] + h[n - 3]);
      if (m[n - 1] * d[n - 2] <= 0) m[n - 1] = 0;
      else if (d[n - 2] * d[n - 3] <= 0 && Math.abs(m[n - 1]) > Math.abs(3 * d[n - 2])) m[n - 1] = 3 * d[n - 2];
    }

    var t0 = startSec != null ? Math.max(startSec, tx[0]) : tx[0];
    var t1 = endSec != null ? Math.min(endSec, tx[n - 1]) : tx[n - 1];
    if (t1 <= t0) return { t: [], y: [], fs: fs };

    var dt = 1 / fs;
    var count = Math.floor((t1 - t0) * fs) + 1;
    var outT = new Array(count);
    var outY = new Array(count);
    var seg = 0;
    for (var s = 0; s < count; s++) {
      var curT = t0 + s * dt;
      if (curT > tx[n - 1]) curT = tx[n - 1];
      while (seg < n - 2 && curT > tx[seg + 1]) seg++;
      var dx = h[seg];
      var u = clamp((curT - tx[seg]) / dx, 0, 1);
      var u2 = u * u;
      var u3 = u2 * u;
      var h00 = 2 * u3 - 3 * u2 + 1;
      var h10 = u3 - 2 * u2 + u;
      var h01 = -2 * u3 + 3 * u2;
      var h11 = u3 - u2;
      outT[s] = curT;
      outY[s] = h00 * yx[seg] + h10 * dx * m[seg] + h01 * yx[seg + 1] + h11 * dx * m[seg + 1];
    }
    return { t: outT, y: outY, fs: fs };
  }

  // Tar bort linjär baslinjedrift (minsta kvadratmetoden).
  function detrendLinear(x) {
    var n = x.length;
    if (n < 2) return x.slice();
    var sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;
    for (var i = 0; i < n; i++) {
      sumX += i;
      sumY += x[i];
      sumXY += i * x[i];
      sumXX += i * i;
    }
    var denom = n * sumXX - sumX * sumX;
    var slope = denom ? (n * sumXY - sumX * sumY) / denom : 0;
    var intercept = (sumY - slope * sumX) / n;
    var out = new Array(n);
    for (var j = 0; j < n; j++) out[j] = x[j] - (intercept + slope * j);
    return out;
  }

  // Iterativ Cooley-Tukey radix-2 FFT (in-place på re/im, längd = 2^k).
  function fftRadix2(re, im) {
    var n = re.length;
    var j = 0;
    for (var i = 0; i < n; i++) {
      if (i < j) {
        var tr = re[i]; re[i] = re[j]; re[j] = tr;
        var ti = im[i]; im[i] = im[j]; im[j] = ti;
      }
      var m = n >> 1;
      while (m >= 1 && j >= m) {
        j -= m;
        m >>= 1;
      }
      j += m;
    }
    for (var len = 2; len <= n; len <<= 1) {
      var half = len >> 1;
      var ang = -2 * Math.PI / len;
      var wLenR = Math.cos(ang);
      var wLenI = Math.sin(ang);
      for (var start = 0; start < n; start += len) {
        var wR = 1;
        var wI = 0;
        for (var k = 0; k < half; k++) {
          var uR = re[start + k];
          var uI = im[start + k];
          var vR = re[start + k + half] * wR - im[start + k + half] * wI;
          var vI = re[start + k + half] * wI + im[start + k + half] * wR;
          re[start + k] = uR + vR;
          im[start + k] = uI + vI;
          re[start + k + half] = uR - vR;
          im[start + k + half] = uI - vI;
          var nextR = wR * wLenR - wI * wLenI;
          wI = wR * wLenI + wI * wLenR;
          wR = nextR;
        }
      }
    }
  }

  // Hann-fönstrad nollutfylld effektspektraltäthet (PSD).
  function computePSD(signal, fs, minFft) {
    fs = fs || 4;
    var n = signal.length;
    if (n < 8) return { freqs: [], psd: [], df: 0 };
    var nFft = minFft || 2048;
    var p2 = 1;
    while (p2 < Math.max(nFft, n)) p2 <<= 1;
    nFft = p2;

    var re = new Array(nFft);
    var im = new Array(nFft);
    for (var z = 0; z < nFft; z++) { re[z] = 0; im[z] = 0; }

    var winPow = 0;
    for (var i = 0; i < n; i++) {
      var w = 0.5 * (1 - Math.cos(2 * Math.PI * i / (n - 1)));
      re[i] = signal[i] * w;
      winPow += w * w;
    }
    fftRadix2(re, im);

    var half = (nFft >> 1) + 1;
    var df = fs / nFft;
    var freqs = new Array(half);
    var psd = new Array(half);
    var scale = 1 / (fs * (winPow || 1));
    for (var k = 0; k < half; k++) {
      freqs[k] = k * df;
      var mag2 = re[k] * re[k] + im[k] * im[k];
      psd[k] = mag2 * scale * (k > 0 && k < half - 1 ? 2 : 1);
    }
    return { freqs: freqs, psd: psd, df: df };
  }

  function integrateBand(freqs, psd, df, lowHz, highHz) {
    var power = 0;
    for (var i = 0; i < freqs.length; i++) {
      if (freqs[i] >= lowHz && freqs[i] <= highHz) power += psd[i] * df;
    }
    return power;
  }

  function downsampleSparkline(values, targetPoints) {
    targetPoints = targetPoints || 40;
    if (!values || !values.length) return [];
    if (values.length <= targetPoints) {
      return values.map(function (v) { return Math.round(v * 10) / 10; });
    }
    var out = [];
    var step = values.length / targetPoints;
    for (var i = 0; i < targetPoints; i++) {
      var s = Math.floor(i * step);
      var e = Math.min(values.length, Math.max(s + 1, Math.floor((i + 1) * step)));
      var sum = 0;
      for (var j = s; j < e; j++) sum += values[j];
      out.push(Math.round((sum / (e - s)) * 10) / 10);
    }
    return out;
  }

  // PosturePacers öppna HRV-index (0–100): linjär mappning av ln(RMSSD) över [1.5, 5.5]
  // (~4.5 ms -> 0, ~33 ms -> 50, ~245 ms -> 100) så förändringar dag till dag blir lättlästa.
  function computeHrvScore(rmssdMs) {
    if (typeof rmssdMs !== 'number' || !isFinite(rmssdMs) || rmssdMs <= 0) return null;
    var lnVal = Math.log(rmssdMs);
    return Math.round(clamp(((lnVal - 1.5) / 4.0) * 100, 0, 100));
  }

  // Skär ut de senaste `targetSec` sekunderna av RR-intervall (oberoende av puls).
  function sliceRecentRRBySec(rrMs, targetSec, minBeats, maxBeats) {
    var arr = Array.isArray(rrMs) ? rrMs : [];
    if (!arr.length) return [];
    targetSec = targetSec != null ? targetSec : 45;
    minBeats = minBeats || 16;
    maxBeats = maxBeats || 120;
    var targetMs = targetSec * 1000;
    var sumMs = 0;
    var count = 0;
    for (var i = arr.length - 1; i >= 0; i--) {
      var v = arr[i];
      if (typeof v === 'number' && isFinite(v) && v > 0) sumMs += v;
      count++;
      if ((sumMs >= targetMs && count >= minBeats) || count >= maxBeats) break;
    }
    return arr.slice(arr.length - count);
  }

  function classifySignalQuality(opts) {
    opts = opts || {};
    var artifactPct = typeof opts.artifactPct === 'number' && isFinite(opts.artifactPct) ? Math.round(opts.artifactPct * 10) / 10 : 0;
    var artifactCount = opts.artifactCount || 0;
    var beatCount = opts.beatCount || 0;
    var contactLostPct = typeof opts.contactLostPct === 'number' && isFinite(opts.contactLostPct) ? Math.round(opts.contactLostPct * 10) / 10 : 0;
    var dup = !!opts.duplicateRrSuspected;
    var drop = !!opts.dropoutSuspected;
    var rating = 'good';
    if (beatCount < 12 || dup || drop || artifactPct > 15 || contactLostPct > 20) {
      rating = 'poor';
    } else if (artifactPct > 5 || contactLostPct > 5) {
      rating = 'fair';
    }
    var out = {
      rating: rating,
      artifactCount: artifactCount,
      artifactPct: artifactPct,
      beatCount: beatCount,
      contactLostPct: contactLostPct,
      duplicateRrSuspected: dup,
      dropoutSuspected: drop
    };
    if (opts.missedCount != null) out.missedCount = opts.missedCount;
    if (opts.extraCount != null) out.extraCount = opts.extraCount;
    if (opts.ectopicCount != null) out.ectopicCount = opts.ectopicCount;
    return out;
  }

  function calcRmssd(rr) {
    if (!rr || rr.length < 2) return null;
    var sum = 0;
    for (var i = 1; i < rr.length; i++) {
      var d = rr[i] - rr[i - 1];
      sum += d * d;
    }
    return Math.sqrt(sum / (rr.length - 1));
  }

  function calcMinMaxHrStable(instHr) {
    if (!instHr || !instHr.length) return { minHr: null, maxHr: null };
    var vals = instHr;
    if (instHr.length >= 5) {
      vals = new Array(instHr.length);
      for (var i = 0; i < instHr.length; i++) {
        if (i === 0) vals[i] = median([instHr[0], instHr[1], instHr[2]]);
        else if (i === instHr.length - 1) vals[i] = median([instHr[i - 2], instHr[i - 1], instHr[i]]);
        else vals[i] = median([instHr[i - 1], instHr[i], instHr[i + 1]]);
      }
    }
    var minH = Infinity;
    var maxH = -Infinity;
    for (var j = 0; j < vals.length; j++) {
      if (vals[j] < minH) minH = vals[j];
      if (vals[j] > maxH) maxH = vals[j];
    }
    return {
      minHr: isFinite(minH) ? Math.round(minH) : null,
      maxHr: isFinite(maxH) ? Math.round(maxH) : null
    };
  }

  // Enhetlig Task Force-inspirerad HRV-beräkning för både vilobaslinje och hela andningspasset.
  function computeHrvMetrics(rrMs, opts) {
    opts = opts || {};
    var trimSec = opts.trimSec != null ? opts.trimSec : 0;
    var curvePoints = opts.curvePoints != null ? opts.curvePoints : 72;
    var peakWindowSec = opts.peakWindowSec != null ? opts.peakWindowSec : 20;
    var san = sanitizeRR(rrMs, opts.wallMs);
    var cl = cleanRR(san.rr);
    var cleaned = cl.cleaned;

    var baseQuality = classifySignalQuality({
      artifactPct: cl.artifactPct,
      artifactCount: cl.artifactCount,
      beatCount: cleaned.length,
      contactLostPct: opts.contactLostPct || 0,
      duplicateRrSuspected: san.duplicateRrSuspected,
      dropoutSuspected: san.dropoutSuspected,
      missedCount: cl.missedCount,
      extraCount: cl.extraCount,
      ectopicCount: cl.ectopicCount
    });

    if (cleaned.length < 10) {
      return { valid: false, quality: baseQuality };
    }

    var tSec = new Array(cleaned.length);
    var instHr = new Array(cleaned.length);
    var cum = 0;
    for (var i = 0; i < cleaned.length; i++) {
      cum += cleaned[i] / 1000;
      tSec[i] = cum;
      instHr[i] = 60000 / cleaned[i];
    }

    var rr = cleaned;
    var tUse = tSec;
    var hrUse = instHr;
    if (trimSec > 0 && cum - trimSec >= 20) {
      rr = [];
      tUse = [];
      hrUse = [];
      for (var k = 0; k < cleaned.length; k++) {
        if (tSec[k] >= trimSec) {
          rr.push(cleaned[k]);
          tUse.push(tSec[k]);
          hrUse.push(instHr[k]);
        }
      }
      if (rr.length < 10) {
        rr = cleaned;
        tUse = tSec;
        hrUse = instHr;
      }
    }

    var meanRr = mean(rr);
    var sdnn = stdDev(rr);
    var rmssd = calcRmssd(rr);
    var nn50 = 0;
    for (var nIdx = 1; nIdx < rr.length; nIdx++) {
      if (Math.abs(rr[nIdx] - rr[nIdx - 1]) > 50) nn50++;
    }
    var pnn50Pct = rr.length > 1 ? Math.round((nn50 / (rr.length - 1)) * 1000) / 10 : 0;
    var meanHr = meanRr > 0 ? Math.round((60000 / meanRr) * 10) / 10 : null;
    var mm = calcMinMaxHrStable(hrUse);

    var rmssdRounded = rmssd != null ? Math.round(rmssd * 10) / 10 : null;
    var sdnnRounded = Math.round(sdnn * 10) / 10;
    var lnRmssd = (rmssdRounded != null && rmssdRounded > 0) ? Math.round(Math.log(rmssdRounded) * 100) / 100 : null;
    var hrvScore = computeHrvScore(rmssdRounded);

    // Rullande Peak HRV över 20 s-fönster (steg 5 s) på hela den rena serien.
    var peakRmssd = rmssdRounded;
    if (cum >= peakWindowSec + 5 && cleaned.length >= 16) {
      var maxWinRmssd = rmssd || 0;
      for (var wStart = 0; wStart + peakWindowSec <= cum; wStart += 5) {
        var wEnd = wStart + peakWindowSec;
        var winRr = [];
        for (var wi = 0; wi < cleaned.length; wi++) {
          if (tSec[wi] >= wStart && tSec[wi] <= wEnd) winRr.push(cleaned[wi]);
        }
        if (winRr.length >= 12) {
          var wR = calcRmssd(winRr);
          if (wR != null && wR > maxWinRmssd) maxWinRmssd = wR;
        }
      }
      peakRmssd = Math.round(maxWinRmssd * 10) / 10;
    }
    var peakHrvScore = computeHrvScore(peakRmssd);

    // Frekvensdomän på RR-intervall i ms² (LF: 0.04–0.15 Hz, HF: 0.15–0.40 Hz).
    var lfPowerMs2 = null;
    var hfPowerMs2 = null;
    var totalPowerMs2 = null;
    var lfHfRatio = null;
    var rrDur = tUse.length >= 2 ? (tUse[tUse.length - 1] - tUse[0]) : 0;
    if (rrDur >= 40) {
      var resRr = resamplePchip(tUse, rr, 4);
      if (resRr.y.length >= 64) {
        var detRr = detrendLinear(resRr.y);
        var specRr = computePSD(detRr, 4, 2048);
        var lf = integrateBand(specRr.freqs, specRr.psd, specRr.df, 0.04, 0.15);
        var hf = integrateBand(specRr.freqs, specRr.psd, specRr.df, 0.15, 0.40);
        lfPowerMs2 = Math.round(lf * 10) / 10;
        hfPowerMs2 = Math.round(hf * 10) / 10;
        totalPowerMs2 = Math.round((lf + hf) * 10) / 10;
        lfHfRatio = hfPowerMs2 > 0.1 ? Math.round((lfPowerMs2 / hfPowerMs2) * 100) / 100 : null;
      }
    }

    // Nedskalad pulskurva för visning efter passet och i historiken.
    var hrCurve = [];
    if (curvePoints > 0 && tUse.length >= 4) {
      var resHr = resamplePchip(tUse, hrUse, 2);
      if (resHr.y.length >= 4) {
        hrCurve = downsampleSparkline(resHr.y, curvePoints);
      } else {
        hrCurve = downsampleSparkline(hrUse, curvePoints);
      }
    }

    return {
      valid: true,
      meanRrMs: Math.round(meanRr * 10) / 10,
      sdnnMs: sdnnRounded,
      rmssdMs: rmssdRounded,
      lnRmssd: lnRmssd,
      hrvScore: hrvScore,
      peakRmssdMs: peakRmssd,
      peakHrvScore: peakHrvScore,
      pnn50Pct: pnn50Pct,
      meanHr: meanHr,
      minHr: mm.minHr,
      maxHr: mm.maxHr,
      lfPowerMs2: lfPowerMs2,
      hfPowerMs2: hfPowerMs2,
      totalPowerMs2: totalPowerMs2,
      lfHfRatio: lfHfRatio,
      hrCurve: hrCurve,
      quality: baseQuality
    };
  }

  // Analyserar ett helt andningspass (RR eller 1 Hz BPM) för korrekta slutvärden även efter bakgrundsläge.
  function analyzeSession(opts) {
    opts = opts || {};
    var tier = opts.sensorTier || 'none';
    var rateBpm = opts.rateBpm || 6.0;
    var baselineHr = (typeof opts.baselineHr === 'number' && isFinite(opts.baselineHr) && opts.baselineHr > 0) ? opts.baselineHr : null;
    var trimSec = opts.trimSec != null ? opts.trimSec : 20;

    var empty = {
      valid: false,
      sensorTier: tier,
      meanHr: null,
      minHr: null,
      maxHr: null,
      hrDelta: null,
      hrDeltaSource: null,
      rmssdMs: null,
      sdnnMs: null,
      lnRmssd: null,
      hrvScore: null,
      peakRmssdMs: null,
      peakHrvScore: null,
      pnn50Pct: null,
      meanRrMs: null,
      lfPowerMs2: null,
      hfPowerMs2: null,
      totalPowerMs2: null,
      lfHfRatio: null,
      avgCoherencePct: null,
      rsaAmp: null,
      plv: null,
      peakFreqBpm: null,
      adherenceOk: null,
      signalQuality: null,
      hrCurve: []
    };

    function computeFallbackDelta(vals) {
      if (!vals || vals.length < 4) return null;
      var k = Math.min(10, Math.ceil(vals.length / 3));
      var firstAvg = mean(vals.slice(0, k));
      var lastAvg = mean(vals.slice(-k));
      return Math.round((lastAvg - firstAvg) * 10) / 10;
    }

    if (tier === 'rr' && Array.isArray(opts.rrMs) && opts.rrMs.length >= 12) {
      var hrv = computeHrvMetrics(opts.rrMs, {
        wallMs: opts.wallMs,
        contactLostPct: opts.contactLostPct,
        trimSec: 0,
        curvePoints: 72
      });
      var ep = analyzeEpoch({
        rateBpm: rateBpm,
        rrMs: opts.rrMs,
        wallMs: opts.wallMs,
        sensorTier: 'rr',
        trimSec: trimSec,
        baselineHr: baselineHr,
        contactLostPct: opts.contactLostPct
      });
      var bpmValsRr = Array.isArray(opts.bpmSamples)
        ? opts.bpmSamples.map(function (s) { return s && s.bpm; }).filter(function (v) { return typeof v === 'number' && isFinite(v) && v >= 30 && v <= 230; })
        : [];
      var meanHrRr = hrv.valid && hrv.meanHr != null ? hrv.meanHr : (bpmValsRr.length >= 4 ? mean(bpmValsRr) : null);
      var hrDeltaRr = null;
      var hrDeltaSourceRr = null;
      if (baselineHr != null && meanHrRr != null) {
        hrDeltaRr = Math.round((meanHrRr - baselineHr) * 10) / 10;
        hrDeltaSourceRr = 'baseline';
      } else if (bpmValsRr.length >= 4) {
        hrDeltaRr = computeFallbackDelta(bpmValsRr);
        hrDeltaSourceRr = 'session';
      } else if (hrv.valid && hrv.hrCurve && hrv.hrCurve.length >= 4) {
        hrDeltaRr = computeFallbackDelta(hrv.hrCurve);
        hrDeltaSourceRr = 'session';
      }

      return {
        valid: !!(hrv.valid || ep.valid),
        sensorTier: 'rr',
        meanHr: meanHrRr != null ? Math.round(meanHrRr) : null,
        minHr: hrv.valid ? hrv.minHr : null,
        maxHr: hrv.valid ? hrv.maxHr : null,
        hrDelta: hrDeltaRr,
        hrDeltaSource: hrDeltaSourceRr,
        rmssdMs: hrv.valid ? hrv.rmssdMs : null,
        sdnnMs: hrv.valid ? hrv.sdnnMs : null,
        lnRmssd: hrv.valid ? hrv.lnRmssd : null,
        hrvScore: hrv.valid ? hrv.hrvScore : null,
        peakRmssdMs: hrv.valid ? hrv.peakRmssdMs : null,
        peakHrvScore: hrv.valid ? hrv.peakHrvScore : null,
        pnn50Pct: hrv.valid ? hrv.pnn50Pct : null,
        meanRrMs: hrv.valid ? hrv.meanRrMs : null,
        lfPowerMs2: hrv.valid ? hrv.lfPowerMs2 : null,
        hfPowerMs2: hrv.valid ? hrv.hfPowerMs2 : null,
        totalPowerMs2: hrv.valid ? hrv.totalPowerMs2 : null,
        lfHfRatio: hrv.valid ? hrv.lfHfRatio : null,
        avgCoherencePct: ep.valid ? Math.round(ep.coherence * 100) : null,
        rsaAmp: ep.valid ? ep.rsaAmp : null,
        plv: ep.valid ? ep.plv : null,
        peakFreqBpm: ep.valid ? ep.peakFreqBpm : null,
        adherenceOk: ep.valid ? ep.adherenceOk : null,
        signalQuality: hrv.quality || null,
        hrCurve: hrv.valid ? hrv.hrCurve : []
      };
    }

    if (tier === 'bpm' && Array.isArray(opts.bpmSamples) && opts.bpmSamples.length >= 4) {
      var validBpmSamples = opts.bpmSamples.filter(function (s) {
        return s && typeof s.bpm === 'number' && isFinite(s.bpm) && s.bpm >= 30 && s.bpm <= 230;
      });
      if (validBpmSamples.length < 4) return empty;
      var vals = validBpmSamples.map(function (s) { return s.bpm; });
      var meanHrB = mean(vals);
      var hrDeltaB = null;
      var hrDeltaSourceB = null;
      if (baselineHr != null) {
        hrDeltaB = Math.round((meanHrB - baselineHr) * 10) / 10;
        hrDeltaSourceB = 'baseline';
      } else {
        hrDeltaB = computeFallbackDelta(vals);
        hrDeltaSourceB = 'session';
      }
      var epB = analyzeEpoch({
        rateBpm: rateBpm,
        bpmSamples: validBpmSamples,
        sensorTier: 'bpm',
        trimSec: trimSec,
        baselineHr: baselineHr,
        contactLostPct: opts.contactLostPct
      });
      return Object.assign({}, empty, {
        valid: true,
        sensorTier: 'bpm',
        meanHr: Math.round(meanHrB),
        minHr: Math.round(Math.min.apply(null, vals)),
        maxHr: Math.round(Math.max.apply(null, vals)),
        hrDelta: hrDeltaB,
        hrDeltaSource: hrDeltaSourceB,
        avgCoherencePct: epB.valid ? Math.round(epB.coherence * 100) : null,
        rsaAmp: epB.valid ? epB.rsaAmp : null,
        plv: epB.valid ? epB.plv : null,
        peakFreqBpm: epB.valid ? epB.peakFreqBpm : null,
        adherenceOk: epB.valid ? epB.adherenceOk : null,
        hrCurve: downsampleSparkline(vals, 72)
      });
    }

    return empty;
  }

  // Analyserar en enskild kandidatfrekvens under RFA-testet.
  // Stöder både Tier 1 (rrMs) och Tier 2 (bpmSamples: [{ tSec, bpm }]).
  function analyzeEpoch(opts) {
    opts = opts || {};
    var rateBpm = opts.rateBpm || (opts.pacerCycleSec ? 60 / opts.pacerCycleSec : 6.0);
    var cycleSec = opts.pacerCycleSec || (60 / rateBpm);
    var targetHz = rateBpm / 60;
    var trimSec = opts.trimSec != null ? opts.trimSec : 25;
    var fs = 4;
    var sensorTier = opts.sensorTier || (Array.isArray(opts.rrMs) && opts.rrMs.length >= 10 ? 'rr' : (Array.isArray(opts.bpmSamples) && opts.bpmSamples.length >= 10 ? 'bpm' : 'none'));
    var comfort = opts.comfort || 'comfortable';
    var contactLostPct = opts.contactLostPct || 0;

    var baseResult = {
      rateBpm: Math.round(rateBpm * 100) / 100,
      ieStyle: opts.ieStyle || null,
      label: opts.label || null,
      targetHz: Math.round(targetHz * 10000) / 10000,
      sensorTier: sensorTier,
      comfort: comfort,
      contactLostPct: Math.round(contactLostPct * 10) / 10,
      valid: false,
      rsaAmp: 0,
      targetPower: 0,
      totalPower: 0,
      coherence: 0,
      plv: 0,
      sdnnMs: null,
      rmssdMs: null,
      lnRmssd: null,
      hrvScore: null,
      meanHr: null,
      hrDelta: null,
      peakFreqHz: null,
      peakFreqBpm: null,
      adherenceOk: false,
      artifactPct: 0,
      duplicateRrSuspected: false,
      dropoutSuspected: false,
      cyclesAnalyzed: 0,
      sparkline: []
    };

    if (sensorTier === 'none') {
      baseResult.valid = true;
      return baseResult;
    }

    var tSec = [];
    var hrVals = [];
    var steadyRr = [];

    if (sensorTier === 'rr') {
      var san = sanitizeRR(opts.rrMs, opts.wallMs);
      baseResult.duplicateRrSuspected = san.duplicateRrSuspected;
      baseResult.dropoutSuspected = san.dropoutSuspected;
      var cl = cleanRR(san.rr);
      baseResult.artifactPct = cl.artifactPct;
      if (cl.cleaned.length < 15) return baseResult;

      var cumSec = 0;
      for (var i = 0; i < cl.cleaned.length; i++) {
        cumSec += cl.cleaned[i] / 1000;
        tSec.push(cumSec);
        hrVals.push(60000 / cl.cleaned[i]);
        if (cumSec >= trimSec) steadyRr.push(cl.cleaned[i]);
      }
      // Om hela epoken är kort (t.ex. i test/snabbkoll), anpassa trim så minst ~30 s återstår.
      if (cumSec - trimSec < 25) {
        trimSec = Math.max(0, cumSec * 0.2);
        steadyRr = [];
        for (var j = 0; j < tSec.length; j++) {
          if (tSec[j] >= trimSec) steadyRr.push(cl.cleaned[j]);
        }
      }
      if (steadyRr.length >= 6) {
        baseResult.sdnnMs = Math.round(stdDev(steadyRr) * 10) / 10;
        var diffSqSum = 0;
        for (var rIdx = 1; rIdx < steadyRr.length; rIdx++) {
          var dRr = steadyRr[rIdx] - steadyRr[rIdx - 1];
          diffSqSum += dRr * dRr;
        }
        baseResult.rmssdMs = Math.round(Math.sqrt(diffSqSum / (steadyRr.length - 1)) * 10) / 10;
        baseResult.lnRmssd = baseResult.rmssdMs > 0 ? Math.round(Math.log(baseResult.rmssdMs) * 100) / 100 : null;
        baseResult.hrvScore = computeHrvScore(baseResult.rmssdMs);
      }
    } else {
      // Tier 2: 1 Hz BPM-ström från smartklocka
      var samples = Array.isArray(opts.bpmSamples) ? opts.bpmSamples : [];
      var filtered = [];
      for (var s = 0; s < samples.length; s++) {
        var sp = samples[s];
        if (!sp || !(sp.bpm > 25 && sp.bpm < 230)) continue;
        filtered.push(sp);
      }
      if (filtered.length < 15) return baseResult;
      var tStart = filtered[0].tSec != null ? filtered[0].tSec : 0;
      for (var b = 0; b < filtered.length; b++) {
        var ts = filtered[b].tSec != null ? (filtered[b].tSec - tStart) : b;
        tSec.push(ts);
        hrVals.push(filtered[b].bpm);
      }
      var dur = tSec[tSec.length - 1] - tSec[0];
      if (dur - trimSec < 25) trimSec = Math.max(0, dur * 0.2);
    }

    var tEnd = tSec[tSec.length - 1];
    var res = resamplePchip(tSec, hrVals, fs, trimSec, tEnd);
    if (res.y.length < 40) return baseResult;

    var meanHr = mean(res.y);
    baseResult.meanHr = Math.round(meanHr * 10) / 10;
    if (typeof opts.baselineHr === 'number' && isFinite(opts.baselineHr) && opts.baselineHr > 0) {
      baseResult.hrDelta = Math.round((meanHr - opts.baselineHr) * 10) / 10;
    }

    var detrended = detrendLinear(res.y);
    var spec = computePSD(detrended, fs, 2048);

    var totalPower = integrateBand(spec.freqs, spec.psd, spec.df, LF_LOW_HZ, HF_HIGH_HZ);
    var targetPower = integrateBand(spec.freqs, spec.psd, spec.df,
      Math.max(LF_LOW_HZ, targetHz - TARGET_HALF_BAND_HZ),
      Math.min(HF_HIGH_HZ, targetHz + TARGET_HALF_BAND_HZ)
    );

    // Hitta global spektraltopp i 0.04–0.40 Hz.
    var maxP = -1;
    var peakHz = targetHz;
    for (var fi = 0; fi < spec.freqs.length; fi++) {
      var f = spec.freqs[fi];
      if (f >= LF_LOW_HZ && f <= HF_HIGH_HZ && spec.psd[fi] > maxP) {
        maxP = spec.psd[fi];
        peakHz = f;
      }
    }

    var coherence = totalPower > 1e-9 ? clamp(targetPower / totalPower, 0, 1) : 0;
    var adherenceOk = Math.abs(peakHz - targetHz) <= TARGET_HALF_BAND_HZ;

    // Cykelvis RSA-amplitud (median HRmax - HRmin) och faslåsning (PLV).
    var steadyStart = res.t[0];
    var steadyDur = res.t[res.t.length - 1] - steadyStart;
    var numCycles = Math.floor(steadyDur / cycleSec);
    var swings = [];
    var sumCos = 0;
    var sumSin = 0;

    for (var c = 0; c < numCycles; c++) {
      var c0 = steadyStart + c * cycleSec;
      var c1 = c0 + cycleSec;
      var minH = Infinity;
      var maxH = -Infinity;
      var tPeak = c0;
      var pts = 0;
      for (var p = 0; p < res.t.length; p++) {
        if (res.t[p] >= c0 && res.t[p] < c1) {
          pts++;
          var val = detrended[p];
          if (val < minH) minH = val;
          if (val > maxH) { maxH = val; tPeak = res.t[p]; }
        }
      }
      if (pts >= 4) {
        swings.push(maxH - minH);
        var phase = ((tPeak - c0) / cycleSec) * 2 * Math.PI;
        sumCos += Math.cos(phase);
        sumSin += Math.sin(phase);
      }
    }

    var rsaAmp = swings.length ? median(swings) : 0;
    var plv = swings.length ? Math.hypot(sumCos, sumSin) / swings.length : 0;

    baseResult.valid = true;
    baseResult.rsaAmp = Math.round(rsaAmp * 10) / 10;
    baseResult.targetPower = Math.round(targetPower * 100) / 100;
    baseResult.totalPower = Math.round(totalPower * 100) / 100;
    baseResult.coherence = Math.round(coherence * 1000) / 1000;
    baseResult.plv = Math.round(plv * 1000) / 1000;
    baseResult.peakFreqHz = Math.round(peakHz * 10000) / 10000;
    baseResult.peakFreqBpm = Math.round(peakHz * 60 * 100) / 100;
    baseResult.adherenceOk = adherenceOk;
    baseResult.cyclesAnalyzed = swings.length;
    baseResult.sparkline = downsampleSparkline(res.y, 44);
    return baseResult;
  }

  // Realtidsmätning (rullande 25–30 s fönster) för live-biofeedback i andningsspelaren.
  function computeLiveMetrics(opts) {
    opts = opts || {};
    var res = analyzeEpoch({
      rateBpm: opts.rateBpm || 6.0,
      rrMs: opts.rrMs,
      bpmSamples: opts.bpmSamples,
      sensorTier: opts.sensorTier,
      trimSec: 0
    });
    if (!res.valid) return { ready: false, coherencePct: null, rsaAmp: null, sdnnMs: null, rmssdMs: null, lnRmssd: null, hrvScore: null, artifactPct: 0, sparkline: [] };
    return {
      ready: true,
      coherencePct: Math.round(res.coherence * 100),
      rsaAmp: res.rsaAmp,
      sdnnMs: res.sdnnMs,
      rmssdMs: res.rmssdMs,
      lnRmssd: res.lnRmssd,
      hrvScore: res.hrvScore,
      artifactPct: res.artifactPct,
      peakFreqBpm: res.peakFreqBpm,
      adherenceOk: res.adherenceOk,
      sparkline: res.sparkline
    };
  }

  function normMetric(values, minSpan) {
    var minV = Infinity;
    var maxV = -Infinity;
    for (var i = 0; i < values.length; i++) {
      if (values[i] < minV) minV = values[i];
      if (values[i] > maxV) maxV = values[i];
    }
    var span = maxV - minV;
    var mid = (minV + maxV) / 2;
    return values.map(function (v) {
      if (span < 1e-6) return 0.5;
      if (minSpan && span < minSpan) {
        return clamp(0.5 + (v - mid) / minSpan, 0, 1);
      }
      return (v - minV) / span;
    });
  }

  function comfortRank(c) {
    if (c === 'comfortable') return 2;
    if (c === 'effortful') return 1;
    return 0;
  }

  // Jämför och rankar alla testade kandidatfrekvenser inom individen (within-person normalization).
  function rankCandidates(epochs) {
    var list = Array.isArray(epochs) ? epochs.filter(function (e) { return e && e.valid; }) : [];
    if (!list.length) {
      return { winner: null, runnerUp: null, ranked: [], confidence: 'low', watchOverSmoothed: false, allUncomfortable: false, sensorTier: 'none' };
    }

    var primaryTier = list.some(function (e) { return e.sensorTier === 'rr'; })
      ? 'rr'
      : (list.some(function (e) { return e.sensorTier === 'bpm'; }) ? 'bpm' : 'none');

    // Sensorlöst läge: ranka på subjektiv komfort och närhet till ~6.0 bpm.
    if (primaryTier === 'none') {
      var comfortScored = list.map(function (e) {
        var cScore = comfortRank(e.comfort) * 0.45 + Math.max(0, 1 - Math.abs(e.rateBpm - 6.0) / 3) * 0.1;
        return Object.assign({}, e, {
          score: Math.round(cScore * 1000) / 1000,
          disqualified: e.comfort === 'uncomfortable'
        });
      }).sort(function (a, b) {
        if (a.disqualified !== b.disqualified) return a.disqualified ? 1 : -1;
        return b.score - a.score;
      });
      var allBad = comfortScored.every(function (e) { return e.disqualified; });
      return {
        winner: allBad ? null : comfortScored[0],
        runnerUp: (!allBad && comfortScored.length > 1 && !comfortScored[1].disqualified) ? comfortScored[1] : null,
        ranked: comfortScored,
        confidence: 'comfort_only',
        watchOverSmoothed: false,
        allUncomfortable: allBad,
        sensorTier: 'none'
      };
    }

    // Flat-signal-detektion för Tier 2 smartklockor med tung utjämning.
    var maxRsa = 0;
    for (var m = 0; m < list.length; m++) {
      if (list[m].rsaAmp > maxRsa) maxRsa = list[m].rsaAmp;
    }
    var watchOverSmoothed = (primaryTier === 'bpm' && maxRsa < 2.5);

    var nRsa = normMetric(list.map(function (e) { return e.rsaAmp; }), 0.8);
    var nPow = normMetric(list.map(function (e) { return e.targetPower; }), 0.5);
    var nCoh = normMetric(list.map(function (e) { return e.coherence; }), 0.06);
    var nPlv = normMetric(list.map(function (e) { return e.plv; }), 0.06);

    var scored = list.map(function (e, i) {
      var rawScore = primaryTier === 'rr'
        ? (0.30 * nRsa[i] + 0.30 * nPow[i] + 0.25 * nCoh[i] + 0.15 * nPlv[i])
        : (0.35 * nRsa[i] + 0.35 * nPow[i] + 0.30 * nCoh[i]);

      var penalty = 0;
      if (e.comfort === 'effortful') penalty += 0.08;
      if (e.artifactPct > 20) penalty += 0.25;
      else if (e.artifactPct > 10) penalty += 0.12;
      if (e.hrDelta != null && e.hrDelta > 6) penalty += 0.10;
      if (!e.adherenceOk) penalty += 0.12;
      if (e.duplicateRrSuspected) penalty += 0.25;
      if (e.contactLostPct > 15) penalty += 0.15;

      var finalScore = clamp(rawScore - penalty, 0, 1);
      return Object.assign({}, e, {
        rawScore: Math.round(rawScore * 1000) / 1000,
        penalty: Math.round(penalty * 1000) / 1000,
        score: Math.round(finalScore * 1000) / 1000,
        disqualified: e.comfort === 'uncomfortable'
      });
    });

    // Sortera med 5%-utslagsregel (komfort > något lättare/snabbare tempo vid nära oavgjort).
    scored.sort(function (a, b) {
      if (a.disqualified !== b.disqualified) return a.disqualified ? 1 : -1;
      var diff = b.score - a.score;
      if (Math.abs(diff) <= 0.05) {
        var cDiff = comfortRank(b.comfort) - comfortRank(a.comfort);
        if (cDiff !== 0) return cDiff;
        return b.rateBpm - a.rateBpm; // något snabbare = mindre lufthunger vid POTS
      }
      return diff;
    });

    var eligible = scored.filter(function (e) { return !e.disqualified; });
    var allUncomfortable = eligible.length === 0;
    var winner = eligible[0] || null;
    var runnerUp = eligible[1] || null;

    var confidence = 'medium';
    if (!winner || watchOverSmoothed || winner.artifactPct > 15 || winner.duplicateRrSuspected || winner.coherence < 0.28 || winner.rsaAmp < 2.0) {
      confidence = 'low';
    } else if (primaryTier === 'rr' && winner.coherence >= 0.50 && winner.rsaAmp >= 5.0 && winner.adherenceOk && winner.artifactPct <= 10) {
      confidence = 'high';
    }

    return {
      winner: winner,
      runnerUp: runnerUp,
      ranked: scored,
      confidence: confidence,
      watchOverSmoothed: watchOverSmoothed,
      allUncomfortable: allUncomfortable,
      sensorTier: primaryTier
    };
  }

  // Hasuo et al. (2023) antropometrisk uppskattning av resonansfrekvens (för startpunkt eller sensorlöst läge).
  function estimateRfByHeight(heightCm, sex) {
    var h = Number(heightCm);
    if (!isFinite(h) || h < 120 || h > 220) return 6.0;
    var male = 17.90 - 0.07 * h;
    var female = 15.88 - 0.06 * h;
    var raw = sex === 'male' ? male : (sex === 'female' ? female : (male + female) / 2);
    var clamped = clamp(raw, 4.5, 7.0);
    return Math.round(clamped * 2) / 2; // närmaste 0.5 bpm
  }

  // Adaptiv stängd-loop-regulator (Auto-Resonans):
  // Startar alltid på användarens aktuella tempo (t.ex. 5.5 eller 6.0 /min), utvärderar 45 s fönster
  // och smyger med +/-0.25/min (inom +/-0.75/min korridor) för att låsa fast vid dagens högsta resonans.
  function createAutoResonanceController(opts) {
    opts = opts || {};
    var stepBpm = opts.stepBpm || 0.25;
    var minBpm = opts.minBpm || 4.5;
    var maxBpm = opts.maxBpm || 7.5;
    var maxOffset = opts.maxOffsetBpm != null ? opts.maxOffsetBpm : 0.75;
    var windowSec = opts.windowSec != null ? opts.windowSec : 60;
    var trimSec = opts.trimSec != null ? opts.trimSec : 15;
    var lockSec = opts.lockSec != null ? opts.lockSec : 120;
    var improveMargin = opts.improveMargin != null ? opts.improveMargin : 0.025;

    var roundQ = function (v) { return Math.round(v * 4) / 4; };
    var anchorBpm = roundQ(clamp(Number(opts.startBpm) || 6.0, minBpm, maxBpm));
    var lowBound = roundQ(Math.max(minBpm, anchorBpm - maxOffset));
    var highBound = roundQ(Math.min(maxBpm, anchorBpm + maxOffset));

    var status = 'warming'; // 'warming' | 'probing' | 'locked' | 'paused_smoothed'
    var currentBpm = anchorBpm;
    var bestBpm = anchorBpm;
    var bestQ = null;
    var baselineQ = null;
    var baselineRsa = null;
    var baselineTargetPower = null;
    var probeDir = -1; // börja mjukt nedåt om möjligt, annars uppåt
    var segmentStartSec = 0;
    var tested = {}; // rateKey -> quality
    var lastEpoch = null;
    var watchOverSmoothed = false;

    function keyOf(r) { return roundQ(r).toFixed(2); }

    function qualityOf(ep) {
      if (!ep || !ep.valid) return null;
      var ampVal = Math.max(0.2, ep.rsaAmp || 0);
      var powVal = Math.max(0.1, ep.targetPower || 0);
      var ampBase = baselineRsa != null ? baselineRsa : Math.max(1.0, ampVal);
      var powBase = baselineTargetPower != null ? baselineTargetPower : Math.max(0.5, powVal);
      // Skalinvariant log-relativ skala inom samma pass (0.50 vid baslinje):
      // en procentuell ökning ger samma utslag oavsett om RSA är 4 bpm (betablockerare) eller 22 bpm.
      var ampScore = clamp(0.5 + 0.25 * (Math.log(ampVal / ampBase) / Math.LN2), 0, 1);
      var powScore = clamp(0.5 + 0.20 * (Math.log(powVal / powBase) / Math.LN2), 0, 1);
      var plvVal = ep.sensorTier === 'rr' ? (ep.plv || 0) : (ep.coherence || 0);
      var q = 0.40 * ampScore + 0.30 * powScore + 0.20 * (ep.coherence || 0) + 0.10 * plvVal;
      if (ep.artifactPct > 15) q -= 0.15;
      if (!ep.adherenceOk) q -= 0.10;
      if (ep.hrDelta != null && ep.hrDelta > 6) q -= 0.10;
      return clamp(q, 0, 1);
    }

    function nextUntestedNeighbor(center, preferredDir) {
      var dirs = preferredDir < 0 ? [-1, 1] : [1, -1];
      for (var i = 0; i < dirs.length; i++) {
        var cand = roundQ(center + dirs[i] * stepBpm);
        if (cand >= lowBound && cand <= highBound && !(keyOf(cand) in tested)) {
          return { bpm: cand, dir: dirs[i] };
        }
      }
      return null;
    }

    function snapshot(changed, evaluated) {
      var deltaPct = (baselineQ != null && bestQ != null && baselineQ > 0.05)
        ? Math.round(((bestQ - baselineQ) / baselineQ) * 100)
        : 0;
      return {
        status: status,
        anchorBpm: anchorBpm,
        targetBpm: currentBpm,
        bestBpm: bestBpm,
        changed: !!changed,
        evaluated: !!evaluated,
        currentScore: lastEpoch ? Math.round((qualityOf(lastEpoch) || 0) * 100) : null,
        bestScore: bestQ != null ? Math.round(bestQ * 100) : null,
        deltaPct: deltaPct,
        watchOverSmoothed: watchOverSmoothed,
        lastEpoch: lastEpoch,
        corridor: [lowBound, highBound]
      };
    }

    function markSegmentStarted(elapsedSec) {
      segmentStartSec = Number(elapsedSec) || 0;
    }

    function setMinFloor(floorBpm) {
      var nextLow = roundQ(clamp(Math.max(lowBound, Number(floorBpm) || lowBound), minBpm, highBound));
      lowBound = nextLow;
      if (bestBpm < lowBound) {
        bestBpm = lowBound;
        bestQ = null;
      }
      if (currentBpm < lowBound) {
        currentBpm = lowBound;
        if (status === 'locked') status = 'probing';
        return snapshot(true, false);
      }
      return snapshot(false, false);
    }

    function evaluate(input) {
      input = input || {};
      var elapsedSec = Number(input.elapsedSec) || 0;
      var requiredSec = status === 'locked' ? lockSec : windowSec;
      if (elapsedSec - segmentStartSec < requiredSec) {
        return snapshot(false, false);
      }

      var tier = input.sensorTier || 'none';
      if (tier === 'none') {
        segmentStartSec = elapsedSec;
        return snapshot(false, true);
      }

      var ep = analyzeEpoch({
        rateBpm: currentBpm,
        rrMs: input.rrMs,
        bpmSamples: input.bpmSamples,
        wallMs: (elapsedSec - segmentStartSec) * 1000,
        trimSec: trimSec,
        baselineHr: input.baselineHr,
        sensorTier: tier,
        comfort: 'comfortable'
      });
      lastEpoch = ep;
      segmentStartSec = elapsedSec;

      if (!ep.valid || ep.duplicateRrSuspected) {
        return snapshot(false, true);
      }

      // Skydd mot hårt utjämnade smartklockor (Tier 2): vandra inte slumpmässigt om vågen är platt.
      if (tier === 'bpm' && ep.rsaAmp < 2.5) {
        watchOverSmoothed = true;
        status = 'paused_smoothed';
        var back = currentBpm !== anchorBpm;
        currentBpm = anchorBpm;
        bestBpm = anchorBpm;
        return snapshot(back, true);
      }
      watchOverSmoothed = false;

      if (baselineRsa == null) {
        baselineRsa = Math.max(1.0, ep.rsaAmp || 0);
        baselineTargetPower = Math.max(0.5, ep.targetPower || 0);
      }

      var q = qualityOf(ep);
      if (q == null) return snapshot(false, true);

      var prevBpm = currentBpm;
      tested[keyOf(currentBpm)] = q;

      if (status === 'warming') {
        baselineQ = q;
        bestQ = q;
        bestBpm = currentBpm;
        var first = nextUntestedNeighbor(bestBpm, -1);
        if (first) {
          probeDir = first.dir;
          currentBpm = first.bpm;
          status = 'probing';
        } else {
          status = 'locked';
        }
        return snapshot(currentBpm !== prevBpm, true);
      }

      if (status === 'probing') {
        if (bestQ == null || q >= bestQ + improveMargin) {
          bestQ = q;
          bestBpm = currentBpm;
          // Fortsätt ett steg till i samma vinnande riktning om inom korridoren.
          var cont = roundQ(bestBpm + probeDir * stepBpm);
          if (cont >= lowBound && cont <= highBound && !(keyOf(cont) in tested)) {
            currentBpm = cont;
            return snapshot(currentBpm !== prevBpm, true);
          }
        }
        // Testa motsatt granne runt bestBpm om den ännu inte prövats.
        var alt = nextUntestedNeighbor(bestBpm, -probeDir);
        if (alt) {
          probeDir = alt.dir;
          currentBpm = alt.bpm;
          return snapshot(currentBpm !== prevBpm, true);
        }
        // Lokal topp hittad -> lås mjukt på bestBpm!
        currentBpm = bestBpm;
        status = 'locked';
        return snapshot(currentBpm !== prevBpm, true);
      }

      if (status === 'locked') {
        // Om koherensen sjunker tydligt sent i ett långt pass, lås upp varsamt för ny kontroll.
        if (bestQ != null && q < bestQ - 0.18) {
          tested = {};
          tested[keyOf(currentBpm)] = q;
          bestQ = q;
          bestBpm = currentBpm;
          var reprobe = nextUntestedNeighbor(bestBpm, -1);
          if (reprobe) {
            probeDir = reprobe.dir;
            currentBpm = reprobe.bpm;
            status = 'probing';
            return snapshot(currentBpm !== prevBpm, true);
          }
        }
        return snapshot(false, true);
      }

      return snapshot(false, true);
    }

    return {
      evaluate: evaluate,
      markSegmentStarted: markSegmentStarted,
      setMinFloor: setMinFloor,
      getState: function () { return snapshot(false, false); }
    };
  }

  // Realtidsfilter och jämn 4 Hz-samplare för live-pulsvågen i andningsspelaren.
  // Rensar ektopiska slag/artefakter mot både lokal RR-median och sensorns egen BPM,
  // mjukar ut slag-till-slag-brus utan att tappa långsam RSA-våg och håller en jämn tidsgrid
  // så ritpunkten aldrig hoppar i sidled eller slår bakåtloopar.
  function createLiveWaveTracker(opts) {
    opts = opts || {};
    var stepSec = opts.stepSec || 0.25;
    var maxAgeSec = opts.maxAgeSec || 34;
    var smoothTauSec = opts.smoothTauSec || 1.05;
    var penTauSec = opts.penTauSec || 0.45;
    var maxBpmPerSec = opts.maxBpmPerSec || 18;
    var staleTimeoutSec = opts.staleTimeoutSec || 5.0;

    var points = [];
    var recentRR = [];
    var hasSeenRR = false;
    var consecutiveRejected = 0;
    var targetBpm = null;
    var displayBpm = null;
    var lastIngestSec = null;
    var lastBpmSec = null;
    var lastFrameSec = null;
    var lastSampleSec = null;
    var rejectedCount = 0;

    function pushPoint(t, bpm) {
      if (!isFinite(t) || !isFinite(bpm)) return;
      if (points.length && t <= points[points.length - 1].tSec + 1e-4) {
        points[points.length - 1].bpm = bpm;
        return;
      }
      points.push({ tSec: t, bpm: bpm });
    }

    function trimPoints(nowSec) {
      var cutoff = nowSec - maxAgeSec;
      while (points.length > 4 && points[0].tSec < cutoff) {
        points.shift();
      }
    }

    function updateTargetBpm(instBpm, dtSec, pktBpm) {
      if (targetBpm == null) {
        targetBpm = (pktBpm != null && isFinite(pktBpm))
          ? (instBpm * 0.5 + pktBpm * 0.5)
          : instBpm;
        return;
      }
      var dt = Math.max(0.25, Math.min(2.0, dtSec));
      var alpha = 1 - Math.exp(-dt / smoothTauSec);
      var next = targetBpm + (instBpm - targetBpm) * alpha;
      var maxStep = maxBpmPerSec * dt;
      var delta = next - targetBpm;
      if (delta > maxStep) delta = maxStep;
      else if (delta < -maxStep) delta = -maxStep;
      targetBpm = targetBpm + delta;
    }

    function ingest(tSec, pkt) {
      if (!pkt || !isFinite(tSec)) return;
      var pktBpm = (pkt.bpm >= 30 && pkt.bpm <= 230) ? pkt.bpm : null;

      if (pkt.hasRR && Array.isArray(pkt.rrMs) && pkt.rrMs.length) {
        hasSeenRR = true;
        for (var i = 0; i < pkt.rrMs.length; i++) {
          var v = pkt.rrMs[i];
          if (!(v >= MIN_RR_MS && v <= MAX_RR_MS)) continue;
          var instBpm = 60000 / v;
          var refRR = recentRR.length >= 3
            ? median(recentRR)
            : (pktBpm != null ? (60000 / pktBpm) : v);
          var refBpm = 60000 / refRR;
          var rrDev = Math.abs(v - refRR);
          var bpmDevFromRef = Math.abs(instBpm - refBpm);
          var bpmDevFromPkt = pktBpm != null ? Math.abs(instBpm - pktBpm) : null;

          // Avvisa enstaka ektopiska slag / dubbelslag som avviker kraftigt från både lokal median och sensorns BPM.
          var farFromRef = rrDev > Math.max(refRR * 0.20, 140) || bpmDevFromRef > 16;
          var confirmedByPkt = bpmDevFromPkt != null && bpmDevFromPkt <= 12;
          var farFromPkt = bpmDevFromPkt != null && bpmDevFromPkt > 22;

          if ((farFromRef && !confirmedByPkt) || farFromPkt) {
            rejectedCount++;
            consecutiveRejected++;
            // Om >=3 slag i rad pekar mot en verklig snabb pulsförändring (t.ex. uppresning vid POTS), anpassa referensen.
            if (consecutiveRejected >= 3) {
              var resetRR = pktBpm != null ? (60000 / pktBpm) : v;
              recentRR = [resetRR];
              consecutiveRejected = 0;
              updateTargetBpm(pktBpm != null ? pktBpm : instBpm, v / 1000, pktBpm);
            }
            continue;
          }

          consecutiveRejected = 0;
          recentRR.push(v);
          if (recentRR.length > 11) recentRR.shift();
          updateTargetBpm(instBpm, v / 1000, pktBpm);
        }
        if (targetBpm == null && pktBpm != null) {
          targetBpm = pktBpm;
        }
        lastIngestSec = lastIngestSec == null ? tSec : Math.max(lastIngestSec, tSec);
      } else if (hasSeenRR && pktBpm != null) {
        // RR-sensor som ibland skickar 0 RR-intervall i ett 1 Hz-paket (vid låg puls <60 bpm): håll strömmen levande.
        lastIngestSec = lastIngestSec == null ? tSec : Math.max(lastIngestSec, tSec);
      } else if (!hasSeenRR && pktBpm != null) {
        if (targetBpm != null && Math.abs(pktBpm - targetBpm) > 25 && consecutiveRejected < 2) {
          rejectedCount++;
          consecutiveRejected++;
        } else {
          consecutiveRejected = 0;
          var dtBpm = lastBpmSec != null ? Math.max(0.25, Math.min(2.0, tSec - lastBpmSec)) : 1.0;
          lastBpmSec = tSec;
          updateTargetBpm(pktBpm, dtBpm, null);
        }
        lastIngestSec = lastIngestSec == null ? tSec : Math.max(lastIngestSec, tSec);
      }

      // Om paket töms retroaktivt efter bakgrundsläge (utan 60 fps-ticks emellan), fyll på jämna punkter.
      if (targetBpm != null && lastFrameSec != null && tSec - lastFrameSec > 0.6) {
        if (displayBpm == null) displayBpm = targetBpm;
        else {
          var bgAlpha = 1 - Math.exp(-Math.min(2.0, tSec - lastFrameSec) / penTauSec);
          displayBpm = displayBpm + (targetBpm - displayBpm) * bgAlpha;
        }
        lastFrameSec = tSec;
        lastSampleSec = tSec;
        pushPoint(tSec, displayBpm);
        trimPoints(tSec);
      }
    }

    function advance(nowSec) {
      if (targetBpm == null || !isFinite(nowSec)) return;
      if (displayBpm == null || lastFrameSec == null) {
        displayBpm = targetBpm;
        lastFrameSec = nowSec;
        lastSampleSec = nowSec;
        pushPoint(nowSec, displayBpm);
        return;
      }
      var dtFrame = nowSec - lastFrameSec;
      if (dtFrame <= 0) return;

      if (dtFrame > 2.5) {
        displayBpm = targetBpm;
        lastFrameSec = nowSec;
        lastSampleSec = nowSec;
        pushPoint(nowSec, displayBpm);
        trimPoints(nowSec);
        return;
      }

      if (lastIngestSec != null && (nowSec - lastIngestSec) <= staleTimeoutSec) {
        var alpha = 1 - Math.exp(-dtFrame / penTauSec);
        displayBpm = displayBpm + (targetBpm - displayBpm) * alpha;
        lastFrameSec = nowSec;
        if (lastSampleSec == null) lastSampleSec = nowSec;
        while (nowSec - lastSampleSec >= stepSec) {
          lastSampleSec += stepSec;
          pushPoint(lastSampleSec, displayBpm);
        }
      } else {
        lastFrameSec = nowSec;
      }
      trimPoints(nowSec);
    }

    function getState(nowSec) {
      var tip = null;
      if (displayBpm != null && isFinite(nowSec)) {
        tip = { tSec: nowSec, bpm: displayBpm };
      }
      return {
        points: points,
        tip: tip,
        targetBpm: targetBpm,
        displayBpm: displayBpm,
        rejectedCount: rejectedCount
      };
    }

    return {
      ingest: ingest,
      advance: advance,
      getState: getState
    };
  }

  var api = {
    MIN_RR_MS: MIN_RR_MS,
    MAX_RR_MS: MAX_RR_MS,
    detectSensorTier: detectSensorTier,
    sanitizeRR: sanitizeRR,
    cleanRR: cleanRR,
    resamplePchip: resamplePchip,
    detrendLinear: detrendLinear,
    fftRadix2: fftRadix2,
    computePSD: computePSD,
    computeHrvScore: computeHrvScore,
    sliceRecentRRBySec: sliceRecentRRBySec,
    classifySignalQuality: classifySignalQuality,
    computeHrvMetrics: computeHrvMetrics,
    analyzeSession: analyzeSession,
    analyzeEpoch: analyzeEpoch,
    computeLiveMetrics: computeLiveMetrics,
    rankCandidates: rankCandidates,
    estimateRfByHeight: estimateRfByHeight,
    createAutoResonanceController: createAutoResonanceController,
    createLiveWaveTracker: createLiveWaveTracker
  };

  root.BreathingDSP = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
