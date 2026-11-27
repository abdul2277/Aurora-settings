// Start menu batches 5 and 6: glass settings with live preview, effects, theme from image, plugin gallery,
// smart suggestions, to-dos, habits, pomodoro, cleaner, disks, network test, quick note, shortcut sheet.
// Shares `state`, `persist`, `$`, `el`, `say`, `show`, `ITEMS`, `launch` with renderer.js.
/* global AuroraGlass, AuroraLife, state, persist, $, el, say, show, ITEMS, launch */
(() => {
  const G = AuroraGlass; const LF = AuroraLife; const S = window.shell;
  const clean = (e) => (e && e.message ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  const mb = (n) => (n / 1024 ** 2 >= 1024 ? (n / 1024 ** 3).toFixed(1) + ' GB' : (n / 1024 ** 2).toFixed(1) + ' MB');

  // ---------- Glass and effects ----------
  let styles = [];
  function drawGlass() {
    const g = state.glass || G.DEFAULT;
    $('glass-styles').replaceChildren(...styles.map((s) => {
      const b = el('button', 'chip', s.label); b.setAttribute('aria-pressed', String(g.style === s.id));
      if (g.style === s.id) { b.style.background = 'var(--accent)'; b.style.color = 'var(--bg)'; }
      b.onclick = () => setGlass({ style: s.id }); return b;
    }));
    $('gl-int').value = g.intensity; $('gl-blur').value = g.blur; $('gl-tint').value = g.tint; $('gl-low').checked = g.lowPower;
    const fx = state.fx || {};
    $('fx-anim').checked = fx.animations !== false; $('fx-acc').checked = !!fx.animatedAccent; $('fx-snd').checked = !!fx.sounds;
  }
  const setGlass = (patch) => { state = { ...state, glass: { ...state.glass, ...patch } }; preview(); persist(); };
  // Live preview while dragging a slider, saved when it is let go.
  function preview() { if (window.auroraGlassApply) window.auroraGlassApply(); const theme = { ...(window.__presets || {})[state.theme], ...state.custom }; if (theme.panel) for (const [k, v] of Object.entries(G.glassVars(theme, state.glass))) document.documentElement.style.setProperty(k, v); }
  for (const [id, key] of [['gl-int', 'intensity'], ['gl-blur', 'blur'], ['gl-tint', 'tint']]) {
    $(id).oninput = () => { state = { ...state, glass: { ...state.glass, [key]: Number($(id).value) } }; preview(); };
    $(id).onchange = () => persist();
  }
  $('gl-low').onchange = () => setGlass({ lowPower: $('gl-low').checked });
  const setFx = (k, v) => { state = { ...state, fx: { ...state.fx, [k]: v } }; persist(); };
  $('fx-anim').onchange = () => setFx('animations', $('fx-anim').checked);
  $('fx-acc').onchange = () => setFx('animatedAccent', $('fx-acc').checked);
  $('fx-snd').onchange = () => { setFx('sounds', $('fx-snd').checked); setTimeout(() => window.auroraSound && window.auroraSound('done'), 200); };
  $('img-theme').onclick = () => S.themeFromImage().then((c) => c && say('Theme made from your picture.')).catch((e) => say(clean(e)));

  // ---------- Plugin gallery ----------
  async function drawPlugins() {
    const list = await S.pluginList().catch(() => []);
    $('plugins').replaceChildren(...list.map((p) => {
      const row = el('div', 'plug'); const info = el('span', '', p.name); info.append(el('small', '', `${p.desc} (${p.commands} commands)`));
      const b = el('button', 'btn', p.installed ? 'Remove' : 'Add');
      b.onclick = () => (p.installed ? S.pluginRemove(p.file) : S.pluginInstall(p.file)).then(() => { say(p.installed ? `${p.name} removed` : `${p.name} added to the launcher`); drawPlugins(); }).catch((e) => say(clean(e)));
      row.append(info, b); return row;
    }));
  }

  // ---------- Smart suggestions ----------
  function drawSuggestions() {
    const ids = LF.suggestions(state.usage, new Date().getHours(), 4);
    const items = ids.map((id) => ITEMS.find((i) => i.id === id)).filter(Boolean);
    if (!items.length || $('q').value.trim()) { $('suggest-row').replaceChildren(); return; }
    $('suggest-row').replaceChildren(el('span', '', 'Suggested:'), ...items.map((it) => { const b = el('button', 'chip', it.name); b.onclick = () => launch(it.id); return b; }));
  }
  $('q').addEventListener('input', drawSuggestions);

  // ---------- To-dos ----------
  function drawTodos() {
    const todos = state.todos || [];
    $('todo-list').replaceChildren(...todos.map((t) => {
      const row = el('div', 'todo' + (t.done ? ' done' : ''));
      const cb = el('input'); cb.type = 'checkbox'; cb.checked = t.done; cb.setAttribute('aria-label', 'Done: ' + t.text);
      cb.onchange = () => { state = { ...state, todos: state.todos.map((x) => (x.id === t.id ? { ...x, done: cb.checked } : x)) }; persist(); if (cb.checked && window.auroraSound) window.auroraSound('done'); };
      const del = el('button', '', '×'); del.title = 'Delete'; del.setAttribute('aria-label', 'Delete ' + t.text);
      del.onclick = () => { state = { ...state, todos: state.todos.filter((x) => x.id !== t.id) }; persist(); };
      row.append(cb, el('span', '', t.text), el('span', 'due', t.due ? new Date(t.due).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : ''), del);
      return row;
    }));
    if (!todos.length) $('todo-list').replaceChildren(el('div', '', 'Nothing to do.'));
  }
  $('todo-in').onkeydown = (e) => {
    if (e.key !== 'Enter' || !$('todo-in').value.trim()) return;
    const { text, due } = LF.parseTodo($('todo-in').value);
    if (!text) return;
    state = { ...state, todos: [...(state.todos || []), LF.newTodo(text, due)] }; $('todo-in').value = '';
    persist().then(() => due && say('Reminder set for ' + new Date(due).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })));
  };

  // ---------- Habits ----------
  function drawHabits() {
    const today = LF.dayKey(new Date()); const days = LF.lastDays(today, 7);
    $('habit-days').textContent = 'last 7 days';
    $('habit-list').replaceChildren(...(state.habits || []).map((h, i) => {
      const row = el('div', 'habit'); row.append(el('span', '', h.name));
      for (const d of days) {
        const b = el('button', h.days.includes(d) ? 'on' : ''); b.title = d; b.setAttribute('aria-label', `${h.name} on ${d}`); b.setAttribute('aria-pressed', String(h.days.includes(d)));
        b.onclick = () => { const habits = state.habits.slice(); habits[i] = LF.toggleHabitDay(h, d); state = { ...state, habits }; persist(); };
        row.append(b);
      }
      row.append(el('span', '', `\u{1F525}${LF.streak(h.days, today)}`)); return row;
    }));
  }
  $('habit-add').onclick = () => { const name = $('habit-in').value.trim(); if (!name) return; state = { ...state, habits: [...(state.habits || []), { name, days: [] }] }; $('habit-in').value = ''; persist(); };

  // ---------- Pomodoro (uses the timer card) ----------
  let pomoN = -1; let pomoTimer = null; let pomoEnd = 0;
  function pomoNext() {
    pomoN++; const p = LF.pomodoroPhase(pomoN); pomoEnd = Date.now() + p.minutes * 60000;
    $('pomo-state').textContent = `${p.label} · ${p.minutes} min`; $('pomo').textContent = 'Stop pomodoro';
    clearInterval(pomoTimer);
    pomoTimer = setInterval(() => {
      const left = Math.max(0, pomoEnd - Date.now()); const m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000);
      $('tm-out').textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      if (!left) { S.notify(p.kind === 'work' ? 'Time for a break' : 'Back to focus', LF.pomodoroPhase(pomoN + 1).label); if (window.auroraSound) window.auroraSound('done'); pomoNext(); }
    }, 250);
  }
  $('pomo').onclick = () => {
    if (pomoTimer) { clearInterval(pomoTimer); pomoTimer = null; pomoN = -1; $('pomo').textContent = 'Pomodoro'; $('pomo-state').textContent = ''; $('tm-out').textContent = '00:00'; return; }
    pomoNext();
  };

  // ---------- Cleaner, disks, network, quick note, shortcuts ----------
  const cleanInfo = () => S.cleanScan().then((r) => { $('clean-info').textContent = `${r.count} old temp files, ${mb(r.bytes)}`; }).catch(() => { $('clean-info').textContent = 'n/a'; });
  $('clean-scan').onclick = cleanInfo;
  $('clean-run').onclick = () => S.cleanRun().then((r) => { if (r) { say(`Removed ${r.removed} files, freed ${mb(r.bytes)}.`); cleanInfo(); } }).catch((e) => say(clean(e)));
  async function drawDisks() {
    const disks = await S.diskList().catch(() => []);
    $('disks').replaceChildren(...disks.map((d) => {
      const wrap = el('div'); const row = el('div', 'row'); row.append(el('span', '', d.name), el('span', '', `${mb(d.free)} free of ${mb(d.total)}`));
      const meter = el('div', 'meter'); const bar = el('i'); bar.style.width = d.pct + '%'; meter.append(bar);
      wrap.append(row, meter); return wrap;
    }));
  }
  $('ping').onclick = () => { $('ping-out').textContent = 'Testing...'; S.ping().then((r) => { $('ping-out').textContent = r.ms === null ? 'Offline' : `${r.ms} ms`; }).catch(() => { $('ping-out').textContent = 'Offline'; }); };
  $('quick-note').onclick = () => S.openCapture();
  async function openCheat() {
    const rows = await S.cheatSheet().catch(() => []);
    $('cheat-table').replaceChildren(...rows.map(([what, key]) => { const tr = el('tr'); tr.append(el('td', '', what), el('td', '', key)); return tr; }));
    $('cheat').classList.remove('hidden'); $('cheat-close').focus();
  }
  $('cheat-open').onclick = openCheat;
  $('cheat-close').onclick = () => $('cheat').classList.add('hidden');
  $('cheat').addEventListener('keydown', (e) => { if (e.key === 'Escape') $('cheat').classList.add('hidden'); });
  document.addEventListener('keydown', (e) => { if (e.key === '?' && document.activeElement && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) openCheat(); });

  // ---------- Hooks ----------
  const prevTab = window.onTabShown;
  window.onTabShown = (tab) => {
    if (prevTab) prevTab(tab);
    if (tab === 'settings') drawGlass();                // the extension store (menu-extra6.js) draws #plugins
    if (tab === 'widgets') { drawTodos(); drawHabits(); }
    if (tab === 'tools') { drawDisks(); cleanInfo(); }
    if (tab === 'apps') drawSuggestions();
  };
  const prevCmd = window.onMenuCommand2;
  window.onMenuCommand2 = (kind, arg) => { if (prevCmd) prevCmd(kind, arg); if (kind === 'tab' && arg === 'cheat') { show('apps'); openCheat(); } };
  S.onSettingsChanged(() => { drawTodos(); drawHabits(); drawSuggestions(); if (!$('settings').classList.contains('hidden')) drawGlass(); });
  S.glassStyles().then((s) => { styles = s; }).catch(() => {});
  S.getPresets().then((p) => { window.__presets = p; }).catch(() => {});
  setTimeout(drawSuggestions, 800);
  S.onMenuShown(drawSuggestions);
})();
