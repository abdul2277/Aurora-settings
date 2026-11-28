'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const settings = require('../src/settings');
const TN = require('../src/taskbar-native');

test('taskbar looks: sanitising, colour encoding, stdin line holds integers only', () => {
  assert.deepStrictEqual(settings.sanitize({}).taskbarStyle, TN.TB_DEFAULT);
  assert.strictEqual(TN.TB_DEFAULT.enabled, false, 'off by default');
  const t = TN.sanitizeTaskbar({ enabled: true, normal: { look: 'glitter', color: 'red', alpha: 500 }, maximized: { look: 'clear' } });
  assert.deepStrictEqual(t.normal, TN.TB_DEFAULT.normal); assert.strictEqual(t.maximized.look, 'clear');
  assert.deepStrictEqual(TN.encodeState({ look: 'acrylic', color: '#102040', alpha: 100 }), [4, (0xff << 24 >>> 0) + (0x40 << 16) + (0x20 << 8) + 0x10]);
  assert.deepStrictEqual(TN.encodeState({ look: 'clear', color: '#ffffff', alpha: 80 }), [2, 0x00ffffff], 'clear = tinted with zero alpha');
  assert.strictEqual(TN.encodeState({ look: 'normal', color: '#000000', alpha: 50 })[0], 0);
  const line = TN.taskbarLine({ enabled: true });
  assert.match(line, /^\d+ \d+ \d+ \d+ \d+ \d+$/);
  assert.strictEqual(TN.taskbarLine({ normal: { look: 'acrylic', color: '"; calc', alpha: 1 } }).includes('calc'), false);
});

test('native helpers: fixed scripts, no user text inside, single-line, quotes escaped for PowerShell', () => {
  for (const [name, fn] of [['taskbar', TN.taskbarScript], ['winkey', TN.winKeyScript]]) {
    const s = fn();
    assert.strictEqual(fn.length, 0, name + ' script takes no arguments');
    assert.ok(!/\n/.test(s), name + ' is one line');
    const body = /-TypeDefinition '(.*)'; \[/.exec(s)[1];
    assert.ok(!/(^|[^'])'([^']|$)/.test(body), name + ': every single quote inside the C# is doubled');
  }
  assert.match(TN.taskbarScript(), /Shell_TrayWnd/); assert.match(TN.taskbarScript(), /Shell_SecondaryTrayWnd/);
  assert.match(TN.winKeyScript(), /SetWindowsHookEx\(13/);
  assert.match(TN.winKeyScript(), /0x41555241/, 'own synthetic keys are marked so the hook ignores them');
  for (const ok of ['OPEN', 'READY', 'FAIL', 'OPEN\r']) assert.ok(TN.parseHelperLine(ok), ok);
  for (const bad of ['open', 'OPENX', 'rm -rf', '']) assert.strictEqual(TN.parseHelperLine(bad), null, bad);
});

test('win key, sticky notes and tray toggles are sanitised and allowlisted', () => {
  assert.deepStrictEqual(settings.sanitize({}).winKey, { replaceStart: false }, 'Win key takeover is opt-in');
  assert.deepStrictEqual(settings.sanitize({ winKey: { replaceStart: 'yes' } }).winKey, { replaceStart: false });
  const s = settings.sanitize({ stickies: [{ id: 'a1', text: 'hi', color: 'neon', x: 5, y: 6, width: 50000 }, { id: '../x', text: 'bad' }, { id: 'b', text: 9 }] });
  assert.deepStrictEqual(s.stickies, [{ id: 'a1', text: 'hi', color: 'yellow', x: 5, y: 6, width: 260, height: 220 }]);
  const tray = require('../src/tray');
  const m = tray.buildMenuModel({ winKey: true, taskbar: false });
  assert.strictEqual(m.find((x) => x.id === 'toggle-winkey').label, 'Win key opens Windows Start');
  for (const id of ['toggle-winkey', 'toggle-taskbar', 'new-sticky']) assert.ok(tray.isKnownAction(id), id);
});

test('logo, icons and premium styles are present on every window', () => {
  const svg = fs.readFileSync(path.join(__dirname, '..', 'assets', 'aurora-logo.svg'), 'utf8');
  assert.match(svg, /^<svg[^>]+viewBox="0 0 64 64"/); assert.ok(!/<script|href=/i.test(svg), 'logo has no scripts or links');
  const I = require('../src/icons');
  assert.ok(I.NAMES.length >= 12);
  for (const n of I.NAMES) assert.match(I.svg(n), /^<svg viewBox="0 0 24 24"[^>]*stroke="currentColor"/, n);
  assert.strictEqual(I.svg('nope'), ''); assert.match(I.logo(30), /width="30"/);
  for (const page of ['index.html', 'launcher.html', 'bar.html', 'dock.html', 'capture.html', 'switcher.html', 'shelf.html', 'group.html']) {
    const html = fs.readFileSync(path.join(__dirname, '..', 'src', page), 'utf8');
    assert.ok(html.indexOf('premium.css') > html.indexOf('glass.css'), page + ' loads premium.css after glass.css');
  }
  const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'premium.css'), 'utf8');
  assert.match(css, /prefers-reduced-motion: reduce/); assert.match(css, /:focus-visible/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'src', 'ruler.js'), 'utf8'), /C copies|copy\(lastHex\)/);
});
