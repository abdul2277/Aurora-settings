// Start menu styles: presets for Aurora Shell's own start menu, plus helpers for the optional Open-Shell install.
// Aurora Shell keeps its settings in one JSON file. This module only changes keys that Aurora Shell already understands
// (theme, opacity, alignment, glass, dock) and keeps every other key as it was. Nothing here edits Aurora Shell's code.
const path = require('path');

const THEMES = { // same colours as Aurora Shell's three built-in themes, used only for the live preview
  aurora: { bg: '#0b1020', panel: '#121a33', accent: '#38e1d6', text: '#e8f1ff' },
  violet: { bg: '#120a24', panel: '#1c1138', accent: '#a78bfa', text: '#f1eaff' },
  light: { bg: '#f4f6fb', panel: '#ffffff', accent: '#2563eb', text: '#0f172a' }
};
const GLASS = ['none', 'liquid', 'frosted', 'acrylic', 'mica', 'tinted', 'crystal', 'smoke'];

// Layout shapes drawn by the preview. Aurora Shell has one start menu layout, so a preset changes the look it supports
// (colours, glass, see-through level, left or centred taskbar, dock behaviour), and says so in "note".
const PRESETS = {
  classic: { name: 'Classic', note: 'Flat and solid, taskbar on the left, like Windows 2000 to XP.', layout: 'classic', settings: { theme: 'light', opacity: 1, alignment: 'left', glass: { style: 'none', intensity: 0, blur: 0, tint: 0 }, dock: { autoHide: false, magnify: false } } },
  win7: { name: 'Windows 7', note: 'Shiny see-through glass with the taskbar on the left.', layout: 'list', settings: { theme: 'aurora', opacity: 0.8, alignment: 'left', glass: { style: 'crystal', intensity: 75, blur: 14, tint: 55 }, dock: { autoHide: false, magnify: false } } },
  win10: { name: 'Windows 10', note: 'Dark acrylic, taskbar on the left.', layout: 'tiles', settings: { theme: 'aurora', opacity: 0.92, alignment: 'left', glass: { style: 'acrylic', intensity: 55, blur: 30, tint: 30 }, dock: { autoHide: false, magnify: false } } },
  win11center: { name: 'Windows 11 (centred)', note: 'Soft Mica-like surface with the taskbar centred.', layout: 'grid', settings: { theme: 'aurora', opacity: 0.88, alignment: 'center', glass: { style: 'mica', intensity: 50, blur: 40, tint: 35 }, dock: { autoHide: false, magnify: true } } },
  win11left: { name: 'Windows 11 (left)', note: 'The same Mica look with the taskbar moved to the left.', layout: 'grid', settings: { theme: 'aurora', opacity: 0.88, alignment: 'left', glass: { style: 'mica', intensity: 50, blur: 40, tint: 35 }, dock: { autoHide: false, magnify: true } } },
  liquid: { name: 'Liquid glass', note: 'Deep blur and a shiny edge, centred.', layout: 'grid', settings: { theme: 'violet', opacity: 0.8, alignment: 'center', glass: { style: 'liquid', intensity: 70, blur: 24, tint: 50 }, dock: { autoHide: true, magnify: true } } }
};
const isPreset = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(PRESETS, id);

/** The settings patch for a preset (a copy). Throws for an unknown preset. */
function patchFor(id) {
  if (!isPreset(id)) throw new Error('Unknown start menu style');
  return JSON.parse(JSON.stringify(PRESETS[id].settings));
}

/** Merge a preset into an existing settings object. Only the five known keys change; everything else is kept. */
function merge(existing, id) {
  const base = existing && typeof existing === 'object' && !Array.isArray(existing) ? existing : {};
  const p = patchFor(id);
  const dock = base.dock && typeof base.dock === 'object' ? base.dock : {};
  return { ...base, theme: p.theme, opacity: p.opacity, alignment: p.alignment, glass: { ...(base.glass && typeof base.glass === 'object' ? base.glass : {}), ...p.glass }, dock: { ...dock, ...p.dock } };
}

/** Which preset the file matches now, or null when it has been changed by hand. */
function detect(settings) {
  const s = settings && typeof settings === 'object' ? settings : {};
  for (const [id, p] of Object.entries(PRESETS)) {
    const q = p.settings, g = s.glass || {}, d = s.dock || {};
    if (s.theme === q.theme && Number(s.opacity) === q.opacity && s.alignment === q.alignment && g.style === q.glass.style && !!d.autoHide === q.dock.autoHide && !!d.magnify === q.dock.magnify) return id;
  }
  return null;
}

/** Where Aurora Shell keeps its settings: Electron's per-user folder, named after the app ("Aurora Shell", or "aurora-shell" for
 *  older runs). Uses a folder that already holds settings.json, otherwise the product-name folder. */
function shellSettingsPath(appData, exists = require('fs').existsSync) {
  if (typeof appData !== 'string' || !appData) throw new Error('No per-user folder found');
  const names = ['Aurora Shell', 'aurora-shell'];
  const found = names.map((n) => path.join(appData, n, 'settings.json')).find((f) => exists(f));
  return found || path.join(appData, names[0], 'settings.json');
}

