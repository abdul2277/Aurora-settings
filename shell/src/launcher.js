'use strict';
// Start menu search, keyboard navigation, pins and dock reordering. Pure functions.
// Works in Node (require) and in the sandboxed renderer (window.AuroraLauncher).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AuroraLauncher = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  function score(item, q) {
    const n = item.name.toLowerCase();
    if (n === q) return 100;
    if (n.startsWith(q)) return 80;
    if (n.split(/[\s_-]+/).some((w) => w.startsWith(q))) return 60;
    if (n.includes(q)) return 40;
    let i = 0; for (const c of n) if (c === q[i]) i++;   // subsequence match
    return i === q.length ? 20 : 0;
  }
  function search(items, query, limit = 8) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return items.slice(0, limit);
    return items.map((it) => ({ it, s: score(it, q) })).filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s || a.it.name.localeCompare(b.it.name)).slice(0, limit).map((x) => x.it);
  }
  // Arrow/Home/End navigation with wrap-around. Returns the new selected index.
  function navigate(index, count, key) {
    if (count <= 0) return -1;
    if (key === 'ArrowDown') return (index + 1) % count;
    if (key === 'ArrowUp') return (index - 1 + count) % count;
    if (key === 'Home') return 0;
    if (key === 'End') return count - 1;
    return index;
  }
  function reorder(list, from, to) {
    if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list.slice();
    const out = list.slice(); const [m] = out.splice(from, 1); out.splice(to, 0, m); return out;
  }
  // Pin or unpin an id. A new pin is refused when the dock is full.
  function togglePin(pins, id, max = 12) {
    if (pins.includes(id)) return pins.filter((p) => p !== id);
    return pins.length >= max ? pins.slice() : [...pins, id];
  }
  return { search, navigate, reorder, togglePin };
});
