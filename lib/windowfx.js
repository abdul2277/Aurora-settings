// Settings-side helpers for Aurora Shell 0.12 window effects, schedules, volume rules and "Restore Windows defaults".
// The shell does the work; this file only builds and checks the settings it reads (windowFx, schedule, volumeRules, restore),
// using the same allowed values, so nothing written here is silently replaced by defaults.
const HEX6 = /^#[0-9a-f]{6}$/i; const APP = /^[a-z0-9._ -]{1,60}$/; const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const CORNERS = ['default', 'square', 'round', 'small']; const BACKDROPS = ['default', 'none', 'mica', 'acrylic', 'tabbed']; const ANIMATIONS = ['default', 'off', 'on'];
const FX_DEFAULT = { enabled: false, rules: [], accentBorder: false, accentColor: '', focusFollowsMouse: false, animations: 'default', gap: 8 };

/** One window rule, or null when it changes nothing (an empty rule is meaningless). Process names have no spaces in the helper, so spaces are refused here. */
function cleanRule(r) {
  if (!r || typeof r.app !== 'string') return null; const app = r.app.trim().toLowerCase().replace(/\.exe$/, ''); if (!APP.test(app) || /\s/.test(app)) return null;
  const rule = { app, opacity: Number.isInteger(r.opacity) && r.opacity >= 20 && r.opacity <= 100 ? r.opacity : 100, topmost: r.topmost === true, corners: CORNERS.includes(r.corners) ? r.corners : 'default',
    border: r.border === 'none' || r.border === 'default' || (typeof r.border === 'string' && HEX6.test(r.border)) ? r.border.toLowerCase() : 'default', backdrop: BACKDROPS.includes(r.backdrop) ? r.backdrop : 'default', dark: r.dark === true };
  return rule.opacity !== 100 || rule.topmost || rule.corners !== 'default' || rule.border !== 'default' || rule.backdrop !== 'default' || rule.dark ? rule : null;
}
function cleanFx(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}; const seen = new Set(); const rules = [];
  for (const x of Array.isArray(r.rules) ? r.rules : []) { const c = cleanRule(x); if (c && !seen.has(c.app) && rules.length < 40) { seen.add(c.app); rules.push(c); } }
  return { enabled: r.enabled === true, rules, accentBorder: r.accentBorder === true, accentColor: typeof r.accentColor === 'string' && HEX6.test(r.accentColor) ? r.accentColor.toLowerCase() : '',
    focusFollowsMouse: r.focusFollowsMouse === true, animations: ANIMATIONS.includes(r.animations) ? r.animations : 'default', gap: Number.isInteger(r.gap) && r.gap >= 0 && r.gap <= 48 ? r.gap : 8 };
}
/** Add, replace or delete a rule by app name. rule === null deletes. */
function setRule(fx, appName, rule) {
  const f = cleanFx(fx); const app = String(appName || '').trim().toLowerCase().replace(/\.exe$/, '');
  if (rule === null) return { ...f, rules: f.rules.filter((r) => r.app !== app) };
  const c = cleanRule({ ...rule, app }); if (!c) throw new Error('Pick at least one effect for this rule (opacity, always on top, corners, border, backdrop or dark title bar).');
  if (!f.rules.some((r) => r.app === app) && f.rules.length >= 40) throw new Error('You can have up to 40 window rules.');
  return { ...f, rules: [...f.rules.filter((r) => r.app !== app), c] };
}

function cleanSchedule(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}; const th = r.theme && typeof r.theme === 'object' ? r.theme : {}; const wp = r.wallpaper && typeof r.wallpaper === 'object' ? r.wallpaper : {};
  const folder = typeof wp.folder === 'string' && wp.folder.length <= 400 && !/[\u0000-\u001f<>|"*?]/.test(wp.folder) && /^(?:[a-z]:[\\/]|\\\\)/i.test(wp.folder) ? wp.folder : '';
  return { theme: { enabled: th.enabled === true, darkAt: TIME.test(th.darkAt) ? th.darkAt : '19:00', lightAt: TIME.test(th.lightAt) ? th.lightAt : '07:00' },
    wallpaper: { enabled: wp.enabled === true && !!folder, folder, minutes: Number.isInteger(wp.minutes) && wp.minutes >= 5 && wp.minutes <= 1440 ? wp.minutes : 60, ...(Number.isInteger(wp.index) && wp.index >= 0 ? { index: wp.index } : { index: 0 }) },
    accentFromWallpaper: r.accentFromWallpaper === true };
}
function cleanVolumeRules(raw) {
  const out = {}; if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [app, v] of Object.entries(raw)) { const a = app.trim().toLowerCase().replace(/\.exe$/, ''); if (APP.test(a) && !/\s/.test(a) && Number.isInteger(v) && v >= 0 && v <= 100 && Object.keys(out).length < 40) out[a] = v; }
  return out;
}
/** "spotify = 40" lines -> rules; lines that do not fit are ignored. */
function parseVolumeLines(text) {
  const o = {}; for (const line of String(text || '').split(/\r?\n/)) { const m = /^\s*([^=]+?)\s*=\s*(\d{1,3})\s*%?\s*$/.exec(line); if (m) o[m[1]] = Number(m[2]); } return cleanVolumeRules(o);
}

