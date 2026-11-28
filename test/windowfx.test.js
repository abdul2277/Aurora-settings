const test = require('node:test'); const assert = require('node:assert/strict'); const fs = require('fs'); const path = require('path');
const W = require('../lib/windowfx'); const LB = require('../lib/launcherbackup');

test('window rules: same rules as Aurora Shell 0.12, and rules that change nothing are refused', () => {
  assert.deepEqual(W.cleanRule({ app: 'Notepad.EXE', opacity: 85, topmost: true, corners: 'round', border: '#38E1D6', backdrop: 'mica', dark: true }), { app: 'notepad', opacity: 85, topmost: true, corners: 'round', border: '#38e1d6', backdrop: 'mica', dark: true });
  assert.equal(W.cleanRule({ app: 'notepad' }), null, 'no effect chosen'); assert.equal(W.cleanRule({ app: 'my app', opacity: 50 }), null, 'process names have no spaces'); assert.equal(W.cleanRule({ app: '../x', opacity: 50 }), null);
  assert.equal(W.cleanRule({ app: 'a', opacity: 10 }), null, 'opacity below 20 is out of range and falls back to 100'); assert.equal(W.cleanRule({ app: 'a', opacity: 50.5, corners: 'weird', backdrop: 'x', border: 'red' }), null);
  assert.equal(W.cleanRule({ app: 'a', border: 'none' }).border, 'none'); assert.equal(W.cleanRule(null), null); assert.equal(W.cleanRule({ app: 5 }), null);
});
test('setRule adds, replaces and deletes; the list is capped', () => {
  let fx = W.setRule(W.FX_DEFAULT, 'Notepad.exe', { opacity: 80 }); assert.deepEqual(fx.rules.map((r) => r.app), ['notepad']);
  fx = W.setRule(fx, 'notepad', { opacity: 60, topmost: true }); assert.equal(fx.rules.length, 1); assert.equal(fx.rules[0].opacity, 60);
  fx = W.setRule(fx, 'calc', { dark: true }); assert.equal(fx.rules.length, 2); fx = W.setRule(fx, 'NOTEPAD', null); assert.deepEqual(fx.rules.map((r) => r.app), ['calc']);
  assert.throws(() => W.setRule(fx, 'x', {}), /at least one effect/); assert.throws(() => W.setRule(fx, 'bad name', { opacity: 50 }), /at least one effect/);
  const full = { rules: Array.from({ length: 40 }, (_, i) => ({ app: 'app' + i, opacity: 50 })) }; assert.throws(() => W.setRule(full, 'extra', { opacity: 50 }), /up to 40/); assert.equal(W.setRule(full, 'app3', { opacity: 70 }).rules.length, 40, 'replacing is fine when full');
});
test('window settings: gap, animations, accent colour and the on switch are checked', () => {
  assert.deepEqual(W.cleanFx(null), W.FX_DEFAULT); const f = W.cleanFx({ enabled: true, accentBorder: true, accentColor: '#ABCDEF', focusFollowsMouse: true, animations: 'off', gap: 12, rules: [] }); assert.equal(f.accentColor, '#abcdef'); assert.equal(f.animations, 'off'); assert.equal(f.gap, 12);
  const bad = W.cleanFx({ enabled: 'yes', accentColor: 'blue', animations: 'sideways', gap: 99 }); assert.deepEqual([bad.enabled, bad.accentColor, bad.animations, bad.gap], [false, '', 'default', 8]);
});
test('schedules: times, folder and minutes', () => {
  const s = W.cleanSchedule({ theme: { enabled: true, darkAt: '21:30', lightAt: '25:00' }, wallpaper: { enabled: true, folder: 'C:\\Pictures\\Walls', minutes: 30, index: 4 }, accentFromWallpaper: true });
  assert.deepEqual(s.theme, { enabled: true, darkAt: '21:30', lightAt: '07:00' }); assert.equal(s.wallpaper.folder, 'C:\\Pictures\\Walls'); assert.equal(s.wallpaper.enabled, true); assert.equal(s.wallpaper.minutes, 30); assert.equal(s.accentFromWallpaper, true);
  assert.equal(W.cleanSchedule({ wallpaper: { enabled: true, folder: '' } }).wallpaper.enabled, false, 'cannot rotate without a folder'); assert.equal(W.cleanSchedule({ wallpaper: { folder: 'relative/path', enabled: true } }).wallpaper.folder, ''); assert.equal(W.cleanSchedule({ wallpaper: { folder: 'C:\\a|b' } }).wallpaper.folder, ''); assert.equal(W.cleanSchedule({ wallpaper: { minutes: 1 } }).wallpaper.minutes, 60); assert.deepEqual(W.cleanSchedule(5).theme, { enabled: false, darkAt: '19:00', lightAt: '07:00' });
  const m = W.mergeWindowSettings({ schedule: { wallpaper: { folder: 'C:\\A', index: 5 } } }, { schedule: { wallpaper: { folder: 'C:\\B', enabled: true } } }); assert.equal(m.schedule.wallpaper.index, 0, 'a new folder starts from its first picture');
});
test('volume rules', () => {
  assert.deepEqual(W.parseVolumeLines('spotify = 40\nChrome.exe=100%\nbad name = 5\nloud = 150\n=3\njunk'), { spotify: 40, chrome: 100 }); assert.deepEqual(W.cleanVolumeRules({ a: 1.5, b: -1, c: 0 }), { c: 0 }); assert.deepEqual(W.cleanVolumeRules([1]), {});
  assert.equal(Object.keys(W.cleanVolumeRules(Object.fromEntries(Array.from({ length: 60 }, (_, i) => ['app' + i, 10])))).length, 40);
});
test('mergeWindowSettings only touches what it is given and never the saved originals', () => {
  const cur = { theme: 'violet', restore: { registry: { appsDark: { existed: true, value: 1 } }, spi: {}, wallpapers: [] }, windowsLooks: { restoreOnExit: false, other: 1 } };
  const out = W.mergeWindowSettings(cur, { fx: { enabled: true, rules: [] }, restoreOnExit: true, restore: { evil: 1 }, theme: 'hacked' });
  assert.equal(out.theme, 'violet'); assert.deepEqual(out.restore, cur.restore); assert.equal(out.windowFx.enabled, true); assert.deepEqual(out.windowsLooks, { restoreOnExit: true, other: 1 }); assert.ok(!('schedule' in out) && !('volumeRules' in out)); assert.deepEqual(cur.windowsLooks, { restoreOnExit: false, other: 1 });
});

