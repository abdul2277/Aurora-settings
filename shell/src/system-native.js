'use strict';
// FIXED PowerShell scripts for volume and virtual desktops. Only validated integers or
// allowlisted action names are ever placed in a script; nothing comes from window titles or users.
// The C# below is original code declaring the documented Windows Core Audio COM interfaces.

// One line, single-quoted for PowerShell (the C# contains no single quotes), so it survives
// being passed as a command-line argument.
const AUDIO_CS = [
  'using System; using System.Runtime.InteropServices;',
  '[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]',
  'interface IAudioEndpointVolume { int f(); int g(); int h(); int i(); int SetMasterVolumeLevelScalar(float l, Guid c); int j(); int GetMasterVolumeLevelScalar(out float l);',
  '  int k(); int m(); int n(); int o(); int SetMute(bool b, Guid c); int GetMute(out bool b); }',
  '[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]',
  'interface IMMDevice { int Activate(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }',
  '[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]',
  'interface IMMDeviceEnumerator { int a(); int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice d); }',
  '[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator { }',
  'public static class AuroraAudio {',
  '  static IAudioEndpointVolume Ep() { var e = (IMMDeviceEnumerator)(new MMDeviceEnumerator()); IMMDevice d; Marshal.ThrowExceptionForHR(e.GetDefaultAudioEndpoint(0, 1, out d));',
  '    var iid = typeof(IAudioEndpointVolume).GUID; object o; Marshal.ThrowExceptionForHR(d.Activate(ref iid, 23, IntPtr.Zero, out o)); return (IAudioEndpointVolume)o; }',
  '  public static string Get() { float l; bool m; var v = Ep(); v.GetMasterVolumeLevelScalar(out l); v.GetMute(out m); return ((int)Math.Round(l * 100)) + "," + (m ? 1 : 0); }',
  '  public static void Set(int p) { Ep().SetMasterVolumeLevelScalar(p / 100f, Guid.Empty); }',
  '  public static void Mute(bool b) { Ep().SetMute(b, Guid.Empty); }',
  '}'
].join(' ');
const AUDIO_TYPES = `if (-not ('AuroraAudio' -as [type])) { Add-Type -TypeDefinition '${AUDIO_CS}' };`;

const volumeGetScript = () => `${AUDIO_TYPES} [AuroraAudio]::Get()`;
function volumeSetScript(percent) {
  if (!Number.isInteger(percent) || percent < 0 || percent > 100) throw new Error('Volume must be 0-100');
  return `${AUDIO_TYPES} [AuroraAudio]::Set(${percent}); [AuroraAudio]::Get()`;
}
function muteScript(on) {
  if (typeof on !== 'boolean') throw new Error('Mute must be true or false');
  return `${AUDIO_TYPES} [AuroraAudio]::Mute($${on}); [AuroraAudio]::Get()`;
}
// "37,0" -> { volume: 37, muted: false }
function parseVolume(text) {
  const m = /^\s*(\d{1,3}),([01])\s*$/m.exec(String(text || ''));
  if (!m) return null;
  const volume = Number(m[1]);
  return volume <= 100 ? { volume, muted: m[2] === '1' } : null;
}

// Virtual desktops have no public switching API, so these press the standard Windows shortcuts.
const VK = { LWIN: 0x5B, CONTROL: 0x11, SHIFT: 0x10, LEFT: 0x25, RIGHT: 0x27, D: 0x44, S: 0x53, F4: 0x73, TAB: 0x09 };
const DESKTOP_ACTIONS = {
  prev:  ['LWIN', 'CONTROL', 'LEFT'],
  next:  ['LWIN', 'CONTROL', 'RIGHT'],
  new:   ['LWIN', 'CONTROL', 'D'],
  close: ['LWIN', 'CONTROL', 'F4'],
  view:  ['LWIN', 'TAB'],
  snip:  ['LWIN', 'SHIFT', 'S'],               // Windows screen snipping
  showdesk: ['LWIN', 'D']
};

