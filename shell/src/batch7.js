'use strict';
// Batch 7 helpers: pinned and image clips, window rules, recently closed windows, bookmarks,
// theme gallery and theme packs, app switcher ordering. Pure functions.
// Works in Node (require) and in the sandboxed renderer (window.AuroraB7).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AuroraB7 = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

  // ---------- Pinned clips (kept in settings) and image clips (memory only) ----------
  const MAX_PINS = 20; const MAX_PIN_CHARS = 2000;
  function sanitizePins(raw) {
    if (!Array.isArray(raw)) return [];
    return [...new Set(raw.filter((t) => typeof t === 'string' && t.trim() && t.length <= MAX_PIN_CHARS))].slice(0, MAX_PINS);
  }
  const togglePin = (pins, text) => (pins.includes(text) ? pins.filter((t) => t !== text) : sanitizePins([text, ...pins]));
  const MAX_IMAGES = 10; const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
  // Images are compared by a cheap signature so the same picture is not stored twice.
  function pushImage(list, img) {
    if (!img || typeof img.data !== 'string' || !/^data:image\/png;base64,/.test(img.data) || img.data.length > MAX_IMAGE_BYTES || typeof img.sig !== 'string') return list;
    return [img, ...list.filter((x) => x.sig !== img.sig)].slice(0, MAX_IMAGES);
  }

  // ---------- Window rules ----------
  // { app: 'notepad', onTop: true, zone: 'right' }. App names are process names, case-insensitive.
  function sanitizeRules(raw, isZone) {
    if (!Array.isArray(raw)) return [];
    const out = []; const seen = new Set();
    for (const r of raw) {
      const app = r && typeof r.app === 'string' ? r.app.trim().toLowerCase().replace(/\.exe$/, '') : '';
      if (!/^[a-z0-9 ._-]{1,60}$/.test(app) || seen.has(app)) continue;
      const zone = typeof r.zone === 'string' && isZone(r.zone) ? r.zone : '';
      const onTop = r.onTop === true;
      if (!zone && !onTop) continue;
      seen.add(app); out.push({ app, onTop, zone });
      if (out.length >= 30) break;
    }
    return out;
  }
  // Windows that are new since the last check and match a rule: [{ hwnd, rule }].
  function ruleActions(windows, seenHwnds, rules) {
    if (!rules.length) return [];
    const byApp = new Map(rules.map((r) => [r.app, r]));
    return (windows || []).filter((w) => !seenHwnds.has(w.hwnd) && byApp.has(String(w.app).toLowerCase()))
      .map((w) => ({ hwnd: w.hwnd, rule: byApp.get(String(w.app).toLowerCase()) }));
  }

  // ---------- Recently closed windows ----------
  function closedSince(prev, next, now) {
    const alive = new Set((next || []).map((w) => w.id + '|' + w.title));
    return (prev || []).filter((w) => !alive.has(w.id + '|' + w.title) && !(next || []).some((n) => n.id === w.id && n.app === w.app))
      .map((w) => ({ app: w.app, title: w.title, at: now }));
  }
  const pushClosed = (list, items, max = 20) => [...items, ...(list || [])].slice(0, max);
  // Best guess at the Start Menu app that reopens a closed window: name match on the process name.
  function reopenTarget(closed, apps) {
    const a = String(closed.app || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (a.length < 3) return null;
    const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    return (apps || []).find((x) => norm(x.name) === a) || (apps || []).find((x) => norm(x.name).startsWith(a) || a.startsWith(norm(x.name)) && norm(x.name).length >= 4) || null;
  }

  // ---------- Bookmarks ----------
  function sanitizeBookmarks(raw) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    for (const b of raw) {
      const name = b && typeof b.name === 'string' ? b.name.trim().slice(0, 60) : '';
      let url = b && typeof b.url === 'string' ? b.url.trim() : '';
      if (url && !/^[a-z]+:/i.test(url)) url = 'https://' + url;
      let ok = false; try { const u = new URL(url); ok = u.protocol === 'https:' && !!u.hostname && url.length <= 500; } catch (_) { ok = false; }
      if (name && ok && !out.some((x) => x.name.toLowerCase() === name.toLowerCase())) out.push({ name, url });
      if (out.length >= 100) break;
    }
    return out;
  }
  // "GitHub = github.com" lines -> bookmarks
  const parseBookmarkLines = (text) => sanitizeBookmarks(String(text || '').split(/\r?\n/).map((l) => /^\s*(.+?)\s*=\s*(\S+)\s*$/.exec(l)).filter(Boolean).map((m) => ({ name: m[1], url: m[2] })));

  // ---------- Theme gallery and packs ----------
  const GALLERY = [
    { name: 'Ocean', colors: { bg: '#04161f', panel: '#082634', accent: '#22d3ee', text: '#e0f7ff' } },
    { name: 'Desert', colors: { bg: '#1f1510', panel: '#2d1f16', accent: '#f4a261', text: '#fff1e6' } },
    { name: 'Sakura', colors: { bg: '#fff5f8', panel: '#ffffff', accent: '#ec4899', text: '#3f0d22' } },
    { name: 'Terminal', colors: { bg: '#020a04', panel: '#06140a', accent: '#22c55e', text: '#d1fadf' } },
    { name: 'Lavender', colors: { bg: '#f5f3ff', panel: '#ffffff', accent: '#7c3aed', text: '#1e1b4b' } },
    { name: 'Ember', colors: { bg: '#140806', panel: '#24100b', accent: '#ef4444', text: '#ffe4e0' } },
    { name: 'Glacier', colors: { bg: '#eef6fb', panel: '#ffffff', accent: '#0284c7', text: '#0c2233' } },
    { name: 'Graphite', colors: { bg: '#16181d', panel: '#1f2228', accent: '#a3e635', text: '#e5e7eb' } }
  ];
  function validColors(c) {
    return c && typeof c === 'object' && ['bg', 'panel', 'accent', 'text'].every((k) => HEX.test(c[k])) ? { bg: c.bg.toLowerCase(), panel: c.panel.toLowerCase(), accent: c.accent.toLowerCase(), text: c.text.toLowerCase() } : null;
  }
  // A pack is either one Aurora theme file or { format: 'aurora-theme-pack', themes: [{ name, colors }] }.
  function parseThemePack(text, maxBytes = 64 * 1024) {
    if (typeof text !== 'string' || text.length > maxBytes) throw new Error('Theme pack is too large');
    let doc; try { doc = JSON.parse(text); } catch (_) { throw new Error('Theme pack is not valid JSON'); }
    const list = doc && doc.format === 'aurora-theme-pack' && Array.isArray(doc.themes) ? doc.themes
      : doc && doc.format === 'aurora-theme' ? [{ name: doc.name || doc.base || 'Imported', colors: doc.colors }] : null;
    if (!list) throw new Error('Not an Aurora theme pack');
    const out = [];
    for (const t of list.slice(0, 30)) {
      const name = t && typeof t.name === 'string' ? t.name.trim().slice(0, 40) : '';
      const colors = validColors(t && t.colors);
      if (name && colors) out.push({ name, colors });
    }
    if (!out.length) throw new Error('No valid themes in that file');
    return out;
  }
  const sanitizeThemes = (raw) => (Array.isArray(raw) ? raw.map((t) => ({ name: t && typeof t.name === 'string' ? t.name.trim().slice(0, 40) : '', colors: validColors(t && t.colors) })).filter((t) => t.name && t.colors).slice(0, 30) : []);
  const exportThemePack = (themes) => JSON.stringify({ format: 'aurora-theme-pack', version: 1, themes }, null, 2);

  // ---------- App switcher ----------
  // Most recently focused first (by our own focus history), then the rest in list order.
  function switcherOrder(windows, history) {
    const rank = new Map((history || []).map((id, i) => [id, i]));
    return (windows || []).slice().sort((a, b) => (rank.has(a.id) ? rank.get(a.id) : 1e6) - (rank.has(b.id) ? rank.get(b.id) : 1e6));
  }
  const pushFocus = (history, id, max = 30) => [id, ...(history || []).filter((x) => x !== id)].slice(0, max);

  return { MAX_PINS, sanitizePins, togglePin, pushImage, MAX_IMAGES, sanitizeRules, ruleActions, closedSince, pushClosed, reopenTarget,
    sanitizeBookmarks, parseBookmarkLines, GALLERY, validColors, parseThemePack, sanitizeThemes, exportThemePack, switcherOrder, pushFocus };
});
