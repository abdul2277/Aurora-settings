'use strict';
// Tray menu model. Actions are ids; the main process maps them to real behaviour.
const ACTIONS = ['toggle-start', 'launcher', 'toggle-dock', 'toggle-winkey', 'toggle-taskbar', 'new-sticky', 'restore-windows', 'settings', 'import-theme', 'export-theme', 'reload',
  'power:lock', 'power:sleep', 'power:signout', 'power:restart', 'power:shutdown', 'quit'];
function buildMenuModel(state = {}) {
  return [
    { id: 'toggle-start', label: 'Show start menu' },
    { id: 'launcher', label: 'Open launcher' },
    { id: 'toggle-dock', label: state.dockVisible === false ? 'Show dock' : 'Hide dock' },
    { id: 'toggle-winkey', label: state.winKey ? 'Win key opens Windows Start' : 'Win key opens Aurora' },
    { id: 'toggle-taskbar', label: state.taskbar ? 'Normal Windows taskbar' : 'Styled Windows taskbar' },
    { id: 'new-sticky', label: 'New sticky note' },
    { id: 'restore-windows', label: 'Restore Windows defaults...' },
    { type: 'separator' },
    { id: 'settings', label: 'Settings' },
    { id: 'import-theme', label: 'Import theme...' },
    { id: 'export-theme', label: 'Export theme...' },
    { id: 'reload', label: 'Reload shell' },
    { type: 'separator' },
    { label: 'Power', submenu: [
      { id: 'power:lock', label: 'Lock' },
      { id: 'power:sleep', label: 'Sleep' },
      { id: 'power:signout', label: 'Sign out' },
      { id: 'power:restart', label: 'Restart' },
      { id: 'power:shutdown', label: 'Shut down' }
    ] },
    { type: 'separator' },
    { id: 'quit', label: 'Quit Aurora Shell' }
  ];
}
const isKnownAction = (id) => ACTIONS.includes(id);
module.exports = { ACTIONS, buildMenuModel, isKnownAction };
