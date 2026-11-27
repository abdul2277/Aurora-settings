'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const settings = require('../src/settings');
const B7 = require('../src/batch7');
const sys = require('../src/system-native');
const { isZone } = require('../src/snap');

test('clipboard: pins toggle and cap; image clips validated, deduped, capped', () => {
  let pins = []; pins = B7.togglePin(pins, 'a'); pins = B7.togglePin(pins, 'b'); assert.deepStrictEqual(pins, ['b', 'a']);
  assert.deepStrictEqual(B7.togglePin(pins, 'a'), ['b']);
  assert.strictEqual(B7.sanitizePins(Array.from({ length: 30 }, (_, i) => 't' + i)).length, B7.MAX_PINS);
  assert.deepStrictEqual(B7.sanitizePins(['x', 'x', '', 5, 'y'.repeat(3000)]), ['x']);
  const img = (sig) => ({ sig, data: 'data:image/png;base64,AAAA', thumb: 'x' });
  let l = []; for (const s of ['a', 'b', 'a']) l = B7.pushImage(l, img(s));
  assert.deepStrictEqual(l.map((x) => x.sig), ['a', 'b']);
  assert.deepStrictEqual(B7.pushImage([], { sig: 'x', data: 'javascript:alert(1)' }), []);
  for (let i = 0; i < 15; i++) l = B7.pushImage(l, img('s' + i));
  assert.strictEqual(l.length, B7.MAX_IMAGES);
});

test('window rules: sanitising and new-window matching', () => {
  const rules = B7.sanitizeRules([{ app: 'Notepad.exe', zone: 'right', onTop: true }, { app: 'notepad', zone: 'left' }, { app: 'calc', zone: 'nope' }, { app: 'x;y', onTop: true }, { app: 'spotify', zone: 'left-third' }], isZone);
  assert.deepStrictEqual(rules, [{ app: 'notepad', onTop: true, zone: 'right' }, { app: 'spotify', onTop: false, zone: 'left-third' }]);
  const wins = [{ hwnd: 1, app: 'Notepad' }, { hwnd: 2, app: 'chrome' }, { hwnd: 3, app: 'Spotify' }];
  assert.deepStrictEqual(B7.ruleActions(wins, new Set([1]), rules).map((a) => a.hwnd), [3]);
  assert.deepStrictEqual(B7.ruleActions(wins, new Set(), []), []);
  assert.deepStrictEqual(settings.sanitize({ windowRules: rules }).windowRules, rules);
});

test('recently closed: diff, cap, reopen guess', () => {
  const prev = [{ id: 1, app: 'notepad', title: 'a.txt' }, { id: 2, app: 'chrome', title: 'News' }, { id: 3, app: 'Code', title: 'x' }];
  const next = [{ id: 2, app: 'chrome', title: 'Other tab' }, { id: 3, app: 'Code', title: 'x' }];
  assert.deepStrictEqual(B7.closedSince(prev, next, 5), [{ app: 'notepad', title: 'a.txt', at: 5 }], 'a title change is not a close');
  assert.strictEqual(B7.pushClosed(Array(20).fill({}), [{ app: 'x' }]).length, 20);
  const apps = [{ id: 'n', name: 'Notepad' }, { id: 'v', name: 'Visual Studio Code' }, { id: 's', name: 'Spotify' }];
  assert.strictEqual(B7.reopenTarget({ app: 'notepad' }, apps).id, 'n');
  assert.strictEqual(B7.reopenTarget({ app: 'Spotify' }, apps).id, 's');
  assert.strictEqual(B7.reopenTarget({ app: 'qq' }, apps), null);
});

test('bookmarks: https only, names unique, lines parsed', () => {
  const b = B7.parseBookmarkLines('GitHub = github.com\nBank = http://bank.test\nEvil = javascript:alert(1)\ngithub = https://x.com\nFile = file:///C:/x\nDocs = https://docs.example.org/a?b=1');
  assert.deepStrictEqual(b, [{ name: 'GitHub', url: 'https://github.com' }, { name: 'Docs', url: 'https://docs.example.org/a?b=1' }]);
  assert.deepStrictEqual(settings.sanitize({ bookmarks: b }).bookmarks, b);
  const p = require('../src/palette');
  const r = p.buildResults('git', { apps: [], bookmarks: b });
  assert.ok(r.some((x) => x.kind === 'bookmark' && x.run.name === 'GitHub'));
  const clip = p.buildResults('clip', { pins: ['pinned one'], clips: ['pinned one', 'recent'] });
  assert.deepStrictEqual(clip.map((x) => x.kind), ['pinned', 'clip']);
});