/** Merge a patch of { fx, schedule, volumeRules, restoreOnExit } into the settings object. Unlisted keys (and the saved originals under `restore`) are never touched. */
function mergeWindowSettings(existing, patch) {
  const base = existing && typeof existing === 'object' && !Array.isArray(existing) ? existing : {}; const p = patch && typeof patch === 'object' ? patch : {}; const out = { ...base };
  if (p.fx !== undefined) out.windowFx = cleanFx(p.fx);
  if (p.schedule !== undefined) { const s = cleanSchedule(p.schedule); const old = cleanSchedule(base.schedule); if (s.wallpaper.folder !== old.wallpaper.folder) s.wallpaper.index = 0; out.schedule = s; }
  if (p.volumeRules !== undefined) out.volumeRules = cleanVolumeRules(p.volumeRules);
  if (typeof p.restoreOnExit === 'boolean') out.windowsLooks = { ...(base.windowsLooks && typeof base.windowsLooks === 'object' ? base.windowsLooks : {}), restoreOnExit: p.restoreOnExit };
  return out;
}

// ---------- Restore Windows defaults ----------
// The same per-user values the shell may change (a fixed list; anything else in a saved record is ignored).
const ADV = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced';
const TWEAKS = { fileExtensions: [ADV, 'HideFileExt'], hiddenFiles: [ADV, 'Hidden'], openThisPC: [ADV, 'LaunchTo'], compactExplorer: [ADV, 'UseCompactMode'], taskbarLeft: [ADV, 'TaskbarAl'], hideDesktopIcons: [ADV, 'HideIcons'],
  searchIconOnly: ['HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Search', 'SearchboxTaskbarMode'], accentTitleBars: ['HKCU\\Software\\Microsoft\\Windows\\DWM', 'ColorPrevalence'],
  transparency: ['HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', 'EnableTransparency'], appsDark: ['HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', 'AppsUseLightTheme'], systemDark: ['HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', 'SystemUsesLightTheme'] };
const SPI_KEYS = ['focusFollowsMouse', 'animations'];
function cleanRestore(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}; const registry = {}, spi = {};
  for (const [id, v] of Object.entries(r.registry && typeof r.registry === 'object' ? r.registry : {})) if (Object.prototype.hasOwnProperty.call(TWEAKS, id) && v && typeof v.existed === 'boolean' && (!v.existed || (Number.isInteger(v.value) && v.value >= 0 && v.value <= 0xFFFFFFFF))) registry[id] = { existed: v.existed, value: v.existed ? v.value : 0 };
  for (const [k, v] of Object.entries(r.spi && typeof r.spi === 'object' ? r.spi : {})) if (SPI_KEYS.includes(k) && (v === 0 || v === 1)) spi[k] = v;
  return { registry, spi };
}
/** reg.exe argument arrays (never a shell string) that put the saved originals back: set the old number, or delete the value that did not exist. */
function restoreRegCommands(restore) {
  const r = cleanRestore(restore); return Object.entries(r.registry).map(([id, v]) => { const [key, name] = TWEAKS[id]; return { id, args: v.existed ? ['add', key, '/v', name, '/t', 'REG_DWORD', '/d', String(v.value), '/f'] : ['delete', key, '/v', name, '/f'] }; });
}
/** PowerShell for the saved window-behaviour values (0 or 1 only): active-window tracking and window animation. Empty string when nothing was saved. */
function restoreSpiScript(restore) {
  const r = cleanRestore(restore); const parts = [];
  if ('focusFollowsMouse' in r.spi) parts.push(`[AuroraRestore]::Track(${r.spi.focusFollowsMouse})`);
  if ('animations' in r.spi) parts.push(`[AuroraRestore]::Anim(${r.spi.animations})`);
  if (!parts.length) return '';
  const cs = 'using System; using System.Runtime.InteropServices; public static class AuroraRestore { [StructLayout(LayoutKind.Sequential)] public struct AI { public uint cb; public int min; } '
    + '[DllImport("user32.dll", SetLastError = true)] static extern bool SystemParametersInfo(uint a, uint p, ref AI v, uint f); [DllImport("user32.dll", SetLastError = true)] static extern bool SystemParametersInfo(uint a, uint p, IntPtr v, uint f); '
    + 'public static void Track(int on) { SystemParametersInfo(0x1001, 0, (IntPtr)(on == 1 ? 1 : 0), 3); } public static void Anim(int on) { var a = new AI { cb = 8, min = on }; SystemParametersInfo(0x0049, 8, ref a, 3); } }';
  return `if (-not ('AuroraRestore' -as [type])) { Add-Type -TypeDefinition '${cs}' }; ${parts.join('; ')}`;
}
/** Settings after "Restore Windows defaults": every Aurora effect that touches Windows is switched off, and the saved originals are cleared once they are back. */
function afterRestore(settings) {
  const base = settings && typeof settings === 'object' && !Array.isArray(settings) ? settings : {}; const fx = cleanFx(base.windowFx); const sch = cleanSchedule(base.schedule); const tb = base.taskbarStyle && typeof base.taskbarStyle === 'object' ? base.taskbarStyle : null;
  const out = { ...base, windowFx: { ...fx, enabled: false, accentBorder: false, focusFollowsMouse: false, animations: 'default' }, schedule: { ...sch, theme: { ...sch.theme, enabled: false }, wallpaper: { ...sch.wallpaper, enabled: false }, accentFromWallpaper: false }, restore: { registry: {}, spi: {}, wallpapers: [] } };
  if (tb) out.taskbarStyle = { ...tb, enabled: false }; if (base.winKey && typeof base.winKey === 'object') out.winKey = { ...base.winKey, replaceStart: false };
  return out;
}

module.exports = { HEX6, CORNERS, BACKDROPS, ANIMATIONS, FX_DEFAULT, cleanRule, cleanFx, setRule, cleanSchedule, cleanVolumeRules, parseVolumeLines, mergeWindowSettings, TWEAKS, SPI_KEYS, cleanRestore, restoreRegCommands, restoreSpiScript, afterRestore };
