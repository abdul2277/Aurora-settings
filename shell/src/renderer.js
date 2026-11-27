// Renderer: start menu (search, folders, recent, power), dock, taskbar strip with clock, settings.
// Pure logic lives in launcher.js / recent.js / clock.js (tested); this file only wires the DOM.
/* global AuroraLauncher, AuroraRecent, AuroraClock, AuroraCalc, AuroraSettingsLinks, AuroraDock */
const L = AuroraLauncher; const R = AuroraRecent; const C = AuroraClock;
const CALC = AuroraCalc; const SL = AuroraSettingsLinks; const D = AuroraDock;
let FILES = [];                                    // recent files: { id, name, kind: 'file' }
let calcResult = null;
let ITEMS = [
  { id: 'notepad', name: 'Notepad', folder: '' }, { id: 'calculator', name: 'Calculator', folder: '' },
  { id: 'paint', name: 'Paint', folder: '' }, { id: 'terminal', name: 'Terminal', folder: '' }
];
const MAX_SHOWN = 50;
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
let state = { theme: 'aurora', custom: {}, opacity: 0.85, alignment: 'center', pins: [], recent: [], hotkeys: {}, clock: { hour24: false, seconds: false, date: true }, monitor: 'cursor', dock: { autoHide: false, magnify: true }, notes: '' };
let PRESETS = { aurora: { bg: '#0b1020', panel: '#121a33', accent: '#38e1d6', text: '#e8f1ff' } };
let sel = 0; let shown = []; let dragFrom = -1; let view = 'all';
const byId = (id) => ITEMS.find((i) => i.id === id);
const effective = () => ({ ...(PRESETS[state.theme] || PRESETS.aurora), ...state.custom });
const say = (t) => { $('msg').textContent = t; };

function applyTheme() {
  const t = effective();
  for (const [k, v] of Object.entries(t)) document.documentElement.style.setProperty('--' + k, v);
  document.body.style.opacity = String(state.opacity);
  $('dock').classList.toggle('left', state.alignment === 'left'); $('dock').classList.toggle('center', state.alignment !== 'left');
  $('theme').value = state.theme; $('opacity').value = state.opacity; $('align').value = state.alignment; $('monitor').value = state.monitor;
  $('ck-24').checked = state.clock.hour24; $('ck-sec').checked = state.clock.seconds; $('ck-date').checked = state.clock.date;
  for (const k of ['accent', 'bg', 'panel', 'text']) $('c-' + k).value = t[k];
  $('dk-hide').checked = state.dock.autoHide; $('dk-mag').checked = state.dock.magnify;
  $('dock').classList.toggle('autohide', state.dock.autoHide);
  if (document.activeElement !== $('notes-text')) $('notes-text').value = state.notes;
  $('notes-count').textContent = `${state.notes.length} / 100000`;
}
async function persist() { state = await window.shell.setSettings(state); refreshAll(); }
function refreshAll() { applyTheme(); drawViews(); filter(); drawDock(); drawHotkeys(); tick(); }

// ---- Start menu ----
function drawViews() {
  const keep = view;
  const opts = [['all', 'All apps'], ['recent', 'Recent'], ...R.folderNames(ITEMS).map((f) => ['folder:' + f, f])];
  $('view').replaceChildren(...opts.map(([v, label]) => { const o = el('option', '', label); o.value = v; return o; }));
  view = opts.some(([v]) => v === keep) ? keep : 'all'; $('view').value = view;
}
// Search results: calculator answer, then apps, then Windows Settings pages, then recent files.
function filter() {
  const q = $('q').value;
  calcResult = CALC.evaluate(q);
  const base = q.trim() ? ITEMS : R.filterView(view, ITEMS, state.recent);
  shown = L.search(base, q, MAX_SHOWN);
  if (q.trim()) shown = [...shown.slice(0, 20), ...SL.searchSettings(q, 3), ...L.search(FILES, q, 5).filter(() => q.trim().length >= 2)];
  if (calcResult) shown = [{ id: '__calc', name: '= ' + calcResult.text, kind: 'calc' }, ...shown];
  sel = Math.min(sel, Math.max(0, shown.length - 1)); drawList();
}
function drawList() {
  const rows = [];
  // With no query on "All apps", show recent apps first.
  const showRecentHead = view === 'all' && !$('q').value.trim() && state.recent.length > 0;
  if (showRecentHead) {
    rows.push(el('li', 'head', 'Recent'));
    for (const it of R.recentItems(state.recent, ITEMS).slice(0, 4)) rows.push(itemRow(it, -1));
    rows.push(el('li', 'head', 'All apps'));
  }
  shown.forEach((it, i) => rows.push(itemRow(it, i)));
  if (!shown.length) rows.push(el('li', 'head', view === 'recent' ? 'Nothing launched yet' : 'No matches'));
  $('list').replaceChildren(...rows);
}
const KIND_LABEL = { setting: 'Settings', file: 'Recent file', calc: 'Enter to copy' };
function itemRow(it, i) {
  const li = el('li', (i === sel ? 'sel ' : '') + (it.kind ? 'kind-' + it.kind + (it.kind === 'calc' ? ' calc' : '') : ''));
  const right = it.kind ? el('span', 'kind', KIND_LABEL[it.kind]) : el('span', 'pin', state.pins.includes(it.id) ? 'Pinned' : (it.folder || ''));
  li.append(el('span', '', it.name), right);
  li.onclick = () => activate(it);
  return li;
}
const launch = (id) => window.shell.launch(id).catch((e) => say('Could not launch: ' + e.message));
function activate(it) {
  if (it.kind === 'calc') {
    navigator.clipboard.writeText(calcResult ? calcResult.text : '').then(() => say('Copied ' + (calcResult && calcResult.text))).catch(() => say('Could not copy'));
    return;
  }
  launch(it.id);
}

