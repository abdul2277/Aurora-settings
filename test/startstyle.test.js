const test = require('node:test'); const assert = require('node:assert/strict'); const path = require('path');
const S = require('../lib/startstyle');

// The keys Aurora Shell understands for these settings (from its own sanitizer): nothing else may be written.
const GLASS = ['none', 'liquid', 'frosted', 'acrylic', 'mica', 'tinted', 'crystal', 'smoke'];
const okSettings = (s) => {
  if ('theme' in s) assert.ok(['aurora', 'violet', 'light'].includes(s.theme));
  if ('opacity' in s) assert.ok(s.opacity >= 0.2 && s.opacity <= 1);
  assert.deepEqual(S.cleanLayout(s.layout), s.layout, 'layout only holds values Aurora Shell 0.10 accepts'); assert.ok(Object.keys(s.layout).length >= 3);
  if ('alignment' in s) assert.ok(['left', 'center'].includes(s.alignment));
  assert.ok(GLASS.includes(s.glass.style)); for (const k of ['intensity', 'blur', 'tint']) assert.ok(s.glass[k] >= 0 && s.glass[k] <= 100 && Number.isInteger(s.glass[k]), k);
  assert.ok(s.glass.blur <= 40); assert.deepEqual(Object.keys(s.dock).sort(), ['autoHide', 'magnify']);
  if ('barsOnAllDisplays' in s) assert.equal(typeof s.barsOnAllDisplays, 'boolean');
};

test('every preset only uses values Aurora Shell accepts', () => {
  for (const [kind, set] of [['start', S.PRESETS], ['taskbar', S.TASKBAR], ['dock', S.DOCK]]) {
    assert.ok(Object.keys(set).length >= 5, kind);
    for (const [id, p] of Object.entries(set)) { assert.ok(p.name && p.note, id); okSettings(p.settings); }
  }
  assert.ok(S.GLASS.every((g) => GLASS.includes(g)));
});

test('start styles: merge keeps every other setting and only touches the five known keys', () => {
  const existing = { theme: 'violet', pins: ['a'], notes: 'hi', hotkeys: { x: 1 }, glass: { style: 'smoke', lowPower: true }, dock: { autoHide: true, extra: 1 }, opacity: 0.4 };
  const out = S.merge(existing, 'win11center');
  assert.deepEqual(out.pins, ['a']); assert.equal(out.notes, 'hi'); assert.deepEqual(out.hotkeys, { x: 1 });
  assert.equal(out.alignment, 'center'); assert.equal(out.glass.style, 'mica'); assert.equal(out.glass.lowPower, true, 'unrelated glass keys survive'); assert.equal(out.dock.extra, 1);
  assert.equal(existing.theme, 'violet', 'the input is not changed'); assert.equal(S.merge(null, 'classic').alignment, 'left'); assert.equal(S.merge([], 'classic').theme, 'light');
  assert.throws(() => S.merge({}, 'nope'), /Unknown/); assert.throws(() => S.merge({}, '__proto__'), /Unknown/); assert.throws(() => S.patchFor('constructor'), /Unknown/);
});

test('detect finds the preset that was applied and null after hand edits', () => {
  for (const id of Object.keys(S.PRESETS)) assert.equal(S.detect(S.merge({}, id)), id, id);
  assert.equal(S.detect({ ...S.merge({}, 'win7'), opacity: 0.5 }), null); assert.equal(S.detect(null), null);
  for (const id of Object.keys(S.TASKBAR)) assert.equal(S.detectTaskbar(S.mergeTaskbar({}, id)), id, id);
  for (const id of Object.keys(S.DOCK)) assert.equal(S.detectDock(S.mergeDock({}, id)), id, id);
});

test('taskbar and dock merges leave the colours and unrelated keys alone', () => {
  const t = S.mergeTaskbar({ theme: 'light', pins: ['p'], clock: { hour24: true } }, 'autohide');
  assert.equal(t.theme, 'light'); assert.deepEqual(t.pins, ['p']); assert.equal(t.dock.autoHide, true); assert.equal(t.alignment, 'center');
  const d = S.mergeDock({ alignment: 'left', opacity: 0.5 }, 'everywhere');
  assert.equal(d.alignment, 'left', 'a dock style does not move the taskbar'); assert.equal(d.opacity, 0.5); assert.equal(d.barsOnAllDisplays, true);
  assert.throws(() => S.mergeTaskbar({}, 'x'), /Unknown taskbar/); assert.throws(() => S.mergeDock({}, 'x'), /Unknown dock/);
});

