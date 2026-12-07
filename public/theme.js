// Syncs the manual Light / Dark theme choice across the app and static guide pages before first paint.
// Stored in localStorage under "card-to-use:theme" (cleared by Forget me). External file so CSP stays strict.
(function () {
  var KEY = 'card-to-use:theme';
  var root = document.documentElement;
  var saved = null;
  try {
    var v = window.localStorage.getItem(KEY);
    if (v === 'light' || v === 'dark') saved = v;
  } catch (e) { /* storage blocked */ }
  if (saved) root.setAttribute('data-theme', saved);

  function isDark() {
    var attr = root.getAttribute('data-theme');
    if (attr === 'dark') return true;
    if (attr === 'light') return false;
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }

  function syncButtons() {
    var dark = isDark();
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#090e1a' : '#0f172a');
    var btns = document.querySelectorAll('[data-theme-toggle]');
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      b.hidden = false;
      b.setAttribute('aria-pressed', String(dark));
      b.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
      b.setAttribute('title', dark ? 'Switch to light mode' : 'Switch to dark mode');
      b.setAttribute('data-state', dark ? 'dark' : 'light');
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    syncButtons();
    document.addEventListener('click', function (e) {
      var b = e.target && e.target.closest && e.target.closest('[data-theme-toggle]');
      if (!b) return;
      var next = isDark() ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      try { window.localStorage.setItem(KEY, next); } catch (err) { /* lasts for this visit */ }
      syncButtons();
    });
  });
})();
