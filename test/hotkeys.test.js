const test = require('node:test'); const assert = require('node:assert/strict');
const H = require('../lib/hotkeys');

test('reads typed shortcuts in any common spelling', () => {
  assert.deepEqual(H.normalize('ctrl + alt + k'), { accel: 'Control+Alt+K', label: 'Ctrl + Alt + K' });
  assert.equal(H.normalize('Alt+Ctrl+K').accel, 'Control+Alt+K', 'modifier order does not matter');
  assert.equal(H.normalize('CommandOrControl+Shift+Space').accel, 'Control+Shift+Space');
  assert.equal(H.normalize('Win+Shift+S').accel, 'Shift+Super+S');
  assert.equal(H.normalize('Ctrl+Alt+ArrowLeft').label, 'Ctrl + Alt + ←');
  assert.equal(H.normalize('F12').accel, 'F12', 'function keys can stand alone');
  assert.equal(H.normalize('PrtScn').accel, 'PrintScreen');
  assert.equal(H.normalize('Ctrl++').accel, 'Control+Plus');
  assert.equal(H.normalize('Win+-').accel, 'Super+-');
  assert.equal(H.normalize('ctrl+alt+num5').accel, 'Control+Alt+num5');
});

test('refuses shortcuts that would break typing or are not shortcuts', () => {
  for (const [bad, msg] of [['K', /block normal typing/], ['Shift+K', /Shift alone/], ['', /Type a shortcut/], ['Ctrl+Alt', /main key/], ['Ctrl+K+J', /one main key/],
    ['Ctrl+Banana', /not a key/], ['Ctrl+Alt+F25', /not a key/], [42, /Type a shortcut/], ['Ctrl+'.repeat(20) + 'K', /Type a shortcut|Too many/], ['Ctrl+Alt+Shift+Win+Ctrl+K', /Too many/]]) {
    assert.throws(() => H.normalize(bad), msg, String(bad));
  }
  assert.throws(() => H.normalize('Ctrl+$(calc)'), /not a key/, 'no odd characters reach Electron');
});

test('compares shortcuts and lists clashes inside Aurora and with Windows', () => {
  assert.equal(H.same('CommandOrControl+Alt+Space', 'Ctrl+Alt+Space'), true);
  assert.equal(H.same('Ctrl+Alt+K', 'Ctrl+Shift+K'), false);
  assert.equal(H.same('nonsense', 'nonsense'), false);
  const c = H.conflicts([{ accel: 'CommandOrControl+Alt+Space', what: 'Summon' }, { accel: 'Control+Alt+Space', what: 'Launcher' }, { accel: 'Alt+Space', what: 'Launcher 2' }, { accel: 'Ctrl+Alt+J', what: 'Free one' }, { accel: '???', what: 'broken' }]);
  assert.deepEqual(c.map((x) => [x.accel, x.kind]), [['Control+Alt+Space', 'aurora'], ['Alt+Space', 'windows']]);
  assert.equal(c[0].with, 'Summon'); assert.match(c[1].with, /Window menu/);
});

test('the Windows list is well formed and every entry can be read', () => {
  assert.ok(H.WINDOWS.length >= 40);
  for (const w of H.WINDOWS) {
    assert.ok(w.what && w.group && w.label, w.keys);
    if (w.keys !== 'Win' && w.keys !== 'Alt+Shift') assert.doesNotThrow(() => H.normalize(w.keys), w.keys);
  }
  const keys = H.WINDOWS.map((w) => w.keys); assert.equal(new Set(keys).size, keys.length, 'no duplicates');
  assert.ok(H.WINDOWS.find((w) => w.keys === 'Win+V').owned);
});
