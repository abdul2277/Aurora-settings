'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const settings = require('../src/settings');
const WF = require('../src/winfx');

test('window effects: defaults off, rules sanitised and parsed, helper lines hold checked values only', () => {
  const s = settings.sanitize({});
  assert.deepStrictEqual(s.windowFx, WF.FX_DEFAULT); assert.strictEqual(s.windowFx.enabled, false);
  const rules = WF.parseFxLines('Notepad.exe = opacity 85, top, corners round, border #38E1D6, backdrop mica, dark\ncalc = opacity 5\nbad;app = top\nchrome = corners weird\ncode = border none');
  assert.deepStrictEqual(rules, [
    { app: 'notepad', opacity: 85, topmost: true, corners: 'round', border: '#38e1d6', backdrop: 'mica', dark: true },
    { app: 'code', opacity: 100, topmost: false, corners: 'default', border: 'none', backdrop: 'default', dark: false }]);
  assert.strictEqual(WF.fxRuleText(rules[0]), 'notepad = opacity 85, top, corners round, border #38e1d6, backdrop mica, dark');
  const lines = WF.fxLines({ enabled: true, rules, accentBorder: true, accentColor: '#ff0000' });
  assert.deepStrictEqual(lines, [`R notepad 217 1 2 ${0xd6e138} 2 1`, 'R code 255 0 0 -2 0 0', 'A 1 255', 'GO']);
  assert.deepStrictEqual(WF.fxLines({ enabled: false, rules }), ['A 0 0', 'GO'], 'disabled sends an empty set, which restores windows');
  for (const l of lines) assert.match(l, /^(R [a-z0-9._-]+( -?\d+){6}|A [01] \d+|GO)$/);
  assert.strictEqual(WF.colorref('#102030'), 0x302010);
});

