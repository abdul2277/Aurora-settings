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
  let notifHistory = [];                                            // the shell's own notifications (memory only)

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
    if (!ctx.getSettings().startup.modules.launcher) return null;   // launcher module switched off
    for (const acc of ['Alt+Space', 'Control+Shift+Space', 'Alt+Shift+Space']) {
      if (ipc.registerKey(acc, togglePalette)) return acc;
    }
    return null;
  }

  // ---- Clipboard history: opt-in, memory only ----
  function syncClipboardWatch() {
    const on = ctx.getSettings().clipboardHistory && ctx.getSettings().startup.modules.clipboard;
    if (on && !clipTimer) { lastClip = clipboard.readText(); clipTimer = setInterval(() => {
      const t = clipboard.readText();
      if (t !== lastClip) { lastClip = t; clips = svc.pushClip(clips, t); }
      watchImage();
    }, 1000); }
    if (!on && clipTimer) { clearInterval(clipTimer); clipTimer = null; clips = []; images = []; }
  }
  ipc.handle('clips:list', () => (ctx.getSettings().clipboardHistory ? clips : []));
  ipc.handle('clips:clear', () => { clips = []; images = []; return true; });
  // Image clips: memory only, never written to disk. A small hash avoids storing the same picture twice.
  let images = []; let lastImgSig = '';
  function watchImage() {
    let img; try { img = clipboard.readImage(); } catch (_) { return; }
    if (!img || img.isEmpty()) return;
    const sz = img.getSize();
    const sig = require('crypto').createHash('sha1').update(img.resize({ width: 32 }).toBitmap()).digest('hex') + sz.width + 'x' + sz.height;
    if (sig === lastImgSig) return;
    lastImgSig = sig;
    images = require('../src/batch7').pushImage(images, { sig, data: img.toDataURL(), thumb: img.resize({ width: Math.min(240, sz.width) }).toDataURL(), width: sz.width, height: sz.height, at: Date.now() });
  }
  ipc.handle('clips:images', () => (ctx.getSettings().clipboardHistory ? images.map(({ sig, thumb, width, height, at }) => ({ sig, thumb, width, height, at })) : []));
  ipc.handle('clips:copy-image', (_e, sig) => {
    const it = images.find((x) => x.sig === sig); if (!it) throw new Error('That image is gone');
    clipboard.writeImage(require('electron').nativeImage.createFromDataURL(it.data)); lastImgSig = sig; return true;
  });
  ipc.handle('clips:pin', (_e, text) => {
    if (typeof text !== 'string' || !text.trim()) throw new Error('Nothing to pin');
    const s = ctx.getSettings(); ctx.applySettings({ ...s, pinnedClips: require('../src/batch7').togglePin(s.pinnedClips, text.slice(0, 2000)) });
    return ctx.getSettings().pinnedClips;
  });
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
    notifHistory = require('../src/batch8').pushNotif(notifHistory, { title, body });
    if (require('../src/extras').isFocus(ctx.getSettings().focusUntil, Date.now())) return false;   // focus mode: quiet
    if (Notification.isSupported() && typeof title === 'string') new Notification({ title: title.slice(0, 80), body: String(body || '').slice(0, 200) }).show();
    return true;
  });

  // ---- Taskbars on every non-primary display ----
  function syncBars() {
    if (!palette) return;                                           // shell stopped
    const S9 = ctx.getSettings();
    const want = svc.barsFor(screen.getAllDisplays(), screen.getPrimaryDisplay().id, S9.barsOnAllDisplays && S9.startup.modules.bars)
      .map((b) => { const d = screen.getAllDisplays().find((x) => x.id === b.id); return { ...b, bounds: require('../src/batch9').barRect(d.workArea, b.bounds.height, S9.layout.floatingBar) }; });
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
    const s = ctx.getSettings(); const any = !s.gameMode && s.startup.modules.corners && Object.values(s.hotCorners).some((a) => a !== 'none');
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

  // ---------- Batches 5 and 6 ----------
  const GL = require('../src/glass');
  const LF = require('../src/life');
  const ST = require('../src/system-tools');
  const acc = require('../src/accent');
  const { nativeImage } = require('electron');

  // Glass: Windows 11 backdrop material on every shell window (falls back silently elsewhere).
  function syncGlass() {
    const m = GL.materialFor(ctx.getSettings().glass);
    for (const w of ipc.ownedWindows()) { try { if (w.setBackgroundMaterial) w.setBackgroundMaterial(m); } catch (_) { /* unsupported */ } }
  }

  // To-do reminders: checked every 30 s; focus mode keeps them quiet until it ends.
  let reminderTimer = null;
  function checkReminders() {
    const s = ctx.getSettings(); const now = Date.now();
    const due = LF.dueReminders(s.todos, now);
    if (!due.length || X.isFocus(s.focusUntil, now)) return;
    for (const t of due) { notifHistory = B8.pushNotif(notifHistory, { title: 'Reminder', body: t.text }); if (Notification.isSupported()) new Notification({ title: 'Reminder', body: t.text }).show(); }
    const ids = new Set(due.map((t) => t.id));
    ctx.applySettings({ ...s, todos: s.todos.map((t) => (ids.has(t.id) ? { ...t, notified: true } : t)) });
  }

  // Quick capture: a small note window on a global key.
  let capture = null; let captureKey = null;
  function showCapture() {
    if (!capture || capture.isDestroyed()) {
      capture = ipc.own(new BrowserWindow({ width: 460, height: 150, frame: false, transparent: true, show: false, skipTaskbar: true, alwaysOnTop: true, resizable: false, webPreferences: webPrefs }));
      capture.loadFile(path.join(__dirname, '..', 'src', 'capture.html'));
      capture.on('blur', () => { if (!SMOKE && capture && !capture.isDestroyed()) capture.hide(); });
      syncGlass();
    }
    const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    capture.setBounds({ x: d.x + Math.round((d.width - 460) / 2), y: d.y + Math.round(d.height * 0.25), width: 460, height: 150 });
    const go = () => { capture.show(); capture.focus(); capture.webContents.send('capture-shown'); };
    if (capture.webContents.isLoading()) capture.webContents.once('did-finish-load', go); else go();
  }
  function registerCaptureKey() {
    captureKey = null;
    for (const k of ['Control+Alt+N', 'Alt+Shift+N']) if (ipc.registerKey(k, showCapture)) { captureKey = k; break; }
    return captureKey;
  }
  ipc.handle('capture:save', (_e, text) => {
    if (typeof text !== 'string' || !text.trim() || text.length > 1000) throw new Error('Nothing to save');
    const s = ctx.getSettings();
    ctx.applySettings({ ...s, notes: LF.appendCapture(s.notes, text) });
    if (capture && !capture.isDestroyed() && !SMOKE) capture.hide();
    return true;
  });
  ipc.handle('capture:hide', () => { if (capture && !capture.isDestroyed()) capture.hide(); return true; });
  ipc.handle('capture:open', () => { showCapture(); return true; });

  // Temp cleaner: scan, then delete only after the person confirms. Files in use are skipped.
  const tempDir = () => require('os').tmpdir();
  ipc.handle('clean:scan', () => { const r = ST.scanTemp(tempDir(), fs); return { count: r.files.length, bytes: r.bytes, dir: tempDir() }; });
  ipc.handle('clean:run', async () => {
    const dir = tempDir(); const r = ST.scanTemp(dir, fs);
    if (!r.files.length) return { removed: 0, bytes: 0 };
    const ok = await ctx.confirm({ title: 'Clean temporary files', message: `Delete ${r.files.length} temporary files older than a day?`, detail: `${(r.bytes / 1024 ** 2).toFixed(1)} MB in ${dir}. This cannot be undone. Files in use are skipped.`, button: 'Delete' });
    if (!ok || SMOKE) return null;
    let removed = 0; let bytes = 0;
    for (const f of r.files) {
      if (!ST.insideDir(f, dir)) continue;
      try { const size = fs.statSync(f).size; fs.unlinkSync(f); removed++; bytes += size; } catch (_) { /* in use or gone */ }
    }
    return { removed, bytes };
  });
  ipc.handle('disk:list', () => {
    const F = require('../src/files');
    return F.quickAccess(process.env, (p) => { try { fs.accessSync(p); return true; } catch (_) { return false; } })
      .filter((q) => /^[A-Z]:$/.test(q.name))
      .map((q) => { let info = null; try { info = ST.diskInfo(fs.statfsSync(q.path)); } catch (_) { /* not ready */ } return { name: q.name, path: q.path, ...info }; })
      .filter((d) => d.total);
  });
  // Network check, only when the person presses the button: times a tiny request three times.
  ipc.handle('net:ping', async () => {
    const times = [];
    for (let i = 0; i < 3; i++) {
      const t0 = Date.now();
      try { const r = await net.fetch(ST.PING_URL, { method: 'GET', cache: 'no-store' }); await r.text(); times.push(Date.now() - t0); } catch (_) { /* offline */ }
    }
    return { ms: ST.median(times), ok: times.length };
  });

  // Theme from an image: accent from the picture, dark panels in the same hue.
  ipc.handle('theme:from-image', async () => {
    const r = await ctx.withDialog(() => dialog.showOpenDialog({ title: 'Make a theme from an image', properties: ['openFile'], filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'bmp', 'webp', 'gif'] }] }));
    if (r.canceled || !r.filePaths.length) return null;
    const img = nativeImage.createFromPath(r.filePaths[0]);
    if (img.isEmpty()) throw new Error('That image could not be read');
    const accent = acc.accentFromBitmap(img.resize({ width: 64 }).toBitmap());
    if (!accent) throw new Error('That image has no strong colour');
    const [h] = acc.rgbToHsl(...GL.hexToRgb(accent));
    const custom = { accent, bg: acc.hslToHex(h, 0.35, 0.06), panel: acc.hslToHex(h, 0.3, 0.12), text: '#eef2ff' };
    const s = ctx.getSettings(); ctx.applySettings({ ...s, custom });
    return custom;
  });

  // Plugin gallery: install a sample JSON extension into the extensions folder.
  ipc.handle('plugins:list', () => {
    const dir = ctx.extensionsDir();
    return ST.PLUGIN_SAMPLES.map((p) => ({ file: p.file, name: p.name, desc: p.desc, category: p.category || 'Utilities', commands: p.doc.commands.length, installed: fs.existsSync(path.join(dir, p.file)) }));
  });
  ipc.handle('plugins:install', (_e, file) => {
    const p = ST.PLUGIN_SAMPLES.find((x) => x.file === file); if (!p) throw new Error('Unknown plugin');
    fs.mkdirSync(ctx.extensionsDir(), { recursive: true });
    fs.writeFileSync(path.join(ctx.extensionsDir(), p.file), JSON.stringify(p.doc, null, 2));
    loadExtensions(); return true;
  });
  ipc.handle('plugins:remove', (_e, file) => {
    const p = ST.PLUGIN_SAMPLES.find((x) => x.file === file); if (!p) throw new Error('Unknown plugin');
    try { fs.unlinkSync(path.join(ctx.extensionsDir(), p.file)); } catch (_) { /* already gone */ }
    loadExtensions(); return true;
  });
  ipc.handle('cheat:get', () => LF.cheatSheet({ launcherKey: ctx.paletteKey && ctx.paletteKey(), captureKey, snap: require('../src/snap-native').effectiveHotkeys(ctx.getSettings().hotkeys) }));
  ipc.handle('glass:styles', () => GL.styleList());

  // ---------- Batch 7 ----------
  const B7 = require('../src/batch7');
  const snapMod = require('../src/snap');

  // Window rules: every 3 s (only while rules exist), newly opened windows of a listed app are
  // snapped to their zone and/or kept on top. Windows already open when rules start are left alone.
  let rulesTimer = null; let seenHwnds = new Set(); let rulesFirst = true;
  async function applyRules() {
    const rules = ctx.getSettings().windowRules;
    if (!rules.length || !isWin) return;
    const wins = sys.parseRects(await ps(sys.rectsScript()).catch(() => ''));
    const actions = rulesFirst ? [] : B7.ruleActions(wins, seenHwnds, rules);
    rulesFirst = false; seenHwnds = new Set(wins.map((w) => w.hwnd));
    for (const { hwnd, rule } of actions) {
      const w = wins.find((x) => x.hwnd === hwnd);
      try {
        if (rule.zone && w) {
          const centre = screen.screenToDipPoint({ x: w.x + w.width / 2, y: w.y + w.height / 2 });
          const d = screen.getDisplayNearestPoint({ x: Math.round(centre.x), y: Math.round(centre.y) });
          const px = screen.dipToScreenRect(null, snapMod.zoneRect(rule.zone, d.workArea));
          if (!SMOKE) await ps(sys.moveScript([{ hwnd, x: Math.round(px.x), y: Math.round(px.y), width: Math.round(px.width), height: Math.round(px.height) }]));
        }
        if (rule.onTop && !SMOKE) await ps(sys.topmostScript(hwnd, true));
      } catch (_) { /* window closed meanwhile */ }
    }
  }
  function syncRules() {
    const any = ctx.getSettings().windowRules.length > 0;
    if (any && !rulesTimer) { rulesFirst = true; applyRules(); rulesTimer = setInterval(applyRules, 3000); }
    if (!any && rulesTimer) { clearInterval(rulesTimer); rulesTimer = null; }
  }
  ipc.handle('rules:zones', () => snapMod.ZONES);

  // Recently closed windows: worked out from the taskbar window list, no extra polling.
  let lastWindows = null; let closed = [];
  function onWindowsListed(list) {
    if (lastWindows) { const gone = B7.closedSince(lastWindows, list, Date.now()); if (gone.length) closed = B7.pushClosed(closed, gone); }
    lastWindows = list;
  }
  ipc.handle('closed:list', () => closed.map((c) => { const t = B7.reopenTarget(c, ctx.appsList()); return { ...c, reopenId: t ? t.id : null }; }));
  ipc.handle('closed:clear', () => { closed = []; return true; });

  // Per-app volume mixer.
  ipc.handle('mixer:list', async () => (isWin ? sys.parseMixer(await ps(sys.mixerListScript())) : []));
  ipc.handle('mixer:set', async (_e, pid, v) => { const sc = sys.mixerSetScript(Number(pid), Math.round(Number(v))); if (isWin && !SMOKE) await ps(sc); return true; });
  ipc.handle('mixer:mute', async (_e, pid, on) => { const sc = sys.mixerMuteScript(Number(pid), on === true); if (isWin && !SMOKE) await ps(sc); return true; });
  ipc.handle('magnifier', async (_e, on) => { const sc = sys.magnifierScript(on === true); if (isWin && !SMOKE) await ps(sc); return true; });

  // Screen ruler: a see-through overlay on the display under the cursor. Esc closes it.
  let ruler = null;
  function showRuler() {
    const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    if (ruler && !ruler.isDestroyed()) ruler.destroy();
    ruler = ipc.own(new BrowserWindow({ ...d.bounds, frame: false, transparent: true, skipTaskbar: true, alwaysOnTop: true, resizable: false, movable: false, show: false, webPreferences: webPrefs }));
    ruler.setAlwaysOnTop(true, 'screen-saver');
    ruler.loadFile(path.join(__dirname, '..', 'src', 'ruler.html'));
    ruler.once('ready-to-show', () => { ruler.show(); ruler.focus(); });
    return { scale: d.scaleFactor };
  }
  ipc.handle('ruler:open', () => { try { ctx.hideMenu(); } catch (_) { /* no menu */ } return showRuler(); });
  ipc.handle('ruler:close', () => { if (ruler && !ruler.isDestroyed()) ruler.destroy(); ruler = null; return true; });
  ipc.handle('ruler:scale', (e) => { const w = BrowserWindow.fromWebContents(e.sender); const b = w ? w.getBounds() : { x: 0, y: 0 }; return screen.getDisplayNearestPoint({ x: b.x + 1, y: b.y + 1 }).scaleFactor; });

  // App switcher with live thumbnails.
  const WL = require('../src/windows-list');
  let switcher = null; let switcherKey = null; let focusHistory = [];
  function showSwitcher() {
    if (!switcher || switcher.isDestroyed()) {
      switcher = ipc.own(new BrowserWindow({ width: 900, height: 420, frame: false, transparent: true, show: false, skipTaskbar: true, alwaysOnTop: true, resizable: false, webPreferences: webPrefs }));
      switcher.loadFile(path.join(__dirname, '..', 'src', 'switcher.html'));
      switcher.on('blur', () => { if (!SMOKE && switcher && !switcher.isDestroyed()) switcher.hide(); });
      syncGlass();
    }
    const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    switcher.setBounds({ x: d.x + Math.round((d.width - 900) / 2), y: d.y + Math.round((d.height - 420) / 2), width: 900, height: 420 });
    const go = () => { switcher.show(); switcher.focus(); switcher.webContents.send('switcher-shown'); };
    if (switcher.webContents.isLoading()) switcher.webContents.once('did-finish-load', go); else go();
  }
  function registerSwitcherKey() {
    switcherKey = null;
    for (const k of ['Control+Alt+W', 'Alt+Shift+W']) if (ipc.registerKey(k, showSwitcher)) { switcherKey = k; break; }
    return switcherKey;
  }
  ipc.handle('switcher:data', async () => {
    const wins = isWin ? WL.parseWindows(await ps(WL.LIST_SCRIPT)) : [];
    let sources = [];
    try { sources = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 280, height: 170 }, fetchWindowIcons: false }); } catch (_) { /* no capture */ }
    return B7.switcherOrder(wins, focusHistory).slice(0, 24).map((w) => {
      const m = svc.matchPreview(sources, w.title);
      return { ...w, thumb: m && !m.thumbnail.isEmpty() ? m.thumbnail.toDataURL() : null };
    });
  });
  ipc.handle('switcher:focus', async (_e, pid) => {
    pid = Number(pid);
    if (switcher && !switcher.isDestroyed()) switcher.hide();
    focusHistory = B7.pushFocus(focusHistory, pid);
    if (isWin && !SMOKE) await ps(WL.focusScript(pid));
    return true;
  });
  ipc.handle('switcher:hide', () => { if (switcher && !switcher.isDestroyed()) switcher.hide(); return true; });
  ipc.handle('switcher:open', () => { showSwitcher(); return true; });

  // Theme gallery and packs.
  const TH = require('../src/theme');
  ipc.handle('themes:gallery', () => ({ builtIn: B7.GALLERY, mine: ctx.getSettings().customThemes }));
  ipc.handle('themes:apply', (_e, name) => {
    const s = ctx.getSettings(); const t = [...s.customThemes, ...B7.GALLERY].find((x) => x.name === name);
    if (!t) throw new Error('Unknown theme');
    ctx.applySettings({ ...s, custom: { ...t.colors } }); return true;
  });
  ipc.handle('themes:import-pack', async () => {
    const r = await ctx.withDialog(() => dialog.showOpenDialog({ title: 'Import themes', properties: ['openFile'], filters: [{ name: 'Aurora themes', extensions: ['json'] }] }));
    if (r.canceled || !r.filePaths.length) return null;
    if (fs.statSync(r.filePaths[0]).size > 64 * 1024) throw new Error('Theme pack is too large');
    const themes = B7.parseThemePack(fs.readFileSync(r.filePaths[0], 'utf8'));
    const s = ctx.getSettings(); const names = new Set(themes.map((t) => t.name));
    ctx.applySettings({ ...s, customThemes: [...themes, ...s.customThemes.filter((t) => !names.has(t.name))] });
    return themes.length;
  });
  ipc.handle('themes:export-pack', async () => {
    const s = ctx.getSettings(); const mine = { name: 'My current theme', colors: TH.resolveTheme(s.theme, s.custom) };
    const r = await ctx.withDialog(() => dialog.showSaveDialog({ title: 'Export themes', defaultPath: 'aurora-themes.json', filters: [{ name: 'Aurora themes', extensions: ['json'] }] }));
    if (r.canceled || !r.filePath) return false;
    fs.writeFileSync(r.filePath, B7.exportThemePack([mine, ...s.customThemes].slice(0, 30))); return true;
  });
  ipc.handle('themes:delete', (_e, name) => { const s = ctx.getSettings(); ctx.applySettings({ ...s, customThemes: s.customThemes.filter((t) => t.name !== name) }); return true; });

  // Bookmarks open only from the saved list (https only).
  ipc.handle('bookmarks:open', async (_e, name) => {
    const b = ctx.getSettings().bookmarks.find((x) => x.name === name); if (!b) throw new Error('Unknown bookmark');
    if (!SMOKE) await shell.openExternal(b.url);
    if (palette && !palette.isDestroyed() && !SMOKE) palette.hide();
    return true;
  });

  // ---------- Batch 8 ----------
  const B8 = require('../src/batch8');
  const F8 = require('../src/files');
  const { app, webContents } = require('electron');
  const psEnv = (script, env) => new Promise((resolve, reject) => require('child_process').execFile('powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', script], { timeout: 15000, windowsHide: true, env: { ...process.env, ...env } }, (e, out) => (e ? reject(e) : resolve(out))));

  // Notification history (the shell's own notifications: reminders, timers, pomodoro).
  ipc.handle('notif:list', () => notifHistory);
  ipc.handle('notif:read-all', () => { notifHistory = B8.markAllRead(notifHistory); return true; });
  ipc.handle('notif:clear', () => { notifHistory = []; return true; });

  // Quick settings: brightness where supported, and fixed Windows pages for the rest.
  ipc.handle('quick:brightness', async () => (isWin ? sys.parseBrightness(await ps(sys.brightnessGetScript()).catch(() => '')) : null));
  ipc.handle('quick:set-brightness', async (_e, v) => { const sc = sys.brightnessSetScript(Math.round(Number(v))); if (isWin && !SMOKE) await ps(sc); return true; });
  const QUICK_PAGES = { wifi: 'ms-settings:network-wifi', bluetooth: 'ms-settings:bluetooth', nightlight: 'ms-settings:nightlight', airplane: 'ms-settings:network-airplanemode', hotspot: 'ms-settings:network-mobilehotspot', display: 'ms-settings:display' };
  ipc.handle('quick:open', async (_e, id) => {
    const uri = Object.prototype.hasOwnProperty.call(QUICK_PAGES, id) ? QUICK_PAGES[id] : null; if (!uri) throw new Error('Unknown page');
    if (!SMOKE) await shell.openExternal(uri); return true;
  });

  // File shelf: drop files in, drag them out later. Paths stay in memory only.
  let shelf = []; let shelfWin = null;
  function showShelf() {
    if (!shelfWin || shelfWin.isDestroyed()) {
      const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
      shelfWin = ipc.own(new BrowserWindow({ x: d.x + d.width - 300, y: d.y + Math.round(d.height * 0.2), width: 280, height: 380, frame: false, transparent: true, skipTaskbar: true, alwaysOnTop: true, resizable: true, show: false, webPreferences: webPrefs }));
      shelfWin.loadFile(path.join(__dirname, '..', 'src', 'shelf.html'));
      shelfWin.once('ready-to-show', () => shelfWin.show());
      syncGlass();
    } else shelfWin.show();
    return true;
  }
  const sendShelf = () => ipc.send('shelf-changed', shelf.map((p) => ({ path: p, name: B8.baseName(p) })));
  ipc.handle('shelf:open', () => showShelf());
  ipc.handle('shelf:close', () => { if (shelfWin && !shelfWin.isDestroyed()) shelfWin.hide(); return true; });
  ipc.handle('shelf:list', () => shelf.map((p) => ({ path: p, name: B8.baseName(p) })));
  ipc.handle('shelf:add', (_e, paths) => { shelf = B8.shelfAdd(shelf, (Array.isArray(paths) ? paths : []).map(F8.checkPath).filter((p) => p && fs.existsSync(p))); sendShelf(); return shelf.length; });
  ipc.handle('shelf:remove', (_e, p) => { shelf = B8.shelfRemove(shelf, p); sendShelf(); return true; });
  ipc.handle('shelf:clear', () => { shelf = []; sendShelf(); return true; });
  ipc.on('shelf:drag', (e, p) => {                            // drag a shelf item out to Explorer or another app
    if (!shelf.includes(p) || !fs.existsSync(p)) return;
    const icon = nativeImage.createFromPath(path.join(__dirname, '..', 'assets', 'tray.ico')).resize({ width: 32 });
    e.sender.startDrag({ file: p, icon });
  });

  // Wallpaper per monitor. The chosen image path goes to PowerShell through an environment variable.
  ipc.handle('wall:list', async () => (isWin ? sys.parseWallpapers(await ps(sys.wallpaperListScript()).catch(() => '')) : []));
  ipc.handle('wall:set', async (_e, index) => {
    const sc = sys.wallpaperSetScript(Number(index));
    const r = await ctx.withDialog(() => dialog.showOpenDialog({ title: `Wallpaper for display ${Number(index) + 1}`, properties: ['openFile'], filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'bmp', 'webp'] }] }));
    if (r.canceled || !r.filePaths.length) return null;
    const p = F8.checkPath(r.filePaths[0]); if (!p) throw new Error('Pick a picture on this PC');
    if (isWin && !SMOKE) await psEnv(sc, { AURORA_WP: p });
    return p;
  });

  // Desktop organizer: sort loose desktop files into Desktop\Organized\<type>, with undo.
  const desktopDir = () => app.getPath('desktop');
  const listDesktop = () => fs.readdirSync(desktopDir(), { withFileTypes: true }).map((e) => ({ name: e.name, dir: e.isDirectory() }));
  ipc.handle('org:plan', () => { const plan = B8.planOrganize(listDesktop(), desktopDir()); const counts = {}; for (const m of plan) counts[m.category] = (counts[m.category] || 0) + 1; return { total: plan.length, counts, canUndo: ctx.getSettings().organizerLog.length > 0 }; });
  ipc.handle('org:run', async () => {
    const plan = B8.planOrganize(listDesktop(), desktopDir());
    if (!plan.length) return { moved: 0 };
    const ok = await ctx.confirm({ title: 'Tidy the desktop', message: `Move ${plan.length} files into folders by type?`, detail: `They go to ${desktopDir()}\Organized. You can undo this.`, button: 'Tidy up' });
    if (!ok || SMOKE) return null;
    const done = [];
    for (const m of plan) {
      try {
        if (fs.existsSync(m.to)) continue;                  // never overwrite
        fs.mkdirSync(path.dirname(m.to), { recursive: true }); fs.renameSync(m.from, m.to); done.push({ from: m.from, to: m.to });
      } catch (_) { /* in use */ }
    }
    const s = ctx.getSettings(); ctx.applySettings({ ...s, organizerLog: done });
    return { moved: done.length };
  });
  ipc.handle('org:undo', async () => {
    const log = ctx.getSettings().organizerLog; if (!log.length) return { restored: 0 };
    let restored = 0;
    for (const m of B8.undoPlan(log)) { try { if (!fs.existsSync(m.to) && fs.existsSync(m.from)) { fs.renameSync(m.from, m.to); restored++; } } catch (_) { /* moved or in use */ } }
    const s = ctx.getSettings(); ctx.applySettings({ ...s, organizerLog: [] });
    return { restored };
  });

  // Desktop groups: frameless windows on the desktop that show a folder's contents.
  const groupWins = new Map();
  function syncGroups() {
    const groups = ctx.getSettings().startup.modules.groups ? ctx.getSettings().groups : []; const ids = new Set(groups.map((g) => g.id));
    for (const [id, w] of groupWins) if (!ids.has(id) || w.isDestroyed()) { if (!w.isDestroyed()) w.destroy(); groupWins.delete(id); }
    if (!palette) return;                                   // shell stopped
    for (const g of groups) {
      if (groupWins.has(g.id)) continue;
      const w = ipc.own(new BrowserWindow({ x: g.x, y: g.y, width: g.width, height: g.height, frame: false, transparent: true, skipTaskbar: true, resizable: true, show: false, webPreferences: webPrefs }));
      w.loadFile(path.join(__dirname, '..', 'src', 'group.html'), { query: { id: g.id } });
      w.once('ready-to-show', () => w.showInactive());
      let t = null; const save = () => { clearTimeout(t); t = setTimeout(() => { if (w.isDestroyed()) return; const b = w.getBounds(); const s = ctx.getSettings(); ctx.applySettings({ ...s, groups: s.groups.map((x) => (x.id === g.id ? { ...x, ...b } : x)) }); }, 600); };
      w.on('moved', save); w.on('resized', save);
      groupWins.set(g.id, w);
    }
  }
  const groupById = (id) => ctx.getSettings().groups.find((g) => g.id === id);
  ipc.handle('group:info', (_e, id) => { const g = groupById(id); if (!g) throw new Error('Unknown group'); return { name: g.name, path: g.path, items: fs.existsSync(g.path) ? F8.listDir(g.path, fs).slice(0, 300) : [] }; });
  ipc.handle('group:open', async (_e, id, name) => {
    const g = groupById(id); if (!g || !F8.isSafeName(name)) throw new Error('Unknown item');
    const p = path.join(g.path, name); if (!F8.isInside(p, g.path)) throw new Error('Unknown item');
    if (!SMOKE) { const err = await shell.openPath(p); if (err) throw new Error(err); } return true;
  });
  ipc.handle('group:add', async () => {
    const r = await ctx.withDialog(() => dialog.showOpenDialog({ title: 'Show a folder on the desktop', properties: ['openDirectory'] }));
    if (r.canceled || !r.filePaths.length) return null;
    const p = F8.checkPath(r.filePaths[0]); if (!p) throw new Error('Pick a folder on this PC');
    const s = ctx.getSettings(); const d = screen.getPrimaryDisplay().workArea;
    const g = { id: 'g' + Date.now().toString(36), name: B8.baseName(p), path: p, x: d.x + 40 + 30 * s.groups.length, y: d.y + 40 + 30 * s.groups.length, width: 320, height: 260 };
    ctx.applySettings({ ...s, groups: [...s.groups, g] }); return g.id;
  });
  ipc.handle('group:remove', (_e, id) => { const s = ctx.getSettings(); ctx.applySettings({ ...s, groups: s.groups.filter((g) => g.id !== id) }); return true; });

  // ---------- Batch 9 ----------
  const B9 = require('../src/batch9');
  const crypto = require('crypto');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const hidePalette = () => { if (palette && !palette.isDestroyed() && !SMOKE) palette.hide(); };

  // Window commands from the launcher: the launcher hides first so the window you were using is in front again.
  ipc.handle('win:command', async (_e, id) => {
    const cmd = String(id).replace(/^win:/, '');
    hidePalette(); await wait(250);
    if (SMOKE || !isWin) return true;
    if (cmd === 'minimize-all') { await ps(sys.desktopScript('showdesk')); return true; }
    if (cmd === 'next-display') {
      const all = screen.getAllDisplays(); const cur = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
      const next = all[(all.findIndex((d) => d.id === cur.id) + 1) % all.length];
      const px = screen.dipToScreenRect(null, next.workArea);
      await ps(require('../src/snap-native').snapScript({ x: Math.round(px.x), y: Math.round(px.y), width: Math.round(px.width), height: Math.round(px.height) }));
      return true;
    }
    if (!require('../src/snap').isZone(cmd)) throw new Error('Unknown window command');
    ctx.snapForeground(cmd); return true;
  });

  // System commands.
  const FOLDERS = { downloads: 'downloads', documents: 'documents', desktop: 'desktop', pictures: 'pictures' };
  ipc.handle('sys:command', async (_e, id) => {
    const cmd = String(id).replace(/^sys:/, '');
    if (cmd === 'recycle') {
      const ok = await ctx.confirm({ title: 'Empty Recycle Bin', message: 'Empty the Recycle Bin?', detail: 'Everything in it is deleted for good. This cannot be undone.', button: 'Empty' });
      if (!ok || SMOKE) return false;
      await ps('Clear-RecycleBin -Force -ErrorAction SilentlyContinue'); return true;
    }
    if (Object.prototype.hasOwnProperty.call(FOLDERS, cmd)) { if (!SMOKE) await shell.openPath(app.getPath(FOLDERS[cmd])); return true; }
    const WINDIR = process.env.WINDIR || 'C:\\Windows';
    const exe = { taskmgr: path.join(WINDIR, 'System32', 'Taskmgr.exe'), explorer: path.join(WINDIR, 'explorer.exe') }[cmd];
    if (exe) { if (!SMOKE) require('child_process').spawn(exe, [], { detached: true, stdio: 'ignore' }).unref(); return true; }
    if (cmd === 'settings') { if (!SMOKE) await shell.openExternal('ms-settings:'); return true; }
    throw new Error('Unknown system command');
  });

  // Find files under your user folder (names only, bounded).
  ipc.handle('find:files', (_e, q) => {
    const query = String(q || '').trim(); if (query.length < 2 || query.length > 100) return [];
    const home = F8.checkPath(process.env.USERPROFILE || ''); if (!home) return [];
    return F8.searchTree(home, query, fs, { maxDepth: 4, max: 30, maxDirs: 4000 });
  });
  ipc.handle('find:open', async (_e, p) => {
    const n = F8.checkPath(p); const home = F8.checkPath(process.env.USERPROFILE || '');
    if (!n || !home || !F8.isInside(n, home)) throw new Error('Not in your user folder');
    hidePalette(); if (!SMOKE) { const err = await shell.openPath(n); if (err) throw new Error(err); } return true;
  });

  // Quick links (https, with an optional {query}).
  ipc.handle('links:open', async (_e, name, q) => {
    const l = ctx.getSettings().quickLinks.find((x) => x.name === name); if (!l) throw new Error('Unknown quick link');
    const url = B9.fillQuery(l.url, typeof q === 'string' ? q.slice(0, 300) : '');
    if (!/^https:\/\//.test(url)) throw new Error('Only https links');
    hidePalette(); if (!SMOKE) await shell.openExternal(url); return true;
  });

  // Script commands: your own .ps1 / .cmd / .bat files in the scripts folder. Each file asks once before its
  // first run, and again whenever it changes. Output mode returns what the script printed.
  const scriptsDir = () => path.join(ctx.dataDir(), 'scripts');
  function listScripts() {
    let names = []; try { names = fs.readdirSync(scriptsDir()).filter(B9.safeScriptName).slice(0, 100); } catch (_) { /* none yet */ }
    return names.map((n) => { let head = ''; try { head = fs.readFileSync(path.join(scriptsDir(), n), 'utf8').slice(0, 4000); } catch (_) { /* unreadable */ } return { name: n, ...B9.parseScriptHeader(head, n) }; });
  }
  ipc.handle('scripts:list', () => listScripts());
  ipc.handle('scripts:folder', () => { fs.mkdirSync(scriptsDir(), { recursive: true }); return shell.openPath(scriptsDir()); });
  ipc.handle('ext:docs', () => shell.openPath(path.join(__dirname, '..', 'docs', 'EXTENSIONS.md')));
  async function runScript(name) {
    if (!B9.safeScriptName(name)) throw new Error('Unknown script');
    const file = path.join(scriptsDir(), name);
    if (!fs.existsSync(file)) throw new Error('Script not found');
    const body = fs.readFileSync(file); const hash = crypto.createHash('sha256').update(body).digest('hex');
    const meta = B9.parseScriptHeader(body.toString('utf8').slice(0, 4000), name);
    const s = ctx.getSettings();
    if (s.trustedScripts[name] !== hash) {
      const ok = await ctx.confirm({ title: 'Run script', message: `Run "${meta.title}"?`, detail: `${file}\n\nThis runs your own script with your permissions. Aurora asks again if the file changes.`, button: 'Run' });
      if (!ok) return null;
      ctx.applySettings({ ...ctx.getSettings(), trustedScripts: { ...ctx.getSettings().trustedScripts, [name]: hash } });
    }
    hidePalette();
    if (SMOKE) return { ok: true, output: '' };
    const [exe, args] = /\.ps1$/i.test(name)
      ? ['powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'RemoteSigned', '-File', file]]
      : [path.join(process.env.WINDIR || 'C:\\Windows', 'System32', 'cmd.exe'), ['/d', '/c', file]];
    const out = await new Promise((resolve) => require('child_process').execFile(exe, args, { timeout: 60000, windowsHide: true, cwd: scriptsDir() }, (e, so, se) => resolve({ ok: !e, output: String(so || '') + (e ? String(se || e.message) : '') })));
    out.output = out.output.slice(0, 4000);
    if (meta.mode === 'silent' && Notification.isSupported()) new Notification({ title: meta.title, body: out.ok ? 'Done' : 'Failed: ' + out.output.slice(0, 150) }).show();
    return { ...out, mode: meta.mode, title: meta.title };
  }
  ipc.handle('scripts:run', (_e, name) => runScript(String(name)));

  // Per-command global hotkeys and aliases share one way to run a target: app:, cmd:, script:, link:.
  async function runTarget(target) {
    const [kind, ...restParts] = String(target).split(':'); const rest = restParts.join(':');
    if (kind === 'app') return ctx.launch(rest);
    if (kind === 'script') return runScript(rest);
    if (kind === 'link') { const l = ctx.getSettings().quickLinks.find((x) => x.keyword === rest || x.name === rest); if (!l) throw new Error('Unknown quick link'); if (!SMOKE) await shell.openExternal(B9.fillQuery(l.url, '')); return true; }
    if (kind === 'cmd') { if (palette && !palette.isDestroyed()) palette.webContents.send('run-command', rest); return true; }
    throw new Error('Unknown target');
  }
  ipc.handle('target:run', (_e, t) => runTarget(String(t)));
  function registerCommandHotkeys() {
    const registered = []; const failed = [];
    for (const [acc, target] of Object.entries(ctx.getSettings().commandHotkeys)) (ipc.registerKey(acc, () => runTarget(target).catch(() => {})) ? registered : failed).push(acc);
    return { registered, failed };
  }

  // Search history.
  ipc.handle('search:remember', (_e, q) => { const s = ctx.getSettings(); const next = B9.pushSearch(s.searchHistory, q); if (JSON.stringify(next) !== JSON.stringify(s.searchHistory)) ctx.applySettings({ ...s, searchHistory: next }); return true; });

  // Dock windows on a screen edge (one on the main display, or one per display).
  const docks = new Map();
  function syncDocks() {
    const s = ctx.getSettings(); const want = s.layout.dockWindow && s.startup.modules.dock && palette;
    const displays = want ? (s.layout.docks === 'all' ? screen.getAllDisplays() : [screen.getPrimaryDisplay()]) : [];
    const ids = new Set(displays.map((d) => d.id));
    for (const [id, w] of docks) if (!ids.has(id) || w.isDestroyed()) { if (!w.isDestroyed()) w.destroy(); docks.delete(id); }
    for (const d of displays) {
      const b = B9.dockBounds(d.workArea, s.layout.dockPosition, Math.max(1, s.pins.length), s.layout.iconSize);
      let w = docks.get(d.id);
      if (!w) {
        w = ipc.own(new BrowserWindow({ ...b, frame: false, transparent: true, skipTaskbar: true, alwaysOnTop: true, resizable: false, show: false, webPreferences: webPrefs }));
        w.loadFile(path.join(__dirname, '..', 'src', 'dock.html'));
        w.once('ready-to-show', () => w.showInactive());
        docks.set(d.id, w);
      } else w.setBounds(b);
    }
    if (displays.length) syncGlass();
  }
  screen.on('display-added', () => syncDocks()); screen.on('display-removed', () => syncDocks());

  // Start with Windows (per user). Inside Aurora Settings, its own start-up option is used instead.
  function syncLoginItem() {
    if (SMOKE || ctx.embedded() || process.platform !== 'win32') return;
    const want = ctx.getSettings().startup.withWindows;
    const item = B9.loginItem({ packaged: app.isPackaged, execPath: process.execPath, appPath: app.getAppPath(), portableExe: process.env.PORTABLE_EXECUTABLE_FILE });
    try {
      const cur = app.getLoginItemSettings({ path: item.path, args: item.args });
      if (cur.openAtLogin !== want) app.setLoginItemSettings({ openAtLogin: want, path: item.path, args: item.args, name: 'Aurora Shell' });
    } catch (_) { /* not available */ }
  }
  ipc.handle('startup:status', () => {
    if (ctx.embedded()) return { embedded: true };
    try { const item = B9.loginItem({ packaged: app.isPackaged, execPath: process.execPath, appPath: app.getAppPath(), portableExe: process.env.PORTABLE_EXECUTABLE_FILE }); return { embedded: false, openAtLogin: app.getLoginItemSettings({ path: item.path, args: item.args }).openAtLogin, path: item.path }; }
    catch (_) { return { embedded: false, openAtLogin: false }; }
  });

  // Restart a crashed shell window (at most 3 times in 5 minutes).
  let crashTimes = [];
  app.on('render-process-gone', (_e, wc, details) => {
    if (!ctx.getSettings().startup.restartOnCrash || details.reason === 'clean-exit') return;
    const w = BrowserWindow.fromWebContents(wc); if (!w || !ipc.ownedWindows().includes(w)) return;
    const r = B9.allowRestart(crashTimes, Date.now()); crashTimes = r.history;
    if (r.ok) setTimeout(() => { if (!w.isDestroyed()) w.reload(); }, 500);
  });
  ipc.handle('store:list', () => ST.PLUGIN_SAMPLES.map((p) => ({ file: p.file, name: p.name, desc: p.desc, category: p.category || 'Utilities' })));

  // ---------- Pro-style extras ----------
  const PRO = require('../src/pro');
  const { safeStorage } = require('electron');
  // The API key is kept apart from settings, encrypted with Windows' per-user protection (DPAPI).
  const keyFile = () => path.join(ctx.dataDir(), 'ai-key.bin');
  function readKey() {
    try { const b = fs.readFileSync(keyFile()); return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(b) : ''; } catch (_) { return ''; }
  }
  ipc.handle('ai:status', () => ({ ...ctx.getSettings().ai, hasKey: !!readKey(), canEncrypt: safeStorage.isEncryptionAvailable() }));
  ipc.handle('ai:set-key', (_e, key) => {
    const k = typeof key === 'string' ? key.trim() : '';
    if (!k) { try { fs.unlinkSync(keyFile()); } catch (_) { /* none */ } return false; }
    if (k.length > 400 || /\s/.test(k)) throw new Error('That does not look like an API key');
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows cannot encrypt the key on this account, so it was not saved');
    fs.mkdirSync(ctx.dataDir(), { recursive: true }); fs.writeFileSync(keyFile(), safeStorage.encryptString(k)); return true;
  });
  ipc.handle('ai:ask', async (_e, prompt, mode) => {
    const cfg = ctx.getSettings().ai;
    if (!cfg.enabled) throw new Error('AI is off. Turn it on in Settings > AI');
    const req = PRO.buildAiRequest(cfg, prompt, String(mode || 'ask'));
    const headers = { 'Content-Type': 'application/json' };
    if (req.needsKey) { const k = readKey(); if (!k) throw new Error('Add your API key in Settings > AI'); headers.Authorization = 'Bearer ' + k; }
    const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 60000);
    try {
      const r = await net.fetch(req.url, { method: 'POST', headers, body: JSON.stringify(req.body), signal: ac.signal });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error((json.error && (json.error.message || json.error)) || 'The AI service said ' + r.status);
      return PRO.parseAiResponse(json, cfg.provider);
    } finally { clearTimeout(t); }
  });

  // Sync through a folder you pick (for example inside OneDrive). Pushes after changes; pulls when you ask.
  let syncTimer = null; let lastPushed = '';
  function pushSync(force) {
    const s = ctx.getSettings(); if (!s.sync.enabled || !s.sync.folder) return false;
    const body = PRO.syncPayload(s);
    const key = body.replace(/"at":\d+,/, '');
    if (!force && key === lastPushed) return false;
    fs.mkdirSync(s.sync.folder, { recursive: true });
    const f = path.join(s.sync.folder, PRO.SYNC_FILE); fs.writeFileSync(f + '.tmp', body); fs.renameSync(f + '.tmp', f);
    lastPushed = key; return true;
  }
  function schedulePush() { clearTimeout(syncTimer); syncTimer = setTimeout(() => { try { pushSync(false); } catch (_) { /* folder offline */ } }, 4000); }
  ipc.handle('sync:choose', async () => {
    const r = await ctx.withDialog(() => dialog.showOpenDialog({ title: 'Pick a sync folder (for example in OneDrive)', properties: ['openDirectory', 'createDirectory'] }));
    if (r.canceled || !r.filePaths.length) return null;
    const p = F8.checkPath(r.filePaths[0]); if (!p) throw new Error('Pick a folder on this PC');
    const s = ctx.getSettings(); ctx.applySettings({ ...s, sync: { ...s.sync, enabled: true, folder: p } }); pushSync(true); return p;
  });
  ipc.handle('sync:push', () => pushSync(true));
  ipc.handle('sync:pull', async () => {
    const s = ctx.getSettings(); if (!s.sync.folder) throw new Error('Pick a sync folder first');
    const f = path.join(s.sync.folder, PRO.SYNC_FILE); if (!fs.existsSync(f)) throw new Error('No sync file in that folder yet');
    if (fs.statSync(f).size > 2 * 1024 * 1024) throw new Error('Sync file is too large');
    const d = PRO.parseSync(fs.readFileSync(f, 'utf8'));
    const ok = await ctx.confirm({ title: 'Sync', message: 'Replace these settings with the synced copy?', detail: `Saved ${new Date(d.at).toLocaleString()} in ${s.sync.folder}`, button: 'Use synced settings' });
    if (!ok) return null;
    ctx.applySettings({ ...ctx.getSettings(), ...d.settings }); return d.at;
  });
  ipc.handle('sync:off', () => { const s = ctx.getSettings(); ctx.applySettings({ ...s, sync: { ...s.sync, enabled: false } }); return true; });

  // Library: snippets, quick links, aliases, command hotkeys and bookmarks in one file.
  ipc.handle('library:export', async () => {
    const r = await ctx.withDialog(() => dialog.showSaveDialog({ title: 'Export command library', defaultPath: 'aurora-library.json', filters: [{ name: 'Aurora library', extensions: ['json'] }] }));
    if (r.canceled || !r.filePath) return false;
    fs.writeFileSync(r.filePath, PRO.exportLibrary(ctx.getSettings())); return true;
  });
  ipc.handle('library:import', async () => {
    const r = await ctx.withDialog(() => dialog.showOpenDialog({ title: 'Import command library', properties: ['openFile'], filters: [{ name: 'Aurora library', extensions: ['json'] }] }));
    if (r.canceled || !r.filePaths.length) return null;
    if (fs.statSync(r.filePaths[0]).size > 512 * 1024) throw new Error('Library file is too large');
    const s = ctx.getSettings(); ctx.applySettings({ ...s, ...PRO.importLibrary(fs.readFileSync(r.filePaths[0], 'utf8'), s) });
    return true;
  });

  // ---------- Batch 10: Windows taskbar looks, Win key, sticky notes, colour picker ----------
  const TN = require('../src/taskbar-native');
  const { spawn } = require('child_process');
  function helper(name, script, onLine) {
    // A long-running PowerShell helper. Restarted at most 3 times if it dies; stopped with "quit" on stdin.
    const h = { proc: null, restarts: 0, status: 'off', want: false };
    const startProc = () => {
      const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script()], { windowsHide: true });
      h.proc = p; h.status = 'starting';
      let buf = '';
      p.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); onLine(TN.parseHelperLine(line), h); } });
      p.stderr.on('data', () => {});
      p.on('exit', () => {
        if (h.proc !== p) return;
        h.proc = null;
        if (h.want && h.restarts < 3) { h.restarts++; setTimeout(() => { if (h.want && !h.proc) startProc(); }, 1500); } else h.status = h.want ? 'failed' : 'off';
      });
      return p;
    };
    h.start = () => { h.want = true; if (!h.proc) startProc(); };
    h.stop = () => { h.want = false; if (h.proc) { try { h.proc.stdin.write('quit\n'); } catch (_) { /* gone */ } const p = h.proc; setTimeout(() => { try { p.kill(); } catch (_) { /* gone */ } }, 3000); h.proc = null; } h.status = 'off'; };
    h.send = (line) => { if (h.proc) { try { h.proc.stdin.write(line + '\n'); } catch (_) { /* restarting */ } } };
    return h;
  }
  // Taskbar looks: the helper re-applies the chosen style a few times a second, because Windows resets it.
  const tbHelper = helper('taskbar', TN.taskbarScript, (line, h) => { if (line === 'READY') h.status = 'on'; });
  function syncTaskbarStyle() {
    const t = ctx.getSettings().taskbarStyle;
    if (!isWin || SMOKE || !t.enabled || !palette) { if (tbHelper.want) tbHelper.stop(); return; }
    const first = !tbHelper.proc; tbHelper.start(); tbHelper.status = 'on';
    const line = TN.taskbarLine(t);
    if (first) setTimeout(() => tbHelper.send(line), 2500); else tbHelper.send(line);
  }
  // Win key: a lone Win press opens Aurora's start menu. Opt-in; Win+X, Win+E and so on keep working.
  const winHelper = helper('winkey', TN.winKeyScript, (line, h) => {
    if (line === 'READY') h.status = 'on';
    else if (line === 'FAIL') { h.status = 'failed'; h.want = false; }
    else if (line === 'OPEN') ctx.toggleMenu();
  });
  function syncWinKey() {
    const on = ctx.getSettings().winKey.replaceStart && !!palette && isWin && !SMOKE;
    if (on && !winHelper.want) winHelper.start();
    if (!on && winHelper.want) winHelper.stop();
  }
  ipc.handle('native:status', () => ({ taskbar: tbHelper.status, winKey: winHelper.status }));
  app.on('will-quit', () => { tbHelper.stop(); winHelper.stop(); });

  // Sticky notes: small always-on-top note windows that keep their text, colour and place.
  const stickyWins = new Map();
  function syncStickies() {
    const list = palette ? ctx.getSettings().stickies : []; const ids = new Set(list.map((n) => n.id));
    for (const [id, w] of stickyWins) if (!ids.has(id) || w.isDestroyed()) { if (!w.isDestroyed()) w.destroy(); stickyWins.delete(id); }
    for (const n of list) {
      if (stickyWins.has(n.id)) continue;
      const w = ipc.own(new BrowserWindow({ x: n.x, y: n.y, width: n.width, height: n.height, frame: false, transparent: true, skipTaskbar: true, alwaysOnTop: true, resizable: true, show: false, webPreferences: webPrefs }));
      w.loadFile(path.join(__dirname, '..', 'src', 'sticky.html'), { query: { id: n.id } });
      w.once('ready-to-show', () => w.showInactive());
      let t = null; const save = () => { clearTimeout(t); t = setTimeout(() => { if (w.isDestroyed()) return; const b = w.getBounds(); const s = ctx.getSettings(); ctx.applySettings({ ...s, stickies: s.stickies.map((x) => (x.id === n.id ? { ...x, ...b } : x)) }); }, 600); };
      w.on('moved', save); w.on('resized', save);
      stickyWins.set(n.id, w);
    }
  }
  async function newSticky() {
    const s = ctx.getSettings(); if (s.stickies.length >= 10) throw new Error('Up to 10 sticky notes');
    const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    const n = { id: 's' + Date.now().toString(36), text: '', color: 'yellow', x: d.x + d.width - 300 - 30 * s.stickies.length, y: d.y + 60 + 30 * s.stickies.length, width: 260, height: 220 };
    ctx.applySettings({ ...s, stickies: [...s.stickies, n] }); return n.id;
  }
  ipc.handle('sticky:new', () => newSticky());
  ipc.handle('sticky:get', (_e, id) => ctx.getSettings().stickies.find((n) => n.id === id) || null);
  ipc.handle('sticky:set', (_e, id, patch) => {
    const s = ctx.getSettings(); const p = patch && typeof patch === 'object' ? patch : {};
    ctx.applySettings({ ...s, stickies: s.stickies.map((n) => (n.id === id ? { ...n, ...(typeof p.text === 'string' ? { text: p.text } : {}), ...(typeof p.color === 'string' ? { color: p.color } : {}) } : n)) }); return true;
  });
  ipc.handle('sticky:delete', (_e, id) => { const s = ctx.getSettings(); ctx.applySettings({ ...s, stickies: s.stickies.filter((n) => n.id !== id) }); return true; });

  // Colour picker: the ruler overlay gets a still image of its display to read pixel colours from.
  ipc.handle('ruler:screen', async (e) => {
    const w = BrowserWindow.fromWebContents(e.sender); if (!w) return null;
    const d = screen.getDisplayNearestPoint({ x: w.getBounds().x + 1, y: w.getBounds().y + 1 });
    const size = { width: Math.round(d.bounds.width * d.scaleFactor), height: Math.round(d.bounds.height * d.scaleFactor) };
    w.setOpacity(0); await wait(120);
    try {
      const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
      const src = sources.find((x) => String(x.display_id) === String(d.id)) || sources[0];
      return src ? src.thumbnail.toDataURL() : null;
    } finally { w.setOpacity(1); }
  });

  // ---------- Batch 11: effects on other windows, Windows looks, schedules, volume rules ----------
  const WF = require('../src/winfx');
  const { execFile: ef, execFileSync: efs } = require('child_process');
  const REG = path.join(process.env.WINDIR || 'C:\\Windows', 'System32', 'reg.exe');
  const reg = (args) => new Promise((resolve) => ef(REG, args, { windowsHide: true }, (e, out) => resolve(e ? null : String(out))));
  const saveRestore = (patch) => { const s = ctx.getSettings(); ctx.applySettings({ ...s, restore: { ...s.restore, ...patch(s.restore) } }); };

  // Window effects helper: per-app rules and the accent border; it restores every window it touched when it stops.
  const fxHelper = helper('winfx', WF.fxScript, (line, h) => { if (line === 'READY') h.status = 'on'; });
  function syncWindowFx() {
    const s = ctx.getSettings(); const f = s.windowFx;
    const want = isWin && !SMOKE && !!palette && f.enabled && (f.rules.length > 0 || f.accentBorder);
    if (!want) { if (fxHelper.want) fxHelper.stop(); return; }
    const accent = f.accentColor || require('../src/theme').resolveTheme(s.theme, s.custom).accent;
    const lines = WF.fxLines({ ...f, accentColor: /^#[0-9a-f]{6}$/i.test(accent) ? accent : '' });
    const first = !fxHelper.proc; fxHelper.start();
    const sendAll = () => lines.forEach((l) => fxHelper.send(l));
    if (first) setTimeout(sendAll, 2500); else sendAll();
  }

  // System parameters: save the original once, then set; going back to "default" restores it.
  async function syncSpi() {
    if (!isWin || SMOKE) return;
    const s = ctx.getSettings(); const f = s.windowFx;
    const desired = { focusFollowsMouse: f.focusFollowsMouse ? 1 : null, animations: f.animations === 'off' ? 0 : f.animations === 'on' ? 1 : null };
    for (const [name, want] of Object.entries(desired)) {
      const saved = ctx.getSettings().restore.spi[name];
      if (want === null) { if (saved !== undefined) { await ps(WF.spiScript(name, saved)).catch(() => {}); saveRestore((r) => { const spi = { ...r.spi }; delete spi[name]; return { spi }; }); } continue; }
      const cur = WF.parseSpi(await ps(WF.spiScript(name)).catch(() => ''));
      if (cur === null || cur === want) continue;
      if (saved === undefined) saveRestore((r) => ({ spi: { ...r.spi, [name]: cur } }));
      await ps(WF.spiScript(name, want)).catch(() => {});
    }
  }

  // Windows look tweaks (HKCU allowlist). The first change saves the original value (or "was not set").
  async function readTweak(id) { return WF.parseRegDword(await reg(WF.regQueryArgs(id)) || '', WF.TWEAKS[id].name); }
  async function setTweak(id, on) {
    if (!WF.isTweak(id)) throw new Error('Unknown tweak');
    const cur = await readTweak(id);
    if (!ctx.getSettings().restore.registry[id]) saveRestore((r) => ({ registry: { ...r.registry, [id]: { existed: cur !== null, value: cur === null ? 0 : cur } } }));
    if (SMOKE) return WF.tweakState(id, cur);
    if (await reg(WF.regSetArgs(id, on ? WF.TWEAKS[id].on : WF.TWEAKS[id].off)) === null) throw new Error('Windows did not accept that change');
    return on;
  }
  ipc.handle('tweaks:list', async () => {
    const out = [];
    for (const [id, t] of Object.entries(WF.TWEAKS)) out.push({ id, label: t.label, on: WF.tweakState(id, isWin ? await readTweak(id) : null), explorer: t.explorer, saved: !!ctx.getSettings().restore.registry[id] });
    return out;
  });
  ipc.handle('tweaks:set', (_e, id, on) => setTweak(String(id), on === true));
  ipc.handle('explorer:restart', async () => {
    const ok = await ctx.confirm({ title: 'Restart Explorer', message: 'Restart Windows Explorer to apply the changes?', detail: 'The taskbar and open Explorer windows close and come back in a few seconds. Your apps keep running.', button: 'Restart Explorer' });
    if (!ok || SMOKE) return false;
    await new Promise((r) => ef(path.join(process.env.WINDIR || 'C:\\Windows', 'System32', 'taskkill.exe'), ['/f', '/im', 'explorer.exe'], { windowsHide: true }, () => r()));
    await wait(1200); spawn(path.join(process.env.WINDIR || 'C:\\Windows', 'explorer.exe'), [], { detached: true, stdio: 'ignore' }).unref();
    return true;
  });

  // Restore Windows defaults: every saved original value goes back, and every live effect turns off.
  async function restoreAll(sync) {
    const s = ctx.getSettings(); const r = s.restore;
    for (const [id, v] of Object.entries(r.registry)) {
      const args = v.existed ? WF.regSetArgs(id, v.value) : WF.regDeleteArgs(id);
      if (SMOKE) continue;
      if (sync) { try { efs(REG, args, { windowsHide: true }); } catch (_) { /* already gone */ } } else await reg(args);
    }
    for (const [name, v] of Object.entries(r.spi)) { if (SMOKE) continue; const sc = WF.spiScript(name, v); if (sync) { try { efs('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', sc], { windowsHide: true }); } catch (_) { /* ignore */ } } else await ps(sc).catch(() => {}); }
    for (const w of r.wallpapers) { if (SMOKE || !w.path) continue; const sc = sys.wallpaperSetScript(w.index); if (sync) { try { efs('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', sc], { windowsHide: true, env: { ...process.env, AURORA_WP: w.path } }); } catch (_) { /* ignore */ } } else await psEnv(sc, { AURORA_WP: w.path }).catch(() => {}); }
    if (!sync) ctx.applySettings({ ...ctx.getSettings(), restore: { registry: {}, spi: {}, wallpapers: [] }, windowFx: { ...s.windowFx, enabled: false, focusFollowsMouse: false, animations: 'default' }, taskbarStyle: { ...s.taskbarStyle, enabled: false }, winKey: { replaceStart: false }, schedule: { ...s.schedule, theme: { ...s.schedule.theme, enabled: false }, wallpaper: { ...s.schedule.wallpaper, enabled: false } } });
    return { registry: Object.keys(r.registry).length, spi: Object.keys(r.spi).length, wallpapers: r.wallpapers.length };
  }
  ipc.handle('looks:restore-all', async () => {
    const ok = await ctx.confirm({ title: 'Restore Windows defaults', message: 'Put back everything Aurora changed in Windows?', detail: 'Explorer and taskbar tweaks, dark/light mode, wallpapers, system settings, window effects, the taskbar look and the Win key go back to how they were before Aurora changed them.', button: 'Restore' });
    if (!ok) return null;
    return restoreAll(false);
  });
  app.on('will-quit', () => { fxHelper.stop(); if (ctx.getSettings().windowsLooks.restoreOnExit && !SMOKE) restoreAll(true); });

  // Tile the windows on the display under the pointer, with gaps. The previous arrangement is saved for Undo.
  ipc.handle('win:tile', async () => {
    if (!isWin) return 0;
    const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()); const area = screen.dipToScreenRect(null, d.workArea);
    const inside = (w) => { const cx = w.x + w.width / 2, cy = w.y + w.height / 2; return cx >= area.x && cy >= area.y && cx < area.x + area.width && cy < area.y + area.height; };
    const wins = sys.parseRects(await ps(sys.rectsScript())).filter(inside).slice(0, 12);
    if (!wins.length) return 0;
    const s = ctx.getSettings();
    ctx.applySettings({ ...s, layouts: { ...s.layouts, 'Before tiling': wins.map(({ app: a, title, x, y, width, height }) => ({ app: a, title, x, y, width, height })) } });
    const gap = Math.round(s.windowFx.gap * d.scaleFactor);
    const rects = WF.tileRects(wins.length, { x: Math.round(area.x), y: Math.round(area.y), width: Math.round(area.width), height: Math.round(area.height) }, gap);
    hidePalette();
    if (!SMOKE) await ps(sys.moveScript(wins.map((w, i) => ({ hwnd: w.hwnd, ...rects[i] }))));
    return wins.length;
  });
  ipc.handle('win:untile', async () => {
    const saved = ctx.getSettings().layouts['Before tiling']; if (!saved) throw new Error('Nothing to undo');
    const moves = X.planRestore(saved, isWin ? sys.parseRects(await ps(sys.rectsScript())) : []);
    if (moves.length && !SMOKE) await ps(sys.moveScript(moves));
    return moves.length;
  });

  // Schedules: dark/light by time of day, wallpaper rotation, accent from wallpaper. Checked every minute.
  let lastWallSig = '';
  async function scheduleTick() {
    if (!isWin || SMOKE || !palette) return;
    const s = ctx.getSettings(); const sc = s.schedule;
    if (sc.theme.enabled) {
      const dark = WF.darkNow(sc.theme.darkAt, sc.theme.lightAt, new Date());
      for (const id of ['appsDark', 'systemDark']) { const cur = WF.tweakState(id, await readTweak(id)); if (cur !== dark) await setTweak(id, dark).catch(() => {}); }
    }
    if (sc.wallpaper.enabled && sc.wallpaper.folder) {
      const due = Date.now() - wallTimes.last >= sc.wallpaper.minutes * 60000;
      if (due) {
        let files = []; try { files = fs.readdirSync(sc.wallpaper.folder); } catch (_) { files = []; }
        const pick = WF.nextWallpaper(files, sc.wallpaper.index);
        if (pick) {
          const p = F8.checkPath(path.join(sc.wallpaper.folder, pick.file));
          const list = sys.parseWallpapers(await ps(sys.wallpaperListScript()).catch(() => ''));
          if (!ctx.getSettings().restore.wallpapers.length && list.length) saveRestore(() => ({ wallpapers: list }));
          for (const w of list) await psEnv(sys.wallpaperSetScript(w.index), { AURORA_WP: p }).catch(() => {});
          wallTimes.last = Date.now();
          const cur = ctx.getSettings(); ctx.applySettings({ ...cur, schedule: { ...cur.schedule, wallpaper: { ...cur.schedule.wallpaper, index: pick.next } } });
        }
      }
    }
    if (sc.accentFromWallpaper) {
      const out = await new Promise((r) => ef(REG, ['query', 'HKCU\\Control Panel\\Desktop', '/v', 'WallPaper'], { windowsHide: true }, (e, o) => r(e ? '' : String(o))));
      if (out && out !== lastWallSig) { lastWallSig = out; ctx.wallpaperAccent().catch(() => {}); }
    }
  }
  const wallTimes = { last: 0 };
  let scheduleTimer = null;
  function syncSchedules() {
    const sc = ctx.getSettings().schedule; const any = sc.theme.enabled || sc.wallpaper.enabled || sc.accentFromWallpaper;
    if (any && !scheduleTimer) { scheduleTick(); scheduleTimer = setInterval(scheduleTick, 60000); }
    if (!any && scheduleTimer) { clearInterval(scheduleTimer); scheduleTimer = null; }
  }
  ipc.handle('schedule:wall-folder', async () => {
    const r = await ctx.withDialog(() => dialog.showOpenDialog({ title: 'Pick a folder of wallpapers', properties: ['openDirectory'] }));
    if (r.canceled || !r.filePaths.length) return null;
    const p = F8.checkPath(r.filePaths[0]); if (!p) throw new Error('Pick a folder on this PC');
    const s = ctx.getSettings(); ctx.applySettings({ ...s, schedule: { ...s.schedule, wallpaper: { ...s.schedule.wallpaper, folder: p, enabled: true } } }); wallTimes.last = 0; return p;
  });

  // Per-app volume rules: when an app starts playing sound, its volume is set once per process.
  let volTimer = null; const volApplied = new Set();
  async function volumeTick() {
    const rules = ctx.getSettings().volumeRules; if (!Object.keys(rules).length || !isWin || SMOKE) return;
    const sessions = sys.parseMixer(await ps(sys.mixerListScript()).catch(() => ''));
    for (const a of sessions) {
      const v = rules[a.app.toLowerCase()]; const key = a.pid + ':' + v;
      if (v === undefined || volApplied.has(key)) continue;
      volApplied.add(key); if (a.volume !== v) await ps(sys.mixerSetScript(a.pid, v)).catch(() => {});
    }
  }
  function syncVolumeRules() {
    const any = Object.keys(ctx.getSettings().volumeRules).length > 0;
    if (any && !volTimer) { volumeTick(); volTimer = setInterval(volumeTick, 10000); }
    if (!any && volTimer) { clearInterval(volTimer); volTimer = null; volApplied.clear(); }
  }
  ipc.handle('winfx:status', () => ({ effects: fxHelper.status }));

  function onSettingsChanged() { syncClipboardWatch(); syncBars(); syncCorners(); syncGlass(); syncRules(); syncGroups(); syncDocks(); syncLoginItem(); schedulePush(); syncTaskbarStyle(); syncWinKey(); syncStickies(); syncWindowFx(); syncSpi(); syncSchedules(); syncVolumeRules(); }
  function start() { createPalette(); loadExtensions(); onSettingsChanged(); reminderTimer = setInterval(checkReminders, 30000); }
  // Stop timers and drop windows so the host app keeps running cleanly without the shell.
  function stop() {
    if (clipTimer) { clearInterval(clipTimer); clipTimer = null; clips = []; images = []; }
    if (rulesTimer) { clearInterval(rulesTimer); rulesTimer = null; }
    for (const w of groupWins.values()) if (!w.isDestroyed()) w.destroy();
    groupWins.clear();
    for (const w of docks.values()) if (!w.isDestroyed()) w.destroy();
    docks.clear();
    tbHelper.stop(); winHelper.stop(); fxHelper.stop();
    if (scheduleTimer) { clearInterval(scheduleTimer); scheduleTimer = null; }
    if (volTimer) { clearInterval(volTimer); volTimer = null; }
    for (const w of stickyWins.values()) if (!w.isDestroyed()) w.destroy();
    stickyWins.clear();
    clearTimeout(syncTimer);
    if (shelfWin && !shelfWin.isDestroyed()) shelfWin.destroy();
    shelfWin = null;
    for (const w of [ruler, switcher]) if (w && !w.isDestroyed()) w.destroy();
    ruler = null; switcher = null;
    if (cornerTimer) { clearInterval(cornerTimer); cornerTimer = null; }
    if (reminderTimer) { clearInterval(reminderTimer); reminderTimer = null; }
    if (capture && !capture.isDestroyed()) capture.destroy();
    capture = null;
    for (const w of bars.values()) if (!w.isDestroyed()) w.destroy();
    bars.clear();
    if (palette && !palette.isDestroyed()) palette.destroy();
    palette = null;
  }
  return { start, stop, newSticky, showShelf, syncGroups, syncDocks, registerCommandHotkeys, runTarget, registerPaletteHotkey, registerCaptureKey, registerSwitcherKey, showSwitcher, showRuler, onWindowsListed, showCapture, syncGlass, get captureKey() { return captureKey; }, onSettingsChanged, showPalette, togglePalette, get palette() { return palette; }, get barCount() { return bars.size; }, loadExtensions };
}
module.exports = { setup };