test('settings path and Open-Shell folders', () => {
  const R = 'C:/Users/me/AppData/Roaming';
  assert.equal(S.shellSettingsPath(R, () => false), path.join(R, 'Aurora Shell', 'settings.json'), 'new installs use the product name');
  assert.equal(S.shellSettingsPath(R, (f) => f.includes('aurora-shell')), path.join(R, 'aurora-shell', 'settings.json'), 'an existing older folder is kept');
  assert.equal(S.shellSettingsPath(R, () => true), path.join(R, 'Aurora Shell', 'settings.json'), 'product-name folder wins when both exist');
  assert.throws(() => S.shellSettingsPath(''), /per-user/);
  assert.deepEqual(S.openShellDirs({ ProgramFiles: 'P', 'ProgramFiles(x86)': 'Q' }), [path.join('P', 'Open-Shell'), path.join('Q', 'Open-Shell')]); assert.deepEqual(S.openShellDirs(null), []);
});

test('install commands are fixed strings for known tools only', () => {
  assert.match(S.WINGET_INSTALL, /^winget install --id Open-Shell\.Open-Shell-Menu -e /); assert.match(S.WINGET_REMOVE, /^winget uninstall --id Open-Shell\.Open-Shell-Menu/);
  assert.equal(S.OPEN_SHELL.license, 'MIT');
  for (const id of Object.keys(S.TOOLS)) {
    const t = S.TOOLS[id]; assert.ok(t.license && t.url.startsWith('https://github.com/') && ['taskbar', 'dock'].includes(t.kind), id);
    if (t.winget) { assert.match(t.winget, /^[A-Za-z0-9]+\.[A-Za-z0-9.-]+$/); assert.ok(S.toolInstall(id).includes(t.winget)); assert.doesNotMatch(S.toolInstall(id) + S.toolRemove(id), /[;|&`$]/); assert.ok(S.toolCheck(id).includes(t.winget)); }
    else assert.throws(() => S.toolInstall(id), /no winget package/);
  }
  for (const bad of ['x; calc', '__proto__', 'constructor', '', null]) { assert.throws(() => S.toolInstall(bad), /Unknown tool/); assert.equal(S.isTool(bad), false); }
  assert.equal(S.TOOLS.windhawk.license, 'GPL-3.0'); assert.equal(S.TOOLS.opentaskbar.license, 'MIT');
});

test('layout: only allowed values pass, and presets set the right shell keys', () => {
  assert.deepEqual(S.cleanLayout({ menuStyle: 'win7', iconSize: 'huge', floatingBar: 'yes', labels: 'hover', dockPosition: 'left', evil: 1, docks: ['all'] }), { menuStyle: 'win7', labels: 'hover', dockPosition: 'left' });
  assert.deepEqual(S.cleanLayout(null), {}); assert.deepEqual(S.mergeLayout({ labels: 'never', foo: 1 }, { iconSize: 'large' }), { labels: 'never', iconSize: 'large' });
  assert.equal(S.merge({}, 'classic').layout.menuStyle, 'classic'); assert.equal(S.merge({}, 'win10').layout.menuStyle, 'win10'); assert.equal(S.merge({}, 'win7').layout.menuStyle, 'win7'); assert.equal(S.merge({}, 'win11left').layout.menuStyle, 'win11');
  assert.equal(S.mergeDock({}, 'leftrail').layout.dockPosition, 'left'); assert.equal(S.mergeDock({}, 'topdock').layout.dockPosition, 'top'); assert.equal(S.mergeDock({}, 'rightrail').layout.docks, 'all');
  assert.equal(S.mergeTaskbar({}, 'classicleft').layout.grouping, 'never'); assert.equal(S.mergeTaskbar({}, 'seethrough').layout.floatingBar, true);
  const keep = S.mergeDock({ layout: { menuStyle: 'win7', labels: 'never' } }, 'mac'); assert.equal(keep.layout.menuStyle, 'win7', 'a dock style leaves the start menu style alone'); assert.equal(keep.layout.labels, 'never'); assert.equal(keep.layout.dockPosition, 'bottom');
  assert.equal(S.detect({ ...S.merge({}, 'win7'), layout: { menuStyle: 'classic' } }), null, 'detect notices a changed layout');
  for (const id of ['mac', 'minimal', 'hidden', 'crystal', 'leftrail', 'topdock', 'rightrail', 'everywhere']) assert.equal(S.detectDock(S.mergeDock({}, id)), id, id);
});

test('start-up options: only known switches change, and start-with-Windows is never written', () => {
  const cur = { theme: 'aurora', startup: { withWindows: true, openMenuOnStart: false, launcherAlways: true, restartOnCrash: true, modules: { launcher: true, shelf: false } } };
  const out = S.mergeStartup(cur, { openMenuOnStart: true, withWindows: false, evil: 1, modules: { shelf: true, nonsense: true, dock: 'x' } });
  assert.equal(out.startup.openMenuOnStart, true); assert.equal(out.startup.withWindows, true, 'left exactly as it was'); assert.equal(out.startup.modules.shelf, true); assert.equal(out.startup.modules.launcher, true);
  assert.ok(!('nonsense' in out.startup.modules) && !('dock' in out.startup.modules) && !('evil' in out.startup)); assert.equal(out.theme, 'aurora'); assert.equal(cur.startup.modules.shelf, false, 'input untouched');
  assert.deepEqual(S.mergeStartup({}, { restartOnCrash: false }).startup, { restartOnCrash: false, modules: {} }); assert.ok(!('withWindows' in S.mergeStartup({}, { withWindows: true }).startup));
  assert.deepEqual(S.STARTUP_MODULES, ['launcher', 'bars', 'dock', 'groups', 'corners', 'clipboard', 'shelf']);
});

test('taskbar transparency: same rules as Aurora Shell 0.11, merges by state, never loses other settings', () => {
  assert.deepEqual(S.cleanTaskbarStyle(null), S.TB_DEFAULT); assert.equal(S.cleanTaskbarStyle({ enabled: 'yes' }).enabled, false);
  const c = S.cleanTaskbarStyle({ enabled: true, normal: { look: 'glitter', color: 'red', alpha: 150 }, maximized: { look: 'blur', color: '#ABCDEF', alpha: 55.5 }, start: { look: 'clear', alpha: 0 } });
  assert.deepEqual(c.normal, S.TB_DEFAULT.normal, 'bad values fall back to the defaults'); assert.deepEqual(c.maximized, { look: 'blur', color: '#abcdef', alpha: 90 }); assert.equal(c.start.look, 'clear'); assert.equal(c.enabled, true);
  const cur = { theme: 'violet', taskbarStyle: { enabled: false, normal: { look: 'blur', color: '#112233', alpha: 20 } } };
  const out = S.mergeTaskbarStyle(cur, { enabled: true, maximized: { look: 'clear', alpha: 0, evil: 1 } });
  assert.equal(out.theme, 'violet'); assert.equal(out.taskbarStyle.enabled, true); assert.deepEqual(out.taskbarStyle.normal, { look: 'blur', color: '#112233', alpha: 20 }); assert.equal(out.taskbarStyle.maximized.look, 'clear'); assert.ok(!('evil' in out.taskbarStyle.maximized));
  assert.equal(cur.taskbarStyle.enabled, false, 'input untouched'); assert.deepEqual(Object.keys(S.mergeTaskbarStyle({}, {}).taskbarStyle), ['enabled', 'normal', 'maximized', 'start']);
  for (const [id, p] of Object.entries(S.TB_PRESETS)) { const m = S.mergeTaskbarStyle({}, { ...p.style, enabled: true }).taskbarStyle; for (const k of S.TB_STATES) assert.equal(m[k].look, p.style[k].look, id + ' ' + k); assert.ok(p.name && p.note); }
});

test('Windows key switch only writes replaceStart', () => {
  assert.deepEqual(S.mergeWinKey({ theme: 'aurora', winKey: { replaceStart: false, other: 1 } }, true), { theme: 'aurora', winKey: { replaceStart: true, other: 1 } });
  assert.deepEqual(S.mergeWinKey(null, false), { winKey: { replaceStart: false } });
  for (const bad of ['true', 1, null, undefined]) assert.throws(() => S.mergeWinKey({}, bad), /on or off/);
});
