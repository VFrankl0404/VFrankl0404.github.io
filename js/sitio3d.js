/* Escenas 3D del sitio (revisión 6): atlas explorable, Pururauka en 3D, globo del escenario,
   intro de partículas y red de fondo de la portada. Depende de three.js 0.149 (global THREE)
   y del cerebro de portada (window.__brain), que comparte sus geometrías ya decodificadas. */
(function () {
  'use strict';
  var T = window.THREE, root = document.documentElement, Brain = window.__brain || null;
  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var lite = window.innerWidth <= 760 || (navigator.hardwareConcurrency || 8) < 4;
  var FX = window.__fx3d = { lite: lite };

  function en() { return root.lang === 'en'; }
  function tr(a, b) { return en() ? b : a; }
  function qs(s, r) { return (r || document).querySelector(s); }
  function qsa(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function damp(cur, goal, k, dt) { return reduce ? goal : cur + (goal - cur) * (1 - Math.exp(-k * dt)); }
  function ease(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function norm(s) { return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function num(n) { var s = String(Math.round(n)); return s.replace(/\B(?=(\d{3})+(?!\d))/g, en() ? ',' : '\u202f'); }
  function dec(v, d) { var s = v.toFixed(d); return en() ? s : s.replace('.', ','); }
  function viewOf(node) { var v = node && node.closest ? node.closest('.view') : null; return v ? v.getAttribute('data-view') : ''; }
  function onLang(fn) { document.addEventListener('langchange', fn); }
  function brainData(cb) {
    if (!Brain || !Brain.onReady) { cb(null); return; }
    Brain.onReady(function () { cb(!Brain.failed && Brain.geo && Brain.data ? Brain : null); });
  }

  /* ---------- Escenario WebGL con ciclo de vida: se crea al entrar, se pausa fuera de pantalla
     y libera su contexto al salir de la vista ---------- */
  function Stage(host, o) {
    var s = { host: host, renderer: null, canvas: null, W: 0, H: 0, failed: false, active: false };
    var raf = 0, last = 0, visible = true, need = 0, busy = false;
    function resize() {
      if (!s.renderer) return;
      var w = host.clientWidth, h = host.clientHeight;
      if (!w || !h || (w === s.W && h === s.H)) return;
      s.W = w; s.H = h;
      s.renderer.setSize(w, h, false);
      if (o.resize) o.resize(w, h);
      s.invalidate();
    }
    function frame(now) {
      raf = 0;
      if (!s.active || !s.renderer || !visible || document.hidden) return;
      var dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016; last = now;
      busy = true; /* invalidate() dentro del fotograma no debe programar un segundo bucle */
      try { if (!s.W) resize(); if (s.W) o.frame(dt, now / 1000); } finally { busy = false; }
      if (need > 0) need--;
      if (!reduce || need > 0) raf = window.requestAnimationFrame(frame);
    }
    function kick() { if (!raf && !busy && s.active && s.renderer && visible && !document.hidden && (!reduce || need > 0)) { last = 0; raf = window.requestAnimationFrame(frame); } }
    s.invalidate = function (n) { need = Math.max(need, n || 2); kick(); };
    s.fail = function () { s.failed = true; s.active = false; host.classList.add('gl-failed'); if (o.fail) o.fail(); };
    s.wake = function () {
      if (s.failed || !T) { if (!s.failed) s.fail(); return false; }
      if (!s.renderer) {
        var r = null;
        try { r = new T.WebGLRenderer({ antialias: !lite, alpha: true, powerPreference: 'high-performance' }); } catch (e) { r = null; }
        if (!r || !r.getContext()) { s.fail(); return false; }
        r.setPixelRatio(Math.min(window.devicePixelRatio || 1, lite ? 1.5 : 2));
        r.setClearColor(0x000000, 0);
        s.renderer = r; s.canvas = r.domElement;
        s.canvas.setAttribute('aria-hidden', 'true');
        host.insertBefore(s.canvas, host.firstChild);
        s.W = 0; s.H = 0;
      }
      s.active = true; resize(); s.invalidate(3);
      return true;
    };
    s.sleep = function (release) {
      s.active = false;
      if (raf) { window.cancelAnimationFrame(raf); raf = 0; }
      if (release && s.renderer) {
        try { s.renderer.dispose(); s.renderer.forceContextLoss(); } catch (e) {}
        if (s.canvas && s.canvas.parentNode) s.canvas.parentNode.removeChild(s.canvas);
        s.renderer = null; s.canvas = null; s.W = 0; s.H = 0;
      }
    };
    if ('ResizeObserver' in window) new ResizeObserver(resize).observe(host); else window.addEventListener('resize', resize);
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { visible = es[es.length - 1].isIntersecting; if (o.visible) o.visible(visible); kick(); }).observe(host);
    document.addEventListener('visibilitychange', kick);
    return s;
  }

  /* gestos de puntero sobre el lienzo: arrastre, pellizco y toque */
  function gestures(st, h) {
    var pts = {}, n = 0, moved = 0, t0 = 0, pinch = 0;
    function onCanvas(e) { return st.canvas && e.target === st.canvas; }
    st.host.addEventListener('pointerdown', function (e) {
      if (!onCanvas(e)) return;
      pts[e.pointerId] = { x: e.clientX, y: e.clientY }; n = Object.keys(pts).length;
      if (n === 1) { moved = 0; t0 = performance.now(); }
      pinch = 0;
      try { st.canvas.setPointerCapture(e.pointerId); } catch (er) {}
      st.host.classList.add('drag');
    });
    st.host.addEventListener('pointermove', function (e) {
      var p = pts[e.pointerId];
      if (!p) { if (onCanvas(e) && h.hover) h.hover(e); return; }
      var dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (n === 1) { moved += Math.abs(dx) + Math.abs(dy); if (h.drag) h.drag(dx, dy, e); }
      else if (n === 2) {
        var k = Object.keys(pts), a = pts[k[0]], b = pts[k[1]], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch && h.pinch) h.pinch(d / pinch);
        pinch = d; moved += 10;
      }
      st.invalidate();
    });
    function up(e) {
      if (!pts[e.pointerId]) return;
      delete pts[e.pointerId]; n = Object.keys(pts).length; pinch = 0;
      if (!n) {
        st.host.classList.remove('drag');
        if (e.type === 'pointerup' && moved < 7 && performance.now() - t0 < 600 && h.tap) h.tap(e);
        if (h.end) h.end();
      }
    }
    st.host.addEventListener('pointerup', up);
    st.host.addEventListener('pointercancel', up);
    st.host.addEventListener('lostpointercapture', up);
    if (h.leave) st.host.addEventListener('pointerleave', h.leave);
  }

  function shellMaterial(color, k) {
    return new T.ShaderMaterial({
      uniforms: { c: { value: new T.Color(color) }, o: { value: 1 }, k: { value: k || 0.62 }, focus: { value: new T.Vector3() }, t: { value: 99 } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vP = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform vec3 c; uniform float o; uniform float k; uniform vec3 focus; uniform float t; varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); float a = (0.03 + k * pow(f, 2.4)) * o; float d = distance(vP, focus); float w = t * 70.0; float band = exp(-pow((d - w) / 4.0, 2.0)) * (1.0 - smoothstep(18.0, 62.0, w)); gl_FragColor = vec4(c, a + band * 0.3); }',
      transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide
    });
  }
  function lights(scene) {
    scene.add(new T.AmbientLight(0x93a4c4, 0.62));
    var key = new T.DirectionalLight(0xffffff, 0.95); key.position.set(2.5, 3, 4); scene.add(key);
    var rim = new T.DirectionalLight(0x6f9cff, 0.55); rim.position.set(-3, -1, -2.5); scene.add(rim);
    return key;
  }
  /* cámara orbital propia: azimut, elevación y distancia con amortiguación */
  function Orbit(camera, init) {
    var o = { target: init.target.clone(), theta: init.theta, phi: init.phi, radius: init.radius, min: init.min, max: init.max };
    var g = { target: init.target.clone(), theta: init.theta, phi: init.phi, radius: init.radius };
    o.goal = g;
    o.rotate = function (dx, dy) { g.theta -= dx; g.phi = clamp(g.phi - dy, 0.18, Math.PI - 0.18); };
    o.zoom = function (f) { var r = clamp(g.radius * f, o.min, o.max), ch = r !== g.radius; g.radius = r; return ch; };
    o.set = function (p) {
      if (p.target) g.target.copy(p.target);
      if (p.radius != null) g.radius = clamp(p.radius, o.min, o.max);
      if (p.phi != null) g.phi = p.phi;
      if (p.theta != null) { var d = p.theta - g.theta; d = Math.atan2(Math.sin(d), Math.cos(d)); g.theta += d; }
    };
    o.update = function (dt) {
      o.theta = damp(o.theta, g.theta, 6, dt); o.phi = damp(o.phi, g.phi, 6, dt); o.radius = damp(o.radius, g.radius, 5, dt);
      o.target.x = damp(o.target.x, g.target.x, 5, dt); o.target.y = damp(o.target.y, g.target.y, 5, dt); o.target.z = damp(o.target.z, g.target.z, 5, dt);
      var sp = Math.sin(o.phi);
      camera.position.set(o.target.x + o.radius * sp * Math.sin(o.theta), o.target.y + o.radius * Math.cos(o.phi), o.target.z + o.radius * sp * Math.cos(o.theta));
      camera.lookAt(o.target);
    };
    o.moving = function () { return Math.abs(o.theta - g.theta) + Math.abs(o.phi - g.phi) + Math.abs(o.radius - g.radius) / 200 + o.target.distanceTo(g.target) / 100 > 0.002; };
    return o;
  }
  function geoCenter(geo) { if (!geo.boundingSphere) geo.computeBoundingSphere(); return geo.boundingSphere; }

  /* ================= Red de fondo de la portada (lienzo 2D) ================= */
  (function () {
    var hero = qs('.hero.cartel'); if (!hero) return;
    var cv = el('canvas', 'fx-net'); cv.setAttribute('aria-hidden', 'true');
    hero.insertBefore(cv, hero.firstChild);
    var ctx = cv.getContext('2d'); if (!ctx) return;
    var W = 0, H = 0, dpr = 1, nodes = [], sig = [], raf = 0, last = 0, vis = true, mx = -9999, my = -9999, acc = 0;
    var N = lite ? 26 : 62, R = lite ? 120 : 165;
    function seed() {
      nodes = [];
      for (var i = 0; i < N; i++) nodes.push({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - 0.5) * 9, vy: (Math.random() - 0.5) * 9, r: 0.8 + Math.random() * 1.1, g: 0 });
    }
    function resize() {
      var w = hero.clientWidth, h = hero.clientHeight; if (!w || !h) return;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      W = w; H = h; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!nodes.length) seed();
      draw(0);
    }
    function draw(dt) {
      ctx.clearRect(0, 0, W, H);
      var i, j, a, b, d, dx, dy;
      for (i = 0; i < nodes.length; i++) {
        a = nodes[i];
        a.x += a.vx * dt; a.y += a.vy * dt;
        if (a.x < -20) a.x = W + 20; else if (a.x > W + 20) a.x = -20;
        if (a.y < -20) a.y = H + 20; else if (a.y > H + 20) a.y = -20;
        dx = a.x - mx; dy = a.y - my; d = Math.hypot(dx, dy);
        var near = d < 190 ? 1 - d / 190 : 0;
        a.g += (near - a.g) * Math.min(1, dt * 6);
        if (near > 0 && d > 1) { a.x += (dx / d) * near * 14 * dt; a.y += (dy / d) * near * 14 * dt; }
      }
      ctx.lineWidth = 1;
      for (i = 0; i < nodes.length; i++) {
        a = nodes[i];
        for (j = i + 1; j < nodes.length; j++) {
          b = nodes[j]; dx = a.x - b.x; dy = a.y - b.y; d = dx * dx + dy * dy;
          if (d > R * R) continue;
          d = Math.sqrt(d);
          var al = (1 - d / R) * (0.15 + 0.36 * Math.max(a.g, b.g));
          ctx.strokeStyle = 'rgba(134,180,255,' + al.toFixed(3) + ')';
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          if (!reduce && sig.length < (lite ? 2 : 5) && Math.random() < 0.0009) sig.push({ a: a, b: b, t: 0 });
        }
      }
      for (i = 0; i < nodes.length; i++) {
        a = nodes[i];
        ctx.fillStyle = 'rgba(169,217,245,' + (0.22 + 0.6 * a.g).toFixed(3) + ')';
        ctx.fillRect(a.x - a.r, a.y - a.r, a.r * 2, a.r * 2);
      }
      for (i = sig.length - 1; i >= 0; i--) {
        var s = sig[i]; s.t += dt * 1.5;
        if (s.t >= 1 || Math.hypot(s.a.x - s.b.x, s.a.y - s.b.y) > R) { sig.splice(i, 1); continue; }
        ctx.fillStyle = 'rgba(230,176,142,' + (0.75 * Math.sin(Math.PI * s.t)).toFixed(3) + ')';
        ctx.fillRect(s.a.x + (s.b.x - s.a.x) * s.t - 1.2, s.a.y + (s.b.y - s.a.y) * s.t - 1.2, 2.4, 2.4);
      }
    }
    function loop(now) {
      raf = 0;
      if (!vis || document.hidden || hero.offsetParent === null) return;
      var dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016; last = now;
      acc += dt;
      if (acc >= 1 / 31) { draw(acc); acc = 0; }
      raf = window.requestAnimationFrame(loop);
    }
    function kick() { if (!raf && !reduce && vis && !document.hidden) { last = 0; raf = window.requestAnimationFrame(loop); } }
    if ('ResizeObserver' in window) new ResizeObserver(resize).observe(hero); else window.addEventListener('resize', resize);
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { vis = es[es.length - 1].isIntersecting; kick(); }).observe(hero);
    document.addEventListener('visibilitychange', kick);
    document.addEventListener('viewshow', kick);
    window.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') return;
      var r = hero.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top;
    }, { passive: true });
    resize(); kick();
  })();

  /* ================= Intro: el cerebro se forma con partículas que convergen a sus vértices =================
     Se dibuja dentro de la escena del cerebro de portada (mismo renderer y misma cámara). */
  FX.introParticles = function () {
    if (!T || !Brain || !Brain.x || !Brain.geo || reduce) return null;
    var X = Brain.x, ids = Object.keys(Brain.geo), N = lite ? 5200 : 15000;
    var pools = [], total = 0;
    ids.forEach(function (id) {
      var g = Brain.geo[id], n = g.attributes.position.count, w = (id === 'cerebro_M' ? 5 : (id === 'cerebelo_ctx_M' ? 2.2 : 1)) * n;
      pools.push({ g: g, n: n, w: w }); total += w;
    });
    var pos = new Float32Array(N * 3), from = new Float32Array(N * 3), seedA = new Float32Array(N), i = 0;
    pools.forEach(function (p, pi) {
      var take = pi === pools.length - 1 ? N - i : Math.min(N - i, Math.round(N * p.w / total)), a = p.g.attributes.position.array;
      for (var k = 0; k < take; k++, i++) {
        var v = Math.floor(Math.random() * p.n) * 3;
        pos[i * 3] = a[v]; pos[i * 3 + 1] = a[v + 1]; pos[i * 3 + 2] = a[v + 2];
        var u = Math.random() * 2 - 1, th = Math.random() * 6.2832, rr = 230 + Math.random() * 330, sq = Math.sqrt(1 - u * u);
        from[i * 3] = rr * sq * Math.cos(th); from[i * 3 + 1] = rr * u * 0.7 + 6; from[i * 3 + 2] = rr * sq * Math.sin(th) + 18;
        seedA[i] = Math.random();
      }
    });
    var geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    geo.setAttribute('from', new T.BufferAttribute(from, 3));
    geo.setAttribute('seed', new T.BufferAttribute(seedA, 1));
    var mat = new T.ShaderMaterial({
      uniforms: { p: { value: 0 }, a: { value: 1 }, px: { value: (lite ? 1.6 : 2.1) * Math.min(window.devicePixelRatio || 1, 2) } },
      vertexShader: 'attribute vec3 from; attribute float seed; uniform float p; uniform float px; varying float vS; varying float vK; void main(){ float k = clamp((p - seed * 0.42) / 0.58, 0.0, 1.0); k = 1.0 - pow(1.0 - k, 3.0); float ang = (1.0 - k) * (2.4 + seed * 2.0); float cs = cos(ang), sn = sin(ang); vec3 f = vec3(from.x * cs - from.z * sn, from.y, from.x * sn + from.z * cs); vec3 q = mix(f, position, k); vS = seed; vK = k; vec4 mv = modelViewMatrix * vec4(q, 1.0); gl_PointSize = px * (0.7 + seed * 0.9) * (1.0 + (1.0 - k) * 1.4); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform float a; varying float vS; varying float vK; void main(){ vec2 d = gl_PointCoord - 0.5; float r = dot(d, d); if (r > 0.25) discard; vec3 c = mix(vec3(0.525, 0.706, 1.0), vec3(0.902, 0.69, 0.557), step(0.93, vS)); gl_FragColor = vec4(c, a * (0.28 + 0.6 * vK) * (1.0 - r * 3.2)); }',
      transparent: true, blending: T.AdditiveBlending, depthWrite: false, depthTest: false
    });
    var pts = new T.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = 9;
    var t = 0, t0 = 0, dur = 3.3, alive = false, base = { ry: X.pivot.rotation.y, rx: X.pivot.rotation.x };
    function meshes(vis, op) {
      X.structs.forEach(function (m) { m.visible = vis; if (vis) { m.material.transparent = op < 1; m.material.opacity = op; m.material.depthWrite = op >= 1; m.material.needsUpdate = true; } });
      X.shellMat.uniforms.o.value = vis ? op : 0;
    }
    function tick(dt) {
      if (!alive) return;
      t = (performance.now() - t0) / 1000; /* reloj real: no se retrasa si el equipo va lento */
      var p = clamp(t / dur, 0, 1), e = ease(p);
      mat.uniforms.p.value = p * 1.02;
      X.pivot.scale.setScalar(0.56 + 0.44 * e);
      X.pivot.rotation.y = base.ry - (1 - e) * 1.9;
      var m = clamp((t - dur * 0.8) / 0.9, 0, 1);
      if (m > 0) { meshes(true, m); mat.uniforms.a.value = 1 - m * 0.85; }
      if (t > dur + 0.5) api.finish();
    }
    var api = {
      play: function (ms) {
        dur = (ms || 3300) / 1000; t = 0; t0 = performance.now(); alive = true;
        meshes(false, 0); X.inner.add(pts); Brain.onFrame = tick; tick(0); X.kick();
      },
      finish: function () {
        if (!alive) return; alive = false;
        Brain.onFrame = null;
        X.inner.remove(pts); geo.dispose(); mat.dispose();
        if (t < dur) X.pivot.rotation.y = base.ry;
        X.pivot.scale.setScalar(1); meshes(true, 1);
        Brain.focus(null);
      }
    };
    return api;
  };

  /* ================= Atlas 3D explorable ================= */
  (function () {
    var view = qs('.view[data-view="atlas"]'), host = qs('#ax-stage'); if (!view || !host) return;
    var tip = qs('#ax-tip'), mark = qs('#ax-mark'), panel = qs('#ax-panel'), listEl = qs('#ax-list'), chipsEl = qs('#ax-chips'), search = qs('#ax-search'),
      countEl = qs('#ax-count'), tourBox = qs('#ax-tour'), creditEl = qs('#ax-fuentes');
    var SYS = ['pfc', 'limbico', 'hipotalamo', 'recompensa', 'talamo', 'tronco', 'cerebelo'];
    var SKIP = /^(cb_hemisferio|cb_anterior|cb_posterior|mpfc)_/; /* conjuntos que duplican a sus partes */
    /* Vínculo región → publicaciones, solo donde el contenido verificado lo sustenta.
       n = número en la lista de publicaciones del contenido; se resuelve a su pantalla (#escena-NN) leyendo el DOM. */
    var REL = {
      dlpfc: { scope: 'region', items: [
        [2, 'iTBS acelerada sobre la corteza prefrontal dorsolateral izquierda: 180\u202f000 pulsos en cinco días, en 36 adultos.', 'Accelerated iTBS over the left dorsolateral prefrontal cortex: 180,000 pulses in five days, in 36 adults.'],
        [4, 'La CPFDL fue el blanco predominante en los cinco estudios de la revisión sistemática.', 'The DLPFC was the predominant target across the five studies in the systematic review.'],
        [8, 'El modelo de la conducta suicida integra los circuitos prefrontales (CPFDL) y propone la TMS como estrategia.', 'The model of suicidal behavior integrates prefrontal circuits (DLPFC) and proposes TMS as a strategy.']
      ] },
      pfc: { scope: 'system', items: [
        [8, 'Revisión que integra el eje del estrés, la inflamación y los circuitos prefrontales en un modelo de la conducta suicida.', 'A review that integrates the stress axis, inflammation and prefrontal circuits into a model of suicidal behavior.']
      ] },
      hipotalamo: { scope: 'system', items: [
        [12, 'Cortisol matutino y vespertino en ansiedad, depresión, cuadro mixto y controles que viven en altura.', 'Morning and evening cortisol in anxiety, depression, mixed presentation and controls living at high altitude.'],
        [8, 'El eje del estrés es uno de los tres componentes del modelo de la conducta suicida.', 'The stress axis is one of the three components of the model of suicidal behavior.']
      ] }
    };
    function relOf(g) { return g.key === 'dlpfc' ? REL.dlpfc : (REL[g.sys] || null); }
    function sceneOf(n) {
      var sc = qs('.escena[data-pub="' + n + '"]'); if (!sc) return null;
      return { id: sc.id, no: sc.id.replace('escena-', ''), t: sc.getAttribute(en() ? 'data-t-en' : 'data-t') || '', m: sc.getAttribute(en() ? 'data-meta-en' : 'data-meta') || '' };
    }
    var TOUR = [
      { key: 'dlpfc', side: 'L', es: 'Corteza prefrontal dorsolateral. Sobre la izquierda se aplicó la iTBS acelerada del programa Pururauka: 180\u202f000 pulsos en cinco días.', en: 'Dorsolateral prefrontal cortex. Accelerated iTBS in the Pururauka program was delivered over the left side: 180,000 pulses in five days.' },
      { key: 'pvn', sys: 'hipotalamo', es: 'Hipotálamo y eje HPA, núcleo por núcleo. El cortisol de personas con ansiedad y depresión que viven en altura es una de las líneas de trabajo.', en: 'Hypothalamus and HPA axis, nucleus by nucleus. Cortisol in people with anxiety and depression living at high altitude is one of the lines of work.' },
      { key: 'amy_bl', es: 'La amígdala, separada en sus núcleos según el atlas CIT168.', en: 'The amygdala, split into its nuclei following the CIT168 atlas.' },
      { key: 'hip_ca1', es: 'El hipocampo por subcampos (CA1 a CA3, giro dentado y complejo subicular), tomado de Julich-Brain.', en: 'The hippocampus by subfield (CA1 to CA3, dentate gyrus and subicular complex), taken from Julich-Brain.' },
      { key: 'lc', sys: 'tronco', es: 'Tronco encefálico y núcleos neuromoduladores, del atlas Harvard AAN.', en: 'Brainstem and neuromodulatory nuclei, from the Harvard AAN atlas.' },
      { key: null, es: 'El subconjunto de esta página reúne 180 mallas de siete sistemas anatómicos, tomadas de siete atlas publicados con licencia abierta.', en: 'The subset on this page brings together 180 meshes from seven anatomical systems, taken from seven published open-licence atlases.' }
    ];

    var data = null, groups = [], byKey = {}, sel = null, selSide = null, hov = null, filter = null, query = '', shellOn = true;
    var stage = null, scene, camera, orbit, shell, ray, built = false, pickables = [], C0, R0 = 400, home;
    var tour = { on: false, i: 0, t: 0 }, v3 = T ? new T.Vector3() : null;

    function sysName(k) { var m = en() ? data.sistemas_en : data.sistemas; return (m && m[k]) || k; }
    function gName(g) { return en() ? g.en : g.es; }
    function prepare(d) {
      data = d; groups = []; byKey = {};
      d.mallas.forEach(function (m) {
        if (m.sistema === 'contexto' || SKIP.test(m.id) || SYS.indexOf(m.sistema) < 0) return;
        var key = m.id.replace(/_(L|R|M)$/, ''), g = byKey[key];
        if (!g) { g = byKey[key] = { key: key, sys: m.sistema, es: m.nombre, en: m.nombre_en || m.nombre, atlas: m.atlas, color: m.color || '#8899aa', items: [], meshes: [] }; groups.push(g); }
        g.items.push(m);
      });
      groups.sort(function (a, b) { return SYS.indexOf(a.sys) - SYS.indexOf(b.sys); });
    }

    /* ----- lista, filtros y buscador (funcionan también sin WebGL) ----- */
    function buildChips() {
      clear(chipsEl);
      var all = el('button', '', tr('Todos', 'All')); all.type = 'button'; all.setAttribute('aria-pressed', String(!filter));
      all.addEventListener('click', function () { setFilter(null); }); chipsEl.appendChild(all);
      SYS.forEach(function (k) {
        var b = el('button'); b.type = 'button'; b.setAttribute('aria-pressed', String(filter === k));
        var g0 = groups.filter(function (g) { return g.sys === k; })[0];
        var i = el('i'); i.style.setProperty('--k', g0 ? g0.color : ''); b.appendChild(i); b.appendChild(document.createTextNode(sysName(k)));
        b.addEventListener('click', function () { setFilter(filter === k ? null : k); });
        chipsEl.appendChild(b);
      });
    }
    function shown(g) { return (!filter || g.sys === filter) && (!query || norm(g.es + ' ' + g.en + ' ' + g.key).indexOf(query) >= 0); }
    function buildList() {
      clear(listEl);
      var n = 0, lastSys = null, ul = null;
      groups.forEach(function (g) {
        if (!shown(g)) return;
        if (g.sys !== lastSys) { lastSys = g.sys; listEl.appendChild(el('h4', '', sysName(g.sys))); ul = el('ul'); listEl.appendChild(ul); }
        var li = el('li'), b = el('button'); b.type = 'button'; b.setAttribute('data-key', g.key); b.setAttribute('aria-pressed', String(sel === g));
        var i = el('i'); i.style.setProperty('--k', g.color); b.appendChild(i); b.appendChild(el('span', '', gName(g)));
        var r = relOf(g); if (r) b.appendChild(el('small', '', r.items.length + ' ' + tr('pub.', 'pub.')));
        b.addEventListener('click', function () { stopTour(); select(g, null, true); });
        li.appendChild(b); ul.appendChild(li); n++;
      });
      if (!n) listEl.appendChild(el('p', 'ax-empty', tr('Ninguna región coincide con la búsqueda.', 'No region matches the search.')));
      countEl.textContent = tr(n + ' de ' + groups.length + ' regiones', n + ' of ' + groups.length + ' regions');
    }
    function setFilter(k) { filter = k; if (sel && filter && sel.sys !== filter) select(null); buildChips(); buildList(); paint(); }
    search.addEventListener('input', function () { query = norm(search.value.trim()); buildList(); });

    /* ----- panel de la región ----- */
    function row(dl, k, v, small) { var d = el('div'); d.appendChild(el('dt', '', k)); var dd = el('dd', '', v); if (small) dd.appendChild(el('small', '', small)); d.appendChild(dd); dl.appendChild(d); }
    function renderPanel() {
      clear(panel);
      if (!data) { panel.appendChild(el('p', 'hint', tr('Cargando el atlas…', 'Loading the atlas…'))); return; }
      if (!sel) {
        panel.appendChild(el('p', 'k', tr('Ficha de región', 'Region card')));
        panel.appendChild(el('h3', '', tr('Elija una región', 'Choose a region')));
        panel.appendChild(el('p', 'hint', tr('Haga clic en una estructura del cerebro, o búsquela en la lista. Se iluminan los dos lados, la cámara se acerca y aquí aparecen su sistema, el atlas de origen y las publicaciones relacionadas.', 'Click a structure in the brain, or find it in the list. Both sides light up, the camera moves in, and its system, source atlas and related publications appear here.')));
        panel.appendChild(el('p', 'h', tr('Regiones con publicaciones', 'Regions with publications')));
        var q = el('div', 'quick');
        [['dlpfc', 'CPFDL', 'DLPFC'], ['pvn', tr('Hipotálamo · PVN', 'Hypothalamus · PVN'), null], ['sgacc', tr('ACC subgenual', 'Subgenual ACC'), null]].forEach(function (c) {
          if (!byKey[c[0]]) return;
          var b = el('button', 'x-btn', c[2] ? tr(c[1], c[2]) : c[1]); b.type = 'button';
          b.addEventListener('click', function () { stopTour(); select(byKey[c[0]], null, true); }); q.appendChild(b);
        });
        panel.appendChild(q);
        return;
      }
      var g = sel, k = el('p', 'k'), i = el('i'); k.style.setProperty('--k', g.color); k.appendChild(i); k.appendChild(document.createTextNode(sysName(g.sys)));
      panel.appendChild(k);
      var h = el('h3', '', gName(g)); h.id = 'ax-panel-h'; h.setAttribute('tabindex', '-1'); panel.appendChild(h);
      var other = en() ? g.es : g.en;
      if (other && other !== gName(g)) { var alt = el('p', 'alt', other); alt.lang = en() ? 'es' : 'en'; panel.appendChild(alt); }
      var dl = el('dl');
      var sides = g.items.map(function (m) { return m.lado; });
      row(dl, tr('Lado', 'Side'), sides.indexOf('M') >= 0 ? tr('Línea media', 'Midline') : (sides.length > 1 ? tr('Izquierdo y derecho', 'Left and right') : (sides[0] === 'L' ? tr('Izquierdo', 'Left') : tr('Derecho', 'Right'))));
      row(dl, tr('Sistema', 'System'), sysName(g.sys));
      var f = (data.fuentes || {})[g.atlas];
      if (f) row(dl, tr('Atlas de origen', 'Source atlas'), en() ? (f.nombre_en || f.nombre) : f.nombre, (en() ? (f.licencia_en || f.licencia) : f.licencia) + ' · ' + (en() ? (f.cita_en || f.cita) : f.cita));
      var cs = g.items.map(function (m) { return (m.lado === 'M' ? '' : m.lado + ' ') + '(' + m.centro.map(function (x) { return Math.round(x); }).join(', ') + ')'; }).join(' · ');
      row(dl, tr('Centro MNI', 'MNI centre'), cs, tr('milímetros, espacio MNI152', 'millimetres, MNI152 space'));
      panel.appendChild(dl);
      var rel = relOf(g);
      if (rel) {
        panel.appendChild(el('p', 'h', rel.scope === 'region' ? tr('Publicaciones sobre esta región', 'Publications on this region') : tr('Publicaciones relacionadas con este sistema', 'Publications related to this system')));
        var box = el('div', 'ax-pubs');
        rel.items.forEach(function (it) {
          var s = sceneOf(it[0]); if (!s) return;
          var a = el('a'); a.href = '#' + s.id;
          a.appendChild(el('span', 'n', s.no)); a.appendChild(el('span', 't', s.t));
          a.appendChild(el('span', 'm', s.m.split(' · ').slice(0, 2).join(' · ')));
          a.appendChild(el('span', 'w', tr(it[1], it[2])));
          box.appendChild(a);
        });
        panel.appendChild(box);
      } else {
        panel.appendChild(el('p', 'h', tr('Publicaciones', 'Publications')));
        panel.appendChild(el('p', 'none', tr('No hay publicaciones propias vinculadas a esta región. Forma parte del atlas multiescala del sistema de estrés (manuscrito enviado).', 'There are no publications of his own linked to this region. It is part of the multiscale atlas of the stress system (manuscript submitted).')));
      }
      var foot = el('div', 'foot');
      var c = el('button', 'x-btn', tr('Quitar selección', 'Clear selection')); c.type = 'button'; c.addEventListener('click', function () { stopTour(); select(null); if (orbit) reset(); });
      var m = el('a', 'x-btn', tr('Manuscrito y fuentes', 'Manuscript and sources')); m.href = '#atlas-manuscrito';
      foot.appendChild(c); foot.appendChild(m); panel.appendChild(foot);
    }
    function renderCredit() {
      if (!creditEl || !data) return;
      clear(creditEl);
      Object.keys(data.fuentes || {}).forEach(function (k) {
        var f = data.fuentes[k], li = el('li'); li.appendChild(el('b', '', en() ? (f.nombre_en || f.nombre) : f.nombre));
        li.appendChild(document.createTextNode(' · ' + (en() ? (f.licencia_en || f.licencia) : f.licencia) + ' · ' + (en() ? (f.cita_en || f.cita) : f.cita)));
        creditEl.appendChild(li);
      });
    }

    /* ----- escena ----- */
    function build() {
      if (built) return; built = true;
      scene = new T.Scene(); camera = new T.PerspectiveCamera(30, 1, 5, 3000); lights(scene);
      ray = new T.Raycaster();
      shell = shellMaterial(0x9fc4ff, 0.6);
      ['cerebro_M', 'cerebelo_ctx_M'].forEach(function (id) { var g = Brain.geo[id]; if (!g) return; var m = new T.Mesh(g, shell); m.renderOrder = 5; scene.add(m); });
      var bs = geoCenter(Brain.geo.cerebro_M || Brain.geo[Object.keys(Brain.geo)[0]]);
      C0 = bs.center.clone(); C0.y -= 10; C0.z += 6; R0 = bs.radius;
      groups.forEach(function (g) {
        g.items.forEach(function (it) {
          var geo = Brain.geo[it.id]; if (!geo) return;
          var col = new T.Color(g.color);
          var mesh = new T.Mesh(geo, new T.MeshPhongMaterial({ color: col, emissive: col, emissiveIntensity: 0.2, shininess: 55, specular: 0x33404f }));
          mesh.userData = { g: g, side: it.lado, base: col, c: geoCenter(geo).center, r: geoCenter(geo).radius };
          g.meshes.push(mesh); scene.add(mesh);
        });
      });
      home = { target: C0.clone(), theta: -2.25, phi: 1.22, radius: 440 };
      orbit = Orbit(camera, { target: C0, theta: -2.25, phi: 1.22, radius: 440, min: 70, max: 760 });
      paint();
    }
    function fit(w, h) {
      camera.aspect = w / h; camera.updateProjectionMatrix();
      home.radius = clamp(R0 / Math.sin(15 * Math.PI / 180) * 1.02 * Math.max(1, 1.18 / camera.aspect), 380, 740);
      if (!sel) orbit.set({ radius: home.radius });
    }
    function setMat(m, state) {
      /* state: 0 atenuado por filtro, 1 atenuado por selección, 2 normal, 3 cursor encima, 4 seleccionado */
      var mt = m.material, solid = state >= 2;
      if (mt.transparent === solid) { mt.transparent = !solid; mt.needsUpdate = true; }
      mt.opacity = state === 0 ? 0.045 : (state === 1 ? 0.13 : 1); mt.depthWrite = solid;
      mt.emissiveIntensity = state === 4 ? 0.8 : (state === 3 ? 0.62 : (state === 2 ? 0.2 : 0.1));
      m.renderOrder = solid ? 0 : 2; m.userData.state = state;
    }
    function paint() {
      if (!built) return;
      pickables = [];
      groups.forEach(function (g) {
        var inF = !filter || g.sys === filter;
        g.meshes.forEach(function (m) {
          setMat(m, !inF ? 0 : (sel ? (g === sel ? 4 : (g === hov ? 3 : 1)) : (g === hov ? 3 : 2)));
          if (inF) pickables.push(m);
        });
      });
      shell.uniforms.o.value = shellOn ? (sel ? 0.55 : 1) : 0;
      if (stage) stage.invalidate();
    }
    function reset() { orbit.set({ target: home.target, theta: home.theta, phi: home.phi, radius: home.radius }); if (stage) stage.invalidate(90); }
    function fly(g, side) {
      var m = g.meshes.filter(function (x) { return x.userData.side === side; })[0] || g.meshes.filter(function (x) { return x.userData.side === 'L'; })[0] || g.meshes[0];
      if (!m) return;
      selSide = m;
      var c = m.userData.c.clone(), deep = Math.abs(c.x) < 13;
      if (deep && g.meshes.length > 1) c.x = 0;
      var d = m.userData.c.clone().sub(C0), p = { target: c, radius: clamp(m.userData.r * 8.6 * Math.max(1, 1.15 / camera.aspect), deep ? 235 : 170, 520) };
      if (!deep) { d.normalize(); p.theta = Math.atan2(d.x, d.z * 0.8 - 0.25); p.phi = clamp(Math.acos(clamp(d.y, -1, 1)), 0.7, 1.5); }
      else { p.phi = 1.3; }
      orbit.set(p); stage.invalidate(120);
    }
    function select(g, side, focusPanel) {
      sel = g || null; hov = null;
      if (sel && filter && sel.sys !== filter) { filter = null; buildChips(); }
      qsa('button[data-key]', listEl).forEach(function (b) { b.setAttribute('aria-pressed', String(!!sel && b.getAttribute('data-key') === sel.key)); });
      if (sel && filter === null && query && !shown(sel)) { query = ''; search.value = ''; buildList(); }
      renderPanel(); paint();
      if (mark) mark.textContent = sel ? gName(sel) : '';
      if (sel && built && stage && stage.renderer) fly(sel, side); else selSide = null;
      if (!sel && mark) mark.classList.remove('on');
      if (sel && focusPanel) {
        var b = qs('button[data-key="' + sel.key + '"]', listEl);
        if (b && b.scrollIntoView && listEl.scrollHeight > listEl.clientHeight) { var top = b.offsetTop - listEl.clientHeight / 2; listEl.scrollTop = Math.max(0, top); }
      }
    }
    function pick(e) {
      if (!built || !stage.canvas) return null;
      var r = stage.canvas.getBoundingClientRect();
      v3.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1, 0.5);
      ray.setFromCamera(v3, camera);
      var hit = ray.intersectObjects(pickables, false)[0];
      return hit ? hit.object : null;
    }
    var hoverEv = null, hoverRaf = 0;
    function doHover() {
      hoverRaf = 0; if (!hoverEv) return;
      var e = hoverEv, m = pick(e), g = m ? m.userData.g : null;
      if (g !== hov) { hov = g; paint(); host.classList.toggle('over', !!g); }
      if (g) {
        var r = host.getBoundingClientRect(), x = e.clientX - r.left + 14, y = e.clientY - r.top + 14;
        tip.textContent = gName(g); tip.appendChild(el('small', '', sysName(g.sys))); tip.style.setProperty('--k', g.color);
        if (x > r.width - 240) x = Math.max(6, e.clientX - r.left - 14 - tip.offsetWidth);
        if (y > r.height - 70) y = e.clientY - r.top - 54;
        tip.style.transform = 'translate(' + x.toFixed(0) + 'px,' + y.toFixed(0) + 'px)'; tip.classList.add('on');
      } else tip.classList.remove('on');
    }
    function frame(dt, now) {
      if (tour.on) tourTick(dt);
      orbit.update(dt);
      if (sel) { var k = 0.72 + 0.28 * Math.sin(now * 2.6); sel.meshes.forEach(function (m) { m.material.emissiveIntensity = k; }); }
      stage.renderer.render(scene, camera);
      if (mark) {
        if (sel && selSide) {
          v3.copy(selSide.userData.c).project(camera);
          var x = (v3.x * 0.5 + 0.5) * stage.W, y = (-v3.y * 0.5 + 0.5) * stage.H;
          mark.style.transform = 'translate(' + (x + 10).toFixed(1) + 'px,' + (y - 8).toFixed(1) + 'px)';
          mark.classList.toggle('on', !orbit.moving() && x + 180 < stage.W && x > 0 && y > 40 && y < stage.H - 30);
        }
      }
    }

    /* ----- recorrido ----- */
    var STEP = 7.5;
    function tourShow() {
      var s = TOUR[tour.i]; tour.t = 0;
      clear(tourBox);
      tourBox.appendChild(el('span', 'k', tr('Recorrido', 'Tour') + ' · ' + (tour.i + 1) + ' / ' + TOUR.length));
      tourBox.appendChild(el('p', '', tr(s.es, s.en)));
      var rowE = el('div', 'row'), prev = el('button', 'x-btn', tr('Anterior', 'Previous')), next = el('button', 'x-btn', tour.i === TOUR.length - 1 ? tr('Terminar', 'Finish') : tr('Siguiente', 'Next')), bar = el('span', 'bar'), stop = el('button', 'x-btn', tr('Salir', 'Exit'));
      [prev, next, stop].forEach(function (b) { b.type = 'button'; });
      prev.disabled = tour.i === 0;
      prev.addEventListener('click', function () { tour.i = Math.max(0, tour.i - 1); tourShow(); });
      next.addEventListener('click', function () { if (tour.i >= TOUR.length - 1) stopTour(); else { tour.i++; tourShow(); } });
      stop.addEventListener('click', stopTour);
      bar.appendChild(el('i')); tour.bar = bar.firstChild;
      rowE.appendChild(prev); rowE.appendChild(next); rowE.appendChild(bar); rowE.appendChild(stop); tourBox.appendChild(rowE);
      if (s.key && byKey[s.key]) { if (filter) { filter = null; buildChips(); buildList(); } select(byKey[s.key], s.side || 'L', true); }
      else { select(null); if (orbit) reset(); }
      if (stage) stage.invalidate(120);
    }
    function tourTick(dt) {
      if (reduce) return;
      tour.t += dt;
      if (tour.bar) tour.bar.style.transform = 'scaleX(' + clamp(tour.t / STEP, 0, 1).toFixed(3) + ')';
      if (tour.t >= STEP) { if (tour.i >= TOUR.length - 1) { tour.t = 0; tour.on = false; if (tour.bar) tour.bar.style.transform = 'scaleX(1)'; tour.held = true; } else { tour.i++; tourShow(); } }
    }
    function startTour() { tour.on = true; tour.i = 0; tourBox.hidden = false; qs('#ax-tour-btn').setAttribute('aria-pressed', 'true'); tourShow(); }
    function stopTour() { if (tourBox.hidden) return; tour.on = false; tourBox.hidden = true; qs('#ax-tour-btn').setAttribute('aria-pressed', 'false'); }

    /* ----- controles ----- */
    qs('#ax-home').addEventListener('click', function () { stopTour(); select(null); if (orbit) reset(); });
    qs('#ax-tour-btn').addEventListener('click', function () { if (tourBox.hidden) startTour(); else stopTour(); });
    qs('#ax-shell').addEventListener('click', function () { shellOn = !shellOn; this.setAttribute('aria-pressed', String(shellOn)); paint(); });
    qs('#ax-zin').addEventListener('click', function () { if (orbit) { orbit.zoom(0.8); stage.invalidate(60); } });
    qs('#ax-zout').addEventListener('click', function () { if (orbit) { orbit.zoom(1.25); stage.invalidate(60); } });
    host.addEventListener('keydown', function (e) {
      if (!orbit || e.target !== host) return;
      var k = e.key, used = true;
      if (k === 'ArrowLeft') orbit.rotate(0.14, 0); else if (k === 'ArrowRight') orbit.rotate(-0.14, 0);
      else if (k === 'ArrowUp') orbit.rotate(0, 0.1); else if (k === 'ArrowDown') orbit.rotate(0, -0.1);
      else if (k === '+' || k === '=') orbit.zoom(0.85); else if (k === '-' || k === '_') orbit.zoom(1.18);
      else if (k === 'Home' || k === '0') { select(null); reset(); } else if (k === 'Escape') { stopTour(); select(null); reset(); }
      else used = false;
      if (used) { e.preventDefault(); stage.invalidate(60); }
    });
    host.addEventListener('wheel', function (e) {
      if (!orbit || !stage.canvas || e.target !== stage.canvas) return;
      if (orbit.zoom(Math.exp(clamp(e.deltaY, -120, 120) * 0.0016))) { e.preventDefault(); stage.invalidate(60); }
    }, { passive: false });

    function start() {
      if (!stage) {
        stage = Stage(host, { frame: frame, resize: function (w, h) { if (built) fit(w, h); }, fail: function () { renderPanel(); } });
        gestures(stage, {
          drag: function (dx, dy, e) { if (tip) tip.classList.remove('on'); if (e.pointerType === 'touch' && stage.W < 900) dy = 0; orbit.rotate(dx * 0.0062, dy * 0.0056); },
          pinch: function (f) { orbit.zoom(1 / f); },
          tap: function (e) { var m = pick(e); stopTour(); if (m) select(m.userData.g, m.userData.side, true); else if (sel) select(null); },
          hover: function (e) { if (e.pointerType === 'touch') return; hoverEv = e; if (!hoverRaf) hoverRaf = window.requestAnimationFrame(doHover); },
          leave: function () { hoverEv = null; tip.classList.remove('on'); if (hov) { hov = null; paint(); } host.classList.remove('over'); }
        });
      }
      if (!stage.wake()) return;
      build(); fit(stage.W || host.clientWidth || 800, stage.H || host.clientHeight || 600);
      host.classList.add('x-ready');
      if (sel) fly(sel, selSide ? selSide.userData.side : null);
    }
    function enter() {
      if (data) { if (Brain && !Brain.failed && Brain.geo) start(); return; }
      renderPanel();
      brainData(function (B) {
        if (B) { prepare(B.data); buildChips(); buildList(); renderPanel(); renderCredit(); if (viewOf(host) && !view.hidden) start(); return; }
        /* sin WebGL: imagen fija y la lista con sus fichas */
        host.classList.add('gl-failed');
        if (!window.fetch) return;
        window.fetch('atlas/brain_subset.json').then(function (r) { return r.json(); }).then(function (d) {
          d.mallas.forEach(function (m) { m.pos = null; m.idx = null; });
          prepare(d); buildChips(); buildList(); renderPanel(); renderCredit();
        }).catch(function () { clear(panel); panel.appendChild(el('p', 'hint', tr('El atlas no pudo cargarse en este navegador.', 'The atlas could not be loaded in this browser.'))); });
      });
    }
    document.addEventListener('viewshow', function (e) {
      if (e.detail === 'atlas') window.setTimeout(function () { if (!view.hidden) enter(); }, 60); /* tras el arranque de la transición */
      else if (stage) { stopTour(); stage.sleep(true); host.classList.remove('x-ready'); }
    });
    onLang(function () { if (!data) return; buildChips(); buildList(); renderPanel(); renderCredit(); if (!tourBox.hidden) tourShow(); });
    if (!view.hidden) enter();
    FX.atlas = { select: function (k, side) { if (byKey[k]) select(byKey[k], side || null, true); }, state: function () { return { sel: sel ? sel.key : null, n: groups.length, built: built, filter: filter }; },
      project: function (id) { var out = null; groups.forEach(function (g) { g.meshes.forEach(function (m, i) { if (g.items[i].id === id) { v3.copy(m.userData.c).project(camera); out = [(v3.x * 0.5 + 0.5) * stage.W, (-v3.y * 0.5 + 0.5) * stage.H]; } }); }); return out; },
      orbit: function () { return orbit ? { theta: orbit.theta, phi: orbit.phi, radius: orbit.radius } : null; } };
  })();

  /* ================= Pururauka en 3D ================= */
  (function () {
    var box = qs('#p3d'), host = qs('#p3d-stage'); if (!box || !host) return;
    var dayEl = qs('#p3d-day-n'), dayK = qs('#p3d-day-k'), cntEl = qs('#p3d-pulses'), cntK = qs('#p3d-pulses-k'), chartEl = qs('#p3d-chart'), range = qs('#p3d-range'), playBtn = qs('#p3d-play'),
      tagR = qs('#p3d-tag-r'), tagC = qs('#p3d-tag-c');
    var TOTAL = 180000, HAMD = [38.89, 13.61, 12.36], PMAX = 1.16, DUR = 17, FU = 2.6;
    var p = reduce ? PMAX : 0, playing = false, wantPlay = !reduce;
    var stage = null, built = false, scene, camera, orbit, shell, target, coil, rings = [], focus, nrm, coilPos, burstT = 9, burstClock = 0, sway = 0, tip = null, userT = 0, v3 = T ? new T.Vector3() : null;
    var chart = null;

    /* --- curva HAM-D sincronizada (SVG) --- */
    var CW = 600, X0 = 46, DX = 82, XB = X0 + 5 * DX, XF = 566, YT = 22, YB = 150, narrow = null;
    function dims() { var n = (chartEl.clientWidth || box.clientWidth || 600) < 460; if (n === narrow) return false; narrow = n; CW = n ? 360 : 600; X0 = n ? 34 : 46; DX = n ? 48 : 82; XB = X0 + 5 * DX; XF = n ? 334 : 566; return true; }
    function yv(v) { return YB - (v / 40) * (YB - YT); }
    function S(name, a, parent, txt) { var e = document.createElementNS('http://www.w3.org/2000/svg', name); for (var k in a) e.setAttribute(k, a[k]); if (txt != null) e.textContent = txt; if (parent) parent.appendChild(e); return e; }
    function buildChart() {
      dims(); clear(chartEl);
      var svg = S('svg', { viewBox: '0 0 ' + CW + ' 196', role: 'img', 'aria-label': tr('Puntuación media en la escala de Hamilton (HAM-D): 38,89 al inicio, 13,61 al día 5 y 12,36 a los seis meses', 'Mean Hamilton scale score (HAM-D): 38.89 at baseline, 13.61 at day 5 and 12.36 at six months') }, chartEl);
      S('text', { x: 0, y: 9, 'class': 'cap' }, svg, tr('HAM-D MEDIA · 36 ADULTOS', 'MEAN HAM-D · 36 ADULTS'));
      [0, 20, 40].forEach(function (v) { S('path', { 'class': 'g', d: 'M' + (X0 - 8) + ' ' + yv(v) + 'H' + (CW - 10) }, svg); S('text', { x: X0 - 12, y: yv(v) + 4, 'text-anchor': 'end' }, svg, v); });
      for (var d = 0; d <= 5; d++) {
        S('path', { 'class': 'g', d: 'M' + (X0 + d * DX) + ' ' + YB + 'v5' }, svg);
        S('text', { x: X0 + d * DX, y: YB + 19, 'text-anchor': 'middle' }, svg, d === 0 ? tr('Inicio', narrow ? 'Start' : 'Baseline') : (narrow ? 'D' : tr('Día ', 'Day ')) + d);
      }
      S('path', { 'class': 'g', d: 'M' + (XB + (narrow ? 16 : 30)) + ' ' + (YB - 5) + 'l8 10M' + (XB + (narrow ? 22 : 36)) + ' ' + (YB - 5) + 'l8 10' }, svg);
      S('path', { 'class': 'g', d: 'M' + XF + ' ' + YB + 'v5' }, svg);
      S('text', { x: narrow ? CW - 2 : XF, y: YB + 19, 'text-anchor': narrow ? 'end' : 'middle' }, svg, tr('6 meses', narrow ? '6 mo' : '6 months'));
      var c = {};
      c.d3 = S('g', { 'class': 'fx off' }, svg);
      S('path', { 'class': 'd3k', d: 'M' + (X0 + 3 * DX) + ' ' + (YT + 10) + 'V' + YB }, c.d3);
      S('text', { 'class': 'd3t', x: X0 + 3 * DX + 6, y: YT + 14 }, c.d3, tr('Día 3: ideación suicida', 'Day 3: suicidal ideation'));
      S('text', { 'class': 'd3t', x: X0 + 3 * DX + 6, y: YT + 27 }, c.d3, tr('resuelta en la mayoría', 'resolved in most'));
      c.ln = S('path', { 'class': 'ln', d: 'M' + X0 + ' ' + yv(HAMD[0]) + 'L' + XB + ' ' + yv(HAMD[1]), pathLength: 1, 'stroke-dasharray': 1, 'stroke-dashoffset': 1 }, svg);
      c.fu = S('path', { 'class': 'ln fu fx off', d: 'M' + XB + ' ' + yv(HAMD[1]) + 'L' + XF + ' ' + yv(HAMD[2]) }, svg);
      S('circle', { 'class': 'pt', cx: X0, cy: yv(HAMD[0]), r: 5 }, svg);
      S('text', { 'class': 'v', x: X0 + 12, y: yv(HAMD[0]) + 5 }, svg, dec(HAMD[0], 2));
      c.p5 = S('g', { 'class': 'fx off' }, svg);
      S('circle', { 'class': 'pt', cx: XB, cy: yv(HAMD[1]), r: 5 }, c.p5);
      S('text', { 'class': 'v', x: XB, y: yv(HAMD[1]) - 13, 'text-anchor': 'middle' }, c.p5, dec(HAMD[1], 2));
      c.p6 = S('g', { 'class': 'fx off' }, svg);
      S('circle', { 'class': 'pt', cx: XF, cy: yv(HAMD[2]), r: 5 }, c.p6);
      S('text', { 'class': 'v', x: narrow ? CW - 2 : XF, y: yv(HAMD[2]) - 13, 'text-anchor': narrow ? 'end' : 'middle' }, c.p6, dec(HAMD[2], 2));
      c.head = S('path', { 'class': 'head', d: 'M0 ' + YT + 'V' + YB }, svg);
      chart = c;
    }
    function xOf(pp) { return pp <= 1 ? X0 + pp * 5 * DX : XB + (pp - 1) / (PMAX - 1) * (XF - XB); }
    function ui() {
      var q = clamp(p, 0, 1), day = Math.min(5, Math.floor(q * 5) + 1), done = p >= 1;
      dayK.textContent = done ? tr('Protocolo completo', 'Protocol complete') : tr('Protocolo de 5 días', 'Five-day protocol');
      dayEl.textContent = p >= PMAX - 0.001 ? tr('6 meses después', '6 months later') : tr('Día ' + day + ' de 5', 'Day ' + day + ' of 5');
      cntEl.textContent = num(TOTAL * q);
      cntK.textContent = tr('de 180\u202f000 pulsos', 'of 180,000 pulses');
      if (chart) {
        chart.ln.setAttribute('stroke-dashoffset', (1 - q).toFixed(4));
        chart.head.setAttribute('transform', 'translate(' + xOf(p).toFixed(1) + ',0)');
        chart.d3.setAttribute('class', 'fx' + (q >= 0.6 ? '' : ' off'));
        chart.p5.setAttribute('class', 'fx' + (done ? '' : ' off'));
        chart.fu.setAttribute('class', 'ln fu fx' + (p > 1.02 ? '' : ' off'));
        chart.p6.setAttribute('class', 'fx' + (p >= PMAX - 0.001 ? '' : ' off'));
      }
      range.value = String(Math.round(p / PMAX * 1000));
      range.style.setProperty('--f', (p / PMAX * 100).toFixed(1) + '%');
      range.setAttribute('aria-valuetext', dayEl.textContent + ' · ' + cntEl.textContent + ' ' + tr('pulsos', 'pulses'));
    }
    function labels() {
      playBtn.textContent = playing ? tr('Pausa', 'Pause') : (p >= PMAX - 0.001 ? tr('Repetir', 'Replay') : tr('Reproducir', 'Play'));
      playBtn.setAttribute('aria-pressed', String(playing));
      qs('span', tagR).textContent = tr('CPFDL izquierda · diana', 'Left DLPFC · target');
      qs('span', tagC).textContent = tr('Bobina en figura de ocho', 'Figure-of-eight coil');
    }
    function setPlaying(v) { playing = !!v; if (playing && p >= PMAX - 0.001) p = 0; labels(); if (stage) stage.invalidate(4); }

    /* --- escena --- */
    function build() {
      if (built) return; built = true;
      scene = new T.Scene(); camera = new T.PerspectiveCamera(30, 1, 5, 3000); lights(scene);
      shell = shellMaterial(0x9fc4ff, 0.6);
      var ghost = shellMaterial(0x6f95d8, 0.4); ghost.side = T.FrontSide;
      var shellMeshes = [];
      Object.keys(Brain.geo).forEach(function (id) {
        var g = Brain.geo[id];
        if (id === 'cerebro_M' || id === 'cerebelo_ctx_M') { var s = new T.Mesh(g, shell); s.renderOrder = 5; scene.add(s); shellMeshes.push(s); return; }
        if (id === 'dlpfc_L' || /^(cb_hemisferio|cb_anterior|cb_posterior|mpfc|cb_)/.test(id)) return;
        if (!(lite ? /^(dlpfc|vmpfc|ofc|dmpfc|vlpfc|frontopolar|amy_bl|hip_ca1|caudado|putamen)/ : /^(dlpfc|vmpfc|ofc|frontopolar|sgacc|dmpfc|vlpfc|amy_(la|bl|cen)|hip_(ca1|sub|dg)|insula|caudado|putamen|nac_[LR]|th_|pag|dr_|lc_|pvn|vmh|lh_)/).test(id)) return;
        var m = new T.Mesh(g, ghost); m.renderOrder = 3; scene.add(m);
      });
      var tg = Brain.geo.dlpfc_L, bs = geoCenter(Brain.geo.cerebro_M), C0 = bs.center.clone();
      /* centro de la región y normal hacia fuera */
      var a = tg.attributes.position.array, c = new T.Vector3(), i;
      for (i = 0; i < a.length; i += 3) { c.x += a[i]; c.y += a[i + 1]; c.z += a[i + 2]; }
      c.multiplyScalar(3 / a.length);
      nrm = c.clone().sub(C0); nrm.y += 18; nrm.normalize();
      /* punto más externo de la región a lo largo de la normal: ahí se apoya la bobina */
      var far = -1e9;
      for (i = 0; i < a.length; i += 3) { var d = (a[i] - c.x) * nrm.x + (a[i + 1] - c.y) * nrm.y + (a[i + 2] - c.z) * nrm.z; if (d > far) far = d; }
      focus = c.clone().addScaledVector(nrm, far);
      var rc = new T.Raycaster(focus.clone().addScaledVector(nrm, 90), nrm.clone().negate());
      var hit = rc.intersectObjects(shellMeshes, false)[0];
      var surf = hit ? hit.point.clone() : focus.clone();
      if (surf.clone().sub(c).dot(nrm) < far) surf.copy(focus);
      coilPos = surf.clone().addScaledVector(nrm, 13);
      target = new T.Mesh(tg, new T.ShaderMaterial({
        uniforms: { c: { value: new T.Color(0x4f9fd6) }, hot: { value: new T.Color(0xbfe9ff) }, focus: { value: focus.clone() }, t: { value: 9 }, amp: { value: 0 } },
        vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vP = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'uniform vec3 c; uniform vec3 hot; uniform vec3 focus; uniform float t; uniform float amp; varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vec3 N = normalize(vN); float l = max(dot(N, normalize(vec3(0.35, 0.75, 0.55))), 0.0); float f = 1.0 - abs(dot(N, normalize(vV))); float d = distance(vP, focus); float w = t * 62.0; float band = exp(-pow((d - w) / 4.5, 2.0)) * (1.0 - smoothstep(22.0, 56.0, w)); float glow = amp * exp(-d / 20.0); vec3 col = c * (0.34 + 0.66 * l) + c * pow(f, 2.0) * 0.6 + hot * (band * 0.95 + glow * 0.75); gl_FragColor = vec4(col, 1.0); }'
      }));
      scene.add(target);
      /* bobina en figura de ocho: dos devanados toroidales y un mango */
      coil = new T.Group();
      var copper = new T.MeshPhongMaterial({ color: 0xe6b08e, emissive: 0x7a4526, emissiveIntensity: 0.4, shininess: 90, specular: 0xfff1e2 });
      var dark = new T.MeshPhongMaterial({ color: 0x1b2743, emissive: 0x0c1a36, emissiveIntensity: 0.7, shininess: 18, specular: 0x1c2a48 });
      var seg = lite ? 40 : 72;
      [-1, 1].forEach(function (sg) {
        var w1 = new T.Mesh(new T.TorusGeometry(25, 3.1, 10, seg), copper); w1.position.x = sg * 26; coil.add(w1);
        var w2 = new T.Mesh(new T.TorusGeometry(17.5, 1.5, 8, seg), copper); w2.position.x = sg * 26; coil.add(w2);
        var w3 = new T.Mesh(new T.TorusGeometry(11, 1.1, 8, seg), copper); w3.position.x = sg * 26; coil.add(w3);
      });
      var hub = new T.Mesh(new T.BoxGeometry(11, 24, 7.5), dark); hub.position.set(0, -2, 0); coil.add(hub);
      var handle = new T.Mesh(new T.CylinderGeometry(4.6, 5.4, 82, 18), dark); handle.position.set(0, -55, 2); handle.rotation.x = -0.12; coil.add(handle);
      var cable = new T.Mesh(new T.CylinderGeometry(2.2, 2.2, 26, 10), dark); cable.position.set(0, -108, 5); cable.rotation.x = -0.12; coil.add(cable);
      var z = nrm.clone(), h = new T.Vector3(-0.25, 0.55, 0.8); h.addScaledVector(z, -h.dot(z)).normalize();
      var y = h.clone().negate(), x = new T.Vector3().crossVectors(y, z).normalize();
      coil.matrixAutoUpdate = true; coil.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z));
      coil.position.copy(coilPos); coil.scale.setScalar(0.8); tip = new T.Vector3();
      scene.add(coil);
      /* frentes de pulso: anillos que bajan de la bobina a la corteza */
      var rg = new T.RingGeometry(0.86, 1, 56), up = new T.Vector3(0, 0, 1), rq = new T.Quaternion().setFromUnitVectors(up, nrm);
      for (i = 0; i < 9; i++) {
        var r = new T.Mesh(rg, new T.MeshBasicMaterial({ color: 0xa9d9f5, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
        r.quaternion.copy(rq); r.visible = false; r.userData = { life: 1 }; r.renderOrder = 8; scene.add(r); rings.push(r);
      }
      shell.uniforms.focus.value.copy(surf);
      var look = c.clone().lerp(C0, 0.42); look.y += 4;
      orbit = Orbit(camera, { target: look, theta: -1.86, phi: 1.02, radius: 330, min: 200, max: 620 });
      orbit.base = -1.86;
    }
    function fit(w, h) { camera.aspect = w / h; camera.updateProjectionMatrix(); var r = clamp(318 * Math.max(1, 1.45 / camera.aspect), 300, 600); orbit.goal.radius = r; if (reduce) orbit.radius = r; }
    function burst() {
      burstT = 0;
      for (var k = 0; k < 3; k++) { for (var i = 0; i < rings.length; i++) { var r = rings[i]; if (r.userData.life >= 1) { r.userData.life = -k * 0.09; r.visible = true; break; } } }
    }
    function frame(dt, now) {
      var on = p < 1;
      if (playing) {
        p += dt / (p < 1 ? DUR : FU / (PMAX - 1));
        if (p >= PMAX) { p = PMAX; playing = false; wantPlay = false; labels(); }
        ui(); stage.invalidate(2);
      }
      /* ráfagas: tripletes mientras dura el protocolo, con una breve pausa al cambiar de día */
      var q = clamp(p, 0, 1), inDay = (q * 5) % 1, firing = on && playing && inDay > 0.05 && inDay < 0.95;
      burstT += dt; burstClock += dt;
      if (firing && burstClock > 0.42) { burstClock = 0; burst(); }
      target.material.uniforms.t.value = burstT; shell.uniforms.t.value = burstT;
      target.material.uniforms.amp.value = Math.exp(-burstT * 4.5) + (on ? 0.12 : 0.3);
      rings.forEach(function (r) {
        var u = r.userData; if (u.life >= 1) { r.visible = false; return; }
        u.life += dt * 1.7; var l = clamp(u.life, 0, 1);
        r.visible = u.life > 0;
        r.position.copy(coilPos).addScaledVector(nrm, -2 - l * 34);
        r.scale.setScalar(7 + l * 15); r.material.opacity = Math.pow(1 - l, 1.4) * 0.85;
      });
      /* al terminar el protocolo la bobina se retira */
      var away = ease((p - 1) / (PMAX - 1) * 1.6);
      coil.position.copy(coilPos).addScaledVector(nrm, away * 70 + Math.sin(now * 1.3) * 0.25);
      coil.visible = away < 0.995;
      coil.children.forEach(function (m) { if (m.material.opacity !== 1 - away) { m.material.transparent = away > 0; m.material.opacity = 1 - away; } });
      if (!reduce && performance.now() - userT > 3500) { sway += dt; orbit.goal.theta = damp(orbit.goal.theta, orbit.base + Math.sin(sway * 0.22) * 0.3, 1.2, dt); }
      orbit.update(dt);
      stage.renderer.render(scene, camera);
      coil.updateMatrixWorld(); tip.set(0, -92, 3).applyMatrix4(coil.matrixWorld);
      place(tagR, focus, 0, 0); place(tagC, tip, 0, 0, away > 0.3);
    }
    function place(tag, world, dx, dy, hide) {
      v3.copy(world).project(camera);
      var x = (v3.x * 0.5 + 0.5) * stage.W, y = (-v3.y * 0.5 + 0.5) * stage.H;
      tag.style.transform = 'translate(' + (x + 8 + dx).toFixed(1) + 'px,' + (y - 7 + dy).toFixed(1) + 'px)';
      tag.classList.toggle('on', !hide && x + 190 < stage.W && x > 0 && y > 56 && y < stage.H - 14);
    }
    function start() {
      if (!stage) {
        stage = Stage(host, { frame: frame, resize: function (w, h) { if (built) fit(w, h); if (dims()) { narrow = null; buildChart(); ui(); } },
          visible: function (v) { if (v && wantPlay && built && !playing) setPlaying(true); else if (!v && playing) setPlaying(false); },
          fail: function () { box.hidden = true; box.classList.remove('live'); } });
        gestures(stage, {
          drag: function (dx, dy, e) { userT = performance.now(); if (e.pointerType === 'touch') dy = 0; orbit.rotate(dx * 0.006, dy * 0.005); orbit.base = orbit.goal.theta; },
          pinch: function (f) { orbit.zoom(1 / f); }
        });
      }
      if (!stage.wake()) return;
      build(); fit(stage.W || host.clientWidth || 600, stage.H || host.clientHeight || 360);
      host.classList.add('x-ready'); box.classList.add('live');
      ui(); labels();
      if (wantPlay && !playing) setPlaying(true);
    }
    playBtn.addEventListener('click', function () { wantPlay = !playing; setPlaying(!playing); });
    range.addEventListener('input', function () { wantPlay = false; playing = false; p = clamp(parseInt(range.value, 10) / 1000 * PMAX, 0, PMAX); burstT = 9; ui(); labels(); if (stage) stage.invalidate(4); });
    host.addEventListener('keydown', function (e) {
      if (!orbit || e.target !== host) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { orbit.rotate(e.key === 'ArrowLeft' ? 0.14 : -0.14, 0); orbit.base = orbit.goal.theta; userT = performance.now(); e.preventDefault(); e.stopPropagation(); stage.invalidate(60); }
      else if (e.key === ' ' || e.key === 'Enter') { wantPlay = !playing; setPlaying(!playing); e.preventDefault(); }
    });
    buildChart(); ui(); labels();
    onLang(function () { buildChart(); ui(); labels(); });
    function tryStart() {
      if (box.offsetParent === null) return; /* la pantalla 01 no está activa */
      brainData(function (B) { if (!B) { box.hidden = true; return; } if (box.offsetParent !== null) start(); });
    }
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { if (es[es.length - 1].isIntersecting) tryStart(); }, { rootMargin: '200px' }).observe(box);
    else tryStart();
    document.addEventListener('viewshow', function (e) { if (e.detail !== 'publicaciones' && stage) { setPlaying(false); stage.sleep(true); host.classList.remove('x-ready'); } else if (e.detail === 'publicaciones') window.setTimeout(tryStart, 60); });
    FX.puru = { state: function () { return { p: p, playing: playing, built: built }; }, seek: function (v) { p = v; ui(); labels(); if (stage) stage.invalidate(4); } };
  })();

  /* ================= Globo del escenario internacional ================= */
  (function () {
    var box = qs('#globo'), host = qs('#gb-stage'); if (!box || !host) return;
    var labelsEl = qs('#gb-labels'), listEl = qs('#gb-list'), detail = qs('#gb-detail'), spinBtn = qs('#gb-spin'), homeBtn = qs('#gb-home');
    var COL = { home: '#e6b08e', col: '#86b4ff', cong: '#a9d9f5' };
    /* Solo ciudades nombradas en las fuentes del sitio. k: home = sede, col = coautores y formación, cong = congreso mundial. */
    var P = [
      { id: 'cusco', k: 'home', lon: -72.0, lat: -13.5, es: 'Cusco', en: 'Cusco', ces: 'Perú', cen: 'Peru', inst: 'CENEURO · Universidad Andina del Cusco', lx: 10, ly: 2,
        d: [['Sede del Centro de Investigación en Neurociencias (CENEURO), que dirige desde enero de 2026.', 'Home of the Neuroscience Research Center (CENEURO), which he has directed since January 2026.'],
            ['Origen de los arcos: desde aquí parten las colaboraciones, la formación y las ponencias del mapa.', 'Origin of the arcs: the collaborations, training and talks on the map all start here.']] },
      { id: 'lima', k: 'col', lon: -77.0, lat: -12.0, es: 'Lima', en: 'Lima', ces: 'Perú', cen: 'Peru', inst: 'Cayetano Heredia · San Martín de Porres', end: true, lx: -10, ly: -12,
        d: [['Coautores de las universidades Cayetano Heredia y San Martín de Porres.', 'Co-authors from the Cayetano Heredia and San Martín de Porres universities.']] },
      { id: 'baires', k: 'col', lon: -58.4, lat: -34.6, es: 'Buenos Aires', en: 'Buenos Aires', ces: 'Argentina', cen: 'Argentina', inst: 'UBA–IBCN · FIDN · Hospital Braulio Moyano', lx: 10, ly: 0,
        d: [['Universidad de Buenos Aires (IBCN): proyecto PROCIENCIA 2026 sobre epilepsia farmacorresistente y vesículas extracelulares astrogliales, como coinvestigador clínico.', 'Universidad de Buenos Aires (IBCN): PROCIENCIA 2026 project on drug-resistant epilepsy and astroglial extracellular vesicles, as clinical co-investigator.'],
            ['Fundación Internacional para el Desarrollo de las Neurociencias (FIDN): investigador desde 2019.', 'International Foundation for the Development of Neurosciences (FIDN): researcher since 2019.'],
            ['Hospital Braulio Moyano: especialidad en Psiquiatría, 2026–2028 (en curso).', 'Hospital Braulio Moyano: residency in Psychiatry, 2026–2028 (in progress).']] },
      { id: 'college', k: 'col', lon: -96.3, lat: 30.6, es: 'College Station', en: 'College Station', ces: 'EE. UU.', cen: 'USA', inst: 'Texas A&M University', end: true, lx: -10, ly: -14,
        d: [['G. E. Tafet, coautor de Pururauka, del metaanálisis de TMS en el TEPT de combate y de la revisión sobre reconsolidación de memoria, entre otros artículos.', 'G. E. Tafet, co-author of Pururauka, of the meta-analysis of TMS in combat-related PTSD and of the review on memory reconsolidation, among other articles.', [2, 3, 4]]] },
      { id: 'boston', k: 'col', lon: -71.1, lat: 42.4, es: 'Boston', en: 'Boston', ces: 'EE. UU.', cen: 'USA', inst: "Brigham and Women's Hospital", lx: 10, ly: -4,
        d: [['N. Pacheco-Barrios, coautor del metaanálisis de TMS en el TEPT de combate.', 'N. Pacheco-Barrios, co-author of the meta-analysis of TMS in combat-related PTSD.', [3]]] },
      { id: 'moscu', k: 'col', lon: 37.6, lat: 55.8, es: 'Moscú', en: 'Moscow', ces: 'Rusia', cen: 'Russia', inst: 'Mental-Health Clinic No. 1', lx: 10, ly: 0,
        d: [['O. Karpenko y colaboradores, coautores del metaanálisis de TMS en el TEPT de combate: una colaboración Perú–Rusia–EE. UU.', 'O. Karpenko and colleagues, co-authors of the meta-analysis of TMS in combat-related PTSD: a Peru–Russia–USA collaboration.', [3]]] },
      { id: 'valencia', k: 'col', lon: -0.4, lat: 39.5, es: 'Valencia', en: 'Valencia', ces: 'España', cen: 'Spain', inst: 'Universidad Internacional de Valencia', end: true, lx: -10, ly: 6,
        d: [['Maestría en Neurociencias e Investigación en Imagen Neurológica (2024–2025).', 'Master’s degree in Neuroscience and Neurological Imaging Research (2024–2025).'],
            ['Maestría en Epidemiología y Salud Pública, especialidad en Investigación Epidemiológica (2025–2026).', 'Master’s degree in Epidemiology and Public Health, specialising in Epidemiological Research (2025–2026).']] },
      { id: 'mexico', k: 'cong', lon: -99.1, lat: 19.4, es: 'Ciudad de México', en: 'Mexico City', ces: 'México', cen: 'Mexico', inst: '24th World Congress of Psychiatry', yr: '2024', end: true, lx: -10, ly: 6 },
      { id: 'praga', k: 'cong', lon: 14.4, lat: 50.1, es: 'Praga', en: 'Prague', ces: 'República Checa', cen: 'Czech Republic', inst: '25th World Congress of Psychiatry', yr: '2025', lx: 10, ly: 8 },
      { id: 'estocolmo', k: 'cong', lon: 18.1, lat: 59.3, es: 'Estocolmo', en: 'Stockholm', ces: 'Suecia', cen: 'Sweden', inst: '26th World Congress of Psychiatry', yr: '2026', end: true, lx: -10, ly: -14 }
    ];
    var VIRTUAL = { id: 'virtual', k: 'cong', es: 'Edición virtual', en: 'Virtual edition', ces: '', cen: '', inst: 'World Congress of Psychiatry', yr: '2021', off: true };
    var R = 100, sel = null, spin = !reduce, lon0 = -52, lat0 = 16, gLon = -52, gLat = 16, userT = 0, grow = 0, clock = 0;
    var stage = null, built = false, scene, camera, globe, land = null, v3 = T ? new T.Vector3() : null, loaded = false;
    function byId(id) { return id === 'virtual' ? VIRTUAL : P.filter(function (p) { return p.id === id; })[0]; }
    function vec(lon, lat, r) { var a = lon * Math.PI / 180, b = lat * Math.PI / 180; return new T.Vector3(r * Math.cos(b) * Math.sin(a), r * Math.sin(b), r * Math.cos(b) * Math.cos(a)); }
    function sceneLink(n) { var sc = qs('.escena[data-pub="' + n + '"]'); return sc ? { href: '#' + sc.id, t: sc.getAttribute(en() ? 'data-t-en' : 'data-t') } : null; }

    /* ----- lista y detalle (texto: funciona sin WebGL) ----- */
    function buildList() {
      clear(listEl);
      [['home', tr('Sede', 'Home base')], ['col', tr('Coautores y formación', 'Co-authors and training')], ['cong', tr('Congreso Mundial de Psiquiatría', 'World Congress of Psychiatry')]].forEach(function (grp) {
        listEl.appendChild(el('h4', '', grp[1]));
        var ul = el('ul');
        P.concat([VIRTUAL]).filter(function (p) { return p.k === grp[0]; }).sort(function (a, b) { return (a.yr || '') < (b.yr || '') ? -1 : 1; }).forEach(function (p) {
          var li = el('li'), b = el('button'); b.type = 'button'; b.style.setProperty('--k', COL[p.k]);
          b.setAttribute('aria-pressed', String(sel === p)); b.setAttribute('data-id', p.id);
          b.appendChild(el('i', (p.k === 'cong' ? 'sq' : '') + (p.off ? ' off' : '')));
          b.appendChild(document.createTextNode((p.yr ? p.yr + ' · ' : '') + tr(p.es, p.en)));
          b.addEventListener('click', function () { select(sel === p ? null : p); });
          li.appendChild(b); ul.appendChild(li);
        });
        listEl.appendChild(ul);
      });
    }
    function congressItems(yr) {
      var out = null;
      qsa('.wcp > li').forEach(function (li) { var y = qs('.yr', li); if (y && y.textContent.trim() === yr) { var u = qs('ul', li); if (u) { out = u.cloneNode(true); var dt = qs('.dates', li); if (dt) out._dates = dt.textContent; } } });
      return out;
    }
    function renderDetail() {
      clear(detail);
      if (!sel) {
        detail.style.removeProperty('--k');
        detail.appendChild(el('p', 'k', tr('De Cusco al mundo', 'From Cusco to the world')));
        detail.appendChild(el('p', 'hint', tr('Elija un punto del globo o de la lista para ver qué se presentó en cada congreso y qué une a Cusco con cada ciudad.', 'Choose a point on the globe or in the list to see what was presented at each congress and what links Cusco to each city.')));
        return;
      }
      var p = sel; detail.style.setProperty('--k', COL[p.k]);
      detail.appendChild(el('p', 'k', p.k === 'home' ? tr('Sede', 'Home base') : (p.k === 'cong' ? tr('Congreso Mundial de Psiquiatría', 'World Congress of Psychiatry') + ' · ' + p.yr : tr('Coautores y formación', 'Co-authors and training'))));
      var h = el('h4', '', tr(p.es, p.en) + (p.ces ? ', ' + tr(p.ces, p.cen) : '')); h.setAttribute('tabindex', '-1'); detail.appendChild(h);
      detail.appendChild(el('p', 'inst', p.inst));
      if (p.k === 'cong') {
        var u = congressItems(p.yr);
        if (u) { if (u._dates) detail.appendChild(el('p', 'hint', u._dates)); u.removeAttribute('style'); detail.appendChild(u); }
      } else {
        var ul = el('ul');
        (p.d || []).forEach(function (d) {
          var li = el('li', '', tr(d[0], d[1]));
          if (d[2]) { var w = el('span', 'with'); d[2].forEach(function (n, i) { var s = sceneLink(n); if (!s) return; if (w.childNodes.length) w.appendChild(document.createTextNode(' · ')); var a = el('a', '', s.t); a.href = s.href; w.appendChild(a); }); li.appendChild(w); }
          ul.appendChild(li);
        });
        detail.appendChild(ul);
      }
    }
    function select(p) {
      sel = p || null;
      qsa('button[data-id]', box).forEach(function (b) { b.setAttribute('aria-pressed', String(!!sel && b.getAttribute('data-id') === sel.id)); });
      renderDetail();
      if (sel && !sel.off) { gLon = (sel.lon + P[0].lon * 0.35) / 1.35; gLat = clamp((sel.lat + P[0].lat * 0.35) / 1.35, -40, 55); var d = gLon - lon0; lon0 += Math.round(d / 360) * 360; userT = performance.now() + 60000; }
      else if (!sel) userT = 0;
      if (built) P.forEach(function (q) { if (q.arc) { var on = !sel || sel === q || sel.off; q.arc.material.opacity = on ? (sel === q ? 1 : 0.8) : 0.16; } });
      if (stage) stage.invalidate(90);
    }

    /* ----- escena ----- */
    function build() {
      if (built) return; built = true;
      scene = new T.Scene(); camera = new T.PerspectiveCamera(30, 1, 10, 2000); camera.position.set(0, 0, 470);
      globe = new T.Group(); scene.add(globe);
      globe.add(new T.Mesh(new T.SphereGeometry(R, lite ? 40 : 64, lite ? 28 : 44), new T.ShaderMaterial({
        uniforms: { a: { value: new T.Color(0x04070d) }, b: { value: new T.Color(0x0c1a36) }, rim: { value: new T.Color(0x4a70d9) } },
        vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'uniform vec3 a; uniform vec3 b; uniform vec3 rim; varying vec3 vN; varying vec3 vV; void main(){ vec3 N = normalize(vN); float l = max(dot(N, normalize(vec3(-0.5, 0.6, 0.65))), 0.0); float f = pow(1.0 - max(dot(N, normalize(vV)), 0.0), 3.2); gl_FragColor = vec4(mix(a, b, l * 0.85) + rim * f * 0.55, 1.0); }'
      })));
      /* retícula de meridianos y paralelos */
      var g = [], i, j, a, b;
      for (i = -180; i < 180; i += 30) for (j = -80; j < 80; j += 4) { a = vec(i, j, R * 1.002); b = vec(i, j + 4, R * 1.002); g.push(a.x, a.y, a.z, b.x, b.y, b.z); }
      for (j = -60; j <= 60; j += 20) for (i = -180; i < 180; i += 4) { a = vec(i, j, R * 1.002); b = vec(i + 4, j, R * 1.002); g.push(a.x, a.y, a.z, b.x, b.y, b.z); }
      var gg = new T.BufferGeometry(); gg.setAttribute('position', new T.Float32BufferAttribute(g, 3));
      globe.add(new T.LineSegments(gg, new T.LineBasicMaterial({ color: 0x86b4ff, transparent: true, opacity: 0.09 })));
      /* sede, ciudades y arcos */
      var home = vec(P[0].lon, P[0].lat, 1);
      P.forEach(function (p, n) {
        p.n = vec(p.lon, p.lat, 1); p.w = p.n.clone().multiplyScalar(R * 1.006);
        var col = new T.Color(COL[p.k]);
        var geo = p.k === 'cong' ? new T.PlaneGeometry(3.3, 3.3) : new T.CircleGeometry(p.k === 'home' ? 2.3 : 1.7, 24);
        var m = new T.Mesh(geo, new T.MeshBasicMaterial({ color: col, side: T.DoubleSide }));
        m.position.copy(p.w); m.lookAt(p.n.clone().multiplyScalar(R * 2)); if (p.k === 'cong') m.rotateZ(Math.PI / 4);
        globe.add(m);
        var halo = new T.Mesh(new T.RingGeometry(0.9, 1, 40), new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.6, side: T.DoubleSide, depthWrite: false }));
        halo.position.copy(p.w); halo.lookAt(p.n.clone().multiplyScalar(R * 2)); globe.add(halo); p.halo = halo;
        if (!n) return;
        var ang = home.angleTo(p.n), h = 0.05 + 0.34 * ang / Math.PI, pts = [], K = 72, q = new T.Quaternion(), ax = new T.Vector3().crossVectors(home, p.n).normalize();
        for (i = 0; i <= K; i++) { q.setFromAxisAngle(ax, ang * i / K); var u = home.clone().applyQuaternion(q).multiplyScalar(R * (1.006 + h * Math.sin(Math.PI * i / K))); pts.push(u); }
        p.pts = pts;
        var ag = new T.BufferGeometry().setFromPoints(pts); ag.setDrawRange(0, reduce ? K + 1 : 0);
        p.arc = new T.Line(ag, new T.LineBasicMaterial({ color: col, transparent: true, opacity: 0.8 })); globe.add(p.arc);
        p.dot = new T.Mesh(new T.SphereGeometry(0.95, 10, 8), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 })); globe.add(p.dot);
        p.ph = n * 0.37 % 1;
      });
      if (land) addLand();
      buildLabels();
    }
    function addLand() {
      if (!built || !land || land.done) return; land.done = true;
      var seg = [];
      land.lineas.forEach(function (l) { for (var i = 0; i + 3 < l.length; i += 2) { var a = vec(l[i] / 10, l[i + 1] / 10, R * 1.003), b = vec(l[i + 2] / 10, l[i + 3] / 10, R * 1.003); seg.push(a.x, a.y, a.z, b.x, b.y, b.z); } });
      var lg = new T.BufferGeometry(); lg.setAttribute('position', new T.Float32BufferAttribute(seg, 3));
      globe.add(new T.LineSegments(lg, new T.LineBasicMaterial({ color: 0x86b4ff, transparent: true, opacity: 0.78 })));
      var d = land.puntos, pp = [];
      for (var i = 0; i + 1 < d.length; i += (lite ? 4 : 2)) { var v = vec(d[i] / 10, d[i + 1] / 10, R * 1.002); pp.push(v.x, v.y, v.z); }
      var pg = new T.BufferGeometry(); pg.setAttribute('position', new T.Float32BufferAttribute(pp, 3));
      globe.add(new T.Points(pg, new T.PointsMaterial({ color: 0x86b4ff, size: 1.5 * Math.min(window.devicePixelRatio || 1, 2), sizeAttenuation: false, transparent: true, opacity: 0.5 })));
      if (stage) stage.invalidate(4);
    }
    function buildLabels() {
      clear(labelsEl);
      P.forEach(function (p) {
        var b = el('button', 'gb-label' + (p.end ? ' end' : '')); b.type = 'button'; b.style.setProperty('--k', COL[p.k]); b.setAttribute('data-id', p.id);
        b.setAttribute('aria-pressed', String(sel === p));
        b.appendChild(el('span', '', tr(p.es, p.en)));
        if (p.k !== 'col') b.appendChild(el('small', '', p.k === 'cong' ? 'WCP ' + p.yr : 'CENEURO'));
        b.setAttribute('title', p.inst);
        b.addEventListener('click', function () { select(sel === p ? null : p); });
        labelsEl.appendChild(b); p.label = b;
      });
    }
    function fit(w, h) { camera.aspect = w / h; camera.position.z = clamp(440 * Math.max(1, 1.14 / camera.aspect), 440, 680); camera.updateProjectionMatrix(); }
    function frame(dt, now) {
      clock += dt;
      if (spin && !reduce && performance.now() > userT + 2600 && !sel) gLon += dt * 3.2;
      lon0 = damp(lon0, gLon, 4, dt); lat0 = damp(lat0, gLat, 4, dt);
      globe.rotation.set(lat0 * Math.PI / 180, -lon0 * Math.PI / 180, 0);
      globe.updateMatrixWorld(true);
      grow = Math.min(1, grow + dt / 2.6);
      P.forEach(function (p, n) {
        if (p.halo) { var k = (clock * 0.5 + n * 0.23) % 1, big = p.k === 'home' || p === sel; p.halo.scale.setScalar((big ? 3 : 2.2) + k * (big ? 6 : 3)); p.halo.material.opacity = (1 - k) * (big ? 0.75 : 0.4); }
        if (!p.arc) return;
        var K = p.pts.length - 1, g = reduce ? 1 : clamp(grow * 1.6 - n * 0.06, 0, 1);
        p.arc.geometry.setDrawRange(0, Math.round(ease(g) * K) + 1);
        if (g >= 1 && !reduce) {
          var ph = (clock * 0.22 + p.ph) % 1.5, f = Math.min(1, ph) * K, i0 = Math.min(K - 1, Math.floor(f));
          p.dot.position.lerpVectors(p.pts[i0], p.pts[i0 + 1], f - i0);
          p.dot.material.opacity = ph < 1 ? Math.sin(Math.PI * ph) * ((!sel || sel === p || sel.off) ? 0.95 : 0.15) : 0;
        }
      });
      stage.renderer.render(scene, camera);
      P.forEach(function (p) {
        if (!p.label) return;
        v3.copy(p.n).transformDirection(globe.matrixWorld);
        var front = v3.z > 0.3;
        v3.copy(p.w).applyMatrix4(globe.matrixWorld).project(camera);
        var x = (v3.x * 0.5 + 0.5) * stage.W, y = (-v3.y * 0.5 + 0.5) * stage.H;
        p.sx = x; p.sy = y;
        p.label.style.transform = 'translate(' + (x + p.lx).toFixed(1) + 'px,' + (y + p.ly).toFixed(1) + 'px)' + (p.end ? ' translateX(-100%)' : '') + ' translateY(-50%)';
        p.label.classList.toggle('on', front && x > 8 && x < stage.W - 8 && (p.end ? x + p.lx - p.label.offsetWidth > 2 : x + p.lx + p.label.offsetWidth < stage.W - 2));
      });
    }
    function start() {
      if (!stage) {
        stage = Stage(host, { frame: frame, resize: function (w, h) { if (built) fit(w, h); }, fail: function () { box.classList.remove('live'); box.hidden = true; } });
        gestures(stage, {
          drag: function (dx, dy, e) { userT = performance.now(); if (e.pointerType === 'touch') dy = 0; var k = 0.26 * 470 / camera.position.z * Math.min(1, 620 / stage.W) + 0.06; gLon -= dx * k; gLat = clamp(gLat + dy * k, -65, 75); lon0 = gLon; lat0 = gLat; },
          tap: function (e) {
            var r = stage.canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, best = null, bd = 22;
            P.forEach(function (p) { if (!p.label.classList.contains('on')) return; var d = Math.hypot(p.sx - x, p.sy - y); if (d < bd) { bd = d; best = p; } });
            if (best) select(best); else if (sel) select(null);
          }
        });
      }
      if (!stage.wake()) return;
      build(); fit(stage.W || host.clientWidth || 600, stage.H || host.clientHeight || 520);
      host.classList.add('x-ready'); box.classList.add('live');
      if (!loaded && window.fetch) {
        loaded = true;
        window.fetch('data/globo-110m.json').then(function (r) { if (!r.ok) throw new Error('http'); return r.json(); }).then(function (d) { land = d; addLand(); }).catch(function () {});
      }
    }
    spinBtn.addEventListener('click', function () { spin = !spin; spinBtn.setAttribute('aria-pressed', String(spin)); if (stage) stage.invalidate(4); });
    if (reduce) { spinBtn.hidden = true; }
    homeBtn.addEventListener('click', function () { select(null); gLon = -52 + Math.round((lon0 + 52) / 360) * 360; gLat = 16; if (stage) stage.invalidate(90); });
    host.addEventListener('keydown', function (e) {
      if (e.target !== host || !built) return;
      var k = e.key, used = true;
      if (k === 'ArrowLeft') gLon -= 12; else if (k === 'ArrowRight') gLon += 12; else if (k === 'ArrowUp') gLat = clamp(gLat + 8, -65, 75); else if (k === 'ArrowDown') gLat = clamp(gLat - 8, -65, 75); else used = false;
      if (used) { userT = performance.now(); e.preventDefault(); stage.invalidate(60); }
    });
    buildList(); renderDetail();
    onLang(function () { buildList(); renderDetail(); if (built) buildLabels(); if (stage) stage.invalidate(4); });
    document.addEventListener('viewshow', function (e) {
      if (e.detail === 'escenario') { if (!T) { box.hidden = true; return; } window.setTimeout(function () { if (viewOf(box) === 'escenario' && box.offsetParent !== null) start(); }, 60); }
      else if (stage) { stage.sleep(true); host.classList.remove('x-ready'); }
    });
    if (viewOf(box) === 'escenario' && !qs('.view[data-view="escenario"]').hidden) { if (T) start(); else box.hidden = true; }
    FX.globe = { state: function () { return { sel: sel ? sel.id : null, built: built, lon: lon0, land: !!(land && land.done) }; }, select: function (id) { select(byId(id)); },
      pos: function (id) { var p = byId(id); return p && p.sx != null ? [p.sx, p.sy] : null; } };
  })();
})();
