'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const theme = require('../src/theme'); const settings = require('../src/settings');
const launcher = require('../src/launcher'); const taskbar = require('../src/taskbar');
const snap = require('../src/snap'); const tray = require('../src/tray');

test('theme: hex check, presets, custom override ignores bad colours', () => {
  assert.ok(theme.isHex('#abc') && theme.isHex('#A1B2C3')); assert.ok(!theme.isHex('red') && !theme.isHex('#12'));
  assert.strictEqual(theme.resolveTheme('violet').accent, theme.PRESETS.violet.accent);
  assert.strictEqual(theme.resolveTheme('nope').bg, theme.PRESETS.aurora.bg);
  assert.strictEqual(theme.resolveTheme('__proto__').bg, theme.PRESETS.aurora.bg);
  const t = theme.resolveTheme('aurora', { accent: '#ff0000', bg: 'javascript:1' });
  assert.strictEqual(t.accent, '#ff0000'); assert.strictEqual(t.bg, theme.PRESETS.aurora.bg);
  assert.match(theme.toCssVars(t), /--accent: #ff0000;/);
});

test('settings: sanitize clamps and rejects junk', () => {
  const s = settings.sanitize({ theme: 'x', opacity: 9, alignment: 'weird', pins: ['a', 'a', '../b', 'c'], custom: { accent: 'bad' } });
  assert.deepStrictEqual(s, { ...settings.DEFAULTS, opacity: 1, pins: ['a', 'c'] });
  assert.strictEqual(settings.sanitize({ opacity: 0 }).opacity, 0.2);
  assert.strictEqual(settings.sanitize(null).alignment, 'center');
});

test('settings: save then load round-trips; corrupt file falls back to defaults', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'as-')), 'sub', 's.json');
  settings.save(f, { theme: 'light', alignment: 'left', opacity: 0.5, pins: ['notepad'], recent: ['paint'], monitor: 'primary' });
  assert.deepStrictEqual(settings.load(f), { ...settings.DEFAULTS, theme: 'light', opacity: 0.5, alignment: 'left', pins: ['notepad'], recent: ['paint'], monitor: 'primary' });
  fs.writeFileSync(f, '{not json'); assert.strictEqual(settings.load(f).theme, 'aurora');
});

test('launcher: ranking, navigation wrap, reorder', () => {
  const items = [{ name: 'Paint' }, { name: 'Notepad' }, { name: 'Calculator' }, { name: 'Terminal' }];
  assert.strictEqual(launcher.search(items, 'note')[0].name, 'Notepad');
  assert.strictEqual(launcher.search(items, 'clr')[0].name, 'Calculator');   // subsequence
  assert.strictEqual(launcher.search(items, 'zzz').length, 0);
  assert.strictEqual(launcher.navigate(3, 4, 'ArrowDown'), 0); assert.strictEqual(launcher.navigate(0, 4, 'ArrowUp'), 3);
  assert.strictEqual(launcher.navigate(0, 0, 'ArrowDown'), -1);
  assert.deepStrictEqual(launcher.reorder(['a', 'b', 'c'], 0, 2), ['b', 'c', 'a']);
  assert.deepStrictEqual(launcher.reorder(['a', 'b'], 0, 9), ['a', 'b']);
});

test('launcher: togglePin pins, unpins and respects the max', () => {
  assert.deepStrictEqual(launcher.togglePin([], 'a'), ['a']);
  assert.deepStrictEqual(launcher.togglePin(['a', 'b'], 'a'), ['b']);
  assert.deepStrictEqual(launcher.togglePin(['a', 'b'], 'c', 2), ['a', 'b']);
});

test('taskbar: grouping, cycling, alignment', () => {
  const g = taskbar.groupWindows([{ id: 1, app: 'a' }, { id: 2, app: 'b' }, { id: 3, app: 'a' }]);
  assert.strictEqual(g.length, 2); assert.strictEqual(g[0].windows.length, 2);
  assert.strictEqual(taskbar.cycle(g[0], 1), 3); assert.strictEqual(taskbar.cycle(g[0], 3), 1);
  assert.deepStrictEqual(taskbar.layout(2, 1000, 48, 'left'), [0, 48]);
  assert.deepStrictEqual(taskbar.layout(2, 1000, 48, 'center'), [452, 500]);
  assert.strictEqual(taskbar.clampOpacity(5), 1);
});

