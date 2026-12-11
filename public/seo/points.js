// Controls on the /best/ guide pages: the value choice (points value or cash back) and the quick filters (hide business cards, no annual fee,
// my cards). They re-rank and narrow the table and swap the summary in the browser, so the pages stay static: the HTML as sent already has
// the full ranking. The value choice is kept in localStorage under the same key the app uses (no cookies); the filters last for the visit.
// Loaded as a file because the CSP allows no inline scripts.
(function () {
  var KEY = 'card-to-use:points';
  var mode = 'cash';
  try {
    var saved = window.localStorage.getItem(KEY);
    // Cash is the default. The app also has a "both" choice; here it reads as points value, which already shows the cash figure underneath.
    if (saved === 'best' || saved === 'both') mode = 'best';
  } catch (e) { /* storage blocked: the default applies */ }

  var held = [];
  try {
    var m = JSON.parse(window.localStorage.getItem(document.body.getAttribute('data-held-key') || 'card-to-use:v1') || 'null');
    if (m && Array.isArray(m.held)) held = m.held.filter(function (id) { return typeof id === 'string'; });
  } catch (e) { /* no saved cards */ }

  var filters = { biz: false, nofee: false, mine: false };

  function each(sel, fn) { Array.prototype.forEach.call(document.querySelectorAll(sel), fn); }

  function apply() {
    each('[data-pm]', function (el) {
      el.hidden = el.getAttribute('data-pm').split(' ').indexOf(mode) < 0;
    });
    each('[data-pts-toggle] button[data-pts]', function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-pts') === mode));
    });
    each('[data-scope]', function (el) {
      el.textContent = filters.mine ? 'Your cards only' : 'All cards (overall)';
    });
    each('[data-filters] button[data-f]', function (b) {
      b.setAttribute('aria-pressed', String(!!filters[b.getAttribute('data-f')]));
    });
    each('table[data-top]', function (table) {
      var top = Number(table.getAttribute('data-top'));
      var key = mode === 'cash' ? 'data-cash' : 'data-best';
      var body = table.tBodies[0];
      var rows = Array.prototype.slice.call(body.rows);
      rows.sort(function (a, b) { return Number(a.getAttribute(key)) - Number(b.getAttribute(key)); });
      var shown = 0;
      rows.forEach(function (row) {
        body.appendChild(row);
        var pass = !(filters.biz && row.getAttribute('data-biz') === '1') &&
          !(filters.nofee && row.getAttribute('data-fee') !== '0') &&
          !(filters.mine && held.indexOf(row.getAttribute('data-id')) < 0);
        var show = pass && shown < top;
        row.hidden = !show;
        row.classList.toggle('extra', show && shown >= 5);
        if (show) {
          shown++;
          var n = row.querySelector('.n');
          if (n) n.textContent = shown + '.';
        }
        var cell = row.querySelector('td[data-vb]');
        var v = cell.querySelector('.v');
        var c = cell.querySelector('.c');
        v.textContent = mode === 'cash' ? cell.getAttribute('data-vc') : cell.getAttribute('data-vb');
        if (c) c.hidden = mode === 'cash';
      });
      var none = document.querySelector('.nomatch');
      if (none) none.hidden = shown > 0;
      var more = document.querySelector('button.more');
      if (more) more.hidden = shown <= 5;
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
    each('[data-filters]', function (box) {
      box.hidden = false;
      // Consumer store guides start with business cards hidden, so a 1x business card doesn't push a consumer card off the list.
      if (box.getAttribute('data-biz-default') === '1') filters.biz = true;
      var mineBtn = box.querySelector('button[data-f="mine"]');
      var ids = [];
      each('table[data-top] tr[data-id]', function (r) { ids.push(r.getAttribute('data-id')); });
      if (mineBtn && held.some(function (id) { return ids.indexOf(id) >= 0; })) mineBtn.hidden = false;
      box.addEventListener('click', function (e) {
        var b = e.target.closest && e.target.closest('button[data-f]');
        if (!b) return;
        var f = b.getAttribute('data-f');
        filters[f] = !filters[f];
        apply();
      });
    });
    apply();
  });
})();
