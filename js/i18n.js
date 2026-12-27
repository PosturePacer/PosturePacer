/*
 * Internationalisering (sv / en) för PosturePacer.
 * Ren JS utan beroenden, körbar i Node. Exponerar window.I18N.
 * Befintliga nycklar/id i POTS.EXERCISE_BANK och workoutHistory förblir oförändrade;
 * översättningar appliceras icke-destruktivt vid visning.
 */
(function (root) {
  'use strict';

  var STORAGE_KEY = 'pots_lang_v1';

  // Publika språk som visas i UI-språkväljaren.
  var PUBLIC_LANGS = [
    { code: 'sv', short: 'SV', label: 'Svenska' },
    { code: 'en', short: 'EN', label: 'English' }
  ];

  function detectDefaultLang() {
    // I Node-tester (utan browser-DOM) hålls svenska som standard.
    if (typeof document === 'undefined') return 'sv';
    try {
      var nav = typeof navigator !== 'undefined' ? navigator : null;
      var list = (nav && Array.isArray(nav.languages) && nav.languages.length)
        ? nav.languages
        : (nav && nav.language ? [nav.language] : []);
      var first = String(list[0] || '').toLowerCase();
      if (first === 'sv' || first.indexOf('sv-') === 0) return 'sv';
    } catch (e) {}
    return 'en';
  }

  function readStoredLang(s) {
    try {
      var st = s || (root.localStorage || null);
      var v = st && st.getItem(STORAGE_KEY);
      if (v === 'en' || v === 'sv') return v;
    } catch (e) {}
    return null;
  }

  function readUrlLang() {
    try {
      if (typeof window === 'undefined' || !window.location || !window.location.search) return null;
      var params = new URLSearchParams(window.location.search);
      var v = params.get('lang');
      if (v === 'sv' || v === 'en') {
        var st = root.localStorage || null;
        if (st) st.setItem(STORAGE_KEY, v);
        return v;
      }
    } catch (e) {}
    return null;
  }

  var currentLang = readUrlLang() || readStoredLang() || detectDefaultLang();

  function getLang() {
    var stored = readStoredLang();
    if (stored) currentLang = stored;
    return currentLang;
  }

  function isEn() {
    return getLang() === 'en';
  }

  function locale() {
    return isEn() ? 'en-US' : 'sv-SE';
  }

  function setLang(lang, s) {
    var next = lang === 'en' ? 'en' : 'sv';
    currentLang = next;
    try {
      var st = s || (root.localStorage || null);
      if (st) {
        st.setItem(STORAGE_KEY, next);
        if (root.POTSBackup && root.POTSBackup.syncToNative) root.POTSBackup.syncToNative(st);
      }
    } catch (e) {}
    try {
      if (typeof document !== 'undefined' && document.documentElement) {
        document.documentElement.lang = next;
      }
    } catch (e) {}
    try {
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent('pots-lang-changed', { detail: next }));
      }
    } catch (e) {}
    return next;
  }

  function t(sv, en) {
    return isEn() ? en : sv;
  }

  // ---------- TABELLER FÖR ENGELSKA ÖVERSÄTTNINGAR ----------

  var PASS_EN = {
    chopOrigA: { name: 'Strength A (Bodyweight)', subtitle: 'Bodyweight · Floor & seated', tag: 'OA' },
    chopOrigB: { name: 'Strength B (Bodyweight)', subtitle: 'Bodyweight · Floor & seated', tag: 'OB' },
    chopA: { name: 'Strength A (Equipment)', subtitle: 'Bands & dumbbells · Home', tag: 'CA' },
    chopB: { name: 'Strength B (Equipment)', subtitle: 'Bands & dumbbells · Home', tag: 'CB' },
    standingOrigA: { name: 'Standing A (Bodyweight)', subtitle: 'Bodyweight · Standing & core', tag: 'SA' },
    standingOrigB: { name: 'Standing B (Bodyweight)', subtitle: 'Bodyweight · Standing & core', tag: 'SB' },
    standingA: { name: 'Standing A (Equipment)', subtitle: 'Bands & dumbbells · Standing & core', tag: 'EA' },
    standingB: { name: 'Standing B (Equipment)', subtitle: 'Bands & dumbbells · Standing & core', tag: 'EB' },
    passLJ: { name: 'Groin Prep', subtitle: 'Configurable slides & block presses', tag: 'Groin' }
  };

  var EQUIPMENT_EN = {
    'Långt Theraband': 'Long resistance band',
    'Kraftigare Theraband': 'Heavier resistance band',
    'Långt gummiband': 'Long resistance band',
    'Kraftigare gummiband': 'Heavier resistance band',
    'gummiband / ankelvikt': 'Resistance band / ankle weight',
    'Kraftigare gummiband / ankelvikt': 'Heavier resistance band / ankle weight',
    'Hantlar': 'Dumbbells',
    'Tyngre hantlar': 'Heavier dumbbells',
    'Tyngre hantel': 'Heavier dumbbell',
    'Loopband': 'Mini loop band',
    'Kraftigare loopband': 'Heavier loop band',
    'Mjukt block / kudde': 'Soft block / pillow',
    'Kudde / mjuk boll': 'Pillow / soft ball',
    'Gummiband': 'Resistance band',
    'Superband': 'Superband',
    'Lätta Hantlar': 'Light dumbbells',
    'Theraband LÄTT': 'Light resistance band',
    'Gummiband LÄTT': 'Light resistance band',
    'Gummisnoddar': 'Rubber bands',
    'Gummiband / Vikt': 'Resistance band / Weight',
    'Korsade band': 'Crossed bands',
    'Blått band + Remmar': 'Blue band + Straps',
    'Yogablock': 'Yoga block'
  };

  var POSTURE_EN = {
    liggande: 'Lying',
    sittande: 'Seated',
    'stående': 'Standing',
    Liggande: 'Lying',
    Sittande: 'Seated',
    'Stående': 'Standing'
  };

  var LEVEL_EN = {
    1: 'Very light',
    2: 'Light',
    3: 'Moderate',
    4: 'Standard',
    5: 'Challenging',
    6: 'Tough',
    7: 'Heavy',
    8: 'Max'
  };

  var BAND_EN = {
    yellow: 'Yellow (extra light)',
    red: 'Red (light)',
    green: 'Green (medium)',
    blue: 'Blue (heavy)',
    black: 'Black (extra heavy)',
    silver: 'Silver (super heavy)',
    gold: 'Gold (max)'
  };

  var CATEGORY_EN = {
    cardio: 'Cardio',
    strength: 'Strength',
    rehab: 'Other',
    other: 'Other'
  };

  var KIND_EN = {
    base: 'Base Pace',
    mss: 'MSS',
    recovery: 'Recovery',
    race: 'Intervals',
    interval: 'Intervals',
    strength: 'Strength',
    rest: 'Rest day'
  };

  var ZONE_NAME_EN = {
    warmup: 'Warm-up',
    base: 'Base Pace',
    mss: 'MSS',
    race: 'Race Pace',
    recovery: 'Recovery',
    cooldown: 'Cool-down',
    strength: 'Strength training'
  };

  var ACTIVITY_EN = {
    cycling: 'Cycling',
    rowing: 'Rowing',
    swimming: 'Swimming',
    stepper: 'Seated stepper',
    cross: 'Elliptical',
    walking: 'Walking',
    jogging: 'Jogging'
  };

  var POSITION_EN = {
    reclined: 'Recumbent / semi-reclined',
    upright: 'Upright'
  };

  var DAY_NAME_EN = {
    'Mån': 'Mon', 'Tis': 'Tue', 'Ons': 'Wed', 'Tor': 'Thu', 'Fre': 'Fri', 'Lör': 'Sat', 'Sön': 'Sun',
    'Måndag': 'Monday', 'Tisdag': 'Tuesday', 'Onsdag': 'Wednesday', 'Torsdag': 'Thursday', 'Fredag': 'Friday', 'Lördag': 'Saturday', 'Söndag': 'Sunday',
    'Må': 'Mo', 'Ti': 'Tu', 'On': 'We', 'To': 'Th', 'Fr': 'Fr', 'Lö': 'Sa', 'Sö': 'Su'
  };

  var STD_ZONE_EN = {
    z0: { label: 'Below Z1', title: 'Rest / very easy' },
    z1: { label: 'Zone 1', title: 'Recovery' },
    z2: { label: 'Zone 2', title: 'Easy' },
    z3: { label: 'Zone 3', title: 'Moderate' },
    z4: { label: 'Zone 4', title: 'Hard' },
    z5: { label: 'Zone 5', title: 'Max' }
  };

  var RPE_GUIDE_EN = [
    { zone: 'Recovery', rpe: '0–2', title: 'Very light', text: 'You can talk completely effortlessly and calmly. Used for warm-up, active rest, and recovery sessions.' },
    { zone: 'Base Pace', rpe: '2–4', title: 'Light to moderate', text: 'Conversational pace — you can speak in full sentences without gasping (talk test). Main part of the program.' },
    { zone: 'MSS', rpe: '5–8', title: 'Challenging but steady', text: 'You can only say short phrases between breaths, while keeping a steady pace for the full block.' },
    { zone: 'Race Pace', rpe: '7–9', title: 'Very hard', text: 'Short intervals — full focus on breathing and effort, not conversational pace. Never push through dizziness or chest pain.' }
  ];

  // CHOP Styrka A/B + GroinPrep engelska översättningar
  var EXERCISES_EN = {
    st_a_bro: {
      name: 'Glute Bridge with Hold',
      skipLabel: 'A: Glute bridge with hold',
      pushText: 'LIFT & HOLD',
      instruction: 'Lie on your back with knees bent and feet flat on the floor. Lift your hips and HOLD for 10 sec, then lower slowly (3 sec).',
      hardInstruction: 'Lie on your back with feet on a pillow. Lift your hips and HOLD for 10 sec, then lower slowly (3 sec).',
      details: 'Glutes and hamstrings.\n• Feet hip-width apart, press through your heels to a straight knee-to-shoulder line — avoid overarching.\n• Engage glutes and breathe steadily throughout the hold. Optional weight across hips.'
    },
    st_a_benpress_v: {
      name: 'Supine Band Leg Press – Left',
      skipLabel: 'A: Supine leg press (left + right)',
      pushText: 'PRESS',
      instruction: 'Lie on your back with the band around your left foot, right leg bent. Press out slowly (3 sec) with a soft knee, and control back (3 sec).',
      hardInstruction: 'Lie on your back with a heavier band around your left foot, right leg bent. Press out (3 sec), soft knee, control back (3 sec).',
      details: 'Quads and glutes, one leg at a time.\n• Hold the band ends firmly with elbows on the floor (shorten grip for more resistance).\n• Press diagonally upward ~45° with knee aligned over toes — never lock the knee.'
    },
    st_a_benpress_h: {
      name: 'Supine Band Leg Press – Right',
      skipLabel: 'A: Supine leg press (left + right)',
      pushText: 'PRESS',
      instruction: 'Lie on your back with the band around your right foot, left leg bent. Press out slowly (3 sec) with a soft knee, and control back (3 sec).',
      hardInstruction: 'Lie on your back with a heavier band around your right foot, left leg bent. Press out (3 sec), soft knee, control back (3 sec).',
      details: 'Quads and glutes, one leg at a time.\n• Hold the band ends firmly with elbows on the floor (shorten grip for more resistance).\n• Press diagonally upward ~45° with knee aligned over toes — never lock the knee.'
    },
    st_a_brostpress: {
      name: 'Floor Dumbbell Chest Press',
      skipLabel: 'A: Chest press',
      pushText: 'PRESS',
      instruction: 'Lie on your back with knees bent. Press the dumbbells straight up over your chest (3 sec) and lower slowly (3 sec).',
      hardInstruction: 'Lie on your back with knees bent and heavier dumbbells. Press straight up over your chest (3 sec) and lower slowly (3 sec).',
      details: 'Chest, shoulders, and triceps while lying down.\n• Keep elbows at ~45° from your torso (not flared straight out), neutral wrists, shoulder blades grounded.\n• Lower until upper arms lightly touch the floor; exhale as you press.'
    },
    st_a_deadbug: {
      name: 'Dead Bug',
      skipLabel: 'A: Dead bug',
      pushText: 'EXTEND',
      instruction: 'Lie on your back with arms pointing straight up and knees bent at 90°. Slowly extend opposite arm and leg (2 sec) and control back (3 sec). Alternate sides each rep.',
      hardInstruction: 'Lie on your back with arms pointing straight up and knees bent at 90°. Extend opposite arm and straight leg all the way close to the floor (2 sec) and control back slowly (3 sec). Alternate sides each rep.',
      details: 'Deep core muscles and trunk stability (lying on your back).\n• Keep your lower back gently pressed into the mat throughout — do not let it arch as your leg lowers.\n• Exhale as you extend and only lower your leg as far as you keep full lower-back control.'
    },
    st_a_reversecrunch: {
      name: 'Reverse Crunch',
      skipLabel: 'A: Reverse crunch',
      pushText: 'LIFT',
      instruction: 'Lie on your back with arms by your sides and knees bent at 90° over your hips. Curl your pelvis a few cm toward your chest (2 sec) and lower slowly (3 sec).',
      hardInstruction: 'Lie on your back with arms by your sides and knees bent at 90°. Curl your pelvis toward your chest without swinging (2 sec) and lower slowly until your feet almost touch the floor (3 sec).',
      details: 'Lower part of the rectus abdominis.\n• Small, controlled movement — it is enough that your lower back lifts slightly off the mat. Do not swing your legs.\n• Exhale as the pelvis curls up and lower slowly so your lower back stays controlled.'
    },
    st_a_sidolyft_v: {
      name: 'Side-Lying Leg Lift – Left',
      skipLabel: 'A: Side-lying leg lift (left + right)',
      pushText: 'LIFT',
      instruction: 'Lie on your side with your left leg on top. Lift the top leg straight up (3 sec) and lower slowly (3 sec). Keep your pelvis steady.',
      hardInstruction: 'Lie on your side with a loop band above your knees or ankle weights (left leg on top). Lift (3 sec), lower (3 sec). Keep pelvis steady.',
      details: 'Outer hip and pelvic stability (gluteus medius).\n• Slightly bend the bottom leg for balance and keep your body in a straight line.\n• Point toes straight forward (not upward) and lift to the side without rolling the hip back.'
    },
    st_a_sidolyft_h: {
      name: 'Side-Lying Leg Lift – Right',
      skipLabel: 'A: Side-lying leg lift (left + right)',
      pushText: 'LIFT',
      instruction: 'Lie on your side with your right leg on top. Lift the top leg straight up (3 sec) and lower slowly (3 sec). Keep your pelvis steady.',
      hardInstruction: 'Lie on your side with a loop band above your knees or ankle weights (right leg on top). Lift (3 sec), lower (3 sec). Keep pelvis steady.',
      details: 'Outer hip and pelvic stability (gluteus medius).\n• Slightly bend the bottom leg for balance and keep your body in a straight line.\n• Point toes straight forward (not upward) and lift to the side without rolling the hip back.'
    },
    st_a_plankan: {
      name: 'Plank',
      skipLabel: 'A: Plank',
      instruction: 'Support yourself on forearms and knees, body straight from knees to shoulders. Hold the position.',
      hardInstruction: 'Support yourself on forearms and toes, body straight from heels to shoulders. Hold the position.',
      details: 'Core stability.\n• Elbows directly under shoulders, gaze at the floor for a neutral neck.\n• Gently brace abs and glutes so hips do not sag. Breathe evenly — drop to knees if your lower back takes over.'
    },
    st_a_vadpress: {
      name: 'Seated Dumbbell Calf Raise',
      skipLabel: 'A: Seated calf raise (dumbbells)',
      pushText: 'PRESS UP',
      instruction: 'Sit on a chair with dumbbells resting on your knees. Press up onto your toes (2 sec) and lower slowly (3 sec).',
      hardInstruction: 'Sit on a chair with heavier dumbbells on your knees. Press up onto your toes (2 sec) and lower slowly (3 sec).',
      details: 'Calf muscle (soleus) — lower-leg strength work.\n• Feet hip-width directly under knees, dumbbells near knees. Press high over the balls of your feet and lower slowly all the way down.\n• Stay seated briefly afterward and stand up slowly.'
    },
    st_b_raka_ben_v: {
      name: 'Straight Leg Raise – Left',
      skipLabel: 'B: Straight leg raise (left + right)',
      pushText: 'LIFT',
      instruction: 'Lie on your back with your right leg bent. Lift your straight left leg to knee height (3 sec) and lower slowly (3 sec).',
      hardInstruction: 'Lie on your back with right leg bent. Lift straight left leg to knee height, hold 2 sec at the top, lower slowly (3 sec).',
      details: 'Quads and hip flexors.\n• Gently engage your thigh without hyperextending the knee; lift only to the height of the bent knee.\n• Keep lower back softly against the floor on the way down. Can be progressed with ankle weights.'
    },
    st_b_raka_ben_h: {
      name: 'Straight Leg Raise – Right',
      skipLabel: 'B: Straight leg raise (left + right)',
      pushText: 'LIFT',
      instruction: 'Lie on your back with your left leg bent. Lift your straight right leg to knee height (3 sec) and lower slowly (3 sec).',
      hardInstruction: 'Lie on your back with left leg bent. Lift straight right leg to knee height, hold 2 sec at the top, lower slowly (3 sec).',
      details: 'Quads and hip flexors.\n• Gently engage your thigh without hyperextending the knee; lift only to the height of the bent knee.\n• Keep lower back softly against the floor on the way down. Can be progressed with ankle weights.'
    },
    st_b_crunch: {
      name: 'Abdominal Crunch',
      skipLabel: 'B: Crunches',
      pushText: 'LIFT',
      instruction: 'Lie on your back with knees bent and arms crossed over your chest. Lift your shoulder blades (2 sec) and lower with control (3 sec).',
      hardInstruction: 'Lie on your back with hands behind head or a weight at your chest. Lift your shoulder blades (2 sec) and lower with control (3 sec).',
      details: 'Abdominal muscles.\n• Lifting just your shoulder blades off the floor while keeping the lower back down is enough.\n• Keep chin off your chest, never pull on your neck, and lower slowly back down.'
    },
    st_b_mussla_v: {
      name: 'Clamshell – Left',
      skipLabel: 'B: Clamshell (left + right)',
      pushText: 'OPEN',
      instruction: 'Lie on your side with knees bent and a loop band above your knees (left on top). Open the top knee (2 sec), feet together, lower (2 sec).',
      hardInstruction: 'Lie on your side with a heavier loop band above your knees (left on top). Open the top knee (2 sec), feet together, lower (2 sec).',
      details: 'Outer hip and glutes.\n• Bend hips ~45° with heels together in line with your spine.\n• Keep pelvis completely still without rolling backward — smaller range of motion works the glutes better.'
    },
    st_b_mussla_h: {
      name: 'Clamshell – Right',
      skipLabel: 'B: Clamshell (left + right)',
      pushText: 'OPEN',
      instruction: 'Lie on your side with knees bent and a loop band above your knees (right on top). Open the top knee (2 sec), feet together, lower (2 sec).',
      hardInstruction: 'Lie on your side with a heavier loop band above your knees (right on top). Open the top knee (2 sec), feet together, lower (2 sec).',
      details: 'Outer hip and glutes.\n• Bend hips ~45° with heels together in line with your spine.\n• Keep pelvis completely still without rolling backward — smaller range of motion works the glutes better.'
    },
    st_b_hamstringcurl_v: {
      name: 'Prone Hamstring Curl – Left',
      skipLabel: 'B: Hamstring curl (left + right)',
      pushText: 'PULL',
      instruction: 'Lie face down with a band or ankle weight around your left ankle. Pull heel toward glutes (3 sec) and control back (3 sec).',
      hardInstruction: 'Lie face down with a heavier band or ankle weight around your left ankle. Pull heel toward glutes (3 sec), control back (3 sec).',
      details: 'Hamstrings, one leg at a time — with a resistance band or ankle weight.\n• Band: anchor low to a sturdy table leg or door anchor so it has light tension at the start.\n• Ankle weight: lift with control without swinging and lower slowly.\n• Gently press hips into the floor without arching — place a pillow under hips if needed.'
    },
    st_b_hamstringcurl_h: {
      name: 'Prone Hamstring Curl – Right',
      skipLabel: 'B: Hamstring curl (left + right)',
      pushText: 'PULL',
      instruction: 'Lie face down with a band or ankle weight around your right ankle. Pull heel toward glutes (3 sec) and control back (3 sec).',
      hardInstruction: 'Lie face down with a heavier band or ankle weight around your right ankle. Pull heel toward glutes (3 sec), control back (3 sec).',
      details: 'Hamstrings, one leg at a time — with a resistance band or ankle weight.\n• Band: anchor low to a sturdy table leg or door anchor so it has light tension at the start.\n• Ankle weight: lift with control without swinging and lower slowly.\n• Gently press hips into the floor without arching — place a pillow under hips if needed.'
    },
    st_b_ryggextension: {
      name: 'Back Extension',
      skipLabel: 'B: Back extension',
      pushText: 'LIFT',
      instruction: 'Lie face down with arms at your sides. Lift your chest slightly off the floor (2 sec) and lower slowly (2 sec).',
      hardInstruction: 'Lie face down with arms at your sides. Lift your chest, hold 2 sec at the top, and lower slowly (2 sec).',
      details: 'Back extensors and postural muscles.\n• Keep feet and hips resting on the floor, gaze straight down at the mat, shoulders gently back.\n• A small, controlled lift is enough — lower if you feel pinching in the lower back.'
    },
    st_b_rodd: {
      name: 'Seated Band Row',
      skipLabel: 'B: Seated row',
      pushText: 'PULL',
      instruction: 'Sit with legs extended and the band around your feet. Pull hands toward your torso, squeeze shoulder blades (3 sec), and release slowly (3 sec).',
      hardInstruction: 'Sit with legs extended and a heavier band around your feet. Pull toward torso, squeeze shoulder blades (3 sec), and release slowly (3 sec).',
      details: 'Upper back and rear shoulders.\n• Sit tall with softly bent knees (sit on a pillow if hamstrings feel tight).\n• Keep elbows close to your sides and shoulders relaxed.'
    },
    st_b_vadpress: {
      name: 'Seated Band Calf Press',
      skipLabel: 'B: Seated calf press (band)',
      pushText: 'PRESS',
      instruction: 'Stay seated with the band around the balls of your feet and softly bent, nearly straight knees. Press your feet forward (2 sec) and control slowly back (3 sec).',
      hardInstruction: 'Stay seated with a heavier band around the balls of your feet and softly bent, nearly straight knees. Press your feet forward (2 sec) and control slowly back (3 sec).',
      details: 'Calf muscles (gastrocnemius & soleus) — complements the dumbbell calf raise in Strength A.\n• Keep the same long band from the row, sit tall, and keep knees slightly soft (do not lock).\n• Stay seated briefly afterward and stand up slowly.'
    },
    st_p_bro: {
      name: 'Glute Bridge with Hold',
      skipLabel: 'Bodyweight A: Glute bridge with hold',
      pushText: 'LIFT & HOLD',
      instruction: 'Lie on your back with knees bent and feet flat on the floor. Lift your hips and HOLD for 10 sec, then lower slowly (3 sec).',
      hardInstruction: 'Lie on your back with feet on a pillow. Lift your hips and HOLD for 10 sec, then lower slowly (3 sec).',
      details: 'Glutes and hamstrings.\n• Feet hip-width apart, press through your heels to a straight knee-to-shoulder line — avoid overarching.\n• Count out loud or breathe steadily throughout the hold.'
    },
    st_p_knapress: {
      name: 'Leg Presses Inward (Pillow)',
      skipLabel: 'Bodyweight A: Leg presses inward',
      instruction: 'Lie on your back with knees bent, feet flat on the floor, and a pillow or soft ball between your knees. Squeeze knees together steadily for 5 sec, then relax during rest.',
      hardInstruction: 'Lie on your back with knees bent and a pillow or soft ball between your knees. Squeeze steadily for 8–10 sec, breathe calmly, and relax completely during rest.',
      details: 'Inner thighs and pelvic stability.\n• Keep shoulders relaxed and breathe evenly throughout the squeeze.\n• Adjust pressure so it feels steady without knee or groin pain.'
    },
    st_p_sidolyft_v: {
      name: 'Side-Lying Leg Lift – Left',
      skipLabel: 'Bodyweight A: Side-lying leg lift (left + right)',
      pushText: 'LIFT',
      instruction: 'Lie on your side with your left leg on top. Lift the straight top leg 8–12 inches (3 sec) and lower slowly (3 sec). Keep your pelvis steady.',
      hardInstruction: 'Lie on your side with your left leg on top. Lift the straight leg, hold completely still for 2 sec at the top, and lower slowly (3 sec).',
      details: 'Outer hip and pelvic stability.\n• Slightly bend the bottom leg for balance and keep your body in one straight line.\n• Point toes forward and avoid rolling the hip backward.'
    },
    st_p_sidolyft_h: {
      name: 'Side-Lying Leg Lift – Right',
      skipLabel: 'Bodyweight A: Side-lying leg lift (left + right)',
      pushText: 'LIFT',
      instruction: 'Lie on your side with your right leg on top. Lift the straight top leg 8–12 inches (3 sec) and lower slowly (3 sec). Keep your pelvis steady.',
      hardInstruction: 'Lie on your side with your right leg on top. Lift the straight leg, hold completely still for 2 sec at the top, and lower slowly (3 sec).',
      details: 'Outer hip and pelvic stability.\n• Slightly bend the bottom leg for balance and keep your body in one straight line.\n• Point toes forward and avoid rolling the hip backward.'
    },
    st_p_pilates: {
      name: 'Pilates Hold',
      skipLabel: 'Bodyweight A: Pilates hold',
      instruction: 'Lie on your back with knees bent and feet on the floor. Gently lift your shoulder blades off the mat, reach hands toward your feet, and HOLD for 10 sec while breathing evenly.',
      hardInstruction: 'Lie on your back with knees bent. Lift your shoulder blades steadily, reach hands farther toward your feet, and HOLD core tension for 10 sec without straining your neck.',
      details: 'Abdominal and deep core muscles.\n• Imagine holding a small apple between your chin and chest to keep your neck comfortable.\n• Keep elbows slightly bent and breathe smoothly throughout.'
    },
    st_p_plankan: {
      name: 'Plank',
      skipLabel: 'Bodyweight A: Plank',
      instruction: 'Support yourself on forearms and knees, body straight from knees to shoulders. Hold the position and breathe steadily.',
      hardInstruction: 'Support yourself on forearms and toes, body straight from heels to shoulders. Hold the position and breathe steadily.',
      details: 'Core stability.\n• Elbows directly under shoulders, gaze slightly past your fingers for a neutral neck.\n• Gently draw navel in so hips do not sag — drop to knees if lower back takes over.'
    },
    st_p_benspark: {
      name: 'Seated Leg Kicks with Hold',
      skipLabel: 'Bodyweight A: Seated leg kicks',
      pushText: 'EXTEND & HOLD',
      instruction: 'Sit tall on a sturdy chair (or exercise ball) with arms down at your sides. Extend one leg straight and HOLD for 3 sec, then control back (2 sec). Alternate legs each rep.',
      hardInstruction: 'Sit tall on a sturdy chair (or exercise ball) with arms crossed over your chest. Extend one leg straight and HOLD for 3 sec, then control back (2 sec). Alternate legs each rep.',
      details: 'Quadriceps and seated trunk control.\n• Keep hips and knees at ~90°, lightly brace your core, and keep shoulders relaxed.\n• Extend smoothly without snapping the knee.'
    },
    st_p_vadpress_a: {
      name: 'Seated Calf Raise (Bodyweight)',
      skipLabel: 'Bodyweight A: Seated calf raise',
      pushText: 'PRESS UP',
      instruction: 'Sit tall on a sturdy chair with feet flat on the floor. Press up high onto your toes (2 sec) and lower slowly (3 sec).',
      hardInstruction: 'Sit tall on a sturdy chair and apply light, steady downward hand pressure on your knees for resistance. Press up onto toes (2 sec) and lower slowly (3 sec).',
      details: 'Calf muscle (soleus) — lower-leg strength work with no equipment.\n• Feet hip-width directly under knees, press over the balls of your feet and lower with control.\n• Stay seated briefly afterward and stand up slowly.'
    },
    st_p_raka_ben_v: {
      name: 'Straight Leg Raise – Left',
      skipLabel: 'Bodyweight B: Straight leg raise (left + right)',
      pushText: 'LIFT',
      instruction: 'Lie on your back with your right leg bent. Engage your thigh, lift your straight left leg to knee height (3 sec), and lower slowly (3 sec).',
      hardInstruction: 'Prop yourself up on your elbows/forearms with your right leg bent. Lift your straight left leg to knee height (3 sec) and lower slowly (3 sec).',
      details: 'Quads and hip flexors.\n• Lift only to the height of the bent knee and keep hips grounded.\n• Propped-on-elbows progression adds challenge without ankle weights.'
    },
    st_p_raka_ben_h: {
      name: 'Straight Leg Raise – Right',
      skipLabel: 'Bodyweight B: Straight leg raise (left + right)',
      pushText: 'LIFT',
      instruction: 'Lie on your back with your left leg bent. Engage your thigh, lift your straight right leg to knee height (3 sec), and lower slowly (3 sec).',
      hardInstruction: 'Prop yourself up on your elbows/forearms with your left leg bent. Lift your straight right leg to knee height (3 sec) and lower slowly (3 sec).',
      details: 'Quads and hip flexors.\n• Lift only to the height of the bent knee and keep hips grounded.\n• Propped-on-elbows progression adds challenge without ankle weights.'
    },
    st_p_crunch: {
      name: 'Abdominal Crunch',
      skipLabel: 'Bodyweight B: Crunches',
      pushText: 'LIFT',
      instruction: 'Lie on your back with knees bent and arms crossed over your chest. Lift your shoulder blades (2 sec) and lower with control (3 sec).',
      hardInstruction: 'Lie on your back with hands lightly behind your head (do not pull on neck). Lift your shoulder blades (2 sec) and lower slowly (3 sec).',
      details: 'Abdominal muscles.\n• Lifting just your shoulder blades off the floor while keeping lower back down is enough.\n• Keep chin off your chest and exhale as you lift.'
    },
    st_p_mussla_v: {
      name: 'Clamshell (Bodyweight) – Left',
      skipLabel: 'Bodyweight B: Clamshell (left + right)',
      pushText: 'OPEN',
      instruction: 'Lie on your side with knees bent and heels together (left on top). Open the top knee (2 sec) without twisting your hips, lower with control (2 sec).',
      hardInstruction: 'Lie on your side with knees bent (left on top). Open the top knee, pause firmly at the top squeezing your glute, and lower slowly (2 sec).',
      details: 'Outer hip and glutes.\n• Bend hips ~45° with heels aligned with your spine.\n• Keep pelvis completely still without rolling backward.'
    },
    st_p_mussla_h: {
      name: 'Clamshell (Bodyweight) – Right',
      skipLabel: 'Bodyweight B: Clamshell (left + right)',
      pushText: 'OPEN',
      instruction: 'Lie on your side with knees bent and heels together (right on top). Open the top knee (2 sec) without twisting your hips, lower with control (2 sec).',
      hardInstruction: 'Lie on your side with knees bent (right on top). Open the top knee, pause firmly at the top squeezing your glute, and lower slowly (2 sec).',
      details: 'Outer hip and glutes.\n• Bend hips ~45° with heels aligned with your spine.\n• Keep pelvis completely still without rolling backward.'
    },
    st_p_ryggextension: {
      name: 'Back Extension',
      skipLabel: 'Bodyweight B: Back extension',
      pushText: 'LIFT',
      instruction: 'Lie face down with arms at your sides. Lift your chest slightly off the floor (2 sec) and lower slowly (2 sec).',
      hardInstruction: 'Lie face down with arms at your sides. Lift your chest, hold 2 sec at the top, and lower slowly (2 sec).',
      details: 'Back extensors and postural muscles.\n• Keep feet and hips resting on the floor, gaze straight down, shoulders gently back.\n• A small, controlled lift is enough — lower if you feel pinching in the lower back.'
    },
    st_p_sidoplanka_v: {
      name: 'Side Plank – Left',
      skipLabel: 'Bodyweight B: Side plank (left + right)',
      instruction: 'Lie on your left side with elbow directly under your shoulder and knees bent. Lift your hips into a straight line from knees to shoulder and hold.',
      hardInstruction: 'Lie on your left side with legs straight and elbow directly under your shoulder. Lift your hips into a straight line from feet to shoulder and hold.',
      details: 'Lateral core and hip stability.\n• Keep your head in line with your spine and breathe evenly throughout.\n• Drop to knees if your shoulder or lower back fatigues.'
    },
    st_p_sidoplanka_h: {
      name: 'Side Plank – Right',
      skipLabel: 'Bodyweight B: Side plank (left + right)',
      instruction: 'Lie on your right side with elbow directly under your shoulder and knees bent. Lift your hips into a straight line from knees to shoulder and hold.',
      hardInstruction: 'Lie on your right side with legs straight and elbow directly under your shoulder. Lift your hips into a straight line from feet to shoulder and hold.',
      details: 'Lateral core and hip stability.\n• Keep your head in line with your spine and breathe evenly throughout.\n• Drop to knees if your shoulder or lower back fatigues.'
    },
    st_p_marsch: {
      name: 'Seated Marches',
      skipLabel: 'Bodyweight B: Seated marches',
      instruction: 'Sit tall on a sturdy chair (or exercise ball) with arms down at your sides. Slowly alternate lifting one knee up and lowering it while keeping tall posture.',
      hardInstruction: 'Sit tall on a sturdy chair (or exercise ball) with arms crossed over your chest. Slowly alternate lifting one knee without leaning back.',
      details: 'Hip flexors, thighs, and seated core stability.\n• Sit upright at 90° in hips and knees, gently brace your core, shoulders relaxed.\n• Smooth, controlled pace — never jerky.'
    },
    st_p_vadpress_b: {
      name: 'Seated Calf Raise (Bodyweight)',
      skipLabel: 'Bodyweight B: Seated calf raise',
      pushText: 'PRESS UP',
      instruction: 'Sit tall on a sturdy chair with feet flat on the floor. Press up high onto your toes (2 sec) and lower slowly (3 sec).',
      hardInstruction: 'Sit tall on a sturdy chair. Apply light hand pressure on your knees (or work one foot at a time) — press up onto toes (2 sec) and lower slowly (3 sec).',
      details: 'Calf muscle (soleus) — provides 2×/week calf training even in the equipment-free track.\n• Feet hip-width directly under knees, press over the balls of your feet and lower slowly all the way down.\n• Stay seated briefly afterward and stand up slowly.'
    },
    st_eq_vadpress_ligg: {
      name: 'Supine Band Calf Press',
      skipLabel: 'Equipment: Supine band calf press',
      pushText: 'PRESS',
      instruction: 'Lie on your back with a long resistance band looped around the balls of both feet and softly bent knees. Press your feet down (2 sec) and return slowly (3 sec).',
      hardInstruction: 'Lie on your back with a heavier resistance band (or one foot at a time) looped around the ball of your foot. Press down (2 sec) and return slowly (3 sec).',
      details: 'Calf muscles (gastrocnemius & soleus) — supine replacement for seated calf raises without upright load.\n• Hold the band securely near your hips with soft knees (do not lock).\n• Press smoothly through the ball of your foot and control the return.'
    },
    st_p_vadpump: {
      name: 'Supine Bridge Calf Raise',
      skipLabel: 'Bodyweight: Supine bridge calf raise',
      pushText: 'PRESS UP',
      instruction: 'Lie on your back with bent knees and lift your hips into a low bridge. Raise your heels high onto your toes (2 sec) and lower slowly (3 sec).',
      hardInstruction: 'Hold a steady bridge (or work one foot at a time). Press high onto your toes (2 sec), pause briefly at the top, and lower slowly (3 sec).',
      details: 'Calf muscle (soleus) — effective supine lower-leg strength work with no equipment.\n• Keep your hips steady in a low bridge while your heels lift and lower.\n• Press smoothly through the balls of your feet and control the lowering phase.'
    },
    st_a_benspark_band: {
      name: 'Seated Band Knee Extension',
      skipLabel: 'A: Seated knee extension (band)',
      pushText: 'EXTEND & HOLD',
      instruction: 'Sit tall on a sturdy chair with the band anchored low around your ankle. Extend one leg smoothly (3 sec) and control back (2 sec). Alternate legs each rep.',
      hardInstruction: 'Sit tall with a heavier band around your ankle. Extend one leg, hold 1 sec at the top, and control back (2 sec). Alternate legs each rep.',
      details: 'Quads and seated knee control.\n• Keep hips and knees at ~90°, lightly brace your core, and keep your spine tall.\n• Extend smoothly without locking the knee.'
    },
    st_p_skulderdrag: {
      name: 'Seated Scapular Pull (Bodyweight)',
      skipLabel: 'Bodyweight B: Scapular pull',
      pushText: 'PULL BACK',
      instruction: 'Sit tall on a sturdy chair with arms extended straight forward at shoulder height. Draw elbows straight back squeezing your shoulder blades together (3 sec), return smoothly (2 sec).',
      hardInstruction: 'Sit tall and hold your shoulder blades squeezed together for 2 sec at the back before slowly returning arms forward (2 sec).',
      details: 'Upper back, rear shoulders, and posture with no equipment.\n• Keep shoulders relaxed away from your ears.\n• Lightly brace your core so your lower back stays neutral.'
    },
    st_p_halglidning: {
      name: 'Supine Heel Slides (Hamstrings)',
      skipLabel: 'Bodyweight B: Supine heel slides',
      pushText: 'SLIDE OUT',
      instruction: 'Lie on your back with knees bent and socks (or a small towel) under your heels. Lift your hips slightly, smoothly slide heels forward (3 sec), and pull them back with control (3 sec).',
      hardInstruction: 'Lie on your back with hips lifted in a low bridge. Slide heels further forward (nearly straight legs, 3 sec) and draw them back without lowering your hips (3 sec).',
      details: 'Hamstrings and glutes with no equipment.\n• Keep your pelvis steady and avoid arching your lower back.\n• Start with a short range of motion and expand only while fully controlled.'
    },
    st_p_knastrack_ligg: {
      name: 'Supine Knee Extension Over Pillow',
      skipLabel: 'Bodyweight: Supine knee extension',
      pushText: 'EXTEND & HOLD',
      instruction: 'Lie on your back with a rolled pillow or towel under your knees. Extend one leg and HOLD for 3 sec, lower slowly (2 sec). Alternate legs each rep.',
      hardInstruction: 'Lie on your back with a pillow under your knees. Fully extend one leg, squeeze your quad and HOLD for 3 sec, lower slowly (2 sec). Alternate legs each rep.',
      details: 'Quadriceps — supine replacement for seated knee extensions.\n• Keep your thigh resting on the pillow and extend smoothly without snapping the knee.\n• Breathe steadily throughout the hold.'
    },
    st_p_ligg_skulderdrag: {
      name: 'Prone W-Pull (Upper Back)',
      skipLabel: 'Bodyweight: Prone W-pull',
      pushText: 'PULL BACK',
      instruction: 'Lie face down with your forehead resting on the mat or a folded towel and arms in a W shape. Lift elbows lightly and squeeze shoulder blades together (3 sec), lower gently (2 sec).',
      hardInstruction: 'Lie face down with arms in a W shape. Lift arms and shoulder blades, hold 2 sec at the top, and lower slowly (2 sec).',
      details: 'Upper back, rear shoulders, and posture while lying with no equipment.\n• Keep shoulders relaxed away from your ears and your neck neutral.\n• Let feet and hips rest on the floor.'
    },
    st_eq_band_pull: {
      name: 'Supine Band Pull-Apart (Upper Back)',
      skipLabel: 'Equipment: Supine band pull-apart',
      pushText: 'PULL APART',
      instruction: 'Lie on your back with knees bent and arms straight up toward the ceiling holding the band. Pull the band apart to the sides squeezing shoulder blades together (3 sec), control back (3 sec).',
      hardInstruction: 'Lie on your back with a heavier band between your hands. Pull the band wide toward the floor, squeeze shoulder blades together (3 sec), and control slowly back (3 sec).',
      details: 'Upper back and rear shoulders — supine replacement for seated rows.\n• Keep shoulders down away from your ears and elbows softly bent.\n• Shorten your grip on the band for more resistance.'
    },
    st_sp_knaboj: {
      name: 'Bodyweight Squat',
      skipLabel: 'Standing Bodyweight A: Squat',
      pushText: 'SQUAT & STAND',
      instruction: 'Stand hip-width apart with toes slightly turned out. Lower hips back and down (3 sec) with a flat back, press up smoothly (3 sec).',
      hardInstruction: 'Stand hip-width apart. Lower slowly until thighs are parallel to the floor, pause 1 sec at the bottom, and press up with control.',
      details: 'Quads, glutes, and hip control.\n• Keep weight balanced across your whole foot with knees tracking over toes.\n• Place a chair behind you for confidence or shorten depth if lightheaded.'
    },
    st_sp_armhavning: {
      name: 'Incline Chair Push-Up',
      skipLabel: 'Standing Bodyweight A: Incline push-up',
      pushText: 'PRESS',
      instruction: 'Place hands shoulder-width on a sturdy chair or bench. Straight body line — lower your chest toward the support (3 sec) and press up (3 sec).',
      hardInstruction: 'Use a lower support (e.g. sturdy step) or the floor. Keep your body straight, lower with control (3 sec), and press up (3 sec).',
      details: 'Chest, shoulders, triceps, and core stability.\n• Brace the chair firmly against a wall so it cannot slide.\n• Keep elbows at ~45° from your torso and brace your core so hips do not sag.'
    },
    st_sp_hoftfallning: {
      name: 'Standing Hip Hinge',
      skipLabel: 'Standing Bodyweight A: Hip hinge',
      pushText: 'HINGE & STAND',
      instruction: 'Stand hip-width apart with hands on hips and soft knees. Push hips back with a flat back (3 sec) and drive hips forward to stand (3 sec).',
      hardInstruction: 'Cross arms over your chest (or hands by ears). Hinge smoothly until you feel a mild hamstring stretch and squeeze glutes to stand.',
      details: 'Hamstrings, glutes, and back extensors.\n• Think of pushing your hips straight back rather than rounding your spine.\n• Keep gaze angled slightly forward-down for a neutral neck.'
    },
    st_sp_vadpress: {
      name: 'Standing Calf Raise (Supported)',
      skipLabel: 'Standing Bodyweight A: Calf raise',
      pushText: 'PRESS UP',
      instruction: 'Stand with light fingertip support on a chair back or wall. Rise high onto your toes (2 sec) and lower slowly (3 sec).',
      hardInstruction: 'Use light balance support and work one leg at a time (or use a slow 3 sec lowering). Press up (2 sec), lower slowly (3 sec).',
      details: 'Calves and lower-leg strength.\n• Press straight over the balls of your feet without rolling outward.\n• Soft knees and steady breathing.'
    },
    st_sp_utfall_v: {
      name: 'Split Squat (Bodyweight) – Left',
      skipLabel: 'Standing Bodyweight B: Split squat (left + right)',
      pushText: 'LOWER & UP',
      instruction: 'Stand in a split stance with your left foot forward and right back. Lower straight down with an upright torso (3 sec) and press up through the front foot (3 sec).',
      hardInstruction: 'Split stance with left foot forward. Lower deeper until the back knee nearly hovers above the mat, pause briefly, and press up smoothly.',
      details: 'Quads, glutes, and single-leg balance.\n• Use light hand support on a wall or chair as needed.\n• Keep front knee aligned over toes.'
    },
    st_sp_utfall_h: {
      name: 'Split Squat (Bodyweight) – Right',
      skipLabel: 'Standing Bodyweight B: Split squat (left + right)',
      pushText: 'LOWER & UP',
      instruction: 'Stand in a split stance with your right foot forward and left back. Lower straight down with an upright torso (3 sec) and press up through the front foot (3 sec).',
      hardInstruction: 'Split stance with right foot forward. Lower deeper until the back knee nearly hovers above the mat, pause briefly, and press up smoothly.',
      details: 'Quads, glutes, and single-leg balance.\n• Use light hand support on a wall or chair as needed.\n• Keep front knee aligned over toes.'
    },
    st_sp_skulderdrag: {
      name: 'Standing W-Pull (Upper Back)',
      skipLabel: 'Standing Bodyweight B: W-pull',
      pushText: 'PULL BACK',
      instruction: 'Stand hip-width with soft knees and arms angled forward at shoulder height. Draw elbows back and down into a W shape squeezing shoulder blades together (2 sec), return gently forward (3 sec).',
      hardInstruction: 'Stand hip-width. Draw elbows back into a W shape, hold shoulder blades together for 2 sec, and return slowly forward (3 sec).',
      details: 'Upper back, rear shoulders, and posture with no equipment — balances the push-up in Workout A.\n• Keep shoulders relaxed away from your ears and lightly brace your core so your lower back does not arch.'
    },
    st_sp_sidosteg_v: {
      name: 'Standing Hip Abduction – Left',
      skipLabel: 'Standing Bodyweight B: Hip abduction (left + right)',
      pushText: 'LIFT',
      instruction: 'Stand with light support on a chair back. Lift your left leg straight out to the side with toes forward (2 sec) and lower slowly (3 sec).',
      hardInstruction: 'Stand with light support on a chair back. Lift your left leg out to the side, pause 1 sec at the top, and lower slowly (3 sec).',
      details: 'Outer hip and single-leg stability (gluteus medius).\n• Keep torso upright without leaning sideways.\n• Soft knee on the standing leg.'
    },
    st_sp_sidosteg_h: {
      name: 'Standing Hip Abduction – Right',
      skipLabel: 'Standing Bodyweight B: Hip abduction (left + right)',
      pushText: 'LIFT',
      instruction: 'Stand with light support on a chair back. Lift your right leg straight out to the side with toes forward (2 sec) and lower slowly (3 sec).',
      hardInstruction: 'Stand with light support on a chair back. Lift your right leg out to the side, pause 1 sec at the top, and lower slowly (3 sec).',
      details: 'Outer hip and single-leg stability (gluteus medius).\n• Keep torso upright without leaning sideways.\n• Soft knee on the standing leg.'
    },
    st_sp_vadpress_b: {
      name: 'Standing Calf Raise (Bodyweight)',
      skipLabel: 'Standing Bodyweight B: Calf raise',
      pushText: 'PRESS UP',
      instruction: 'Stand with light fingertip support on a chair back or wall. Rise high onto your toes (2 sec) and lower slowly (3 sec).',
      hardInstruction: 'Work one leg at a time with light balance support, or pause 2 sec at the top before lowering slowly (3 sec).',
      details: '2×/week calf work in the standing bodyweight track.\n• Press smoothly over the balls of your feet and lower all the way down.'
    },
    st_se_knaboj: {
      name: 'Dumbbell Goblet Squat',
      skipLabel: 'Standing Equipment A: Goblet squat',
      pushText: 'SQUAT & STAND',
      instruction: 'Hold one dumbbell close to your chest. Lower hips back and down with a flat back (3 sec) and press up through your feet (3 sec).',
      hardInstruction: 'Hold a heavier dumbbell at your chest. Lower slowly (3 sec), pause 1 sec at the bottom, and press up with control.',
      details: 'Quads, glutes, and core stability.\n• Point elbows gently downward inside your knees at the bottom.\n• Keep heels grounded throughout.'
    },
    st_se_brostpress: {
      name: 'Standing Band Chest Press',
      skipLabel: 'Standing Equipment A: Chest press (band)',
      pushText: 'PRESS',
      instruction: 'Anchor the band behind you at chest height and stand in a small split stance. Press hands straight forward (3 sec) and control back (3 sec).',
      hardInstruction: 'Use a heavier band in a sturdy split stance. Press forward (3 sec) without arching your lower back and control back (3 sec).',
      details: 'Chest, shoulders, triceps, and core.\n• Lightly brace your abs so your lower back stays neutral.\n• Keep shoulders down and elbows ~45° from your sides.'
    },
    st_se_rdl: {
      name: 'Dumbbell Romanian Deadlift',
      skipLabel: 'Standing Equipment A: Romanian deadlift',
      pushText: 'HINGE & STAND',
      instruction: 'Hold dumbbells along your thighs with soft knees. Push hips back sliding weights along your legs with a flat back (3 sec). Stand tall (3 sec).',
      hardInstruction: 'Use heavier dumbbells. Keep your spine completely flat, reverse when you feel a gentle hamstring stretch, and drive hips forward.',
      details: 'Hamstrings, glutes, and back.\n• Keep weights close to your legs the entire way.\n• Neutral neck aligned with your torso.'
    },
    st_se_vadpress: {
      name: 'Standing Dumbbell Calf Raise',
      skipLabel: 'Standing Equipment A: Calf raise (dumbbells)',
      pushText: 'PRESS UP',
      instruction: 'Stand steadily holding dumbbells at your sides (or one dumbbell + hand support). Rise onto your toes (2 sec) and lower slowly (3 sec).',
      hardInstruction: 'Use heavier dumbbells (or one dumbbell and one leg at a time with support). Press up (2 sec) and lower slowly (3 sec).',
      details: 'Calves and grip strength.\n• Stand near a wall or chair if you prefer one hand for balance.'
    },
    st_se_utfall_v: {
      name: 'Dumbbell Split Squat – Left',
      skipLabel: 'Standing Equipment B: Split squat (left + right)',
      pushText: 'LOWER & UP',
      instruction: 'Stand in a split stance with dumbbells at your sides (left foot forward). Lower straight down (3 sec) and press up through the front foot (3 sec).',
      hardInstruction: 'Use heavier dumbbells with left foot forward. Lower deeply with an upright torso, pause briefly, and press up steadily.',
      details: 'Quads, glutes, and balance.\n• You can also hold one dumbbell and use the other hand on a support.\n• Keep front knee aligned over toes.'
    },
    st_se_utfall_h: {
      name: 'Dumbbell Split Squat – Right',
      skipLabel: 'Standing Equipment B: Split squat (left + right)',
      pushText: 'LOWER & UP',
      instruction: 'Stand in a split stance with dumbbells at your sides (right foot forward). Lower straight down (3 sec) and press up through the front foot (3 sec).',
      hardInstruction: 'Use heavier dumbbells with right foot forward. Lower deeply with an upright torso, pause briefly, and press up steadily.',
      details: 'Quads, glutes, and balance.\n• You can also hold one dumbbell and use the other hand on a support.\n• Keep front knee aligned over toes.'
    },
    st_se_rodd: {
      name: 'Standing Band Row',
      skipLabel: 'Standing Equipment B: Row (band)',
      pushText: 'PULL',
      instruction: 'Anchor the band in front of you at waist height. Stand with soft knees, pull elbows back squeezing shoulder blades together (3 sec), release slowly (3 sec).',
      hardInstruction: 'Use a heavier band and pause 1 sec with shoulder blades squeezed together before controlling back (3 sec).',
      details: 'Upper back, rear shoulders, and posture.\n• Keep shoulders relaxed away from ears and chest gently lifted.'
    },
    st_se_sidosteg_v: {
      name: 'Standing Loop-Band Hip Abduction – Left',
      skipLabel: 'Standing Equipment B: Loop-band abduction (left + right)',
      pushText: 'LIFT',
      instruction: 'Loop band around thighs or ankles with light chair support. Lift your left leg out to the side (2 sec) and control back (3 sec).',
      hardInstruction: 'Use a heavier loop band (lifting left leg). Keep pelvis level, pause 1 sec at the top, and control back (3 sec).',
      details: 'Outer hip and glutes (gluteus medius).\n• Keep toes pointing straight forward without leaning sideways.'
    },
    st_se_sidosteg_h: {
      name: 'Standing Loop-Band Hip Abduction – Right',
      skipLabel: 'Standing Equipment B: Loop-band abduction (left + right)',
      pushText: 'LIFT',
      instruction: 'Loop band around thighs or ankles with light chair support. Lift your right leg out to the side (2 sec) and control back (3 sec).',
      hardInstruction: 'Use a heavier loop band (lifting right leg). Keep pelvis level, pause 1 sec at the top, and control back (3 sec).',
      details: 'Outer hip and glutes (gluteus medius).\n• Keep toes pointing straight forward without leaning sideways.'
    },
    st_se_vadpress_b: {
      name: 'Standing Dumbbell Calf Raise',
      skipLabel: 'Standing Equipment B: Calf raise (dumbbells)',
      pushText: 'PRESS UP',
      instruction: 'Stand steadily holding dumbbells at your sides (or one dumbbell + support). Rise onto your toes (2 sec) and lower slowly (3 sec).',
      hardInstruction: 'Use heavier dumbbells or work one leg at a time with support. Press up (2 sec) and lower slowly (3 sec).',
      details: '2×/week calf training in the standing equipment track.\n• Press straight over the balls of your feet.'
    },
    gp_slide_v: {
      name: 'Side Slide – Left',
      instruction: 'Stand with support as needed. Slide your left foot out to the side with a straight leg and toes forward, soft standing knee. Pull back with light pressure into the floor.',
      details: 'Stop if you feel pain or dizziness. Adjust the dose in Settings or with your physiotherapist.'
    },
    gp_slide_h: {
      name: 'Side Slide – Right',
      instruction: 'Stand with support as needed. Slide your right foot out to the side with a straight leg and toes forward, soft standing knee. Pull back with light pressure into the floor.',
      details: 'Stop if you feel pain or dizziness. Adjust the dose in Settings or with your physiotherapist.'
    },
    gp_20: {
      name: 'Ankle Squeeze 20% – Warm-up',
      instruction: 'Lie with straight knees and a block between your ankles. Squeeze gently (~20% of max). Breathe normally.',
      details: 'Stop if you feel pain or dizziness. Adjust the dose in Settings or with your physiotherapist.'
    },
    gp_40: {
      name: 'Ankle Squeeze 40%',
      instruction: 'Lie with straight knees and a block between your ankles. Squeeze at ~40% of max. Relax completely during rest.',
      details: 'Stop if you feel pain or dizziness. Adjust the dose in Settings or with your physiotherapist.'
    },
    gp_60: {
      name: 'Ankle Squeeze 60%',
      instruction: 'Lie with straight knees and a block between your ankles. Squeeze at ~60% of max. Relax completely during rest.',
      details: 'Stop if you feel pain or dizziness. Adjust the dose in Settings or with your physiotherapist.'
    },
    gp_80: {
      name: 'Ankle Squeeze 80%',
      instruction: 'Lie with straight knees and a block between your ankles. Squeeze at ~80% of max for 5 seconds (3–5 reps). Relax completely during rest.',
      details: 'Stop if you feel pain or dizziness. Adjust the dose in Settings or with your physiotherapist.'
    }
  };

  var STRETCH_EN = {
    ham: { name: 'Hamstrings', instruction: 'Lie on your back with the other leg bent. Support behind your thigh and gently lift the leg with a soft knee. Light, pain-free stretch only.' },
    quad: { name: 'Quadriceps', instruction: 'Lie on your side with head support. Gently bring the top heel toward your glute without twisting the knee. Skip if uncomfortable.' },
    glute: { name: 'Glutes', instruction: 'Lie on your back with knees bent. Rest one ankle across the opposite thigh (figure-4) and gently draw the lower thigh toward you, or keep the foot on the floor. Adjust the angle so you feel it in the glute without pinching the groin.' },
    calf: { name: 'Calf', instruction: 'Sit with back support and a soft knee. Loop a towel around the ball of your foot and gently draw the foot toward you. Avoid forceful pulling.' },
    chest: { name: 'Chest & Shoulders', instruction: 'Lie on your back with knees bent. Rest your arms out to the sides on pillows at a comfortable height. Do not force shoulders to the floor.' },
    back: { name: 'Upper Back', instruction: 'Sit steadily with arms crossed. Gently rotate your upper body without moving your hips. Hold 5 s, rest 2 s. Avoid end-range.' }
  };

  var GROIN_LABEL_EN = {
    slideReps: 'Slides per side',
    slideSeconds: 'Seconds per slide',
    slideRest: 'Rest between slides',
    p20Reps: '20% – reps',
    p20Seconds: '20% – seconds',
    p20Rest: '20% – rest (s)',
    p40Reps: '40% – reps',
    p40Seconds: '40% – seconds',
    p40Rest: '40% – rest (s)',
    p60Reps: '60% – reps',
    p60Seconds: '60% – seconds',
    p60Rest: '60% – rest (s)',
    p80Reps: '80% – reps (3–5)',
    p80Seconds: '80% – seconds',
    p80Rest: '80% – rest (s)'
  };

  function txEquipment(name) {
    if (!isEn() || !name) return name;
    return EQUIPMENT_EN[name] || name;
  }

  function txPosture(p) {
    if (!isEn() || !p) return p;
    return POSTURE_EN[p] || p;
  }

  function txLevelLabel(level) {
    if (!isEn()) return (root.POTS && root.POTS.LEVEL_LABELS && root.POTS.LEVEL_LABELS[level]) || '';
    return LEVEL_EN[level] || '';
  }

  function txBandColor(band) {
    if (!band) return '';
    if (!isEn()) return band.label || '';
    return BAND_EN[band.id] || band.label || '';
  }

  function txCategory(cat, fallback) {
    if (!isEn()) return fallback || cat;
    return CATEGORY_EN[cat] || fallback || cat;
  }

  function txKind(kind, fallback) {
    if (!isEn()) return fallback || kind;
    return KIND_EN[kind] || fallback || kind;
  }

  function txZoneName(key, fallback) {
    if (!isEn()) return fallback || key;
    return ZONE_NAME_EN[key] || fallback || key;
  }

  function txActivity(act, fallback) {
    if (!isEn()) return fallback || act;
    return ACTIVITY_EN[act] || fallback || act;
  }

  function txPosition(pos, fallback) {
    if (!isEn()) return fallback || pos;
    return POSITION_EN[pos] || fallback || pos;
  }

  function txDayName(d) {
    if (!isEn() || !d) return d;
    return DAY_NAME_EN[d] || d;
  }

  function txStdZone(z) {
    if (!isEn() || !z) return z;
    var ov = STD_ZONE_EN[z.key];
    return ov ? Object.assign({}, z, ov) : z;
  }

  function txRpeGuide(list) {
    if (!isEn()) return list || [];
    return (list || []).map(function (item, i) {
      return RPE_GUIDE_EN[i] ? Object.assign({}, item, RPE_GUIDE_EN[i]) : item;
    });
  }

  function txGroinLabel(key, fallback) {
    if (!isEn()) return fallback || key;
    return GROIN_LABEL_EN[key] || fallback || key;
  }

  function txPass(pass) {
    if (!isEn() || !pass) return pass;
    var ov = PASS_EN[pass.id];
    if (!ov) return pass;
    return Object.assign({}, pass, ov);
  }

  function txPassName(name) {
    if (!isEn() || !name) return name;
    if (name === 'Styrka A (Kroppsvikt)' || name === 'CHOP Original A') return 'Strength A (Bodyweight)';
    if (name === 'Styrka B (Kroppsvikt)' || name === 'CHOP Original B') return 'Strength B (Bodyweight)';
    if (name === 'Styrka A (Redskap)' || name === 'CHOP Styrka A') return 'Strength A (Equipment)';
    if (name === 'Styrka B (Redskap)' || name === 'CHOP Styrka B') return 'Strength B (Equipment)';
    if (name === 'Stående A (Kroppsvikt)') return 'Standing A (Bodyweight)';
    if (name === 'Stående B (Kroppsvikt)') return 'Standing B (Bodyweight)';
    if (name === 'Stående A (Redskap)') return 'Standing A (Equipment)';
    if (name === 'Stående B (Redskap)') return 'Standing B (Equipment)';
    if (name === 'CHOP: Cykling') return 'Cardio: Cycling';
    if (name === 'CHOP: Rodd') return 'Cardio: Rowing';
    if (name === 'CHOP: Crosstrainer') return 'Cardio: Elliptical';
    if (name === 'CHOP: Gång') return 'Cardio: Walking';
    if (name === 'ADaPT: Cykling') return 'ADaPT: Cycling';
    if (name === 'ADaPT: Rodd') return 'ADaPT: Rowing';
    if (name === 'ADaPT: Crosstrainer') return 'ADaPT: Elliptical';
    if (name === 'ADaPT: Gång') return 'ADaPT: Walking';
    if (name === 'Pass LJ: Ljumske') return 'Groin Prep';
    if (name === 'Styrka') return 'Strength';
    if (name === 'Övrigt pass') return 'Other workout';
    var actMap = {
      Cykling: 'Cycling',
      Rodd: 'Rowing',
      Crosstrainer: 'Elliptical',
      'Gång': 'Walking'
    };
    var pm = /^(Basbyggare|Fri kondition):\s*(Cykling|Rodd|Crosstrainer|Gång)$/.exec(name);
    if (pm) return (pm[1] === 'Basbyggare' ? 'Base Builder: ' : 'Open Cardio: ') + actMap[pm[2]];
    var lm = /^(CHOP|ADaPT|Bas|Fri)\s+(Cykling|Rodd|Crosstrainer|Gång)$/.exec(name);
    if (lm) {
      var prefix = lm[1] === 'Bas' ? 'Base' : lm[1] === 'Fri' ? 'Open' : lm[1];
      return prefix + ' ' + actMap[lm[2]];
    }
    return name;
  }

  function txExercise(ex) {
    if (!isEn() || !ex) return ex;
    var ov = EXERCISES_EN[ex.id];
    var eq = ex.equipment ? (typeof ex.equipment === 'string'
      ? txEquipment(ex.equipment)
      : Object.assign({}, ex.equipment, { name: txEquipment(ex.equipment.name) })) : ex.equipment;
    if (!ov) {
      if (eq !== ex.equipment || ex.posture) {
        return Object.assign({}, ex, { equipment: eq, posture: txPosture(ex.posture) });
      }
      return ex;
    }
    var useHard = !!(ex._hard || (ex.hardInstruction && ex.instruction === ex.hardInstruction));
    var next = Object.assign({}, ex, {
      name: ov.name || ex.name,
      skipLabel: ov.skipLabel || ex.skipLabel,
      pushText: ov.pushText || ex.pushText,
      instruction: (useHard && ov.hardInstruction) ? ov.hardInstruction : (ov.instruction || ex.instruction),
      hardInstruction: ov.hardInstruction || ex.hardInstruction,
      details: ov.details || ex.details,
      posture: txPosture(ex.posture),
      equipment: eq
    });
    return next;
  }

  function txRoutineTitle(title) {
    if (!isEn() || !title) return title;
    if (title === 'Ljumske – förberedelse') return 'Groin – Preparation';
    if (title.indexOf('Stretch efter ') === 0) {
      return 'Stretch after ' + txPassName(title.slice('Stretch efter '.length));
    }
    if (title.indexOf('Lugn uppvärmning') === 0) {
      return title.replace('Lugn uppvärmning', 'Easy warm-up');
    }
    return title;
  }

  function txStage(stage) {
    if (!isEn() || !stage) return stage;
    var name = stage.name || '';
    var instruction = stage.instruction || '';
    var posture = txPosture(stage.posture);

    if (name === 'Avsluta lugnt') {
      return Object.assign({}, stage, {
        name: 'Finish calmly',
        instruction: 'Rest comfortably with support. Stand up gradually and slowly when you feel ready. Stop and get help if you feel dizzy or in pain.',
        posture: posture
      });
    }
    if (name === 'Släpp sträckningen') {
      return Object.assign({}, stage, {
        name: 'Release the stretch',
        instruction: instruction.indexOf('mitten') >= 0
          ? 'Return smoothly to center and relax.'
          : 'Relax completely. Breathe normally and change position calmly.',
        posture: posture
      });
    }
    if (name === 'Slappna av helt') {
      return Object.assign({}, stage, {
        name: 'Relax completely',
        instruction: 'Release all tension. Breathe calmly. Only continue if it feels comfortable.',
        posture: posture
      });
    }
    if (stage.stretchKey && STRETCH_EN[stage.stretchKey]) {
      var st = STRETCH_EN[stage.stretchKey];
      var sideTxt = stage.side === 'left' ? ' – Left' : stage.side === 'right' ? ' – Right' : '';
      var repMatch = name.match(/ · (\d+\/\d+)$/);
      var repTxt = repMatch ? ' · ' + repMatch[1] : '';
      var isPrep = name.indexOf('Gör dig redo: ') === 0;
      var newName = (isPrep ? 'Get ready: ' : '') + st.name + sideTxt + repTxt;
      var newInst = stage.transition ? ('Gently release the stretch and move to the next position. ' + st.instruction) : st.instruction;
      return Object.assign({}, stage, { name: newName, instruction: newInst, posture: posture });
    }
    if (stage.exerciseId && EXERCISES_EN[stage.exerciseId]) {
      var gx = EXERCISES_EN[stage.exerciseId];
      var isPrepG = name.indexOf('Gör dig redo: ') === 0;
      var slideOut = name.indexOf(' · glid ut · ') >= 0;
      var slideIn = name.indexOf(' · dra in · ') >= 0;
      var repM = name.match(/ · (\d+\/\d+)$/);
      var repS = repM ? ' · ' + repM[1] : '';
      var outName = isPrepG ? ('Get ready: ' + gx.name)
        : slideOut ? (gx.name + ' · slide out' + repS)
        : slideIn ? (gx.name + ' · pull in' + repS)
        : (gx.name + repS);
      var outInst = slideIn
        ? 'Press your foot lightly into the floor and pull back with control. Keep the standing knee soft and use a comfortable range.'
        : gx.instruction;
      return Object.assign({}, stage, { name: outName, instruction: outInst, posture: posture });
    }
    if (name.indexOf('Lugn uppvärmning') === 0 || name.indexOf('Uppvärmning') === 0) {
      return Object.assign({}, stage, {
        name: name.replace('Lugn uppvärmning', 'Easy warm-up').replace('Uppvärmning', 'Warm-up'),
        instruction: 'Start calmly at low effort (RPE 2–3) before the main CHOP workout.',
        posture: posture
      });
    }
    return Object.assign({}, stage, { posture: posture });
  }

  function txStepLabel(label) {
    if (!isEn() || !label) return label;
    if (label === 'SLÄPP OCH BYT') return 'RELEASE & SWITCH';
    if (label === 'GÖR DIG REDO') return 'GET READY';
    if (label === 'VILA') return 'REST';
    if (label === 'HÅLL') return 'HOLD';
    if (label === 'GLID UT') return 'SLIDE OUT';
    if (label === 'DRA IN') return 'PULL IN';
    return label;
  }

  function txHrContext(label) {
    if (!isEn() || !label) return label;
    var s = String(label);
    if (s.indexOf('Vila → ') === 0) return 'Rest → ' + s.slice('Vila → '.length);
    if (s === 'Vila') return 'Rest';
    return s
      .replace(' · Vila efter set ', ' · Rest after set ')
      .replace(' · Redo (Set ', ' · Ready (Set ');
  }

  var CHOP_MONTH_EN = {
    1: { title: 'Supine/recumbent start', text: 'Short Base Pace blocks with active rest. Start fully supine or reclined — shorten warm-up/cool-down if needed.' },
    2: { title: 'Longer Base Pace', text: 'Three blocks, then longer continuous Base Pace (up to 28 min) in a supine or recumbent position.' },
    3: { title: '30 min + first MSS', text: '30 min Base Pace and your first MSS workouts with recovery the next day. Shorten MSS or stick to Base Pace if it triggers a flare.' },
    4: { title: 'Step toward upright bike', text: 'Try an upright bike when your body feels ready — or stay recumbent / split the session between modes. Longer sessions and more MSS.' },
    5: { title: 'Upright training at your pace', text: 'Upright bike or walking/elliptical as tolerated — otherwise stay in Mode 1 or 2. Up to 60 min Base Pace.' },
    6: { title: 'Intervals (optional step-up)', text: '1-minute intervals (3–5 reps) introduced. Start seated/recumbent and use Base Pace instead if high intensity triggers flares.' },
    7: { title: '2-minute intervals', text: '5×2 min intervals, 60 min Base Pace and 40 min MSS. Adjust posture and intensity to how you feel.' },
    8: { title: 'Longer intervals & maintenance', text: 'Up to 10×2 and 5×3 min intervals. Long-term maintenance in the posture and pace you tolerate.' }
  };

  var CHOP_MODE_EN = {
    '1': { label: 'Mode 1', text: 'Supine or reclined – recumbent bike, supine cycling, swimming (or rowing/seated stepper if sitting is well tolerated)' },
    '2': { label: 'Mode 2', text: 'Upright bike – stay in Mode 1 or split the session if you are not ready yet' },
    '3': { label: 'Mode 3', text: 'Flat treadmill walking or elliptical (stationary arms first) – staying on an upright or recumbent bike is completely fine' },
    '4': { label: 'Mode 4', text: 'Incline treadmill walking, elliptical with arms — jogging only after incline/arms are tolerated without symptom flare' },
    '1 or 2': { label: 'Mode 1 or 2', text: 'Recumbent or upright bike – pick based on how you feel today' },
    '1-2': { label: 'Mode 1–2', text: 'Recumbent or upright bike – pick based on how you feel today' },
    '2 or 3': { label: 'Mode 2 or 3', text: 'Upright bike (or walking/elliptical) – Mode 1 is always fine if needed' },
    '2-3': { label: 'Mode 2–3', text: 'Upright bike (or walking/elliptical) – Mode 1 is always fine if needed' },
    'any': { label: 'Any mode', text: 'Progress toward upright exercise (Mode 3 → Mode 4: elliptical with arms / incline, jogging only when tolerated). Intervals: start on a recumbent/upright bike, rower, or elliptical.' }
  };

  var POSTURE_TRANSITION_GUIDE_EN = {
    title: 'Not ready for seated or upright yet?',
    intro: 'Moving from supine/recumbent to seated and upright is a well-known bottleneck in CHOP. Treat the calendar as a guide — change posture based on your symptoms, not the date.',
    readyTitle: 'Signs you may be ready',
    ready: 'You tolerate your current posture consistently (at least 3 sessions/week) without growing dizziness or a noticeable symptom crash the next day.',
    optionsTitle: 'If you are not ready — pick what fits today',
    options: [
      { title: 'Stay in Mode 1', text: 'Keep doing the schedule supine or reclined (recumbent). You still get the full cardiovascular benefit.' },
      { title: 'Split the session', text: 'Try 5–10 min upright/seated and finish the rest recumbent, or start with just 1 upright session per week.' },
      { title: 'Pace by RPE, not HR alone', text: 'Resting heart rate rises naturally when sitting upright. Lower the resistance and lean on RPE/the talk test during the transition.' },
      { title: 'Repeat a week or Month 3', text: 'Staying longer on a stage is not a setback — build a steady base first.' }
    ],
    pemNote: 'Important if you have PEM/ME symptoms: If you crash significantly 12–48 hours after a workout, do not push through. Scale back dose and posture and consult your doctor or physiotherapist.',
    afterNote: 'Post-session tip: Heart rate staying high after cool-down? Lie down for a few minutes with calm breathing (e.g. in Breathing & HRV).'
  };

  var EXPECTATIONS_GUIDE_EN = {
    title: 'Months 1–2: What to expect',
    intro: 'Many people find the first two months difficult — including increased fatigue. Clearer improvements usually come after 3–5 months of consistent training.',
    points: [
      { title: 'Heat & hydration', text: 'Train in a cool room, drink plenty of water (with electrolytes if helpful) before and during the session, and avoid hard workouts right after a large meal.' },
      { title: 'Rowing builds strong cardiac fitness', text: 'CHOP specifically highlights rowing as one of the best horizontal modes for strengthening the heart muscle — if sitting is tolerated.' },
      { title: 'Write down your goals', text: 'Jot down 2–3 everyday activities you want to get back to and revisit them during the tougher first weeks.' },
      { title: 'Check in for sudden new symptoms', text: 'If you experience sudden new or worsening symptoms (such as chest pain, fainting, or severe shortness of breath), stop and contact a doctor.' }
    ]
  };

  var CHOP_ZONE_EN = {
    warmup:       { name: 'Warm-up', short: 'WU', instruction: 'Start very easy with no resistance. Gradually increase so your heart rate approaches Base Pace by the end of the warm-up.' },
    base:         { name: 'Base Pace', short: 'BP', instruction: 'Steady, controlled pace. Keep your heart rate in the Base Pace zone for the entire block.' },
    active_rest:  { name: 'Active rest', short: 'Rest', instruction: 'Lower resistance and cadence, take a sip of water – but keep pedaling.' },
    mss:          { name: 'Maximal Steady State', short: 'MSS', instruction: 'Hard but steady. A pace you can just sustain for the full block. Plan calm recovery afterward (Recovery workout tomorrow in Months 3–5).' },
    race:         { name: 'Hard interval', short: 'RP', instruction: 'Increase resistance and cadence steadily toward the Race Pace zone. Stop immediately if you feel dizzy, faint, or have chest pain.' },
    interval_rest:{ name: 'Active rest', short: 'Rest', instruction: 'Drop resistance, slow down, hydrate – keep moving. Heart rate does not matter right now.' },
    cooldown:     { name: 'Cool-down', short: 'CD', instruction: 'Remove all resistance and slow down. It is normal for heart rate to drop slowly at first — never skip the cool-down.' },
    recovery:     { name: 'Recovery', short: 'REC', instruction: 'Easy, continuous movement. Keep your heart rate below the recovery limit.' }
  };

  var RPE_TEXT_EN = [
    [0, 2, 'Very light'], [3, 4, 'Light'], [5, 6, 'Somewhat hard'], [7, 8, 'Very hard'], [9, 10, 'Maximal']
  ];

  var DAY_SHORT_EN = { Sö: 'Sun', Må: 'Mon', Ti: 'Tue', On: 'Wed', To: 'Thu', Fr: 'Fri', Lö: 'Sat' };

  function txMonthInfo(month, fallback) {
    if (!isEn()) return fallback || {};
    return CHOP_MONTH_EN[month] || fallback || {};
  }

  function txModeInfo(mode, fallback) {
    if (!isEn()) return fallback || {};
    return CHOP_MODE_EN[mode] || fallback || {};
  }

  function txTransitionGuide(fallback) {
    if (!isEn()) return fallback || {};
    return POSTURE_TRANSITION_GUIDE_EN;
  }

  function txExpectationsGuide(fallback) {
    if (!isEn()) return fallback || {};
    return EXPECTATIONS_GUIDE_EN;
  }

  function txZoneInfo(key, fallback) {
    if (!isEn() || !fallback) return fallback || {};
    var ov = CHOP_ZONE_EN[key];
    return ov ? Object.assign({}, fallback, ov) : fallback;
  }

  function txRpeText(lo, hi, fallback) {
    if (!isEn()) return fallback || '';
    var a = RPE_TEXT_EN.find(function (r) { return lo >= r[0] && lo <= r[1]; });
    var b = RPE_TEXT_EN.find(function (r) { return hi >= r[0] && hi <= r[1]; });
    if (!a || !b) return fallback || '';
    return a === b ? a[2] : a[2] + ' – ' + b[2].toLowerCase();
  }

  function txDayShort(s) {
    if (!isEn() || !s) return s;
    return DAY_SHORT_EN[s] || s;
  }

  function txDescribeDay(day, fallback) {
    if (!isEn() || !day) return fallback || '';
    if (day.rest) return 'Rest day';
    var parts = [];
    if (day.cardio) {
      var c = day.cardio;
      var main = c.segments.filter(function (s) { return s.zone !== 'warmup' && s.zone !== 'cooldown'; });
      var txt;
      if (c.kind === 'interval') {
        var r = c.segments.find(function (s) { return s.zone === 'race'; });
        txt = r.reps + '×' + r.minutes + ' min intervals';
      } else if (c.kind === 'recovery') {
        txt = c.totalMin + ' min Recovery';
      } else {
        txt = main.map(function (s) {
          var z = CHOP_ZONE_EN[s.zone];
          return s.minutes + ' ' + (z ? z.short : s.zone);
        }).join(' · ');
      }
      parts.push(txt);
    }
    if (day.strength) parts.push('Strength');
    return parts.join(' + ');
  }

  // Initiera <html lang="...">
  try {
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.lang = getLang();
    }
  } catch (e) {}

  function txDifficultyTag(tag) {
    if (!isEn() || !tag || typeof tag !== 'string') return tag;
    if (tag === 'ADaPT Förfas') return 'ADaPT Preconditioning';
    var m = /^ADaPT Steg (\d+)$/.exec(tag);
    if (m) return 'ADaPT Stage ' + m[1];
    if (tag === 'Tillbakalutad') return 'Recumbent';
    if (tag === 'Upprätt') return 'Upright';
    if (tag === 'Intervaller') return 'Intervals';
    if (tag === 'Återhämtning') return 'Recovery';
    m = /^Månad (\d+)$/.exec(tag);
    if (m) return 'Month ' + m[1];
    m = /^Nivå (\d+)\/(\d+)(?: · (.+))?$/.exec(tag);
    if (m) return 'Level ' + m[1] + '/' + m[2] + (m[3] ? ' · ' + (LEVEL_EN[Number(m[1])] || m[3]) : '');
    m = /^(\d+) varv$/.exec(tag);
    if (m) return m[1] + ' rounds';
    return tag;
  }

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    PUBLIC_LANGS: PUBLIC_LANGS,
    getLang: getLang,
    isEn: isEn,
    locale: locale,
    setLang: setLang,
    t: t,
    txEquipment: txEquipment,
    txPosture: txPosture,
    txLevelLabel: txLevelLabel,
    txBandColor: txBandColor,
    txCategory: txCategory,
    txKind: txKind,
    txZoneName: txZoneName,
    txActivity: txActivity,
    txPosition: txPosition,
    txDayName: txDayName,
    txDayShort: txDayShort,
    txStdZone: txStdZone,
    txRpeGuide: txRpeGuide,
    txRpeText: txRpeText,
    txMonthInfo: txMonthInfo,
    txModeInfo: txModeInfo,
    txTransitionGuide: txTransitionGuide,
    txExpectationsGuide: txExpectationsGuide,
    txZoneInfo: txZoneInfo,
    txDescribeDay: txDescribeDay,
    txGroinLabel: txGroinLabel,
    txPass: txPass,
    txPassName: txPassName,
    txExercise: txExercise,
    txRoutineTitle: txRoutineTitle,
    txStage: txStage,
    txStepLabel: txStepLabel,
    txHrContext: txHrContext,
    txDifficultyTag: txDifficultyTag
  };

  root.I18N = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
