/*
 * CHOP Styrka A/B – övningar. Hemmabaserade (långt Theraband, loopband, hantlar), enligt CHOP Modified Dallas.
 * Se docs/CHOP_STRENGTH.md för upplägg, ordning och doser.
 *
 * Doser skalas via `progression` (index 0 = Träningsnivå 1) och tillämpas av POTS.resolveExercise när passet startar.
 * Alla har fixedDose: true (motorns nivå-multiplikator ska inte röra dem) och id-prefix `st_`.
 * Vänster/höger-par delar skipKey så att de kan stängas av tillsammans; vänster har exitRest (kort sidbyte).
 */
(function (root) {
  'use strict';

  var SIDE_SWITCH_REST = 30;

  var EQ = {
    band: { name: 'Långt gummiband', color: 'blue' },
    loop: { name: 'Loopband', color: 'green' },
    dumbbell: { name: 'Hantlar', color: 'green' }
  };

  // Nivå 5–8: direkt anpassad instruktion för svårare variant + valfria extra fält.
  function hard(instruction, extra) {
    return { minLevel: 5, patch: Object.assign({ instruction: instruction }, extra || {}) };
  }

  function make(id, o) {
    var base = o.instruction;
    var stdIdx = 3; // index 3 = Träningsnivå 4 (Standard)
    var ex = {
      id: id, posture: o.posture, name: o.name, type: 'bodyweight',
      sets: o.sets[stdIdx], reps: o.reps[stdIdx], baseReps: o.reps[stdIdx], baseDuration: o.baseDuration, repPause: o.repPause === undefined ? 1 : o.repPause,
      instruction: base, details: o.details, gif: o.gif || '',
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
    if (o.onlyWhenNoSeated) ex.onlyWhenNoSeated = true;
    if (!ex.progression.hard) delete ex.progression.hard;
    return ex;
  }

  // 8-stegs progression (index 0 = nivå 1 Lätt, index 3 = nivå 4 Standard, index 7 = nivå 8 Max).
  // Vikt-/bandövningar har mjukt repstak (10 reps) så man i stället ökar kg eller gummiband-färg.
  var SETS =      [2, 2, 2, 3, 3, 3, 3, 3];
  var CORE_SETS = [1, 2, 2, 2, 2, 3, 3, 3];
  // Stora ben-i-taget-övningar görs på båda sidor: 2 set upp till nivå 7, 3 set på nivå 8 (Max).
  var PAIR_SETS = [1, 2, 2, 2, 2, 2, 2, 3];
  // Isolationspar (sidolyft, raka benlyft, musslan): 2 set per sida från nivå 2 (4 set totalt).
  var PAIR_ISO  = [1, 2, 2, 2, 2, 2, 2, 2];
  var REPS_LOAD = [6, 7, 8, 8, 9, 10, 10, 10];
  var REPS_BW =   [6, 7, 8, 8, 9, 10, 11, 12];
  var bank = {};
  function add(id, o) { bank[id] = make(id, o); }

  // Gör vänster/höger-par: vänster får kort sidbytes-vila, båda delar skipKey (och därmed loadKey).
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

  // ================= PASS A =================
  add('st_a_bro', {
    posture: 'liggande', name: 'Höftlyft (brygga) med håll', skipKey: 'st_a_bro', skipLabel: 'A: Höftlyft med håll',
    sets: SETS, reps: [3, 4, 4, 5, 5, 6, 6, 7], baseDuration: 13, brakeTime: 3, pushText: 'LYFT & HÅLL',
    loadMode: 'weight', loadPerSide: false,
    instruction: 'Ligg på rygg med böjda knän och fötterna i golvet. Lyft höften och HÅLL i 10 sek. Sänk sedan långsamt (3 sek).',
    hardInstruction: 'Ligg på rygg med fötterna på en kudde. Lyft höften och HÅLL i 10 sek. Sänk sedan långsamt (3 sek).',
    details: 'Rumpa och baksida lår.\n• Fötterna höftbrett, pressa genom hälarna till rak linje knä–axel – svanka inte.\n• Spänn sätet och andas lugnt under hela hållet. Vikt kan läggas över höften.',
    gif: 'assets/exercises/st_a_bro.gif'
  });
  pair('st_a_benpress', {
    posture: 'liggande', name: 'Liggande benpress med band', skipLabel: 'A: Liggande benpress (vänster + höger)',
    sets: PAIR_SETS, reps: REPS_LOAD, baseDuration: 6, brakeTime: 3, pushText: 'PRESSA', equipment: EQ.band, loadMode: 'band',
    instruction: 'Ligg på rygg med bandet runt {sida} foten, {andra} benet böjt. Pressa ut långsamt (3 sek), mjukt knä, och bromsa tillbaka (3 sek).',
    hardInstruction: 'Ligg på rygg med kraftigare band runt {sida} foten, {andra} böjt. Pressa ut (3 sek), mjukt knä, bromsa tillbaka (3 sek).',
    details: 'Framsida lår och säte, ett ben i taget.\n• Håll bandändarna stadigt med armbågarna mot golvet (korta greppet för mer motstånd).\n• Pressa snett uppåt ca 45° med knät i linje över tårna – lås aldrig knäleden.',
    hardExtra: { equipment: { name: 'Kraftigare gummiband', color: 'blue' } },
    gif: 'assets/exercises/st_a_benpress_{side}.gif'
  });
  add('st_a_brostpress', {
    posture: 'liggande', name: 'Bröstpress med hantlar', skipKey: 'st_a_brostpress', skipLabel: 'A: Bröstpress',
    sets: SETS, reps: REPS_LOAD, baseDuration: 6, brakeTime: 3, pushText: 'PRESSA', equipment: EQ.dumbbell, loadMode: 'weight', loadPerSide: true, loadSideUnit: 'hantel',
    instruction: 'Ligg på rygg med böjda knän. Pressa hantlarna rakt upp över bröstet (3 sek) och sänk långsamt (3 sek).',
    hardInstruction: 'Ligg på rygg med böjda knän och tyngre hantlar. Pressa rakt upp över bröstet (3 sek) och sänk långsamt (3 sek).',
    details: 'Bröst, axlar och triceps i liggande.\n• Armbågarna i ca 45° vinkel från kroppen (inte rakt ut), raka handleder och skulderbladen i golvet.\n• Sänk tills överarmarna lätt nuddar golvet och andas ut på pressen.',
    hardExtra: { equipment: { name: 'Tyngre hantlar', color: 'green' } },
    gif: 'assets/exercises/st_a_brostpress.gif'
  });
  add('st_a_deadbug', {
    posture: 'liggande', name: 'Dead bug', skipKey: 'st_a_deadbug', skipLabel: 'A: Dead bug',
    sets: CORE_SETS, reps: [6, 6, 8, 8, 10, 10, 12, 12], baseDuration: 5, repPause: 0, brakeTime: 3, pushText: 'STRÄCK UT',
    instruction: 'Ligg på rygg med armarna rakt upp och knäna böjda i 90°. Sträck lugnt ut motsatt arm och ben (2 sek) och bromsa tillbaka (3 sek). Växla sida varje rep.',
    hardInstruction: 'Ligg på rygg med armarna rakt upp och knäna i 90°. Sträck motsatt arm och rakt ben hela vägen nära golvet (2 sek) och bromsa långsamt tillbaka (3 sek). Växla sida varje rep.',
    details: 'Djupa magmuskler och bålstabilitet (i liggande).\n• Pressa ländryggen mjukt mot mattan genom hela rörelsen – släpp inte svanken när benet går ner.\n• Andas ut på vägen ut och sänk bara benet så långt du behåller full kontroll i ländryggen.',
    gif: 'assets/exercises/st_a_deadbug.gif'
  });
  add('st_a_reversecrunch', {
    posture: 'liggande', name: 'Omvänd crunch', skipKey: 'st_a_reversecrunch', skipLabel: 'A: Omvänd crunch',
    sets: CORE_SETS, reps: [6, 6, 8, 8, 10, 10, 12, 12], baseDuration: 5, repPause: 0, brakeTime: 3, pushText: 'LYFT',
    instruction: 'Ligg på rygg med armarna längs sidorna och knäna böjda i 90° över höfterna. Rulla upp bäckenet några cm mot bröstet (2 sek) och bromsa långsamt ner (3 sek).',
    hardInstruction: 'Ligg på rygg med armarna längs sidorna och knäna böjda i 90°. Rulla upp bäckenet mot bröstet utan att svinga (2 sek) och bromsa långsamt ner tills fötterna nästan nuddar golvet (3 sek).',
    details: 'Nedre delen av raka magmusklerna.\n• Små, kontrollerade rörelser – det räcker att svanken lättar från mattan. Svinga inte med benen.\n• Andas ut när bäckenet rullar upp och bromsa ner så att ländryggen hela tiden känns kontrollerad.',
    gif: '' // TODO: GIF (nyckelbilder: knän 90° över höfter -> bäckenet rullat mot bröstet), se scripts/build-gifs.py
  });
  pair('st_a_sidolyft', {
    posture: 'liggande', name: 'Sidolyft i sidoläge', skipLabel: 'A: Sidolyft (vänster + höger)',
    sets: PAIR_ISO, reps: REPS_BW, baseDuration: 6, brakeTime: 3, pushText: 'LYFT',
    loadMode: 'both', loadPerSide: true, loadSideUnit: 'ben',
    instruction: 'Ligg på sidan med {sida} benet överst. Lyft det övre benet rakt upp (3 sek) och sänk långsamt (3 sek). Håll bäckenet stilla.',
    hardInstruction: 'Ligg på sidan med loopband runt låren eller ankelvikter ({sida} överst). Lyft (3 sek), sänk (3 sek). Håll bäckenet stilla.',
    details: 'Utsida höft och bäckenstabilitet (gluteus medius).\n• Böj undre benet lätt för balans och håll kroppen rak.\n• Peka tårna rakt fram (inte uppåt) och lyft i sidled utan att rulla höften bakåt.',
    hardExtra: { equipment: EQ.loop },
    gif: 'assets/exercises/st_a_sidolyft_{side}.gif'
  });
  add('st_a_plankan', {
    posture: 'liggande', name: 'Plankan', skipKey: 'st_a_plankan', skipLabel: 'A: Plankan',
    sets: CORE_SETS, reps: [1, 1, 1, 1, 1, 1, 1, 1], baseDuration: 20, dur: [15, 15, 20, 20, 30, 40, 50, 60], repPause: 0,
    instruction: 'Stöd på underarmar och knän, kroppen rak från knä till axel. Håll positionen.',
    hardInstruction: 'Stöd på underarmar och tår, kroppen rak från häl till axel. Håll positionen.',
    details: 'Bålstabilitet.\n• Armbågarna rakt under axlarna, blicken i golvet för neutral nacke.\n• Spänn mage och säte lätt så höften inte sjunker. Andas jämnt – gå ner på knä om ryggen tar över.',
    gif: 'assets/exercises/st_a_plankan.gif'
  });
  add('st_a_benspark_band', {
    posture: 'sittande', name: 'Sittande benspark med band', skipKey: 'st_a_benspark_band', skipLabel: 'A: Sittande benspark (band)',
    sets: [1, 2, 2, 2, 2, 2, 2, 2], reps: [6, 8, 8, 10, 10, 10, 12, 12], baseDuration: 5, repPause: 0, brakeTime: 2, pushText: 'STRÄCK & HÅLL',
    equipment: EQ.band, loadMode: 'band',
    instruction: 'Sitt upprätt på en stadig stol med bandet fäst lågt runt fotleden. Sträck ut ett ben lugnt (3 sek) och bromsa tillbaka (2 sek). Växla ben varje rep.',
    hardInstruction: 'Sitt upprätt med kraftigare band runt fotleden. Sträck ut ett ben, håll 1 sek i toppen och bromsa tillbaka (2 sek). Växla ben varje rep.',
    details: 'Framsida lår och sittande knäkontroll.\n• Håll höfter och knän i ca 90°, spänn magen lätt och håll ryggen rak.\n• Sträck mjukt utan att låsa knäleden.',
    hardExtra: { equipment: { name: 'Kraftigare gummiband', color: 'blue' } },
    gif: 'assets/exercises/st_a_benspark_band.gif'
  });
  add('st_a_vadpress', {
    posture: 'sittande', name: 'Sittande vadpress med hantlar', skipKey: 'st_a_vadpress', skipLabel: 'A: Sittande vadpress (hantlar)',
    sets: SETS, reps: [8, 9, 10, 10, 11, 12, 12, 14], baseDuration: 5, brakeTime: 3, pushText: 'PRESSA UPP', equipment: EQ.dumbbell, loadMode: 'weight', loadPerSide: true, loadSideUnit: 'hantel',
    instruction: 'Sitt på en stol med hantlar vilande på knäna. Pressa upp på tå (2 sek) och bromsa långsamt ner (3 sek).',
    hardInstruction: 'Sitt på en stol med tyngre hantlar på knäna. Pressa upp på tå (2 sek) och bromsa långsamt ner (3 sek).',
    details: 'Vadmuskeln (soleus) – underbensstyrka.\n• Fötterna höftbrett rakt under knäna, hantlarna nära knäna. Pressa högt över stortådynan och bromsa hela vägen ner.\n• Sitt kvar en stund efter passet och res dig långsamt.',
    hardExtra: { equipment: { name: 'Tyngre hantlar', color: 'green' } },
    gif: 'assets/exercises/st_a_vadpress.gif'
  });

  // ================= PASS B =================
  pair('st_b_raka_ben', {
    posture: 'liggande', name: 'Raka benlyft', skipLabel: 'B: Raka benlyft (vänster + höger)',
    sets: PAIR_ISO, reps: REPS_BW, baseDuration: 6, brakeTime: 3, pushText: 'LYFT',
    loadMode: 'weight', loadPerSide: true, loadSideUnit: 'ben',
    instruction: 'Ligg på rygg, det {andra} benet böjt. Lyft det raka {sida} benet till knähöjd (3 sek) och sänk långsamt (3 sek).',
    hardInstruction: 'Ligg på rygg, {andra} benet böjt. Lyft raka {sida} benet till knähöjd, håll 2 sek i toppen, sänk långsamt (3 sek).',
    details: 'Framsida lår och höftböjare.\n• Spänn låret lätt utan att översträcka knät och lyft bara till samma höjd som det böjda knät.\n• Håll ländryggen mjukt mot golvet även på vägen ner. Kan ökas med ankelvikter.',
    gif: 'assets/exercises/st_b_raka_ben_{side}.gif'
  });
  add('st_b_crunch', {
    posture: 'liggande', name: 'Situps (crunch)', skipKey: 'st_b_crunch', skipLabel: 'B: Situps',
    sets: CORE_SETS, reps: [8, 8, 10, 10, 11, 12, 13, 14], baseDuration: 5, repPause: 0, brakeTime: 3, pushText: 'LYFT',
    loadMode: 'weight', loadPerSide: false,
    instruction: 'Ligg på rygg med böjda knän och armarna korsade över bröstet. Lyft skuldrorna (2 sek) och bromsa kontrollerat ner (3 sek).',
    hardInstruction: 'Ligg på rygg med händerna bakom huvudet eller vikt mot bröstet. Lyft skuldrorna (2 sek) och bromsa kontrollerat ner (3 sek).',
    details: 'Raka magmusklerna.\n• Det räcker att skulderbladen precis lättar från golvet medan ländryggen ligger kvar.\n• Håll hakan fri från bröstet, dra aldrig i nacken och bromsa långsamt tillbaka ner.',
    gif: 'assets/exercises/st_b_crunch.gif'
  });
  pair('st_b_mussla', {
    posture: 'liggande', name: 'Musslan', skipLabel: 'B: Musslan (vänster + höger)',
    sets: PAIR_ISO, reps: REPS_LOAD, baseDuration: 4, brakeTime: 2, pushText: 'ÖPPNA', equipment: EQ.loop, loadMode: 'band',
    instruction: 'Ligg på sidan, böjda knän, loopband ovanför knäna ({sida} överst). Öppna övre knät (2 sek), fötterna ihop, sänk (2 sek).',
    hardInstruction: 'Ligg på sidan, kraftigare loopband ovanför knäna ({sida} överst). Öppna övre knät (2 sek), fötterna ihop, sänk (2 sek).',
    details: 'Utsida höft och säte.\n• Böj höfterna ca 45° med hälarna ihop i linje med ryggen.\n• Håll bäckenet helt stilla utan att rulla bakåt – hellre mindre rörelse så det tar i sätet.',
    hardExtra: { equipment: { name: 'Kraftigare loopband', color: 'blue' } },
    gif: 'assets/exercises/st_b_mussla_{side}.gif'
  });
  pair('st_b_hamstringcurl', {
    posture: 'liggande', name: 'Hamstringcurl', skipLabel: 'B: Hamstringcurl (vänster + höger)',
    sets: PAIR_SETS, reps: REPS_LOAD, baseDuration: 6, brakeTime: 3, pushText: 'DRA',
    equipment: { name: 'gummiband / ankelvikt', color: 'blue' }, loadMode: 'both', loadPerSide: true, loadSideUnit: 'ben',
    instruction: 'Ligg på mage med band eller ankelvikt runt {sida} fotled. Dra hälen mot rumpan (3 sek) och bromsa tillbaka (3 sek).',
    hardInstruction: 'Ligg på mage med kraftigare band eller tyngre ankelvikt runt {sida} fotled. Dra hälen mot rumpan (3 sek), bromsa (3 sek).',
    details: 'Baksida lår, ett ben i taget – med gummiband eller ankelvikt.\n• Band: fäst lågt i ett stadigt bordsben eller dörrankare så det är lätt sträckt i startläget.\n• Ankelvikt: lyft kontrollerat utan att svinga och bromsa långsamt ner.\n• Pressa höften mjukt mot golvet utan att svanka – lägg en kudde under höften vid behov.',
    hardExtra: { equipment: { name: 'Kraftigare gummiband / ankelvikt', color: 'blue' } },
    gif: 'assets/exercises/st_b_hamstringcurl_{side}.gif'
  });
  add('st_b_ryggextension', {
    posture: 'liggande', name: 'Ryggextension', skipKey: 'st_b_ryggextension', skipLabel: 'B: Ryggextension',
    sets: CORE_SETS, reps: [8, 8, 10, 10, 11, 12, 13, 14], baseDuration: 4, repPause: 0, brakeTime: 2, pushText: 'LYFT',
    instruction: 'Ligg på mage med armarna längs sidorna. Lyft bröstet lite från golvet (2 sek) och sänk långsamt (2 sek).',
    hardInstruction: 'Ligg på mage med armarna längs sidorna. Lyft bröstet, håll 2 sek i toppläget och sänk sedan långsamt (2 sek).',
    details: 'Ryggsträckare och hållningsmuskler.\n• Låt fötter och höft vila mot golvet, håll blicken rakt ner i mattan och axlarna lätt bakåt.\n• En liten, kontrollerad rörelse räcker – sänk om det nyper i ländryggen.',
    gif: 'assets/exercises/st_b_ryggextension.gif'
  });
  add('st_b_rodd', {
    posture: 'sittande', name: 'Sittande rodd med långt gummiband', skipKey: 'st_b_rodd', skipLabel: 'B: Sittande rodd',
    sets: SETS, reps: REPS_LOAD, baseDuration: 6, brakeTime: 3, pushText: 'DRA', equipment: EQ.band, loadMode: 'band',
    instruction: 'Sitt med raka ben och bandet runt fötterna. Dra händerna mot magen, för ihop skulderbladen (3 sek) och släpp långsamt (3 sek).',
    hardInstruction: 'Sitt med raka ben och kraftigare band runt fötterna. Dra mot magen, kläm ihop skulderbladen (3 sek) och släpp långsamt (3 sek).',
    details: 'Övre rygg och bakre axlar.\n• Sitt upprätt med mjukt böjda knän (gärna på en kudde om baksida lår stramar).\n• Håll armbågarna nära kroppen och axlarna sänkta.',
    hardExtra: { equipment: { name: 'Kraftigare gummiband', color: 'blue' } },
    gif: 'assets/exercises/st_b_rodd.gif'
  });
  add('st_b_vadpress', {
    posture: 'sittande', name: 'Sittande vadpress med band', skipKey: 'st_b_vadpress', skipLabel: 'B: Sittande vadpress (band)',
    sets: SETS, reps: [8, 9, 10, 10, 11, 12, 12, 14], baseDuration: 5, brakeTime: 3, pushText: 'PRESSA', equipment: EQ.band, loadMode: 'band',
    instruction: 'Sitt kvar med bandet runt framfötterna och mjuka, nästan raka knän. Pressa fötterna framåt (2 sek) och bromsa långsamt tillbaka (3 sek).',
    hardInstruction: 'Sitt kvar med kraftigare band runt framfötterna och mjuka, nästan raka knän. Pressa fötterna framåt (2 sek) och bromsa långsamt tillbaka (3 sek).',
    details: 'Vadmuskeln (gastrocnemius & soleus) – kompletterar vadpressen i Pass A.\n• Behåll samma långa band från rodden, håll ryggen upprätt och knäna lätt mjuka (lås inte).\n• Sitt kvar en stund efter passet och res dig långsamt.',
    hardExtra: { equipment: { name: 'Kraftigare gummiband', color: 'blue' } },
    gif: 'assets/exercises/st_b_vadpress.gif'
  });

  // ================= KROPPSVIKT A (Golv & sittande) =================
  var EQ_PILLOW = { name: 'Kudde / mjuk boll', color: 'blue' };

  add('st_p_bro', {
    posture: 'liggande', name: 'Höftlyft (brygga) med håll', skipKey: 'st_p_bro', skipLabel: 'Kroppsvikt A: Höftlyft med håll',
    sets: SETS, reps: [3, 4, 4, 5, 5, 6, 6, 7], baseDuration: 13, brakeTime: 3, pushText: 'LYFT & HÅLL',
    instruction: 'Ligg på rygg med böjda knän och fötterna i golvet. Lyft höften och HÅLL i 10 sek. Sänk sedan långsamt (3 sek).',
    hardInstruction: 'Ligg på rygg med fötterna på en kudde. Lyft höften och HÅLL i 10 sek. Sänk sedan långsamt (3 sek).',
    details: 'Rumpa och baksida lår.\n• Fötterna höftbrett, pressa genom hälarna till rak linje knä–axel – svanka inte.\n• Räkna gärna högt eller andas lugnt under hela hållet så du inte håller andan.',
    gif: 'assets/exercises/st_a_bro.gif'
  });
  add('st_p_knapress', {
    posture: 'liggande', name: 'Knäpress med kudde', skipKey: 'st_p_knapress', skipLabel: 'Kroppsvikt A: Knäpress med kudde',
    sets: SETS, reps: [6, 7, 8, 8, 8, 9, 9, 10], baseDuration: 5, dur: [5, 5, 5, 5, 8, 8, 10, 10], repPause: 2,
    equipment: EQ_PILLOW,
    instruction: 'Ligg på rygg med böjda knän, fötterna i golvet och en kudde eller mjuk boll mellan knäna. Pressa ihop knäna stadigt i 5 sek och slappna av i vilan.',
    hardInstruction: 'Ligg på rygg med böjda knän och en kudde eller mjuk boll mellan knäna. Pressa ihop stadigt i 8–10 sek, andas lugnt och slappna av helt i vilan.',
    details: 'Insida lår och bäckenstabilitet.\n• Håll axlarna avslappnade och andas jämnt under trycket.\n• Anpassa kraften så att det känns stadigt utan smärta i knän eller ljumskar.',
    gif: 'assets/exercises/st_p_knapress.gif'
  });
  pair('st_p_sidolyft', {
    posture: 'liggande', name: 'Sidolyft i sidoläge', skipLabel: 'Kroppsvikt A: Sidolyft (vänster + höger)',
    sets: PAIR_ISO, reps: REPS_BW, baseDuration: 6, brakeTime: 3, pushText: 'LYFT',
    instruction: 'Ligg på sidan med {sida} benet överst. Lyft det raka övre benet 20–30 cm (3 sek) och sänk långsamt (3 sek). Håll bäckenet stilla.',
    hardInstruction: 'Ligg på sidan med {sida} benet överst. Lyft det raka benet, håll helt stilla i 2 sek i toppläget och bromsa långsamt ner (3 sek).',
    details: 'Utsida höft och bäckenstabilitet.\n• Böj undre benet lätt för balans och håll kroppen i en rak linje.\n• Peka tårna rakt fram och undvik att rulla höften bakåt.',
    gif: 'assets/exercises/st_a_sidolyft_{side}.gif'
  });
  add('st_p_pilates', {
    posture: 'liggande', name: 'Pilates-håll (bål)', skipKey: 'st_p_pilates', skipLabel: 'Kroppsvikt A: Pilates-håll',
    sets: CORE_SETS, reps: [4, 5, 5, 6, 6, 7, 8, 8], baseDuration: 10, repPause: 2,
    instruction: 'Ligg på rygg med böjda knän och fötterna i golvet. Lyft skuldrorna lätt från mattan, sträck händerna mot fötterna och HÅLL i 10 sek. Andas lugnt.',
    hardInstruction: 'Ligg på rygg med böjda knän. Lyft skuldrorna stadigt, sträck händerna långt mot fötterna och HÅLL spänningen i magen i 10 sek utan att spänna nacken.',
    details: 'Främre och djupa magmuskler.\n• Tänk att du håller ett litet äpple mellan hakan och bröstet så nacken inte överbelastas.\n• Håll armbågarna lätt böjda och andas jämnt under hela hållet.',
    gif: 'assets/exercises/st_p_pilates.gif'
  });
  add('st_p_plankan', {
    posture: 'liggande', name: 'Plankan', skipKey: 'st_p_plankan', skipLabel: 'Kroppsvikt A: Plankan',
    sets: CORE_SETS, reps: [1, 1, 1, 1, 1, 1, 1, 1], baseDuration: 20, dur: [15, 15, 20, 20, 30, 40, 50, 60], repPause: 0,
    instruction: 'Stöd på underarmar och knän, kroppen rak från knä till axel. Håll positionen och andas lugnt.',
    hardInstruction: 'Stöd på underarmar och tår, kroppen rak från häl till axel. Håll positionen och andas lugnt.',
    details: 'Bålstabilitet.\n• Armbågarna rakt under axlarna, blicken strax framför fingrarna för neutral nacke.\n• Lyft naveln lätt mot ryggen så höften inte sjunker – gå ner på knä om ländryggen tar över.',
    gif: 'assets/exercises/st_a_plankan.gif'
  });
  add('st_p_benspark', {
    posture: 'sittande', name: 'Sittande benspark med håll', skipKey: 'st_p_benspark', skipLabel: 'Kroppsvikt A: Sittande benspark',
    sets: [2, 2, 2, 2, 3, 3, 3, 3], reps: [8, 8, 10, 10, 10, 12, 12, 14], baseDuration: 5, repPause: 0, brakeTime: 2, pushText: 'STRÄCK & HÅLL',
    instruction: 'Sitt upprätt på en stadig stol (eller gymboll) med händerna längs sidorna. Sträck ut ett ben och HÅLL i 3 sek, bromsa tillbaka (2 sek). Växla ben varje rep.',
    hardInstruction: 'Sitt upprätt på en stadig stol (eller gymboll) med armarna korsade över bröstet. Sträck ut ett ben och HÅLL i 3 sek, bromsa tillbaka (2 sek). Växla ben varje rep.',
    details: 'Framsida lår och sittande bålkontroll.\n• Håll höfter och knän i ca 90°, spänn magen lätt och håll axlarna avslappnade.\n• Sträck mjukt utan att rycka i knäleden.',
    gif: 'assets/exercises/st_p_benspark.gif'
  });
  add('st_p_vadpress_a', {
    posture: 'sittande', name: 'Sittande vadpress (kroppsvikt)', skipKey: 'st_p_vadpress_a', skipLabel: 'Kroppsvikt A: Sittande vadpress',
    sets: SETS, reps: [8, 9, 10, 10, 11, 12, 12, 14], baseDuration: 5, brakeTime: 3, pushText: 'PRESSA UPP',
    instruction: 'Sitt upprätt på en stadig stol med fötterna i golvet. Pressa upp högt på tå (2 sek) och bromsa långsamt ner (3 sek).',
    hardInstruction: 'Sitt upprätt på en stadig stol och lägg ett lätt, stadigt handtryck på knäna som motstånd. Pressa upp på tå (2 sek) och bromsa långsamt ner (3 sek).',
    details: 'Vadmuskeln (soleus) – tränar underbenet utan redskap.\n• Fötterna höftbrett rakt under knäna, pressa över stortådynan och sänk kontrollerat.\n• Sitt kvar en stund efter passet och res dig långsamt.',
    gif: 'assets/exercises/st_p_vadpress.gif'
  });

  // ================= KROPPSVIKT B (Golv & sittande) =================
  pair('st_p_raka_ben', {
    posture: 'liggande', name: 'Raka benlyft', skipLabel: 'Kroppsvikt B: Raka benlyft (vänster + höger)',
    sets: PAIR_ISO, reps: REPS_BW, baseDuration: 6, brakeTime: 3, pushText: 'LYFT',
    instruction: 'Ligg på rygg, det {andra} benet böjt. Spänn framsida lår, lyft det raka {sida} benet till knähöjd (3 sek) och sänk långsamt (3 sek).',
    hardInstruction: 'Luta dig upp på underarmarna/armbågarna, {andra} benet böjt. Lyft raka {sida} benet till knähöjd (3 sek) och bromsa långsamt ner (3 sek).',
    details: 'Framsida lår och höftböjare.\n• Lyft bara till samma höjd som det böjda knät och håll höfterna stadigt mot golvet.\n• Svårare variant på armbågar ger extra belastning utan krav på ankelvikter.',
    gif: 'assets/exercises/st_b_raka_ben_{side}.gif'
  });
  add('st_p_halglidning', {
    posture: 'liggande', name: 'Liggande hälglidning (baksida lår)', skipKey: 'st_p_halglidning', skipLabel: 'Kroppsvikt B: Liggande hälglidning',
    sets: SETS, reps: REPS_BW, baseDuration: 6, brakeTime: 3, pushText: 'GLID UT',
    instruction: 'Ligg på rygg med böjda knän och strumpor (eller liten handduk) under hälarna. Lyft höften lätt, glid lugnt ut hälarna framåt (3 sek) och dra dem kontrollerat tillbaka (3 sek).',
    hardInstruction: 'Ligg på rygg med höften lyft i låg brygga. Glid ut hälarna längre fram (nästan raka ben, 3 sek) och dra tillbaka utan att sänka höften (3 sek).',
    details: 'Baksida lår och säte utan redskap.\n• Håll bäckenet stadigt och undvik att svanka i ländryggen.\n• Börja med kort rörelseutslag och öka bara så långt du har full kontroll.',
    gif: 'assets/exercises/st_p_halglidning.gif'
  });
  add('st_p_crunch', {
    posture: 'liggande', name: 'Situps (crunch)', skipKey: 'st_p_crunch', skipLabel: 'Kroppsvikt B: Situps',
    sets: CORE_SETS, reps: [8, 8, 10, 10, 11, 12, 13, 14], baseDuration: 5, repPause: 0, brakeTime: 3, pushText: 'LYFT',
    instruction: 'Ligg på rygg med böjda knän och armarna korsade över bröstet. Lyft skuldrorna (2 sek) och bromsa kontrollerat ner (3 sek).',
    hardInstruction: 'Ligg på rygg med händerna lätt bakom huvudet (dra inte i nacken). Lyft skuldrorna (2 sek) och bromsa långsamt ner (3 sek).',
    details: 'Raka magmuskler.\n• Det räcker att skulderbladen precis lättar från golvet medan ländryggen ligger kvar.\n• Håll hakan fri från bröstet och andas ut på lyftet.',
    gif: 'assets/exercises/st_b_crunch.gif'
  });
  pair('st_p_mussla', {
    posture: 'liggande', name: 'Musslan (kroppsvikt)', skipLabel: 'Kroppsvikt B: Musslan (vänster + höger)',
    sets: PAIR_ISO, reps: [6, 7, 8, 8, 9, 10, 10, 12], baseDuration: 4, brakeTime: 2, pushText: 'ÖPPNA',
    instruction: 'Ligg på sidan med böjda knän och hälarna ihop ({sida} överst). Öppna övre knät (2 sek) utan att vrida höften, bromsa ner (2 sek).',
    hardInstruction: 'Ligg på sidan med böjda knän ({sida} överst). Öppna övre knät, håll stadigt i toppläget med aktiv rumpa och bromsa långsamt tillbaka (2 sek).',
    details: 'Utsida höft och säte.\n• Böj höfterna ca 45° med fötterna i linje med ryggen.\n• Håll bäckenet helt stilla utan att rulla bakåt – känn att sätet gör jobbet.',
    gif: 'assets/exercises/st_b_mussla_{side}.gif'
  });
  add('st_p_ryggextension', {
    posture: 'liggande', name: 'Ryggextension', skipKey: 'st_p_ryggextension', skipLabel: 'Kroppsvikt B: Ryggextension',
    sets: CORE_SETS, reps: [8, 8, 10, 10, 11, 12, 13, 14], baseDuration: 4, repPause: 0, brakeTime: 2, pushText: 'LYFT',
    instruction: 'Ligg på mage med armarna längs sidorna. Lyft bröstet lite från golvet (2 sek) och sänk långsamt (2 sek).',
    hardInstruction: 'Ligg på mage med armarna längs sidorna. Lyft bröstet, håll 2 sek i toppläget och sänk sedan långsamt (2 sek).',
    details: 'Ryggsträckare och hållningsmuskler.\n• Låt fötter och höft vila mot golvet, håll blicken rakt ner i mattan och axlarna lätt bakåt.\n• En liten, kontrollerad rörelse räcker – sänk om det nyper i ländryggen.',
    gif: 'assets/exercises/st_b_ryggextension.gif'
  });
  pair('st_p_sidoplanka', {
    posture: 'liggande', name: 'Sidoplankan', skipLabel: 'Kroppsvikt B: Sidoplankan (vänster + höger)',
    sets: CORE_SETS, reps: [1, 1, 1, 1, 1, 1, 1, 1], baseDuration: 20, dur: [15, 15, 20, 20, 25, 30, 40, 45], repPause: 0,
    instruction: 'Ligg på {sida} sidan med armbågen rakt under axeln och böjda knän. Lyft höften så kroppen blir rak från knä till axel och håll.',
    hardInstruction: 'Ligg på {sida} sidan med raka ben och armbågen rakt under axeln. Lyft höften till en rak linje från fot till axel och håll.',
    details: 'Sidobål och höftstabilitet.\n• Håll huvudet i linje med ryggraden och andas jämnt under hela hållet.\n• Gå ner på knä om skuldran eller ländryggen blir trött.',
    gif: 'assets/exercises/st_p_sidoplanka_{side}.gif'
  });
  add('st_p_skulderdrag', {
    posture: 'sittande', name: 'Sittande skulderdrag (kroppsvikt)', skipKey: 'st_p_skulderdrag', skipLabel: 'Kroppsvikt B: Skulderdrag',
    sets: [1, 2, 2, 2, 2, 2, 2, 2], reps: [8, 8, 10, 10, 10, 12, 12, 12], baseDuration: 5, repPause: 0, brakeTime: 2, pushText: 'DRA BAK',
    instruction: 'Sitt upprätt på en stadig stol med armarna sträckta rakt fram i axelhöjd. Dra armbågarna rakt bakåt och kläm ihop skulderbladen (3 sek), släpp lugnt fram (2 sek).',
    hardInstruction: 'Sitt upprätt och håll ihop skulderbladen 2 sek i bakre läget innan du långsamt för armarna fram (2 sek).',
    details: 'Övre rygg, bakre axlar och hållning utan redskap.\n• Håll axlarna sänkta bort från öronen.\n• Spänn magen lätt så ryggen inte svankar.',
    gif: 'assets/exercises/st_p_skulderdrag.gif'
  });
  add('st_p_marsch', {
    posture: 'sittande', name: 'Sittande marsch', skipKey: 'st_p_marsch', skipLabel: 'Kroppsvikt B: Sittande marsch',
    sets: [2, 2, 2, 3, 3, 3, 3, 3], reps: [10, 10, 12, 12, 14, 14, 16, 16], baseDuration: 3, repPause: 0,
    instruction: 'Sitt upprätt på en stadig stol (eller gymboll) med händerna längs sidorna. Lyft växelvis ett knä lugnt upp och sätt ner med rak hållning.',
    hardInstruction: 'Sitt upprätt på en stadig stol (eller gymboll) med armarna korsade över bröstet. Lyft växelvis ett knä lugnt utan att luta överkroppen bakåt.',
    details: 'Höftböjare, lår och sittande bålstabilitet.\n• Sitt rakt med 90° i höfter och knän, spänn magen lätt och håll axlarna avslappnade.\n• Lugnt, kontrollerat tempo – inte ryckigt.',
    gif: 'assets/exercises/st_p_marsch.gif'
  });
  add('st_p_vadpress_b', {
    posture: 'sittande', name: 'Sittande vadpress (kroppsvikt)', skipKey: 'st_p_vadpress_b', skipLabel: 'Kroppsvikt B: Sittande vadpress',
    sets: SETS, reps: [8, 9, 10, 10, 11, 12, 12, 14], baseDuration: 5, brakeTime: 3, pushText: 'PRESSA UPP',
    instruction: 'Sitt upprätt på en stadig stol med fötterna i golvet. Pressa upp högt på tå (2 sek) och bromsa långsamt ner (3 sek).',
    hardInstruction: 'Sitt upprätt på en stadig stol. Lägg lätt handtryck mot knäna (eller kör ett ben i taget) – pressa upp på tå (2 sek) och bromsa långsamt ner (3 sek).',
    details: 'Vadmuskeln (soleus) – ger vadträning 2×/vecka även i det redskapsfria spåret.\n• Fötterna höftbrett rakt under knäna, pressa över stortådynan och bromsa hela vägen ner.\n• Sitt kvar en stund efter passet och res dig långsamt.',
    gif: 'assets/exercises/st_p_vadpress.gif'
  });

  // ================= LIGGANDE ERSÄTTNINGAR (visas bara när Sittande är avstängt) =================
  add('st_eq_vadpress_ligg', {
    posture: 'liggande', onlyWhenNoSeated: true, name: 'Liggande vadpress med band', skipKey: 'st_eq_vadpress_ligg', skipLabel: 'Redskap: Liggande vadpress (band)',
    sets: SETS, reps: [8, 9, 10, 10, 11, 12, 12, 14], baseDuration: 5, brakeTime: 3, pushText: 'PRESSA', equipment: EQ.band, loadMode: 'band',
    instruction: 'Ligg på rygg med långt gummiband runt trampdynan på båda fötterna och lätt böjda knän. Pressa fötterna nedåt (2 sek) och bromsa långsamt tillbaka (3 sek).',
    hardInstruction: 'Ligg på rygg med kraftigare gummiband (eller ett ben i taget) runt trampdynan. Pressa foten nedåt (2 sek) och bromsa långsamt tillbaka (3 sek).',
    details: 'Vadmuskeln (gastrocnemius & soleus) – liggande ersättning för sittande vadpress utan upprätt belastning.\n• Håll bandet stadigt i händerna nära höfterna med lätt böjda knän (lås inte).\n• Pressa mjukt över stortådynan och bromsa hela vägen tillbaka.',
    hardExtra: { equipment: { name: 'Kraftigare gummiband', color: 'blue' } },
    gif: 'assets/exercises/st_eq_vadpress_ligg.gif'
  });
  add('st_p_vadpump', {
    posture: 'liggande', onlyWhenNoSeated: true, name: 'Liggande vadpress i brygga', skipKey: 'st_p_vadpump', skipLabel: 'Kroppsvikt: Liggande vadpress i brygga',
    sets: SETS, reps: [8, 9, 10, 10, 11, 12, 12, 14], baseDuration: 5, brakeTime: 3, pushText: 'PRESSA UPP',
    instruction: 'Ligg på rygg med böjda knän och lyft höften i en låg brygga. Pressa upp hälarna högt på tå (2 sek) och bromsa långsamt ner (3 sek).',
    hardInstruction: 'Ligg i en brygga med höften stilla (eller ett ben i taget). Pressa upp högt på tå (2 sek), håll kort i toppen och bromsa långsamt ner (3 sek).',
    details: 'Vadmuskeln (soleus) – effektiv liggande underbensträning med din egen kroppsvikt, helt utan redskap.\n• Håll höften lugn och stilla i en låg brygga medan hälarna jobbar upp och ner.\n• Pressa mjukt över stortådynan och bromsa hela vägen ner.',
    gif: 'assets/exercises/st_p_vadpump.gif'
  });
  add('st_p_knastrack_ligg', {
    posture: 'liggande', onlyWhenNoSeated: true, name: 'Liggande knästräck över kudde', skipKey: 'st_p_knastrack_ligg', skipLabel: 'Kroppsvikt: Liggande knästräck',
    sets: [2, 2, 2, 2, 3, 3, 3, 3], reps: [8, 8, 10, 10, 10, 12, 12, 14], baseDuration: 5, repPause: 0, brakeTime: 2, pushText: 'STRÄCK & HÅLL',
    equipment: EQ_PILLOW,
    instruction: 'Ligg på rygg med en ihoprullad kudde eller handduk under knäna. Sträck ut ett ben och HÅLL i 3 sek, bromsa tillbaka (2 sek). Växla ben varje rep.',
    hardInstruction: 'Ligg på rygg med kudde under knäna. Sträck ut ett ben helt, spänn framsida lår och HÅLL i 3 sek, bromsa långsamt tillbaka (2 sek). Växla ben varje rep.',
    details: 'Framsida lår (quadriceps) – liggande ersättning för sittande benspark.\n• Håll låret vilande mot kudden och sträck mjukt utan att rycka i knäleden.\n• Andas lugnt under hela hållet.',
    gif: 'assets/exercises/st_p_knastrack_ligg.gif'
  });
  add('st_p_ligg_skulderdrag', {
    posture: 'liggande', onlyWhenNoSeated: true, name: 'Liggande W-drag (övre rygg)', skipKey: 'st_p_ligg_skulderdrag', skipLabel: 'Kroppsvikt: Liggande W-drag',
    sets: [1, 2, 2, 2, 2, 2, 2, 2], reps: [8, 8, 10, 10, 10, 12, 12, 12], baseDuration: 5, repPause: 0, brakeTime: 2, pushText: 'DRA BAK',
    instruction: 'Ligg på mage med pannan vilande mot mattan eller hopvikt handduk och armarna i W-form. Lyft armbågarna lätt och kläm ihop skulderbladen (3 sek), sänk lugnt (2 sek).',
    hardInstruction: 'Ligg på mage med armarna i W-form. Lyft armar och skulderblad, håll 2 sek i toppläget och sänk långsamt tillbaka (2 sek).',
    details: 'Övre rygg, bakre axlar och hållning i liggande utan redskap.\n• Håll axlarna sänkta bort från öronen och nacken avslappnad.\n• Låt fötter och höft vila mot golvet.',
    gif: 'assets/exercises/st_p_ligg_skulderdrag.gif'
  });
  add('st_eq_band_pull', {
    posture: 'liggande', onlyWhenNoSeated: true, name: 'Liggande banddrag (övre rygg)', skipKey: 'st_eq_band_pull', skipLabel: 'Redskap: Liggande banddrag',
    sets: SETS, reps: REPS_LOAD, baseDuration: 6, brakeTime: 3, pushText: 'DRA ISÄR', equipment: EQ.band, loadMode: 'band',
    instruction: 'Ligg på rygg med böjda knän och armarna rakt upp mot taket med bandet mellan händerna. Dra isär bandet mot sidorna och kläm ihop skulderbladen (3 sek), bromsa tillbaka (3 sek).',
    hardInstruction: 'Ligg på rygg med kraftigare band mellan händerna. Dra isär bandet brett mot golvet, kläm ihop skulderbladen (3 sek) och bromsa långsamt tillbaka (3 sek).',
    details: 'Övre rygg och bakre axlar – liggande ersättning för sittande rodd.\n• Håll axlarna sänkta bort från öronen och armbågarna lätt mjuka.\n• Korta greppet på bandet för mer motstånd.',
    hardExtra: { equipment: { name: 'Kraftigare gummiband', color: 'blue' } },
    gif: 'assets/exercises/st_eq_band_pull.gif'
  });

  root.POTS.registerExercises(bank);
})(window);