test('snap: edge detection and zone rectangles', () => {
  const a = { x: 0, y: 0, width: 1000, height: 800 };
  assert.strictEqual(snap.detectZone({ x: 2, y: 400 }, a), 'left'); assert.strictEqual(snap.detectZone({ x: 998, y: 2 }, a), 'top-right');
  assert.strictEqual(snap.detectZone({ x: 500, y: 2 }, a), 'maximize'); assert.strictEqual(snap.detectZone({ x: 500, y: 400 }, a), null);
  assert.deepStrictEqual(snap.zoneRect('left', a), { x: 0, y: 0, width: 500, height: 800 });
  assert.deepStrictEqual(snap.zoneRect('bottom-right', a), { x: 500, y: 400, width: 500, height: 400 });
});

test('windows-list: parses PowerShell JSON defensively and builds a safe focus script', () => {
  const wl = require('../src/windows-list');
  assert.deepStrictEqual(wl.parseWindows('{"id":5,"app":"notepad","title":"a.txt"}'), [{ id: 5, app: 'notepad', title: 'a.txt' }]);
  assert.strictEqual(wl.parseWindows('[{"id":1,"app":"a","title":"x"},{"id":"2","app":"b","title":"y"},null,{"id":3,"app":"electron","title":"z"}]').length, 1);
  assert.deepStrictEqual(wl.parseWindows('garbage'), []); assert.deepStrictEqual(wl.parseWindows(''), []);
  assert.match(wl.focusScript(42), /AppActivate\(42\)/);
  assert.throws(() => wl.focusScript('1; calc')); assert.throws(() => wl.focusScript(-1));
});

test('snap-native: script only embeds validated integers and every hotkey maps to a real zone', () => {
  const sn = require('../src/snap-native');
  const s = sn.snapScript({ x: 0, y: 10, width: 960, height: 1040 });
  assert.match(s, /SetWindowPos\(\$h,\[System\.IntPtr\]::Zero,0,10,960,1040,0x0044\)/);
  assert.throws(() => sn.snapScript({ x: '0; calc', y: 0, width: 10, height: 10 }));
  assert.throws(() => sn.snapScript({ x: 0, y: 0, width: 0, height: 10 }));
  assert.throws(() => sn.snapScript({ x: 0, y: 0, width: 1.5, height: 10 }));
  for (const zone of Object.values(sn.HOTKEYS)) assert.ok(snap.zoneRect(zone, { x: 0, y: 0, width: 100, height: 100 }), zone);
});

// Fake fs keyed by '/'-style paths; normalises Windows separators so the test passes on every OS.
const fakeFs = (tree) => {
  const norm = (p) => p.replace(/\\/g, '/');
  return { readdirSync: (d) => { const k = norm(d); if (!tree[k]) throw new Error('ENOENT'); return tree[k].map((n) => ({ name: n, isDirectory: () => !!tree[k + '/' + n] })); } };
};

test('apps-index: scans shortcuts, dedupes, skips junk, ids are stable and settings-safe', () => {
  const ai = require('../src/apps-index');
  const tree = { '/a': ['Firefox.lnk', 'Uninstall Firefox.lnk', 'Tools', 'notes.txt'], '/a/Tools': ['7-Zip.lnk'], '/b': ['firefox.lnk', 'Zed.lnk'] };
  const apps = ai.scan(['/a', '/b', '/missing'], fakeFs(tree));
  assert.deepStrictEqual(apps.map((a) => a.name), ['7-Zip', 'Firefox', 'Zed']);
  assert.ok(apps.every((a) => settings.sanitize({ pins: [a.id] }).pins.length === 1));
  assert.strictEqual(ai.idOf('/X/Y.lnk'), ai.idOf('/x/y.LNK'));
  assert.deepStrictEqual(ai.startMenuDirs({}), []);
});

test('apps-index: records the top-level Start Menu folder, even for nested shortcuts', () => {
  const ai = require('../src/apps-index');
  const tree = { '/p': ['Top.lnk', 'Office', 'Games'], '/p/Office': ['Word.lnk', 'Tools'], '/p/Office/Tools': ['Picker.lnk'], '/p/Games': ['Chess.lnk'] };
  const byName = Object.fromEntries(ai.scan(['/p'], fakeFs(tree)).map((a) => [a.name, a.folder]));
  assert.deepStrictEqual(byName, { Top: '', Word: 'Office', Picker: 'Office', Chess: 'Games' });
});

