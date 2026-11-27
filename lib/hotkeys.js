// Keyboard shortcut helpers: read a typed shortcut, compare shortcuts, and list the ones Windows already uses.
// Pure functions only, so they can be tested anywhere. The Electron part lives in main.js (hotkeysInfo, hotkeyTest).

const MOD_ALIASES = {
  ctrl: 'Control', control: 'Control', cmdorctrl: 'Control', commandorcontrol: 'Control', cmd: 'Control', command: 'Control',
  alt: 'Alt', option: 'Alt', altgr: 'Alt',
  shift: 'Shift',
  win: 'Super', windows: 'Super', super: 'Super', meta: 'Super'
};
const MOD_ORDER = ['Control', 'Alt', 'Shift', 'Super'];
const MOD_LABEL = { Control: 'Ctrl', Alt: 'Alt', Shift: 'Shift', Super: 'Win' };
const KEY_ALIASES = {
  space: 'Space', spacebar: 'Space', tab: 'Tab', enter: 'Enter', return: 'Enter', esc: 'Escape', escape: 'Escape',
  up: 'Up', down: 'Down', left: 'Left', right: 'Right', arrowup: 'Up', arrowdown: 'Down', arrowleft: 'Left', arrowright: 'Right',
  home: 'Home', end: 'End', pageup: 'PageUp', pagedown: 'PageDown', pgup: 'PageUp', pgdn: 'PageDown',
  insert: 'Insert', ins: 'Insert', delete: 'Delete', del: 'Delete', backspace: 'Backspace',
  printscreen: 'PrintScreen', prtscn: 'PrintScreen', prtsc: 'PrintScreen',
  plus: 'Plus', minus: '-', period: '.', comma: ',', slash: '/', semicolon: ';', quote: "'", backquote: '`', backslash: '\\'
};
const SYMBOLS = new Set(['-', '=', ',', '.', '/', ';', "'", '[', ']', '\\', '`']);
const KEY_LABEL = { Up: '↑', Down: '↓', Left: '←', Right: '→', PrintScreen: 'PrtScn', Escape: 'Esc', Plus: '+' };

/** Turn "ctrl + alt + k" into { accel: 'Control+Alt+K', label: 'Ctrl + Alt + K' }. Throws with a plain message when it is not a usable shortcut. */
function normalize(input) {
  if (typeof input !== 'string') throw new Error('Type a shortcut like Ctrl+Alt+K');
  const raw = input.trim();
  if (!raw || raw.length > 60) throw new Error('Type a shortcut like Ctrl+Alt+K');
  // "+" can be both the separator and a key ("Ctrl++"), so read it as the Plus key when it ends the text.
  const parts = raw.replace(/\s+/g, '').replace(/\+\+$/, '+Plus').split('+').filter(Boolean);
  if (parts.length > 5) throw new Error('Too many keys. Use one key with up to four modifiers.');
  const mods = new Set(); let key = null;
  for (const p of parts) {
    const lower = p.toLowerCase();
    if (MOD_ALIASES[lower]) { mods.add(MOD_ALIASES[lower]); continue; }
    let k = null;
    if (/^[a-z0-9]$/i.test(p)) k = p.toUpperCase();
    else if (/^f([1-9]|1[0-9]|2[0-4])$/i.test(p)) k = 'F' + p.slice(1);
    else if (/^num([0-9])$/i.test(p)) k = 'num' + p.slice(3);
    else if (KEY_ALIASES[lower]) k = KEY_ALIASES[lower];
    else if (SYMBOLS.has(p)) k = p;
    if (!k) throw new Error(`"${p.slice(0, 20)}" is not a key Aurora knows`);
    if (key) throw new Error('A shortcut can only have one main key (plus Ctrl, Alt, Shift or Win)');
    key = k;
  }
  if (!key) throw new Error('Add a main key, for example Ctrl+Alt+K');
  const fnKey = /^F\d+$/.test(key) || key === 'PrintScreen';
  if (!mods.size && !fnKey) throw new Error('Add Ctrl, Alt, Shift or Win, or a global shortcut would block normal typing');
  if (mods.size === 1 && mods.has('Shift') && !fnKey) throw new Error('Shift alone would block normal typing. Add Ctrl, Alt or Win.');
  const ordered = MOD_ORDER.filter((m) => mods.has(m));
  return { accel: [...ordered, key].join('+'), label: [...ordered.map((m) => MOD_LABEL[m]), KEY_LABEL[key] || key].join(' + ') };
}

/** Same shortcut? Treats CommandOrControl as Control (this app runs on Windows and Linux). Returns false for anything unreadable. */
function same(a, b) {
  try { return normalize(a).accel === normalize(b).accel; } catch (_) { return false; }
}
const label = (accel) => { try { return normalize(accel).label; } catch (_) { return String(accel); } };

