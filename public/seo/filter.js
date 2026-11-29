// Find-as-you-type for the guide hubs (/best/ and /cards/): hides links that don't match, hides a section
// when none of its links match, and Enter opens the first match. Loaded as a file because the CSP allows no inline scripts.
(function () {
  var form = document.querySelector('form[data-filter]');
  if (!form) return;
  var input = form.querySelector('input');
  var none = form.querySelector('.no-match');
  var groups = Array.prototype.slice.call(document.querySelectorAll('main .links'));
  var norm = function (s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); };
  function apply() {
    var q = norm(input.value);
    var shown = 0;
    groups.forEach(function (g) {
      var any = false;
      Array.prototype.forEach.call(g.querySelectorAll('a'), function (a) {
        var hit = !q || norm(a.textContent + ' ' + a.getAttribute('href')).indexOf(q) >= 0;
        a.hidden = !hit;
        if (hit) { any = true; shown++; }
      });
      g.hidden = !any;
      var h = g.previousElementSibling;
      if (h && h.tagName === 'H2') h.hidden = !any;
    });
    none.hidden = !q || shown > 0;
  }
  input.addEventListener('input', apply);
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var first = document.querySelector('main .links a:not([hidden])');
    if (first && input.value.trim()) window.location.href = first.href;
  });
  var q = new URLSearchParams(window.location.search).get('q');
  if (q) { input.value = q; apply(); }
})();
