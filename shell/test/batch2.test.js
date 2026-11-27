'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const theme = require('../src/theme'); const settings = require('../src/settings');

test('calc: arithmetic, precedence, functions; never evaluates code', () => {
  const c = require('../src/calc');
  const v = (q) => (c.evaluate(q) || {}).text;
  assert.strictEqual(v('2+3*4'), '14'); assert.strictEqual(v('(2+3)*4'), '20'); assert.strictEqual(v('2^3^2'), '512');
  assert.strictEqual(v('-3^2'), '-9'); assert.strictEqual(v('10 % 4'), '2'); assert.strictEqual(v('0.1+0.2'), '0.3');
  assert.strictEqual(v('sqrt(16)+1'), '5'); assert.strictEqual(v('=pi'), '3.1415926536'); assert.strictEqual(v('6\u00d77'), '42');
  assert.strictEqual(v('1/3'), '0.3333333333');
  for (const notMath of ['7zip', '2048', 'notepad', '', 'paint 3d']) assert.strictEqual(c.evaluate(notMath), null, notMath);
  for (const bad of ['1/0', '2+', '(1+2', 'alert(1)+1', 'process.exit()+1', 'constructor(1)+1', '2+3;calc', '1e999*10']) assert.strictEqual(c.evaluate(bad), null, bad);
  assert.strictEqual(c.evaluate('1+'.repeat(150) + '1'), null);                       // length cap
  assert.strictEqual(c.evaluate('('.repeat(60) + '1' + ')'.repeat(60) + '+1'), null); // depth cap, no stack overflow
});

test('settings links: search by name and keyword, ids map only to ms-settings URIs', () => {
  const sl = require('../src/settings-links');
  assert.strictEqual(sl.searchSettings('blue')[0].name, 'Bluetooth & devices');
  assert.strictEqual(sl.searchSettings('wallpaper')[0].name, 'Background');
  assert.ok(sl.searchSettings('volume').some((r) => r.name === 'Sound'));
  assert.deepStrictEqual(sl.searchSettings('x'), []);
  assert.ok(sl.LINKS.every((l) => /^ms-settings:[a-z-]+$/.test(l.uri) && /^settings-[a-z]+$/.test(l.id)));
  assert.strictEqual(sl.uriFor('settings-update'), 'ms-settings:windowsupdate');
  for (const bad of ['settings-nope', 'https://x', '__proto__', 'notepad']) assert.strictEqual(sl.uriFor(bad), null);
});

test('files-index: recent files newest first, skips folders and extensionless shortcuts', () => {
  const fi = require('../src/files-index');
  const ents = [['Report.docx.lnk', 30], ['Photos.lnk', 50], ['old.txt.lnk', 10], ['sub', 0], ['x.pdf', 40], ['song.mp3.lnk', 20]];
  const fake = {
    readdirSync: () => ents.map(([n]) => ({ name: n, isDirectory: () => n === 'sub' })),
    statSync: (p) => ({ mtimeMs: ents.find(([n]) => p.endsWith(n))[1] })
  };
  const r = fi.scanRecent('/R', fake);
  assert.deepStrictEqual(r.map((f) => f.name), ['Report.docx', 'song.mp3', 'old.txt']);
  assert.ok(r.every((f) => /^file-[0-9a-f]{10}$/.test(f.id)));
  assert.deepStrictEqual(fi.scanRecent(null), []);
  assert.deepStrictEqual(fi.scanRecent('/missing', { readdirSync: () => { throw new Error('ENOENT'); } }), []);
  assert.strictEqual(fi.recentDir({}), null);
});

test('dock: magnification curve, auto-hide timing, pin menu actions', () => {
  const d = require('../src/dock');
  assert.ok(Math.abs(d.magnify(0) - 1.6) < 1e-9); assert.strictEqual(d.magnify(120), 1); assert.strictEqual(d.magnify(500), 1);
  assert.ok(d.magnify(30) > d.magnify(60) && d.magnify(60) > 1); assert.strictEqual(d.magnify(-30), d.magnify(30));
  assert.strictEqual(d.magnify('junk'), 1);
  assert.strictEqual(d.shouldHide(true, false, 1000), true); assert.strictEqual(d.shouldHide(true, false, 100), false);
  assert.strictEqual(d.shouldHide(true, true, 9999), false); assert.strictEqual(d.shouldHide(false, false, 9999), false);
  const m = d.pinMenu(['a', 'b', 'c'], 'a');
  assert.deepStrictEqual(m.map((x) => x.action), ['open', 'left', 'right', 'unpin']);
  assert.strictEqual(m[1].disabled, true); assert.strictEqual(m[2].disabled, false);
  assert.deepStrictEqual(d.pinMenu(['a'], 'zzz'), []);
  assert.deepStrictEqual(d.applyPinAction(['a', 'b', 'c'], 'b', 'left'), ['b', 'a', 'c']);
  assert.deepStrictEqual(d.applyPinAction(['a', 'b', 'c'], 'b', 'right'), ['a', 'c', 'b']);
  assert.deepStrictEqual(d.applyPinAction(['a', 'b', 'c'], 'c', 'right'), ['a', 'b', 'c']);
  assert.deepStrictEqual(d.applyPinAction(['a', 'b', 'c'], 'b', 'unpin'), ['a', 'c']);
  assert.deepStrictEqual(d.applyPinAction(['a'], 'b', 'unpin'), ['a']);
});

