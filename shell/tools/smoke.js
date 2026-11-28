'use strict';
// Real-Electron smoke test: launches the shell with isolated settings, loads the UI,
// checks the DOM and IPC wiring, writes a JSON report and exits. No apps or power actions run.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const electron = require('electron');            // path to the Electron binary
const out = path.join(os.tmpdir(), `aurora-smoke-${process.pid}.json`);
const child = spawn(electron, ['.'], { cwd: path.join(__dirname, '..'), env: { ...process.env, AURORA_SMOKE: out }, stdio: 'inherit' });
const timer = setTimeout(() => { console.error('smoke: timed out after 90s'); child.kill(); process.exit(1); }, 90000);
child.on('exit', () => {
  clearTimeout(timer);
  if (!fs.existsSync(out)) { console.error('smoke: no report written'); process.exit(1); }
  const r = JSON.parse(fs.readFileSync(out, 'utf8'));
  console.log(JSON.stringify(r, null, 2));
  const d = r.dom || {};
  const problems = [
    ...r.errors,
    d.bridge !== 'object' && 'preload bridge missing',
    !(d.apps > 0) && 'start menu list is empty',
    !(d.presets >= 9) && 'theme presets missing',
    d.power !== 5 && 'power buttons missing',
    !d.clock && 'clock is empty',
    !(d.hotkeyRows > 0) && 'hotkey list is empty',
    !(d.calc && /^= 14/.test(d.calc[0])) && 'calculator did not answer 2+3*4',
    !(d.settingsSearch && d.settingsSearch.some((t) => /Bluetooth/.test(t))) && 'settings search found nothing for "bluetooth"',
    !d.status && 'status area is empty',
    !d.notesTab && 'notes tab missing',
    !(r.launcher && r.launcher.calc && /= 14/.test(r.launcher.calc[0])) && 'launcher calculator failed',
    !(r.launcher && r.launcher.convert && /6\.21/.test(r.launcher.convert[0])) && 'launcher converter failed',
    !(r.launcher && r.launcher.command && /dark mode/i.test(r.launcher.command[0])) && 'launcher commands failed',
    !(r.launcher && r.launcher.app && /Notepad/.test(r.launcher.app[0])) && 'launcher app search failed',
    !(d.filesListed > 0) && 'files tab listed nothing',
    !(d.volume && /%|Muted/.test(d.volume)) && 'volume not read',
    !d.tourShown && 'welcome tour did not show on first run',
    !(d.calendarCells >= 28) && 'calendar widget empty',
    !(d.memText && /GB/.test(d.memText)) && 'system stats missing',
    !(d.gridCells === 6) && 'grid snap picker missing',
    !(d.cornerOptions === 6) && 'hot corner options missing',
    !(d.glassChips === 8) && 'glass styles missing',
    !(d.plugins >= 4) && 'plugin gallery empty',
    d.glassFilter !== 'url(#aurora-liquid)' && 'liquid glass not applied',
    !d.liquidFilterInPage && 'liquid filter missing',
    !(d.todoAdded && /Smoke task/.test(d.todoAdded)) && 'to-do not added',
    !(d.disks > 0) && 'disk usage empty',
    !(d.suggestions && /Notepad/.test(d.suggestions)) && 'suggestions row empty',
    !d.captureWindow && 'quick note window did not open',
    !d.captureSaved && 'quick note not saved',
    d.rulesSaved !== 1 && 'window rule not saved',
    !/notepad = right/.test(d.rulesText || '') && 'window rules not shown',
    !(d.galleryChips >= 8) && 'theme gallery empty',
    typeof d.mixerRows !== 'number' && 'mixer did not load',
    !(d.switcherTiles > 0) && 'app switcher empty',
    !d.rulerOpen && 'ruler did not open',
    !d.rulerClosedByEsc && 'ruler did not close on Esc',
    !(d.tiles >= 3) && 'live tiles missing',
    !/Smoke/.test(d.notifs || '') && 'notification history empty',
    typeof d.brightnessHidden !== 'boolean' && 'quick settings missing',
    !d.orgInfo && 'desktop organizer did not load',
    !(d.walls >= 1) && 'wallpapers per monitor missing',
    !d.shelfOpen && 'shelf did not open',
    d.groupItems !== 1 && 'desktop group did not show its folder',
    d.contrastOn !== 'rgb(0, 0, 0)' && 'high contrast not applied',
    d.zoom !== '1.15' && 'text size not applied',
    !d.groupClosed && 'desktop group did not close',
    !d.dockWindow && 'edge dock did not open',
    d.dockVertical !== 2 && 'left dock is not vertical with 2 apps',
    d.menuStyle !== 'flex' && 'Windows 7 menu style not applied',
    !d.labelsNever && 'taskbar label setting not applied',
    !(d.settings9 && d.settings9.layout === 'win7' && d.settings9.mods === 7 && /gh \| GitHub/.test(d.settings9.qlinks) && d.settings9.store >= 8) && 'batch 9 settings not shown',
    !(Array.isArray(d.scripts) && d.scripts.some((s) => s.title === 'Say hello' && s.mode === 'output')) && 'script command not listed',
    !/AI is off/.test(d.aiOffError || '') && 'AI should be off by default',
    !(d.startupStatus && d.startupStatus.embedded === false) && 'start-up status missing',
    !d.dockClosed && 'edge dock did not close',
    !(d.b10 && d.b10.logo && d.b10.tabIcons === 6 && d.b10.tbRows === 3 && d.b10.wk === false) && 'batch 10 settings or icons missing',
    !d.sticky && 'sticky note did not open', !d.stickySaved && 'sticky note text not saved', !d.stickyClosed && 'sticky note did not close',
    !d.colourPicker && 'colour picker could not read the screen',
    !(Array.isArray(d.tweaks) && d.tweaks.length === 11 && d.tweaks.filter((t) => t.on !== null).length >= 3) && 'Windows look tweaks could not be read',
    !(d.fxStatus && d.fxStatus.effects === 'off') && 'window effects should be off by default',
    !(d.tiled > 0 && d.tileSaved) && 'tiling did not plan or save an undo point',
    !(d.b11 && d.b11.tweakRows === 11 && d.b11.fxOn === false && d.b11.sc === '19:00') && 'batch 11 settings not shown',
    !(d.nativeStatus && d.nativeStatus.winKey === 'off' && d.nativeStatus.taskbar === 'off') && 'native helpers should be off by default',
    !(r.launcher && r.launcher.quickLink && /GitHub: aurora/.test(r.launcher.quickLink[0])) && 'quick link not offered',
    !(r.launcher && r.launcher.alias && /np/.test(r.launcher.alias[0])) && 'alias not offered',
    !(r.launcher && r.launcher.script && /Say hello/.test(r.launcher.script[0])) && 'script not offered',
    !(r.launcher && r.launcher.find && /Search your files/.test(r.launcher.find[0])) && 'file search not offered',
    !(r.launcher && r.launcher.winCmd && r.launcher.winCmd.some((t) => /left half/.test(t))) && 'window command not offered',
    !(r.launcher && r.launcher.bookmark && r.launcher.bookmark.some((t) => /GitHub/.test(t))) && 'bookmark not in launcher'
  ].filter(Boolean);
  if (problems.length) { console.error('smoke: FAIL\n- ' + problems.join('\n- ')); process.exit(1); }
  console.log('smoke: PASS (screenshot: ' + out.replace(/\.json$/, '.png') + ')');
});
