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
module.exports = { volumeGetScript, volumeSetScript, muteScript, parseVolume, DESKTOP_ACTIONS, desktopScript, themeModeArgs, rectsScript, parseRects, moveScript };