$('q').addEventListener('input', () => { sel = 0; filter(); });
$('view').onchange = () => { view = $('view').value; sel = 0; filter(); };
$('q').addEventListener('keydown', (e) => {
  const cur = shown[sel];
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') sel = L.navigate(sel, shown.length, e.key);
  else if (e.key === 'Enter' && cur) activate(cur);
  else if (e.key === 'Escape') { $('q').value = ''; filter(); }
  else if (e.ctrlKey && e.key.toLowerCase() === 'p' && cur && !cur.kind) { state = { ...state, pins: L.togglePin(state.pins, cur.id) }; persist(); }
  else return;
  e.preventDefault(); drawList();
});

async function drawPower() {
  const items = await window.shell.powerMenu().catch(() => []);
  $('power').replaceChildren(...items.map((p) => {
    const b = el('button', 'btn', p.label); b.title = p.confirm ? p.label + ' (asks first)' : p.label;
    b.onclick = () => window.shell.power(p.id).catch((e) => say(p.label + ' failed: ' + e.message));
    return b;
  }));
}

// ---- Dock ----
function drawDock() {
  const dock = $('dock');
  dock.replaceChildren(...state.pins.map((id, i) => {
    const it = byId(id); const d = el('div', 'dockitem', it ? it.name : id);
    d.draggable = true; d.onclick = () => it && launch(id); d.dataset.id = id;
    d.oncontextmenu = (e) => { e.preventDefault(); openPinMenu(id, e.clientX, e.clientY); };
    d.ondragstart = () => { dragFrom = i; };
    d.ondragover = (e) => { e.preventDefault(); d.classList.add('over'); };
    d.ondragleave = () => d.classList.remove('over');
    d.ondrop = (e) => {
      e.preventDefault(); if (dragFrom < 0 || dragFrom === i) return;
      state = { ...state, pins: L.reorder(state.pins, dragFrom, i) }; dragFrom = -1; persist();
    };
    return d;
  }));
}
window.shell.onToggleDock(() => $('dock').classList.toggle('off'));

