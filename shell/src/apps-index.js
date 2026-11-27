'use strict';
// Builds the start menu app list from Start Menu shortcut folders. Pure given an fs implementation.
// Each entry keeps its top-level Start Menu folder (e.g. "Accessories") for folder views.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SKIP = /(uninstall|readme|release notes|\bhelp\b|\bmanual\b|documentation|license)/i;
const idOf = (p) => 'app-' + crypto.createHash('sha1').update(p.toLowerCase()).digest('hex').slice(0, 10);

function scan(dirs, fsImpl = fs, { maxDepth = 4, max = 2000 } = {}) {
  const found = new Map();                                   // lowercase name -> entry (dedupe)
  const walk = (dir, depth, folder) => {
    if (depth > maxDepth || found.size >= max) return;
    let entries; try { entries = fsImpl.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full, depth + 1, depth === 0 ? e.name : folder);
      else if (/\.lnk$/i.test(e.name)) {
        const name = e.name.replace(/\.lnk$/i, '');
        if (SKIP.test(name) || found.has(name.toLowerCase())) continue;
        found.set(name.toLowerCase(), { id: idOf(full), name, path: full, folder: (folder || '').slice(0, 60) });
      }
    }
  };
  for (const d of dirs) walk(d, 0, '');
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}
const startMenuDirs = (env = process.env) => [
  env.ProgramData && path.join(env.ProgramData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
  env.APPDATA && path.join(env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs')
].filter(Boolean);
module.exports = { scan, startMenuDirs, idOf };
