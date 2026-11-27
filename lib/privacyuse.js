// Which apps used the camera, microphone or location. Reads the Windows privacy "consent store"; never changes anything.
const CAPS = { webcam: 'Camera', microphone: 'Microphone', location: 'Location' };
const script = `
$base='HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore'
$out=@()
foreach($cap in 'webcam','microphone','location'){
  foreach($root in @("$base\\$cap","$base\\$cap\\NonPackaged")){
    foreach($k in @(Get-ChildItem $root -ErrorAction SilentlyContinue)){
      if($k.PSChildName -eq 'NonPackaged'){ continue }
      $p=Get-ItemProperty $k.PSPath -ErrorAction SilentlyContinue
      if(-not $p){ continue }
      $s=0;$e=0; try{$s=[int64]$p.LastUsedTimeStart}catch{}; try{$e=[int64]$p.LastUsedTimeStop}catch{}
      $st=''; $en=''; if($s -gt 0){ $st=[DateTime]::FromFileTimeUtc($s).ToString('o') }; if($e -gt 0){ $en=[DateTime]::FromFileTimeUtc($e).ToString('o') }
      $out+=[pscustomobject]@{cap=$cap;app=$k.PSChildName;value="$($p.Value)";start=$st;stop=$en}
    }
  }
}
ConvertTo-Json -Depth 3 -Compress @{apps=$out}`;

/** "C:#Program Files#Zoom#Zoom.exe" -> "Zoom.exe";  "Microsoft.WindowsCamera_8wekyb3d8bbwe" -> "Microsoft.WindowsCamera". */
function friendly(key) {
  const k = String(key || '').replace(/[\u0000-\u001f]/g, '').slice(0, 300);
  if (k.includes('#')) return { name: k.split('#').pop() || k, path: k.replace(/#/g, '\\') };
  return { name: k.replace(/_[a-z0-9]{13}$/i, ''), path: '' };
}

/** Rows newest first, one per app and device; "usingNow" when it started but has not stopped. */
function summarize(raw) {
  let v; try { v = typeof raw === 'string' ? (raw.trim() ? JSON.parse(raw) : {}) : raw || {}; } catch (_) { throw new Error('Could not read the privacy log'); }
  const list = Array.isArray(v.apps) ? v.apps : v.apps ? [v.apps] : [];
  const ok = (d) => (d && !Number.isNaN(d.getTime()) ? d : null);
  const rows = list.filter((a) => a && CAPS[a.cap]).map((a) => {
    const start = ok(a.start ? new Date(a.start) : null), stop = ok(a.stop ? new Date(a.stop) : null); const f = friendly(a.app);
    return { cap: a.cap, device: CAPS[a.cap], name: f.name || 'Unknown app', path: f.path, allowed: String(a.value) !== 'Deny', start: start && start.toISOString(), stop: stop && stop.toISOString(), usingNow: !!start && (!stop || stop < start) };
  }).filter((r) => r.start);
  rows.sort((a, b) => (b.usingNow - a.usingNow) || (new Date(b.start) - new Date(a.start)));
  const count = {}; Object.keys(CAPS).forEach((c) => { count[c] = rows.filter((r) => r.cap === c).length; });
  return { rows, count, usingNow: rows.filter((r) => r.usingNow) };
}
module.exports = { script, summarize, friendly, CAPS };
