// Scheduled tasks that are not part of Windows: many apps hide an "autostart" here instead of in the Startup list.
// The PowerShell scripts are built here from checked values, and the output is parsed here, so both can be tested without Windows.

const TRIGGERS = {
  MSFT_TaskLogonTrigger: 'At sign-in', MSFT_TaskBootTrigger: 'At startup', MSFT_TaskDailyTrigger: 'Daily', MSFT_TaskWeeklyTrigger: 'Weekly',
  MSFT_TaskTimeTrigger: 'At a set time', MSFT_TaskIdleTrigger: 'When the PC is idle', MSFT_TaskEventTrigger: 'When an event is logged',
  MSFT_TaskSessionStateChangeTrigger: 'On lock, unlock or connect', MSFT_TaskRegistrationTrigger: 'When the task is created or changed', MSFT_TaskTrigger: 'Custom trigger'
};
const AUTOSTART = new Set(['MSFT_TaskLogonTrigger', 'MSFT_TaskBootTrigger']);

const LIST_SCRIPT = `
$out=@(); $ms=0
foreach($t in @(Get-ScheduledTask -ErrorAction SilentlyContinue)){
  if($t.TaskPath -like '\\Microsoft\\*'){ $ms++; continue }
  $trig=@($t.Triggers | Where-Object { $_ } | ForEach-Object { $_.CimClass.CimClassName })
  $act=@($t.Actions | Where-Object { $_ } | ForEach-Object { if($_.Execute){ ("$($_.Execute) $($_.Arguments)").Trim() } else { 'COM handler' } })
  $out+=[pscustomobject]@{name=$t.TaskName;path=$t.TaskPath;state="$($t.State)";author="$($t.Author)";triggers=$trig;actions=$act;desc="$($t.Description)"}
}
ConvertTo-Json -Depth 4 -Compress @{tasks=@($out);windowsTasks=$ms}`;

const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const str = (v, max) => (typeof v === 'string' ? v : v == null ? '' : String(v)).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const arr = (v) => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]);

/** Checks a task reference before it is put into a script. Windows task names and folders cannot hold control characters, and folders look like \Vendor\Sub\. */
function checkRef(path, name) {
  if (typeof name !== 'string' || !name.trim() || name.length > 238 || /[\u0000-\u001f\\/]/.test(name)) throw new Error('Unknown scheduled task');
  if (typeof path !== 'string' || path.length > 400 || !/^\\([^\\\u0000-\u001f]+\\)*$/.test(path)) throw new Error('Unknown scheduled task');
  if (/^\\Microsoft\\/i.test(path)) throw new Error('Windows tasks are not changed from here');
  return { path, name };
}

/** Parse the JSON from LIST_SCRIPT into tidy rows: autostart tasks first, then by name. */
function parse(out) {
  let v; try { v = typeof out === 'string' ? (out.trim() ? JSON.parse(out) : {}) : out || {}; } catch (_) { throw new Error('Could not read the scheduled tasks'); }
  const tasks = arr(v.tasks).filter((t) => t && typeof t === 'object').map((t) => {
    const classes = arr(t.triggers).map((c) => str(c, 80)).filter(Boolean);
    const state = str(t.state, 20) || 'Unknown';
    return {
      name: str(t.name, 238), path: str(t.path, 400) || '\\', state, enabled: state !== 'Disabled', author: str(t.author, 120), desc: str(t.desc, 300),
      triggers: [...new Set(classes.map((c) => TRIGGERS[c] || 'Other trigger'))], autostart: classes.some((c) => AUTOSTART.has(c)),
      actions: arr(t.actions).map((a) => str(a, 400)).filter(Boolean)
    };
  }).filter((t) => t.name);
  tasks.sort((a, b) => (a.autostart === b.autostart ? (a.path + a.name).localeCompare(b.path + b.name) : a.autostart ? -1 : 1));
  return { tasks, windowsTasks: Math.max(0, Number(v.windowsTasks) || 0) };
}

/** Script that turns one task on or off and prints its new state. */
function setScript(path, name, enabled) {
  checkRef(path, name);
  return `$t=Get-ScheduledTask -TaskPath ${q(path)} -TaskName ${q(name)} -ErrorAction Stop
if(${enabled ? '$true' : '$false'}){ Enable-ScheduledTask -InputObject $t | Out-Null } else { Disable-ScheduledTask -InputObject $t | Out-Null }
"$((Get-ScheduledTask -TaskPath ${q(path)} -TaskName ${q(name)}).State)"`;
}

/** Plain-language error for the usual failure: the task belongs to the system or another user. */
function friendlyError(msg) {
  const m = String(msg || '');
  if (/access is denied|0x80070005|E_ACCESSDENIED|PermissionDenied/i.test(m)) return 'Windows needs administrator rights to change this task. Open Task Scheduler as administrator to change it.';
  if (/No MSFT_ScheduledTask objects found|cannot find the file|0x80070002/i.test(m)) return 'That task no longer exists. Refresh the list.';
  return m.slice(0, 300) || 'Could not change the task';
}

module.exports = { LIST_SCRIPT, TRIGGERS, parse, checkRef, setScript, friendlyError, q };
