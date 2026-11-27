const test = require('node:test'); const assert = require('node:assert/strict');
const S = require('../lib/schedtasks');

const sample = JSON.stringify({ windowsTasks: 190, tasks: [
  { name: 'Zed updater', path: '\\Zed\\', state: 'Ready', author: 'Zed', triggers: 'MSFT_TaskDailyTrigger', actions: 'C:\\Zed\\up.exe --check', desc: '' },
  { name: 'Helper', path: '\\', state: 'Disabled', author: '', triggers: ['MSFT_TaskLogonTrigger', 'MSFT_TaskDailyTrigger', 'MSFT_TaskLogonTrigger'], actions: ['C:\\Apps\\helper.exe'], desc: 'Starts the helper' },
  { name: 'Boot thing', path: '\\Vendor\\', state: 'Running', triggers: ['MSFT_TaskBootTrigger', 'MSFT_SomethingNew'], actions: ['COM handler'] },
  { name: '', path: '\\', state: 'Ready' }, null, 'junk'
] });

test('parses tasks, sorts autostarts first and labels triggers', () => {
  const r = S.parse(sample);
  assert.equal(r.windowsTasks, 190); assert.equal(r.tasks.length, 3, 'drops rows without a name');
  assert.deepEqual(r.tasks.map((t) => t.name), ['Helper', 'Boot thing', 'Zed updater']);
  const [helper, boot, zed] = r.tasks;
  assert.deepEqual(helper.triggers, ['At sign-in', 'Daily']); assert.equal(helper.autostart, true); assert.equal(helper.enabled, false);
  assert.deepEqual(boot.triggers, ['At startup', 'Other trigger']); assert.equal(boot.enabled, true, 'running counts as on');
  assert.deepEqual(zed.actions, ['C:\\Zed\\up.exe --check'], 'single values become lists'); assert.equal(zed.autostart, false);
});

test('copes with empty or broken output', () => {
  assert.deepEqual(S.parse(''), { tasks: [], windowsTasks: 0 });
  assert.deepEqual(S.parse('{"tasks":null}'), { tasks: [], windowsTasks: 0 });
  assert.throws(() => S.parse('{oops'), /Could not read/);
});

test('only accepts real-looking task references and never Windows tasks', () => {
  assert.deepEqual(S.checkRef('\\', 'Helper'), { path: '\\', name: 'Helper' });
  assert.doesNotThrow(() => S.checkRef('\\Vendor\\Sub folder\\', "O'Brien task"));
  for (const [p, n] of [['\\', ''], ['\\', 'a\\b'], ['\\', 'x\ny'], ['Vendor\\', 'x'], ['\\Vendor', 'x'], ['\\Microsoft\\Windows\\', 'x'], ['\\microsoft\\Office\\', 'x'], [null, 'x'], ['\\', 5], ['\\', 'a'.repeat(300)]]) {
    assert.throws(() => S.checkRef(p, n), /Unknown scheduled task|Windows tasks/, JSON.stringify([p, n]));
  }
});

test('builds a quoted script so names cannot break out of their string', () => {
  const s = S.setScript('\\Vendor\\', "Bob's task'; Remove-Item C: -Recurse; '", false);
  assert.match(s, /-TaskName 'Bob''s task''; Remove-Item C: -Recurse; '''/);
  assert.match(s, /if\(\$false\)/); assert.match(S.setScript('\\', 'x', true), /if\(\$true\)/);
  assert.throws(() => S.setScript('\\Microsoft\\', 'x', true), /Windows tasks/);
});

test('turns PowerShell failures into plain words', () => {
  assert.match(S.friendlyError('Access is denied. (0x80070005)'), /administrator/);
  assert.match(S.friendlyError('No MSFT_ScheduledTask objects found with property'), /no longer exists/);
  assert.equal(S.friendlyError('Something else'), 'Something else');
  assert.equal(S.friendlyError(''), 'Could not change the task');
});

test('the list script skips Windows tasks and prints JSON', () => {
  assert.match(S.LIST_SCRIPT, /-like '\\Microsoft\\\*'/); assert.match(S.LIST_SCRIPT, /ConvertTo-Json/);
});
