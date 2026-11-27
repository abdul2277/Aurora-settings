'use strict';
// Files tab helpers: path checks, quick access, listing, sorting, sizes, breadcrumbs, search.
// Pure given an fs implementation. File operations run in the main process only, after these checks.
const path = require('path');

// Local absolute Windows paths only: "C:\..." Device paths (\\?\, \\.\) and network shares are refused.
function checkPath(p) {
  if (typeof p !== 'string' || !p || p.length > 1024 || p.includes('\0')) return null;
  if (/^[\\/]{2}/.test(p)) return null;
  const n = path.win32.normalize(p);
  if (!/^[a-z]:\\/i.test(n)) return null;
  return n;
}
// A single file or folder name: no separators, no reserved characters or device names.
const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;
function isSafeName(name) {
  return typeof name === 'string' && name.length > 0 && name.length <= 200 && !/[<>:"/\\|?*\x00-\x1f]/.test(name)
    && !RESERVED.test(name) && name !== '.' && name !== '..' && !/[ .]$/.test(name);
}
// True when child is inside (or equal to) parent; stops moving a folder into itself.
const isInside = (child, parent) => { const c = child.toLowerCase(), p = parent.toLowerCase().replace(/\\$/, ''); return c === p || c.startsWith(p + '\\'); };

function quickAccess(env = process.env, exists = () => true) {
  const home = env.USERPROFILE;
  const places = home ? [['Home', home], ['Desktop', path.win32.join(home, 'Desktop')], ['Documents', path.win32.join(home, 'Documents')],
    ['Downloads', path.win32.join(home, 'Downloads')], ['Pictures', path.win32.join(home, 'Pictures')], ['Music', path.win32.join(home, 'Music')],
    ['Videos', path.win32.join(home, 'Videos')]] : [];
  const drives = 'CDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((l) => [`${l}:`, `${l}:\\`]);
  return [...places, ...drives].filter(([, p]) => exists(p)).map(([name, p]) => ({ name, path: p }));
}

const HIDDEN = /^(desktop\.ini|thumbs\.db|\$recycle\.bin|system volume information|ntuser\..*|\..*)$/i;
function listDir(dir, fsImpl, { showHidden = false, max = 1000 } = {}) {
  const ents = fsImpl.readdirSync(dir, { withFileTypes: true });
  const out = [];
  for (const e of ents) {
    if (!showHidden && HIDDEN.test(e.name)) continue;
    const full = path.win32.join(dir, e.name);
    let size = 0, mtime = 0;
    try { const st = fsImpl.statSync(full); size = st.size; mtime = st.mtimeMs; } catch (_) { continue; }
    out.push({ name: e.name, path: full, dir: e.isDirectory(), size: e.isDirectory() ? 0 : size, mtime });
    if (out.length >= max) break;
  }
  return sortEntries(out);
}
function sortEntries(list, by = 'name') {
  const cmp = { name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
    date: (a, b) => b.mtime - a.mtime, size: (a, b) => b.size - a.size }[by] || ((a, b) => a.name.localeCompare(b.name));
  return list.slice().sort((a, b) => (a.dir !== b.dir ? (a.dir ? -1 : 1) : cmp(a, b)));
}
function formatSize(n) {
  if (!Number.isFinite(n) || n < 0) return '';
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; let v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return (i === 0 ? String(v) : v.toFixed(v < 10 ? 1 : 0)) + ' ' + u[i];
}
function breadcrumbs(p) {
  const n = checkPath(p); if (!n) return [];
  const parts = n.split('\\').filter(Boolean); const out = [];
  parts.forEach((part, i) => out.push({ name: part, path: parts.slice(0, i + 1).join('\\') + (i === 0 ? '\\' : '') }));
  return out;
}
const parentOf = (p) => { const n = checkPath(p); if (!n) return null; const d = path.win32.dirname(n); return d === n ? null : d; };

// Name search under a folder (breadth-first, bounded depth and count).
function searchTree(root, query, fsImpl, { maxDepth = 4, max = 200, maxDirs = 3000 } = {}) {
  const q = String(query || '').trim().toLowerCase(); if (!q) return [];
  const out = []; const queue = [[root, 0]]; let dirs = 0;
  while (queue.length && out.length < max && dirs < maxDirs) {
    const [dir, depth] = queue.shift(); dirs++;
    let ents; try { ents = fsImpl.readdirSync(dir, { withFileTypes: true }); } catch (_) { continue; }
    for (const e of ents) {
      if (HIDDEN.test(e.name)) continue;
      const full = path.win32.join(dir, e.name);
      if (e.name.toLowerCase().includes(q)) out.push({ name: e.name, path: full, dir: e.isDirectory() });
      if (e.isDirectory() && depth < maxDepth && !/^(node_modules|\.git|appdata)$/i.test(e.name)) queue.push([full, depth + 1]);
      if (out.length >= max) break;
    }
  }
  return out;
}
// Copy/move target "name (2).ext" when the name is taken.
function uniqueName(name, taken) {
  if (!taken.has(name.toLowerCase())) return name;
  const ext = path.win32.extname(name); const base = name.slice(0, name.length - ext.length);
  for (let i = 2; i < 1000; i++) { const n = `${base} (${i})${ext}`; if (!taken.has(n.toLowerCase())) return n; }
  throw new Error('Too many copies');
}
const TEXT_EXT = /\.(txt|md|log|json|js|ts|css|html|xml|csv|ini|cfg|yml|yaml|py|ps1|bat|cmd|c|h|cpp|cs|java|rs|go|sql)$/i;
module.exports = { checkPath, isSafeName, isInside, quickAccess, listDir, sortEntries, formatSize, breadcrumbs, parentOf, searchTree, uniqueName, TEXT_EXT };
