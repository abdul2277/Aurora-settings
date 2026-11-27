'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const settings = require('../src/settings');
const B9 = require('../src/batch9');
const PRO = require('../src/pro');
const { normalizeAccelerator } = require('../src/snap-native');

test('layout: sanitising, dock bounds on every edge, floating bars, indicators, grouping', () => {
  assert.deepStrictEqual(B9.sanitizeLayout({ menuStyle: 'win95', iconSize: 'huge', dockPosition: 'left', labels: 'hover', floatingBar: 'yes' }),
    { ...B9.LAYOUT_DEFAULT, dockPosition: 'left', labels: 'hover' });
  const a = { x: 0, y: 0, width: 1920, height: 1040 };
  const bottom = B9.dockBounds(a, 'bottom', 4, 'medium'); assert.strictEqual(bottom.y + bottom.height, 1032); assert.strictEqual(bottom.x * 2 + bottom.width, 1920);
  const left = B9.dockBounds(a, 'left', 4); assert.strictEqual(left.x, 8); assert.ok(left.height > left.width);
  const right = B9.dockBounds(a, 'right', 4); assert.strictEqual(right.x + right.width, 1912);
  assert.strictEqual(B9.dockBounds(a, 'top', 2).y, 8);
  assert.ok(B9.dockBounds(a, 'bottom', 500).width <= 1904, 'never wider than the screen');
  assert.deepStrictEqual(B9.barRect(a, 44, false), { x: 0, y: 996, width: 1920, height: 44 });
  assert.deepStrictEqual(B9.barRect(a, 44, true), { x: 8, y: 988, width: 1904, height: 44 });
  const pins = [{ id: 'a', name: 'Visual Studio Code' }, { id: 'b', name: 'Spotify' }, { id: 'c', name: 'Notepad' }];
  assert.deepStrictEqual(B9.runningPins(pins, [{ app: 'Spotify' }, { app: 'notepad' }]), ['b', 'c']);
  const w = [{ id: 1, app: 'chrome', title: 'A' }, { id: 2, app: 'chrome', title: 'B' }, { id: 3, app: 'code', title: 'C' }];
  assert.strictEqual(B9.taskbarEntries(w, 'always').length, 2); assert.strictEqual(B9.taskbarEntries(w, 'never').length, 3);
  assert.deepStrictEqual(settings.sanitize({}).layout, B9.LAYOUT_DEFAULT, 'old settings files get the defaults');
});

test('quick links, aliases, command hotkeys, search history', () => {
  const q = B9.parseQuickLinkLines('gh | GitHub | https://github.com/search?q={query}\nbad | Bad | http://x.com\nGH | Dup | https://y.com\n | NoKey | https://z.com\nx | Evil | javascript:alert(1)');
  assert.deepStrictEqual(q, [{ keyword: 'gh', name: 'GitHub', url: 'https://github.com/search?q={query}' }, { keyword: '', name: 'NoKey', url: 'https://z.com' }]);
  assert.strictEqual(B9.fillQuery(q[0].url, 'a&b c'), 'https://github.com/search?q=a%26b%20c');
  assert.deepStrictEqual(B9.sanitizeAliases({ NP: 'app:notepad', dm: 'cmd:system:dark', bad: 'rm -rf', 'x y': 'app:a', s: 'script:clean.ps1' }), { np: 'app:notepad', dm: 'cmd:system:dark', s: 'script:clean.ps1' });
  assert.deepStrictEqual(B9.sanitizeCommandHotkeys({ 'ctrl+alt+1': 'app:notepad', 'A': 'app:x', 'Ctrl+Alt+2': 'evil' }, normalizeAccelerator), { 'Control+Alt+1': 'app:notepad' });
  let h = []; for (const s of ['a', 'notes', 'chrome', 'notes']) h = B9.pushSearch(h, s);
  assert.deepStrictEqual(h, ['notes', 'chrome']);
  assert.deepStrictEqual(B9.sanitizeSearchHistory(['x', 5, 'abc', 'abc']), ['abc']);
});

test('script commands: safe names, header parsing, trust store', () => {
  for (const ok of ['clean.ps1', 'My Tool (2).cmd', 'run.bat']) assert.ok(B9.safeScriptName(ok), ok);
  for (const bad of ['x.exe', '..\\x.ps1', 'a&b.cmd', '.hidden.ps1', 'a/b.ps1', 'x.ps1.txt']) assert.ok(!B9.safeScriptName(bad), bad);
  assert.deepStrictEqual(B9.parseScriptHeader('# @aurora title: Clean downloads\n# @aurora mode: output\n# @aurora keyword: cleandl\nGet-ChildItem', 'clean.ps1'), { title: 'Clean downloads', mode: 'output', keyword: 'cleandl' });
  assert.deepStrictEqual(B9.parseScriptHeader(':: @aurora title: Ping\n:: @aurora mode: weird', 'ping.cmd'), { title: 'Ping', mode: 'silent', keyword: '' });
  assert.deepStrictEqual(B9.parseScriptHeader('', 'x.bat'), { title: 'x', mode: 'silent', keyword: '' });
  const h = 'a'.repeat(64);
  assert.deepStrictEqual(B9.sanitizeTrusted({ 'a.ps1': h, 'b.exe': h, 'c.ps1': 'short' }), { 'a.ps1': h });
});

