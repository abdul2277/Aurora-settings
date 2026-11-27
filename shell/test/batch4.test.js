'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const settings = require('../src/settings');
const X = require('../src/extras');

test('backup: round-trips settings; rejects other files; restored data is sanitised', () => {
  const s = settings.sanitize({ theme: 'forest', notes: 'hi', pins: ['notepad'] });
  const back = X.importBackup(X.exportBackup(s, new Date(0)));
  assert.deepStrictEqual(settings.sanitize(back), s);
  assert.throws(() => X.importBackup('{'), /valid JSON/);
  assert.throws(() => X.importBackup(JSON.stringify({ format: 'aurora-theme', version: 1 })), /Not an Aurora backup/);
  assert.throws(() => X.importBackup('x'.repeat(600 * 1024)), /too large/);
  const evil = X.importBackup(JSON.stringify({ format: 'aurora-backup', version: 1, settings: { pins: ['../x'], fileFavorites: ['\\\\evil\\share'], hotCorners: { tl: 'rm' } } }));
  const clean = settings.sanitize(evil);
  assert.deepStrictEqual(clean.pins, []); assert.deepStrictEqual(clean.fileFavorites, []); assert.strictEqual(clean.hotCorners.tl, 'none');
});

test('hot corners: detection, dwell, re-arm, sanitising', () => {
  const b = { x: 0, y: 0, width: 1920, height: 1080 };
  assert.strictEqual(X.cornerAt({ x: 0, y: 0 }, b), 'tl'); assert.strictEqual(X.cornerAt({ x: 1919, y: 1079 }, b), 'br');
  assert.strictEqual(X.cornerAt({ x: 1919, y: 0 }, b), 'tr'); assert.strictEqual(X.cornerAt({ x: 0, y: 1079 }, b), 'bl');
  assert.strictEqual(X.cornerAt({ x: 500, y: 0 }, b), null);
  assert.strictEqual(X.cornerAt({ x: 1920, y: 0 }, { x: 1920, y: 0, width: 1280, height: 1024 }), 'tl');
  let st = null; let r;
  r = X.cornerStep(st, 'tl', 0); st = r.next; assert.strictEqual(r.fire, null);
  r = X.cornerStep(st, 'tl', 100); st = r.next; assert.strictEqual(r.fire, null);
  r = X.cornerStep(st, 'tl', 300); st = r.next; assert.strictEqual(r.fire, 'tl');
  r = X.cornerStep(st, 'tl', 2000); st = r.next; assert.strictEqual(r.fire, null, 'fires once per visit');
  r = X.cornerStep(st, null, 2100); st = r.next;
  r = X.cornerStep(st, 'tl', 2200); st = r.next; r = X.cornerStep(st, 'tl', 2500); assert.strictEqual(r.fire, 'tl', 're-arms after leaving');
  assert.deepStrictEqual(X.sanitizeCorners({ tl: 'launcher', tr: 'format c:', x: 'start' }), { tl: 'launcher', tr: 'none', bl: 'none', br: 'none' });
});

test('grid snap: cells tile exactly; bad cells rejected', () => {
  const a = { x: 100, y: 0, width: 1921, height: 1041 };
  const cells = []; for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) cells.push(X.gridRect(a, 3, 2, c, r));
  assert.strictEqual(cells.reduce((s, c) => s + c.width * c.height, 0), a.width * a.height);
  assert.strictEqual(cells[2].x + cells[2].width, a.x + a.width); assert.strictEqual(cells[5].y + cells[5].height, a.y + a.height);
  assert.deepStrictEqual(X.gridRect(a, 3, 2, 1, 0, 2, 2), { x: 100 + 640, y: 0, width: 1921 - 640, height: 1041 });
  for (const bad of [[0, 2, 0, 0], [3, 2, 3, 0], [3, 2, 0, 2], [3, 2, 2, 0, 2, 1], [7, 1, 0, 0], [3, 2, 0.5, 0], [3, 2, '0', 0]]) assert.strictEqual(X.gridRect(a, ...bad), null, bad.join());
});

