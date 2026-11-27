// Screen ruler: crosshair with live position, drag a box to measure width, height and diagonal.
// Sizes are shown in screen pixels (layout pixels times the display scale).
const $ = (id) => document.getElementById(id);
let scale = 1; let start = null;
window.shell.rulerScale().then((s) => { scale = Number(s) || 1; }).catch(() => {});
const px = (n) => Math.round(n * scale);
function tip(x, y, text) {
  const t = $('tip'); t.textContent = text;
  t.style.left = Math.min(x + 14, innerWidth - t.offsetWidth - 4) + 'px'; t.style.top = Math.min(y + 14, innerHeight - t.offsetHeight - 4) + 'px';
}
addEventListener('mousemove', (e) => {
  $('h').style.top = e.clientY + 'px'; $('v').style.left = e.clientX + 'px';
  if (!start) return tip(e.clientX, e.clientY, `${px(e.clientX)}, ${px(e.clientY)}`);
  const x = Math.min(start.x, e.clientX), y = Math.min(start.y, e.clientY), w = Math.abs(e.clientX - start.x), h = Math.abs(e.clientY - start.y);
  Object.assign($('box').style, { display: 'block', left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
  tip(e.clientX, e.clientY, `${px(w)} × ${px(h)} px · diagonal ${px(Math.hypot(w, h))} px`);
});
addEventListener('mousedown', (e) => { start = { x: e.clientX, y: e.clientY }; $('help').style.display = 'none'; });
addEventListener('mouseup', () => { start = null; });
addEventListener('keydown', (e) => { if (e.key === 'Escape') window.shell.closeRuler(); });