test('launcher results: find, scripts, quick links, aliases, window and system commands', () => {
  const P = require('../src/palette'); const T = require('../src/tools');
  const src = {
    apps: [{ id: 'notepad', name: 'Notepad' }], commands: T.commandList({ windowCommands: B9.WINDOW_COMMANDS }),
    scripts: [{ name: 'clean.ps1', title: 'Clean downloads', keyword: 'cleandl', mode: 'silent' }],
    quickLinks: [{ keyword: 'gh', name: 'GitHub', url: 'https://github.com/search?q={query}' }], aliases: { np: 'app:notepad' },
    found: [{ name: 'report.pdf', path: 'C:\\Users\\me\\report.pdf' }], searchHistory: ['chrome']
  };
  assert.strictEqual(P.buildResults('find rep', src)[0].run.type, 'find');
  assert.strictEqual(P.buildResults('find rep', src)[1].run.path, 'C:\\Users\\me\\report.pdf');
  assert.deepStrictEqual(P.buildResults('gh aurora', src)[0].run, { type: 'link', name: 'GitHub', query: 'aurora' });
  assert.deepStrictEqual(P.buildResults('np', src)[0].run, { type: 'target', target: 'app:notepad' });
  assert.strictEqual(P.parseQuery('script').mode, 'all', 'bare word is a normal search');
  assert.deepStrictEqual(P.buildResults('script clean', src)[0].run, { type: 'script', name: 'clean.ps1' });
  assert.ok(P.buildResults('> left half', src).some((r) => r.run.id === 'win:left'));
  assert.ok(P.buildResults('> recycle', src).some((r) => r.run.id === 'sys:recycle'));
  assert.ok(P.buildResults('> next display', src).some((r) => r.run.id === 'win:next-display'));
  assert.ok(P.buildResults('', src).some((r) => r.kind === 'search' && r.run.text === 'chrome'));
  const ids = src.commands.map((c) => c.id); assert.strictEqual(new Set(ids).size, ids.length, 'command ids are unique');
  for (const z of B9.WINDOW_COMMANDS.map((c) => c.id.slice(4))) assert.ok(require('../src/snap').isZone(z) || ['next-display', 'minimize-all'].includes(z), z);
});

test('start-up: defaults, modules, login item path, restart limit', () => {
  assert.deepStrictEqual(settings.sanitize({}).startup, B9.STARTUP_DEFAULT);
  const s = B9.sanitizeStartup({ withWindows: true, modules: { launcher: false, bogus: true } });
  assert.strictEqual(s.withWindows, true); assert.strictEqual(s.modules.launcher, false); assert.ok(!('bogus' in s.modules));
  assert.deepStrictEqual(B9.loginItem({ packaged: true, execPath: 'C:\\Temp\\x\\Aurora Shell.exe', portableExe: 'D:\\Apps\\Aurora-Shell-Portable.exe' }), { path: 'D:\\Apps\\Aurora-Shell-Portable.exe', args: ['--startup'] });
  assert.deepStrictEqual(B9.loginItem({ packaged: false, execPath: 'C:\\e\\electron.exe', appPath: 'C:\\src\\aurora-shell' }), { path: 'C:\\e\\electron.exe', args: ['C:\\src\\aurora-shell', '--startup'] });
  let h = []; let r;
  for (let i = 0; i < 3; i++) { r = B9.allowRestart(h, 1000 + i); h = r.history; assert.ok(r.ok); }
  assert.ok(!B9.allowRestart(h, 2000).ok, 'fourth crash within 5 minutes is not restarted');
  assert.ok(B9.allowRestart(h, 1000 + 400000).ok, 'allowed again later');
});

