/*
 * Dependency-free tests for js/jsx-loader.js
 * Run: node tests/jsx-loader.test.js
 */
'use strict';

const assert = require('assert');
const JsxLoader = require('../js/jsx-loader.js');

let passed = 0;
let failed = 0;
const pending = [];

function test(name, fn) {
  pending.push({ name, fn });
}

function makeFakeDoc(scripts) {
  const appended = [];
  const head = {
    appendChild(el) {
      appended.push(el);
      if (el.onload && el._autoLoad) el.onload();
      return el;
    }
  };
  return {
    head,
    documentElement: head,
    appended,
    createElement(tag) {
      return { tagName: tag.toUpperCase(), text: '', src: '', async: false };
    },
    querySelectorAll(sel) {
      if (sel.includes('text/babel')) return scripts;
      return [];
    }
  };
}

function makeScriptEl({ src, text, moduleName }) {
  return {
    src: src ? 'https://posturepacer.vercel.app/' + src : '',
    textContent: src ? '' : (text || ''),
    innerHTML: src ? '' : (text || ''),
    getAttribute(name) {
      if (name === 'src') return src || null;
      if (name === 'data-module') return moduleName || null;
      return null;
    }
  };
}

function makeFakeCache(initialEntries) {
  const store = Object.assign({}, initialEntries || {});
  const calls = { getMany: [], putAndPrune: [] };
  return {
    store,
    calls,
    async getMany(keys) {
      calls.getMany.push(keys.slice());
      const out = {};
      for (const k of keys) {
        if (Object.prototype.hasOwnProperty.call(store, k)) out[k] = store[k];
      }
      return out;
    },
    async putAndPrune(entries, activeKeys) {
      calls.putAndPrune.push({ entries: Object.assign({}, entries), activeKeys: activeKeys.slice() });
      Object.assign(store, entries);
      const activeSet = new Set(activeKeys);
      for (const k of Object.keys(store)) {
        if (!activeSet.has(k)) delete store[k];
      }
    }
  };
}

test('hashText is deterministic and sensitive to single-character changes', () => {
  const a = JsxLoader.hashText('const App = () => <div>Hi</div>;');
  const b = JsxLoader.hashText('const App = () => <div>Hi</div>;');
  const c = JsxLoader.hashText('const App = () => <div>Hj</div>;');
  assert.strictEqual(a, b);
  assert.notStrictEqual(a, c);
  assert.match(a, /^\d+:[0-9a-f]{8}_[0-9a-f]{8}$/);
});

test('cacheKeyForScript distinguishes external versioned scripts and inline hashes', () => {
  const ext1 = JsxLoader.cacheKeyForScript({ srcAttr: 'js/ui-shared.jsx?v=35' });
  const ext2 = JsxLoader.cacheKeyForScript({ srcAttr: 'js/ui-shared.jsx?v=36' });
  const inl1 = JsxLoader.cacheKeyForScript({ inlineCode: 'const x = 1;' });
  const inl2 = JsxLoader.cacheKeyForScript({ inlineCode: 'const x = 2;' });
  assert.strictEqual(ext1, 'v1:react:src:js/ui-shared.jsx?v=35');
  assert.notStrictEqual(ext1, ext2);
  assert.ok(inl1.startsWith('v1:react:inline:'));
  assert.notStrictEqual(inl1, inl2);
});

test('shouldUseExternalCache and shouldUseInlineCache honor host and query flags', () => {
  assert.strictEqual(JsxLoader.shouldUseExternalCache({ hostname: 'posturepacer.vercel.app', search: '' }), true);
  assert.strictEqual(JsxLoader.shouldUseExternalCache({ hostname: 'posturepacer.vercel.app', search: '?nocache=1' }), false);
  assert.strictEqual(JsxLoader.shouldUseExternalCache({ hostname: 'posturepacer.vercel.app', search: '?foo=1&nocache=1&bar=2' }), false);
  assert.strictEqual(JsxLoader.shouldUseExternalCache({ hostname: 'localhost', search: '' }), false);
  assert.strictEqual(JsxLoader.shouldUseExternalCache({ hostname: '127.0.0.1', search: '' }), false);
  assert.strictEqual(JsxLoader.shouldUseExternalCache({ hostname: '[::1]', search: '' }), false);
  assert.strictEqual(JsxLoader.shouldUseExternalCache({ hostname: 'localhost', search: '?cache=1' }), true);
  assert.strictEqual(JsxLoader.shouldUseExternalCache({ hostname: 'localhost', search: '?cache=1&nocache=1' }), false);

  assert.strictEqual(JsxLoader.shouldUseInlineCache({ hostname: 'localhost', search: '' }), true);
  assert.strictEqual(JsxLoader.shouldUseInlineCache({ hostname: 'localhost', search: '?nocache=1' }), false);
  assert.strictEqual(JsxLoader.shouldUseInlineCache({ hostname: 'posturepacer.vercel.app', search: '?foo=bar' }), true);
});

