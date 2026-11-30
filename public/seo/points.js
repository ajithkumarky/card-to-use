// The point-value choice on the guide pages: best value (default), cash-out value or both. It re-ranks the table and swaps the
// summary in the browser, so the pages stay static. The choice is kept in localStorage under the same key the app uses
// (no cookies). Loaded as a file because the CSP allows no inline scripts.
(function () {
  var KEY = 'card-to-use:points';
  var MODES = ['best', 'cash', 'both'];
  var mode = 'best';
  try {
    var saved = window.localStorage.getItem(KEY);
    if (MODES.indexOf(saved) >= 0) mode = saved;
  } catch (e) { /* storage blocked: the default applies */ }

  function each(sel, fn) { Array.prototype.forEach.call(document.querySelectorAll(sel), fn); }

  function apply() {
    each('[data-pm]', function (el) {
      el.hidden = el.getAttribute('data-pm').split(' ').indexOf(mode) < 0;
    });
    each('[data-pts-toggle] button', function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-pts') === mode));
    });
    each('table[data-top]', function (table) {
      var top = Number(table.getAttribute('data-top'));
      var key = mode === 'cash' ? 'data-cash' : 'data-best';
      var body = table.tBodies[0];
      var rows = Array.prototype.slice.call(body.rows);
      rows.sort(function (a, b) { return Number(a.getAttribute(key)) - Number(b.getAttribute(key)); });
      rows.forEach(function (row, i) {
        body.appendChild(row);
        row.hidden = i >= top;
        var n = row.querySelector('.n');
        if (n) n.textContent = (i + 1) + '.';
        var cell = row.querySelector('td[data-vb]');
        var v = cell.querySelector('.v');
        var c = cell.querySelector('.c');
        v.textContent = mode === 'cash' ? cell.getAttribute('data-vc') : cell.getAttribute('data-vb');
        if (c) c.hidden = mode === 'cash';
        cell.classList.toggle('both', mode === 'both');
      });
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    each('[data-pts-toggle]', function (box) {
      box.hidden = false;
      var help = box.querySelector('.help');
      var tip = box.querySelector('.tip');
      help.addEventListener('click', function () {
        tip.hidden = !tip.hidden;
        help.setAttribute('aria-expanded', String(!tip.hidden));
      });
      box.addEventListener('click', function (e) {
        var b = e.target.closest && e.target.closest('button[data-pts]');
        if (!b) return;
        mode = b.getAttribute('data-pts');
        try { window.localStorage.setItem(KEY, mode); } catch (err) { /* choice lasts for this visit */ }
        apply();
      });
    });
    if (mode !== 'best') apply();
  });
})();
