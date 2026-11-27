'use strict';
// Recent files for start menu search, read from the Windows "Recent" folder of shortcuts
// (%APPDATA%\Microsoft\Windows\Recent). Only names and ids go to the renderer; paths stay here.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const idOf = (p) => 'file-' + crypto.createHash('sha1').update(p.toLowerCase()).digest('hex').slice(0, 10);
const recentDir = (env = process.env) => (env.APPDATA ? path.join(env.APPDATA, 'Microsoft', 'Windows', 'Recent') : null);

// Newest first. Folders and non-.lnk files are skipped; "name.ext.lnk" becomes "name.ext".
function scanRecent(dir, fsImpl = fs, max = 200) {
  if (!dir) return [];
  let entries; try { entries = fsImpl.readdirSync(dir, { withFileTypes: true }); } catch (_) { return []; }
  const out = [];
  for (const e of entries) {
    if (e.isDirectory() || !/\.lnk$/i.test(e.name)) continue;
    const name = e.name.replace(/\.lnk$/i, '');
    if (!/\.[a-z0-9]{1,8}$/i.test(name)) continue;            // folders and apps have no extension
    const full = path.join(dir, e.name);
    let mtime = 0; try { mtime = fsImpl.statSync(full).mtimeMs; } catch (_) { /* keep 0 */ }
    out.push({ id: idOf(full), name, path: full, mtime });
  }
  return out.sort((a, b) => b.mtime - a.mtime).slice(0, max);
}
module.exports = { scanRecent, recentDir, idOf };
