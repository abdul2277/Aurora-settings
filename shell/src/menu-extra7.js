// Start menu batch 10: Windows taskbar looks, Win key option, Aurora start button and icons,
// sticky notes, and the polished welcome tour. Shares `state`, `persist`, `$`, `el`, `say`, `show` with renderer.js.
/* global AuroraIcons, state, persist, $, el, say, show */
(() => {
  const I = AuroraIcons; const S = window.shell;
  const clean = (e) => (e && e.message ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

  // ---------- Icons and the Aurora start button ----------
  const TAB_ICON = { apps: 'apps', notes: 'notes', widgets: 'widgets', tools: 'tools', files: 'files', settings: 'settings' };
  for (const [tab, icon] of Object.entries(TAB_ICON)) I.decorate($('tab-' + tab), icon, 16);
  const POWER_ICON = { Lock: 'lock', Sleep: 'sleep', 'Sign out': 'signout', Restart: 'restart', 'Shut down': 'shutdown' };
  const decoratePower = () => { for (const b of $('power').querySelectorAll('button')) I.decorate(b, POWER_ICON[b.textContent.trim()], 14); };
  new MutationObserver(decoratePower).observe($('power'), { childList: true });
  decoratePower(); setTimeout(decoratePower, 1500);
  $('aurora-start').innerHTML = I.logo(26);
  $('aurora-start').onclick = () => { show('apps'); $('q').focus(); };

  // ---------- Windows taskbar look ----------
  const LOOKS = [['normal', 'Windows default'], ['clear', 'Clear'], ['tinted', 'Tinted'], ['blur', 'Blur'], ['acrylic', 'Acrylic']];
  const STATES = [['normal', 'Desktop'], ['maximized', 'A window is maximized'], ['start', 'Start or Search is open']];
  function drawTaskbarStyle() {
    const t = state.taskbarStyle; $('tb-on').checked = t.enabled;
    $('tb-states').replaceChildren(...STATES.map(([key, label]) => {
      const s = t[key]; const row = el('div', 'row');
      const sel = el('select'); sel.setAttribute('aria-label', label + ' look');
      for (const [v, l] of LOOKS) { const o = el('option', '', l); o.value = v; sel.append(o); }
      sel.value = s.look;
      const col = el('input'); col.type = 'color'; col.value = s.color; col.setAttribute('aria-label', label + ' colour');
      const alpha = el('input'); alpha.type = 'range'; alpha.min = 0; alpha.max = 100; alpha.step = 5; alpha.value = s.alpha; alpha.setAttribute('aria-label', label + ' strength'); alpha.style.width = '90px';
      const save = () => { state = { ...state, taskbarStyle: { ...state.taskbarStyle, [key]: { look: sel.value, color: col.value, alpha: Number(alpha.value) } } }; persist(); };
      sel.onchange = save; col.onchange = save; alpha.onchange = save;
      const right = el('span'); right.style.display = 'flex'; right.style.gap = '6px'; right.style.alignItems = 'center'; right.append(sel, col, alpha);
      row.append(el('span', '', label), right); return row;
    }));
  }
  $('tb-on').onchange = () => { state = { ...state, taskbarStyle: { ...state.taskbarStyle, enabled: $('tb-on').checked } }; persist().then(drawStatus); };

  // ---------- Win key ----------
  $('wk-on').onchange = () => { state = { ...state, winKey: { replaceStart: $('wk-on').checked } }; persist().then(() => setTimeout(drawStatus, 2500)); };
  async function drawStatus() {
    const s = await S.nativeStatus().catch(() => null); if (!s) return;
    $('wk-on').checked = state.winKey.replaceStart;
    const txt = { on: 'Working', starting: 'Starting...', failed: 'Could not start, so the Win key works as usual', off: 'Off' };
    $('wk-status').textContent = `Status: ${txt[s.winKey] || s.winKey}. You can also switch this from the tray menu.`;
    $('tb-status').textContent = `Status: ${txt[s.taskbar] || s.taskbar}. Turning it off gives the taskbar back to Windows.`;
  }

  // ---------- Sticky notes ----------
  $('sticky-new').onclick = () => S.stickyNew().then(() => say('Sticky note added. Drag its top strip to move it.')).catch((e) => say(clean(e)));

  // ---------- Welcome tour polish ----------
  $('tour-logo').innerHTML = I.logo(40);
  const steps = $('tour-steps');
  new MutationObserver(() => {
    const m = /^(\d+) of (\d+)$/.exec($('tour-dots').textContent || ''); if (!m) return;
    const at = Number(m[1]); const n = Number(m[2]);
    if (steps.children.length !== n) steps.replaceChildren(...Array.from({ length: n }, () => el('i')));
    [...steps.children].forEach((x, i) => x.classList.toggle('on', i < at));
  }).observe($('tour-dots'), { childList: true, characterData: true, subtree: true });

  const prevTab = window.onTabShown;
  window.onTabShown = (tab) => { if (prevTab) prevTab(tab); if (tab === 'settings') { drawTaskbarStyle(); drawStatus(); } };
  S.onSettingsChanged(() => { if (!$('settings').classList.contains('hidden')) { drawTaskbarStyle(); } });
})();
