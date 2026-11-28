const test = require('node:test'); const assert = require('node:assert/strict'); const fs = require('fs'); const path = require('path');
const L = require('../lib/lookpresets');
const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8'); const pages = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'pages.js'), 'utf8');
const start = main.indexOf('const TOGGLES = {'); const block = main.slice(start, main.indexOf('const restartExplorer', start));
const toggleKeys = new Set([...block.matchAll(/^  (\w+): (?:\{|\w+Toggle\()/gm)].map((m) => m[1]));
const entry = (id) => { const m = block.match(new RegExp('^  ' + id + ': [^\\n]*', 'm')); return m ? m[0] : ''; };

test('every preset only uses real, user-level switches that have a label in the UI', () => {
  const all = new Set();
  for (const [id, p] of Object.entries(L.PRESETS)) {
    assert.ok(p.name && p.note && p.icon, id); assert.ok(Object.keys(p.toggles).length >= 3, id);
    for (const [k, v] of Object.entries(p.toggles)) {
      all.add(k); assert.ok(L.LABELS[k], `${k} needs a plain label`); assert.equal(typeof v, 'boolean', id + ' ' + k); assert.ok(toggleKeys.has(k), `${id}: ${k} is not a real switch`);
      assert.doesNotMatch(entry(k), /Policies/i, `${k} is a machine-wide policy; presets must not need administrator rights`); assert.match(pages, new RegExp(`toggle\\('${k}'`), `${k} has no label in the UI`);
    }
  }
  assert.ok(all.size <= 40, 'one batched read handles at most 40 switches');
});

test('no preset sets one switch two ways, and presets do not contradict themselves', () => {
  for (const p of Object.values(L.PRESETS)) assert.equal(new Set(Object.keys(p.toggles)).size, Object.keys(p.toggles).length);
  assert.equal(L.PRESETS.classic.toggles.taskbarCenter, false); assert.equal(L.PRESETS.minimal.toggles.taskbarCenter, true);
});

test('diff lists only what would change; unreadable values count as a change', () => {
  const cur = { widgets: true, chatButton: false, copilotButton: true, startRecs: false, suggestions: true, startAcctNotif: false, taskbarAnimations: true };
  const d = L.diff('calm', cur); assert.deepEqual(d.map((c) => c.id).sort(), ['copilotButton', 'suggestions', 'widgets']); assert.ok(d.every((c) => c.to === false && c.from === true));
  assert.equal(L.diff('calm', { ...cur, widgets: false, copilotButton: false, suggestions: false }).length, 0);
  const unknown = L.diff('glass', {}); assert.equal(unknown.length, 3); assert.ok(unknown.every((c) => c.from === null));
  for (const bad of ['', 'x', '__proto__', 'constructor', null, 5]) assert.throws(() => L.diff(bad, {}), /Unknown look preset/);
});

test('undo records only what was readable, and a damaged file is ignored', () => {
  const rec = L.undoRecord('calm', { widgets: true, chatButton: true }, 123); assert.equal(rec.at, 123);
  assert.deepEqual(rec.previous, { widgets: true, chatButton: true }, 'unreadable switches are not guessed');
  const known = [...toggleKeys]; assert.deepEqual(L.cleanUndo(rec, known), rec);
  assert.equal(L.cleanUndo({ preset: 'calm', previous: { nonsense: true, widgets: 'yes' } }, known), null); assert.equal(L.cleanUndo({ preset: 'x', previous: { widgets: true } }, known), null);
  assert.equal(L.cleanUndo(null, known), null); assert.equal(L.cleanUndo('junk', known), null);
  assert.deepEqual(L.cleanUndo({ preset: 'calm', at: 'x', previous: { widgets: true, evil: true } }, known).previous, { widgets: true });
});
