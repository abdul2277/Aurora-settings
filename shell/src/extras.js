'use strict';
// Batch 4 helpers: backup/restore, hot corners, grid snap, saved window layouts, widgets maths,
// focus and game mode, onboarding tour, launcher history. Pure functions.
// Works in Node (require) and in the sandboxed renderer (window.AuroraExtras).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AuroraExtras = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // ---------- Backup / restore ----------
  const BACKUP = 'aurora-backup';
  const exportBackup = (settings, now = new Date()) => JSON.stringify({ format: BACKUP, version: 1, created: now.toISOString(), settings }, null, 2);
  // Returns the raw settings object; the caller runs it through settings.sanitize().
  function importBackup(text, maxBytes = 512 * 1024) {
    if (typeof text !== 'string' || text.length > maxBytes) throw new Error('Backup file is too large');
    let doc; try { doc = JSON.parse(text); } catch (_) { throw new Error('Backup file is not valid JSON'); }
    if (!doc || doc.format !== BACKUP || doc.version !== 1 || !doc.settings || typeof doc.settings !== 'object') throw new Error('Not an Aurora backup file');
    return doc.settings;
  }

  // ---------- Hot corners ----------
  const CORNER_ACTIONS = ['none', 'start', 'launcher', 'view', 'showdesk', 'widgets'];
  const CORNERS = ['tl', 'tr', 'bl', 'br'];
  function cornerAt(pt, bounds, size = 3) {
    const l = pt.x < bounds.x + size, r = pt.x >= bounds.x + bounds.width - size;
    const t = pt.y < bounds.y + size, b = pt.y >= bounds.y + bounds.height - size;
    return t && l ? 'tl' : t && r ? 'tr' : b && l ? 'bl' : b && r ? 'br' : null;
  }
  // State machine: fire once after the pointer rests in a corner for `dwell` ms; re-arm after leaving.
  function cornerStep(state, corner, now, dwell = 250) {
    const s = state || { corner: null, since: 0, fired: false };
    if (corner !== s.corner) return { next: { corner, since: now, fired: false }, fire: null };
    if (corner && !s.fired && now - s.since >= dwell) return { next: { ...s, fired: true }, fire: corner };
    return { next: s, fire: null };
  }
  function sanitizeCorners(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    return Object.fromEntries(CORNERS.map((c) => [c, CORNER_ACTIONS.includes(r[c]) ? r[c] : 'none']));
  }

  // ---------- Grid snap ----------
  // Cell (col,row) of a cols x rows grid, spanning spanC x spanR cells. Integer, gap-free tiling.
  function gridRect(a, cols, rows, col, row, spanC = 1, spanR = 1) {
    const ok = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
    if (!ok(cols, 1, 6) || !ok(rows, 1, 4) || !ok(col, 0, cols - 1) || !ok(row, 0, rows - 1) || !ok(spanC, 1, cols - col) || !ok(spanR, 1, rows - row)) return null;
    const xs = (i) => a.x + Math.floor((a.width * i) / cols); const ys = (j) => a.y + Math.floor((a.height * j) / rows);
    return { x: xs(col), y: ys(row), width: xs(col + spanC) - xs(col), height: ys(row + spanR) - ys(row) };
  }

  // ---------- Saved window layouts ----------
  // Match saved windows to current ones by app name (then title), each current window used once.
  // Two passes so an exact title match is never taken by an earlier app-only match.
  function planRestore(saved, current) {
    const list = saved || []; const cur = current || [];
    const used = new Set(); const picks = new Array(list.length).fill(null);
    list.forEach((s, i) => {
      const c = cur.find((w) => !used.has(w.hwnd) && w.app === s.app && w.title === s.title);
      if (c) { used.add(c.hwnd); picks[i] = c; }
    });
    list.forEach((s, i) => {
      if (picks[i]) return;
      const c = cur.find((w) => !used.has(w.hwnd) && w.app === s.app);
      if (c) { used.add(c.hwnd); picks[i] = c; }
    });
    return list.map((s, i) => picks[i] && { hwnd: picks[i].hwnd, x: s.x, y: s.y, width: s.width, height: s.height }).filter(Boolean);
  }
  const LAYOUT_NAME = /^[\p{L}\p{N} _-]{1,30}$/u;
  function sanitizeLayouts(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out = {};
    for (const [name, wins] of Object.entries(raw).slice(0, 10)) {
      if (!LAYOUT_NAME.test(name) || !Array.isArray(wins)) continue;
      const clean = wins.filter((w) => w && typeof w.app === 'string' && w.app.length <= 60 && ['x', 'y', 'width', 'height'].every((k) => Number.isInteger(w[k]) && Math.abs(w[k]) <= 20000) && w.width > 0 && w.height > 0)
        .slice(0, 30).map((w) => ({ app: w.app, title: typeof w.title === 'string' ? w.title.slice(0, 120) : '', x: w.x, y: w.y, width: w.width, height: w.height }));
      if (clean.length) out[name] = clean;
    }
    return out;
  }

  // ---------- Widgets ----------
  // Weeks of a month as arrays of 7 day numbers (0 = blank), weeks starting on Monday or Sunday.
  function calendarMonth(year, month, mondayFirst = true) {
    const first = new Date(year, month, 1).getDay(); const days = new Date(year, month + 1, 0).getDate();
    const offset = mondayFirst ? (first + 6) % 7 : first;
    const cells = [...Array(offset).fill(0), ...Array.from({ length: days }, (_, i) => i + 1)];
    while (cells.length % 7) cells.push(0);
    const weeks = []; for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
    return weeks;
  }
  // CPU use between two os.cpus() snapshots, 0-100.
  function cpuPercent(prev, next) {
    const sum = (cpus) => cpus.reduce((a, c) => { const t = c.times; a.idle += t.idle; a.total += t.user + t.nice + t.sys + t.idle + t.irq; return a; }, { idle: 0, total: 0 });
    if (!Array.isArray(prev) || !Array.isArray(next) || !prev.length) return null;
    const a = sum(prev), b = sum(next); const total = b.total - a.total;
    return total > 0 ? Math.round(100 * (1 - (b.idle - a.idle) / total)) : null;
  }
  function formatUptime(sec) {
    const s = Math.max(0, Math.floor(sec)); const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
    return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
  }

  // ---------- Focus mode ----------
  const isFocus = (focusUntil, now) => Number.isFinite(focusUntil) && focusUntil > now;
  const focusEnd = (minutes, now) => (Number.isInteger(minutes) && minutes > 0 && minutes <= 720 ? now + minutes * 60000 : 0);

  // ---------- Onboarding ----------
  const TOUR = [
    { title: 'Welcome to Aurora Shell', body: 'A free, open-source start menu, dock, taskbar and launcher. This takes 30 seconds.' },
    { title: 'Start menu', body: 'Ctrl+Alt+Space or the tray icon opens this menu. Type to search apps, files, Windows settings, or do math.' },
    { title: 'Launcher', body: 'Ctrl+Shift+Space opens the launcher anywhere. Type > for commands, clip for clipboard, win for windows, emoji for emoji.' },
    { title: 'Dock and taskbar', body: 'Ctrl+P pins the selected app. Right-click a pinned app to move or unpin it. Hover a window to preview it.' },
    { title: 'Make it yours', body: 'Settings has themes, hotkeys, hot corners, snippets and backups. Tools and Files have the rest.' }
  ];
  const tourStep = (i, key) => (key === 'next' ? Math.min(TOUR.length, i + 1) : key === 'back' ? Math.max(0, i - 1) : key === 'skip' ? TOUR.length : i);

  // ---------- Launcher history ----------
  const HIST_TYPES = ['command', 'launch'];
  function pushHistory(list, item, max = 8) {
    if (!item || !HIST_TYPES.includes(item.type) || typeof item.id !== 'string' || !/^[a-z0-9:_-]{1,60}$/i.test(item.id) || typeof item.title !== 'string') return (list || []).slice(0, max);
    const clean = { type: item.type, id: item.id, title: item.title.slice(0, 80) };
    return [clean, ...(list || []).filter((x) => !(x.type === clean.type && x.id === clean.id))].slice(0, max);
  }
  const sanitizeHistory = (raw) => (Array.isArray(raw) ? raw.reduceRight((l, x) => pushHistory(l, x), []) : []);
  // Note lines that match a query, for launcher search.
  function searchNotes(notes, query, limit = 3) {
    const q = String(query || '').trim().toLowerCase(); if (q.length < 2) return [];
    return String(notes || '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && l.toLowerCase().includes(q)).slice(0, limit);
  }

  return { exportBackup, importBackup, CORNER_ACTIONS, CORNERS, cornerAt, cornerStep, sanitizeCorners, gridRect, planRestore, sanitizeLayouts,
    calendarMonth, cpuPercent, formatUptime, isFocus, focusEnd, TOUR, tourStep, pushHistory, sanitizeHistory, searchNotes };
});
