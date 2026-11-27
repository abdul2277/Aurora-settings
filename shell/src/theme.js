'use strict';
// Theme presets, CSS variables, and theme import/export. Original code, clean-room.
const PRESETS = {
  aurora:   { bg: '#0b1020', panel: '#121a33', accent: '#38e1d6', text: '#e8f1ff' },
  violet:   { bg: '#120a24', panel: '#1c1138', accent: '#a78bfa', text: '#f1eaff' },
  light:    { bg: '#f4f6fb', panel: '#ffffff', accent: '#2563eb', text: '#0f172a' },
  midnight: { bg: '#05070d', panel: '#0d1220', accent: '#7dd3fc', text: '#dbe7ff' },
  forest:   { bg: '#0c1a12', panel: '#13261b', accent: '#4ade80', text: '#e6f7ec' },
  sunset:   { bg: '#1f0f14', panel: '#2b1520', accent: '#fb923c', text: '#ffeede' },
  rose:     { bg: '#fdf2f5', panel: '#ffffff', accent: '#e11d74', text: '#3b0a1e' },
  mono:     { bg: '#111111', panel: '#1c1c1c', accent: '#d4d4d4', text: '#f5f5f5' },
  contrast: { bg: '#000000', panel: '#000000', accent: '#ffff00', text: '#ffffff' }
};
const KEYS = Object.keys(PRESETS.aurora);
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const isHex = (v) => typeof v === 'string' && HEX.test(v);
const isPreset = (n) => typeof n === 'string' && Object.prototype.hasOwnProperty.call(PRESETS, n);

// Preset plus optional custom overrides; invalid colours are ignored.
function resolveTheme(name, custom) {
  const base = PRESETS[isPreset(name) ? name : 'aurora'];
  const out = { ...base };
  if (custom && typeof custom === 'object') {
    for (const k of KEYS) if (isHex(custom[k])) out[k] = custom[k];
  }
  return out;
}
const toCssVars = (theme) => Object.entries(theme).map(([k, v]) => `--${k}: ${v};`).join(' ');

// Export: a small, versioned JSON document holding the effective colours.
const FORMAT = 'aurora-theme';
function exportTheme(name, custom) {
  return JSON.stringify({ format: FORMAT, version: 1, base: isPreset(name) ? name : 'aurora', colors: resolveTheme(name, custom) }, null, 2);
}
// Import: accepts only that format. Returns { theme, custom } ready for settings, or throws.
const MAX_IMPORT_BYTES = 16 * 1024;
function importTheme(text) {
  if (typeof text !== 'string' || text.length > MAX_IMPORT_BYTES) throw new Error('Theme file is too large');
  let doc; try { doc = JSON.parse(text); } catch (_) { throw new Error('Theme file is not valid JSON'); }
  if (!doc || doc.format !== FORMAT || doc.version !== 1 || !doc.colors || typeof doc.colors !== 'object') throw new Error('Not an Aurora theme file');
  const theme = isPreset(doc.base) ? doc.base : 'aurora';
  const base = PRESETS[theme]; const custom = {};
  for (const k of KEYS) {
    const v = doc.colors[k];
    if (v === undefined) continue;
    if (!isHex(v)) throw new Error(`Bad colour for "${k}"`);
    if (v.toLowerCase() !== base[k]) custom[k] = v.toLowerCase();
  }
  return { theme, custom };
}
module.exports = { PRESETS, KEYS, isHex, isPreset, resolveTheme, toCssVars, exportTheme, importTheme, MAX_IMPORT_BYTES };
