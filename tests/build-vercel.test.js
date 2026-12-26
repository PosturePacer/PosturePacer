/*
 * Dependency-free test for scripts/build-vercel.js
 * Run: node tests/build-vercel.test.js
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { build } = require('../scripts/build-vercel.js');

const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'posturepacer-dist-'));

try {
  const summary = build({ quiet: true, outDir: tmpOut });

  assert.strictEqual(summary.compiledCount, 10, 'Expected 9 external UI files + 1 inline script');

  const html = fs.readFileSync(path.join(tmpOut, 'index.html'), 'utf8');
  assert.ok(!/type=["']text\/(?:babel|jsx)["']/.test(html), 'dist/index.html must not contain text/babel scripts');
  assert.ok(!/babel-standalone/.test(html), 'dist/index.html must not reference babel-standalone');
  assert.ok(!/jsx-loader\.js/.test(html), 'dist/index.html must not reference jsx-loader.js');
  assert.ok(summary.indexBytes < 120 * 1024, 'dist/index.html should be compact without inline 278KB JSX');

  // Verify ZERO inline <script> tags remain in dist/index.html
  const allScripts = [...html.matchAll(/<script\b([^>]*)>/gi)];
  assert.ok(allScripts.length > 0, 'Expected script tags in dist/index.html');
  for (const [, attrs] of allScripts) {
    assert.ok(/\bsrc\s*=/.test(attrs), 'Found inline <script> tag without src in dist/index.html: ' + attrs);
  }

  // Verify vercel.json CSP script-src is strict 'self'
  const vercelCfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'vercel.json'), 'utf8'));
  const globalHeaders = vercelCfg.headers.find(h => h.source === '/(.*)').headers;
  const csp = globalHeaders.find(h => h.key === 'Content-Security-Policy').value;
  const scriptSrcMatch = /script-src\s+([^;]+)/i.exec(csp);
  assert.ok(scriptSrcMatch, 'CSP must define script-src');
  assert.strictEqual(scriptSrcMatch[1].trim(), "'self'", "script-src must be strictly 'self'");
  assert.ok(!/unsafe-eval|unsafe-inline/i.test(scriptSrcMatch[1]), 'script-src must not allow unsafe-eval or unsafe-inline');

  // Verify every compiled script tag points to an existing, valid JS file in dist/ with a matching 10-char SHA-256 hash
  const crypto = require('crypto');
  const sha10 = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 10);
  const compiledTags = [...html.matchAll(/<script\s+defer\s+src="(js\/[^"]+\.compiled\.js)\?v=([^"]+)"><\/script>/g)];
  assert.strictEqual(compiledTags.length, 10, 'Expected 10 deferred compiled script tags in dist/index.html');
  for (const [, relPath, version] of compiledTags) {
    const full = path.join(tmpOut, relPath);
    assert.ok(fs.existsSync(full), 'Missing compiled output: ' + relPath);
    const raw = fs.readFileSync(full);
    const code = raw.toString('utf8');
    assert.ok(code.length > 100, 'Compiled file unexpectedly small: ' + relPath);
    assert.match(version, /^[0-9a-f]{10}$/, 'Compiled script should use 10-char hex hash: ' + relPath);
    assert.strictEqual(version, sha10(raw), 'Compiled script hash mismatch: ' + relPath);
    new vm.Script(code, { filename: relPath });
  }

  // Verify every non-vendor plain js/*.js tag also carries a matching 10-char SHA-256 hash
  const plainTags = [...html.matchAll(/<script\b[^>]*\bsrc="(js\/(?!vendor\/)[^"'?]+\.js)(?:\?v=([^"]*))?"[^>]*><\/script>/g)]
    .filter(([, relPath]) => !relPath.endsWith('.compiled.js'));
  assert.ok(plainTags.length >= 15, 'Expected non-vendor plain js/*.js script tags in dist/index.html');
  for (const [, relPath, version] of plainTags) {
    const full = path.join(tmpOut, relPath);
    assert.ok(fs.existsSync(full), 'Missing plain JS asset: ' + relPath);
    assert.match(version || '', /^[0-9a-f]{10}$/, 'Plain JS script should use 10-char hex hash: ' + relPath);
    assert.strictEqual(version, sha10(fs.readFileSync(full)), 'Plain JS script hash mismatch: ' + relPath);
  }

  // Verify Babel, jsx-loader, raw JSX, docs, tests, scripts, android are excluded from dist/
  for (const excluded of [
    'js/vendor/babel-standalone-7.24.7.min.js',
    'js/jsx-loader.js',
    'js/ui-shared.jsx',
    'docs',
    'tests',
    'scripts',
    'android',
    'AGENTS.md'
  ]) {
    assert.ok(!fs.existsSync(path.join(tmpOut, excluded)), 'Should be excluded from dist/: ' + excluded);
  }

  // Verify essential static assets exist in dist/
  for (const required of [
    'index.html',
    'privacy.html',
    'manifest.json',
    'cardio-notification-worker.js',
    'changelog.json',
    'android-version.json',
    'js/theme-init.js',
    'js/vendor/react-18.3.1.min.js',
    'js/vendor/react-dom-18.3.1.min.js',
    'js/vendor/tailwindcss-3.4.17.js',
    'js/i18n.js',
    'js/pots-registry.js',
    'js/bike-ftms.js',
    'js/bike-hr-controller.js'
  ]) {
    assert.ok(fs.existsSync(path.join(tmpOut, required)), 'Missing required static file in dist/: ' + required);
  }

  console.log('  ok  scripts/build-vercel.js precompiles all 10 JSX scripts into clean dist/ with strict CSP (' + summary.elapsedMs + ' ms)');
  console.log('\n1 passed, 0 failed');
} finally {
  fs.rmSync(tmpOut, { recursive: true, force: true });
}
