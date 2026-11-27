// Start menu batch 7: clipboard (pinned, recent, images), app volume mixer, screen tools,
// recently closed windows, theme gallery and packs, window rules, bookmarks.
// Shares `state`, `persist`, `$`, `el`, `say` with renderer.js.
/* global AuroraB7, state, persist, $, el, say */
(() => {
  const B7 = AuroraB7; const S = window.shell;
  const clean = (e) => (e && e.message ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  const one = (t) => t.replace(/\s+/g, ' ').trim();

  // ---------- Clipboard ----------
  function clipRow(text, pinned) {
    const row = el('div', 'clip'); const t = el('span', '', (pinned ? '\u{1F4CC} ' : '') + one(text)); t.title = text.slice(0, 500);
    const copy = el('button', '', 'Copy'); copy.onclick = () => S.copy(text).then(() => say('Copied')).catch((e) => say(clean(e)));
    const pin = el('button', '', pinned ? 'Unpin' : 'Pin'); pin.onclick = () => S.pinClip(text).then(() => { state = { ...state, pinnedClips: B7.togglePin(state.pinnedClips || [], text) }; drawClips(); }).catch((e) => say(clean(e)));
    row.append(t, copy, pin); return row;
  }
  async function drawClips() {
    const pins = state.pinnedClips || [];
    $('clip-pins').replaceChildren(...pins.map((p) => clipRow(p, true)));
    if (!state.clipboardHistory) {
      $('clip-note').textContent = 'History is off (Settings > Launcher)';
      $('clip-recent').replaceChildren(); $('clip-imgs').replaceChildren(); return;
    }
    $('clip-note').textContent = 'kept in memory only';
    const [recent, imgs] = await Promise.all([S.listClips().catch(() => []), S.clipImages().catch(() => [])]);
    $('clip-recent').replaceChildren(...recent.filter((c) => !pins.includes(c)).slice(0, 8).map((c) => clipRow(c, false)));
    $('clip-imgs').replaceChildren(...imgs.map((im) => {
      const img = new Image(); img.src = im.thumb; img.alt = `Image ${im.width} by ${im.height}`; img.title = `${im.width} × ${im.height}, click to copy`;
      img.onclick = () => S.copyImage(im.sig).then(() => say('Image copied')).catch((e) => say(clean(e)));
      return img;
    }));
  }

  // ---------- App volume mixer ----------
  async function drawMixer() {
    const list = await S.mixerList().catch(() => []);
    $('mixer').replaceChildren(...list.map((a) => {
      const row = el('div', 'mix'); const name = el('span', '', a.app); name.title = `${a.app} (process ${a.pid})`;
      const r = el('input'); r.type = 'range'; r.min = 0; r.max = 100; r.value = a.volume; r.setAttribute('aria-label', a.app + ' volume');
      const v = el('span', '', a.volume + '%');
      r.oninput = () => { v.textContent = r.value + '%'; };
      r.onchange = () => S.mixerSet(a.pid, Number(r.value)).catch((e) => say(clean(e)));
      const m = el('button', 'btn', a.muted ? 'Unmute' : 'Mute');
      m.onclick = () => { a.muted = !a.muted; S.mixerMute(a.pid, a.muted).then(() => { m.textContent = a.muted ? 'Unmute' : 'Mute'; }).catch((e) => say(clean(e))); };
      row.append(name, r, v, m); return row;
    }));
    if (!list.length) $('mixer').replaceChildren(el('div', '', 'No apps are playing sound.'));
  }
  $('mix-refresh').onclick = drawMixer;

  // ---------- Screen tools ----------
  $('ruler').onclick = () => S.openRuler().catch((e) => say(clean(e)));
  $('mag-on').onclick = () => S.magnifier(true);
  $('mag-off').onclick = () => S.magnifier(false);
  $('switcher').onclick = () => S.openSwitcher();

  // ---------- Recently closed ----------
  async function drawClosed() {
    const list = await S.closedList().catch(() => []);
    $('closed').replaceChildren(...list.slice(0, 8).map((c) => {
      const row = el('div', 'clip'); const t = el('span', '', `${c.app}: ${one(c.title)}`);
      row.append(t, el('span', '', new Date(c.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })));
      if (c.reopenId) { const b = el('button', '', 'Reopen'); b.onclick = () => S.launch(c.reopenId).catch((e) => say(clean(e))); row.append(b); }
      return row;
    }));
    if (!list.length) $('closed').replaceChildren(el('div', '', 'Nothing closed yet.'));
  }
  $('closed-clear').onclick = () => S.closedClear().then(drawClosed);

  // ---------- Theme gallery ----------
  async function drawGallery() {
    const g = await S.themesGallery().catch(() => ({ builtIn: [], mine: [] }));
    const chip = (t, mine) => {
      const b = el('button', 'chip theme-chip'); const dot = el('i'); dot.style.background = `linear-gradient(135deg, ${t.colors.bg} 50%, ${t.colors.accent} 50%)`;
      b.append(dot, document.createTextNode(t.name)); b.title = mine ? 'Imported theme (right-click to remove)' : 'Built-in theme';
      b.onclick = () => S.applyTheme(t.name).then(() => say(`Theme ${t.name} applied.`)).catch((e) => say(clean(e)));
      if (mine) b.oncontextmenu = (e) => { e.preventDefault(); S.deleteTheme(t.name).then(drawGallery); };
      return b;
    };
    $('gallery').replaceChildren(...g.mine.map((t) => chip(t, true)), ...g.builtIn.map((t) => chip(t, false)));
  }
  $('pack-import').onclick = () => S.importThemePack().then((n) => { if (n) { say(`${n} theme(s) imported.`); drawGallery(); } }).catch((e) => say(clean(e)));
  $('pack-export').onclick = () => S.exportThemePack().then((ok) => ok && say('Theme pack saved.')).catch((e) => say(clean(e)));

  // ---------- Window rules and bookmarks ----------
  let zones = [];
  function drawRulesBookmarks() {
    if (document.activeElement !== $('rules')) $('rules').value = (state.windowRules || []).map((r) => `${r.app} = ${[r.zone, r.onTop ? 'top' : ''].filter(Boolean).join(', ')}`).join('\n');
    if (document.activeElement !== $('bookmarks')) $('bookmarks').value = (state.bookmarks || []).map((b) => `${b.name} = ${b.url}`).join('\n');
    $('rules-zones').textContent = zones.length ? 'Zones: ' + zones.join(', ') : '';
  }
  $('rules').onchange = () => {
    const windowRules = $('rules').value.split('\n').map((l) => /^\s*([^=]+?)\s*=\s*(.+)$/.exec(l)).filter(Boolean).map((m) => {
      const parts = m[2].split(/[,\s]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
      return { app: m[1], onTop: parts.includes('top'), zone: parts.find((p) => zones.includes(p)) || '' };
    });
    state = { ...state, windowRules }; persist().then(() => say(`${state.windowRules.length} rule(s) saved. They apply to windows opened from now on.`));
  };
  $('bookmarks').onchange = () => {
    state = { ...state, bookmarks: B7.parseBookmarkLines($('bookmarks').value) };
    persist().then(() => say(`${state.bookmarks.length} bookmark(s) saved. Only https addresses are kept.`));
  };

  const prevTab = window.onTabShown;
  window.onTabShown = (tab) => {
    if (prevTab) prevTab(tab);
    if (tab === 'tools') { drawClips(); drawMixer(); drawClosed(); }
    if (tab === 'settings') { drawGallery(); drawRulesBookmarks(); }
  };
  S.onSettingsChanged(() => { if (!$('settings').classList.contains('hidden')) drawRulesBookmarks(); });
  S.ruleZones().then((z) => { zones = z; }).catch(() => {});
})();
