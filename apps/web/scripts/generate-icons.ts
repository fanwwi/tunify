import zlib from 'zlib';
import fs from 'fs';
import path from 'path';

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function inRoundedRect(x: number, y: number, rx: number, ry: number, rw: number, rh: number, r: number): boolean {
  if (x < rx || x > rx + rw || y < ry || y > ry + rh) return false;
  const cx = Math.max(rx + r, Math.min(x, rx + rw - r));
  const cy = Math.max(ry + r, Math.min(y, ry + rh - r));
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= r * r;
}

/**
 * Generates crisp geometric TUNIFY app icons:
 * Deep obsidian #090710 canvas -> Neon Violet #7C3AED -> #A855F7 sculpted tile -> geometric harmonic "T" frequency bars.
 */
function generateTunifyIconPng(size: number, maskable = false): Buffer {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const pad = maskable ? size * 0.16 : size * 0.06;
  const tile = size - pad * 2;
  const radius = tile * 0.27;

  // Normalized coordinates inside tile [0..1]
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;

      // Primary background #090710
      let r = 9;
      let g = 7;
      let b = 16;

      if (inRoundedRect(x, y, pad, pad, tile, tile, radius)) {
        const u = (x - pad) / tile;
        const v = (y - pad) / tile;
        const t = (u + v) * 0.5;

        // Subtle diagonal violet gradient (#7C3AED -> #A855F7 -> #5B21B6)
        r = Math.round(124 * (1 - t) + 148 * t * 0.85);
        g = Math.round(58 * (1 - t) + 64 * t * 0.7);
        b = Math.round(237 * (1 - t) + 220 * t);

        // Top crossbar of geometric "T"
        const topBar = inRoundedRect(u, v, 0.21, 0.25, 0.58, 0.1, 0.05);
        // Center frequency bar
        const centerBar = inRoundedRect(u, v, 0.45, 0.4, 0.1, 0.36, 0.05);
        // Left & right harmonic resonance bars
        const leftBar = inRoundedRect(u, v, 0.28, 0.44, 0.085, 0.21, 0.042);
        const rightBar = inRoundedRect(u, v, 0.635, 0.44, 0.085, 0.21, 0.042);

        if (topBar || centerBar) {
          r = 247;
          g = 244;
          b = 255;
        } else if (leftBar || rightBar) {
          r = 216;
          g = 180;
          b = 254;
        }
      }

      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

const outDir = path.resolve(__dirname, '../public/icons');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'icon-192.png'), generateTunifyIconPng(192, false));
fs.writeFileSync(path.join(outDir, 'icon-512.png'), generateTunifyIconPng(512, false));
fs.writeFileSync(path.join(outDir, 'icon-maskable-512.png'), generateTunifyIconPng(512, true));
fs.writeFileSync(path.join(outDir, 'apple-touch-icon.png'), generateTunifyIconPng(180, false));
console.log('Generated TUNIFY geometric PWA PNG icons in', outDir);
