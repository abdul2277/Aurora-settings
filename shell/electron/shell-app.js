'use strict';
const { app, BrowserWindow, Tray, Menu, ipcMain, shell, nativeImage, screen, dialog, globalShortcut } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile } = require('child_process');
const settings = require('../src/settings');
const tray = require('../src/tray');
const theme = require('../src/theme');
const power = require('../src/power');
const displays = require('../src/displays');
const snap = require('../src/snap');
const native = require('../src/snap-native');
const appsIndex = require('../src/apps-index');
const wl = require('../src/windows-list');
const { pushRecent } = require('../src/recent');
const filesIndex = require('../src/files-index');
const settingsLinks = require('../src/settings-links');
const accent = require('../src/accent');
const ipc = require('./ipc');

// Smoke test mode (npm run smoke): isolated settings, no power actions, report then quit.
const SMOKE = process.env.AURORA_SMOKE || '';
if (SMOKE) app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-smoke-')));
// Where settings live. Standalone: the app's own folder. Embedded: a sub-folder of the host's.
let opts = { embedded: false, dataDir: null };
const dataDir = () => opts.dataDir || app.getPath('userData');

// Allowlist: the renderer sends an id, never a path. CONFIRM these paths on your PC.
const WINDIR = process.env.WINDIR || 'C:\\Windows';
const APPS = {
  notepad: path.join(WINDIR, 'System32', 'notepad.exe'),
  calculator: path.join(WINDIR, 'System32', 'calc.exe'),
  paint: path.join(WINDIR, 'System32', 'mspaint.exe'),
  terminal: 'wt.exe'
};
const MENU_SIZE = { width: 520, height: 680 };

let win; let appTray; let current; let dialogOpen = false;
let hotkeyStatus = { registered: [], failed: [] };
const file = () => path.join(dataDir(), 'settings.json');
// Settings and theme changes go to every shell window (start menu, launcher, per-display bars).
const send = ipc.send;
let features = null; let paletteKey = null; let hotkeyGame = false;

function createWindow() {
  win = ipc.own(new BrowserWindow({
    ...MENU_SIZE, frame: false, transparent: true, show: false, skipTaskbar: true, alwaysOnTop: true, resizable: false,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  }));
  win.loadFile(path.join(__dirname, '..', 'src', 'index.html'));
  win.on('blur', () => { if (!dialogOpen && !SMOKE) win.hide(); });
}

// Show the start menu on the display under the cursor (or the primary one), positioned per alignment.
function showStartMenu() {
  const all = screen.getAllDisplays();
  const d = current.monitor === 'primary' ? screen.getPrimaryDisplay()
    : displays.displayForPoint(all, screen.getCursorScreenPoint()) || screen.getPrimaryDisplay();
  win.setBounds(displays.startMenuPosition(d.workArea, MENU_SIZE, current.alignment));
  win.show(); win.focus(); send('menu-shown');
}
const toggleStartMenu = () => (win.isVisible() ? win.hide() : showStartMenu());

// Dialogs hide the menu on blur; keep it up while one is open.
async function withDialog(fn) { dialogOpen = true; try { return await fn(); } finally { dialogOpen = false; } }

async function runPower(id) {
  if (!power.isPowerAction(id)) throw new Error('Unknown power action');
  if (SMOKE) return false;
  if (power.ACTIONS[id].confirm) {
    const t = power.confirmText(id);
    const { response } = await withDialog(() => dialog.showMessageBox({ type: 'warning', title: t.title, message: t.message, detail: t.detail, buttons: t.buttons, defaultId: 1, cancelId: 1, noLink: true }));
    if (response !== 0) return false;
  }
  const { file: exe, args } = power.commandFor(id);
  await new Promise((resolve, reject) => execFile(exe, args, { windowsHide: true }, (e) => (e ? reject(e) : resolve())));
  return true;
}

async function exportThemeFile() {
  const r = await withDialog(() => dialog.showSaveDialog(win, { title: 'Export theme', defaultPath: `aurora-${current.theme}.json`, filters: [{ name: 'Aurora theme', extensions: ['json'] }] }));
  if (r.canceled || !r.filePath) return false;
  fs.writeFileSync(r.filePath, theme.exportTheme(current.theme, current.custom));
  return true;
}
async function importThemeFile() {
  const r = await withDialog(() => dialog.showOpenDialog(win, { title: 'Import theme', properties: ['openFile'], filters: [{ name: 'Aurora theme', extensions: ['json'] }] }));
  if (r.canceled || !r.filePaths.length) return null;
  if (fs.statSync(r.filePaths[0]).size > theme.MAX_IMPORT_BYTES) throw new Error('Theme file is too large');
  const t = theme.importTheme(fs.readFileSync(r.filePaths[0], 'utf8'));
  applySettings({ ...current, ...t });
  return current;
}