// Facts about Windows 11, written for this app. "owned" means Windows keeps the combo for itself, so other apps cannot use it.
const WINDOWS = [
  ['Win', 'Open Start', 'Basics', true], ['Win+D', 'Show or hide the desktop', 'Windows and desktop', true], ['Win+E', 'Open File Explorer', 'Basics', true],
  ['Win+R', 'Run a command', 'Basics', true], ['Win+I', 'Open Settings', 'Basics', true], ['Win+S', 'Search', 'Basics', true], ['Win+L', 'Lock the PC', 'Basics', true],
  ['Win+X', 'Quick link menu (right-click Start)', 'Basics', true], ['Win+A', 'Quick settings', 'Basics', true], ['Win+N', 'Notifications and calendar', 'Basics', true],
  ['Win+V', 'Clipboard history', 'Typing', true], ['Win+.', 'Emoji and symbols', 'Typing', true], ['Win+;', 'Emoji and symbols', 'Typing', true], ['Win+H', 'Voice typing', 'Typing', true],
  ['Win+Space', 'Switch input language', 'Typing', true], ['Alt+Shift', 'Switch input language (if turned on)', 'Typing', false],
  ['Win+Tab', 'Task view', 'Windows and desktop', true], ['Alt+Tab', 'Switch between open windows', 'Windows and desktop', true], ['Alt+F4', 'Close the window', 'Windows and desktop', true],
  ['Alt+Space', 'Window menu (restore, move, size, close)', 'Windows and desktop', false], ['Win+Up', 'Maximize the window', 'Windows and desktop', true], ['Win+Down', 'Restore or minimize the window', 'Windows and desktop', true],
  ['Win+Left', 'Snap the window left', 'Windows and desktop', true], ['Win+Right', 'Snap the window right', 'Windows and desktop', true], ['Win+Z', 'Snap layouts', 'Windows and desktop', true],
  ['Win+M', 'Minimize all windows', 'Windows and desktop', true], ['Win+Home', 'Minimize all but the active window', 'Windows and desktop', true],
  ['Win+Shift+Left', 'Move the window to the left monitor', 'Windows and desktop', true], ['Win+Shift+Right', 'Move the window to the right monitor', 'Windows and desktop', true],
  ['Win+Control+D', 'New virtual desktop', 'Windows and desktop', true], ['Win+Control+Left', 'Previous virtual desktop', 'Windows and desktop', true], ['Win+Control+Right', 'Next virtual desktop', 'Windows and desktop', true],
  ['Win+Control+F4', 'Close the current virtual desktop', 'Windows and desktop', true], ['Win+T', 'Cycle through taskbar apps', 'Windows and desktop', true], ['Win+B', 'Focus the system tray', 'Windows and desktop', true],
  ['Win+1', 'Open the first taskbar app (2 to 9 for the others)', 'Windows and desktop', true],
  ['PrintScreen', 'Snipping Tool (when turned on in Settings)', 'Screenshots', false], ['Win+Shift+S', 'Snip part of the screen', 'Screenshots', true], ['Win+PrintScreen', 'Save a screenshot to Pictures', 'Screenshots', true],
  ['Win+Alt+R', 'Record the game or app (Game Bar)', 'Screenshots', true], ['Win+G', 'Game Bar', 'Screenshots', true], ['Win+Alt+PrintScreen', 'Screenshot of the game (Game Bar)', 'Screenshots', true],
  ['Win+P', 'Project to another screen', 'Display', true], ['Win+K', 'Cast to a wireless display', 'Display', true], ['Win+Control+Shift+B', 'Restart the graphics driver', 'Display', true],
  ['Win+Plus', 'Magnifier: zoom in', 'Accessibility', true], ['Win+-', 'Magnifier: zoom out', 'Accessibility', true], ['Win+Escape', 'Close Magnifier', 'Accessibility', true],
  ['Win+Control+Enter', 'Narrator on or off', 'Accessibility', true], ['Win+Control+O', 'On-screen keyboard', 'Accessibility', true], ['Win+U', 'Accessibility settings', 'Accessibility', true],
  ['Control+Shift+Escape', 'Task Manager', 'Security', true], ['Control+Alt+Delete', 'Security screen (lock, switch user, Task Manager)', 'Security', true]
].map(([keys, what, group, owned]) => ({ keys, label: keys === 'Win' || keys === 'Alt+Shift' ? keys.replace('+', ' + ') : label(keys), what, group, owned }));

/**
 * Find clashes in a list of shortcuts: two Aurora hotkeys on the same combo, or an Aurora hotkey that Windows also uses.
 * list: [{ accel, what }]. Returns [{ accel, label, kind: 'aurora' | 'windows', with: string }].
 */
function conflicts(list, windows = WINDOWS) {
  const out = []; const seen = new Map();
  for (const h of list || []) {
    let n; try { n = normalize(h.accel).accel; } catch (_) { continue; }
    if (seen.has(n)) out.push({ accel: n, label: label(n), kind: 'aurora', with: seen.get(n) });
    else seen.set(n, h.what || n);
    const w = windows.find((x) => same(x.keys, n));
    if (w) out.push({ accel: n, label: label(n), kind: 'windows', with: w.what });
  }
  return out;
}

module.exports = { normalize, same, label, conflicts, WINDOWS };
