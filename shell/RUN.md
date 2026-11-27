# Running Aurora Shell

Aurora Shell is a free, open-source (MIT) start menu, dock, taskbar, launcher and widgets for Windows 10/11.

## Start it

1. Install [Node.js](https://nodejs.org) 20 or newer.
2. Unzip this folder, open PowerShell in it, then run:

```powershell
npm install
npm start
```

`npm install` also fetches the Electron runtime (about 100 MB, once). Aurora Shell starts in the system tray: click the tray icon for the start menu.

Optional checks: `npm test` (unit tests) and `npm run smoke` (opens the real app with a throwaway profile, checks every screen, then closes).

## Default hotkeys

| What | Keys |
| --- | --- |
| Start menu | Ctrl+Alt+Space (or click the tray icon) |
| Launcher (Raycast-style) | Alt+Space, or Ctrl+Shift+Space if Alt+Space is taken |
| Quick note | Ctrl+Alt+N (or Alt+Shift+N) |
| App switcher | Ctrl+Alt+W (or Alt+Shift+W) |
| Snap window | Ctrl+Alt+Left / Right / Up (maximize) / Down (center) |
| Snap to quarters | Ctrl+Alt+U / I / J / K |
| Snap to thirds | Ctrl+Alt+D / F / G, two-thirds Ctrl+Alt+E / T |
| Shortcut cheat sheet | ? in the start menu |

If another app already uses a key, Aurora skips it and shows it in red under Settings > Snap hotkeys, where you can pick another. In the launcher, type `>` for commands, `clip` for clipboard, `win` for windows, `emoji` for emoji.

## Launcher extras

Type `find` for files, `script` for your scripts, `>` for commands (window snapping, system, power). Quick links, aliases, per-command hotkeys, the extension store, optional AI (your own key or a local Ollama model) and folder sync are in Settings. See `docs/EXTENSIONS.md`.

## Start-up

Settings > Start-up: start with Windows, open the menu on start, keep the launcher on in game mode, restart after a crash, and switch parts on or off.

## Where settings live

- Standalone: `%APPDATA%\Aurora Shell\settings.json` (plus `extensions\` for launcher plugins).
- Inside Aurora Settings: `%APPDATA%\Aurora Settings\aurora-shell\`.
- Settings > Backup saves everything to one file and restores it.

Clipboard history and image clips stay in memory only. Weather and the connection test only go online when you turn them on.

## Inside Aurora Settings

Aurora Settings ships the same code in its `shell/` folder. Open the **Aurora Shell** page there to start, stop or auto-start it.
