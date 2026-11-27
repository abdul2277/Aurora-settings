'use strict';
// Aurora Shell can run on its own or inside another Electron app (Aurora Settings).
// Every IPC channel is prefixed so it can never collide with the host app's channels,
// and the shell only messages, and only unregisters hotkeys for, things it owns.
const { ipcMain, globalShortcut } = require('electron');

const PREFIX = 'aurora-shell:';
const handle = (channel, fn) => ipcMain.handle(PREFIX + channel, fn);
const on = (channel, fn) => ipcMain.on(PREFIX + channel, fn);

const windows = new Set();
const own = (w) => { windows.add(w); w.on('closed', () => windows.delete(w)); return w; };
const ownedWindows = () => [...windows].filter((w) => !w.isDestroyed());
const send = (channel, data) => { for (const w of ownedWindows()) w.webContents.send(channel, data); };

const keys = new Set();
function registerKey(acc, fn) {
  let ok = false;
  try { ok = globalShortcut.register(acc, fn); } catch (_) { ok = false; }
  if (ok) keys.add(acc);
  return ok;
}
function unregisterKeys() { for (const k of keys) { try { globalShortcut.unregister(k); } catch (_) { /* gone */ } } keys.clear(); }

module.exports = { PREFIX, handle, on, own, ownedWindows, send, registerKey, unregisterKeys };
