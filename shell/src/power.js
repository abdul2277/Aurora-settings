'use strict';
// Power menu. Each action maps to a FIXED Windows command; nothing from the renderer is
// passed to the command line. The main process always asks for confirmation first.
const SYS = (env = process.env) => (env.WINDIR || 'C:\\Windows') + '\\System32\\';

const ACTIONS = {
  lock:     { label: 'Lock',      confirm: false, cmd: (s) => [s + 'rundll32.exe', ['user32.dll,LockWorkStation']] },
  sleep:    { label: 'Sleep',     confirm: true,  cmd: (s) => [s + 'rundll32.exe', ['powrprof.dll,SetSuspendState', '0', '1', '0']] },
  signout:  { label: 'Sign out',  confirm: true,  cmd: (s) => [s + 'shutdown.exe', ['/l']] },
  restart:  { label: 'Restart',   confirm: true,  cmd: (s) => [s + 'shutdown.exe', ['/r', '/t', '0']] },
  shutdown: { label: 'Shut down', confirm: true,  cmd: (s) => [s + 'shutdown.exe', ['/s', '/t', '0']] }
};
const isPowerAction = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(ACTIONS, id);

function commandFor(id, env) {
  if (!isPowerAction(id)) throw new Error('Unknown power action');
  const [file, args] = ACTIONS[id].cmd(SYS(env));
  return { file, args };
}
function confirmText(id) {
  if (!isPowerAction(id)) throw new Error('Unknown power action');
  const label = ACTIONS[id].label;
  return { title: label, message: `${label} now?`, detail: 'Unsaved work in open apps may be lost.', buttons: [label, 'Cancel'] };
}
const menu = () => Object.entries(ACTIONS).map(([id, a]) => ({ id, label: a.label, confirm: a.confirm }));
module.exports = { ACTIONS, isPowerAction, commandFor, confirmText, menu };