test('cold start boot() lazy-loads Babel, disables auto-run, fetches in parallel, compiles react-only, executes in order, and caches', async () => {
  const scripts = [
    makeScriptEl({ src: 'js/ui-a.jsx?v=1' }),
    makeScriptEl({ src: 'js/ui-b.jsx?v=2' }),
    makeScriptEl({ text: '<App />' })
  ];
  const doc = makeFakeDoc(scripts);
  const cache = makeFakeCache();
  const executed = [];
  const fetched = [];
  const transformCalls = [];
  let babelLoaded = 0;
  let disabledAutoRun = 0;

  const fakeBabel = {
    disableScriptTags() { disabledAutoRun++; },
    transform(code, opts) {
      transformCalls.push({ code, opts });
      return { code: 'COMPILED(' + opts.filename + '):' + code };
    }
  };

  const res = await JsxLoader.boot({
    document: doc,
    location: { hostname: 'posturepacer.vercel.app', search: '' },
    cache,
    loadBabel: async () => {
      babelLoaded++;
      fakeBabel.disableScriptTags();
      return fakeBabel;
    },
    fetch: async (url) => {
      fetched.push(url);
      return { ok: true, status: 200, text: async () => 'SRC:' + url };
    },
    execute: (code, label) => executed.push({ code, label })
  });

  // Allow fire-and-forget cache write microtask to flush.
  await new Promise(r => setImmediate(r));

  assert.deepStrictEqual(res, { total: 3, hits: 0, misses: 3, usedBabel: true });
  assert.strictEqual(babelLoaded, 1);
  assert.strictEqual(disabledAutoRun, 1);
  assert.strictEqual(fetched.length, 2);
  assert.deepStrictEqual(executed.map(e => e.label), ['js/ui-a.jsx?v=1', 'js/ui-b.jsx?v=2', 'inline-babel-3.jsx']);
  assert.strictEqual(transformCalls.length, 3);
  for (const call of transformCalls) {
    assert.deepStrictEqual(call.opts.presets, ['react']);
    assert.deepStrictEqual(call.opts.plugins, []);
    assert.strictEqual(call.opts.sourceMaps, false);
    assert.strictEqual(call.opts.compact, true);
  }
  assert.strictEqual(Object.keys(cache.store).length, 3);
});

test('warm start boot() skips Babel and fetch entirely and executes in document order', async () => {
  const inlineCode = '<App />';
  const scripts = [
    makeScriptEl({ src: 'js/ui-a.jsx?v=1' }),
    makeScriptEl({ src: 'js/ui-b.jsx?v=2' }),
    makeScriptEl({ text: inlineCode })
  ];
  const doc = makeFakeDoc(scripts);
  const cache = makeFakeCache({
    [JsxLoader.cacheKeyForScript({ srcAttr: 'js/ui-a.jsx?v=1' })]: 'CACHED_A',
    [JsxLoader.cacheKeyForScript({ srcAttr: 'js/ui-b.jsx?v=2' })]: 'CACHED_B',
    [JsxLoader.cacheKeyForScript({ inlineCode })]: 'CACHED_INLINE'
  });
  const executed = [];
  let babelLoaded = 0;
  let fetchCalled = 0;

  const res = await JsxLoader.boot({
    document: doc,
    location: { hostname: 'posturepacer.vercel.app', search: '' },
    cache,
    loadBabel: async () => { babelLoaded++; throw new Error('Should not load Babel'); },
    fetch: async () => { fetchCalled++; throw new Error('Should not fetch'); },
    execute: (code, label) => executed.push({ code, label })
  });

  assert.deepStrictEqual(res, { total: 3, hits: 3, misses: 0, usedBabel: false });
  assert.strictEqual(babelLoaded, 0);
  assert.strictEqual(fetchCalled, 0);
  assert.deepStrictEqual(executed.map(e => e.code), ['CACHED_A', 'CACHED_B', 'CACHED_INLINE']);
  assert.strictEqual(cache.calls.putAndPrune.length, 0);
});

