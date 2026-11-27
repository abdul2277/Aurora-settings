'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const settings = require('../src/settings');
const B8 = require('../src/batch8');
const sys = require('../src/system-native');

test('shelf: local paths only, newest first, deduped, capped', () => {
  let s = B8.shelfAdd([], ['C:\\a.txt', '\\\\server\\x', 'relative.txt', 'C:\\b.png', 'C:\\a.txt']);
  assert.deepStrictEqual(s, ['C:\\b.png', 'C:\\a.txt']);
  s = B8.shelfRemove(s, 'C:\\a.txt'); assert.deepStrictEqual(s, ['C:\\b.png']);
  assert.strictEqual(B8.shelfAdd([], Array.from({ length: 80 }, (_, i) => `C:\\f${i}`)).length, B8.MAX_SHELF);
  assert.strictEqual(B8.baseName('C:\\Users\\me\\x.pdf'), 'x.pdf');
});

test('live tiles: clock, to-do, notes, optional weather/cpu/unread', () => {
  const now = new Date(2026, 10, 27, 21, 5);
  const t = B8.tiles({ now, todos: [{ text: 'later', done: false, due: 900 }, { text: 'soon', done: false, due: 100 }, { text: 'x', done: true }], notes: 'a\n\nb' });
  assert.deepStrictEqual(t.map((x) => x.id), ['clock', 'todo', 'notes']);
  assert.strictEqual(t[0].big, '9:05 PM'); assert.strictEqual(t[1].big, '2'); assert.strictEqual(t[1].small, 'soon'); assert.strictEqual(t[2].big, '2');
  assert.strictEqual(B8.tiles({ now, hour24: true })[0].big, '21:05');
  const all = B8.tiles({ now, weather: { temp: 20, unit: 'C', text: 'Clear', place: 'Riyadh' }, stats: { cpu: 12, memUsed: 1, memTotal: 4 }, unread: 3 });
  assert.deepStrictEqual(all.map((x) => x.id), ['clock', 'todo', 'notes', 'weather', 'cpu', 'unread']);
  assert.strictEqual(all[4].small, '25% memory');
});

test('notification history: newest first, capped, read state', () => {
  let n = []; n = B8.pushNotif(n, { title: 'A' }, 1); n = B8.pushNotif(n, { title: 'B', body: 'x' }, 2); n = B8.pushNotif(n, { title: '' }, 3);
  assert.deepStrictEqual(n.map((x) => x.title), ['B', 'A']); assert.strictEqual(B8.unreadCount(n), 2);
  assert.strictEqual(B8.unreadCount(B8.markAllRead(n)), 0);
  for (let i = 0; i < 60; i++) n = B8.pushNotif(n, { title: 't' + i });
  assert.strictEqual(n.length, B8.MAX_NOTIFS);
});

test('desktop organizer: sorts files by type, skips shortcuts and folders, undo reverses', () => {
  const plan = B8.planOrganize([{ name: 'a.png' }, { name: 'b.pdf' }, { name: 'c.lnk' }, { name: 'Projects', dir: true }, { name: 'setup.exe' }, { name: 'mystery.xyz' }, { name: 'desktop.ini' }], 'C:\\Users\\me\\Desktop');
  assert.deepStrictEqual(plan.map((m) => [m.category, m.to]), [
    ['Images', 'C:\\Users\\me\\Desktop\\Organized\\Images\\a.png'], ['Documents', 'C:\\Users\\me\\Desktop\\Organized\\Documents\\b.pdf'], ['Installers', 'C:\\Users\\me\\Desktop\\Organized\\Installers\\setup.exe']]);
  assert.deepStrictEqual(B8.undoPlan([{ from: 'A', to: 'B' }, { from: 'C', to: 'D' }]), [{ from: 'D', to: 'C' }, { from: 'B', to: 'A' }]);
  const s = settings.sanitize({ organizerLog: [{ from: 'C:\\a', to: 'C:\\b' }, { from: '\\\\x\\y', to: 'C:\\b' }] });
  assert.deepStrictEqual(s.organizerLog, [{ from: 'C:\\a', to: 'C:\\b' }]);
});

test('desktop groups and accessibility are sanitised', () => {
  const g = B8.sanitizeGroups([{ name: 'Work', path: 'C:\\Work', x: 10, y: 20, width: 5000, height: 50 }, { name: 'Net', path: '\\\\srv\\share' }, { name: '', path: 'C:\\x' }]);
  assert.strictEqual(g.length, 1); assert.strictEqual(g[0].width, 320); assert.strictEqual(g[0].height, 260); assert.strictEqual(g[0].x, 10);
  assert.deepStrictEqual(B8.sanitizeA11y({ textScale: 999, reduceMotion: 'yes', highContrast: true }), { textScale: 100, reduceMotion: false, highContrast: true, strongFocus: false });
  assert.deepStrictEqual(B8.a11yClasses({ textScale: 130, reduceMotion: true, strongFocus: true }), { zoom: 1.3, classes: ['a11y-still', 'a11y-focus'] });
  const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'glass.css'), 'utf8');
  for (const c of ['a11y-still', 'a11y-contrast', 'a11y-focus']) assert.ok(css.includes('body.' + c), c);
  assert.deepStrictEqual(settings.sanitize({}).a11y, B8.A11Y_DEFAULT);
});

test('native: brightness and wallpaper scripts take only validated values; wallpaper path never in the script', () => {
  assert.match(sys.brightnessSetScript(40), /Brightness = \[byte\]40/);
  for (const bad of [-1, 101, 2.5, '50', '1;calc']) assert.throws(() => sys.brightnessSetScript(bad), String(bad));
  assert.strictEqual(sys.parseBrightness('70\r\n'), 70); assert.strictEqual(sys.parseBrightness('none'), null); assert.strictEqual(sys.parseBrightness('300'), null);
  const ws = sys.wallpaperSetScript(1);
  assert.match(ws, /\[AuroraWall\]::Set\(1, \$env:AURORA_WP\)/); assert.ok(!/C:\\\\/.test(ws));
  for (const bad of [-1, 16, 1.5, '0;x']) assert.throws(() => sys.wallpaperSetScript(bad));
  assert.deepStrictEqual(sys.parseWallpapers('0|C:\\WINDOWS\\web\\img19.jpg\r\n1|\r\njunk'), [{ index: 0, path: 'C:\\WINDOWS\\web\\img19.jpg' }, { index: 1, path: '' }]);
  assert.ok(!/\n/.test(sys.wallpaperListScript()) && !/'.*'.*'/.test(sys.wallpaperListScript().replace(/Add-Type -TypeDefinition '[^']*'/, '')));
});

test('batch 8 pages load glass after their styles; renderer script loads', () => {
  for (const page of ['shelf.html', 'group.html']) {
    const html = fs.readFileSync(path.join(__dirname, '..', 'src', page), 'utf8');
    assert.ok(html.indexOf('glass.css') > html.lastIndexOf('</style>'), page);
  }
  const vm = require('vm'); const sandbox = { self: {} }; vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'batch8.js'), 'utf8'), sandbox);
  assert.strictEqual(typeof sandbox.self.AuroraB8.tiles, 'function');
});
