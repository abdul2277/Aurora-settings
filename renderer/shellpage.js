/* Aurora Shell page: start, stop and open the built-in start menu, dock, taskbar and launcher.
   The shell itself lives in ../shell (MIT, see shell/LICENSE) and runs inside this app's process. */
{
  const st = async () => { try { return await call('shellStatus'); } catch (_) { return { running: false }; } };
  const keyText = (k) => (k ? k.replace('Control', 'Ctrl') : 'none free');
  const AUTO = 'shellAutostart';
  PAGES.push({
    id: 'aurora-shell', icon: '🌌', title: 'Aurora Shell', sub: 'Start menu, dock, taskbar and launcher',
    sections: [
      { title: 'Shell', items: [
        { type: 'button', id: 'shell-start', label: 'Start Aurora Shell', desc: 'Adds a tray icon, start menu, dock, taskbar strip, widgets, files and the launcher', kw: 'start menu dock taskbar launcher raycast tray shell', btn: 'Start',
          run: async () => { const s = await call('shellStart'); return s.running ? `Aurora Shell is running. Launcher: ${keyText(s.launcherKey)}. Click the tray icon for the start menu.` : 'Aurora Shell did not start'; } },
        { type: 'button', id: 'shell-menu', label: 'Open the start menu', desc: 'Apps, notes, widgets, tools, files and shell settings', kw: 'start menu', btn: 'Open',
          run: async () => ((await call('shellOpenMenu')).ok ? 'Opened' : 'Start Aurora Shell first') },
        { type: 'button', id: 'shell-launcher', label: 'Open the launcher', desc: 'Search apps, windows, commands, clipboard, emoji and more', kw: 'launcher raycast command palette', btn: 'Open',
          run: async () => ((await call('shellOpenLauncher')).ok ? 'Opened' : 'Start Aurora Shell first') },
        { type: 'button', id: 'shell-stop', label: 'Stop Aurora Shell', desc: 'Closes the shell windows and tray icon and frees its hotkeys. Aurora Settings keeps running', kw: 'quit close shell', btn: 'Stop',
          run: async () => { await call('shellStop'); return 'Aurora Shell stopped'; } },
        { type: 'button', id: 'shell-auto', label: 'Start with Aurora Settings', desc: 'Turn on to start the shell every time Aurora Settings opens', kw: 'autostart startup shell', btn: 'Turn on or off',
          run: async () => { const on = !prefs.get(AUTO); prefs.set(AUTO, on); if (on) await call('shellStart'); return on ? 'The shell will start with Aurora Settings' : 'The shell will no longer start automatically'; } },
        { type: 'button', id: 'shell-status', label: 'Status', desc: 'Is the shell running, and which hotkeys did it get', kw: 'hotkeys status', btn: 'Check',
          run: async () => {
            const s = await st();
            if (!s.running) return 'Not running';
            const failed = (s.hotkeys && s.hotkeys.failed) || [];
            return `Running. Launcher: ${keyText(s.launcherKey)}.` + (failed.length ? ` Hotkeys taken by other apps: ${failed.map(keyText).join(', ')}.` : '');
          } }
      ] }
    ]
  });
  // Optional autostart once the app (and prefs) have loaded.
  window.addEventListener('load', () => { try { if (window.prefs ? window.prefs.get(AUTO) : prefs.get(AUTO)) call('shellStart').catch(() => {}); } catch (_) { /* prefs not ready */ } });
}
