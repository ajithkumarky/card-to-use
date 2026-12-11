// "Your best card" on the /best/ guide pages. The pages are static and fully readable without this file; here the cards you saved in the
// app (localStorage, same key the app uses, nothing leaves the browser) are matched against the ranking embedded in the page as JSON.
// It fills the box under the heading, tags your cards in the table, and on wide screens shows them in a side rail.
// Loaded as a file because the CSP allows no inline scripts. Text is set with textContent only.
(function () {
  var node = document.getElementById('rank-data');
  var box = document.querySelector('[data-mine]');
  if (!node || !box) return;
  var data;
  try { data = JSON.parse(node.textContent); } catch (e) { return; }

  var held = [];
  try {
    var saved = JSON.parse(window.localStorage.getItem(document.body.getAttribute('data-held-key') || 'card-to-use:v1') || 'null');
    if (saved && Array.isArray(saved.held)) held = saved.held.filter(function (id) { return typeof id === 'string'; });
  } catch (e) { /* no saved cards: the prompt stays */ }

  var rows = data.rows.filter(function (r) { return held.indexOf(r.id) >= 0; });
  var refused = data.refused.filter(function (r) { return held.indexOf(r.id) >= 0; });
  var hasWallet = rows.length || refused.length;

  function el(tag, cls, text, href) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (href) e.setAttribute('href', href);
    return e;
  }
  function mode() {
    try { var v = window.localStorage.getItem('card-to-use:points'); return v === 'best' || v === 'both' ? 'best' : 'cash'; } catch (e) { return 'cash'; }
  }
  var SYM = document.body.getAttribute('data-sym') || '$';
  var money = function (n) { return SYM + n.toFixed(2); };

  function render() {
    var key = mode() === 'cash' ? 'c' : 'b';
    var mine = rows.slice().sort(function (a, b) { return b[key] - a[key]; });
    var names = refused.map(function (r) { return r.n; }).join(', ');

    // The box under the heading
    box.textContent = '';
    box.classList.add('ready');
    var g = document.querySelector('.guide');
    if (g) g.classList.add('has-wallet');
    box.appendChild(el('p', 'mt', 'Your best card here'));
    if (mine.length) {
      var w = mine[0];
      var line = el('p', 'win');
      line.appendChild(el('span', 'lead', 'Your best: '));
      line.appendChild(el('a', null, w.n, '/cards/' + w.id));
      line.appendChild(el('span', 'rate', ' · ' + w.r));
      line.appendChild(el('span', null, ' · '));
      line.appendChild(el('b', null, money(w[key]) + '/' + SYM + '100'));
      box.appendChild(line);
    } else {
      box.appendChild(el('p', 'win', 'None of your saved cards are accepted here.'));
    }
    if (names) box.appendChild(el('p', 'ms', 'Not taken: ' + names));
    box.appendChild(el('a', 'edit', 'Change my cards', '/#cards'));

    // The side rail (wide screens)
    var rail = document.querySelector('[data-rail]');
    if (rail) {
      rail.textContent = '';
      rail.appendChild(el('h2', null, 'Your cards'));
      var list = el('ol', 'wl');
      mine.forEach(function (r, i) {
        var li = el('li', i === 0 ? 'top' : null);
        var a = el('a', null, r.n, '/cards/' + r.id);
        li.appendChild(a);
        li.appendChild(el('span', null, money(r[key])));
        list.appendChild(li);
      });
      refused.forEach(function (r) {
        var li = el('li', 'no');
        li.appendChild(el('a', null, r.n, '/cards/' + r.id));
        li.appendChild(el('span', null, 'not taken'));
        list.appendChild(li);
      });
      rail.appendChild(list);
      rail.appendChild(el('p', 'note', 'Per ' + SYM + '100 spent here. Saved in this browser only.'));
      rail.appendChild(el('a', 'edit', 'Change my cards', '/#cards'));
      rail.hidden = false;
      document.querySelector('.guide').classList.add('has-rail');
    }

    // Tag your cards in the table
    Array.prototype.forEach.call(document.querySelectorAll('table[data-top] tr[data-id]'), function (tr) {
      var mineRow = held.indexOf(tr.getAttribute('data-id')) >= 0;
      tr.classList.toggle('is-yours', mineRow);
      var tag = tr.querySelector('.yours');
      if (tag) tag.hidden = !mineRow;
    });
  }

  function init() {
    if (hasWallet) render();
    // The points toggle (points.js) saves its choice first, then this re-reads it.
    if (hasWallet) Array.prototype.forEach.call(document.querySelectorAll('[data-pts-toggle]'), function (t) {
      t.addEventListener('click', function () { window.setTimeout(render, 0); });
    });
    // Phones: show the top five, with the rest one tap away.
    var table = document.querySelector('table[data-top]');
    if (table && table.parentNode) {
      table.classList.add('collapsible');
      var more = el('button', 'more', 'Show all ' + table.getAttribute('data-top') + ' cards');
      more.type = 'button';
      more.addEventListener('click', function () {
        var open = table.classList.toggle('open');
        more.textContent = open ? 'Show top 5' : 'Show all ' + table.getAttribute('data-top') + ' cards';
      });
      table.parentNode.parentNode.insertBefore(more, table.parentNode.nextSibling);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
