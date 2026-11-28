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
  return { ...base, layout: mergeLayout(base.layout, p.layout), theme: p.theme, opacity: p.opacity, alignment: p.alignment, glass: { ...(base.glass && typeof base.glass === 'object' ? base.glass : {}), ...p.glass }, dock: { ...dock, ...p.dock } };
}

/** Which preset the file matches now, or null when it has been changed by hand. */
function detect(settings) {
  const s = settings && typeof settings === 'object' ? settings : {};
  for (const [id, p] of Object.entries(PRESETS)) {
    const q = p.settings, g = s.glass || {}, d = s.dock || {};
    if (s.theme === q.theme && Number(s.opacity) === q.opacity && s.alignment === q.alignment && g.style === q.glass.style && !!d.autoHide === q.dock.autoHide && !!d.magnify === q.dock.magnify && layoutMatches(s.layout, q.layout)) return id;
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
  return { ...base, layout: mergeLayout(base.layout, p.layout), alignment: p.alignment, opacity: p.opacity, barsOnAllDisplays: p.barsOnAllDisplays, glass: { ...(base.glass && typeof base.glass === 'object' ? base.glass : {}), ...p.glass }, dock: { ...(base.dock && typeof base.dock === 'object' ? base.dock : {}), ...p.dock } };
}
function detectTaskbar(settings) {
  const s = settings && typeof settings === 'object' ? settings : {};
  for (const [id, p] of Object.entries(TASKBAR)) { const q = p.settings, g = s.glass || {}, d = s.dock || {}; if (s.alignment === q.alignment && Number(s.opacity) === q.opacity && g.style === q.glass.style && !!d.autoHide === q.dock.autoHide && !!d.magnify === q.dock.magnify && !!s.barsOnAllDisplays === q.barsOnAllDisplays && layoutMatches(s.layout, q.layout)) return id; }
  return null;
}
// ---------- Dock styles: Aurora Shell's dock only has auto-hide and magnify, plus the shared glass and per-monitor keys ----------
const DOCK = {
  mac: { name: 'Magnifying glass dock', note: 'Icons grow under the mouse on frosted glass.', settings: { glass: { style: 'frosted', intensity: 55, blur: 28, tint: 35 }, dock: { autoHide: false, magnify: true }, barsOnAllDisplays: false } },
  minimal: { name: 'Minimal', note: 'Solid, still dock. Nothing moves.', settings: { glass: { style: 'none', intensity: 0, blur: 0, tint: 0 }, dock: { autoHide: false, magnify: false }, barsOnAllDisplays: false } },
  hidden: { name: 'Pops up on demand', note: 'Hidden until you move to the edge, with magnify.', settings: { glass: { style: 'mica', intensity: 50, blur: 40, tint: 35 }, dock: { autoHide: true, magnify: true }, barsOnAllDisplays: false } },
  crystal: { name: 'Crystal', note: 'Clear glass with a bright edge.', settings: { glass: { style: 'crystal', intensity: 80, blur: 12, tint: 25 }, dock: { autoHide: false, magnify: true }, barsOnAllDisplays: false } },
  leftrail: { name: 'Left rail', note: 'A tall dock on the left edge.', settings: { glass: { style: 'frosted', intensity: 55, blur: 28, tint: 35 }, dock: { autoHide: false, magnify: true }, barsOnAllDisplays: false } },
  topdock: { name: 'Top dock', note: 'A dock along the top edge, out of the way of the taskbar.', settings: { glass: { style: 'mica', intensity: 50, blur: 40, tint: 35 }, dock: { autoHide: false, magnify: false }, barsOnAllDisplays: false } },
  rightrail: { name: 'Right rail, every monitor', note: 'Slim docks on the right edge of every display.', settings: { glass: { style: 'acrylic', intensity: 55, blur: 30, tint: 30 }, dock: { autoHide: true, magnify: false }, barsOnAllDisplays: true } },
  everywhere: { name: 'On every monitor', note: 'A dock on all displays.', settings: { glass: { style: 'acrylic', intensity: 55, blur: 30, tint: 30 }, dock: { autoHide: false, magnify: true }, barsOnAllDisplays: true } }
};
const isDock = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(DOCK, id);
function mergeDock(existing, id) {
  if (!isDock(id)) throw new Error('Unknown dock style');
  const base = existing && typeof existing === 'object' && !Array.isArray(existing) ? existing : {};
  const p = JSON.parse(JSON.stringify(DOCK[id].settings));
  return { ...base, layout: mergeLayout(base.layout, p.layout), barsOnAllDisplays: p.barsOnAllDisplays, glass: { ...(base.glass && typeof base.glass === 'object' ? base.glass : {}), ...p.glass }, dock: { ...(base.dock && typeof base.dock === 'object' ? base.dock : {}), ...p.dock } };
}
function detectDock(settings) {
  const s = settings && typeof settings === 'object' ? settings : {};
  for (const [id, p] of Object.entries(DOCK)) { const q = p.settings, g = s.glass || {}, d = s.dock || {}; if (g.style === q.glass.style && !!d.autoHide === q.dock.autoHide && !!d.magnify === q.dock.magnify && !!s.barsOnAllDisplays === q.barsOnAllDisplays && layoutMatches(s.layout, q.layout)) return id; }
  return null;
}
// (layout and start-up helpers are added below the tool list)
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


// ---------- Aurora Shell 0.10 layout and start-up keys (shell/src/batch9.js defines the allowed values) ----------
const LAYOUT_VALUES = { menuStyle: ['win11', 'win10', 'win7', 'classic'], iconSize: ['small', 'medium', 'large'], labels: ['always', 'hover', 'never'], grouping: ['always', 'never'], dockPosition: ['bottom', 'top', 'left', 'right'], docks: ['primary', 'all'] };
const LAYOUT_BOOLS = ['floatingBar', 'dockWindow', 'indicators'];
const L = (o) => o; // marks a layout patch
/** Keep only layout keys with allowed values, so a preset or a typo can never write something the shell would drop. */
function cleanLayout(v) {
  const out = {}; const r = v && typeof v === 'object' ? v : {};
  for (const [k, list] of Object.entries(LAYOUT_VALUES)) if (list.includes(r[k])) out[k] = r[k];
  for (const k of LAYOUT_BOOLS) if (typeof r[k] === 'boolean') out[k] = r[k];
  return out;
}
const mergeLayout = (base, patch) => ({ ...cleanLayout(base), ...cleanLayout(patch) });
const layoutMatches = (cur, want) => { const c = cleanLayout(cur), w = cleanLayout(want); return Object.keys(w).every((k) => c[k] === w[k]); };

// What each preset sets. Start styles pick the menu style and icon size; taskbar styles pick bar shape, labels and grouping;
// dock styles pick where the dock sits, whether it is its own window, indicators and how many docks.
const START_LAYOUT = {
  classic: L({ menuStyle: 'classic', iconSize: 'small', labels: 'always', grouping: 'never', floatingBar: false }),
  win7: L({ menuStyle: 'win7', iconSize: 'medium', labels: 'hover', grouping: 'always', floatingBar: false }),
  win10: L({ menuStyle: 'win10', iconSize: 'medium', labels: 'always', grouping: 'always', floatingBar: false }),
  win11center: L({ menuStyle: 'win11', iconSize: 'medium', labels: 'never', grouping: 'always', floatingBar: false }),
  win11left: L({ menuStyle: 'win11', iconSize: 'medium', labels: 'never', grouping: 'always', floatingBar: false }),
  liquid: L({ menuStyle: 'win11', iconSize: 'large', labels: 'never', grouping: 'always', floatingBar: true })
};
const TASKBAR_LAYOUT = {
  centered: L({ iconSize: 'medium', floatingBar: false, labels: 'never', grouping: 'always' }),
  classicleft: L({ iconSize: 'small', floatingBar: false, labels: 'always', grouping: 'never' }),
  seethrough: L({ iconSize: 'medium', floatingBar: true, labels: 'never', grouping: 'always' }),
  autohide: L({ iconSize: 'medium', floatingBar: true, labels: 'never', grouping: 'always' }),
  multimonitor: L({ iconSize: 'medium', floatingBar: false, labels: 'hover', grouping: 'always', docks: 'all' }),
  liquid: L({ iconSize: 'large', floatingBar: true, labels: 'never', grouping: 'always' })
};
const DOCK_LAYOUT = {
  mac: L({ dockPosition: 'bottom', dockWindow: true, docks: 'primary', indicators: true, iconSize: 'large' }),
  minimal: L({ dockPosition: 'bottom', dockWindow: true, docks: 'primary', indicators: false, iconSize: 'small' }),
  hidden: L({ dockPosition: 'bottom', dockWindow: true, docks: 'primary', indicators: true, iconSize: 'medium' }),
  crystal: L({ dockPosition: 'bottom', dockWindow: true, docks: 'primary', indicators: true, iconSize: 'medium' }),
  everywhere: L({ dockPosition: 'bottom', dockWindow: true, docks: 'all', indicators: true, iconSize: 'medium' }),
  leftrail: L({ dockPosition: 'left', dockWindow: true, docks: 'primary', indicators: true, iconSize: 'medium' }),
  topdock: L({ dockPosition: 'top', dockWindow: true, docks: 'primary', indicators: true, iconSize: 'medium' }),
  rightrail: L({ dockPosition: 'right', dockWindow: true, docks: 'all', indicators: false, iconSize: 'small' })
};
for (const [set, map] of [[PRESETS, START_LAYOUT], [TASKBAR, TASKBAR_LAYOUT], [DOCK, DOCK_LAYOUT]]) for (const id of Object.keys(set)) set[id].settings.layout = cleanLayout(map[id]);

// ---------- Aurora Shell start-up options (Aurora Settings handles "start with Windows" itself, so that key is never written here) ----------
const STARTUP_MODULES = ['launcher', 'bars', 'dock', 'groups', 'corners', 'clipboard', 'shelf'];
const STARTUP_FLAGS = ['openMenuOnStart', 'launcherAlways', 'restartOnCrash'];
function mergeStartup(existing, patch) {
  const base = existing && typeof existing === 'object' && !Array.isArray(existing) ? existing : {}; const p = patch && typeof patch === 'object' ? patch : {};
  const cur = base.startup && typeof base.startup === 'object' ? base.startup : {}; const mods = { ...(cur.modules && typeof cur.modules === 'object' ? cur.modules : {}) };
  const out = { ...cur };
  for (const k of STARTUP_FLAGS) if (typeof p[k] === 'boolean') out[k] = p[k];
  if (p.modules && typeof p.modules === 'object') for (const m of STARTUP_MODULES) if (typeof p.modules[m] === 'boolean') mods[m] = p.modules[m];
  out.modules = mods; // withWindows (if present) stays exactly as it was, because it is copied from cur above
  return { ...base, startup: out };
}


// ---------- Real taskbar transparency and Win key (Aurora Shell 0.11: taskbarStyle and winKey.replaceStart) ----------
const TB_LOOKS = ['normal', 'clear', 'tinted', 'blur', 'acrylic'];
const TB_STATES = ['normal', 'maximized', 'start'];
const TB_DEFAULT = { enabled: false, normal: { look: 'acrylic', color: '#10141f', alpha: 40 }, maximized: { look: 'tinted', color: '#10141f', alpha: 90 }, start: { look: 'normal', color: '#10141f', alpha: 60 } };
const cleanTbState = (v, d) => { const x = v && typeof v === 'object' ? v : {}; return { look: TB_LOOKS.includes(x.look) ? x.look : d.look, color: typeof x.color === 'string' && /^#[0-9a-f]{6}$/i.test(x.color) ? x.color.toLowerCase() : d.color, alpha: Number.isInteger(x.alpha) && x.alpha >= 0 && x.alpha <= 100 ? x.alpha : d.alpha }; };
/** Same rules as Aurora Shell's own check, so what is written here is never silently replaced by defaults. */
function cleanTaskbarStyle(v) { const r = v && typeof v === 'object' ? v : {}; return { enabled: r.enabled === true, normal: cleanTbState(r.normal, TB_DEFAULT.normal), maximized: cleanTbState(r.maximized, TB_DEFAULT.maximized), start: cleanTbState(r.start, TB_DEFAULT.start) }; }
/** Put a (partial) taskbar style into the settings object; unspecified parts keep the current values. */
function mergeTaskbarStyle(existing, patch) {
  const base = existing && typeof existing === 'object' && !Array.isArray(existing) ? existing : {}; const cur = cleanTaskbarStyle(base.taskbarStyle); const p = patch && typeof patch === 'object' ? patch : {};
  const next = { enabled: typeof p.enabled === 'boolean' ? p.enabled : cur.enabled };
  for (const k of TB_STATES) next[k] = cleanTbState({ ...cur[k], ...(p[k] && typeof p[k] === 'object' ? p[k] : {}) }, cur[k]);
  return { ...base, taskbarStyle: next };
}
const TB_PRESETS = {
  clear: { name: 'Fully clear', note: 'See-through taskbar everywhere (like TranslucentTB).', style: { normal: { look: 'clear', alpha: 0 }, maximized: { look: 'clear', alpha: 0 }, start: { look: 'clear', alpha: 0 } } },
  glass: { name: 'Glass, solid when maximized', note: 'Acrylic on the desktop, a calm tint under a maximized window.', style: { normal: { look: 'acrylic', color: '#10141f', alpha: 40 }, maximized: { look: 'tinted', color: '#10141f', alpha: 90 }, start: { look: 'normal', color: '#10141f', alpha: 60 } } },
  blur: { name: 'Frosted blur', note: 'Soft blur, no tint, in every state.', style: { normal: { look: 'blur', color: '#10141f', alpha: 30 }, maximized: { look: 'blur', color: '#10141f', alpha: 60 }, start: { look: 'blur', color: '#10141f', alpha: 50 } } },
  tinted: { name: 'Accent tint', note: 'A flat tinted bar that follows your colour.', style: { normal: { look: 'tinted', color: '#1b2a50', alpha: 70 }, maximized: { look: 'tinted', color: '#1b2a50', alpha: 90 }, start: { look: 'tinted', color: '#1b2a50', alpha: 80 } } }
};
function mergeWinKey(existing, replaceStart) {
  const base = existing && typeof existing === 'object' && !Array.isArray(existing) ? existing : {}; if (typeof replaceStart !== 'boolean') throw new Error('Choose on or off');
  return { ...base, winKey: { ...(base.winKey && typeof base.winKey === 'object' ? base.winKey : {}), replaceStart } };
}

module.exports = { TB_LOOKS, TB_STATES, TB_DEFAULT, TB_PRESETS, cleanTaskbarStyle, mergeTaskbarStyle, mergeWinKey, LAYOUT_VALUES, LAYOUT_BOOLS, cleanLayout, mergeLayout, layoutMatches, STARTUP_MODULES, STARTUP_FLAGS, mergeStartup, DOCK, isDock, mergeDock, detectDock, TASKBAR, isTaskbar, mergeTaskbar, detectTaskbar, TOOLS, isTool, toolInstall, toolRemove, toolCheck, THEMES, GLASS, PRESETS, isPreset, patchFor, merge, detect, shellSettingsPath, OPEN_SHELL, openShellDirs, WINGET_INSTALL, WINGET_REMOVE, WINGET_PRESENT };
