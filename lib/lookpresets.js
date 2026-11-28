// One-click Windows look and behaviour presets, made only from switches Aurora already has and tests.
// Only per-user switches are used (no machine-wide policy), so applying a preset never asks for administrator rights.
const PRESETS = {
  calm: { name: 'Clean and calm', icon: '🌿', note: 'Removes the extras from the taskbar and Start: no widgets, chat button, Copilot button, suggestions or recommended list.',
    toggles: { widgets: false, chatButton: false, copilotButton: false, startRecs: false, suggestions: false, startAcctNotif: false, taskbarAnimations: true } },
  power: { name: 'Power user', icon: '⚡', note: 'Shows what Windows hides: file extensions, hidden files, full path in the title bar, End task on the taskbar, snap layouts on, shake-to-minimise off.',
    toggles: { fileExt: true, hiddenFiles: true, fullPathTitle: true, openThisPC: true, taskbarEndTask: true, snapFlyout: true, aeroShake: false, checkboxes: true } },
  minimal: { name: 'Minimal desktop', icon: '🪟', note: 'Empty desktop, tidy taskbar: no desktop icons, search box, task view, widgets or badges. Icons centred.',
    toggles: { desktopIcons: false, searchBox: false, taskView: false, widgets: false, taskbarBadges: false, taskbarCenter: true } },
  classic: { name: 'Classic feel', icon: '🕰️', note: 'Windows 10 habits: icons on the left, one button per window, the full right-click menu, compact Explorer rows.',
    toggles: { taskbarCenter: false, taskbarNeverCombine: true, classicMenu: true, compactView: true, taskbarDesktopBtn: true, showSeconds: true } },
  focus: { name: 'Focus mode', icon: '🎯', note: 'Fewer interruptions: notifications and their sounds off, game mode on, no widgets, shake-to-minimise off.',
    toggles: { notifications: false, notifSound: false, notifLock: false, gameMode: true, widgets: false, aeroShake: false } },
  glass: { name: 'Dark and glass', icon: '🌙', note: 'Dark apps and system, see-through Windows surfaces, smooth taskbar animations.',
    toggles: { darkMode: true, transparency: true, taskbarAnimations: true } }
};
// Plain names for every switch a preset uses (shown in the "would change" list).
const LABELS = { widgets: 'Widgets button', chatButton: 'Chat button', copilotButton: 'Copilot button', startRecs: 'Recommended section in Start', suggestions: 'Suggestions and tips', startAcctNotif: 'Account notifications in Start', taskbarAnimations: 'Taskbar animations',
  fileExt: 'File extensions', hiddenFiles: 'Hidden files', fullPathTitle: 'Full path in the title bar', openThisPC: 'Open Explorer to This PC', taskbarEndTask: 'End task on taskbar menu', snapFlyout: 'Snap layouts', aeroShake: 'Shake to minimise', checkboxes: 'Selection check boxes',
  desktopIcons: 'Desktop icons', searchBox: 'Search box', taskView: 'Task view button', taskbarBadges: 'Taskbar badges', taskbarCenter: 'Centred taskbar icons', taskbarNeverCombine: 'One button per window', classicMenu: 'Classic right-click menu', compactView: 'Compact Explorer rows', taskbarDesktopBtn: 'Show desktop corner', showSeconds: 'Clock seconds',
  notifications: 'Notifications', notifSound: 'Notification sounds', notifLock: 'Notifications on lock screen', gameMode: 'Game Mode', darkMode: 'Dark mode', transparency: 'Transparency effects' };
const isPreset = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(PRESETS, id);

/** What a preset would change: [{ id, from, to }] for switches whose current value differs. Unknown or unreadable values count as a change. */
function diff(id, current) {
  if (!isPreset(id)) throw new Error('Unknown look preset');
  const cur = current && typeof current === 'object' ? current : {};
  return Object.entries(PRESETS[id].toggles).filter(([k, v]) => cur[k] !== v).map(([k, v]) => ({ id: k, from: typeof cur[k] === 'boolean' ? cur[k] : null, to: v }));
}
/** The undo record for a preset: the earlier value of every switch that is about to change (unreadable ones are skipped, never guessed). */
function undoRecord(id, current, now = Date.now()) {
  const changes = diff(id, current).filter((c) => c.from !== null);
  return { preset: id, at: now, previous: Object.fromEntries(changes.map((c) => [c.id, c.from])) };
}
/** Clean an undo record read from disk: only known switch ids with true/false values survive. */
function cleanUndo(raw, knownIds) {
  const r = raw && typeof raw === 'object' ? raw : {}; const known = new Set(knownIds || []);
  const previous = Object.fromEntries(Object.entries(r.previous && typeof r.previous === 'object' ? r.previous : {}).filter(([k, v]) => known.has(k) && typeof v === 'boolean'));
  return isPreset(r.preset) && Object.keys(previous).length ? { preset: r.preset, at: Number.isFinite(r.at) ? r.at : 0, previous } : null;
}
module.exports = { LABELS, PRESETS, isPreset, diff, undoRecord, cleanUndo };
