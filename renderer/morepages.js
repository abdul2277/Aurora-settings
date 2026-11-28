/* Keyboard shortcuts overview, scheduled-task autostarts and stability history. */
{
  const B = (t, c, f) => { const b = el('button', 'btn' + (c ? ' ' + c : ''), t); if (f) b.onclick = f; return b; };
  const pill = (t, tone) => { const p = el('span', 'pill', t); if (tone) p.style.cssText = `background:color-mix(in srgb, ${tone} 22%, transparent);color:${tone}`; return p; };
  const GREEN = '#2fb344', AMBER = '#e8a317', RED = '#e5484d', GREY = '#8a8f98';

  /* ---------- Keyboard shortcuts ---------- */
  CUSTOM.hotkeys = (box) => {
    box.style.gap = '8px'; box.replaceChildren(el('div', 'muted', 'Reading Aurora’s hotkeys…'));
    call('hotkeysInfo').then((d) => {
      box.replaceChildren(el('div', 'muted', 'Global hotkeys work from any app. “In use elsewhere” means another app grabbed the combo first, so Aurora cannot use it until that app lets go.'));
      const st = { on: ['Working', GREEN], taken: ['In use elsewhere', RED], off: ['Turned off', GREY] };
      d.aurora.forEach((h) => {
        const r = el('div', 'list-row'); r.dataset.accel = h.accel; const l = el('div'); l.append(el('kbd', '', h.label), el('div', 'sub', h.what));
        const [t, c] = st[h.status] || st.off; r.append(l, pill(t, c)); box.append(r);
      });
      if (d.conflicts.length) {
        const c = el('div', 'card'); c.dataset.conflicts = String(d.conflicts.length); c.style.padding = '12px'; c.append(el('b', '', 'Clashes'));
        d.conflicts.forEach((x) => c.append(el('div', 'sub', x.kind === 'aurora' ? `${x.label} is used twice inside Aurora (also: ${x.with}). Only one of them can work.` : `${x.label} is also a Windows shortcut: ${x.with}. Aurora’s hotkey replaces it while Aurora runs.`)));
        box.append(c);
      }
      const inApp = window.auroraShortcuts || [];
      if (inApp.length) { const c = el('div', 'card'); c.style.padding = '12px'; c.append(el('b', '', 'Inside the Aurora window')); inApp.forEach(([k, w]) => { const r = el('div', 'list-row'); r.append(el('kbd', '', k), el('div', 'sub', w)); c.append(r); }); box.append(c); }
      const bar = el('div', 'savebar'); bar.append(B('Hotkey on/off switch', '', () => { const f = typeof findItem === 'function' && findItem('bgsettings'); if (f) go(f.page.id, 'bgsettings'); })); box.append(bar);
    }).catch((e) => box.replaceChildren(el('div', 'store-err', 'Could not read the hotkeys: ' + errText(e))));
  };

  CUSTOM.hotkeytest = (box) => {
    box.style.gap = '8px';
    const inp = el('input', 'filter'); inp.placeholder = 'Type a shortcut, like Ctrl+Alt+J'; inp.style.margin = '0'; inp.id = 'hk-test-input';
    const out = el('div', 'sub'); out.id = 'hk-test-out';
    const run = async () => {
      out.className = 'sub'; out.textContent = 'Checking…';
      try {
        const r = await call('hotkeyTest', { accel: inp.value });
        const msg = { free: `${r.label} is free. Apps (and Aurora) can use it.`, taken: `${r.label} is already taken by another app.`, aurora: `${r.label} is one of Aurora’s own hotkeys.` }[r.status];
        out.className = r.status === 'free' ? 'store-ok' : 'store-err'; out.textContent = msg + (r.windows ? ` Windows also uses it for: ${r.windows}.` : '');
      } catch (e) { out.className = 'store-err'; out.textContent = errText(e); }
    };
    inp.onkeydown = (e) => {
      if (e.key === 'Enter') { e.preventDefault(); run(); return; }
      // Pressing the real combo fills the box, so people do not have to spell it.
      if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key) || e.key === 'Tab' || e.key === 'Backspace' || !(e.ctrlKey || e.altKey || e.metaKey)) return;
      e.preventDefault(); e.stopPropagation(); const k = e.key.length === 1 ? e.key.toUpperCase() : e.key.replace(/^Arrow/, '');
      inp.value = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Win', k === ' ' ? 'Space' : k].filter(Boolean).join('+');
    };
    const bar = el('div', 'savebar'); bar.append(inp, B('Check', 'primary', run));
    box.append(el('div', 'muted', 'Before you set a hotkey in any app, check that it is free. Aurora briefly asks Windows for the combo and lets it go straight away.'), bar, out);
  };

  CUSTOM.winkeys = (box) => {
    box.style.gap = '6px';
    const f = el('input', 'filter'); f.placeholder = 'Filter, for example “screenshot” or “Win+V”'; f.style.margin = '0'; const list = el('div'); list.style.cssText = 'display:grid;gap:4px';
    let all = []; const draw = () => {
      const s = f.value.trim().toLowerCase(); list.replaceChildren(); let group = '';
      all.filter((w) => !s || (w.label + ' ' + w.keys + ' ' + w.what + ' ' + w.group).toLowerCase().includes(s)).forEach((w) => {
        if (w.group !== group) { group = w.group; list.append(el('div', 'label', group)); }
        const r = el('div', 'list-row'); r.dataset.win = w.keys; r.append(el('kbd', '', w.label), el('div', 'sub', w.what + (w.owned ? '' : ' (apps can take this one)'))); list.append(r);
      });
      if (!list.children.length) list.append(el('div', 'muted', 'No shortcut matches.'));
    };
    f.oninput = draw; box.append(f, list);
    call('hotkeysInfo').then((d) => { all = d.windows; draw(); }).catch((e) => list.replaceChildren(el('div', 'store-err', errText(e))));
  };

  /* ---------- Scheduled tasks that start apps ---------- */
  CUSTOM.schedtasks = (box) => {
    box.style.gap = '8px'; let showAll = false, data = null;
    const draw = () => {
      box.replaceChildren(el('div', 'muted', 'Many apps start themselves with a scheduled task instead of the Startup list above. These are the tasks added by apps (Windows’ own tasks are hidden). Turning one off only stops it running; the app stays installed.'));
      if (!data) { box.append(el('div', 'muted', 'Reading scheduled tasks…')); return; }
      const auto = data.tasks.filter((t) => t.autostart); const shown = showAll ? data.tasks : auto;
      const bar = el('div', 'savebar'); const lab = el('label', 'sub'); const cb = el('input'); cb.type = 'checkbox'; cb.checked = showAll; cb.onchange = () => { showAll = cb.checked; draw(); };
      lab.append(cb, document.createTextNode(` Show all ${data.tasks.length} app tasks, not only the ${auto.length} that run at sign-in or startup`)); bar.append(lab, B('Refresh', '', load)); box.append(bar);
      if (!shown.length) box.append(el('div', 'muted', showAll ? 'No app has added a scheduled task.' : 'No app starts itself with a scheduled task.'));
      shown.forEach((t) => {
        const r = el('div', 'list-row'); r.dataset.task = t.path + t.name; const l = el('div'); l.style.minWidth = '0';
        const title = el('div', '', t.name); if (t.path !== '\\') title.append(el('span', 'sub', '  ' + t.path));
        const what = el('div', 'sub', [t.triggers.join(', ') || 'No trigger', t.actions[0] || ''].filter(Boolean).join(' · ')); what.style.cssText = 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:560px'; what.title = [t.desc, ...t.actions].filter(Boolean).join('\n');
        l.append(title, what);
        const sw = el('label', 'switch'); const input = el('input'); input.type = 'checkbox'; input.checked = t.enabled; sw.append(input, el('span', 'track'), el('span', 'thumb'));
        input.onchange = async () => { const v = input.checked; input.disabled = true; try { const r2 = await guard(() => call('schedTaskSet', { path: t.path, name: t.name, enabled: v }), v ? t.name + ' turned on' : t.name + ' turned off'); t.state = r2.state; t.enabled = r2.enabled; } catch (_) { input.checked = !v; } input.disabled = false; };
        const right = el('div'); right.style.cssText = 'display:flex;gap:10px;align-items:center'; if (t.autostart) right.append(pill('Autostart', AMBER)); right.append(sw); r.append(l, right); box.append(r);
      });
      if (data.windowsTasks) box.append(el('div', 'sub', `${data.windowsTasks} Windows tasks are not listed. Change those in Task Scheduler.`));
    };
    const load = async () => { data = null; draw(); try { data = await call('schedTasksList'); draw(); } catch (e) { box.replaceChildren(el('div', 'store-err', 'Could not read scheduled tasks: ' + errText(e))); } };
    load();
  };

  /* ---------- Stability history ---------- */
  CUSTOM.reliability = (box) => {
    box.style.gap = '12px'; let days = 30;
    const ONE = { bsod: 'Blue screen', shutdown: 'Unexpected shutdown', crash: 'App crash', hang: 'App stopped responding', updateFail: 'Update failed' };
    const COLORS = { bsod: RED, shutdown: '#c77dff', crash: AMBER, hang: '#4cc2ff', updateFail: '#ff6fb5' };
    const fmtUp = (h) => (h == null ? 'unknown' : h >= 48 ? Math.round(h / 24) + ' days' : h >= 1 ? Math.round(h) + ' hours' : Math.round(h * 60) + ' minutes');
    const draw = (r) => {
      box.replaceChildren();
      const bar = el('div', 'savebar'); const sel = el('select', 'filter'); sel.style.width = 'auto'; [[7, 'Last 7 days'], [30, 'Last 30 days'], [90, 'Last 90 days']].forEach(([v, l]) => sel.append(Object.assign(el('option', '', l), { value: v }))); sel.value = String(days);
      sel.onchange = () => { days = Number(sel.value); load(); }; bar.append(sel, el('span', 'muted', 'Read from the Windows event logs. Nothing is changed.')); box.append(bar);
      if (!r) { box.append(el('div', 'muted', 'Reading the event logs…')); return; }
      const top = el('div'); top.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px';
      const tile = (label, val, color, id) => { const t = el('div', 'card'); t.style.cssText = 'padding:12px;display:grid;gap:4px'; if (id) t.id = id; const v = el('div', '', val); v.style.cssText = `font-size:22px;font-weight:700;color:${color || 'inherit'}`; t.append(el('div', 'label', label), v); return t; };
      const sc = r.score; top.append(tile('Stability score', sc.toFixed(1) + ' / 10', sc >= 8 ? GREEN : sc >= 5 ? AMBER : RED, 'rel-score'), tile('Up since last restart', fmtUp(r.uptimeHours)),
        tile('Blue screens', String(r.totals.bsod), r.totals.bsod ? RED : null), tile('Unexpected shutdowns', String(r.totals.shutdown), r.totals.shutdown ? '#c77dff' : null),
        tile('App crashes and freezes', String(r.totals.crash + r.totals.hang), r.totals.crash + r.totals.hang ? AMBER : null), tile('Updates installed', `${r.totals.update}` + (r.totals.updateFail ? ` (${r.totals.updateFail} failed)` : '')));
      box.append(top);
      const chart = el('div', 'card'); chart.style.padding = '12px'; chart.append(el('div', 'label', 'Problems per day'));
      const bars = el('div'); bars.id = 'rel-chart'; bars.style.cssText = 'display:flex;align-items:flex-end;gap:2px;height:90px;margin-top:8px';
      const hi = Math.max(1, ...r.rows.map((d) => d.bsod + d.shutdown + d.crash + d.hang + d.updateFail));
      r.rows.forEach((d) => {
        const col = el('div'); col.style.cssText = 'flex:1;display:flex;flex-direction:column-reverse;min-width:3px;height:100%'; col.title = d.date + ['bsod', 'shutdown', 'crash', 'hang', 'updateFail'].filter((k) => d[k]).map((k) => `\n${d[k]} × ${k === 'bsod' ? 'blue screen' : k === 'shutdown' ? 'unexpected shutdown' : k === 'crash' ? 'app crash' : k === 'hang' ? 'app freeze' : 'failed update'}`).join('');
        ['bsod', 'shutdown', 'crash', 'hang', 'updateFail'].forEach((k) => { if (!d[k]) return; const s = document.createElement('i'); s.style.cssText = `display:block;height:${Math.max(3, Math.round(d[k] / hi * 90))}px;background:${COLORS[k]};border-radius:2px`; col.append(s); });
        if (!col.children.length) { const s = document.createElement('i'); s.style.cssText = 'display:block;height:2px;background:var(--border)'; col.append(s); }
        bars.append(col);
      });
      const legend = el('div', 'sub'); legend.style.cssText = 'display:flex;gap:12px;flex-wrap:wrap;margin-top:6px'; [['bsod', 'Blue screen'], ['shutdown', 'Unexpected shutdown'], ['crash', 'App crash'], ['hang', 'App freeze'], ['updateFail', 'Failed update']].forEach(([k, l]) => { const s = el('span', '', '■ ' + l); s.style.color = COLORS[k]; legend.append(s); });
      chart.append(bars, legend); box.append(chart);
      const apps = el('div', 'card'); apps.style.padding = '12px'; apps.append(el('div', 'label', 'Apps with the most problems'));
      if (!r.topApps.length) apps.append(el('div', 'muted', 'No app crashed or froze in this time. 🎉'));
      r.topApps.forEach((a) => { const row = el('div', 'list-row'); row.dataset.app = a.app; row.append(el('div', '', a.app), el('div', 'sub', [a.crashes && `${a.crashes} crash${a.crashes > 1 ? 'es' : ''}`, a.hangs && `${a.hangs} freeze${a.hangs > 1 ? 's' : ''}`].filter(Boolean).join(', '))); apps.append(row); });
      box.append(apps);
      if (r.recent.length) {
        const rec = el('div', 'card'); rec.style.padding = '12px'; rec.append(el('div', 'label', 'Latest problems'));
        r.recent.slice(0, 12).forEach((e) => { const row = el('div', 'list-row'); const w = new Date(e.when); row.append(el('div', '', ONE[e.kind] + (e.detail ? ': ' + e.detail : '')), el('div', 'sub', w.toLocaleString())); rec.append(row); });
        if (r.totals.bsod || r.totals.shutdown) rec.append(el('div', 'sub', 'Tip: blue screens and sudden shutdowns are often drivers, overheating or power. Aurora Doctor can check the usual causes.'));
        box.append(rec);
      }
    };
    const load = async () => { draw(null); try { draw(await call('reliabilityGet', { days })); } catch (e) { box.replaceChildren(el('div', 'store-err', 'Could not read the event logs: ' + errText(e))); } };
    load();
  };
  /* ---------- Boot time history ---------- */
  CUSTOM.boottime = (box) => {
    box.style.gap = '10px'; box.replaceChildren(el('div', 'muted', 'Reading boot history…'));
    call('bootTimeGet').then((r) => {
      box.replaceChildren();
      if (!r.boots.length) { box.append(el('div', 'muted', r.denied ? 'Windows only lets administrators read the boot timing log. Start Aurora as administrator (right-click, Run as administrator) to see your boot times.' : 'Windows has no boot timings saved on this PC (the Diagnostics-Performance log is empty or turned off).')); return; }
      const top = el('div'); top.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px';
      const tile = (l, v, id) => { const t = el('div', 'card'); t.style.cssText = 'padding:12px;display:grid;gap:4px'; if (id) t.id = id; const x = el('div', '', v); x.style.cssText = 'font-size:22px;font-weight:700'; t.append(el('div', 'label', l), x); return t; };
      const trend = { slower: 'Getting slower', faster: 'Getting faster', steady: 'Steady' }[r.trend] || 'Not enough boots yet';
      top.append(tile('Average boot', r.avg + ' s', 'bt-avg'), tile('Fastest', r.best + ' s'), tile('Slowest', r.worst + ' s'), tile('Trend', trend)); box.append(top);
      const chart = el('div', 'card'); chart.style.padding = '12px'; chart.append(el('div', 'label', 'Seconds to start Windows (oldest on the left)'));
      const bars = el('div'); bars.id = 'bt-chart'; bars.style.cssText = 'display:flex;align-items:flex-end;gap:3px;height:80px;margin-top:8px';
      [...r.boots].reverse().forEach((b) => { const i = document.createElement('i'); i.style.cssText = `flex:1;max-width:22px;border-radius:2px;background:${b.total > r.avg * 1.5 ? AMBER : GREEN};height:${Math.max(3, Math.round(b.total / r.worst * 80))}px`; i.title = new Date(b.when).toLocaleString() + ' · ' + b.total + ' s' + (b.post != null ? ` (${b.post} s after the desktop appeared)` : ''); bars.append(i); });
      chart.append(bars); box.append(chart);
      if (r.trend === 'slower') box.append(el('div', 'sub', 'Starting up is slower than before. Check the Startup list and the app tasks on the Apps page for things you do not need.'));
    }).catch((e) => box.replaceChildren(el('div', 'store-err', 'Could not read boot history: ' + errText(e))));
  };

  /* ---------- Who used the camera, microphone or location ---------- */
  CUSTOM.privacyuse = (box) => {
    box.style.gap = '8px'; box.replaceChildren(el('div', 'muted', 'Reading privacy history…'));
    call('privacyUseGet').then((r) => {
      box.replaceChildren(el('div', 'muted', 'Windows remembers the last time each app used your camera, microphone or location. This only reads that list; it never changes a permission.'));
      if (r.usingNow.length) { const w = el('div', 'card'); w.id = 'pu-now'; w.style.cssText = 'padding:12px;border-color:' + RED; w.append(el('b', '', 'In use right now')); r.usingNow.forEach((x) => w.append(el('div', 'sub', `${x.name} is using your ${x.device.toLowerCase()}`))); box.append(w); }
      const tabs = el('div', 'savebar'); let cur = 'all';
      const list = el('div'); list.style.cssText = 'display:grid;gap:4px';
      const draw = () => { list.replaceChildren(); const rows = r.rows.filter((x) => cur === 'all' || x.cap === cur); if (!rows.length) list.append(el('div', 'muted', 'No app has used this.')); rows.slice(0, 60).forEach((x) => { const row = el('div', 'list-row'); row.dataset.pu = x.name; const l = el('div'); l.append(el('div', '', x.name + ' · ' + x.device)); const sub = el('div', 'sub', 'Last used ' + new Date(x.start).toLocaleString() + (x.stop ? ' to ' + new Date(x.stop).toLocaleTimeString() : '') + (x.path ? ' · ' + x.path : '')); sub.style.cssText = 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:560px'; l.append(sub); row.append(l, pill(x.usingNow ? 'In use' : x.allowed ? 'Allowed' : 'Blocked', x.usingNow ? RED : x.allowed ? GREY : GREEN)); list.append(row); }); };
      [['all', `All (${r.rows.length})`], ['webcam', `Camera (${r.count.webcam})`], ['microphone', `Microphone (${r.count.microphone})`], ['location', `Location (${r.count.location})`]].forEach(([k, l]) => tabs.append(B(l, '', () => { cur = k; draw(); })));
      box.append(tabs, list); draw();
    }).catch((e) => box.replaceChildren(el('div', 'store-err', 'Could not read privacy history: ' + errText(e))));
  };
  /* ---------- Start menu styles: presets for Aurora Shell + optional Open-Shell ---------- */
  CUSTOM.startstyles = (box) => {
    box.style.gap = '12px'; box.dataset.page = 'start'; box.replaceChildren(el('div', 'muted', 'Reading start menu settings…'));
    const confirmBox = (msg, yes) => new Promise((res) => { const back = el('div', 'ask-back'); const c = el('div', 'sheet'); const ok = B(yes, 'primary', () => { back.remove(); res(true); }); const no = B('Cancel', '', () => { back.remove(); res(false); }); const bar = el('div', 'savebar'); bar.append(ok, no); c.append(el('div', 'label', msg), bar); back.append(c); document.body.append(back); });
    call('startStyleInfo').then((d) => {
      let sel = d.current || 'win11center';
      const render = () => {
        box.replaceChildren();
        box.append(el('div', 'muted', 'Pick a look for Aurora Shell’s start menu and taskbar. The preview shows it before you apply anything. Aurora Shell reads its settings when it starts, so restart it after applying.'));
        const chips = el('div'); chips.className = 'ss-chips'; chips.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px';
        d.presets.forEach((p) => { const b = B(p.name + (d.current === p.id ? ' ✓' : ''), sel === p.id ? 'primary' : '', () => { sel = p.id; render(); }); b.dataset.style = p.id; chips.append(b); }); box.append(chips);
        const p = d.presets.find((x) => x.id === sel), t = d.themes[p.settings.theme] || d.themes.aurora, g = p.settings.glass;
        box.append(el('div', 'sub', p.note));
        const stage = el('div'); stage.id = 'ss-preview'; stage.dataset.style = p.id; stage.style.cssText = 'position:relative;height:250px;border-radius:12px;overflow:hidden;background:linear-gradient(135deg,#2b5876,#4e4376 55%,#c06c84)';
        const blur = g.style === 'none' ? 0 : Math.round(g.blur / 2); const alpha = Math.max(0.35, Math.min(1, p.settings.opacity));
        const surf = `background:${t.panel};opacity:${alpha};backdrop-filter:blur(${blur}px);border:1px solid rgba(255,255,255,${g.style === 'crystal' || g.style === 'liquid' ? '.45' : '.12'})`;
        const left = p.settings.alignment === 'left';
        const bar = el('div'); bar.id = 'ss-bar'; bar.dataset.align = p.settings.alignment; bar.style.cssText = `position:absolute;left:0;right:0;bottom:0;height:34px;display:flex;align-items:center;gap:6px;padding:0 10px;justify-content:${left ? 'flex-start' : 'center'};${surf}`;
        ['▦', '🔎', '🗂', '🌐', '📁'].forEach((i, k) => { const x = el('span', '', i); x.style.cssText = `font-size:14px;${k === 0 ? 'color:' + t.accent : 'color:' + t.text}`; bar.append(x); });
        const menu = el('div'); menu.id = 'ss-menu'; const mstyle = (p.settings.layout && p.settings.layout.menuStyle) || 'win11'; p.layout = { win11: 'grid', win10: 'tiles', win7: 'list', classic: 'classic' }[mstyle]; menu.dataset.menu = mstyle; const w = p.layout === 'tiles' ? 230 : p.layout === 'classic' ? 150 : p.layout === 'list' ? 170 : 190;
        menu.style.cssText = `position:absolute;bottom:42px;${left ? 'left:10px' : 'left:50%;transform:translateX(-50%)'};width:${w}px;height:170px;border-radius:${p.layout === 'classic' ? 0 : 10}px;padding:8px;display:grid;gap:5px;align-content:start;color:${t.text};${surf}`;
        const label = (txt) => { const x = el('div', '', txt); x.style.cssText = 'font-size:10px;opacity:.8'; return x; };
        if (p.layout === 'grid') { menu.append(label('Pinned')); const gr = el('div'); gr.style.cssText = 'display:grid;grid-template-columns:repeat(5,1fr);gap:5px'; for (let i = 0; i < 10; i++) { const c = el('i'); c.style.cssText = `display:block;height:20px;border-radius:5px;background:${i % 3 === 0 ? t.accent : 'rgba(255,255,255,.18)'}`; gr.append(c); } menu.append(gr, label('Recommended')); }
        else if (p.layout === 'tiles') { menu.style.gridTemplateColumns = '1fr 1.3fr'; const l = el('div'); l.style.cssText = 'display:grid;gap:4px'; ['Apps', 'Files', 'Settings', 'Power'].forEach((n) => l.append(label(n))); const tl = el('div'); tl.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:4px'; for (let i = 0; i < 6; i++) { const c = el('i'); c.style.cssText = `display:block;height:34px;background:${i === 0 ? t.accent : 'rgba(255,255,255,.2)'}`; tl.append(c); } menu.append(l, tl); }
        else { ['Programs', 'Documents', 'Pictures', 'Settings', 'Search', 'Shut down'].forEach((n, i) => { const r = label((p.layout === 'classic' ? '' : '▸ ') + n); r.style.cssText += ';font-size:11px;padding:2px 4px;' + (i === 0 ? `background:${t.accent};color:#fff;` : ''); menu.append(r); }); }
        stage.append(menu, bar); box.append(stage);
        const info = el('div', 'sub', `Colours ${p.settings.theme} · glass ${g.style} · see-through ${Math.round((1 - p.settings.opacity) * 100)}% · taskbar ${p.settings.alignment} · dock ${p.settings.dock.autoHide ? 'hides' : 'stays'}${p.settings.dock.magnify ? ' and magnifies' : ''}`); box.append(info);
        const act = el('div', 'savebar'); const status = el('span', 'sub', d.exists ? '' : 'Aurora Shell has not saved settings on this PC yet; applying creates the file.'); status.id = 'ss-status';
        act.append(B('Apply to Aurora Shell', 'primary', async () => { try { await guard(() => call('startStyleApply', { preset: sel }), p.name + ' applied. Restart Aurora Shell to see it.'); d.current = sel; d.exists = true; render(); } catch (_) { /* toast shown */ } }), status); box.append(act);
        box.append(el('div', 'sub', 'Each style sets the menu layout (Windows 11, Windows 10 tiles, Windows 7 or classic), colours, glass and taskbar position. It needs Aurora Shell 0.10 or newer; older versions ignore the layout. For a real classic Windows menu on the system Start button, use Open-Shell below. Your previous settings are copied to settings.json.before-style first.'));
        // Open-Shell
        const os = d.openShell; const c = el('div', 'card'); c.id = 'ss-openshell'; c.style.padding = '14px';
        c.append(el('b', '', 'Open-Shell (free, open source classic Start menu)'));
        c.append(el('div', 'sub', `Open-Shell is a separate program under the ${os.license} license. Aurora does not include it; it is installed from the official package source only if you choose to.`));
        const row = el('div', 'savebar');
        if (os.installed) { row.append(pill('Installed', GREEN), B('Open its settings', 'primary', async () => { try { await guard(() => call('openShellLaunch'), 'Opening Open-Shell settings'); } catch (_) { /* toast */ } }), B('Uninstall…', '', async () => { if (!(await confirmBox('Remove Open-Shell and go back to the normal Windows Start menu?', 'Uninstall'))) return; try { await guard(() => call('openShellRemove'), 'Open-Shell removed'); d.openShell.installed = false; render(); } catch (_) { /* toast */ } })); }
        else { row.append(pill('Not installed', GREY)); if (os.winget) row.append(B('Install with winget…', 'primary', async () => { if (!(await confirmBox('Install Open-Shell (Open-Shell.Open-Shell-Menu) with winget? Windows may ask for permission, and it replaces the Start button behaviour. You can uninstall it here later.', 'Install'))) return; try { await guard(() => call('openShellInstall'), 'Open-Shell installed'); const n = await call('startStyleInfo'); d.openShell = n.openShell; render(); } catch (_) { /* toast */ } })); else row.append(el('span', 'sub', 'winget was not found, so download it yourself from the link below.')); }
        const link = el('a', '', os.url); link.href = os.url; link.target = '_blank'; link.rel = 'noopener'; link.style.cssText = 'color:var(--accent);font-size:12px'; row.append(link);
        c.append(row); box.append(c);
      };
      render();
    }).catch((e) => box.replaceChildren(el('div', 'store-err', 'Could not read start menu settings: ' + errText(e))));
  };
  /* ---------- Taskbar styles and Dock styles (same engine): presets for Aurora Shell + optional open-source tools ---------- */
  const stylePage = (kind) => (box) => {
    box.style.gap = '12px'; box.dataset.page = kind; box.replaceChildren(el('div', 'muted', 'Reading settings…'));
    const confirmBox = (msg, yes) => new Promise((res) => { const back = el('div', 'ask-back'); const c = el('div', 'sheet'); const bar = el('div', 'savebar'); bar.append(B(yes, 'primary', () => { back.remove(); res(true); }), B('Cancel', '', () => { back.remove(); res(false); })); c.append(el('div', 'label', msg), bar); back.append(c); document.body.append(back); });
    const isDock = kind === 'dock';
    call('styleInfo', { kind }).then((d) => {
      let sel = d.current || d.presets[0].id;
      const render = () => {
        box.replaceChildren();
        box.append(el('div', 'muted', `Pick a look for Aurora Shell’s ${isDock ? 'dock' : 'taskbar'}. The preview updates as you choose; nothing changes until you press Apply. Restart Aurora Shell afterwards.`));
        const chips = el('div'); chips.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px';
        d.presets.forEach((p) => { const b = B(p.name + (d.current === p.id ? ' ✓' : ''), sel === p.id ? 'primary' : '', () => { sel = p.id; render(); }); b.dataset.style = p.id; chips.append(b); }); box.append(chips);
        const p = d.presets.find((x) => x.id === sel), t = d.themes[d.theme] || d.themes.aurora, g = p.settings.glass, dk = p.settings.dock;
        box.append(el('div', 'sub', p.note));
        const stage = el('div'); stage.id = kind + '-preview'; stage.dataset.style = p.id; stage.style.cssText = 'position:relative;height:150px;border-radius:12px;overflow:hidden;background:linear-gradient(135deg,#2b5876,#4e4376 55%,#c06c84)';
        const blur = g.style === 'none' ? 0 : Math.round(g.blur / 2); const alpha = p.settings.opacity == null ? 0.85 : Math.max(0.35, Math.min(1, p.settings.opacity));
        const ly = p.settings.layout || {}; const ICON = { small: 12, medium: 16, large: 22 }[ly.iconSize] || 16; const pos = isDock ? (ly.dockPosition || 'bottom') : 'bottom'; const vert = pos === 'left' || pos === 'right';
        const bar = el('div'); bar.id = kind + '-bar'; bar.dataset.autohide = String(dk.autoHide); bar.dataset.magnify = String(dk.magnify); bar.dataset.position = pos; bar.dataset.floating = String(!!ly.floatingBar); bar.dataset.icon = ly.iconSize || 'medium'; bar.dataset.labels = ly.labels || 'always'; bar.dataset.indicators = String(ly.indicators !== false);
        const left = p.settings.alignment === 'left'; bar.dataset.align = p.settings.alignment || 'center';
        const edge = g.style === 'crystal' || g.style === 'liquid' ? '.45' : '.12';
        const common = `background:${t.panel};opacity:${alpha};backdrop-filter:blur(${blur}px);border:1px solid rgba(255,255,255,${edge});display:flex;align-items:center;gap:8px;`;
        const hide = dk.autoHide ? '-26px' : null; const m = ly.floatingBar ? 8 : 0;
        if (isDock) {
          const place = { bottom: `bottom:${hide || '10px'};left:50%;transform:translateX(-50%)`, top: `top:${dk.autoHide ? '-26px' : '10px'};left:50%;transform:translateX(-50%)`, left: `left:${dk.autoHide ? '-30px' : '10px'};top:50%;transform:translateY(-50%)`, right: `right:${dk.autoHide ? '-30px' : '10px'};top:50%;transform:translateY(-50%)` }[pos];
          bar.style.cssText = `position:absolute;${place};padding:8px 12px;border-radius:16px;${vert ? 'flex-direction:column;' : ''}${common}`;
        } else bar.style.cssText = `position:absolute;left:${m}px;right:${m}px;bottom:${dk.autoHide ? '-26px' : m + 'px'};height:${ICON + 20}px;padding:0 10px;border-radius:${ly.floatingBar ? 14 : 0}px;justify-content:${left ? 'flex-start' : 'center'};${common}`;
        const names = ['Start', 'Search', 'Files', 'Web', 'Music', 'Chat'];
        ['▦', '🔎', '🗂', '🌐', '🎵', '💬'].forEach((ic, k) => {
          const cell = el('div'); cell.style.cssText = `display:flex;flex-direction:${vert || !isDock ? 'row' : 'column'};align-items:center;gap:2px;position:relative`;
          const x = el('span', '', ic); const sz = dk.magnify && k === 3 ? ICON + 8 : ICON; x.style.cssText = `font-size:${sz}px;color:${k === 0 ? t.accent : t.text};transition:font-size .15s`; cell.append(x);
          if (ly.labels === 'always' || (ly.labels === 'hover' && k === 3)) { const lb = el('span', '', names[k]); lb.style.cssText = `font-size:9px;color:${t.text};opacity:.85`; cell.append(lb); }
          if (ly.indicators !== false && (k === 1 || k === 3)) { const dot = el('i'); dot.style.cssText = `display:block;width:4px;height:4px;border-radius:50%;background:${t.accent};${isDock && !vert ? '' : 'position:absolute;bottom:-5px;left:50%'}`; cell.append(dot); }
          bar.append(cell);
        });
        stage.append(bar);
        if (dk.autoHide) { const hint = el('div', 'sub', 'Hidden until you move the mouse to the edge'); hint.style.cssText = 'position:absolute;left:0;right:0;bottom:4px;text-align:center;color:#fff;font-size:11px'; stage.append(hint); }
        if (p.settings.barsOnAllDisplays || ly.docks === 'all') { const m2 = el('div', 'sub', '+ also on your other monitors'); m2.style.cssText = 'position:absolute;top:8px;right:10px;color:#fff;font-size:11px'; stage.append(m2); }
        box.append(stage);
        box.append(el('div', 'sub', `Glass ${g.style}${p.settings.opacity != null ? ' · see-through ' + Math.round((1 - p.settings.opacity) * 100) + '%' : ''} · icons ${ly.iconSize || 'medium'}${isDock ? ' · dock on the ' + pos : ' · icons ' + (left ? 'left' : 'centred') + (ly.floatingBar ? ' · floating rounded bar' : '') + ' · labels ' + (ly.labels || 'always') + ' · ' + (ly.grouping === 'never' ? 'one button per window' : 'windows grouped by app')}${isDock && ly.indicators === false ? ' · no running dots' : ''} · ${dk.autoHide ? 'hides when idle' : 'always visible'}${dk.magnify ? ' · magnifies' : ''}${p.settings.barsOnAllDisplays || ly.docks === 'all' ? ' · all monitors' : ''}`));
        const act = el('div', 'savebar'); act.append(B('Apply to Aurora Shell', 'primary', async () => { try { await guard(() => call('styleApply', { kind, id: sel }), p.name + ' applied. Restart Aurora Shell to see it.'); d.current = sel; d.exists = true; render(); } catch (_) { /* toast shown */ } }), el('span', 'sub', d.exists ? '' : 'Aurora Shell has not saved settings on this PC yet; applying creates the file.')); box.append(act);
        box.append(el('div', 'sub', 'Needs Aurora Shell 0.10 or newer for layout options; older versions ignore them. Your old settings are copied to settings.json.before-style first.'));
        const c = el('div', 'card'); c.id = kind + '-tools'; c.style.cssText = 'padding:14px;display:grid;gap:8px'; c.append(el('b', '', 'Other open-source tools (optional)'));
        c.append(el('div', 'sub', 'These are separate programs with their own licenses. Aurora includes none of their code; it can only install them with winget after you confirm, and you can remove them here.'));
        d.tools.forEach((t) => { const r = el('div', 'list-row'); r.dataset.tool = t.id; const l = el('div'); l.append(el('div', '', `${t.name} · ${t.license}`), el('div', 'sub', t.what)); const right = el('div'); right.style.cssText = 'display:flex;gap:8px;align-items:center'; const link = el('a', '', 'Website'); link.href = t.url; link.target = '_blank'; link.rel = 'noopener'; link.style.cssText = 'color:var(--accent);font-size:12px';
          if (t.installed) { right.append(pill('Installed', GREEN), B('Uninstall…', '', async () => { if (!(await confirmBox(`Remove ${t.name}?`, 'Uninstall'))) return; try { await guard(() => call('styleToolAction', { id: t.id, action: 'remove' }), t.name + ' removed'); t.installed = false; render(); } catch (_) { /* toast */ } })); }
          else if (t.canInstall) right.append(B('Install…', '', async () => { if (!(await confirmBox(`Install ${t.name} (${t.license}) with winget? Windows may ask for permission.`, 'Install'))) return; try { await guard(() => call('styleToolAction', { id: t.id, action: 'install' }), t.name + ' installed'); t.installed = true; render(); } catch (_) { /* toast */ } }));
          right.append(link); r.append(l, right); c.append(r); });
        box.append(c);
      };
      render();
    }).catch((e) => box.replaceChildren(el('div', 'store-err', 'Could not read settings: ' + errText(e))));
  };
  CUSTOM.taskbarstyles = stylePage('taskbar'); CUSTOM.dockstyles = stylePage('dock');
  /* ---------- Auto-start and launcher ---------- */
  CUSTOM.autostart = (box) => {
    box.style.gap = '10px'; box.dataset.page = 'autostart'; box.replaceChildren(el('div', 'muted', 'Reading start-up settings…'));
    call('autostartInfo').then((d) => {
      box.replaceChildren(el('div', 'muted', 'Choose what happens when you sign in to Windows.'));
      d.modes.forEach((m) => {
        const r = el('div', 'list-row'); r.dataset.mode = m.id; r.style.cursor = 'pointer'; const l = el('div'); l.append(el('div', '', m.name + (d.mode === m.id ? ' ✓' : '')), el('div', 'sub', m.note));
        const b = B(d.mode === m.id ? 'Selected' : 'Choose', d.mode === m.id ? 'primary' : '', async () => { if (d.mode === m.id) return; try { await guard(() => call('autostartSet', { mode: m.id }), m.name + ' set'); CUSTOM.autostart(box); } catch (_) { /* toast */ } });
        r.append(l, b); box.append(r);
      });
      if (d.registered === false && d.mode !== 'off') box.append(el('div', 'store-err', 'Windows has not registered the start-up entry yet. Open Task Manager > Startup apps and make sure Aurora is not turned off there.'));
      const hk = el('div', 'card'); hk.id = 'as-hotkey'; hk.style.cssText = 'padding:14px;display:grid;gap:8px'; hk.append(el('b', '', 'Launcher hotkey'));
      hk.append(el('div', 'sub', d.hotkey ? 'Right now: ' + d.hotkey.split('+').join(' + ') : 'The launcher has no free hotkey right now.'));
      const inp = el('input', 'filter'); inp.id = 'as-hotkey-input'; inp.placeholder = 'For example Ctrl+Shift+Space'; inp.style.margin = '0'; const out = el('div', 'sub'); out.id = 'as-hotkey-out';
      const apply = async (reset) => { out.className = 'sub'; out.textContent = 'Checking…'; try { const r = await call('launcherHotkeySet', reset ? { reset: true } : { accel: inp.value }); out.className = 'store-ok'; out.textContent = 'Launcher hotkey is now ' + r.hotkey.split('+').join(' + ') + '.' + (r.warning ? ' ' + r.warning : ''); } catch (e) { out.className = 'store-err'; out.textContent = errText(e); } };
      const bar = el('div', 'savebar'); bar.append(inp, B('Set hotkey', 'primary', () => apply(false)), B('Back to default', '', () => apply(true))); hk.append(bar, out); box.append(hk);
      const f = el('div', 'card'); f.id = 'as-features'; f.style.cssText = 'padding:14px;display:grid;gap:6px'; f.append(el('b', '', 'What the launcher can do'));
      d.features.forEach(([t, w]) => { const r = el('div', 'list-row'); r.append(el('div', '', t), el('div', 'sub', w)); f.append(r); }); box.append(f);
    }).catch((e) => box.replaceChildren(el('div', 'store-err', 'Could not read start-up settings: ' + errText(e))));
  };
  /* ---------- Launcher backup and sync ---------- */
  CUSTOM.launchersync = (box) => {
    box.style.gap = '10px'; box.dataset.page = 'sync'; box.replaceChildren(el('div', 'muted', 'Reading backup settings…'));
    const confirmBox = (msg, yes) => new Promise((res) => { const back = el('div', 'ask-back'); const c = el('div', 'sheet'); const bar = el('div', 'savebar'); bar.append(B(yes, 'primary', () => { back.remove(); res(true); }), B('Cancel', '', () => { back.remove(); res(false); })); c.append(el('div', 'label', msg), bar); back.append(c); document.body.append(back); });
    const NAME = { shell: 'Aurora Shell settings', launcher: 'launcher data (quick links, snippets, notes, to-dos)' };
    call('syncInfo').then((d) => {
      box.replaceChildren(el('div', 'muted', 'Save your launcher and Aurora Shell settings to a file, or keep them in a folder that another tool syncs (OneDrive, Dropbox, Syncthing). Use the same folder on your other PCs and restore from it there. Aurora does not upload anything itself.'));
      const fcard = el('div', 'card'); fcard.id = 'sync-folder'; fcard.style.cssText = 'padding:14px;display:grid;gap:8px'; fcard.append(el('b', '', 'Sync folder'));
      fcard.append(el('div', 'sub', d.folder ? d.folder : 'No folder chosen yet.'));
      const fb = el('div', 'savebar'); fb.append(B(d.folder ? 'Change folder…' : 'Choose folder…', d.folder ? '' : 'primary', async () => { try { const f = await call('syncChooseFolder'); if (f) CUSTOM.launchersync(box); } catch (e) { toast(errText(e), true); } }));
      if (d.folder) fb.append(B('Save both to the folder', 'primary', async () => { try { await guard(() => call('syncSave', { what: 'both', target: 'folder' }), 'Saved to the sync folder'); CUSTOM.launchersync(box); } catch (_) { /* toast */ } })); fcard.append(fb); box.append(fcard);
      ['launcher', 'shell'].forEach((k) => {
        const c = el('div', 'card'); c.dataset.kind = k; c.style.cssText = 'padding:14px;display:grid;gap:8px'; c.append(el('b', '', k === 'shell' ? 'Aurora Shell settings' : 'Launcher data'));
        const info = k === 'launcher' ? (d.launcher ? `On this PC: ${d.launcher.quicklinks} quick links, ${d.launcher.snippets} snippets, ${d.launcher.notes} notes, ${d.launcher.todos} to-dos.` : 'The launcher is not running.') : (d.shellExists ? 'Aurora Shell has saved settings on this PC.' : 'Aurora Shell has not saved settings on this PC yet.');
        c.append(el('div', 'sub', info)); const fi = d.files[k];
        if (d.folder) c.append(el('div', 'sub', fi.exists ? `In the folder: saved ${fi.created ? new Date(fi.created).toLocaleString() : new Date(fi.modified).toLocaleString()}.` : 'Nothing in the folder yet.'));
        const bar = el('div', 'savebar');
        bar.append(B('Save to a file…', '', async () => { try { const r = await guard(() => call('syncSave', { what: k, target: 'file' })); if (r) toast('Saved to ' + r.where); } catch (_) { /* toast */ } }));
        bar.append(B('Restore from a file…', '', async () => { if (!(await confirmBox(`Replace your ${NAME[k]} with a backup file? A copy of what you have now is kept (.before-restore).`, 'Choose file'))) return; try { const r = await guard(() => call('syncRestore', { what: k, source: 'file' })); if (r) { toast('Restored. ' + (r.note || '')); CUSTOM.launchersync(box); } } catch (_) { /* toast */ } }));
        if (d.folder && fi.exists) bar.append(B('Restore from the folder', '', async () => { if (!(await confirmBox(`Replace your ${NAME[k]} with the copy in the sync folder? A copy of what you have now is kept (.before-restore).`, 'Restore'))) return; try { const r = await guard(() => call('syncRestore', { what: k, source: 'folder' })); if (r) { toast('Restored. ' + (r.note || '')); CUSTOM.launchersync(box); } } catch (_) { /* toast */ } }));
        c.append(bar); box.append(c);
      });
    }).catch((e) => box.replaceChildren(el('div', 'store-err', 'Could not read backup settings: ' + errText(e))));
  };
  /* ---------- Aurora Shell start-up options (inside the Auto-start page) ---------- */
  CUSTOM.shellstartup = (box) => {
    box.style.gap = '8px'; box.dataset.page = 'shellstartup'; box.replaceChildren(el('div', 'muted', 'Reading Aurora Shell start-up options…'));
    call('shellStartupInfo').then((d) => {
      box.replaceChildren(el('div', 'muted', 'What Aurora Shell does when it starts (needs Aurora Shell 0.10 or newer). “Start with Windows” is handled by the choice above, so it is not repeated here.'));
      if (d.doubleStart) box.append(el('div', 'store-err', 'Aurora Shell is also set to start with Windows by itself, so it may start twice. Turn one of them off.'));
      const row = (label, desc, val, apply) => { const r = el('div', 'list-row'); const l = el('div'); l.append(el('div', '', label), el('div', 'sub', desc)); const w = el('label', 'switch'); const i = el('input'); i.type = 'checkbox'; i.checked = !!val; w.append(i, el('span', 'track'), el('span', 'thumb')); i.onchange = async () => { try { await guard(() => apply(i.checked), 'Saved. Restart Aurora Shell to use it.'); } catch (_) { i.checked = !i.checked; } }; r.append(l, w); return r; };
      const flag = (k, label, desc) => { const r = row(label, desc, d[k], (v) => call('shellStartupSet', { patch: { [k]: v } })); r.dataset.flag = k; return r; };
      box.append(flag('openMenuOnStart', 'Open the start menu on start', 'Shows the menu once when Aurora Shell launches.'), flag('launcherAlways', 'Keep the launcher always ready', 'The quick bar hotkey works even when no other window is open.'), flag('restartOnCrash', 'Restart after a crash', 'Starts again by itself, at most 3 times in 5 minutes.'));
      const mods = el('div', 'card'); mods.style.cssText = 'padding:12px;display:grid;gap:6px'; mods.append(el('b', '', 'Parts to start'));
      const NAMES = { launcher: 'Launcher', bars: 'Taskbar', dock: 'Dock', groups: 'Window groups', corners: 'Hot corners', clipboard: 'Clipboard history', shelf: 'Shelf' };
      Object.keys(d.modules).forEach((m) => { const r = row(NAMES[m] || m, '', d.modules[m], (v) => call('shellStartupSet', { patch: { modules: { [m]: v } } })); r.dataset.module = m; mods.append(r); }); box.append(mods);
      if (!d.exists) box.append(el('div', 'sub', 'Aurora Shell has not saved settings on this PC yet; changing a switch creates the file.'));
    }).catch((e) => box.replaceChildren(el('div', 'store-err', 'Could not read Aurora Shell start-up options: ' + errText(e))));
  };
  /* ---------- Real taskbar transparency and Win key ---------- */
  CUSTOM.realtaskbar = (box) => {
    box.style.gap = '10px'; box.dataset.page = 'realtaskbar'; box.replaceChildren(el('div', 'muted', 'Reading taskbar settings…'));
    call('realTaskbarInfo').then((d) => {
      let st = JSON.parse(JSON.stringify(d.taskbarStyle)); const NAMES = { normal: 'On the desktop', maximized: 'Under a maximized window', start: 'When Start or Search is open' }; const LOOKN = { normal: 'Windows default', clear: 'Clear', tinted: 'Tinted', blur: 'Blur', acrylic: 'Acrylic' };
      const render = () => {
        box.replaceChildren(el('div', 'muted', 'Makes the real Windows taskbar clear, tinted, blurred or acrylic, with its own look for the desktop, a maximized window and an open Start menu. Aurora Shell does this while it runs; it needs Aurora Shell 0.11 or newer, and the taskbar goes back to normal when it stops.'));
        if (d.translucentTbInstalled) box.append(el('div', 'store-err', 'TranslucentTB is installed on this PC. Run only one taskbar transparency tool at a time (Aurora Shell’s or TranslucentTB), or they will fight over the taskbar.')); else box.append(el('div', 'sub', 'Tip: run only one taskbar transparency tool at a time. If you use TranslucentTB, keep this off.'));
        const on = el('div', 'list-row'); on.dataset.row = 'enabled'; const l = el('div'); l.append(el('div', '', 'Taskbar transparency'), el('div', 'sub', 'Off leaves your taskbar exactly as Windows draws it.')); const w = el('label', 'switch'); const i = el('input'); i.type = 'checkbox'; i.checked = st.enabled; i.onchange = () => { st.enabled = i.checked; render(); }; w.append(i, el('span', 'track'), el('span', 'thumb')); on.append(l, w); box.append(on);
        const chips = el('div'); chips.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px'; d.presets.forEach((p) => { const b = B(p.name, '', () => { for (const k of ['normal', 'maximized', 'start']) st[k] = { ...st[k], ...p.style[k] }; st.enabled = true; render(); }); b.dataset.preset = p.id; b.title = p.note; chips.append(b); }); box.append(chips);
        const stage = el('div'); stage.id = 'rt-preview'; stage.style.cssText = 'display:grid;grid-template-columns:repeat(3,1fr);gap:10px';
        ['normal', 'maximized', 'start'].forEach((k) => {
          const s = st[k]; const c = el('div', 'card'); c.dataset.state = k; c.style.cssText = 'padding:10px;display:grid;gap:8px'; c.append(el('b', '', NAMES[k]));
          const scr = el('div'); scr.style.cssText = 'position:relative;height:70px;border-radius:8px;overflow:hidden;background:linear-gradient(135deg,#2b5876,#4e4376 55%,#c06c84)';
          const bar = el('div'); bar.dataset.look = s.look; const a = s.look === 'clear' ? 0 : s.look === 'normal' ? 0.85 : s.alpha / 100; const bl = s.look === 'blur' || s.look === 'acrylic' ? 8 : 0; bar.style.cssText = `position:absolute;left:0;right:0;bottom:0;height:16px;background:${s.look === 'normal' ? 'rgba(32,32,36,.85)' : s.color};opacity:${s.look === 'normal' ? 1 : Math.max(a, 0.02)};backdrop-filter:blur(${bl}px)`; scr.append(bar); c.append(scr);
          const sel = el('select', 'filter'); sel.style.margin = '0'; sel.dataset.field = 'look'; d.looks.forEach((lk) => sel.append(Object.assign(el('option', '', LOOKN[lk]), { value: lk }))); sel.value = s.look; sel.onchange = () => { s.look = sel.value; render(); };
          const col = el('input'); col.type = 'color'; col.value = s.color; col.dataset.field = 'color'; col.disabled = s.look === 'normal' || s.look === 'clear'; col.onchange = () => { s.color = col.value.toLowerCase(); render(); };
          const al = el('input'); al.type = 'range'; al.min = 0; al.max = 100; al.value = s.alpha; al.dataset.field = 'alpha'; al.disabled = s.look === 'normal' || s.look === 'clear'; al.oninput = () => { s.alpha = Number(al.value); lab.textContent = 'Strength ' + s.alpha + '%'; }; al.onchange = () => render();
          const lab = el('div', 'sub', 'Strength ' + s.alpha + '%'); c.append(sel, col, lab, al); stage.append(c);
        });
        box.append(stage);
        const act = el('div', 'savebar'); act.append(B('Apply to Aurora Shell', 'primary', async () => { try { await guard(() => call('realTaskbarSet', { taskbarStyle: st }), 'Saved. Restart Aurora Shell to see it.'); } catch (_) { /* toast */ } }), el('span', 'sub', 'Your previous settings are copied to settings.json.before-style first.')); box.append(act);
        const wk = el('div', 'card'); wk.id = 'rt-winkey'; wk.style.cssText = 'padding:14px;display:grid;gap:8px'; wk.append(el('b', '', 'Windows key opens Aurora’s menu'));
        wk.append(el('div', 'sub', 'A lone press of the Windows key opens Aurora Shell’s start menu instead of the Windows one. Shortcuts like Win+E and Win+V keep working. If Aurora Shell is not running, the Windows key works normally. Needs Aurora Shell 0.11 or newer.'));
        const r = el('div', 'list-row'); const w2 = el('label', 'switch'); const i2 = el('input'); i2.type = 'checkbox'; i2.checked = d.replaceStart; i2.dataset.field = 'winkey'; i2.onchange = async () => { try { await guard(() => call('realTaskbarSet', { replaceStart: i2.checked }), i2.checked ? 'Windows key will open Aurora’s menu. Restart Aurora Shell.' : 'Windows key back to normal. Restart Aurora Shell.'); d.replaceStart = i2.checked; } catch (_) { i2.checked = !i2.checked; } }; w2.append(i2, el('span', 'track'), el('span', 'thumb')); r.append(el('div', '', 'Replace the Start menu'), w2); wk.append(r); box.append(wk);
      };
      render();
    }).catch((e) => box.replaceChildren(el('div', 'store-err', 'Could not read taskbar settings: ' + errText(e))));
  };
  /* ---------- Windows look and behaviour presets ---------- */
  CUSTOM.lookpresets = (box) => {
    box.style.gap = '10px'; box.dataset.page = 'lookpresets'; box.replaceChildren(el('div', 'muted', 'Reading your current settings…'));
    const confirmBox = (msg, yes) => new Promise((res) => { const back = el('div', 'ask-back'); const c = el('div', 'sheet'); const bar = el('div', 'savebar'); bar.append(B(yes, 'primary', () => { back.remove(); res(true); }), B('Cancel', '', () => { back.remove(); res(false); })); c.append(el('div', 'label', msg), bar); back.append(c); document.body.append(back); });
    let LAB = {}; const label = (id) => LAB[id] || id;
    call('lookPresetInfo').then((d) => { LAB = d.labels || {};
      box.replaceChildren(el('div', 'muted', 'Each preset flips a group of Windows settings in one click. You see exactly what changes first, and “Undo last preset” puts every switch back. File Explorer and the taskbar restart for a moment when you apply one.'));
      if (d.undo) { const u = el('div', 'savebar'); u.id = 'lp-undo'; u.append(B('Undo last preset', '', async () => { if (!(await confirmBox(`Put ${d.undo.count} switches back to how they were before “${(d.presets.find((p) => p.id === d.undo.preset) || {}).name || d.undo.preset}”?`, 'Undo'))) return; try { await guard(() => call('lookPresetUndo'), 'Switches put back'); CUSTOM.lookpresets(box); } catch (_) { /* toast */ } }), el('span', 'sub', 'Last preset applied ' + new Date(d.undo.at).toLocaleString())); box.append(u); }
      const grid = el('div'); grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:10px';
      d.presets.forEach((p) => {
        const c = el('div', 'card'); c.dataset.preset = p.id; c.style.cssText = 'padding:14px;display:grid;gap:8px;align-content:start'; c.append(el('b', '', p.icon + ' ' + p.name), el('div', 'sub', p.note));
        const list = el('div', 'sub'); list.dataset.changes = String(p.changes.length); list.textContent = p.changes.length ? `${p.changes.length} switch${p.changes.length > 1 ? 'es' : ''} would change: ` + p.changes.map((x) => label(x.id) + ' → ' + (x.to ? 'on' : 'off')).join(', ') : 'Already set this way. Nothing to change.'; c.append(list);
        const b = B(p.changes.length ? 'Apply…' : 'Applied ✓', p.changes.length ? 'primary' : '', async () => { if (!(await confirmBox(`Apply “${p.name}”? ${p.changes.length} switches change and File Explorer restarts for a moment.`, 'Apply'))) return; try { const r = await guard(() => call('lookPresetApply', { id: p.id }), p.name + ' applied'); CUSTOM.lookpresets(box); } catch (_) { CUSTOM.lookpresets(box); } }); b.disabled = !p.changes.length; c.append(b); grid.append(c);
      });
      box.append(grid);
    }).catch((e) => box.replaceChildren(el('div', 'store-err', 'Could not read settings: ' + errText(e))));
  };
  /* ---------- Window effects, schedules, volume rules and Restore Windows defaults ---------- */
  CUSTOM.windoweffects = (box) => {
    box.style.gap = '10px'; box.dataset.page = 'windowfx'; box.replaceChildren(el('div', 'muted', 'Reading window effect settings…'));
    const confirmBox = (msg, yes) => new Promise((res) => { const back = el('div', 'ask-back'); const c = el('div', 'sheet'); const bar = el('div', 'savebar'); bar.append(B(yes, 'primary', () => { back.remove(); res(true); }), B('Cancel', '', () => { back.remove(); res(false); })); c.append(el('div', 'label', msg), bar); back.append(c); document.body.append(back); });
    const save = (patch, msg) => guard(() => call('windowFxSet', patch), msg || 'Saved. Restart Aurora Shell to use it.');
    call('windowFxInfo').then((d) => {
      const sw = (label, desc, val, on, key) => { const r = el('div', 'list-row'); if (key) r.dataset.row = key; const l = el('div'); l.append(el('div', '', label), el('div', 'sub', desc)); const w = el('label', 'switch'); const i = el('input'); i.type = 'checkbox'; i.checked = !!val; i.onchange = async () => { try { await on(i.checked); } catch (_) { i.checked = !i.checked; } }; w.append(i, el('span', 'track'), el('span', 'thumb')); r.append(l, w); return r; };
      const sel = (opts, val, fn) => { const s = el('select', 'filter'); s.style.cssText = 'margin:0;width:auto'; opts.forEach((o) => s.append(Object.assign(el('option', '', o[1]), { value: o[0] }))); s.value = String(val); s.onchange = () => fn(s.value); return s; };
      const NAMES = { default: 'Windows default', square: 'Square', round: 'Round', small: 'Slightly round', none: 'None', mica: 'Mica', acrylic: 'Acrylic', tabbed: 'Tabbed', off: 'Off', on: 'On' };
      const render = (d2) => {
        d = d2 || d; box.replaceChildren(el('div', 'muted', 'Per-app window effects, schedules and volume rules, done by Aurora Shell while it runs (needs Aurora Shell 0.12 or newer). Every effect is undone when you remove the rule or turn Aurora Shell off. Restart Aurora Shell after changing settings.'));
        // ---- window rules ----
        const fx = d.fx; const c1 = el('div', 'card'); c1.dataset.section = 'rules'; c1.style.cssText = 'padding:14px;display:grid;gap:8px'; c1.append(el('b', '', 'Window rules'));
        c1.append(sw('Apply window rules', 'Opacity, always on top, corners, border colour, backdrop and dark title bar for the apps you list.', fx.enabled, async (v) => { await save({ fx: { ...fx, enabled: v } }); fx.enabled = v; }, 'fx-enabled'));
        fx.rules.forEach((r) => { const row = el('div', 'list-row'); row.dataset.rule = r.app; const l = el('div'); l.append(el('div', '', r.app), el('div', 'sub', [r.opacity !== 100 && `opacity ${r.opacity}%`, r.topmost && 'always on top', r.corners !== 'default' && `corners ${NAMES[r.corners]}`, r.border !== 'default' && `border ${r.border === 'none' ? 'none' : r.border}`, r.backdrop !== 'default' && `backdrop ${NAMES[r.backdrop]}`, r.dark && 'dark title bar'].filter(Boolean).join(' · '))); row.append(l, B('Remove', '', async () => { try { const f = await call('windowFxInfo'); const nf = { ...f.fx, rules: f.fx.rules.filter((x) => x.app !== r.app) }; await save({ fx: nf }, r.app + ' rule removed'); const n = await call('windowFxInfo'); render(n); } catch (_) { /* toast */ } })); c1.append(row); });
        if (!fx.rules.length) c1.append(el('div', 'sub', 'No rules yet. Add one below.'));
        const add = el('div'); add.id = 'fx-add'; add.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;align-items:end;border-top:1px solid var(--border);padding-top:10px';
        const app = el('input', 'filter'); app.placeholder = 'App name, e.g. notepad'; app.style.margin = '0'; app.dataset.f = 'app';
        const op = el('input'); op.type = 'range'; op.min = 20; op.max = 100; op.value = 100; op.dataset.f = 'opacity'; const opl = el('div', 'sub', 'Opacity 100%'); op.oninput = () => { opl.textContent = 'Opacity ' + op.value + '%'; };
        const top = el('label', 'sub'); const tc = el('input'); tc.type = 'checkbox'; tc.dataset.f = 'topmost'; top.append(tc, document.createTextNode(' Always on top'));
        const dark = el('label', 'sub'); const dc = el('input'); dc.type = 'checkbox'; dc.dataset.f = 'dark'; dark.append(dc, document.createTextNode(' Dark title bar'));
        const cor = sel(d.corners.map((x) => [x, NAMES[x]]), 'default', () => {}); cor.dataset.f = 'corners'; const bd = sel(d.backdrops.map((x) => [x, NAMES[x]]), 'default', () => {}); bd.dataset.f = 'backdrop';
        const bcol = el('input'); bcol.type = 'color'; bcol.value = '#38e1d6'; bcol.dataset.f = 'border'; const bon = el('label', 'sub'); const bc = el('input'); bc.type = 'checkbox'; bc.dataset.f = 'borderOn'; bon.append(bc, document.createTextNode(' Coloured border'));
        const out = el('div', 'sub'); out.id = 'fx-add-out';
        const addBtn = B('Add rule', 'primary', async () => { try { const W = { app: app.value, opacity: Number(op.value), topmost: tc.checked, dark: dc.checked, corners: cor.value, backdrop: bd.value, border: bc.checked ? bcol.value : 'default' }; const f = await call('windowFxInfo'); const nf = await call('windowFxRuleCheck', { fx: f.fx, rule: W }); await save({ fx: nf }, W.app.trim() + ' rule saved'); render(await call('windowFxInfo')); } catch (e) { out.className = 'store-err'; out.textContent = errText(e); } });
        add.append(app, el('div'), opl, op, top, dark, el('div', 'sub', 'Corners'), cor, el('div', 'sub', 'Backdrop'), bd, bon, bcol, addBtn); c1.append(add, out);
        c1.append(sw('Accent border on the active window', 'A coloured border follows the window you are using.', fx.accentBorder, async (v) => { await save({ fx: { ...fx, accentBorder: v, accentColor: fx.accentColor || '#38e1d6' } }); fx.accentBorder = v; }, 'fx-accent'));
        c1.append(sw('Focus follows mouse', 'The window under the pointer becomes active without clicking.', fx.focusFollowsMouse, async (v) => { await save({ fx: { ...fx, focusFollowsMouse: v } }); fx.focusFollowsMouse = v; }, 'fx-focus'));
        const arow = el('div', 'list-row'); const al = el('div'); al.append(el('div', '', 'Window animations'), el('div', 'sub', 'Open, close, minimise and maximise animations.')); arow.append(al, sel(d.animations.map((x) => [x, NAMES[x]]), fx.animations, async (v) => { try { await save({ fx: { ...fx, animations: v } }); fx.animations = v; } catch (_) { /* toast */ } })); c1.append(arow);
        box.append(c1);
        // ---- schedules ----
        const sc = d.schedule; const c2 = el('div', 'card'); c2.dataset.section = 'schedule'; c2.style.cssText = 'padding:14px;display:grid;gap:8px'; c2.append(el('b', '', 'Schedules'));
        const time = (val, fn) => { const t = el('input'); t.type = 'time'; t.value = val; t.onchange = () => fn(t.value); return t; };
        c2.append(sw('Dark mode at night', 'Switches Windows to dark at one time and back to light at another.', sc.theme.enabled, async (v) => { await save({ schedule: { ...sc, theme: { ...sc.theme, enabled: v } } }); sc.theme.enabled = v; }, 'sch-theme'));
        const tr = el('div', 'list-row'); const tl = el('div'); tl.append(el('div', '', 'Dark from / light from')); const tw = el('div'); tw.style.cssText = 'display:flex;gap:8px'; tw.append(time(sc.theme.darkAt, async (v) => { try { await save({ schedule: { ...sc, theme: { ...sc.theme, darkAt: v } } }); sc.theme.darkAt = v; } catch (_) { /* toast */ } }), time(sc.theme.lightAt, async (v) => { try { await save({ schedule: { ...sc, theme: { ...sc.theme, lightAt: v } } }); sc.theme.lightAt = v; } catch (_) { /* toast */ } })); tr.append(tl, tw); c2.append(tr);
        c2.append(sw('Rotate the wallpaper', sc.wallpaper.folder ? `Every ${sc.wallpaper.minutes} minutes from ${sc.wallpaper.folder}` : 'Choose a folder first.', sc.wallpaper.enabled, async (v) => { if (v && !sc.wallpaper.folder) throw new Error('Choose a wallpaper folder first'); await save({ schedule: { ...sc, wallpaper: { ...sc.wallpaper, enabled: v } } }); sc.wallpaper.enabled = v; }, 'sch-wall'));
        const wr = el('div', 'savebar'); wr.append(B('Choose wallpaper folder…', '', async () => { try { const f = await call('windowFxPickFolder'); if (!f) return; await save({ schedule: { ...sc, wallpaper: { ...sc.wallpaper, folder: f } } }, 'Folder saved'); render(await call('windowFxInfo')); } catch (e) { toast(errText(e), true); } }), sel([[5, 'every 5 minutes'], [15, 'every 15 minutes'], [30, 'every 30 minutes'], [60, 'every hour'], [180, 'every 3 hours'], [1440, 'every day']], sc.wallpaper.minutes, async (v) => { try { await save({ schedule: { ...sc, wallpaper: { ...sc.wallpaper, minutes: Number(v) } } }); sc.wallpaper.minutes = Number(v); } catch (_) { /* toast */ } })); c2.append(wr);
        c2.append(sw('Accent colour from the wallpaper', 'Picks the Windows accent colour from the current wallpaper.', sc.accentFromWallpaper, async (v) => { await save({ schedule: { ...sc, accentFromWallpaper: v } }); sc.accentFromWallpaper = v; }, 'sch-accent'));
        box.append(c2);
        // ---- volume rules ----
        const c3 = el('div', 'card'); c3.dataset.section = 'volume'; c3.style.cssText = 'padding:14px;display:grid;gap:8px'; c3.append(el('b', '', 'Volume rules'), el('div', 'sub', 'Keep an app at a set volume, for example Spotify at 40%.'));
        Object.entries(d.volumeRules).forEach(([a, v]) => { const row = el('div', 'list-row'); row.dataset.vol = a; row.append(el('div', '', `${a} = ${v}%`), B('Remove', '', async () => { try { const f = await call('windowFxInfo'); const vr = { ...f.volumeRules }; delete vr[a]; await save({ volumeRules: vr }, a + ' removed'); render(await call('windowFxInfo')); } catch (_) { /* toast */ } })); c3.append(row); });
        const va = el('div', 'savebar'); const vn = el('input', 'filter'); vn.placeholder = 'App, e.g. spotify'; vn.style.margin = '0'; vn.dataset.f = 'vapp'; const vv = el('input'); vv.type = 'number'; vv.min = 0; vv.max = 100; vv.value = 40; vv.dataset.f = 'vval'; vv.style.width = '80px'; const vo = el('div', 'sub'); vo.id = 'vol-out';
        va.append(vn, vv, B('Add', 'primary', async () => { try { const f = await call('windowFxInfo'); const nv = await call('windowFxVolumeCheck', { rules: f.volumeRules, app: vn.value, value: Number(vv.value) }); await save({ volumeRules: nv }, 'Volume rule saved'); render(await call('windowFxInfo')); } catch (e) { vo.className = 'store-err'; vo.textContent = errText(e); } })); c3.append(va, vo); box.append(c3);
        // ---- restore ----
        const c4 = el('div', 'card'); c4.id = 'fx-restore'; c4.style.cssText = 'padding:14px;display:grid;gap:8px'; c4.append(el('b', '', 'Restore Windows defaults'));
        c4.append(el('div', 'sub', 'Turns off every Aurora effect that changes Windows (window rules, accent border, focus follows mouse, window animations, taskbar transparency, Windows key, schedules) and puts back the Windows settings Aurora Shell saved before it first changed them.'));
        c4.append(el('div', 'sub', `Saved originals on this PC: ${d.saved.registry} Windows setting${d.saved.registry === 1 ? '' : 's'}, ${d.saved.spi} window behaviour${d.saved.spi === 1 ? '' : 's'}. They are never included in backups or sync.`));
        c4.append(sw('Put everything back when Aurora Shell closes', 'Windows looks go back to normal every time Aurora Shell quits.', d.restoreOnExit, async (v) => { await save({ restoreOnExit: v }); d.restoreOnExit = v; }, 'restore-on-exit'));
        const rb = el('div', 'savebar'); rb.append(B('Restore Windows defaults…', 'primary', async () => { if (!(await confirmBox('Turn off Aurora’s Windows effects and put your saved Windows settings back? File Explorer restarts for a moment. Wallpapers are not changed.', 'Restore'))) return; try { const r = await guard(() => call('restoreWindowsDefaults'), 'Windows defaults restored. Restart Aurora Shell.'); render(await call('windowFxInfo')); } catch (_) { render(await call('windowFxInfo')); } })); c4.append(rb); box.append(c4);
      };
      render(d);
    }).catch((e) => box.replaceChildren(el('div', 'store-err', 'Could not read window effect settings: ' + errText(e))));
  };
}
