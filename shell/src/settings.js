'use strict';
const fs = require('fs');
const path = require('path');
const { KEYS, isHex, isPreset } = require('./theme');
const { sanitizeHotkeys } = require('./snap-native');
const { sanitizeSnippets } = require('./extensions');
const { validCity } = require('./services');
const { checkPath } = require('./files');
const X = require('./extras');
const GL = require('./glass');
const LF = require('./life');
const B7 = require('./batch7');
const { isZone } = require('./snap');
const B8 = require('./batch8');
const B9 = require('./batch9');
const { normalizeAccelerator } = require('./snap-native');
const PRO = require('./pro');
const TN = require('./taskbar-native');
const WF = require('./winfx');

const ID = /^[a-z0-9_-]{1,40}$/i;
const DEFAULTS = {
  theme: 'aurora', custom: {}, opacity: 0.85, alignment: 'center', pins: [], recent: [],
  hotkeys: {}, clock: { hour24: false, seconds: false, date: true }, monitor: 'cursor',
  dock: { autoHide: false, magnify: true }, notes: '',
  clipboardHistory: false, snippets: [], weather: { enabled: false, city: '', unit: 'c' }, barsOnAllDisplays: false, fileFavorites: [],
  hotCorners: { tl: 'none', tr: 'none', bl: 'none', br: 'none' }, layouts: {}, focusUntil: 0, gameMode: false, onboarded: false, paletteHistory: [],
  glass: { ...GL.DEFAULT }, fx: { animations: true, animatedAccent: false, sounds: false }, todos: [], habits: [], usage: {},
  pinnedClips: [], windowRules: [], bookmarks: [], customThemes: [],
  groups: [], a11y: { ...B8.A11Y_DEFAULT }, organizerLog: [],
  layout: { ...B9.LAYOUT_DEFAULT }, startup: JSON.parse(JSON.stringify(B9.STARTUP_DEFAULT)),
  quickLinks: [], aliases: {}, commandHotkeys: {}, searchHistory: [], trustedScripts: {},
  ai: { ...PRO.AI_DEFAULT }, sync: { enabled: false, folder: '', lastPush: 0 },
  taskbarStyle: JSON.parse(JSON.stringify(TN.TB_DEFAULT)), winKey: { replaceStart: false }, stickies: [],
  windowFx: { ...WF.FX_DEFAULT }, windowsLooks: { restoreOnExit: false }, schedule: WF.sanitizeSchedule({}, () => null), volumeRules: {}, restore: { registry: {}, spi: {}, wallpapers: [] }
};
const MAX_NOTES = 100000;
const ids = (v, max) => Array.isArray(v) ? [...new Set(v.filter((p) => typeof p === 'string' && ID.test(p)))].slice(0, max) : [];
const bool = (v, d) => (typeof v === 'boolean' ? v : d);

