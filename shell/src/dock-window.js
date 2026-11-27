// Edge dock window: pinned apps, launch on click, a dot under apps that are running.
/* global AuroraB9 */
const B9 = AuroraB9; const S = window.shell; const box = document.getElementById('box');
let state = null; let apps = []; let running = new Set();
const applyTheme = (t) => { if (t) for (const [k, v] of Object.entries(t)) document.documentElement.style.setProperty('--' + k, v); };
function draw() {
  if (!state) return;
  const L = state.layout || B9.LAYOUT_DEFAULT;
  document.documentElement.style.setProperty('--icon', (B9.ICON_PX[L.iconSize] || 40) + 'px');
  document.body.classList.toggle('vertical', L.dockPosition === 'left' || L.dockPosition === 'right');
  document.body.classList.toggle('no-indicators', !L.indicators);
  const pins = state.pins.map((id) => apps.find((a) => a.id === id) || { id, name: id });
  if (!pins.length) { const e = document.createElement('span'); e.className = 'empty'; e.textContent = 'Pin apps with Ctrl+P in the start menu'; box.replaceChildren(e); return; }
  box.replaceChildren(...pins.map((p) => {
    const b = document.createElement('button'); b.className = 'app' + (running.has(p.id) ? ' running' : '');
    b.textContent = (p.name || '?').trim()[0].toUpperCase(); b.title = p.name; b.setAttribute('aria-label', p.name + (running.has(p.id) ? ' (running)' : ''));
    b.onclick = () => S.launch(p.id).catch(() => {});
    return b;
  }));
}
async function refreshRunning() {
  if (!state || !(state.layout && state.layout.indicators)) return;
  const wins = await S.listWindows().catch(() => []);
  const pins = state.pins.map((id) => apps.find((a) => a.id === id)).filter(Boolean);
  running = new Set(B9.runningPins(pins, wins)); draw();
}
S.onThemeChanged(applyTheme);
S.onSettingsChanged((s) => { state = s; draw(); });
Promise.all([S.getSettings(), S.getPresets(), S.listApps()]).then(([s, p, a]) => { state = s; apps = a || []; applyTheme({ ...p[s.theme], ...s.custom }); draw(); refreshRunning(); }).catch(() => {});
setInterval(refreshRunning, 4000);
