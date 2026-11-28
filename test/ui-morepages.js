// UI tests for Keyboard shortcuts, Stability history, app scheduled tasks and Glass styles (renderer + mock API, headless Chromium).
// On Windows without Playwright's own Chromium, set PW_CHANNEL=msedge to use the installed Edge.
const path = require('path'); const assert = require('assert');
let pw; try { pw = require('playwright'); } catch (_) { pw = require('/opt/node-tools/node_modules/playwright'); }
const URL_ = (q) => require('url').pathToFileURL(path.join(__dirname, '..', 'renderer', 'index.html')).href + '?' + q;
(async () => {
  const browser = await pw.chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}); const errors = [];
  const open = async (pageId, focus) => { const page = await browser.newPage({ viewport: { width: 1280, height: 900 } }); await page.addInitScript(() => { try { localStorage.setItem('aiFirstRun', '1'); } catch (_) {} });
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); }); await page.goto(URL_('platform=win32')); await page.waitForFunction(() => typeof go === 'function' && window.PAGES); await page.waitForTimeout(2300); await page.evaluate(([p, f]) => go(p, f), [pageId, focus]); return page; };
  const shot = async (p, n) => { if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, n + '.png'), fullPage: false }); };

  // Keyboard shortcuts: status pills, clashes, in-app list, checker, Windows list filter
  let p = await open('hotkeys');
  await p.waitForSelector('[data-accel="Control+Alt+A"]'); assert.ok(await p.isVisible('[data-accel="Control+Alt+A"] >> text=Working'));
  assert.ok(await p.isVisible('[data-accel="Control+Alt+K"] >> text=In use elsewhere')); assert.ok(await p.isVisible('[data-conflicts="1"] >> text=also a Windows shortcut'));
  assert.ok(await p.isVisible('text=Command bar: search settings or type a command'), 'in-app shortcuts are listed');
  await p.fill('#hk-test-input', 'Ctrl+Alt+J'); await p.click('#page button:has-text("Check")'); await p.waitForSelector('#hk-test-out.store-ok:has-text("is free")');
  await p.fill('#hk-test-input', 'K'); await p.press('#hk-test-input', 'Enter'); await p.waitForSelector('#hk-test-out.store-err:has-text("block normal typing")');
  await p.focus('#hk-test-input'); await p.fill('#hk-test-input', ''); await p.keyboard.press('Control+Alt+KeyK'); assert.equal(await p.inputValue('#hk-test-input'), 'Ctrl+Alt+K', 'pressing a combo fills the box');
  await p.press('#hk-test-input', 'Enter'); await p.waitForSelector('#hk-test-out.store-err:has-text("already taken")');
  await p.waitForSelector('[data-win="Win+V"]'); await p.fill('#page input[placeholder^="Filter"]', 'snip'); await p.waitForFunction(() => !document.querySelector('[data-win="Win+V"]'));
  assert.ok(await p.isVisible('[data-win="Win+Shift+S"]')); await shot(p, 'hotkeys'); await p.close();

  // Stability history
  p = await open('reliability'); await p.waitForSelector('#rel-score:has-text("6.4")'); assert.equal(await p.locator('#rel-chart > div').count(), 30);
  assert.ok(await p.isVisible('[data-app="chrome.exe"] >> text=3 crashes, 1 freeze')); assert.ok(await p.isVisible('text=Blue screen: 0x0000001a'));
  await p.selectOption('#page select', '7'); await p.waitForFunction(() => document.querySelectorAll('#rel-chart > div').length === 7); await shot(p, 'reliability'); await p.close();

  // Boot time (on the Stability page) and who used the camera, mic or location (on Privacy)
  p = await open('reliability', 'boottime'); await p.waitForSelector('#bt-avg:has-text("24.7 s")'); assert.equal(await p.locator('#bt-chart > i').count(), 7); assert.ok(await p.isVisible('text=Getting slower')); await p.close();
  p = await open('privacy', 'privacyuse'); await p.waitForSelector('#pu-now:has-text("Discord.exe is using your microphone")'); assert.equal(await p.locator('[data-pu]').count(), 3);
  await p.click('#page button:has-text("Camera (1)")'); await p.waitForFunction(() => document.querySelectorAll('[data-pu]').length === 1); assert.ok(await p.isVisible('[data-pu="Microsoft.WindowsCamera"] >> text=Allowed')); await p.close();

  // Start menu / Taskbar / Dock styles: live preview, apply, optional tools (all three sections share one page)
  p = await open('startmenu', 'startstyles'); const SP = '[data-page="start"]', TP = '[data-page="taskbar"]', DP = '[data-page="dock"]';
  await p.waitForSelector(`${SP} [data-style="classic"]`); await p.waitForSelector(`${TP} [data-style="autohide"]`); await p.waitForSelector(`${DP} [data-style="everywhere"]`);
  assert.equal(await p.getAttribute('#ss-bar', 'data-align'), 'center');
  await p.click(`${SP} [data-style="classic"]`); await p.waitForFunction(() => document.getElementById('ss-bar').dataset.align === 'left'); assert.equal(await p.getAttribute('#ss-preview', 'data-style'), 'classic');
  await p.click(`${SP} button:has-text("Apply to Aurora Shell")`); await p.waitForSelector('#toast:has-text("Classic applied")'); assert.deepEqual(await p.evaluate(() => window.__startStyle.calls), [['apply', 'classic']]);
  assert.ok(await p.isVisible('#ss-openshell >> text=MIT license')); await p.click('#ss-openshell button:has-text("Install with winget")'); await p.waitForSelector('.ask-back'); await p.click('.ask-back button:has-text("Cancel")');
  assert.equal(await p.evaluate(() => window.__startStyle.calls.length), 1, 'nothing installs without confirming');
  await p.click('#ss-openshell button:has-text("Install with winget")'); await p.click('.ask-back button.primary'); await p.waitForSelector('#ss-openshell >> text=Installed'); assert.deepEqual(await p.evaluate(() => window.__startStyle.calls[1]), ['install']);
  // taskbar
  await p.click(`${TP} [data-style="autohide"]`); await p.waitForFunction(() => document.getElementById('taskbar-bar').dataset.autohide === 'true');
  await p.click(`${TP} button:has-text("Apply to Aurora Shell")`); await p.waitForFunction(() => (window.__styleCalls || []).some((c) => c[0] === 'apply' && c[1] === 'taskbar' && c[2] === 'autohide'));
  assert.ok(await p.isVisible(`${TP} [data-tool="windhawk"] >> text=GPL-3.0`));
  await p.click(`${TP} [data-tool="windhawk"] button:has-text("Install")`); await p.click('.ask-back button:has-text("Cancel")'); assert.ok(!(await p.evaluate(() => window.__styleCalls)).some((c) => c[0] === 'install'), 'cancel installs nothing');
  // dock
  await p.click(`${DP} [data-style="everywhere"]`); await p.waitForSelector(`${DP} >> text=also on your other monitors`);
  assert.equal(await p.locator(`${DP} [data-tool="opentaskbar"] button:has-text("Install")`).count(), 0, 'link-only tools have no install button'); await p.click(`${DP} [data-style="leftrail"]`); await p.waitForFunction(() => { const b = document.getElementById('dock-bar'); return b.dataset.position === 'left' && b.dataset.indicators === 'false' && b.dataset.icon === 'small'; }); assert.ok(await p.isVisible(`${DP} >> text=dock on the left`));
  await p.click(`${TP} [data-style="autohide"]`); await p.waitForFunction(() => { const b = document.getElementById('taskbar-bar'); return b.dataset.floating === 'true' && b.dataset.icon === 'large' && b.dataset.labels === 'hover'; }); assert.ok(await p.isVisible(`${TP} >> text=one button per window`));
  await p.evaluate(() => go('autostart', 'shellstartup')); await p.waitForSelector('[data-page="shellstartup"] [data-flag="restartOnCrash"]'); assert.ok(await p.isVisible('text=may start twice'));
  await p.click('[data-flag="openMenuOnStart"] .switch'); await p.click('[data-module="shelf"] .switch'); await p.waitForFunction(() => window.__startup.length === 2); assert.deepEqual(await p.evaluate(() => window.__startup), [{ openMenuOnStart: true }, { modules: { shelf: true } }]);
  await shot(p, 'styles'); await p.close();

  // Auto-start and launcher hotkey
  p = await open('autostart'); await p.waitForSelector('[data-mode="launcher"]'); assert.ok(await p.isVisible('[data-mode="tray"] >> text=✓'));
  await p.click('[data-mode="launcher"] button'); await p.waitForSelector('[data-mode="launcher"] >> text=✓'); assert.deepEqual(await p.evaluate(() => window.__autostart), [['mode', 'launcher']]);
  assert.ok(await p.isVisible('#as-features >> text=Open apps and files'));
  await p.fill('#as-hotkey-input', 'Ctrl+Alt+K'); await p.click('#as-hotkey button:has-text("Set hotkey")'); await p.waitForSelector('#as-hotkey-out.store-err:has-text("already used by another app")');
  await p.fill('#as-hotkey-input', 'Ctrl+Shift+Space'); await p.click('#as-hotkey button:has-text("Set hotkey")'); await p.waitForSelector('#as-hotkey-out.store-ok:has-text("Control + Shift + Space")');
  await p.close();

  // Launcher backup and sync
  p = await open('autostart', 'launchersync'); await p.waitForSelector('[data-page="sync"] #sync-folder'); assert.ok(await p.isVisible('text=No folder chosen yet.')); assert.equal(await p.locator('[data-page="sync"] button:has-text("Restore from the folder")').count(), 0);
  await p.click('#sync-folder button:has-text("Choose folder")'); await p.waitForSelector('#sync-folder >> text=OneDrive/Aurora'); await p.click('#sync-folder button:has-text("Save both to the folder")'); await p.waitForSelector('[data-kind="launcher"] button:has-text("Restore from the folder")');
  assert.ok(await p.isVisible('text=On this PC: 3 quick links, 2 snippets, 5 notes, 4 to-dos.'));
  await p.click('[data-kind="shell"] button:has-text("Restore from the folder")'); await p.click('.ask-back button:has-text("Cancel")'); assert.ok(!(await p.evaluate(() => window.__sync)).some((c) => c[0] === 'restore'), 'cancel restores nothing');
  await p.click('[data-kind="shell"] button:has-text("Restore from the folder")'); await p.click('.ask-back button.primary'); await p.waitForSelector('#toast:has-text("Restart Aurora Shell")');
  assert.deepEqual(await p.evaluate(() => window.__sync), [['save', 'both', 'folder'], ['restore', 'shell', 'folder']]); await shot(p, 'sync'); await p.close();

  // Real taskbar transparency and Windows key
  p = await open('startmenu', 'realtaskbar'); await p.waitForSelector('[data-page="realtaskbar"] [data-state="maximized"]'); assert.ok(await p.isVisible('text=Run only one taskbar transparency tool'));
  assert.equal(await p.getAttribute('[data-state="normal"] [data-look]', 'data-look'), 'acrylic');
  await p.selectOption('[data-state="normal"] select', 'blur'); await p.waitForFunction(() => document.querySelector('[data-state="normal"] [data-look]').dataset.look === 'blur');
  await p.click('[data-page="realtaskbar"] [data-preset="clear"]'); await p.waitForFunction(() => [...document.querySelectorAll('[data-state] [data-look]')].every((x) => x.dataset.look === 'clear')); assert.equal(await p.locator('[data-state="start"] input[type=color]').isDisabled(), true, 'clear has no colour');
  await p.click('[data-page="realtaskbar"] button:has-text("Apply to Aurora Shell")'); await p.waitForFunction(() => (window.__tb || []).length === 1);
  const sent = await p.evaluate(() => window.__tb[0].taskbarStyle); assert.equal(sent.enabled, true); assert.equal(sent.maximized.look, 'clear');
  await p.click('#rt-winkey .switch'); await p.waitForFunction(() => (window.__tb || []).some((c) => c.replaceStart === true)); await shot(p, 'realtaskbar'); await p.close();

  // Windows look and behaviour presets
  p = await open('personalization', 'lookpresets'); await p.waitForSelector('[data-preset="calm"]'); assert.equal(await p.getAttribute('[data-preset="calm"] [data-changes]', 'data-changes'), '2'); assert.ok(await p.isVisible('[data-preset="calm"] >> text=Widgets button → off'));
  assert.equal(await p.locator('[data-preset="glass"] button').isDisabled(), true, 'nothing to apply when already set');
  await p.click('[data-preset="calm"] button:has-text("Apply")'); await p.click('.ask-back button:has-text("Cancel")'); assert.equal((await p.evaluate(() => window.__look)).length, 0, 'cancel changes nothing');
  await p.click('[data-preset="calm"] button:has-text("Apply")'); await p.click('.ask-back button.primary'); await p.waitForSelector('#lp-undo'); assert.deepEqual(await p.evaluate(() => window.__look), [['apply', 'calm']]);
  await p.click('#lp-undo button'); await p.click('.ask-back button.primary'); await p.waitForFunction(() => !document.getElementById('lp-undo')); assert.deepEqual(await p.evaluate(() => window.__look), [['apply', 'calm'], ['undo']]); await p.close();

  // Window effects, schedules, volume rules, restore
  p = await open('windowfx', 'windoweffects'); const FP = '[data-page="windowfx"]'; await p.waitForSelector(`${FP} [data-rule="notepad"]`); assert.ok(await p.isVisible(`${FP} [data-rule="notepad"] >> text=opacity 85%`));
  await p.fill('#fx-add [data-f="app"]', 'calc'); await p.click('#fx-add button:has-text("Add rule")'); await p.waitForSelector('#fx-add-out.store-err:has-text("at least one effect")');
  await p.check('#fx-add [data-f="dark"]'); await p.click('#fx-add button:has-text("Add rule")'); await p.waitForSelector(`${FP} [data-rule="calc"]`); assert.ok(await p.isVisible(`${FP} [data-rule="calc"] >> text=dark title bar`));
  assert.equal((await p.evaluate(() => window.__wfx)).filter((c) => c.fx).length, 1);
  await p.click(`${FP} [data-row="fx-enabled"] .switch`); await p.waitForFunction(() => window.__wfx.some((c) => c.fx && c.fx.enabled === true));
  await p.click(`${FP} [data-rule="calc"] button:has-text("Remove")`); await p.waitForFunction(() => !document.querySelector('[data-rule="calc"]'));
  await p.click(`${FP} [data-row="sch-wall"] .switch`).catch(() => {}); await p.click(`${FP} [data-row="sch-theme"] .switch`); await p.waitForFunction(() => window.__wfx.some((c) => c.schedule && c.schedule.theme.enabled === true));
  await p.fill('[data-f="vapp"]', 'bad name'); await p.click(`${FP} [data-section="volume"] button:has-text("Add")`); await p.waitForSelector('#vol-out.store-err'); await p.fill('[data-f="vapp"]', 'chrome'); await p.fill('[data-f="vval"]', '25'); await p.click(`${FP} [data-section="volume"] button:has-text("Add")`); await p.waitForSelector(`${FP} [data-vol="chrome"]`); assert.ok(await p.isVisible(`${FP} [data-vol="spotify"] >> text=spotify = 40%`));
  assert.ok(await p.isVisible('#fx-restore >> text=3 Windows settings, 1 window behaviour'));
  await p.click('#fx-restore button:has-text("Restore Windows defaults")'); await p.click('.ask-back button:has-text("Cancel")'); assert.ok(!(await p.evaluate(() => window.__wfx)).some((c) => c[0] === 'restore'), 'cancel restores nothing');
  await p.click('#fx-restore button:has-text("Restore Windows defaults")'); await p.click('.ask-back button.primary'); await p.waitForFunction(() => window.__wfx.some((c) => c[0] === 'restore')); await shot(p, 'windowfx'); await p.close();

  // Scheduled tasks on the Apps page
  p = await open('apps', 'schedtasks'); await p.waitForSelector('[data-task="\\\\GoogleSystem\\\\GoogleUpdaterTaskUser"]');
  assert.equal(await p.locator('[data-task]').count(), 2, 'only autostart tasks by default'); assert.ok(await p.isVisible('text=187 Windows tasks are not listed'));
  await p.check('text=Show all 3 app tasks'); await p.waitForFunction(() => document.querySelectorAll('[data-task]').length === 3);
  const sw = p.locator('[data-task="\\\\Spotify Helper"] .switch'); assert.equal(await sw.locator('input').isChecked(), false); await sw.click(); await p.waitForSelector('#toast:has-text("Spotify Helper turned on")'); assert.equal(await sw.locator('input').isChecked(), true);
  await shot(p, 'schedtasks'); await p.close();

  // Glass styles: presets apply CSS to the whole app, sliders change it, reset removes it, and it survives a reload
  p = await open('personalization', 'glassstyles'); await p.waitForSelector('.glass-chips [data-glass="liquid"]');
  assert.equal(await p.evaluate(() => document.getElementById('aurora-glass-style')), null, 'default look adds no CSS');
  await p.click('.glass-chips [data-glass="liquid"]'); await p.waitForFunction(() => document.documentElement.dataset.glassstyle === 'liquid');
  assert.match(await p.evaluate(() => getComputedStyle(document.querySelector('.sidebar')).backdropFilter), /blur\(30px\)/);
  await p.locator('[data-glass-key="blur"]').fill('12'); await p.waitForFunction(() => /blur\(12px\)/.test(getComputedStyle(document.querySelector('.sidebar')).backdropFilter));
  await p.reload(); await p.waitForFunction(() => typeof go === 'function'); await p.waitForTimeout(1500); assert.equal(await p.evaluate(() => document.documentElement.dataset.glassstyle), 'liquid', 'saved across restarts');
  assert.match(await p.evaluate(() => document.getElementById('aurora-glass-style').textContent), /blur\(12px\)/);
  await p.evaluate(() => go('personalization', 'glassstyles')); await p.waitForSelector('#page button:has-text("Back to the default look")'); await shot(p, 'glass');
  await p.click('#page button:has-text("Back to the default look")'); await p.waitForFunction(() => !document.documentElement.dataset.glassstyle && !document.getElementById('aurora-glass-style'));
  await p.close();

  // Search finds the new pages
  p = await open('home'); await p.keyboard.press('Control+k'); await p.fill('#paletteInput', 'blue screen'); await p.waitForSelector('#paletteResults >> text=Stability'); await p.close();

  await browser.close(); const all = [...new Set(errors)]; all.forEach((e) => console.log('ERR', e.slice(0, 200))); console.log('new pages UI tests: ' + (all.length ? 'FAILED' : 'PASSED')); process.exit(all.length ? 1 : 0);
})().catch((e) => { console.error('UI TEST FAILED:', e.message.split('\n').slice(0, 12).join('\n')); process.exit(2); });
