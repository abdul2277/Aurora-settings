// File shelf: drop files to stash them, drag them out again where you need them.
const S = window.shell; const drop = document.getElementById('drop');
document.getElementById('close').textContent = '✕';
const applyTheme = (t) => { if (t) for (const [k, v] of Object.entries(t)) document.documentElement.style.setProperty('--' + k, v); };
S.onThemeChanged(applyTheme);
Promise.all([S.getSettings(), S.getPresets()]).then(([s, p]) => applyTheme({ ...p[s.theme], ...s.custom })).catch(() => {});
function draw(items) {
  if (!items.length) { const e = document.createElement('div'); e.className = 'empty'; e.textContent = 'Drop files here to keep them handy. Drag them out when you need them.'; drop.replaceChildren(e); return; }
  drop.replaceChildren(...items.map((it) => {
    const d = document.createElement('div'); d.className = 'item'; d.draggable = true; d.title = it.path;
    const n = document.createElement('span'); n.textContent = it.name;
    const x = document.createElement('button'); x.textContent = '×'; x.setAttribute('aria-label', 'Remove ' + it.name); x.onclick = () => S.shelfRemove(it.path);
    d.ondragstart = (e) => { e.preventDefault(); S.shelfDrag(it.path); };
    d.append(n, x); return d;
  }));
}
drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); S.shelfAddFiles(e.dataTransfer.files); });
document.getElementById('clear').onclick = () => S.shelfClear();
document.getElementById('close').onclick = () => S.closeShelf();
S.onShelfChanged(draw);
S.shelfList().then(draw).catch(() => draw([]));
