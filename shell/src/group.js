// Desktop group: shows one folder's contents on the desktop. Double-click (or Enter) opens an item.
const S = window.shell;
const id = new URLSearchParams(location.search).get('id') || '';
const applyTheme = (t) => { if (t) for (const [k, v] of Object.entries(t)) document.documentElement.style.setProperty('--' + k, v); };
S.onThemeChanged(applyTheme);
Promise.all([S.getSettings(), S.getPresets()]).then(([s, p]) => applyTheme({ ...p[s.theme], ...s.custom })).catch(() => {});
const icon = (f) => (f.dir ? '\u{1F4C1}' : /\.(png|jpe?g|gif|webp|bmp)$/i.test(f.name) ? '\u{1F5BC}️' : /\.(lnk|url|exe)$/i.test(f.name) ? '\u{1F680}' : '\u{1F4C4}');
async function load() {
  let info; try { info = await S.groupInfo(id); } catch (_) { return; }
  document.getElementById('title').textContent = info.name; document.getElementById('title').title = info.path;
  document.getElementById('items').replaceChildren(...info.items.map((f) => {
    const d = document.createElement('div'); d.className = 'it'; d.tabIndex = 0; d.setAttribute('role', 'listitem'); d.title = f.name;
    const b = document.createElement('b'); b.textContent = icon(f);
    d.append(b, document.createTextNode(f.name.replace(/\.(lnk|url)$/i, '')));
    const open = () => S.groupOpen(id, f.name).catch(() => {});
    d.ondblclick = open; d.onkeydown = (e) => { if (e.key === 'Enter') open(); };
    return d;
  }));
}
load(); setInterval(load, 10000);
