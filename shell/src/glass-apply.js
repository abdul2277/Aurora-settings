// Applies the glass look, animations, animated accent and sounds in any shell window
// (start menu, launcher, extra-display bars). Needs glass.js loaded first.
/* global AuroraGlass */
(() => {
  const G = AuroraGlass;
  // The liquid effect: an SVG displacement filter (turbulence bends the sheen like thick glass).
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.setAttribute('aria-hidden', 'true');
  svg.style.position = 'absolute';
  svg.innerHTML = '<filter id="aurora-liquid" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency="0.008 0.012" numOctaves="2" seed="7" result="n"><animate attributeName="baseFrequency" dur="18s" values="0.008 0.012;0.011 0.008;0.008 0.012" repeatCount="indefinite"/></feTurbulence><feDisplacementMap in="SourceGraphic" in2="n" scale="38" xChannelSelector="R" yChannelSelector="G"/></filter>';
  document.body.prepend(svg);

  let theme = null; let s = null;
  function apply() {
    if (!theme || !s) return;
    const vars = G.glassVars(theme, s.glass);
    for (const [k, v] of Object.entries(vars)) document.documentElement.style.setProperty(k, v);
    const fx = s.fx || {};
    document.body.classList.toggle('anim', fx.animations !== false);
    document.body.classList.toggle('animated-accent', !!fx.animatedAccent && !(s.a11y && s.a11y.reduceMotion));
    const a = s.a11y || {};
    document.documentElement.style.zoom = String((a.textScale || 100) / 100);
    document.body.classList.toggle('a11y-still', !!a.reduceMotion);
    document.body.classList.toggle('a11y-contrast', !!a.highContrast);
    document.body.classList.toggle('a11y-focus', !!a.strongFocus);
    if (a.reduceMotion) document.body.classList.remove('anim');
  }
  // Opening animation each time a window is shown.
  const appear = () => { if (!document.body.classList.contains('anim')) return; document.body.classList.add('closed'); requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.remove('closed'))); };

  // Small synthesized sounds (no audio files). Off unless turned on in settings.
  let ctx = null;
  const TONES = { open: [660, 0.06], close: [440, 0.05], launch: [880, 0.07], done: [990, 0.12], error: [220, 0.12] };
  window.auroraSound = (name) => {
    if (!s || !s.fx || !s.fx.sounds || !TONES[name]) return;
    try {
      ctx = ctx || new AudioContext();
      const [f, d] = TONES[name]; const o = ctx.createOscillator(); const g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + d);
      o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + d + 0.02);
    } catch (_) { /* audio unavailable */ }
  };

  const S = window.shell;
  Promise.all([S.getSettings(), S.getPresets()]).then(([settings, presets]) => {
    s = settings; theme = { ...(presets[settings.theme] || presets.aurora), ...settings.custom }; apply(); appear();
  }).catch(() => {});
  S.onSettingsChanged((n) => { s = n; S.getPresets().then((p) => { theme = { ...(p[n.theme] || p.aurora), ...n.custom }; apply(); }).catch(() => {}); });
  if (S.onMenuShown) S.onMenuShown(() => { appear(); window.auroraSound('open'); });
  if (S.onPaletteShown) S.onPaletteShown(() => { appear(); window.auroraSound('open'); });
  window.auroraGlassApply = apply;
})();
