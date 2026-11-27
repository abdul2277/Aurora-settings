'use strict';
// Batch 9 helpers: layout options, launcher quick links / aliases / per-command hotkeys / search history,
// script commands, window commands, extension store, and start-up options. Pure functions.
// Works in Node (require) and in the sandboxed renderer (window.AuroraB9).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AuroraB9 = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const pick = (v, list, d) => (list.includes(v) ? v : d);
  const bool = (v, d) => (typeof v === 'boolean' ? v : d);

  // ---------- Layout ----------
  const MENU_STYLES = ['win11', 'win10', 'win7', 'classic'];
  const LAYOUT_DEFAULT = { menuStyle: 'win11', iconSize: 'medium', floatingBar: false, labels: 'always', grouping: 'always', dockPosition: 'bottom', dockWindow: false, docks: 'primary', indicators: true };
  function sanitizeLayout(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    return {
      menuStyle: pick(r.menuStyle, MENU_STYLES, 'win11'),
      iconSize: pick(r.iconSize, ['small', 'medium', 'large'], 'medium'),
      floatingBar: bool(r.floatingBar, false),
      labels: pick(r.labels, ['always', 'hover', 'never'], 'always'),
      grouping: pick(r.grouping, ['always', 'never'], 'always'),
      dockPosition: pick(r.dockPosition, ['bottom', 'top', 'left', 'right'], 'bottom'),
      dockWindow: bool(r.dockWindow, false),
      docks: pick(r.docks, ['primary', 'all'], 'primary'),
      indicators: bool(r.indicators, true)
    };
  }
  const ICON_PX = { small: 28, medium: 40, large: 56 };
  // A dock window along one edge of a work area. Vertical docks are tall and thin.
  function dockBounds(workArea, position, count, iconSize = 'medium', margin = 8) {
    const icon = ICON_PX[iconSize] || 40; const pad = 10; const n = Math.max(1, count);
    const long = Math.min(n * (icon + 8) + pad * 2, (position === 'left' || position === 'right' ? workArea.height : workArea.width) - 2 * margin);
    const short = icon + pad * 2 + 8;                          // room for the running indicator
    const a = workArea;
    switch (position) {
      case 'top': return { x: a.x + Math.round((a.width - long) / 2), y: a.y + margin, width: long, height: short };
      case 'left': return { x: a.x + margin, y: a.y + Math.round((a.height - long) / 2), width: short, height: long };
      case 'right': return { x: a.x + a.width - short - margin, y: a.y + Math.round((a.height - long) / 2), width: short, height: long };
      default: return { x: a.x + Math.round((a.width - long) / 2), y: a.y + a.height - short - margin, width: long, height: short };
    }
  }
  // Floating bars sit inside the work area with a margin and rounded corners; flush bars span the edge.
  function barRect(workArea, height, floating) {
    const m = floating ? 8 : 0;
    return { x: workArea.x + m, y: workArea.y + workArea.height - height - m, width: workArea.width - 2 * m, height };
  }
  // Is a pinned app running? Compares a pinned item's name with process names, loosely.
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  function runningPins(pins, windows) {
    const procs = new Set((windows || []).map((w) => norm(w.app)));
    return pins.filter((p) => { const n = norm(p.name); return n.length >= 3 && [...procs].some((a) => a && (a === n || n.startsWith(a) || a.startsWith(n))); }).map((p) => p.id);
  }
  // Taskbar entries: one per app (grouped) or one per window.
  function taskbarEntries(windows, grouping) {
    if (grouping === 'never') return (windows || []).map((w) => ({ app: w.app, label: w.title, windows: [w] }));
    const m = new Map();
    for (const w of windows || []) { if (!m.has(w.app)) m.set(w.app, []); m.get(w.app).push(w); }
    return [...m].map(([app, ws]) => ({ app, label: app, windows: ws }));
  }

  // ---------- Launcher: quick links ----------
  const KW = /^[a-z0-9][a-z0-9_-]{0,19}$/i;
  function sanitizeQuickLinks(raw) {
    if (!Array.isArray(raw)) return [];
    const out = []; const seen = new Set();
    for (const q of raw) {
      const name = q && typeof q.name === 'string' ? q.name.trim().slice(0, 60) : '';
      const keyword = q && typeof q.keyword === 'string' && KW.test(q.keyword) ? q.keyword.toLowerCase() : '';
      const url = q && typeof q.url === 'string' ? q.url.trim() : '';
      let ok = false; try { const u = new URL(url.replace(/\{query\}/g, 'q')); ok = u.protocol === 'https:' && url.length <= 500; } catch (_) { ok = false; }
      if (!name || !ok || (keyword && seen.has(keyword))) continue;
      if (keyword) seen.add(keyword);
      out.push({ name, keyword, url });
      if (out.length >= 50) break;
    }
    return out;
  }
  // "gh | GitHub search | https://github.com/search?q={query}"
  const parseQuickLinkLines = (text) => sanitizeQuickLinks(String(text || '').split(/\r?\n/).map((l) => l.split('|').map((x) => x.trim())).filter((p) => p.length === 3).map(([keyword, name, url]) => ({ keyword, name, url })));
  const fillQuery = (url, q) => url.replace(/\{query\}/g, encodeURIComponent(q || ''));

  // ---------- Launcher: aliases, per-command hotkeys, search history ----------
  const TARGET = /^(app|cmd|script|link):[a-z0-9:_.-]{1,80}$/i;
  function sanitizeAliases(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const [a, t] of Object.entries(raw)) if (/^[a-z0-9][a-z0-9_-]{0,19}$/i.test(a) && typeof t === 'string' && TARGET.test(t) && Object.keys(out).length < 100) out[a.toLowerCase()] = t;
    return out;
  }
  function sanitizeCommandHotkeys(raw, normalizeAccelerator) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const [acc, t] of Object.entries(raw)) {
      const a = normalizeAccelerator(acc);
      if (a && typeof t === 'string' && TARGET.test(t) && Object.keys(out).length < 30) out[a] = t;
    }
    return out;
  }
  const pushSearch = (list, q, max = 20) => { const s = String(q || '').trim().slice(0, 100); return s.length < 2 ? (list || []).slice(0, max) : [s, ...(list || []).filter((x) => x !== s)].slice(0, max); };
  const sanitizeSearchHistory = (raw) => (Array.isArray(raw) ? raw.reduceRight((l, q) => (typeof q === 'string' ? pushSearch(l, q) : l), []) : []);

  // ---------- Script commands ----------
  // Files in the scripts folder: name.ps1 / name.cmd / name.bat. Optional header lines:
  //   # @aurora title: Clean my downloads      # @aurora mode: silent | output      # @aurora keyword: cleandl
  const SCRIPT_EXT = /\.(ps1|cmd|bat)$/i;
  const safeScriptName = (n) => typeof n === 'string' && SCRIPT_EXT.test(n) && /^[A-Za-z0-9 ._()-]{1,80}$/.test(n) && !n.startsWith('.');
  function parseScriptHeader(text, fileName) {
    const meta = { title: fileName.replace(SCRIPT_EXT, ''), mode: 'silent', keyword: '' };
    for (const line of String(text || '').split(/\r?\n/).slice(0, 30)) {
      const m = /^\s*(?:#|::|rem|REM)\s*@aurora\s+(title|mode|keyword)\s*:\s*(.+?)\s*$/.exec(line);
      if (!m) continue;
      if (m[1] === 'title') meta.title = m[2].slice(0, 60);
      if (m[1] === 'mode' && ['silent', 'output'].includes(m[2])) meta.mode = m[2];
      if (m[1] === 'keyword' && KW.test(m[2])) meta.keyword = m[2].toLowerCase();
    }
    return meta;
  }
  function sanitizeTrusted(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const [n, h] of Object.entries(raw)) if (safeScriptName(n) && /^[0-9a-f]{64}$/.test(h) && Object.keys(out).length < 200) out[n] = h;
    return out;
  }

  // ---------- Window commands ----------
  const WINDOW_COMMANDS = [
    ['left', 'Window: left half'], ['right', 'Window: right half'], ['maximize', 'Window: maximize'], ['center', 'Window: center'],
    ['top-left', 'Window: top-left quarter'], ['top-right', 'Window: top-right quarter'], ['bottom-left', 'Window: bottom-left quarter'], ['bottom-right', 'Window: bottom-right quarter'],
    ['left-third', 'Window: left third'], ['center-third', 'Window: center third'], ['right-third', 'Window: right third'],
    ['left-two-thirds', 'Window: left two thirds'], ['right-two-thirds', 'Window: right two thirds'], ['next-display', 'Window: move to next display'],
    ['minimize-all', 'Window: show desktop (minimize all)']
  ].map(([id, title]) => ({ id: 'win:' + id, title }));

  // ---------- Extension store (local registry) ----------
  function storeSearch(items, query, category) {
    const q = String(query || '').trim().toLowerCase();
    return (items || []).filter((p) => (!category || category === 'all' || p.category === category) && (!q || (p.name + ' ' + p.desc + ' ' + p.category).toLowerCase().includes(q)));
  }

  // ---------- Start-up ----------
  const MODULES = ['launcher', 'bars', 'dock', 'groups', 'corners', 'clipboard', 'shelf'];
  const STARTUP_DEFAULT = { withWindows: false, openMenuOnStart: false, launcherAlways: true, restartOnCrash: true, modules: Object.fromEntries(MODULES.map((m) => [m, m !== 'shelf'])) };
  function sanitizeStartup(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const mods = r.modules && typeof r.modules === 'object' ? r.modules : {};
    return {
      withWindows: bool(r.withWindows, false), openMenuOnStart: bool(r.openMenuOnStart, false),
      launcherAlways: bool(r.launcherAlways, true), restartOnCrash: bool(r.restartOnCrash, true),
      modules: Object.fromEntries(MODULES.map((m) => [m, bool(mods[m], STARTUP_DEFAULT.modules[m])]))
    };
  }
  // What to register at login: the real program path (a portable build runs from a temp copy).
  function loginItem({ packaged, execPath, appPath, portableExe }) {
    if (packaged) return { path: portableExe || execPath, args: ['--startup'] };
    return { path: execPath, args: [appPath, '--startup'] };
  }
  // Crash restarts: at most 3 within 5 minutes, so a broken build cannot loop forever.
  function allowRestart(history, now, max = 3, windowMs = 300000) {
    const recent = (history || []).filter((t) => now - t < windowMs);
    return { ok: recent.length < max, history: [...recent, now] };
  }

  return { MENU_STYLES, LAYOUT_DEFAULT, sanitizeLayout, ICON_PX, dockBounds, barRect, runningPins, taskbarEntries,
    sanitizeQuickLinks, parseQuickLinkLines, fillQuery, sanitizeAliases, sanitizeCommandHotkeys, pushSearch, sanitizeSearchHistory,
    safeScriptName, parseScriptHeader, sanitizeTrusted, WINDOW_COMMANDS, storeSearch, MODULES, STARTUP_DEFAULT, sanitizeStartup, loginItem, allowRestart };
});
