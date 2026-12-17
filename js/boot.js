// DRIFTLINE boot screen (the #boot markup and styles live in index.html). A classic script, so it runs
// before the module graph loads. Progress comes from the files the browser has fetched so far (the game
// is about 90 files) and from steps main.js reports through window.DRIFTLINE_BOOT.
(() => {
  const root = document.getElementById('boot');
  if (!root) return;
  const fill = root.querySelector('.boot-fill'), step = root.querySelector('.boot-step'), pct = root.querySelector('.boot-pct');
  const FILES = 90;            // roughly the files main.js pulls in; only shapes the bar, never blocks it
  const FILE_SHARE = 0.7;      // part of the bar the downloads fill; main.js's steps fill the rest
  let files = 0, shown = 0, floor = 0;

  function draw(p) {
    shown = Math.max(shown, Math.min(1, p)); // the bar never runs backwards
    fill.style.transform = `scaleX(${Math.max(0.04, shown).toFixed(3)})`;
    pct.textContent = `${Math.round(shown * 100)} %`;
  }
  try {
    new PerformanceObserver((list) => {
      files += list.getEntries().length;
      draw(Math.max(floor, FILE_SHARE * Math.min(1, files / FILES)));
    }).observe({ type: 'resource', buffered: true });
  } catch { /* no PerformanceObserver: the steps from main.js still move the bar */ }

  // If the game fails to start (no WebGL, a script error), say so instead of loading forever.
  function fail(e) {
    if (!root.isConnected || root.classList.contains('is-done')) return;
    step.textContent = 'Could not start: ' + String(e?.message ?? e?.reason?.message ?? e?.reason ?? 'unknown error').slice(0, 120);
    step.style.color = '#ff5a45';
    root.querySelector('.boot-sweep')?.remove();
  }
  window.addEventListener('error', fail);
  window.addEventListener('unhandledrejection', fail);

  window.DRIFTLINE_BOOT = {
    /** A named step with its place on the bar, 0..1. */
    step(label, at) { step.textContent = label; floor = Math.max(floor, at); draw(floor); },
    /** Fade the screen out and remove it. */
    done() {
      draw(1);
      step.textContent = 'Ready';
      root.classList.add('is-done');
      setTimeout(() => root.remove(), 600);
      window.removeEventListener('error', fail);
      window.removeEventListener('unhandledrejection', fail);
      delete window.DRIFTLINE_BOOT;
    },
  };
})();
