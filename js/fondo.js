/* Fondo vivo del sitio: un campo profundo de tejido neuronal estilizado, dibujado en un único
   canvas WebGL fijo detrás de todas las vistas.

   - Niebla lenta en marino sobre negro tinta (una pasada a pantalla completa).
   - Neuronas generadas por procedimiento: soma, dendritas ramificadas y un axón que llega a otra neurona.
     Cada tramo es un cuadrilátero orientado a cámara, con niebla de profundidad y desenfoque cercano.
   - Potenciales de acción: un pulso hielo (alguno cobre) recorre el axón y, al llegar, dispara la neurona
     de destino. El puntero estimula la neurona más cercana.
   - Cada vista tiene su «toma» (posición de cámara, densidad, exposición); al navegar la cámara viaja
     de una a otra por el mismo espacio. El scroll la desplaza en vertical.
   - Tema claro: el mismo canvas dibuja papel frío con trazos marinos donde la página es clara y la versión
     oscura dentro de las franjas de las secciones «escena».

   Sin dependencias (WebGL 1 directo). Se pausa con la pestaña oculta y queda en fotograma fijo mientras
   otra escena 3D pesada está en pantalla. Con movimiento reducido dibuja un fotograma estático.
   Sin WebGL, el CSS pone un degradado sobrio (clase html.fondo-css). */
