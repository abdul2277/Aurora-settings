'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const settings = require('../src/settings');
const G = require('../src/glass');
const LF = require('../src/life');
const ST = require('../src/system-tools');
const theme = require('../src/theme');

test('glass: every style yields valid CSS vars; solid is opaque; low power drops blur and sheen', () => {
  const th = theme.PRESETS.aurora;
  for (const s of Object.keys(G.STYLES)) {
    const v = G.glassVars(th, { style: s });
    assert.ok(v['--glass-surface'] && v['--glass-blur'].endsWith('px'), s);
    if (s !== 'none') assert.match(v['--glass-surface'], /^rgba\(\d+, \d+, \d+, (0(\.\d+)?|1)\)$/, s);
  }
  assert.strictEqual(G.glassVars(th, { style: 'none' })['--glass-surface'], th.panel);
  const liquid = G.glassVars(th, { style: 'liquid', blur: 30 });
  assert.strictEqual(liquid['--glass-filter'], 'url(#aurora-liquid)'); assert.strictEqual(liquid['--glass-sheen'], 'block');
  assert.ok(parseInt(liquid['--glass-blur'], 10) > 0);
  const low = G.glassVars(th, { style: 'liquid', lowPower: true });
  assert.strictEqual(low['--glass-blur'], '0px'); assert.strictEqual(low['--glass-sheen'], 'none'); assert.strictEqual(low['--glass-filter'], 'none');
  const a = (v) => Number(/, ([\d.]+)\)$/.exec(v['--glass-surface'])[1]);
  assert.ok(a(low) >= 0.9, 'low power stays readable');
  assert.ok(a(G.glassVars(th, { style: 'crystal', intensity: 100 })) < a(G.glassVars(th, { style: 'crystal', intensity: 0 })), 'intensity makes it more see-through');
  assert.strictEqual(G.materialFor({ style: 'mica' }), 'mica'); assert.strictEqual(G.materialFor({ style: 'liquid', lowPower: true }), 'none');
  assert.strictEqual(G.materialFor({ style: 'none' }), 'none');
  assert.deepStrictEqual(G.sanitizeGlass({ style: 'rainbow', intensity: 500, blur: -3, tint: 'x' }), { style: 'none', intensity: 100, blur: 0, tint: 40, lowPower: false });
  assert.strictEqual(G.styleList().length, 8);
  const light = G.glassVars(theme.PRESETS.light, { style: 'frosted' });
  assert.match(light['--glass-border'], /^rgba\(0, 0, 0/, 'dark edge on light themes');
});

test('glass css: every variable the recipes produce is used, and reduced motion is respected', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'glass.css'), 'utf8');
  for (const k of Object.keys(G.glassVars(theme.PRESETS.aurora, { style: 'liquid' }))) assert.ok(css.includes(`var(${k}`), k);
  assert.match(css, /prefers-reduced-motion: reduce/);
  for (const page of ['index.html', 'launcher.html', 'bar.html', 'capture.html']) {
    const html = fs.readFileSync(path.join(__dirname, '..', 'src', page), 'utf8');
    assert.ok(html.indexOf('glass.css') > html.lastIndexOf('</style>'), page + ' loads glass.css after its own styles');
    assert.match(html, /glass-apply\.js/, page);
  }
});

test('to-dos: parse times, reminders fire once, sanitising', () => {
  const now = new Date(2026, 10, 27, 17, 0, 0);
  assert.deepStrictEqual(LF.parseTodo('Call Sam at 18:30', now), { text: 'Call Sam', due: new Date(2026, 10, 27, 18, 30).getTime() });
  assert.deepStrictEqual(LF.parseTodo('Gym 9:00', now), { text: 'Gym', due: new Date(2026, 10, 28, 9, 0).getTime() }, 'past time today means tomorrow');
  assert.deepStrictEqual(LF.parseTodo('Report tomorrow 18:00', now), { text: 'Report', due: new Date(2026, 10, 28, 18, 0).getTime() });
  assert.deepStrictEqual(LF.parseTodo('Tea in 20m', now), { text: 'Tea', due: now.getTime() + 20 * 60000 });
  assert.deepStrictEqual(LF.parseTodo('Stretch in 2 hours', now), { text: 'Stretch', due: now.getTime() + 2 * 3600000 });
  assert.deepStrictEqual(LF.parseTodo('Buy milk', now), { text: 'Buy milk', due: 0 });
  assert.deepStrictEqual(LF.parseTodo('Weird 25:99', now), { text: 'Weird 25:99', due: 0 });
  const t = [LF.newTodo('a', 100), { ...LF.newTodo('b', 100), done: true }, { ...LF.newTodo('c', 100), notified: true }, LF.newTodo('d', 999)];
  assert.deepStrictEqual(LF.dueReminders(t, 500).map((x) => x.text), ['a']);
  const clean = LF.sanitizeTodos([{ id: 'x1', text: ' hi ', due: -5 }, { id: 'x1', text: 'dup' }, { id: '../', text: 'bad' }, { id: 'y', text: '' }, 7]);
  assert.deepStrictEqual(clean, [{ id: 'x1', text: 'hi', done: false, due: 0, notified: false }]);
});

test('habits: toggle, streaks, last days', () => {
  let h = { name: 'Read', days: [] };
  for (const d of ['2026-11-25', '2026-11-26', '2026-11-27']) h = LF.toggleHabitDay(h, d);
  assert.strictEqual(LF.streak(h.days, '2026-11-27'), 3);
  assert.strictEqual(LF.streak(h.days, '2026-11-28'), 3, 'today not done yet keeps yesterday’s streak');
  assert.strictEqual(LF.streak(h.days, '2026-11-30'), 0);
  h = LF.toggleHabitDay(h, '2026-11-26'); assert.strictEqual(LF.streak(h.days, '2026-11-27'), 1);
  assert.deepStrictEqual(LF.lastDays('2026-03-01', 3), ['2026-02-27', '2026-02-28', '2026-03-01']);
  assert.deepStrictEqual(LF.sanitizeHabits([{ name: ' Run ', days: ['2026-01-01', 'junk', '2026-01-01'] }, { name: '' }]), [{ name: 'Run', days: ['2026-01-01'] }]);
});

