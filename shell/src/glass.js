'use strict';
// Glass looks for every shell surface. Original CSS-variable recipes; no code from any other product.
// A style turns into CSS variables (surface colour, blur, saturation, border, highlight, sheen) and,
// for styles that should show the desktop through the window, a Windows backdrop material.
// Works in Node (require) and in the sandboxed renderer (window.AuroraGlass).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AuroraGlass = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const STYLES = {
    none:    { label: 'Solid',        alpha: 1.00, blur: 0,  sat: 100, border: 0.00, highlight: 0.00, sheen: false, liquid: false, material: 'none' },
    liquid:  { label: 'Liquid glass', alpha: 0.38, blur: 18, sat: 180, border: 0.35, highlight: 0.55, sheen: true,  liquid: true,  material: 'acrylic' },
    frosted: { label: 'Frosted',      alpha: 0.55, blur: 28, sat: 120, border: 0.18, highlight: 0.20, sheen: false, liquid: false, material: 'acrylic' },
    acrylic: { label: 'Acrylic',      alpha: 0.62, blur: 30, sat: 140, border: 0.12, highlight: 0.10, sheen: false, liquid: false, material: 'acrylic', noise: true },
    mica:    { label: 'Mica-like',    alpha: 0.78, blur: 40, sat: 110, border: 0.08, highlight: 0.05, sheen: false, liquid: false, material: 'mica' },
    tinted:  { label: 'Tinted',       alpha: 0.50, blur: 20, sat: 150, border: 0.20, highlight: 0.15, sheen: false, liquid: false, material: 'acrylic', tintAccent: true },
    crystal: { label: 'Crystal',      alpha: 0.18, blur: 8,  sat: 130, border: 0.45, highlight: 0.65, sheen: true,  liquid: false, material: 'acrylic' },
    smoke:   { label: 'Dark smoke',   alpha: 0.70, blur: 24, sat: 90,  border: 0.10, highlight: 0.08, sheen: false, liquid: false, material: 'acrylic', dark: true }
  };
  const isStyle = (s) => typeof s === 'string' && Object.prototype.hasOwnProperty.call(STYLES, s);
  const clamp = (v, lo, hi, d) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Math.round(Number(v)))) : d);

  const DEFAULT = { style: 'none', intensity: 60, blur: 20, tint: 40, lowPower: false };
  function sanitizeGlass(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    return {
      style: isStyle(r.style) ? r.style : DEFAULT.style,
      intensity: clamp(r.intensity, 0, 100, DEFAULT.intensity),   // how see-through (0 = nearly solid)
      blur: clamp(r.blur, 0, 40, DEFAULT.blur),
      tint: clamp(r.tint, 0, 100, DEFAULT.tint),                  // how much accent colour mixes in
      lowPower: typeof r.lowPower === 'boolean' ? r.lowPower : false
    };
  }

  const hexToRgb = (hex) => {
    let h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16);
    return Number.isFinite(n) && h.length === 6 ? [(n >> 16) & 255, (n >> 8) & 255, n & 255] : [18, 26, 51];
  };
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const rgba = (c, a) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${Math.round(a * 1000) / 1000})`;
  const luminance = (c) => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;

  // CSS variables for a theme ({ bg, panel, accent, text }) and glass settings.
  function glassVars(theme, glass) {
    const g = sanitizeGlass(glass); const s = STYLES[g.style];
    const panel = hexToRgb(theme.panel); const bg = hexToRgb(theme.bg); const accent = hexToRgb(theme.accent);
    const light = luminance(panel) > 0.6;
    if (g.style === 'none') {
      return { '--glass-surface': theme.panel, '--glass-surface-2': theme.bg, '--glass-blur': '0px', '--glass-sat': '100%', '--glass-border': 'transparent', '--glass-highlight': 'transparent', '--glass-sheen': 'none', '--glass-filter': 'none' };
    }
    // Intensity 0..100 scales how see-through the style is; low power drops blur and sheen.
    const seeThrough = g.intensity / 100;
    let alpha = s.alpha + (1 - s.alpha) * (1 - seeThrough) * 0.7;
    let base = s.dark ? [8, 10, 14] : panel;
    if (s.tintAccent) base = mix(base, accent, 0.25 + 0.5 * (g.tint / 100));
    else base = mix(base, accent, 0.12 * (g.tint / 100));
    const blur = g.lowPower ? 0 : Math.round((s.blur * 0.5) + g.blur * 0.5);
    if (g.lowPower) alpha = Math.max(alpha, 0.9);                              // readable without blur
    const edge = light ? [0, 0, 0] : [255, 255, 255];
    return {
      '--glass-surface': rgba(base, alpha),
      '--glass-surface-2': rgba(mix(bg, base, 0.5), Math.min(1, alpha + 0.12)),
      '--glass-blur': blur + 'px',
      '--glass-sat': s.sat + '%',
      '--glass-border': rgba(edge, s.border * (g.lowPower ? 0.6 : 1)),
      '--glass-highlight': rgba([255, 255, 255], s.highlight * (light ? 0.6 : 1)),
      '--glass-sheen': s.sheen && !g.lowPower ? 'block' : 'none',
      '--glass-filter': s.liquid && !g.lowPower ? 'url(#aurora-liquid)' : 'none'
    };
  }
  // Windows backdrop material for the window itself (desktop shows through). 'none' when solid or low power.
  function materialFor(glass) {
    const g = sanitizeGlass(glass);
    return g.lowPower || g.style === 'none' ? 'none' : STYLES[g.style].material;
  }
  const styleList = () => Object.entries(STYLES).map(([id, s]) => ({ id, label: s.label }));
  return { STYLES, DEFAULT, sanitizeGlass, glassVars, materialFor, styleList, hexToRgb };
});
