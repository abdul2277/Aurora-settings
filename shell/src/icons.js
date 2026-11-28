// Aurora icon set: original, simple line icons (24 px grid, stroke follows the text colour) and the Aurora logo.
// Works in Node (require) and in the sandboxed renderer (window.AuroraIcons).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AuroraIcons = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const P = {
    apps: '<rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/><rect x="4" y="14" width="6" height="6" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/>',
    notes: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 12h7M9 16h5"/>',
    widgets: '<rect x="3.5" y="3.5" width="7" height="9" rx="2"/><rect x="13.5" y="3.5" width="7" height="5" rx="2"/><rect x="13.5" y="11.5" width="7" height="9" rx="2"/><rect x="3.5" y="15.5" width="7" height="5" rx="2"/>',
    tools: '<path d="M14.5 5.5a4 4 0 0 0-5 5L4 16l4 4 5.5-5.5a4 4 0 0 0 5-5l-2.5 2.5-3-1-1-3z"/>',
    files: '<path d="M3.5 6.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    sleep: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    signout: '<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 16l-4-4 4-4M6 12h10"/>',
    restart: '<path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5"/>',
    shutdown: '<path d="M12 3v9M7 6.5a7.5 7.5 0 1 0 10 0"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    sparkle: '<path d="M12 3l2 5.5L19.5 10.5 14 12.5 12 18l-2-5.5L4.5 10.5 10 8.5z"/>'
  };
  const svg = (name, size = 18) => (P[name] ? `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${P[name]}</svg>` : '');
  const LOGO = '<svg viewBox="0 0 64 64" width="SIZE" height="SIZE" aria-hidden="true" focusable="false"><defs><linearGradient id="lg1" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#38e1d6"/><stop offset="1" stop-color="#7c8cff"/></linearGradient><linearGradient id="lg2" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#7c8cff"/><stop offset="1" stop-color="#c77dff"/></linearGradient><linearGradient id="lg3" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#a7f3d0"/><stop offset="1" stop-color="#38e1d6"/></linearGradient></defs><rect x="2" y="2" width="60" height="60" rx="16" fill="#0b1020"/><path d="M14 46 C 20 30, 26 20, 32 12 C 30 24, 28 34, 24 46 Z" fill="url(#lg3)" opacity=".9"/><path d="M24 46 C 30 30, 38 22, 46 16 C 42 28, 38 38, 34 46 Z" fill="url(#lg1)"/><path d="M34 46 C 40 36, 46 30, 52 26 C 50 34, 47 41, 44 46 Z" fill="url(#lg2)" opacity=".95"/><path d="M10 48 Q 32 40 54 48" fill="none" stroke="#e8f1ff" stroke-width="3" stroke-linecap="round"/></svg>';
  const logo = (size = 22) => LOGO.replace(/SIZE/g, String(size));
  // Put an icon in front of a button's text (keeps the text for screen readers).
  function decorate(el, name, size) {
    if (!el || el.dataset.iconed) return;
    const s = document.createElement('span'); s.className = 'ico'; s.innerHTML = svg(name, size);
    el.prepend(s); el.dataset.iconed = '1';
  }
  return { NAMES: Object.keys(P), svg, logo, decorate };
});
