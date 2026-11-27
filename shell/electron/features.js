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
    return ST.PLUGIN_SAMPLES.map((p) => ({ file: p.file, name: p.name, desc: p.desc, commands: p.doc.commands.length, installed: fs.existsSync(path.join(dir, p.file)) }));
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
    const groups = ctx.getSettings().groups; const ids = new Set(groups.map((g) => g.id));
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

  function onSettingsChanged() { syncClipboardWatch(); syncBars(); syncCorners(); syncGlass(); syncRules(); syncGroups(); }
  function start() { createPalette(); loadExtensions(); onSettingsChanged(); reminderTimer = setInterval(checkReminders, 30000); }
  // Stop timers and drop windows so the host app keeps running cleanly without the shell.
  function stop() {
    if (clipTimer) { clearInterval(clipTimer); clipTimer = null; clips = []; images = []; }
    if (rulesTimer) { clearInterval(rulesTimer); rulesTimer = null; }
    for (const w of groupWins.values()) if (!w.isDestroyed()) w.destroy();
    groupWins.clear();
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
  return { start, stop, showShelf, syncGroups, registerPaletteHotkey, registerCaptureKey, registerSwitcherKey, showSwitcher, showRuler, onWindowsListed, showCapture, syncGlass, get captureKey() { return captureKey; }, onSettingsChanged, showPalette, togglePalette, get palette() { return palette; }, get barCount() { return bars.size; }, loadExtensions };
}
module.exports = { setup };
