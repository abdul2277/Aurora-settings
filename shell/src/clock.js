'use strict';
// Taskbar clock text. Pure and locale-independent so tests are stable.
// Works in Node (require) and in the sandboxed renderer (window.AuroraClock).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AuroraClock = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const pad = (n) => String(n).padStart(2, '0');
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function formatTime(d, { hour24 = false, seconds = false } = {}) {
    let h = d.getHours(); let suffix = '';
    if (!hour24) { suffix = h < 12 ? ' AM' : ' PM'; h = h % 12 || 12; }
    const hh = hour24 ? pad(h) : String(h);
    return `${hh}:${pad(d.getMinutes())}${seconds ? ':' + pad(d.getSeconds()) : ''}${suffix}`;
  }
  const formatDate = (d) => `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;

  function formatClock(d, opts = {}) {
    const time = formatTime(d, opts);
    return opts.date ? { time, date: formatDate(d) } : { time, date: '' };
  }
  // Milliseconds until the next minute (or second) boundary, so the clock ticks on time.
  function msUntilNextTick(d, seconds = false) {
    return seconds ? 1000 - d.getMilliseconds() : (60 - d.getSeconds()) * 1000 - d.getMilliseconds();
  }
  return { formatTime, formatDate, formatClock, msUntilNextTick };
});