function applySettings(next) {
  const keysOf = (s) => JSON.stringify(s && [s.hotkeys, s.commandHotkeys, s.startup && s.startup.modules, s.startup && s.startup.launcherAlways]);
  const before = keysOf(current);
  current = settings.save(file(), next);
  if (keysOf(current) !== before) registerHotkeys();
  if (features) features.onSettingsChanged();
  if (hotkeyGame !== current.gameMode) { hotkeyGame = current.gameMode; registerHotkeys(); }
  rebuildTrayMenu();
  send('settings-changed', current);
  send('theme-changed', theme.resolveTheme(current.theme, current.custom));
  return current;
}

function createTray() {
  const ico = path.join(__dirname, '..', 'assets', 'tray.ico');
  const icon = fs.existsSync(ico) ? nativeImage.createFromPath(ico) : nativeImage.createEmpty();
  appTray = new Tray(icon);
  appTray.setToolTip('Aurora Shell');
  const handlers = {
    'toggle-start': toggleStartMenu,
    'toggle-dock': () => send('toggle-dock'),
    launcher: () => features.showPalette(),
    settings: () => { showStartMenu(); send('open-tab', 'settings'); },
    'import-theme': () => importThemeFile().catch((e) => dialog.showErrorBox('Import theme', e.message)),
    'export-theme': () => exportThemeFile().catch((e) => dialog.showErrorBox('Export theme', e.message)),
    reload: () => win.reload(),
    'toggle-winkey': () => applySettings({ ...current, winKey: { replaceStart: !current.winKey.replaceStart } }),
    'toggle-taskbar': () => applySettings({ ...current, taskbarStyle: { ...current.taskbarStyle, enabled: !current.taskbarStyle.enabled } }),
    'restore-windows': () => { showStartMenu(); win.webContents.send('menu-command', 'tab:settings'); win.webContents.send('restore-windows'); },
    'new-sticky': () => features && features.newSticky().catch((e) => dialog.showErrorBox('Sticky note', e.message)),
    quit: () => (opts.embedded ? stop() : app.quit())
  };
  const handle = (id) => {
    if (!tray.isKnownAction(id)) return;
    if (id.startsWith('power:')) return runPower(id.slice(6)).catch((e) => dialog.showErrorBox('Power', e.message));
    return handlers[id] && handlers[id]();
  };
  const toTemplate = (items) => items.map((m) => (m.type ? m
    : m.submenu ? { label: m.label, submenu: toTemplate(m.submenu) }
    : { label: m.label, click: () => handle(m.id) }));
  rebuildTrayMenu = () => {
    if (!appTray || appTray.isDestroyed()) return;
    appTray.setContextMenu(Menu.buildFromTemplate(toTemplate(tray.buildMenuModel({ winKey: current.winKey.replaceStart, taskbar: current.taskbarStyle.enabled }))));
  };
  rebuildTrayMenu();
  appTray.on('click', toggleStartMenu);
}
let rebuildTrayMenu = () => {};

// ---- IPC ----
let indexed = new Map();                                    // id -> shortcut entry, built by the main process only
const refreshApps = () => { indexed = new Map(appsIndex.scan(appsIndex.startMenuDirs()).map((a) => [a.id, a])); };
ipc.handle('apps:list', () => {
  const builtin = Object.keys(APPS).map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1), folder: '' }));
  const names = new Set(builtin.map((b) => b.name.toLowerCase()));
  return [...builtin, ...[...indexed.values()].filter((a) => !names.has(a.name.toLowerCase())).map(({ id, name, folder }) => ({ id, name, folder }))];
});
let recentFiles = new Map();                                // id -> { name, path }, main process only
const refreshFiles = () => { recentFiles = new Map(filesIndex.scanRecent(filesIndex.recentDir()).map((f) => [f.id, f])); };
ipc.handle('files:list', () => { refreshFiles(); return [...recentFiles.values()].map(({ id, name }) => ({ id, name, kind: 'file' })); });
async function launchById(id) {
  id = String(id);
  if (id.startsWith('settings-')) {                         // Windows Settings page from the allowlist
    const uri = settingsLinks.uriFor(id); if (!uri) throw new Error('Unknown setting');
    if (!SMOKE) { await shell.openExternal(uri); win.hide(); }
    return true;
  }
  if (id.startsWith('file-')) {                             // recent file shortcut found by the main process
    const f = recentFiles.get(id); if (!f) throw new Error('Unknown file');
    if (!SMOKE) { const err = await shell.openPath(f.path); if (err) throw new Error(err); win.hide(); }
    return true;
  }
  const target = Object.prototype.hasOwnProperty.call(APPS, id) ? APPS[id] : (indexed.get(id) || {}).path;
  if (!target) throw new Error('Unknown app');
  if (SMOKE) return true;
  if (features && features.palette) features.palette.hide();
  const err = await shell.openPath(target);
  if (err) throw new Error(err);
  applySettings({ ...current, recent: pushRecent(current.recent, id), usage: require('../src/life').recordUsage(current.usage, id, new Date().getHours()) });
  win.hide();
  return true;
}
ipc.handle('launch', (_e, id) => launchById(id));
const ps = (script) => new Promise((resolve, reject) => execFile('powershell.exe',
  ['-NoProfile', '-NonInteractive', '-Command', script], { timeout: 8000, windowsHide: true }, (e, out) => (e ? reject(e) : resolve(out))));
