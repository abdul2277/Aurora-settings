// Backup and restore for the launcher and Aurora Shell. Every file read back is checked here before it is used.
//  - Aurora Shell settings use the shell's own backup format ({ format: 'aurora-backup', version: 1, created, settings }).
//    Only the envelope is checked here; the shell cleans the settings itself when it loads them.
//  - The Aurora Settings launcher (quick links, snippets, notes, to-dos, hotkey) has its own small format.
const SHELL_FORMAT = 'aurora-backup', LAUNCHER_FORMAT = 'aurora-launcher-backup';
const MAX_SHELL = 512 * 1024, MAX_LAUNCHER = 1024 * 1024;
const FILES = { shell: 'aurora-shell-settings.json', launcher: 'aurora-launcher-data.json' };

const str = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, max) : '');
const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0);
const parse = (text, max, what) => {
  if (typeof text !== 'string' || text.length > max) throw new Error('Backup file is too large');
  let doc; try { doc = JSON.parse(text); } catch (_) { throw new Error('Backup file is not valid JSON'); }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw new Error(`Not an Aurora ${what} backup file`); return doc;
};

// Private or per-machine keys that never travel in a backup: the AI setup (the key itself is kept encrypted by the shell and is never
// in settings), the shell's own folder-sync choice, trusted scripts, and the Windows start-up options.
const PRIVATE_KEYS = ['ai', 'sync', 'trustedScripts', 'startup', 'restore'];
const withoutPrivate = (s) => Object.fromEntries(Object.entries(s && typeof s === 'object' && !Array.isArray(s) ? s : {}).filter(([k]) => !PRIVATE_KEYS.includes(k)));
function buildShellBackup(settings, now = new Date()) {
  return JSON.stringify({ format: SHELL_FORMAT, version: 1, created: now.toISOString(), settings: withoutPrivate(settings) }, null, 2);
}
/** Incoming backup settings on top of this PC's private keys, so a restore never swaps in someone else's AI, sync or start-up choices. */
function mergeShellRestore(current, incoming) {
  const cur = current && typeof current === 'object' && !Array.isArray(current) ? current : {}; const out = withoutPrivate(incoming);
  for (const k of PRIVATE_KEYS) if (k in cur) out[k] = cur[k];
  return out;
}
function parseShellBackup(text) {
  const doc = parse(text, MAX_SHELL, 'Shell');
  if (doc.format !== SHELL_FORMAT || doc.version !== 1 || !doc.settings || typeof doc.settings !== 'object' || Array.isArray(doc.settings)) throw new Error('Not an Aurora backup file');
  return { settings: doc.settings, created: str(doc.created, 40) };
}

function buildLauncherBackup(d, now = new Date()) {
  const x = d && typeof d === 'object' ? d : {};
  return JSON.stringify({ format: LAUNCHER_FORMAT, version: 1, created: now.toISOString(), data: { hotkey: x.hotkey || '', quicklinks: x.quicklinks || [], snippets: x.snippets || [], notes: x.notes || [], todos: x.todos || [] } }, null, 2);
}
/** Clean every list: wrong shapes are dropped and text is length-limited, so a hand-edited file cannot break the launcher. */
function sanitizeLauncherData(v) {
  const x = v && typeof v === 'object' ? v : {}; const arr = (a, max) => (Array.isArray(a) ? a.slice(0, max) : []);
  const seen = (list, key) => { const s = new Set(); return list.filter((i) => (s.has(i[key]) ? false : s.add(i[key]))); };
  const quicklinks = seen(arr(x.quicklinks, 300).filter((q) => q && /^[a-z0-9]{1,12}$/.test(q.key) && typeof q.url === 'string' && /^https?:\/\//i.test(q.url) && q.url.length <= 2000).map((q) => ({ key: q.key, name: str(q.name, 40) || q.key, url: q.url })), 'key');
  const snippets = seen(arr(x.snippets, 500).filter((s) => s && /^[a-z0-9]{1,20}$/.test(s.trigger) && typeof s.text === 'string').map((s) => ({ name: str(s.name, 60) || s.trigger, trigger: s.trigger, text: str(s.text, 20000) })), 'trigger');
  const id = (v2) => (typeof v2 === 'string' && /^[a-z0-9]{3,20}$/i.test(v2) ? v2 : Date.now().toString(36) + Math.random().toString(36).slice(2, 5));
  const notes = arr(x.notes, 500).filter((n) => n && typeof n.text === 'string' && n.text.trim()).map((n) => ({ id: id(n.id), text: str(n.text, 5000), t: num(n.t) || Date.now() }));
  const todos = arr(x.todos, 500).filter((t) => t && typeof t.text === 'string' && t.text.trim()).map((t) => ({ id: id(t.id), text: str(t.text, 500), done: t.done === true, t: num(t.t) || Date.now() }));
  const hotkey = typeof x.hotkey === 'string' && /^[A-Za-z0-9+]{3,40}$/.test(x.hotkey) ? x.hotkey : '';
  return { hotkey, quicklinks, snippets, notes, todos };
}
function parseLauncherBackup(text) {
  const doc = parse(text, MAX_LAUNCHER, 'launcher');
  if (doc.format !== LAUNCHER_FORMAT || doc.version !== 1 || !doc.data || typeof doc.data !== 'object') throw new Error('Not an Aurora launcher backup file');
  return { data: sanitizeLauncherData(doc.data), created: str(doc.created, 40) };
}
const counts = (d) => ({ quicklinks: d.quicklinks.length, snippets: d.snippets.length, notes: d.notes.length, todos: d.todos.length });

/** For a synced folder: which of two backups (a file in the folder, or what is on this PC) is newer? 'folder' | 'local' | 'same'. */
function newer(folderCreated, localTime) {
  const f = Date.parse(folderCreated), l = Number(localTime);
  if (!Number.isFinite(f)) return 'local'; if (!Number.isFinite(l) || l <= 0) return 'folder';
  return Math.abs(f - l) < 2000 ? 'same' : f > l ? 'folder' : 'local';
}

module.exports = { PRIVATE_KEYS, withoutPrivate, mergeShellRestore, SHELL_FORMAT, LAUNCHER_FORMAT, FILES, buildShellBackup, parseShellBackup, buildLauncherBackup, parseLauncherBackup, sanitizeLauncherData, counts, newer };
