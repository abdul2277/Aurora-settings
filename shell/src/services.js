'use strict';
// Main-process helpers: clipboard history, weather (Open-Meteo, no API key), window previews,
// and per-monitor taskbar bars. Pure functions; Electron and network calls stay in main.js.

// ---- Clipboard history (opt-in, kept in memory only, never written to disk) ----
const CLIP_MAX = 1000; const CLIP_MAX_CHARS = 10000;   // memory only; cleared when history is turned off
function pushClip(list, text) {
  if (typeof text !== 'string' || !text.trim() || text.length > CLIP_MAX_CHARS) return list;
  return [text, ...list.filter((t) => t !== text)].slice(0, CLIP_MAX);
}
const clipPreview = (t, n = 80) => { const one = t.replace(/\s+/g, ' ').trim(); return one.length > n ? one.slice(0, n - 1) + '…' : one; };

// ---- Weather ----
const CODES = [[0, 'Clear'], [1, 'Mostly clear'], [2, 'Partly cloudy'], [3, 'Overcast'], [45, 'Fog'], [48, 'Fog'],
  [51, 'Drizzle'], [53, 'Drizzle'], [55, 'Drizzle'], [61, 'Rain'], [63, 'Rain'], [65, 'Heavy rain'], [66, 'Freezing rain'], [67, 'Freezing rain'],
  [71, 'Snow'], [73, 'Snow'], [75, 'Heavy snow'], [77, 'Snow grains'], [80, 'Showers'], [81, 'Showers'], [82, 'Heavy showers'],
  [85, 'Snow showers'], [86, 'Snow showers'], [95, 'Thunderstorm'], [96, 'Thunderstorm'], [99, 'Thunderstorm']];
const CODE_TEXT = new Map(CODES);
const weatherText = (code) => CODE_TEXT.get(code) || 'Unknown';
const validCity = (c) => typeof c === 'string' && /^[\p{L}\p{M} .,'-]{2,60}$/u.test(c.trim());
const geocodeUrl = (city) => {
  if (!validCity(city)) throw new Error('Enter a city name');
  return 'https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&format=json&name=' + encodeURIComponent(city.trim());
};
function parseGeocode(json) {
  const r = json && Array.isArray(json.results) && json.results[0];
  if (!r || !Number.isFinite(r.latitude) || !Number.isFinite(r.longitude)) return null;
  return { name: String(r.name || '').slice(0, 60), country: String(r.country || '').slice(0, 60), lat: r.latitude, lon: r.longitude };
}
function forecastUrl(lat, lon, unit = 'c') {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new Error('Bad location');
  return `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&current=temperature_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min&forecast_days=1&timezone=auto${unit === 'f' ? '&temperature_unit=fahrenheit' : ''}`;
}
function parseForecast(json, unit = 'c') {
  const c = json && json.current; const d = json && json.daily;
  if (!c || !Number.isFinite(c.temperature_2m)) return null;
  const n = (v) => (Number.isFinite(v) ? Math.round(v) : null);
  return {
    temp: n(c.temperature_2m), unit: unit === 'f' ? 'F' : 'C', text: weatherText(c.weather_code), wind: n(c.wind_speed_10m),
    high: d && Array.isArray(d.temperature_2m_max) ? n(d.temperature_2m_max[0]) : null,
    low: d && Array.isArray(d.temperature_2m_min) ? n(d.temperature_2m_min[0]) : null
  };
}

// ---- Window previews: match desktopCapturer sources to listed windows by title ----
function matchPreview(sources, title) {
  if (!Array.isArray(sources) || typeof title !== 'string' || !title) return null;
  return sources.find((s) => s.name === title) || sources.find((s) => s.name && (s.name.startsWith(title) || title.startsWith(s.name))) || null;
}

// ---- Per-monitor taskbars: a thin bar at the bottom of each non-primary display's work area ----
const BAR_HEIGHT = 44;
function barBounds(display, height = BAR_HEIGHT) {
  const a = display.workArea;
  return { x: a.x, y: a.y + a.height - height, width: a.width, height };
}
function barsFor(displays, primaryId, enabled) {
  if (!enabled) return [];
  return displays.filter((d) => d.id !== primaryId).map((d) => ({ id: d.id, bounds: barBounds(d) }));
}
// Which windows belong on a display: those whose centre is inside it (needs bounds from the lister).
const onDisplay = (w, d) => {
  if (!w.bounds) return false;
  const cx = w.bounds.x + w.bounds.width / 2, cy = w.bounds.y + w.bounds.height / 2; const b = d.bounds;
  return cx >= b.x && cy >= b.y && cx < b.x + b.width && cy < b.y + b.height;
};

module.exports = {
  CLIP_MAX, CLIP_MAX_CHARS, pushClip, clipPreview,
  weatherText, validCity, geocodeUrl, parseGeocode, forecastUrl, parseForecast,
  matchPreview, BAR_HEIGHT, barBounds, barsFor, onDisplay
};
