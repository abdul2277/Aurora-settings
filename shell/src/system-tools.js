'use strict';
// Main-process system tools: temp-file cleaner, disk usage, ping timing, plugin gallery samples.
// Pure given an fs implementation; the main process asks before deleting anything.
const path = require('path');

// Temp files older than `minAgeMs` (default one day), files only, bounded walk.
function scanTemp(dir, fsImpl, { now = Date.now(), minAgeMs = 86400000, maxFiles = 5000, maxDepth = 3 } = {}) {
  const out = { files: [], bytes: 0 };
  const walk = (d, depth) => {
    if (depth > maxDepth || out.files.length >= maxFiles) return;
    let ents; try { ents = fsImpl.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
    for (const e of ents) {
      const full = path.join(d, e.name);
      if (e.isSymbolicLink && e.isSymbolicLink()) continue;          // never follow links out of Temp
      if (e.isDirectory()) { walk(full, depth + 1); continue; }
      let st; try { st = fsImpl.statSync(full); } catch (_) { continue; }
      if (now - st.mtimeMs < minAgeMs) continue;
      out.files.push(full); out.bytes += st.size;
      if (out.files.length >= maxFiles) return;
    }
  };
  walk(dir, 0);
  return out;
}
// Only paths inside the temp folder may be deleted.
const insideDir = (p, dir) => { const a = path.resolve(p).toLowerCase(); const b = path.resolve(dir).toLowerCase(); return a.startsWith(b + path.sep.toLowerCase()) && a !== b; };

function diskInfo(statfs) {
  if (!statfs || !Number.isFinite(statfs.blocks) || !Number.isFinite(statfs.bsize)) return null;
  const total = statfs.blocks * statfs.bsize; const free = statfs.bavail * statfs.bsize;
  return { total, free, used: total - free, pct: total ? Math.round((100 * (total - free)) / total) : 0 };
}

// Network check: time a tiny request. Median of a few tries, in ms.
const median = (xs) => { const s = xs.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
const PING_URL = 'https://www.cloudflare.com/cdn-cgi/trace';

// Plugin gallery: JSON-only launcher extensions you can add with one click.
const PLUGIN_SAMPLES = [
  { file: 'news-search.json', category: 'Web', name: 'News and maps', desc: 'Search news, maps and Wikipedia in other languages (news, osm, wikiar).',
    doc: { name: 'News and maps', commands: [
      { title: 'Search news', keyword: 'news', action: { type: 'url', url: 'https://duckduckgo.com/?q={query}&iar=news' } },
      { title: 'Open a place on the map', keyword: 'osm', action: { type: 'url', url: 'https://www.openstreetmap.org/search?query={query}' } },
      { title: 'Search Arabic Wikipedia', keyword: 'wikiar', action: { type: 'url', url: 'https://ar.wikipedia.org/w/index.php?search={query}' } }] } },
  { file: 'shopping.json', category: 'Web', name: 'Shopping', desc: 'Search Amazon, Noon and eBay (amz, noon, ebay).',
    doc: { name: 'Shopping', commands: [
      { title: 'Search Amazon', keyword: 'amz', action: { type: 'url', url: 'https://www.amazon.com/s?k={query}' } },
      { title: 'Search Noon', keyword: 'noon', action: { type: 'url', url: 'https://www.noon.com/search?q={query}' } },
      { title: 'Search eBay', keyword: 'ebay', action: { type: 'url', url: 'https://www.ebay.com/sch/i.html?_nkw={query}' } }] } },
  { file: 'privacy-pages.json', category: 'System', name: 'Privacy pages', desc: 'Jump to Windows privacy, camera, microphone and location settings.',
    doc: { name: 'Privacy pages', commands: [
      { title: 'Privacy & security', action: { type: 'setting', id: 'settings-privacy' } },
      { title: 'Windows Update', action: { type: 'setting', id: 'settings-update' } },
      { title: 'Installed apps', action: { type: 'setting', id: 'settings-apps' } },
      { title: 'Startup apps', action: { type: 'setting', id: 'settings-startup' } }] } },
  { file: 'dev-text.json', category: 'Developer', name: 'Developer text', desc: 'Copy a fresh ISO date, a TODO marker and a lorem ipsum line.',
    doc: { name: 'Developer text', commands: [
      { title: 'Copy ISO date', keyword: 'iso', action: { type: 'copy', text: '{date}T{time}' } },
      { title: 'Copy TODO marker', keyword: 'todo', action: { type: 'copy', text: 'TODO({date}): ' } },
      { title: 'Copy lorem ipsum', keyword: 'lorem', action: { type: 'copy', text: 'Lorem ipsum dolor sit amet, consectetur adipiscing elit.' } }] } },
  { file: 'dev-search.json', category: 'Developer', name: 'Developer search', desc: 'Search MDN, npm and Stack Overflow from the launcher (mdn, npm, so).',
    doc: { name: 'Developer search', commands: [
      { title: 'Search MDN', keyword: 'mdn', action: { type: 'url', url: 'https://developer.mozilla.org/en-US/search?q={query}' } },
      { title: 'Search npm', keyword: 'npm', action: { type: 'url', url: 'https://www.npmjs.com/search?q={query}' } },
      { title: 'Search Stack Overflow', keyword: 'so', action: { type: 'url', url: 'https://stackoverflow.com/search?q={query}' } }] } },
  { file: 'quick-text.json', category: 'Productivity', name: 'Quick text', desc: 'Copy today’s date, the time, or an email sign-off.',
    doc: { name: 'Quick text', commands: [
      { title: 'Copy today’s date', keyword: 'date', action: { type: 'copy', text: '{date}' } },
      { title: 'Copy the time', keyword: 'time', action: { type: 'copy', text: '{time}' } },
      { title: 'Copy sign-off', keyword: 'bye', action: { type: 'copy', text: 'Best regards,' } }] } },
  { file: 'windows-pages.json', category: 'System', name: 'Windows pages', desc: 'Jump to Display, Sound, Wi-Fi and Windows Update settings.',
    doc: { name: 'Windows pages', commands: [
      { title: 'Display settings', action: { type: 'setting', id: 'settings-display' } },
      { title: 'Sound settings', action: { type: 'setting', id: 'settings-sound' } },
      { title: 'Wi-Fi settings', action: { type: 'setting', id: 'settings-wifi' } },
      { title: 'Windows Update', action: { type: 'setting', id: 'settings-update' } }] } },
  { file: 'translate.json', category: 'Productivity', name: 'Translate', desc: 'Open a translation of any text in your browser (tr hello).',
    doc: { name: 'Translate', commands: [
      { title: 'Translate', keyword: 'tr', action: { type: 'url', url: 'https://translate.google.com/?sl=auto&tl=en&text={query}' } },
      { title: 'Translate to Arabic', keyword: 'tra', action: { type: 'url', url: 'https://translate.google.com/?sl=auto&tl=ar&text={query}' } }] } }
];
module.exports = { scanTemp, insideDir, diskInfo, median, PING_URL, PLUGIN_SAMPLES };
