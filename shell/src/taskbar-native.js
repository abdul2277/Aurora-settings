'use strict';
// Two small long-running helpers, each a FIXED PowerShell script with original C# (no third-party code):
//  1. Taskbar styler: sets the Windows taskbar's composition accent (clear, tinted, blur, acrylic) and re-applies it,
//     choosing a look for the normal desktop, a maximized window, or an open Start/Search. Settings arrive on stdin
//     as one line of integers, validated here first.
//  2. Win key helper: a low-level keyboard hook. A lone Win key press (no other key between down and up) is turned
//     into "OPEN" on stdout and Windows' own Start is suppressed; Win+anything shortcuts are untouched. The helper
//     marks its own synthetic keys so it never reacts to them, and if it stops, the Win key simply works normally.

// ---------- Taskbar styles ----------
// Accent states of SetWindowCompositionAttribute: 0 normal (Windows decides), 2 tinted, 3 blur, 4 acrylic; "clear" is 2 with alpha 0.
const LOOKS = { normal: 0, clear: 1, tinted: 2, blur: 3, acrylic: 4 };
const LOOK_NAMES = Object.keys(LOOKS);
const TB_DEFAULT = { enabled: false, normal: { look: 'acrylic', color: '#10141f', alpha: 40 }, maximized: { look: 'tinted', color: '#10141f', alpha: 90 }, start: { look: 'normal', color: '#10141f', alpha: 60 } };
const HEX6 = /^#[0-9a-f]{6}$/i;
function sanitizeState(r, d) {
  const x = r && typeof r === 'object' ? r : {};
  return {
    look: LOOK_NAMES.includes(x.look) ? x.look : d.look,
    color: typeof x.color === 'string' && HEX6.test(x.color) ? x.color.toLowerCase() : d.color,
    alpha: Number.isInteger(x.alpha) && x.alpha >= 0 && x.alpha <= 100 ? x.alpha : d.alpha
  };
}
function sanitizeTaskbar(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return { enabled: r.enabled === true, normal: sanitizeState(r.normal, TB_DEFAULT.normal), maximized: sanitizeState(r.maximized, TB_DEFAULT.maximized), start: sanitizeState(r.start, TB_DEFAULT.start) };
}
// One state -> [accentState, ABGR colour as an unsigned 32-bit integer].
function encodeState(s) {
  const look = LOOKS[s.look];
  const alpha = s.look === 'clear' ? 0 : Math.round((s.alpha / 100) * 255);
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(s.color.slice(i, i + 2), 16));
  const abgr = ((alpha << 24) >>> 0) + (b << 16) + (g << 8) + r;
  const accent = look === 1 ? 2 : look;
  return [accent, abgr >>> 0];
}
// The stdin line: "A1 C1 A2 C2 A3 C3" for normal, maximized, start/search. Integers only.
function taskbarLine(cfg) {
  const c = sanitizeTaskbar(cfg);
  const nums = [...encodeState(c.normal), ...encodeState(c.maximized), ...encodeState(c.start)];
  if (!nums.every((n) => Number.isInteger(n) && n >= 0 && n <= 4294967295)) throw new Error('Invalid taskbar style');
  return nums.join(' ');
}

const TASKBAR_CS = [
  'using System; using System.Runtime.InteropServices; using System.Threading; using System.Text;',
  'public static class AuroraTaskbar {',
  '  [StructLayout(LayoutKind.Sequential)] struct AccentPolicy { public int State; public int Flags; public uint Color; public int Anim; }',
  '  [StructLayout(LayoutKind.Sequential)] struct WCAData { public int Attr; public IntPtr Data; public int Size; }',
  '  [DllImport("user32.dll")] static extern int SetWindowCompositionAttribute(IntPtr h, ref WCAData d);',
  '  [DllImport("user32.dll")] static extern IntPtr FindWindow(string c, string w);',
  '  [DllImport("user32.dll")] static extern IntPtr FindWindowEx(IntPtr p, IntPtr a, string c, string w);',
  '  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();',
  '  [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);',
  '  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);',
  '  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);',
  '  static volatile uint[] cfg = new uint[] { 0, 0, 0, 0, 0, 0 }; static volatile bool stop = false;',
  '  static void Apply(IntPtr h, uint state, uint color) { var a = new AccentPolicy { State = (int)state, Flags = state == 0 ? 0 : 2, Color = color, Anim = 0 }; int sz = Marshal.SizeOf(a); IntPtr p = Marshal.AllocHGlobal(sz); try { Marshal.StructureToPtr(a, p, false); var d = new WCAData { Attr = 19, Data = p, Size = sz }; SetWindowCompositionAttribute(h, ref d); } finally { Marshal.FreeHGlobal(p); } }',
  '  static int Mode() { IntPtr f = GetForegroundWindow(); if (f == IntPtr.Zero) return 0; var c = new StringBuilder(256); GetClassName(f, c, 256); var t = new StringBuilder(256); GetWindowText(f, t, 256); string cn = c.ToString(), tn = t.ToString();',
  '    if (cn == "Windows.UI.Core.CoreWindow" && (tn == "Start" || tn == "Search")) return 2; if (cn == "XamlExplorerHostIslandWindow") return 2; return IsZoomed(f) ? 1 : 0; }',
  '  static void ApplyAll(bool reset) { int m = Mode(); uint s = reset ? 0 : cfg[m * 2], col = reset ? 0 : cfg[m * 2 + 1]; IntPtr main = FindWindow("Shell_TrayWnd", null); if (main != IntPtr.Zero) Apply(main, s, col);',
  '    IntPtr x = IntPtr.Zero; while ((x = FindWindowEx(IntPtr.Zero, x, "Shell_SecondaryTrayWnd", null)) != IntPtr.Zero) Apply(x, s, col); }',
  '  public static void Run() { var t = new Thread(() => { while (!stop) { try { ApplyAll(false); } catch { } Thread.Sleep(120); } }); t.IsBackground = true; t.Start();',
  '    string line; while ((line = Console.ReadLine()) != null) { line = line.Trim(); if (line == "quit") break; var parts = line.Split(\' \'); if (parts.Length != 6) continue; var n = new uint[6]; bool ok = true; for (int i = 0; i < 6; i++) ok &= uint.TryParse(parts[i], out n[i]); if (ok && n[0] <= 4 && n[2] <= 4 && n[4] <= 4) cfg = n; }',
  '    stop = true; Thread.Sleep(200); ApplyAll(true); }',
  '}'
].join(' ');
// The C# contains one single-quoted char literal; PowerShell single-quoted strings escape it by doubling.
const taskbarScript = () => `Add-Type -TypeDefinition '${TASKBAR_CS.replace(/'/g, "''")}'; [AuroraTaskbar]::Run()`;

