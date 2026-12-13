// Konfigurerbar ljumske-förberedelse med fast dos.
(function (root) {
  'use strict';
  var defaults = { sides: 'both', slideReps: 10, slideSeconds: 4, slideRest: 1, warmupSeconds: 60, ankleReps: 3, ankleSeconds: 15, ankleRest: 15, kneeReps: 3, kneeSeconds: 15, kneeRest: 15 };
  var labels = { slideReps: 'Glidningar per sida', slideSeconds: 'Sekunder per glidning', slideRest: 'Vila mellan glidningar', warmupSeconds: 'Uppvärmning, sekunder', ankleReps: 'Ankelpress, repetitioner', ankleSeconds: 'Ankelpress, sekunder', ankleRest: 'Ankelpress, vila', kneeReps: 'Knäpress, repetitioner', kneeSeconds: 'Knäpress, sekunder', kneeRest: 'Knäpress, vila' };
  function validate(input) {
    var config = Object.assign({}, defaults, input || {});
    if (['both', 'left', 'right'].indexOf(config.sides) === -1) throw new Error('Välj vänster, höger eller båda sidor.');
    Object.keys(labels).forEach(function (key) {
      var value = config[key], rest = /Rest$/.test(key);
      if (typeof value !== 'number' || !Number.isFinite(value) || (rest ? value < 0 : value <= 0) || (/Reps$/.test(key) && !Number.isInteger(value))) {
        throw new Error(labels[key] + ': ange ' + (rest ? 'ett tal från 0.' : /Reps$/.test(key) ? 'ett positivt heltal.' : 'ett positivt tal.'));
      }
    });
    return config;
  }
  var bank = {};
  function add(id, name, posture, instruction, seconds, reps, rest, gif, equipment) {
    bank[id] = { id: id, name: name, posture: posture, instruction: instruction, details: 'Avbryt vid smärta eller yrsel. Anpassa dosen i Inställningar eller i samråd med din fysioterapeut.', gif: gif || '', type: 'bodyweight', fixedDose: true, sets: 1, baseReps: reps, baseDuration: seconds, repPause: rest, forceRest: 10 };
    if (equipment) bank[id].equipment = equipment;
  }
  ['v', 'h'].forEach(function (side) {
    var left = side === 'v';
    add('gp_slide_' + side, 'Sidoglidning – ' + (left ? 'vänster' : 'höger'), 'stående',
      'Stå med stöd vid behov. Glid ' + (left ? 'vänster' : 'höger') + ' fot åt sidan med rakt ben och tår framåt, mjukt stödknä. Dra tillbaka med tryck mot golvet.',
      4, 10, 1, 'assets/exercises/gp_slide_' + side + '.gif');
  });
  var blockEq = { name: 'Mjukt block / kudde', color: 'blue' };
  add('gp_warmup', 'Mjuk ankelpress – uppvärmning', 'liggande', 'Ligg med lätt böjda knän och ett mjukt block mellan anklarna. Pressa försiktigt, cirka 20 % kraft. Andas normalt.', 60, 1, 0, 'assets/exercises/gp_ankles.gif', blockEq);
  add('gp_ankles', 'Blockpress mellan anklarna', 'liggande', 'Ligg med lätt böjda knän och ett mjukt block mellan anklarna. Pressa 40–60 % kraft, inte max. Slappna av helt i vilan.', 15, 3, 15, 'assets/exercises/gp_ankles.gif', blockEq);
  add('gp_knees', 'Blockpress mellan knäna', 'liggande', 'Ligg med böjda knän, fötterna i golvet och ett mjukt block mellan knäna. Pressa 40–60 % kraft, inte max. Slappna av i vilan.', 15, 3, 15, 'assets/exercises/gp_knees.gif', blockEq);
  root.POTS.registerExercises(bank);
  function ids(input) {
    var c = validate(input);
    return (c.sides === 'both' ? ['gp_slide_v', 'gp_slide_h'] : [c.sides === 'left' ? 'gp_slide_v' : 'gp_slide_h']).concat(['gp_warmup', 'gp_ankles', 'gp_knees']);
  }
  function exercises(input) {
    var c = validate(input), result = {};
    Object.keys(bank).forEach(function (id) {
      var prefix = id.indexOf('gp_slide_') === 0 ? 'slide' : id === 'gp_ankles' ? 'ankle' : 'knee';
      result[id] = Object.assign({}, bank[id], id === 'gp_warmup'
        ? { baseDuration: c.warmupSeconds }
        : { baseReps: c[prefix + 'Reps'], baseDuration: c[prefix + 'Seconds'], repPause: c[prefix + 'Rest'] });
    });
    return result;
  }
  function routine(input, postures) {
    var resolved = exercises(input), stages = [], excluded = [];
    ids(input).forEach(function (id) {
      var ex = resolved[id];
      if (postures && postures[ex.posture] !== true) { excluded.push(ex.name); return; }
      stages.push({ name: 'Gör dig redo: ' + ex.name, instruction: ex.instruction, seconds: 10, posture: ex.posture, exerciseId: id, kind: 'prepare' });
      for (var rep = 1; rep <= ex.baseReps; rep++) {
        if (id.indexOf('gp_slide_') === 0) {
          stages.push({ name: ex.name + ' · glid ut · ' + rep + '/' + ex.baseReps, instruction: ex.instruction, seconds: ex.baseDuration / 2, posture: ex.posture, exerciseId: id, kind: 'work' });
          stages.push({ name: ex.name + ' · dra in · ' + rep + '/' + ex.baseReps, instruction: 'Tryck foten mot golvet som en pensel och dra tillbaka kontrollerat. Håll stödknät mjukt och använd bekvämt rörelseutslag.', seconds: ex.baseDuration / 2, posture: ex.posture, exerciseId: id, kind: 'work' });
        } else stages.push({ name: ex.name + ' · ' + rep + '/' + ex.baseReps, instruction: ex.instruction, seconds: ex.baseDuration, posture: ex.posture, exerciseId: id, kind: 'work' });
        // Full vila även efter sista blockpressen.
        if (ex.repPause > 0 && (rep < ex.baseReps || id === 'gp_ankles' || id === 'gp_knees')) {
          stages.push({ name: 'Slappna av helt', instruction: 'Släpp trycket helt. Andas lugnt. Fortsätt bara om det känns bra.', seconds: ex.repPause, posture: ex.posture, exerciseId: id, kind: 'rest' });
        }
      }
    });
    return { version: 1, title: 'Ljumske – förberedelse', stages: stages, excluded: excluded };
  }
  root.GroinPrep = { defaults: defaults, labels: labels, validate: validate, ids: ids, exercises: exercises, routine: routine };
})(typeof window !== 'undefined' ? window : globalThis);
