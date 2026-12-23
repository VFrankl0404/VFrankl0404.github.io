/* Interfaz (revisión 7): menú a pantalla completa, barra que se compacta, indicador de sección,
   luz del puntero en tarjetas, cifras que cuentan, trazos que se dibujan al entrar y miniaturas
   del atlas en las líneas de investigación. No depende de ninguna librería. */
(function () {
  'use strict';
  var d = document, root = d.documentElement;
  function qs(s, el) { return (el || d).querySelector(s); }
  function qsa(s, el) { return Array.prototype.slice.call((el || d).querySelectorAll(s)); }
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  /* ---------- Barra: se compacta al bajar ---------- */
  var ticking = false;
  function onScroll() {
    if (ticking) return; ticking = true;
    window.requestAnimationFrame(function () {
      ticking = false;
      root.classList.toggle('nav-compact', (window.pageYOffset || 0) > 48);
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------- Indicador de la sección activa ---------- */
  var links = qs('.nav-links'), ind = qs('.nav-ind');
  function placeInd() {
    if (!links || !ind) return;
    var a = qs('a[aria-current="page"]', links);
    if (!a || !links.offsetWidth) { ind.style.setProperty('--io', '0'); return; }
    var pad = 10, x = a.offsetLeft + pad, w = Math.max(8, a.offsetWidth - pad * 2);
    ind.style.setProperty('--ix', x + 'px');
    ind.style.setProperty('--iw', String(w));
    ind.style.setProperty('--io', '1');
  }
  if (links && window.MutationObserver) {
    new MutationObserver(function () { window.requestAnimationFrame(placeInd); }).observe(links, { attributes: true, subtree: true, attributeFilter: ['aria-current'] });
  }
  window.addEventListener('resize', placeInd);
  d.addEventListener('langchange', function () { window.setTimeout(placeInd, 30); });
  if (d.fonts && d.fonts.ready) d.fonts.ready.then(placeInd);
  window.setTimeout(placeInd, 60);

  /* ---------- Menú a pantalla completa ---------- */
  var menu = d.getElementById('menu'), mbtn = d.getElementById('menu-btn'), closeT = 0;
  function menuItems() { return [mbtn].concat(qsa('a', menu)); }
  function openMenu() {
    if (!menu || !menu.hidden) return;
    window.clearTimeout(closeT);
    menu.hidden = false; root.classList.add('menu-open');
    mbtn.setAttribute('aria-expanded', 'true');
    void menu.offsetWidth; menu.classList.add('on');
    var cur = qs('.menu-links a[aria-current="page"]', menu) || qs('.menu-links a', menu);
    if (cur) cur.focus({ preventScroll: true });
  }
  function closeMenu(refocus) {
    if (!menu || menu.hidden) return;
    menu.classList.remove('on'); root.classList.remove('menu-open');
    mbtn.setAttribute('aria-expanded', 'false');
    closeT = window.setTimeout(function () { menu.hidden = true; }, reduce ? 0 : 300);
    if (refocus) mbtn.focus({ preventScroll: true });
  }
  if (menu && mbtn) {
    qsa('.menu-links a', menu).forEach(function (a, i) { a.style.setProperty('--i', i); });
    mbtn.addEventListener('click', function () { if (menu.hidden) openMenu(); else closeMenu(true); });
    menu.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('a')) closeMenu(false); });
    window.addEventListener('hashchange', function () { closeMenu(false); });
    d.addEventListener('keydown', function (e) {
      if (menu.hidden) return;
      if (e.key === 'Escape') { e.preventDefault(); closeMenu(true); return; }
      if (e.key !== 'Tab') return;
      /* el foco no sale del menú: da la vuelta entre el botón y sus enlaces */
      var it = menuItems(), first = it[0], last = it[it.length - 1], act = d.activeElement;
      if (it.indexOf(act) < 0) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && act === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && act === last) { e.preventDefault(); first.focus(); }
    });
    window.addEventListener('resize', function () { if (!menu.hidden && window.innerWidth > 1180) closeMenu(false); });
  }

  /* ---------- Botón de tema: expone su estado (pulsado = tema oscuro) ---------- */
  var tbtn = d.getElementById('theme-toggle');
  function darkNow() { var v = root.getAttribute('data-theme'); if (v) return v === 'dark'; return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches); }
  function syncTheme() { if (tbtn) tbtn.setAttribute('aria-pressed', String(darkNow())); }
  if (tbtn) {
    syncTheme();
    if (window.MutationObserver) new MutationObserver(syncTheme).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    if (window.matchMedia) { var mq = window.matchMedia('(prefers-color-scheme: dark)'); if (mq.addEventListener) mq.addEventListener('change', syncTheme); }
  }

  /* ---------- Saltar al contenido: lleva el foco al título de la vista visible sin tocar la ruta ---------- */
  var skip = d.getElementById('skip');
  if (skip) skip.addEventListener('click', function (e) {
    e.preventDefault();
    var v = qs('.view:not([hidden])') || qs('main'); if (!v) return;
    var h = qs('h1, h2', v) || v;
    h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true });
    h.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  });

  /* ---------- Luz del puntero e inclinación leve en las tarjetas que son enlace ---------- */
  var LUZ = '.tile, .estreno, .project, .act, .contact-block, .line';
  qsa(LUZ).forEach(function (el) { el.classList.add('luz'); });
  if (fine && !reduce) {
    var cur = null, raf = 0, px = 0, py = 0;
    var TILT = '.tile, .estreno';
    function paint() {
      raf = 0; if (!cur) return;
      var r = cur.getBoundingClientRect(); if (!r.width) return;
      var x = (px - r.left) / r.width, y = (py - r.top) / r.height;
      cur.style.setProperty('--px', (x * 100).toFixed(1) + '%');
      cur.style.setProperty('--py', (y * 100).toFixed(1) + '%');
      if (cur.matches(TILT)) {
        cur.style.setProperty('--ry', ((x - 0.5) * 3.2).toFixed(2) + 'deg');
        cur.style.setProperty('--rx', ((0.5 - y) * 3.2).toFixed(2) + 'deg');
      }
    }
    d.addEventListener('pointermove', function (e) {
      var t = e.target.closest ? e.target.closest('.luz') : null;
      if (t !== cur) {
        if (cur) { ['--rx', '--ry', '--px', '--py'].forEach(function (p) { cur.style.removeProperty(p); }); }
        cur = t;
      }
      if (!cur) return;
      px = e.clientX; py = e.clientY;
      if (!raf) raf = window.requestAnimationFrame(paint);
    }, { passive: true });
  }

  /* ---------- Entradas: una sola observación marca con .seen lo que entra en pantalla ---------- */
  var SEEN = '.timeline, .lines, .projects, .acts, .facts, .wcp, figure.plate, .line-fig, .creditos, .fin, .contact, .vh, .sec-body > h2, .cine-head, .ax-head, .block-head, .ids, .profile-links, .tiles';
  var seenEls = qsa(SEEN);
  qsa('.timeline > li, .lines > .line, .projects > .project, .acts > .act, .wcp > li, .creditos > div, .ids > li, .contact > *, .profile-links > li').forEach(function (el) {
    var i = Array.prototype.indexOf.call(el.parentNode.children, el);
    el.style.setProperty('--i', Math.min(i, 9));
  });
  function countUp(dd) {
    var txt = dd.textContent.trim(); if (!/^\d{1,4}$/.test(txt)) return;
    var n = parseInt(txt, 10), t0 = 0, DUR = 480;
    dd.style.minWidth = dd.offsetWidth + 'px';
    function step(t) {
      if (!t0) t0 = t;
      var k = Math.min(1, (t - t0) / DUR), e = 1 - Math.pow(1 - k, 3);
      dd.textContent = String(Math.round(n * e));
      if (k < 1) window.requestAnimationFrame(step); else dd.textContent = txt;
    }
    dd.textContent = '0'; window.requestAnimationFrame(step);
  }
  function seen(el) {
    if (el.classList.contains('seen')) return;
    el.classList.add('seen');
    if (el.classList.contains('facts') && !reduce) qsa('dd', el).forEach(countUp);
  }
  if ('IntersectionObserver' in window && !reduce) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { seen(e.target); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0 });
    seenEls.forEach(function (el) { io.observe(el); });
  } else seenEls.forEach(function (el) { el.classList.add('seen'); });
  root.classList.add('ui-on');

  /* ---------- Ruta directa a una publicación (#escena-NN): si la página se recoloca al terminar de cargar
     fuentes e imágenes, la pantalla vuelve a quedar justo bajo la barra. Solo si nadie ha movido la página. ---------- */
  var moved = false;
  ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach(function (ev) { window.addEventListener(ev, function () { moved = true; }, { passive: true, once: true }); });
  function alignStage() {
    if (moved || !/^#escena-\d+/.test(window.location.hash)) return;
    var st = qs('.cine-stage'); if (!st || !st.offsetParent) return;
    var top = st.getBoundingClientRect().top;
    if (Math.abs(top - 56) > 6) window.scrollTo({ top: Math.max(0, top + (window.pageYOffset || 0) - 56), behavior: 'auto' });
  }
  if (d.fonts && d.fonts.ready) d.fonts.ready.then(function () { window.setTimeout(alignStage, 60); });
  window.addEventListener('load', function () { window.setTimeout(alignStage, 120); window.setTimeout(alignStage, 900); });

  /* ---------- Miniaturas del atlas en las líneas que el sitio ya relaciona con una región ---------- */
  var snapped = false;
  function lineSnaps() {
    if (snapped) return;
    var B = window.__brain, imgs = qsa('img[data-line-snap]');
    if (!B || !B.onReady || !imgs.length) return;
    snapped = true;
    B.onReady(function () {
      if (B.failed) return;
      imgs.forEach(function (im) {
        var u = B.snapshot(im.getAttribute('data-line-snap'));
        if (!u) return;
        im.src = u;
        var f = im.closest('.line-fig'); if (f) f.hidden = false;
      });
    });
  }
  d.addEventListener('viewshow', function (e) { if (e.detail === 'lineas') window.setTimeout(lineSnaps, 400); });
  window.setTimeout(function () { var v = qs('.view[data-view="lineas"]'); if (v && !v.hidden) lineSnaps(); }, 800);

  /* un enlace con data-atlas abre el atlas con esa región ya seleccionada */
  d.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('a[data-atlas]') : null; if (!a) return;
    var key = a.getAttribute('data-atlas'), n = 0;
    (function wait() {
      var A = window.__fx3d && window.__fx3d.atlas, st = A && A.state ? A.state() : null, v = qs('.view[data-view="atlas"]');
      if (st && st.built && v && !v.hidden) { window.setTimeout(function () { A.select(key, 'L'); }, 350); return; }
      if (++n < 40) window.setTimeout(wait, 200);
    })();
  });
})();
