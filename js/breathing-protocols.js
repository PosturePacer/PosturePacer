// Andningsprotokoll, RFA-testplan, mekanikträning, akuta POTS-doser och lagring (breathing_v1).
// Ren JS utan beroenden, körbar i både webbläsare och Node. Exponerar window.BreathingProtocols.
(function (root) {
  'use strict';

  var STORAGE_KEY = 'breathing_v1';
  var MAX_RF_HISTORY = 30;
  var MAX_CUSTOM_PRESETS = 8;
  var MAX_SESSIONS = 200;

  var DEFAULT_PREFS = {
    audioMode: 'chime', // 'off' | 'chime' | 'human_breath' | 'ocean' | 'bowl' | 'breath_tone'
    duckOtherAudio: true,
    voiceGuide: true,
    autoResonance: false,
    baselineBeforeSession: true,
    haptics: true,
    zenMode: false,
    defaultPosture: 'supine', // 'supine' | 'reclined' | 'seated' | 'standing'
    ieStyle: '40:60' // '40:60' | '45:55' | '50:50' | '40:50:10'
  };

  var IE_STYLES = {
    '40:60':    { inFrac: 0.40, holdInFrac: 0, outFrac: 0.60, holdOutFrac: 0,    sv: '40/60 (längre utandning)', en: '40/60 (extended exhale)' },
    '45:55':    { inFrac: 0.45, holdInFrac: 0, outFrac: 0.55, holdOutFrac: 0,    sv: '45/55 (mjuk förlängning)', en: '45/55 (gentle exhale)' },
    '50:50':    { inFrac: 0.50, holdInFrac: 0, outFrac: 0.50, holdOutFrac: 0,    sv: '50/50 (jämn)', en: '50/50 (equal)' },
    '40:50:10': { inFrac: 0.40, holdInFrac: 0, outFrac: 0.50, holdOutFrac: 0.10, sv: '40/50/10 (mjuk ut-paus)', en: '40/50/10 (soft exhale pause)' }
  };

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function round1(v) {
    return Math.round(v * 10) / 10;
  }

  function round2(v) {
    return Math.round(v * 100) / 100;
  }

  function round3(v) {
    return Math.round(v * 1000) / 1000;
  }

  // Samma öppna HRV-index (0–100) som BreathingDSP.computeHrvScore (ln(RMSSD) över [1.5, 5.5]).
  function hrvScoreFromRmssd(rmssdMs) {
    if (typeof rmssdMs !== 'number' || !isFinite(rmssdMs) || rmssdMs <= 0) return null;
    return Math.round(clamp(((Math.log(rmssdMs) - 1.5) / 4.0) * 100, 0, 100));
  }

  function hrvScoreFromLn(ln) {
    if (typeof ln !== 'number' || !isFinite(ln)) return null;
    return clamp(((ln - 1.5) / 4.0) * 100, 0, 100);
  }

  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  function dayKeyFor(t) {
    var db = root && root.DayBoundary;
    if (db && typeof db.shift === 'function') {
      try {
        var d = db.shift(new Date(t));
        var pad = function (n) { return (n < 10 ? '0' : '') + n; };
        return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
      } catch (e) { /* fallback */ }
    }
    return new Date(t).toISOString().slice(0, 10);
  }

  function meanOf(arr) {
    if (!arr.length) return null;
    var s = 0;
    for (var i = 0; i < arr.length; i++) s += arr[i];
    return s / arr.length;
  }

  function sampleStdDev(arr) {
    if (arr.length < 2) return 0;
    var m = meanOf(arr);
    var s = 0;
    for (var i = 0; i < arr.length; i++) s += (arr[i] - m) * (arr[i] - m);
    return Math.sqrt(s / (arr.length - 1));
  }

  // entries: [{t, date, ln}] (ln = ln(RMSSD)). Dygnsmedel -> 7d-/60d-medel + personlig normalzon (60 d, ±0.75 SD i ln-rum).
  function buildRollingLnStats(entries, nowMs, opts) {
    opts = opts || {};
    var DAY = 24 * 60 * 60 * 1000;
    var minZoneDays = opts.minZoneDays || 4;
    var byDay = {};
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      if (!e || !isNum(e.t) || !isNum(e.ln)) continue;
      if (e.t > nowMs || e.t < nowMs - 60 * DAY) continue;
      var k = dayKeyFor(e.t);
      var d = byDay[k] || (byDay[k] = { t: 0, lns: [] });
      d.lns.push(e.ln);
      if (e.t > d.t) d.t = e.t;
    }
    var days = Object.keys(byDay).map(function (k) { return { t: byDay[k].t, ln: meanOf(byDay[k].lns) }; });
    var d7 = days.filter(function (x) { return x.t >= nowMs - 7 * DAY; });
    var lns60 = days.map(function (x) { return x.ln; });
    var ms = function (ln) { return ln == null ? null : round1(Math.exp(ln)); };
    var sc = function (ln) { return ln == null ? null : round1(hrvScoreFromLn(ln)); };
    var ln7 = meanOf(d7.map(function (x) { return x.ln; }));
    var ln60 = meanOf(lns60);
    var out = {
      days7d: d7.length,
      days60d: days.length,
      avg7dLnRmssd: ln7 == null ? null : round3(ln7),
      avg7dScore: sc(ln7),
      avg7dRmssdMs: ms(ln7),
      avg60dScore: sc(ln60),
      avg60dRmssdMs: ms(ln60),
      normalZone: null,
      status: 'collecting',
      deltaVsMeanScore: null,
      deltaVsMeanRmssdMs: null,
      minZoneDays: minZoneDays
    };
    if (days.length >= minZoneDays) {
      var sd = Math.max(0.12, sampleStdDev(lns60));
      var lo = ln60 - 0.75 * sd;
      var hi = ln60 + 0.75 * sd;
      out.normalZone = {
        confidence: days.length >= 7 ? 'established' : 'building',
        days: days.length,
        lnRmssd: { low: round3(lo), mean: round3(ln60), high: round3(hi) },
        score: { low: sc(lo), mean: sc(ln60), high: sc(hi) },
        rmssdMs: { low: ms(lo), mean: ms(ln60), high: ms(hi) }
      };
      if (ln7 != null) {
        out.status = ln7 > hi ? 'above' : (ln7 < lo ? 'below' : 'normal');
        out.deltaVsMeanScore = round1(hrvScoreFromLn(ln7) - hrvScoreFromLn(ln60));
        out.deltaVsMeanRmssdMs = round1(Math.exp(ln7) - Math.exp(ln60));
      }
    }
    return out;
  }

  // Lägger rolling7d (medel av värden senaste 7 d fram till punkten) på varje serie-punkt.
  function attachRolling7d(series, entries, key) {
    var DAY = 24 * 60 * 60 * 1000;
    return series.map(function (p) {
      var t = Date.parse(p.date);
      var vals = [];
      if (isFinite(t)) {
        for (var i = 0; i < entries.length; i++) {
          var e = entries[i];
          if (e.t <= t && e.t > t - 7 * DAY && isNum(e[key])) vals.push(e[key]);
        }
      }
      var m = meanOf(vals);
      var q = {};
      for (var f in p) if (Object.prototype.hasOwnProperty.call(p, f)) q[f] = p[f];
      q.rolling7d = m == null ? null : round1(m);
      return q;
    });
  }

  function store(s) {
    return s || (root && root.localStorage) || null;
  }

  // Konverterar målfrekvens (andetag/min) + I:E-stil till exakta fassekunder.
  function paceFromBpm(bpm, ieStyle) {
    var rate = clamp(Number(bpm) || 6.0, 4.0, 15.0);
    var styleKey = IE_STYLES[ieStyle] ? ieStyle : '40:60';
    var st = IE_STYLES[styleKey];
    var cycleSec = 60 / rate;
    var inhaleSec = round1(cycleSec * st.inFrac);
    var holdInSec = round1(cycleSec * st.holdInFrac);
    var holdOutSec = round1(cycleSec * st.holdOutFrac);
    var exhaleSec = round1(Math.max(1.0, cycleSec - inhaleSec - holdInSec - holdOutSec));
    var actualCycle = round1(inhaleSec + holdInSec + exhaleSec + holdOutSec);
    return {
      bpm: round2(60 / actualCycle),
      targetBpm: round2(rate),
      ieStyle: styleKey,
      pattern: 'standard',
      inhaleSec: inhaleSec,
      inhale2Sec: 0,
      holdInSec: holdInSec,
      exhaleSec: exhaleSec,
      holdOutSec: holdOutSec,
      cycleSec: actualCycle,
      holdWarning: holdInSec > 2
    };
  }

  // Skapar validerat andningstempo direkt från fassekunder.
  function paceFromPhases(cfg) {
    cfg = cfg || {};
    var pattern = cfg.pattern === 'cyclic_sigh' ? 'cyclic_sigh' : 'standard';
    var rawHoldIn = Number(cfg.holdInSec) || 0;
    var rawHoldOut = Number(cfg.holdOutSec) || 0;
    var inhaleSec = round1(clamp(Number(cfg.inhaleSec) || 4.0, 1.5, 8.0));
    var inhale2Sec = pattern === 'cyclic_sigh' ? round1(clamp(Number(cfg.inhale2Sec) || 1.0, 0.5, 2.5)) : 0;
    var holdInSec = pattern === 'cyclic_sigh' ? 0 : round1(clamp(rawHoldIn, 0, 2.0));
    var exhaleSec = round1(clamp(Number(cfg.exhaleSec) || 6.0, 2.0, 10.0));
    var holdOutSec = round1(clamp(rawHoldOut, 0, 2.0));
    var cycleSec = round1(inhaleSec + inhale2Sec + holdInSec + exhaleSec + holdOutSec);
    // Håll total cykeltid inom trygga avslappningsgränser (5.0–13.3 s => 4.5–12.0 andetag/min).
    if (cycleSec < 5.0) {
      exhaleSec = round1(exhaleSec + (5.0 - cycleSec));
      cycleSec = round1(inhaleSec + inhale2Sec + holdInSec + exhaleSec + holdOutSec);
    } else if (cycleSec > 13.3) {
      var excess = cycleSec - 13.3;
      var reducible = Math.max(0.1, (inhaleSec - 1.5) + (exhaleSec - 2.0));
      var ratio = Math.min(1, excess / reducible);
      inhaleSec = round1(inhaleSec - (inhaleSec - 1.5) * ratio);
      exhaleSec = round1(exhaleSec - (exhaleSec - 2.0) * ratio);
      cycleSec = round1(inhaleSec + inhale2Sec + holdInSec + exhaleSec + holdOutSec);
    }
    var bpm = round2(60 / cycleSec);
    return {
      bpm: bpm,
      targetBpm: bpm,
      pattern: pattern,
      inhaleSec: inhaleSec,
      inhale2Sec: inhale2Sec,
      holdInSec: holdInSec,
      exhaleSec: exhaleSec,
      holdOutSec: holdOutSec,
      cycleSec: cycleSec,
      holdWarning: rawHoldIn > 2 || rawHoldOut > 2,
      tooSlowWarning: bpm < 4.5,
      tooFastWarning: bpm > 12.0
    };
  }

  // Beräknar exakt fas och mjuk sinusformad orb-skala [0..1] för en given tidpunkt.
  function evaluateBreathPhase(elapsedSec, pace) {
    var p = pace || paceFromBpm(6.0, '40:60');
    var cycleSec = (p.inhaleSec || 0) + (p.inhale2Sec || 0) + (p.holdInSec || 0) + (p.exhaleSec || 0) + (p.holdOutSec || 0);
    if (cycleSec <= 0) cycleSec = 10;

    var t = Math.max(0, elapsedSec);
    var cycleIndex = Math.floor(t / cycleSec);
    var pos = t - cycleIndex * cycleSec;
    var cycleProgress = pos / cycleSec;

    var in1 = p.inhaleSec || 0;
    var in2 = p.pattern === 'cyclic_sigh' ? (p.inhale2Sec || 0) : 0;
    var hIn = p.pattern === 'cyclic_sigh' ? 0 : (p.holdInSec || 0);
    var out = p.exhaleSec || 0;
    var hOut = p.holdOutSec || 0;

    var cosineEase = function (u) { return 0.5 - 0.5 * Math.cos(Math.PI * clamp(u, 0, 1)); };

    if (pos < in1) {
      var u1 = pos / in1;
      var top1 = in2 > 0 ? 0.78 : 1.0;
      return {
        phase: 'inhale',
        phaseProgress: u1,
        orbScale: cosineEase(u1) * top1,
        cycleIndex: cycleIndex,
        cycleProgress: cycleProgress,
        secondsLeftInPhase: Math.max(0, in1 - pos)
      };
    }
    pos -= in1;

    if (in2 > 0 && pos < in2) {
      var u2 = pos / in2;
      return {
        phase: 'inhale2',
        phaseProgress: u2,
        orbScale: 0.78 + cosineEase(u2) * 0.22,
        cycleIndex: cycleIndex,
        cycleProgress: cycleProgress,
        secondsLeftInPhase: Math.max(0, in2 - pos)
      };
    }
    pos -= in2;

    if (hIn > 0 && pos < hIn) {
      return {
        phase: 'hold_in',
        phaseProgress: pos / hIn,
        orbScale: 1.0,
        cycleIndex: cycleIndex,
        cycleProgress: cycleProgress,
        secondsLeftInPhase: Math.max(0, hIn - pos)
      };
    }
    pos -= hIn;

    if (pos < out) {
      var uOut = pos / out;
      return {
        phase: 'exhale',
        phaseProgress: uOut,
        orbScale: 1.0 - cosineEase(uOut),
        cycleIndex: cycleIndex,
        cycleProgress: cycleProgress,
        secondsLeftInPhase: Math.max(0, out - pos)
      };
    }
    pos -= out;

    return {
      phase: 'hold_out',
      phaseProgress: hOut > 0 ? clamp(pos / hOut, 0, 1) : 1,
      orbScale: 0.0,
      cycleIndex: cycleIndex,
      cycleProgress: cycleProgress,
      secondsLeftInPhase: Math.max(0, hOut - pos)
    };
  }

  // 5-minuters sammanhängande guidad mekanikträning (7 faser, ~5:03 totalt).
  // Flyter automatiskt från fas till fas med inspelad lugn neural röst (SV/EN) och sömlös nedtrappning 10 -> 8 -> 6/min.
  var MECHANICS_STEPS = [
    {
      id: 'posture',
      audioId: '01_posture',
      durationSec: 42,
      bpm: null,
      shortSv: 'Landning',
      shortEn: 'Grounding',
      titleSv: 'Position & avspänning',
      titleEn: 'Posture & grounding',
      cueSv: 'Ligg bekvämt · släpp axlar & käke · andas helt naturligt',
      cueEn: 'Lie comfortably · drop shoulders & jaw · breathe naturally',
      scriptSv: 'Välkommen. Lägg dig bekvämt på rygg, eller halvsitt med mjukt stöd bakom nacken och lätt böjda knän. Släpp ner axlarna, mjukna i käken, och blunda gärna om det känns bra. En liggande eller halvsittande position gör det lättare för kroppen att slappna av. Just nu behöver du inte ändra någonting alls. Bara vila här, och låt andetagen gå precis som de vill.',
      scriptEn: 'Welcome. Lie down comfortably on your back, or semi-recline with gentle support behind your neck and your knees softly bent. Let your shoulders drop, soften your jaw, and close your eyes if you like. A lying or reclined position makes it easier for your body to settle and relax. Right now, you do not need to change a thing. Just rest here, and let your breathing move however it wants.'
    },
    {
      id: 'hand_check',
      audioId: '02_hand_check',
      durationSec: 46,
      bpm: null,
      shortSv: 'Handkoll',
      shortEn: 'Hand check',
      titleSv: 'Hand på bröst & mage',
      titleEn: 'Hand on chest & belly',
      cueSv: 'Stilla övre bröstkorg · mjuk rörelse i magen',
      cueEn: 'Quiet upper chest · soft belly movement',
      scriptSv: 'Lägg nu ena handen mjukt på övre bröstkorgen, och den andra på magen eller nedre revbenen. Lägg märke till rörelsen när du andas. Låt magen och den nedre handen höja sig helt lätt på inandning, medan övre bröstkorgen förblir lugn och stilla. Om bröstet ändå vill lyfta, böj knäna lite mer och låt armbågarna vila tungt mot underlaget. Följ några stilla, naturliga andetag.',
      scriptEn: 'Now rest one hand softly on your upper chest, and the other on your belly or lower ribs. Simply notice the movement as you breathe. Let your belly and lower hand rise gently as you inhale, while your upper chest stays calm and quiet. If your upper chest still wants to lift, bend your knees a little more and let your elbows rest heavy against the surface. Stay with a few quiet, natural breaths.'
    },
    {
      id: 'light_volume',
      audioId: '03_light_volume',
      durationSec: 50,
      bpm: null,
      shortSv: 'Lätt volym',
      shortEn: 'Light volume',
      titleSv: 'Lätt & tyst volym',
      titleEn: 'Light & quiet volume',
      cueSv: 'Tyst näsandning · ~70 % volym · helt passiv utandning',
      cueEn: 'Silent nasal inhale · ~70% volume · passive exhale',
      scriptSv: 'Nu övar vi på det allra viktigaste – att inte andas för tungt. Andas in mjukt genom näsan, så tyst att du knappt hör luftströmmen. Ta bara ungefär sjuttio procent av ett fullt andetag. Aldrig ett stort, djupt klunk. Släpp sedan ut luften helt passivt och avslappnat, utan att trycka på eller hålla andan. Lätta, tysta andetag känns oftast lugnast och mest bekväma.',
      scriptEn: 'Now we practice the most important part — avoiding over-breathing. Inhale softly through your nose, so quietly you barely hear the airflow. Take only about seventy percent of a full breath. Never a big, deep gulp. Then let the air release passively and effortlessly, without pushing or holding your breath. Light, quiet breaths usually feel the calmest and most comfortable.'
    },
    {
      id: 'step_10',
      audioId: '04_step_10',
      durationSec: 42,
      bpm: 10,
      shortSv: '10 / min',
      shortEn: '10 / min',
      titleSv: 'Mjuk start · 10 andetag/min',
      titleEn: 'Easy start · 10 breaths/min',
      cueSv: 'Följ klangen eller cirkeln · håll andetagen små och tysta',
      cueEn: 'Follow the soft chime or orb · keep breaths small & quiet',
      scriptSv: 'Nu glider vi mjukt in i ett lugnare tempo tillsammans, utan att göra andetagen större. Vi börjar lätt på tio andetag per minut. Följ klangen eller cirkeln. Mjukt in genom näsan, och lugnt, avslappnat ut.',
      scriptEn: 'Now we glide gently into a slower rhythm together, without making your breaths any bigger. We start easily at ten breaths per minute. Follow the soft chime or the circle. Quietly in through your nose, and softly, effortlessly out.'
    },
    {
      id: 'step_8',
      audioId: '05_step_8',
      durationSec: 45,
      bpm: 8,
      shortSv: '8 / min',
      shortEn: '8 / min',
      titleSv: 'Lugnare rytm · 8 andetag/min',
      titleEn: 'Smoother rhythm · 8 breaths/min',
      cueSv: 'Ännu tystare inandning · tunga axlar · mjuk utandning',
      cueEn: 'Even quieter inhale · heavy shoulders · effortless exhale',
      scriptSv: 'Fint. Nu saktar vi ner lite till, till åtta andetag per minut. Gör varje andetag ännu lite mjukare och tystare. Axlarna tunga, magen avslappnad, och utandningen helt utan ansträngning.',
      scriptEn: 'Lovely. Now we slow down a little more, to eight breaths per minute. Make each breath even softer and quieter. Shoulders heavy, belly relaxed, and the exhale completely effortless.'
    },
    {
      id: 'step_6',
      audioId: '06_step_6',
      durationSec: 60,
      bpm: 6,
      shortSv: '6 / min',
      shortEn: '6 / min',
      titleSv: 'Resonanstempo · 6 andetag/min',
      titleEn: 'Resonance pace · 6 breaths/min',
      cueSv: '4 s mjukt in · 6 s lugnt ut · mindre andetag om det känns tungt',
      cueEn: '4s softly in · 6s calmly out · smaller breath if heavy',
      scriptSv: 'Och nu ner till sex andetag per minut. Fyra sekunder mjukt in genom näsan, och sex sekunder lugnt ut. Om luften känns det minsta tung, ta bara ett lite mindre andetag. Kom ihåg att du kan avbryta när som helst om du blir yr eller känner lufthunger.',
      scriptEn: 'And now down to six breaths per minute. Four seconds softly in through your nose, and six seconds calmly out. If the air feels even slightly heavy, simply take a smaller breath. Remember, you can pause or stop anytime if you feel dizzy or air-hungry.'
    },
    {
      id: 'closing',
      audioId: '07_closing',
      durationSec: 18,
      bpm: null,
      shortSv: 'Avrundning',
      shortEn: 'Closing',
      titleSv: 'Avrundning & vila',
      titleEn: 'Closing & rest',
      cueSv: 'Släpp rytmen helt · låt andningen återgå naturligt',
      cueEn: 'Let go of the rhythm · return to natural breathing',
      scriptSv: 'Jättebra jobbat. Släpp nu rytmen helt och låt andningen hitta tillbaka till sitt eget naturliga tempo. Ligg kvar en liten stund och känn efter hur kroppen känns.',
      scriptEn: 'Well done. Now let go of the rhythm completely and allow your breathing to return to its own natural pace. Rest here for a moment and notice how your body feels.'
    }
  ];

  function getMechanicsAudioUrl(audioId, lang) {
    var code = lang === 'en' ? 'en' : 'sv';
    return 'assets/audio/breathing/' + audioId + '_' + code + '.mp3';
  }

  // Snabba / lugnande andningsövningar (både HRV-kopplade och icke-HRV-tekniker).
  var DOSAGE_PRESETS = [
    {
      id: 'standing_relief',
      category: 'acute',
      usesHrv: false,
      tone: 'sky',
      defaultMinutes: 5,
      durationOptions: [3, 5, 10],
      defaultPosture: 'seated',
      pace: paceFromBpm(6.0, '40:60'),
      altPace: paceFromBpm(6.0, '50:50'),
      titleSv: 'Lugn upprätt andning (6/min)',
      titleEn: 'Calm Upright Paced Breathing (6/min)',
      subtitleSv: 'Mjuk magandning 4 s in / 6 s ut för lugnare tempo i upprätt läge',
      subtitleEn: 'Light 4s in / 6s out abdominal breathing for calm upright pacing',
      evidenceSv: 'Inspirerad av forskning om lugn magandning i 6 andetag/min (t.ex. Stick et al., 2024). Endast allmän vägledning – ingen medicinsk behandling.',
      evidenceEn: 'Inspired by published research on calm 6 breaths/min abdominal breathing (e.g. Stick et al., 2024). General wellness guidance only — not medical treatment.',
      howSv: 'Mjuk, tyst magandning genom näsan i 6 andetag/min: 4 s in och 6 s avslappnad utandning. Andas in lagom mycket (~70 % av en vanlig inandning) utan att spänna bröst eller axlar.',
      howEn: 'Soft, quiet nasal abdominal breathing at 6 breaths/min: 4 s in and 6 s effortless exhale. Keep breaths light (~70% volume) without tensing chest or shoulders.',
      whySv: 'En lugn, förlängd utandning runt 6 andetag/min används ofta inom avslappning och långsam andningsträning för att skapa ett lugnare andningsmönster i upprätt läge.',
      whyEn: 'A calm, lengthened exhale around 6 breaths/min is commonly used in relaxation and paced-breathing practice to encourage a steadier rhythm while upright.',
      safetySv: 'Långsam andning kan ibland ge lätt yrsel eller svagt blodtrycksfall – sitt eller halvsitt om du lätt blir svimfärdig och avbryt vid obehag. Håll aldrig andan (ingen Valsalva).',
      safetyEn: 'Slow breathing can occasionally cause mild lightheadedness or a slight drop in blood pressure — sit or recline if prone to fainting and stop if you feel dizzy. Never hold your breath (no Valsalva).'
    },
    {
      id: 'air_hunger_reset',
      category: 'acute',
      usesHrv: false,
      tone: 'teal',
      defaultMinutes: 5,
      durationOptions: [3, 5, 10],
      defaultPosture: 'reclined',
      pace: paceFromPhases({ inhaleSec: 2, holdInSec: 0, exhaleSec: 2, holdOutSec: 1 }),
      titleSv: 'Lugn näsandning – 2-2-1 (12/min)',
      titleEn: 'Calm Nasal Reset – 2-2-1 (12/min)',
      subtitleSv: '2 s näsinandning · 2 s ut · 1 s paus – när långsam andning känns obekväm',
      subtitleEn: '2s nasal in · 2s out · 1s pause — when slower pacing feels uncomfortable',
      evidenceSv: 'Inspirerad av andningsträning med lätt 2-2-1-näsandning (t.ex. Reilly et al., 2020). Endast allmän vägledning.',
      evidenceEn: 'Inspired by gentle 2-2-1 nasal breathing retraining literature (e.g. Reilly et al., 2020). General wellness guidance only.',
      howSv: 'Små, ljudlösa andetag genom näsan i lugnt 12/min-tempo: 2 s in, 2 s ut och en kort 1 s naturlig paus efter utandningen. Ingen djupandning.',
      howEn: 'Tiny, silent nasal breaths at a gentle 12 breaths/min: 2 s in, 2 s out, and a brief 1 s natural pause after exhaling. No deep gulping breaths.',
      whySv: 'Snabb eller djup andning kan göra att 6/min känns tungt eller obekvämt. Den lätta 2-2-1-rytmen ger ett lugnt och naturligare tempo för mjuk näsandning.',
      whyEn: 'Fast or heavy breathing can make 6 bpm pacing feel uncomfortable. The light 2-2-1 rhythm offers a gentler, more natural pace for calm nasal breathing.',
      safetySv: 'Gör andetagen små och ljudlösa genom näsan. Passar bra när 5–6/min känns för långsamt. Avbryt om du blir yr.',
      safetyEn: 'Keep breaths tiny and silent through your nose. Helpful whenever 5–6 bpm feels too slow. Stop if you feel dizzy.'
    },
    {
      id: 'adrenaline_sigh',
      category: 'acute',
      usesHrv: false,
      tone: 'violet',
      defaultMinutes: 5,
      durationOptions: [2, 3, 5],
      defaultPosture: 'reclined',
      pace: paceFromPhases({ pattern: 'cyclic_sigh', inhaleSec: 3.0, inhale2Sec: 1.0, exhaleSec: 7.0, holdOutSec: 0.5 }),
      titleSv: 'Snabb nedvarvning (Cyklisk suck)',
      titleEn: 'Rapid Calm-Down (Cyclic Sighing)',
      subtitleSv: 'Dubbel mjuk näsinandning + lång, helt avslappnad utandning',
      subtitleEn: 'Gentle double nasal inhale + long, effortless exhale',
      evidenceSv: 'Inspirerad av forskning om cyklisk suck för avslappning (t.ex. Balban et al., 2023). Endast allmän avslappningsövning.',
      evidenceEn: 'Inspired by relaxation research on cyclic sighing (e.g. Balban et al., 2023). General relaxation exercise only.',
      howSv: 'Andas in mjukt genom näsan (3 s), fyll på med en liten extra inandning (1 s), och släpp sedan ut luften långsamt och helt avslappnat (7 s) följt av en kort paus.',
      howEn: 'Inhale gently through your nose (3 s), add a small second top-up inhale (1 s), then let the air out slowly and effortlessly (7 s) followed by a brief pause.',
      whySv: 'En mjuk dubbel inandning följt av en extra lång, avslappnad utandning används ofta som kort avslappningsövning vid stress eller uppvarvning.',
      whyEn: 'A gentle double inhale followed by an extended passive exhale is commonly used as a brief relaxation practice during stress or restlessness.',
      safetySv: 'Håll den dubbla inandningen MJUK och lagom stor (inte maximal) så undviker du yrsel och överandning.',
      safetyEn: 'Keep the double inhale GENTLE (not maximal) to avoid lightheadedness or over-breathing.'
    },
    {
      id: 'post_workout',
      category: 'recovery',
      usesHrv: true,
      usesPersonalRf: true,
      tone: 'emerald',
      defaultMinutes: 5,
      durationOptions: [3, 5, 10],
      defaultPosture: 'supine',
      pace: paceFromBpm(6.0, '40:60'),
      titleSv: 'Nedvarvning efter CHOP / träning',
      titleEn: 'Post-Workout / CHOP Cool-Down',
      subtitleSv: 'Liggande återhämtning i ditt personliga resonanstempo (eller 4/6 s)',
      subtitleEn: 'Supine recovery at your personal resonance pace (or 4s/6s)',
      evidenceSv: 'Inspirerad av lugn återhämtningsandning efter träning i befintliga träningsprogram. Endast allmän vägledning.',
      evidenceEn: 'Inspired by calm post-exercise recovery breathing used in general conditioning routines. General wellness guidance only.',
      howSv: 'Lugn näsandning i ditt sparade resonanstempo (annars 4 s in / 6 s ut) direkt efter avslutat pass, gärna liggande eller halvsittande.',
      howEn: 'Calm nasal breathing at your saved resonance pace (or 4 s in / 6 s out) right after finishing exercise, ideally lying down or semi-reclined.',
      whySv: 'En kort stund med lugn, liggande näsandning direkt efter passet hjälper dig att varva ner i lugn och ro efter träning.',
      whyEn: 'A few minutes of calm, supine nasal breathing right after a session helps you wind down comfortably after exercise.',
      safetySv: 'Lägg dig gärna ner eller halvsitt med benen lätt höjda efter konditions- eller styrkepass. Avbryt om du blir yr.',
      safetyEn: 'Lie flat or semi-recline (legs lightly elevated if helpful) right after cardio or strength. Stop if you feel dizzy.'
    },
    {
      id: 'beginner_ramp',
      category: 'training',
      usesHrv: true,
      tone: 'amber',
      defaultMinutes: 6,
      durationOptions: [6, 9],
      defaultPosture: 'supine',
      pace: paceFromBpm(8.0, '40:60'),
      rampStages: [
        { bpm: 10.0, frac: 0.33 },
        { bpm: 8.0,  frac: 0.33 },
        { bpm: 6.0,  frac: 0.34 }
      ],
      titleSv: 'Nybörjar-ramp (10 → 8 → 6/min)',
      titleEn: 'Beginner Progressive Ramp (10 → 8 → 6/min)',
      subtitleSv: 'Trappar mjukt ner tempot i 3 steg om 5–6/min känns för långsamt än',
      subtitleEn: 'Gradually steps down in 3 stages if 5–6 bpm feels too slow right now',
      evidenceSv: 'Gradvis nedtrappning av andningstempot för en bekvämare start med långsam andning.',
      evidenceEn: 'Gradual pace stepping for a more comfortable introduction to slow breathing.',
      howSv: 'Passet delas upp i tre lika långa steg: först 10 andetag/min, sedan 8/min och till sist 6/min med mjuk näsandning (40 % in / 60 % ut).',
      howEn: 'The session splits into three equal stages: 10 breaths/min, then 8/min, and finally 6/min with soft nasal breathing (40% inhale / 60% exhale).',
      whySv: 'Att hoppa rakt in i 5–6/min kan kännas ovant eller ansträngande. Genom att trappa ner tempot gradvis hinner kroppen vänja sig i lugn takt.',
      whyEn: 'Jumping straight into 5–6 bpm can feel unfamiliar or strained. Stepping down gradually gives your breathing rhythm time to settle comfortably.',
      safetySv: 'Om steg 3 (6/min) känns ansträngande kan du stanna kvar vid 8/min eller skapa ett eget tempo på 7–8/min. Avbryt vid yrsel.',
      safetyEn: 'If stage 3 (6 bpm) feels strained, stay at 8 bpm or set a custom pace around 7–8 bpm. Stop if you feel dizzy.'
    }
  ];

  // Bygger testplan för Resonansfrekvenstest (RFA): 'full' (~10-12 min) eller 'quick' (~5 min).
  function buildRfaPlan(opts) {
    opts = opts || {};
    var mode = opts.mode === 'quick' ? 'quick' : 'full';
    var ieStyle = IE_STYLES[opts.ieStyle] ? opts.ieStyle : '40:60';
    var rates;
    var warmupSec;
    var stepSec;
    var trimSec;
    var pauseSec = 15;

    if (mode === 'quick') {
      var anchor = clamp(Math.round((Number(opts.savedRfBpm) || 6.0) * 2) / 2, 5.0, 7.0);
      rates = [round2(anchor + 0.5), round2(anchor), round2(anchor - 0.5)];
      warmupSec = 45;
      stepSec = 90;
      trimSec = 20;
    } else {
      if (opts.centerBpm && isFinite(Number(opts.centerBpm))) {
        var c = clamp(Math.round(Number(opts.centerBpm) * 2) / 2, 5.5, 6.5);
        rates = [c + 1.0, c + 0.5, c, c - 0.5, c - 1.0];
      } else {
        rates = [7.0, 6.5, 6.0, 5.5, 5.0];
      }
      warmupSec = 60;
      stepSec = 105;
      trimSec = 25;
    }

    var steps = rates.map(function (r) {
      return {
        rateBpm: r,
        pace: paceFromBpm(r, ieStyle),
        durationSec: stepSec,
        trimSec: trimSec,
        pauseSec: pauseSec
      };
    });

    var estTotalSec = warmupSec + steps.length * stepSec + Math.max(0, steps.length - 1) * pauseSec;
    return {
      mode: mode,
      ieStyle: ieStyle,
      warmupSec: warmupSec,
      pauseSec: pauseSec,
      steps: steps,
      estTotalSec: estTotalSec,
      estMinutes: Math.round(estTotalSec / 60)
    };
  }

  // Bygger valfri finjusteringsomgång (+/- 0.25 bpm runt vinnaren).
  function buildRefineSteps(winnerBpm, ieStyle) {
    var w = Number(winnerBpm) || 6.0;
    var candidates = [];
    var hi = round2(w + 0.25);
    var lo = round2(w - 0.25);
    if (hi <= 7.5) candidates.push(hi);
    if (lo >= 4.25) candidates.push(lo);
    return candidates.map(function (r) {
      return {
        rateBpm: r,
        pace: paceFromBpm(r, ieStyle || '40:60'),
        durationSec: 90,
        trimSec: 20,
        pauseSec: 15
      };
    });
  }

  function defaultState() {
    var basePace = paceFromBpm(6.0, '40:60');
    return {
      version: 1,
      mechanicsDoneAt: null,
      lastGentlePauseSec: null,
      activePace: Object.assign({}, basePace, {
        source: 'default',
        label: '6.0 bpm (4s / 6s)',
        updatedAt: null
      }),
      rfResult: null,
      rfHistory: [],
      customPresets: [],
      prefs: Object.assign({}, DEFAULT_PREFS),
      rhythmLabResult: null,
      sessions: []
    };
  }

  function isPlainObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

  function stripOlderSparklines(data) {
    if (!isPlainObj(data)) return data;
    var nextHist = Array.isArray(data.rfHistory) ? data.rfHistory.map(function (entry, i) {
      if (i === 0 || !isPlainObj(entry) || !Array.isArray(entry.candidates)) return entry;
      var nextCands = entry.candidates.map(function (c) {
        if (!isPlainObj(c) || !Array.isArray(c.sparkline) || !c.sparkline.length) return c;
        var copy = Object.assign({}, c);
        delete copy.sparkline;
        return copy;
      });
      return Object.assign({}, entry, { candidates: nextCands });
    }) : data.rfHistory;
    var nextSessions = Array.isArray(data.sessions) ? data.sessions.map(function (sess, idx) {
      if (idx < 3 || !isPlainObj(sess)) return sess;
      if (!sess.hrCurve && !sess.baselineHrCurve) return sess;
      var sCopy = Object.assign({}, sess);
      delete sCopy.hrCurve;
      delete sCopy.baselineHrCurve;
      return sCopy;
    }) : data.sessions;
    return Object.assign({}, data, { rfHistory: nextHist, sessions: nextSessions });
  }

  function load(s) {
    var def = defaultState();
    try {
      var st = store(s);
      if (!st) return def;
      var raw = st.getItem(STORAGE_KEY);
      if (!raw) return def;
      var parsed = JSON.parse(raw);
      if (!isPlainObj(parsed)) return def;
      var ap = parsed.activePace;
      var validPace = isPlainObj(ap) && Number.isFinite(Number(ap.inhaleSec)) && Number(ap.inhaleSec) > 0 && Number.isFinite(Number(ap.exhaleSec)) && Number(ap.exhaleSec) > 0;
      return {
        version: 1,
        mechanicsDoneAt: typeof parsed.mechanicsDoneAt === 'string' ? parsed.mechanicsDoneAt : null,
        lastGentlePauseSec: typeof parsed.lastGentlePauseSec === 'number' && isFinite(parsed.lastGentlePauseSec) ? parsed.lastGentlePauseSec : null,
        activePace: validPace ? ap : def.activePace,
        rfResult: isPlainObj(parsed.rfResult) ? parsed.rfResult : null,
        rfHistory: Array.isArray(parsed.rfHistory) ? parsed.rfHistory.filter(isPlainObj).slice(0, MAX_RF_HISTORY) : [],
        rhythmLabResult: isPlainObj(parsed.rhythmLabResult) ? parsed.rhythmLabResult : null,
        customPresets: Array.isArray(parsed.customPresets) ? parsed.customPresets.filter(isPlainObj).slice(0, MAX_CUSTOM_PRESETS) : [],
        prefs: Object.assign({}, DEFAULT_PREFS, isPlainObj(parsed.prefs) ? parsed.prefs : {}),
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions.filter(isPlainObj).slice(0, MAX_SESSIONS) : []
      };
    } catch (e) {
      return def;
    }
  }

  function tryWrite(st, payload) {
    st.setItem(STORAGE_KEY, JSON.stringify(payload));
    if (root && root.POTSBackup && typeof root.POTSBackup.syncToNative === 'function') {
      root.POTSBackup.syncToNative(st);
    }
    return true;
  }

  function save(s, data) {
    var st = store(s);
    if (!st) return false;
    try {
      return tryWrite(st, data);
    } catch (e) {
      var trimmed = stripOlderSparklines(data);
      try {
        return tryWrite(st, trimmed);
      } catch (e2) {}
      var sessions = Array.isArray(trimmed && trimmed.sessions) ? trimmed.sessions : [];
      var rfHistory = Array.isArray(trimmed && trimmed.rfHistory) ? trimmed.rfHistory : [];
      var nextSessLen = sessions.length;
      var nextRfLen = rfHistory.length;
      for (var attempt = 0; attempt < 6; attempt++) {
        var changed = false;
        if (nextSessLen > 10) { nextSessLen = Math.max(10, Math.floor(nextSessLen / 2)); changed = true; }
        if (nextRfLen > 3) { nextRfLen = Math.max(3, Math.floor(nextRfLen / 2)); changed = true; }
        if (!changed) break;
        trimmed = Object.assign({}, trimmed, {
          sessions: sessions.slice(0, nextSessLen),
          rfHistory: rfHistory.slice(0, nextRfLen)
        });
        try {
          return tryWrite(st, trimmed);
        } catch (e3) {}
      }
      return false;
    }
  }

  function updatePrefs(s, partial) {
    var state = load(s);
    state.prefs = Object.assign({}, state.prefs, partial || {});
    save(s, state);
    return state;
  }

  function markMechanicsDone(s, gentlePauseSec, nowIso) {
    var state = load(s);
    state.mechanicsDoneAt = nowIso || new Date().toISOString();
    if (typeof gentlePauseSec === 'number' && isFinite(gentlePauseSec) && gentlePauseSec > 0) {
      state.lastGentlePauseSec = round1(gentlePauseSec);
    }
    save(s, state);
    return state;
  }

  function setActivePace(s, paceObj, meta, nowIso) {
    var state = load(s);
    var p = paceObj && paceObj.inhaleSec ? paceObj : paceFromBpm(6.0, state.prefs.ieStyle);
    meta = meta || {};
    state.activePace = Object.assign({}, p, {
      source: meta.source || 'custom',
      label: meta.label || (p.bpm + ' bpm'),
      updatedAt: nowIso || new Date().toISOString()
    });
    save(s, state);
    return state;
  }

  function recordRfaResult(s, result, applyAsActive, nowIso) {
    var state = load(s);
    var ts = nowIso || new Date().toISOString();
    var entry = {
      id: 'rfa_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      testedAt: ts,
      mode: result.mode || 'full',
      bpm: result.bpm,
      ieStyle: result.ieStyle || state.prefs.ieStyle || '40:60',
      posture: result.posture || state.prefs.defaultPosture || 'supine',
      sensorTier: result.sensorTier || 'none',
      sensorName: result.sensorName || null,
      confidence: result.confidence || 'medium',
      watchOverSmoothed: !!result.watchOverSmoothed,
      baselineHr: result.baselineHr != null ? result.baselineHr : null,
      medicationNote: result.medicationNote ? String(result.medicationNote).slice(0, 80) : '',
      chosenRole: result.chosenRole || 'winner',
      candidates: Array.isArray(result.candidates) ? result.candidates.map(function (c) {
        return {
          rateBpm: c.rateBpm,
          score: c.score,
          rsaAmp: c.rsaAmp,
          coherence: c.coherence,
          plv: c.plv,
          meanHr: c.meanHr,
          comfort: c.comfort,
          disqualified: !!c.disqualified,
          sparkline: Array.isArray(c.sparkline) ? c.sparkline.slice(0, 44) : []
        };
      }) : []
    };

    state.rfResult = entry;
    state.rfHistory = [entry].concat(state.rfHistory || []).slice(0, MAX_RF_HISTORY);
    if (applyAsActive !== false && entry.bpm) {
      var p = paceFromBpm(entry.bpm, entry.ieStyle);
      state.activePace = Object.assign({}, p, {
        source: 'rf',
        label: entry.bpm + ' bpm',
        updatedAt: ts
      });
    }
    save(s, state);
    return state;
  }

  function saveCustomPreset(s, name, paceObj) {
    var state = load(s);
    var cleanName = String(name || '').trim().slice(0, 32) || (paceObj.bpm + ' bpm');
    var preset = Object.assign({}, paceFromPhases(paceObj), {
      id: 'cp_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      name: cleanName
    });
    state.customPresets = [preset].concat(state.customPresets || []).slice(0, MAX_CUSTOM_PRESETS);
    save(s, state);
    return state;
  }

  function deleteCustomPreset(s, id) {
    var state = load(s);
    state.customPresets = (state.customPresets || []).filter(function (p) { return p.id !== id; });
    save(s, state);
    return state;
  }

  function sanitizeQuality(q) {
    if (!isPlainObj(q)) return null;
    var rating = (q.rating === 'good' || q.rating === 'fair' || q.rating === 'poor') ? q.rating : 'fair';
    return {
      rating: rating,
      artifactCount: typeof q.artifactCount === 'number' && isFinite(q.artifactCount) ? Math.round(q.artifactCount) : 0,
      artifactPct: typeof q.artifactPct === 'number' && isFinite(q.artifactPct) ? round1(q.artifactPct) : 0,
      beatCount: typeof q.beatCount === 'number' && isFinite(q.beatCount) ? Math.round(q.beatCount) : 0,
      contactLostPct: typeof q.contactLostPct === 'number' && isFinite(q.contactLostPct) ? round1(q.contactLostPct) : 0,
      missedCount: typeof q.missedCount === 'number' && isFinite(q.missedCount) ? Math.round(q.missedCount) : 0,
      extraCount: typeof q.extraCount === 'number' && isFinite(q.extraCount) ? Math.round(q.extraCount) : 0,
      ectopicCount: typeof q.ectopicCount === 'number' && isFinite(q.ectopicCount) ? Math.round(q.ectopicCount) : 0,
      duplicateRrSuspected: !!q.duplicateRrSuspected,
      dropoutSuspected: !!q.dropoutSuspected
    };
  }

  function sanitizeCurve(arr, maxLen) {
    if (!Array.isArray(arr) || arr.length < 2) return null;
    var clean = [];
    for (var i = 0; i < arr.length && clean.length < maxLen; i++) {
      var v = arr[i];
      if (typeof v === 'number' && isFinite(v)) clean.push(round1(v));
    }
    return clean.length >= 2 ? clean : null;
  }

  function logSession(s, entry, nowIso) {
    var state = load(s);
    var rmssdMs = entry.rmssdMs != null ? round1(entry.rmssdMs) : null;
    var baseRmssdMs = entry.baselineRmssdMs != null ? round1(entry.baselineRmssdMs) : null;
    var item = {
      id: 'bs_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      date: nowIso || new Date().toISOString(),
      mode: entry.mode || 'daily',
      presetId: entry.presetId || null,
      usesHrv: entry.usesHrv !== false,
      bpm: entry.bpm || null,
      inhaleSec: entry.inhaleSec != null && isFinite(entry.inhaleSec) ? round1(entry.inhaleSec) : null,
      exhaleSec: entry.exhaleSec != null && isFinite(entry.exhaleSec) ? round1(entry.exhaleSec) : null,
      durationSec: Math.round(entry.durationSec || 0),
      posture: entry.posture || state.prefs.defaultPosture || 'supine',
      sensorTier: entry.sensorTier || 'none',
      meanHr: entry.meanHr != null ? Math.round(entry.meanHr) : null,
      minHr: entry.minHr != null && isFinite(entry.minHr) ? Math.round(entry.minHr) : null,
      maxHr: entry.maxHr != null && isFinite(entry.maxHr) ? Math.round(entry.maxHr) : null,
      hrDelta: entry.hrDelta != null ? round1(entry.hrDelta) : null,
      hrDeltaSource: (entry.hrDeltaSource === 'baseline' || entry.hrDeltaSource === 'session') ? entry.hrDeltaSource : null,
      avgCoherencePct: entry.avgCoherencePct != null ? Math.round(entry.avgCoherencePct) : null,
      rsaAmp: entry.rsaAmp != null ? round1(entry.rsaAmp) : null,
      plv: entry.plv != null && isFinite(entry.plv) ? round3(entry.plv) : null,
      peakFreqBpm: entry.peakFreqBpm != null && isFinite(entry.peakFreqBpm) ? round2(entry.peakFreqBpm) : null,
      adherenceOk: typeof entry.adherenceOk === 'boolean' ? entry.adherenceOk : null,
      sdnnMs: entry.sdnnMs != null ? round1(entry.sdnnMs) : null,
      rmssdMs: rmssdMs,
      lnRmssd: entry.lnRmssd != null && isFinite(entry.lnRmssd) ? round2(entry.lnRmssd) : (rmssdMs > 0 ? round2(Math.log(rmssdMs)) : null),
      hrvScore: entry.hrvScore != null && isFinite(entry.hrvScore) ? Math.round(entry.hrvScore) : hrvScoreFromRmssd(rmssdMs),
      peakRmssdMs: entry.peakRmssdMs != null && isFinite(entry.peakRmssdMs) ? round1(entry.peakRmssdMs) : null,
      peakHrvScore: entry.peakHrvScore != null && isFinite(entry.peakHrvScore) ? Math.round(entry.peakHrvScore) : null,
      pnn50Pct: entry.pnn50Pct != null && isFinite(entry.pnn50Pct) ? round1(entry.pnn50Pct) : null,
      meanRrMs: entry.meanRrMs != null && isFinite(entry.meanRrMs) ? round1(entry.meanRrMs) : null,
      lfPowerMs2: entry.lfPowerMs2 != null && isFinite(entry.lfPowerMs2) ? round1(entry.lfPowerMs2) : null,
      hfPowerMs2: entry.hfPowerMs2 != null && isFinite(entry.hfPowerMs2) ? round1(entry.hfPowerMs2) : null,
      totalPowerMs2: entry.totalPowerMs2 != null && isFinite(entry.totalPowerMs2) ? round1(entry.totalPowerMs2) : null,
      lfHfRatio: entry.lfHfRatio != null && isFinite(entry.lfHfRatio) ? round2(entry.lfHfRatio) : null,
      baselineHr: entry.baselineHr != null ? Math.round(entry.baselineHr) : null,
      baselineMinHr: entry.baselineMinHr != null && isFinite(entry.baselineMinHr) ? Math.round(entry.baselineMinHr) : null,
      baselineMaxHr: entry.baselineMaxHr != null && isFinite(entry.baselineMaxHr) ? Math.round(entry.baselineMaxHr) : null,
      baselineRmssdMs: baseRmssdMs,
      baselineSdnnMs: entry.baselineSdnnMs != null ? round1(entry.baselineSdnnMs) : null,
      baselineLnRmssd: entry.baselineLnRmssd != null && isFinite(entry.baselineLnRmssd) ? round2(entry.baselineLnRmssd) : (baseRmssdMs > 0 ? round2(Math.log(baseRmssdMs)) : null),
      baselineHrvScore: entry.baselineHrvScore != null && isFinite(entry.baselineHrvScore) ? Math.round(entry.baselineHrvScore) : hrvScoreFromRmssd(baseRmssdMs),
      signalQuality: sanitizeQuality(entry.signalQuality),
      hrCurve: sanitizeCurve(entry.hrCurve, 72),
      baselineHrCurve: sanitizeCurve(entry.baselineHrCurve, 32)
    };
    var nextSessions = [item].concat(state.sessions || []).slice(0, MAX_SESSIONS).map(function (sess, idx) {
      if (idx < 30 || !isPlainObj(sess)) return sess;
      if (!sess.hrCurve && !sess.baselineHrCurve) return sess;
      var copy = Object.assign({}, sess);
      delete copy.hrCurve;
      delete copy.baselineHrCurve;
      return copy;
    });
    state.sessions = nextSessions;
    save(s, state);
    return state;
  }

  // Bygger ett ~4,5 min I:E-rytmtest vid användarens fasta resonansfrekvens (t.ex. 5.5 /min).
  function buildRhythmLabPlan(opts) {
    opts = opts || {};
    var bpm = clamp(Number(opts.bpm) || 6.0, 4.0, 9.0);
    var styleKeys = Array.isArray(opts.styles) && opts.styles.length
      ? opts.styles.filter(function (k) { return !!IE_STYLES[k]; })
      : ['40:60', '45:55', '40:50:10'];
    var stepSec = opts.stepSec || 85; // 25 s stabilisering + 60 s mätning
    var trimSec = opts.trimSec != null ? opts.trimSec : 25;
    var pauseSec = opts.pauseSec != null ? opts.pauseSec : 12;

    var steps = styleKeys.map(function (k) {
      var st = IE_STYLES[k];
      return {
        ieStyle: k,
        rateBpm: round2(bpm),
        labelSv: st.sv,
        labelEn: st.en,
        pace: paceFromBpm(bpm, k),
        durationSec: stepSec,
        trimSec: trimSec,
        pauseSec: pauseSec
      };
    });

    var estTotalSec = steps.length * stepSec + Math.max(0, steps.length - 1) * pauseSec;
    return {
      bpm: round2(bpm),
      steps: steps,
      estTotalSec: estTotalSec,
      estMinutes: Math.max(1, Math.round(estTotalSec / 60))
    };
  }

  function recordRhythmLabResult(s, result, applyAsActive, nowIso) {
    var state = load(s);
    var ts = nowIso || new Date().toISOString();
    var style = IE_STYLES[result.winningStyle] ? result.winningStyle : '40:60';
    var bpm = round2(Number(result.bpm) || (state.activePace && state.activePace.bpm) || 6.0);
    var entry = {
      id: 'rlab_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      testedAt: ts,
      bpm: bpm,
      winningStyle: style,
      posture: result.posture || state.prefs.defaultPosture || 'supine',
      sensorTier: result.sensorTier || 'none',
      confidence: result.confidence || 'medium',
      candidates: Array.isArray(result.candidates) ? result.candidates.map(function (c) {
        return {
          ieStyle: c.ieStyle,
          score: c.score,
          rsaAmp: c.rsaAmp,
          coherence: c.coherence,
          plv: c.plv,
          meanHr: c.meanHr,
          comfort: c.comfort,
          disqualified: !!c.disqualified,
          sparkline: Array.isArray(c.sparkline) ? c.sparkline.slice(0, 44) : []
        };
      }) : []
    };
    state.rhythmLabResult = entry;
    if (applyAsActive !== false) {
      state.prefs = Object.assign({}, state.prefs, { ieStyle: style });
      var p = paceFromBpm(bpm, style);
      state.activePace = Object.assign({}, p, {
        source: 'rf',
        label: bpm + ' bpm (' + style + ')',
        updatedAt: ts
      });
    }
    save(s, state);
    return state;
  }

  // Sammanfattar HRV- (RMSSD, SDNN), koherens-, RSA- och träningsutveckling över tid samt jämförelse per kroppsposition.
  function summarizeProgress(state, nowMs, opts) {
    state = state || defaultState();
    opts = opts || {};
    var allSessions = Array.isArray(state.sessions) ? state.sessions : [];
    var postureFilter = opts.posture && opts.posture !== 'all' ? opts.posture : null;
    var sessions = postureFilter
      ? allSessions.filter(function (s) { return s && (s.posture || 'supine') === postureFilter; })
      : allSessions;
    var history = Array.isArray(state.rfHistory) ? state.rfHistory : [];
    var now = nowMs != null ? nowMs : Date.now();
    var cutoff7d = now - 7 * 24 * 60 * 60 * 1000;

    var sessions7d = 0;
    var sec7d = 0;
    var cohVals = [];
    var rsaVals = [];
    var hrDeltaVals = [];
    var rmssdVals = [];
    var sdnnVals = [];
    var hrvScoreVals = [];
    var meanHrVals = [];
    var baseHrvVals = [];
    var baseRmssdVals = [];
    var baseSdnnVals = [];
    var baseHrVals = [];

    for (var i = 0; i < sessions.length; i++) {
      var s = sessions[i];
      if (!s) continue;
      var t = Date.parse(s.date);
      if (isFinite(t) && t >= cutoff7d) {
        sessions7d++;
        sec7d += (s.durationSec || 0);
      }
      var isHrvSession = s.usesHrv !== false;
      if (isHrvSession && typeof s.avgCoherencePct === 'number' && isFinite(s.avgCoherencePct)) cohVals.push(s.avgCoherencePct);
      if (isHrvSession && typeof s.rsaAmp === 'number' && isFinite(s.rsaAmp)) rsaVals.push(s.rsaAmp);
      if (typeof s.hrDelta === 'number' && isFinite(s.hrDelta)) hrDeltaVals.push(s.hrDelta);
      if (typeof s.rmssdMs === 'number' && isFinite(s.rmssdMs)) rmssdVals.push(s.rmssdMs);
      if (typeof s.sdnnMs === 'number' && isFinite(s.sdnnMs)) sdnnVals.push(s.sdnnMs);
      var sScore = (typeof s.hrvScore === 'number' && isFinite(s.hrvScore)) ? s.hrvScore : hrvScoreFromRmssd(s.rmssdMs);
      if (sScore != null) hrvScoreVals.push(sScore);
      if (typeof s.meanHr === 'number' && isFinite(s.meanHr)) meanHrVals.push(s.meanHr);

      if (typeof s.baselineRmssdMs === 'number' && isFinite(s.baselineRmssdMs)) baseRmssdVals.push(s.baselineRmssdMs);
      if (typeof s.baselineSdnnMs === 'number' && isFinite(s.baselineSdnnMs)) baseSdnnVals.push(s.baselineSdnnMs);
      var bScore = (typeof s.baselineHrvScore === 'number' && isFinite(s.baselineHrvScore)) ? s.baselineHrvScore : hrvScoreFromRmssd(s.baselineRmssdMs);
      if (bScore != null) baseHrvVals.push(bScore);
      if (typeof s.baselineHr === 'number' && isFinite(s.baselineHr)) baseHrVals.push(s.baselineHr);
    }

    // Kronologiska serier (äldst -> nyast, max 24 mätpunkter) för trendgraf
    var chrono = sessions.slice(0, 30).reverse();
    var coherenceSeries = [];
    var rsaSeries = [];
    var rmssdSeries = [];
    var sdnnSeries = [];
    var hrvScoreSeries = [];
    var meanHrSeries = [];
    var baselineHrvScoreSeries = [];
    var baselineRmssdSeries = [];
    var baselineSdnnSeries = [];
    var baselineHrSeries = [];
    for (var j = 0; j < chrono.length; j++) {
      var item = chrono[j];
      var pos = item.posture || 'supine';
      var hrvOk = item.usesHrv !== false;
      if (hrvOk && typeof item.avgCoherencePct === 'number' && isFinite(item.avgCoherencePct)) {
        coherenceSeries.push({ date: item.date, value: item.avgCoherencePct, bpm: item.bpm, posture: pos });
      }
      if (hrvOk && typeof item.rsaAmp === 'number' && isFinite(item.rsaAmp)) {
        rsaSeries.push({ date: item.date, value: item.rsaAmp, bpm: item.bpm, posture: pos });
      }
      if (typeof item.rmssdMs === 'number' && isFinite(item.rmssdMs)) {
        rmssdSeries.push({ date: item.date, value: item.rmssdMs, bpm: item.bpm, posture: pos });
      }
      if (typeof item.sdnnMs === 'number' && isFinite(item.sdnnMs)) {
        sdnnSeries.push({ date: item.date, value: item.sdnnMs, bpm: item.bpm, posture: pos });
      }
      var iScore = (typeof item.hrvScore === 'number' && isFinite(item.hrvScore)) ? item.hrvScore : hrvScoreFromRmssd(item.rmssdMs);
      if (iScore != null) {
        hrvScoreSeries.push({ date: item.date, value: iScore, bpm: item.bpm, posture: pos });
      }
      if (typeof item.meanHr === 'number' && isFinite(item.meanHr)) {
        meanHrSeries.push({ date: item.date, value: item.meanHr, bpm: item.bpm, posture: pos });
      }
      if (typeof item.baselineRmssdMs === 'number' && isFinite(item.baselineRmssdMs)) {
        baselineRmssdSeries.push({ date: item.date, value: item.baselineRmssdMs, bpm: item.bpm, posture: pos });
      }
      if (typeof item.baselineSdnnMs === 'number' && isFinite(item.baselineSdnnMs)) {
        baselineSdnnSeries.push({ date: item.date, value: item.baselineSdnnMs, bpm: item.bpm, posture: pos });
      }
      var biScore = (typeof item.baselineHrvScore === 'number' && isFinite(item.baselineHrvScore)) ? item.baselineHrvScore : hrvScoreFromRmssd(item.baselineRmssdMs);
      if (biScore != null) {
        baselineHrvScoreSeries.push({ date: item.date, value: biScore, bpm: item.bpm, posture: pos });
      }
      if (typeof item.baselineHr === 'number' && isFinite(item.baselineHr)) {
        baselineHrSeries.push({ date: item.date, value: item.baselineHr, bpm: item.bpm, posture: pos });
      }
    }

    // Senaste testade resonans per position (supine / reclined / seated / standing)
    var rfByPosture = {};
    for (var k = 0; k < history.length; k++) {
      var h = history[k];
      if (h && h.posture && !rfByPosture[h.posture]) {
        rfByPosture[h.posture] = {
          bpm: h.bpm,
          ieStyle: h.ieStyle || '40:60',
          testedAt: h.testedAt,
          sensorTier: h.sensorTier,
          baselineHr: h.baselineHr
        };
      }
    }

    var avg = function (arr) {
      if (!arr.length) return null;
      var sum = 0;
      for (var m = 0; m < arr.length; m++) sum += arr[m];
      return Math.round((sum / arr.length) * 10) / 10;
    };

    var trendDelta = function (series) {
      if (!series || series.length < 2) return null;
      var vals = series.map(function (p) { return p.value; });
      if (vals.length < 4) {
        return Math.round((vals[vals.length - 1] - vals[0]) * 10) / 10;
      }
      var split = Math.floor(vals.length / 2);
      var prevAvg = avg(vals.slice(0, split));
      var recentAvg = avg(vals.slice(split));
      if (prevAvg == null || recentAvg == null) return null;
      return Math.round((recentAvg - prevAvg) * 10) / 10;
    };

    // Per-position sammanställning (alltid från samtliga pass så man kan jämföra kroppslägen)
    var byPosture = {};
    var postureKeys = ['supine', 'reclined', 'seated', 'standing'];
    for (var pIdx = 0; pIdx < postureKeys.length; pIdx++) {
      var pk = postureKeys[pIdx];
      var pSess = allSessions.filter(function (s) { return s && (s.posture || 'supine') === pk; });
      var pRmssd = [], pSdnn = [], pScore = [], pCoh = [], pRsa = [], pHr = [];
      for (var si = 0; si < pSess.length; si++) {
        var ps = pSess[si];
        if (typeof ps.rmssdMs === 'number' && isFinite(ps.rmssdMs)) pRmssd.push(ps.rmssdMs);
        if (typeof ps.sdnnMs === 'number' && isFinite(ps.sdnnMs)) pSdnn.push(ps.sdnnMs);
        var pSc = (typeof ps.hrvScore === 'number' && isFinite(ps.hrvScore)) ? ps.hrvScore : hrvScoreFromRmssd(ps.rmssdMs);
        if (pSc != null) pScore.push(pSc);
        if (ps.usesHrv !== false && typeof ps.avgCoherencePct === 'number' && isFinite(ps.avgCoherencePct)) pCoh.push(ps.avgCoherencePct);
        if (ps.usesHrv !== false && typeof ps.rsaAmp === 'number' && isFinite(ps.rsaAmp)) pRsa.push(ps.rsaAmp);
        if (typeof ps.meanHr === 'number' && isFinite(ps.meanHr)) pHr.push(ps.meanHr);
      }
      byPosture[pk] = {
        sessions: pSess.length,
        avgHrvScore: pScore.length ? Math.round(avg(pScore)) : null,
        avgRmssdMs: pRmssd.length ? Math.round(avg(pRmssd)) : null,
        avgSdnnMs: pSdnn.length ? Math.round(avg(pSdnn)) : null,
        avgCoherencePct: pCoh.length ? Math.round(avg(pCoh)) : null,
        avgRsaAmp: avg(pRsa),
        avgMeanHr: pHr.length ? Math.round(avg(pHr)) : null,
        rf: rfByPosture[pk] || null
      };
    }

    var cohOut = coherenceSeries.slice(-24);
    var rsaOut = rsaSeries.slice(-24);
    var rmssdOut = rmssdSeries.slice(-24);
    var sdnnOut = sdnnSeries.slice(-24);
    var hrvScoreOut = hrvScoreSeries.slice(-24);
    var meanHrOut = meanHrSeries.slice(-24);
    var baseHrvOut = baselineHrvScoreSeries.slice(-24);
    var baseRmssdOut = baselineRmssdSeries.slice(-24);
    var baseSdnnOut = baselineSdnnSeries.slice(-24);
    var baseHrOut = baselineHrSeries.slice(-24);

    // Rullande basläge / andningssvar över ALLA pass (ej bara diagrampunkterna); dålig signal exkluderas.
    var baseEntries = [];
    var respEntries = [];
    var liftEntries = [];
    var excludedPoor = 0;
    var postureSet = {};
    for (var q = 0; q < sessions.length; q++) {
      var rs = sessions[q];
      if (!rs) continue;
      var rt = Date.parse(rs.date);
      if (!isFinite(rt)) continue;
      if (rs.signalQuality && rs.signalQuality.rating === 'poor') { excludedPoor++; continue; }
      postureSet[rs.posture || 'supine'] = true;
      var bR = isNum(rs.baselineRmssdMs) && rs.baselineRmssdMs > 0 ? rs.baselineRmssdMs : null;
      var sR = isNum(rs.rmssdMs) && rs.rmssdMs > 0 ? rs.rmssdMs : null;
      if (bR != null) {
        baseEntries.push({ t: rt, ln: isNum(rs.baselineLnRmssd) ? rs.baselineLnRmssd : Math.log(bR), score: hrvScoreFromLn(Math.log(bR)), rmssd: bR });
      }
      if (sR != null && rs.usesHrv !== false) {
        respEntries.push({ t: rt, ln: isNum(rs.lnRmssd) ? rs.lnRmssd : Math.log(sR), score: hrvScoreFromLn(Math.log(sR)), rmssd: sR });
        if (bR != null) {
          liftEntries.push({
            t: rt, date: rs.date, posture: rs.posture || 'supine', bpm: rs.bpm,
            score: hrvScoreFromLn(Math.log(sR)) - hrvScoreFromLn(Math.log(bR)),
            rmssd: sR - bR,
            pct: (sR / bR - 1) * 100
          });
        }
      }
    }
    var postureMixed = !postureFilter && Object.keys(postureSet).length >= 2;
    var rollingBaseline = buildRollingLnStats(baseEntries, now, { minZoneDays: 4 });
    rollingBaseline.excludedPoorCount = excludedPoor;
    rollingBaseline.postureMixed = postureMixed;
    var rollingResponse = buildRollingLnStats(respEntries, now, { minZoneDays: 4 });
    rollingResponse.excludedPoorCount = excludedPoor;
    rollingResponse.postureMixed = postureMixed;
    var DAYMS = 24 * 60 * 60 * 1000;
    var liftChrono = liftEntries.slice().sort(function (a, b) { return a.t - b.t; });
    var lift7 = liftChrono.filter(function (x) { return x.t >= now - 7 * DAYMS && x.t <= now; });
    var lift60 = liftChrono.filter(function (x) { return x.t >= now - 60 * DAYMS && x.t <= now; });
    var liftDays = function (arr) {
      var seen = {};
      arr.forEach(function (x) { seen[dayKeyFor(x.t)] = true; });
      return Object.keys(seen).length;
    };
    var pick = function (arr, key) { return arr.map(function (x) { return x[key]; }); };
    var liftLatest = liftChrono.length ? liftChrono[liftChrono.length - 1] : null;
    var liftPrev = lift60.slice(0, lift60.length - lift7.length);
    var liftStat = function (arr, key) {
      var m = meanOf(pick(arr, key));
      return m == null ? null : round1(m);
    };
    rollingResponse.lift = {
      pairedSessions: liftChrono.length,
      latestScore: liftLatest ? round1(liftLatest.score) : null,
      latestRmssdMs: liftLatest ? round1(liftLatest.rmssd) : null,
      latestPct: liftLatest ? round1(liftLatest.pct) : null,
      avg7dScore: liftStat(lift7, 'score'),
      avg7dRmssdMs: liftStat(lift7, 'rmssd'),
      avg60dScore: liftStat(lift60, 'score'),
      avg60dRmssdMs: liftStat(lift60, 'rmssd'),
      trendDeltaScore: lift7.length && liftPrev.length ? round1(meanOf(pick(lift7, 'score')) - meanOf(pick(liftPrev, 'score'))) : null,
      trendDeltaRmssdMs: lift7.length && liftPrev.length ? round1(meanOf(pick(lift7, 'rmssd')) - meanOf(pick(liftPrev, 'rmssd'))) : null,
      days7d: liftDays(lift7),
      days60d: liftDays(lift60)
    };
    var liftScoreOut = attachRolling7d(liftChrono.slice(-24).map(function (x) {
      return { date: x.date, value: round1(x.score), bpm: x.bpm, posture: x.posture };
    }), liftEntries, 'score');
    var liftRmssdOut = attachRolling7d(liftChrono.slice(-24).map(function (x) {
      return { date: x.date, value: round1(x.rmssd), bpm: x.bpm, posture: x.posture };
    }), liftEntries, 'rmssd');
    hrvScoreOut = attachRolling7d(hrvScoreOut, respEntries, 'score');
    rmssdOut = attachRolling7d(rmssdOut, respEntries, 'rmssd');
    baseHrvOut = attachRolling7d(baseHrvOut, baseEntries, 'score');
    baseRmssdOut = attachRolling7d(baseRmssdOut, baseEntries, 'rmssd');

    return {
      totalSessions: sessions.length,
      allSessionsCount: allSessions.length,
      postureFilter: postureFilter || 'all',
      sessionsLast7d: sessions7d,
      minutesLast7d: Math.round(sec7d / 60),
      avgCoherencePct: cohVals.length ? Math.round(avg(cohVals)) : null,
      latestCoherencePct: cohOut.length ? Math.round(cohOut[cohOut.length - 1].value) : null,
      coherenceTrendDelta: trendDelta(cohOut),
      bestRsaAmp: rsaVals.length ? Math.max.apply(null, rsaVals) : null,
      avgRsaAmp: avg(rsaVals),
      latestRsaAmp: rsaOut.length ? rsaOut[rsaOut.length - 1].value : null,
      rsaTrendDelta: trendDelta(rsaOut),
      avgHrDelta: avg(hrDeltaVals),
      avgHrvScore: hrvScoreVals.length ? Math.round(avg(hrvScoreVals)) : null,
      latestHrvScore: hrvScoreOut.length ? Math.round(hrvScoreOut[hrvScoreOut.length - 1].value) : null,
      bestHrvScore: hrvScoreVals.length ? Math.round(Math.max.apply(null, hrvScoreVals)) : null,
      hrvScoreTrendDelta: trendDelta(hrvScoreOut),
      avgRmssdMs: rmssdVals.length ? Math.round(avg(rmssdVals)) : null,
      latestRmssdMs: rmssdOut.length ? Math.round(rmssdOut[rmssdOut.length - 1].value) : null,
      bestRmssdMs: rmssdVals.length ? Math.round(Math.max.apply(null, rmssdVals)) : null,
      rmssdTrendDelta: trendDelta(rmssdOut),
      avgSdnnMs: sdnnVals.length ? Math.round(avg(sdnnVals)) : null,
      latestSdnnMs: sdnnOut.length ? Math.round(sdnnOut[sdnnOut.length - 1].value) : null,
      bestSdnnMs: sdnnVals.length ? Math.round(Math.max.apply(null, sdnnVals)) : null,
      sdnnTrendDelta: trendDelta(sdnnOut),
      avgMeanHr: meanHrVals.length ? Math.round(avg(meanHrVals)) : null,
      avgBaselineHrvScore: baseHrvVals.length ? Math.round(avg(baseHrvVals)) : null,
      latestBaselineHrvScore: baseHrvOut.length ? Math.round(baseHrvOut[baseHrvOut.length - 1].value) : null,
      bestBaselineHrvScore: baseHrvVals.length ? Math.round(Math.max.apply(null, baseHrvVals)) : null,
      baselineHrvScoreTrendDelta: trendDelta(baseHrvOut),
      avgBaselineRmssdMs: baseRmssdVals.length ? Math.round(avg(baseRmssdVals)) : null,
      latestBaselineRmssdMs: baseRmssdOut.length ? Math.round(baseRmssdOut[baseRmssdOut.length - 1].value) : null,
      bestBaselineRmssdMs: baseRmssdVals.length ? Math.round(Math.max.apply(null, baseRmssdVals)) : null,
      baselineRmssdTrendDelta: trendDelta(baseRmssdOut),
      avgBaselineSdnnMs: baseSdnnVals.length ? Math.round(avg(baseSdnnVals)) : null,
      latestBaselineSdnnMs: baseSdnnOut.length ? Math.round(baseSdnnOut[baseSdnnOut.length - 1].value) : null,
      bestBaselineSdnnMs: baseSdnnVals.length ? Math.round(Math.max.apply(null, baseSdnnVals)) : null,
      baselineSdnnTrendDelta: trendDelta(baseSdnnOut),
      avgBaselineHr: baseHrVals.length ? Math.round(avg(baseHrVals)) : null,
      latestBaselineHr: baseHrOut.length ? Math.round(baseHrOut[baseHrOut.length - 1].value) : null,
      baselineHrTrendDelta: trendDelta(baseHrOut),
      coherenceSeries: cohOut,
      rsaSeries: rsaOut,
      rmssdSeries: rmssdOut,
      sdnnSeries: sdnnOut,
      hrvScoreSeries: hrvScoreOut,
      meanHrSeries: meanHrOut,
      baselineHrvScoreSeries: baseHrvOut,
      baselineRmssdSeries: baseRmssdOut,
      baselineSdnnSeries: baseSdnnOut,
      baselineHrSeries: baseHrOut,
      rfByPosture: rfByPosture,
      rollingBaseline: rollingBaseline,
      rollingResponse: rollingResponse,
      liftHrvScoreSeries: liftScoreOut,
      liftRmssdSeries: liftRmssdOut,
      byPosture: byPosture
    };
  }

  // Returnerar rekommenderat pass-tempo för ett doseringspreset (respekterar sparat RF för nedvarvning).
  function resolvePresetPace(preset, state) {
    if (!preset) return paceFromBpm(6.0, '40:60');
    if (preset.usesPersonalRf && state && state.rfResult && state.rfResult.bpm) {
      return paceFromBpm(state.rfResult.bpm, (state.prefs && state.prefs.ieStyle) || '40:60');
    }
    return preset.pace;
  }

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    DEFAULT_PREFS: DEFAULT_PREFS,
    IE_STYLES: IE_STYLES,
    MECHANICS_STEPS: MECHANICS_STEPS,
    getMechanicsAudioUrl: getMechanicsAudioUrl,
    DOSAGE_PRESETS: DOSAGE_PRESETS,
    paceFromBpm: paceFromBpm,
    paceFromPhases: paceFromPhases,
    evaluateBreathPhase: evaluateBreathPhase,
    buildRfaPlan: buildRfaPlan,
    buildRefineSteps: buildRefineSteps,
    buildRhythmLabPlan: buildRhythmLabPlan,
    resolvePresetPace: resolvePresetPace,
    summarizeProgress: summarizeProgress,
    defaultState: defaultState,
    load: load,
    save: save,
    updatePrefs: updatePrefs,
    markMechanicsDone: markMechanicsDone,
    setActivePace: setActivePace,
    recordRfaResult: recordRfaResult,
    recordRhythmLabResult: recordRhythmLabResult,
    saveCustomPreset: saveCustomPreset,
    deleteCustomPreset: deleteCustomPreset,
    logSession: logSession
  };

  root.BreathingProtocols = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
