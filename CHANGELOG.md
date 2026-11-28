# Changelog

## Unreleased
Added: Keyboard shortcuts page (Aurora hotkey status, clash finder, "is this combo free?" checker, Windows shortcut cheat sheet), Stability history page (crashes, freezes, blue screens, sudden shutdowns, score), scheduled-task autostarts on the Apps page, Glass styles on the Personalization page, Boot time history (Stability page), and a camera/microphone/location usage report on the Privacy page. All clean-room, with tests.
Added: Start menu styles, Taskbar styles and Dock styles (on the Start & Taskbar page): presets with live preview that write to Aurora Shell's settings file, plus optional winget installs of Open-Shell, Windhawk, TranslucentTB, Seelen UI and Rainmeter. See THIRD_PARTY_NOTICES.md.
Added: Auto-start & launcher page (start with Windows in tray or launcher-only mode, set the quick-bar hotkey, list of what the launcher can do).
Added: Launcher backup and sync (Auto-start & launcher page): save or restore launcher data and Aurora Shell settings as files, or keep them in a folder synced by OneDrive/Dropbox/Syncthing.
Added: style presets now set Aurora Shell 0.10 layout (menu style, icon size, floating bar, labels, grouping, dock position, dock window, indicators, docks per monitor); Aurora Shell start-up options on the Auto-start page; backups leave out AI, sync and start-up choices.
Added: real taskbar transparency (clear, tinted, blur, acrylic per state) and Windows-key-opens-Aurora-menu switches for Aurora Shell 0.11, with a warning when TranslucentTB is installed.
Added: Windows look and behaviour presets (Clean and calm, Power user, Minimal desktop, Classic feel, Focus mode, Dark and glass) with a preview of every change and Undo.
Added: Window effects page for Aurora Shell 0.12 (per-app window rules, accent border, focus follows mouse, animations, schedules, volume rules) and Restore Windows defaults; saved originals are never backed up.
Fixed: changing background settings no longer removes the launcher's and other global hotkeys.

## 1.39.0
See "New in 1.39" in README.md.

Fixed: Store showed finished updates as still pending; update check hid GitHub rate limits; download stream errors could crash the app; a background check could discard a downloaded update; failed portable updates could delete the working app; manual update checks used a stale cache; update-download timer leaked; Drop notification key used a missing field; the Edge AI switch left page-content access on; four add-on ids were shared by two add-ons each; the Bluetooth profile filter dropped the default A2DP mode.
Added: redesigned Store, built-in machine-wide AI switch, encrypted Drop, file lock, Bluetooth audio/LDAC page, seven add-ons, test suite.
