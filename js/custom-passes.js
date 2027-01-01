/*
 * Egna rehabpass + AI-import från fysiopapper (window.CustomPasses).
 * Ren JS utan beroenden, körs även i Node (tests/custom-passes.test.js).
 */
(function (root) {
  'use strict';

  var GEMINI_KEY_STORAGE = 'pots_gemini_key_v1';
  var GEMINI_MODEL = 'gemini-3.8-flash';
  var GEMINI_MODELS = [GEMINI_MODEL, 'gemini-3.5-flash-lite', 'gemini-3.7-flash', 'gemini-3.6-flash'];
  var GEMINI_IMAGE_MODELS = ['gemini-3.1-flash-lite-image', 'gemini-3.1-flash-image'];
  var MAX_EXERCISES = 30;

  var AI_PROMPT = [
    'Läs av rehabövningarna på bilden/texten och svara ENDAST med giltig JSON (inga förklaringar utanför JSON-blocket).',
    'Använd exakt detta format på svenska:',
    '```json',
    '{',
    '  "name": "Kort passnamn, t.ex. Fysio · Knä & Höft",',
    '  "subtitle": "Kort undertitel, t.ex. Fysioterapeutens program",',
    '  "setRest": 30,',
    '  "exRest": 45,',
    '  "exercises": [',
    '    {',
    '      "name": "Övningsnamn",',
    '      "sets": 3,',
    '      "reps": 10,',
    '      "durationSec": 5,',
    '      "brakeTime": 0,',
    '      "pushText": "",',
    '      "side": "none",',
    '      "posture": "Liggande",',
    '      "instruction": "Kort, tydlig instruktion (max 120 tecken)"',
    '    }',
    '  ]',
    '}',
    '```',
    'Regler:',
    '- "side": "both" om övningen görs på båda sidor/ben/armar en i taget, "left" om bara vänster, "right" om bara höger, annars "none".',
    '- "durationSec": sekunder per repetition (t.ex. 4–6 för vanlig styrka, eller exakt hålltid vid statisk övning/stretch där reps kan vara 1 eller antal håll).',
    '- "brakeTime": antal sekunder i slutet av varje repetition som är långsam bromsfas/excentrisk fas (måste vara mindre än durationSec, annars 0). T.ex. 3 på en 6 s övning med långsam återgång, eller 0 vid statiskt håll/stretch.',
    '- "pushText": kort kommando på 1–2 ord för startfasen när brakeTime > 0 (t.ex. "PRESSA", "DRA", "LYFT"), annars "".',
    '- "posture": "Liggande", "Sittande", "Stående" eller "".',
    '- Om set eller reps anges som intervall (t.ex. 8–12), välj mitten/lägre säkra värdet (t.ex. 10).',
    '- Integritet (VIKTIGT): Ignorera och utelämna ALLTID alla personuppgifter och känsliga uppgifter om sådana råkar synas i bilden/texten (t.ex. patientnamn, personnummer, diagnoser, journalanteckningar, kontaktuppgifter, QR-koder samt namn på läkare, fysioterapeut eller klinik). Ta ALDRIG med sådana uppgifter i passnamn, undertitel eller övningsinstruktioner — extrahera enbart neutrala övningsnamn, set, reps och tider.'
  ].join('\n');

  var AI_PROMPT_EN = [
    'Read the rehab exercises in the image/text and reply ONLY with valid JSON (no explanations outside the JSON block).',
    'Use this exact format in English:',
    '```json',
    '{',
    '  "name": "Short workout name, e.g. Physio · Knee & Hip",',
    '  "subtitle": "Short subtitle, e.g. Physiotherapist program",',
    '  "setRest": 30,',
    '  "exRest": 45,',
    '  "exercises": [',
    '    {',
    '      "name": "Exercise name",',
    '      "sets": 3,',
    '      "reps": 10,',
    '      "durationSec": 5,',
    '      "brakeTime": 0,',
    '      "pushText": "",',
    '      "side": "none",',
    '      "posture": "Lying",',
    '      "instruction": "Short, clear instruction (max 120 characters)"',
    '    }',
    '  ]',
    '}',
    '```',
    'Rules:',
    '- "side": "both" if done on both sides/legs/arms one at a time, "left" if left only, "right" if right only, otherwise "none".',
    '- "durationSec": seconds per repetition (e.g. 4–6 for standard strength, or exact hold time for static holds/stretches where reps may be 1 or number of holds).',
    '- "brakeTime": seconds at the end of each rep spent on a slow eccentric/lowering phase (must be less than durationSec, otherwise 0). E.g. 3 on a 6 s exercise with slow return, or 0 for static holds/stretches.',
    '- "pushText": short 1–2 word cue for the active phase when brakeTime > 0 (e.g. "PRESS", "PULL", "LIFT"), otherwise "".',
    '- "posture": "Lying", "Seated", "Standing", or "".',
    '- If sets or reps are given as a range (e.g. 8–12), pick the middle/lower safe value (e.g. 10).',
    '- Privacy (IMPORTANT): ALWAYS ignore and omit any personal or sensitive information if accidentally visible in the image/text (e.g. patient name, ID numbers, diagnoses, clinical notes, contact details, QR codes, or doctor/physiotherapist/clinic names). NEVER include such details in the workout name, subtitle, or exercise instructions — extract only neutral exercise names, sets, reps, and timings.'
  ].join('\n');

  function getAiPrompt(lang) {
    var l = lang || (root && root.I18N && root.I18N.getLang ? root.I18N.getLang() : 'sv');
    return l === 'en' ? AI_PROMPT_EN : AI_PROMPT;
  }

  function clampInt(val, min, max, fallback) {
    var n = Math.round(Number(val));
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  function normalizeSide(raw) {
    var s = String(raw || '').trim().toLowerCase();
    if (s === 'both' || s === 'båda' || s === 'bada' || s === 'bilateral' || s === 'varje sida' || s === 'v+h') return 'both';
    if (s === 'left' || s === 'vänster' || s === 'vanster' || s === 'v') return 'left';
    if (s === 'right' || s === 'höger' || s === 'hoger' || s === 'h') return 'right';
    return 'none';
  }

  function normalizePosture(raw) {
    var s = String(raw || '').trim().toLowerCase();
    if (!s) return '';
    if (s.indexOf('ligg') >= 0 || s.indexOf('rygg') >= 0 || s.indexOf('mage') >= 0 || s.indexOf('sido') >= 0 || s.indexOf('supine') >= 0) return 'Liggande';
    if (s.indexOf('sitt') >= 0 || s.indexOf('seat') >= 0) return 'Sittande';
    if (s.indexOf('stå') >= 0 || s.indexOf('sta') >= 0 || s.indexOf('stand') >= 0) return 'Stående';
    return String(raw).trim().slice(0, 24);
  }

  function makeId(prefix) {
    return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
  }

  function sanitizeMediaUrlCompat(raw, opts) {
    if (root && root.POTS && typeof root.POTS.sanitizeMediaUrl === 'function') {
      return root.POTS.sanitizeMediaUrl(raw, opts);
    }
    if (typeof raw !== 'string') return '';
    var allowHttps = !!(opts && opts.allowHttps === true);
    var clean = raw.trim();
    if (!clean || /[\u0000-\u001F\u007F]/.test(clean)) return '';
    if (/^assets\/[A-Za-z0-9._\/-]+$/.test(clean) && clean.indexOf('..') === -1) return clean;
    if (/^data:image\/(?:png|jpeg|jpg|gif|webp|avif);base64,[A-Za-z0-9+\/=]+$/i.test(clean)) {
      return clean.length <= 2 * 1024 * 1024 ? clean : '';
    }
    if (/^data:image\/svg\+xml/i.test(clean)) {
      var commaIdx = clean.indexOf(',');
      if (commaIdx === -1) return '';
      var header = clean.slice(0, commaIdx);
      var body = clean.slice(commaIdx + 1);
      try {
        var decoded = /;base64$/i.test(header)
          ? (typeof atob === 'function' ? atob(body) : (typeof Buffer === 'function' ? Buffer.from(body, 'base64').toString('utf8') : ''))
          : decodeURIComponent(body);
        return sanitizeSvgToDataUrl(decoded);
      } catch (e) {
        return '';
      }
    }
    if (allowHttps && /^https:\/\//i.test(clean)) {
      try {
        var u = new URL(clean);
        if (u.protocol === 'https:' && !u.username && !u.password && u.hostname && (u.hostname.indexOf('.') !== -1 || u.hostname === 'localhost')) {
          return u.href;
        }
      } catch (e) {}
    }
    return '';
  }

  function redactErrText(errText, key) {
    var out = String(errText || '').trim();
    if (!out) return '';
    if (key) out = out.split(key).join('[REDACTED]');
    return out.length > 180 ? out.slice(0, 180) + '…' : out;
  }

  function normalizeExercise(raw, idx, passId, opts) {
    if (!raw || typeof raw !== 'object') return null;
    var name = String(raw.name || raw.namn || raw.title || raw.ovning || '').trim().slice(0, 80);
    if (!name) return null;
    var sets = clampInt(raw.sets != null ? raw.sets : raw.set, 1, 10, 3);
    var reps = clampInt(raw.reps != null ? raw.reps : (raw.repetitions != null ? raw.repetitions : raw.rep), 1, 60, 10);
    var durRaw = raw.durationSec != null ? raw.durationSec : (raw.duration != null ? raw.duration : (raw.holdSec != null ? raw.holdSec : (raw.sekunder != null ? raw.sekunder : raw.tid)));
    var durationSec = clampInt(durRaw, 2, 180, reps === 1 ? 30 : 5);
    var repPause = clampInt(raw.repPause, 0, 30, 0);
    var brakeRaw = raw.brakeTime != null ? raw.brakeTime : (raw.bromsfas != null ? raw.bromsfas : (raw.bromstid != null ? raw.bromstid : raw.broms));
    var brakeTime = clampInt(brakeRaw, 0, Math.max(0, durationSec - 1), 0);
    var pushText = String(raw.pushText || raw.startText || '').trim().toUpperCase().slice(0, 16);
    var side = normalizeSide(raw.side != null ? raw.side : raw.sida);
    var posture = normalizePosture(raw.posture != null ? raw.posture : raw.position);
    var instruction = String(raw.instruction || raw.instruktion || raw.description || raw.beskrivning || '').trim().slice(0, 220);
    var rawImg = typeof raw.image === 'string' ? raw.image.trim() : (typeof raw.gif === 'string' ? raw.gif.trim() : '');
    var image = sanitizeMediaUrlCompat(rawImg, { allowHttps: !!(opts && opts.allowHttps === true) });
    return {
      id: raw.id && typeof raw.id === 'string' ? raw.id : ('cpe_' + (passId || 'x') + '_' + idx),
      name: name,
      sets: sets,
      reps: reps,
      durationSec: durationSec,
      repPause: repPause,
      brakeTime: brakeTime,
      pushText: pushText,
      side: side,
      posture: posture,
      instruction: instruction,
      image: image
    };
  }

  function tr(sv, en) {
    return (root && root.I18N && root.I18N.isEn && root.I18N.isEn()) ? en : sv;
  }

  function normalizePass(raw, opts) {
    if (!raw || typeof raw !== 'object') throw new Error(tr('Ogiltigt passformat.', 'Invalid workout format.'));
    var list = Array.isArray(raw.exercises) ? raw.exercises : (Array.isArray(raw.ovningar) ? raw.ovningar : (Array.isArray(raw) ? raw : null));
    if (!list || !list.length) throw new Error(tr('Hittade inga övningar i svaret.', 'No exercises found in the response.'));
    var id = raw.id && typeof raw.id === 'string' ? raw.id : makeId('cp');
    var defaultName = tr('Eget pass', 'Custom workout');
    var defaultSub = tr('Eget program', 'Custom program');
    var name = String(raw.name || raw.passName || raw.namn || defaultName).trim().slice(0, 60) || defaultName;
    var subtitle = String(raw.subtitle || raw.undertitel || defaultSub).trim().slice(0, 60);
    var setRest = clampInt(raw.setRest, 5, 120, 30);
    var exRest = clampInt(raw.exRest, 5, 180, 45);
    var exercises = [];
    for (var i = 0; i < list.length && exercises.length < MAX_EXERCISES; i++) {
      var ex = normalizeExercise(list[i], exercises.length, id, opts);
      if (ex) exercises.push(ex);
    }
    if (!exercises.length) throw new Error(tr('Ingen av övningarna hade ett giltigt namn.', 'None of the exercises had a valid name.'));
    return {
      id: id,
      name: name,
      subtitle: subtitle,
      tag: 'EG',
      setRest: setRest,
      exRest: exRest,
      exercises: exercises,
      updatedAt: new Date().toISOString()
    };
  }

  function extractJsonString(text) {
    var s = String(text || '').trim();
    if (!s) throw new Error(tr('Klistra in svaret från AI-appen först.', 'Paste the response from your AI app first.'));
    var fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(s);
    if (fence && fence[1]) s = fence[1].trim();
    var firstObj = s.indexOf('{');
    var firstArr = s.indexOf('[');
    var start = -1, end = -1;
    if (firstObj !== -1 && (firstArr === -1 || firstObj < firstArr)) {
      start = firstObj;
      end = s.lastIndexOf('}');
    } else if (firstArr !== -1) {
      start = firstArr;
      end = s.lastIndexOf(']');
    }
    if (start === -1 || end === -1 || end <= start) {
      throw new Error(tr('Hittade ingen JSON i texten. Kontrollera att du kopierade hela svaret.', 'No JSON found in the text. Make sure you copied the full response.'));
    }
    return s.slice(start, end + 1);
  }

  function parseImportedPass(text) {
    var jsonStr = extractJsonString(text);
    var parsed;
    try {
      parsed = JSON.parse(jsonStr);
    } catch (e) {
      throw new Error(tr('Kunde inte läsa JSON-formatet. Be AI:n svara med enbart giltig JSON.', 'Could not parse the JSON format. Ask the AI to reply with valid JSON only.'));
    }
    if (Array.isArray(parsed)) parsed = { name: tr('Eget pass', 'Custom workout'), exercises: parsed };
    return normalizePass(parsed, { allowHttps: false });
  }

  function toWorkoutSpec(customPass) {
    var pass = normalizePass(customPass, { allowHttps: true });
    var ids = [];
    var exercisesMap = {};
    pass.exercises.forEach(function (ex, idx) {
      var baseId = ex.id || ('cpe_' + pass.id + '_' + idx);
      var baseObj = {
        sets: ex.sets,
        baseReps: ex.reps,
        baseDuration: ex.durationSec,
        repPause: ex.repPause || 0,
        fixedDose: true,
        type: 'custom',
        posture: ex.posture || undefined,
        instruction: ex.instruction || 'Utför övningen lugnt och kontrollerat.',
        gif: ex.image || ''
      };
      if (ex.brakeTime > 0 && ex.brakeTime < ex.durationSec) {
        baseObj.brakeTime = ex.brakeTime;
        if (ex.pushText) baseObj.pushText = ex.pushText;
      }
      if (ex.side === 'both') {
        var idV = baseId + '_v';
        var idH = baseId + '_h';
        ids.push(idV, idH);
        exercisesMap[idV] = Object.assign({ id: idV, name: ex.name + ' – vänster', skipKey: baseId, exitRest: pass.setRest }, baseObj);
        exercisesMap[idH] = Object.assign({ id: idH, name: ex.name + ' – höger', skipKey: baseId }, baseObj);
      } else {
        var suffix = ex.side === 'left' ? ' – vänster' : (ex.side === 'right' ? ' – höger' : '');
        ids.push(baseId);
        exercisesMap[baseId] = Object.assign({ id: baseId, name: ex.name + suffix }, baseObj);
      }
    });

    var rest = { setRest: pass.setRest, exRest: pass.exRest };
    var estimatedMinutes = 1;
    if (root.POTS && typeof root.POTS.estimateMinutes === 'function') {
      estimatedMinutes = Math.max(1, root.POTS.estimateMinutes(ids, exercisesMap, rest));
    } else {
      var totalSec = 5;
      ids.forEach(function (id, i) {
        var e = exercisesMap[id];
        var work = e.baseReps * e.baseDuration + (e.baseReps - 1) * (e.repPause || 0);
        totalSec += e.sets * work + (e.sets - 1) * pass.setRest;
        if (i < ids.length - 1) totalSec += e.exitRest != null ? e.exitRest : pass.exRest;
      });
      estimatedMinutes = Math.max(1, Math.round(totalSec / 60));
    }

    return {
      pass: pass,
      ids: ids,
      exercisesMap: exercisesMap,
      rest: rest,
      estimatedMinutes: estimatedMinutes
    };
  }

  function createEmptyExercise(idx) {
    return {
      id: makeId('cpe') + '_' + (idx || 0),
      name: '',
      sets: 3,
      reps: 10,
      durationSec: 5,
      repPause: 0,
      brakeTime: 0,
      pushText: '',
      side: 'none',
      posture: 'Liggande',
      instruction: '',
      image: ''
    };
  }

  function getGeminiKey(storage) {
    try {
      var s = storage || (root && root.localStorage);
      return s ? (s.getItem(GEMINI_KEY_STORAGE) || '') : '';
    } catch (e) { return ''; }
  }

  function setGeminiKey(key, storage) {
    try {
      var s = storage || (root && root.localStorage);
      if (!s) return;
      var clean = String(key || '').trim();
      if (!clean) s.removeItem(GEMINI_KEY_STORAGE);
      else s.setItem(GEMINI_KEY_STORAGE, clean);
    } catch (e) {}
  }

  async function parseImageWithGemini(apiKey, base64Data, mimeType, fetchFn) {
    var key = String(apiKey || '').trim();
    if (!key) throw new Error(tr('Ange din Gemini API-nyckel först.', 'Enter your Gemini API key first.'));
    if (!base64Data) throw new Error(tr('Ingen bild vald.', 'No image selected.'));
    var fn = fetchFn || (root && root.fetch);
    if (typeof fn !== 'function') throw new Error(tr('Nätverksanrop stöds inte i denna miljö.', 'Network requests are not supported in this environment.'));

    var payload = JSON.stringify({
      contents: [{
        parts: [
          { text: getAiPrompt() },
          { inline_data: { mime_type: mimeType || 'image/jpeg', data: base64Data } }
        ]
      }],
      generationConfig: {
        responseMimeType: 'application/json'
      }
    });

    var res = null;
    var errText = '';
    for (var i = 0; i < GEMINI_MODELS.length; i++) {
      var model = GEMINI_MODELS[i];
      var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent';
      res = await fn(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: payload
      });
      if (res.ok) break;
      errText = '';
      try {
        var errJson = await res.json();
        errText = redactErrText(errJson && errJson.error && errJson.error.message ? errJson.error.message : '', key);
      } catch (e) {}
      if ((res.status === 404 || res.status === 503 || res.status === 429) && i < GEMINI_MODELS.length - 1) continue;
      if (res.status === 400 || res.status === 401 || res.status === 403) {
        throw new Error(tr('Ogiltig eller nekad Gemini API-nyckel.', 'Invalid or denied Gemini API key.') + (errText ? ' (' + errText + ')' : ''));
      }
      if (res.status === 429) {
        throw new Error(tr('Tillfällig kvotgräns nådd på din Gemini-nyckel. Försök igen om en stund.', 'Temporary quota limit reached on your Gemini key. Please try again in a moment.'));
      }
      if (res.status === 503) {
        throw new Error(tr('Gemini är tillfälligt överbelastad just nu. Försök igen om en liten stund.', 'Gemini is temporarily overloaded right now. Please try again shortly.'));
      }
      throw new Error(tr('Kunde inte tolka bilden (HTTP ' + res.status + ').', 'Could not parse the image (HTTP ' + res.status + ').') + (errText ? ' ' + errText : ''));
    }
    var data = await res.json();
    var parts = data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts;
    var text = Array.isArray(parts)
      ? parts.filter(function (p) { return p && !p.thought && p.text; }).map(function (p) { return p.text; }).join('\n')
      : '';
    if (!text) throw new Error(tr('AI-svaret var tomt. Försök med en tydligare bild.', 'The AI response was empty. Try a clearer image.'));
    return parseImportedPass(text);
  }

  function compressImageFile(file, maxDim, quality) {
    maxDim = maxDim || 1280;
    quality = quality || 0.78;
    return new Promise(function (resolve, reject) {
      if (!file) { reject(new Error(tr('Ingen fil vald.', 'No file selected.'))); return; }
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error(tr('Kunde inte läsa bildfilen.', 'Could not read the image file.'))); };
      reader.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error(tr('Ogiltig bildfil.', 'Invalid image file.'))); };
        img.onload = function () {
          var w = img.width, h = img.height;
          if (w > maxDim || h > maxDim) {
            var scale = maxDim / Math.max(w, h);
            w = Math.round(w * scale);
            h = Math.round(h * scale);
          }
          var canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          var dataUrl = canvas.toDataURL('image/jpeg', quality);
          var base64 = dataUrl.split(',')[1] || '';
          resolve({ dataUrl: dataUrl, base64: base64, mimeType: 'image/jpeg', width: w, height: h });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function compressDataUrl(dataUrl, maxDim, quality) {
    maxDim = maxDim || 480;
    quality = quality || 0.78;
    return new Promise(function (resolve, reject) {
      if (!dataUrl || typeof Image === 'undefined' || typeof document === 'undefined') {
        resolve(dataUrl);
        return;
      }
      var img = new Image();
      img.onerror = function () { reject(new Error('Kunde inte bearbeta genererad bild.')); };
      img.onload = function () {
        var w = img.width, h = img.height;
        if (w > maxDim || h > maxDim) {
          var scale = maxDim / Math.max(w, h);
          w = Math.round(w * scale);
          h = Math.round(h * scale);
        }
        var canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        var ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = dataUrl;
    });
  }

  function buildExercisePromptText(exercise) {
    var name = String((exercise && exercise.name) || '').trim();
    if (!name) throw new Error(tr('Ange ett övningsnamn först.', 'Enter an exercise name first.'));
    var posture = String((exercise && exercise.posture) || '').trim();
    var instruction = String((exercise && exercise.instruction) || '').trim();
    var parts = ['Exercise: ' + name];
    if (posture) parts.push('Posture: ' + posture);
    if (instruction) parts.push('Instructions: ' + instruction);
    return parts.join('. ');
  }

  function sanitizeSvgToDataUrl(rawText) {
    if (root && root.POTS && typeof root.POTS.sanitizeSvgMarkup === 'function') {
      var sharedClean = root.POTS.sanitizeSvgMarkup(rawText);
      if (!sharedClean) {
        throw new Error(tr('AI-svaret innehöll ingen giltig SVG-skiss.', 'The AI response did not contain a valid SVG sketch.'));
      }
      return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(sharedClean);
    }
    var s = String(rawText || '').trim();
    var fence = /```(?:svg|xml|html)?\s*([\s\S]*?)```/i.exec(s);
    if (fence && fence[1]) s = fence[1].trim();
    var start = s.indexOf('<svg');
    var end = s.lastIndexOf('</svg>');
    if (start === -1 || end === -1 || end <= start) {
      throw new Error(tr('AI-svaret innehöll ingen giltig SVG-skiss.', 'The AI response did not contain a valid SVG sketch.'));
    }
    var svg = s.slice(start, end + 6);
    if (!/<svg\b[^>]*\bxmlns\s*=/i.test(svg)) {
      svg = svg.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    var sanitizeCss = function (cssText) {
      return String(cssText || '')
        .replace(/@import[^;]*;?/gi, '')
        .replace(/expression\s*\([^)]*\)/gi, 'none')
        .replace(/behavior\s*:[^;"]*;?/gi, '')
        .replace(/-moz-binding\s*:[^;"]*;?/gi, '')
        .replace(/javascript:/gi, '')
        .replace(/vbscript:/gi, '')
        .replace(/url\s*\(\s*['"]?\s*(?:https?:|\/\/|data:|javascript:|vbscript:)[^)]*\)/gi, 'none');
    };
    if (typeof DOMParser !== 'undefined' && typeof XMLSerializer !== 'undefined') {
      try {
        var doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
        var rootEl = doc && doc.documentElement;
        if (rootEl && rootEl.tagName && rootEl.tagName.toLowerCase() === 'svg' && !doc.getElementsByTagName('parsererror').length) {
          var ALLOWED_TAGS = { svg: 1, g: 1, path: 1, circle: 1, ellipse: 1, rect: 1, line: 1, polyline: 1, polygon: 1, defs: 1, lineargradient: 1, radialgradient: 1, stop: 1, title: 1, style: 1 };
          var cleanAttrs = function (el) {
            Array.prototype.slice.call(el.attributes || []).forEach(function (attr) {
              var an = String(attr.name || '').toLowerCase();
              var av = String(attr.value || '');
              if (an.indexOf('on') === 0 || an === 'href' || an === 'xlink:href' || an === 'src' || an === 'formaction' || an === 'action' || /javascript:|vbscript:|data:|https?:|@import|expression\s*\(/i.test(av)) {
                el.removeAttribute(attr.name);
              }
            });
          };
          cleanAttrs(rootEl);
          var walk = function (node) {
            var children = Array.prototype.slice.call(node.childNodes || []);
            children.forEach(function (ch) {
              if (ch.nodeType === 1) {
                var tag = (ch.tagName || '').toLowerCase();
                if (!ALLOWED_TAGS[tag]) { node.removeChild(ch); return; }
                cleanAttrs(ch);
                if (tag === 'style') {
                  var css = sanitizeCss(ch.textContent || '');
                  while (ch.firstChild) ch.removeChild(ch.firstChild);
                  ch.textContent = css;
                  return;
                }
                walk(ch);
              }
            });
          };
          walk(rootEl);
          svg = new XMLSerializer().serializeToString(rootEl);
          return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
        }
      } catch (e) {}
    }
    svg = svg
      .replace(/<script[\s\S]*?<\/script\s*>/gi, '')
      .replace(/<foreignObject[\s\S]*?<\/foreignObject\s*>/gi, '')
      .replace(/<a\b[\s\S]*?<\/a\s*>/gi, '')
      .replace(/<animate\b[\s\S]*?(?:\/>|<\/animate\s*>)/gi, '')
      .replace(/<set\b[\s\S]*?(?:\/>|<\/set\s*>)/gi, '')
      .replace(/<feImage\b[\s\S]*?(?:\/>|<\/feImage\s*>)/gi, '')
      .replace(/<handler\b[\s\S]*?(?:\/>|<\/handler\s*>)/gi, '')
      .replace(/<(?:image|iframe|object|embed|use|a|animate|set|feImage|handler)\b[^>]*\/?>/gi, '')
      .replace(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi, function (_m, css) {
        return '<style>' + sanitizeCss(css) + '</style>';
      })
      .replace(/\s+(?:on[a-z]+|href|xlink:href|src|formaction|action)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/javascript:/gi, '')
      .replace(/vbscript:/gi, '')
      .replace(/@import[^;]*;?/gi, '')
      .replace(/expression\s*\([^)]*\)/gi, 'none')
      .replace(/url\s*\(\s*['"]?\s*(?:https?:|\/\/|data:|javascript:|vbscript:)[^)]*\)/gi, 'none');
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  async function generateExerciseImage(apiKey, exercise, fetchFn) {
    var key = String(apiKey || '').trim();
    if (!key) throw new Error(tr('Lägg in din Gemini API-nyckel under fliken Foto / AI-import först.', 'Add your Gemini API key under the Photo / AI import tab first.'));
    var desc = buildExercisePromptText(exercise);
    var fn = fetchFn || (root && root.fetch);
    if (typeof fn !== 'function') throw new Error(tr('Nätverksanrop stöds inte i denna miljö.', 'Network requests are not supported in this environment.'));

    var prompt = [
      'Create a clean, minimalist physiotherapy exercise illustration for a dark-mode rehab app.',
      desc,
      'Style: simple flat medical/fitness vector-like illustration on a solid dark navy background (#0f172a), soft cyan/light-blue human figure with clear body alignment, subtle mat/floor line, and clean amber movement direction arrow. No text, no labels, no watermark, wide 21:9 framing.'
    ].join(' ');

    var payload = JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseModalities: ['TEXT', 'IMAGE'] }
    });

    var res = null;
    var errText = '';
    for (var i = 0; i < GEMINI_IMAGE_MODELS.length; i++) {
      var model = GEMINI_IMAGE_MODELS[i];
      var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent';
      res = await fn(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: payload
      });
      if (res.ok) break;
      errText = '';
      try {
        var errJson = await res.json();
        errText = redactErrText(errJson && errJson.error && errJson.error.message ? errJson.error.message : '', key);
      } catch (e) {}
      if ((res.status === 404 || res.status === 503 || res.status === 429) && i < GEMINI_IMAGE_MODELS.length - 1) continue;
      if (res.status === 400 || res.status === 401 || res.status === 403) {
        throw new Error(tr('Bildgenerering nekades för din API-nyckel (kan kräva aktiverad bildkvot/billing).', 'Image generation was denied for your API key (may require image quota/billing enabled).') + (errText ? ' ' + errText : ''));
      }
      if (res.status === 429) {
        throw new Error(tr('Kvotgräns nådd för bildgenerering. Prova AI-skiss (SVG) i stället.', 'Quota limit reached for image generation. Try AI sketch (SVG) instead.'));
      }
      if (res.status === 503) {
        throw new Error(tr('Bildmodellen är tillfälligt överbelastad. Försök igen eller prova AI-skiss (SVG).', 'The image model is temporarily overloaded. Try again or use AI sketch (SVG).'));
      }
      throw new Error(tr('Kunde inte generera bild (HTTP ' + res.status + ').', 'Could not generate image (HTTP ' + res.status + ').') + (errText ? ' ' + errText : ''));
    }

    var data = await res.json();
    var parts = data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts;
    var imgPart = Array.isArray(parts)
      ? parts.find(function (p) { return p && (p.inlineData || p.inline_data); })
      : null;
    var inline = imgPart ? (imgPart.inlineData || imgPart.inline_data) : null;
    if (!inline || !inline.data) {
      throw new Error(tr('AI:n returnerade ingen bild. Prova AI-skiss (SVG) i stället.', 'The AI returned no image. Try AI sketch (SVG) instead.'));
    }
    var mime = String(inline.mimeType || inline.mime_type || 'image/png').trim().toLowerCase();
    if (!/^image\/(png|jpeg|jpg|webp|gif)$/.test(mime)) {
      throw new Error(tr('AI:n returnerade ett oväntat bildformat (' + mime + ').', 'The AI returned an unexpected image format (' + mime + ').'));
    }
    return 'data:' + mime + ';base64,' + inline.data;
  }

  async function generateExerciseSvg(apiKey, exercise, fetchFn) {
    var key = String(apiKey || '').trim();
    if (!key) throw new Error(tr('Lägg in din Gemini API-nyckel under fliken Foto / AI-import först.', 'Add your Gemini API key under the Photo / AI import tab first.'));
    var desc = buildExercisePromptText(exercise);
    var fn = fetchFn || (root && root.fetch);
    if (typeof fn !== 'function') throw new Error(tr('Nätverksanrop stöds inte i denna miljö.', 'Network requests are not supported in this environment.'));

    var prompt = [
      'Create a polished, animated standalone SVG physiotherapy diagram for this exercise.',
      desc,
      'Output ONLY the raw <svg viewBox="0 0 420 180" xmlns="http://www.w3.org/2000/svg">...</svg> code (no markdown fences, no explanation, no text/letters inside the SVG).',
      'Framing (CRITICAL): The canvas is wide 420x180 (21:9). Keep all artwork inside x=24..396, y=16..164 so nothing is ever clipped.',
      '- If the exercise targets a local joint (wrist, hand, fingers, forearm, ankle, foot, neck, elbow), draw a LARGE CLEAR CLOSE-UP of ONLY that anatomical area (for example: detailed forearm + clenched fist + opposite open palm pressing against the exact specified side) — NEVER zoom out to a tiny whole-body stick figure on a chair.',
      '- If the exercise is whole-body, hip, leg, core, or back, draw a clean horizontal/side-profile silhouette centered on a subtle mat/support.',
      'Visual style (CRITICAL): Do NOT draw thin 1D stick-figure lines. Use smooth, filled anatomical silhouettes and rounded body segments with soft depth: background rect #0f172a, subtle mat/table #1e293b/#334155, primary active limb/hand #38bdf8 with #7dd3fc highlight, secondary/resisting limb #64748b or #94a3b8, and bold amber #fbbf24 arrows/force indicators.',
      'Animation (CRITICAL): Include an inline <style> block with smooth CSS @keyframes (2.6s ease-in-out infinite) using transform-box: fill-box:',
      '- For dynamic movements: smoothly animate the active limb/joint between start and end position plus a gently gliding amber movement arrow.',
      '- For isometric/static holds (e.g. "isometriskt", "tryck", "håll", "plankan"): keep the target joint steady in neutral alignment and animate pulsing amber force arrows + expanding soft pressure rings at the exact contact/push point.'
    ].join('\n');

    var payload = JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }]
    });

    var res = null;
    var errText = '';
    for (var i = 0; i < GEMINI_MODELS.length; i++) {
      var model = GEMINI_MODELS[i];
      var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent';
      res = await fn(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: payload
      });
      if (res.ok) break;
      errText = '';
      try {
        var errJson = await res.json();
        errText = redactErrText(errJson && errJson.error && errJson.error.message ? errJson.error.message : '', key);
      } catch (e) {}
      if ((res.status === 404 || res.status === 503 || res.status === 429) && i < GEMINI_MODELS.length - 1) continue;
      if (res.status === 400 || res.status === 401 || res.status === 403) {
        throw new Error(tr('Ogiltig eller nekad Gemini API-nyckel.', 'Invalid or denied Gemini API key.') + (errText ? ' (' + errText + ')' : ''));
      }
      if (res.status === 429) {
        throw new Error(tr('Tillfällig kvotgräns nådd på din Gemini-nyckel. Försök igen om en stund.', 'Temporary quota limit reached on your Gemini key. Please try again in a moment.'));
      }
      if (res.status === 503) {
        throw new Error(tr('Gemini är tillfälligt överbelastad just nu. Försök igen om en liten stund.', 'Gemini is temporarily overloaded right now. Please try again shortly.'));
      }
      throw new Error(tr('Kunde inte skapa skiss (HTTP ' + res.status + ').', 'Could not create sketch (HTTP ' + res.status + ').') + (errText ? ' ' + errText : ''));
    }

    var data = await res.json();
    var parts = data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts;
    var text = Array.isArray(parts)
      ? parts.filter(function (p) { return p && !p.thought && p.text; }).map(function (p) { return p.text; }).join('\n')
      : '';
    return sanitizeSvgToDataUrl(text);
  }

  function resolveProgramStrength(customPasses, plan, history) {
    var list = Array.isArray(customPasses) ? customPasses : [];
    var valid = list.filter(function (cp) {
      return cp && typeof cp === 'object' && typeof cp.id === 'string' && cp.id.trim() !== '' && typeof cp.name === 'string' && cp.name.trim() !== '';
    });
    if (!valid.length) return null;

    var pId = plan && typeof plan.primaryId === 'string' ? plan.primaryId : null;
    var sId = plan && typeof plan.secondaryId === 'string' ? plan.secondaryId : null;

    var primary = (pId && valid.find(function (cp) { return cp.id === pId; })) || valid[0];
    var secondary = (sId && sId !== primary.id && valid.find(function (cp) { return cp.id === sId; })) || null;

    if (!secondary) {
      return { mode: 'single', primary: primary, secondary: null, next: primary, other: null };
    }

    var hist = Array.isArray(history) ? history : [];
    var matched = null;
    for (var i = 0; i < hist.length; i++) {
      var h = hist[i];
      if (!h || h.status === 'aborted') continue;
      var isPrimary = h.customPassId === primary.id || h.name === primary.name;
      var isSecondary = h.customPassId === secondary.id || h.name === secondary.name;
      if (isPrimary || isSecondary) {
        matched = isPrimary ? 'primary' : 'secondary';
        break;
      }
    }

    if (matched === 'primary') {
      return { mode: 'alternate', primary: primary, secondary: secondary, next: secondary, other: primary };
    }
    return { mode: 'alternate', primary: primary, secondary: secondary, next: primary, other: secondary };
  }

  var api = {
    AI_PROMPT: AI_PROMPT,
    AI_PROMPT_EN: AI_PROMPT_EN,
    getAiPrompt: getAiPrompt,
    GEMINI_KEY_STORAGE: GEMINI_KEY_STORAGE,
    normalizePass: normalizePass,
    parseImportedPass: parseImportedPass,
    toWorkoutSpec: toWorkoutSpec,
    resolveProgramStrength: resolveProgramStrength,
    createEmptyExercise: createEmptyExercise,
    getGeminiKey: getGeminiKey,
    setGeminiKey: setGeminiKey,
    parseImageWithGemini: parseImageWithGemini,
    generateExerciseImage: generateExerciseImage,
    generateExerciseSvg: generateExerciseSvg,
    sanitizeSvgToDataUrl: sanitizeSvgToDataUrl,
    sanitizeMediaUrl: sanitizeMediaUrlCompat,
    compressImageFile: compressImageFile,
    compressDataUrl: compressDataUrl
  };

  root.CustomPasses = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
