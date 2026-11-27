'use strict';
// Taskbar model: window grouping, cycling and icon layout. Pure functions.
function groupWindows(windows) {
  const map = new Map();
  for (const w of windows) {
    if (!map.has(w.app)) map.set(w.app, { app: w.app, windows: [] });
    map.get(w.app).windows.push(w);
  }
  return [...map.values()];
}
// Clicking a group cycles through its windows; returns the next window id.
function cycle(group, activeId) {
  const ws = group.windows; if (!ws.length) return null;
  const i = ws.findIndex((w) => w.id === activeId);
  return ws[(i + 1) % ws.length].id;
}
function layout(count, barWidth, iconSize, alignment) {
  const used = count * iconSize;
  const start = alignment === 'left' ? 0 : Math.max(0, Math.round((barWidth - used) / 2));
  return Array.from({ length: count }, (_, i) => start + i * iconSize);
}
const clampOpacity = (v) => Math.min(1, Math.max(0.2, Number(v) || 0.85));
module.exports = { groupWindows, cycle, layout, clampOpacity };
