// Apply the saved theme + UI scale before first paint (no flash).
//
// This lives in static/ rather than inline in app.html so the Content-Security
// Policy can stay `script-src 'self'` with no inline-script hash to maintain —
// SvelteKit only nonces the scripts it generates itself, not ones written into
// the template. Keep it small and synchronous (no defer/async): it has to run
// before the first paint.
(function () {
  try {
    var t = localStorage.getItem('lb-theme');
    if (t) document.documentElement.dataset.theme = t;
    var z = localStorage.getItem('lb-scale');
    if (z) {
      document.documentElement.style.zoom = z;
      document.documentElement.style.setProperty('--ui-zoom', z);
    }
  } catch (e) {}
})();
