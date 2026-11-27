/* Glass styles: pick how see-through, blurred and shiny Aurora's cards and sidebar look. Saved on this PC.
   The pure parts (presets, sanitize, css) are exported for tests when loaded by Node. */
(function () {
  const PRESETS = {
    default: { name: 'Aurora (default)', note: 'The normal Aurora look' },
    frosted: { name: 'Frosted', note: 'Soft blur, a little white', blur: 22, sat: 140, tint: 8, shade: 0, edge: 10, sheen: false },
    clear: { name: 'Clear', note: 'Light blur, very see-through', blur: 6, sat: 115, tint: 2, shade: 0, edge: 14, sheen: false },
    liquid: { name: 'Liquid', note: 'Deep blur, rich colour and a shiny edge', blur: 30, sat: 190, tint: 10, shade: 0, edge: 24, sheen: true },
    smoked: { name: 'Smoked', note: 'Dark tinted glass', blur: 20, sat: 105, tint: 0, shade: 35, edge: 8, sheen: false },
    solid: { name: 'Solid', note: 'No glass at all, easiest on weak PCs', blur: 0, sat: 100, tint: 0, shade: 0, edge: 6, sheen: false, solid: true }
  };
  const LIMITS = { blur: [0, 40], sat: [100, 220], tint: [0, 30], shade: [0, 60], edge: [0, 40] };
  const num = (v, [lo, hi], d) => { v = Number(v); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : d; };

  /* anything (a saved value or a pasted file) -> a safe settings object */
  function sanitize(v) {
    const preset = v && typeof v === 'object' && Object.prototype.hasOwnProperty.call(PRESETS, v.preset) ? v.preset : 'default';
    if (preset === 'default') return { preset };
    const base = PRESETS[preset]; const o = { preset };
    for (const k of Object.keys(LIMITS)) o[k] = num(v[k], LIMITS[k], base[k]);
    o.sheen = typeof v.sheen === 'boolean' ? v.sheen : base.sheen; o.solid = !!base.solid;
    return o;
  }

  /* settings -> CSS text. Empty for the default look, so Aurora's own styles stay untouched. */
  function css(v) {
    const c = sanitize(v); if (c.preset === 'default') return '';
    const filter = c.solid || !c.blur ? 'none' : `blur(${c.blur}px) saturate(${c.sat}%)`;
    const layers = [];
    if (c.tint) layers.push(`linear-gradient(rgba(255,255,255,${(c.tint / 100).toFixed(2)}), rgba(255,255,255,${(c.tint / 200).toFixed(3)}))`);
    if (c.shade) layers.push(`linear-gradient(rgba(8,10,16,${(c.shade / 100).toFixed(2)}), rgba(8,10,16,${(c.shade / 100).toFixed(2)}))`);
    if (c.sheen) layers.push('linear-gradient(125deg, rgba(255,255,255,.16), rgba(255,255,255,0) 38%, rgba(255,255,255,0) 70%, rgba(255,255,255,.07))');
    const bg = c.solid ? 'color-mix(in srgb, var(--bg) 92%, var(--text) 4%)' : [...layers, 'var(--surface)'].join(', ');
    const edge = `rgba(255,255,255,${(c.edge / 100).toFixed(2)})`;
    const sel = 'html[data-glassstyle] .card, html[data-glassstyle] .tile, html[data-glassstyle] .sidebar';
    return `${sel} { background: ${bg}; backdrop-filter: ${filter}; -webkit-backdrop-filter: ${filter}; border-color: ${edge}; }\n` +
      `html[data-glassstyle] .card, html[data-glassstyle] .tile { box-shadow: inset 0 1px 0 ${edge}, 0 8px 24px rgba(0,0,0,${c.solid ? '.08' : '.16'}); }\n` +
      (c.sheen ? 'html[data-glassstyle] .card:hover { box-shadow: inset 0 1px 0 rgba(255,255,255,.35), 0 0 0 1px color-mix(in srgb, var(--accent) 35%, transparent), 0 12px 32px rgba(0,0,0,.2); }\n' : '');
  }

  const api = { PRESETS, LIMITS, sanitize, css };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window === 'undefined' || typeof document === 'undefined' || typeof CUSTOM === 'undefined') return;

  const KEY = 'glassStyle';
  const get = () => sanitize(prefs.get(KEY));
  const apply = () => {
    const c = get(); let tag = document.getElementById('aurora-glass-style');
    if (c.preset === 'default') { if (tag) tag.remove(); delete document.documentElement.dataset.glassstyle; return; }
    if (!tag) { tag = document.createElement('style'); tag.id = 'aurora-glass-style'; document.head.append(tag); }
    tag.textContent = css(c); document.documentElement.dataset.glassstyle = c.preset;
  };
  const save = (v) => { prefs.set(KEY, sanitize(v)); apply(); };
  window.auroraGlass = { ...api, get, apply, save };
  apply();

  CUSTOM.glassstyles = (box) => {
    box.style.gap = '12px';
    const draw = () => {
      const c = get(); box.replaceChildren();
      box.append(el('div', 'muted', 'Choose how see-through Aurora’s cards and sidebar are. Changes show straight away and are saved on this PC.' + ((prefs.get('ui') || {}).reduceGlass ? ' Note: “Frosted glass” is off in Aurora-only settings, so blur is turned off until you turn it back on.' : '')));
      const chips = el('div'); chips.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px'; chips.className = 'glass-chips';
      for (const [id, p] of Object.entries(PRESETS)) {
        const b = el('button', 'btn' + (c.preset === id ? ' primary' : ''), p.name); b.title = p.note; b.dataset.glass = id;
        b.onclick = () => { save({ preset: id }); draw(); toast('Glass style: ' + p.name); }; chips.append(b);
      }
      box.append(chips);
      if (c.preset === 'default') { box.append(el('div', 'sub', 'Pick a style above to fine-tune blur, colour and edges.')); return; }
      const grid = el('div'); grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px 18px';
      const slider = (key, name, unit) => {
        const w = el('label', 'sub'); w.style.cssText = 'display:grid;gap:4px'; const t = el('span', '', `${name}: ${c[key]}${unit}`);
        const r = el('input'); r.type = 'range'; r.min = LIMITS[key][0]; r.max = LIMITS[key][1]; r.value = c[key]; r.dataset.glassKey = key; r.disabled = !!c.solid && (key === 'blur' || key === 'sat');
        r.oninput = () => { t.textContent = `${name}: ${r.value}${unit}`; save({ ...get(), [key]: Number(r.value) }); };
        w.append(t, r); grid.append(w);
      };
      slider('blur', 'Blur', ' px'); slider('sat', 'Colour boost', '%'); slider('tint', 'White tint', '%'); slider('shade', 'Dark tint', '%'); slider('edge', 'Edge light', '%');
      box.append(grid);
      const bar = el('div', 'savebar');
      const sheen = el('label', 'sub'); const cb = el('input'); cb.type = 'checkbox'; cb.checked = c.sheen; cb.onchange = () => save({ ...get(), sheen: cb.checked }); sheen.append(cb, document.createTextNode(' Shiny edge'));
      const reset = el('button', 'btn', 'Back to the default look'); reset.onclick = () => { save({ preset: 'default' }); draw(); toast('Default glass look'); };
      bar.append(sheen, reset); box.append(bar);
    };
    draw();
  };
})();
