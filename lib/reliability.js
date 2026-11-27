// Stability history: crashes, freezes, blue screens, unexpected shutdowns and updates from the Windows event logs.
// Read-only. The script only reads the System and Application logs, which needs no administrator rights.

const KINDS = ['bsod', 'shutdown', 'crash', 'hang', 'updateFail', 'update'];
const KIND_LABEL = { bsod: 'Blue screens', shutdown: 'Unexpected shutdowns', crash: 'App crashes', hang: 'Apps that stopped responding', updateFail: 'Failed updates', update: 'Installed updates' };

function script(days) {
  const d = Math.max(1, Math.min(90, Math.round(Number(days) || 30)));
  return `
$since=(Get-Date).AddDays(-${d}); $ev=@()
$ev+=@(Get-WinEvent -FilterHashtable @{LogName='System';Id=41,6008,1001;StartTime=$since} -MaxEvents 800 -ErrorAction SilentlyContinue)
$ev+=@(Get-WinEvent -FilterHashtable @{LogName='System';ProviderName='Microsoft-Windows-WindowsUpdateClient';Id=19,20;StartTime=$since} -MaxEvents 400 -ErrorAction SilentlyContinue)
$ev+=@(Get-WinEvent -FilterHashtable @{LogName='Application';Id=1000,1002;StartTime=$since} -MaxEvents 1500 -ErrorAction SilentlyContinue)
$rows=@($ev | Where-Object { $_ } | ForEach-Object { $x=''; try { if($_.Properties.Count){ $x="$($_.Properties[0].Value)" } } catch {}; [pscustomobject]@{t=$_.TimeCreated.ToUniversalTime().ToString('o');id=$_.Id;p=$_.ProviderName;x=$x} })
$boot=''; try { $boot=(Get-CimInstance Win32_OperatingSystem).LastBootUpTime.ToUniversalTime().ToString('o') } catch {}
ConvertTo-Json -Depth 3 -Compress @{boot=$boot;days=${d};events=$rows}`;
}

/** Which kind of problem an event is, or null when it is not one we count. */
function kindOf(e) {
  const id = Number(e && e.id), p = String((e && e.p) || '');
  if (id === 1001 && /WER-SystemErrorReporting|BugCheck/i.test(p)) return 'bsod';
  if ((id === 41 && /Kernel-Power/i.test(p)) || (id === 6008 && /EventLog/i.test(p))) return 'shutdown';
  if (id === 1000 && /Application Error/i.test(p)) return 'crash';
  if (id === 1002 && /Application Hang/i.test(p)) return 'hang';
  // Antivirus definition updates arrive several times a day and would drown out real updates, so they are not counted.
  if ((id === 19 || id === 20) && /WindowsUpdateClient/i.test(p) && /definition update|security intelligence|antimalware platform/i.test(String((e && e.x) || ''))) return null;
  if (id === 19 && /WindowsUpdateClient/i.test(p)) return 'update';
  if (id === 20 && /WindowsUpdateClient/i.test(p)) return 'updateFail';
  return null;
}
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const appName = (x) => String(x || '').split(/[\\/]/).pop().replace(/[\u0000-\u001f]/g, '').trim().slice(0, 80) || 'Unknown app';

/** Our own 1 to 10 score: recent problems count fully, older ones half. Blue screens and power cuts weigh most,
 *  and each kind is capped (so one app crashing 100 times in a loop cannot sink the score on its own). */
function score(counts7, countsOlder) {
  const w = { bsod: [2, 4], shutdown: [1.5, 4], crash: [0.3, 10], hang: [0.2, 10], updateFail: [0.5, 4], update: [0, 0] };
  const pen = (c) => KINDS.reduce((s, k) => s + Math.min(c[k] || 0, w[k][1]) * w[k][0], 0);
  return Math.max(1, Math.round((10 - pen(counts7) - pen(countsOlder) / 2) * 10) / 10);
}

/**
 * Turn the script output into a report: one row per day (oldest first), totals, the apps that crash most, and a score.
 * The two unexpected-shutdown events Windows writes for one power cut (41 and 6008) are counted once when within 10 minutes.
 */
function summarize(raw, now = new Date()) {
  let v; try { v = typeof raw === 'string' ? (raw.trim() ? JSON.parse(raw) : {}) : raw || {}; } catch (_) { throw new Error('Could not read the event logs'); }
  const days = Math.max(1, Math.min(90, Math.round(Number(v.days) || 30)));
  const list = (Array.isArray(v.events) ? v.events : v.events ? [v.events] : [])
    .map((e) => ({ e, k: kindOf(e), t: new Date(e && e.t) })).filter((r) => r.k && !Number.isNaN(r.t.getTime()) && r.t <= now)
    .sort((a, b) => a.t - b.t);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1));
  const rows = []; const byDay = new Map();
  for (let i = 0; i < days; i++) { const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i); const r = { date: dayKey(d) }; KINDS.forEach((k) => { r[k] = 0; }); rows.push(r); byDay.set(r.date, r); }
  const totals = {}; KINDS.forEach((k) => { totals[k] = 0; });
  const c7 = { ...totals }, cOld = { ...totals }; const apps = new Map(); const recent = []; let lastShutdown = -Infinity;
  const weekAgo = now.getTime() - 7 * 864e5;
  for (const { e, k, t } of list) {
    if (k === 'shutdown') { if (t - lastShutdown < 10 * 60e3) continue; lastShutdown = t.getTime(); }
    const r = byDay.get(dayKey(t)); if (!r) continue;
    r[k]++; totals[k]++; (t.getTime() >= weekAgo ? c7 : cOld)[k]++;
    if (k === 'crash' || k === 'hang') { const n = appName(e.x); const a = apps.get(n) || { app: n, crashes: 0, hangs: 0 }; a[k === 'crash' ? 'crashes' : 'hangs']++; apps.set(n, a); }
    if (k !== 'update') recent.push({ when: t.toISOString(), kind: k, label: KIND_LABEL[k], detail: k === 'crash' || k === 'hang' ? appName(e.x) : String(e.x || '').slice(0, 160) });
  }
  const boot = v.boot ? new Date(v.boot) : null;
  const uptimeHours = boot && !Number.isNaN(boot.getTime()) && boot <= now ? Math.round((now - boot) / 36e5 * 10) / 10 : null;
  return {
    days, rows, totals, score: score(c7, cOld), uptimeHours, boot: uptimeHours == null ? null : boot.toISOString(),
    topApps: [...apps.values()].sort((a, b) => (b.crashes + b.hangs) - (a.crashes + a.hangs) || a.app.localeCompare(b.app)).slice(0, 8),
    recent: recent.reverse().slice(0, 25)
  };
}

module.exports = { script, summarize, kindOf, score, KINDS, KIND_LABEL };