// Window rectangles for saved layouts: a FIXED script listing top-level app windows as JSON.
const RECTS_TYPES = "if (-not ('AuroraWin' -as [type])) { Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public struct AR { public int L, T, R, B; } public static class AuroraWin { [DllImport(\"user32.dll\")] public static extern bool GetWindowRect(IntPtr h, out AR r); [DllImport(\"user32.dll\")] public static extern bool IsIconic(IntPtr h); [DllImport(\"user32.dll\")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int hh, uint f); [DllImport(\"user32.dll\")] public static extern bool ShowWindow(IntPtr h, int c); }' };";
const rectsScript = () => RECTS_TYPES + " Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle } | ForEach-Object { $r = New-Object AR; if (-not [AuroraWin]::IsIconic($_.MainWindowHandle) -and [AuroraWin]::GetWindowRect($_.MainWindowHandle, [ref]$r)) { [pscustomobject]@{ hwnd = [int64]$_.MainWindowHandle; app = $_.ProcessName; title = $_.MainWindowTitle; x = $r.L; y = $r.T; width = $r.R - $r.L; height = $r.B - $r.T } } } | ConvertTo-Json -Compress";
function parseRects(text) {
  let d; try { d = JSON.parse(String(text || '').trim() || '[]'); } catch (_) { return []; }
  if (d && !Array.isArray(d)) d = [d];
  return (Array.isArray(d) ? d : []).filter((w) => w && Number.isSafeInteger(w.hwnd) && w.hwnd > 0 && typeof w.app === 'string'
    && ['x', 'y', 'width', 'height'].every((k) => Number.isInteger(w[k]) && Math.abs(w[k]) <= 20000) && w.width > 0 && w.height > 0)
    .map((w) => ({ hwnd: w.hwnd, app: w.app.slice(0, 60), title: String(w.title || '').slice(0, 120), x: w.x, y: w.y, width: w.width, height: w.height }))
    .filter((w) => !/^(electron|aurora ?shell)$/i.test(w.app));
}
// Move windows by handle. Every value must be a validated integer.
function moveScript(moves) {
  if (!Array.isArray(moves) || !moves.length || moves.length > 30) throw new Error('Nothing to move');
  const lines = moves.map((m) => {
    if (!Number.isSafeInteger(m.hwnd) || m.hwnd <= 0 || !['x', 'y', 'width', 'height'].every((k) => Number.isInteger(m[k]) && Math.abs(m[k]) <= 20000) || m.width <= 0 || m.height <= 0) throw new Error('Invalid move');
    return `[void][AuroraWin]::ShowWindow([IntPtr]${m.hwnd},9); [void][AuroraWin]::SetWindowPos([IntPtr]${m.hwnd},[IntPtr]::Zero,${m.x},${m.y},${m.width},${m.height},0x0044)`;
  });
  return RECTS_TYPES + ' ' + lines.join('; ');
}