test('restore: only the allowed settings go back, as reg.exe argument lists', () => {
  const rec = { registry: { appsDark: { existed: true, value: 1 }, hiddenFiles: { existed: false, value: 7 }, evil: { existed: true, value: 1 }, systemDark: { existed: true, value: -1 }, transparency: { existed: true, value: 4294967296 } }, spi: { focusFollowsMouse: 0, animations: 1, other: 1, bad: 2 } };
  const c = W.cleanRestore(rec); assert.deepEqual(Object.keys(c.registry).sort(), ['appsDark', 'hiddenFiles']); assert.deepEqual(c.registry.hiddenFiles, { existed: false, value: 0 }); assert.deepEqual(c.spi, { focusFollowsMouse: 0, animations: 1 });
  const cmds = W.restoreRegCommands(rec); assert.equal(cmds.length, 2); const apps = cmds.find((x) => x.id === 'appsDark'); assert.deepEqual(apps.args, ['add', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', '/v', 'AppsUseLightTheme', '/t', 'REG_DWORD', '/d', '1', '/f']);
  assert.deepEqual(cmds.find((x) => x.id === 'hiddenFiles').args.slice(0, 1), ['delete'], 'a value that did not exist is deleted'); assert.ok(cmds.every((x) => x.args.every((a) => typeof a === 'string') && x.args[1].startsWith('HKCU\\')), 'per-user keys only');
  assert.deepEqual(W.restoreRegCommands(null), []); assert.equal(W.restoreSpiScript({}), ''); const s = W.restoreSpiScript(rec); assert.match(s, /Track\(0\)/); assert.match(s, /Anim\(1\)/); assert.doesNotMatch(s, /\$\(|`/);
});
test('afterRestore switches Aurora\'s effects off and clears the saved originals, leaving the rest alone', () => {
  const cur = { theme: 'violet', pins: ['a'], windowFx: { enabled: true, rules: [{ app: 'notepad', opacity: 80 }], accentBorder: true, accentColor: '#112233', focusFollowsMouse: true, animations: 'off', gap: 12 }, schedule: { theme: { enabled: true, darkAt: '20:00', lightAt: '06:00' }, wallpaper: { enabled: true, folder: 'C:\\W' }, accentFromWallpaper: true }, taskbarStyle: { enabled: true, normal: { look: 'blur' } }, winKey: { replaceStart: true }, restore: { registry: { appsDark: { existed: true, value: 1 } }, spi: { animations: 1 }, wallpapers: [] } };
  const out = W.afterRestore(cur); assert.equal(out.windowFx.enabled, false); assert.equal(out.windowFx.accentBorder, false); assert.equal(out.windowFx.focusFollowsMouse, false); assert.equal(out.windowFx.animations, 'default'); assert.equal(out.windowFx.rules.length, 1, 'your rules are kept, just switched off'); assert.equal(out.windowFx.gap, 12);
  assert.equal(out.schedule.theme.enabled, false); assert.equal(out.schedule.theme.darkAt, '20:00'); assert.equal(out.schedule.wallpaper.enabled, false); assert.equal(out.schedule.accentFromWallpaper, false); assert.equal(out.taskbarStyle.enabled, false); assert.equal(out.taskbarStyle.normal.look, 'blur'); assert.equal(out.winKey.replaceStart, false);
  assert.deepEqual(out.restore, { registry: {}, spi: {}, wallpapers: [] }); assert.equal(out.theme, 'violet'); assert.deepEqual(out.pins, ['a']); assert.equal(cur.windowFx.enabled, true, 'input untouched'); assert.deepEqual(W.afterRestore(null).restore, { registry: {}, spi: {}, wallpapers: [] });
});
test('the saved originals never travel in a backup or sync file, and a restore keeps this PC\'s own', () => {
  assert.ok(LB.PRIVATE_KEYS.includes('restore')); const s = { theme: 'aurora', restore: { registry: { appsDark: { existed: true, value: 1 } } } };
  assert.ok(!('restore' in JSON.parse(LB.buildShellBackup(s)).settings)); assert.deepEqual(LB.mergeShellRestore(s, { theme: 'light', restore: { registry: { evil: 1 } } }).restore, s.restore);
});
test('the registry table matches the shell\'s allowlist names', () => {
  for (const [id, [key, name]] of Object.entries(W.TWEAKS)) { assert.match(key, /^HKCU\\/, id); assert.match(name, /^[A-Za-z]+$/, id); }
  assert.equal(Object.keys(W.TWEAKS).length, 11);
});