test('layouts: restore plan matches by app and title, each window once; sanitising', () => {
  const saved = [{ app: 'Code', title: 'a', x: 0, y: 0, width: 800, height: 600 }, { app: 'Code', title: 'b', x: 800, y: 0, width: 800, height: 600 }, { app: 'gone', title: '', x: 0, y: 0, width: 1, height: 1 }];
  const cur = [{ hwnd: 11, app: 'Code', title: 'b' }, { hwnd: 12, app: 'Code', title: 'zzz' }, { hwnd: 13, app: 'chrome', title: 'a' }];
  assert.deepStrictEqual(X.planRestore(saved, cur), [{ hwnd: 12, x: 0, y: 0, width: 800, height: 600 }, { hwnd: 11, x: 800, y: 0, width: 800, height: 600 }]);
  assert.deepStrictEqual(X.planRestore(saved, []), []);
  const l = X.sanitizeLayouts({ Work: saved, 'bad/name': saved, Empty: [], Junk: [{ app: 'x', x: 'a', y: 0, width: 1, height: 1 }] });
  assert.deepStrictEqual(Object.keys(l), ['Work']); assert.strictEqual(l.Work.length, 3);
  assert.deepStrictEqual(X.sanitizeLayouts([1]), {});
});

test('system-native: window rects parsing and move script take only integers', () => {
  const s = require('../src/system-native');
  const out = JSON.stringify([{ hwnd: 1234, app: 'notepad', title: 't', x: -8, y: 0, width: 800, height: 600 }, { hwnd: 'x', app: 'a', x: 0, y: 0, width: 1, height: 1 }, { hwnd: 9, app: 'electron', title: '', x: 0, y: 0, width: 1, height: 1 }, { hwnd: 5, app: 'a', x: 0, y: 0, width: 0, height: 1 }]);
  assert.deepStrictEqual(s.parseRects(out), [{ hwnd: 1234, app: 'notepad', title: 't', x: -8, y: 0, width: 800, height: 600 }]);
  assert.deepStrictEqual(s.parseRects('{"hwnd":7,"app":"x","title":"","x":0,"y":0,"width":5,"height":5}').length, 1);
  assert.deepStrictEqual(s.parseRects('nope'), []);
  assert.match(s.moveScript([{ hwnd: 1234, x: -8, y: 0, width: 800, height: 600 }]), /SetWindowPos\(\[IntPtr\]1234,\[IntPtr\]::Zero,-8,0,800,600,0x0044\)/);
  for (const bad of [[], [{ hwnd: '1;calc', x: 0, y: 0, width: 1, height: 1 }], [{ hwnd: 1, x: 0.5, y: 0, width: 1, height: 1 }], [{ hwnd: -1, x: 0, y: 0, width: 1, height: 1 }], Array(31).fill({ hwnd: 1, x: 0, y: 0, width: 1, height: 1 })]) assert.throws(() => s.moveScript(bad));
  assert.match(s.desktopScript('showdesk'), /keybd_event\(91,0,0.*keybd_event\(68,0,0/);
  assert.ok(!/\n/.test(s.rectsScript()));
});

test('widgets: calendar grid, cpu percent, uptime text', () => {
  const nov = X.calendarMonth(2026, 10);                     // Nov 2026 starts on a Sunday
  assert.deepStrictEqual(nov[0], [0, 0, 0, 0, 0, 0, 1]); assert.strictEqual(nov.flat().filter(Boolean).length, 30);
  assert.ok(nov.every((w) => w.length === 7));
  assert.deepStrictEqual(X.calendarMonth(2026, 10, false)[0], [1, 2, 3, 4, 5, 6, 7]);
  assert.strictEqual(X.calendarMonth(2024, 1).flat().filter(Boolean).length, 29);   // leap year
  const t = (idle, busy) => ({ times: { user: busy, nice: 0, sys: 0, idle, irq: 0 } });
  assert.strictEqual(X.cpuPercent([t(100, 100)], [t(150, 250)]), 75);
  assert.strictEqual(X.cpuPercent([], [t(1, 1)]), null); assert.strictEqual(X.cpuPercent([t(1, 1)], [t(1, 1)]), null);
  assert.strictEqual(X.formatUptime(90061), '1d 1h'); assert.strictEqual(X.formatUptime(3720), '1h 2m'); assert.strictEqual(X.formatUptime(59), '0m');
});

test('focus, tour, launcher history, notes search', () => {
  assert.ok(X.isFocus(2000, 1000)); assert.ok(!X.isFocus(500, 1000)); assert.ok(!X.isFocus(0, 1000));
  assert.strictEqual(X.focusEnd(30, 0), 1800000); assert.strictEqual(X.focusEnd(0, 0), 0); assert.strictEqual(X.focusEnd(9999, 0), 0);
  assert.strictEqual(X.tourStep(0, 'next'), 1); assert.strictEqual(X.tourStep(0, 'back'), 0);
  assert.strictEqual(X.tourStep(X.TOUR.length - 1, 'next'), X.TOUR.length); assert.strictEqual(X.tourStep(2, 'skip'), X.TOUR.length);
  let h = []; h = X.pushHistory(h, { type: 'launch', id: 'notepad', title: 'Notepad' }); h = X.pushHistory(h, { type: 'command', id: 'system:dark', title: 'Dark' });
  h = X.pushHistory(h, { type: 'launch', id: 'notepad', title: 'Notepad' });
  assert.deepStrictEqual(h.map((x) => x.id), ['notepad', 'system:dark']);
  assert.deepStrictEqual(X.pushHistory(h, { type: 'copy', id: 'x', title: 'x' }), h);
  assert.deepStrictEqual(X.pushHistory([], { type: 'launch', id: '../evil', title: 'x' }), []);
  assert.deepStrictEqual(X.sanitizeHistory([{ type: 'launch', id: 'a', title: 'A' }, { type: 'exec', id: 'b', title: 'B' }, 5]), [{ type: 'launch', id: 'a', title: 'A' }]);
  assert.deepStrictEqual(X.searchNotes('buy milk\nCall Sam\n\nmilk tea', 'milk'), ['buy milk', 'milk tea']);
  assert.deepStrictEqual(X.searchNotes('x', 'x'), []);
});

test('palette: history shows first on empty query; notes are searchable', () => {
  const p = require('../src/palette');
  const src = { apps: [{ id: 'notepad', name: 'Notepad' }], commands: [], history: [{ type: 'command', id: 'system:dark', title: 'Windows dark mode' }], notes: 'wifi password is on the router', searchNotes: X.searchNotes };
  assert.deepStrictEqual(p.buildResults('', src)[0].run, { type: 'command', id: 'system:dark' });
  assert.ok(p.buildResults('router', src).some((r) => r.kind === 'note' && r.run.text.includes('router')));
});

test('embedding: every IPC channel is prefixed and the preload uses the same prefix', () => {
  const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'electron', f), 'utf8');
  const ipcSrc = read('ipc.js'); const pre = read('preload.cjs');
  const prefix = /const PREFIX = '([^']+)'/.exec(ipcSrc)[1];
  assert.strictEqual(/const PREFIX = '([^']+)'/.exec(pre)[1], prefix);
  for (const f of ['shell-app.js', 'features.js']) {
    const src = read(f);
    assert.ok(!/ipcMain\.handle\(/.test(src), f + ' must register through ipc.handle');
    assert.ok(!/globalShortcut\.(unregisterAll|register)\(/.test(src), f + ' must use ipc.registerKey / unregisterKeys');
    assert.ok(!/new BrowserWindow\((?![^;]*ipc\.own)/.test(src.replace(/ipc\.own\(new BrowserWindow\(/g, '')), f + ' windows must be owned');
  }
  assert.ok(!/ipcRenderer\.invoke\('(?!\$)/.test(pre.replace("ipcRenderer.invoke(PREFIX + ch", '')), 'preload must go through invoke()');
  // Main-process channels and preload channels match one to one.
  const mainCh = new Set([...read('shell-app.js').matchAll(/ipc\.handle\('([^']+)'/g), ...read('features.js').matchAll(/ipc\.handle\('([^']+)'/g)].map((m) => m[1]));
  const preCh = new Set([...pre.matchAll(/invoke\('([^']+)'/g)].map((m) => m[1]));
  for (const c of preCh) assert.ok(mainCh.has(c), 'preload calls a channel with no handler: ' + c);
  assert.ok(preCh.size > 40, 'found the preload channels');
});

test('settings: batch 4 fields sanitised; renderer scripts load', () => {
  const s = settings.sanitize({ gameMode: 1, onboarded: true, focusUntil: -5, layouts: { A: [{ app: 'x', x: 0, y: 0, width: 5, height: 5 }] } });
  assert.strictEqual(s.gameMode, false); assert.strictEqual(s.onboarded, true); assert.strictEqual(s.focusUntil, 0);
  assert.strictEqual(s.layouts.A.length, 1); assert.deepStrictEqual(s.paletteHistory, []);
  const vm = require('vm'); const sandbox = { self: {} }; vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'extras.js'), 'utf8'), sandbox);
  assert.strictEqual(sandbox.self.AuroraExtras.TOUR.length, 5);
});