test('tray: model and action allowlist, every menu id is allowlisted', () => {
  const m = tray.buildMenuModel({ dockVisible: false });
  assert.strictEqual(m.find((x) => x.id === 'toggle-dock').label, 'Show dock');
  assert.ok(tray.isKnownAction('quit')); assert.ok(!tray.isKnownAction('rm -rf'));
  const ids = []; const walk = (items) => items.forEach((x) => (x.submenu ? walk(x.submenu) : x.id && ids.push(x.id))); walk(m);
  assert.ok(ids.every(tray.isKnownAction), ids.join());
  const power = require('../src/power');
  for (const id of ids.filter((i) => i.startsWith('power:'))) assert.ok(power.isPowerAction(id.slice(6)), id);
});

// ---- New features ----

test('recent: most-recent-first, dedupes, caps, resolves only known items', () => {
  const r = require('../src/recent');
  let list = [];
  for (const id of ['a', 'b', 'c', 'a']) list = r.pushRecent(list, id);
  assert.deepStrictEqual(list, ['a', 'c', 'b']);
  assert.strictEqual(r.pushRecent(Array.from({ length: 10 }, (_, i) => 'x' + i), 'new').length, r.MAX_RECENT);
  assert.deepStrictEqual(r.pushRecent(['a'], ''), ['a']);
  const items = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
  assert.deepStrictEqual(r.recentItems(['b', 'gone', 'a'], items).map((i) => i.id), ['b', 'a']);
});

test('folders: grouping puts loose apps first, sorts folders and names; views filter', () => {
  const r = require('../src/recent');
  const items = [{ id: '1', name: 'Zed', folder: 'Dev' }, { id: '2', name: 'Calc', folder: '' }, { id: '3', name: 'Atom', folder: 'Dev' }, { id: '4', name: 'Chess', folder: 'Games' }, { id: '5', name: 'X' }];
  const g = r.groupByFolder(items);
  assert.deepStrictEqual(g.map((x) => x.folder), ['', 'Dev', 'Games']);
  assert.deepStrictEqual(g[1].items.map((i) => i.name), ['Atom', 'Zed']);
  assert.deepStrictEqual(r.folderNames(items), ['Dev', 'Games']);
  assert.deepStrictEqual(r.filterView('folder:Dev', items, []).map((i) => i.id), ['1', '3']);
  assert.deepStrictEqual(r.filterView('recent', items, ['4', '2']).map((i) => i.id), ['4', '2']);
  assert.strictEqual(r.filterView('all', items, []).length, 5);
});

test('power: fixed commands, unknown ids rejected, confirmation text', () => {
  const p = require('../src/power');
  const env = { WINDIR: 'C:\\Windows' };
  assert.deepStrictEqual(p.commandFor('shutdown', env), { file: 'C:\\Windows\\System32\\shutdown.exe', args: ['/s', '/t', '0'] });
  assert.deepStrictEqual(p.commandFor('restart', env).args, ['/r', '/t', '0']);
  assert.deepStrictEqual(p.commandFor('lock', env), { file: 'C:\\Windows\\System32\\rundll32.exe', args: ['user32.dll,LockWorkStation'] });
  assert.match(p.commandFor('sleep', env).args[0], /SetSuspendState/);
  for (const bad of ['format', '__proto__', 'constructor', '', null]) assert.throws(() => p.commandFor(bad, env));
  for (const id of ['sleep', 'signout', 'restart', 'shutdown']) assert.strictEqual(p.ACTIONS[id].confirm, true, id);
  const t = p.confirmText('restart'); assert.strictEqual(t.buttons[1], 'Cancel'); assert.match(t.message, /Restart now\?/);
  assert.deepStrictEqual(p.menu().map((m) => m.id), ['lock', 'sleep', 'signout', 'restart', 'shutdown']);
});

