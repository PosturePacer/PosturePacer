/*
 * CHOP Modified Dallas POTS Exercise Program – kalenderdata och parser.
 * Ren JS (inget JSX) så att filen kan köras både i webbläsaren och i Node (tests/chop.test.js).
 * Referens och tolkningar: docs/CHOP_PROGRAM.md
 */
(function (root) {
  'use strict';

  // Vila mellan intervaller = intervallängd × faktor (se docs, tolkning 4).
  var INTERVAL_REST_FACTOR = 1;

  var DAY_NAMES = ['Söndag', 'Måndag', 'Tisdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lördag'];
  var DAY_SHORT = ['Sö', 'Må', 'Ti', 'On', 'To', 'Fr', 'Lö'];

  var CARDIO_BP_2 = function (a, r, b) { return 'WU10 BP' + a + ' R' + r + ' BP' + b + ' CD10'; };
  var CARDIO_BP_3 = function (a, r) { return 'WU10 BP' + a + ' R' + r + ' BP' + a + ' R' + r + ' BP' + a + ' CD10'; };
  var STD = function (zone, min) { return 'WU10 ' + zone + min + ' CD10'; };
  var INT = function (n, m) { return 'WU10 I' + n + 'x' + m + ' CD10 REC20'; };

  // En vecka = 7 dagar, söndag först. '-' = vila, 'S' = styrka, '[läge] ...' = cardio med rekommenderat läge.
  var MONTHS = [
    { month: 1, mode: '1', weeks: [
      ['-', CARDIO_BP_2(3, 2, 3), 'S', CARDIO_BP_2(3, 2, 3), 'S', CARDIO_BP_2(3, 2, 3), '-'],
      ['-', CARDIO_BP_2(4, 3, 4), 'S', CARDIO_BP_2(4, 3, 4), 'S', CARDIO_BP_2(4, 3, 4), '-'],
      ['-', CARDIO_BP_2(5, 3, 5), 'S', CARDIO_BP_2(5, 3, 5), 'S', CARDIO_BP_2(5, 3, 5), '-'],
      ['-', CARDIO_BP_2(6, 3, 5), 'S', CARDIO_BP_2(7, 3, 5), 'S', CARDIO_BP_2(7, 3, 5), '-']
    ]},
    { month: 2, mode: '1', weeks: [
      ['-', CARDIO_BP_3(6, 2), 'S', CARDIO_BP_3(7, 2), 'S', CARDIO_BP_3(8, 2), '-'],
      ['-', CARDIO_BP_3(6, 2), 'S', CARDIO_BP_3(5, 2), 'S', CARDIO_BP_3(5, 2), '-'],
      ['-', CARDIO_BP_2(10, 3, 10), 'S', CARDIO_BP_2(11, 3, 11), 'S', CARDIO_BP_2(12, 3, 12), '-'],
      ['-', CARDIO_BP_2(13, 3, 13), 'S', CARDIO_BP_2(14, 3, 14), 'S', CARDIO_BP_2(15, 3, 15), '-'],
      ['-', STD('BP', 20), 'S', STD('BP', 24), 'S', STD('BP', 28), '-']
    ]},
    { month: 3, mode: '1', weeks: [
      ['-', STD('BP', 30), 'S', STD('BP', 30), 'S', STD('BP', 30), '-'],
      ['-', STD('BP', 30), 'S', STD('BP', 30), 'S', STD('MSS', 20), 'REC40'],
      ['-', STD('BP', 30), 'S', STD('BP', 30), 'S', STD('BP', 30), '-'],
      ['-', STD('BP', 30), 'S', STD('MSS', 25), 'REC40', 'S', STD('BP', 30)]
    ]},
    { month: 4, mode: '1', weeks: [
      ['-', '[1] ' + STD('BP', 30), 'S', '[2] ' + STD('BP', 20), 'S', '[2] ' + STD('BP', 20), '-'],
      ['[1 or 2] ' + STD('BP', 30), 'S', '[2] ' + STD('BP', 30), 'S', '[1 or 2] ' + STD('MSS', 25), '[1] REC40', '-'],
      ['[1 or 2] ' + STD('BP', 40), 'S', '-', '[1 or 2] ' + STD('MSS', 30), '[1] REC40', 'S', '[1 or 2] ' + STD('BP', 35)],
      ['-', 'S', '[1 or 2] ' + STD('MSS', 35), '[1] REC40', '[2 or 3] ' + STD('BP', 30), 'S', '[1-2] ' + STD('BP', 40)]
    ]},
    { month: 5, mode: '2 or 3', weeks: [
      ['-', STD('BP', 35), 'S', STD('BP', 35), 'S', STD('BP', 35), '-'],
      // On: "3 min MSS" i PDF tolkas som 30 min (tryckfel).
      ['-', STD('BP', 40), 'S', '[3] ' + STD('MSS', 30), 'REC40 + S', STD('BP', 35), '-'],
      // On: "3 min Base Pace" i PDF tolkas som 30 min (tryckfel).
      ['-', '[2-3] ' + STD('BP', 60), 'S', STD('BP', 30), '[3] ' + STD('MSS', 35), 'REC25 + S', STD('BP', 50)],
      ['-', '[3] ' + STD('BP', 35), 'S', STD('BP', 45), '[3] ' + STD('MSS', 40), 'REC25 + S', '-']
    ]},
    { month: 6, mode: 'any', weeks: [
      [STD('BP', 45), 'S', STD('BP', 40), STD('BP', 60), 'S', STD('BP', 45), '-'],
      ['S', STD('BP', 30), INT(3, 1), STD('BP', 45), 'S', STD('MSS', 30), '-'],
      ['S', STD('BP', 35), STD('MSS', 35), 'S', INT(4, 1), STD('BP', 40), 'REC25'],
      [STD('BP', 60), 'S', INT(5, 1), STD('BP', 45), 'S', STD('BP', 30), STD('MSS', 30)]
    ]},
    { month: 7, mode: 'any', weeks: [
      ['-', STD('BP', 60), 'S', STD('BP', 45), STD('BP', 45), 'S', STD('BP', 60)],
      ['S', INT(5, 2), STD('BP', 45), STD('BP', 40), 'S', STD('MSS', 40), '-'],
      [STD('BP', 60), 'S', INT(5, 2), STD('BP', 45), INT(5, 2), 'S', STD('MSS', 40)],
      [STD('BP', 60), 'S', STD('MSS', 40), STD('BP', 45), INT(5, 2), 'S', STD('BP', 60)]
    ]},
    { month: 8, mode: 'any', weeks: [
      ['S', STD('BP', 45), STD('BP', 45), STD('BP', 45), 'S', STD('MSS', 40), '-'],
      [STD('BP', 60), 'S', STD('BP', 45), STD('MSS', 45), STD('BP', 45), 'S', INT(7, 2)],
      ['S', INT(5, 3), STD('BP', 45), STD('MSS', 45), STD('BP', 45), INT(5, 3), 'S'],
      [STD('BP', 60), 'S', INT(10, 2), STD('BP', 45), STD('MSS', 45), 'S', STD('BP', 60)],
      ['S', STD('MSS', 45), STD('BP', 45), 'S', STD('BP', 45), STD('BP', 45), '-']
    ]}
  ];

  var MONTH_INFO = {
    1: { title: 'Liggande/tillbakalutad start', text: 'Korta Base Pace-block med aktiv vila. Börja helt liggande eller tillbakalutad — sänk uppvärmning/nedvarvning vid behov.' },
    2: { title: 'Längre Base Pace', text: 'Tre block, sedan längre sammanhängande Base Pace (upp till 28 min) i liggande eller tillbakalutad ställning.' },
    3: { title: '30 min + första MSS', text: '30 min Base Pace och de första MSS-passen med recovery dagen efter. Korta MSS eller kör Base Pace om det triggar skov.' },
    4: { title: 'Steg mot upprätt cykel', text: 'Prova upprätt cykel när kroppen är redo — annars stanna tillbakalutad eller dela upp passet mellan lägen. Längre pass och fler MSS.' },
    5: { title: 'Upprätt träning i din takt', text: 'Upprätt cykel eller gång/crosstrainer när det tolereras — annars fortsätt i Läge 1 eller 2. Upp till 60 min Base Pace.' },
    6: { title: 'Intervaller (valfri upptrappning)', text: '1-minutsintervaller (3–5 st) införs. Börja sittande/tillbakalutad och håll Base Pace i stället om hård intensitet ger skov.' },
    7: { title: '2-minutersintervaller', text: '5×2 min intervaller, 60 min Base Pace och 40 min MSS. Anpassa läge och intensitet efter dagsform.' },
    8: { title: 'Längre intervaller & underhåll', text: 'Upp till 10×2 och 5×3 min intervaller. Långsiktigt underhåll i den ställning och takt du tolererar.' }
  };

  var MODE_INFO = {
    '1': { label: 'Läge 1', text: 'Helt liggande eller tillbakalutad – recumbent cykel, liggande cykling, simning (eller rodd/sittande stepper om sittande tolereras)' },
    '2': { label: 'Läge 2', text: 'Upprätt cykel – stanna i Läge 1 eller dela upp passet om du inte är redo än' },
    '3': { label: 'Läge 3', text: 'Gång på plant löpband eller crosstrainer (stilla armar först) – stanna gärna på upprätt eller tillbakalutad cykel om det passar bättre' },
    '4': { label: 'Läge 4', text: 'Löpband med lutning, crosstrainer med armar — ev. jogg först när lutning/armar tolereras utan symtomökning' },
    '1 or 2': { label: 'Läge 1 eller 2', text: 'Tillbakalutad eller upprätt cykel – välj efter dagsform' },
    '1-2': { label: 'Läge 1–2', text: 'Tillbakalutad eller upprätt cykel – välj efter dagsform' },
    '2 or 3': { label: 'Läge 2 eller 3', text: 'Upprätt cykel (eller gång/crosstrainer) – Läge 1 går alltid bra vid behov' },
    '2-3': { label: 'Läge 2–3', text: 'Upprätt cykel (eller gång/crosstrainer) – Läge 1 går alltid bra vid behov' },
    'any': { label: 'Valfritt läge', text: 'Fortsätt mot upprätt träning (Läge 3 → Läge 4: crosstrainer med armar / lutning, ev. jogg först när det tolereras). Intervaller: börja på tillbakalutad/upprätt cykel, rodd eller crosstrainer.' }
  };

  // Klassificerar hur upprätt ett rekommenderat CHOP-läge är:
  // 'recumbent' (Läge 1), 'transition' (1–2 / 2), 'upright' (2–3 / 3 / 4) eller 'any' (M6–8).
  function modeStage(mode) {
    if (mode === '1') return 'recumbent';
    if (mode === '1 or 2' || mode === '1-2' || mode === '2') return 'transition';
    if (mode === '2 or 3' || mode === '2-3' || mode === '3' || mode === '4') return 'upright';
    return 'any';
  }

  var DEFAULT_ZONES = { bpLow: 125, bpHigh: 145, mssLow: 165, mssHigh: 175, rpLow: 170, rpHigh: 185, recMax: 125 };

  // Färg-/textdata per segmenttyp. Puls beräknas av zoneTarget() utifrån användarens zoner.
  var ZONES = {
    warmup:       { name: 'Uppvärmning', short: 'UV', rpe: [1, 3], color: 'sky',     instruction: 'Börja mycket lätt utan motstånd. Öka gradvis så att pulsen närmar sig Base Pace när uppvärmningen är slut.' },
    base:         { name: 'Base Pace', short: 'BP', rpe: [2, 4], color: 'emerald', instruction: 'Jämnt och kontrollerat tempo. Håll pulsen i Base Pace-zonen hela blocket.' },
    active_rest:  { name: 'Aktiv vila', short: 'Vila', rpe: [0, 2], color: 'slate', instruction: 'Sänk motståndet och takten, ta en klunk vatten – men sluta inte trampa.' },
    mss:          { name: 'Maximal Steady State', short: 'MSS', rpe: [5, 8], color: 'amber', instruction: 'Hårt men jämnt. Ett tempo du precis kan hålla hela blocket. Planera lugn återhämtning efteråt (Recovery-pass imorgon i månad 3–5).' },
    race:         { name: 'Hård intervall', short: 'RP', rpe: [7, 9], color: 'rose', instruction: 'Öka motstånd och fart kontrollerat mot Race Pace-zonen. Avbryt direkt vid yrsel, svimningskänsla eller bröstsmärta.' },
    interval_rest:{ name: 'Aktiv vila', short: 'Vila', rpe: [0, 2], color: 'slate', instruction: 'Ta bort motståndet, sakta ner, drick – fortsätt röra dig. Pulsen spelar ingen roll nu.' },
    cooldown:     { name: 'Nedvarvning', short: 'NV', rpe: [1, 2], color: 'indigo', instruction: 'Ta bort allt motstånd och sakta ner. Det är normalt att pulsen sjunker långsamt i början — hoppa aldrig över nedvarvningen.' },
    recovery:     { name: 'Recovery', short: 'REC', rpe: [0, 2], color: 'teal', instruction: 'Lugn, kontinuerlig rörelse. Håll pulsen under recovery-gränsen.' }
  };

  var RPE_TEXT = [
    [0, 2, 'Mycket lätt'], [3, 4, 'Lätt'], [5, 6, 'Lite hårt'], [7, 8, 'Mycket hårt'], [9, 10, 'Hårdast tänkbara']
  ];

  function rpeText(lo, hi) {
    var a = RPE_TEXT.find(function (r) { return lo >= r[0] && lo <= r[1]; });
    var b = RPE_TEXT.find(function (r) { return hi >= r[0] && hi <= r[1]; });
    if (!a || !b) return '';
    return a === b ? a[2] : a[2] + ' – ' + b[2].toLowerCase();
  }

  function zoneTarget(zoneKey, z) {
    z = z || DEFAULT_ZONES;
    switch (zoneKey) {
      case 'warmup': return { text: 'Upp mot ' + z.bpLow, low: null, high: z.bpLow };
      case 'base': return { text: z.bpLow + '–' + z.bpHigh, low: z.bpLow, high: z.bpHigh };
      case 'active_rest': return { text: 'Under ' + z.bpLow, low: null, high: z.bpLow };
      case 'mss': return { text: z.mssLow + '–' + z.mssHigh, low: z.mssLow, high: z.mssHigh };
      case 'race': return { text: z.rpLow + '–' + z.rpHigh, low: z.rpLow, high: z.rpHigh };
      case 'interval_rest': return { text: 'Valfri', low: null, high: null };
      case 'cooldown': return { text: 'Under ' + z.recMax, low: null, high: z.recMax };
      case 'recovery': return { text: 'Under ' + z.recMax, low: null, high: z.recMax };
      default: return { text: '', low: null, high: null };
    }
  }

  function seg(zone, minutes, extra) {
    var s = { zone: zone, minutes: minutes, seconds: Math.round(minutes * 60) };
    if (extra) for (var k in extra) s[k] = extra[k];
    return s;
  }

  function parseSegments(str) {
    var out = [];
    str.trim().split(/\s+/).forEach(function (tok) {
      var m;
      if ((m = /^WU(\d+)$/.exec(tok))) out.push(seg('warmup', +m[1]));
      else if ((m = /^BP(\d+)$/.exec(tok))) out.push(seg('base', +m[1]));
      else if ((m = /^R(\d+)$/.exec(tok))) out.push(seg('active_rest', +m[1]));
      else if ((m = /^MSS(\d+)$/.exec(tok))) out.push(seg('mss', +m[1]));
      else if ((m = /^CD(\d+)$/.exec(tok))) out.push(seg('cooldown', +m[1]));
      else if ((m = /^REC(\d+)$/.exec(tok))) out.push(seg('recovery', +m[1]));
      else if ((m = /^I(\d+)x(\d+)$/.exec(tok))) {
        var n = +m[1], len = +m[2];
        for (var i = 1; i <= n; i++) {
          out.push(seg('race', len, { rep: i, reps: n }));
          if (i < n) out.push(seg('interval_rest', len * INTERVAL_REST_FACTOR, { rep: i, reps: n }));
        }
      } else throw new Error('Okänd token: ' + tok);
    });
    return out;
  }

  // Klassificerar ett cardiopass för rubrik/tagg.
  function cardioKind(code) {
    if (/\bI\d+x\d+/.test(code)) return 'interval';
    if (/\bMSS\d+/.test(code)) return 'mss';
    if (/^\s*REC\d+\s*$/.test(code)) return 'recovery';
    return 'base';
  }

  var KIND_INFO = {
    base: { title: 'Base Pace', color: 'emerald' },
    mss: { title: 'MSS', color: 'amber' },
    interval: { title: 'Intervaller', color: 'rose' },
    recovery: { title: 'Recovery', color: 'teal' },
    strength: { title: 'Styrka', color: 'violet' },
    rest: { title: 'Vilodag', color: 'slate' }
  };

  function parseDay(raw, monthMode) {
    raw = (raw || '-').trim();
    var day = { raw: raw, cardio: null, strength: false, rest: false };
    if (raw === '-' || raw === '') { day.rest = true; return day; }
    raw.split('+').map(function (p) { return p.trim(); }).forEach(function (part) {
      if (part === 'S') { day.strength = true; return; }
      var mode = monthMode, code = part;
      var mm = /^\[([^\]]+)\]\s*(.*)$/.exec(part);
      if (mm) { mode = mm[1]; code = mm[2]; }
      var segments = parseSegments(code);
      var totalSec = segments.reduce(function (a, s) { return a + s.seconds; }, 0);
      day.cardio = { code: code, mode: mode, kind: cardioKind(code), segments: segments, totalSec: totalSec, totalMin: Math.round(totalSec / 60) };
    });
    return day;
  }

  function dayKind(day) {
    if (day.rest) return 'rest';
    if (day.cardio) return day.cardio.kind;
    return 'strength';
  }

  function dayParts(day) {
    var p = [];
    if (day.cardio) p.push('cardio');
    if (day.strength) p.push('strength');
    return p;
  }

  // Platt lista över alla programdagar, index 0..N-1.
  var DAYS = [];
  var MONTH_START = {};
  var WEEK_START = {};
  MONTHS.forEach(function (mo) {
    MONTH_START[mo.month] = DAYS.length;
    mo.weeks.forEach(function (wk, wi) {
      if (wk.length !== 7) throw new Error('Månad ' + mo.month + ' vecka ' + (wi + 1) + ' har inte 7 dagar');
      WEEK_START[mo.month + '-' + (wi + 1)] = DAYS.length;
      wk.forEach(function (raw, di) {
        var d = parseDay(raw, mo.mode);
        d.index = DAYS.length;
        d.month = mo.month;
        d.week = wi + 1;
        d.dow = di;
        d.dayName = DAY_NAMES[di];
        d.dayShort = DAY_SHORT[di];
        d.kind = dayKind(d);
        d.parts = dayParts(d);
        DAYS.push(d);
      });
    });
  });

  function weeksInMonth(month) {
    var mo = MONTHS.find(function (m) { return m.month === month; });
    return mo ? mo.weeks.length : 0;
  }

  function weekStartIndex(month, week) { return WEEK_START[month + '-' + week]; }

  function describeDay(day) {
    if (day.rest) return 'Vilodag';
    var parts = [];
    if (day.cardio) {
      var c = day.cardio;
      var main = c.segments.filter(function (s) { return s.zone !== 'warmup' && s.zone !== 'cooldown'; });
      var txt;
      if (c.kind === 'interval') {
        var r = c.segments.find(function (s) { return s.zone === 'race'; });
        txt = r.reps + '×' + r.minutes + ' min intervaller';
      } else if (c.kind === 'recovery') {
        txt = c.totalMin + ' min Recovery';
      } else {
        txt = main.map(function (s) { return s.minutes + ' ' + ZONES[s.zone].short; }).join(' · ');
      }
      parts.push(txt);
    }
    if (day.strength) parts.push('Styrka');
    return parts.join(' + ');
  }

  // Uppskattning av CHOP/Modified Dallas-pulszoner utifrån ålder och liggande morgon-vilopuls:
  // MaxHR = 220 - ålder, HRR = MaxHR - RHR,
  // MSS = 0.75 * HRR + RHR (± 5 bpm),
  // Base Pace = 75–85 % av MSS, Recovery = under Base Pace, Race Pace = över MSS upp mot ~92.5 % av MaxHR.
  // Lämnas vilopuls tom används 75 bpm som grovt antagande (matchar CHOP-tabellen vid ~20 år).
  function estimateZonesByAge(age, restingHr) {
    var a = Math.round(Number(age));
    if (!Number.isFinite(a) || a < 18 || a > 90) return null;
    var maxHr = 220 - a;
    var hasRhr = restingHr !== undefined && restingHr !== null && String(restingHr).trim() !== '';
    var rhr = hasRhr ? Math.round(Number(restingHr)) : 75;
    if (!Number.isFinite(rhr) || rhr < 35 || rhr > 120 || (maxHr - rhr) < 35) return null;
    var hrr = maxHr - rhr;
    var mssMid = Math.round(0.75 * hrr + rhr);
    var mssLow = mssMid - 5;
    var mssHigh = Math.min(maxHr - 2, mssMid + 5);
    var bpLow = Math.round(0.75 * mssMid);
    var bpHigh = Math.round(0.85 * mssMid);
    if (bpLow <= rhr + 5) bpLow = Math.min(mssLow - 12, rhr + 5);
    if (bpHigh < bpLow + 10) bpHigh = Math.min(mssLow - 2, bpLow + 10);
    if (bpHigh >= mssLow) bpHigh = mssLow - 2;
    var rpLow = Math.min(maxHr - 4, mssHigh + 1);
    var rpHigh = Math.max(rpLow + 5, Math.min(maxHr, Math.round(0.925 * maxHr)));
    return {
      bpLow: bpLow,
      bpHigh: bpHigh,
      mssLow: mssLow,
      mssHigh: mssHigh,
      rpLow: rpLow,
      rpHigh: rpHigh,
      recMax: bpLow,
      maxHr: maxHr,
      restingHr: rhr,
      assumedRestingHr: !hasRhr,
      method: hasRhr ? 'chop_hrr' : 'chop_age_default_rhr'
    };
  }

  var RPE_GUIDE = [
    { zone: 'Recovery', color: 'teal', rpe: '0–2', title: 'Mycket lätt', text: 'Du kan prata helt obehindrat och lugnt. Används vid uppvärmning, vila och återhämtningspass.' },
    { zone: 'Base Pace', color: 'emerald', rpe: '2–4', title: 'Lätt till måttligt', text: 'Samtalstempo — du ska kunna prata i hela meningar utan att flåsa. Huvuddelen av programmet.' },
    { zone: 'MSS', color: 'amber', rpe: '5–8', title: 'Ansträngande men jämnt', text: 'Du orkar bara säga korta ord/fraser mellan andetagen, men kan hålla tempot hela blocket.' },
    { zone: 'Race Pace', color: 'rose', rpe: '7–9', title: 'Mycket hårt', text: 'Korta intervaller — allt fokus på andning och ansträngning, ej samtalstempo.' }
  ];

  // Vägledning för övergången från liggande/tillbakalutad till sittande/upprätt (Månad 4–5).
  var POSTURE_TRANSITION_GUIDE = {
    title: 'Inte redo för sittande eller upprätt än?',
    intro: 'Övergången från liggande/tillbakalutad till sittande och upprätt är ett vanligt hinder i CHOP. Kalendern är en riktlinje — byt ställning efter kroppens svar, inte efter datum.',
    readyTitle: 'Tecken på att du kan vara redo',
    ready: 'Du klarar nuvarande ställning stabilt (minst 3 pass/vecka) utan tilltagande yrsel eller tydlig symtomkrasch dagen efter.',
    optionsTitle: 'Om du inte är redo — välj det som passar idag',
    options: [
      { title: 'Stanna i Läge 1', text: 'Fortsätt programmet helt liggande eller tillbakalutad (recumbent). Du får fortfarande full träningseffekt.' },
      { title: 'Dela upp passet', text: 'Testa 5–10 min upprätt/sittande och gör resten tillbakalutad, eller börja med 1 upprätt pass i veckan.' },
      { title: 'Styr efter RPE, inte bara puls', text: 'Vilopulsen stiger naturligt när du sitter upp. Sänk motståndet och använd RPE/samtalstestet i övergången.' },
      { title: 'Upprepa en vecka eller månad 3', text: 'Det är inget bakslag att stanna kvar längre på ett steg — bygg trygg bas först.' }
    ],
    pemNote: 'Viktigt vid PEM/ME-symtom: Om du kraschar kraftigt 12–48 timmar efter passet ska du inte pressa igenom. Backa dos och ställning och rådgör med läkare eller fysioterapeut.',
    afterNote: 'Tips efter passet: Stannar pulsen högt efter nedvarvningen? Ligg ner några minuter med lugn andning (t.ex. under Andning & HRV).'
  };

  // Förväntanshantering och praktiska råd enligt CHOP (s. 1–2, 10–11).
  var EXPECTATIONS_GUIDE = {
    title: 'Månad 1–2: Vad du kan förvänta dig',
    intro: 'Många upplever att första och andra månaden känns tuffa — även med ökad trötthet. Tydliga förbättringar kommer oftast först efter 3–5 månaders regelbunden träning.',
    points: [
      { title: 'Värme & vätska', text: 'Träna svalt, drick rikligt med vatten (gärna med elektrolyter) före och under passet, och undvik hårda pass direkt efter stor måltid.' },
      { title: 'Rodd ger stark hjärteffekt', text: 'CHOP lyfter särskilt fram roddmaskin som ett av de bästa horisontella lägena för att stärka hjärtmuskeln — om sittande tolereras.' },
      { title: 'Skriv ner dina mål', text: 'Skriv ner 2–3 saker du vill orka igen i vardagen och påminn dig själv under de tuffare första veckorna.' },
      { title: 'Kontakta vården vid nya symtom', text: 'Får du plötsligt nya eller förvärrade symtom (t.ex. bröstsmärta, svimning eller kraftig andnöd) ska du avbryta och rådgöra med läkare.' }
    ]
  };

  // Bygger tillfälligt justerade segment för ett CHOP-pass utan att ändra CHOP.DAYS.
  function buildCardioSegments(day, opts) {
    if (!day || !day.cardio || !Array.isArray(day.cardio.segments)) return [];
    opts = opts || {};
    var warmupMin = opts.warmupMin;
    var cooldownMin = opts.cooldownMin;
    var workScale = (opts.workScale === 0.5 || opts.workScale === 0.75) ? opts.workScale : 1;
    var asBasePace = !!opts.asBasePace;
    var intervalRestFactor = (opts.intervalRestFactor === 1.5 || opts.intervalRestFactor === 2) ? opts.intervalRestFactor : 1;
    var skipIntervalRecovery = !!opts.skipIntervalRecovery;
    var orig = day.cardio.segments;

    if (asBasePace && (day.cardio.kind === 'mss' || day.cardio.kind === 'interval')) {
      var out = [];
      var workMinutesSum = 0;
      orig.forEach(function (s) {
        if (s.zone === 'warmup') {
          var wMin = warmupMin != null ? warmupMin : s.minutes;
          out.push(seg('warmup', wMin));
        } else if (s.zone === 'cooldown') {
          var cMin = cooldownMin != null ? cooldownMin : s.minutes;
          out.push(seg('cooldown', cMin));
        } else if (day.cardio.kind === 'mss' && s.zone === 'mss') {
          var bMin = Math.max(1, Math.round(s.minutes * workScale));
          out.push(seg('base', bMin));
        } else if (day.cardio.kind === 'interval' && (s.zone === 'race' || s.zone === 'interval_rest')) {
          workMinutesSum += s.minutes;
        }
      });
      if (day.cardio.kind === 'interval') {
        var capped = Math.min(30, Math.max(1, Math.round(workMinutesSum)));
        var scaled = Math.max(1, Math.round(capped * workScale));
        var cdIdx = out.findIndex(function (x) { return x.zone === 'cooldown'; });
        var baseSeg = seg('base', scaled);
        if (cdIdx >= 0) out.splice(cdIdx, 0, baseSeg);
        else out.push(baseSeg);
      }
      return out;
    }

    var result = [];
    if (day.cardio.kind === 'interval') {
      var raceSegs = orig.filter(function (s) { return s.zone === 'race'; });
      var totalReps = raceSegs.length;
      var targetReps = Math.max(1, Math.round(totalReps * workScale));
      var raceLen = raceSegs.length ? raceSegs[0].minutes : 1;
      orig.forEach(function (s) {
        if (s.zone === 'warmup') {
          result.push(seg('warmup', warmupMin != null ? warmupMin : s.minutes));
        } else if (s.zone === 'cooldown') {
          result.push(seg('cooldown', cooldownMin != null ? cooldownMin : s.minutes));
        } else if (s.zone === 'recovery') {
          if (!skipIntervalRecovery) {
            result.push(seg('recovery', Math.max(1, Math.round(s.minutes * workScale))));
          }
        }
      });
      var insertPos = result.findIndex(function (x) { return x.zone === 'cooldown'; });
      if (insertPos < 0) insertPos = result.length;
      var ivSegs = [];
      for (var i = 1; i <= targetReps; i++) {
        ivSegs.push(seg('race', raceLen, { rep: i, reps: targetReps }));
        if (i < targetReps) {
          var restMin = raceLen * intervalRestFactor;
          ivSegs.push(seg('interval_rest', restMin, { rep: i, reps: targetReps }));
        }
      }
      Array.prototype.splice.apply(result, [insertPos, 0].concat(ivSegs));
      return result;
    }

    orig.forEach(function (s) {
      if (s.zone === 'warmup') {
        result.push(seg('warmup', warmupMin != null ? warmupMin : s.minutes));
      } else if (s.zone === 'cooldown') {
        result.push(seg('cooldown', cooldownMin != null ? cooldownMin : s.minutes));
      } else if (s.zone === 'base' || s.zone === 'mss' || s.zone === 'recovery') {
        result.push(seg(s.zone, Math.max(1, Math.round(s.minutes * workScale))));
      } else {
        result.push(Object.assign({}, s));
      }
    });
    return result;
  }

  // Bygger ett fristående "Fri kondition / Open Cardio"-pass utan koppling till CHOP/ADaPT-scheman.
  function buildOpenCardioSession(cfg) {
    cfg = cfg || {};
    var VALID_ACTIVITIES = { cycling: 1, rowing: 1, swimming: 1, stepper: 1, cross: 1, walking: 1, jogging: 1 };
    var activity = VALID_ACTIVITIES[cfg.activity] ? cfg.activity : 'cycling';
    var position = cfg.position === 'upright' ? 'upright' : 'reclined';

    function clampInt(val, min, max, fallback) {
      var n = Math.round(Number(val));
      if (!Number.isFinite(n)) return fallback;
      return Math.min(max, Math.max(min, n));
    }

    var durationMin = clampInt(cfg.durationMin, 5, 90, 20);
    var warmupMin = cfg.warmupMin === 0 ? 0 : clampInt(cfg.warmupMin, 0, 15, 3);
    var cooldownMin = cfg.cooldownMin === 0 ? 0 : clampInt(cfg.cooldownMin, 0, 15, 3);
    var useRpe = cfg.useRpe !== false;
    var rpe = clampInt(cfg.rpe, 1, 8, 3);
    var hrLow = clampInt(cfg.hrLow, 70, 195, 110);
    var hrHigh = clampInt(cfg.hrHigh, Math.max(hrLow + 5, 80), 205, 135);

    var segments = [];
    if (warmupMin > 0) {
      segments.push({
        zone: 'warmup',
        minutes: warmupMin,
        seconds: warmupMin * 60,
        rpe: [1, 2],
        instructionSv: 'Börja lugnt och mjukt (RPE 1–2/10) så kroppen hinner komma igång.',
        instructionEn: 'Start gently (RPE 1–2/10) to let your body ease into movement.'
      });
    }
    segments.push({
      zone: 'base',
      minutes: durationMin,
      seconds: durationMin * 60,
      rpe: [rpe, rpe],
      instructionSv: useRpe
        ? ('Håll ett jämnt, bekvämt tempo runt RPE ' + rpe + '/10. Justera fritt efter dagsform.')
        : ('Håll ett jämnt tempo inom ' + hrLow + '–' + hrHigh + ' bpm (RPE ' + rpe + '/10). Justera fritt efter dagsform.'),
      instructionEn: useRpe
        ? ('Hold a steady, comfortable pace around RPE ' + rpe + '/10. Adjust freely to how you feel.')
        : ('Hold a steady pace within ' + hrLow + '–' + hrHigh + ' bpm (RPE ' + rpe + '/10). Adjust freely to how you feel.')
    });
    if (cooldownMin > 0) {
      segments.push({
        zone: 'cooldown',
        minutes: cooldownMin,
        seconds: cooldownMin * 60,
        rpe: [1, 1],
        instructionSv: 'Sakta ner gradvis och låt pulsen sjunka lugnt (RPE 1/10).',
        instructionEn: 'Slow down gradually and let your heart rate come down calmly (RPE 1/10).'
      });
    }

    var totalSec = segments.reduce(function (sum, s) { return sum + s.seconds; }, 0);
    var totalMin = Math.round(totalSec / 60);
    var zones = {
      bpLow: hrLow,
      bpHigh: hrHigh,
      mssLow: hrHigh + 5,
      mssHigh: hrHigh + 15,
      rpLow: hrHigh + 16,
      rpHigh: hrHigh + 25,
      recMax: hrLow
    };
    var openMode = (activity === 'rowing' || activity === 'swimming' || activity === 'stepper' || (activity === 'cycling' && position === 'reclined'))
      ? '1'
      : activity === 'cycling'
        ? '2'
        : activity === 'jogging'
          ? '4'
          : '3';

    return {
      isOpen: true,
      day: {
        index: 'open-cardio',
        program: 'open',
        month: null,
        week: null,
        rest: false,
        strength: false,
        kind: 'base',
        parts: ['cardio'],
        cardio: {
          code: 'OPEN-' + durationMin + 'M',
          mode: openMode,
          kind: 'base',
          segments: segments,
          totalSec: totalSec,
          totalMin: totalMin
        }
      },
      zones: zones,
      betaBlocker: useRpe,
      workMinutes: durationMin,
      warmupMin: warmupMin,
      cooldownMin: cooldownMin,
      target: {
        useRpe: useRpe,
        rpe: rpe,
        low: hrLow,
        high: hrHigh,
        pacingMode: false,
        hasRestingHr: !useRpe,
        explicitRpe: useRpe
      },
      defaultActivity: activity,
      defaultPosition: position,
      kickerSv: 'Fri kondition · ' + durationMin + ' min',
      kickerEn: 'Open Cardio · ' + durationMin + ' min',
      subtitleSv: (useRpe ? ('RPE ' + rpe + '/10') : (hrLow + '–' + hrHigh + ' bpm')) + ' · fristående pass',
      subtitleEn: (useRpe ? ('RPE ' + rpe + '/10') : (hrLow + '–' + hrHigh + ' bpm')) + ' · standalone session'
    };
  }

  var api = {
    INTERVAL_REST_FACTOR: INTERVAL_REST_FACTOR,
    MONTHS: MONTHS,
    MONTH_INFO: MONTH_INFO,
    MODE_INFO: MODE_INFO,
    modeStage: modeStage,
    ZONES: ZONES,
    KIND_INFO: KIND_INFO,
    DEFAULT_ZONES: DEFAULT_ZONES,
    RPE_GUIDE: RPE_GUIDE,
    POSTURE_TRANSITION_GUIDE: POSTURE_TRANSITION_GUIDE,
    EXPECTATIONS_GUIDE: EXPECTATIONS_GUIDE,
    DAY_NAMES: DAY_NAMES,
    DAY_SHORT: DAY_SHORT,
    DAYS: DAYS,
    MONTH_START: MONTH_START,
    parseDay: parseDay,
    parseSegments: parseSegments,
    buildCardioSegments: buildCardioSegments,
    zoneTarget: zoneTarget,
    rpeText: rpeText,
    estimateZonesByAge: estimateZonesByAge,
    buildOpenCardioSession: buildOpenCardioSession,
    weeksInMonth: weeksInMonth,
    weekStartIndex: weekStartIndex,
    describeDay: describeDay
  };

  root.CHOP = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