// Right-click menu on a pinned item.
function openPinMenu(id, x, y) {
  const m = $('pinmenu');
  m.replaceChildren(...D.pinMenu(state.pins, id).map((a) => {
    const b = el('button', '', a.label); b.disabled = !!a.disabled; b.setAttribute('role', 'menuitem');
    b.onclick = () => {
      closePinMenu();
      if (a.action === 'open') launch(id);
      else { state = { ...state, pins: D.applyPinAction(state.pins, id, a.action) }; persist(); }
    };
    return b;
  }));
  m.classList.remove('hidden');
  const r = m.getBoundingClientRect();
  m.style.left = Math.min(x, innerWidth - r.width - 4) + 'px'; m.style.top = Math.max(4, y - r.height) + 'px';
}
const closePinMenu = () => $('pinmenu').classList.add('hidden');
document.addEventListener('click', (e) => { if (!$('pinmenu').contains(e.target)) closePinMenu(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePinMenu(); });

// Magnification and auto-hide.
$('dock').addEventListener('mousemove', (e) => {
  if (!state.dock.magnify) return;
  for (const d of $('dock').children) {
    const r = d.getBoundingClientRect();
    d.style.transform = `scale(${D.magnify(e.clientX - (r.left + r.width / 2)).toFixed(3)})`;
  }
});
let dockInside = false; let dockLeftAt = 0;
$('dock').addEventListener('mouseenter', () => { dockInside = true; $('dock').classList.remove('away'); });
$('dock').addEventListener('mouseleave', () => {
  dockInside = false; dockLeftAt = Date.now();
  for (const d of $('dock').children) d.style.transform = '';
});
setInterval(() => $('dock').classList.toggle('away', D.shouldHide(state.dock.autoHide, dockInside, Date.now() - dockLeftAt)), 250);

// ---- Tabs ----
const TABS = ['apps', 'notes', 'widgets', 'tools', 'files', 'settings'];
function show(tab) {
  for (const t of TABS) { $(t).classList.toggle('hidden', tab !== t); $('tab-' + t).classList.toggle('on', tab === t); }
  if (tab === 'settings') { drawHotkeys(); drawDisplays(); }
  if (tab === 'notes') $('notes-text').focus();
  if (window.onTabShown) window.onTabShown(tab);
}
for (const t of TABS) $('tab-' + t).onclick = () => show(t);
window.shell.onOpenTab((t) => show(TABS.includes(t) ? t : 'apps'));
const loadFiles = () => window.shell.listFiles().then((f) => { if (Array.isArray(f)) FILES = f; }).catch(() => {});
window.shell.onMenuShown(() => { $('q').focus(); $('q').select(); loadFiles(); });

// Quick notes: saved half a second after typing stops.
let notesTimer = null;
$('notes-text').addEventListener('input', () => {
  $('notes-count').textContent = `${$('notes-text').value.length} / 100000`;
  clearTimeout(notesTimer);
  notesTimer = setTimeout(() => { state = { ...state, notes: $('notes-text').value }; persist(); }, 500);
});
$('notes-clear').onclick = () => { $('notes-text').value = ''; state = { ...state, notes: '' }; persist(); };

// ---- Settings ----
$('theme').onchange = () => { state = { ...state, theme: $('theme').value, custom: {} }; persist(); };
$('opacity').oninput = () => { state = { ...state, opacity: Number($('opacity').value) }; document.body.style.opacity = String(state.opacity); };
$('opacity').onchange = persist;
$('align').onchange = () => { state = { ...state, alignment: $('align').value }; persist(); };
$('monitor').onchange = () => { state = { ...state, monitor: $('monitor').value }; persist(); };
for (const k of ['accent', 'bg', 'panel', 'text']) $('c-' + k).onchange = () => { state = { ...state, custom: { ...state.custom, [k]: $('c-' + k).value } }; persist(); };
$('reset').onclick = () => { state = { ...state, custom: {} }; persist(); };
$('export').onclick = () => window.shell.exportTheme().then((ok) => ok && say('Theme exported.')).catch((e) => say(e.message));
$('import').onclick = () => window.shell.importTheme().then((s) => { if (s) { state = s; refreshAll(); say('Theme imported.'); } }).catch((e) => say(e.message));
const setClock = (k, v) => { state = { ...state, clock: { ...state.clock, [k]: v } }; persist(); };
$('ck-24').onchange = () => setClock('hour24', $('ck-24').checked);
$('ck-sec').onchange = () => setClock('seconds', $('ck-sec').checked);
$('ck-date').onchange = () => setClock('date', $('ck-date').checked);
const setDock = (k, v) => { state = { ...state, dock: { ...state.dock, [k]: v } }; persist(); };
$('dk-hide').onchange = () => setDock('autoHide', $('dk-hide').checked);
$('dk-mag').onchange = () => setDock('magnify', $('dk-mag').checked);
$('wp-accent').onclick = () => window.shell.wallpaperAccent(true).then((c) => say('Accent set to ' + c + ' from your wallpaper.')).catch((e) => say(e.message));
window.shell.onSettingsChanged((s) => { if (s) { state = s; refreshAll(); } });
window.shell.onThemeChanged(() => {});

async function drawDisplays() {
  const list = await window.shell.listDisplays().catch(() => []);
  $('displays').textContent = list.length ? list.join(', ') : 'unknown';
}

let hk = { effective: {}, zones: [], failed: [] };
async function drawHotkeys() {
  hk = await window.shell.getHotkeys().catch(() => hk);
  const zoneSelect = (value, withOff) => {
    const s = el('select');
    for (const z of [...(withOff ? ['off'] : []), ...hk.zones]) { const o = el('option', '', z); o.value = z; s.append(o); }
    s.value = value; return s;
  };
  $('hotkeys').replaceChildren(...Object.entries(hk.effective).map(([acc, zone]) => {
    const row = el('div', 'hk' + (hk.failed.includes(acc) ? ' failed' : ''));
    const code = el('code', '', acc + (hk.failed.includes(acc) ? '  (in use by another app)' : ''));
    const s = zoneSelect(zone, true);
    s.onchange = () => { state = { ...state, hotkeys: { ...state.hotkeys, [acc]: s.value } }; persist(); };
    row.append(code, s); return row;
  }));
  if (!$('hk-zone').options.length) $('hk-zone').replaceChildren(...zoneSelect('left', false).children);
}
$('hk-btn').onclick = () => {
  const acc = $('hk-acc').value.trim(); if (!acc) return;
  const before = Object.keys(state.hotkeys).length;
  state = { ...state, hotkeys: { ...state.hotkeys, [acc]: $('hk-zone').value } };
  persist().then(() => say(Object.keys(state.hotkeys).length > before ? 'Hotkey added.' : 'That hotkey was not accepted. Use 1-3 modifiers (Ctrl, Alt, Shift, Win) plus one key.'));
  $('hk-acc').value = '';
};

// ---- Taskbar strip and clock ----
const tbActive = {};
function drawTaskbar(wins) {
  const L = state.layout || {};
  const entries = window.AuroraB9 ? window.AuroraB9.taskbarEntries(wins, L.grouping) : [];
  $('taskbar').className = (state.alignment === 'left' ? 'left' : 'center') + ' labels-' + (L.labels || 'always');
  $('taskbar').replaceChildren(...entries.map(({ app, label, windows: ws }) => {
    const d = el('div', 'tbitem'); d.append(el('span', 'ic', (app || '?')[0].toUpperCase()), el('span', 'lb', label)); d.title = ws.map((w) => w.title).join('\n');
    if (ws.length > 1) d.append(el('span', 'n', String(ws.length)));
    const badge = D.badgeForGroup(ws);
    if (badge) { d.append(el('span', 'badge', String(badge))); d.title = `${badge} unread\n` + d.title; }
    d.onmouseenter = () => window.showPreview && window.showPreview(d, ws);
    d.onmouseleave = () => window.hidePreview && window.hidePreview();
    d.onclick = () => {
      const i = ws.findIndex((w) => w.id === tbActive[app]); const next = ws[(i + 1) % ws.length];
      tbActive[app] = next.id; window.shell.focusWindow(next.id);
    };
    return d;
  }));
}
const refreshTaskbar = () => window.shell.listWindows().then(drawTaskbar).catch(() => {});
refreshTaskbar(); setInterval(refreshTaskbar, 3000);

let clockTimer = null;
function tick() {
  const now = new Date();
  const c = C.formatClock(now, { hour24: state.clock.hour24, seconds: state.clock.seconds, date: state.clock.date });
  $('clock').querySelector('.t').textContent = c.time; $('clock').querySelector('.d').textContent = c.date;
  $('clock').title = now.toString();
  clearTimeout(clockTimer); clockTimer = setTimeout(tick, C.msUntilNextTick(now, state.clock.seconds) + 5);
}

// ---- Status: battery (when the PC has one) and network ----
let battery = null;
function drawStatus() {
  const rows = [];
  const b = D.batteryLabel(battery);
  if (b) { const s = el('span', b.low ? 'low' : '', 'Battery ' + b.text); s.title = b.detail; rows.push(s); }
  const n = D.networkLabel(navigator.onLine); const s = el('span', '', n.text); s.title = n.detail; rows.push(s);
  $('status').replaceChildren(...rows);
}
if (navigator.getBattery) {
  navigator.getBattery().then((b) => {
    // Desktops report a full, charging battery with no discharge time: treat that as "no battery".
    const update = () => { battery = (b.charging && b.level === 1 && b.dischargingTime === Infinity && b.chargingTime === 0) ? null : { level: b.level, charging: b.charging }; drawStatus(); };
    for (const ev of ['levelchange', 'chargingchange']) b.addEventListener(ev, update);
    update();
  }).catch(drawStatus);
}
addEventListener('online', drawStatus); addEventListener('offline', drawStatus);
drawStatus();

// ---- Startup ----
(async () => {
  PRESETS = await window.shell.getPresets().catch(() => PRESETS);
  $('theme').replaceChildren(...Object.keys(PRESETS).map((n) => el('option', '', n)));
  const [apps, s] = await Promise.all([window.shell.listApps().catch(() => null), window.shell.getSettings().catch(() => null)]);
  if (Array.isArray(apps) && apps.length) ITEMS = apps;
  if (s) state = s;
  refreshAll(); drawPower(); loadFiles();
})();