ipc.handle('windows:list', async () => {
  const list = process.platform === 'win32' ? wl.parseWindows(await ps(wl.LIST_SCRIPT)) : [];
  if (features) features.onWindowsListed(list);
  return list;
});
ipc.handle('windows:focus', async (_e, pid) => { await ps(wl.focusScript(Number(pid))); return true; });
ipc.handle('settings:get', () => current);
ipc.handle('settings:set', (_e, s) => applySettings(s));
ipc.handle('theme:presets', () => theme.PRESETS);
ipc.handle('theme:export', () => exportThemeFile());
ipc.handle('theme:import', () => importThemeFile());
ipc.handle('power:menu', () => power.menu());
ipc.handle('power:run', (_e, id) => runPower(String(id)));
// The launcher asks the start menu to open a tab or start a timer.
ipc.handle('menu:command', (_e, id) => {
  if (typeof id !== 'string' || !/^(tab|timer|focus|tour):[a-z0-9]{1,12}$/.test(id)) throw new Error('Unknown menu command');
  showStartMenu(); win.webContents.send('menu-command', id); return true;
});
ipc.handle('launcher:info', () => ({ hotkey: paletteKey }));
ipc.handle('launcher:open', () => { features.showPalette(); return true; });
ipc.handle('hotkeys:get', () => ({ defaults: native.HOTKEYS, effective: native.effectiveHotkeys(current.hotkeys), zones: snap.ZONES, ...hotkeyStatus }));
// Accent from the current wallpaper. Fixed reg.exe query; the path it returns is only read as an image.
async function wallpaperAccent() {
  const out = await new Promise((resolve, reject) => execFile(path.join(WINDIR, 'System32', 'reg.exe'),
    ['query', 'HKCU\\Control Panel\\Desktop', '/v', 'WallPaper'], { windowsHide: true, timeout: 5000 }, (e, o) => (e ? reject(e) : resolve(o))));
  const wp = accent.parseWallpaperReg(out);
  if (!wp || !fs.existsSync(wp)) throw new Error('No wallpaper image found');
  const img = nativeImage.createFromPath(wp);
  if (img.isEmpty()) throw new Error('Wallpaper format not supported');
  const color = accent.accentFromBitmap(img.resize({ width: 64 }).toBitmap());
  if (!color) throw new Error('Wallpaper has no strong colour');
  return color;
}
ipc.handle('accent:wallpaper', async (_e, apply) => {
  const color = await wallpaperAccent();
  if (apply) applySettings({ ...current, custom: { ...current.custom, accent: color } });
  return color;
});
ipc.handle('displays:list', () => screen.getAllDisplays().map((d, i) => displays.describe(d, i)));

// ---- Global hotkeys: snap the foreground window to a zone of the display under the cursor ----
function snapForeground(zone) {
  try {
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const dip = snap.zoneRect(zone, display.workArea);
    const px = screen.dipToScreenRect(null, dip);   // PowerShell is not DPI-aware: use physical pixels
    ps(native.snapScript({ x: Math.round(px.x), y: Math.round(px.y), width: Math.round(px.width), height: Math.round(px.height) })).catch(() => {});
  } catch (_) { /* ignore a bad rectangle */ }
}
function registerHotkeys() {
  ipc.unregisterKeys();                                    // only the shell's own keys, never the host app's
  const registered = []; const failed = [];
  const reg = (acc, fn) => { (ipc.registerKey(acc, fn) ? registered : failed).push(acc); };
  reg('Control+Alt+Space', toggleStartMenu);
  if (current.gameMode) {                                  // game mode: only the start menu key (and the launcher if it stays on)
    if (features && current.startup.launcherAlways && current.startup.modules.launcher) { paletteKey = features.registerPaletteHotkey(); (paletteKey ? registered : failed).push(paletteKey || 'launcher hotkey'); }
    hotkeyStatus = { registered, failed, gameMode: true }; return;
  }
  if (features) { paletteKey = features.registerPaletteHotkey(); (paletteKey ? registered : failed).push(paletteKey || 'launcher hotkey'); }
  if (features) { const ck = features.registerCaptureKey(); (ck ? registered : failed).push(ck || 'quick note hotkey'); }
  if (features) { const sk = features.registerSwitcherKey(); (sk ? registered : failed).push(sk || 'app switcher hotkey'); }
  if (features) { const r = features.registerCommandHotkeys(); registered.push(...r.registered); failed.push(...r.failed); }
  if (process.platform === 'win32') {
    for (const [acc, zone] of Object.entries(native.effectiveHotkeys(current.hotkeys))) reg(acc, () => snapForeground(zone));
  }
  hotkeyStatus = { registered, failed };
  if (failed.length) console.warn('[aurora] hotkeys already in use:', failed.join(', '));
}

