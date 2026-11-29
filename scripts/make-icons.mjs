#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SIZES = [16, 32, 48, 128];

// Lucide "pen-tool" geometry in a 24x24 viewBox, stroke-only.
const STROKES = [
  { pts: [[12, 19], [19, 12], [22, 15], [15, 22]], closed: true },
  { pts: [[18, 13], [16.5, 5.5], [2, 2], [5.5, 16.5], [13, 18]], closed: true },
  { pts: [[2, 2], [9.586, 9.586]], closed: false }
];
const CIRCLE = { cx: 11, cy: 11, r: 2 };
const STROKE_W = 2;
const BG = [180, 83, 9];
const FG = [255, 255, 255];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([length, typeBuf, data, crc]);
}

function encodePNG(size, rgba) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function insideRoundRect(x, y, x0, y0, x1, y1, r) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= r * r;
}

function penHit(x, y) {
  const half = STROKE_W / 2;
  for (const stroke of STROKES) {
    const n = stroke.pts.length;
    const segments = stroke.closed ? n : n - 1;
    for (let i = 0; i < segments; i++) {
      const a = stroke.pts[i];
      const b = stroke.pts[(i + 1) % n];
      if (distToSegment(x, y, a[0], a[1], b[0], b[1]) <= half) return true;
    }
  }
  return Math.abs(Math.hypot(x - CIRCLE.cx, y - CIRCLE.cy) - CIRCLE.r) <= half;
}

function renderRGBA(size) {
  const SS = 4;
  const samples = SS * SS;
  const pxw = size * SS;
  const out = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let sumR = 0, sumG = 0, sumB = 0, sumA = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const ux = ((px * SS + sx + 0.5) / pxw) * 24;
          const uy = ((py * SS + sy + 0.5) / pxw) * 24;
          let r = 0, g = 0, b = 0, a = 0;
          if (insideRoundRect(ux, uy, 0.5, 0.5, 23.5, 23.5, 5.5)) {
            r = BG[0]; g = BG[1]; b = BG[2]; a = 255;
          }
          if (penHit(ux, uy)) {
            r = FG[0]; g = FG[1]; b = FG[2]; a = 255;
          }
          sumR += r; sumG += g; sumB += b; sumA += a;
        }
      }
      const i = (py * size + px) * 4;
      if (sumA > 0) {
        out[i] = Math.round((sumR / sumA) * 255);
        out[i + 1] = Math.round((sumG / sumA) * 255);
        out[i + 2] = Math.round((sumB / sumA) * 255);
      }
      out[i + 3] = Math.round(sumA / samples);
    }
  }
  return out;
}

const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
  <rect x="0.5" y="0.5" width="23" height="23" rx="5.5" fill="#b45309"/>
  <g fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="m12 19 7-7 3 3-7 7-3-3z"/>
    <path d="m18 13-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/>
    <path d="m2 2 7.586 7.586"/>
    <circle cx="11" cy="11" r="2"/>
  </g>
</svg>
`;

export function generateIcons(outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  for (const size of SIZES) {
    const file = path.join(outDir, `icon${size}.png`);
    fs.writeFileSync(file, encodePNG(size, renderRGBA(size)));
    console.log('[icons] ' + path.relative(ROOT, file));
  }
  fs.writeFileSync(path.join(outDir, 'icon.svg'), ICON_SVG);
  console.log('[icons] ' + path.relative(ROOT, path.join(outDir, 'icon.svg')));
}

const isCli = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isCli) {
  const target = process.argv[2] ? path.resolve(process.argv[2]) : path.join(ROOT, 'dist', 'extension', 'icons');
  generateIcons(target);
}