test('pomodoro, suggestions, quick capture, cheat sheet', () => {
  assert.deepStrictEqual([0, 1, 2, 7, 8].map((n) => LF.pomodoroPhase(n).kind), ['work', 'short', 'work', 'long', 'work']);
  assert.strictEqual(LF.pomodoroPhase(0).minutes, 25); assert.strictEqual(LF.pomodoroPhase(7).minutes, 15);
  let u = {};
  for (let i = 0; i < 5; i++) u = LF.recordUsage(u, 'outlook', 9);
  for (let i = 0; i < 3; i++) u = LF.recordUsage(u, 'spotify', 21);
  u = LF.recordUsage(u, 'notepad', 10);
  assert.deepStrictEqual(LF.suggestions(u, 9, 2), ['outlook', 'notepad']);
  assert.strictEqual(LF.suggestions(u, 21)[0], 'spotify');
  assert.deepStrictEqual(LF.recordUsage({}, '../x', 3), {}); assert.deepStrictEqual(LF.recordUsage({}, 'a', 24), {});
  assert.deepStrictEqual(LF.sanitizeUsage({ a: new Array(24).fill(1), b: [1], 'c d': new Array(24).fill(0) }), { a: new Array(24).fill(1) });
  const now = new Date(2026, 10, 27, 9, 5);
  assert.strictEqual(LF.appendCapture('old', 'new\nidea', 4000, now), 'old\n[2026-11-27 09:05] new idea');
  assert.strictEqual(LF.appendCapture('', 'x', 4000, now), '[2026-11-27 09:05] x');
  assert.strictEqual(LF.appendCapture('keep', '   '), 'keep');
  assert.strictEqual(LF.appendCapture('y'.repeat(4000), 'z', 4000, now).length, 4000);
  const rows = LF.cheatSheet({ launcherKey: 'Control+Shift+Space', snap: { 'Control+Alt+U': 'top-left' } });
  assert.ok(rows.some(([w, k]) => w === 'Launcher' && k === 'Ctrl+Shift+Space'));
  assert.ok(rows.some(([w]) => w === 'Snap: top-left'));
});

test('system tools: temp scan only old files inside Temp; disk info; median; plugin samples are valid', () => {
  const now = 10 * 86400000;
  const tree = { 'T': [['old.tmp', 0, 1000, 1], ['new.tmp', 0, 50, now - 1000], ['sub', 1], ['link', 2]], 'T/sub': [['older.log', 0, 2000, 5]] };
  const fake = {
    readdirSync: (d) => (tree[d.replace(/\\/g, '/')] || []).map(([n, k]) => ({ name: n, isDirectory: () => k === 1, isSymbolicLink: () => k === 2 })),
    statSync: (p) => { const k = p.replace(/\\/g, '/'); for (const [d, es] of Object.entries(tree)) for (const [n, , size, mtimeMs] of es) if (`${d}/${n}` === k) return { size, mtimeMs }; throw new Error('x'); }
  };
  const r = ST.scanTemp('T', fake, { now });
  assert.deepStrictEqual(r.files.map((f) => path.basename(f)).sort(), ['old.tmp', 'older.log']); assert.strictEqual(r.bytes, 3000);
  const tmp = require('os').tmpdir();
  assert.ok(ST.insideDir(path.join(tmp, 'a', 'b.txt'), tmp)); assert.ok(!ST.insideDir(tmp, tmp)); assert.ok(!ST.insideDir(path.join(tmp, '..', 'x'), tmp));
  assert.deepStrictEqual(ST.diskInfo({ blocks: 100, bsize: 10, bavail: 25 }), { total: 1000, free: 250, used: 750, pct: 75 });
  assert.strictEqual(ST.diskInfo({}), null);
  assert.strictEqual(ST.median([30, 10, 20]), 20); assert.strictEqual(ST.median([]), null);
  assert.match(ST.PING_URL, /^https:\/\//);
  const ext = require('../src/extensions');
  for (const p of ST.PLUGIN_SAMPLES) {
    assert.match(p.file, /^[a-z-]+\.json$/);
    assert.strictEqual(ext.parseExtension(JSON.stringify(p.doc), p.file).commands.length, p.doc.commands.length, p.name + ': every command passes the safety check');
  }
});

test('settings: batch 5/6 fields sanitised; renderer scripts load', () => {
  const s = settings.sanitize({ glass: { style: 'liquid', blur: 99 }, fx: { sounds: 'yes', animations: false }, todos: 'x', habits: [{ name: 'a' }], usage: [] });
  assert.strictEqual(s.glass.style, 'liquid'); assert.strictEqual(s.glass.blur, 40);
  assert.deepStrictEqual(s.fx, { animations: false, animatedAccent: false, sounds: false });
  assert.deepStrictEqual(s.todos, []); assert.deepStrictEqual(s.habits, [{ name: 'a', days: [] }]); assert.deepStrictEqual(s.usage, {});
  const vm = require('vm'); const sandbox = { self: {} }; vm.createContext(sandbox);
  for (const f of ['glass.js', 'life.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8'), sandbox);
  assert.ok(sandbox.self.AuroraGlass.glassVars && sandbox.self.AuroraLife.suggestions);
});