// ---- Smoke test: load the UI for real, collect errors, write a JSON report, quit ----
function runSmoke() {
  const errors = [];
  win.webContents.on('console-message', (_e, level, message) => { if (level >= 3) errors.push(message); });
  win.webContents.on('preload-error', (_e, p, err) => errors.push('preload: ' + err.message));
  win.webContents.once('did-finish-load', () => {
    showStartMenu();
    setTimeout(async () => {
      let dom = null;
      try {
        dom = await win.webContents.executeJavaScript(`({
          apps: document.querySelectorAll('#list li').length,
          views: document.querySelectorAll('#view option').length,
          presets: document.querySelectorAll('#theme option').length,
          power: document.querySelectorAll('#power button').length,
          clock: document.getElementById('clock').textContent,
          taskbar: document.querySelectorAll('#taskbar .tbitem').length,
          hotkeyRows: document.querySelectorAll('#hotkeys .hk').length,
          bridge: typeof window.shell,
          status: document.getElementById('status').textContent,
          notesTab: !!document.getElementById('notes-text')
        })`);
        // Type into search and read what the start menu offers.
        const typed = async (q) => win.webContents.executeJavaScript(`(async () => { const q = document.getElementById('q'); q.value = ${JSON.stringify(q)}; q.dispatchEvent(new Event('input')); await new Promise(r => setTimeout(r, 300)); return [...document.querySelectorAll('#list li')].slice(0, 3).map(li => li.textContent); })()`);
        dom.calc = await typed('2+3*4');
        dom.settingsSearch = await typed('bluetooth');
        dom.fileResults = await win.webContents.executeJavaScript(`document.querySelectorAll('#list li.kind-file').length`);
        await typed('');
        try { dom.wallpaperAccent = await wallpaperAccent(); } catch (e) { dom.wallpaperAccent = 'n/a: ' + e.message; }
        // Tools and Files tabs.
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        await win.webContents.executeJavaScript(`document.getElementById('tab-tools').click()`); await wait(2500);
        dom.volume = await win.webContents.executeJavaScript(`document.getElementById('vol-val').textContent`);
        await win.webContents.executeJavaScript(`document.getElementById('tab-files').click()`); await wait(1500);
        dom.filesListed = await win.webContents.executeJavaScript(`document.querySelectorAll('#files-list li').length`);
        dom.filesPath = await win.webContents.executeJavaScript(`document.getElementById('files-path').textContent`);
        try { fs.writeFileSync(SMOKE.replace(/\.json$/, '') + '-files.png', (await win.webContents.capturePage()).toPNG()); } catch (_) { /* optional */ }
        await win.webContents.executeJavaScript(`document.getElementById('tab-tools').click()`); await wait(300);
        try { fs.writeFileSync(SMOKE.replace(/\.json$/, '') + '-tools.png', (await win.webContents.capturePage()).toPNG()); } catch (_) { /* optional */ }
        dom.gridCells = await win.webContents.executeJavaScript(`document.querySelectorAll('#grid-pick button').length`);
        // Batch 4: tour (first run), widgets, settings.
        dom.tourShown = await win.webContents.executeJavaScript(`!document.getElementById('tour').classList.contains('hidden')`);
        try { fs.writeFileSync(SMOKE.replace(/\.json$/, '') + '-tour.png', (await win.webContents.capturePage()).toPNG()); } catch (_) { /* optional */ }
        await win.webContents.executeJavaScript(`document.getElementById('tour-skip').click()`);
        await win.webContents.executeJavaScript(`document.getElementById('tab-widgets').click()`); await wait(3500);
        dom.calendarCells = await win.webContents.executeJavaScript(`[...document.querySelectorAll('#cal td')].filter(td => td.textContent).length`);
        dom.memText = await win.webContents.executeJavaScript(`document.getElementById('st-mem').textContent`);
        dom.cpuText = await win.webContents.executeJavaScript(`document.getElementById('st-cpu').textContent`);
        try { fs.writeFileSync(SMOKE.replace(/\.json$/, '') + '-widgets.png', (await win.webContents.capturePage()).toPNG()); } catch (_) { /* optional */ }
        await win.webContents.executeJavaScript(`document.getElementById('tab-settings').click()`); await wait(300);
        dom.cornerOptions = await win.webContents.executeJavaScript(`document.querySelectorAll('#hc-tl option').length`);
        // Batches 5 and 6: glass styles, liquid glass applied live, plugins, to-do, capture window.
        await wait(700);
        dom.glassChips = await win.webContents.executeJavaScript(`document.querySelectorAll('#glass-styles .chip').length`);
        dom.plugins = await win.webContents.executeJavaScript(`document.querySelectorAll('#plugins .plug').length`);
        applySettings({ ...current, glass: { style: 'liquid', intensity: 70, blur: 24, tint: 40, lowPower: false }, usage: { notepad: Array.from({ length: 24 }, () => 3) } });
        await wait(800);
        dom.glassFilter = await win.webContents.executeJavaScript(`getComputedStyle(document.documentElement).getPropertyValue('--glass-filter').trim()`);
        dom.glassSurface = await win.webContents.executeJavaScript(`getComputedStyle(document.getElementById('panel')).backgroundColor`);
        dom.liquidFilterInPage = await win.webContents.executeJavaScript(`!!document.getElementById('aurora-liquid')`);
        try { fs.writeFileSync(SMOKE.replace(/\.json$/, '') + '-glass.png', (await win.webContents.capturePage()).toPNG()); } catch (_) { /* optional */ }
        await win.webContents.executeJavaScript(`document.getElementById('tab-widgets').click()`); await wait(300);
        dom.todoAdded = await win.webContents.executeJavaScript(`(async () => { const i = document.getElementById('todo-in'); i.value = 'Smoke task in 30m'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); await new Promise(r => setTimeout(r, 700)); return document.getElementById('todo-list').textContent; })()`);
        await win.webContents.executeJavaScript(`document.getElementById('tab-tools').click()`); await wait(1200);
        dom.disks = await win.webContents.executeJavaScript(`document.querySelectorAll('#disks .meter').length`);
        await win.webContents.executeJavaScript(`document.getElementById('tab-apps').click()`); await wait(900);
        dom.suggestions = await win.webContents.executeJavaScript(`document.getElementById('suggest-row').textContent`);
        features.showCapture(); await wait(1500);
        const cap = ipc.ownedWindows().find((w) => /capture\.html$/.test(w.webContents.getURL()));
        dom.captureWindow = !!(cap && cap.isVisible());
        if (cap) { await cap.webContents.executeJavaScript(`(() => { const t = document.getElementById('t'); t.value = 'smoke note'; t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); })()`); await wait(700); }
        dom.captureSaved = /smoke note/.test(current.notes);
        // Batch 7: rules, bookmarks, gallery, mixer, switcher, ruler.
        applySettings({ ...current, windowRules: [{ app: 'notepad', zone: 'right', onTop: false }], bookmarks: [{ name: 'GitHub', url: 'https://github.com' }] });
        dom.rulesSaved = current.windowRules.length;
        showStartMenu(); await win.webContents.executeJavaScript(`document.getElementById('tab-settings').click()`); await wait(1200);
        dom.galleryChips = await win.webContents.executeJavaScript(`document.querySelectorAll('#gallery .chip').length`);
        dom.rulesText = await win.webContents.executeJavaScript(`document.getElementById('rules').value`);
        await win.webContents.executeJavaScript(`document.getElementById('tab-tools').click()`); await wait(4000);
        dom.mixerRows = await win.webContents.executeJavaScript(`document.querySelectorAll('#mixer .mix').length`);
        try { fs.writeFileSync(SMOKE.replace(/\.json$/, '') + '-tools7.png', (await win.webContents.capturePage()).toPNG()); } catch (_) { /* optional */ }
        await win.webContents.executeJavaScript(`document.getElementById('tab-apps').click()`);
        features.showSwitcher(); await wait(4000);
        const sw = ipc.ownedWindows().find((w) => /switcher\.html$/.test(w.webContents.getURL()));
        dom.switcherTiles = sw ? await sw.webContents.executeJavaScript(`document.querySelectorAll('.tile').length`) : 0;
        dom.switcherThumbs = sw ? await sw.webContents.executeJavaScript(`[...document.querySelectorAll('.tile .img')].filter(e => e.style.backgroundImage).length`) : 0;
        if (sw) try { fs.writeFileSync(SMOKE.replace(/\.json$/, '') + '-switcher.png', (await sw.webContents.capturePage()).toPNG()); } catch (_) { /* optional */ }
        if (sw) sw.hide();
        features.showRuler(); await wait(1500);
        const rl = ipc.ownedWindows().find((w) => /ruler\.html$/.test(w.webContents.getURL()));
        dom.rulerOpen = !!(rl && rl.isVisible());
        if (rl) { await rl.webContents.executeJavaScript(`dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`); await wait(600); }
        dom.rulerClosedByEsc = !ipc.ownedWindows().some((w) => /ruler\.html$/.test(w.webContents.getURL()));
        // Batch 8: tiles, quick settings, notifications, shelf, organizer, wallpapers, groups, accessibility.
        showStartMenu(); await win.webContents.executeJavaScript(`document.getElementById('tab-apps').click()`); await wait(1500);
        dom.tiles = await win.webContents.executeJavaScript(`document.querySelectorAll('#tiles .tile').length`);
        await win.webContents.executeJavaScript(`window.shell.notify('Smoke', 'hello')`);
        await win.webContents.executeJavaScript(`document.getElementById('tab-widgets').click()`); await wait(2500);
        dom.notifs = await win.webContents.executeJavaScript(`document.getElementById('notifs').textContent`);
        dom.brightnessHidden = await win.webContents.executeJavaScript(`document.getElementById('bright-row').classList.contains('hidden')`);
        await win.webContents.executeJavaScript(`document.getElementById('tab-tools').click()`); await wait(3500);
        dom.orgInfo = await win.webContents.executeJavaScript(`document.getElementById('org-info').textContent`);
        dom.walls = await win.webContents.executeJavaScript(`document.querySelectorAll('#walls .clip').length`);
        features.showShelf(); await wait(1500);
        const shelfW = ipc.ownedWindows().find((w) => /shelf\.html$/.test(w.webContents.getURL()));
        dom.shelfOpen = !!(shelfW && shelfW.isVisible());
        const gdir = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-group-')); fs.writeFileSync(path.join(gdir, 'hello.txt'), 'hi');
        applySettings({ ...current, groups: [{ id: 'gsmoke', name: 'Smoke group', path: gdir, x: 60, y: 60, width: 320, height: 240 }], a11y: { textScale: 115, reduceMotion: true, highContrast: true, strongFocus: true } });
        await wait(2500);
        const gw = ipc.ownedWindows().find((w) => /group\.html/.test(w.webContents.getURL()));
        dom.groupItems = gw ? await gw.webContents.executeJavaScript(`document.querySelectorAll('.it').length`) : 0;
        dom.contrastOn = await win.webContents.executeJavaScript(`document.body.classList.contains('a11y-contrast') && getComputedStyle(document.getElementById('panel')).backgroundColor`);
        dom.zoom = await win.webContents.executeJavaScript(`document.documentElement.style.zoom`);
        try { fs.writeFileSync(SMOKE.replace(/\.json$/, '') + '-contrast.png', (await win.webContents.capturePage()).toPNG()); } catch (_) { /* optional */ }
        applySettings({ ...current, groups: [], a11y: { textScale: 100, reduceMotion: false, highContrast: false, strongFocus: false } });
        await wait(800);
        dom.groupClosed = !ipc.ownedWindows().some((w) => /group\.html/.test(w.webContents.getURL()));
        // Batch 9: layouts, edge dock, scripts, quick links, aliases, start-up, AI off by default.
        const sdir = path.join(dataDir(), 'scripts'); fs.mkdirSync(sdir, { recursive: true });
        fs.writeFileSync(path.join(sdir, 'hello.ps1'), '# @aurora title: Say hello\n# @aurora mode: output\n"hello"\n');
        applySettings({ ...current, pins: ['notepad', 'calculator'], layout: { ...current.layout, menuStyle: 'win7', dockWindow: true, dockPosition: 'left', iconSize: 'large', labels: 'never' },
          quickLinks: [{ keyword: 'gh', name: 'GitHub', url: 'https://github.com/search?q={query}' }], aliases: { np: 'app:notepad' } });
        await wait(2500);
        const dockW = ipc.ownedWindows().find((w) => /dock\.html$/.test(w.webContents.getURL()));
        dom.dockWindow = !!(dockW && dockW.isVisible());
        dom.dockVertical = dockW ? await dockW.webContents.executeJavaScript(`document.body.classList.contains('vertical') && document.querySelectorAll('.app').length`) : 0;
        dom.dockBounds = dockW ? dockW.getBounds() : null;
        showStartMenu(); await win.webContents.executeJavaScript(`document.getElementById('tab-apps').click()`); await wait(800);
        dom.menuStyle = await win.webContents.executeJavaScript(`document.body.classList.contains('menu-win7') && getComputedStyle(document.getElementById('w7side')).display`);
        dom.labelsNever = await win.webContents.executeJavaScript(`document.getElementById('taskbar').classList.contains('labels-never')`);
        try { fs.writeFileSync(SMOKE.replace(/\.json$/, '') + '-win7.png', (await win.webContents.capturePage()).toPNG()); } catch (_) { /* optional */ }
        await win.webContents.executeJavaScript(`document.getElementById('tab-settings').click()`); await wait(1500);
        dom.settings9 = await win.webContents.executeJavaScript(`({ layout: document.getElementById('ly-menu').value, mods: document.querySelectorAll('#st-mods .chip').length, qlinks: document.getElementById('qlinks').value, store: document.querySelectorAll('#plugins .plug').length, ai: document.getElementById('ai-state').textContent, startupNote: document.getElementById('st-win').disabled })`);
        dom.scripts = await win.webContents.executeJavaScript(`window.shell.scriptsList()`);
        dom.aiOffError = await win.webContents.executeJavaScript(`window.shell.aiAsk('hi').then(() => 'answered', (e) => String(e.message || e))`);
        dom.startupStatus = await win.webContents.executeJavaScript(`window.shell.startupStatus()`);
        applySettings({ ...current, layout: { ...current.layout, menuStyle: 'win11', dockWindow: false, labels: 'always', iconSize: 'medium' } });
        await wait(800);
        dom.dockClosed = !ipc.ownedWindows().some((w) => /dock\.html$/.test(w.webContents.getURL()));
        // Batch 10: logo start button, icons, taskbar-look settings, Win key option, sticky notes, colour picker.
        dom.b10 = await win.webContents.executeJavaScript(`({ logo: !!document.querySelector('#aurora-start svg'), tabIcons: document.querySelectorAll('nav .ico svg').length, tbRows: document.querySelectorAll('#tb-states .row').length, wk: document.getElementById('wk-on').checked, tbStatus: document.getElementById('tb-status').textContent })`);
        try { fs.writeFileSync(SMOKE.replace(/\.json$/, '') + '-settings10.png', (await win.webContents.capturePage()).toPNG()); } catch (_) { /* optional */ }
        await features.newSticky(); await wait(1500);
        const st = ipc.ownedWindows().find((w) => /sticky\.html/.test(w.webContents.getURL()));
        dom.sticky = !!(st && st.isVisible());
        if (st) { await st.webContents.executeJavaScript(`(() => { const t = document.getElementById('t'); t.value = 'sticky smoke'; t.dispatchEvent(new Event('input')); })()`); await wait(900); }
        dom.stickySaved = current.stickies.some((n) => n.text === 'sticky smoke');
        applySettings({ ...current, stickies: [] }); await wait(500);
        dom.stickyClosed = !ipc.ownedWindows().some((w) => /sticky\.html/.test(w.webContents.getURL()));
        features.showRuler(); await wait(3000);
        const rw = ipc.ownedWindows().find((w) => /ruler\.html$/.test(w.webContents.getURL()));
        dom.colourPicker = rw ? await rw.webContents.executeJavaScript(`!!ctx && /^#[0-9a-f]{6}$/.test(colourAt(10, 10))`) : false;
        if (!dom.colourPicker && rw) dom.colourDebug = await rw.webContents.executeJavaScript(`window.shell.rulerScreen().then((d) => 'data:' + (d ? d.length : 'null'), (e) => 'error: ' + e.message)`);
        if (rw) rw.destroy();
        dom.nativeStatus = await win.webContents.executeJavaScript(`window.shell.nativeStatus()`);
        // Batch 11: tweaks read real values (no writes in this check), effects off by default, tiling plan only.
        dom.tweaks = await win.webContents.executeJavaScript(`window.shell.tweaksList()`);
        dom.fxStatus = await win.webContents.executeJavaScript(`window.shell.winfxStatus()`);
        dom.tiled = await win.webContents.executeJavaScript(`window.shell.tileWindows()`);
        dom.tileSaved = !!current.layouts['Before tiling'];
        await win.webContents.executeJavaScript(`document.getElementById('tab-settings').click()`); await wait(2500);
        dom.b11 = await win.webContents.executeJavaScript(`({ tweakRows: document.querySelectorAll('#tweaks input[type=checkbox]').length, fxOn: document.getElementById('fx-on').checked, sc: document.getElementById('sc-dark').value })`);
        showStartMenu(); await win.webContents.executeJavaScript(`document.getElementById('tab-apps').click()`); await wait(700);
        try { fs.writeFileSync(SMOKE.replace(/\.json$/, '') + '-premium.png', (await win.webContents.capturePage()).toPNG()); } catch (_) { /* optional */ }
        await win.webContents.executeJavaScript(`document.getElementById('tab-apps').click()`);
      } catch (e) { errors.push('executeJavaScript: ' + e.message); }
      try { fs.writeFileSync(SMOKE.replace(/\.json$/, '') + '.png', (await win.webContents.capturePage()).toPNG()); } catch (_) { /* screenshot is optional */ }
      // Launcher window: type queries and read results.
      let launcher = null;
      try {
        const pw = features.palette; features.showPalette();
        const ask = async (q) => pw.webContents.executeJavaScript(`(async () => { const q = document.getElementById('pq'); q.value = ${JSON.stringify(q)}; q.dispatchEvent(new Event('input')); await new Promise(r => setTimeout(r, 400)); return [...document.querySelectorAll('#results li')].slice(0, 3).map(li => li.textContent); })()`);
        await new Promise((r) => setTimeout(r, 1500));
        launcher = { hotkey: paletteKey, quickLink: await ask('gh aurora'), alias: await ask('np'), script: await ask('script hello'), find: await ask('find report'), winCmd: await ask('> left half'), aiPrefix: await ask('ai hello'), bookmark: await ask('github'), empty: await ask(''), calc: await ask('2+3*4'), convert: await ask('10 km to mi'), command: await ask('> dark'), emoji: await ask('emoji fire'), app: await ask('notepad') };
        pw.webContents.on('console-message', (_e, level, message) => { if (level >= 3) errors.push('launcher: ' + message); });
      } catch (e) { errors.push('launcher: ' + e.message); }
      const report = { ok: errors.length === 0, errors, dom, launcher, indexedApps: indexed.size, hotkeys: hotkeyStatus,
        bounds: win.getBounds(), displays: screen.getAllDisplays().map((d, i) => displays.describe(d, i)), trayIcon: !appTray.isDestroyed() };
      fs.writeFileSync(SMOKE, JSON.stringify(report, null, 2));
      app.exit(0);
    }, 5000);
  });
}

