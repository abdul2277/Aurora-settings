'use strict';
// Standalone entry: `npm start` runs Aurora Shell as its own app.
// Aurora Settings embeds the same code through electron/shell-app.js instead.
const { app } = require('electron');
const shellApp = require('./shell-app');

if (!process.env.AURORA_SMOKE && !app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => shellApp.openStartMenu());
  app.on('window-all-closed', (e) => e.preventDefault());   // the shell lives in the tray
  shellApp.start({ embedded: false });
}
