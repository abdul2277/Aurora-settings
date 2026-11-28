// Start menu batch 11: Windows looks tweaks, Restore Windows defaults, window effects, tiling, schedules and
// app volume rules. Shares `state`, `persist`, `$`, `el`, `say`, `show` with renderer.js.
/* global state, persist, $, el, say, show */
(() => {
  const S = window.shell;
  const clean = (e) => (e && e.message ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

  // ---------- Windows looks ----------
  async function drawTweaks() {
    const list = await S.tweaksList().catch(() => []);
    $('tweaks').replaceChildren(...list.map((t) => {
      const row = el('div', 'row'); const lab = el('label', '', t.label + (t.explorer ? ' *' : '')); lab.htmlFor = 'tw-' + t.id;
      const cb = el('input'); cb.type = 'checkbox'; cb.id = 'tw-' + t.id; cb.checked = t.on === true; cb.indeterminate = t.on === null;
      cb.onchange = () => S.tweakSet(t.id, cb.checked).then(() => say(t.explorer ? 'Saved. Restart Explorer to see it.' : 'Saved.')).catch((e) => { say(clean(e)); drawTweaks(); });
      row.append(lab, cb); return row;
    }));
    if (list.some((t) => t.explorer)) $('tweaks').append(el('div', '', '* takes effect after Explorer restarts'));
    $('restore-exit').checked = state.windowsLooks.restoreOnExit;
  }
  $('explorer-restart').onclick = () => S.restartExplorer().catch((e) => say(clean(e)));
  const doRestore = () => S.restoreWindows().then((r) => { if (r) { say(`Restored ${r.registry} setting(s), ${r.spi} system option(s) and ${r.wallpapers} wallpaper(s). Effects are off.`); drawAll(); } }).catch((e) => say(clean(e)));
  $('restore-windows').onclick = doRestore;
  S.onRestoreWindows(() => { show('settings'); doRestore(); });
  $('restore-exit').onchange = () => { state = { ...state, windowsLooks: { restoreOnExit: $('restore-exit').checked } }; persist(); };

  // ---------- Window effects ----------
  const ruleText = (r) => `${r.app} = ` + [r.opacity !== 100 && `opacity ${r.opacity}`, r.topmost && 'top', r.corners !== 'default' && `corners ${r.corners}`, r.border !== 'default' && `border ${r.border}`, r.backdrop !== 'default' && `backdrop ${r.backdrop}`, r.dark && 'dark'].filter(Boolean).join(', ');
  function parseRules(text) {
    const out = [];
    for (const line of text.split(/\r?\n/)) {
      const m = /^\s*([^=]+?)\s*=\s*(.+)$/.exec(line); if (!m) continue;
      const r = { app: m[1] };
      for (const part of m[2].split(',').map((p) => p.trim().toLowerCase())) {
        let x;
        if ((x = /^opacity\s+(\d{1,3})%?$/.exec(part))) r.opacity = Number(x[1]);
        else if (part === 'top' || part === 'on top') r.topmost = true;
        else if ((x = /^corners?\s+(default|square|round|small)$/.exec(part))) r.corners = x[1];
        else if ((x = /^border\s+(none|default|#[0-9a-f]{6})$/.exec(part))) r.border = x[1];
        else if ((x = /^backdrop\s+(default|none|mica|acrylic|tabbed)$/.exec(part))) r.backdrop = x[1];
        else if (part === 'dark') r.dark = true;
      }
      out.push(r);
    }
    return out;
  }
  async function drawFx() {
    const f = state.windowFx;
    $('fx-on').checked = f.enabled; $('fx-glow').checked = f.accentBorder; $('fx-ffm').checked = f.focusFollowsMouse; $('fx-anim2').value = f.animations; $('fx-gap').value = f.gap;
    if (document.activeElement !== $('fx-rules')) $('fx-rules').value = f.rules.map(ruleText).join('\n');
    const st = await S.winfxStatus().catch(() => null);
    $('fx-status').textContent = st ? `Window effects: ${{ on: 'working', starting: 'starting...', off: 'off', failed: 'could not start' }[st.effects] || st.effects}. Windows go back to normal when you turn this off or quit Aurora.` : '';
  }
  const setFx = (patch) => { state = { ...state, windowFx: { ...state.windowFx, ...patch } }; persist().then(() => setTimeout(drawFx, 3000)); };
  $('fx-on').onchange = () => setFx({ enabled: $('fx-on').checked });
  $('fx-rules').onchange = () => { setFx({ rules: parseRules($('fx-rules').value) }); setTimeout(() => say(`${state.windowFx.rules.length} window rule(s) saved.`), 300); };
  $('fx-glow').onchange = () => setFx({ accentBorder: $('fx-glow').checked });
  $('fx-ffm').onchange = () => setFx({ focusFollowsMouse: $('fx-ffm').checked });
  $('fx-anim2').onchange = () => setFx({ animations: $('fx-anim2').value });
  $('fx-gap').onchange = () => setFx({ gap: Number($('fx-gap').value) });
  $('tile-now').onclick = () => S.tileWindows().then((n) => say(n ? `Tiled ${n} window(s). Undo puts them back.` : 'No windows to tile on this display.')).catch((e) => say(clean(e)));
  $('tile-undo').onclick = () => S.untileWindows().then((n) => say(`Moved ${n} window(s) back.`)).catch((e) => say(clean(e)));

  // ---------- Schedules and volume rules ----------
  function drawSchedules() {
    const sc = state.schedule;
    $('sc-theme').checked = sc.theme.enabled; $('sc-dark').value = sc.theme.darkAt; $('sc-light').value = sc.theme.lightAt;
    $('sc-wall').checked = sc.wallpaper.enabled; $('sc-mins').value = sc.wallpaper.minutes; $('sc-folder').textContent = sc.wallpaper.folder || 'No folder'; $('sc-accent').checked = sc.accentFromWallpaper;
    if (document.activeElement !== $('vol-rules')) $('vol-rules').value = Object.entries(state.volumeRules).map(([a, v]) => `${a} = ${v}`).join('\n');
  }
  const setSc = (patch) => { state = { ...state, schedule: { ...state.schedule, ...patch } }; persist(); };
  $('sc-theme').onchange = () => setSc({ theme: { ...state.schedule.theme, enabled: $('sc-theme').checked } });
  $('sc-dark').onchange = () => setSc({ theme: { ...state.schedule.theme, darkAt: $('sc-dark').value } });
  $('sc-light').onchange = () => setSc({ theme: { ...state.schedule.theme, lightAt: $('sc-light').value } });
  $('sc-wall').onchange = () => { if ($('sc-wall').checked && !state.schedule.wallpaper.folder) { $('sc-wall').checked = false; return say('Pick a wallpaper folder first.'); } setSc({ wallpaper: { ...state.schedule.wallpaper, enabled: $('sc-wall').checked } }); };
  $('sc-mins').onchange = () => setSc({ wallpaper: { ...state.schedule.wallpaper, minutes: Math.max(5, Math.min(1440, Number($('sc-mins').value) || 60)) } });
  $('sc-pick').onclick = () => S.wallFolder().then((p) => p && say('Wallpaper rotation is on.')).catch((e) => say(clean(e)));
  $('sc-accent').onchange = () => setSc({ accentFromWallpaper: $('sc-accent').checked });
  $('vol-rules').onchange = () => {
    const rules = {};
    for (const l of $('vol-rules').value.split('\n')) { const m = /^\s*([^=\s]+)\s*=\s*(\d{1,3})\s*$/.exec(l); if (m) rules[m[1]] = Number(m[2]); }
    state = { ...state, volumeRules: rules }; persist().then(() => say(`${Object.keys(state.volumeRules).length} volume rule(s) saved.`));
  };

  function drawAll() { drawTweaks(); drawFx(); drawSchedules(); }
  const prevTab = window.onTabShown;
  window.onTabShown = (tab) => { if (prevTab) prevTab(tab); if (tab === 'settings') drawAll(); };
  S.onSettingsChanged(() => { if (!$('settings').classList.contains('hidden')) { drawSchedules(); if (document.activeElement !== $('fx-rules')) drawFx(); } });
})();
