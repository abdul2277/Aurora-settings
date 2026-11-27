const test = require('node:test'); const assert = require('node:assert/strict'); const fs = require('fs'); const path = require('path');
const A = require('../lib/autostart'); const { createBackground } = require('../lib/background'); const store = require('../lib/store');

test('modes map to the two stored switches and back', () => {
  assert.deepEqual(A.settingsFor('off'), { autostart: false, launcherOnly: false });
  assert.deepEqual(A.settingsFor('tray'), { autostart: true, launcherOnly: false });
  assert.deepEqual(A.settingsFor('launcher'), { autostart: true, launcherOnly: true, background: true });
  for (const m of Object.keys(A.MODES)) assert.equal(A.modeOf(A.settingsFor(m)), m);
  assert.equal(A.modeOf({ autostart: false, launcherOnly: true }), 'off', 'launcher-only does nothing without start-with-Windows');
  assert.equal(A.modeOf(null), 'off');
  for (const bad of ['', 'x', '__proto__', 'constructor', null, 5]) assert.throws(() => A.settingsFor(bad), /Unknown start mode/);
});

test('sign-in arguments', () => {
  assert.deepEqual(A.loginArgs(true, true), { openAtLogin: true, args: ['--launcher-only'] });
  assert.deepEqual(A.loginArgs(true, false), { openAtLogin: true, args: ['--hidden'] });
  assert.deepEqual(A.loginArgs(false, true), { openAtLogin: false, args: ['--launcher-only'] });
});

test('background applies the login item for each mode', () => {
  const calls = []; const e = { app: { setLoginItemSettings: (o) => calls.push(o) }, globalShortcut: { register: () => true, unregister() {} } };
  const mk = (s) => createBackground({ electron: e, store: { get: () => ({ settings: { hotkeys: false, background: false, ...s } }) }, showWindow() {}, toggleWindow() {}, runProfile: async () => {}, profileNames: () => [], handlers: {}, setPaused() {}, exePath: 'C:/aurora.exe' }).apply();
  mk({ autostart: true, launcherOnly: true }); mk({ autostart: true }); mk({ autostart: false });
  assert.deepEqual(calls.map((c) => [c.openAtLogin, c.args[0]]), [[true, '--launcher-only'], [true, '--hidden'], [false, '--hidden']]); assert.equal(calls[0].path, 'C:/aurora.exe');
});

test('the new setting is stored as a real boolean only', () => {
  assert.equal(store.DEFAULT_SETTINGS ? store.DEFAULT_SETTINGS.launcherOnly : false, false);
  const src = fs.readFileSync(path.join(__dirname, '..', 'lib', 'store.js'), 'utf8'); assert.match(src, /SETTINGS_KEYS = \[[^\]]*'launcherOnly'/);
});

test('launcher hotkey: accepts normal combos, refuses Windows-owned and odd ones', () => {
  assert.deepEqual(A.checkLauncherHotkey('ctrl + shift + space'), { accel: 'Control+Shift+Space', label: 'Ctrl + Shift + Space', warning: null });
  assert.equal(A.checkLauncherHotkey('Alt+Space').accel, 'Alt+Space'); assert.match(A.checkLauncherHotkey('Alt+Space').warning, /Window menu/, 'allowed but flagged');
  assert.throws(() => A.checkLauncherHotkey('Win+V'), /reserved by Windows/);
  assert.throws(() => A.checkLauncherHotkey('Ctrl+Alt+.'), /letters, numbers/); assert.throws(() => A.checkLauncherHotkey('K'), /block normal typing/);
  assert.throws(() => A.checkLauncherHotkey('Ctrl+$(calc)'), /not a key/); assert.throws(() => A.checkLauncherHotkey(null), /Type a shortcut/);
});

test('the feature list matches what the launcher really supports', () => {
  const core = fs.readFileSync(path.join(__dirname, '..', 'lib', 'launcher-core.js'), 'utf8') + fs.readFileSync(path.join(__dirname, '..', 'lib', 'launcher.js'), 'utf8');
  const need = { 'Clipboard history': 'cbpaste', Snippets: 'snippaste', 'Notes and to-dos': 'todoadd', Timers: "kind: 'timer'", Emoji: 'emojipaste', 'System commands': "kind: 'sys'", 'Windows and processes': 'killproc', 'Quick links and web search': 'qladd', 'Local AI': "kind: 'ai'", 'Your own scripts': "kind: 'script'" };
  const titles = A.FEATURES.map((f) => f[0]);
  for (const [title, marker] of Object.entries(need)) { assert.ok(titles.includes(title), title); assert.ok(core.includes(marker), title + ' needs ' + marker); }
  assert.ok(A.FEATURES.every((f) => f[0] && f[1]));
});
