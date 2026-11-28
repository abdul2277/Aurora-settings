// Screen ruler and colour picker: crosshair with live position and the colour under the pointer.
// Drag a box to measure width, height and diagonal. Press C to copy the colour. Esc closes.
// Sizes and colours use screen pixels (layout pixels times the display scale).
const $ = (id) => document.getElementById(id);
let scale = 1; let start = null; let ctx = null; let lastHex = '';
window.shell.rulerScale().then((s) => { scale = Number(s) || 1; }).catch(() => {});
const px = (n) => Math.round(n * scale);
// A still image of this display, taken with the overlay hidden, to read colours from.
window.shell.rulerScreen().then((data) => {
  if (!data) return;
  const img = new Image();
  img.onload = () => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0); };
  img.src = data;
}).catch(() => {});
const hex = (r, g, b) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
function colourAt(x, y) {
  if (!ctx) return '';
  const d = ctx.getImageData(Math.min(ctx.canvas.width - 1, px(x)), Math.min(ctx.canvas.height - 1, px(y)), 1, 1).data;
  return hex(d[0], d[1], d[2]);
}
function tip(x, y, text, colour) {
  const t = $('tip'); t.textContent = text;
  if (colour) { const sw = document.createElement('i'); sw.style.cssText = `display:inline-block;width:12px;height:12px;border-radius:3px;margin-left:8px;vertical-align:-2px;border:1px solid #fff;background:${colour}`; t.append(sw); }
  t.style.left = Math.min(x + 14, innerWidth - t.offsetWidth - 4) + 'px'; t.style.top = Math.min(y + 14, innerHeight - t.offsetHeight - 4) + 'px';
}
addEventListener('mousemove', (e) => {
  $('h').style.top = e.clientY + 'px'; $('v').style.left = e.clientX + 'px';
  lastHex = colourAt(e.clientX, e.clientY);
  if (!start) return tip(e.clientX, e.clientY, `${px(e.clientX)}, ${px(e.clientY)}${lastHex ? '  ' + lastHex + '  (C to copy)' : ''}`, lastHex);
  const x = Math.min(start.x, e.clientX), y = Math.min(start.y, e.clientY), w = Math.abs(e.clientX - start.x), h = Math.abs(e.clientY - start.y);
  Object.assign($('box').style, { display: 'block', left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
  tip(e.clientX, e.clientY, `${px(w)} × ${px(h)} px · diagonal ${px(Math.hypot(w, h))} px`);
});
addEventListener('mousedown', (e) => { start = { x: e.clientX, y: e.clientY }; $('help').style.display = 'none'; });
addEventListener('mouseup', () => { start = null; });
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') window.shell.closeRuler();
  if ((e.key === 'c' || e.key === 'C') && lastHex) window.shell.copy(lastHex).then(() => { $('help').style.display = 'block'; $('help').textContent = `Copied ${lastHex}`; });
});
