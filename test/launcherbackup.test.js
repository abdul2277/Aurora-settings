const test = require('node:test'); const assert = require('node:assert/strict');
const L = require('../lib/launcherbackup');

const data = () => ({ hotkey: 'Control+Shift+Space', usage: { x: 1 }, quicklinks: [{ key: 'gh', name: 'GitHub', url: 'https://github.com' }], snippets: [{ name: 'Sig', trigger: 'sig', text: 'Best,' }], notes: [{ id: 'abc1', text: 'milk', t: 5 }], todos: [{ id: 'def2', text: 'call', done: true, t: 6 }] });

test('launcher backup round trip keeps the user data and leaves out usage history', () => {
  const text = L.buildLauncherBackup(data(), new Date('2026-11-28T10:00:00Z')); const doc = JSON.parse(text);
  assert.equal(doc.format, 'aurora-launcher-backup'); assert.equal(doc.created, '2026-11-28T10:00:00.000Z'); assert.ok(!('usage' in doc.data));
  const back = L.parseLauncherBackup(text); assert.deepEqual(back.data.quicklinks, data().quicklinks); assert.deepEqual(back.data.snippets, data().snippets);
  assert.deepEqual(back.data.todos, data().todos); assert.equal(back.data.hotkey, 'Control+Shift+Space'); assert.deepEqual(L.counts(back.data), { quicklinks: 1, snippets: 1, notes: 1, todos: 1 });
});

test('a hand-edited launcher file cannot break the launcher', () => {
  const evil = JSON.stringify({ format: 'aurora-launcher-backup', version: 1, data: {
    hotkey: 'Ctrl+$(calc)', quicklinks: [{ key: 'ok', url: 'https://a.com' }, { key: 'bad key', url: 'https://b.com' }, { key: 'js', url: 'javascript:alert(1)' }, { key: 'ok', url: 'https://dup.com' }, null, 5],
    snippets: [{ trigger: 'a', text: 'x'.repeat(30000) }, { trigger: 'Bad Trigger', text: 'x' }, { trigger: 'n', text: 5 }], notes: [{ text: '   ' }, { text: 'keep', id: '../../x' }],
    todos: [{ text: 't', done: 'yes' }, { text: 7 }], extra: 'ignored' } });
  const d = L.parseLauncherBackup(evil).data;
  assert.equal(d.hotkey, ''); assert.deepEqual(d.quicklinks, [{ key: 'ok', name: 'ok', url: 'https://a.com' }]); assert.equal(d.snippets.length, 1); assert.equal(d.snippets[0].text.length, 20000);
  assert.equal(d.notes.length, 1); assert.match(d.notes[0].id, /^[a-z0-9]+$/i, 'ids are regenerated when unsafe'); assert.equal(d.todos.length, 1); assert.equal(d.todos[0].done, false); assert.ok(!('extra' in d));
  const many = { format: 'aurora-launcher-backup', version: 1, data: { notes: Array.from({ length: 900 }, (_, i) => ({ text: 'n' + i })) } }; assert.equal(L.parseLauncherBackup(JSON.stringify(many)).data.notes.length, 500);
});

test('files that are not backups are refused with a plain message', () => {
  for (const [bad, msg] of [['not json', /not valid JSON/], ['[]', /Not an Aurora/], ['{"format":"other","version":1,"data":{}}', /Not an Aurora launcher/], ['{"format":"aurora-launcher-backup","version":2,"data":{}}', /Not an Aurora launcher/], [5, /too large/], ['x'.repeat(1024 * 1024 + 1), /too large/]]) assert.throws(() => L.parseLauncherBackup(bad), msg, String(bad).slice(0, 20));
  for (const [bad, msg] of [['{', /not valid JSON/], ['{"format":"aurora-launcher-backup","version":1,"settings":{}}', /Not an Aurora backup/], ['{"format":"aurora-backup","version":1}', /Not an Aurora backup/], ['{"format":"aurora-backup","version":1,"settings":[]}', /Not an Aurora backup/], ['x'.repeat(512 * 1024 + 1), /too large/]]) assert.throws(() => L.parseShellBackup(bad), msg);
});

test('shell backups use the same envelope as the shell itself', () => {
  const text = L.buildShellBackup({ theme: 'violet', pins: ['a'] }, new Date('2026-11-28T10:00:00Z')); const doc = JSON.parse(text);
  assert.deepEqual(Object.keys(doc), ['format', 'version', 'created', 'settings']); assert.equal(doc.format, 'aurora-backup'); assert.equal(doc.version, 1);
  assert.deepEqual(L.parseShellBackup(text).settings, { theme: 'violet', pins: ['a'] }); assert.deepEqual(JSON.parse(L.buildShellBackup(null)).settings, {});
});

test('which copy is newer', () => {
  assert.equal(L.newer('2026-11-28T10:00:00Z', Date.parse('2026-11-27T10:00:00Z')), 'folder'); assert.equal(L.newer('2026-11-26T10:00:00Z', Date.parse('2026-11-27T10:00:00Z')), 'local');
  assert.equal(L.newer('2026-11-27T10:00:01Z', Date.parse('2026-11-27T10:00:00Z')), 'same'); assert.equal(L.newer('garbage', 5), 'local'); assert.equal(L.newer('2026-11-27T10:00:00Z', 0), 'folder');
});

test('backups never carry AI, sync or start-up choices, and a restore keeps the choices of this PC', () => {
  const settings = { theme: 'violet', pins: ['a'], ai: { enabled: true, model: 'gpt' }, sync: { enabled: true, folder: 'D:/x' }, trustedScripts: { a: 1 }, startup: { withWindows: true } };
  const doc = JSON.parse(L.buildShellBackup(settings)); assert.deepEqual(Object.keys(doc.settings).sort(), ['pins', 'theme']);
  assert.equal(JSON.stringify(doc).includes('gpt'), false); assert.deepEqual(settings.ai, { enabled: true, model: 'gpt' }, 'input untouched');
  const incoming = { theme: 'light', ai: { enabled: true, model: 'theirs' }, startup: { withWindows: false } }; const here = { theme: 'aurora', ai: { enabled: false, model: 'mine' }, sync: { enabled: false } };
  const merged = L.mergeShellRestore(here, incoming); assert.equal(merged.theme, 'light'); assert.deepEqual(merged.ai, here.ai, 'AI settings of this PC are kept'); assert.deepEqual(merged.sync, here.sync); assert.ok(!('startup' in merged));
  assert.deepEqual(L.mergeShellRestore(null, { theme: 'light', ai: { enabled: true } }), { theme: 'light' }); assert.deepEqual(L.mergeShellRestore({}, 5), {});
});
