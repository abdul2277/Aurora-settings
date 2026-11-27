'use strict';
// Dock behaviour: magnification, auto-hide timing, pin menu actions, taskbar badges,
// and status labels. Pure functions.
// Works in Node (require) and in the sandboxed renderer (window.AuroraDock).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AuroraDock = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // Scale for an icon whose centre is `distance` px from the pointer. 1 outside the range,
  // up to maxScale right under the pointer, with a smooth cosine falloff.
  function magnify(distance, { range = 120, maxScale = 1.6 } = {}) {
    const d = Math.abs(Number(distance));
    if (!Number.isFinite(d) || d >= range) return 1;
    return 1 + (maxScale - 1) * (Math.cos((d / range) * Math.PI) + 1) / 2;
  }
  // Auto-hide: hidden once the pointer has been away longer than the delay.
  const shouldHide = (autoHide, pointerInside, msSinceLeave, delay = 800) => !!autoHide && !pointerInside && msSinceLeave >= delay;

  // Context menu for a pinned dock item.
  function pinMenu(pins, id) {
    const i = pins.indexOf(id);
    if (i < 0) return [];
    return [
      { action: 'open', label: 'Open' },
      { action: 'left', label: 'Move left', disabled: i === 0 },
      { action: 'right', label: 'Move right', disabled: i === pins.length - 1 },
      { action: 'unpin', label: 'Unpin from dock' }
    ];
  }
  function applyPinAction(pins, id, action) {
    const i = pins.indexOf(id);
    if (i < 0) return pins.slice();
    const out = pins.slice();
    if (action === 'unpin') out.splice(i, 1);
    else if (action === 'left' && i > 0) [out[i - 1], out[i]] = [out[i], out[i - 1]];
    else if (action === 'right' && i < out.length - 1) [out[i + 1], out[i]] = [out[i], out[i + 1]];
    return out;
  }

  // Unread count from a window title such as "(3) Inbox" or "Inbox (12)". Capped at 99.
  function badgeFromTitle(title) {
    const m = /^\((\d{1,4})\)\s|\s\((\d{1,4})\)$/.exec(String(title || ''));
    if (!m) return 0;
    return Math.min(99, parseInt(m[1] || m[2], 10));
  }
  const badgeForGroup = (windows) => Math.min(99, windows.reduce((s, w) => s + badgeFromTitle(w.title), 0));

  // Status labels for the tray area.
  function batteryLabel(b) {
    if (!b || typeof b.level !== 'number') return null;
    const pct = Math.round(Math.max(0, Math.min(1, b.level)) * 100);
    if (b.charging && pct >= 100) return { text: '100%', detail: 'Fully charged', low: false };
    return { text: pct + '%', detail: b.charging ? 'Charging' : 'On battery', low: !b.charging && pct <= 15 };
  }
  const networkLabel = (online) => (online ? { text: 'Online', detail: 'Connected' } : { text: 'Offline', detail: 'No connection' });

  return { magnify, shouldHide, pinMenu, applyPinAction, badgeFromTitle, badgeForGroup, batteryLabel, networkLabel };
});
