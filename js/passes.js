/*
 * Passdefinitioner: vilka övningar som ingår i vilket pass, och hur passet visas på startsidan.
 * Id-listorna för de äldre passen är flyttade ordagrant från index.html.
 */
(function (root) {
  'use strict';
  var POTS = root.POTS;

        const PASS_2_DAYS = ['vadpress', 'benpress_hsr', 'sidolyft_v_fri', 'sidolyft_h_fri', 'hoftlyft_sma', 'statisk_mage'];
        
        const CIRKEL_1 = ['o1_snabb', 'maglyft_snabb', 'skuggboxning'];
        const CIRKEL_2 = ['o2_snabb', 'vadpress_snabb', 'o3_snabb'];
        
        // Dynamisk generator för Pass 3 beroende på valda varv
        const getPass3Ids = (rounds = 5) => {
            const arr = ['uppv_arm'];
            for(let i=0; i<rounds; i++) arr.push(...CIRKEL_1);
            arr.push('cirkel_vila');
            for(let i=0; i<rounds; i++) arr.push(...CIRKEL_2);
            // Borttaget 'rehab_press_latt' från Cirkelpasset
            arr.push('plankan_kna_kondis');
            return arr;
        };
        
        const PASS_W_IDS = [
            'w0', 
            'w1h', 'w1v', 
            'w2h', 'w2v',
            'w3h', 'w3v',
            'w_tumme_band', 
            'w_tumme_statisk_h', 'w_tumme_statisk_v',
            'w_finger_isometrisk_h', 'w_finger_isometrisk_v',
            'w_tumme_statisk_h', 'w_tumme_statisk_v',
            'w_finger_isometrisk_h', 'w_finger_isometrisk_v',
            'w_tumme_statisk_h', 'w_tumme_statisk_v',
            'w_finger_isometrisk_h', 'w_finger_isometrisk_v',
            'w_tumme_statisk_h', 'w_tumme_statisk_v',
            'w_finger_isometrisk_h', 'w_finger_isometrisk_v',
            'w4h', 'w4v', 
            'w_tumme_massage_h', 'w_tumme_massage_v',
            'w_finger_massage_h', 'w_finger_massage_v'
        ];
        
        const PASS_C_IDS = [
            'c1v', 'c1h',           
            'c_quads_v', 'c_quads_h',
            'c_glute_v', 'c_glute_h',
            'c_openbook_v', 'c_openbook_h', 
            'c_pecs', 'c_neck_rot', 
            'c5v', 'c5h'            
        ];
        
        const PASS_BR_IDS = ['br_brost_stretch', 'br_excentrisk_utat', 'br_drag', 'br_pilbage', 'br_rodd'];

  // --- Äldre pass (visas i den här ordningen på startsidan) ---
  // aliases = äldre namn som kan finnas sparade i användarens historik.
  POTS.registerPass({
    id: 'pass2', name: 'Pass 2: Styrka', aliases: ['Pass 2-Dagar'], showOnHome: false, privateOnly: true,
    ids: PASS_2_DAYS, subtitle: 'Styrka & Stabilitet', duration: '25 MIN', tag: 'A',
    tagClass: 'bg-amber-400/20 text-amber-400', countsAsChopStrength: true
  });
  POTS.registerPass({
    id: 'pass3', name: 'Pass 3: Cirkelpass', aliases: ['Pass 3-Dagar'], showOnHome: false, privateOnly: true,
    ids: function (s) { return getPass3Ids(s.cirkelRounds || 5); },
    allIds: function () { return getPass3Ids(5); },
    subtitle: 'Kondition (Z-Cirkel)', duration: '30 MIN', tag: 'B',
    tagClass: 'bg-blue-400/20 text-blue-400', cardio: true
  });
  POTS.registerPass({
    id: 'passW', name: 'Pass W: Hand/Arm', aliases: ['Pass W'], showOnHome: false, privateOnly: true,
    ids: PASS_W_IDS, subtitle: 'Handled, Tumme & Finger', duration: '15 MIN', tag: 'W',
    titleClass: 'text-indigo-400', subtitleClass: 'text-indigo-400/50', durationClass: 'text-indigo-500/40',
    tagClass: 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/20'
  });
  POTS.registerPass({
    id: 'passC', name: 'Pass C: Rörlighet', aliases: ['Cool Down'], showOnHome: false, privateOnly: true,
    ids: PASS_C_IDS, subtitle: 'Stretch & Avslappning', duration: '5 MIN', tag: 'C',
    titleClass: 'text-emerald-400/90', tagClass: 'bg-emerald-400/20 text-emerald-400'
  });
  POTS.registerPass({
    id: 'passBR', name: 'Pass BR: Bröstrygg', aliases: ['Pass BR'], showOnHome: false, privateOnly: true,
    ids: PASS_BR_IDS, subtitle: 'Bröstrygg & Hållning', duration: '10 MIN', tag: 'BR',
    titleClass: 'text-pink-400', subtitleClass: 'text-pink-400/50', durationClass: 'text-pink-500/40',
    tagClass: 'bg-pink-500/20 text-pink-400 border border-pink-500/20'
  });
  POTS.registerPass({
    id: 'passLJ', name: 'Pass LJ: Ljumske', aliases: ['Pass LJ'], showOnHome: false, privateOnly: true,
    ids: function (s) { return root.GroinPrep.ids(s.groinPrep); },
    allIds: function () { return root.GroinPrep.ids(); },
    subtitle: 'Förberedelse · Valfri före cykling', tag: 'LJ',
    titleClass: 'text-rose-400', subtitleClass: 'text-rose-400/50', durationClass: 'text-rose-500/40',
    tagClass: 'bg-rose-500/20 text-rose-400 border border-rose-500/20'
  });

  // --- Programstyrka A/B (helkropp, hemmabaserade; se docs/CHOP_STRENGTH.md) ---
  // Ordning: liggande → sidoläge/mage → sittande sist (aldrig stående). Stora benmuskler först, vadpress/rodd sist.
  // rest = passets egna standardvilor (sekunder); användaren kan ändra dem i Inställningar.
  var CHOP_STRENGTH_REST = { setRest: 30, exRest: 45 };
  POTS.registerPass({
    id: 'chopOrigA', name: 'Styrka A (Kroppsvikt)', aliases: ['CHOP Original A'], showOnHome: false,
    ids: ['st_p_bro', 'st_p_knapress', 'st_p_pilates', 'st_p_sidolyft_v', 'st_p_sidolyft_h', 'st_p_plankan', 'st_p_benspark', 'st_p_vadpress_a'],
    supineCalfId: 'st_p_vadpump',
    supineInserts: [{ id: 'st_p_knastrack_ligg', after: 'st_p_knapress' }, { id: 'st_p_vadpump', after: 'st_p_knastrack_ligg' }],
    subtitle: 'Kroppsvikt · Golv & sittande', estimate: true, tag: 'OA', titleClass: 'text-violet-300', subtitleClass: 'text-violet-300/50',
    durationClass: 'text-violet-300/50', tagClass: 'bg-violet-500/20 text-violet-300 border border-violet-500/20',
    chopStrength: true, chopStrengthGroup: 'protocol', chopSlot: 'A', countsAsChopStrength: true, levelScaled: true, rest: CHOP_STRENGTH_REST
  });
  POTS.registerPass({
    id: 'chopOrigB', name: 'Styrka B (Kroppsvikt)', aliases: ['CHOP Original B'], showOnHome: false,
    ids: ['st_p_raka_ben_v', 'st_p_raka_ben_h', 'st_p_halglidning', 'st_p_crunch', 'st_p_mussla_v', 'st_p_mussla_h', 'st_p_ryggextension', 'st_p_sidoplanka_v', 'st_p_sidoplanka_h', 'st_p_skulderdrag', 'st_p_vadpress_b'],
    supineCalfId: 'st_p_vadpump',
    supineInserts: [{ id: 'st_p_vadpump', after: 'st_p_crunch' }, { id: 'st_p_ligg_skulderdrag', after: 'st_p_ryggextension' }],
    subtitle: 'Kroppsvikt · Golv & sittande', estimate: true, tag: 'OB', titleClass: 'text-violet-300', subtitleClass: 'text-violet-300/50',
    durationClass: 'text-violet-300/50', tagClass: 'bg-violet-500/20 text-violet-300 border border-violet-500/20',
    chopStrength: true, chopStrengthGroup: 'protocol', chopSlot: 'B', countsAsChopStrength: true, levelScaled: true, rest: CHOP_STRENGTH_REST
  });
  POTS.registerPass({
    id: 'chopA', name: 'Styrka A (Redskap)', aliases: ['CHOP Styrka A'], showOnHome: false,
    ids: ['st_a_bro', 'st_a_benpress_v', 'st_a_benpress_h', 'st_a_brostpress', 'st_a_reversecrunch', 'st_a_sidolyft_v', 'st_a_sidolyft_h', 'st_a_plankan', 'st_a_vadpress'],
    supineCalfId: 'st_eq_vadpress_ligg',
    supineInserts: [{ id: 'st_eq_vadpress_ligg', after: 'st_a_reversecrunch' }],
    subtitle: 'Band & hantlar · Hemma', estimate: true, tag: 'CA', titleClass: 'text-violet-300', subtitleClass: 'text-violet-300/50',
    durationClass: 'text-violet-300/50', tagClass: 'bg-violet-500/20 text-violet-300 border border-violet-500/20',
    chopStrength: true, chopStrengthGroup: 'equipment', chopSlot: 'A', countsAsChopStrength: true, levelScaled: true, rest: CHOP_STRENGTH_REST
  });
  POTS.registerPass({
    id: 'chopB', name: 'Styrka B (Redskap)', aliases: ['CHOP Styrka B'], showOnHome: false,
    ids: ['st_b_raka_ben_v', 'st_b_raka_ben_h', 'st_b_crunch', 'st_b_mussla_v', 'st_b_mussla_h', 'st_b_hamstringcurl_v', 'st_b_hamstringcurl_h', 'st_b_ryggextension', 'st_b_rodd', 'st_b_vadpress'],
    supineCalfId: 'st_eq_vadpress_ligg',
    supineInserts: [{ id: 'st_eq_band_pull', after: 'st_b_crunch' }, { id: 'st_eq_vadpress_ligg', after: 'st_eq_band_pull' }],
    subtitle: 'Band & hantlar · Hemma', estimate: true, tag: 'CB', titleClass: 'text-violet-300', subtitleClass: 'text-violet-300/50',
    durationClass: 'text-violet-300/50', tagClass: 'bg-violet-500/20 text-violet-300 border border-violet-500/20',
    chopStrength: true, chopStrengthGroup: 'equipment', chopSlot: 'B', countsAsChopStrength: true, levelScaled: true, rest: CHOP_STRENGTH_REST
  });

  // --- Stående styrka A/B (två spår: Kroppsvikt och Redskap). Ordning: alla stående först, liggande bål sist. ---
  POTS.registerPass({
    id: 'standingOrigA', name: 'Stående A (Kroppsvikt)', aliases: [], showOnHome: false,
    ids: ['st_sp_knaboj', 'st_sp_armhavning', 'st_sp_hoftfallning', 'st_sp_vadpress', 'st_p_pilates', 'st_p_plankan'],
    subtitle: 'Kroppsvikt · Stående & bål', estimate: true, tag: 'SA', titleClass: 'text-amber-300', subtitleClass: 'text-amber-300/50',
    durationClass: 'text-amber-300/50', tagClass: 'bg-amber-500/20 text-amber-300 border border-amber-500/20',
    standingStrength: true, standingGroup: 'protocol', chopSlot: 'A', countsAsChopStrength: true, levelScaled: true, rest: CHOP_STRENGTH_REST
  });
  POTS.registerPass({
    id: 'standingOrigB', name: 'Stående B (Kroppsvikt)', aliases: [], showOnHome: false,
    ids: ['st_sp_utfall_v', 'st_sp_utfall_h', 'st_sp_skulderdrag', 'st_sp_sidosteg_v', 'st_sp_sidosteg_h', 'st_sp_vadpress_b', 'st_p_ryggextension', 'st_p_sidoplanka_v', 'st_p_sidoplanka_h'],
    subtitle: 'Kroppsvikt · Stående & bål', estimate: true, tag: 'SB', titleClass: 'text-amber-300', subtitleClass: 'text-amber-300/50',
    durationClass: 'text-amber-300/50', tagClass: 'bg-amber-500/20 text-amber-300 border border-amber-500/20',
    standingStrength: true, standingGroup: 'protocol', chopSlot: 'B', countsAsChopStrength: true, levelScaled: true, rest: CHOP_STRENGTH_REST
  });
  POTS.registerPass({
    id: 'standingA', name: 'Stående A (Redskap)', aliases: [], showOnHome: false,
    ids: ['st_se_knaboj', 'st_se_brostpress', 'st_se_rdl', 'st_se_vadpress', 'st_a_deadbug', 'st_a_plankan'],
    subtitle: 'Band & hantlar · Stående & bål', estimate: true, tag: 'EA', titleClass: 'text-amber-300', subtitleClass: 'text-amber-300/50',
    durationClass: 'text-amber-300/50', tagClass: 'bg-amber-500/20 text-amber-300 border border-amber-500/20',
    standingStrength: true, standingGroup: 'equipment', chopSlot: 'A', countsAsChopStrength: true, levelScaled: true, rest: CHOP_STRENGTH_REST
  });
  POTS.registerPass({
    id: 'standingB', name: 'Stående B (Redskap)', aliases: [], showOnHome: false,
    ids: ['st_se_utfall_v', 'st_se_utfall_h', 'st_se_rodd', 'st_se_sidosteg_v', 'st_se_sidosteg_h', 'st_se_vadpress_b', 'st_b_ryggextension', 'st_p_sidoplanka_v', 'st_p_sidoplanka_h'],
    subtitle: 'Band & hantlar · Stående & bål', estimate: true, tag: 'EB', titleClass: 'text-amber-300', subtitleClass: 'text-amber-300/50',
    durationClass: 'text-amber-300/50', tagClass: 'bg-amber-500/20 text-amber-300 border border-amber-500/20',
    standingStrength: true, standingGroup: 'equipment', chopSlot: 'B', countsAsChopStrength: true, levelScaled: true, rest: CHOP_STRENGTH_REST
  });

  POTS.getPass3Ids = getPass3Ids;
  POTS.PASS_2_DAYS = PASS_2_DAYS;

  var CHOP_STRENGTH_IDS = ['chopOrigA', 'chopOrigB', 'chopA', 'chopB'];
  var STANDING_STRENGTH_IDS = ['standingOrigA', 'standingOrigB', 'standingA', 'standingB'];
  POTS.CHOP_STRENGTH_MODES = ['protocol', 'equipment', 'mix'];

  POTS.chopStrengthPassesForMode = function (mode) {
    var m = mode === 'protocol' || mode === 'mix' ? mode : 'equipment';
    return POTS.PASSES.filter(function (p) {
      if (!p.chopStrength) return false;
      if (m === 'mix') return true;
      return p.chopStrengthGroup === m;
    });
  };

  POTS.standingStrengthPassesForMode = function (mode) {
    var m = mode === 'protocol' || mode === 'mix' ? mode : 'equipment';
    return POTS.PASSES.filter(function (p) {
      if (!p.standingStrength) return false;
      if (m === 'mix') return true;
      return p.standingGroup === m;
    });
  };

  // Nästa CHOP-styrkepass: alltid A → B → A → B utifrån vald profil ('protocol' | 'equipment' | 'mix') och historiken (senaste först).
  POTS.nextChopStrengthId = function (history, mode) {
    var m = mode === 'protocol' || mode === 'mix' ? mode : 'equipment';
    var last = (history || []).find(function (h) {
      if (!h || !h.name) return false;
      var p = POTS.getPassByName(h.name);
      return !!(p && p.chopStrength);
    });
    var lastPass = last ? POTS.getPassByName(last.name) : null;
    if (m === 'mix') {
      if (!lastPass) return 'chopOrigA';
      var idx = CHOP_STRENGTH_IDS.indexOf(lastPass.id);
      return idx >= 0 ? CHOP_STRENGTH_IDS[(idx + 1) % CHOP_STRENGTH_IDS.length] : 'chopOrigA';
    }
    var lastIsA = lastPass && lastPass.chopSlot === 'A';
    if (m === 'protocol') return lastIsA ? 'chopOrigB' : 'chopOrigA';
    return lastIsA ? 'chopB' : 'chopA';
  };

  POTS.nextStandingStrengthId = function (history, mode) {
    var m = mode === 'protocol' || mode === 'mix' ? mode : 'equipment';
    var last = (history || []).find(function (h) {
      if (!h || !h.name) return false;
      var p = POTS.getPassByName(h.name);
      return !!(p && p.standingStrength);
    });
    var lastPass = last ? POTS.getPassByName(last.name) : null;
    if (m === 'mix') {
      if (!lastPass) return 'standingOrigA';
      var idx = STANDING_STRENGTH_IDS.indexOf(lastPass.id);
      return idx >= 0 ? STANDING_STRENGTH_IDS[(idx + 1) % STANDING_STRENGTH_IDS.length] : 'standingOrigA';
    }
    var lastIsA = lastPass && lastPass.chopSlot === 'A';
    if (m === 'protocol') return lastIsA ? 'standingOrigB' : 'standingOrigA';
    return lastIsA ? 'standingB' : 'standingA';
  };

  // Alternativa CHOP-pass för snabbbyte: sameSlotId (byt A↔A eller B↔B mellan kroppsvikt och band/hantlar) och otherSlotId (byt A↔B).
  POTS.altChopStrengthIds = function (nextId) {
    if (nextId === 'chopOrigA') return { sameSlotId: 'chopA', otherSlotId: 'chopOrigB' };
    if (nextId === 'chopOrigB') return { sameSlotId: 'chopB', otherSlotId: 'chopOrigA' };
    if (nextId === 'chopB') return { sameSlotId: 'chopOrigB', otherSlotId: 'chopA' };
    return { sameSlotId: 'chopOrigA', otherSlotId: 'chopB' };
  };

  POTS.altStandingStrengthIds = function (nextId) {
    if (nextId === 'standingOrigA') return { sameSlotId: 'standingA', otherSlotId: 'standingOrigB' };
    if (nextId === 'standingOrigB') return { sameSlotId: 'standingB', otherSlotId: 'standingOrigA' };
    if (nextId === 'standingB') return { sameSlotId: 'standingOrigB', otherSlotId: 'standingA' };
    return { sameSlotId: 'standingOrigA', otherSlotId: 'standingB' };
  };

  // Alla övnings-id som ingår i något pass (används för mediebiblioteket i Inställningar).
  POTS.ALL_UNIQUE_IDS = POTS.allExerciseIds();
})(window);
