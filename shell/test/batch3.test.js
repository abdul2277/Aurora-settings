'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const settings = require('../src/settings');

test('system-native: volume scripts take only integers 0-100 / booleans; parse output', () => {
  const s = require('../src/system-native');
  assert.match(s.volumeSetScript(42), /\[AuroraAudio\]::Set\(42\)/);
  for (const bad of [-1, 101, 4.5, '50', '1); calc', NaN]) assert.throws(() => s.volumeSetScript(bad), String(bad));
  assert.match(s.muteScript(true), /Mute\(\$true\)/); assert.throws(() => s.muteScript('yes'));
  assert.ok(!/\n/.test(s.volumeGetScript()), 'script must be one line for the command line');
  assert.ok(!/'.*'.*'/.test(s.volumeGetScript().replace(/Add-Type -TypeDefinition '[^']*'/, '')), 'C# must not contain single quotes');
  assert.deepStrictEqual(s.parseVolume('50,0\r\n'), { volume: 50, muted: false });
  assert.deepStrictEqual(s.parseVolume('7,1'), { volume: 7, muted: true });
  for (const bad of ['', 'error', '101,0', '5,2']) assert.strictEqual(s.parseVolume(bad), null, bad);
});

test('system-native: desktop actions are allowlisted key presses; theme mode args are fixed', () => {
  const s = require('../src/system-native');
  assert.match(s.desktopScript('next'), /keybd_event\(91,0,0.*keybd_event\(17,0,0.*keybd_event\(39,0,0/);
  assert.match(s.desktopScript('snip'), /keybd_event\(83,0,0/);
  for (const bad of ['format', '__proto__', '', 1]) assert.throws(() => s.desktopScript(bad));
  const args = s.themeModeArgs(true);
  assert.strictEqual(args.length, 2); assert.ok(args.every((a) => a[0] === 'add' && a.includes('/d') && a[a.indexOf('/d') + 1] === '0'));
  assert.strictEqual(s.themeModeArgs(false)[0][s.themeModeArgs(false)[0].indexOf('/d') + 1], '1');
  assert.throws(() => s.themeModeArgs('dark'));
});

test('tools: durations parse and format; stopwatch; command search', () => {
  const t = require('../src/tools');
  assert.strictEqual(t.parseDuration('90'), 90000); assert.strictEqual(t.parseDuration('5m'), 300000);
  assert.strictEqual(t.parseDuration('1h30m'), 5400000); assert.strictEqual(t.parseDuration('2:30'), 150000);
  assert.strictEqual(t.parseDuration('1:00:00'), 3600000);
  for (const bad of ['', '0', 'abc', '2:75', '25h', '-5']) assert.strictEqual(t.parseDuration(bad), null, bad);
  assert.strictEqual(t.formatDuration(3723456), '1:02:03'); assert.strictEqual(t.formatDuration(65432, true), '01:05.4');
  let s = t.stopwatch.create(); s = t.stopwatch.toggle(s, 1000); assert.strictEqual(t.stopwatch.now(s, 3500), 2500);
  s = t.stopwatch.lap(s, 4000); s = t.stopwatch.toggle(s, 5000); assert.strictEqual(t.stopwatch.now(s, 99999), 4000);
  assert.deepStrictEqual(s.laps, [3000]); assert.strictEqual(t.remaining(100, 150), 0);
  const cmds = t.commandList({ presets: ['forest'] });
  assert.ok(t.searchCommands(cmds, 'dark mode').some((c) => c.id === 'system:dark'));
  assert.ok(t.searchCommands(cmds, 'theme forest').some((c) => c.id === 'theme:forest'));
  assert.strictEqual(new Set(cmds.map((c) => c.id)).size, cmds.length);
});

test('services: clipboard history, weather parsing, previews, bars', () => {
  const s = require('../src/services');
  let l = []; for (const t of ['a', 'b', 'a', '  ', '', 'x'.repeat(s.CLIP_MAX_CHARS + 1)]) l = s.pushClip(l, t);
  assert.deepStrictEqual(l, ['a', 'b']);
  assert.strictEqual(s.pushClip(Array.from({ length: s.CLIP_MAX + 5 }, (_, i) => 't' + i), 'new').length, s.CLIP_MAX);
  assert.strictEqual(s.clipPreview('a\n\n b', 80), 'a b');
  assert.match(s.geocodeUrl('São Paulo'), /^https:\/\/geocoding-api\.open-meteo\.com\/.*name=S%C3%A3o%20Paulo$/);
  for (const bad of ['', 'x', 'a&b=c', '<script>', 'x'.repeat(61)]) assert.throws(() => s.geocodeUrl(bad), bad);
  assert.deepStrictEqual(s.parseGeocode({ results: [{ name: 'Riyadh', country: 'Saudi Arabia', latitude: 24.69, longitude: 46.72 }] }), { name: 'Riyadh', country: 'Saudi Arabia', lat: 24.69, lon: 46.72 });
  assert.strictEqual(s.parseGeocode({}), null);
  assert.match(s.forecastUrl(24.69, 46.72, 'f'), /latitude=24\.690&longitude=46\.720.*temperature_unit=fahrenheit/);
  assert.throws(() => s.forecastUrl(200, 0));
  assert.deepStrictEqual(s.parseForecast({ current: { temperature_2m: 21.6, weather_code: 3, wind_speed_10m: 9.4 }, daily: { temperature_2m_max: [25.2], temperature_2m_min: [14.9] } }),
    { temp: 22, unit: 'C', text: 'Overcast', wind: 9, high: 25, low: 15 });
  assert.strictEqual(s.parseForecast({}), null); assert.strictEqual(s.weatherText(1234), 'Unknown');
  const src = [{ name: 'Inbox - Mail' }, { name: 'notes.txt - Notepad' }];
  assert.strictEqual(s.matchPreview(src, 'notes.txt - Notepad').name, 'notes.txt - Notepad');
  assert.strictEqual(s.matchPreview(src, 'nothing'), null); assert.strictEqual(s.matchPreview(null, 'x'), null);
  const d1 = { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1040 } };
  const d2 = { id: 2, bounds: { x: 1920, y: 0, width: 1280, height: 1024 }, workArea: { x: 1920, y: 0, width: 1280, height: 1024 } };
  assert.deepStrictEqual(s.barsFor([d1, d2], 1, true), [{ id: 2, bounds: { x: 1920, y: 980, width: 1280, height: 44 } }]);
  assert.deepStrictEqual(s.barsFor([d1, d2], 1, false), []);
  assert.ok(s.onDisplay({ bounds: { x: 2000, y: 10, width: 100, height: 100 } }, d2)); assert.ok(!s.onDisplay({}, d2));
});

test('extensions: JSON-only commands with safe actions; snippets; templates', () => {
  const e = require('../src/extensions');
  const good = JSON.stringify({ name: 'Dev', commands: [
    { title: 'MDN', keyword: 'mdn', action: { type: 'url', url: 'https://developer.mozilla.org/search?q={query}' } },
    { title: 'Sig', action: { type: 'copy', text: 'Thanks, {date}' } },
    { title: 'Pad', action: { type: 'app', id: 'notepad' } },
    { title: 'Disp', action: { type: 'setting', id: 'settings-display' } },
    { title: 'Bad url', action: { type: 'url', url: 'http://x.com' } },
    { title: 'JS url', action: { type: 'url', url: 'javascript:alert(1)' } },
    { title: 'File url', action: { type: 'url', url: 'file:///C:/Windows/System32/calc.exe' } },
    { title: 'Run', action: { type: 'exec', cmd: 'calc' } },
    { title: 'Path app', action: { type: 'app', id: 'C:\\x.exe' } },
    { title: 'Fake setting', action: { type: 'setting', id: 'notepad' } }
  ] });
  const x = e.parseExtension(good, 'dev.json');
  assert.deepStrictEqual(x.commands.map((c) => c.title), ['MDN', 'Sig', 'Pad', 'Disp']);
  assert.strictEqual(x.commands[0].keyword, 'mdn'); assert.strictEqual(x.commands[0].id, 'ext:Dev:0');
  assert.throws(() => e.parseExtension('{', 'a.json'), /not valid JSON/);
  assert.throws(() => e.parseExtension('{"name":"x"}', 'a.json'), /commands/);
  assert.throws(() => e.parseExtension('x'.repeat(e.MAX_FILE + 1)), /too large/);
  const now = new Date(2026, 10, 27, 9, 5);
  assert.strictEqual(e.fillTemplate('{date} {time} {query}', { query: 'a b', now }), '2026-11-27 09:05 a b');
  assert.strictEqual(e.fillTemplate('https://x/?q={query}', { query: 'a&b c', url: true, now }), 'https://x/?q=a%26b%20c');
  assert.deepStrictEqual(e.sanitizeSnippets([{ keyword: 'Sig', text: 'Best' }, { keyword: 'sig', text: 'dup' }, { keyword: 'bad key', text: 'x' }, { keyword: 'e', text: '' }]), [{ keyword: 'sig', text: 'Best' }]);
  assert.ok(Object.values(e.WEB_SEARCH).every((w) => w.url.startsWith('https://') && w.url.includes('{query}')));
});

test('palette: results for calculator, converter, emoji, prefixes, keywords, windows, web', () => {
  const p = require('../src/palette'); const t = require('../src/tools'); const sl = require('../src/settings-links');
  const src = {
    apps: [{ id: 'notepad', name: 'Notepad' }, { id: 'app-1', name: 'Visual Studio Code' }],
    windows: [{ id: 42, app: 'Code', title: 'main.js - aurora' }],
    commands: t.commandList({}), settings: (q) => sl.searchSettings(q, 3), files: [{ id: 'file-1', name: 'report.docx', kind: 'file' }],
    clips: ['hello world', 'secret'], snippets: [{ keyword: 'sig', text: 'Regards, {date}' }],
    extensions: [{ id: 'ext:Dev:0', title: 'MDN', keyword: 'mdn', source: 'Dev' }],
    webSearch: require('../src/extensions').WEB_SEARCH
  };
  const first = (q) => p.buildResults(q, src)[0];
  assert.deepStrictEqual(first('2+3*4').run, { type: 'copy', text: '14' });
  assert.strictEqual(first('10 km to mi').title, '= 6.213712 mi');
  assert.strictEqual(first('100 c to f').title, '= 212 F');
  assert.strictEqual(first('1 gb in mb').title, '= 1024 mb');
  assert.strictEqual(p.convert('5 km to kg'), null);
  assert.strictEqual(first('note').run.id, 'notepad');
  assert.strictEqual(first('> dark mode').run.id, 'system:dark');
  assert.strictEqual(first('emoji fire').run.text, '\u{1F525}');
  assert.deepStrictEqual(p.buildResults('clip hello', src).map((r) => r.run.text), ['hello world']);
  assert.strictEqual(first('win aurora').run.pid, 42);
  assert.deepStrictEqual(first('mdn fetch').run, { type: 'extension', id: 'ext:Dev:0', query: 'fetch' });
  assert.deepStrictEqual(first('gh aurora shell').run, { type: 'web', engine: 'gh', query: 'aurora shell' });
  assert.strictEqual(first('sig').kind !== undefined, true);
  assert.ok(p.buildResults('sig', src).some((r) => r.kind === 'snippet'));
  assert.ok(p.buildResults('blue', src).some((r) => r.kind === 'setting'));
  assert.ok(p.buildResults('report', src).some((r) => r.kind === 'file'));
  const last = p.buildResults('zzzz qqq', src).pop(); assert.strictEqual(last.run.type, 'web');
  assert.ok(p.buildResults('', src).length > 0);
  assert.strictEqual(p.parseQuery('>x').mode, 'commands');
});

test('files: path checks, safe names, listing, sort, sizes, crumbs, search, unique names', () => {
  const f = require('../src/files');
  assert.strictEqual(f.checkPath('C:\\Users\\me\\..\\x'), 'C:\\Users\\x');
  assert.strictEqual(f.checkPath('c:/temp/a'), 'c:\\temp\\a');
  for (const bad of ['\\\\server\\share', '\\\\?\\C:\\x', '\\\\.\\PhysicalDrive0', 'relative\\x', '', null, 'C:\\a\0b']) assert.strictEqual(f.checkPath(bad), null, String(bad));
  for (const ok of ['a.txt', 'My Folder', 'x (2).png']) assert.ok(f.isSafeName(ok), ok);
  for (const bad of ['', '..', 'a/b', 'a\\b', 'con', 'NUL.txt', 'x?', 'trail.', 'trail ', 'a:b']) assert.ok(!f.isSafeName(bad), bad);
  assert.ok(f.isInside('C:\\a\\b', 'C:\\a')); assert.ok(!f.isInside('C:\\ab', 'C:\\a')); assert.ok(f.isInside('c:\\A', 'C:\\a\\'));
  const qa = f.quickAccess({ USERPROFILE: 'C:\\Users\\me' }, (p) => p !== 'C:\\Users\\me\\Music' && /^(C:|C:\\Users)/.test(p));
  assert.deepStrictEqual(qa.map((q) => q.name), ['Home', 'Desktop', 'Documents', 'Downloads', 'Pictures', 'Videos', 'C:']);
  const tree = { 'C:\\d': [['b.txt', 0, 10, 5], ['A', 1], ['desktop.ini', 0], ['a10.txt', 0, 30, 1], ['a2.txt', 0, 20, 2000]], 'C:\\d\\A': [['deep-b.md', 0]] };
  const fake = {
    readdirSync: (d) => { if (!tree[d]) throw new Error('ENOENT'); return tree[d].map(([n, dir]) => ({ name: n, isDirectory: () => !!dir })); },
    statSync: (p) => { for (const [d, es] of Object.entries(tree)) for (const [n, , m, s] of es) if (d + '\\' + n === p) return { size: s || 0, mtimeMs: m || 0 }; return { size: 0, mtimeMs: 0 }; }
  };
  assert.deepStrictEqual(f.listDir('C:\\d', fake).map((e) => e.name), ['A', 'a2.txt', 'a10.txt', 'b.txt']);
  assert.deepStrictEqual(f.sortEntries(f.listDir('C:\\d', fake), 'size').map((e) => e.name), ['A', 'a2.txt', 'b.txt', 'a10.txt']);
  assert.deepStrictEqual(f.searchTree('C:\\d', 'b', fake).map((e) => e.name).sort(), ['b.txt', 'deep-b.md']);
  assert.deepStrictEqual(f.searchTree('C:\\d', '', fake), []);
  assert.strictEqual(f.formatSize(0), '0 B'); assert.strictEqual(f.formatSize(1536), '1.5 KB'); assert.strictEqual(f.formatSize(5 * 1024 ** 3), '5.0 GB');
  assert.deepStrictEqual(f.breadcrumbs('C:\\Users\\me').map((b) => b.path), ['C:\\', 'C:\\Users', 'C:\\Users\\me']);
  assert.strictEqual(f.parentOf('C:\\a\\b'), 'C:\\a'); assert.strictEqual(f.parentOf('C:\\'), null);
  assert.strictEqual(f.uniqueName('a.txt', new Set(['a.txt', 'a (2).txt'])), 'a (3).txt');
  assert.strictEqual(f.uniqueName('new', new Set()), 'new');
});

test('settings: batch 3 fields are sanitised', () => {
  const s = settings.sanitize({ clipboardHistory: 'yes', snippets: [{ keyword: 'hi', text: 'Hello' }, 5], weather: { enabled: true, city: '<x>', unit: 'k' },
    barsOnAllDisplays: true, fileFavorites: ['C:\\Users', '\\\\srv\\x', 'C:\\Users', 'rel'] });
  assert.strictEqual(s.clipboardHistory, false);
  assert.deepStrictEqual(s.snippets, [{ keyword: 'hi', text: 'Hello' }]);
  assert.deepStrictEqual(s.weather, { enabled: true, city: '', unit: 'c' });
  assert.strictEqual(s.barsOnAllDisplays, true);
  assert.deepStrictEqual(s.fileFavorites, ['C:\\Users']);
});

test('renderer batch-3 scripts load in a browser-like global', () => {
  const vm = require('vm');
  const sandbox = { self: {} }; vm.createContext(sandbox);
  for (const f of ['launcher.js', 'calc.js', 'tools.js', 'settings-links.js', 'palette.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8'), sandbox);
  assert.strictEqual(sandbox.self.AuroraPalette.buildResults('1+1', { apps: [] })[0].title, '= 2');
});
