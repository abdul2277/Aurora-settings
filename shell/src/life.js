'use strict';
// Batch 5/6 helpers: to-dos with reminders, habits and streaks, pomodoro cycles, smart suggestions
// by time of day, quick-capture note format, shortcut cheat sheet, sample plugins. Pure functions.
// Works in Node (require) and in the sandboxed renderer (window.AuroraLife).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AuroraLife = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const pad = (n) => String(n).padStart(2, '0');
  const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const DAY = /^\d{4}-\d{2}-\d{2}$/;

  // ---------- To-dos ----------
  const MAX_TODOS = 100;
  function sanitizeTodos(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set(); const out = [];
    for (const t of raw) {
      if (!t || typeof t.text !== 'string' || !t.text.trim() || typeof t.id !== 'string' || !/^[a-z0-9-]{1,20}$/i.test(t.id) || seen.has(t.id)) continue;
      seen.add(t.id);
      out.push({ id: t.id, text: t.text.trim().slice(0, 200), done: t.done === true, due: Number.isSafeInteger(t.due) && t.due > 0 ? t.due : 0, notified: t.notified === true });
      if (out.length >= MAX_TODOS) break;
    }
    return out;
  }
  const newTodo = (text, due = 0, now = Date.now()) => ({ id: now.toString(36) + Math.floor(Math.random() * 1296).toString(36), text: String(text).trim().slice(0, 200), done: false, due, notified: false });
  // "Call mum at 18:30" / "in 20m" / "tomorrow 9:00" -> { text, due } (due 0 when no time given).
  function parseTodo(input, now = new Date()) {
    let text = String(input || '').trim(); let due = 0;
    const rel = /\s+in\s+(\d{1,3})\s*(m|min|mins|minutes|h|hr|hours)$/i.exec(text);
    if (rel) { due = now.getTime() + Number(rel[1]) * (/^h/i.test(rel[2]) ? 3600000 : 60000); text = text.slice(0, rel.index); }
    const abs = !rel && /\s+(?:(tomorrow)\s+)?(?:at\s+)?(\d{1,2}):(\d{2})$/i.exec(text);
    if (abs && Number(abs[2]) < 24 && Number(abs[3]) < 60) {
      const d = new Date(now); d.setHours(Number(abs[2]), Number(abs[3]), 0, 0);
      if (abs[1] || d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
      due = d.getTime(); text = text.slice(0, abs.index);
    }
    return { text: text.trim(), due };
  }
  // Reminders that should fire now (due, not done, not yet notified).
  const dueReminders = (todos, now) => todos.filter((t) => t.due && !t.done && !t.notified && t.due <= now);

  // ---------- Habits ----------
  function sanitizeHabits(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.filter((h) => h && typeof h.name === 'string' && h.name.trim()).slice(0, 20)
      .map((h) => ({ name: h.name.trim().slice(0, 40), days: Array.isArray(h.days) ? [...new Set(h.days.filter((d) => typeof d === 'string' && DAY.test(d)))].sort().slice(-400) : [] }));
  }
  function toggleHabitDay(habit, day) {
    const has = habit.days.includes(day);
    return { ...habit, days: has ? habit.days.filter((d) => d !== day) : [...habit.days, day].sort() };
  }
  // Consecutive days up to today (or up to yesterday if today is not done yet).
  function streak(days, today) {
    const set = new Set(days); const d = new Date(today + 'T12:00:00');
    if (!set.has(dayKey(d))) d.setDate(d.getDate() - 1);
    let n = 0; while (set.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  const lastDays = (today, n = 7) => Array.from({ length: n }, (_, i) => { const d = new Date(today + 'T12:00:00'); d.setDate(d.getDate() - (n - 1 - i)); return dayKey(d); });

  // ---------- Pomodoro ----------
  // Phase n (0-based): work, break, work, break, work, break, work, long break, then repeat.
  function pomodoroPhase(n, { work = 25, short = 5, long = 15, every = 4 } = {}) {
    const i = Math.max(0, Math.floor(n)) % (every * 2);
    if (i % 2 === 0) return { kind: 'work', minutes: work, label: `Focus ${i / 2 + 1} of ${every}` };
    return i === every * 2 - 1 ? { kind: 'long', minutes: long, label: 'Long break' } : { kind: 'short', minutes: short, label: 'Short break' };
  }

  // ---------- Smart suggestions (no AI: counts launches per hour of day) ----------
  function recordUsage(usage, id, hour) {
    const u = usage && typeof usage === 'object' ? { ...usage } : {};
    if (typeof id !== 'string' || !/^[a-z0-9_-]{1,40}$/i.test(id) || !Number.isInteger(hour) || hour < 0 || hour > 23) return u;
    const row = Array.isArray(u[id]) && u[id].length === 24 ? u[id].slice() : new Array(24).fill(0);
    row[hour] = Math.min(9999, (row[hour] || 0) + 1); u[id] = row;
    const ids = Object.keys(u);
    if (ids.length > 200) { const total = (k) => u[k].reduce((a, b) => a + b, 0); ids.sort((a, b) => total(a) - total(b)).slice(0, ids.length - 200).forEach((k) => delete u[k]); }
    return u;
  }
  // Score = launches in this hour (weight 3) + the hours next to it (weight 1) + a little of all-time use.
  function suggestions(usage, hour, limit = 4) {
    const out = [];
    for (const [id, row] of Object.entries(usage || {})) {
      if (!Array.isArray(row) || row.length !== 24) continue;
      const near = row[(hour + 23) % 24] + row[(hour + 1) % 24];
      const score = 3 * row[hour] + near + row.reduce((a, b) => a + b, 0) * 0.05;
      if (score > 0) out.push({ id, score });
    }
    return out.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)).slice(0, limit).map((x) => x.id);
  }
  const sanitizeUsage = (raw) => {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const [id, row] of Object.entries(raw).slice(0, 200)) if (/^[a-z0-9_-]{1,40}$/i.test(id) && Array.isArray(row) && row.length === 24 && row.every((v) => Number.isInteger(v) && v >= 0 && v <= 9999)) out[id] = row;
    return out;
  };

  // ---------- Quick capture ----------
  const captureLine = (text, now = new Date()) => `[${dayKey(now)} ${pad(now.getHours())}:${pad(now.getMinutes())}] ${String(text).trim().replace(/\s*\n\s*/g, ' ')}`;
  function appendCapture(notes, text, max = 100000, now = new Date()) {
    if (!String(text || '').trim()) return notes;
    const next = (notes ? notes.replace(/\s+$/, '') + '\n' : '') + captureLine(text, now);
    return next.length > max ? next.slice(next.length - max) : next;
  }

  // ---------- Cheat sheet ----------
  function cheatSheet(info = {}) {
    const k = (s) => (s || 'not set').replace(/Control/g, 'Ctrl');
    const rows = [
      ['Start menu', k(info.menuKey || 'Control+Alt+Space')], ['Launcher', k(info.launcherKey)], ['Quick note', k(info.captureKey)],
      ['Pin the selected app', 'Ctrl+P'], ['Move in a list', 'Up / Down'], ['Run the selected item', 'Enter'], ['Close or clear', 'Esc'],
      ['Launcher: commands', '>'], ['Launcher: clipboard', 'clip ...'], ['Launcher: windows', 'win ...'], ['Launcher: emoji', 'emoji ...'], ['Launcher: web search', 'gh / wiki / yt / maps ...']
    ];
    for (const [acc, zone] of Object.entries(info.snap || {})) rows.push([`Snap: ${zone}`, k(acc)]);
    return rows;
  }

  return { dayKey, sanitizeTodos, newTodo, parseTodo, dueReminders, sanitizeHabits, toggleHabitDay, streak, lastDays, pomodoroPhase,
    recordUsage, suggestions, sanitizeUsage, captureLine, appendCapture, cheatSheet };
});