test('badges and status labels', () => {
  const d = require('../src/dock');
  assert.strictEqual(d.badgeFromTitle('(3) Inbox - Mail'), 3); assert.strictEqual(d.badgeFromTitle('Chat (12)'), 12);
  assert.strictEqual(d.badgeFromTitle('(250) x'), 99); assert.strictEqual(d.badgeFromTitle('Version (2026) notes.txt - Notepad'), 0);
  assert.strictEqual(d.badgeFromTitle('Notepad'), 0); assert.strictEqual(d.badgeFromTitle(null), 0);
  assert.strictEqual(d.badgeForGroup([{ title: '(60) a' }, { title: '(70) b' }, { title: 'c' }]), 99);
  assert.deepStrictEqual(d.batteryLabel({ level: 0.1, charging: false }), { text: '10%', detail: 'On battery', low: true });
  assert.deepStrictEqual(d.batteryLabel({ level: 0.5, charging: true }), { text: '50%', detail: 'Charging', low: false });
  assert.strictEqual(d.batteryLabel({ level: 1, charging: true }).detail, 'Fully charged');
  assert.strictEqual(d.batteryLabel(null), null);
  assert.strictEqual(d.networkLabel(false).text, 'Offline');
});

test('accent: picks the dominant vivid hue, ignores greys, parses the wallpaper registry value', () => {
  const a = require('../src/accent');
  const bitmap = (pixels) => Buffer.from(pixels.flatMap(([r, g, b]) => [b, g, r, 255]));    // BGRA
  const blueish = bitmap([...Array(60).fill([20, 60, 200]), ...Array(30).fill([200, 30, 30]), ...Array(200).fill([128, 128, 128])]);
  const hex = a.accentFromBitmap(blueish);
  assert.ok(theme.isHex(hex));
  const [h, s, l] = a.rgbToHsl(...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  assert.ok(h > 200 && h < 250, String(h)); assert.ok(s >= 0.5 && Math.abs(l - 0.6) < 0.02);
  assert.strictEqual(a.accentFromBitmap(bitmap(Array(50).fill([90, 90, 90]))), null);
  assert.strictEqual(a.accentFromBitmap(Buffer.alloc(0)), null);
  assert.strictEqual(a.hslToHex(0, 1, 0.5), '#ff0000'); assert.strictEqual(a.hslToHex(120, 1, 0.25), '#008000');
  const reg = '\r\nHKEY_CURRENT_USER\\Control Panel\\Desktop\r\n    WallPaper    REG_SZ    C:\\Users\\me\\Pictures\\My Wall.jpg\r\n\r\n';
  assert.strictEqual(a.parseWallpaperReg(reg), 'C:\\Users\\me\\Pictures\\My Wall.jpg');
  assert.strictEqual(a.parseWallpaperReg('    WallPaper    REG_SZ    \r\n'), null);
  assert.strictEqual(a.parseWallpaperReg(''), null);
});

test('settings: notes are capped, dock options sanitised', () => {
  const s = settings.sanitize({ notes: 'x'.repeat(settings.MAX_NOTES + 1000), dock: { autoHide: true, magnify: 'no' } });
  assert.strictEqual(s.notes.length, settings.MAX_NOTES);
  assert.deepStrictEqual(s.dock, { autoHide: true, magnify: true });
  assert.strictEqual(settings.sanitize({ notes: 42 }).notes, '');
});

test('renderer batch-2 modules load in a browser-like global', () => {
  const vm = require('vm');
  const sandbox = { self: {} }; vm.createContext(sandbox);
  for (const f of ['calc.js', 'settings-links.js', 'dock.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8'), sandbox);
  assert.strictEqual(sandbox.self.AuroraCalc.evaluate('1+1').text, '2');
  assert.ok(sandbox.self.AuroraSettingsLinks.searchSettings('sound').length);
  assert.strictEqual(typeof sandbox.self.AuroraDock.magnify, 'function');
});
