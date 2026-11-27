'use strict';
// Launcher extensions and snippets. Extensions are JSON files (no code) in
// <userData>/extensions/*.json. Each defines commands built from a small set of SAFE actions:
//   { "type": "url", "url": "https://...{query}" }    open an https link (query is URL-encoded)
//   { "type": "copy", "text": "..." }                 copy text ({date}, {time}, {query} filled in)
//   { "type": "app", "id": "notepad" }                 launch an app the shell already knows
//   { "type": "setting", "id": "settings-display" }   open an allowlisted Windows Settings page
// Example file:
//   { "name": "Dev", "commands": [ { "title": "Search MDN", "keyword": "mdn",
//       "action": { "type": "url", "url": "https://developer.mozilla.org/search?q={query}" } } ] }
const path = require('path');

const MAX_FILE = 64 * 1024; const MAX_CMDS = 50; const MAX_SNIPPETS = 100;
const str = (v, max) => (typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : null);
const KEYWORD = /^[a-z0-9][a-z0-9_-]{0,19}$/i;

function validAction(a) {
  if (!a || typeof a !== 'object') return null;
  if (a.type === 'url') {
    const url = str(a.url, 500);
    if (!url) return null;
    try { const u = new URL(url.replace(/\{query\}/g, 'q')); if (u.protocol !== 'https:') return null; } catch (_) { return null; }
    return { type: 'url', url };
  }
  if (a.type === 'copy') { const text = str(a.text, 5000); return text ? { type: 'copy', text } : null; }
  if (a.type === 'app' || a.type === 'setting') {
    const id = str(a.id, 40); if (!id || !/^[a-z0-9_-]+$/i.test(id)) return null;
    if (a.type === 'setting' && !id.startsWith('settings-')) return null;
    return { type: a.type, id };
  }
  return null;
}

// Returns { name, commands: [...] } or throws with a readable reason.
function parseExtension(text, fileName = 'extension.json') {
  if (typeof text !== 'string' || text.length > MAX_FILE) throw new Error(`${fileName}: file too large`);
  let doc; try { doc = JSON.parse(text); } catch (_) { throw new Error(`${fileName}: not valid JSON`); }
  const name = str(doc && doc.name, 40) || path.basename(fileName, '.json').slice(0, 40);
  if (!Array.isArray(doc && doc.commands)) throw new Error(`${fileName}: needs a "commands" list`);
  const commands = [];
  doc.commands.slice(0, MAX_CMDS).forEach((c, i) => {
    const title = str(c && c.title, 80); const action = validAction(c && c.action);
    const keyword = c && typeof c.keyword === 'string' && KEYWORD.test(c.keyword) ? c.keyword.toLowerCase() : null;
    if (title && action) commands.push({ id: `ext:${name}:${i}`, title, keyword, action, source: name });
  });
  return { name, commands };
}

// Fill {query}, {date}, {time}. Query is URL-encoded for url actions.
function fillTemplate(text, { query = '', now = new Date(), url = false } = {}) {
  const pad = (n) => String(n).padStart(2, '0');
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const q = url ? encodeURIComponent(query) : query;
  return text.replace(/\{query\}/g, q).replace(/\{date\}/g, date).replace(/\{time\}/g, time);
}

// Snippets from settings: [{ keyword, text }]
function sanitizeSnippets(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set(); const out = [];
  for (const s of raw) {
    const keyword = s && typeof s.keyword === 'string' && KEYWORD.test(s.keyword) ? s.keyword.toLowerCase() : null;
    const text = s && typeof s.text === 'string' && s.text.length && s.text.length <= 5000 ? s.text : null;
    if (keyword && text && !seen.has(keyword) && out.length < MAX_SNIPPETS) { seen.add(keyword); out.push({ keyword, text }); }
  }
  return out;
}

// Built-in quick web searches (https only, fixed).
const WEB_SEARCH = {
  web: { title: 'Search the web', url: 'https://duckduckgo.com/?q={query}' },
  wiki: { title: 'Search Wikipedia', url: 'https://en.wikipedia.org/w/index.php?search={query}' },
  gh: { title: 'Search GitHub', url: 'https://github.com/search?q={query}' },
  yt: { title: 'Search YouTube', url: 'https://www.youtube.com/results?search_query={query}' },
  maps: { title: 'Search maps', url: 'https://www.openstreetmap.org/search?query={query}' }
};
module.exports = { parseExtension, validAction, fillTemplate, sanitizeSnippets, WEB_SEARCH, MAX_FILE };
