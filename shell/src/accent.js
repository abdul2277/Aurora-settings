'use strict';
// Accent colour from a wallpaper. Input is a small BGRA bitmap (Electron's toBitmap on Windows).
// Picks the strongest vivid hue bucket, ignoring near-grey, near-black and near-white pixels,
// then fixes the lightness so it reads well as an accent on a dark panel.

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b); const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min; const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function hslToHex(h, s, l) {
  const k = (n) => (n + h / 30) % 12; const a = s * Math.min(l, 1 - l);
  const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
  return '#' + [f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

function accentFromBitmap(buf, { order = 'bgra', buckets = 24 } = {}) {
  if (!buf || buf.length < 4) return null;
  const size = 360 / buckets;
  const b = Array.from({ length: buckets }, () => ({ weight: 0, n: 0, h: 0, s: 0 }));
  for (let i = 0; i + 3 < buf.length; i += 4) {
    const [r, g, bl] = order === 'bgra' ? [buf[i + 2], buf[i + 1], buf[i]] : [buf[i], buf[i + 1], buf[i + 2]];
    const [h, s, l] = rgbToHsl(r, g, bl);
    if (s < 0.25 || l < 0.12 || l > 0.9) continue;
    const k = b[Math.floor(h / size) % buckets];
    k.weight += s; k.n += 1; k.h += h; k.s += s;            // saturated pixels count more
  }
  const best = b.reduce((m, k) => (k.weight > m.weight ? k : m), { weight: 0 });
  if (!best.n) return null;
  return hslToHex(best.h / best.n, Math.max(0.55, Math.min(0.9, best.s / best.n)), 0.6);
}

// The wallpaper path from `reg query "HKCU\Control Panel\Desktop" /v WallPaper` output.
function parseWallpaperReg(text) {
  const m = /WallPaper\s+REG_SZ\s+(.+?)\s*$/im.exec(String(text || ''));
  return m && m[1].trim() ? m[1].trim() : null;
}
module.exports = { rgbToHsl, hslToHex, accentFromBitmap, parseWallpaperReg };
