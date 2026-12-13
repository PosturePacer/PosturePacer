/*
 * TILLFÄLLIG DEMO-DATA (senaste året) för att testa träningshistorik, trender och pulslogg.
 * Alla poster har id-prefix "demo_" så att de enkelt kan tas bort utan att påverka riktig data.
 */
(function (root) {
  'use strict';

  var FLAG_KEY = 'pots_demo_seed_v1';
  var POTS_KEY = 'pots_v109';
  var HR_KEY = 'hr_log_v1';

  function createRng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function buildCurve(minutes, avgBpm, kind, rng) {
    var totalSec = minutes * 60;
    var step = 60; // 1 punkt/min räcker fint för demo-kurvor och håller localStorage lätt
    var pts = [];
    for (var sec = 0; sec <= totalSec; sec += step) {
      var frac = totalSec ? sec / totalSec : 0;
      var zone = 'base';
      var delta = 0;
      if (frac < 0.15) { zone = 'warmup'; delta = -18 + (frac / 0.15) * 16; }
      else if (frac > 0.85) { zone = 'cooldown'; delta = -((frac - 0.85) / 0.15) * 20; }
      else if (kind === 'interval') { zone = (Math.floor(sec / 120) % 2 === 0) ? 'race' : 'recovery'; delta = zone === 'race' ? 16 : -10; }
      else if (kind === 'mss') { zone = 'mss'; delta = 8; }
      else if (kind === 'strength') { zone = 'strength'; delta = Math.sin(sec / 90) * 10; }
      var jitter = Math.round((rng() - 0.5) * 6);
      var bpm = Math.max(68, Math.min(188, Math.round(avgBpm + delta + jitter)));
      pts.push([sec, bpm, zone, zone === 'base' || zone === 'mss' ? 'in' : null]);
    }
    return pts;
  }

  function generateYearData() {
    var rng = createRng(20261124);
    var now = new Date();
    var workouts = [];
    var hrLogs = [];
    var exerciseLoads = {};

    var strengthAIds = ['st_a_bro', 'st_a_benpress_v', 'st_a_benpress_h', 'st_a_brostpress', 'st_a_sidolyft_v', 'st_a_sidolyft_h', 'st_a_plankan', 'st_a_vadpress'];
    var strengthBIds = ['st_b_raka_ben_v', 'st_b_raka_ben_h', 'st_b_crunch', 'st_b_mussla_v', 'st_b_mussla_h', 'st_b_hamstringcurl_v', 'st_b_hamstringcurl_h', 'st_b_ryggextension', 'st_b_rodd'];
    var rehabPasses = [
      { name: 'Pass C: Rörlighet', min: 8 },
      { name: 'Pass BR: Bröstrygg', min: 12 },
      { name: 'Pass W: Hand/Arm', min: 15 }
    ];
    var bands = ['gul', 'rod', 'gron', 'bla'];

    var strengthToggle = 0;
    var hrIdx = 0;

    for (var daysAgo = 364; daysAgo >= 1; daysAgo--) {
      var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, 9 + Math.floor(rng() * 9), Math.floor(rng() * 60), 0);
      var progress = (365 - daysAgo) / 365; // 0 → 1 över året
      var dow = d.getDay(); // 0=sön, 1=mån ... 6=lör
      var chopMonth = Math.min(8, Math.max(1, Math.floor(progress * 8) + 1));

      // Simulera en kort sjukvecka ~4 månader bakåt
      if (daysAgo >= 120 && daysAgo <= 126) continue;

      // Kondition: mån, ons, fre (och ibland lör senare i programmet)
      if (dow === 1 || dow === 3 || dow === 5 || (dow === 6 && chopMonth >= 5 && rng() < 0.45)) {
        if (rng() < 0.12) continue; // någon missad dag ibland
        var act = rng() < 0.78 ? 'cycling' : 'rowing';
        var actLabel = act === 'cycling' ? 'Cykling' : 'Rodd';
        var pos = act === 'cycling' ? (chopMonth >= 4 && rng() < 0.55 ? 'upright' : 'reclined') : null;
        var kind = dow === 5 && chopMonth >= 3 ? (chopMonth >= 6 && rng() < 0.45 ? 'interval' : 'mss') : (dow === 6 ? 'recovery' : 'base');
        var minutes = Math.round(25 + progress * 25 + (kind === 'recovery' ? -10 : 0) + (rng() - 0.5) * 6);
        minutes = Math.max(18, Math.min(62, minutes));

        // Tydlig konditionsförbättring över året: Base Pace-puls sjunker gradvis från ~144 till ~127
        var baseAvg = Math.round(144 - progress * 17 + (rng() - 0.5) * 6);
        var avgBpm = kind === 'mss' ? baseAvg + 9 : kind === 'interval' ? baseAvg + 6 : kind === 'recovery' ? baseAvg - 14 : baseAvg;
        var maxBpm = avgBpm + 12 + Math.floor(rng() * 10);
        var minBpm = Math.max(66, avgBpm - 28 - Math.floor(rng() * 8));
        var inZonePct = Math.min(98, Math.max(62, Math.round(72 + progress * 20 + (rng() - 0.5) * 10)));

        var iso = d.toISOString();
        var hrId = 'demo_hr_' + (++hrIdx);
        var wid = 'demo_w_' + daysAgo + '_c';
        var code = 'M' + chopMonth + '|' + kind.toUpperCase();

        var byZone = {};
        if (kind === 'base') byZone.base = { avg: baseAvg, max: maxBpm, inZonePct: inZonePct };
        else if (kind === 'mss') { byZone.mss = { avg: avgBpm, max: maxBpm, inZonePct: inZonePct }; byZone.base = { avg: baseAvg, max: baseAvg + 6, inZonePct: inZonePct }; }
        else if (kind === 'interval') byZone.race = { avg: avgBpm + 10, max: maxBpm, inZonePct: inZonePct };
        else byZone.recovery = { avg: avgBpm, max: avgBpm + 8, inZonePct: inZonePct };

        var summary = {
          samples: Math.max(20, Math.round((minutes * 60) / 5)),
          avg: avgBpm,
          max: maxBpm,
          min: minBpm,
          inZonePct: inZonePct,
          coveragePct: 94 + Math.floor(rng() * 6),
          byZone: byZone
        };

        hrLogs.push({
          id: hrId,
          date: iso,
          code: code,
          kind: kind,
          label: 'Månad ' + chopMonth + ' · ' + actLabel,
          activity: act,
          position: pos,
          minutes: minutes,
          dayIdx: Math.min(237, Math.floor(progress * 237)),
          device: 'Polar H10 (demo)',
          zones: { bpLow: 124, bpHigh: 144 },
          summary: summary,
          _avgForCurve: avgBpm
        });

        workouts.push({
          id: wid,
          name: 'CHOP: ' + actLabel,
          date: iso,
          minutes: minutes,
          activity: act,
          position: pos,
          kind: kind,
          code: code,
          dayIdx: Math.min(237, Math.floor(progress * 237)),
          month: chopMonth,
          avgHr: avgBpm,
          maxHr: maxBpm,
          hrLogId: hrId
        });
      }

      // Styrka: tis & tors
      if (dow === 2 || dow === 4) {
        if (rng() < 0.14) continue;
        var isA = (strengthToggle++ % 2) === 0;
        var level = Math.min(7, Math.max(2, Math.round(2 + progress * 5)));
        var sMinutes = Math.round(20 + level * 2.5 + (rng() - 0.5) * 4);
        var sDate = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 16 + Math.floor(rng() * 3), Math.floor(rng() * 60), 0);
        var sIso = sDate.toISOString();
        var hasStrengthHr = rng() < 0.55;
        var sHrId = null, sAvg = null, sMax = null;

        if (hasStrengthHr) {
          sHrId = 'demo_hr_' + (++hrIdx);
          sAvg = Math.round(108 - progress * 6 + (rng() - 0.5) * 8);
          sMax = sAvg + 18 + Math.floor(rng() * 8);
          hrLogs.push({
            id: sHrId,
            date: sIso,
            code: 'STRENGTH',
            kind: 'strength',
            label: isA ? 'CHOP Styrka A' : 'CHOP Styrka B',
            activity: 'strength',
            minutes: sMinutes,
            device: 'Polar H10 (demo)',
            summary: {
              samples: Math.max(15, Math.round((sMinutes * 60) / 5)),
              avg: sAvg,
              max: sMax,
              min: Math.max(68, sAvg - 22),
              inZonePct: null,
              coveragePct: 92 + Math.floor(rng() * 7),
              byZone: { strength: { avg: sAvg, max: sMax, inZonePct: null } }
            },
            _avgForCurve: sAvg
          });
        }

        workouts.push({
          id: 'demo_w_' + daysAgo + '_s',
          name: isA ? 'CHOP Styrka A' : 'CHOP Styrka B',
          date: sIso,
          minutes: sMinutes,
          level: level,
          levelMax: 8,
          performedIds: isA ? strengthAIds : strengthBIds,
          ...(sHrId ? { hrLogId: sHrId, avgHr: sAvg, maxHr: sMax } : {})
        });

        // Logga någon vikt/band på de senaste styrkepassen
        if (daysAgo <= 45) {
          var bandId = bands[Math.min(bands.length - 1, Math.floor(progress * bands.length))];
          if (!exerciseLoads.st_a_benpress) exerciseLoads.st_a_benpress = { latest: null, history: [] };
          var bEntry = { kind: 'band', band: bandId, date: sIso };
          exerciseLoads.st_a_benpress.history.unshift(bEntry);
          exerciseLoads.st_a_benpress.latest = bEntry;
          exerciseLoads.st_a_benpress.history = exerciseLoads.st_a_benpress.history.slice(0, 10);

          if (!exerciseLoads.st_a_brostpress) exerciseLoads.st_a_brostpress = { latest: null, history: [] };
          var wEntry = { kind: 'weight', kg: Math.round(4 + progress * 4), perSide: true, date: sIso };
          exerciseLoads.st_a_brostpress.history.unshift(wEntry);
          exerciseLoads.st_a_brostpress.latest = wEntry;
          exerciseLoads.st_a_brostpress.history = exerciseLoads.st_a_brostpress.history.slice(0, 10);
        }
      }

      // Rehab / rörlighet: söndag ibland
      if (dow === 0 && rng() < 0.5) {
        var rp = rehabPasses[Math.floor(rng() * rehabPasses.length)];
        var rDate = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 11, Math.floor(rng() * 60), 0);
        workouts.push({
          id: 'demo_w_' + daysAgo + '_r',
          name: rp.name,
          date: rDate.toISOString(),
          minutes: rp.min
        });
      }
    }

    // Sortera nyast först och lägg till detaljkurvor på de 60 senaste pulsloggarna
    workouts.sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    hrLogs.sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    hrLogs.forEach(function (l, idx) {
      if (idx < 60) l.summary.curve = buildCurve(l.minutes || 30, l._avgForCurve || 130, l.kind, rng);
      delete l._avgForCurve;
    });

    return { workouts: workouts, hrLogs: hrLogs, exerciseLoads: exerciseLoads };
  }

  function applyDemoSeed() {
    try {
      var st = root.localStorage;
      if (!st || st.getItem(FLAG_KEY) === '1') return;

      var data = generateYearData();

      // 1) Slå ihop med befintlig pots_v109 utan att radera riktiga pass
      var rawPots = st.getItem(POTS_KEY);
      var parsed = rawPots ? JSON.parse(rawPots) : {};
      if (!parsed || typeof parsed !== 'object') parsed = {};
      if (!parsed.settings || typeof parsed.settings !== 'object') parsed.settings = {};
      var existingW = Array.isArray(parsed.settings.workoutHistory)
        ? parsed.settings.workoutHistory.filter(function (w) { return !(w && String(w.id || '').indexOf('demo_') === 0); })
        : [];
      var mergedW = existingW.concat(data.workouts)
        .sort(function (a, b) { return String(a.date || '') < String(b.date || '') ? 1 : -1; })
        .slice(0, 500);
      parsed.settings.workoutHistory = mergedW;
      parsed.settings.exerciseLoads = Object.assign({}, data.exerciseLoads, parsed.settings.exerciseLoads || {});
      st.setItem(POTS_KEY, JSON.stringify(parsed));

      // 2) Slå ihop med befintlig hr_log_v1
      var rawHr = st.getItem(HR_KEY);
      var existingHr = rawHr ? JSON.parse(rawHr) : [];
      if (!Array.isArray(existingHr)) existingHr = [];
      existingHr = existingHr.filter(function (e) { return !(e && String(e.id || '').indexOf('demo_') === 0); });
      var mergedHr = existingHr.concat(data.hrLogs)
        .sort(function (a, b) { return String(a.date || '') < String(b.date || '') ? 1 : -1; })
        .slice(0, 500);
      st.setItem(HR_KEY, JSON.stringify(mergedHr));

      st.setItem(FLAG_KEY, '1');
    } catch (e) {
      console.error('Demo-seed misslyckades', e);
    }
  }

  applyDemoSeed();
  root.POTSDemoSeed = { FLAG_KEY: FLAG_KEY, apply: applyDemoSeed };
})(typeof window !== 'undefined' ? window : globalThis);
