// Start menu batch 3: Tools tab (timer, stopwatch, volume, desktops, weather), Files tab,
// taskbar window previews, and launcher / clipboard / snippets / weather / display settings.
// Shares `state`, `persist`, `$`, `el`, `say` and `show` with renderer.js (loaded before this file).
/* global AuroraTools, state, persist, $, el, say, show */
(() => {
  const T = AuroraTools; const S = window.shell;

  // ---------- Timer ----------
  let timerEnd = 0; let timerTick = null;
  function startTimer(ms) {
    if (!ms) return say('Use a time like 5m, 90, or 1:30');
    timerEnd = Date.now() + ms; clearInterval(timerTick);
    timerTick = setInterval(() => {
      const left = T.remaining(timerEnd, Date.now());
      $('tm-out').textContent = T.formatDuration(left);
      if (!left) { clearInterval(timerTick); timerTick = null; S.notify('Timer done', T.formatDuration(ms) + ' is up'); }
    }, 250);
    $('tm-out').textContent = T.formatDuration(ms);
  }
  $('tm-start').onclick = () => startTimer(T.parseDuration($('tm-in').value));
  $('tm-in').onkeydown = (e) => { if (e.key === 'Enter') startTimer(T.parseDuration($('tm-in').value)); };
  $('tm-stop').onclick = () => { clearInterval(timerTick); timerTick = null; $('tm-out').textContent = '00:00'; };
  for (const b of document.querySelectorAll('[data-min]')) b.onclick = () => startTimer(Number(b.dataset.min) * 60000);

  // ---------- Stopwatch ----------
  let sw = T.stopwatch.create(); let swTick = null;
  const swDraw = () => {
    $('sw-out').textContent = T.formatDuration(T.stopwatch.now(sw, Date.now()), true);
    $('sw-go').textContent = sw.running ? 'Pause' : 'Start';
    $('laps').replaceChildren(...sw.laps.map((l, i) => el('div', '', `Lap ${sw.laps.length - i}: ${T.formatDuration(l, true)}`)));
  };
  $('sw-go').onclick = () => { sw = T.stopwatch.toggle(sw, Date.now()); clearInterval(swTick); if (sw.running) swTick = setInterval(swDraw, 100); swDraw(); };
  $('sw-lap').onclick = () => { sw = T.stopwatch.lap(sw, Date.now()); swDraw(); };
  $('sw-reset').onclick = () => { clearInterval(swTick); sw = T.stopwatch.reset(); swDraw(); };

  // ---------- Volume and desktops ----------
  let vol = null;
  const volDraw = (v) => { if (!v) { $('vol-val').textContent = 'n/a'; return; } vol = v; $('vol').value = v.volume; $('vol-val').textContent = v.muted ? 'Muted' : v.volume + '%'; $('vol-mute').textContent = v.muted ? 'Unmute' : 'Mute'; };
  const volLoad = () => S.getVolume().then(volDraw).catch(() => volDraw(null));
  $('vol').oninput = () => { $('vol-val').textContent = $('vol').value + '%'; };
  $('vol').onchange = () => S.setVolume(Number($('vol').value)).then((v) => v && volDraw(v)).catch((e) => say(e.message));
  $('vol-mute').onclick = () => S.setMute(!(vol && vol.muted)).then((v) => v && volDraw(v)).catch((e) => say(e.message));
  for (const b of document.querySelectorAll('[data-desk]')) b.onclick = () => S.desktop(b.dataset.desk).catch((e) => say(e.message));
  $('open-launcher').onclick = () => S.openLauncher();

  // ---------- Weather ----------
  function weatherLoad() {
    if (!state.weather || !state.weather.enabled || !state.weather.city) { $('wx-out').textContent = 'Turn on weather in Settings.'; $('wx-place').textContent = ''; return; }
    $('wx-out').textContent = 'Loading...';
    S.getWeather().then((w) => {
      if (!w) return;
      $('wx-place').textContent = w.place;
      $('wx-out').textContent = `${w.temp}°${w.unit}, ${w.text}` + (w.high !== null ? ` · high ${w.high}° low ${w.low}°` : '') + (w.wind !== null ? ` · wind ${w.wind} km/h` : '');
    }).catch((e) => { $('wx-out').textContent = 'Weather unavailable: ' + (e.message || e).toString().replace(/^Error invoking remote method '[^']+': (Error: )?/, ''); });
  }

  // ---------- Commands sent from the launcher ----------
  S.onMenuCommand((id) => {
    const [kind, arg] = id.split(':');
    if (kind === 'tab') show(arg);
    if (kind === 'timer') { show('tools'); startTimer(Number(arg) * 60000); }
    if (window.onMenuCommand2) window.onMenuCommand2(kind, arg);
  });

  // ---------- Taskbar window previews ----------
  let prevTimer = null;
  window.showPreview = (anchor, ws) => {
    clearTimeout(prevTimer);
    prevTimer = setTimeout(async () => {
      const w = ws[0]; const data = await S.windowPreview(w.title).catch(() => null);
      const box = $('preview'); box.replaceChildren();
      if (data) { const img = new Image(); img.src = data; img.alt = ''; box.append(img); }
      for (const x of ws.slice(0, 4)) box.append(el('div', '', x.title));
      box.classList.remove('hidden');
      const r = anchor.getBoundingClientRect(); const b = box.getBoundingClientRect();
      box.style.left = Math.max(4, Math.min(r.left, innerWidth - b.width - 4)) + 'px';
      box.style.top = Math.max(4, r.top - b.height - 6) + 'px';
    }, 350);
  };
  window.hidePreview = () => { clearTimeout(prevTimer); $('preview').classList.add('hidden'); };

  // ---------- Files ----------
  let cwd = null; let selected = null; let clip = null;               // clip = { path, cut }
  const fmtDate = (ms) => (ms ? new Date(ms).toLocaleDateString() : '');
  const fsErr = (e) => say((e && e.message ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
  async function drawSide() {
    const quick = await S.files.quick().catch(() => []);
    const favs = (state.fileFavorites || []).map((p) => ({ name: '\u2605 ' + p.split('\\').filter(Boolean).pop(), path: p }));
    $('files-side').replaceChildren(...[...favs, ...quick].map((q) => { const b = el('button', '', q.name); b.title = q.path; b.onclick = () => openDir(q.path); return b; }));
    if (!cwd && quick.length) openDir(quick[0].path);
  }
  function drawPath() {
    const parts = cwd.split('\\').filter(Boolean); const crumbs = [];
    parts.forEach((p, i) => { const b = el('button', '', p); const target = parts.slice(0, i + 1).join('\\') + (i === 0 ? '\\' : ''); b.onclick = () => openDir(target); crumbs.push(b, el('span', '', '\u203a')); });
    crumbs.pop(); $('files-path').replaceChildren(...crumbs);
  }
  function drawEntries(list) {
    $('files-list').replaceChildren(...list.map((f) => {
      const li = el('li', selected === f.path ? 'sel' : '');
      li.append(el('span', '', (f.dir ? '\u{1F4C1} ' : '') + f.name), el('span', 'pin', f.dir ? fmtDate(f.mtime) : sizeText(f.size)));
      li.onclick = () => select(f, li);
      li.ondblclick = () => (f.dir ? openDir(f.path) : S.files.open(f.path).catch(fsErr));
      return li;
    }));
    if (!list.length) $('files-list').replaceChildren(el('li', 'head', 'Empty'));
  }
  const sizeText = (n) => { const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; let v = n; while (v >= 1024 && i < 4) { v /= 1024; i++; } return i ? v.toFixed(v < 10 ? 1 : 0) + ' ' + u[i] : n + ' B'; };
  async function openDir(p) {
    try { const list = await S.files.list(p); cwd = p; selected = null; $('files-q').value = ''; drawPath(); drawEntries(list); $('files-prev').classList.add('hidden'); }
    catch (e) { fsErr(e); }
  }
  async function select(f, li) {
    selected = f.path;
    for (const x of $('files-list').children) x.classList.toggle('sel', x === li);
    const box = $('files-prev'); box.classList.remove('hidden'); box.textContent = '...';
    const p = await S.files.preview(f.path).catch(() => null);
    box.replaceChildren();
    if (!p) box.textContent = 'No preview';
    else if (p.kind === 'image') { const img = new Image(); img.src = p.data; img.alt = f.name; box.append(img); }
    else if (p.kind === 'text') box.textContent = p.text;
    else if (p.kind === 'folder') box.textContent = `Folder with ${p.items} items`;
    else box.textContent = `${f.name} · ${sizeText(p.size)}`;
  }
  $('files-up').onclick = () => { if (!cwd) return; const parent = cwd.replace(/\\[^\\]+\\?$/, '') || cwd; openDir(/^[a-z]:$/i.test(parent) ? parent + '\\' : parent); };
  let searchTimer = null;
  $('files-q').oninput = () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(async () => {
      const q = $('files-q').value.trim();
      if (!q) return openDir(cwd);
      const hits = await S.files.search(cwd, q).catch(() => []);
      drawEntries(hits.map((h) => ({ ...h, size: 0, mtime: 0 })));
    }, 300);
  };
  let nameMode = null;                                                // 'new' | 'rename'
  const askName = (mode, initial) => { nameMode = mode; $('files-name').value = initial || ''; $('files-name').classList.remove('hidden'); $('files-name').focus(); $('files-name').select(); };
  $('files-new').onclick = () => cwd && askName('new', 'New folder');
  $('files-name').onkeydown = async (e) => {
    if (e.key === 'Escape') { $('files-name').classList.add('hidden'); return; }
    if (e.key !== 'Enter') return;
    const name = $('files-name').value.trim(); $('files-name').classList.add('hidden');
    try {
      if (nameMode === 'new') await S.files.mkdir(cwd, name);
      if (nameMode === 'rename' && selected) await S.files.rename(selected, name);
      openDir(cwd);
    } catch (err) { fsErr(err); }
  };
  for (const b of document.querySelectorAll('[data-fa]')) b.onclick = async () => {
    const a = b.dataset.fa;
    try {
      if (a === 'paste') {
        if (!clip || !cwd) return say('Copy or cut something first');
        const r = clip.cut ? await S.files.move(clip.path, cwd) : await S.files.copy(clip.path, cwd);
        if (r) { if (clip.cut) clip = null; say('Done'); openDir(cwd); }
        return;
      }
      if (!selected) return say('Select a file or folder first');
      if (a === 'open') await S.files.open(selected);
      if (a === 'reveal') await S.files.reveal(selected);
      if (a === 'rename') askName('rename', selected.split('\\').pop());
      if (a === 'copy' || a === 'cut') { clip = { path: selected, cut: a === 'cut' }; say((a === 'cut' ? 'Cut ' : 'Copied ') + selected.split('\\').pop() + '. Open a folder and press Paste.'); }
      if (a === 'trash') { if (await S.files.trash(selected)) { say('Moved to Recycle Bin'); openDir(cwd); } }
      if (a === 'fav') {
        const favs = state.fileFavorites || [];
        const next = favs.includes(selected) ? favs.filter((x) => x !== selected) : [...favs, selected];
        state = { ...state, fileFavorites: next }; await persist(); drawSide();
      }
    } catch (e) { fsErr(e); }
  };

  // ---------- Settings for batch 3 ----------
  function drawSettings() {
    $('clip-on').checked = !!state.clipboardHistory;
    $('wx-on').checked = !!(state.weather && state.weather.enabled);
    if (document.activeElement !== $('wx-city')) $('wx-city').value = (state.weather && state.weather.city) || '';
    $('wx-unit').value = (state.weather && state.weather.unit) || 'c';
    $('bars-on').checked = !!state.barsOnAllDisplays;
    if (document.activeElement !== $('snips')) $('snips').value = (state.snippets || []).map((s) => `${s.keyword} = ${s.text.replace(/\n/g, '\\n')}`).join('\n');
  }
  $('clip-on').onchange = () => { state = { ...state, clipboardHistory: $('clip-on').checked }; persist(); };
  const setWx = (patch) => { state = { ...state, weather: { ...state.weather, ...patch } }; persist().then(weatherLoad); };
  $('wx-on').onchange = () => setWx({ enabled: $('wx-on').checked });
  $('wx-city').onchange = () => setWx({ city: $('wx-city').value.trim() });
  $('wx-unit').onchange = () => setWx({ unit: $('wx-unit').value });
  $('bars-on').onchange = () => { state = { ...state, barsOnAllDisplays: $('bars-on').checked }; persist(); };
  $('snips').onchange = () => {
    const snippets = $('snips').value.split('\n').map((l) => /^\s*([^=\s]+)\s*=\s*(.+)$/.exec(l)).filter(Boolean).map((m) => ({ keyword: m[1], text: m[2].replace(/\\n/g, '\n') }));
    state = { ...state, snippets }; persist().then(() => say(`${state.snippets.length} snippet(s) saved`));
  };
  const extDraw = () => S.listExtensions().then((x) => {
    $('ext-info').textContent = `${x.commands.length} command(s) from ${x.dir}` + (x.errors.length ? ` · problems: ${x.errors.join('; ')}` : '');
  }).catch(() => {});
  $('ext-folder').onclick = () => S.openExtensionsFolder();
  $('ext-reload').onclick = () => S.reloadExtensions().then(extDraw);
  S.launcherInfo().then((i) => { $('ln-key').textContent = i && i.hotkey ? i.hotkey.replace('Control', 'Ctrl') : 'none free (open it from Tools or the tray)'; }).catch(() => {});

  window.onTabShown = (tab) => {
    if (tab === 'tools') { volLoad(); weatherLoad(); swDraw(); }
    if (tab === 'files') drawSide();
    if (tab === 'settings') { drawSettings(); extDraw(); }
  };
  S.onSettingsChanged(() => drawSettings());
})();