// ---------- Win key helper ----------
const WINKEY_CS = [
  'using System; using System.Runtime.InteropServices; using System.Diagnostics; using System.Windows.Forms;',
  'public static class AuroraWinKey {',
  '  delegate IntPtr HookProc(int code, IntPtr w, IntPtr l);',
  '  [StructLayout(LayoutKind.Sequential)] struct KB { public uint vk; public uint scan; public uint flags; public uint time; public UIntPtr extra; }',
  '  [DllImport("user32.dll")] static extern IntPtr SetWindowsHookEx(int id, HookProc p, IntPtr m, uint t);',
  '  [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr h, int c, IntPtr w, IntPtr l);',
  '  [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr h);',
  '  [DllImport("kernel32.dll")] static extern IntPtr GetModuleHandle(string n);',
  '  [DllImport("user32.dll")] static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);',
  '  static readonly UIntPtr MARK = (UIntPtr)0x41555241;',
  '  static IntPtr hook; static HookProc proc; static bool winDown = false, other = false;',
  '  static IntPtr Cb(int code, IntPtr w, IntPtr l) {',
  '    if (code >= 0) { var k = (KB)Marshal.PtrToStructure(l, typeof(KB)); int msg = (int)w; bool down = msg == 0x100 || msg == 0x104, up = msg == 0x101 || msg == 0x105;',
  '      if (k.extra != MARK) { bool isWin = k.vk == 0x5B || k.vk == 0x5C;',
  '        if (isWin && down) { if (!winDown) { winDown = true; other = false; } }',
  '        else if (!isWin && down && winDown) other = true;',
  '        else if (isWin && up && winDown) { winDown = false; if (!other) {',
  '          keybd_event(0xE8, 0, 0, MARK); keybd_event(0xE8, 0, 2, MARK); keybd_event((byte)k.vk, 0, 2, MARK);',
  '          Console.Out.WriteLine("OPEN"); Console.Out.Flush(); return (IntPtr)1; } } } }',
  '    return CallNextHookEx(hook, code, w, l); }',
  '  public static void Run() { proc = Cb; hook = SetWindowsHookEx(13, proc, GetModuleHandle(Process.GetCurrentProcess().MainModule.ModuleName), 0);',
  '    if (hook == IntPtr.Zero) { Console.Out.WriteLine("FAIL"); return; } Console.Out.WriteLine("READY"); Console.Out.Flush();',
  '    var t = new System.Threading.Thread(() => { string s; while ((s = Console.ReadLine()) != null) { if (s.Trim() == "quit") break; } Application.Exit(); }); t.IsBackground = true; t.Start();',
  '    Application.Run(); UnhookWindowsHookEx(hook); }',
  '}'
].join(' ');
const winKeyScript = () => `Add-Type -ReferencedAssemblies System.Windows.Forms -TypeDefinition '${WINKEY_CS.replace(/'/g, "''")}'; [AuroraWinKey]::Run()`;
// Lines from the helper: OPEN (lone Win press), READY (hook installed), FAIL (could not hook).
const parseHelperLine = (l) => (/^(OPEN|READY|FAIL)$/.test(String(l).trim()) ? String(l).trim() : null);

module.exports = { LOOKS, LOOK_NAMES, TB_DEFAULT, sanitizeTaskbar, encodeState, taskbarLine, taskbarScript, winKeyScript, parseHelperLine };
