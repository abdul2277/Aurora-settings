const test = require('node:test'); const assert = require('node:assert/strict');
const B = require('../lib/boottime'); const P = require('../lib/privacyuse');

test('boot history: converts to seconds, sorts newest first, finds best, worst and average', () => {
  const r = B.summarize(JSON.stringify({ events: [
    { t: '2026-11-20T08:00:00Z', boot: '40000', main: '30000', post: '10000' }, { t: '2026-11-27T08:00:00Z', boot: '20000', main: '15000', post: '5000' },
    { t: '2026-11-25T08:00:00Z', boot: '30000' }, { t: 'bad', boot: '1000' }, { t: '2026-11-26T08:00:00Z', boot: 'nope' }, { t: '2026-11-24T08:00:00Z', boot: '99999999999' }, null ] }));
  assert.deepEqual(r.boots.map((b) => b.total), [20, 30, 40]); assert.equal(r.boots[0].main, 15); assert.equal(r.boots[1].main, null);
  assert.equal(r.best, 20); assert.equal(r.worst, 40); assert.equal(r.avg, 30); assert.equal(r.trend, null, 'too few boots for a trend');
});
test('boot history: trend needs enough boots and a clear change', () => {
  const mk = (totals) => ({ events: totals.map((s, i) => ({ t: new Date(Date.UTC(2026, 10, 1 + i)).toISOString(), boot: String(s * 1000) })) });
  assert.equal(B.summarize(mk([10, 10, 10, 30, 30, 30])).trend, 'slower'); assert.equal(B.summarize(mk([30, 30, 30, 10, 10, 10])).trend, 'faster');
  assert.equal(B.summarize(mk([20, 21, 20, 21, 20, 21])).trend, 'steady');
});
test('boot history: empty or broken output', () => {
  assert.deepEqual(B.summarize(''), { boots: [], avg: null, best: null, worst: null, trend: null, denied: false });
  assert.equal(B.summarize('{"events":[],"denied":true}').denied, true, 'tells the page when Windows refuses to share the log');
  assert.throws(() => B.summarize('{x'), /Could not read/); assert.match(B.script(9999), /MaxEvents|\$n=60/); assert.doesNotMatch(B.script(5), /Remove-|Set-|Clear-/);
});

test('privacy use: friendly names for store apps and classic apps', () => {
  assert.deepEqual(P.friendly('Microsoft.WindowsCamera_8wekyb3d8bbwe'), { name: 'Microsoft.WindowsCamera', path: '' });
  assert.deepEqual(P.friendly('C:#Program Files#Zoom#bin#Zoom.exe'), { name: 'Zoom.exe', path: 'C:\\Program Files\\Zoom\\bin\\Zoom.exe' });
  assert.equal(P.friendly(null).name, '');
});
test('privacy use: sorts in-use-now first, then newest; counts per device; ignores unknown devices and never-used apps', () => {
  const r = P.summarize(JSON.stringify({ apps: [
    { cap: 'webcam', app: 'A_8wekyb3d8bbwe', value: 'Allow', start: '2026-11-27T10:00:00Z', stop: '2026-11-27T10:05:00Z' },
    { cap: 'microphone', app: 'C:#x#Discord.exe', value: 'Allow', start: '2026-11-27T11:00:00Z', stop: '' },
    { cap: 'microphone', app: 'C:#x#Old.exe', value: 'Deny', start: '2026-11-01T11:00:00Z', stop: '2026-11-01T11:01:00Z' },
    { cap: 'location', app: 'Never_8wekyb3d8bbwe', value: 'Allow', start: '', stop: '' }, { cap: 'bluetooth', app: 'X', start: '2026-11-27T10:00:00Z' }, null ] }));
  assert.deepEqual(r.rows.map((x) => x.name), ['Discord.exe', 'A_8wekyb3d8bbwe'.replace(/_.*/, ''), 'Old.exe']);
  assert.deepEqual(r.usingNow.map((x) => x.name), ['Discord.exe']); assert.equal(r.rows[2].allowed, false);
  assert.deepEqual(r.count, { webcam: 1, microphone: 2, location: 0 });
});
test('privacy use: broken output and read-only script', () => {
  assert.deepEqual(P.summarize('').rows, []); assert.throws(() => P.summarize('{x'), /Could not read/);
  assert.doesNotMatch(P.script, /Set-ItemProperty|Remove-Item|New-Item/); assert.match(P.script, /CapabilityAccessManager/);
});
