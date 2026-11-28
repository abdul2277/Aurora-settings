// Taskbar for extra displays: start button, open windows, clock.
/* global AuroraClock */
const $ = (id) => document.getElementById(id);
let state = null;
const applyTheme = (t) => { if (t) for (const [k, v] of Object.entries(t)) document.documentElement.style.setProperty('--' + k, v); };
$('start').onclick = () => window.shell.menuCommand('tab:apps');
$('start').innerHTML = window.AuroraIcons.logo(22);
function draw(wins) {
  const groups = new Map();
  for (const w of wins) { if (!groups.has(w.app)) groups.set(w.app, []); groups.get(w.app).push(w); }
  $('items').replaceChildren(...[...groups].map(([app, ws]) => {
    const d = document.createElement('div'); d.className = 'tbitem'; d.textContent = app + (ws.length > 1 ? ` (${ws.length})` : '');
    d.title = ws.map((w) => w.title).join('\n'); d.onclick = () => window.shell.focusWindow(ws[0].id);
    return d;
  }));
}
function tick() {
  const c = state ? state.clock : { hour24: false, seconds: false };
  $('clock').textContent = AuroraClock.formatTime(new Date(), { hour24: c.hour24, seconds: false });
}
const refresh = () => window.shell.listWindows().then(draw).catch(() => {});
window.shell.onThemeChanged(applyTheme);
window.shell.onSettingsChanged((s) => { state = s; document.body.classList.toggle('floating', !!(s.layout && s.layout.floatingBar)); tick(); });
Promise.all([window.shell.getSettings(), window.shell.getPresets()]).then(([s, p]) => { state = s; document.body.classList.toggle('floating', !!(s.layout && s.layout.floatingBar)); applyTheme({ ...p[s.theme], ...s.custom }); tick(); }).catch(() => {});
refresh(); setInterval(refresh, 4000); setInterval(tick, 5000);
