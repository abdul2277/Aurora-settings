'use strict';
// "Pro"-style extras, free: optional AI (your own key or a local model), settings sync through a folder you
// choose, and a library file for snippets, quick links, aliases, hotkeys and bookmarks. Pure functions.
// The API key is NEVER part of settings, exports or sync files; the main process keeps it encrypted on disk.

// ---------- AI (off by default) ----------
const AI_DEFAULT = { enabled: false, provider: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', maxTokens: 600 };
// Allowed endpoints: any https URL, or plain http only for this computer (a local model such as Ollama).
function validBaseUrl(u) {
  try {
    const x = new URL(String(u));
    if (x.username || x.password) return false;
    if (x.protocol === 'https:') return true;
    return x.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(x.hostname);
  } catch (_) { return false; }
}
function sanitizeAi(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const provider = ['openai', 'ollama'].includes(r.provider) ? r.provider : AI_DEFAULT.provider;
  const baseUrl = typeof r.baseUrl === 'string' && r.baseUrl.length <= 300 && validBaseUrl(r.baseUrl) ? r.baseUrl.replace(/\/+$/, '') : (provider === 'ollama' ? 'http://localhost:11434' : AI_DEFAULT.baseUrl);
  const model = typeof r.model === 'string' && /^[A-Za-z0-9._:/-]{1,80}$/.test(r.model) ? r.model : AI_DEFAULT.model;
  const maxTokens = Number.isInteger(r.maxTokens) && r.maxTokens >= 50 && r.maxTokens <= 4000 ? r.maxTokens : AI_DEFAULT.maxTokens;
  return { enabled: r.enabled === true, provider, baseUrl, model, maxTokens };
}
const SYSTEM_PROMPTS = {
  ask: 'You are a concise assistant inside a desktop launcher. Answer briefly.',
  translate: 'Translate the user text into English. If it is already English, translate it into Arabic. Reply with the translation only.',
  fix: 'Fix spelling and grammar in the user text. Keep its meaning and tone. Reply with the corrected text only.',
  summarize: 'Summarize the user text in 3 short bullet points.'
};
// Build the HTTP request. The key is added by the main process at send time, never here.
function buildAiRequest(cfg, prompt, mode = 'ask') {
  const c = sanitizeAi(cfg);
  const text = String(prompt || '').trim().slice(0, 8000);
  if (!text) throw new Error('Type a question first');
  const messages = [{ role: 'system', content: SYSTEM_PROMPTS[mode] || SYSTEM_PROMPTS.ask }, { role: 'user', content: text }];
  if (c.provider === 'ollama') return { url: c.baseUrl + '/api/chat', body: { model: c.model, messages, stream: false }, needsKey: false };
  return { url: c.baseUrl + '/chat/completions', body: { model: c.model, messages, max_tokens: c.maxTokens }, needsKey: true };
}
function parseAiResponse(json, provider) {
  const t = provider === 'ollama' ? json && json.message && json.message.content
    : json && Array.isArray(json.choices) && json.choices[0] && json.choices[0].message && json.choices[0].message.content;
  if (typeof t !== 'string' || !t.trim()) throw new Error((json && json.error && (json.error.message || json.error)) || 'No answer');
  return t.trim().slice(0, 8000);
}

// ---------- Library: snippets, quick links, aliases, hotkeys, bookmarks ----------
const LIB = 'aurora-library';
const LIB_KEYS = ['snippets', 'quickLinks', 'aliases', 'commandHotkeys', 'bookmarks'];
const exportLibrary = (s) => JSON.stringify({ format: LIB, version: 1, ...Object.fromEntries(LIB_KEYS.map((k) => [k, s[k]])) }, null, 2);
// Returns a partial settings object (raw; the caller sanitizes it) merged over the current one.
function importLibrary(text, current) {
  if (typeof text !== 'string' || text.length > 512 * 1024) throw new Error('Library file is too large');
  let d; try { d = JSON.parse(text); } catch (_) { throw new Error('Library file is not valid JSON'); }
  if (!d || d.format !== LIB || d.version !== 1) throw new Error('Not an Aurora library file');
  const out = {};
  const byKey = (list, key) => { const m = new Map(); for (const x of list || []) if (x && x[key]) m.set(String(x[key]).toLowerCase(), x); return m; };
  if (Array.isArray(d.snippets)) out.snippets = [...byKey([...(current.snippets || []), ...d.snippets], 'keyword').values()];
  if (Array.isArray(d.quickLinks)) out.quickLinks = [...byKey([...(current.quickLinks || []), ...d.quickLinks], 'name').values()];
  if (Array.isArray(d.bookmarks)) out.bookmarks = [...byKey([...(current.bookmarks || []), ...d.bookmarks], 'name').values()];
  if (d.aliases && typeof d.aliases === 'object') out.aliases = { ...(current.aliases || {}), ...d.aliases };
  if (d.commandHotkeys && typeof d.commandHotkeys === 'object') out.commandHotkeys = { ...(current.commandHotkeys || {}), ...d.commandHotkeys };
  return out;
}

// ---------- Sync through a folder (OneDrive, Dropbox, USB stick...) ----------
const SYNC_FILE = 'aurora-shell-sync.json';
function sanitizeSync(raw, checkPath) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const folder = typeof r.folder === 'string' ? checkPath(r.folder) : null;
  return { enabled: r.enabled === true && !!folder, folder: folder || '', lastPush: Number.isSafeInteger(r.lastPush) ? r.lastPush : 0 };
}
// What goes to the sync file: everything except per-machine or private data.
const SYNC_SKIP = ['sync', 'organizerLog', 'trustedScripts', 'usage', 'layouts', 'groups', 'fileFavorites', 'startup', 'ai', 'restore', 'stickies', 'schedule'];
const syncPayload = (s, now = Date.now()) => JSON.stringify({ format: 'aurora-sync', version: 1, at: now, settings: Object.fromEntries(Object.entries(s).filter(([k]) => !SYNC_SKIP.includes(k))) });
function parseSync(text) {
  let d; try { d = JSON.parse(text); } catch (_) { throw new Error('Sync file is not valid JSON'); }
  if (!d || d.format !== 'aurora-sync' || d.version !== 1 || !d.settings || typeof d.settings !== 'object') throw new Error('Not an Aurora sync file');
  const settings = Object.fromEntries(Object.entries(d.settings).filter(([k]) => !SYNC_SKIP.includes(k)));
  return { at: Number(d.at) || 0, settings };
}

module.exports = { AI_DEFAULT, validBaseUrl, sanitizeAi, SYSTEM_PROMPTS, buildAiRequest, parseAiResponse, exportLibrary, importLibrary, LIB_KEYS, SYNC_FILE, sanitizeSync, SYNC_SKIP, syncPayload, parseSync };