test('themes: gallery valid; packs import single files and packs; bad input rejected', () => {
  assert.ok(B7.GALLERY.length >= 8 && B7.GALLERY.every((t) => B7.validColors(t.colors)));
  const pack = B7.exportThemePack(B7.GALLERY.slice(0, 2));
  assert.deepStrictEqual(B7.parseThemePack(pack).map((t) => t.name), ['Ocean', 'Desert']);
  const single = require('../src/theme').exportTheme('forest', {});
  assert.strictEqual(B7.parseThemePack(single)[0].name, 'forest');
  assert.throws(() => B7.parseThemePack('{'), /valid JSON/);
  assert.throws(() => B7.parseThemePack('{"format":"x"}'), /Not an Aurora/);
  assert.throws(() => B7.parseThemePack(JSON.stringify({ format: 'aurora-theme-pack', themes: [{ name: 'x', colors: { bg: 'red' } }] })), /No valid/);
  assert.throws(() => B7.parseThemePack('x'.repeat(70000)), /too large/);
  assert.deepStrictEqual(settings.sanitize({ customThemes: [{ name: 'A', colors: B7.GALLERY[0].colors }, { name: '', colors: {} }] }).customThemes.length, 1);
});

test('switcher order and focus history', () => {
  const wins = [{ id: 1 }, { id: 2 }, { id: 3 }];
  assert.deepStrictEqual(B7.switcherOrder(wins, [3, 1]).map((w) => w.id), [3, 1, 2]);
  assert.deepStrictEqual(B7.pushFocus([1, 2, 3], 2), [2, 1, 3]);
});

test('native: mixer, topmost and magnifier scripts take only validated values', () => {
  assert.match(sys.mixerSetScript(1234, 40), /\[AuroraMixer\]::Set\(1234, 40\)/);
  for (const [pid, v] of [[0, 10], [-1, 10], ['1;calc', 10], [1.5, 10], [10, 101], [10, -1], [10, '50']]) assert.throws(() => sys.mixerSetScript(pid, v), `${pid} ${v}`);
  assert.match(sys.mixerMuteScript(9, true), /Mute\(9, \$true\)/); assert.throws(() => sys.mixerMuteScript(9, 'yes'));
  assert.ok(!/\n/.test(sys.mixerListScript()));
  assert.deepStrictEqual(sys.parseMixer('38524,100,0,steam\r\n13272,35,1,chrome\nbad\n1,200,0,x\n13272,35,1,chrome'), [
    { pid: 38524, volume: 100, muted: false, app: 'steam' }, { pid: 13272, volume: 35, muted: true, app: 'chrome' }]);
  assert.match(sys.topmostScript(5555, true), /SetWindowPos\(\[IntPtr\]5555,\[IntPtr\]-1,0,0,0,0,0x0013\)/);
  assert.match(sys.topmostScript(5555, false), /\[IntPtr\]-2/);
  assert.throws(() => sys.topmostScript('1;x', true));
  assert.match(sys.magnifierScript(true), /keybd_event\(91,0,0.*keybd_event\(187,0,0/);
  assert.match(sys.magnifierScript(false), /keybd_event\(27,0,0/);
});

test('batch 7 pages load glass and scripts in a browser-like global', () => {
  for (const page of ['switcher.html']) {
    const html = fs.readFileSync(path.join(__dirname, '..', 'src', page), 'utf8');
    assert.ok(html.indexOf('glass.css') > html.lastIndexOf('</style>'));
  }
  const vm = require('vm'); const sandbox = { self: {} }; vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'batch7.js'), 'utf8'), sandbox);
  assert.strictEqual(typeof sandbox.self.AuroraB7.parseBookmarkLines, 'function');
});
