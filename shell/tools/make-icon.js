'use strict';
// Generates the placeholder tray icon (assets/tray.ico): a dark disc with a teal-to-violet ring.
// Original artwork drawn in code. Run: node tools/make-icon.js
const fs = require('fs');
const path = require('path');

function pixels(size) {
  const px = Buffer.alloc(size * size * 4);
  const c = (size - 1) / 2; const rOuter = size / 2 - 0.5; const rRing = rOuter * 0.62;
  const mix = (a, b, t) => Math.round(a + (b - a) * t);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - c; const dy = y - c; const d = Math.hypot(dx, dy);
      const alpha = Math.max(0, Math.min(1, rOuter + 0.5 - d));          // anti-aliased edge
      let r = 11, g = 16, b = 32;                                         // #0b1020 disc
      const ring = Math.max(0, 1 - Math.abs(d - rRing) / Math.max(1, size / 10));
      if (ring > 0) {
        const t = (Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI);         // teal -> violet around the ring
        const cr = mix(0x38, 0xa7, t), cg = mix(0xe1, 0x8b, t), cb = mix(0xd6, 0xfa, t);
        r = mix(r, cr, ring); g = mix(g, cg, ring); b = mix(b, cb, ring);
      }
      const row = size - 1 - y;                                           // BMP rows are bottom-up
      const i = (row * size + x) * 4;
      px[i] = b; px[i + 1] = g; px[i + 2] = r; px[i + 3] = Math.round(alpha * 255);
    }
  }
  return px;
}

function bmpEntry(size) {
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0); header.writeInt32LE(size, 4); header.writeInt32LE(size * 2, 8);
  header.writeUInt16LE(1, 12); header.writeUInt16LE(32, 14);
  const maskRow = Math.ceil(size / 32) * 4;
  return Buffer.concat([header, pixels(size), Buffer.alloc(maskRow * size)]);
}

function buildIco(sizes) {
  const images = sizes.map(bmpEntry);
  const dir = Buffer.alloc(6 + 16 * sizes.length);
  dir.writeUInt16LE(0, 0); dir.writeUInt16LE(1, 2); dir.writeUInt16LE(sizes.length, 4);
  let offset = dir.length;
  sizes.forEach((s, i) => {
    const o = 6 + 16 * i;
    dir.writeUInt8(s >= 256 ? 0 : s, o); dir.writeUInt8(s >= 256 ? 0 : s, o + 1);
    dir.writeUInt16LE(1, o + 4); dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(images[i].length, o + 8); dir.writeUInt32LE(offset, o + 12);
    offset += images[i].length;
  });
  return Buffer.concat([dir, ...images]);
}

if (require.main === module) {
  const out = path.join(__dirname, '..', 'assets', 'tray.ico');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, buildIco([16, 24, 32, 48]));
  console.log('wrote', out);
  // App icon for the .exe (installers want a 256 px image).
  const app = path.join(__dirname, '..', 'build', 'icon.ico');
  fs.mkdirSync(path.dirname(app), { recursive: true });
  fs.writeFileSync(app, buildIco([16, 24, 32, 48, 64, 128, 256]));
  console.log('wrote', app);
}
module.exports = { buildIco };