// Light/dark mode: fixed reg.exe arguments for the two documented Personalize values.
function themeModeArgs(dark) {
  if (typeof dark !== 'boolean') throw new Error('dark must be true or false');
  const key = 'HKCU\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize';
  const v = dark ? '0' : '1';
  return ['AppsUseLightTheme', 'SystemUsesLightTheme'].map((name) => ['add', key, '/v', name, '/t', 'REG_DWORD', '/d', v, '/f']);
}
function desktopScript(action) {
  if (typeof action !== 'string' || !Object.prototype.hasOwnProperty.call(DESKTOP_ACTIONS, action)) throw new Error('Unknown desktop action');
  const keys = DESKTOP_ACTIONS[action].map((k) => VK[k]);
  const down = keys.map((k) => `[K.B]::keybd_event(${k},0,0,[UIntPtr]::Zero)`);
  const up = keys.slice().reverse().map((k) => `[K.B]::keybd_event(${k},0,2,[UIntPtr]::Zero)`);
  return [
    "Add-Type -Namespace K -Name B -MemberDefinition '[DllImport(\"user32.dll\")] public static extern void keybd_event(byte k, byte s, uint f, System.UIntPtr e);';",
    ...down, ...up
  ].join('; ');
}
// ---- Per-app volume: Windows audio sessions on the default output device (original declarations
// of the documented Core Audio session interfaces). Volumes are integers 0-100, pids are integers.
const SESSION_CS = [
  'using System; using System.Runtime.InteropServices; using System.Collections.Generic;',
  '[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IMMDeviceS { int Activate(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }',
  '[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IMMDeviceEnumeratorS { int a(); int GetDefaultAudioEndpoint(int flow, int role, out IMMDeviceS d); }',
  '[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumeratorS { }',
  '[Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface ISessionManager2 { int a(); int b(); int GetSessionEnumerator(out ISessionEnumerator e); }',
  '[Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface ISessionEnumerator { int GetCount(out int n); int GetSession(int i, out ISessionControl2 s); }',
  '[Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface ISessionControl2 { int s1(); int s2(); int s3(); int s4(); int s5(); int s6(); int s7(); int s8(); int s9(); int s10(); int s11(); int GetProcessId(out uint pid); int IsSystemSoundsSession(); }',
  '[Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface ISimpleVolume { int SetMasterVolume(float v, ref Guid c); int GetMasterVolume(out float v); int SetMute(bool m, ref Guid c); int GetMute(out bool m); }',
  'public static class AuroraMixer {',
  '  static List<ISessionControl2> All() { var e = (IMMDeviceEnumeratorS)(new MMDeviceEnumeratorS()); IMMDeviceS d; Marshal.ThrowExceptionForHR(e.GetDefaultAudioEndpoint(0, 1, out d));',
  '    var iid = typeof(ISessionManager2).GUID; object o; Marshal.ThrowExceptionForHR(d.Activate(ref iid, 23, IntPtr.Zero, out o)); ISessionEnumerator en; ((ISessionManager2)o).GetSessionEnumerator(out en);',
  '    int n; en.GetCount(out n); var l = new List<ISessionControl2>(); for (int i = 0; i < n; i++) { ISessionControl2 s; if (en.GetSession(i, out s) == 0) l.Add(s); } return l; }',
  '  public static string List() { var sb = new System.Text.StringBuilder(); foreach (var s in All()) { uint pid; s.GetProcessId(out pid); if (pid == 0) continue; var v = (ISimpleVolume)s; float f; bool m; v.GetMasterVolume(out f); v.GetMute(out m); sb.Append(pid).Append(",").Append((int)Math.Round(f * 100)).Append(",").Append(m ? 1 : 0).Append(";"); } return sb.ToString(); }',
  '  public static void Set(uint pid, int p) { var g = Guid.Empty; foreach (var s in All()) { uint x; s.GetProcessId(out x); if (x == pid) ((ISimpleVolume)s).SetMasterVolume(p / 100f, ref g); } }',
  '  public static void Mute(uint pid, bool m) { var g = Guid.Empty; foreach (var s in All()) { uint x; s.GetProcessId(out x); if (x == pid) ((ISimpleVolume)s).SetMute(m, ref g); } }',
  '}'
].join(' ');
const MIXER_TYPES = `if (-not ('AuroraMixer' -as [type])) { Add-Type -TypeDefinition '${SESSION_CS}' };`;
const mixerListScript = () => `${MIXER_TYPES} $r = [AuroraMixer]::List(); $r -split ';' | Where-Object { $_ } | ForEach-Object { $p = $_ -split ','; $n = (Get-Process -Id ([int]$p[0]) -ErrorAction SilentlyContinue).ProcessName; if ($n) { $_ + ',' + $n } }`;
const okPid = (pid) => Number.isInteger(pid) && pid > 0 && pid < 2 ** 31;
function mixerSetScript(pid, percent) {
  if (!okPid(pid) || !Number.isInteger(percent) || percent < 0 || percent > 100) throw new Error('Invalid app volume');
  return `${MIXER_TYPES} [AuroraMixer]::Set(${pid}, ${percent})`;
}
function mixerMuteScript(pid, on) {
  if (!okPid(pid) || typeof on !== 'boolean') throw new Error('Invalid app mute');
  return `${MIXER_TYPES} [AuroraMixer]::Mute(${pid}, $${on})`;
}
// "1234,50,0,chrome" lines -> [{ pid, volume, muted, app }], merged per process name.
function parseMixer(text) {
  const out = []; const seen = new Set();
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = /^\s*(\d{1,10}),(\d{1,3}),([01]),([A-Za-z0-9 ._-]{1,60})\s*$/.exec(line);
    if (!m || Number(m[2]) > 100) continue;
    const key = m[1];
    if (seen.has(key)) continue; seen.add(key);
    out.push({ pid: Number(m[1]), volume: Number(m[2]), muted: m[3] === '1', app: m[4] });
  }
  return out;
}

// Keep a window on top (or release it). hwnd must be a validated integer.
function topmostScript(hwnd, on) {
  if (!Number.isSafeInteger(hwnd) || hwnd <= 0 || typeof on !== 'boolean') throw new Error('Invalid window');
  return RECTS_TYPES + ` [void][AuroraWin]::SetWindowPos([IntPtr]${hwnd},[IntPtr]${on ? -1 : -2},0,0,0,0,0x0013)`;
}
// Windows Magnifier: Win + plus / Win + Esc.
const magnifierScript = (on) => {
  const keys = on ? [0x5B, 0xBB] : [0x5B, 0x1B];
  return "Add-Type -Namespace K -Name B -MemberDefinition '[DllImport(\"user32.dll\")] public static extern void keybd_event(byte k, byte s, uint f, System.UIntPtr e);'; " +
    keys.map((k) => `[K.B]::keybd_event(${k},0,0,[UIntPtr]::Zero)`).concat(keys.slice().reverse().map((k) => `[K.B]::keybd_event(${k},0,2,[UIntPtr]::Zero)`)).join('; ');
};

