'use strict';
// Timer, stopwatch and command palette. Pure functions.
// Works in Node (require) and in the sandboxed renderer (window.AuroraTools).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AuroraTools = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const pad = (n) => String(n).padStart(2, '0');

  // 3723456 ms -> "1:02:03" (or "02:03.4" with tenths, for the stopwatch)
  function formatDuration(ms, tenths = false) {
    const t = Math.max(0, Math.floor(Number(ms) || 0));
    const h = Math.floor(t / 3600000), m = Math.floor((t % 3600000) / 60000), s = Math.floor((t % 60000) / 1000);
    const base = h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
    return tenths ? `${base}.${Math.floor((t % 1000) / 100)}` : base;
  }
  // "90" -> 90 s, "5m", "1h30m", "2:30" (m:s), "1:00:00". Returns ms, or null if invalid / over 24 h.
  function parseDuration(text) {
    const s = String(text || '').trim().toLowerCase();
    let ms = null;
    if (/^\d{1,5}$/.test(s)) ms = Number(s) * 1000;
    else if (/^\d{1,2}(:\d{2}){1,2}$/.test(s)) {
      const p = s.split(':').map(Number);
      if (p.slice(1).some((x) => x > 59)) return null;
      ms = (p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1]) * 1000;
    } else {
      const m = /^(?:(\d{1,2})h)?\s*(?:(\d{1,4})m)?\s*(?:(\d{1,5})s)?$/.exec(s);
      if (m && (m[1] || m[2] || m[3])) ms = ((+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0)) * 1000;
    }
    return ms && ms > 0 && ms <= 86400000 ? ms : null;
  }

  // Stopwatch as plain data: { running, startedAt, elapsed, laps }.
  const sw = {
    create: () => ({ running: false, startedAt: 0, elapsed: 0, laps: [] }),
    now: (s, t) => s.elapsed + (s.running ? t - s.startedAt : 0),
    toggle: (s, t) => (s.running ? { ...s, running: false, elapsed: s.elapsed + t - s.startedAt } : { ...s, running: true, startedAt: t }),
    lap: (s, t) => (s.running ? { ...s, laps: [sw.now(s, t), ...s.laps].slice(0, 20) } : s),
    reset: () => sw.create()
  };
  // Countdown: remaining ms for an end time.
  const remaining = (endsAt, t) => Math.max(0, endsAt - t);

  // Command palette. Each command is data; the renderer maps ids to behaviour.
  function commandList(ctx = {}) {
    const presets = ctx.presets || [];
    return [
      { id: 'tab:notes', title: 'Open notes' },
      { id: 'tab:tools', title: 'Open tools (timer, volume, clipboard)' },
      { id: 'tab:settings', title: 'Open settings' },
      { id: 'dock:autohide', title: 'Toggle dock auto-hide' },
      { id: 'dock:magnify', title: 'Toggle dock magnification' },
      { id: 'accent:wallpaper', title: 'Use wallpaper accent color' },
      { id: 'volume:mute', title: 'Mute or unmute sound' },
      { id: 'desktop:prev', title: 'Previous virtual desktop' },
      { id: 'desktop:next', title: 'Next virtual desktop' },
      { id: 'desktop:new', title: 'New virtual desktop' },
      { id: 'desktop:view', title: 'Task view' },
      { id: 'desktop:snip', title: 'Take a screenshot (snip)' },
      { id: 'system:dark', title: 'Windows dark mode' },
      { id: 'system:light', title: 'Windows light mode' },
      { id: 'tab:apps', title: 'Open start menu' },
      ...(ctx.windowCommands || []),
      { id: 'sys:recycle', title: 'Empty the Recycle Bin' },
      { id: 'sys:downloads', title: 'Open Downloads folder' },
      { id: 'sys:documents', title: 'Open Documents folder' },
      { id: 'sys:desktop', title: 'Open Desktop folder' },
      { id: 'sys:taskmgr', title: 'Open Task Manager' },
      { id: 'sys:explorer', title: 'Open File Explorer' },
      { id: 'sys:settings', title: 'Open Windows Settings' },
      { id: 'power:sleep', title: 'Sleep' },
      { id: 'power:restart', title: 'Restart' },
      { id: 'power:shutdown', title: 'Shut down' },
      { id: 'power:signout', title: 'Sign out' },
      { id: 'scripts:folder', title: 'Open the script commands folder' },
      { id: 'ext:docs', title: 'Extension and script command guide' },
      { id: 'timer:5', title: 'Start a 5 minute timer' },
      { id: 'timer:25', title: 'Start a 25 minute focus timer' },
      { id: 'power:lock', title: 'Lock the PC' },
      { id: 'tab:widgets', title: 'Open widgets' },
      { id: 'focus:60', title: 'Focus mode for 1 hour (quiet notifications)' },
      { id: 'focus:0', title: 'End focus mode' },
      { id: 'game:toggle', title: 'Toggle game mode (pause shell hotkeys)' },
      { id: 'desktop:showdesk', title: 'Show desktop' },
      { id: 'tour:start', title: 'Show the welcome tour' },
      { id: 'tab:cheat', title: 'Show keyboard shortcuts (cheat sheet)' },
      { id: 'tile:now', title: 'Tile windows on this display' },
      { id: 'tile:undo', title: 'Undo tiling' },
      { id: 'looks:restore', title: 'Restore Windows defaults' },
      { id: 'capture:new', title: 'Quick note' },
      { id: 'switcher:open', title: 'App switcher (window thumbnails)' },
      { id: 'shelf:open', title: 'File shelf' },
      { id: 'a11y:contrast', title: 'Toggle high contrast' },
      { id: 'ruler:open', title: 'Screen ruler' },
      { id: 'magnifier:on', title: 'Magnifier on' },
      { id: 'magnifier:off', title: 'Magnifier off' },
      { id: 'glass:liquid', title: 'Glass: liquid glass' },
      { id: 'glass:frosted', title: 'Glass: frosted' },
      { id: 'glass:none', title: 'Glass: off (solid)' },
      ...presets.map((p) => ({ id: 'theme:' + p, title: 'Theme: ' + p }))
    ];
  }
  function searchCommands(list, query, limit = 10) {
    const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
    return list.filter((c) => words.every((w) => c.title.toLowerCase().includes(w))).slice(0, limit);
  }
  return { formatDuration, parseDuration, stopwatch: sw, remaining, commandList, searchCommands };
});
