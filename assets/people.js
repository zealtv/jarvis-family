/* Filters the list of people as you type. The list is complete without it. */
(function () {
  var box = document.getElementById('find');
  if (!box) return;
  var rows = Array.prototype.slice.call(document.querySelectorAll('[data-s]'));
  var groups = Array.prototype.slice.call(document.querySelectorAll('[data-group]'));
  var count = document.getElementById('count');
  var none = document.getElementById('none');
  var fam = '';
  var hint = document.getElementById('live-hint');
  if (hint) hint.hidden = false;
  function apply() {
    var words = box.value.toLowerCase().split(/\s+/).filter(Boolean);
    var shown = 0;
    rows.forEach(function (r) {
      var s = r.getAttribute('data-s');
      var ok = words.every(function (w) { return s.indexOf(w) !== -1; });
      if (ok && fam && r.getAttribute('data-fam') !== fam) ok = false;
      r.hidden = !ok;
      if (ok) shown += 1;
    });
    groups.forEach(function (g) { g.hidden = !g.querySelector('[data-s]:not([hidden])'); });
    if (count) count.textContent = shown === 1 ? '1 person' : shown + ' people';
    if (none) none.hidden = shown !== 0;
  }
  var q = /[?&]q=([^&]*)/.exec(location.search);
  if (q) box.value = decodeURIComponent(q[1].replace(/\+/g, ' '));
  box.addEventListener('input', apply);
  Array.prototype.forEach.call(document.querySelectorAll('[data-pick]'), function (b) {
    b.addEventListener('click', function () {
      fam = b.getAttribute('data-pick');
      Array.prototype.forEach.call(document.querySelectorAll('[data-pick]'), function (x) {
        x.setAttribute('aria-pressed', x === b ? 'true' : 'false');
      });
      apply();
    });
  });
  apply();
})();
