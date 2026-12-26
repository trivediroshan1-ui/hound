// Puts the world on the screen: the camera, what happens at each stop, and the
// drawing. The parts (maths, light, shaders, props, the dog) are in world.js.
//
//   var w = HoundWorld.start(canvas, { still: false });   // null without a fast WebGL 2
//   w.scroll(2.4)      between the third and the fourth stop
//   w.pointer(x, y)    where the pointer is, -1..1 (null when it leaves)
//   w.pet() w.fetch() w.coat('coat_cream') w.still(true)
(function () {
  'use strict';
  var K = window.HoundWorldParts; if (!K) return;
  var PI = Math.PI, clamp = K.clamp, mix = K.mix, smooth = K.smooth, damp = K.damp, hex = K.hex, addv = K.addv, at = K.at, FR = K.FR, ground = K.ground, C = K.C, POSE = K.POSE, Dog = K.Dog, trs = K.trs, mul = K.mul;
  var HERE = (document.currentScript && document.currentScript.src || '').replace(/[^/]*$/, '');

  // his coats, the app's own (mobile/src/kennel/kennelItems.ts)
  var COATS = {
    tan: ['#c98a4b', '#7a4a24', '#f1d7b0'], coat_chocolate: ['#7b4a2a', '#4a2a16', '#d9b38c'], coat_cream: ['#ead2a8', '#c79a62', '#fbf1df'],
    coat_gray: ['#9aa0ab', '#5f6470', '#e4e6ea'], coat_golden: ['#e3a83b', '#b5741c', '#fbe3a6'], coat_midnight: ['#3b3f8f', '#24275c', '#a9b1f0'], coat_black_tan: ['#3a3431', '#211d1b', '#c98a4b'],
  };
  Object.keys(COATS).forEach(function (k) { COATS[k] = COATS[k].map(function (h) { return hex(h).map(function (v) { return v * 0.8; }); }); });

  // the camera at each stop. w: a wide screen, n: a phone.
  // [along, up, toward us, look along, look up, look toward, lens, frame across, frame down]
  var CAM = [
    { w: [-0.5, 1.35, 6.4, 0.55, 1.05, 0, 33, 0.36, 0.0], n: [0.1, 1.55, 7.4, 0.42, 1.05, 0, 38, 0, -0.34] },
    { w: [-1.0, 1.9, 10.8, -0.15, 1.3, -1, 34, 0.38, 0.0], n: [-0.4, 2.3, 11.6, 0, 1.25, -1, 38, 0, -0.44] },
    { w: [-0.8, 1.7, 8.8, 0.25, 1.4, 0, 34, 0.38, 0.0], n: [0, 2.0, 10.0, 0.1, 1.45, 0, 38, 0, -0.44] },
    { w: [-0.4, 1.75, 9.6, 0.25, 1.15, 0, 34, 0.38, 0.0], n: [0, 2.2, 10.6, 0.1, 1.15, 0, 38, 0, -0.46] },
    { w: [-1.0, 1.7, 10.8, 0, 1.25, -1, 34, 0.38, 0.0], n: [0, 2.3, 11.8, 0, 1.35, -1, 38, 0, -0.44] },
    { w: [-1.1, 0.95, 6.8, 0.35, 1.55, 0, 38, 0.36, 0.03], n: [-0.3, 1.0, 7.6, 0.25, 1.7, 0, 42, 0, -0.38] },
    { w: [0.3, 1.5, 7.0, 1.1, 0.95, -0.6, 33, 0.36, 0.0], n: [0.7, 1.8, 7.8, 1.15, 0.95, -0.6, 38, 0, -0.36] },
  ];

  // the four phones, with real screens from the app: stop, picture, place (wide), place (phone)
  var PHONES = [
    { i: 1, src: 'screen-move.jpg', w: [2.05, 1.32, 1.7, -0.34, 1.12], n: [0.98, 1.3, 2.4, -0.3, 0.86] },
    { i: 2, src: 'screen-fasting-1.jpg', w: [2.15, 1.3, 1.1, -0.36, 1.05], n: [1.05, 1.2, 2.0, -0.32, 0.8] },
    { i: 3, src: 'screen-club.jpg', w: [2.72, 1.32, 0.1, -0.4, 1.05], n: [1.12, 2.5, -1.6, -0.22, 0.86] },
  ];

  function start(canvas, opt) {
    opt = opt || {};
    var gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: !opt.force });
    if (!gl) return null;
    var phone = Math.min(innerWidth, innerHeight) < 620, q = phone ? 0 : 1;

    // ---------- programs ----------
    var PR = {}, bad = null;
    function build(name) {
      var s = K.SH[name], p = gl.createProgram();
      [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER].forEach(function (t, i) { var o = gl.createShader(t); gl.shaderSource(o, K.HEAD + s[i]); gl.compileShader(o); gl.attachShader(p, o); });
      gl.linkProgram(p); return p;
    }
    Object.keys(K.SH).forEach(function (n) { PR[n] = { p: build(n), u: {} }; });
    Object.keys(PR).forEach(function (n) {
      var p = PR[n].p;
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { bad = n + ': ' + gl.getProgramInfoLog(p) + gl.getAttachedShaders(p).map(function (s) { return gl.getShaderInfoLog(s) || ''; }).join('\n'); return; }
      var c = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (var i = 0; i < c; i++) { var a = gl.getActiveUniform(p, i); PR[n].u[a.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, a.name); }
    });
    if (bad) { if (window.console) console.warn('Hound world: ' + bad); return null; }

    function vao(f) { var v = gl.createVertexArray(); gl.bindVertexArray(v); f(); gl.bindVertexArray(null); return v; }
    function buf(data, target) { var b = gl.createBuffer(); target = target || gl.ARRAY_BUFFER; gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); return b; }
    function attr(l, n, stride, o, div) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, stride * 4, o * 4); if (div) gl.vertexAttribDivisor(l, 1); }
    function solid(b) { var d = new Float32Array(b.v); b.v = null; return { n: d.length / 11, v: vao(function () { buf(d); attr(0, 3, 11, 0); attr(1, 3, 11, 3); attr(2, 3, 11, 6); attr(3, 2, 11, 9); }) }; }

    // ---------- the land ----------
    var land = (function () {
      var b = [], radii = [], i, j, seg = 168; for (i = 0; i < 30; i++) radii.push(i * 1.22); for (i = 0; i < 34; i++) radii.push(36 + Math.pow(i / 33, 1.55) * 112);
      function P(j, i) { var a = i / seg * PI * 2, x = Math.cos(a) * radii[j], z = Math.sin(a) * radii[j]; return [x, ground(x, z), z]; }
      function N(p) { var e = 0.25; return K.norm([ground(p[0] - e, p[2]) - ground(p[0] + e, p[2]), 2 * e, ground(p[0], p[2] - e) - ground(p[0], p[2] + e)]); }
      var g = []; for (j = 0; j < radii.length; j++) { g.push([]); for (i = 0; i <= seg; i++) { var p = P(j, i % seg); g[j].push([p, N(p)]); } }
      function put(v) { b.push(v[0][0], v[0][1], v[0][2], v[1][0], v[1][1], v[1][2], 0, 0, 0, 4, 0); }
      for (j = 0; j < radii.length - 1; j++) for (i = 0; i < seg; i++) { var A = g[j][i], B = g[j][i + 1], C2 = g[j + 1][i + 1], D = g[j + 1][i]; put(A); put(B); put(C2); put(A); put(C2); put(D); }
      return solid({ v: b });
    })();

    // ---------- the props ----------
    var statics = new K.Build(), W = [], spin = null, HOME = { x: 1.55, z: -2.35 };
    function place(i, x, z, local) { var p = at(i, x, z); return trs([p[0], ground(p[0], p[1]), p[1]], K.faceYaw(i, local || 0)); }
    statics.m = place(0, HOME.x, HOME.z, -0.16); K.home(statics);
    statics.m = place(0, 0, 0); K.fence(statics, -7.5, -4.6, -0.9, -4.9); K.fence(statics, 4.3, -4.9, 10, -4.3);
    // the words: each its own piece, so it can fit a narrow screen
    function word(i, t, face, side, w, n) { var b = new K.Build(), wd = b.word(t, 0, 0, 0, 1, 0.42, C[face], C[side], 7); W.push({ i: i, g: solid(b), wd: wd, w: w, n: n }); }
    word(1, 'MOVE', 'green', 'green2', [-0.35, -1.7, 1.55, 0], [0, -1.5, 0.92, 0]);
    word(2, 'FAST', 'amber', 'amber2', [-0.1, -3.3, 1.4, 0], [0, -3.2, 1.22, 0]);
    word(3, 'TOGETHER', 'blue', 'blue2', [-0.3, -2.7, 0.94, 0], [0, -2.9, 0.58, 0]);
    word(4, 'PLAY', 'lav', 'lav2', [-0.75, -2.6, 1.5, 0], [-0.12, -2.6, 0.98, 0]);
    // Move: a finger post
    statics.m = place(1, -4.1, -0.9, 0.2);
    statics.tube(0, 0, 0, 0.055, 1.95, C.wood2, 1, 14); statics.box(0.33, 1.68, 0.05, 0.92, 0.22, 0.05, C.cream, 1, 0.02, -0.16); statics.box(-0.28, 1.4, 0.05, 0.8, 0.2, 0.05, C.cream, 1, 0.02, 0.3); statics.box(0.72, 1.68, 0.075, 0.09, 0.13, 0.02, C.green, 1, 0.01, -0.16);
    // Fast: the ring, on two feet, and his bowl
    var ring = new K.Build(); ring.ring(0, 1.78, 0, 1.5, 0.085, C.ink, 5, 120); ring.ring(0, 1.78, 0, 1.66, 0.022, C.cream, 0, 96);
    for (var h = 0; h < 24; h++) { var a = h / 24 * PI * 2, big = h % 6 === 0; ring.box(Math.sin(a) * 1.35, 1.78 + Math.cos(a) * 1.35, 0, big ? 0.03 : 0.016, big ? 0.12 : 0.06, 0.03, C.cream, 0, 0.005, 0, -a); }
    ring.box(-0.62, 0.1, 0, 0.16, 0.24, 0.36, C.cream, 7, 0.03); ring.box(0.62, 0.1, 0, 0.16, 0.24, 0.36, C.cream, 7, 0.03); ring.box(0, 0.03, 0, 1.7, 0.07, 0.42, C.cream, 7, 0.02);
    ring = solid(ring);
    statics.m = place(2, 0.62, 0.95); K.bowl(statics, 0, 0, 0, 1.15);
    // Together: a blanket and a basket
    statics.m = place(3, 0.2, 0.55, 0.05); statics.box(0, 0.015, 0, 4.3, 0.03, 2.0, C.rug, 7, 0.012); for (var st = -2; st < 3; st++) statics.box(st * 0.82, 0.032, 0, 0.12, 0.006, 2.0, C.cream, 7, 0.002);
    // Play: a windmill hole, a flag and a hoop
    statics.m = place(4, 2.35, -1.5, -0.34);
    statics.lathe(0, 0, 0, [[0, 0], [0.78, 0], [0.74, 0.1], [0.5, 1.75], [0.56, 1.8], [0.56, 1.88], [0, 2.45]], C.cream, 7, 8); statics.lathe(0, 1.83, 0, [[0.6, 0], [0.62, 0.05], [0, 0.72]], C.roof, 7, 8); statics.box(0, 0.24, 0.64, 0.42, 0.5, 0.2, C.dark, 0, 0.05); statics.tube(0, 1.62, 0.42, 0.05, 0.42, C.ink, 2, 12, [1, 0, 0, 0, 0, -1, 0, 1, 0]);
    statics.m = null;
    spin = new K.Build(); for (var bl = 0; bl < 4; bl++) { var ba = bl * PI / 2; spin.box(Math.sin(ba) * 0.68, Math.cos(ba) * 0.68, 0, 0.05, 1.28, 0.03, C.wood2, 1, 0.008, 0, -ba); for (var sl = 0; sl < 6; sl++) { var rr = 0.4 + sl * 0.17; spin.box(Math.sin(ba) * rr + Math.cos(ba) * 0.13, Math.cos(ba) * rr - Math.sin(ba) * 0.13, 0.008, 0.25, 0.115, 0.016, sl % 2 ? C.lav : C.cream, 7, 0.004, 0, -ba); } } spin.ball(0, 0, 0.03, 0.09, C.gold, 2); spin = solid(spin);
    statics.m = place(4, -3.35, -1.2, 0.3); statics.tube(0, 0, 0, 0.022, 2.3, C.cream, 2, 10); statics.box(0.33, 2.02, 0, 0.62, 0.4, 0.02, C.red, 7, 0.008); statics.lathe(0, 0.004, 0, [[0.16, 0], [0.13, 0.012], [0, 0.012]], C.dark, 0, 20);
    // the night stop: a flat rock to sit on
    var KN = at(5, 0, 0); statics.m = place(5, 0, 0);
    statics.lathe(0, -0.16, 0, [[0, 0], [1.5, 0], [1.55, 0.14], [1.32, 0.29], [0.7, 0.34], [0, 0.35]], C.rock, 7, 11);
    K.rocks(statics, [[-2.1, 0, -0.7, 0.42], [2.3, 0, -1.2, 0.55], [2.9, 0, -0.5, 0.26], [-2.8, 0, -1.6, 0.6]]);
    statics.m = place(1, 0, 0); K.rocks(statics, [[-4.9, 0, -2.2, 0.5], [3.9, 0, -1.9, 0.3]]);
    statics.m = place(2, 0, 0); K.rocks(statics, [[-3.6, 0, -1.2, 0.36], [4.2, 0, -2.0, 0.5]]);
    statics.m = null;

    // ---------- trees, by hand near the stops and by chance beyond ----------
    var trees = [], R = K.rng(4242), i;
    function tree(x, z, s, kind) { trees.push([x, ground(x, z), z, s, kind, R() * 6.28]); }
    function treeAt(i, x, z, s, k) { var p = at(i, x, z); tree(p[0], p[1], s, k); }
    [[0, -4.6, -6.6, 1.25, 0], [0, 6.6, -6.2, 1.5, 3], [0, -8.4, -8.6, 1.5, 1], [0, 3.4, -9.4, 1.6, 1], [1, -6.4, -5.4, 1.4, 3], [1, 7.2, -5.8, 1.3, 0], [1, 3.8, -8.8, 1.7, 1], [2, 6.0, -4.6, 1.5, 2], [2, -5.6, -6.0, 1.35, 0], [2, -8.2, -7.4, 1.8, 1], [3, -5.4, -5.2, 1.55, 0], [3, 6.8, -5.4, 1.4, 3], [3, 1.6, -9.0, 1.7, 0], [4, -6.6, -5.6, 1.5, 2], [4, 7.4, -6.2, 1.55, 0], [4, 0.8, -9.8, 1.6, 1], [5, -6.8, -6.4, 1.7, 1], [5, 8.4, -7.4, 1.8, 1], [5, -9.4, -4.4, 1.5, 1]].forEach(function (t) { treeAt.apply(null, t); });
    var many = q ? 420 : 260;
    for (i = 0; i < many; i++) { var ang = R() * PI * 2, rad = 33 + Math.pow(R(), 0.8) * 62, tx = Math.cos(ang) * rad, tz = Math.sin(ang) * rad; if (Math.sin(ang * 5 + 1) + Math.sin(ang * 2.3) + R() * 2.4 < 0.7) continue; var dm = K.dot(K.norm([tx - KN[0], 0, tz - KN[1]]), K.norm([K.MOON[0], 0, K.MOON[2]])); if (dm > 0.93 && rad < 62) continue; tree(tx, tz, 1.3 + R() * 1.3, R() < 0.55 ? 1 : R() < 0.5 ? 0 : R() < 0.35 ? 2 : 3); }
    // and a few inside the loop, behind the camera's shoulder, seen as it travels
    for (i = 0; i < 9; i++) { var an2 = i / 9 * PI * 2; tree(Math.cos(an2) * 5.5, Math.sin(an2) * 5.5, 1.2 + R() * 0.5, i % 4); }
    // trunks
    trees.forEach(function (t) { if (Math.hypot(t[0], t[2]) > 52) return; var s = t[3], hgt = t[4] === 1 ? 2.6 : 1.7; statics.lathe(t[0], t[1] - 0.1, t[2], [[0.2 * s, 0], [0.12 * s, 0.22 * s], [0.085 * s, 1.0 * s], [0.05 * s, hgt * s], [0, hgt * s]], t[4] === 3 ? C.pale : C.wood2, 1, 8); });
    var props = solid(statics);

    // two crowns: round and pine, each a cloud of leaves; a light one for far away
    function crown(pine, n, size) {
      var d = [], r = K.rng(pine ? 31 : 57), k;
      for (k = 0; k < n; k++) {
        var x, y, z, l;
        if (pine) { var hh = Math.pow(r(), 0.8), tier = Math.floor(hh * 7) / 7, rd = (1 - tier) * 0.78 * (0.55 + 0.45 * Math.sqrt(r())) + 0.03, an = r() * 6.283; x = Math.cos(an) * rd; z = Math.sin(an) * rd; y = 0.62 + tier * 2.45 + (0.78 * (1 - tier) - rd) * 0.42; }
        else { var c = [[0, 2.0, 0, 0.82], [0.52, 1.72, 0.2, 0.56], [-0.5, 1.78, -0.16, 0.58], [0.06, 1.66, -0.5, 0.52], [-0.14, 1.62, 0.5, 0.52], [0.16, 2.48, 0.05, 0.5]][Math.floor(r() * 6)], u = r() * 2 - 1, an3 = r() * 6.283, w = Math.sqrt(1 - u * u), rr2 = c[3] * (0.72 + 0.28 * Math.pow(r(), 0.4)); x = c[0] + Math.cos(an3) * w * rr2; y = c[1] + u * rr2; z = c[2] + Math.sin(an3) * w * rr2; }
        var sz = size * (0.7 + 0.6 * r()), seed = r();
        [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].forEach(function (v) { d.push(v[0], v[1], seed, 0, x, y, z, sz); });
      }
      return new Float32Array(d);
    }
    var near = [], far = []; trees.forEach(function (t) { (Math.hypot(t[0], t[2]) < 38 ? near : far).push(t); });
    var crowns = [];
    [[near, 0, q ? 900 : 520, 0.19], [near, 1, q ? 900 : 520, 0.17], [far, 0, 104, 0.35], [far, 1, 104, 0.31]].forEach(function (g) {
      var list = g[0].filter(function (t) { return (t[4] === 1 ? 1 : 0) === g[1]; }), d = crown(g[1], g[2], g[3]), ins = [];
      list.forEach(function (t) { ins.push(t[0], t[1], t[2], t[3], g[1] ? 1.7 : 1.95, t[5], R(), t[4]); }); if (!list.length) return;
      crowns.push({ near: g[0] === near, n: g[2] * 6, c: list.length, v: vao(function () { buf(d); attr(0, 4, 8, 0); attr(1, 4, 8, 4); buf(new Float32Array(ins)); attr(2, 4, 8, 0, 1); attr(3, 4, 8, 4, 1); }) });
    });

    // ---------- grass, in patches along the trail ----------
    var tuft = []; for (i = 0; i < 6; i++) { var L = [[-1, 0], [1, 0], [-0.8, 0.45], [0.8, 0.45], [-0.5, 0.8], [0.5, 0.8], [0, 1]]; [[0, 1, 2], [1, 3, 2], [2, 3, 4], [3, 5, 4], [4, 5, 6]].forEach(function (t) { t.forEach(function (j) { tuft.push(L[j][0], L[j][1], 0, i); }); }); }
    var tuftB = buf(new Float32Array(tuft)), patches = [], PN = 36, per = q ? 2400 : 1000, keep = [];
    // where no grass grows: under the props
    [[0, HOME.x, HOME.z, 1.75], [0, HOME.x + 0.2, HOME.z + 2.5, 1.05], [2, 0.62, 0.95, 0.36], [5, 0, 0, 1.5], [4, 2.35, -1.5, 0.75]].forEach(function (k) { var p = at(k[0], k[1], k[2]); keep.push([p[0], p[1], k[3]]); });
    var bl3 = at(3, 0.2, 0.55), bf = FR[3];
    for (i = 0; i < PN; i++) {
      var ins2 = [], f = K.frame((i + 0.5) / PN), tries = 0; while (ins2.length < per * 8 && tries++ < per * 3) {
        var s = (i + R()) / PN, fr = K.frame(s), lat = (R() + R() - 1) * 9.5; lat += lat < 0 ? -0.4 : 0.4; var gx = fr.p[0] + fr.N[0] * lat, gz = fr.p[1] + fr.N[1] * lat, dT = K.distTrail(gx, gz);
        if (dT < 0.62 + R() * 0.5) continue; var no = keep.some(function (k) { return Math.hypot(gx - k[0], gz - k[1]) < k[2]; }); if (no) continue;
        var bx = (gx - bl3[0]) * bf.T[0] + (gz - bl3[1]) * bf.T[1], bz = (gx - bl3[0]) * bf.N[0] + (gz - bl3[1]) * bf.N[1]; if (Math.abs(bx) < 2.2 && Math.abs(bz) < 1.05) continue;
        var fl = R() < 0.05 && dT > 1 ? 1 + Math.floor(R() * 3) : 0; ins2.push(gx, ground(gx, gz) - 0.01, gz, 0, R() * 6.28, (0.13 + 0.15 * smooth(0.7, 3.5, dT)) * (0.75 + R() * 0.5) + (fl ? 0.08 : 0), R(), fl);
      }
      patches.push({ x: f.p[0], z: f.p[1], c: ins2.length / 8, v: vao((function (d) { return function () { gl.bindBuffer(gl.ARRAY_BUFFER, tuftB); attr(0, 4, 4, 0); buf(new Float32Array(d)); attr(1, 4, 8, 0, 1); attr(2, 4, 8, 4, 1); }; })(ins2)) });
    }

    // ---------- small things ----------
    var ball = new K.Build(); ball.ball(0, 0, 0, 0.115, hex('#d8d24a'), 7, 24); ball = solid(ball);
    var phoneB = new K.Build(), pw = 0.72, ph = 1.45; // drawn as a real phone: a slab with eased edges, and its screen
    phoneB.box(0, 0, 0, pw + 0.07, ph + 0.07, 0.075, C.ink, 2, 0.03); phoneB.box(pw / 2 + 0.036, 0.22, 0, 0.012, 0.2, 0.03, C.steel, 2, 0.004);
    phoneB = solid(phoneB);
    var glass = new K.Build(); (function () { // a rounded screen; its colour carries the place in the picture
      var r = 0.075, pts = [[0, 0]]; [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]].forEach(function (c) { for (var i = 0; i <= 6; i++) { var a = (c[2] + i / 6) * PI / 2; pts.push([c[0] * (pw / 2 - r) + Math.cos(a) * r, c[1] * (ph / 2 - r) + Math.sin(a) * r]); } });
      function v(p) { glass.push([p[0], p[1], 0.0395], [0, 0, 1], [p[0] / pw + 0.5, 0.5 - p[1] / ph, 0], 6, 0); } for (var i = 1; i < pts.length; i++) { v(pts[0]); v(pts[i]); v(pts[i === pts.length - 1 ? 1 : i + 1]); }
    })(); glass = solid(glass);
    var motes = [], mr = K.rng(9); for (i = 0; i < 90; i++) motes.push(mr(), mr(), mr(), mr());
    var moteV = vao(function () { buf(new Float32Array(motes)); attr(0, 4, 4, 0); });
    var empty = gl.createVertexArray();

    // ---------- pictures ----------
    function tex(w, h, internal, fmt, type, data, filter, wrap) { var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, fmt, type, data); [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(function (p) { gl.texParameteri(gl.TEXTURE_2D, p, filter || gl.LINEAR); }); [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(function (p) { gl.texParameteri(gl.TEXTURE_2D, p, wrap || gl.CLAMP_TO_EDGE); }); return t; }
    var td = new Uint8Array(K.TS * K.TS); for (i = 0; i < td.length; i++) td[i] = clamp(K.trailDist[i] / 8 * 255, 0, 255);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); var trailT = tex(K.TS, K.TS, gl.R8, gl.RED, gl.UNSIGNED_BYTE, td);
    var blank = tex(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([24, 26, 40, 255]));
    PHONES.forEach(function (p) { p.t = null; });
    function picture(p) { if (p.t !== null) return; p.t = blank; var im = new Image(); im.decoding = 'async'; im.onload = function () { var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); p.t = t; dirty = true; }; im.src = '/media/' + p.src; }
    // the shadow map
    var SS = q ? 2048 : 1024, shT = gl.createTexture(), shF = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, shT); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SS, SS);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shF); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shT, 0); gl.drawBuffers([gl.NONE]); gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // ---------- the dogs ----------
    var hound = null, scout = new Dog('tan', 1), pals = [new Dog('coat_cream', 0.92), new Dog('coat_black_tan', 1.04), new Dog('coat_chocolate', 0.62)];
    scout.collar = hex('#7d6ad0'); pals[0].collar = hex('#5a9ec9'); pals[1].collar = hex('#c9654f'); pals[2].collar = hex('#6fae83');
    (function () { var p = at(0, 0.0, 0.35); scout.x = p[0]; scout.z = p[1]; scout.yaw = K.faceYaw(0, -0.1); scout.toward(POSE.sit, 1); })();
    fetch(HERE + 'hound.bin').then(function (r) { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(function (ab) {
      var h = new DataView(ab), n = h.getUint32(0, true), a = h.getUint32(4, true), b = h.getUint32(8, true);
      hound = { fur: a, hard: b, off: a * 2, v: vao(function () {
        buf(new Uint8Array(ab, 16, n * 24)); var A = function (l, c, t, nm, o) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, c, t, nm, 24, o); };
        A(0, 3, gl.SHORT, true, 0); A(1, 2, gl.UNSIGNED_BYTE, true, 6); A(2, 3, gl.BYTE, true, 8); gl.enableVertexAttribArray(3); gl.vertexAttribIPointer(3, 4, gl.UNSIGNED_BYTE, 24, 12); A(4, 4, gl.UNSIGNED_BYTE, true, 16); A(5, 3, gl.UNSIGNED_BYTE, true, 20);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ab.slice(16 + n * 24)), gl.STATIC_DRAW);
      }) };
      ready = true; dirty = true; canvas.classList.add('on'); if (opt.onready) opt.onready();
    }).catch(function () { api.dead = true; if (opt.onfail) opt.onfail(); });

    // ---------- where we are ----------
    var ready = false, dirty = true, still = !!opt.still, want = 0, pos = 0, T = 0, last = 0, ptr = null, px = 0, py = 0, petT = -9, throwT = -9, ballP = null, ballOn = 0, arc = 0.05, frames = 0, slow = 0, crawl = 0, scale = 1, W2 = 0, H2 = 0, eye = [0, 0, 0], narrow = 0, moonA = 0;
    var api = {
      dead: false, opt: opt, dogs: function () { return [scout].concat(pals); },
      scroll: function (v) { v = clamp(v, 0, STOPS - 1); if (v !== want) { want = v; dirty = true; } },
      jump: function (v) { want = pos = clamp(v, 0, STOPS - 1); settle(); },
      pointer: function (x, y) { ptr = x === null ? null : [x, y]; },
      pet: function () { if (still) return; petT = T; scout.hopV = 3.1; scout.tiltTo = Math.random() < 0.5 ? 0.26 : -0.26; },
      fetch: function () { throwT = T; dirty = true; },
      coat: function (c) { if (COATS[c]) { scout.coat = c; dirty = true; } },
      still: function (v) { still = v; dirty = true; if (v) settle(); },
      frame: function (dt) { tick(dt || 0.016); draw(); },
      info: function () { return { ready: ready, pos: pos, scale: scale, head: scout.headAt && project(scout.headAt), dog: [scout.x, scout.z, scout.v] }; },
      settle: function () { settle(); }, T: function () { return T; },
      shot: function (type, k) { draw(); return canvas.toDataURL(type || 'image/jpeg', k || 0.9); },
    };
    var STOPS = K.STOPS, VP = null;
    function project(p) { if (!VP) return null; var x = VP[0] * p[0] + VP[4] * p[1] + VP[8] * p[2] + VP[12], y = VP[1] * p[0] + VP[5] * p[1] + VP[9] * p[2] + VP[13], w = VP[3] * p[0] + VP[7] * p[1] + VP[11] * p[2] + VP[15]; return w > 0 ? [x / w, y / w] : null; }

    // Scroll 2.4 is most of the way through the walk from the third stop to the
    // fourth: he waits near each stop and walks between them.
    function trailAt(v) { var i = Math.min(Math.floor(v), STOPS - 2), t = v - i; return (i + smooth(0.2, 0.8, t)) / 6; }
    function settle() { for (var k = 0; k < 70; k++) tick(0.05, true); dirty = true; }

    // what he does at each stop: where, which way he faces, how he sits
    function act(i, t, dt) {
      var p, y;
      if (i === 0) { p = at(0, 0.02, 0.35); if (scout.go(p[0], p[1], dt, 9, K.faceYaw(0, -0.12)) || scout.v < 0.2) return ['sit', 0.75]; return ['stand', 0.8]; }
      if (i === 1) { // laps in front of the word, so he's never lost behind it
        var A = t * 0.95, rx = narrow ? 1.15 : 2.35; p = at(1, (narrow ? -0.62 : -0.5) + Math.cos(-A) * rx, 0.1 - Math.sin(-A) * 0.8); if (still) p = at(1, -0.4, 0.35);
        scout.go(p[0], p[1], dt, 6.5, still ? K.faceYaw(1, 0.95) : undefined); return ['stand', 0.55];
      }
      if (i === 2) { p = at(2, -0.45, 0.62); if (scout.go(p[0], p[1], dt, 9, K.faceYaw(2, 0.5)) || scout.v < 0.2) return ['sit', 0.25]; return ['stand', 0.7]; }
      if (i === 3) { p = at(3, 0.05, 0.75); if (scout.go(p[0], p[1], dt, 9, K.faceYaw(3, -0.12)) || scout.v < 0.2) return ['sit', 0.9]; return ['stand', 0.9]; }
      if (i === 4) return play(t, dt);
      if (i === 5) { p = at(5, 0.05, 0.05); if (scout.go(p[0], p[1], dt, 9, K.faceYaw(5, 1.05)) || scout.v < 0.2) { var c = (t * 0.085) % 1; return [c > 0.62 && c < 0.86 && !still ? 'howl' : 'sit', 0.15]; } return ['stand', 0.5]; }
      p = at(0, HOME.x + 0.42, HOME.z + 2.62); if (scout.go(p[0], p[1], dt, 9, K.faceYaw(0, -0.75)) || scout.v < 0.2) return [T - petT < 5 ? 'lie' : 'sleep', T - petT < 5 ? 0.7 : 0]; return ['stand', 0.6];
    }
    // fetch: the ball goes up and over, he runs it down, brings it back
    var F = { s: 'wait', t: 0, to: [0, 0], from: [0, 0, 0], side: 1 };
    function play(t, dt) {
      var home = at(4, narrow ? 0 : -0.2, 1.05), my = K.faceYaw(4, -0.2), arr; F.t += dt; ballOn = 1;
      if (F.s === 'wait') { arr = scout.go(home[0], home[1], dt, 8, my); ballP = null; if (still) { var b0 = at(4, 0.65, 1.7); ballP = [b0[0], ground(b0[0], b0[1]) + 0.115, b0[1]]; } if ((arr && F.t > 1.5 && !still) || (T - throwT < 0.1 && F.t > 0.3)) { F.s = 'fly'; F.t = 0; F.side = -F.side; var w = narrow ? 1.9 : 3.0; F.to = at(4, F.side * w * (0.8 + Math.random() * 0.25), -0.35 + Math.random() * 0.7); var st0 = at(4, -0.3, 5.2); F.from = [st0[0], 1.5, st0[1]]; } return [arr || scout.v < 0.2 ? 'bow' : 'stand', 1]; }
      var gy = ground(F.to[0], F.to[1]) + 0.115;
      if (F.s === 'fly') { var u = clamp(F.t / 1.25, 0, 1), e = clamp((F.t - 1.25) / 0.5, 0, 1); ballP = [mix(F.from[0], F.to[0], u), mix(F.from[1], gy, u) + Math.sin(u * PI) * 1.9 + Math.sin(e * PI) * 0.32, mix(F.from[2], F.to[1], u)]; if (F.t > 0.45) scout.go(F.to[0], F.to[1], dt, 7.5); if (F.t > 1.1 && Math.hypot(scout.x - F.to[0], scout.z - F.to[1]) < 0.62) { F.s = 'back'; F.t = 0; } return ['stand', 1]; }
      if (F.s === 'back') { if (F.t > 0.25) scout.go(home[0], home[1], dt, 5.2); if (scout.headAt) { var fy = scout.yaw, hd = scout.headAt; ballP = F.t < 0.25 ? ballP : [hd[0] + Math.sin(fy) * 0.03, hd[1] - 0.1, hd[2] + Math.cos(fy) * 0.03]; } if (Math.hypot(scout.x - home[0], scout.z - home[1]) < 0.3) { F.s = 'wait'; F.t = 0; } return [F.t < 0.3 ? 'eat' : 'stand', 1]; }
      return ['stand', 1];
    }

    function tick(dt, fast) {
      T += dt; var d = want - pos; pos += d * damp(fast ? 9 : 5.2, dt); if (Math.abs(want - pos) < 0.0004) pos = want;
      px += ((ptr ? ptr[0] : 0) - px) * damp(3, dt); py += ((ptr ? ptr[1] : 0) - py) * damp(3, dt);
      var i = Math.round(pos), off = pos - i, here = Math.abs(off) < 0.24, A;
      ballOn = 0;
      if (here) A = act(i, T, dt);
      else { // on the way: a little ahead of the camera
        var s = trailAt(pos + (want > pos ? 0.01 : -0.01)), p = K.trail(s); scout.go(p[0], p[1], dt, 13); A = ['stand', 0.8]; if (F.s !== 'wait') { F.s = 'wait'; F.t = 0; }
      }
      var goal = here ? at(i % 6, 0, 0) : K.trail(trailAt(pos)); if (Math.hypot(scout.x - goal[0], scout.z - goal[1]) > 15) { var b2 = K.trail(trailAt(pos) - 0.02); scout.x = b2[0]; scout.z = b2[1]; }
      if (T - petT < 1.6) A[1] = 1; else if (T - petT < 1.8) scout.tiltTo = 0;
      if (i === 3 && here && T - petT > 2 && !still) scout.tiltTo = Math.sin(T * 0.5) > 0.6 ? 0.2 : 0;
      scout.toward(POSE[A[0]], fast ? 0.4 : damp(A[0] === 'howl' ? 2.6 : 4.2, dt)); scout.wag += (A[1] - scout.wag) * damp(3, dt);
      // what he looks at: you, unless something better is going on
      var look = null; if (A[0] === 'sit' || A[0] === 'bow' || (A[0] === 'stand' && here && scout.v < 0.4) || A[0] === 'lie') { var e2 = eye; look = [e2[0] - FR[i % 6].T[0] * 0 + (FR[i % 6].T[0] * px) * 3.4, e2[1] - py * 2.2, e2[2] + FR[i % 6].T[1] * px * 3.4]; }
      if (i === 2 && here) { var gl2 = (T * 0.16) % 1; if (gl2 < 0.45 || still) { var bw = at(2, 0.62, 0.95); look = [bw[0], ground(bw[0], bw[1]) + 0.1, bw[1]]; } }
      if (i === 5 && here && A[0] === 'sit') look = [scout.x + K.MOON[0] * 20, 7.5, scout.z + K.MOON[2] * 20];
      if (i === 4 && F.s === 'fly' && ballP) look = ballP;
      scout.solve(T, dt, look, still);
      if (Math.abs(pos - 3) < 0.72) pals.forEach(function (g, n) {
        var w = [[-1.38, 0.35, 0.42, 'sit'], [1.42, 0.62, -0.55, 'bow'], [0.78, 1.32, -0.25, 'lie']][n], nn = [[-0.98, 0.15, 0.35, 'sit'], [0.98, 0.1, -0.45, 'sit'], [-0.44, 1.5, 0.2, 'lie']][n], c = narrow > 0.5 ? nn : w, pp = at(3, c[0], c[1]);
        g.x = pp[0]; g.z = pp[1]; g.yaw = K.faceYaw(3, c[2]); g.v = 0; g.turn = 0; g.toward(POSE[c[3]], fast ? 0.4 : damp(4, dt)); g.wag = [0.7, 1, 0.8][n];
        if (n === 1 && c[3] === 'bow' && !still && g.hop === 0 && Math.sin(T * 1.1) > 0.995) g.hopV = 2.4;
        g.solve(T, dt, n === 1 ? scout.headAt : Math.sin(T * 0.4 + n * 2) > 0 ? eye : scout.headAt, still);
      });
      arc += ((smooth(1.45, 2.35, pos) * 0.72 + 0.02 + (still ? 0 : 0.02 * Math.sin(T * 0.7))) - arc) * damp(2.4, dt);
      moonA = smooth(4.75, 5.1, pos) * (1 - smooth(5.35, 5.8, pos));
      PHONES.forEach(function (p) { if (Math.abs(pos - p.i) < 1.2) picture(p); });
    }

    // ---------- the camera ----------
    function camera(asp) {
      if (opt.cam) { eye = opt.cam.eye; return opt.cam; } // for tools/site-world only
      narrow = clamp((1.25 - asp) / 0.45, 0, 1); var i = clamp(Math.floor(pos), 0, STOPS - 2), t = pos - i, k = smooth(0.08, 0.92, t);
      function cam(n) { return K.mixA(CAM[n].w, CAM[n].n, narrow); }
      var a = cam(i), b = cam(i + 1), c = K.mixA(a, b, k), mid = Math.sin(clamp((t - 0.1) / 0.8, 0, 1) * PI);
      var s = (i + smooth(0.14, 0.86, t)) / 6, f = K.frame(s), base = ground(f.p[0], f.p[1]);
      // between stops: lower, closer, a little behind him
      c[1] = mix(c[1], 1.15, mid * 0.6); c[2] = mix(c[2], narrow ? 7.0 : 5.6, mid * 0.75); c[0] -= mid * 1.5; c[3] += mid * 0.5; c[4] = mix(c[4], 0.8, mid * 0.6); c[7] = mix(c[7], 0, mid * 0.75); c[8] = mix(c[8], narrow ? -0.12 : 0, mid * 0.75);
      c[3] = mix(c[3], 0.1, mid * narrow); c[2] += mid * narrow;
      var squat = narrow * smooth(0.48, 0.58, asp); c[8] -= 0.13 * squat; c[2] *= 1 + 0.07 * squat; // a phone with its browser bars showing: the words need more of the sky
      var drift = still ? 0 : 1, sx = px * 0.32 + Math.sin(T * 0.21) * 0.07 * drift, sy = py * 0.14 + Math.sin(T * 0.17 + 1) * 0.035 * drift;
      function P(x, y, z) { return [f.p[0] + f.T[0] * x + f.N[0] * z, base + y, f.p[1] + f.T[1] * x + f.N[1] * z]; }
      eye = P(c[0] + sx, c[1] - sy, c[2]); var g = ground(eye[0], eye[2]) + 0.35; if (eye[1] < g) eye[1] = g;
      return { eye: eye, at: P(c[3], c[4], c[5]), fov: c[6], ox: c[7], oy: c[8] };
    }

    // ---------- drawing ----------
    var cur = null;
    function use(n) { cur = PR[n]; gl.useProgram(cur.p); return cur.u; }
    function f1(n, v) { if (cur.u[n] !== undefined) gl.uniform1f(cur.u[n], v); }
    function f3(n, v) { if (cur.u[n] !== undefined) gl.uniform3f(cur.u[n], v[0], v[1], v[2]); }
    function m4(n, v) { if (cur.u[n] !== undefined) gl.uniformMatrix4fv(cur.u[n], false, v); }
    var I = trs([0, 0, 0]);
    function drawDog(g, shells, view) {
      gl.uniform4fv(cur.u.uB, g.u); m4('uM', g.m); f1('uScale', g.size); var c = COATS[g.coat]; f3('uCoat', c[0]); f3('uDark', c[1]); f3('uLight', c[2]); f3('uCollar', g.collar); f1('uMoonA', g === scout ? moonA : 0);
      f1('uShells', shells); f1('uFur', 0.034); gl.bindVertexArray(hound.v);
      if (shells > 1) { gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.drawElementsInstanced(gl.TRIANGLES, hound.fur, gl.UNSIGNED_SHORT, 0, shells); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); }
      f1('uShells', 1); gl.drawElements(gl.TRIANGLES, hound.hard + (shells > 1 ? 0 : hound.fur), gl.UNSIGNED_SHORT, shells > 1 ? hound.off : 0);
    }
    function pieces(depth, cam) { // everything solid that moves or fits the screen
      function one(g, m, s) { m4('uM', m); f1('uScale', s || 1); gl.bindVertexArray(g.v); gl.drawArrays(gl.TRIANGLES, 0, g.n); }
      W.forEach(function (w) {
        if (Math.abs(pos - w.i) > 1.3) return; var o = K.mixA(w.w, w.n, narrow), rise = smooth(0, 1, clamp(1.35 - Math.abs(pos - w.i) * 1.35, 0, 1)), p = at(w.i, o[0], o[1]);
        one(w.g, trs([p[0], ground(p[0], p[1]) - 0.03 - (1 - rise) * o[2] * 1.15, p[1]], K.faceYaw(w.i, 0), o[2]), o[2]);
      });
      if (Math.abs(pos - 2) < 1.3) { var rp = at(2, narrow ? 0 : 0.1, -0.95), rs = mix(1, 0.92, narrow); f1('uArc', arc); one(ring, trs([rp[0], ground(rp[0], rp[1]), rp[1]], K.faceYaw(2, 0), rs), rs); }
      if (Math.abs(pos - 4) < 1.4) { var wp = at(4, 2.35, -1.5), wy = K.faceYaw(4, -0.34); one(spin, trs([wp[0] + Math.sin(wy) * 0.86, ground(wp[0], wp[1]) + 1.62, wp[1] + Math.cos(wy) * 0.86], wy, 1, 0, still ? 0.4 : -T * 0.55)); }
      if (ballP && ballOn) one(ball, trs(ballP, T * 3, 1, T * 5));
    }
    function draw() {
      var dpr = Math.min(window.devicePixelRatio || 1, q ? 1.75 : 2) * scale, w = Math.max(1, Math.round(canvas.clientWidth * dpr)), hh = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (w !== W2 || hh !== H2) { canvas.width = W2 = w; canvas.height = H2 = hh; }
      var cam = camera(w / hh), Lt = K.lightAt(pos), V = K.lookAt(cam.eye, cam.at), Pm = K.persp(cam.fov, w / hh, 0.25, 260, cam.ox, cam.oy); VP = mul(Pm, V);
      var rt = [V[0], V[4], V[8]], up = [V[1], V[5], V[9]], fw = [-V[2], -V[6], -V[10]], windF = FR[Math.round(pos) % 6].T, wind = [windF[0] * 0.8, 0, windF[1] * 0.8]; if (still) wind = [wind[0] * 0.5, 0, wind[2] * 0.5];
      var tt = still ? 3 : T, foc = [cam.at[0], 0.6, cam.at[2]], half = 11, dogs = ready ? [scout].concat(Math.abs(pos - 3) < 0.72 ? pals : []) : [];
      // the shadow map, held steady by stepping in whole texels
      var LV = K.lookAt(addv(foc, Lt.dir, 40), foc), LP = K.ortho(half, 5, 80), SM = mul(LP, LV), tx = SM[12] * SS / 2, ty = SM[13] * SS / 2; LP[12] += (Math.round(tx) - tx) * 2 / SS; LP[13] += (Math.round(ty) - ty) * 2 / SS; SM = mul(LP, LV);
      gl.bindFramebuffer(gl.FRAMEBUFFER, shF); gl.viewport(0, 0, SS, SS); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.colorMask(false, false, false, false); gl.disable(gl.CULL_FACE); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2, 4);
      use('solidD'); m4('uVP', SM); m4('uM', I); gl.bindVertexArray(props.v); gl.drawArrays(gl.TRIANGLES, 0, props.n); pieces(true, cam); phones(true, cam, rt, up, fw);
      if (dogs.length) { use('dogD'); m4('uVP', SM); gl.bindVertexArray(hound.v); dogs.forEach(function (g) { gl.uniform4fv(cur.u.uB, g.u); m4('uM', g.m); gl.drawElements(gl.TRIANGLES, hound.fur + hound.hard, gl.UNSIGNED_SHORT, 0); }); }
      use('leafD'); m4('uVP', SM); f3('uRt', [LV[0], LV[4], LV[8]]); f3('uUp', [LV[1], LV[5], LV[9]]); crowns.forEach(function (c) { if (!c.near) return; gl.bindVertexArray(c.v); gl.drawArraysInstanced(gl.TRIANGLES, 0, c.n, c.c); });
      gl.disable(gl.POLYGON_OFFSET_FILL); gl.colorMask(true, true, true, true); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, hh); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);

      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, shT); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, trailT); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, blank);
      var lp = at(0, HOME.x, HOME.z), ly = K.faceYaw(0, -0.16), lx = 0.92, lz = 1.55, lampP = [lp[0] + Math.cos(ly) * lx + Math.sin(ly) * lz, ground(lp[0], lp[1]) + 1.3, lp[1] - Math.sin(ly) * lx + Math.cos(ly) * lz], lampK = Lt.night * (pos > 5.4 || pos < 1 ? 1 : 0);
      function lights() {
        f3('uDir', Lt.dir); f3('uCol', Lt.col.map(function (v) { return v * Lt.pow; })); f3('uAmb', Lt.amb.map(function (v) { return v * Lt.am * 1.55; })); f3('uGnd', Lt.gnd.map(function (v) { return v * Lt.am; })); f3('uFog', Lt.fog); f3('uCam', cam.eye); f1('uFd', Lt.fd); f1('uEx', Lt.ex); f1('uNight', Lt.night); f1('uShOn', 1); f1('uShPx', 1 / SS); m4('uSM', SM); m4('uVP', VP); f1('uT', tt); f3('uWind', wind);
        f3('uLampP', lampP); f3('uLampC', [2.7 * lampK, 1.45 * lampK, 0.62 * lampK]); if (cur.u.uSh) gl.uniform1i(cur.u.uSh, 0); if (cur.u.uTrail) gl.uniform1i(cur.u.uTrail, 1); if (cur.u.uPic) gl.uniform1i(cur.u.uPic, 2);
      }
      use('solid'); lights(); f1('uGlow', lampK); f1('uArc', arc); m4('uM', I); f1('uScale', 1);
      gl.bindVertexArray(props.v); gl.drawArrays(gl.TRIANGLES, 0, props.n); pieces(false, cam); phones(false, cam, rt, up, fw); m4('uM', I); f1('uScale', 1); gl.bindVertexArray(land.v); gl.drawArrays(gl.TRIANGLES, 0, land.n);
      if (dogs.length) { use('dog'); lights(); gl.enable(gl.CULL_FACE); dogs.forEach(function (g, n) { drawDog(g, Math.max(5, Math.round((n ? 8 : 15) * (q ? 1.15 : 0.7) * mix(0.7, 1, scale)))); }); gl.disable(gl.CULL_FACE); }
      use('grass'); lights(); var push = new Float32Array(16); dogs.forEach(function (g, n) { if (n < 4) { push[n * 4] = g.x; push[n * 4 + 1] = g.z; push[n * 4 + 2] = 0.72 * g.size; } }); gl.uniform4fv(cur.u.uPush, push);
      patches.forEach(function (p) { var dx = p.x - cam.eye[0], dz = p.z - cam.eye[2], d = Math.hypot(dx, dz); if (d > 26 || (d > 7 && (dx * fw[0] + dz * fw[2]) / d < 0.25)) return; gl.bindVertexArray(p.v); gl.drawArraysInstanced(gl.TRIANGLES, 0, tuft.length / 4, Math.round(p.c * (d > 17 ? 0.55 : 1) * mix(0.55, 1, scale))); });
      use('leaf'); lights(); f3('uRt', rt); f3('uUp', up); gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); crowns.forEach(function (c) { gl.bindVertexArray(c.v); gl.drawArraysInstanced(gl.TRIANGLES, 0, c.n, c.c); }); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      use('sky'); lights(); var tn = Math.tan(cam.fov * PI / 360); f3('uF', fw); f3('uX', rt); f3('uY', up); gl.uniform2f(cur.u.uTan, tn * w / hh, tn); gl.uniform2f(cur.u.uOff, -cam.ox, -cam.oy); f3('uTop', Lt.top); f3('uMid', Lt.mid); f3('uLow', Lt.low); f3('uMoon', K.MOON); f1('uMoonS', smooth(4.3, 4.8, pos) * (1 - smooth(5.5, 5.9, pos) * 0.0)); f1('uStar', still ? Lt.star * 0.8 : Lt.star); f3('uSunA', K.SUNRISE); f3('uSunB', K.SUNSET); f1('uSa', 1 - smooth(0.1, 0.8, pos)); f1('uSb', smooth(3.3, 3.9, pos) * (1 - smooth(4.1, 4.6, pos)));
      gl.depthFunc(gl.LEQUAL); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthFunc(gl.LESS);
      use('mote'); m4('uVP', VP); f3('uCam', cam.eye); f3('uCtr', [cam.at[0], 0, cam.at[2]]); f1('uT', tt); f1('uPx', hh / tn / 2); f1('uNight', Lt.night); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.bindVertexArray(moteV); gl.drawArrays(gl.POINTS, 0, 90); gl.depthMask(true); gl.disable(gl.BLEND);
    }
    function phones(depth, cam) {
      PHONES.forEach(function (p) {
        var near2 = 1 - Math.abs(pos - p.i) * 2.1; if (near2 <= 0) return; var o = K.mixA(p.w, p.n, narrow), k = smooth(0, 0.7, near2), c = at(p.i, o[0] + (1 - k) * 1.6, o[2]), fl = still ? 0 : Math.sin(T * 0.9 + p.i) * 0.035;
        var m = trs([c[0], ground(c[0], c[1]) + o[1] + fl - (1 - k) * 1.7, c[1]], K.faceYaw(p.i, o[3] + px * 0.16 + (1 - k) * 1.2 + (still ? 0 : Math.sin(T * 0.5 + p.i) * 0.04)), o[4], -0.05 - py * 0.05);
        m4('uM', m); f1('uScale', o[4]); gl.bindVertexArray(phoneB.v); gl.drawArrays(gl.TRIANGLES, 0, phoneB.n);
        if (!depth) { gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, p.t || blank); gl.bindVertexArray(glass.v); gl.drawArrays(gl.TRIANGLES, 0, glass.n); }
      });
    }

    // ---------- the clock ----------
    var lost = false, raf = 0; canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); lost = true; canvas.classList.remove('on'); if (opt.onfail) opt.onfail(); });
    window.addEventListener('resize', function () { dirty = true; });
    function loop(now) {
      raf = requestAnimationFrame(loop); if (lost || !ready || document.hidden || opt.manual) { last = now; return; }
      var ms = now - last; if (ms < 15) return; last = now; var dt = Math.min(ms / 1000, 0.05);
      if (still) { if (!dirty) return; dirty = false; pos = want; for (var k = 0; k < 40; k++) tick(0.05, true); draw(); return; }
      if (api.asleep) return;
      tick(dt); draw();
      // too slow for smooth: soften the picture a step, and back up if there's room
      frames++; slow += ms; if (frames === 50) { var av = slow / 50; frames = 0; slow = 0; if (av > 27 && scale > 0.55) scale = Math.max(0.55, scale - 0.12); else if (av > 60 && ++crawl > 2 && opt.onslow) { opt.onslow(); crawl = 0; } else if (av < 17.6 && scale < 1) scale = Math.min(1, scale + 0.06); }
    }
    raf = requestAnimationFrame(loop);
    return api;
  }

  window.HoundWorld = { start: start, COATS: COATS };
})();
