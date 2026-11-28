// Aurora Launcher window: wires palette.js results to the DOM and runs the chosen action.
/* global AuroraPalette, AuroraTools, AuroraSettingsLinks, AuroraExtras, AuroraB9 */
const X = AuroraExtras; const B9 = AuroraB9;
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
  Object.assign(src, { apps, windows: wins, files, clips, extensions: ex.commands || [], commands: T.commandList({ presets: Object.keys(presets), windowCommands: B9.WINDOW_COMMANDS }) });
  src.scripts = await S.scriptsList().catch(() => []);
  if (s) applySettingsToSrc(s);
  draw();
}

function applySettingsToSrc(s) {
  settings = s; src.snippets = s.snippets || []; src.history = s.paletteHistory || []; src.notes = s.notes || ''; src.pins = s.pinnedClips || [];
  src.bookmarks = s.bookmarks || []; src.quickLinks = s.quickLinks || []; src.aliases = s.aliases || {}; src.searchHistory = s.searchHistory || [];
}
// AI: "ai question", "translate text", "fix text", "summarize text". Only when turned on in Settings.
const AI_PREFIX = /^(ai|ask|translate|fix|summarize)\s+(.+)$/i;
let aiAnswer = null;
function draw() {
  const q = $('pq').value;
  results = P.buildResults(q, src);
  const ai = AI_PREFIX.exec(q.trim());
  if (ai && settings && settings.ai && settings.ai.enabled) {
    const mode = { ai: 'ask', ask: 'ask' }[ai[1].toLowerCase()] || ai[1].toLowerCase();
    const top = { kind: 'ai', title: `${mode === 'ask' ? 'Ask AI' : mode[0].toUpperCase() + mode.slice(1)}: ${ai[2]}`, subtitle: 'Enter to send (uses your AI settings)', run: { type: 'ai', mode, query: ai[2] } };
    results = [top, ...(aiAnswer && aiAnswer.q === q ? [{ kind: 'answer', title: aiAnswer.text.replace(/\s+/g, ' ').slice(0, 160), subtitle: 'Enter to copy the answer', run: { type: 'copy', text: aiAnswer.text } }] : []), ...results];
  }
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
  if (kind === 'win') return S.winCommand(id);
  if (kind === 'tile') return arg === 'undo' ? S.untileWindows() : S.tileWindows();
  if (kind === 'looks') return S.restoreWindows();
  if (kind === 'sys') return S.sysCommand(id);
  if (kind === 'scripts') return S.scriptsFolder();
  if (kind === 'ext') return S.extDocs();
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
let foundFor = '';
async function run(r) {
  if (!r) return;
  const a = r.run; remember(r);
  const q = $('pq').value.trim(); if (q && !['fill', 'find', 'none', 'ai'].includes(a.type)) S.rememberSearch(q).catch(() => {});
  try {
    if (a.type === 'none') return;
    if (a.type === 'fill') { $('pq').value = a.text; sel = 0; return draw(); }
    if (a.type === 'find') { say('Searching...'); src.found = await S.findFiles(a.query); foundFor = a.query; say(`${src.found.length} found`); sel = 1; return draw(); }
    if (a.type === 'open-path') { await S.findOpen(a.path); return done(); }
    if (a.type === 'link') { await S.openLink(a.name, a.query); return done(); }
    if (a.type === 'target') { await S.runTarget(a.target); return done(); }
    if (a.type === 'script') {
      const res = await S.runScript(a.name);
      if (res && res.mode === 'output') { aiAnswer = { q: $('pq').value, text: res.output || '(no output)' }; $('pq').value = 'script ' + a.name; src.scripts = await S.scriptsList().catch(() => src.scripts); say(res.ok ? 'Script finished' : 'Script failed'); return showOutput(res); }
      return done();
    }
    if (a.type === 'ai') {
      say('Thinking...');
      const text = await S.aiAsk(a.query, a.mode);
      aiAnswer = { q: $('pq').value, text }; say('Answer ready: Enter copies it'); sel = 1; return draw();
    }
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

function showOutput(res) {
  results = [{ kind: res.ok ? 'output' : 'error', title: (res.output || '(no output)').replace(/\s+/g, ' ').slice(0, 200), subtitle: 'Enter to copy the output', run: { type: 'copy', text: res.output || '' } }];
  sel = 0;
  $('results').replaceChildren(...results.map((r) => { const li = document.createElement('li'); li.className = 'sel'; const k = document.createElement('span'); k.className = 'k'; k.textContent = r.kind; const t = document.createElement('span'); t.className = 't'; t.textContent = r.title; li.append(k, t); li.onclick = () => run(r); return li; }));
}
let searchCursor = -1;
$('pq').addEventListener('input', () => { sel = 0; searchCursor = -1; if (foundFor && !$('pq').value.toLowerCase().startsWith('find')) { src.found = []; foundFor = ''; } draw(); });
$('pq').addEventListener('keydown', (e) => {
  // Up in an empty box (or while stepping through history) recalls earlier searches.
  if (e.key === 'ArrowUp' && (!$('pq').value || searchCursor >= 0) && (src.searchHistory || []).length) {
    searchCursor = Math.min(searchCursor + 1, src.searchHistory.length - 1); $('pq').value = src.searchHistory[searchCursor]; sel = 0; e.preventDefault(); return draw();
  }
  if (e.key === 'ArrowDown') sel = (sel + 1) % Math.max(1, results.length);
  else if (e.key === 'ArrowUp') sel = (sel - 1 + results.length) % Math.max(1, results.length);
  else if (e.key === 'Enter') return run(results[sel]);
  else if (e.key === 'Escape') { if ($('pq').value) { $('pq').value = ''; sel = 0; draw(); } else S.hidePalette(); return; }
  else return;
  e.preventDefault(); draw();
});
S.onPaletteShown(() => { $('pq').focus(); $('pq').select(); refreshSources(); });
S.onThemeChanged(applyTheme);
S.onSettingsChanged((s) => applySettingsToSrc(s));
S.onRunCommand((id) => command(id).catch(() => {}));
S.getSettings().then((s) => { settings = s; }).catch(() => {});
S.getPresets().then((p) => settings && applyTheme({ ...p[settings.theme], ...settings.custom })).catch(() => {});
S.launcherInfo().then((i) => { if (i && i.hotkey) $('hint').textContent = `${i.hotkey.replace('Control', 'Ctrl')} to open · Enter to run · Esc to close`; }).catch(() => {});
refreshSources();
$('llogo').innerHTML = window.AuroraIcons.logo(26);
