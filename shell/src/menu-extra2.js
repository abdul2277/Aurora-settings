// Start menu batch 4: widgets (clock, calendar, system stats, focus), grid snap, window layouts,
// hot corners, game mode, backup/restore, and the first-run welcome tour.
// Shares `state`, `persist`, `$`, `el`, `say`, `show` with renderer.js.
/* global AuroraExtras, AuroraClock, state, persist, $, el, say, show */
(() => {
  const X = AuroraExtras; const S = window.shell;
  const cleanErr = (e) => (e && e.message ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

  // ---------- Widgets ----------
  let calY = new Date().getFullYear(); let calM = new Date().getMonth();
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function drawCal() {
    const now = new Date();
    $('cal-title').textContent = `${MONTHS[calM]} ${calY}`;
    const head = el('tr'); for (const d of ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']) head.append(el('th', '', d));
    const rows = X.calendarMonth(calY, calM).map((w) => {
      const tr = el('tr');
      for (const d of w) tr.append(el('td', d && d === now.getDate() && calM === now.getMonth() && calY === now.getFullYear() ? 'today' : '', d ? String(d) : ''));
      return tr;
    });
    $('cal').replaceChildren(head, ...rows);
  }
  $('cal-prev').onclick = () => { calM--; if (calM < 0) { calM = 11; calY--; } drawCal(); };
  $('cal-next').onclick = () => { calM++; if (calM > 11) { calM = 0; calY++; } drawCal(); };
  const gb = (n) => (n / 1024 ** 3).toFixed(1) + ' GB';
  async function drawStats() {
    const s = await S.sysStats().catch(() => null); if (!s) return;
    $('st-cpu').textContent = s.cpu === null ? '...' : `${s.cpu}% of ${s.cores} cores`; $('st-cpu-bar').style.width = (s.cpu || 0) + '%';
    const pct = Math.round((100 * s.memUsed) / s.memTotal);
    $('st-mem').textContent = `${gb(s.memUsed)} of ${gb(s.memTotal)}`; $('st-mem-bar').style.width = pct + '%';
    $('st-up').textContent = s.uptime;
  }
  function drawWidgetClock() {
    const now = new Date(); const c = state.clock || {};
    $('w-time').textContent = AuroraClock.formatTime(now, { hour24: c.hour24, seconds: true });
    $('w-date').textContent = now.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  }
  let widgetTimer = null;
  function widgetsOn(on) {
    clearInterval(widgetTimer); widgetTimer = null;
    if (!on) return;
    drawCal(); drawWidgetClock(); drawStats(); drawFocus();
    let n = 0; widgetTimer = setInterval(() => { drawWidgetClock(); if (++n % 3 === 0) drawStats(); drawFocus(); }, 1000);
  }

  // ---------- Focus mode ----------
  function drawFocus() {
    const on = X.isFocus(state.focusUntil, Date.now());
    $('focus-state').textContent = on ? 'On until ' + new Date(state.focusUntil).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Off';
    document.body.classList.toggle('focus-on', on);
  }
  const setFocus = (min) => { state = { ...state, focusUntil: X.focusEnd(min, Date.now()) }; persist().then(() => { drawFocus(); say(min ? `Focus mode on for ${min} minutes. Notifications are quiet.` : 'Focus mode off.'); }); };
  for (const b of document.querySelectorAll('[data-focus]')) b.onclick = () => setFocus(Number(b.dataset.focus));
  setInterval(drawFocus, 30000);

  // ---------- Grid snap ----------
  function drawGrid() {
    const [cols, rows] = $('grid-size').value.split('x').map(Number);
    const g = $('grid-pick'); g.style.gridTemplateColumns = `repeat(${cols}, 1fr)`; g.style.gridTemplateRows = `repeat(${rows}, 1fr)`;
    const cells = [];
    for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
      const b = el('button'); b.title = `Column ${col + 1}, row ${row + 1}`; b.setAttribute('aria-label', b.title);
      b.onclick = () => S.snapGrid({ cols, rows, col, row, spanC: 1, spanR: 1 }).catch((e) => say(cleanErr(e)));
      cells.push(b);
    }
    g.replaceChildren(...cells);
  }
  $('grid-size').onchange = drawGrid;

  // ---------- Window layouts ----------
  function drawLayouts() {
    $('lay-list').replaceChildren(...Object.entries(state.layouts || {}).map(([name, wins]) => {
      const wrap = el('span');
      const b = el('button', 'btn', `${name} (${wins.length})`); b.title = 'Restore';
      b.onclick = () => S.restoreLayout(name).then((n) => say(`Moved ${n} window(s).`)).catch((e) => say(cleanErr(e)));
      const x = el('button', 'btn', '×'); x.title = 'Delete layout'; x.setAttribute('aria-label', 'Delete ' + name);
      x.onclick = () => S.deleteLayout(name).catch((e) => say(cleanErr(e)));
      wrap.append(b, x); return wrap;
    }));
    if (!Object.keys(state.layouts || {}).length) $('lay-list').replaceChildren(el('span', '', 'No saved layouts yet.'));
  }
  $('lay-save').onclick = () => {
    const name = $('lay-name').value.trim() || 'Layout ' + (Object.keys(state.layouts || {}).length + 1);
    S.saveLayout(name).then((n) => { say(`Saved ${n} window(s) as "${name}".`); $('lay-name').value = ''; }).catch((e) => say(cleanErr(e)));
  };

  // ---------- Hot corners, game mode, backup ----------
  const CORNER_LABEL = { none: 'Nothing', start: 'Start menu', launcher: 'Launcher', view: 'Task view', showdesk: 'Show desktop', widgets: 'Widgets' };
  for (const s of document.querySelectorAll('select.hc')) {
    s.replaceChildren(...X.CORNER_ACTIONS.map((a) => { const o = el('option', '', CORNER_LABEL[a]); o.value = a; return o; }));
    s.onchange = () => { state = { ...state, hotCorners: { ...state.hotCorners, [s.id.slice(3)]: s.value } }; persist(); };
  }
  $('game-on').onchange = () => { state = { ...state, gameMode: $('game-on').checked }; persist().then(() => say(state.gameMode ? 'Game mode on: only Ctrl+Alt+Space stays active.' : 'Game mode off.')); };
  $('bk-export').onclick = () => S.exportBackup().then((ok) => ok && say('Backup saved.')).catch((e) => say(cleanErr(e)));
  $('bk-import').onclick = () => S.importBackup().then((s) => { if (s) say('Settings restored.'); }).catch((e) => say(cleanErr(e)));
  function drawSettings4() {
    for (const c of X.CORNERS) $('hc-' + c).value = (state.hotCorners || {})[c] || 'none';
    $('game-on').checked = !!state.gameMode;
  }

  // ---------- Welcome tour ----------
  let tourAt = 0;
  function drawTour() {
    if (tourAt >= X.TOUR.length) { $('tour').classList.add('hidden'); if (!state.onboarded) { state = { ...state, onboarded: true }; persist(); } return; }
    const t = X.TOUR[tourAt];
    $('tour').classList.remove('hidden');
    $('tour-title').textContent = t.title; $('tour-body').textContent = t.body;
    $('tour-dots').textContent = `${tourAt + 1} of ${X.TOUR.length}`;
    $('tour-back').disabled = tourAt === 0; $('tour-next').textContent = tourAt === X.TOUR.length - 1 ? 'Done' : 'Next';
    $('tour-next').focus();
  }
  const startTour = () => { tourAt = 0; drawTour(); };
  $('tour-next').onclick = () => { tourAt = X.tourStep(tourAt, 'next'); drawTour(); };
  $('tour-back').onclick = () => { tourAt = X.tourStep(tourAt, 'back'); drawTour(); };
  $('tour-skip').onclick = () => { tourAt = X.tourStep(tourAt, 'skip'); drawTour(); };
  $('tour-again').onclick = () => { show('apps'); startTour(); };
  $('tour').addEventListener('keydown', (e) => { if (e.key === 'Escape') { tourAt = X.TOUR.length; drawTour(); } });

  // ---------- Hooks into renderer.js ----------
  const prevTab = window.onTabShown;
  window.onTabShown = (tab) => {
    if (prevTab) prevTab(tab);
    widgetsOn(tab === 'widgets');
    if (tab === 'tools') { drawGrid(); drawLayouts(); }
    if (tab === 'settings') drawSettings4();
  };
  window.onMenuCommand2 = (kind, arg) => {
    if (kind === 'focus') { show('widgets'); setFocus(Number(arg)); }
    if (kind === 'tour') { show('apps'); startTour(); }
  };
  S.onSettingsChanged(() => { drawSettings4(); drawLayouts(); drawFocus(); });
  // First run: wait for settings to load, then show the tour once.
  S.getSettings().then((s) => { if (s && !s.onboarded && !navigator.webdriver) setTimeout(startTour, 600); drawFocus(); }).catch(() => {});
})();
