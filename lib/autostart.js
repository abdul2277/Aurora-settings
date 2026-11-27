// Start-at-sign-in modes and the launcher hotkey. Pure helpers so they can be tested without Electron.
const HK = require('./hotkeys');

const MODES = {
  off: { name: 'Do not start', note: 'Aurora opens only when you open it.' },
  tray: { name: 'Quietly in the tray', note: 'Starts hidden with a tray icon. Rules, hotkeys and the settings guard keep working.' },
  launcher: { name: 'Launcher only', note: 'Starts with no window at all. Press the launcher hotkey and the quick bar is ready, like Raycast or Spotlight.' }
};

/** Settings -> the mode name. Launcher-only needs "start with Windows" to be on. */
const modeOf = (s) => (!s || !s.autostart ? 'off' : s.launcherOnly ? 'launcher' : 'tray');

/** Mode -> the two stored switches. */
function settingsFor(mode) {
  if (!Object.prototype.hasOwnProperty.call(MODES, mode)) throw new Error('Unknown start mode');
  return { autostart: mode !== 'off', launcherOnly: mode === 'launcher', ...(mode === 'launcher' ? { background: true } : {}) };
}

/** The arguments Windows starts Aurora with at sign-in. */
function loginArgs(autostart, launcherOnly) {
  return { openAtLogin: !!autostart, args: launcherOnly ? ['--launcher-only'] : ['--hidden'] };
}

/**
 * A launcher hotkey typed by the user -> the text Electron needs, or a plain error.
 * The launcher only keeps letters, digits and "+", so symbol keys are refused here.
 * Alt+Space is allowed but flagged, since Windows uses it for the window menu.
 */
function checkLauncherHotkey(input) {
  const n = HK.normalize(input);
  if (!/^[A-Za-z0-9+]{3,40}$/.test(n.accel)) throw new Error('Use letters, numbers, Space or arrow keys with Ctrl, Alt, Shift or Win.');
  const win = HK.WINDOWS.find((w) => HK.same(w.keys, n.accel));
  if (win && win.owned) throw new Error(`${n.label} is reserved by Windows (${win.what}). Pick another combination.`);
  return { accel: n.accel, label: n.label, warning: win ? `Windows also uses ${n.label} for: ${win.what}.` : null };
}

// What the quick bar can do today, shown on the page so people know what to type. Each line is checked against the launcher in tests.
const FEATURES = [
  ['Open apps and files', 'Type a few letters of an app name. Recently used ones come first.'],
  ['Calculator and converter', 'Try 2*(3+4)^2, 5 km to miles or 100 usd to eur.'],
  ['Clipboard history', 'Search what you copied before, and pin things.'],
  ['Snippets', 'Short text that expands anywhere you type.'],
  ['Notes and to-dos', 'Quick notes and a to-do list from the bar.'],
  ['Timers', 'Type timer 10 tea to start a countdown.'],
  ['Emoji', 'Find and paste an emoji.'],
  ['System commands', 'Lock, sleep, dark mode, volume, keep awake.'],
  ['Windows and processes', 'Switch to an open window or end a stuck app.'],
  ['Quick links and web search', 'Open favourite sites or search the web from the bar.'],
  ['Local AI', 'Ask a question when Ollama is running (private, no cloud).'],
  ['Your own scripts', 'Put a script in the launcher scripts folder and it shows up as a command.']
];

module.exports = { MODES, modeOf, settingsFor, loginArgs, checkLauncherHotkey, FEATURES };
