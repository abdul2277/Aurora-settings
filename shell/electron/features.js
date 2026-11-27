'use strict';
// Batch 3 main-process features: Aurora Launcher (Raycast-style palette), clipboard history,
// volume, virtual desktops, window previews, weather, extensions, and taskbars on every display.
const { BrowserWindow, ipcMain, clipboard, shell, screen, desktopCapturer, globalShortcut, net, Notification } = require('electron');
const path = require('path');
const fs = require('fs');
const sys = require('../src/system-native');
const svc = require('../src/services');
const ext = require('../src/extensions');
const ipc = require('./ipc');

const PRELOAD = path.join(__dirname, 'preload.cjs');
const webPrefs = { preload: PRELOAD, contextIsolation: true, nodeIntegration: false, sandbox: true };

function setup(ctx) {
  // ctx: { app, SMOKE, ps, getSettings, applySettings, extensionsDir }
  const { SMOKE, ps } = ctx;
  let palette = null; let clips = []; let clipTimer = null; let lastClip = '';
  let extensions = { commands: [], errors: [] };
  const bars = new Map();                                           // displayId -> BrowserWindow

  // ---- Launcher window ----
  function createPalette() {
    palette = ipc.own(new BrowserWindow({ width: 680, height: 460, frame: false, transparent: true, show: false, skipTaskbar: true, alwaysOnTop: true, resizable: false, webPreferences: webPrefs }));
    palette.loadFile(path.join(__dirname, '..', 'src', 'launcher.html'));
    palette.on('blur', () => { if (!SMOKE) palette.hide(); });
  }
  function showPalette() {
    const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    palette.setBounds({ x: d.x + Math.round((d.width - 680) / 2), y: d.y + Math.round(d.height * 0.2), width: 680, height: 460 });
    palette.show(); palette.focus(); palette.webContents.send('palette-shown');
  }
  const togglePalette = () => (palette.isVisible() ? palette.hide() : showPalette());
  ipc.handle('palette:hide', () => { if (palette && !SMOKE) palette.hide(); return true; });

  // Alt+Space is the usual launcher key, but Windows uses it for the window menu in some apps;
  // try it first and fall back.
  function registerPaletteHotkey() {
    for (const acc of ['Alt+Space', 'Control+Shift+Space', 'Alt+Shift+Space']) {
      if (ipc.registerKey(acc, togglePalette)) return acc;
    }
    return null;
  }

  // ---- Clipboard history: opt-in, memory only ----
  function syncClipboardWatch() {
    const on = ctx.getSettings().clipboardHistory;
    if (on && !clipTimer) { lastClip = clipboard.readText(); clipTimer = setInterval(() => {
      const t = clipboard.readText();
      if (t !== lastClip) { lastClip = t; clips = svc.pushClip(clips, t); }
    }, 1000); }
    if (!on && clipTimer) { clearInterval(clipTimer); clipTimer = null; clips = []; }
  }
  ipc.handle('clips:list', () => (ctx.getSettings().clipboardHistory ? clips : []));
  ipc.handle('clips:clear', () => { clips = []; return true; });
  ipc.handle('clipboard:write', (_e, text) => {
    if (typeof text !== 'string' || text.length > 20000) throw new Error('Nothing to copy');
    clipboard.writeText(text); lastClip = text; return true;
  });

  // ---- Volume and virtual desktops ----
  const isWin = process.platform === 'win32';
  ipc.handle('volume:get', async () => (isWin ? sys.parseVolume(await ps(sys.volumeGetScript())) : null));
  ipc.handle('volume:set', async (_e, v) => (isWin && !SMOKE ? sys.parseVolume(await ps(sys.volumeSetScript(Math.round(Number(v))))) : null));
  ipc.handle('volume:mute', async (_e, on) => (isWin && !SMOKE ? sys.parseVolume(await ps(sys.muteScript(on === true))) : null));
  ipc.handle('system:theme-mode', async (_e, dark) => {
    if (!isWin || SMOKE) return false;
    const reg = path.join(process.env.WINDIR || 'C:\Windows', 'System32', 'reg.exe');
    for (const args of sys.themeModeArgs(dark === true)) await new Promise((res, rej) => require('child_process').execFile(reg, args, { windowsHide: true }, (e) => (e ? rej(e) : res())));
    return true;
  });
  ipc.handle('desktop:action', async (_e, a) => { const s = sys.desktopScript(String(a)); if (isWin && !SMOKE) await ps(s); return true; });

  // ---- Window previews ----
  ipc.handle('windows:preview', async (_e, title) => {
    if (typeof title !== 'string' || title.length > 200) return null;
    const sources = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 320, height: 200 }, fetchWindowIcons: false });
    const s = svc.matchPreview(sources, title);
    return s && !s.thumbnail.isEmpty() ? s.thumbnail.toDataURL() : null;
  });

  // ---- Weather: opt-in; city name goes to Open-Meteo (no key). Cached 15 minutes. ----
  let weatherCache = { key: '', at: 0, data: null };
  const getJson = async (url) => { const r = await net.fetch(url, { headers: { 'User-Agent': 'aurora-shell' } }); if (!r.ok) throw new Error('Weather service error ' + r.status); return r.json(); };
  ipc.handle('weather:get', async () => {
    const w = ctx.getSettings().weather;
    if (!w.enabled || !w.city) return null;
    const key = w.city + '|' + w.unit;
    if (weatherCache.key === key && Date.now() - weatherCache.at < 15 * 60000) return weatherCache.data;
    const place = svc.parseGeocode(await getJson(svc.geocodeUrl(w.city)));
    if (!place) throw new Error('City not found');
    const fc = svc.parseForecast(await getJson(svc.forecastUrl(place.lat, place.lon, w.unit)), w.unit);
    if (!fc) throw new Error('No forecast');
    weatherCache = { key, at: Date.now(), data: { ...fc, place: place.name + (place.country ? ', ' + place.country : '') } };
    return weatherCache.data;
  });

  // ---- Extensions (JSON only) ----
  function loadExtensions() {
    const dir = ctx.extensionsDir();
    const commands = []; const errors = [];
    try { fs.mkdirSync(dir, { recursive: true }); } catch (_) { /* read-only is fine */ }
    let files = []; try { files = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.json')).slice(0, 50); } catch (_) { /* none */ }
    for (const f of files) {
      try {
        const full = path.join(dir, f);
        if (fs.statSync(full).size > ext.MAX_FILE) throw new Error(`${f}: file too large`);
        commands.push(...ext.parseExtension(fs.readFileSync(full, 'utf8'), f).commands);
      } catch (e) { errors.push(e.message); }
    }
    extensions = { commands, errors };
    return extensions;
  }
  ipc.handle('ext:list', () => ({ commands: extensions.commands.map(({ id, title, keyword, source }) => ({ id, title, keyword, source })), errors: extensions.errors, dir: ctx.extensionsDir() }));
  ipc.handle('ext:reload', () => { loadExtensions(); return extensions.errors; });
  ipc.handle('ext:open-folder', () => shell.openPath(ctx.extensionsDir()));
  ipc.handle('ext:run', async (_e, id, query) => {
    const c = extensions.commands.find((x) => x.id === id); if (!c) throw new Error('Unknown command');
    const q = typeof query === 'string' ? query.slice(0, 500) : '';
    const a = c.action;
    if (a.type === 'url') { const url = ext.fillTemplate(a.url, { query: q, url: true }); if (!/^https:\/\//.test(url)) throw new Error('Only https links'); if (!SMOKE) await shell.openExternal(url); return 'opened'; }
    if (a.type === 'copy') { clipboard.writeText(ext.fillTemplate(a.text, { query: q })); return 'copied'; }
    return { launch: a.id };                                        // app / setting: the window launches by id
  });
  ipc.handle('web:search', async (_e, engine, query) => {
    const e = Object.prototype.hasOwnProperty.call(ext.WEB_SEARCH, engine) ? ext.WEB_SEARCH[engine] : null;
    if (!e || typeof query !== 'string' || !query.trim() || query.length > 500) throw new Error('Nothing to search');
    if (!SMOKE) await shell.openExternal(ext.fillTemplate(e.url, { query: query.trim(), url: true }));
    return true;
  });
  ipc.handle('notify', (_e, title, body) => {
    if (require('../src/extras').isFocus(ctx.getSettings().focusUntil, Date.now())) return false;   // focus mode: quiet
    if (Notification.isSupported() && typeof title === 'string') new Notification({ title: title.slice(0, 80), body: String(body || '').slice(0, 200) }).show();
    return true;
  });

  // ---- Taskbars on every non-primary display ----
  function syncBars() {
    if (!palette) return;                                           // shell stopped
    const want = svc.barsFor(screen.getAllDisplays(), screen.getPrimaryDisplay().id, ctx.getSettings().barsOnAllDisplays);
    const ids = new Set(want.map((b) => b.id));
    for (const [id, w] of bars) if (!ids.has(id)) { w.destroy(); bars.delete(id); }
    for (const b of want) {
      let w = bars.get(b.id);
      if (!w) {
        w = ipc.own(new BrowserWindow({ ...b.bounds, frame: false, transparent: true, skipTaskbar: true, alwaysOnTop: true, resizable: false, focusable: true, show: false, webPreferences: webPrefs }));
        w.loadFile(path.join(__dirname, '..', 'src', 'bar.html'));
        w.once('ready-to-show', () => w.showInactive());
        bars.set(b.id, w);
      } else w.setBounds(b.bounds);
    }
  }
  screen.on('display-added', syncBars); screen.on('display-removed', syncBars); screen.on('display-metrics-changed', syncBars);

  // ---- Files tab. Every path is checked here; destructive actions ask first. Delete uses the Recycle Bin. ----
  const F = require('../src/files');
  const need = (p) => { const n = F.checkPath(p); if (!n) throw new Error('Not a local path'); return n; };
  const exists = (p) => { try { fs.accessSync(p); return true; } catch (_) { return false; } };
  ipc.handle('fm:quick', () => F.quickAccess(process.env, exists));
  ipc.handle('fm:list', async (_e, dir) => F.listDir(need(dir), fs));
  ipc.handle('fm:search', async (_e, dir, q) => F.searchTree(need(dir), String(q || '').slice(0, 100), fs));
  ipc.handle('fm:open', async (_e, p) => { const n = need(p); if (SMOKE) return true; const err = await shell.openPath(n); if (err) throw new Error(err); return true; });
  ipc.handle('fm:reveal', (_e, p) => { if (!SMOKE) shell.showItemInFolder(need(p)); return true; });
  ipc.handle('fm:preview', async (_e, p) => {
    const n = need(p); const st = fs.statSync(n);
    if (st.isDirectory()) return { kind: 'folder', items: fs.readdirSync(n).length };
    if (F.TEXT_EXT.test(n) && st.size <= 64 * 1024) return { kind: 'text', text: fs.readFileSync(n, 'utf8').slice(0, 20000), size: st.size };
    try {
      const { nativeImage } = require('electron');
      const img = await nativeImage.createThumbnailFromPath(n, { width: 320, height: 240 });
      if (!img.isEmpty()) return { kind: 'image', data: img.toDataURL(), size: st.size };
    } catch (_) { /* no thumbnail for this type */ }
    return { kind: 'none', size: st.size };
  });
  ipc.handle('fm:mkdir', (_e, dir, name) => {
    if (!F.isSafeName(name)) throw new Error('That name is not allowed');
    const target = path.join(need(dir), name);
    if (exists(target)) throw new Error('Something with that name already exists');
    if (!SMOKE) fs.mkdirSync(target);
    return target;
  });
  ipc.handle('fm:rename', (_e, p, name) => {
    const n = need(p); if (!F.isSafeName(name)) throw new Error('That name is not allowed');
    const target = path.join(path.dirname(n), name);
    if (exists(target) && target.toLowerCase() !== n.toLowerCase()) throw new Error('Something with that name already exists');
    if (!SMOKE) fs.renameSync(n, target);
    return target;
  });
  ipc.handle('fm:trash', async (_e, p) => {
    const n = need(p);
    if (/^[a-z]:\\$/i.test(n)) throw new Error('Cannot delete a drive');
    const ok = await ctx.confirm({ title: 'Delete', message: `Move "${path.basename(n)}" to the Recycle Bin?`, detail: n, button: 'Move to Recycle Bin' });
    if (!ok || SMOKE) return false;
    await shell.trashItem(n); return true;
  });
  async function transfer(srcPath, destDir, move) {
    const s = need(srcPath); const d = need(destDir);
    if (!fs.statSync(d).isDirectory()) throw new Error('Target is not a folder');
    if (F.isInside(d, s)) throw new Error('Cannot put a folder inside itself');
    const taken = new Set(fs.readdirSync(d).map((x) => x.toLowerCase()));
    const target = path.join(d, F.uniqueName(path.basename(s), taken));
    if (move) {
      const ok = await ctx.confirm({ title: 'Move', message: `Move "${path.basename(s)}" to ${d}?`, detail: target, button: 'Move' });
      if (!ok || SMOKE) return null;
      try { fs.renameSync(s, target); } catch (e) {
        if (e.code !== 'EXDEV') throw e;
        await fs.promises.cp(s, target, { recursive: true, errorOnExist: true, force: false });
        await shell.trashItem(s);                                   // across drives: copy, then recycle the original
      }
    } else {
      if (SMOKE) return null;
      await fs.promises.cp(s, target, { recursive: true, errorOnExist: true, force: false });
    }
    return target;
  }
  ipc.handle('fm:copy', (_e, s, d) => transfer(s, d, false));
  ipc.handle('fm:move', (_e, s, d) => transfer(s, d, true));

  // ---------- Batch 4 ----------
  const X = require('../src/extras');
  const { dialog } = require('electron');
  // Backup / restore of all settings (the restore is sanitised like any settings write).
  ipc.handle('backup:export', async () => {
    const r = await ctx.withDialog(() => dialog.showSaveDialog({ title: 'Back up Aurora settings', defaultPath: `aurora-backup-${new Date().toISOString().slice(0, 10)}.json`, filters: [{ name: 'Aurora backup', extensions: ['json'] }] }));
    if (r.canceled || !r.filePath) return false;
    fs.writeFileSync(r.filePath, X.exportBackup(ctx.getSettings())); return true;
  });
  ipc.handle('backup:import', async () => {
    const r = await ctx.withDialog(() => dialog.showOpenDialog({ title: 'Restore Aurora settings', properties: ['openFile'], filters: [{ name: 'Aurora backup', extensions: ['json'] }] }));
    if (r.canceled || !r.filePaths.length) return null;
    if (fs.statSync(r.filePaths[0]).size > 512 * 1024) throw new Error('Backup file is too large');
    const raw = X.importBackup(fs.readFileSync(r.filePaths[0], 'utf8'));
    const ok = await ctx.confirm({ title: 'Restore', message: 'Replace all current Aurora settings with this backup?', detail: r.filePaths[0], button: 'Restore' });
    return ok ? ctx.applySettings(raw) : null;
  });

  // Hot corners: poll the pointer; fire after a short rest in a corner.
  let cornerState = null; let cornerTimer = null;
  const cornerActions = {
    start: () => ctx.showStartMenu(), launcher: () => showPalette(), widgets: () => ctx.menuCommand('tab:widgets'),
    view: () => isWin && !SMOKE && ps(sys.desktopScript('view')).catch(() => {}),
    showdesk: () => isWin && !SMOKE && ps(sys.desktopScript('showdesk')).catch(() => {})
  };
  function syncCorners() {
    const s = ctx.getSettings(); const any = !s.gameMode && Object.values(s.hotCorners).some((a) => a !== 'none');
    if (any && !cornerTimer) cornerTimer = setInterval(() => {
      const pt = screen.getCursorScreenPoint(); const d = screen.getDisplayNearestPoint(pt);
      const { next, fire } = X.cornerStep(cornerState, X.cornerAt(pt, d.bounds), Date.now());
      cornerState = next;
      if (fire) { const a = ctx.getSettings().hotCorners[fire]; if (cornerActions[a]) cornerActions[a](); }
    }, 100);
    if (!any && cornerTimer) { clearInterval(cornerTimer); cornerTimer = null; }
  }

  // Grid snap: hide the menu so the previous window is in front again, then move it to the cell.
  ipc.handle('snap:grid', async (_e, g) => {
    const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const dip = X.gridRect(d.workArea, g && g.cols, g && g.rows, g && g.col, g && g.row, g && g.spanC, g && g.spanR);
    if (!dip) throw new Error('Invalid grid cell');
    if (SMOKE || !isWin) return dip;
    ctx.hideMenu(); await new Promise((r) => setTimeout(r, 250));
    const px = screen.dipToScreenRect(null, dip);
    await ps(require('../src/snap-native').snapScript({ x: Math.round(px.x), y: Math.round(px.y), width: Math.round(px.width), height: Math.round(px.height) }));
    return dip;
  });

  // Saved window layouts (physical pixels straight from Win32, restored the same way).
  ipc.handle('layouts:save', async (_e, name) => {
    if (typeof name !== 'string' || !/^[\p{L}\p{N} _-]{1,30}$/u.test(name)) throw new Error('Use a short name (letters, numbers, spaces)');
    const wins = isWin ? sys.parseRects(await ps(sys.rectsScript())) : [];
    if (!wins.length) throw new Error('No windows to save');
    const layouts = { ...ctx.getSettings().layouts, [name]: wins.map(({ app, title, x, y, width, height }) => ({ app, title, x, y, width, height })) };
    ctx.applySettings({ ...ctx.getSettings(), layouts });
    return wins.length;
  });
  ipc.handle('layouts:restore', async (_e, name) => {
    const saved = ctx.getSettings().layouts[name]; if (!saved) throw new Error('No layout with that name');
    const moves = X.planRestore(saved, isWin ? sys.parseRects(await ps(sys.rectsScript())) : []);
    if (moves.length && !SMOKE) await ps(sys.moveScript(moves));
    return moves.length;
  });
  ipc.handle('layouts:delete', (_e, name) => {
    const layouts = { ...ctx.getSettings().layouts }; delete layouts[name];
    ctx.applySettings({ ...ctx.getSettings(), layouts }); return true;
  });

  // System stats for the widgets tab.
  const os = require('os'); let lastCpus = os.cpus();
  ipc.handle('sys:stats', () => {
    const now = os.cpus(); const cpu = X.cpuPercent(lastCpus, now); lastCpus = now;
    return { cpu, memUsed: os.totalmem() - os.freemem(), memTotal: os.totalmem(), uptime: X.formatUptime(os.uptime()), cores: now.length, cpuName: (now[0] && now[0].model || '').trim() };
  });

  function onSettingsChanged() { syncClipboardWatch(); syncBars(); syncCorners(); }
  function start() { createPalette(); loadExtensions(); onSettingsChanged(); }
  // Stop timers and drop windows so the host app keeps running cleanly without the shell.
  function stop() {
    if (clipTimer) { clearInterval(clipTimer); clipTimer = null; clips = []; }
    if (cornerTimer) { clearInterval(cornerTimer); cornerTimer = null; }
    for (const w of bars.values()) if (!w.isDestroyed()) w.destroy();
    bars.clear();
    if (palette && !palette.isDestroyed()) palette.destroy();
    palette = null;
  }
  return { start, stop, registerPaletteHotkey, onSettingsChanged, showPalette, togglePalette, get palette() { return palette; }, get barCount() { return bars.size; }, loadExtensions };
}
module.exports = { setup };
