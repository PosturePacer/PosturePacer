// Körs med: node tests/custom-passes.test.js
const assert = require('assert');
const CP = require('../js/custom-passes.js');

let passed = 0, failed = 0;
function test(name, fn) {
  try {
    const r = fn();
    if (r && typeof r.then === 'function') {
      return r.then(() => { console.log('  ok ', name); passed++; })
        .catch(e => { console.error('  FEL', name, e.message); failed++; });
    }
    console.log('  ok ', name);
    passed++;
  } catch (e) {
    console.error('  FEL', name, e.message);
    failed++;
  }
}

(async () => {
  test('parseImportedPass hanterar Markdown-kodblock och svenska fältnamn', () => {
    const raw = `Här är ditt rehabpass:
\`\`\`json
{
  "namn": "Fysio · Knä",
  "undertitel": "Hemmaprogram",
  "exercises": [
    { "namn": "Höftlyft", "set": 3, "reps": 12, "sekunder": 5, "sida": "ingen", "position": "Ryggliggande", "instruktion": "Lyft höften lugnt." },
    { "name": "Sidolyft", "sets": 2, "reps": 10, "duration": 4, "side": "båda", "posture": "sidoliggande" }
  ]
}
\`\`\`
Lycka till!`;
    const pass = CP.parseImportedPass(raw);
    assert.strictEqual(pass.name, 'Fysio · Knä');
    assert.strictEqual(pass.subtitle, 'Hemmaprogram');
    assert.strictEqual(pass.exercises.length, 2);
    assert.strictEqual(pass.exercises[0].side, 'none');
    assert.strictEqual(pass.exercises[0].posture, 'Liggande');
    assert.strictEqual(pass.exercises[1].side, 'both');
    assert.strictEqual(pass.exercises[1].posture, 'Liggande');
  });

  test('parseImportedPass klämpar extrema värden och avvisar trasig input', () => {
    const pass = CP.parseImportedPass(JSON.stringify([{ name: 'Plankan', sets: 99, reps: 0, durationSec: 999 }]));
    assert.strictEqual(pass.exercises[0].sets, 10);
    assert.strictEqual(pass.exercises[0].reps, 1);
    assert.strictEqual(pass.exercises[0].durationSec, 180);
    assert.throws(() => CP.parseImportedPass('ingen json här'), /Hittade ingen JSON/);
    assert.throws(() => CP.parseImportedPass('{}'), /Hittade inga övningar/);
  });

  test('toWorkoutSpec expanderar side=both till vänster + höger med kort sidbyte och skickar vidare brakeTime', () => {
    const pass = CP.normalizePass({
      id: 'cp_test',
      name: 'Testpass',
      setRest: 30,
      exRest: 45,
      exercises: [
        { name: 'Benlyft', sets: 3, reps: 10, durationSec: 6, brakeTime: 3, pushText: 'lyft', side: 'both', posture: 'Liggande', instruction: 'Lyft rakt ben.' },
        { name: 'Plankan', sets: 2, reps: 1, durationSec: 30, brakeTime: 0, side: 'none', image: 'data:image/jpeg;base64,AAA' },
        { name: 'Excentrisk', sets: 2, reps: 8, durationSec: 5, brakeTime: 99, side: 'none' }
      ]
    });
    const spec = CP.toWorkoutSpec(pass);
    assert.strictEqual(spec.ids.length, 4);
    assert.ok(spec.ids[0].endsWith('_v'));
    assert.ok(spec.ids[1].endsWith('_h'));
    assert.strictEqual(spec.exercisesMap[spec.ids[0]].name, 'Benlyft – vänster');
    assert.strictEqual(spec.exercisesMap[spec.ids[0]].exitRest, 30);
    assert.strictEqual(spec.exercisesMap[spec.ids[0]].fixedDose, true);
    assert.strictEqual(spec.exercisesMap[spec.ids[0]].brakeTime, 3);
    assert.strictEqual(spec.exercisesMap[spec.ids[0]].pushText, 'LYFT');
    assert.strictEqual(spec.exercisesMap[spec.ids[1]].name, 'Benlyft – höger');
    assert.strictEqual(spec.exercisesMap[spec.ids[1]].brakeTime, 3);
    assert.strictEqual(spec.exercisesMap[spec.ids[2]].gif, 'data:image/jpeg;base64,AAA');
    assert.strictEqual(spec.exercisesMap[spec.ids[2]].brakeTime, undefined);
    assert.strictEqual(spec.exercisesMap[spec.ids[3]].brakeTime, 4);
    assert.ok(spec.estimatedMinutes >= 5 && spec.estimatedMinutes <= 20);
  });

  await test('parseImageWithGemini anropar Gemini-endpoint och returnerar normaliserat pass', async () => {
    let calledUrl = '';
    let calledHeaders = null;
    const fakeFetch = async (url, init) => {
      calledUrl = url;
      calledHeaders = init.headers;
      const body = JSON.parse(init.body);
      assert.strictEqual(body.contents[0].parts[1].inline_data.data, 'BASE64IMG');
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{
            content: {
              parts: [
                { thought: true, text: 'intern tanke som inte är JSON' },
                { text: JSON.stringify({ name: 'Axelrehab', exercises: [{ name: 'Utåtrotation', sets: 3, reps: 12, durationSec: 4, side: 'both' }] }) }
              ]
            }
          }]
        })
      };
    };
    const pass = await CP.parseImageWithGemini('TEST_KEY', 'BASE64IMG', 'image/jpeg', fakeFetch);
    assert.ok(calledUrl.includes('gemini-3.8-flash:generateContent'));
    assert.ok(!calledUrl.includes('?key='));
    assert.strictEqual(calledHeaders['x-goog-api-key'], 'TEST_KEY');
    assert.strictEqual(pass.name, 'Axelrehab');
    assert.strictEqual(pass.exercises[0].side, 'both');
  });

  await test('parseImageWithGemini faller tillbaka till reservmodell vid HTTP 404 och 503', async () => {
    for (const code of [404, 503]) {
      const urls = [];
      const fakeFetch = async (url) => {
        urls.push(url);
        if (urls.length === 1) {
          return { ok: false, status: code, json: async () => ({ error: { message: 'Unavailable' } }) };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [{ content: { parts: [{ text: JSON.stringify({ name: 'Knärehab', exercises: [{ name: 'Knästräck', sets: 3, reps: 10, durationSec: 4 }] }) }] } }]
          })
        };
      };
      const pass = await CP.parseImageWithGemini('KEY2', 'IMG', 'image/jpeg', fakeFetch);
      assert.strictEqual(urls.length, 2);
      assert.ok(urls[0].includes('gemini-3.8-flash'));
      assert.ok(urls[1].includes('gemini-3.5-flash-lite'));
      assert.strictEqual(pass.name, 'Knärehab');
    }
  });

  await test('parseImageWithGemini ger tydligt fel vid ogiltig nyckel', async () => {
    const fakeFetch = async () => ({
      ok: false,
      status: 403,
      json: async () => ({ error: { message: 'API key not valid' } })
    });
    await assert.rejects(
      CP.parseImageWithGemini('BAD', 'IMG', 'image/jpeg', fakeFetch),
      /Ogiltig eller nekad Gemini API-nyckel/
    );
  });

  await test('generateExerciseImage anropar bildmodell och returnerar data-URL', async () => {
    let calledUrl = '';
    let calledHeaders = null;
    const fakeFetch = async (url, init) => {
      calledUrl = url;
      calledHeaders = init.headers;
      const body = JSON.parse(init.body);
      assert.deepStrictEqual(body.generationConfig.responseModalities, ['TEXT', 'IMAGE']);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: 'PNGDATA' } }] } }]
        })
      };
    };
    const dataUrl = await CP.generateExerciseImage('IMGKEY', { name: 'Höftlyft', posture: 'Liggande' }, fakeFetch);
    assert.ok(calledUrl.includes('gemini-3.1-flash-lite-image:generateContent'));
    assert.ok(!calledUrl.includes('?key='));
    assert.strictEqual(calledHeaders['x-goog-api-key'], 'IMGKEY');
    assert.strictEqual(dataUrl, 'data:image/png;base64,PNGDATA');
  });

  await test('generateExerciseSvg returnerar sanerad SVG som data-URL', async () => {
    const fakeFetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{
          content: {
            parts: [{
              text: '```svg\n<svg viewBox="0 0 320 200" onload="alert(1)"><script>bad()</script><rect width="320" height="200" fill="#0f172a"/></svg>\n```'
            }]
          }
        }]
      })
    });
    const dataUrl = await CP.generateExerciseSvg('SVGKEY', { name: 'Mussla', posture: 'Liggande' }, fakeFetch);
    assert.ok(dataUrl.startsWith('data:image/svg+xml;charset=utf-8,'));
    const decoded = decodeURIComponent(dataUrl.split(',')[1]);
    assert.ok(decoded.includes('xmlns="http://www.w3.org/2000/svg"'));
    assert.ok(!decoded.includes('<script'));
    assert.ok(!decoded.includes('onload='));
  });

  await test('POTS.sanitizeMediaUrl blockerar osäkra URL:er och sanerar SVG-rotattribut (regex + mockad DOMParser)', async () => {
    const POTS = require('../js/pots-registry.js');
    assert.strictEqual(POTS.sanitizeMediaUrl('javascript:alert(1)', { allowHttps: true }), '');
    assert.strictEqual(POTS.sanitizeMediaUrl('http://example.com/a.png', { allowHttps: true }), '');
    assert.strictEqual(POTS.sanitizeMediaUrl('assets/../secret.png', { allowHttps: true }), '');
    assert.strictEqual(POTS.sanitizeMediaUrl('data:text/html,<script>alert(1)</script>', { allowHttps: true }), '');
    assert.strictEqual(POTS.sanitizeMediaUrl('https://example.com/img.png', { allowHttps: false }), '');
    assert.strictEqual(POTS.sanitizeMediaUrl('https://example.com/img.png', { allowHttps: true }), 'https://example.com/img.png');
    assert.strictEqual(POTS.sanitizeMediaUrl('assets/exercises/ok.gif'), 'assets/exercises/ok.gif');

    // Regex fallback path
    const dirtySvgUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg viewBox="0 0 10 10" onload="alert(1)"><style>@import url(https://evil.example/x.css); .a{fill:red}</style><a href="javascript:alert(1)"><rect width="5" height="5"/></a><rect width="10" height="10"/></svg>');
    const cleanUrl = POTS.sanitizeMediaUrl(dirtySvgUrl);
    const decoded = decodeURIComponent(cleanUrl.split(',')[1]);
    assert.ok(!decoded.includes('onload'), 'root onload must be stripped');
    assert.ok(!decoded.includes('@import'), '@import must be stripped');
    assert.ok(!decoded.includes('<a '), 'anchor tag must be stripped');
    assert.ok(decoded.includes('.a{fill:red}'), 'safe CSS must remain');

    // Mocked DOMParser path verifying rootEl attributes are stripped
    const prevDP = globalThis.DOMParser;
    const prevXS = globalThis.XMLSerializer;
    const removedAttrs = [];
    const mockRoot = {
      nodeType: 1,
      tagName: 'svg',
      attributes: [{ name: 'viewBox', value: '0 0 10 10' }, { name: 'onload', value: 'alert(1)' }],
      childNodes: [],
      removeAttribute(name) {
        removedAttrs.push(name);
        this.attributes = this.attributes.filter(a => a.name !== name);
      }
    };
    globalThis.DOMParser = function () {
      return {
        parseFromString() {
          return { documentElement: mockRoot, getElementsByTagName: () => [] };
        }
      };
    };
    globalThis.XMLSerializer = function () {
      return { serializeToString: (el) => '<svg ' + el.attributes.map(a => `${a.name}="${a.value}"`).join(' ') + '></svg>' };
    };
    try {
      const domCleaned = POTS.sanitizeSvgMarkup('<svg viewBox="0 0 10 10" onload="alert(1)"></svg>');
      assert.ok(removedAttrs.includes('onload'), 'DOMParser path must strip onload from root svg');
      assert.ok(!domCleaned.includes('onload'));
    } finally {
      globalThis.DOMParser = prevDP;
      globalThis.XMLSerializer = prevXS;
    }
  });

  await test('parseImportedPass tar bort AI-injicerade externa https-bildlänkar', async () => {
    const pass = CP.parseImportedPass(JSON.stringify({
      name: 'Test',
      exercises: [
        { name: 'Övning 1', image: 'https://tracker.example/pixel.png' },
        { name: 'Övning 2', image: 'assets/exercises/ok.gif' }
      ]
    }));
    assert.strictEqual(pass.exercises[0].image, '');
    assert.strictEqual(pass.exercises[1].image, 'assets/exercises/ok.gif');
  });

  await test('generateExerciseImage avvisar icke-raster MIME-typer och redakterar API-nyckel i feltext', async () => {
    const badMimeFetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/svg+xml', data: 'PHN2Zz4=' } }] } }]
      })
    });
    await assert.rejects(
      CP.generateExerciseImage('SECRET_KEY_123', { name: 'Höftlyft' }, badMimeFetch),
      /oväntat bildformat|unexpected image format/
    );

    const leakFetch = async () => ({
      ok: false,
      status: 403,
      json: async () => ({ error: { message: 'Key SECRET_KEY_123 denied ' + 'x'.repeat(250) } })
    });
    let errMsg = '';
    try {
      await CP.generateExerciseImage('SECRET_KEY_123', { name: 'Höftlyft' }, leakFetch);
    } catch (e) {
      errMsg = e.message;
    }
    assert.ok(!errMsg.includes('SECRET_KEY_123'), 'API key must be redacted from error text');
    assert.ok(errMsg.includes('[REDACTED]'));
  });

  await test('resolveProgramStrength hanterar tomt, ett fast pass, växling A<->B och borttaget primaryId', () => {
    const passA = { id: 'cp_a', name: 'Eget Pass A', exercises: [] };
    const passB = { id: 'cp_b', name: 'Eget Pass B', exercises: [] };
    const passC = { id: 'cp_c', name: 'Eget Pass C', exercises: [] };

    // Tom lista -> null
    assert.strictEqual(CP.resolveProgramStrength([], { primaryId: 'cp_a', secondaryId: null }, []), null);
    assert.strictEqual(CP.resolveProgramStrength(null, null, []), null);

    // Enkelt läge (secondaryId null eller samma som primaryId)
    const single1 = CP.resolveProgramStrength([passA, passB], { primaryId: 'cp_a', secondaryId: null }, [{ name: 'Eget Pass A' }]);
    assert.strictEqual(single1.mode, 'single');
    assert.strictEqual(single1.primary.id, 'cp_a');
    assert.strictEqual(single1.secondary, null);
    assert.strictEqual(single1.next.id, 'cp_a');
    assert.strictEqual(single1.other, null);

    const single2 = CP.resolveProgramStrength([passA, passB], { primaryId: 'cp_a', secondaryId: 'cp_a' }, []);
    assert.strictEqual(single2.mode, 'single');
    assert.strictEqual(single2.next.id, 'cp_a');
    assert.strictEqual(single2.other, null);

    // Växlande läge: ingen historik -> A
    const alt0 = CP.resolveProgramStrength([passA, passB, passC], { primaryId: 'cp_a', secondaryId: 'cp_b' }, []);
    assert.strictEqual(alt0.mode, 'alternate');
    assert.strictEqual(alt0.next.id, 'cp_a');
    assert.strictEqual(alt0.other.id, 'cp_b');

    // Matchning via namn och ignorerar avbrutna + orelaterade pass -> B
    const alt1 = CP.resolveProgramStrength([passA, passB, passC], { primaryId: 'cp_a', secondaryId: 'cp_b' }, [
      { name: 'Eget Pass C' },
      { name: 'Eget Pass B', status: 'aborted' },
      { name: 'Eget Pass A' }
    ]);
    assert.strictEqual(alt1.next.id, 'cp_b');
    assert.strictEqual(alt1.other.id, 'cp_a');

    // Matchning via customPassId (även om passnamnet ändrats) -> A
    const alt2 = CP.resolveProgramStrength([passA, passB], { primaryId: 'cp_a', secondaryId: 'cp_b' }, [
      { customPassId: 'cp_b', name: 'Gammalt namn B' },
      { name: 'Eget Pass A' }
    ]);
    assert.strictEqual(alt2.next.id, 'cp_a');
    assert.strictEqual(alt2.other.id, 'cp_b');

    // Borttaget primaryId faller tillbaka till första giltiga passet
    const fb = CP.resolveProgramStrength([passB, passC], { primaryId: 'cp_deleted', secondaryId: 'cp_c' }, [
      { customPassId: 'cp_b', name: 'Eget Pass B' }
    ]);
    assert.strictEqual(fb.mode, 'alternate');
    assert.strictEqual(fb.primary.id, 'cp_b');
    assert.strictEqual(fb.next.id, 'cp_c');
    assert.strictEqual(fb.other.id, 'cp_b');
  });

  console.log(`\n${passed} lyckades, ${failed} misslyckades`);
  process.exit(failed ? 1 : 0);
})();
