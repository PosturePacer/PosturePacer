#!/usr/bin/env node
/*
 * scripts/build-vercel.js
 * Zero-dependency build script for Vercel deploys:
 * - Precompiles all <script type="text/babel"> (js/ui-*.jsx + inline App script)
 *   into plain deferred JS files using the already-vendored babel-standalone.
 * - Outputs the deployable static site into dist/ without modifying any source
 *   files, so local zero-build development (npx serve .) remains unchanged.
 * - Drops babel-standalone (2.8 MB), jsx-loader.js, and raw .jsx files from dist/.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const ROOT_EXCLUDES = new Set([
  '.git',
  '.github',
  '.vercel',
  '.gitignore',
  '.vercelignore',
  'node_modules',
  'dist',
  'docs',
  'tests',
  'scripts',
  'android',
  'AGENTS.md'
]);

const SKIP_REL_PATHS = new Set([
  'js/vendor/babel-standalone-7.24.7.min.js',
  'js/jsx-loader.js'
]);

function copyStaticTree(srcRoot, outRoot, relDir) {
  const srcDir = relDir ? path.join(srcRoot, relDir) : srcRoot;
  const outDir = relDir ? path.join(outRoot, relDir) : outRoot;
  fs.mkdirSync(outDir, { recursive: true });

  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!relDir && ROOT_EXCLUDES.has(entry.name)) continue;
    if (entry.name.endsWith('.pdf')) continue;

    const relPath = relDir ? relDir + '/' + entry.name : entry.name;
    if (SKIP_REL_PATHS.has(relPath)) continue;
    if (relPath.startsWith('js/') && entry.name.endsWith('.jsx')) continue;

    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(outDir, entry.name);
    if (entry.isDirectory()) {
      copyStaticTree(srcRoot, outRoot, relPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, dstPath);
    }
  }
}

function compileJsx(Babel, code, filename) {
  const out = Babel.transform(code, {
    filename,
    presets: ['react'],
    plugins: [],
    sourceMaps: false,
    compact: true
  }).code;
  // Validate syntax in V8 so a bad compile never ships.
  new vm.Script(out, { filename });
  return out;
}

function build({ rootDir, outDir, quiet } = {}) {
  const root = path.resolve(rootDir || path.join(__dirname, '..'));
  const dist = path.resolve(outDir || path.join(root, 'dist'));
  const t0 = Date.now();

  const Babel = require(path.join(root, 'js/vendor/babel-standalone-7.24.7.min.js'));

  fs.rmSync(dist, { recursive: true, force: true });
  copyStaticTree(root, dist, '');

  const indexPath = path.join(root, 'index.html');
  let html = fs.readFileSync(indexPath, 'utf8');

  // 1. Remove runtime jsx-loader script tag (no longer needed once precompiled).
  html = html.replace(/^[ \t]*<script\b[^>]*\bsrc="js\/jsx-loader\.js(?:\?[^"]*)?"[^>]*><\/script>[ \t]*\r?\n?/m, '');

  // 2. Precompile external <script type="text/babel" src="js/ui-*.jsx?v=N"></script>.
  const compiledFiles = [];
  const externalRe = /<script\b[^>]*\btype=["']text\/(?:babel|jsx)["'][^>]*\bsrc=["']([^"']+)["'][^>]*><\/script>/g;
  html = html.replace(externalRe, (_match, rawSrc) => {
    const qIdx = rawSrc.indexOf('?');
    const relSrc = qIdx === -1 ? rawSrc : rawSrc.slice(0, qIdx);
    const fullSrc = path.join(root, relSrc);
    if (!fs.existsSync(fullSrc)) {
      throw new Error('Missing JSX source referenced in index.html: ' + relSrc);
    }
    const source = fs.readFileSync(fullSrc, 'utf8');
    const outRel = relSrc.replace(/\.jsx$/i, '.compiled.js');
    const compiled = compileJsx(Babel, source, relSrc);
    const hash = crypto.createHash('sha256').update(compiled).digest('hex').slice(0, 10);
    const outFull = path.join(dist, outRel);
    fs.mkdirSync(path.dirname(outFull), { recursive: true });
    fs.writeFileSync(outFull, compiled, 'utf8');
    compiledFiles.push({ src: relSrc, out: `${outRel}?v=${hash}`, bytes: Buffer.byteLength(compiled, 'utf8') });
    return `<script defer src="${outRel}?v=${hash}"></script>`;
  });

  // 2b. Content-hash all non-vendor plain js/*.js script tags (skipping *.compiled.js already hashed above).
  const plainJsRe = /<script\b([^>]*?)\bsrc=["'](js\/(?!vendor\/)[^"'?]+\.js)(?:\?[^"']*)?["']([^>]*)><\/script>/g;
  html = html.replace(plainJsRe, (match, pre, relSrc, post) => {
    if (relSrc.endsWith('.compiled.js')) return match;
    const outFull = path.join(dist, relSrc);
    if (!fs.existsSync(outFull)) {
      throw new Error('Missing JS asset referenced in index.html: ' + relSrc);
    }
    const hash = crypto.createHash('sha256').update(fs.readFileSync(outFull)).digest('hex').slice(0, 10);
    return `<script${pre}src="${relSrc}?v=${hash}"${post}></script>`;
  });

  // 2c. Content-hash local css/*.css stylesheet links.
  const cssRe = /<link\b([^>]*?)\bhref=["'](css\/[^"'?]+\.css)(?:\?[^"']*)?["']([^>]*)>/g;
  html = html.replace(cssRe, (_match, pre, relHref, post) => {
    const outFull = path.join(dist, relHref);
    if (!fs.existsSync(outFull)) {
      throw new Error('Missing CSS asset referenced in index.html: ' + relHref);
    }
    const hash = crypto.createHash('sha256').update(fs.readFileSync(outFull)).digest('hex').slice(0, 10);
    return `<link${pre}href="${relHref}?v=${hash}"${post}>`;
  });

  // 3. Precompile inline <script type="text/babel">...</script> into a hashed .js file.
  let inlineIdx = 0;
  const inlineRe = /<script\b[^>]*\btype=["']text\/(?:babel|jsx)["'][^>]*>([\s\S]*?)<\/script>/g;
  html = html.replace(inlineRe, (_match, innerCode) => {
    inlineIdx++;
    const baseName = inlineIdx === 1 ? 'js/app-main.compiled.js' : `js/app-main-${inlineIdx}.compiled.js`;
    const compiled = compileJsx(Babel, innerCode, baseName);
    const hash = crypto.createHash('sha256').update(compiled).digest('hex').slice(0, 10);
    const outFull = path.join(dist, baseName);
    fs.mkdirSync(path.dirname(outFull), { recursive: true });
    fs.writeFileSync(outFull, compiled, 'utf8');
    compiledFiles.push({ src: `inline#${inlineIdx}`, out: `${baseName}?v=${hash}`, bytes: Buffer.byteLength(compiled, 'utf8') });
    return `<script defer src="${baseName}?v=${hash}"></script>`;
  });

  if (/type=["']text\/(?:babel|jsx)["']/.test(html)) {
    throw new Error('Build error: uncompiled text/babel script tag remains in dist/index.html');
  }
  if (/babel-standalone/.test(html)) {
    throw new Error('Build error: babel-standalone reference remains in dist/index.html');
  }
  const scriptTags = [...html.matchAll(/<script\b([^>]*)>/gi)];
  for (const [, attrs] of scriptTags) {
    if (!/\bsrc\s*=/.test(attrs)) {
      throw new Error('Build error: inline <script> tag remains in dist/index.html (violates script-src \'self\')');
    }
  }

  fs.writeFileSync(path.join(dist, 'index.html'), html, 'utf8');

  const elapsedMs = Date.now() - t0;
  const summary = {
    dist,
    compiledCount: compiledFiles.length,
    compiledFiles,
    indexBytes: Buffer.byteLength(html, 'utf8'),
    elapsedMs
  };

  if (!quiet) {
    console.log(`[build-vercel] Compiled ${compiledFiles.length} JSX scripts in ${elapsedMs} ms -> ${path.relative(root, dist) || dist}/`);
    console.log(`[build-vercel] dist/index.html: ${(summary.indexBytes / 1024).toFixed(1)} KB`);
  }
  return summary;
}

if (require.main === module) {
  build();
}

module.exports = { build };
