// Start menu batch 9: layout styles, start-up options, launcher extras (quick links, aliases, command hotkeys,
// scripts, library), extension store, optional AI, sync, and the Windows 7 style side panel.
// Shares `state`, `persist`, `$`, `el`, `say`, `show` with renderer.js.
/* global AuroraB9, state, persist, $, el, say, show */
(() => {
  const B9 = AuroraB9; const S = window.shell;
  const clean = (e) => (e && e.message ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

  // ---------- Layout ----------
  function applyLayout() {
    const L = state.layout || B9.LAYOUT_DEFAULT;
    for (const m of B9.MENU_STYLES) document.body.classList.toggle('menu-' + m, L.menuStyle === m);
    for (const s of ['small', 'medium', 'large']) document.body.classList.toggle('icons-' + s, L.iconSize === s);
  }
  function drawLayout() {
    const L = state.layout || B9.LAYOUT_DEFAULT;
    $('ly-menu').value = L.menuStyle; $('ly-icons').value = L.iconSize; $('ly-labels').value = L.labels; $('ly-group').value = L.grouping;
    $('ly-float').checked = L.floatingBar; $('ly-dock').checked = L.dockWindow; $('ly-dockpos').value = L.dockPosition; $('ly-docks').value = L.docks; $('ly-ind').checked = L.indicators;
  }
  const setLayout = (patch) => { state = { ...state, layout: { ...state.layout, ...patch } }; applyLayout(); persist(); };
  $('ly-menu').onchange = () => setLayout({ menuStyle: $('ly-menu').value });
  $('ly-icons').onchange = () => setLayout({ iconSize: $('ly-icons').value });
  $('ly-labels').onchange = () => setLayout({ labels: $('ly-labels').value });
  $('ly-group').onchange = () => setLayout({ grouping: $('ly-group').value });
  $('ly-float').onchange = () => setLayout({ floatingBar: $('ly-float').checked });
  $('ly-dock').onchange = () => setLayout({ dockWindow: $('ly-dock').checked });
  $('ly-dockpos').onchange = () => setLayout({ dockPosition: $('ly-dockpos').value });
  $('ly-docks').onchange = () => setLayout({ docks: $('ly-docks').value });
  $('ly-ind').onchange = () => setLayout({ indicators: $('ly-ind').checked });
  // Windows 7 style side panel.
  for (const b of document.querySelectorAll('#w7side [data-place]')) b.onclick = () => S.sysCommand('sys:' + b.dataset.place).catch((e) => say(clean(e)));
  for (const b of document.querySelectorAll('#w7side [data-tab]')) b.onclick = () => show(b.dataset.tab);
  for (const b of document.querySelectorAll('#w7side [data-sys]')) b.onclick = () => S.sysCommand('sys:' + b.dataset.sys).catch((e) => say(clean(e)));

  // ---------- Start-up ----------
  const MOD_LABEL = { launcher: 'Launcher', bars: 'Other-display taskbars', dock: 'Edge dock', groups: 'Desktop groups', corners: 'Hot corners', clipboard: 'Clipboard history', shelf: 'Open the shelf at start' };
  async function drawStartup() {
    const st = state.startup || B9.STARTUP_DEFAULT;
    $('st-win').checked = st.withWindows; $('st-menu').checked = st.openMenuOnStart; $('st-launch').checked = st.launcherAlways; $('st-crash').checked = st.restartOnCrash;
    $('st-mods').replaceChildren(...B9.MODULES.map((m) => {
      const b = el('button', 'chip', MOD_LABEL[m]); b.setAttribute('aria-pressed', String(st.modules[m]));
      if (st.modules[m]) { b.style.background = 'var(--accent)'; b.style.color = 'var(--bg)'; }
      b.onclick = () => setStartup({ modules: { ...st.modules, [m]: !st.modules[m] } }); return b;
    }));
    const s = await S.startupStatus().catch(() => null);
    $('st-win').disabled = !!(s && s.embedded);
    $('st-note').textContent = s && s.embedded ? 'Inside Aurora Settings: use its "Start with Aurora Settings" option instead.' : s && s.openAtLogin ? `Registered to start with Windows: ${s.path}` : '';
  }
  const setStartup = (patch) => { state = { ...state, startup: { ...state.startup, ...patch } }; persist().then(drawStartup); };
  $('st-win').onchange = () => setStartup({ withWindows: $('st-win').checked });
  $('st-menu').onchange = () => setStartup({ openMenuOnStart: $('st-menu').checked });
  $('st-launch').onchange = () => setStartup({ launcherAlways: $('st-launch').checked });
  $('st-crash').onchange = () => setStartup({ restartOnCrash: $('st-crash').checked });

  // ---------- Launcher extras ----------
  function drawExtras() {
    const busy = (id) => document.activeElement === $(id);
    if (!busy('qlinks')) $('qlinks').value = (state.quickLinks || []).map((q) => `${q.keyword} | ${q.name} | ${q.url}`).join('\n');
    if (!busy('aliases')) $('aliases').value = Object.entries(state.aliases || {}).map(([a, t]) => `${a} = ${t}`).join('\n');
    if (!busy('cmdkeys')) $('cmdkeys').value = Object.entries(state.commandHotkeys || {}).map(([k, t]) => `${k.replace(/Control/g, 'Ctrl')} = ${t}`).join('\n');
  }
  const lines = (id) => $(id).value.split('\n').map((l) => /^\s*(.+?)\s*=\s*(\S+)\s*$/.exec(l)).filter(Boolean);
  $('qlinks').onchange = () => { state = { ...state, quickLinks: B9.parseQuickLinkLines($('qlinks').value) }; persist().then(() => say(`${state.quickLinks.length} quick link(s) saved. Only https links are kept.`)); };
  $('aliases').onchange = () => { state = { ...state, aliases: Object.fromEntries(lines('aliases').map((m) => [m[1], m[2]])) }; persist().then(() => say(`${Object.keys(state.aliases).length} alias(es) saved.`)); };
  $('cmdkeys').onchange = () => {
    state = { ...state, commandHotkeys: Object.fromEntries(lines('cmdkeys').map((m) => [m[1], m[2]])) };
    persist().then(() => S.getHotkeys()).then((h) => { const bad = Object.keys(state.commandHotkeys).filter((k) => (h.failed || []).includes(k)); say(`${Object.keys(state.commandHotkeys).length} hotkey(s) saved.` + (bad.length ? ` Already taken: ${bad.join(', ')}.` : '')); }).catch(() => {});
  };
  $('scripts-folder').onclick = () => S.scriptsFolder();
  $('ext-docs').onclick = () => S.extDocs();
  $('lib-export').onclick = () => S.libraryExport().then((ok) => ok && say('Library saved.')).catch((e) => say(clean(e)));
  $('lib-import').onclick = () => S.libraryImport().then((ok) => ok && say('Library imported and merged.')).catch((e) => say(clean(e)));

  // ---------- Extension store (local registry) ----------
  async function drawStore() {
    const list = await S.pluginList().catch(() => []);
    const shown = B9.storeSearch(list, $('store-q').value, $('store-cat').value);
    $('plugins').replaceChildren(...shown.map((p) => {
      const row = el('div', 'plug'); const info = el('span', '', `${p.name} · ${p.category}`); info.append(el('small', '', `${p.desc} (${p.commands} commands)`));
      const b = el('button', 'btn', p.installed ? 'Remove' : 'Add');
      b.onclick = () => (p.installed ? S.pluginRemove(p.file) : S.pluginInstall(p.file)).then(() => { say(p.installed ? `${p.name} removed` : `${p.name} added to the launcher`); drawStore(); }).catch((e) => say(clean(e)));
      row.append(info, b); return row;
    }));
    if (!shown.length) $('plugins').replaceChildren(el('div', '', 'No extensions match.'));
  }
  $('store-q').oninput = drawStore; $('store-cat').onchange = drawStore;

  // ---------- AI (optional) ----------
  async function drawAi() {
    const a = await S.aiStatus().catch(() => null); if (!a) return;
    $('ai-on').checked = a.enabled; $('ai-prov').value = a.provider;
    if (document.activeElement !== $('ai-url')) $('ai-url').value = a.baseUrl;
    if (document.activeElement !== $('ai-model')) $('ai-model').value = a.model;
    $('ai-state').textContent = a.provider === 'ollama' ? 'Local model: nothing leaves this PC. No key needed.'
      : a.hasKey ? `Key saved (encrypted for your Windows account). Requests go only to ${a.baseUrl}.` : 'No key saved yet. AI commands need your own key for this service.';
  }
  const setAi = (patch) => { state = { ...state, ai: { ...state.ai, ...patch } }; persist().then(drawAi); };
  $('ai-on').onchange = () => setAi({ enabled: $('ai-on').checked });
  $('ai-prov').onchange = () => setAi({ provider: $('ai-prov').value, baseUrl: $('ai-prov').value === 'ollama' ? 'http://localhost:11434' : 'https://api.openai.com/v1', model: $('ai-prov').value === 'ollama' ? 'llama3.2' : 'gpt-4o-mini' });
  $('ai-url').onchange = () => setAi({ baseUrl: $('ai-url').value.trim() });
  $('ai-model').onchange = () => setAi({ model: $('ai-model').value.trim() });
  $('ai-save').onclick = () => { const k = $('ai-key').value; $('ai-key').value = ''; S.aiSetKey(k).then(() => { say('Key saved.'); drawAi(); }).catch((e) => say(clean(e))); };
  $('ai-clear').onclick = () => S.aiSetKey('').then(() => { say('Key removed.'); drawAi(); });

  // ---------- Sync ----------
  function drawSync() {
    const s = state.sync || {};
    $('sync-state').textContent = s.enabled ? `On: ${s.folder}` : s.folder ? `Off (folder: ${s.folder})` : 'Off';
  }
  $('sync-choose').onclick = () => S.syncChoose().then((p) => { if (p) say('Sync is on. Settings are saved to that folder after each change.'); }).catch((e) => say(clean(e)));
  $('sync-pull').onclick = () => S.syncPull().then((at) => { if (at) say('Synced settings loaded.'); }).catch((e) => say(clean(e)));
  $('sync-off').onclick = () => S.syncOff().then(() => say('Sync is off.'));

  // ---------- Hooks ----------
  const prevTab = window.onTabShown;
  window.onTabShown = (tab) => {
    if (prevTab) prevTab(tab);
    if (tab === 'settings') { drawLayout(); drawStartup(); drawExtras(); drawStore(); drawAi(); drawSync(); }
  };
  S.onSettingsChanged(() => { applyLayout(); if (!$('settings').classList.contains('hidden')) { drawLayout(); drawExtras(); drawSync(); } });
  S.getSettings().then((s) => { if (s) { state = s; applyLayout(); } }).catch(() => {});
})();