test('partial update fetches and compiles only bumped script and prunes obsolete cache key', async () => {
  const inlineCode = '<App />';
  const oldKeyA = JsxLoader.cacheKeyForScript({ srcAttr: 'js/ui-a.jsx?v=1' });
  const newKeyA = JsxLoader.cacheKeyForScript({ srcAttr: 'js/ui-a.jsx?v=2' });
  const keyB = JsxLoader.cacheKeyForScript({ srcAttr: 'js/ui-b.jsx?v=2' });
  const keyInl = JsxLoader.cacheKeyForScript({ inlineCode });

  const scripts = [
    makeScriptEl({ src: 'js/ui-a.jsx?v=2' }),
    makeScriptEl({ src: 'js/ui-b.jsx?v=2' }),
    makeScriptEl({ text: inlineCode })
  ];
  const doc = makeFakeDoc(scripts);
  const cache = makeFakeCache({
    [oldKeyA]: 'OLD_A',
    [keyB]: 'CACHED_B',
    [keyInl]: 'CACHED_INLINE'
  });
  const fetched = [];
  const executed = [];

  const res = await JsxLoader.boot({
    document: doc,
    location: { hostname: 'posturepacer.vercel.app', search: '' },
    cache,
    loadBabel: async () => ({
      transform: (code) => ({ code: 'NEW:' + code })
    }),
    fetch: async (url) => {
      fetched.push(url);
      return { ok: true, status: 200, text: async () => 'A_V2' };
    },
    execute: (code, label) => executed.push({ code, label })
  });

  await new Promise(r => setImmediate(r));

  assert.deepStrictEqual(res, { total: 3, hits: 2, misses: 1, usedBabel: true });
  assert.deepStrictEqual(fetched, ['https://posturepacer.vercel.app/js/ui-a.jsx?v=2']);
  assert.deepStrictEqual(executed.map(e => e.code), ['NEW:A_V2', 'CACHED_B', 'CACHED_INLINE']);
  assert.strictEqual(Object.prototype.hasOwnProperty.call(cache.store, oldKeyA), false);
  assert.strictEqual(cache.store[newKeyA], 'NEW:A_V2');
  assert.strictEqual(cache.store[keyB], 'CACHED_B');
  assert.strictEqual(cache.store[keyInl], 'CACHED_INLINE');
});

test('broken or unavailable IndexedDB gracefully falls back to compiling and executing', async () => {
  const scripts = [makeScriptEl({ text: 'const ok = true;' })];
  const doc = makeFakeDoc(scripts);
  const brokenIdb = {
    open() { throw new Error('IndexedDB blocked in private mode'); }
  };
  const executed = [];

  const res = await JsxLoader.boot({
    document: doc,
    location: { hostname: 'posturepacer.vercel.app', search: '' },
    indexedDB: brokenIdb,
    loadBabel: async () => ({ transform: (code) => ({ code: 'OK:' + code }) }),
    execute: (code) => executed.push(code)
  });

  assert.deepStrictEqual(res, { total: 1, hits: 0, misses: 1, usedBabel: true });
  assert.deepStrictEqual(executed, ['OK:const ok = true;']);
});

test('non-OK HTTP fetch response rejects with a descriptive error', async () => {
  const scripts = [makeScriptEl({ src: 'js/ui-missing.jsx?v=1' })];
  const doc = makeFakeDoc(scripts);
  const cache = makeFakeCache();

  await assert.rejects(
    () => JsxLoader.boot({
      document: doc,
      location: { hostname: 'posturepacer.vercel.app', search: '' },
      cache,
      loadBabel: async () => ({ transform: (code) => ({ code }) }),
      fetch: async () => ({ ok: false, status: 404, text: async () => 'Not found' }),
      execute: () => {}
    }),
    /Failed to load js\/ui-missing\.jsx\?v=1 \(HTTP 404\)/
  );
});

(async () => {
  for (const { name, fn } of pending) {
    try {
      await fn();
      passed++;
      console.log('  ok  ' + name);
    } catch (err) {
      failed++;
      console.error('  FAIL ' + name + '\n    ' + (err && err.stack || err));
    }
  }
  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
})();