test('pro: AI config and requests never carry a key; responses parsed; base URLs restricted', () => {
  assert.deepStrictEqual(settings.sanitize({}).ai, PRO.AI_DEFAULT); assert.strictEqual(PRO.AI_DEFAULT.enabled, false);
  for (const ok of ['https://api.openai.com/v1', 'http://localhost:11434', 'http://127.0.0.1:1234/v1']) assert.ok(PRO.validBaseUrl(ok), ok);
  for (const bad of ['http://example.com', 'file:///C:/x', 'https://user:pass@x.com', 'javascript:alert(1)', 'not a url']) assert.ok(!PRO.validBaseUrl(bad), bad);
  const c = PRO.sanitizeAi({ enabled: true, baseUrl: 'http://evil.com', model: 'gpt; rm', apiKey: 'sk-SHOULD-NOT-STAY' });
  assert.strictEqual(c.baseUrl, 'https://api.openai.com/v1'); assert.strictEqual(c.model, 'gpt-4o-mini'); assert.ok(!('apiKey' in c));
  assert.ok(!JSON.stringify(settings.sanitize({ ai: { apiKey: 'sk-x' }, apiKey: 'sk-y' })).includes('sk-'), 'no key ever lands in settings');
  const r = PRO.buildAiRequest({ enabled: true }, 'hello', 'translate');
  assert.strictEqual(r.url, 'https://api.openai.com/v1/chat/completions'); assert.strictEqual(r.needsKey, true);
  assert.match(r.body.messages[0].content, /Translate/); assert.ok(!JSON.stringify(r).includes('Bearer'));
  const o = PRO.buildAiRequest({ enabled: true, provider: 'ollama' }, 'hi');
  assert.strictEqual(o.url, 'http://localhost:11434/api/chat'); assert.strictEqual(o.needsKey, false);
  assert.throws(() => PRO.buildAiRequest({}, '   '));
  assert.strictEqual(PRO.parseAiResponse({ choices: [{ message: { content: ' hi ' } }] }, 'openai'), 'hi');
  assert.strictEqual(PRO.parseAiResponse({ message: { content: 'yo' } }, 'ollama'), 'yo');
  assert.throws(() => PRO.parseAiResponse({ error: { message: 'bad key' } }, 'openai'), /bad key/);
});

test('pro: library export/import merges; sync payload skips private and per-machine data', () => {
  const cur = settings.sanitize({ snippets: [{ keyword: 'sig', text: 'A' }], quickLinks: [{ keyword: 'gh', name: 'GitHub', url: 'https://github.com' }], aliases: { np: 'app:notepad' } });
  const lib = PRO.exportLibrary(cur); assert.match(lib, /"format": "aurora-library"/);
  const incoming = JSON.stringify({ format: 'aurora-library', version: 1, snippets: [{ keyword: 'bye', text: 'B' }], aliases: { dm: 'cmd:system:dark' } });
  const merged = settings.sanitize({ ...cur, ...PRO.importLibrary(incoming, cur) });
  assert.deepStrictEqual(merged.snippets.map((s) => s.keyword).sort(), ['bye', 'sig']);
  assert.deepStrictEqual(merged.aliases, { np: 'app:notepad', dm: 'cmd:system:dark' });
  assert.strictEqual(merged.quickLinks.length, 1, 'existing quick links kept');
  assert.throws(() => PRO.importLibrary('{"format":"x"}', cur), /Not an Aurora library/);
  const full = settings.sanitize({ notes: 'n', trustedScripts: { 'a.ps1': 'a'.repeat(64) }, startup: { withWindows: true } });
  const payload = PRO.syncPayload(full, 5);
  const back = PRO.parseSync(payload);
  assert.strictEqual(back.at, 5); assert.strictEqual(back.settings.notes, 'n');
  for (const k of PRO.SYNC_SKIP) assert.ok(!(k in back.settings), k);
  assert.throws(() => PRO.parseSync('{"format":"aurora-backup"}'), /Not an Aurora sync/);
  const s = PRO.sanitizeSync({ enabled: true, folder: '\\\\srv\\share' }, require('../src/files').checkPath);
  assert.deepStrictEqual(s, { enabled: false, folder: '', lastPush: 0 });
});

test('limits raised: notes, clipboard; docs and store present; pages load batch9', () => {
  assert.ok(settings.MAX_NOTES >= 100000); assert.ok(require('../src/services').CLIP_MAX >= 1000);
  const store = require('../src/system-tools').PLUGIN_SAMPLES;
  assert.ok(store.length >= 8 && store.every((p) => p.category));
  const ext = require('../src/extensions');
  for (const p of store) assert.strictEqual(ext.parseExtension(JSON.stringify(p.doc), p.file).commands.length, p.doc.commands.length, p.name);
  assert.ok(B9.storeSearch(store.map((p) => ({ ...p })), 'amazon', 'all').length === 1);
  assert.ok(fs.readFileSync(path.join(__dirname, '..', 'docs', 'EXTENSIONS.md'), 'utf8').includes('@aurora title'));
  for (const page of ['launcher.html', 'dock.html', 'index.html']) assert.match(fs.readFileSync(path.join(__dirname, '..', 'src', page), 'utf8'), /batch9\.js/, page);
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.ok(pkg.build.files.includes('docs/**/*'));
});
