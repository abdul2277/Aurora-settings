// Boot time history from the Windows "Diagnostics-Performance" log (event 100 = one boot). Read-only.
const script = (count) => `
$n=${Math.max(1, Math.min(60, Math.round(Number(count) || 20)))}; $denied=$false; $rows=@()
try {
  $rows=@(Get-WinEvent -FilterHashtable @{LogName='Microsoft-Windows-Diagnostics-Performance/Operational';Id=100} -MaxEvents $n -ErrorAction Stop | ForEach-Object {
    $d=@{}; try { ([xml]$_.ToXml()).Event.EventData.Data | ForEach-Object { $d[$_.Name]=$_.'#text' } } catch {}
    [pscustomobject]@{t=$_.TimeCreated.ToUniversalTime().ToString('o');boot=$d['BootTime'];main=$d['MainPathBootTime'];post=$d['BootPostBootTime']} })
} catch { if($_.FullyQualifiedErrorId -notmatch 'NoMatchingEventsFound'){ $denied=$true } } # any other failure (the message is translated on non-English Windows)
ConvertTo-Json -Depth 3 -Compress @{events=$rows;denied=$denied}`;

const sec = (ms) => { const n = Number(ms); return Number.isFinite(n) && n > 0 && n < 36e5 ? Math.round(n / 100) / 10 : null; };

/** Turn the script output into boots (newest first), plus average, best, worst and a trend note. */
function summarize(raw) {
  let v; try { v = typeof raw === 'string' ? (raw.trim() ? JSON.parse(raw) : {}) : raw || {}; } catch (_) { throw new Error('Could not read the boot log'); }
  const list = Array.isArray(v.events) ? v.events : v.events ? [v.events] : [];
  const boots = list.map((e) => ({ when: new Date(e && e.t), total: sec(e && e.boot), main: sec(e && e.main), post: sec(e && e.post) }))
    .filter((b) => !Number.isNaN(b.when.getTime()) && b.total != null).sort((a, b) => b.when - a.when)
    .map((b) => ({ ...b, when: b.when.toISOString() }));
  const denied = v.denied === true;
  if (!boots.length) return { boots, avg: null, best: null, worst: null, trend: null, denied };
  const t = boots.map((b) => b.total); const avg = Math.round(t.reduce((s, x) => s + x, 0) / t.length * 10) / 10;
  let trend = null;
  if (boots.length >= 6) { const h = Math.floor(boots.length / 2); const a = (x) => x.reduce((s, y) => s + y, 0) / x.length; const recent = a(t.slice(0, h)), older = a(t.slice(-h)); trend = recent > older * 1.25 ? 'slower' : recent < older * 0.8 ? 'faster' : 'steady'; }
  return { boots, avg, best: Math.min(...t), worst: Math.max(...t), trend, denied };
}
module.exports = { script, summarize };