// ---- Brightness (laptop and other built-in panels; desktop monitors usually say "not supported") ----
const brightnessGetScript = () => "$b = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction SilentlyContinue | Select-Object -First 1; if ($b) { $b.CurrentBrightness } else { 'none' }";
function brightnessSetScript(percent) {
  if (!Number.isInteger(percent) || percent < 0 || percent > 100) throw new Error('Brightness must be 0-100');
  return `$m = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction Stop | Select-Object -First 1; Invoke-CimMethod -InputObject $m -MethodName WmiSetBrightness -Arguments @{ Timeout = 1; Brightness = [byte]${percent} } | Out-Null; ${percent}`;
}
const parseBrightness = (t) => { const m = /^\s*(\d{1,3})\s*$/m.exec(String(t || '')); return m && Number(m[1]) <= 100 ? Number(m[1]) : null; };

// ---- Wallpaper per monitor (documented IDesktopWallpaper COM interface, original declaration) ----
// The image path is never put in the script: it is read from the AURORA_WP environment variable.
const WALL_CS = [
  'using System; using System.Runtime.InteropServices;',
  '[ComImport, Guid("B92B56A9-8B55-4E14-9A89-0199BBB6F93B"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IDesktopWallpaperA {',
  ' void SetWallpaper([MarshalAs(UnmanagedType.LPWStr)] string m, [MarshalAs(UnmanagedType.LPWStr)] string w);',
  ' [return: MarshalAs(UnmanagedType.LPWStr)] string GetWallpaper([MarshalAs(UnmanagedType.LPWStr)] string m);',
  ' [return: MarshalAs(UnmanagedType.LPWStr)] string GetMonitorDevicePathAt(uint i);',
  ' uint GetMonitorDevicePathCount(); }',
  '[ComImport, Guid("C2CF3110-460E-4fc1-B9D0-8A1C0C9CC4BD")] class DesktopWallpaperA { }',
  'public static class AuroraWall {',
  '  static IDesktopWallpaperA W() { return (IDesktopWallpaperA)(new DesktopWallpaperA()); }',
  '  public static string List() { var w = W(); var sb = new System.Text.StringBuilder(); uint n = w.GetMonitorDevicePathCount(); for (uint i = 0; i < n; i++) { string id = w.GetMonitorDevicePathAt(i); string p = ""; try { p = w.GetWallpaper(id); } catch { } sb.Append(i).Append("|").Append(p).Append("\\n"); } return sb.ToString(); }',
  '  public static void Set(uint i, string path) { var w = W(); w.SetWallpaper(w.GetMonitorDevicePathAt(i), path); }',
  '}'
].join(' ');
const WALL_TYPES = `if (-not ('AuroraWall' -as [type])) { Add-Type -TypeDefinition '${WALL_CS}' };`;
const wallpaperListScript = () => `${WALL_TYPES} [AuroraWall]::List()`;
function wallpaperSetScript(index) {
  if (!Number.isInteger(index) || index < 0 || index > 15) throw new Error('Invalid monitor');
  return `${WALL_TYPES} if (-not $env:AURORA_WP -or -not (Test-Path -LiteralPath $env:AURORA_WP)) { throw 'missing image' }; [AuroraWall]::Set(${index}, $env:AURORA_WP)`;
}
function parseWallpapers(text) {
  return String(text || '').split(/\r?\n/).map((l) => /^(\d{1,2})\|(.*)$/.exec(l.trim())).filter(Boolean).map((m) => ({ index: Number(m[1]), path: m[2].slice(0, 1024) }));
}

module.exports = { volumeGetScript, volumeSetScript, muteScript, parseVolume, DESKTOP_ACTIONS, desktopScript, themeModeArgs, rectsScript, parseRects, moveScript,
  mixerListScript, mixerSetScript, mixerMuteScript, parseMixer, topmostScript, magnifierScript,
  brightnessGetScript, brightnessSetScript, parseBrightness, wallpaperListScript, wallpaperSetScript, parseWallpapers };