// ---------- Open-Shell (MIT licensed, https://github.com/Open-Shell/Open-Shell-Menu) ----------
const OPEN_SHELL = { winget: 'Open-Shell.Open-Shell-Menu', license: 'MIT', url: 'https://github.com/Open-Shell/Open-Shell-Menu', releases: 'https://github.com/Open-Shell/Open-Shell-Menu/releases' };
/** Candidate install folders. Takes the environment so tests can pass a fake one. */
function openShellDirs(env) {
  const e = env || {};
  return [e.ProgramFiles, e['ProgramFiles(x86)'], e.ProgramW6432].filter(Boolean).map((d) => path.join(d, 'Open-Shell'));
}
// Fixed commands only: no user text ever reaches PowerShell.
const WINGET_INSTALL = `winget install --id ${OPEN_SHELL.winget} -e --accept-source-agreements --accept-package-agreements --silent`;
const WINGET_REMOVE = `winget uninstall --id ${OPEN_SHELL.winget} -e --silent`;
const WINGET_PRESENT = `if(Get-Command winget -ErrorAction SilentlyContinue){'yes'}else{'no'}`;

// ---------- Taskbar styles: same idea, only the taskbar-related keys, and the theme is left alone ----------
const TASKBAR = {
  centered: { name: 'Centred glass', note: 'Icons in the middle on frosted glass, dock magnifies.', settings: { alignment: 'center', opacity: 0.85, glass: { style: 'frosted', intensity: 55, blur: 28, tint: 35 }, dock: { autoHide: false, magnify: true }, barsOnAllDisplays: false } },
  classicleft: { name: 'Classic left', note: 'Solid bar with icons on the left, nothing animated.', settings: { alignment: 'left', opacity: 1, glass: { style: 'none', intensity: 0, blur: 0, tint: 0 }, dock: { autoHide: false, magnify: false }, barsOnAllDisplays: false } },
  seethrough: { name: 'See-through', note: 'Almost invisible bar: crystal glass with a thin edge.', settings: { alignment: 'center', opacity: 0.55, glass: { style: 'crystal', intensity: 85, blur: 10, tint: 20 }, dock: { autoHide: false, magnify: true }, barsOnAllDisplays: false } },
  autohide: { name: 'Hide when not used', note: 'Slides away until you move to the edge. Good for small screens.', settings: { alignment: 'center', opacity: 0.85, glass: { style: 'mica', intensity: 50, blur: 40, tint: 35 }, dock: { autoHide: true, magnify: true }, barsOnAllDisplays: false } },
  multimonitor: { name: 'Every monitor', note: 'Shows the taskbar on all your displays, left aligned.', settings: { alignment: 'left', opacity: 0.88, glass: { style: 'acrylic', intensity: 55, blur: 30, tint: 30 }, dock: { autoHide: false, magnify: false }, barsOnAllDisplays: true } },
  liquid: { name: 'Liquid glass', note: 'Deep blur and shiny edge, hides when idle.', settings: { alignment: 'center', opacity: 0.8, glass: { style: 'liquid', intensity: 70, blur: 24, tint: 50 }, dock: { autoHide: true, magnify: true }, barsOnAllDisplays: false } }
};
const isTaskbar = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(TASKBAR, id);
function mergeTaskbar(existing, id) {
  if (!isTaskbar(id)) throw new Error('Unknown taskbar style');
  const base = existing && typeof existing === 'object' && !Array.isArray(existing) ? existing : {};
  const p = JSON.parse(JSON.stringify(TASKBAR[id].settings));
  return { ...base, alignment: p.alignment, opacity: p.opacity, barsOnAllDisplays: p.barsOnAllDisplays, glass: { ...(base.glass && typeof base.glass === 'object' ? base.glass : {}), ...p.glass }, dock: { ...(base.dock && typeof base.dock === 'object' ? base.dock : {}), ...p.dock } };
}
function detectTaskbar(settings) {
  const s = settings && typeof settings === 'object' ? settings : {};
  for (const [id, p] of Object.entries(TASKBAR)) { const q = p.settings, g = s.glass || {}, d = s.dock || {}; if (s.alignment === q.alignment && Number(s.opacity) === q.opacity && g.style === q.glass.style && !!d.autoHide === q.dock.autoHide && !!d.magnify === q.dock.magnify && !!s.barsOnAllDisplays === q.barsOnAllDisplays) return id; }
  return null;
}
// ---------- Dock styles: Aurora Shell's dock only has auto-hide and magnify, plus the shared glass and per-monitor keys ----------
const DOCK = {
  mac: { name: 'Magnifying glass dock', note: 'Icons grow under the mouse on frosted glass.', settings: { glass: { style: 'frosted', intensity: 55, blur: 28, tint: 35 }, dock: { autoHide: false, magnify: true }, barsOnAllDisplays: false } },
  minimal: { name: 'Minimal', note: 'Solid, still dock. Nothing moves.', settings: { glass: { style: 'none', intensity: 0, blur: 0, tint: 0 }, dock: { autoHide: false, magnify: false }, barsOnAllDisplays: false } },
  hidden: { name: 'Pops up on demand', note: 'Hidden until you move to the edge, with magnify.', settings: { glass: { style: 'mica', intensity: 50, blur: 40, tint: 35 }, dock: { autoHide: true, magnify: true }, barsOnAllDisplays: false } },
  crystal: { name: 'Crystal', note: 'Clear glass with a bright edge.', settings: { glass: { style: 'crystal', intensity: 80, blur: 12, tint: 25 }, dock: { autoHide: false, magnify: true }, barsOnAllDisplays: false } },
  everywhere: { name: 'On every monitor', note: 'A dock on all displays.', settings: { glass: { style: 'acrylic', intensity: 55, blur: 30, tint: 30 }, dock: { autoHide: false, magnify: true }, barsOnAllDisplays: true } }
};
const isDock = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(DOCK, id);
function mergeDock(existing, id) {
  if (!isDock(id)) throw new Error('Unknown dock style');
  const base = existing && typeof existing === 'object' && !Array.isArray(existing) ? existing : {};
  const p = JSON.parse(JSON.stringify(DOCK[id].settings));
  return { ...base, barsOnAllDisplays: p.barsOnAllDisplays, glass: { ...(base.glass && typeof base.glass === 'object' ? base.glass : {}), ...p.glass }, dock: { ...(base.dock && typeof base.dock === 'object' ? base.dock : {}), ...p.dock } };
}
function detectDock(settings) {
  const s = settings && typeof settings === 'object' ? settings : {};
  for (const [id, p] of Object.entries(DOCK)) { const q = p.settings, g = s.glass || {}, d = s.dock || {}; if (g.style === q.glass.style && !!d.autoHide === q.dock.autoHide && !!d.magnify === q.dock.magnify && !!s.barsOnAllDisplays === q.barsOnAllDisplays) return id; }
  return null;
}
// Separate, open-source taskbar tools. Aurora only offers to install them with winget; none of their code is in Aurora.
// Both are GPL-3.0, which is fine for programs you install next to Aurora but not for copying into this MIT project.
const TOOLS = {
  windhawk: { kind: 'taskbar', name: 'Windhawk', winget: 'RamenSoftware.Windhawk', license: 'GPL-3.0', url: 'https://github.com/ramensoftware/windhawk', what: 'A catalog of small mods for the taskbar, Start and Explorer (icon size, labels, grouping, clock).', exe: null },
  seelen: { kind: 'dock', name: 'Seelen UI', winget: 'Seelen.SeelenUI', license: 'AGPL-3.0', url: 'https://github.com/eythaann/Seelen-UI', what: 'A full desktop replacement with a customizable dock, toolbar and launcher.', exe: null },
  rainmeter: { kind: 'dock', name: 'Rainmeter', winget: 'Rainmeter.Rainmeter', license: 'GPL-2.0', url: 'https://github.com/rainmeter/rainmeter', what: 'Desktop widgets and skins. Many community skins are docks.', exe: null },
  opentaskbar: { kind: 'dock', name: 'OpenTaskbar', winget: null, license: 'MIT', url: 'https://github.com/alztrk/opentaskbar', what: 'A macOS-style floating dock for Windows. No installer package yet, so download it from the link.', exe: null },
  translucenttb: { kind: 'taskbar', name: 'TranslucentTB', winget: 'CharlesMilette.TranslucentTB', license: 'GPL-3.0', url: 'https://github.com/TranslucentTB/TranslucentTB', what: 'Makes the real Windows taskbar transparent, blurred or acrylic.', exe: null }
};
const isTool = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(TOOLS, id);
const needWinget = (id) => { if (!isTool(id)) throw new Error('Unknown tool'); if (!TOOLS[id].winget) throw new Error('This tool has no winget package. Use its download link.'); };
const toolInstall = (id) => { needWinget(id); return `winget install --id ${TOOLS[id].winget} -e --accept-source-agreements --accept-package-agreements --silent`; };
const toolRemove = (id) => { needWinget(id); return `winget uninstall --id ${TOOLS[id].winget} -e --silent`; };
const toolCheck = (id) => { needWinget(id); return `if(winget list --id ${TOOLS[id].winget} -e --accept-source-agreements 2>$null | Select-String -SimpleMatch '${TOOLS[id].winget}'){'yes'}else{'no'}`; };

module.exports = { DOCK, isDock, mergeDock, detectDock, TASKBAR, isTaskbar, mergeTaskbar, detectTaskbar, TOOLS, isTool, toolInstall, toolRemove, toolCheck, THEMES, GLASS, PRESETS, isPreset, patchFor, merge, detect, shellSettingsPath, OPEN_SHELL, openShellDirs, WINGET_INSTALL, WINGET_REMOVE, WINGET_PRESENT };
