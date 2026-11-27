'use strict';
// Builds a FIXED PowerShell script that moves the foreground window with Win32 SetWindowPos.
// Only validated integers are interpolated, never strings from the user or a window title.
const { isZone } = require('./snap');

const HOTKEYS = {
  'Control+Alt+Left': 'left', 'Control+Alt+Right': 'right', 'Control+Alt+Up': 'maximize', 'Control+Alt+Down': 'center',
  'Control+Alt+U': 'top-left', 'Control+Alt+I': 'top-right', 'Control+Alt+J': 'bottom-left', 'Control+Alt+K': 'bottom-right',
  'Control+Alt+D': 'left-third', 'Control+Alt+F': 'center-third', 'Control+Alt+G': 'right-third',
  'Control+Alt+E': 'left-two-thirds', 'Control+Alt+T': 'right-two-thirds'
};

// Accelerator check: 1-3 modifiers (at least one of Control/Alt/Super) plus one key.
const MODS = ['Control', 'Alt', 'Shift', 'Super'];
const KEY = /^(?:[A-Z0-9]|F(?:[1-9]|1[0-2])|Left|Right|Up|Down|Home|End|PageUp|PageDown|Space|Enter)$/;
function normalizeAccelerator(acc) {
  if (typeof acc !== 'string' || acc.length > 40) return null;
  const parts = acc.split('+').map((p) => p.trim()).filter(Boolean)
    .map((p) => ({ ctrl: 'Control', control: 'Control', alt: 'Alt', shift: 'Shift', win: 'Super', super: 'Super', meta: 'Super' }[p.toLowerCase()] || (p.length === 1 ? p.toUpperCase() : p[0].toUpperCase() + p.slice(1))));
  if (parts.length < 2 || parts.length > 4) return null;
  const key = parts[parts.length - 1]; const mods = parts.slice(0, -1);
  if (!KEY.test(key) || !mods.every((m) => MODS.includes(m)) || new Set(mods).size !== mods.length) return null;
  if (!mods.some((m) => m === 'Control' || m === 'Alt' || m === 'Super')) return null;
  return [...MODS.filter((m) => mods.includes(m)), key].join('+');
}

// Custom hotkeys from settings: { accelerator: zone }. Invalid entries are dropped.
function sanitizeHotkeys(raw, max = 24) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [acc, zone] of Object.entries(raw)) {
    const a = normalizeAccelerator(acc);
    if (a && (isZone(zone) || zone === 'off') && Object.keys(out).length < max) out[a] = zone;
  }
  return out;
}
// Defaults merged with custom ones. A custom zone of 'off' removes that default key.
function effectiveHotkeys(custom) {
  const merged = { ...HOTKEYS, ...sanitizeHotkeys(custom) };
  for (const k of Object.keys(merged)) if (merged[k] === 'off') delete merged[k];
  return merged;
}

const LIMIT = 20000;
function snapScript(rect) {
  const v = [rect.x, rect.y, rect.width, rect.height];
  if (!v.every((n) => Number.isInteger(n) && Math.abs(n) <= LIMIT) || rect.width <= 0 || rect.height <= 0) throw new Error('Invalid snap rectangle');
  return [
    "Add-Type -Namespace W -Name U -MemberDefinition '",
    "[DllImport(\"user32.dll\")] public static extern System.IntPtr GetForegroundWindow();",
    "[DllImport(\"user32.dll\")] public static extern bool ShowWindow(System.IntPtr h, int c);",
    "[DllImport(\"user32.dll\")] public static extern bool SetWindowPos(System.IntPtr h, System.IntPtr a, int x, int y, int w, int hh, uint f);';",
    "$h=[W.U]::GetForegroundWindow(); if ($h -ne [System.IntPtr]::Zero) {",
    "[void][W.U]::ShowWindow($h,9);",
    `[void][W.U]::SetWindowPos($h,[System.IntPtr]::Zero,${rect.x},${rect.y},${rect.width},${rect.height},0x0044) }`
  ].join(' ');
}
module.exports = { HOTKEYS, normalizeAccelerator, sanitizeHotkeys, effectiveHotkeys, snapScript };
