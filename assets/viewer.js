/* Album viewer: keeps the Back button to one step, and adds the arrow keys. The viewer opens without it. */
(function () {
  function go(hash) { location.replace(hash); }
  document.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('.viewer a.btn, .viewer a.close') : null;
    if (a && a.getAttribute('href').charAt(0) === '#') { e.preventDefault(); go(a.getAttribute('href')); }
  });
  document.addEventListener('keydown', function (e) {
    var v = document.querySelector('.viewer:target');
    if (!v) return;
    var pick = e.key === 'ArrowRight' ? '.next' : e.key === 'ArrowLeft' ? '.prev' : e.key === 'Escape' ? '.close' : null;
    var a = pick && v.querySelector('a' + pick + ':not(.off)');
    if (a) { e.preventDefault(); go(a.getAttribute('href')); }
  });
})();
