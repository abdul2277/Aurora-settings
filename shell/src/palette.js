'use strict';
// Aurora Launcher (Raycast-style) result building. Pure: takes the query and data sources,
// returns ranked, typed results. The window maps each result's `run` to an action.
// Works in Node (require) and in the sandboxed renderer (window.AuroraPalette).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./launcher'), require('./calc'), require('./tools'));
  else root.AuroraPalette = factory(root.AuroraLauncher, root.AuroraCalc, root.AuroraTools);
})(typeof self !== 'undefined' ? self : this, function (L, CALC, T) {
  // ---- Unit conversion: "10 km to mi", "72 f in c", "5 gb to mb" ----
  const UNITS = {
    length: { m: 1, km: 1000, cm: 0.01, mm: 0.001, mi: 1609.344, yd: 0.9144, ft: 0.3048, in: 0.0254 },
    mass: { kg: 1, g: 0.001, mg: 1e-6, lb: 0.45359237, oz: 0.028349523125, t: 1000 },
    data: { b: 1, kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3, tb: 1024 ** 4 },
    time: { s: 1, min: 60, h: 3600, d: 86400, wk: 604800 },
    volume: { l: 1, ml: 0.001, gal: 3.785411784, qt: 0.946352946, cup: 0.2365882365 },
    speed: { kmh: 1, mph: 1.609344, ms: 3.6, kn: 1.852 }
  };
  const ALIAS = { meter: 'm', meters: 'm', kilometer: 'km', kilometers: 'km', mile: 'mi', miles: 'mi', feet: 'ft', foot: 'ft', inch: 'in', inches: 'in',
    kilo: 'kg', kilos: 'kg', pound: 'lb', pounds: 'lb', lbs: 'lb', gram: 'g', grams: 'g', ounce: 'oz', ounces: 'oz', liter: 'l', liters: 'l', litre: 'l',
    sec: 's', secs: 's', seconds: 's', minutes: 'min', mins: 'min', hour: 'h', hours: 'h', hr: 'h', day: 'd', days: 'd', week: 'wk', weeks: 'wk',
    'km/h': 'kmh', kph: 'kmh', 'm/s': 'ms', knots: 'kn', celsius: 'c', fahrenheit: 'f', kelvin: 'k' };
  const unit = (u) => { const k = u.toLowerCase(); return ALIAS[k] || k; };
  function convert(query) {
    const m = /^\s*(-?\d+(?:\.\d+)?)\s*([a-z/]+)\s+(?:to|in|as)\s+([a-z/]+)\s*$/i.exec(String(query || ''));
    if (!m) return null;
    const v = Number(m[1]); const from = unit(m[2]); const to = unit(m[3]);
    const temp = { c: 1, f: 1, k: 1 };
    if (temp[from] && temp[to]) {
      const c = from === 'c' ? v : from === 'f' ? (v - 32) * 5 / 9 : v - 273.15;
      const r = to === 'c' ? c : to === 'f' ? c * 9 / 5 + 32 : c + 273.15;
      return { value: r, text: `${round(r)} ${to.toUpperCase()}` };
    }
    for (const table of Object.values(UNITS)) {
      if (table[from] && table[to]) { const r = (v * table[from]) / table[to]; return { value: r, text: `${round(r)} ${m[3]}` }; }
    }
    return null;
  }
  const round = (x) => String(Math.round(x * 1e6) / 1e6);

  // ---- Emoji (small built-in set; type "emoji heart") ----
  const EMOJI = [
    ['\u{1F600}', 'grin smile happy'], ['\u{1F602}', 'joy laugh tears'], ['\u{1F60D}', 'heart eyes love'], ['\u{1F914}', 'thinking hmm'],
    ['\u{1F62D}', 'sob cry'], ['\u{1F60E}', 'cool sunglasses'], ['\u{1F44D}', 'thumbs up yes ok'], ['\u{1F44E}', 'thumbs down no'],
    ['\u{1F64F}', 'pray thanks please'], ['\u{1F44F}', 'clap applause'], ['\u{1F525}', 'fire hot lit'], ['❤️', 'heart love red'],
    ['✅', 'check done yes'], ['❌', 'cross no wrong'], ['⭐', 'star favorite'], ['\u{1F389}', 'party tada celebrate'],
    ['\u{1F680}', 'rocket launch ship'], ['\u{1F4A1}', 'idea bulb light'], ['⚠️', 'warning caution'], ['\u{1F440}', 'eyes look'],
    ['\u{1F4AF}', 'hundred perfect'], ['\u{1F937}', 'shrug dunno'], ['\u{1F642}', 'slight smile'], ['\u{1F609}', 'wink'],
    ['\u{1F622}', 'sad cry tear'], ['\u{1F621}', 'angry mad'], ['\u{1F634}', 'sleep tired zzz'], ['\u{1F4AA}', 'muscle strong'],
    ['\u{1F308}', 'rainbow'], ['☀️', 'sun sunny'], ['\u{1F319}', 'moon night'], ['☕', 'coffee tea'],
    ['\u{1F355}', 'pizza food'], ['\u{1F382}', 'cake birthday'], ['\u{1F4BB}', 'laptop computer'], ['\u{1F41B}', 'bug'],
    ['\u{1F4DD}', 'memo note write'], ['\u{1F4CC}', 'pin pushpin'], ['\u{1F512}', 'lock secure'], ['\u{1F30D}', 'globe world earth']
  ];
  const searchEmoji = (q, limit = 8) => {
    const w = String(q || '').toLowerCase().trim();
    return EMOJI.filter(([, k]) => !w || k.split(' ').some((x) => x.startsWith(w))).slice(0, limit).map(([e, k]) => ({ emoji: e, name: k.split(' ')[0] }));
  };

  // ---- Result building ----
  // src: { apps, windows, commands, settings(q)=>[], files, clips, snippets, extensions, webSearch }
  const PREFIXES = { '>': 'commands', 'clip': 'clipboard', 'win': 'windows', 'emoji': 'emoji', 'snip': 'snippets' };
  function parseQuery(raw) {
    const q = String(raw || '');
    if (q.startsWith('>')) return { mode: 'commands', text: q.slice(1).trim() };
    const f = /^(find|script|link)\s+(.*)$/i.exec(q.trim());
    if (f) return { mode: f[1].toLowerCase(), text: f[2].trim() };
    const m = /^(clip|win|emoji|snip)(?:\s+(.*))?$/i.exec(q.trim());
    if (m) return { mode: PREFIXES[m[1].toLowerCase()], text: (m[2] || '').trim() };
    const kw = /^([a-z0-9_-]{1,20})\s+(.+)$/i.exec(q.trim());
    return { mode: 'all', text: q.trim(), keyword: kw ? kw[1].toLowerCase() : null, rest: kw ? kw[2] : '' };
  }
  const R = (kind, title, subtitle, run) => ({ kind, title, subtitle, run });

  function buildResults(raw, src, limit = 30) {
    const { mode, text, keyword, rest } = parseQuery(raw);
    const out = [];
    const windows = () => L.search((src.windows || []).map((w) => ({ ...w, name: w.title + ' ' + w.app })), text, 15)
      .map((w) => R('window', w.title, 'Switch to ' + w.app, { type: 'focus', pid: w.id }));
    const pinned = () => (src.pins || []).filter((c) => !text || c.toLowerCase().includes(text.toLowerCase())).slice(0, 20)
      .map((c) => R('pinned', c.replace(/\s+/g, ' ').slice(0, 100), 'Pinned clip \u00b7 Enter to copy', { type: 'copy', text: c }));
    const clips = () => (src.clips || []).filter((c) => !text || c.toLowerCase().includes(text.toLowerCase())).slice(0, 25)
      .map((c, i) => R('clip', c.replace(/\s+/g, ' ').slice(0, 100), 'Clipboard · Enter to copy', { type: 'copy', text: c, index: i }));
    const snippets = () => (src.snippets || []).filter((s) => !text || s.keyword.startsWith(text.toLowerCase()) || s.text.toLowerCase().includes(text.toLowerCase()))
      .map((s) => R('snippet', s.text.replace(/\s+/g, ' ').slice(0, 100), 'Snippet · ' + s.keyword, { type: 'copy', text: s.text, template: true }));
    const commands = () => T.searchCommands(src.commands || [], text, 20).map((c) => R('command', c.title, 'Command', { type: 'command', id: c.id }));
    const emoji = () => searchEmoji(text, 24).map((e) => R('emoji', e.emoji + '  ' + e.name, 'Emoji · Enter to copy', { type: 'copy', text: e.emoji }));

    const scripts = () => (src.scripts || []).filter((s) => !text || (s.title + ' ' + s.name + ' ' + s.keyword).toLowerCase().includes(text.toLowerCase()))
      .map((s) => R('script', s.title, 'Script \u00b7 ' + s.name, { type: 'script', name: s.name }));
    const links = () => (src.quickLinks || []).filter((l) => !text || (l.name + ' ' + l.keyword).toLowerCase().includes(text.toLowerCase()))
      .map((l) => R('link', l.name, l.keyword ? `Quick link \u00b7 type "${l.keyword} ..."` : 'Quick link', { type: 'link', name: l.name, query: '' }));
    if (mode === 'find') return text.length < 2 ? [R('info', 'Type at least 2 letters to search your files', 'Find files', { type: 'none' })] : [R('find', `Search your files for "${text}"`, 'Searches your user folder', { type: 'find', query: text }), ...(src.found || []).map((f) => R('file', f.name, f.path, { type: 'open-path', path: f.path }))];
    if (mode === 'script') return scripts();
    if (mode === 'link') return links();
    if (mode === 'windows') return windows();
    if (mode === 'clipboard') return [...pinned(), ...clips().filter((r) => !(src.pins || []).includes(r.run.text))];
    if (mode === 'snippets') return snippets();
    if (mode === 'commands') return commands();
    if (mode === 'emoji') return emoji();
    if (!text) {
      const hist = (src.history || []).map((h) => R(h.type === 'command' ? 'recent' : 'recent', h.title, h.type === 'command' ? 'Recent command' : 'Recent app', h.type === 'command' ? { type: 'command', id: h.id } : { type: 'launch', id: h.id }));
      const searches = (src.searchHistory || []).slice(0, 3).map((q) => R('search', q, 'Recent search \u00b7 Enter to search again', { type: 'fill', text: q }));
      return [...hist, ...searches, ...commands().slice(0, 6), ...(src.apps || []).slice(0, 6).map((a) => R('app', a.name, 'Application', { type: 'launch', id: a.id }))];
    }

    // Aliases: a short word that runs one target ("np" -> Notepad).
    const alias = src.aliases && src.aliases[text.toLowerCase()];
    if (alias) out.push(R('alias', `${text} \u2192 ${alias.replace(/^[a-z]+:/, '')}`, 'Alias', { type: 'target', target: alias }));
    // Keyword actions first: quick links, extension commands ("mdn fetch") and web searches ("gh aurora").
    if (keyword) {
      for (const l of src.quickLinks || []) if (l.keyword === keyword) out.push(R('link', `${l.name}: ${rest}`, 'Quick link', { type: 'link', name: l.name, query: rest }));
      for (const s of src.scripts || []) if (s.keyword === keyword) out.push(R('script', s.title, 'Script', { type: 'script', name: s.name }));
      for (const c of src.extensions || []) if (c.keyword === keyword) out.push(R('extension', c.title + ': ' + rest, c.source, { type: 'extension', id: c.id, query: rest }));
      const ws = src.webSearch && src.webSearch[keyword];
      if (ws) out.push(R('web', ws.title + ': ' + rest, 'Opens in your browser', { type: 'web', engine: keyword, query: rest }));
      for (const s of src.snippets || []) if (s.keyword === keyword) out.push(R('snippet', s.text.slice(0, 100), 'Snippet', { type: 'copy', text: s.text, template: true, query: rest }));
    }
    const calc = CALC.evaluate(text);
    if (calc) out.push(R('calc', '= ' + calc.text, 'Calculator · Enter to copy', { type: 'copy', text: calc.text }));
    const conv = convert(text);
    if (conv) out.push(R('calc', '= ' + conv.text, 'Converter · Enter to copy', { type: 'copy', text: round(conv.value) }));
    out.push(...L.search(src.apps || [], text, 8).map((a) => R('app', a.name, 'Application', { type: 'launch', id: a.id })));
    out.push(...windows().slice(0, 4));
    out.push(...commands().slice(0, 4));
    out.push(...scripts().slice(0, 3));
    out.push(...links().filter((l) => !l.run.query).slice(0, 3));
    out.push(...(src.extensions || []).filter((c) => c.title.toLowerCase().includes(text.toLowerCase())).slice(0, 4)
      .map((c) => R('extension', c.title, c.source, { type: 'extension', id: c.id, query: '' })));
    out.push(...(src.settings ? src.settings(text) : []).map((s) => R('setting', s.name, 'Windows Settings', { type: 'launch', id: s.id })));
    for (const s of snippets().slice(0, 3)) out.push(s);
    out.push(...(src.bookmarks || []).filter((b) => (b.name + ' ' + b.url).toLowerCase().includes(text.toLowerCase())).slice(0, 4)
      .map((b) => R('bookmark', b.name, b.url.replace(/^https:\/\//, ''), { type: 'bookmark', name: b.name })));
    for (const line of (src.searchNotes ? src.searchNotes(src.notes, text) : [])) out.push(R('note', line.slice(0, 100), 'Note · Enter to copy', { type: 'copy', text: line }));
    out.push(...L.search(src.files || [], text, 4).map((f) => R('file', f.name, 'Recent file', { type: 'launch', id: f.id })));
    if (src.webSearch && src.webSearch.web) out.push(R('web', 'Search the web for "' + text + '"', 'Opens in your browser', { type: 'web', engine: 'web', query: text }));
    return out.slice(0, limit);
  }
  return { convert, searchEmoji, parseQuery, buildResults, UNITS };
});