test('theme: all presets valid; export/import round-trips; bad files rejected', () => {
  assert.ok(Object.keys(theme.PRESETS).length >= 9);
  for (const [n, p] of Object.entries(theme.PRESETS)) {
    assert.deepStrictEqual(Object.keys(p).sort(), theme.KEYS.slice().sort(), n);
    assert.ok(Object.values(p).every(theme.isHex), n);
  }
  const out = theme.exportTheme('forest', { accent: '#FF00AA' });
  assert.deepStrictEqual(theme.importTheme(out), { theme: 'forest', custom: { accent: '#ff00aa' } });
  assert.deepStrictEqual(theme.importTheme(theme.exportTheme('sunset', {})), { theme: 'sunset', custom: {} });
  // Unknown base falls back to aurora but keeps the colours.
  const foreign = JSON.stringify({ format: 'aurora-theme', version: 1, base: 'mine', colors: { accent: '#123456' } });
  assert.deepStrictEqual(theme.importTheme(foreign), { theme: 'aurora', custom: { accent: '#123456' } });
  assert.throws(() => theme.importTheme('{'), /valid JSON/);
  assert.throws(() => theme.importTheme('{"format":"other"}'), /Not an Aurora/);
  assert.throws(() => theme.importTheme(JSON.stringify({ format: 'aurora-theme', version: 1, colors: { bg: 'url(x)' } })), /Bad colour/);
  assert.throws(() => theme.importTheme('x'.repeat(theme.MAX_IMPORT_BYTES + 1)), /too large/);
  assert.strictEqual(settings.sanitize(theme.importTheme(out)).theme, 'forest');
});

test('snap: new zones tile the work area exactly', () => {
  const a = { x: 100, y: 0, width: 1920, height: 1040 };
  const L = snap.zoneRect('left-third', a), C = snap.zoneRect('center-third', a), R = snap.zoneRect('right-third', a);
  assert.strictEqual(L.x, 100); assert.strictEqual(C.x, L.x + L.width); assert.strictEqual(R.x, C.x + C.width);
  assert.strictEqual(R.x + R.width, a.x + a.width);
  assert.strictEqual(snap.zoneRect('left-two-thirds', a).width, L.width + C.width);
  assert.strictEqual(snap.zoneRect('right-two-thirds', a).x, C.x);
  const t = snap.zoneRect('top', a), b = snap.zoneRect('bottom', a);
  assert.strictEqual(t.height + b.height, a.height); assert.strictEqual(b.y, t.y + t.height);
  const c = snap.zoneRect('center', a);
  assert.ok(c.x > a.x && c.x + c.width < a.x + a.width && c.y > a.y && c.y + c.height < a.y + a.height);
  for (const z of snap.ZONES) { const r = snap.zoneRect(z, a); assert.ok(r && r.width > 0 && r.height > 0, z); }
  assert.strictEqual(snap.zoneRect('nope', a), null);
});

test('hotkeys: accelerators normalised, junk rejected, custom merges with defaults', () => {
  const sn = require('../src/snap-native');
  assert.strictEqual(sn.normalizeAccelerator('ctrl+alt+1'), 'Control+Alt+1');
  assert.strictEqual(sn.normalizeAccelerator('Shift+Win+left'), 'Shift+Super+Left');
  assert.strictEqual(sn.normalizeAccelerator('alt+ctrl+f5'), 'Control+Alt+F5');
  for (const bad of ['A', 'Shift+A', 'Ctrl+Ctrl+A', 'Ctrl+Alt+;calc', 'Ctrl+Alt+F13', 'Ctrl+Hyper+A', 42, 'Ctrl+' + 'A'.repeat(50)]) assert.strictEqual(sn.normalizeAccelerator(bad), null, String(bad));
  assert.deepStrictEqual(sn.sanitizeHotkeys({ 'ctrl+alt+1': 'left-third', 'Ctrl+Alt+2': 'nope', 'bad': 'left', 'Ctrl+Alt+Left': 'off' }),
    { 'Control+Alt+1': 'left-third', 'Control+Alt+Left': 'off' });
  assert.deepStrictEqual(sn.sanitizeHotkeys(['x']), {});
  const eff = sn.effectiveHotkeys({ 'Ctrl+Alt+1': 'left-third', 'Ctrl+Alt+Left': 'off', 'Ctrl+Alt+Up': 'center' });
  assert.strictEqual(eff['Control+Alt+1'], 'left-third');
  assert.ok(!('Control+Alt+Left' in eff));
  assert.strictEqual(eff['Control+Alt+Up'], 'center');
  assert.strictEqual(eff['Control+Alt+Right'], 'right');
  assert.ok(!Object.keys(sn.HOTKEYS).includes('Control+Alt+Space'), 'start menu toggle must stay free');
  assert.deepStrictEqual(settings.sanitize({ hotkeys: { 'ctrl+alt+9': 'top' } }).hotkeys, { 'Control+Alt+9': 'top' });
});

