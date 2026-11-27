// Start menu batch 8: live tiles, quick settings, notification history, shelf, desktop organizer,
// desktop groups, wallpaper per monitor, accessibility.
// Shares `state`, `persist`, `$`, `el`, `say`, `show` with renderer.js.
/* global AuroraB8, state, persist, $, el, say, show */
(() => {
  const B8 = AuroraB8; const S = window.shell;
  const clean = (e) => (e && e.message ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

  // ---------- Live tiles ----------
  let lastStats = null; let lastWeather = null; let unread = 0;
  async function drawTiles() {
    if ($('q').value.trim()) { $('tiles').replaceChildren(); return; }
    const list = B8.tiles({ todos: state.todos || [], notes: state.notes || '', weather: lastWeather, stats: lastStats, unread, hour24: state.clock && state.clock.hour24 });
    $('tiles').replaceChildren(...list.map((t) => {
      const b = el('button', 'tile'); b.append(el('small', '', t.title), el('b', '', t.big), el('span', '', t.small));
      b.onclick = () => t.tab && show(t.tab); return b;
    }));
  }
  async function refreshTileData() {
    lastStats = await S.sysStats().catch(() => lastStats);
    if (state.weather && state.weather.enabled && state.weather.city) lastWeather = await S.getWeather().catch(() => lastWeather);
    unread = B8.unreadCount(await S.notifList().catch(() => []));
    drawTiles();
  }
  $('q').addEventListener('input', drawTiles);
  setInterval(() => { if (!$('apps').classList.contains('hidden')) drawTiles(); }, 30000);

  // ---------- Quick settings ----------
  async function drawQuick() {
    const b = await S.brightness().catch(() => null);
    $('bright-row').classList.toggle('hidden', b === null);
    if (b !== null) $('bright').value = b;
  }
  $('bright').onchange = () => S.setBrightness(Number($('bright').value)).catch((e) => say(clean(e)));
  for (const btn of document.querySelectorAll('[data-quick]')) btn.onclick = () => S.quickOpen(btn.dataset.quick).catch((e) => say(clean(e)));
  $('qs-dark').onclick = () => S.setThemeMode(true).then(() => say('Windows dark mode on'));
  $('qs-light').onclick = () => S.setThemeMode(false).then(() => say('Windows light mode on'));

  // ---------- Notifications ----------
  async function drawNotifs() {
    const list = await S.notifList().catch(() => []);
    unread = B8.unreadCount(list);
    $('notifs').replaceChildren(...list.slice(0, 15).map((n) => {
      const d = el('div', 'notif' + (n.read ? '' : ' unread')); d.append(el('b', '', n.title), el('small', '', new Date(n.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })));
      if (n.body) d.append(el('div', '', n.body)); return d;
    }));
    if (!list.length) $('notifs').replaceChildren(el('div', '', 'No notifications from Aurora Shell yet.'));
  }
  $('notif-read').onclick = () => S.notifReadAll().then(drawNotifs);
  $('notif-clear').onclick = () => S.notifClear().then(drawNotifs);

  // ---------- Desktop: shelf, organizer, groups, wallpapers ----------
  $('shelf-open').onclick = () => S.openShelf();
  async function drawOrg() {
    const p = await S.orgPlan().catch(() => null); if (!p) return;
    $('org-info').textContent = p.total ? `${p.total} desktop files can be sorted: ` + Object.entries(p.counts).map(([k, v]) => `${v} ${k.toLowerCase()}`).join(', ') : 'Your desktop is already tidy.';
    $('org-undo').disabled = !p.canUndo;
  }
  $('org-run').onclick = () => S.orgRun().then((r) => { if (r) { say(`Moved ${r.moved} files into Desktop\\Organized.`); drawOrg(); } }).catch((e) => say(clean(e)));
  $('org-undo').onclick = () => S.orgUndo().then((r) => { say(`Put back ${r.restored} files.`); drawOrg(); }).catch((e) => say(clean(e)));
  function drawGroups() {
    $('groups').replaceChildren(...(state.groups || []).map((g) => {
      const row = el('div', 'clip'); const t = el('span', '', `\u{1F5C2}️ ${g.name}`); t.title = g.path;
      const x = el('button', '', 'Remove'); x.onclick = () => S.groupRemove(g.id);
      row.append(t, x); return row;
    }));
  }
  $('group-add').onclick = () => S.groupAdd().then((id) => id && say('Group added to the desktop. Drag its title to move it.')).catch((e) => say(clean(e)));
  async function drawWalls() {
    const list = await S.wallList().catch(() => []);
    $('walls').replaceChildren(...list.map((w) => {
      const row = el('div', 'clip'); const t = el('span', '', `Display ${w.index + 1}: ${w.path ? w.path.split('\\').pop() : 'none'}`); t.title = w.path;
      const b = el('button', '', 'Change wallpaper'); b.onclick = () => S.wallSet(w.index).then((p) => { if (p) { say('Wallpaper changed.'); drawWalls(); } }).catch((e) => say(clean(e)));
      row.append(t, b); return row;
    }));
  }

  // ---------- Accessibility ----------
  function drawA11y() {
    const a = state.a11y || B8.A11Y_DEFAULT;
    $('a11y-text').value = String(a.textScale); $('a11y-motion').checked = a.reduceMotion; $('a11y-contrast').checked = a.highContrast; $('a11y-focus').checked = a.strongFocus;
  }
  const setA11y = (patch) => { state = { ...state, a11y: { ...state.a11y, ...patch } }; persist(); };
  $('a11y-text').onchange = () => setA11y({ textScale: Number($('a11y-text').value) });
  $('a11y-motion').onchange = () => setA11y({ reduceMotion: $('a11y-motion').checked });
  $('a11y-contrast').onchange = () => setA11y({ highContrast: $('a11y-contrast').checked });
  $('a11y-focus').onchange = () => setA11y({ strongFocus: $('a11y-focus').checked });

  const prevTab = window.onTabShown;
  window.onTabShown = (tab) => {
    if (prevTab) prevTab(tab);
    if (tab === 'apps') refreshTileData();
    if (tab === 'widgets') { drawQuick(); drawNotifs(); }
    if (tab === 'tools') { drawOrg(); drawGroups(); drawWalls(); }
    if (tab === 'settings') drawA11y();
  };
  S.onSettingsChanged(() => { drawGroups(); if (!$('settings').classList.contains('hidden')) drawA11y(); });
  S.onMenuShown(refreshTileData);
  setTimeout(refreshTileData, 1000);
})();
