// Quick capture window: Enter saves the text to Notes with a time stamp.
const t = document.getElementById('t');
const applyTheme = (th) => { if (th) for (const [k, v] of Object.entries(th)) document.documentElement.style.setProperty('--' + k, v); };
window.shell.onThemeChanged(applyTheme);
Promise.all([window.shell.getSettings(), window.shell.getPresets()]).then(([s, p]) => applyTheme({ ...p[s.theme], ...s.custom })).catch(() => {});
window.shell.onCaptureShown(() => { t.value = ''; t.focus(); });
t.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { window.shell.captureHide(); return; }
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    if (!t.value.trim()) return;
    window.shell.captureSave(t.value).then(() => { if (window.auroraSound) window.auroraSound('done'); t.value = ''; })
      .catch((err) => { document.getElementById('msg').textContent = String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''); });
  }
});
