/*
 * js/jsx-loader.js
 * Laddar och kompilerar <script type="text/babel"> utan att blockera initial
 * rendering. Använder React-only preset (ingen preset-env, inga inline sourcemaps)
 * samt en IndexedDB-cache (pots_jsx_cache_v1) så att upprepade starter hoppar
 * över både Babel-nedladdning (2.8 MB) och JSX-transpilering.
 *
 * Felsökning: lägg till ?nocache=1 i URL för att tvinga ny kompilering.
 * På localhost/127.0.0.1 är extern cache avstängd som standard (?cache=1 slår på).
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module && module.exports) {
    module.exports = api;
  } else {
    root.JsxLoader = api;
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      var run = function () {
        api.boot().catch(function (err) {
          if (typeof console !== 'undefined' && console.error) {
            console.error('[JsxLoader] Startup failed:', err);
          }
        });
      };
      if (document.readyState !== 'loading') {
        run();
      } else {
        document.addEventListener('DOMContentLoaded', run, { once: true });
      }
    }
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var DB_NAME = 'pots_jsx_cache_v1';
  var STORE_NAME = 'compiled';
  var CACHE_PREFIX = 'v1:react:';
  var BABEL_URL = 'js/vendor/babel-standalone-7.24.7.min.js';
  var DB_OPEN_TIMEOUT_MS = 1500;

  // Snabb dubbel 32-bit FNV-1a-hash + längd för inline-skript.
  function hashText(str) {
    var s = String(str == null ? '' : str);
    var h1 = 0x811c9dc5;
    var h2 = 0x01000193;
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      h1 ^= c;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= c ^ (i & 0xff);
      h2 = Math.imul(h2, 0x85ebca6b);
    }
    var hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
    var hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
    return s.length + ':' + hex1 + '_' + hex2;
  }

  function cacheKeyForScript(meta) {
    if (meta && typeof meta.srcAttr === 'string' && meta.srcAttr.trim()) {
      return CACHE_PREFIX + 'src:' + meta.srcAttr.trim();
    }
    return CACHE_PREFIX + 'inline:' + hashText((meta && meta.inlineCode) || '');
  }

  function shouldUseExternalCache(loc) {
    var search = (loc && loc.search) || '';
    if (/[?&]nocache=1(&|$)/.test(search)) return false;
    if (/[?&]cache=1(&|$)/.test(search)) return true;
    var host = (loc && loc.hostname) || '';
    if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]') {
      return false;
    }
    return true;
  }

  function shouldUseInlineCache(loc) {
    var search = (loc && loc.search) || '';
    return !/[?&]nocache=1(&|$)/.test(search);
  }

  function transformSource(babel, code, filename) {
    return babel.transform(code, {
      filename: filename,
      presets: ['react'],
      plugins: [],
      sourceMaps: false,
      compact: true
    }).code;
  }

  function noopCache() {
    return {
      getMany: function () { return Promise.resolve({}); },
      putAndPrune: function () { return Promise.resolve(); }
    };
  }

  function createCache(indexedDBImpl, timeoutMs) {
    if (!indexedDBImpl || typeof indexedDBImpl.open !== 'function') {
      return noopCache();
    }

    var openTimeout = typeof timeoutMs === 'number' ? timeoutMs : DB_OPEN_TIMEOUT_MS;
    var dbPromise = null;

    function openDb() {
      if (dbPromise) return dbPromise;
      dbPromise = new Promise(function (resolve) {
        var settled = false;
        var finish = function (db) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(db || null);
        };
        var timer = setTimeout(function () { finish(null); }, openTimeout);

        try {
          var req = indexedDBImpl.open(DB_NAME, 1);
          req.onupgradeneeded = function (evt) {
            try {
              var db = (evt && evt.target && evt.target.result) || req.result;
              if (db && !db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME);
              }
            } catch (e) {}
          };
          req.onsuccess = function () {
            finish(req.result || null);
          };
          req.onerror = function () { finish(null); };
          req.onblocked = function () { finish(null); };
        } catch (e) {
          finish(null);
        }
      });
      return dbPromise;
    }

    function getMany(keys) {
      if (!keys || keys.length === 0) return Promise.resolve({});
      return openDb().then(function (db) {
        if (!db) return {};
        return new Promise(function (resolve) {
          var result = {};
          var pending = keys.length;
          var done = false;
          var finish = function () {
            if (done) return;
            done = true;
            resolve(result);
          };
          try {
            var tx = db.transaction(STORE_NAME, 'readonly');
            var store = tx.objectStore(STORE_NAME);
            tx.oncomplete = finish;
            tx.onerror = finish;
            tx.onabort = finish;
            for (var i = 0; i < keys.length; i++) {
              (function (key) {
                try {
                  var req = store.get(key);
                  req.onsuccess = function () {
                    if (typeof req.result === 'string') {
                      result[key] = req.result;
                    }
                    pending--;
                    if (pending === 0) finish();
                  };
                  req.onerror = function () {
                    pending--;
                    if (pending === 0) finish();
                  };
                } catch (e) {
                  pending--;
                  if (pending === 0) finish();
                }
              })(keys[i]);
            }
          } catch (e) {
            finish();
          }
        });
      }).catch(function () { return {}; });
    }

    function putAndPrune(entries, activeKeys) {
      var entryKeys = entries ? Object.keys(entries) : [];
      if (entryKeys.length === 0) return Promise.resolve();
      var activeSet = {};
      if (activeKeys) {
        for (var i = 0; i < activeKeys.length; i++) {
          activeSet[activeKeys[i]] = true;
        }
      }
      return openDb().then(function (db) {
        if (!db) return;
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction(STORE_NAME, 'readwrite');
            var store = tx.objectStore(STORE_NAME);
            tx.oncomplete = function () { resolve(); };
            tx.onerror = function () { resolve(); };
            tx.onabort = function () { resolve(); };

            for (var i = 0; i < entryKeys.length; i++) {
              var k = entryKeys[i];
              if (typeof entries[k] === 'string') {
                store.put(entries[k], k);
              }
            }

            if (typeof store.getAllKeys === 'function') {
              var keysReq = store.getAllKeys();
              keysReq.onsuccess = function () {
                var all = keysReq.result || [];
                for (var j = 0; j < all.length; j++) {
                  if (!activeSet[all[j]]) {
                    try { store.delete(all[j]); } catch (e) {}
                  }
                }
              };
            } else if (typeof store.openKeyCursor === 'function') {
              var cursorReq = store.openKeyCursor();
              cursorReq.onsuccess = function (evt) {
                var cursor = evt && evt.target ? evt.target.result : cursorReq.result;
                if (cursor) {
                  if (!activeSet[cursor.key]) {
                    try { store.delete(cursor.key); } catch (e) {}
                  }
                  cursor.continue();
                }
              };
            }
          } catch (e) {
            resolve();
          }
        });
      }).catch(function () {});
    }

    return { getMany: getMany, putAndPrune: putAndPrune };
  }

  function disableBabelAutoRun(babel) {
    if (babel && typeof babel.disableScriptTags === 'function') {
      try { babel.disableScriptTags(); } catch (e) {}
    }
  }

  function loadBabel(doc, win, babelUrl) {
    if (win && win.Babel && typeof win.Babel.transform === 'function') {
      disableBabelAutoRun(win.Babel);
      return Promise.resolve(win.Babel);
    }
    return new Promise(function (resolve, reject) {
      var script = doc.createElement('script');
      script.src = babelUrl || BABEL_URL;
      script.async = true;
      script.onload = function () {
        var babel = win && win.Babel;
        disableBabelAutoRun(babel);
        if (!babel || typeof babel.transform !== 'function') {
          reject(new Error('Babel loaded without transform()'));
          return;
        }
        resolve(babel);
      };
      script.onerror = function () {
        reject(new Error('Failed to load Babel from ' + (babelUrl || BABEL_URL)));
      };
      (doc.head || doc.documentElement).appendChild(script);
    });
  }

  function executeScript(doc, code, label) {
    var script = doc.createElement('script');
    script.text = label ? (code + '\n//# sourceURL=' + label) : code;
    (doc.head || doc.documentElement).appendChild(script);
  }

  function boot(opts) {
    var o = opts || {};
    var win = o.window || (typeof window !== 'undefined' ? window : null);
    var doc = o.document || (win && win.document) || (typeof document !== 'undefined' ? document : null);
    if (!doc) return Promise.resolve({ total: 0, hits: 0, misses: 0, usedBabel: false });

    var loc = o.location || (win && win.location) || null;
    var fetchFn = o.fetch || (win && typeof win.fetch === 'function' ? win.fetch.bind(win) : null);
    var babelUrl = o.babelUrl || BABEL_URL;
    var cache = o.cache || createCache(o.indexedDB !== undefined ? o.indexedDB : (win && win.indexedDB));
    var executeFn = o.execute || function (code, label) { executeScript(doc, code, label); };
    var loadBabelFn = o.loadBabel || function () { return loadBabel(doc, win, babelUrl); };

    var nodes = doc.querySelectorAll('script[type="text/babel"], script[type="text/jsx"]');
    var descriptors = [];
    var cacheableKeys = [];
    var activeKeys = [];
    var useExtCache = shouldUseExternalCache(loc);
    var useInlCache = shouldUseInlineCache(loc);

    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var srcAttr = el.getAttribute ? el.getAttribute('src') : (el.src || null);
      var hasSrc = typeof srcAttr === 'string' && srcAttr.trim().length > 0;
      var inlineCode = hasSrc ? null : (el.textContent != null ? el.textContent : (el.innerHTML || ''));
      var label = hasSrc
        ? srcAttr.trim()
        : ((el.getAttribute && el.getAttribute('data-module')) || ('inline-babel-' + (i + 1) + '.jsx'));
      var key = cacheKeyForScript({ srcAttr: hasSrc ? srcAttr : null, inlineCode: inlineCode });
      var allowCache = hasSrc ? useExtCache : useInlCache;

      descriptors.push({
        el: el,
        srcAttr: hasSrc ? srcAttr.trim() : null,
        fetchUrl: hasSrc ? (el.src || srcAttr.trim()) : null,
        inlineCode: inlineCode,
        label: label,
        key: key,
        allowCache: allowCache
      });

      activeKeys.push(key);
      if (allowCache) cacheableKeys.push(key);
    }

    if (descriptors.length === 0) {
      return Promise.resolve({ total: 0, hits: 0, misses: 0, usedBabel: false });
    }

    return Promise.resolve()
      .then(function () { return cache.getMany(cacheableKeys); })
      .catch(function () { return {}; })
      .then(function (cachedMap) {
        var cached = cachedMap || {};
        var compiled = new Array(descriptors.length);
        var misses = [];
        var hits = 0;

        for (var i = 0; i < descriptors.length; i++) {
          var d = descriptors[i];
          if (d.allowCache && Object.prototype.hasOwnProperty.call(cached, d.key) && typeof cached[d.key] === 'string') {
            compiled[i] = cached[d.key];
            hits++;
          } else {
            misses.push({ idx: i, desc: d });
          }
        }

        // Snabbspår: 100 % cacheträff — ladda varken Babel eller .jsx-filer.
        if (misses.length === 0) {
          for (var j = 0; j < descriptors.length; j++) {
            executeFn(compiled[j], descriptors[j].label);
          }
          return { total: descriptors.length, hits: hits, misses: 0, usedBabel: false };
        }

        // Miss-spår: hämta saknade externa .jsx-filer och Babel parallellt.
        var babelPromise = loadBabelFn();
        var sourcePromises = misses.map(function (m) {
          var d = m.desc;
          if (!d.fetchUrl) {
            return Promise.resolve(d.inlineCode || '');
          }
          if (!fetchFn) {
            return Promise.reject(new Error('No fetch available to load ' + d.label));
          }
          return fetchFn(d.fetchUrl).then(function (res) {
            if (!res || !res.ok) {
              var status = res ? res.status : 'unknown';
              throw new Error('Failed to load ' + d.label + ' (HTTP ' + status + ')');
            }
            return res.text();
          });
        });

        return Promise.all([babelPromise, Promise.all(sourcePromises)]).then(function (results) {
          var babel = results[0];
          var sources = results[1];
          var newEntries = {};
          var newCount = 0;

          for (var k = 0; k < misses.length; k++) {
            var miss = misses[k];
            var out = transformSource(babel, sources[k], miss.desc.label);
            compiled[miss.idx] = out;
            if (miss.desc.allowCache) {
              newEntries[miss.desc.key] = out;
              newCount++;
            }
          }

          for (var mIdx = 0; mIdx < descriptors.length; mIdx++) {
            executeFn(compiled[mIdx], descriptors[mIdx].label);
          }

          if (newCount > 0) {
            Promise.resolve()
              .then(function () { return cache.putAndPrune(newEntries, activeKeys); })
              .catch(function () {});
          }

          return {
            total: descriptors.length,
            hits: hits,
            misses: misses.length,
            usedBabel: true
          };
        });
      });
  }

  return {
    DB_NAME: DB_NAME,
    STORE_NAME: STORE_NAME,
    CACHE_PREFIX: CACHE_PREFIX,
    BABEL_URL: BABEL_URL,
    hashText: hashText,
    cacheKeyForScript: cacheKeyForScript,
    shouldUseExternalCache: shouldUseExternalCache,
    shouldUseInlineCache: shouldUseInlineCache,
    transformSource: transformSource,
    createCache: createCache,
    loadBabel: loadBabel,
    boot: boot
  };
});
