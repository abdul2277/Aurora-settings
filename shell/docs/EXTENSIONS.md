# Extending the Aurora Launcher

Everything here is plain files you control. Nothing is downloaded or run without you adding it.

## 1. JSON extensions (safe actions only)

Put `.json` files in the **extensions** folder (Settings > Launcher > Extensions > Open folder), then press **Reload**.

```json
{
  "name": "Developer search",
  "commands": [
    { "title": "Search MDN", "keyword": "mdn", "action": { "type": "url", "url": "https://developer.mozilla.org/search?q={query}" } },
    { "title": "Copy sign-off", "keyword": "bye", "action": { "type": "copy", "text": "Best regards, {date}" } },
    { "title": "Notepad", "action": { "type": "app", "id": "notepad" } },
    { "title": "Display settings", "action": { "type": "setting", "id": "settings-display" } }
  ]
}
```

| Action | Does | Notes |
| --- | --- | --- |
| `url` | Opens a link in your browser | https only. `{query}` is what you typed after the keyword. |
| `copy` | Copies text | `{date}`, `{time}`, `{query}` are filled in. |
| `app` | Starts an app the start menu knows | Use the app id. |
| `setting` | Opens a Windows Settings page | Ids start with `settings-`. |

`keyword` lets you type `mdn fetch` to run a command with text. Limits: 64 KB per file, 50 commands per file.
The **Extension store** in Settings installs ready-made files of this kind with one click.

## 2. Script commands (your own scripts)

Put `.ps1`, `.cmd` or `.bat` files in the **scripts** folder (Settings > Launcher > Scripts > Open folder).
They appear in the launcher (type `script` to list only them). Optional header lines:

```powershell
# @aurora title: Clear my Downloads
# @aurora mode: output        (silent shows a notification; output shows what the script printed)
# @aurora keyword: cleandl
Get-ChildItem $env:USERPROFILE\Downloads -Filter *.tmp | Remove-Item
"Done"
```

For `.cmd` and `.bat` use `:: @aurora title: ...`. Aurora asks before a script's first run and again whenever the file
changes. Scripts run with your own permissions, a 60 second time limit, and PowerShell's RemoteSigned policy.

## 3. Quick links

Settings > Launcher > Quick links, one per line: `keyword | Name | https://example.com/search?q={query}`.
Type `keyword your text` in the launcher.

## 4. Aliases and per-command hotkeys

- Aliases, one per line: `np = app:notepad`, `dm = cmd:system:dark`, `clean = script:clean.ps1`, `gh = link:gh`.
- Hotkeys, one per line: `Ctrl+Alt+1 = app:notepad`. Targets use the same `app:`, `cmd:`, `script:`, `link:` forms.

Command ids are shown in the launcher when you type `>`; the ones used most: `system:dark`, `system:light`,
`desktop:snip`, `win:left`, `win:right`, `win:maximize`, `win:next-display`, `sys:recycle`, `tab:widgets`, `capture:new`.

## 5. Library files

Settings > Launcher > Library exports snippets, quick links, aliases, hotkeys and bookmarks to one file
(`"format": "aurora-library"`). Importing merges by name, so it never deletes what you already have.

## 6. Optional AI

Off by default. Settings > AI: pick an OpenAI-compatible service (paste your own API key) or a local model through
Ollama (`http://localhost:11434`, no key). In the launcher type `ai ...`, `translate ...`, `fix ...` or `summarize ...`.
The key is stored encrypted for your Windows account (not in settings, backups, sync or library files) and is only
sent to the address you entered.
