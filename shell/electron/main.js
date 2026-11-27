'use strict';
// Standalone entry: `npm start` or the built .exe runs Aurora Shell as its own app.
// Aurora Settings embeds the same code through electron/shell-app.js instead.
const { app, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const shellApp = require('./shell-app');

// Restart on a main-process crash, at most 3 times in a row (counted through a command-line flag).
const restarts = Number((process.argv.find((a) => a.startsWith('--aurora-restarts=')) || '=0').split('=')[1]) || 0;
process.on('uncaughtException', (err) => {
  try { fs.appendFileSync(path.join(app.getPath('userData'), 'aurora-error.log'), `[${new Date().toISOString()}] ${(err && err.stack) || err}\n`); } catch (_) { /* no log */ }
  let restart = true;
  try { restart = require('../src/settings').load(path.join(app.getPath('userData'), 'settings.json')).startup.restartOnCrash; } catch (_) { /* default on */ }
  if (restart && restarts < 3 && !process.env.AURORA_SMOKE) {
    app.relaunch({ args: process.argv.slice(1).filter((a) => !a.startsWith('--aurora-restarts=')).concat(`--aurora-restarts=${restarts + 1}`) });
  } else {
    try { dialog.showErrorBox('Aurora Shell stopped', String((err && err.message) || err)); } catch (_) { /* no UI */ }
  }
  app.exit(1);
});

if (!process.env.AURORA_SMOKE && !app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => shellApp.openStartMenu());
  app.on('window-all-closed', (e) => e.preventDefault());   // the shell lives in the tray
  shellApp.start({ embedded: false });
}
