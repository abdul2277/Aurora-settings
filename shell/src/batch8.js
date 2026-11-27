'use strict';
// Batch 8 helpers: file shelf, live tiles, notification history, desktop organizer, desktop groups,
// accessibility options. Pure functions.
// Works in Node (require) and in the sandboxed renderer (window.AuroraB8).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AuroraB8 = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const isLocalPath = (p) => typeof p === 'string' && p.length <= 1024 && !p.includes('\0') && /^[a-z]:\\/i.test(p) && !/^[\\/]{2}/.test(p);
  const baseName = (p) => String(p).split(/[\\/]/).filter(Boolean).pop() || p;

  // ---------- Shelf: a temporary stash of file paths (memory only) ----------
  const MAX_SHELF = 50;
  function shelfAdd(list, paths) {
    const out = (list || []).slice();
    for (const p of paths || []) if (isLocalPath(p) && !out.includes(p)) out.unshift(p);
    return out.slice(0, MAX_SHELF);
  }
  const shelfRemove = (list, p) => (list || []).filter((x) => x !== p);

  // ---------- Live tiles ----------
  // Small cards for the start menu built from data the shell already has.
  function tiles({ now = new Date(), todos = [], notes = '', weather = null, stats = null, unread = 0, hour24 = false } = {}) {
    const pad = (n) => String(n).padStart(2, '0');
    let h = now.getHours(); const ampm = h < 12 ? 'AM' : 'PM'; if (!hour24) h = h % 12 || 12;
    const open = todos.filter((t) => !t.done);
    const next = open.filter((t) => t.due).sort((a, b) => a.due - b.due)[0] || open[0];
    const out = [
      { id: 'clock', title: 'Time', big: `${hour24 ? pad(h) : h}:${pad(now.getMinutes())}${hour24 ? '' : ' ' + ampm}`, small: now.toDateString() },
      { id: 'todo', title: 'To-do', big: String(open.length), small: next ? next.text : 'All done', tab: 'widgets' },
      { id: 'notes', title: 'Notes', big: String(String(notes).split(/\r?\n/).filter((l) => l.trim()).length), small: 'lines', tab: 'notes' }
    ];
    if (weather) out.push({ id: 'weather', title: weather.place || 'Weather', big: `${weather.temp}°${weather.unit}`, small: weather.text, tab: 'tools' });
    if (stats && Number.isFinite(stats.cpu)) out.push({ id: 'cpu', title: 'CPU', big: stats.cpu + '%', small: `${Math.round((100 * stats.memUsed) / stats.memTotal)}% memory`, tab: 'widgets' });
    if (unread) out.push({ id: 'unread', title: 'Notifications', big: String(unread), small: 'unread', tab: 'widgets' });
    return out;
  }

  // ---------- Notification history (the shell's own notifications) ----------
  const MAX_NOTIFS = 50;
  function pushNotif(list, n, now = Date.now()) {
    if (!n || typeof n.title !== 'string' || !n.title.trim()) return list || [];
    return [{ title: n.title.slice(0, 80), body: String(n.body || '').slice(0, 200), at: now, read: false }, ...(list || [])].slice(0, MAX_NOTIFS);
  }
  const markAllRead = (list) => (list || []).map((n) => ({ ...n, read: true }));
  const unreadCount = (list) => (list || []).filter((n) => !n.read).length;

  // ---------- Desktop organizer ----------
  const CATEGORIES = {
    Images: /\.(png|jpe?g|gif|bmp|webp|svg|heic|ico|tiff?)$/i,
    Documents: /\.(pdf|docx?|xlsx?|pptx?|txt|md|rtf|odt|ods|csv)$/i,
    Archives: /\.(zip|rar|7z|tar|gz|bz2|xz|iso)$/i,
    Installers: /\.(exe|msi|msix|appx)$/i,
    Media: /\.(mp3|wav|flac|m4a|ogg|mp4|mkv|mov|avi|webm)$/i,
    Code: /\.(js|ts|py|java|cs|cpp|c|h|json|xml|html|css|ps1|bat|sh)$/i
  };
  const SKIP = /\.(lnk|url|ini)$/i;                         // leave shortcuts and system files on the desktop
  // Plan moves of desktop files (not folders) into Desktop\Organized\<Category>.
  function planOrganize(entries, desktop) {
    const moves = [];
    for (const e of entries || []) {
      if (!e || e.dir || SKIP.test(e.name) || /^desktop\.ini$/i.test(e.name)) continue;
      const cat = Object.keys(CATEGORIES).find((k) => CATEGORIES[k].test(e.name));
      if (!cat) continue;
      moves.push({ from: `${desktop}\\${e.name}`, to: `${desktop}\\Organized\\${cat}\\${e.name}`, category: cat });
    }
    return moves;
  }
  const undoPlan = (done) => (done || []).map((m) => ({ from: m.to, to: m.from })).reverse();

  // ---------- Desktop groups (fences-style windows showing a folder) ----------
  function sanitizeGroups(raw) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    for (const g of raw) {
      if (!g || typeof g.name !== 'string' || !g.name.trim() || !isLocalPath(g.path)) continue;
      const n = (v, d, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);
      out.push({ id: typeof g.id === 'string' && /^[a-z0-9]{1,16}$/i.test(g.id) ? g.id : 'g' + out.length, name: g.name.trim().slice(0, 40), path: g.path,
        x: n(g.x, 40 + 30 * out.length, -20000, 20000), y: n(g.y, 40 + 30 * out.length, -20000, 20000), width: n(g.width, 320, 180, 1600), height: n(g.height, 260, 120, 1200) });
      if (out.length >= 8) break;
    }
    return out;
  }

  // ---------- Accessibility ----------
  const A11Y_DEFAULT = { textScale: 100, reduceMotion: false, highContrast: false, strongFocus: false };
  function sanitizeA11y(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    return {
      textScale: [100, 115, 130, 150].includes(r.textScale) ? r.textScale : 100,
      reduceMotion: r.reduceMotion === true, highContrast: r.highContrast === true, strongFocus: r.strongFocus === true
    };
  }
  // Classes and the zoom level for a window.
  const a11yClasses = (a) => { const s = sanitizeA11y(a); return { zoom: s.textScale / 100, classes: [s.reduceMotion && 'a11y-still', s.highContrast && 'a11y-contrast', s.strongFocus && 'a11y-focus'].filter(Boolean) }; };

  return { isLocalPath, baseName, MAX_SHELF, shelfAdd, shelfRemove, tiles, pushNotif, markAllRead, unreadCount, MAX_NOTIFS,
    CATEGORIES, planOrganize, undoPlan, sanitizeGroups, A11Y_DEFAULT, sanitizeA11y, a11yClasses };
});
