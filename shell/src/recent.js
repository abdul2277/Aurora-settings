'use strict';
// Recently launched apps (most recent first) and Start Menu folder grouping. Pure functions.
// Works in Node (require) and in the sandboxed renderer (window.AuroraRecent).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AuroraRecent = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const MAX_RECENT = 10;

  // Move id to the front, drop duplicates, cap the length.
  function pushRecent(list, id, max = MAX_RECENT) {
    if (typeof id !== 'string' || !id) return (list || []).slice(0, max);
    return [id, ...(list || []).filter((x) => x !== id)].slice(0, max);
  }

  // Resolve recent ids to known items, skipping ones that were uninstalled.
  function recentItems(list, items) {
    const byId = new Map(items.map((i) => [i.id, i]));
    return (list || []).map((id) => byId.get(id)).filter(Boolean);
  }

  // Group items by their Start Menu folder. Items with no folder go to the '' group, listed first.
  function groupByFolder(items) {
    const map = new Map();
    for (const it of items) {
      const f = typeof it.folder === 'string' ? it.folder : '';
      if (!map.has(f)) map.set(f, []);
      map.get(f).push(it);
    }
    return [...map.entries()]
      .sort(([a], [b]) => (a === '' ? -1 : b === '' ? 1 : a.localeCompare(b)))
      .map(([folder, list]) => ({ folder, items: list.slice().sort((x, y) => x.name.localeCompare(y.name)) }));
  }

  const folderNames = (items) => groupByFolder(items).map((g) => g.folder).filter(Boolean);

  // Filter for the start menu view selector: 'all', 'recent', or 'folder:<name>'.
  function filterView(view, items, recent) {
    if (view === 'recent') return recentItems(recent, items);
    if (typeof view === 'string' && view.startsWith('folder:')) {
      const f = view.slice(7);
      return items.filter((i) => (i.folder || '') === f);
    }
    return items;
  }

  return { MAX_RECENT, pushRecent, recentItems, groupByFolder, folderNames, filterView };
});
