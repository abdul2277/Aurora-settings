'use strict';
// Open-window listing without native modules: a FIXED PowerShell script (no user input in it)
// returns JSON; this file parses it defensively. Focus uses an integer pid only.
const LIST_SCRIPT =
  "Get-Process | Where-Object { $_.MainWindowTitle } | " +
  "Select-Object @{n='id';e={$_.Id}}, @{n='app';e={$_.ProcessName}}, @{n='title';e={$_.MainWindowTitle}} | " +
  "ConvertTo-Json -Compress";

function parseWindows(text) {
  let data;
  try { data = JSON.parse(String(text || '').trim() || '[]'); } catch (_) { return []; }
  if (data && !Array.isArray(data)) data = [data];            // PowerShell emits a bare object for one item
  if (!Array.isArray(data)) return [];
  return data
    .filter((w) => w && Number.isInteger(w.id) && w.id > 0 && typeof w.app === 'string' && typeof w.title === 'string')
    .map((w) => ({ id: w.id, app: w.app.slice(0, 60), title: w.title.slice(0, 120) }))
    .filter((w) => !/^(aurora ?shell|electron)$/i.test(w.app));
}
const focusScript = (pid) => {
  if (!Number.isInteger(pid) || pid <= 0) throw new Error('Invalid window id');
  return `(New-Object -ComObject WScript.Shell).AppActivate(${pid}) | Out-Null`;
};
module.exports = { LIST_SCRIPT, parseWindows, focusScript };
