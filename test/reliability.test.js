const test = require('node:test'); const assert = require('node:assert/strict');
const R = require('../lib/reliability');

const now = new Date(2026, 10, 27, 18, 0, 0); // local time, 27 Nov 2026
const at = (daysAgo, h = 12, m = 0) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, h, m).toISOString();
const ev = (daysAgo, id, p, x, h, m) => ({ t: at(daysAgo, h, m), id, p, x });

test('classifies the events it counts and ignores the rest', () => {
  assert.equal(R.kindOf({ id: 1001, p: 'Microsoft-Windows-WER-SystemErrorReporting' }), 'bsod');
  assert.equal(R.kindOf({ id: 1001, p: 'Windows Error Reporting' }), null, 'same id from another source is not a blue screen');
  assert.equal(R.kindOf({ id: 41, p: 'Microsoft-Windows-Kernel-Power' }), 'shutdown');
  assert.equal(R.kindOf({ id: 6008, p: 'EventLog' }), 'shutdown');
  assert.equal(R.kindOf({ id: 1000, p: 'Application Error' }), 'crash');
  assert.equal(R.kindOf({ id: 1002, p: 'Application Hang' }), 'hang');
  assert.equal(R.kindOf({ id: 19, p: 'Microsoft-Windows-WindowsUpdateClient' }), 'update');
  assert.equal(R.kindOf({ id: 20, p: 'Microsoft-Windows-WindowsUpdateClient' }), 'updateFail');
  assert.equal(R.kindOf({ id: 19, p: 'Microsoft-Windows-WindowsUpdateClient', x: 'Security Intelligence Update for Microsoft Defender Antivirus - KB2267602 (Version 1.451.2.0)' }), null, 'Defender definition updates are not counted');
  assert.equal(R.kindOf({ id: 20, p: 'Microsoft-Windows-WindowsUpdateClient', x: 'Update for Microsoft Defender Antivirus antimalware platform' }), null);
  assert.equal(R.kindOf({ id: 7036, p: 'Service Control Manager' }), null); assert.equal(R.kindOf(null), null);
});

test('builds a day-by-day report with totals, top apps and recent problems', () => {
  const raw = JSON.stringify({ days: 7, boot: new Date(now.getTime() - 26 * 36e5).toISOString(), events: [
    ev(0, 1000, 'Application Error', 'chrome.exe'), ev(0, 1000, 'Application Error', 'chrome.exe'), ev(1, 1002, 'Application Hang', 'C:\\Apps\\Discord.exe'),
    ev(2, 41, 'Microsoft-Windows-Kernel-Power', '', 9, 0), ev(2, 6008, 'EventLog', '', 9, 4), // one power cut, two events
    ev(5, 41, 'Microsoft-Windows-Kernel-Power', '', 9, 0), ev(3, 1001, 'Microsoft-Windows-WER-SystemErrorReporting', '0x0000001a'),
    ev(4, 19, 'Microsoft-Windows-WindowsUpdateClient', '2026-11 Cumulative Update'), ev(6, 20, 'Microsoft-Windows-WindowsUpdateClient', 'Driver update'),
    ev(20, 1000, 'Application Error', 'old.exe'), { t: 'not a date', id: 1000, p: 'Application Error' }, { t: new Date(now.getTime() + 864e5).toISOString(), id: 1000, p: 'Application Error', x: 'future.exe' }
  ] });
  const r = R.summarize(raw, now);
  assert.equal(r.days, 7); assert.equal(r.rows.length, 7); assert.equal(r.rows[6].date, '2026-11-27'); assert.equal(r.rows[0].date, '2026-11-21');
  assert.deepEqual(r.totals, { bsod: 1, shutdown: 2, crash: 2, hang: 1, updateFail: 1, update: 1 });
  assert.equal(r.rows[6].crash, 2); assert.equal(r.rows[4].shutdown, 1, 'the two power-cut events count once');
  assert.deepEqual(r.topApps, [{ app: 'chrome.exe', crashes: 2, hangs: 0 }, { app: 'Discord.exe', crashes: 0, hangs: 1 }]);
  assert.equal(r.uptimeHours, 26); assert.ok(r.boot);
  assert.equal(r.recent[0].kind, 'crash', 'newest first'); assert.ok(!r.recent.some((x) => x.kind === 'update'), 'installed updates are not problems');
  assert.equal(r.score, Math.max(1, Math.round((10 - (2 + 3 + 0.6 + 0.2 + 0.5)) * 10) / 10));
  assert.equal(R.score({ bsod: 0, shutdown: 0, crash: 500, hang: 0, updateFail: 0, update: 0 }, { bsod: 0, shutdown: 0, crash: 0, hang: 0, updateFail: 0, update: 0 }), 7, 'one app crash-looping costs at most 3 points');
});

test('handles a quiet PC, empty output and broken output', () => {
  const r = R.summarize({ days: 30, events: [] }, now);
  assert.equal(r.rows.length, 30); assert.equal(r.score, 10); assert.equal(r.uptimeHours, null); assert.deepEqual(r.topApps, []);
  assert.equal(R.summarize('', now).days, 30);
  assert.equal(R.summarize({ days: 999 }, now).days, 90, 'days are capped');
  assert.throws(() => R.summarize('{bad', now), /Could not read/);
});

test('score: recent problems weigh more and it never drops below 1', () => {
  const z = { bsod: 0, shutdown: 0, crash: 0, hang: 0, updateFail: 0, update: 0 };
  assert.equal(R.score(z, z), 10);
  assert.ok(R.score({ ...z, bsod: 1 }, z) < R.score(z, { ...z, bsod: 1 }));
  assert.equal(R.score({ ...z, bsod: 20, shutdown: 20 }, z), 1);
  assert.equal(R.score({ ...z, bsod: 20 }, z), 2, 'each kind is capped');
  assert.equal(R.score({ ...z, update: 50 }, z), 10, 'installed updates do not lower the score');
});

test('the script clamps the number of days and only reads logs', () => {
  assert.match(R.script(500), /AddDays\(-90\)/); assert.match(R.script('x'), /AddDays\(-30\)/); assert.match(R.script(7), /AddDays\(-7\)/);
  assert.doesNotMatch(R.script(7), /Clear-EventLog|Remove-|Set-|wevtutil/i);
});
