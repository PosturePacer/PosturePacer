/*
 * Stående styrka A/B (två spår: Kroppsvikt och Redskap).
 * Används som standard för Basbyggare (när stående är tillåtet) och som valfritt
 * opt-in-steg i CHOP månad 5+ och ADaPT steg 4.
 *
 * Ordning i varje pass: alla stående övningar först, sedan liggande bålslutare
 * (en enda positionsväxling, aldrig upp och ner mellan övningar).
 * Doser skalas via `progression` (index 0 = nivå 1, index 3 = nivå 4 Standard, index 7 = nivå 8 Max).
 * Alla har fixedDose: true och id-prefix `st_sp_` (kroppsvikt) / `st_se_` (redskap).
 */
(function (root) {
  'use strict';

  var SIDE_SWITCH_REST = 30;

  var EQ = {
    band: { name: 'Långt gummiband', color: 'blue' },
    loop: { name: 'Loopband', color: 'green' },
    dumbbell: { name: 'Hantlar', color: 'green' }
  };

  function hard(instruction, extra) {
    return { minLevel: 5, patch: Object.assign({ instruction: instruction }, extra || {}) };
  }

  function make(id, o) {
    var stdIdx = 3;
    var ex = {
      id: id, posture: o.posture || 'stående', name: o.name, type: 'bodyweight',
      sets: o.sets[stdIdx], reps: o.reps[stdIdx], baseReps: o.reps[stdIdx],
      baseDuration: o.baseDuration, repPause: o.repPause === undefined ? 1 : o.repPause,
      instruction: o.instruction, details: o.details, gif: o.gif || '',
      fixedDose: true,
      skipKey: o.skipKey, skipLabel: o.skipLabel,
      progression: {
        sets: o.sets, reps: o.reps,
        hard: o.hardInstruction ? hard(o.hardInstruction, o.hardExtra) : undefined
      }
    };
    if (o.dur) { ex.baseDuration = o.dur[stdIdx]; ex.progression.dur = o.dur; }
    if (o.brakeTime) { ex.brakeTime = o.brakeTime; ex.pushText = o.pushText; }
    if (o.equipment) ex.equipment = o.equipment;
    if (o.loadMode) ex.loadMode = o.loadMode;
    if (o.loadPerSide !== undefined) ex.loadPerSide = o.loadPerSide;
    if (o.loadSideUnit) ex.loadSideUnit = o.loadSideUnit;
    if (o.exitRest !== undefined) ex.exitRest = o.exitRest;
    if (!ex.progression.hard) delete ex.progression.hard;
    return ex;
  }

  var SETS =      [2, 2, 2, 3, 3, 3, 3, 3];
  var PAIR_SETS = [1, 2, 2, 2, 2, 2, 2, 3];
  var PAIR_ISO  = [1, 2, 2, 2, 2, 2, 2, 2];
  var REPS_LOAD = [6, 7, 8, 8, 9, 10, 10, 10];
  var REPS_BW   = [6, 7, 8, 8, 9, 10, 11, 12];
  var REPS_CALF = [8, 9, 10, 10, 11, 12, 12, 14];
  var bank = {};
  function add(id, o) { bank[id] = make(id, o); }

  function pair(idBase, o) {
    var skipKey = idBase;
    ['v', 'h'].forEach(function (side) {
      var left = side === 'v';
      var sub = function (str) {
        return str.replace('{sida}', left ? 'vänstra' : 'högra').replace('{andra}', left ? 'högra' : 'vänstra');
      };
      var oo = Object.assign({}, o, {
        name: o.name + (left ? ' – vänster' : ' – höger'),
        skipKey: skipKey,
        instruction: sub(o.instruction),
        hardInstruction: o.hardInstruction ? sub(o.hardInstruction) : undefined
      });
      if (oo.gif) oo.gif = oo.gif.replace('{side}', side);
      if (left) oo.exitRest = SIDE_SWITCH_REST;
      add(idBase + '_' + side, oo);
    });
  }

  // ================= STÅENDE KROPPSVIKT A =================
  add('st_sp_knaboj', {
    posture: 'stående', name: 'Knäböj (kroppsvikt)', skipKey: 'st_sp_knaboj', skipLabel: 'Stående Kroppsvikt A: Knäböj',
    sets: SETS, reps: REPS_BW, baseDuration: 6, brakeTime: 3, pushText: 'BÖJ & RES',
    instruction: 'Stå höftbrett med tårna lätt utåt. Sänk höften bakåt och ner (3 sek) med rak rygg, pressa upp kontrollerat (3 sek).',
    hardInstruction: 'Stå höftbrett. Sänk långsamt till lår parallellt med golvet, pausa 1 sek i botten och pressa upp kontrollerat.',
    details: 'Framsida lår, säte och höftkontroll.\n• Håll vikten jämt över hela foten med knäna i linje över tårna.\n• Ha gärna en stol bakom dig som trygghet eller stanna högre upp vid yrsel.',
    gif: 'assets/exercises/st_sp_knaboj.gif'
  });
  add('st_sp_armhavning', {
    posture: 'stående', name: 'Lutande armhävning mot stol', skipKey: 'st_sp_armhavning', skipLabel: 'Stående Kroppsvikt A: Armhävning mot stol',
    sets: SETS, reps: REPS_BW, baseDuration: 6, brakeTime: 3, pushText: 'PRESSA',
    instruction: 'Placera händerna axelbrett mot en stadig stol eller bänk. Rak kropp — sänk bröstet mot stödet (3 sek) och pressa upp (3 sek).',
    hardInstruction: 'Använd lägre stöd (t.ex. stadigt trappsteg) eller golv. Håll bålen rak, sänk kontrollerat (3 sek) och pressa upp (3 sek).',
    details: 'Bröst, axlar, triceps och bålstabilitet.\n• Ställ stolen stadigt mot vägg så den inte glider.\n• Håll armbågarna i ca 45° vinkel från kroppen och spänn magen så höften inte hänger.',
    gif: 'assets/exercises/st_sp_armhavning.gif'
  });
  add('st_sp_hoftfallning', {
    posture: 'stående', name: 'Stående höftfällning', skipKey: 'st_sp_hoftfallning', skipLabel: 'Stående Kroppsvikt A: Höftfällning',
    sets: SETS, reps: REPS_BW, baseDuration: 6, brakeTime: 3, pushText: 'FÄLL & RES',
    instruction: 'Stå höftbrett med händerna på höfterna och mjuka knän. Skjut höften bakåt med rak rygg (3 sek) och pressa fram höften upp (3 sek).',
    hardInstruction: 'Korsa armarna över bröstet (eller händerna vid öronen). Fäll kontrollerat tills det sträcker lätt i baksida lår och pressa upp med sätet.',
    details: 'Baksida lår, säte och ryggsträckare.\n• Tänk "stänga en låda med rumpan" snarare än att böja i ryggen.\n• Håll blicken snett ner framför dig så nacken förblir neutral.',
    gif: 'assets/exercises/st_sp_hoftfallning.gif'
  });
  add('st_sp_vadpress', {
    posture: 'stående', name: 'Stående vadpress (med stöd)', skipKey: 'st_sp_vadpress', skipLabel: 'Stående Kroppsvikt A: Vadpress',
    sets: SETS, reps: REPS_CALF, baseDuration: 5, brakeTime: 3, pushText: 'PRESSA UPP',
    instruction: 'Stå med lätt fingerstöd mot stolsrygg eller vägg. Pressa upp högt på tå (2 sek) och bromsa långsamt ner (3 sek).',
    hardInstruction: 'Stå med lätt balansstöd och gör ett ben i taget (eller långsam 3 sek excentrisk sänkning). Pressa upp (2 sek), bromsa ner (3 sek).',
    details: 'Vadmuskler och underbensstyrka.\n• Pressa rakt upp över stortådynan utan att rulla ut mot lilltån.\n• Mjuka knän och jämn andning.',
    gif: 'assets/exercises/st_sp_vadpress.gif'
  });

  // ================= STÅENDE KROPPSVIKT B =================
  pair('st_sp_utfall', {
    posture: 'stående', name: 'Splitböj (kroppsvikt)', skipLabel: 'Stående Kroppsvikt B: Splitböj (vänster + höger)',
    sets: PAIR_SETS, reps: REPS_BW, baseDuration: 6, brakeTime: 3, pushText: 'SÄNK & UPP',
    instruction: 'Stå i stegställning med {sida} foten fram och {andra} bak. Sänk rakt ner med rak överkropp (3 sek) och pressa upp genom främre foten (3 sek).',
    hardInstruction: 'Stå i stegställning med {sida} foten fram. Sänk djupare så bakre knät nästan nuddar mattan, pausa kort och pressa upp kontrollerat.',
    details: 'Framsida lår, säte och enbensbalans.\n• Håll gärna lätt handstöd mot vägg eller stol för stabilitet.\n• Låt främre knät följa tårnas riktning.',
    gif: '' // TODO: GIF after image quota -> assets/exercises/st_sp_utfall_{side}.gif
  });
  add('st_sp_skulderdrag', {
    posture: 'stående', name: 'Stående W-drag (övre rygg)', skipKey: 'st_sp_skulderdrag', skipLabel: 'Stående Kroppsvikt B: W-drag',
    sets: SETS, reps: REPS_BW, baseDuration: 5, brakeTime: 3, pushText: 'DRA BAK',
    instruction: 'Stå höftbrett med mjuka knän och armarna snett framåt i axelhöjd. Dra armbågarna bakåt och ner i en W-form och kläm ihop skulderbladen (2 sek), bromsa lugnt fram (3 sek).',
    hardInstruction: 'Stå höftbrett. Dra armbågarna bakåt i W-form, håll skulderbladen ihop i 2 sek och bromsa långsamt tillbaka (3 sek).',
    details: 'Övre rygg, bakre axlar och hållning utan redskap – balanserar armhävningen i Pass A.\n• Håll axlarna sänkta bort från öronen och spänn magen lätt så ryggen inte svankar.',
    gif: 'assets/exercises/st_sp_skulderdrag.gif'
  });
  pair('st_sp_sidosteg', {
    posture: 'stående', name: 'Stående sidolyft (höft)', skipLabel: 'Stående Kroppsvikt B: Sidolyft (vänster + höger)',
    sets: PAIR_ISO, reps: REPS_BW, baseDuration: 5, brakeTime: 3, pushText: 'LYFT',
    instruction: 'Stå med lätt stöd mot stolsrygg. Lyft {sida} benet rakt ut åt sidan med tårna framåt (2 sek) och sänk långsamt (3 sek).',
    hardInstruction: 'Stå med lätt stöd mot stolsrygg. Lyft {sida} benet utåt sidan, håll 1 sek i toppen och bromsa långsamt tillbaka (3 sek).',
    details: 'Utsida höft och enbensstabilitet (gluteus medius).\n• Håll överkroppen rak utan att luta dig åt sidan.\n• Mjukt knä på stödbenet.',
    gif: '' // TODO: GIF after image quota -> assets/exercises/st_sp_sidosteg_{side}.gif
  });
  add('st_sp_vadpress_b', {
    posture: 'stående', name: 'Stående vadpress (kroppsvikt)', skipKey: 'st_sp_vadpress_b', skipLabel: 'Stående Kroppsvikt B: Vadpress',
    sets: SETS, reps: REPS_CALF, baseDuration: 5, brakeTime: 3, pushText: 'PRESSA UPP',
    instruction: 'Stå med lätt fingerstöd mot stolsrygg eller vägg. Pressa upp högt på tå (2 sek) och bromsa långsamt ner (3 sek).',
    hardInstruction: 'Kör ett ben i taget med lätt balansstöd, eller gör en 2 sek paus i toppläget innan du bromsar ner (3 sek).',
    details: 'Vadträning 2×/vecka även i det stående kroppsviktsspåret.\n• Pressa mjukt över stortådynan och sänk hela vägen ner.',
    gif: 'assets/exercises/st_sp_vadpress.gif'
  });

  // ================= STÅENDE REDSKAP A =================
  add('st_se_knaboj', {
    posture: 'stående', name: 'Goblet-knäböj med hantel', skipKey: 'st_se_knaboj', skipLabel: 'Stående Redskap A: Goblet-knäböj',
    sets: SETS, reps: REPS_LOAD, baseDuration: 6, brakeTime: 3, pushText: 'BÖJ & RES',
    equipment: EQ.dumbbell, loadMode: 'weight', loadPerSide: false,
    instruction: 'Håll en hantel tätt framför bröstet. Sänk höften bakåt och ner med rak rygg (3 sek) och pressa upp genom fötterna (3 sek).',
    hardInstruction: 'Håll en tyngre hantel framför bröstet. Sänk långsamt (3 sek), pausa 1 sek i bottenläget och pressa upp kontrollerat.',
    details: 'Framsida lår, säte och bålstabilitet.\n• Armbågarna pekar snett ner innanför knäna i botten.\n• Håll hälarna stadigt i mattan genom hela rörelsen.',
    hardExtra: { equipment: { name: 'Tyngre hantel', color: 'green' } },
    gif: '' // TODO: GIF after image quota -> assets/exercises/st_se_knaboj.gif
  });
  add('st_se_brostpress', {
    posture: 'stående', name: 'Stående bröstpress med band', skipKey: 'st_se_brostpress', skipLabel: 'Stående Redskap A: Bröstpress (band)',
    sets: SETS, reps: REPS_LOAD, baseDuration: 6, brakeTime: 3, pushText: 'PRESSA',
    equipment: EQ.band, loadMode: 'band',
    instruction: 'Fäst bandet bakom dig i brösthöjd, stå stabilt i liten stegställning. Pressa händerna rakt fram (3 sek) och bromsa tillbaka (3 sek).',
    hardInstruction: 'Använd kraftigare band i stadig stegställning. Pressa fram (3 sek) utan att svanka och bromsa kontrollerat tillbaka (3 sek).',
    details: 'Bröst, axlar, triceps och bål.\n• Spänn magen lätt så ländryggen inte svankar när du pressar.\n• Håll axlarna sänkta och armbågarna i ca 45° vinkel.',
    hardExtra: { equipment: { name: 'Kraftigare gummiband', color: 'blue' } },
    gif: '' // TODO: GIF after image quota -> assets/exercises/st_se_brostpress.gif
  });
  add('st_se_rdl', {
    posture: 'stående', name: 'Rumänska marklyft med hantlar', skipKey: 'st_se_rdl', skipLabel: 'Stående Redskap A: Rumänska marklyft',
    sets: SETS, reps: REPS_LOAD, baseDuration: 6, brakeTime: 3, pushText: 'FÄLL & RES',
    equipment: EQ.dumbbell, loadMode: 'weight', loadPerSide: true, loadSideUnit: 'hantel',
    instruction: 'Håll hantlarna längs låren, mjuka knän. Skjut höften bakåt och låt hantlarna glida längs benen med rak rygg (3 sek). Pressa upp (3 sek).',
    hardInstruction: 'Använd tyngre hantlar. Behåll ryggen helt rak, vänd precis när det sträcker skönt i baksida lår och pressa fram höften stadigt.',
    details: 'Baksida lår, säte och rygg.\n• Håll vikterna nära kroppen hela vägen — inte ut framför tårna.\n• Neutral nacke (blicken följer överkroppen).',
    hardExtra: { equipment: { name: 'Tyngre hantlar', color: 'green' } },
    gif: '' // TODO: GIF after image quota -> assets/exercises/st_se_rdl.gif
  });
  add('st_se_vadpress', {
    posture: 'stående', name: 'Stående vadpress med hantlar', skipKey: 'st_se_vadpress', skipLabel: 'Stående Redskap A: Vadpress (hantlar)',
    sets: SETS, reps: REPS_CALF, baseDuration: 5, brakeTime: 3, pushText: 'PRESSA UPP',
    equipment: EQ.dumbbell, loadMode: 'weight', loadPerSide: true, loadSideUnit: 'hantel',
    instruction: 'Stå stadigt med hantlar längs sidorna (eller en hantel + handstöd). Pressa upp på tå (2 sek) och bromsa långsamt ner (3 sek).',
    hardInstruction: 'Använd tyngre hantlar (eller en hantel och ett ben i taget med stöd). Pressa upp (2 sek) och bromsa långsamt ner (3 sek).',
    details: 'Vadmuskler och greppstyrka.\n• Stå nära vägg eller stol ifall du vill hålla ena handen för balans.',
    hardExtra: { equipment: { name: 'Tyngre hantlar', color: 'green' } },
    gif: '' // TODO: GIF after image quota -> assets/exercises/st_se_vadpress.gif
  });

  // ================= STÅENDE REDSKAP B =================
  pair('st_se_utfall', {
    posture: 'stående', name: 'Splitböj med hantlar', skipLabel: 'Stående Redskap B: Splitböj (vänster + höger)',
    sets: PAIR_SETS, reps: REPS_LOAD, baseDuration: 6, brakeTime: 3, pushText: 'SÄNK & UPP',
    equipment: EQ.dumbbell, loadMode: 'weight', loadPerSide: true, loadSideUnit: 'hantel',
    instruction: 'Stå i stegställning med hantlar längs sidorna ({sida} fot fram). Sänk rakt ner (3 sek) och pressa upp genom främre foten (3 sek).',
    hardInstruction: 'Använd tyngre hantlar med {sida} fot fram. Sänk djupt med upprätt överkropp, pausa kort och pressa upp stadigt.',
    details: 'Framsida lår, säte och balans.\n• Du kan också hålla bara en hantel i ena handen och ha andra handen mot stöd.\n• Låt främre knät följa tårnas riktning.',
    hardExtra: { equipment: { name: 'Tyngre hantlar', color: 'green' } },
    gif: '' // TODO: GIF after image quota -> assets/exercises/st_se_utfall_{side}.gif
  });
  add('st_se_rodd', {
    posture: 'stående', name: 'Stående rodd med band', skipKey: 'st_se_rodd', skipLabel: 'Stående Redskap B: Rodd (band)',
    sets: SETS, reps: REPS_LOAD, baseDuration: 6, brakeTime: 3, pushText: 'DRA',
    equipment: EQ.band, loadMode: 'band',
    instruction: 'Fäst bandet framför dig i midjehöjd. Stå stadigt med mjuka knän, dra armbågarna bakåt och för ihop skulderbladen (3 sek), släpp lugnt (3 sek).',
    hardInstruction: 'Använd kraftigare band och håll ihop skulderbladen 1 sek i bakre läget innan du bromsar tillbaka (3 sek).',
    details: 'Övre rygg, bakre axlar och hållning.\n• Sänk axlarna bort från öronen och håll bröstet lätt lyft.',
    hardExtra: { equipment: { name: 'Kraftigare gummiband', color: 'blue' } },
    gif: '' // TODO: GIF after image quota -> assets/exercises/st_se_rodd.gif
  });
  pair('st_se_sidosteg', {
    posture: 'stående', name: 'Stående sidolyft med loopband', skipLabel: 'Stående Redskap B: Sidolyft band (vänster + höger)',
    sets: PAIR_ISO, reps: REPS_LOAD, baseDuration: 5, brakeTime: 3, pushText: 'LYFT',
    equipment: EQ.loop, loadMode: 'band',
    instruction: 'Loopband runt låren eller vristerna, lätt handstöd mot stol. Lyft {sida} benet utåt sidan (2 sek) och bromsa tillbaka (3 sek).',
    hardInstruction: 'Använd kraftigare loopband ({sida} ben lyfter). Håll bäckenet stilla, pausa 1 sek i ytterläget och bromsa tillbaka (3 sek).',
    details: 'Utsida höft och säte (gluteus medius).\n• Håll tårna pekande rakt fram och undvik att luta överkroppen.',
    hardExtra: { equipment: { name: 'Kraftigare loopband', color: 'blue' } },
    gif: '' // TODO: GIF after image quota -> assets/exercises/st_se_sidosteg_{side}.gif
  });
  add('st_se_vadpress_b', {
    posture: 'stående', name: 'Stående vadpress med hantlar', skipKey: 'st_se_vadpress_b', skipLabel: 'Stående Redskap B: Vadpress (hantlar)',
    sets: SETS, reps: REPS_CALF, baseDuration: 5, brakeTime: 3, pushText: 'PRESSA UPP',
    equipment: EQ.dumbbell, loadMode: 'weight', loadPerSide: true, loadSideUnit: 'hantel',
    instruction: 'Stå stadigt med hantlar längs sidorna (eller en hantel + stöd). Pressa upp på tå (2 sek) och bromsa långsamt ner (3 sek).',
    hardInstruction: 'Använd tyngre hantlar eller kör ett ben i taget med stöd. Pressa upp (2 sek) och bromsa långsamt ner (3 sek).',
    details: 'Vadträning 2×/vecka i det stående redskapsspåret.\n• Pressa rakt upp över stortådynan.',
    hardExtra: { equipment: { name: 'Tyngre hantlar', color: 'green' } },
    gif: '' // TODO: GIF after image quota -> assets/exercises/st_se_vadpress.gif
  });

  root.POTS.registerExercises(bank);
})(window);