let running = false; let featuresReady = false;
app.on('will-quit', () => ipc.unregisterKeys());
function boot() {
  current = settings.load(file()); hotkeyGame = current.gameMode; refreshApps(); createWindow(); createTray();
  if (!featuresReady) {   // IPC handlers can only be registered once per process
    featuresReady = true;
    features = require('./features').setup({ SMOKE, ps, getSettings: () => current, applySettings, extensionsDir: () => path.join(dataDir(), 'extensions'),
    withDialog, showStartMenu, hideMenu: () => win.hide(), paletteKey: () => paletteKey,
    appsList: () => [...indexed.values()].map(({ id, name }) => ({ id, name })),
    launch: (id) => launchById(id), snapForeground, embedded: () => opts.embedded, dataDir, toggleMenu: () => toggleStartMenu(), wallpaperAccent: async () => { const c = await wallpaperAccent(); applySettings({ ...current, custom: { ...current.custom, accent: c } }); return c; },
    menuCommand: (id) => { showStartMenu(); win.webContents.send('menu-command', id); },
    confirm: async ({ title, message, detail, button }) => (await withDialog(() => dialog.showMessageBox({ type: 'question', title, message, detail, buttons: [button, 'Cancel'], defaultId: 1, cancelId: 1, noLink: true }))).response === 0 });
    screen.on('display-removed', () => { if (running && win.isVisible()) showStartMenu(); });
  }
  features.start(); registerHotkeys(); features.syncGlass();
  running = true;
  if (current.startup.openMenuOnStart && !SMOKE) setTimeout(showStartMenu, 800);
  if (SMOKE) runSmoke();
}

// Public API. `start` is safe to call more than once; `stop` closes every shell window and the tray,
// and releases the shell's hotkeys, leaving the host app untouched.
async function start(options = {}) {
  opts = { ...opts, ...options };
  if (opts.dataDir) fs.mkdirSync(opts.dataDir, { recursive: true });
  await app.whenReady();
  if (!running) boot();
  return status();
}
function stop() {
  if (!running) return status();
  running = false;
  ipc.unregisterKeys();
  if (features) features.stop();
  if (appTray && !appTray.isDestroyed()) appTray.destroy();
  for (const w of ipc.ownedWindows()) w.destroy();
  return status();
}
const status = () => ({ running, hotkeys: hotkeyStatus, launcherKey: paletteKey, dataDir: running ? dataDir() : null });
const openStartMenu = () => { if (running) showStartMenu(); return running; };
const openLauncher = () => { if (running) features.showPalette(); return running; };
module.exports = { start, stop, status, openStartMenu, openLauncher };