function sanitize(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const custom = {};
  if (r.custom && typeof r.custom === 'object') {
    for (const k of KEYS) if (isHex(r.custom[k])) custom[k] = r.custom[k];
  }
  const op = Number(r.opacity);
  const c = r.clock && typeof r.clock === 'object' ? r.clock : {};
  const dk = r.dock && typeof r.dock === 'object' ? r.dock : {};
  const wx = r.weather && typeof r.weather === 'object' ? r.weather : {};
  const fx = r.fx && typeof r.fx === 'object' ? r.fx : {};
  return {
    theme: isPreset(r.theme) ? r.theme : DEFAULTS.theme,
    custom,
    opacity: Number.isFinite(op) ? Math.min(1, Math.max(0.2, op)) : DEFAULTS.opacity,
    alignment: r.alignment === 'left' ? 'left' : 'center',
    pins: ids(r.pins, 24),
    recent: ids(r.recent, 10),
    hotkeys: sanitizeHotkeys(r.hotkeys),
    clock: { hour24: bool(c.hour24, false), seconds: bool(c.seconds, false), date: bool(c.date, true) },
    monitor: r.monitor === 'primary' ? 'primary' : 'cursor',
    dock: { autoHide: bool(dk.autoHide, false), magnify: bool(dk.magnify, true) },
    notes: typeof r.notes === 'string' ? r.notes.slice(0, MAX_NOTES) : '',
    clipboardHistory: bool(r.clipboardHistory, false),
    snippets: sanitizeSnippets(r.snippets),
    weather: {
      enabled: bool(wx.enabled, false),
      city: typeof wx.city === 'string' && validCity(wx.city) ? wx.city.trim() : '',
      unit: wx.unit === 'f' ? 'f' : 'c'
    },
    barsOnAllDisplays: bool(r.barsOnAllDisplays, false),
    fileFavorites: Array.isArray(r.fileFavorites) ? [...new Set(r.fileFavorites.map(checkPath).filter(Boolean))].slice(0, 20) : [],
    hotCorners: X.sanitizeCorners(r.hotCorners),
    layouts: X.sanitizeLayouts(r.layouts),
    focusUntil: Number.isSafeInteger(r.focusUntil) && r.focusUntil > 0 ? r.focusUntil : 0,
    gameMode: bool(r.gameMode, false),
    onboarded: bool(r.onboarded, false),
    paletteHistory: X.sanitizeHistory(r.paletteHistory),
    glass: GL.sanitizeGlass(r.glass),
    fx: { animations: bool(fx.animations, true), animatedAccent: bool(fx.animatedAccent, false), sounds: bool(fx.sounds, false) },
    todos: LF.sanitizeTodos(r.todos),
    habits: LF.sanitizeHabits(r.habits),
    usage: LF.sanitizeUsage(r.usage),
    pinnedClips: B7.sanitizePins(r.pinnedClips),
    windowRules: B7.sanitizeRules(r.windowRules, isZone),
    bookmarks: B7.sanitizeBookmarks(r.bookmarks),
    customThemes: B7.sanitizeThemes(r.customThemes),
    groups: B8.sanitizeGroups(r.groups),
    a11y: B8.sanitizeA11y(r.a11y),
    layout: B9.sanitizeLayout(r.layout),
    startup: B9.sanitizeStartup(r.startup),
    quickLinks: B9.sanitizeQuickLinks(r.quickLinks),
    aliases: B9.sanitizeAliases(r.aliases),
    commandHotkeys: B9.sanitizeCommandHotkeys(r.commandHotkeys, normalizeAccelerator),
    searchHistory: B9.sanitizeSearchHistory(r.searchHistory),
    trustedScripts: B9.sanitizeTrusted(r.trustedScripts),
    ai: PRO.sanitizeAi(r.ai),
    sync: PRO.sanitizeSync(r.sync, checkPath),
    taskbarStyle: TN.sanitizeTaskbar(r.taskbarStyle),
    winKey: { replaceStart: !!(r.winKey && r.winKey.replaceStart === true) },
    windowFx: WF.sanitizeFx(r.windowFx),
    windowsLooks: { restoreOnExit: !!(r.windowsLooks && r.windowsLooks.restoreOnExit === true) },
    schedule: WF.sanitizeSchedule(r.schedule, checkPath),
    volumeRules: WF.sanitizeVolumeRules(r.volumeRules),
    restore: WF.sanitizeRestore(r.restore),
    stickies: Array.isArray(r.stickies) ? r.stickies.filter((n) => n && typeof n.id === 'string' && /^[a-z0-9]{1,16}$/i.test(n.id) && typeof n.text === 'string').slice(0, 10).map((n) => ({ id: n.id, text: n.text.slice(0, 5000), color: ['yellow', 'blue', 'green', 'pink', 'glass'].includes(n.color) ? n.color : 'yellow', x: Number.isInteger(n.x) ? n.x : 80, y: Number.isInteger(n.y) ? n.y : 80, width: Number.isInteger(n.width) && n.width >= 160 && n.width <= 900 ? n.width : 260, height: Number.isInteger(n.height) && n.height >= 120 && n.height <= 900 ? n.height : 220 })) : [],
    organizerLog: Array.isArray(r.organizerLog) ? r.organizerLog.filter((m) => m && B8.isLocalPath(m.from) && B8.isLocalPath(m.to)).slice(0, 2000).map((m) => ({ from: m.from, to: m.to })) : []
  };
}

function load(file, fsImpl = fs) {
  try { return sanitize(JSON.parse(fsImpl.readFileSync(file, 'utf8'))); } catch (_) { return sanitize({}); }
}
function save(file, settings, fsImpl = fs) {
  const clean = sanitize(settings);
  fsImpl.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fsImpl.writeFileSync(tmp, JSON.stringify(clean, null, 2));
  fsImpl.renameSync(tmp, file);
  return clean;
}
module.exports = { DEFAULTS, MAX_NOTES, sanitize, load, save };
