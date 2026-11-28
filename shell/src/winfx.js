'use strict';
// Batch 11: effects on other apps' windows, Windows look tweaks, schedules and per-app volume rules.
// Everything is opt-in and reversible. Original code; no third-party code.
//  - A long-running helper applies per-app window rules (opacity, always on top, corners, border colour, backdrop,
//    dark title bar) and an accent border on the active window. It remembers each window's original values and puts
//    them back when a rule is removed, when told to quit, or when Aurora goes away (its input closes).
//  - Windows look tweaks are a fixed allowlist of per-user (HKCU) values. The original value is saved before the first
//    change so it can be restored exactly, including "was not set".
const HEX6 = /^#[0-9a-f]{6}$/i;
const APP = /^[a-z0-9._ -]{1,60}$/;

// ---------- Window rules ----------
const CORNERS = { default: 0, square: 1, round: 2, small: 3 };
const BACKDROPS = { default: 0, none: 1, mica: 2, acrylic: 3, tabbed: 4 };
function sanitizeFxRule(r) {
  if (!r || typeof r.app !== 'string') return null;
  const app = r.app.trim().toLowerCase().replace(/\.exe$/, '');
  if (!APP.test(app)) return null;
  const rule = {
    app,
    opacity: Number.isInteger(r.opacity) && r.opacity >= 20 && r.opacity <= 100 ? r.opacity : 100,
    topmost: r.topmost === true,
    corners: Object.prototype.hasOwnProperty.call(CORNERS, r.corners) ? r.corners : 'default',
    border: r.border === 'none' || r.border === 'default' || (typeof r.border === 'string' && HEX6.test(r.border)) ? r.border.toLowerCase() : 'default',
    backdrop: Object.prototype.hasOwnProperty.call(BACKDROPS, r.backdrop) ? r.backdrop : 'default',
    dark: r.dark === true
  };
  const changes = rule.opacity !== 100 || rule.topmost || rule.corners !== 'default' || rule.border !== 'default' || rule.backdrop !== 'default' || rule.dark;
  return changes ? rule : null;
}
const FX_DEFAULT = { enabled: false, rules: [], accentBorder: false, accentColor: '', focusFollowsMouse: false, animations: 'default', gap: 8 };
function sanitizeFx(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const seen = new Set(); const rules = [];
  for (const x of Array.isArray(r.rules) ? r.rules : []) { const c = sanitizeFxRule(x); if (c && !seen.has(c.app) && rules.length < 40) { seen.add(c.app); rules.push(c); } }
  return {
    enabled: r.enabled === true, rules,
    accentBorder: r.accentBorder === true,
    accentColor: typeof r.accentColor === 'string' && HEX6.test(r.accentColor) ? r.accentColor.toLowerCase() : '',
    focusFollowsMouse: r.focusFollowsMouse === true,
    animations: ['default', 'off', 'on'].includes(r.animations) ? r.animations : 'default',
    gap: Number.isInteger(r.gap) && r.gap >= 0 && r.gap <= 48 ? r.gap : 8
  };
}
// "notepad = opacity 85, top, corners round, border #38e1d6, backdrop mica, dark"
function parseFxLines(text) {
  const out = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = /^\s*([^=]+?)\s*=\s*(.+)$/.exec(line); if (!m) continue;
    const r = { app: m[1] };
    for (const part of m[2].split(',').map((p) => p.trim().toLowerCase())) {
      let x;
      if ((x = /^opacity\s+(\d{1,3})%?$/.exec(part))) r.opacity = Number(x[1]);
      else if (part === 'top' || part === 'on top') r.topmost = true;
      else if ((x = /^corners?\s+(default|square|round|small)$/.exec(part))) r.corners = x[1];
      else if ((x = /^border\s+(none|default|#[0-9a-f]{6})$/.exec(part))) r.border = x[1];
      else if ((x = /^backdrop\s+(default|none|mica|acrylic|tabbed)$/.exec(part))) r.backdrop = x[1];
      else if (part === 'dark') r.dark = true;
    }
    const c = sanitizeFxRule(r); if (c) out.push(c);
  }
  return out;
}
const fxRuleText = (r) => `${r.app} = ` + [r.opacity !== 100 && `opacity ${r.opacity}`, r.topmost && 'top', r.corners !== 'default' && `corners ${r.corners}`, r.border !== 'default' && `border ${r.border}`, r.backdrop !== 'default' && `backdrop ${r.backdrop}`, r.dark && 'dark'].filter(Boolean).join(', ');
// COLORREF is 0x00BBGGRR. Special values: -1 leave default, -2 no border.
const colorref = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return (b << 16) + (g << 8) + r; };
const borderCode = (b) => (b === 'none' ? -2 : b === 'default' ? -1 : colorref(b));
// Helper protocol, one rule per line, integers and a checked app name only:
//   R <app> <alpha 51-255> <topmost 0|1> <corner 0-3> <border> <backdrop 0-4> <dark 0|1>
//   A <0|1> <colorref>     accent border on the active window
//   GO                     apply this set (replaces the previous one)
function fxLines(fx) {
  const f = sanitizeFx(fx); const lines = [];
  if (f.enabled) for (const r of f.rules) {
    if (/\s/.test(r.app)) continue;                         // process names have no spaces
    lines.push(`R ${r.app} ${Math.round((r.opacity / 100) * 255)} ${r.topmost ? 1 : 0} ${CORNERS[r.corners]} ${borderCode(r.border)} ${BACKDROPS[r.backdrop]} ${r.dark ? 1 : 0}`);
  }
  lines.push(`A ${f.enabled && f.accentBorder && f.accentColor ? 1 : 0} ${f.accentColor ? colorref(f.accentColor) : 0}`);
  lines.push('GO');
  return lines;
}

const FX_CS = [
  'using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text; using System.Threading; using System.Diagnostics;',
  'public static class AuroraFx {',
  '  delegate bool EnumProc(IntPtr h, IntPtr l);',
  '  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc p, IntPtr l);',
  '  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);',
  '  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);',
  '  [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr h);',
  '  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);',
  '  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();',
  '  [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] static extern IntPtr GetLong(IntPtr h, int i);',
  '  [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")] static extern IntPtr SetLong(IntPtr h, int i, IntPtr v);',
  '  [DllImport("user32.dll")] static extern bool SetLayeredWindowAttributes(IntPtr h, uint k, byte a, uint f);',
  '  [DllImport("user32.dll")] static extern bool GetLayeredWindowAttributes(IntPtr h, out uint k, out byte a, out uint f);',
  '  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int hh, uint f);',
  '  [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int a, ref int v, int s);',
  '  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int s);',
  '  class Rule { public int Alpha, Top, Corner, Border, Backdrop, Dark; }',
  '  class Orig { public bool AddedLayered; public byte Alpha = 255; public bool WasTop; public int Corner, Backdrop, Dark; public bool HasCorner, HasBackdrop, HasDark; public string Sig; }',
  '  static Dictionary<string, Rule> rules = new Dictionary<string, Rule>(); static Dictionary<IntPtr, Orig> touched = new Dictionary<IntPtr, Orig>();',
  '  static Dictionary<uint, string> names = new Dictionary<uint, string>(); static bool accentOn = false; static int accentColor = 0; static IntPtr lastFg = IntPtr.Zero;',
  '  static object gate = new object(); static volatile bool stop = false;',
  '  static string Name(IntPtr h) { uint pid; GetWindowThreadProcessId(h, out pid); string n; if (names.TryGetValue(pid, out n)) return n; try { n = Process.GetProcessById((int)pid).ProcessName.ToLowerInvariant(); } catch { n = ""; } names[pid] = n; return n; }',
  '  static void SetI(IntPtr h, int a, int v) { DwmSetWindowAttribute(h, a, ref v, 4); }',
  '  static Orig Remember(IntPtr h) { Orig o; if (touched.TryGetValue(h, out o)) return o; o = new Orig(); long ex = GetLong(h, -20).ToInt64(); o.WasTop = (ex & 0x8) != 0;',
  '    if ((ex & 0x80000) != 0) { uint k, f; byte a; if (GetLayeredWindowAttributes(h, out k, out a, out f) && (f & 2) != 0) o.Alpha = a; } else o.AddedLayered = true;',
  '    int v; o.HasCorner = DwmGetWindowAttribute(h, 33, out v, 4) == 0; o.Corner = v; o.HasBackdrop = DwmGetWindowAttribute(h, 38, out v, 4) == 0; o.Backdrop = v; o.HasDark = DwmGetWindowAttribute(h, 20, out v, 4) == 0; o.Dark = v;',
  '    touched[h] = o; return o; }',
  '  static void ApplyRule(IntPtr h, Rule r) { var o = Remember(h); string sig = r.Alpha + "," + r.Top + "," + r.Corner + "," + r.Border + "," + r.Backdrop + "," + r.Dark; if (o.Sig == sig) return; o.Sig = sig;',
  '    if (r.Alpha < 255) { long ex = GetLong(h, -20).ToInt64(); SetLong(h, -20, (IntPtr)(ex | 0x80000)); SetLayeredWindowAttributes(h, 0, (byte)r.Alpha, 2); } else RestoreAlpha(h, o);',
  '    if (r.Top == 1) SetWindowPos(h, (IntPtr)(-1), 0, 0, 0, 0, 0x13); else if (!o.WasTop) SetWindowPos(h, (IntPtr)(-2), 0, 0, 0, 0, 0x13);',
  '    if (r.Corner != 0) SetI(h, 33, r.Corner); else if (o.HasCorner) SetI(h, 33, o.Corner);',
  '    if (r.Border != -1) SetI(h, 34, r.Border == -2 ? unchecked((int)0xFFFFFFFE) : r.Border); else if (!(accentOn && h == lastFg)) SetI(h, 34, unchecked((int)0xFFFFFFFF));',
  '    if (r.Backdrop != 0) SetI(h, 38, r.Backdrop); else if (o.HasBackdrop) SetI(h, 38, o.Backdrop);',
  '    if (r.Dark == 1) SetI(h, 20, 1); else if (o.HasDark) SetI(h, 20, o.Dark); }',
  '  static void RestoreAlpha(IntPtr h, Orig o) { if (o.AddedLayered) { SetLayeredWindowAttributes(h, 0, 255, 2); long ex = GetLong(h, -20).ToInt64(); SetLong(h, -20, (IntPtr)(ex & ~0x80000L)); } else SetLayeredWindowAttributes(h, 0, o.Alpha, 2); }',
  '  static void Restore(IntPtr h, Orig o) { if (!IsWindow(h)) return; RestoreAlpha(h, o); if (!o.WasTop) SetWindowPos(h, (IntPtr)(-2), 0, 0, 0, 0, 0x13);',
  '    if (o.HasCorner) SetI(h, 33, o.Corner); SetI(h, 34, unchecked((int)0xFFFFFFFF)); if (o.HasBackdrop) SetI(h, 38, o.Backdrop); if (o.HasDark) SetI(h, 20, o.Dark); }',
  '  static void Tick() { lock (gate) { var seen = new HashSet<IntPtr>();',
  '    EnumWindows((h, l) => { if (!IsWindowVisible(h) || GetWindowTextLength(h) == 0) return true; string n = Name(h); Rule r; if (n.Length > 0 && rules.TryGetValue(n, out r)) { ApplyRule(h, r); seen.Add(h); } return true; }, IntPtr.Zero);',
  '    var gone = new List<IntPtr>(); foreach (var kv in touched) if (!seen.Contains(kv.Key)) { Restore(kv.Key, kv.Value); gone.Add(kv.Key); } foreach (var g in gone) touched.Remove(g);',
  '    IntPtr fg = GetForegroundWindow(); if (fg != lastFg) { if (lastFg != IntPtr.Zero && IsWindow(lastFg)) { Rule r; Orig o; if (!(touched.TryGetValue(lastFg, out o) && rules.TryGetValue(Name(lastFg), out r) && r.Border != -1)) SetI(lastFg, 34, unchecked((int)0xFFFFFFFF)); } lastFg = fg; }',
  '    if (accentOn && fg != IntPtr.Zero) { Rule r; if (!(rules.TryGetValue(Name(fg), out r) && r.Border != -1)) SetI(fg, 34, accentColor); } } }',
  '  public static void Run() { var t = new Thread(() => { while (!stop) { try { Tick(); } catch { } Thread.Sleep(700); } }); t.IsBackground = true; t.Start();',
  '    var pending = new Dictionary<string, Rule>(); bool pAccent = false; int pColor = 0; string line;',
  '    while ((line = Console.ReadLine()) != null) { var p = line.Trim().Split(\' \'); if (p[0] == "quit") break;',
  '      if (p[0] == "R" && p.Length == 8) { var r = new Rule(); int[] v = new int[6]; bool ok = true; for (int i = 0; i < 6; i++) ok &= int.TryParse(p[i + 2], out v[i]);',
  '        if (ok && v[0] >= 51 && v[0] <= 255 && v[1] >= 0 && v[1] <= 1 && v[2] >= 0 && v[2] <= 3 && v[3] >= -2 && v[3] <= 0xFFFFFF && v[4] >= 0 && v[4] <= 4 && v[5] >= 0 && v[5] <= 1) { r.Alpha = v[0]; r.Top = v[1]; r.Corner = v[2]; r.Border = v[3]; r.Backdrop = v[4]; r.Dark = v[5]; pending[p[1]] = r; } }',
  '      else if (p[0] == "A" && p.Length == 3) { int a, c; if (int.TryParse(p[1], out a) && int.TryParse(p[2], out c) && c >= 0 && c <= 0xFFFFFF) { pAccent = a == 1; pColor = c; } }',
  '      else if (p[0] == "GO") { lock (gate) { rules = pending; pending = new Dictionary<string, Rule>(); foreach (var o in touched.Values) o.Sig = null; if (accentOn && !pAccent && lastFg != IntPtr.Zero) SetI(lastFg, 34, unchecked((int)0xFFFFFFFF)); accentOn = pAccent; accentColor = pColor; lastFg = IntPtr.Zero; } Console.Out.WriteLine("READY"); Console.Out.Flush(); } }',
  '    stop = true; Thread.Sleep(150); lock (gate) { foreach (var kv in touched) Restore(kv.Key, kv.Value); touched.Clear(); if (lastFg != IntPtr.Zero && IsWindow(lastFg)) SetI(lastFg, 34, unchecked((int)0xFFFFFFFF)); } }',
  '}'
].join(' ');
const fxScript = () => `Add-Type -TypeDefinition '${FX_CS.replace(/'/g, "''")}'; [AuroraFx]::Run()`;

// ---------- System parameters (focus follows mouse, window animations) ----------
// Fixed SystemParametersInfo calls; values are 0 or 1 only. "get" prints the current value.
const SPI_CS = "if (-not ('AuroraSpi' -as [type])) { Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class AuroraSpi { [StructLayout(LayoutKind.Sequential)] public struct AI { public uint cb; public int min; } [DllImport(\"user32.dll\")] static extern bool SystemParametersInfo(uint a, uint u, ref int p, uint w); [DllImport(\"user32.dll\", EntryPoint = \"SystemParametersInfo\")] static extern bool SpiAI(uint a, uint u, ref AI p, uint w); [DllImport(\"user32.dll\", EntryPoint = \"SystemParametersInfo\")] static extern bool SpiSet(uint a, uint u, IntPtr p, uint w); public static int GetTrack() { int v = 0; SystemParametersInfo(0x1000, 0, ref v, 0); return v; } public static void SetTrack(int v) { SpiSet(0x1001, 0, (IntPtr)v, 3); } public static int GetAnim() { var a = new AI(); a.cb = (uint)Marshal.SizeOf(a); SpiAI(0x48, a.cb, ref a, 0); return a.min; } public static void SetAnim(int v) { var a = new AI(); a.cb = (uint)Marshal.SizeOf(a); a.min = v; SpiAI(0x49, a.cb, ref a, 3); } }' };";
const SPI_NAMES = { focusFollowsMouse: ['GetTrack', 'SetTrack'], animations: ['GetAnim', 'SetAnim'] };
function spiScript(name, value) {
  const n = SPI_NAMES[name]; if (!n) throw new Error('Unknown system setting');
  if (value === undefined) return `${SPI_CS} [AuroraSpi]::${n[0]}()`;
  if (value !== 0 && value !== 1) throw new Error('Value must be 0 or 1');
  return `${SPI_CS} [AuroraSpi]::${n[1]}(${value}); [AuroraSpi]::${n[0]}()`;
}
const parseSpi = (t) => { const m = /^\s*([01])\s*$/m.exec(String(t || '')); return m ? Number(m[1]) : null; };

// ---------- Windows look tweaks (HKCU allowlist) ----------
const ADV = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced';
const TWEAKS = {
  fileExtensions: { label: 'Show file name extensions in Explorer', key: ADV, name: 'HideFileExt', on: 0, off: 1, explorer: true },
  hiddenFiles: { label: 'Show hidden files in Explorer', key: ADV, name: 'Hidden', on: 1, off: 2, explorer: true },
  openThisPC: { label: 'Open Explorer to This PC', key: ADV, name: 'LaunchTo', on: 1, off: 2, explorer: false },
  compactExplorer: { label: 'Compact view in Explorer', key: ADV, name: 'UseCompactMode', on: 1, off: 0, explorer: true },
  taskbarLeft: { label: 'Windows taskbar icons on the left', key: ADV, name: 'TaskbarAl', on: 0, off: 1, explorer: false },
  hideDesktopIcons: { label: 'Hide desktop icons', key: ADV, name: 'HideIcons', on: 1, off: 0, explorer: true },
  searchIconOnly: { label: 'Taskbar search as an icon only', key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Search', name: 'SearchboxTaskbarMode', on: 1, off: 2, explorer: false },
  accentTitleBars: { label: 'Accent colour on title bars and borders', key: 'HKCU\\Software\\Microsoft\\Windows\\DWM', name: 'ColorPrevalence', on: 1, off: 0, explorer: false },
  transparency: { label: 'Windows transparency effects', key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', name: 'EnableTransparency', on: 1, off: 0, explorer: false },
  appsDark: { label: 'Dark mode for apps', key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', name: 'AppsUseLightTheme', on: 0, off: 1, explorer: false },
  systemDark: { label: 'Dark mode for Windows (taskbar, Start)', key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', name: 'SystemUsesLightTheme', on: 0, off: 1, explorer: false }
};
const isTweak = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(TWEAKS, id);
// reg.exe argument arrays (no shell). Values are the fixed on/off integers above or a saved integer.
function regQueryArgs(id) { const t = TWEAKS[id]; return ['query', t.key, '/v', t.name]; }
function regSetArgs(id, value) {
  const t = TWEAKS[id]; if (!t) throw new Error('Unknown tweak');
  if (!Number.isInteger(value) || value < 0 || value > 0xFFFFFFFF) throw new Error('Invalid value');
  return ['add', t.key, '/v', t.name, '/t', 'REG_DWORD', '/d', String(value), '/f'];
}
function regDeleteArgs(id) { const t = TWEAKS[id]; if (!t) throw new Error('Unknown tweak'); return ['delete', t.key, '/v', t.name, '/f']; }
// "    HideFileExt    REG_DWORD    0x1" -> 1; missing -> null
function parseRegDword(text, name) {
  const re = new RegExp('^\\s*' + name + '\\s+REG_DWORD\\s+0x([0-9a-f]+)\\s*$', 'im');
  const m = re.exec(String(text || '')); return m ? parseInt(m[1], 16) : null;
}
const tweakState = (id, value) => (value === null ? null : value === TWEAKS[id].on);
// Saved originals: { tweakId: { existed: bool, value: int } } — only the first save counts.
function sanitizeRestore(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const reg = {};
  for (const [id, v] of Object.entries(r.registry || {})) if (isTweak(id) && v && typeof v.existed === 'boolean' && (!v.existed || (Number.isInteger(v.value) && v.value >= 0))) reg[id] = { existed: v.existed, value: v.existed ? v.value : 0 };
  const spi = {};
  for (const [k, v] of Object.entries(r.spi || {})) if (SPI_NAMES[k] && (v === 0 || v === 1)) spi[k] = v;
  const wallpapers = Array.isArray(r.wallpapers) ? r.wallpapers.filter((w) => w && Number.isInteger(w.index) && w.index >= 0 && w.index < 16 && typeof w.path === 'string' && w.path.length < 1024).slice(0, 16) : [];
  return { registry: reg, spi, wallpapers };
}

// ---------- Schedules and volume rules ----------
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
function sanitizeSchedule(raw, checkPath) {
  const r = raw && typeof raw === 'object' ? raw : {}; const th = r.theme || {}; const wp = r.wallpaper || {};
  return {
    theme: { enabled: th.enabled === true, darkAt: TIME.test(th.darkAt) ? th.darkAt : '19:00', lightAt: TIME.test(th.lightAt) ? th.lightAt : '07:00' },
    wallpaper: { enabled: wp.enabled === true && !!checkPath(wp.folder || ''), folder: checkPath(wp.folder || '') || '', minutes: Number.isInteger(wp.minutes) && wp.minutes >= 5 && wp.minutes <= 1440 ? wp.minutes : 60, index: Number.isInteger(wp.index) && wp.index >= 0 ? wp.index : 0 },
    accentFromWallpaper: r.accentFromWallpaper === true
  };
}
// Should it be dark right now? Handles schedules that cross midnight.
function darkNow(darkAt, lightAt, now) {
  const mins = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const n = now.getHours() * 60 + now.getMinutes(); const d = mins(darkAt); const l = mins(lightAt);
  if (d === l) return false;
  return d > l ? n >= d || n < l : n >= d && n < l;
}
const IMG = /\.(jpe?g|png|bmp|webp)$/i;
const nextWallpaper = (files, index) => { const list = files.filter((f) => IMG.test(f)).sort((a, b) => a.localeCompare(b)); return list.length ? { file: list[index % list.length], next: (index + 1) % list.length } : null; };
function sanitizeVolumeRules(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [app, v] of Object.entries(raw)) { const a = app.trim().toLowerCase().replace(/\.exe$/, ''); if (APP.test(a) && !/\s/.test(a) && Number.isInteger(v) && v >= 0 && v <= 100 && Object.keys(out).length < 40) out[a] = v; }
  return out;
}
// Grid for tiling n windows inside a work area with gaps: as square as possible, wider than tall.
function tileRects(n, area, gap) {
  if (n <= 0) return [];
  const cols = Math.ceil(Math.sqrt(n)); const rows = Math.ceil(n / cols); const out = [];
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / cols); const inRow = r === rows - 1 ? n - cols * (rows - 1) : cols; const c = i - r * cols;
    const w = Math.floor((area.width - gap * (inRow + 1)) / inRow); const h = Math.floor((area.height - gap * (rows + 1)) / rows);
    out.push({ x: area.x + gap + c * (w + gap), y: area.y + gap + r * (h + gap), width: w, height: h });
  }
  return out;
}

module.exports = { CORNERS, BACKDROPS, FX_DEFAULT, sanitizeFxRule, sanitizeFx, parseFxLines, fxRuleText, colorref, fxLines, fxScript,
  SPI_NAMES, spiScript, parseSpi, TWEAKS, isTweak, regQueryArgs, regSetArgs, regDeleteArgs, parseRegDword, tweakState, sanitizeRestore,
  sanitizeSchedule, darkNow, nextWallpaper, sanitizeVolumeRules, tileRects };
