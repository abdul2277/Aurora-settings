// App switcher: thumbnails of open windows, most recently switched first.
const $ = (id) => document.getElementById(id);
const S = window.shell;
let all = []; let shown = []; let sel = 0;
const applyTheme = (t) => { if (t) for (const [k, v] of Object.entries(t)) document.documentElement.style.setProperty('--' + k, v); };
S.onThemeChanged(applyTheme);
Promise.all([S.getSettings(), S.getPresets()]).then(([s, p]) => applyTheme({ ...p[s.theme], ...s.custom })).catch(() => {});

function draw() {
  const q = $('q').value.trim().toLowerCase();
  shown = all.filter((w) => !q || (w.title + ' ' + w.app).toLowerCase().includes(q));
  sel = Math.min(sel, Math.max(0, shown.length - 1));
  $('grid').replaceChildren(...shown.map((w, i) => {
    const d = document.createElement('div'); d.className = 'tile' + (i === sel ? ' sel' : ''); d.setAttribute('role', 'option'); d.setAttribute('aria-selected', String(i === sel));
    const img = document.createElement('div'); img.className = 'img';
    if (w.thumb) img.style.backgroundImage = `url("${w.thumb}")`; else img.textContent = (w.app[0] || '?').toUpperCase();
    const t = document.createElement('div'); t.className = 't'; t.textContent = w.title;
    const a = document.createElement('div'); a.className = 'a'; a.textContent = w.app;
    d.append(img, t, a); d.onclick = () => S.switcherFocus(w.id);
    return d;
  }));
  const cur = $('grid').children[sel]; if (cur) cur.scrollIntoView({ block: 'nearest' });
}
async function load() {
  $('q').value = ''; sel = 0; all = []; draw();
  all = await S.switcherData().catch(() => []);
  sel = all.length > 1 ? 1 : 0;                              // like Alt+Tab: the next window is selected
  draw(); $('q').focus();
}
$('q').addEventListener('input', () => { sel = 0; draw(); });
addEventListener('keydown', (e) => {
  const cols = 4;
  if (e.key === 'Escape') return S.switcherHide();
  if (e.key === 'Enter' && shown[sel]) return S.switcherFocus(shown[sel].id);
  const move = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols, Tab: e.shiftKey ? -1 : 1 }[e.key];
  if (move === undefined || !shown.length) return;
  e.preventDefault(); sel = (sel + move + shown.length) % shown.length; draw();
});
S.onSwitcherShown(load);
