'use strict';
// Multi-monitor helpers. Displays look like Electron's: { id, bounds, workArea, scaleFactor }.
const inside = (p, r) => p.x >= r.x && p.y >= r.y && p.x < r.x + r.width && p.y < r.y + r.height;
function distance(p, r) {
  const dx = Math.max(r.x - p.x, 0, p.x - (r.x + r.width - 1));
  const dy = Math.max(r.y - p.y, 0, p.y - (r.y + r.height - 1));
  return dx * dx + dy * dy;
}
// The display containing the point, else the nearest one.
function displayForPoint(displays, p) {
  if (!Array.isArray(displays) || !displays.length) return null;
  return displays.find((d) => inside(p, d.bounds))
    || displays.slice().sort((a, b) => distance(p, a.bounds) - distance(p, b.bounds))[0];
}
// Where to put the start menu inside a work area: bottom-left or bottom-center, clamped on screen.
function startMenuPosition(workArea, size, alignment = 'center', margin = 12) {
  const w = Math.min(size.width, workArea.width - 2 * margin);
  const h = Math.min(size.height, workArea.height - 2 * margin);
  const x = alignment === 'left' ? workArea.x + margin : workArea.x + Math.round((workArea.width - w) / 2);
  const y = workArea.y + workArea.height - h - margin;
  return { x, y, width: w, height: h };
}
// A short label such as "Display 2 (2560x1440 @150%)".
const describe = (d, i) => `Display ${i + 1} (${d.bounds.width}x${d.bounds.height} @${Math.round((d.scaleFactor || 1) * 100)}%)`;
module.exports = { displayForPoint, startMenuPosition, describe };