(function () {
  'use strict';
  var root = document.documentElement;
  var mqReduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var reduce = !!(mqReduce && mqReduce.matches);
  var lite = window.innerWidth <= 760 || (navigator.hardwareConcurrency || 8) < 4;
  var API = window.__fondo = { ok: false, lite: lite };

  /* ---------- capas del DOM ---------- */
  var canvas = document.createElement('canvas');
  canvas.id = 'fondo'; canvas.setAttribute('aria-hidden', 'true');
  var piedra = document.createElement('div');
  piedra.id = 'fondo-piedra'; piedra.setAttribute('aria-hidden', 'true');
  piedra.appendChild(document.createElement('i')); piedra.appendChild(document.createElement('b'));
  document.body.insertBefore(piedra, document.body.firstChild);
  document.body.insertBefore(canvas, piedra);
  root.classList.add('fondo');

  function cssOnly() { root.classList.add('fondo-css'); root.classList.remove('fondo-gl'); API.ok = false; }

  /* ---------- utilidades ---------- */
  function rng(seed) { var a = seed >>> 0; return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function damp(c, g, k, dt) { return c + (g - c) * (1 - Math.exp(-k * dt)); }
  function isDark() { var v = root.getAttribute('data-theme'); if (v) return v === 'dark'; return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches); }
  function norm3(v) { var l = Math.hypot(v[0], v[1], v[2]) || 1; v[0] /= l; v[1] /= l; v[2] /= l; return v; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }

  /* ---------- el tejido: geometría generada una sola vez ---------- */
  var NMAX = 64, N = lite ? 26 : 58, HY = 190, SPEED = 36;
  var XR = 104, Z0 = -178, Z1 = -14;
  function buildTissue() {
    var R = rng(20261123), neurons = [], i, j, tries = 0;
    while (neurons.length < N && tries < 4000) {
      tries++;
      var c = [(R() * 2 - 1) * XR, (R() - 0.5) * HY, Z0 + R() * (Z1 - Z0)], ok = true;
      for (j = 0; j < neurons.length; j++) {
        var o = neurons[j].c, dy = Math.abs(c[1] - o[1]); dy = Math.min(dy, HY - dy);
        if (Math.hypot(c[0] - o[0], dy, c[2] - o[2]) < 27) { ok = false; break; }
      }
      if (ok) neurons.push({ c: c, target: -1, axLen: 0 });
    }
    N = neurons.length;
    var seg = [], pts = [];
    function rv() { return norm3([R() * 2 - 1, R() * 2 - 1, R() * 2 - 1]); }
    function addSeg(a, b, la, lb, wa, wb, n, kind) { seg.push(a[0], a[1], a[2], b[0], b[1], b[2], la, lb, wa, wb, n, kind); }
    function grow(n, p, dir, len, order, path, w0) {
      var step = 2.1, steps = Math.max(2, Math.round(len / step)), s, q, w = w0;
      for (s = 0; s < steps; s++) {
        var r = rv(), bend = 0.3 + order * 0.08;
        dir = norm3([dir[0] + r[0] * bend, dir[1] + r[1] * bend, dir[2] + r[2] * bend]);
        q = [p[0] + dir[0] * step, p[1] + dir[1] * step, p[2] + dir[2] * step];
        var w1 = w0 * (1 - 0.72 * (s + 1) / steps);
        addSeg(p, q, path, path + step, w, w1, n, 0);
        p = q; path += step; w = w1;
        if (order < 2 && s > 0 && s < steps - 1 && R() < (order ? 0.14 : 0.2)) {
          var t = rv(), side = norm3(cross(dir, t)), ang = 0.55 + R() * 0.5;
          var d2 = norm3([dir[0] * Math.cos(ang) + side[0] * Math.sin(ang), dir[1] * Math.cos(ang) + side[1] * Math.sin(ang), dir[2] * Math.cos(ang) + side[2] * Math.sin(ang)]);
          grow(n, p, d2, len * (0.42 + R() * 0.3) * (1 - 0.4 * s / steps), order + 1, path, w * 0.8);
        }
      }
    }
    neurons.forEach(function (nu, n) {
      var k, nd = 4 + Math.floor(R() * 3);
      for (k = 0; k < nd; k++) grow(n, nu.c.slice(), rv(), 15 + R() * 17, 0, 0, 0.6 + R() * 0.22);
      /* axón: curva suave hasta las inmediaciones de otra neurona */
      var cand = [];
      neurons.forEach(function (o, m) { if (m === n) return; var d = Math.hypot(o.c[0] - nu.c[0], o.c[1] - nu.c[1], o.c[2] - nu.c[2]); if (d > 38 && d < 135) cand.push(m); });
      if (!cand.length) return;
      var tg = cand[Math.floor(R() * cand.length)], T = neurons[tg].c, a = nu.c;
      var d = [T[0] - a[0], T[1] - a[1], T[2] - a[2]], L = Math.hypot(d[0], d[1], d[2]);
      var u = norm3(cross(d, rv())), v = norm3(cross(d, u)), b1 = (0.16 + R() * 0.22) * L * (R() < 0.5 ? -1 : 1), b2 = (0.14 + R() * 0.2) * L * (R() < 0.5 ? -1 : 1);
      var c1 = [a[0] + d[0] * 0.33 + u[0] * b1, a[1] + d[1] * 0.33 + u[1] * b1, a[2] + d[2] * 0.33 + u[2] * b1];
      var c2 = [a[0] + d[0] * 0.7 + v[0] * b2, a[1] + d[1] * 0.7 + v[1] * b2, a[2] + d[2] * 0.7 + v[2] * b2];
      var end = [T[0] - d[0] / L * 3.2, T[1] - d[1] / L * 3.2, T[2] - d[2] / L * 3.2];
      var steps = Math.max(8, Math.round(L / 2.6)), p = a.slice(), path = 0, s, q;
      for (s = 1; s <= steps; s++) {
        var t = s / steps, mt = 1 - t, k0 = mt * mt * mt, k1 = 3 * mt * mt * t, k2 = 3 * mt * t * t, k3 = t * t * t;
        q = [k0 * a[0] + k1 * c1[0] + k2 * c2[0] + k3 * end[0], k0 * a[1] + k1 * c1[1] + k2 * c2[1] + k3 * end[1], k0 * a[2] + k1 * c1[2] + k2 * c2[2] + k3 * end[2]];
        var sl = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
        addSeg(p, q, path, path + sl, 0.27, 0.27, n, 1);
        p = q; path += sl;
      }
      /* botones terminales */
      for (k = 0; k < 3; k++) {
        var r3 = rv(), tp = [p[0] + r3[0] * 3.4, p[1] + r3[1] * 3.4, p[2] + r3[2] * 3.4];
        addSeg(p, tp, path, path + 3.4, 0.17, 0.08, n, 1);
        pts.push(tp[0], tp[1], tp[2], n, 2, nu.c[1], 0.42, path + 3.4);
      }
      nu.target = tg; nu.axLen = path;
    });
    /* somas y polvo en suspensión */
    neurons.forEach(function (nu, n) { pts.push(nu.c[0], nu.c[1], nu.c[2], n, 0, nu.c[1], 2.6 + R() * 1.3, 0); });
    var dust = lite ? 130 : 340;
    for (i = 0; i < dust; i++) { var y = (R() - 0.5) * HY; pts.push((R() * 2 - 1) * (XR + 30), y, Z0 - 10 + R() * (Z1 - Z0 + 60), Math.floor(R() * N), 1, y, 0.16 + R() * 0.3, R() * 6.28); }

    /* cuatro vértices por tramo: A, B, (extremo, lado, longitud de camino, anchura), (neurona, tipo, y del soma) */
    var ns = seg.length / 12, V = new Float32Array(ns * 4 * 13), I = new Uint16Array(ns * 6), o = 0;
    if (ns * 4 > 65535) ns = Math.floor(65535 / 4);
    for (i = 0; i < ns; i++) {
      var b = i * 12, cy = neurons[seg[b + 10]].c[1];
      for (var c4 = 0; c4 < 4; c4++) {
        var e = c4 >> 1, sd = (c4 & 1) ? 1 : -1;
        V[o++] = seg[b]; V[o++] = seg[b + 1]; V[o++] = seg[b + 2];
        V[o++] = seg[b + 3]; V[o++] = seg[b + 4]; V[o++] = seg[b + 5];
        V[o++] = e; V[o++] = sd; V[o++] = e ? seg[b + 7] : seg[b + 6]; V[o++] = e ? seg[b + 9] : seg[b + 8];
        V[o++] = seg[b + 10]; V[o++] = seg[b + 11]; V[o++] = cy;
      }
      I[i * 6] = i * 4; I[i * 6 + 1] = i * 4 + 1; I[i * 6 + 2] = i * 4 + 2; I[i * 6 + 3] = i * 4 + 2; I[i * 6 + 4] = i * 4 + 1; I[i * 6 + 5] = i * 4 + 3;
    }
    return { neurons: neurons, V: V, I: I, nIdx: ns * 6, P: new Float32Array(pts), nPts: pts.length / 8 };
  }

  /* ---------- sombreadores ---------- */
  var HI = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n';
  /* franja clara/oscura por fila: en tema claro, las secciones «escena» siguen siendo oscuras */
  var BANDS = 'uniform float uLight; uniform vec2 uBand[6];\n' +
    'float lightAt(float y){ if (uLight < 0.5) return 0.0; float d = 0.0; for (int i = 0; i < 6; i++) { d = max(d, smoothstep(uBand[i].x - 1.5, uBand[i].x + 1.5, y) * (1.0 - smoothstep(uBand[i].y - 1.5, uBand[i].y + 1.5, y))); } return 1.0 - d; }\n';
  var FOG_VS = 'attribute vec2 aP; void main(){ gl_Position = vec4(aP, 0.0, 1.0); }';
  var FOG_FS = HI + BANDS +
    'uniform vec2 uRes; uniform float uT; uniform vec3 uOff; uniform vec3 uInk; uniform vec3 uTint; uniform vec3 uPaper; uniform float uExp; uniform vec2 uPtr; uniform float uPtrK;\n' +
    'float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }\n' +
    'float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }\n' +
    'float fbm(vec2 p){ float s = 0.5 * noise(p); p = p * 2.03 + vec2(17.1, 9.2); s += 0.25 * noise(p); p = p * 2.01 + vec2(3.7, 31.4); s += 0.125 * noise(p); return s / 0.875; }\n' +
    'void main(){\n' +
    '  vec2 q = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;\n' +
    '  vec2 w = q * 1.25 + uOff.xy * 0.011 + vec2(uT * 0.007, uOff.z * 0.004);\n' +
    '  float warp = fbm(w * 1.7 - uT * 0.012);\n' +
    '  float f1 = fbm(w + warp * 0.85);\n' +
    '  float f2 = fbm(q * 2.7 + uOff.xy * 0.027 - vec2(0.0, uT * 0.009) + 7.3);\n' +
    '  float neb = smoothstep(0.3, 0.82, f1) * 0.9 + smoothstep(0.42, 0.9, f2) * 0.4;\n' +
    '  float vig = 1.0 - smoothstep(0.3, 1.2, length(q * vec2(0.78, 1.0)));\n' +
    '  vec2 dp = q - uPtr;\n' +
    '  float pl = exp(-dot(dp, dp) * 6.5) * uPtrK;\n' +
    '  vec3 dk = uInk + uTint * (neb * (0.3 + 0.7 * vig) * uExp + pl * 0.42);\n' +
    '  vec3 lt = uPaper - vec3(0.085, 0.062, 0.03) * (neb * 0.75 + pl * 0.35) * (0.5 + 0.5 * uExp);\n' +
    '  vec3 col = mix(dk, lt, lightAt(gl_FragCoord.y));\n' +
    '  col += (hash(gl_FragCoord.xy + fract(uT) * 91.7) - 0.5) * (1.6 / 255.0);\n' +
    '  gl_FragColor = vec4(col, 1.0);\n' +
    '}';
  var LINE_VS = 'attribute vec3 aA; attribute vec3 aB; attribute vec4 aC; attribute vec3 aN;\n' +
    'uniform mat4 uVP; uniform vec3 uCam; uniform vec2 uRes; uniform float uPx; uniform float uHY; uniform float uDens; uniform float uExp; uniform float uFog;\n' +
    'uniform float uAge[' + NMAX + ']; uniform vec2 uPtr; uniform float uPtrK;\n' +
    'varying float vS; varying vec3 vI;\n' +
    'void main(){\n' +
    '  float wrap = floor((uCam.y - aN.z) / uHY + 0.5) * uHY;\n' +
    '  vec4 a = uVP * vec4(aA.x, aA.y + wrap, aA.z, 1.0), b = uVP * vec4(aB.x, aB.y + wrap, aB.z, 1.0);\n' +
    '  vS = aC.y; vI = vec3(0.0);\n' +
    '  if (a.w < 1.0 || b.w < 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }\n' +
    '  vec4 p = mix(a, b, aC.x);\n' +
    '  vec2 d = (b.xy / b.w - a.xy / a.w) * uRes; float l = length(d); d = l > 0.0001 ? d / l : vec2(1.0, 0.0);\n' +
    '  float age = uAge[int(aN.x + 0.5)], pul = 0.0;\n' +
    '  if (age > 0.0) {\n' +
    '    if (aN.y > 0.5) { float x = age * ' + SPEED.toFixed(1) + ' - aC.z; pul = x > 0.0 ? exp(-x / 17.0) : exp(-x * x / 6.0); }\n' +
    '    else { pul = exp(-aC.z / 9.0) * exp(-age * 1.3) * smoothstep(0.0, 0.1, age); }\n' +
    '  }\n' +
    '  float dist = p.w, w = aC.w * uPx / dist * (1.0 + pul * 1.4);\n' +
    '  float nearK = smoothstep(30.0, 8.0, dist);\n' +           /* desenfoque de lo cercano: más ancho y más tenue */
    '  float thin = clamp(w / 1.3, 0.0, 1.0);\n' +
    '  w = max(w, 1.3) * (1.0 + nearK * 3.6);\n' +
    '  p.xy += vec2(-d.y, d.x) * aC.y * (w / uRes) * p.w;\n' +
    '  gl_Position = p;\n' +
    '  float fy = 1.0 - smoothstep(uHY * 0.5 - 30.0, uHY * 0.5 - 8.0, abs(aN.z + wrap - uCam.y));\n' +
    '  float dn = clamp((uDens - fract(aN.x * 0.61803 + 0.137)) * 6.0 + 0.5, 0.0, 1.0);\n' +
    '  float vis = exp(-max(dist - 18.0, 0.0) * uFog) * fy * dn * thin * smoothstep(1.5, 8.0, dist) * mix(1.0, 0.2, nearK);\n' +

    '  vec2 dp = (p.xy / p.w - uPtr) * vec2(uRes.x / uRes.y, 1.0);\n' +
    '  float ptr = exp(-dot(dp, dp) * 8.0) * uPtrK;\n' +
    '  float base = (aN.y > 0.5 ? 0.62 : 0.8) * (1.0 + ptr * 1.5);\n' +
    '  vI = vec3(base * vis * uExp, pul * vis * (0.6 + 0.4 * uExp) * 1.7, step(0.84, fract(aN.x * 0.7548 + 0.31)));\n' +
    '}';
  var LINE_FS = HI + BANDS +
    'varying float vS; varying vec3 vI; uniform vec3 uBase; uniform vec3 uIce; uniform vec3 uCop; uniform vec3 uLInk; uniform vec3 uLAcc; uniform vec3 uLSpk;\n' +
    'void main(){\n' +
    '  float e = 1.0 - vS * vS; e *= e;\n' +
    '  vec3 dk = (uBase * vI.x + mix(uIce, uCop, vI.z) * vI.y * 1.5) * e;\n' +
    '  float la = clamp((vI.x * 0.62 + vI.y * 0.9) * e, 0.0, 1.0);\n' +
    '  vec3 lc = mix(uLInk, mix(uLAcc, uLSpk, vI.z), clamp(vI.y * 1.6, 0.0, 1.0));\n' +
    '  gl_FragColor = mix(vec4(dk, 0.0), vec4(lc * la, la), lightAt(gl_FragCoord.y));\n' +
    '}';
  var PT_VS = 'attribute vec3 aP; attribute vec3 aN; attribute vec2 aS;\n' +
    'uniform mat4 uVP; uniform vec3 uCam; uniform float uPx; uniform float uHY; uniform float uDens; uniform float uExp; uniform float uFog; uniform float uT; uniform float uAge[' + NMAX + '];\n' +
    'varying vec3 vI;\n' +
    'void main(){\n' +
    '  float wrap = floor((uCam.y - aN.z) / uHY + 0.5) * uHY;\n' +
    '  vec3 P = vec3(aP.x, aP.y + wrap, aP.z);\n' +
    '  if (aN.y > 0.5 && aN.y < 1.5) P += vec3(sin(uT * 0.11 + aS.y), cos(uT * 0.09 + aS.y * 1.7), sin(uT * 0.07 + aS.y * 2.3)) * 2.4;\n' +
    '  vec4 p = uVP * vec4(P, 1.0);\n' +
    '  vI = vec3(0.0);\n' +
    '  if (p.w < 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; return; }\n' +
    '  float dist = p.w, nearK = smoothstep(30.0, 8.0, dist);\n' +
    '  float sz = aS.x * uPx / dist * (1.0 + nearK * 2.2);\n' +
    '  gl_PointSize = clamp(sz, 1.5, 62.0); gl_Position = p;\n' +
    '  float fy = 1.0 - smoothstep(uHY * 0.5 - 30.0, uHY * 0.5 - 8.0, abs(aN.z + wrap - uCam.y));\n' +
    '  float dn = aN.y > 0.5 && aN.y < 1.5 ? 1.0 : clamp((uDens - fract(aN.x * 0.61803 + 0.137)) * 6.0 + 0.5, 0.0, 1.0);\n' +
    '  float vis = exp(-max(dist - 18.0, 0.0) * uFog) * fy * dn * smoothstep(1.5, 8.0, dist) * mix(1.0, 0.3, nearK) * clamp(sz / 1.5, 0.0, 1.0);\n' +
    '  float age = uAge[int(aN.x + 0.5)], pul = 0.0;\n' +
    '  if (aN.y < 0.5) { pul = age > 0.0 ? exp(-age * 1.7) * smoothstep(0.0, 0.06, age) : 0.0; vI = vec3(1.0 * vis * uExp, pul * vis * 1.8, step(0.84, fract(aN.x * 0.7548 + 0.31))); }\n' +
    '  else if (aN.y < 1.5) { vI = vec3(0.34 * vis * uExp * (0.6 + 0.4 * sin(uT * 0.5 + aS.y * 3.0)), 0.0, 0.0); }\n' +
    '  else { float x = age * ' + SPEED.toFixed(1) + ' - aS.y; pul = age > 0.0 && x > 0.0 ? exp(-x / 16.0) : 0.0; vI = vec3(0.3 * vis * uExp, pul * vis, step(0.84, fract(aN.x * 0.7548 + 0.31))); }\n' +
    '}';
  var PT_FS = HI + BANDS +
    'varying vec3 vI; uniform vec3 uBase; uniform vec3 uIce; uniform vec3 uCop; uniform vec3 uLInk; uniform vec3 uLAcc; uniform vec3 uLSpk;\n' +
    'void main(){\n' +
    '  vec2 c = gl_PointCoord - 0.5; float r = clamp(1.0 - length(c) * 2.0, 0.0, 1.0); float e = r * r * (0.35 + 0.65 * r);\n' +
    '  vec3 dk = (uBase * 1.25 * vI.x + mix(uIce, uCop, vI.z) * vI.y * 1.6) * e;\n' +
    '  float la = clamp((vI.x * 0.55 + vI.y) * e, 0.0, 1.0);\n' +
    '  vec3 lc = mix(uLInk, mix(uLAcc, uLSpk, vI.z), clamp(vI.y * 1.6, 0.0, 1.0));\n' +
    '  gl_FragColor = mix(vec4(dk, 0.0), vec4(lc * la, la), lightAt(gl_FragCoord.y));\n' +
    '}';

  /* ---------- tomas por vista: posición, punto de mira, apertura, alabeo, exposición, densidad, disparos/s ---------- */
  var SHOTS = {
    inicio:        { p: [4, 0, 34],     l: [10, 0, -80],   fov: 50, roll: 0,     exp: 1.0,  dens: 1.0,  rate: 1.5, tint: [0.060, 0.128, 0.275] },
    publicaciones: { p: [-64, 6, 22],   l: [22, -2, -112], fov: 44, roll: -0.05, exp: 0.82, dens: 0.92, rate: 0.6,  tint: [0.052, 0.118, 0.262] },
    escenario:     { p: [0, 8, 132],    l: [0, 0, -90],    fov: 40, roll: 0.03,  exp: 1.0,  dens: 1.0,  rate: 1.6, fog: 0.0056, tint: [0.048, 0.122, 0.286] },
    mapa:          { p: [74, 22, 44],   l: [-24, -4, -100], fov: 46, roll: 0.12, exp: 0.8,  dens: 1.0,  rate: 0.8,  tint: [0.050, 0.110, 0.250] },
    atlas:         { p: [0, 0, 96],     l: [0, 0, -90],    fov: 44, roll: 0,     exp: 0.5,  dens: 0.6,  rate: 0.3,  tint: [0.046, 0.100, 0.230] },
    lineas:        { p: [86, 2, -34],   l: [-60, 4, -112], fov: 46, roll: 0.06,  exp: 0.62, dens: 0.85, rate: 0.45, tint: [0.050, 0.112, 0.250] },
    proyectos:     { p: [-88, -6, -66], l: [60, 2, -92],   fov: 46, roll: -0.08, exp: 0.62, dens: 0.85, rate: 0.45, tint: [0.044, 0.108, 0.262] },
    trayectoria:   { p: [12, -8, 46],   l: [12, 6, -120],  fov: 44, roll: 0.24,  exp: 0.62, dens: 0.9,  rate: 0.45, tint: [0.052, 0.110, 0.244] },
    contacto:      { p: [26, 4, -44],   l: [-12, 0, -122], fov: 52, roll: -0.04, exp: 0.7,  dens: 0.75, rate: 0.4,  tint: [0.056, 0.120, 0.262] }
  };
  function shotOf(name) { return SHOTS[name] || SHOTS.inicio; }
  function currentView() { var v = document.querySelector('.view:not([hidden])'); return v ? v.getAttribute('data-view') : 'inicio'; }

  /* ---------- estado ---------- */
  var gl = null, tissue = null, progs = null, bufs = null;
  var W = 0, H = 0, budget = lite ? 0.5e6 : 0.85e6;
  var goal = shotOf(currentView()), cam = null;
  var t = 0, last = 0, raf = 0, running = false, held = false, heavy = 0, dirty = true, skip = false;
  var ages = new Float32Array(NMAX), fireT = new Float32Array(NMAX), queue = [], spont = 0;
  var ptr = { x: 0, y: 0, tx: 0, ty: 0, k: 0, tk: 0, lastFire: 0, seen: false };
  var scrollY = window.scrollY || 0, active = 0, slow = 0, slowN = 0;
  var bands = new Float32Array(12), light = 0, scenes = [];
  var VP = new Float32Array(16), camPos = [0, 0, 0];

  function snapCam() { cam = { p: goal.p.slice(), l: goal.l.slice(), fov: goal.fov, roll: goal.roll, exp: goal.exp, dens: goal.dens, fog: goal.fog || 0.0125, tint: goal.tint.slice() }; }
  snapCam();
  for (var q0 = 0; q0 < NMAX; q0++) fireT[q0] = -99;

  function compile(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader'); return s; }
  function program(vs, fs, attrs) {
    var p = gl.createProgram(); gl.attachShader(p, compile(gl.VERTEX_SHADER, vs)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
    attrs.forEach(function (a, i) { gl.bindAttribLocation(p, i, a); });
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link');
    var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < n; i++) { var info = gl.getActiveUniform(p, i), name = info.name.replace(/\[0\]$/, ''); u[name] = gl.getUniformLocation(p, name); }
    return { p: p, u: u };
  }
  function init() {
    gl = null;
    try { gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' }) || canvas.getContext('experimental-webgl', { alpha: false, antialias: false, depth: false }); } catch (e) { gl = null; }
    if (!gl) return false;
    try {
      if (!tissue) tissue = buildTissue();
      progs = {
        fog: program(FOG_VS, FOG_FS, ['aP']),
        line: program(LINE_VS, LINE_FS, ['aA', 'aB', 'aC', 'aN']),
        pt: program(PT_VS, PT_FS, ['aP', 'aN', 'aS'])
      };
      bufs = { tri: gl.createBuffer(), v: gl.createBuffer(), i: gl.createBuffer(), p: gl.createBuffer() };
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs.tri); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs.v); gl.bufferData(gl.ARRAY_BUFFER, tissue.V, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs.i); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, tissue.I, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs.p); gl.bufferData(gl.ARRAY_BUFFER, tissue.P, gl.STATIC_DRAW);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    } catch (e) { gl = null; return false; }
    W = 0; H = 0;
    return true;
  }

  function resize() {
    var cw = window.innerWidth, ch = window.innerHeight; if (!cw || !ch) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 1.25), w = cw * dpr, h = ch * dpr, k = Math.min(1, Math.sqrt(budget / (w * h)));
    w = Math.max(160, Math.round(w * k)); h = Math.max(160, Math.round(h * k));
    if (w === W && h === H) return;
    W = w; H = h; canvas.width = w; canvas.height = h;
    if (gl) gl.viewport(0, 0, w, h);
    dirty = true;
  }

  /* franjas oscuras en tema claro (coordenadas del framebuffer, origen abajo) */
  function collectScenes() {
    scenes = Array.prototype.slice.call(document.querySelectorAll('.view:not([hidden]) .scene, footer.scene')).filter(function (e) { return !e.parentNode.closest || !e.parentNode.closest('.scene'); });
  }
  function updateBands() {
    var n = 0, ch = window.innerHeight, k = H / ch, i, prev = null, OVER = 56;
    for (i = 0; i < 12; i++) bands[i] = -9;
    if (!light) return;
    for (i = 0; i < scenes.length && n < 6; i++) {
      var r = scenes[i].getBoundingClientRect(); if (r.height < 2 || r.bottom < -OVER || r.top > ch + OVER) continue;
      var y0 = H - (r.bottom + OVER) * k, y1 = H - (r.top - OVER) * k;
      if (prev !== null && y1 >= bands[prev * 2] - 2 && y0 <= bands[prev * 2 + 1] + 2) { bands[prev * 2] = Math.min(bands[prev * 2], y0); bands[prev * 2 + 1] = Math.max(bands[prev * 2 + 1], y1); continue; }
      bands[n * 2] = y0; bands[n * 2 + 1] = y1; prev = n; n++;
    }
  }

  /* ---------- potenciales de acción ---------- */
  function fire(i, gen) {
    if (i < 0 || i >= N || t - fireT[i] < 3.2) return false;
    fireT[i] = t;
    var nu = tissue.neurons[i];
    if (nu.target >= 0 && gen < 4) queue.push({ at: t + nu.axLen / SPEED + 0.1, j: nu.target, gen: gen + 1 });
    return true;
  }
  function project(c) {
    var wrap = Math.floor((camPos[1] - c[1]) / HY + 0.5) * HY, x = c[0], y = c[1] + wrap, z = c[2];
    var w = VP[3] * x + VP[7] * y + VP[11] * z + VP[15]; if (w < 1) return null;
    return [(VP[0] * x + VP[4] * y + VP[8] * z + VP[12]) / w, (VP[1] * x + VP[5] * y + VP[9] * z + VP[13]) / w, w];
  }
  function spontaneous() {
    /* prefiere neuronas dentro del encuadre */
    for (var k = 0; k < 8; k++) {
      var i = Math.floor(Math.random() * N), s = project(tissue.neurons[i].c);
      if (s && Math.abs(s[0]) < 1.05 && Math.abs(s[1]) < 1.05 && s[2] < 190 && fire(i, 0)) return;
    }
  }
  function stimulate() {
    if (!tissue || t - ptr.lastFire < 0.32) return;
    var best = -1, bd = 0.16, a = W / H;
    for (var i = 0; i < N; i++) {
      var s = project(tissue.neurons[i].c); if (!s || s[2] > 170) continue;
      var d = Math.hypot((s[0] - ptr.tx) * a, s[1] - ptr.ty);
      if (d < bd) { bd = d; best = i; }
    }
    if (best >= 0 && fire(best, 1)) ptr.lastFire = t;
  }
  function stepSignals(dt) {
    var r = (heavy ? 0.4 : 1) * goal.rate;
    spont += dt * r;
    while (spont >= 1) { spont -= 1; spontaneous(); }
    for (var i = queue.length - 1; i >= 0; i--) if (queue[i].at <= t) { var e = queue[i]; queue.splice(i, 1); if (Math.random() < 0.8) fire(e.j, e.gen); }
    for (i = 0; i < NMAX; i++) ages[i] = i < N ? Math.min(60, t - fireT[i]) : -1;
  }

  /* ---------- cámara ---------- */
  function viewProj() {
    var sy = -scrollY * 0.02, sway = reduce ? 0 : 1;
    var e = [cam.p[0] + ptr.x * 2.6 + Math.sin(t * 0.05) * 3.2 * sway, cam.p[1] + sy + ptr.y * 1.8 + Math.sin(t * 0.037 + 1) * 1.6 * sway, cam.p[2] + Math.cos(t * 0.043) * 2.4 * sway];
    var c = [cam.l[0], cam.l[1] + sy, cam.l[2]];
    var f = norm3([c[0] - e[0], c[1] - e[1], c[2] - e[2]]), up0 = [Math.sin(cam.roll), Math.cos(cam.roll), 0];
    var s = norm3(cross(f, up0)), u = cross(s, f);
    var fy = 1 / Math.tan(cam.fov * Math.PI / 360), asp = W / H, near = 1, far = 420, nf = 1 / (near - far);
    /* en pantallas verticales se abre el campo para no perder anchura */
    if (asp < 1) fy *= Math.max(0.62, asp * 1.15);
    var V = [s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -(s[0] * e[0] + s[1] * e[1] + s[2] * e[2]), -(u[0] * e[0] + u[1] * e[1] + u[2] * e[2]), f[0] * e[0] + f[1] * e[1] + f[2] * e[2], 1];
    var P = [fy / asp, 0, 0, 0, 0, fy, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
    for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) VP[i * 4 + j] = P[j] * V[i * 4] + P[4 + j] * V[i * 4 + 1] + P[8 + j] * V[i * 4 + 2] + P[12 + j] * V[i * 4 + 3];
    camPos = e;
    return fy * H * 0.5;
  }
  function moving() {
    var d = 0, i;
    for (i = 0; i < 3; i++) d += Math.abs(cam.p[i] - goal.p[i]) + Math.abs(cam.l[i] - goal.l[i]);
    return d > 0.4 || Math.abs(cam.exp - goal.exp) > 0.01 || Math.abs(cam.dens - goal.dens) > 0.01;
  }
  function stepCam(dt) {
    var k = 2.1, i;
    for (i = 0; i < 3; i++) { cam.p[i] = damp(cam.p[i], goal.p[i], k, dt); cam.l[i] = damp(cam.l[i], goal.l[i], k * 1.15, dt); cam.tint[i] = damp(cam.tint[i], goal.tint[i], k, dt); }
    cam.fog = damp(cam.fog, goal.fog || 0.0125, k, dt); cam.fov = damp(cam.fov, goal.fov, k, dt); cam.roll = damp(cam.roll, goal.roll, k, dt);
    cam.exp = damp(cam.exp, goal.exp * (heavy ? 0.6 : 1), 2.6, dt); cam.dens = damp(cam.dens, goal.dens, 1.6, dt);
    ptr.x = damp(ptr.x, ptr.tx, 2.2, dt); ptr.y = damp(ptr.y, ptr.ty, 2.2, dt); ptr.k = damp(ptr.k, ptr.tk, 3, dt);
  }

  /* ---------- dibujo ---------- */
  var COL = { ink: [0.016, 0.024, 0.039], paper: [0.929, 0.941, 0.957], base: [0.27, 0.43, 0.82], ice: [0.66, 0.85, 0.96], cop: [0.90, 0.69, 0.56], lInk: [0.11, 0.2, 0.42], lAcc: [0.106, 0.247, 0.584], lSpk: [0.54, 0.294, 0.153] };
  function common(pr, px) {
    var u = pr.u;
    gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform3f(u.uCam, camPos[0], camPos[1], camPos[2]);
    gl.uniform1f(u.uPx, px); gl.uniform1f(u.uHY, HY); gl.uniform1f(u.uDens, cam.dens); gl.uniform1f(u.uExp, cam.exp); gl.uniform1f(u.uFog, cam.fog);
    gl.uniform1fv(u.uAge, ages);
    gl.uniform3fv(u.uBase, COL.base); gl.uniform3fv(u.uIce, COL.ice); gl.uniform3fv(u.uCop, COL.cop);
    gl.uniform3fv(u.uLInk, COL.lInk); gl.uniform3fv(u.uLAcc, COL.lAcc); gl.uniform3fv(u.uLSpk, COL.lSpk);
    gl.uniform1f(u.uLight, light); gl.uniform2fv(u.uBand, bands);
  }
  function draw() {
    if (!gl || !W) return;
    var px = viewProj(), u, asp = W / H, i;
    updateBands();
    /* niebla */
    gl.disable(gl.BLEND);
    gl.useProgram(progs.fog.p); u = progs.fog.u;
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.tri);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    for (i = 1; i < 4; i++) gl.disableVertexAttribArray(i);
    gl.uniform2f(u.uRes, W, H); gl.uniform1f(u.uT, t % 3600);
    gl.uniform3f(u.uOff, camPos[0], camPos[1], camPos[2]);
    gl.uniform3fv(u.uInk, COL.ink); gl.uniform3fv(u.uTint, cam.tint); gl.uniform3fv(u.uPaper, COL.paper);
    gl.uniform1f(u.uExp, cam.exp); gl.uniform2f(u.uPtr, ptr.tx * asp * 0.5, ptr.ty * 0.5); gl.uniform1f(u.uPtrK, ptr.k);
    gl.uniform1f(u.uLight, light); gl.uniform2fv(u.uBand, bands);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    /* filamentos */
    gl.enable(gl.BLEND);
    gl.useProgram(progs.line.p); u = progs.line.u; common(progs.line, px);
    gl.uniform2f(u.uRes, W, H); gl.uniform2f(u.uPtr, ptr.tx, ptr.ty); gl.uniform1f(u.uPtrK, ptr.k);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.v); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs.i);
    var st = 13 * 4;
    for (i = 0; i < 4; i++) gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, st, 0); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, st, 12);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, st, 24); gl.vertexAttribPointer(3, 3, gl.FLOAT, false, st, 40);
    gl.drawElements(gl.TRIANGLES, tissue.nIdx, gl.UNSIGNED_SHORT, 0);
    /* somas, botones y polvo */
    gl.useProgram(progs.pt.p); u = progs.pt.u; common(progs.pt, px);
    gl.uniform1f(u.uT, t % 3600);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.p);
    gl.disableVertexAttribArray(3);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
    gl.drawArrays(gl.POINTS, 0, tissue.nPts);
    dirty = false;
  }

  function frame(now) {
    raf = 0;
    if (!running || document.hidden || held) return;
    var real = last ? (now - last) / 1000 : 0.016; last = now;
    /* medición: si el equipo no llega, baja la resolución interna una vez o dos */
    if (!heavy && real < 0.25) { slow += real; slowN++; if (slowN >= 80) { if (slow / slowN > 0.03 && budget > 0.2e6) { budget *= 0.62; resize(); } slow = 0; slowN = 0; } }
    var busy = active > now || moving();
    /* en reposo basta con 30 fotogramas por segundo */
    if (!busy && !dirty) { skip = !skip; if (skip) { raf = window.requestAnimationFrame(frame); return; } real = Math.min(real * 2, 0.1); }
    var dt = Math.min(0.05, real);
    if (heavy && !busy && !dirty) { /* otra escena 3D manda: fotograma fijo */ return; }
    t += dt; stepCam(dt); stepSignals(dt); draw();
    raf = window.requestAnimationFrame(frame);
  }
  function kick() { if (!raf && running && !held && !document.hidden) { last = 0; raf = window.requestAnimationFrame(frame); } }
  function still() {
    /* fotograma estático (movimiento reducido): la cámara salta a su toma y quedan unos pulsos a medio camino */
    if (!gl) return;
    snapCam(); ptr.x = ptr.tx = 0; ptr.y = ptr.ty = 0; ptr.k = 0;
    t = 40; viewProj();
    for (var i = 0; i < NMAX; i++) { fireT[i] = -99; ages[i] = i < N ? 60 : -1; }
    var R = rng(7), n = 0;
    for (i = 0; i < N && n < 6; i++) { var s = project(tissue.neurons[i].c); if (s && Math.abs(s[0]) < 0.9 && Math.abs(s[1]) < 0.9 && R() < 0.5) { ages[i] = 0.5 + R() * 1.6; n++; } }
    draw();
  }
  function wake() { active = performance.now() + 1600; dirty = true; if (reduce) { if (gl) { viewProj(); draw(); } } else kick(); }

  function setTheme() { var l = isDark() ? 0 : 1; if (l !== light) { light = l; collectScenes(); if (reduce) still(); else wake(); } }
  function setShot(name) { goal = shotOf(name); collectScenes(); if (reduce) still(); else wake(); }

  /* ---------- arranque ---------- */
  light = isDark() ? 0 : 1;
  if (!init()) { cssOnly(); }
  else {
    API.ok = true; root.classList.add('fondo-gl');
    resize(); collectScenes();
    canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); running = false; cssOnly(); });
    canvas.addEventListener('webglcontextrestored', function () { if (init()) { root.classList.remove('fondo-css'); root.classList.add('fondo-gl'); API.ok = true; resize(); running = !reduce; if (reduce) still(); else kick(); } });
    window.addEventListener('resize', function () { resize(); if (reduce) still(); else wake(); });
    window.addEventListener('scroll', function () { scrollY = window.scrollY || 0; if (reduce) { if (light) { updateBands(); draw(); } } else { active = performance.now() + 400; dirty = true; kick(); } }, { passive: true });
    document.addEventListener('viewshow', function (e) { scrollY = window.scrollY || 0; setShot(e.detail); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) kick(); });
    if ('MutationObserver' in window) new MutationObserver(setTheme).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    if (window.matchMedia) { var mq = window.matchMedia('(prefers-color-scheme: dark)'); if (mq.addEventListener) mq.addEventListener('change', setTheme); else if (mq.addListener) mq.addListener(setTheme); }
    if (mqReduce) { var onRm = function () { reduce = mqReduce.matches; running = !reduce; if (reduce) still(); else kick(); }; if (mqReduce.addEventListener) mqReduce.addEventListener('change', onRm); else if (mqReduce.addListener) mqReduce.addListener(onRm); }
    /* las escenas 3D pesadas dejan el fondo en fotograma fijo y atenuado */
    if ('IntersectionObserver' in window) {
      var seen = {}, io = new IntersectionObserver(function (es) {
        es.forEach(function (e) { seen[e.target.id] = e.isIntersecting && e.intersectionRatio > 0.15; });
        heavy = 0; for (var k in seen) if (seen[k]) heavy++;
        root.classList.toggle('fondo-quieto', heavy > 0);
        if (!reduce) wake();
      }, { threshold: [0, 0.15, 0.5] });
      ['ax-stage', 'p3d-stage', 'gb-stage'].forEach(function (id) { var e = document.getElementById(id); if (e) io.observe(e); });
    }
    if (reduce) still(); else { running = true; kick(); }
  }

  /* puntero: paralaje suave, luz y estímulo de la neurona más cercana; también ilumina la cantería */
  var pRaf = 0, pEv = null;
  function onPtr() {
    pRaf = 0; if (!pEv) return;
    var x = pEv.clientX, y = pEv.clientY;
    piedra.style.setProperty('--mx', x + 'px'); piedra.style.setProperty('--my', y + 'px');
    if (!ptr.seen) { ptr.seen = true; piedra.classList.add('on'); }
    if (!API.ok || reduce) return;
    ptr.tx = x / window.innerWidth * 2 - 1; ptr.ty = 1 - y / window.innerHeight * 2; ptr.tk = 1;
    active = performance.now() + 900; stimulate(); kick();
  }
  window.addEventListener('pointermove', function (e) { if (e.pointerType === 'touch') return; pEv = e; if (!pRaf) pRaf = window.requestAnimationFrame(onPtr); }, { passive: true });
  document.addEventListener('pointerleave', function () { ptr.tk = 0; piedra.classList.remove('on'); ptr.seen = false; });

  /* interfaz para pruebas y para el resto del sitio */
  API.shot = setShot;
  API.hold = function () { held = true; if (raf) { window.cancelAnimationFrame(raf); raf = 0; } };
  API.release = function () { held = false; kick(); };
  API.render = function (time, settle) { /* un fotograma en el instante indicado; settle: la cámara ya está en su toma */
    if (!gl) return false;
    if (settle) snapCam();
    scrollY = window.scrollY || 0; resize();
    var steps = Math.max(1, Math.round((time || 0) / 0.05));
    for (var i = 0; i < steps; i++) { t += 0.05; stepCam(0.05); viewProj(); stepSignals(0.05); }
    draw(); return true;
  };
  API.state = function () { return { ok: API.ok, running: running, held: held, heavy: heavy, light: light, w: W, h: H, neurons: N, tris: tissue ? tissue.nIdx / 3 : 0, points: tissue ? tissue.nPts : 0, shot: currentView(), reduce: reduce, raf: !!raf, budget: budget, bands: Array.prototype.slice.call(bands) }; };
})();