test('clock: 12h/24h, seconds, date, next tick', () => {
  const c = require('../src/clock');
  const d = new Date(2026, 10, 27, 0, 5, 9, 250);    // Fri 27 Nov 2026, 00:05:09.250 local
  assert.strictEqual(c.formatTime(d), '12:05 AM');
  assert.strictEqual(c.formatTime(d, { hour24: true }), '00:05');
  assert.strictEqual(c.formatTime(new Date(2026, 0, 1, 13, 7), {}), '1:07 PM');
  assert.strictEqual(c.formatTime(new Date(2026, 0, 1, 12, 0), {}), '12:00 PM');
  assert.strictEqual(c.formatTime(d, { hour24: true, seconds: true }), '00:05:09');
  assert.deepStrictEqual(c.formatClock(d, { date: true }), { time: '12:05 AM', date: 'Fri 27 Nov' });
  assert.strictEqual(c.formatClock(d, {}).date, '');
  assert.strictEqual(c.msUntilNextTick(d), 50750); assert.strictEqual(c.msUntilNextTick(d, true), 750);
  assert.deepStrictEqual(settings.sanitize({ clock: { hour24: 'yes', seconds: true } }).clock, { hour24: false, seconds: true, date: true });
});

test('displays: picks the display under the point or the nearest; places the menu on it', () => {
  const ds = require('../src/displays');
  const d1 = { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1040 }, scaleFactor: 1 };
  const d2 = { id: 2, bounds: { x: 1920, y: -200, width: 2560, height: 1440 }, workArea: { x: 1920, y: -200, width: 2560, height: 1400 }, scaleFactor: 1.5 };
  assert.strictEqual(ds.displayForPoint([d1, d2], { x: 100, y: 100 }).id, 1);
  assert.strictEqual(ds.displayForPoint([d1, d2], { x: 2000, y: -100 }).id, 2);
  assert.strictEqual(ds.displayForPoint([d1, d2], { x: 5000, y: 0 }).id, 2);       // off-screen: nearest
  assert.strictEqual(ds.displayForPoint([], { x: 0, y: 0 }), null);
  const size = { width: 520, height: 680 };
  assert.deepStrictEqual(ds.startMenuPosition(d1.workArea, size, 'left'), { x: 12, y: 1040 - 680 - 12, width: 520, height: 680 });
  const p = ds.startMenuPosition(d2.workArea, size, 'center');
  assert.strictEqual(p.x, 1920 + Math.round((2560 - 520) / 2)); assert.strictEqual(p.y + p.height + 12, -200 + 1400);
  const tiny = ds.startMenuPosition({ x: 0, y: 0, width: 400, height: 300 }, size, 'center');
  assert.ok(tiny.width <= 376 && tiny.height <= 276 && tiny.x >= 0 && tiny.y >= 0);
  assert.strictEqual(ds.describe(d2, 1), 'Display 2 (2560x1440 @150%)');
});

test('tray icon: placeholder .ico exists and has a valid header', () => {
  const ico = fs.readFileSync(path.join(__dirname, '..', 'assets', 'tray.ico'));
  assert.strictEqual(ico.readUInt16LE(0), 0); assert.strictEqual(ico.readUInt16LE(2), 1);
  const n = ico.readUInt16LE(4); assert.ok(n >= 1);
  const sizes = Array.from({ length: n }, (_, i) => ico.readUInt8(6 + 16 * i));
  assert.ok(sizes.includes(16) && sizes.includes(32), sizes.join());
  for (let i = 0; i < n; i++) { const len = ico.readUInt32LE(6 + 16 * i + 8), off = ico.readUInt32LE(6 + 16 * i + 12); assert.ok(off + len <= ico.length); }
});

test('renderer modules load in a browser-like global without require', () => {
  const vm = require('vm');
  const sandbox = { self: {} }; vm.createContext(sandbox);
  for (const f of ['launcher.js', 'recent.js', 'clock.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8'), sandbox);
  assert.strictEqual(typeof sandbox.self.AuroraLauncher.togglePin, 'function');
  assert.strictEqual(typeof sandbox.self.AuroraRecent.filterView, 'function');
  assert.strictEqual(typeof sandbox.self.AuroraClock.formatClock, 'function');
});
