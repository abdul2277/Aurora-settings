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
}
