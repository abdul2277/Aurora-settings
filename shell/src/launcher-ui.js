// Aurora Launcher window: wires palette.js results to the DOM and runs the chosen action.
/* global AuroraPalette, AuroraTools, AuroraSettingsLinks, AuroraExtras */
const X = AuroraExtras;
const P = AuroraPalette; const T = AuroraTools; const SL = AuroraSettingsLinks;
const $ = (id) => document.getElementById(id);
const S = window.shell;
const src = { history: [], notes: '', searchNotes: (n, q) => X.searchNotes(n, q), apps: [], windows: [], files: [], clips: [], snippets: [], extensions: [], commands: [], settings: (q) => SL.searchSettings(q, 3), webSearch: null };
let results = []; let sel = 0; let settings = null;
const WEB = { web: { title: 'Search the web' }, wiki: { title: 'Search Wikipedia' }, gh: { title: 'Search GitHub' }, yt: { title: 'Search YouTube' }, maps: { title: 'Search maps' } };
src.webSearch = WEB;

function applyTheme(t) { if (t) for (const [k, v] of Object.entries(t)) document.documentElement.style.setProperty('--' + k, v); }
const say = (t) => { $('msg').textContent = t; setTimeout(() => { if ($('msg').textContent === t) $('msg').textContent = ''; }, 2500); };

async function refreshSources() {
  const [apps, wins, files, clips, ex, presets, s] = await Promise.all([
    S.listApps().catch(() => []), S.listWindows().catch(() => []), S.listFiles().catch(() => []), S.listClips().catch(() => []),
    S.listExtensions().catch(() => ({ commands: [] })), S.getPresets().catch(() => ({})), S.getSettings().catch(() => null)
  ]);
  Object.assign(src, { apps, windows: wins, files, clips, extensions: ex.commands || [], commands: T.commandList({ presets: Object.keys(presets) }) });
  if (s) { settings = s; src.snippets = s.snippets || []; src.history = s.paletteHistory || []; src.notes = s.notes || ''; src.pins = s.pinnedClips || []; src.bookmarks = s.bookmarks || []; }
  draw();
}

function draw() {
  results = P.buildResults($('pq').value, src);
  sel = Math.min(sel, Math.max(0, results.length - 1));
  $('results').replaceChildren(...results.map((r, i) => {
    const li = document.createElement('li'); li.className = i === sel ? 'sel' : ''; li.setAttribute('role', 'option');
    const k = document.createElement('span'); k.className = 'k'; k.textContent = r.kind;
    const t = document.createElement('span'); t.className = 't'; t.textContent = r.title;
    const s = document.createElement('span'); s.className = 's'; s.textContent = r.subtitle;
    li.append(k, t, s); li.onclick = () => { sel = i; run(r); };
    return li;
  }));
  const cur = $('results').children[sel]; if (cur) cur.scrollIntoView({ block: 'nearest' });
}

const done = () => { $('pq').value = ''; S.hidePalette(); };
async function command(id) {
  const [kind, arg] = id.split(':');
  const set = (patch) => S.setSettings({ ...settings, ...patch });
  if (kind === 'tab' || kind === 'timer' || kind === 'focus' || kind === 'tour') return S.menuCommand(id);
  if (kind === 'game') return set({ gameMode: !settings.gameMode });
  if (kind === 'capture') return S.openCapture();
  if (kind === 'switcher') return S.openSwitcher();
  if (kind === 'shelf') return S.openShelf();
  if (kind === 'a11y') return set({ a11y: { ...settings.a11y, highContrast: !settings.a11y.highContrast } });
  if (kind === 'ruler') return S.openRuler();
  if (kind === 'magnifier') return S.magnifier(arg === 'on');
  if (kind === 'glass') return set({ glass: { ...settings.glass, style: arg } });
  if (kind === 'desktop') return S.desktop(arg);
  if (kind === 'volume') { const v = await S.getVolume(); return v && S.setMute(!v.muted); }
  if (kind === 'system') return S.setThemeMode(arg === 'dark');
  if (kind === 'power') return S.power(arg);
  if (kind === 'accent') return S.wallpaperAccent(true);
  if (kind === 'theme') return set({ theme: arg, custom: {} });
  if (kind === 'dock') return set({ dock: { ...settings.dock, [arg === 'autohide' ? 'autoHide' : 'magnify']: !settings.dock[arg === 'autohide' ? 'autoHide' : 'magnify'] } });
  return null;
}
function fill(text, query) {
  const d = new Date(); const pad = (n) => String(n).padStart(2, '0');
  return text.replace(/\{query\}/g, query || '').replace(/\{date\}/g, `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`).replace(/\{time\}/g, `${pad(d.getHours())}:${pad(d.getMinutes())}`);
}
function remember(r) {
  const a = r.run; if (!settings || (a.type !== 'command' && a.type !== 'launch')) return;
  const title = r.kind === 'recent' ? r.title : r.title;
  settings = { ...settings, paletteHistory: X.pushHistory(settings.paletteHistory, { type: a.type, id: a.id, title }) };
  S.setSettings(settings).catch(() => {});
}
async function run(r) {
  if (!r) return;
  const a = r.run; remember(r);
  try {
    if (a.type === 'launch') { await S.launch(a.id); return done(); }
    if (a.type === 'focus') { await S.focusWindow(a.pid); return done(); }
    if (a.type === 'copy') { await S.copy(a.template ? fill(a.text, a.query) : a.text); say('Copied'); return done(); }
    if (a.type === 'web') { await S.webSearch(a.engine, a.query); return done(); }
    if (a.type === 'bookmark') { await S.openBookmark(a.name); return done(); }
    if (a.type === 'command') { await command(a.id); return done(); }
    if (a.type === 'extension') {
      const res = await S.runExtension(a.id, a.query);
      if (res && res.launch) await S.launch(res.launch);
      return done();
    }
  } catch (e) { say(e.message || String(e)); }
}

$('pq').addEventListener('input', () => { sel = 0; draw(); });
$('pq').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') sel = (sel + 1) % Math.max(1, results.length);
  else if (e.key === 'ArrowUp') sel = (sel - 1 + results.length) % Math.max(1, results.length);
  else if (e.key === 'Enter') return run(results[sel]);
  else if (e.key === 'Escape') { if ($('pq').value) { $('pq').value = ''; sel = 0; draw(); } else S.hidePalette(); return; }
  else return;
  e.preventDefault(); draw();
});
S.onPaletteShown(() => { $('pq').focus(); $('pq').select(); refreshSources(); });
S.onThemeChanged(applyTheme);
S.onSettingsChanged((s) => { settings = s; src.snippets = s.snippets || []; src.history = s.paletteHistory || []; src.notes = s.notes || ''; });
S.getSettings().then((s) => { settings = s; }).catch(() => {});
S.getPresets().then((p) => settings && applyTheme({ ...p[settings.theme], ...settings.custom })).catch(() => {});
S.launcherInfo().then((i) => { if (i && i.hotkey) $('hint').textContent = `${i.hotkey.replace('Control', 'Ctrl')} to open · Enter to run · Esc to close`; }).catch(() => {});
refreshSources();
