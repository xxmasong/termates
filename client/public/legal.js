(function () {
  var d = document, root = d.documentElement, me = d.currentScript;
  var key = me && me.getAttribute('data-theme-key');
  if (key) {
    var saved = null;
    try { saved = (localStorage.getItem(key) || '').replace(/"/g, ''); } catch (e) {}
    if (saved !== 'light' && saved !== 'dark') saved = me.getAttribute('data-theme-default');
    if (saved) root.setAttribute('data-theme', saved);
  }
  function dark() {
    var t = root.getAttribute('data-theme');
    return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  }
  d.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-lg]') : null;
    if (!el) return;
    var what = el.getAttribute('data-lg');
    if (what === 'print') window.print();
    if (what === 'theme') {
      var next = dark() ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      try { if (key) localStorage.setItem(key, me.hasAttribute('data-theme-json') ? JSON.stringify(next) : next); } catch (err) {}
    }
    if (what === 'copy') {
      var id = el.getAttribute('data-id'), url = location.href.split('#')[0] + '#' + id;
      history.replaceState(null, '', '#' + id);
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () {
        el.classList.add('done'); el.setAttribute('aria-label', 'Link copied');
        setTimeout(function () { el.classList.remove('done'); el.setAttribute('aria-label', 'Copy link to this section'); }, 1600);
      });
    }
    if (what === 'jump') { var box = el.closest('details'); if (box) box.open = false; }
  });
  var queued = false;
  function spy() {
    queued = false;
    var bar = d.querySelector('.lg-progress'), secs = d.querySelectorAll('.lg-sec');
    var max = root.scrollHeight - innerHeight, y = window.scrollY;
    if (bar) bar.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, y / max) : 0) + ')';
    var cur = secs.length ? secs[0].id : '';
    for (var i = 0; i < secs.length; i++) if (secs[i].getBoundingClientRect().top < 130) cur = secs[i].id;
    if (max > 0 && y >= max - 4 && secs.length) cur = secs[secs.length - 1].id;
    var links = d.querySelectorAll('.lg-rail .lg-toc a');
    for (var j = 0; j < links.length; j++) {
      var on = links[j].getAttribute('href') === '#' + cur;
      links[j].classList.toggle('on', on);
      if (on) links[j].setAttribute('aria-current', 'true'); else links[j].removeAttribute('aria-current');
    }
  }
  function queue() { if (!queued) { queued = true; requestAnimationFrame(spy); } }
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', spy); else spy();
})();
