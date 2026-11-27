'use strict';
// Windows Settings pages reachable from start menu search. The renderer sends an id only;
// the main process maps it to a fixed ms-settings: URI from this allowlist.
// Works in Node (require) and in the sandboxed renderer (window.AuroraSettingsLinks).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AuroraSettingsLinks = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const LINKS = [
    ['display', 'Display', 'ms-settings:display', 'screen resolution brightness scale monitor'],
    ['sound', 'Sound', 'ms-settings:sound', 'volume audio speakers microphone'],
    ['notifications', 'Notifications', 'ms-settings:notifications', 'alerts focus'],
    ['power', 'Power & battery', 'ms-settings:powersleep', 'sleep battery energy'],
    ['storage', 'Storage', 'ms-settings:storagesense', 'disk space cleanup'],
    ['bluetooth', 'Bluetooth & devices', 'ms-settings:bluetooth', 'devices mouse keyboard headphones'],
    ['printers', 'Printers & scanners', 'ms-settings:printers', 'printer scanner'],
    ['network', 'Network & internet', 'ms-settings:network-status', 'internet ethernet proxy'],
    ['wifi', 'Wi-Fi', 'ms-settings:network-wifi', 'wireless wlan internet'],
    ['vpn', 'VPN', 'ms-settings:network-vpn', 'vpn'],
    ['personalization', 'Personalization', 'ms-settings:personalization', 'theme wallpaper background colors'],
    ['background', 'Background', 'ms-settings:personalization-background', 'wallpaper desktop picture'],
    ['colors', 'Colors', 'ms-settings:colors', 'accent dark mode light mode'],
    ['taskbar', 'Taskbar settings', 'ms-settings:taskbar', 'taskbar tray'],
    ['apps', 'Installed apps', 'ms-settings:appsfeatures', 'uninstall programs features'],
    ['defaultapps', 'Default apps', 'ms-settings:defaultapps', 'browser default open with'],
    ['startup', 'Startup apps', 'ms-settings:startupapps', 'startup boot autostart'],
    ['accounts', 'Your info', 'ms-settings:yourinfo', 'account user profile'],
    ['signin', 'Sign-in options', 'ms-settings:signinoptions', 'password pin windows hello'],
    ['datetime', 'Date & time', 'ms-settings:dateandtime', 'clock timezone time zone'],
    ['language', 'Language & region', 'ms-settings:regionlanguage', 'keyboard input region'],
    ['gaming', 'Game Mode', 'ms-settings:gaming-gamemode', 'game gaming'],
    ['accessibility', 'Accessibility', 'ms-settings:easeofaccess', 'narrator magnifier contrast'],
    ['privacy', 'Privacy & security', 'ms-settings:privacy', 'permissions camera location'],
    ['update', 'Windows Update', 'ms-settings:windowsupdate', 'updates upgrade patch'],
    ['about', 'About this PC', 'ms-settings:about', 'system info specs rename pc']
  ].map(([id, name, uri, keywords]) => ({ id: 'settings-' + id, name, uri, keywords }));
  const BY_ID = new Map(LINKS.map((l) => [l.id, l]));

  const uriFor = (id) => (BY_ID.get(id) || {}).uri || null;
  // Match on name or keywords; the name match ranks first.
  function searchSettings(query, limit = 3) {
    const q = String(query || '').trim().toLowerCase();
    if (q.length < 2) return [];
    const scored = [];
    for (const l of LINKS) {
      const n = l.name.toLowerCase();
      const s = n.startsWith(q) ? 3 : n.includes(q) ? 2 : l.keywords.split(' ').some((k) => k.startsWith(q)) ? 1 : 0;
      if (s) scored.push({ l, s });
    }
    return scored.sort((a, b) => b.s - a.s || a.l.name.localeCompare(b.l.name)).slice(0, limit).map(({ l }) => ({ id: l.id, name: l.name, kind: 'setting' }));
  }
  return { LINKS, uriFor, searchSettings };
});
