const test = require('node:test'); const assert = require('node:assert/strict');
const { createBackground } = require('../lib/background');

// A fake Electron with a shared hotkey table, like the real globalShortcut module.
function fakeElectron(taken = []) {
  const reg = new Map(taken.map((a) => [a, 'other app']));
  return { reg, app: { setLoginItemSettings() {} }, globalShortcut: {
    register(a, fn) { if (reg.has(a)) return false; reg.set(a, fn); return true; },
    unregister(a) { reg.delete(a); }, unregisterAll() { reg.clear(); }, isRegistered(a) { return reg.has(a); }
  } };
}
const store = (hotkeys) => ({ get: () => ({ settings: { hotkeys, background: false, autostart: false } }) });
const make = (electron, s) => createBackground({ electron, store: s, showWindow() {}, toggleWindow() {}, runProfile: async () => {}, profileNames: () => [], handlers: {}, setPaused() {} });

test('re-applying settings keeps hotkeys that other parts of Aurora own', () => {
  const e = fakeElectron(['CommandOrControl+Alt+K']); e.globalShortcut.register('Alt+Space', () => 'launcher');
  const bg = make(e, store(true)); const rep = bg.apply();
  assert.ok(rep.failed.includes('CommandOrControl+Alt+K'), 'a combo taken by another app is reported');
  assert.ok(rep.ok.includes('CommandOrControl+Alt+A'));
  bg.apply(); assert.ok(e.reg.has('Alt+Space'), 'the launcher hotkey survives a settings change');
  assert.equal(e.reg.get('CommandOrControl+Alt+K'), 'other app', 'never touches another app’s hotkey');
});

test('turning hotkeys off removes only Aurora background hotkeys', () => {
  const e = fakeElectron(); e.globalShortcut.register('Alt+Space', () => 'launcher'); let on = true;
  const bg = make(e, { get: () => ({ settings: { hotkeys: on, background: false } }) }); bg.apply(); assert.ok(e.reg.has('CommandOrControl+Alt+M'));
  on = false; bg.apply(); assert.ok(!e.reg.has('CommandOrControl+Alt+M')); assert.ok(e.reg.has('Alt+Space'));
  assert.deepEqual(bg.hotkeys(), { ok: [], failed: [] });
});