test('window effects helper: fixed script, quotes escaped, restores on quit and when Aurora goes away', () => {
  const s = WF.fxScript();
  assert.strictEqual(WF.fxScript.length, 0); assert.ok(!/\n/.test(s));
  const body = /-TypeDefinition '(.*)'; \[/.exec(s)[1];
  assert.ok(!/(^|[^'])'([^']|$)/.test(body), 'single quotes doubled for PowerShell');
  assert.match(s, /while \(\(line = Console\.ReadLine\(\)\) != null\)/, 'stops when its input closes (Aurora quit or crashed)');
  assert.match(s, /foreach \(var kv in touched\) Restore\(kv\.Key, kv\.Value\)/, 'restores every touched window on exit');
  assert.match(s, /v\[0\] >= 51 && v\[0\] <= 255/, 'opacity can never go below 20%');
});

test('system settings and Windows look tweaks: allowlist, HKCU only, fixed reg.exe arguments, exact restore', () => {
  assert.match(WF.spiScript('focusFollowsMouse'), /\[AuroraSpi\]::GetTrack\(\)$/);
  assert.match(WF.spiScript('animations', 0), /SetAnim\(0\); \[AuroraSpi\]::GetAnim\(\)$/);
  for (const bad of [[ 'nope' ], ['animations', 2], ['animations', '1; calc']]) assert.throws(() => WF.spiScript(...bad));
  assert.strictEqual(WF.parseSpi('1\r\n'), 1); assert.strictEqual(WF.parseSpi('junk'), null);
  for (const [id, t] of Object.entries(WF.TWEAKS)) {
    assert.match(t.key, /^HKCU\\/, id + ' is per-user only');
    assert.ok(Number.isInteger(t.on) && Number.isInteger(t.off) && t.on !== t.off, id);
  }
  assert.deepStrictEqual(WF.regSetArgs('fileExtensions', 0), ['add', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', '/v', 'HideFileExt', '/t', 'REG_DWORD', '/d', '0', '/f']);
  assert.deepStrictEqual(WF.regDeleteArgs('taskbarLeft').slice(0, 2), ['delete', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced']);
  for (const bad of [['nope', 1], ['fileExtensions', -1], ['fileExtensions', 1.5], ['fileExtensions', '1 /f & calc']]) assert.throws(() => WF.regSetArgs(...bad));
  assert.strictEqual(WF.parseRegDword('\r\nHKEY_CURRENT_USER\\x\r\n    HideFileExt    REG_DWORD    0x1\r\n', 'HideFileExt'), 1);
  assert.strictEqual(WF.parseRegDword('ERROR: not found', 'HideFileExt'), null);
  assert.strictEqual(WF.tweakState('fileExtensions', 0), true); assert.strictEqual(WF.tweakState('fileExtensions', null), null);
  const r = WF.sanitizeRestore({ registry: { fileExtensions: { existed: true, value: 1 }, taskbarLeft: { existed: false }, evil: { existed: true, value: 1 } }, spi: { animations: 1, x: 0 }, wallpapers: [{ index: 0, path: 'C:\\w.jpg' }, { index: 99, path: 'x' }] });
  assert.deepStrictEqual(r, { registry: { fileExtensions: { existed: true, value: 1 }, taskbarLeft: { existed: false, value: 0 } }, spi: { animations: 1 }, wallpapers: [{ index: 0, path: 'C:\\w.jpg' }] });
  assert.ok(require('../src/pro').SYNC_SKIP.includes('restore'), 'saved originals never sync to another PC');
});

test('schedules, tiling, volume rules', () => {
  const at = (h, m) => new Date(2026, 10, 28, h, m);
  assert.strictEqual(WF.darkNow('19:00', '07:00', at(23, 0)), true); assert.strictEqual(WF.darkNow('19:00', '07:00', at(6, 59)), true);
  assert.strictEqual(WF.darkNow('19:00', '07:00', at(7, 0)), false); assert.strictEqual(WF.darkNow('19:00', '07:00', at(12, 0)), false);
  assert.strictEqual(WF.darkNow('08:00', '17:00', at(9, 0)), true, 'same-day range'); assert.strictEqual(WF.darkNow('08:00', '08:00', at(9, 0)), false);
  assert.deepStrictEqual(WF.nextWallpaper(['b.jpg', 'a.png', 'notes.txt', 'c.webp'], 2), { file: 'c.webp', next: 0 });
  assert.strictEqual(WF.nextWallpaper(['x.txt'], 0), null);
  const sc = WF.sanitizeSchedule({ theme: { enabled: true, darkAt: '25:00' }, wallpaper: { enabled: true, folder: '\\\\srv\\x', minutes: 1 } }, require('../src/files').checkPath);
  assert.strictEqual(sc.theme.darkAt, '19:00'); assert.strictEqual(sc.wallpaper.enabled, false); assert.strictEqual(sc.wallpaper.minutes, 60);
  const area = { x: 0, y: 0, width: 1920, height: 1080 };
  const four = WF.tileRects(4, area, 8);
  assert.strictEqual(four.length, 4); assert.deepStrictEqual(four[0], { x: 8, y: 8, width: 948, height: 528 });
  assert.ok(four.every((r) => r.x >= 0 && r.y >= 0 && r.x + r.width <= 1920 && r.y + r.height <= 1080));
  const three = WF.tileRects(3, area, 0); assert.strictEqual(three[2].width, 1920, 'last row stretches');
  assert.deepStrictEqual(WF.tileRects(0, area, 8), []);
  assert.deepStrictEqual(WF.sanitizeVolumeRules({ 'Spotify.exe': 40, chrome: 120, 'bad app': 5, x: '50' }), { spotify: 40 });
});

test('settings keys present with safe defaults; UI wired', () => {
  const s = settings.sanitize({});
  assert.deepStrictEqual(s.windowsLooks, { restoreOnExit: false });
  assert.strictEqual(s.schedule.theme.enabled, false); assert.strictEqual(s.schedule.wallpaper.enabled, false); assert.strictEqual(s.schedule.accentFromWallpaper, false);
  assert.deepStrictEqual(s.volumeRules, {}); assert.deepStrictEqual(s.restore, { registry: {}, spi: {}, wallpapers: [] });
  const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.html'), 'utf8');
  for (const id of ['tweaks', 'restore-windows', 'fx-rules', 'tile-now', 'sc-theme', 'vol-rules']) assert.match(html, new RegExp(`id="${id}"`), id);
  assert.ok(require('../src/tray').isKnownAction('restore-windows'));
});
