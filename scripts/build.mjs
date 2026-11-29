#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createZip, walkFiles } from './zip.mjs';
import { generateIcons } from './make-icons.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const version = pkg.version;

function read(...parts) {
  return fs.readFileSync(path.join(ROOT, ...parts), 'utf8');
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(from, to);
    else fs.copyFileSync(from, to);
  }
}

function assertFile(file) {
  if (!fs.existsSync(file)) throw new Error('缺少构建所需文件：' + file);
}

function buildLib() {
  const libDir = path.join(DIST, 'lib');
  fs.mkdirSync(libDir, { recursive: true });

  const css = read('src', 'annotate.css');
  const core = read('src', 'annotate.js').replace(/var VERSION = '[^']+';/, "var VERSION = '" + version + "';");
  const freehand = read('vendor', 'perfect-freehand.js');
  const banner =
    '/*! KX-网页批注（kx-web-annotate）v' + version + ' | MIT License\n' +
    ' *  单文件版：核心 + perfect-freehand + CSS 已内联。\n' +
    ' *  用法：<script src="kx-annotate.js"></script>\n' +
    ' */\n';

  const bundle =
    banner +
    'window.__KX_ANNOTATE_CSS__ = ' + JSON.stringify(css) + ';\n' +
    freehand + '\n' +
    core;

  fs.writeFileSync(path.join(libDir, 'kx-annotate.js'), bundle);
  fs.writeFileSync(path.join(libDir, 'kx-annotate.css'), css);
  fs.copyFileSync(path.join(ROOT, 'LICENSE'), path.join(libDir, 'LICENSE'));

  const files = [
    { name: 'kx-annotate.js', data: bundle },
    { name: 'kx-annotate.css', data: css },
    { name: 'LICENSE', data: fs.readFileSync(path.join(ROOT, 'LICENSE')) },
    { name: 'README.md', data: fs.readFileSync(path.join(ROOT, 'README.md')) }
  ];
  const zipPath = path.join(DIST, 'kx-web-annotate-lib-' + version + '.zip');
  createZip(zipPath, files);
  return zipPath;
}

function buildExtension() {
  const extDir = path.join(DIST, 'extension');
  copyDir(path.join(ROOT, 'extension'), extDir);

  const vendorDir = path.join(extDir, 'vendor');
  fs.mkdirSync(vendorDir, { recursive: true });
  const core = read('src', 'annotate.js').replace(/var VERSION = '[^']+';/, "var VERSION = '" + version + "';");
  fs.writeFileSync(path.join(vendorDir, 'annotate.js'), core);
  fs.copyFileSync(path.join(ROOT, 'src', 'annotate.css'), path.join(vendorDir, 'annotate.css'));
  fs.copyFileSync(path.join(ROOT, 'vendor', 'perfect-freehand.js'), path.join(vendorDir, 'perfect-freehand.js'));

  const manifestPath = path.join(extDir, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  manifest.version = version;
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');

  generateIcons(path.join(extDir, 'icons'));
  for (const f of ['manifest.json', 'background.js', 'popup.html', 'options.html', 'ui.css',
    'vendor/annotate.js', 'vendor/annotate.css', 'vendor/perfect-freehand.js',
    'icons/icon16.png', 'icons/icon32.png', 'icons/icon48.png', 'icons/icon128.png']) {
    assertFile(path.join(extDir, f));
  }

  const zipPath = path.join(DIST, 'kx-web-annotate-extension-' + version + '.zip');
  createZip(zipPath, walkFiles(extDir));
  return zipPath;
}

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });
assertFile(path.join(ROOT, 'README.md'));

const libZip = buildLib();
const extZip = buildExtension();

const kb = (file) => (fs.statSync(file).size / 1024).toFixed(1) + ' KB';
console.log('\n构建完成 v' + version);
console.log('  扩展目录  dist/extension');
console.log('  扩展制品  ' + path.relative(ROOT, extZip) + '  (' + kb(extZip) + ')');
console.log('  库制品    ' + path.relative(ROOT, libZip) + '  (' + kb(libZip) + ')');