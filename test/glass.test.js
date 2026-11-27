const test = require('node:test'); const assert = require('node:assert/strict');
const G = require('../renderer/glass.js');

test('sanitize keeps values inside safe limits and falls back to the preset', () => {
  assert.deepEqual(G.sanitize(null), { preset: 'default' });
  assert.deepEqual(G.sanitize({ preset: 'constructor' }), { preset: 'default' }, 'only real presets');
  assert.deepEqual(G.sanitize({ preset: 'default', blur: 30 }), { preset: 'default' });
  const l = G.sanitize({ preset: 'liquid' }); assert.equal(l.blur, 30); assert.equal(l.sheen, true);
  const c = G.sanitize({ preset: 'clear', blur: 999, sat: -5, tint: '12', shade: 'x', edge: 7.6, sheen: 'yes' });
  assert.deepEqual(c, { preset: 'clear', blur: 40, sat: 100, tint: 12, shade: 0, edge: 8, sheen: false, solid: false });
});

test('css: nothing for the default look, blur and tints for glass, no blur for solid', () => {
  assert.equal(G.css({ preset: 'default' }), '');
  const f = G.css({ preset: 'frosted' }); assert.match(f, /blur\(22px\) saturate\(140%\)/); assert.match(f, /rgba\(255,255,255,0\.08\)/); assert.match(f, /html\[data-glassstyle\] \.card/);
  assert.match(G.css({ preset: 'smoked' }), /rgba\(8,10,16,0\.35\)/);
  assert.match(G.css({ preset: 'liquid' }), /\.card:hover/);
  const s = G.css({ preset: 'solid', blur: 30 }); assert.match(s, /backdrop-filter: none/); assert.doesNotMatch(s, /blur\(/);
  assert.match(G.css({ preset: 'clear', blur: 0 }), /backdrop-filter: none/);
});

test('css never carries text from the saved settings', () => {
  const out = G.css({ preset: 'frosted', blur: '10px); } body { display:none', tint: '<style>' });
  assert.doesNotMatch(out, /display:none|<style>/); assert.match(out, /blur\(22px\)/);
});

test('every preset has a name and a note', () => {
  for (const [id, p] of Object.entries(G.PRESETS)) { assert.ok(p.name && p.note, id); if (id !== 'default') assert.doesNotThrow(() => G.css({ preset: id })); }
});
